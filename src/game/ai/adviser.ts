import { boostOrderPriority, getAutoSupplyQuotas, setQuotaTarget } from '../autoIndustry';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES, TECH_TREE, TREE_WOOD } from '../constants';
import {
  getRaiderCommanderSummary,
  type CardinalFlank,
  type RaiderCommanderTactic,
} from '../combat/tacticalMedicine17';
import {
  addThought,
  applyToolAtTile,
  computePawnCombatArmor,
  fabricateComponentAtBench,
  getAlienPhysicalGridSummary,
  getAmbientTemperature,
  getColonyPower,
  getColonyPowerArmorState,
  getColonyPowerBreakdown,
  getDeepDrillYieldPerDay,
  getModularShipChecklist,
  isColonyLoadShedActive,
  isElectricMachineStructure,
  refuelPowerGenerator,
  repairBrokenMachine,
  runXenoForgeCraft,
  smeltSlagAtSmelter,
  synthesizeMedicineAtDrugLab,
  togglePowerSwitch,
} from '../engine';
import { readyToHarvest } from '../harvest';
import { canColonyReach } from '../pathfinding';
import { listTrackedItems } from '../production/itemLineage';
import { evaluateMarketOpportunitySummary } from '../production/supplyLogistics15';
import { getDominantPersonalityAxis, type PersonalityAxis } from '../social/bonds';
import {
  buildCultureAndHearingsSummary,
  canHoldColonyFestival,
  convenePublicHearing,
  isColonyFestivalDay,
  triggerColonyFestival,
  type CivicPolitics16State,
  type ColonyFestivalKind,
  type PublicHearingRuling,
} from '../social/civicPolitics16';
import { getFamilyTreeSummary } from '../social/everydayBonds16';
import { evaluateColonyInnovationPitch, peekPawnPsychology } from '../social/social';
import {
  COLONY_EDICT_CATALOG,
  COLONY_EDICT_IDS,
  COLONY_TRADITION_CATALOG,
  COLONY_TRADITION_IDS,
  MAX_ACTIVE_COLONY_EDICTS,
  MAX_COLONY_TRADITIONS,
  adoptColonyTradition,
  enactColonyEdict,
  getActiveColonyEdicts,
  repealColonyEdict,
  type ColonyEdictId,
  type ColonyTraditionId,
} from '../social/societyLegacy16';
import { peekStoryletDirectorState, resolveStoryletChoice } from '../story/storyletDirector18';
import {
  FORBIDDEN_INVENTION_CATALOG,
  FORBIDDEN_INVENTION_IDS,
  buildForbiddenInvention,
  createInitialEmergentSandboxState,
  pacifyRogueMachineSchism,
  resolveAiSchismProposal,
  resolveNemesisEncounter,
  type AiSchismDecision,
  type AiSchismStage,
  type EmergentSandboxState,
  type ForbiddenInventionId,
  type NemesisEncounterAction,
} from '../systems/emergentSandboxEvents';
import {
  HORSE_COATS,
  HORSE_TAME_RAW_FOOD_COST,
  MAX_HORSE_HERD_CAP,
  MAX_WILD_HERD_SIZE,
  TRANSPORT_CATALOG,
  TRANSPORT_MODE_IDS,
  attemptTameHorseFromResources,
  buildTransportVehicle,
  countTamedHorses,
  createInitialTransportFleet,
  isTransportModeId,
  spawnWildHorses,
  type HorseCoat,
  type HorseRecord,
  type TransportFleetState,
  type TransportModeId,
} from '../systems/frontierTransport';
import {
  GOVERNMENT_REGIME_IDS,
  createInitialGovernmentState,
  stepPoliticalRegime,
  type GovernmentRegimeId,
  type GovernmentState,
  type PoliticianSnapshot,
} from '../systems/governmentCivilWar';
import {
  MAX_COMPANION_PETS,
  PET_ADOPTION_RAW_FOOD_COST,
  PET_SPECIES_SPECS,
  adoptCompanionPet,
  createMayorPetsCivState,
  evaluateProactiveCivilizationInitiatives,
  executeProactiveCivilizationInitiative,
  holdCouncilHallMeeting,
  type CouncilAgendaTopic,
  type CouncilMemberInput,
  type MayorPetsCivState,
  type PetSpeciesId,
  type ProactiveCivDirectorSnapshot,
  type ProactiveColonistSnapshot,
  type ProactiveInitiativeKind,
  type UnclaimedWorldRegionSnapshot,
  type WorldNeighborSnapshot,
} from '../systems/mayorPetsAndCivDrive';
import {
  SCHEMER_BRIBE_SILVER_COST,
  SCHEMER_MAX_LOYALTY,
  SCHEMER_MIN_AMBITION,
  STEWARD_EFFICIENCY_BONUS,
  STEWARD_MANDATE_DURATION_DAYS,
  STEWARD_MAX_BUILDINGS,
  buyOffSchemer,
  createInitialNorlandCourtCombatState,
  evaluateStewardMandate,
  exposeSchemerPlot,
  fundColonyExperiment,
  issueStewardMandate,
  proposeCreativeColonyExperiment,
  renewStewardMandate,
  transcribeKnowledgeBook,
  type ColonyInnovationSnapshot,
  type CoupBribeTarget,
  type KnowledgeBook,
  type KnowledgeBookSource,
  type NoblePsycheState,
  type NorlandCourtCombatState,
  type StewardMandate,
} from '../systems/norlandCourtCombat';
import {
  DEEP_TECH_BY_ID,
  normalizeUnlockedTechs,
} from '../systems/deepTechTree';
import {
  STRATEGIC_RAID_ARCHETYPE_IDS,
  analyzeColonyWeaknesses,
  assaultSiegeCamp,
  createInitialStrategicSiegeState,
  deserializeStrategicSiegeState,
  resolveColonyCounterBattery,
  serializeStrategicSiegeState,
  type ColonyInteriorTarget,
  type ColonyPerimeterWall,
  type ColonyTacticalSnapshot,
  type ColonyTurretSensor,
  type SiegeShellKind,
  type StrategicRaidArchetypeId,
  type StrategicSiegeState,
} from '../systems/strategicSiegeAi';
import {
  EXPERIMENTAL_INNOVATION_CATALOG,
  EXPERIMENTAL_INNOVATION_IDS,
  FRONTIER_DOMAINS,
  FRONTIER_DOMAIN_LABELS,
  getExperimentalInnovationDef,
  type FrontierDomain,
  type InnovationId,
} from '../systems/experimentalInnovation';
import {
  computeCityMasterplan,
  findMasterplanAvenuePavingTiles,
  getCityMasterplanReport,
} from '../systems/cityMasterplan';
import {
  evaluateCivilizationMission,
  type CivilizationStageNumber,
} from '../systems/civilizationMissionDirector';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_EQUIPMENT_IDS,
  ALIEN_SALVAGE_CATALOG,
  ALIEN_SALVAGE_IDS,
  craftAlienEquipment,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
  serializeAlienTechAscension,
  type AlienBlueprintId,
  type AlienEquipmentId,
  type AlienSalvageId,
  type AlienTechAscensionState,
  type ColonyMaterialPool,
} from '../systems/alienTechAscension';
import {
  DAUGHTER_COLONY_CATALOG,
  DAUGHTER_COLONY_SPECIALIZATIONS,
  MAX_ACTIVE_DAUGHTER_COLONIES,
  MIN_DAUGHTER_COLONY_FOUND_DAY,
  OFFWORLD_MIGRATION_SAVE_VERSION,
  createColonySupplyPool,
  createOffworldMigrationState,
  deserializeOffworldMigration,
  evaluateOffworldLaunchReadiness,
  foundDaughterColony,
  getOffworldMigrationSummary,
  reinforceDaughterColonyDefense,
  serializeOffworldMigration,
  type DaughterColonySpecialization,
  type OffworldMigrationState,
} from '../systems/offworldMigration';
import {
  COUNTER_COALITION_BLOC_ID,
  COUNTER_COALITION_MIN_RELATION,
  DIPLOMATIC_STANCE_LABELS,
  MAX_ACTIVE_MISSIONARIES,
  MAX_ACTIVE_ULTIMATUMS,
  RIVAL_EMPIRE_CATALOG,
  RIVAL_EMPIRE_IDS,
  RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  convenePeaceSummit,
  createGeopoliticsSupplyPool,
  createRivalGeopoliticsState,
  deserializeRivalGeopolitics,
  dispatchCounterMissionary,
  forgeCounterCoalition,
  getRivalGeopoliticsSummary,
  serializeRivalGeopolitics,
  type MissionaryResponseMode,
  type RivalEmpireId,
  type RivalGeopoliticsState,
} from '../systems/rivalGeopolitics';
import {
  LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
  LIVING_TOWN_MEMOIRS_SAVE_VERSION,
  MAX_FESTIVAL_MORALE_BOOST,
  MAX_LIVING_MEMOIRS,
  MAX_MEMORIAL_EPITAPHS,
  MILESTONE_CEREMONY_IDS,
  TOWN_FESTIVAL_CATALOG,
  TOWN_FESTIVAL_IDS,
  canHostTownFestival,
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  deserializeLivingTownMemoirs,
  getLivingTownMemoirsSummary,
  getSeasonalFestivalForSeason,
  hostTownFestival,
  resolveTownSeason,
  serializeLivingTownMemoirs,
  type LivingTownMemoirsState,
  type TownFestivalId,
  type TownSeasonType,
} from '../systems/livingTownMemoirs';
import {
  BIONIC_IMPLANT_CATALOG,
  BIONIC_IMPLANT_IDS,
  DISEASE_CATALOG,
  DISEASE_IDS,
  MAX_ACTIVE_DISEASE_CASES,
  MEDICAL_QUALITY_MAX_SAVE_BYTES,
  MEDICINE_TIERS,
  createMedicalSupplyPool,
  createRimworldMedicalQualityState,
  createSurgerySupplyPool,
  deserializeMedicalQualityFromSave,
  performBionicSurgery,
  serializeMedicalQualityForSave,
  tendColonistDisease,
  type BionicImplantId,
  type DiseaseId,
  type MedicineTier,
  type RimworldMedicalQualityState,
} from '../systems/rimworldMedicalQuality';
import {
  JOY_KINDS,
  JOY_KIND_CATALOG,
  MOOD_MENTAL_SAVE_MAX_BYTES,
  calculateRoomImpressiveness,
  consumeColonistInspiration,
  createRimworldMoodMentalState,
  deserializeMoodMentalFromSave,
  recordColonistJoyActivity,
  serializeMoodMentalForSave,
  type JoyKind,
  type RimworldMoodMentalState,
} from '../systems/rimworldMoodMental';
import {
  ANIMAL_SPECIES_CATALOG,
  ANIMAL_SPECIES_IDS,
  ANIMAL_TRAINING_CATALOG,
  ANIMAL_TRAINING_SKILLS,
  BASE_CARAVAN_TILES_PER_DAY,
  BONDED_ANIMAL_MOOD_BONUS,
  CLIMATE_HAZARD_IDS,
  COLONIST_MEALS_PER_DAY,
  CROP_CATALOG,
  CROP_IDS,
  MAX_ACTIVE_CARAVANS,
  MAX_COLONY_ANIMALS,
  MAX_CROP_PLOTS,
  MAX_WORLD_QUESTS,
  MEAL_WEIGHT_KG,
  SILVER_WEIGHT_KG,
  TRADE_GOOD_CATALOG,
  WORLD_QUEST_CATALOG,
  WORLD_QUEST_TYPES,
  computeCaravanCarryCapacityKg,
  createAgriTamingCaravanState,
  deserializeAgriTamingFromSave,
  dispatchWorldCaravan,
  quarantineCropBlight,
  serializeAgriTamingForSave,
  trainColonyAnimal,
  type AgriTamingCaravanState,
  type AnimalSpeciesId,
  type AnimalTrainingSkill,
  type ClimateHazardId,
  type ColonyAnimal,
  type CropId,
  type TradeGoodId,
  type WorldQuest,
  type WorldQuestType,
} from '../systems/rimworldAgriTamingCaravans';
import {
  EMP_DELIVERY_CATALOG,
  EMP_DELIVERY_MODES,
  MAX_BUILDINGS_PER_CLUSTER,
  MAX_MECH_CLUSTERS,
  MAX_MECH_WRECKAGES,
  MAX_UNITS_PER_CLUSTER,
  computeColonyClusterEffects,
  createMechanoidClustersState,
  deserializeMechanoidClustersFromSave,
  fireEmpStrikeOnCluster,
  serializeMechanoidClustersForSave,
  type EmpDeliveryMode,
  type MechanoidCluster,
  type MechanoidClustersState,
} from '../systems/rimworldMechanoidClusters';
import {
  IMPERIAL_TITLE_CATALOG,
  MAX_ROYALTY_COLONISTS,
  PSYCAST_CATALOG,
  PSYCAST_IDS,
  SILVER_PER_HONOR,
  awardImperialHonor,
  castTacticalPsycast,
  computeMaxNeuralHeat,
  conductBestowingCeremony,
  createRimworldRoyaltyPsycastsState,
  deserializeRoyaltyPsycastsFromSave,
  getNextImperialTitle,
  registerRoyaltyColonist,
  serializeRoyaltyPsycastsForSave,
  type PsycastId,
  type RimworldRoyaltyPsycastsState,
  type RoyaltyColonistRecord,
} from '../systems/rimworldRoyaltyPsycasts';
import {
  ATOMIZER_POWER_W,
  ATOMIZER_WORK_PER_PACK,
  BAG_POLLUTION_WORK_PER_PACK,
  COMBAT_MECH_CATALOG,
  COMBAT_MECH_TYPE_IDS,
  MAX_COMBAT_MECHS,
  SUBCORE_TIER_CATALOG,
  atomizeWastepacks,
  bagPollutedTerrain,
  computeMechanitorBandwidth,
  craftMechSubcore,
  createBiotechXenogeneticsState,
  deserializeBiotechXenogeneticsFromSave,
  gestateCombatMech,
  getBiotechXenogeneticsDigest,
  serializeBiotechXenogeneticsForSave,
  type CombatMechTypeId,
  type RimworldBiotechXenogeneticsState,
  type SubcoreTierId,
} from '../systems/rimworldBiotechXenogenetics';
import {
  MAX_TRACKED_COLONISTS,
  RITUAL_CATALOG,
  RITUAL_IDS,
  createIdeologyPreceptsState,
  deserializeIdeologyPreceptsFromSave,
  getEnshrinedRelicBonuses,
  getRitualCooldownRemainingDays,
  performIdeologyRitual,
  registerIdeologyColonist,
  serializeIdeologyPreceptsForSave,
  type IdeologyRitualId,
  type RimworldIdeologyPreceptsState,
} from '../systems/rimworldIdeologyPrecepts';
import {
  DIPLOMATIC_ENVOY_MEAL_COST,
  DIPLOMATIC_ENVOY_SILVER_COST,
  FEDERATION_RESOURCE_IDS,
  RIVAL_ARCHETYPES,
  SECESSION_RESOLUTION_METHODS,
  SECESSION_TAX_RELIEF_MIN_VALUE,
  createInitialFederationState,
  dispatchTradeConvoy,
  launchCoalitionRaid,
  resolveSecessionCrisis,
  type CoalitionParticipantCommit,
  type FederationResourceId,
  type FederationState,
  type ResourceManifest,
  type RivalKingdomArchetype,
  type RivalKingdomTarget,
  type SecessionResolutionMethod,
} from '../systems/multiColonyFederation';
import {
  ORBITAL_ITEM_IDS,
  ORBITAL_SHIP_ARCHETYPES,
  POD_LAUNCHER_MAX_RANGE_TILES,
  POD_MISSION_KINDS,
  calculatePodFuelCost,
  createInitialCommsOrbitalPodsState,
  deserializeCommsOrbitalPodsState,
  isShipInOrbit,
  launchTransportPod,
  refuelPodLauncher,
  serializeCommsOrbitalPodsState,
  type ColonyResourceMap as OrbitalResourceMap,
  type CommsOrbitalPodsState,
  type CompactCommsOrbitalPodsSave,
  type OrbitalItemId,
  type OrbitalShipArchetype,
  type PodColonistPassenger,
  type PodMissionKind,
} from '../systems/commsOrbitalPods';
import {
  ANOMALY_STRUCTURE_CATALOG,
  CONTAINMENT_REINFORCEMENT_COST,
  GRAVSHIP_MIN_LAUNCH_HULL_PCT,
  ODYSSEY_LANDMARK_CATALOG,
  ODYSSEY_LANDMARK_IDS,
  REINFORCEMENT_MAX_LEVEL,
  RESOURCE_SILVER_VALUES,
  calculateCellContainmentMetrics,
  calculateGravshipFuelCost,
  createInitialAnomalyOdysseyState,
  deserializeAnomalyOdysseyState,
  getGravshipSpecs,
  installCellAttachment,
  launchGravshipExpedition,
  refuelGravship,
  serializeAnomalyOdysseyState,
  type AnomalyOdysseyState,
  type ColonyResourceMap as AnomalyResourceMap,
  type GravshipCrewMember,
  type OdysseyLandmarkId,
  type SerializedAnomalyOdysseyStateV1,
} from '../systems/anomalyOdysseyFrontier';
import type { FactionId, GameState, Pawn, PawnJob, StructureType, TechId, Tile } from '../types';
import { announce } from '../world/campNews';
import { getActiveFactionCommissions } from '../world/economy';
import {
  buildEchoDynastySummary,
  negotiateEchoCityTreaty,
  type EchoCityProposalKind,
  type EchoCityStance,
  type EchoCityTreatyId,
} from '../world/geopoliticsLegacy17';
import {
  FRONTIER_RELIC_CATALOG,
  FRONTIER_RELIC_IDS,
  fulfillArtisanContract,
  getInstalledRelicsSummary,
  getOpenArtisanContracts,
  installFrontierRelic,
  type ArtisanContractItemKey,
  type FrontierRelicId,
} from '../world/livingWorld';
import {
  ALLIED_AID_COOLDOWN_DAYS,
  ALLIED_AID_MIN_GOODWILL,
  DIPLOMATIC_GIFT_RESOURCES,
  dispatchDiplomaticGift,
  getActiveRaidAttackers,
  requestAlliedAid,
  type DiplomaticGiftResource,
  type WorldDiplomacyState,
} from '../world/world';
import {
  CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES,
  MECHANOID_BOSS_CATALOG,
  MECHANOID_BOSS_IDS,
  VOID_WARD_BIOFERRITE_COST,
  VOID_WARD_SILVER_COST,
  createCrossDlcSynergyState,
  deserializeCrossDlcSynergyFromSave,
  evaluateVoidPsychicResonance,
  performPsychicWardConsecration,
  serializeCrossDlcSynergyForSave,
  summonMechanoidBoss,
  type CrossDlcSynergyState,
  type MechanoidBossId,
  type VoidResonanceMemeId,
} from '../systems/rimworldCrossDlcSynergy';
import {
  FREE_SIM_MINDS_COMPACT_MAX_BYTES,
  MAX_ACTIVE_PROPOSALS,
  MAX_TRACKED_SIM_MINDS,
  SIM_PROPOSAL_CATALOG,
  createFreeThinkingSimMindsState,
  deserializeFreeThinkingSimMindsFromSave,
  resolveSimProposalAutonomously,
  serializeFreeThinkingSimMindsForSave,
  type FreeThinkingSimMindsState,
  type SimColonyTreasury,
} from '../systems/freeThinkingSimMinds';
import {
  CIVILIZATION_WING_CATALOG,
  CIVILIZATION_WING_IDS,
  MULTI_ERA_BIOME_PROFILES,
  MULTI_ERA_COMPACT_SAVE_MAX_BYTES,
  MULTI_ERA_MATERIAL_TIERS,
  MULTI_ERA_MATERIAL_TIER_ORDER,
  commissionWingConstruction,
  createMultiEraArchitectureState,
  deserializeMultiEraArchitectureFromSave,
  evaluateMultiEraCityEvolutionPlan,
  retrofitBiomeThermalInsulation,
  serializeMultiEraArchitectureForSave,
  upgradeColonyArchitecturalTier,
  type CivilizationWingId,
  type MultiEraArchitectureState,
  type MultiEraBiome,
  type MultiEraBossChipInventory,
  type MultiEraMaterialTierId,
  type MultiEraPlanActionKind,
  type MultiEraResourceStockpile,
} from '../systems/architecturalEvolution';
import { mayHarvest } from '../zones';
import { emitLiving, handsFreeActive } from './living';
import { projectOnHold } from './projectWork';
import {
  clearLeaderResearchFocus,
  scoreTechChoicesForColony,
  setLeaderResearchFocus,
} from './research';
import { evaluatePassiveStorage } from './roomDynamics';

const jobs = {
  build: ['builder','construction','Building'],
  cook: ['cook','cooking','Cooking'],
  harvest: ['grower','growing','Harvesting'],
  mine: ['miner','mining','Mining'],
  research: ['researcher','intellectual','Research'],
  chop: ['grower','growing','Chopping'],
} as const;
type Job=keyof typeof jobs;
type Option={job:Job;skill:number;priority:number;count:number};
export type Action={jobType:PawnJob['type'];score:number;reason:string;label:string;adviserSite?:Tile};
export type Brief={day:number;crew:number;meals:number;raw:number;wood:number;steel:number;options:Option[]};
type Session={grant:number; advice?:Advice};
type Profile={skill:number;priority:number;rest:number;food:number};
type Candidate={worker:Pawn;sites:Set<string>;policy:string};
type Entry={worker:Pawn;sites:Tile[]};
type PlanOwner={completed:number;result?:string;until:number};
type Advice=Candidate & {
  owner?:PlanOwner;
  job:Job; until:number; note:string; plan:string;
  started?:{assignment:PawnJob;decision:string;plan:string};
  done?:string;
};
export type AdviceOutcome=
  | {ok:true;actor:string;actorId:string;job:Job;plan:string}
  | {ok:false;blocker:string};
type Proposal={session:Session;time:number;fingerprint:string;request:string;candidates:Candidate[][];profiles:Profile[][]};
const target=(t:Tile)=>JSON.stringify([t.x,t.y,t.blueprint?.projectId,t.blueprint?.structure,t.structure?.type,t.natural]);
function permissions(s:GameState,p:Pawn,job:Job) {
  return JSON.stringify([s.autonomy?.policy,p.roles,p.priorities,job==='research'?s.research.activeTech:null,
    s.kitchen?.order,s.weaponOrders?.items?.map(o=>o.id)]);
}

// The UI keeps the original brief until the reply arrives. A serialized copy,
// another colony and a previous mandate have no authority. Neither object is
// stored on GameState or sent as part of an option.
const sessions=new WeakMap<GameState,Session>();
const proposals=new WeakMap<Brief,Proposal>();
const bounded=(v:number,max=9999,min=0)=>Number.isFinite(v)?Math.max(min,Math.min(max,Math.floor(v))):min;
const local=(p:Pawn)=>p.faction==='colony'&&!p.dead&&isAtCamp(p);
const routine=(type:string):type is Job=>Object.hasOwn(jobs,type);
function routineRole(type:PawnJob['type']):keyof Pawn['roles']|undefined {
  if(routine(type))return jobs[type][0];
  if(type==='sow')return 'grower';
  if(type==='repair')return 'builder';
  if(type==='haul'||type==='clean')return 'hauler';
  return undefined;
}
function scoreCeiling(s:GameState,p:Pawn,bestRole:keyof Pawn['roles']) {
  if((p.priorities?.[bestRole]??2)!==1)return 78;
  const mouths=s.pawns.filter(local).length;
  return s.resources.meal>=mouths*2&&s.resources.wood>(s.autonomy?.policy.reserve??0)?85:78;
}

/** Explain the same safety gate used to generate and accept a shift. */
export function adviceHold(s:GameState) {
  if(!handsFreeActive(s))return 'Turn on Autopilot to use automatic advice.';
  if(s.defense || s.pendingRaidNegotiation || s.pawns.some(p=>
      (p.faction==='raider'||p.faction==='animal')&&!p.dead&&!p.downed&&!p.fleeing))
    return 'Threat nearby. Local AI handles combat and rescue first.';
  if(getColonyIndex(s).fireTiles.length)return 'Fire in camp. Local AI handles the emergency first.';
  if(s.pawns.some(p=>local(p)&&(p.downed || p.bleeding>0)))return 'A resident needs medical attention. Local AI handles care first.';
  if(s.pawns.some(p=>local(p)&&(p.food<15 || p.mentalBreakUntil>s.gameTime)))return 'Local AI is handling urgent needs.';
  if(s.pendingEvent)return 'Waiting for the current event to finish.';
  return '';
}
function calm(s:GameState) { return !adviceHold(s); }

function available(s:GameState,p:Pawn) {
  return availableForAssignment(s,p)&&!p.drafted&&!p.carrying&&p.food>=35&&p.rest>=35&&
    p.hp>=p.maxHp*.5&&!p.aim?.guided&&(p.aim?.until??0)<=s.gameTime&&
    !(p.vacancy&&!p.vacancy.done&&p.vacancy.until>s.gameTime)&&
    !p.mourning?.work&&!p.sewingRequest&&!p.job.shiftPlan&&
    (p.job.type==='idle'||routine(p.job.type));
}

function possible(s:GameState,job:Job) {
  const idx=getColonyIndex(s);
  const q=s.living?.readiness?.quarry;
  switch(job) {
    case 'build': return idx.blueprints.filter(t=>t.blueprint&&!projectOnHold(s,t));
    case 'cook': {
      const mouths=s.pawns.filter(p=>p.faction==='colony'&&!p.dead).length;
      if(s.kitchen?.order || s.resources.raw_food<2 || s.resources.meal>=Math.max(8,mouths*5))return [];
      return [...(idx.structureTiles.campfire??[]),
        ...(idx.structureTiles.stove??[]).filter(t=>getColonyPower(s,t).powered)];
    }
    case 'harvest': return [...new Set([...idx.designations.harvest,...idx.harvestTiles.filter(t=>t.natural==='crop_rice')])]
      .filter(t=>mayHarvest(t)&&readyToHarvest(t));
    case 'mine': return idx.designations.mine.filter(t=>t.designation==='mine'&&
      (t.natural==='rock'||t.natural==='steel_ore')&&(q?.x!==t.x||q.y!==t.y));
    case 'chop': return idx.designations.chop.filter(t=>t.designation==='chop'&&t.natural==='tree');
    case 'research': {
      const tech=TECH_TREE.find(t=>t.id===s.research.activeTech);
      return tech && !s.research.unlocked[tech.id] && !tech.requires?.some(id=>!s.research.unlocked[id])
        ? (idx.structureTiles.research_bench??[]) : [];
    }
  }
}

function inspect(s:GameState) {
  const {meal,raw_food,wood,steel}=s.resources;
  const crew=s.pawns.filter(local);
  const brief:Brief={day:bounded(s.day),crew:bounded(crew.length),meals:bounded(meal),
    raw:bounded(raw_food),wood:bounded(wood),steel:bounded(steel),options:[]};
  const choices:Entry[][]=[];
  if(calm(s))for(const job of Object.keys(jobs) as Job[]) {
    const [role,skill]=jobs[job];
    const workers=crew.filter(p=>available(s,p)&&p.roles[role]&&p.priorities?.[role]!==0);
    if(!workers.length)continue;
    const free=possible(s,job).filter(t=>!t.fire&&t.designation!=='deconstruct'&&
      !crew.some(p=>p.job.type!=='idle'&&p.job.targetX===t.x&&p.job.targetY===t.y));
    if(!free.length)continue;
    const rank=(p:Pawn)=>p.priorities?.[role]??2;
    workers.sort((a,b)=>rank(a)-rank(b)||b.skills[skill]-a.skills[skill]);
    // Keep peers at the best reachable priority. A skilled but lower-priority
    // worker cannot leapfrog the player's work schedule.
    const peers:Entry[]=[];
    for(const worker of workers) {
      if(peers.length && rank(worker)!==rank(peers[0].worker))break;
      const sites=free.filter(t=>canColonyReach(s,worker.x,worker.y,t.x,t.y,true));
      if(!sites.length)continue;
      peers.push({worker,sites});
      if(peers.length===6)break;
    }
    if(!peers.length)continue;
    const {worker,sites}=peers[0];
    const count=job==='cook'?Math.min(sites.length,Math.floor(raw_food/2)):sites.length;
    brief.options.push({job,skill:bounded(worker.skills[skill],20),priority:bounded(rank(worker),4,1),count:bounded(count,9999,1)});
    choices.push(peers);
  }
  // Keep worker identity and exact locations entirely local. Even a changed
  // target with the same aggregate count invalidates a pending reply.
  const fingerprint=JSON.stringify([brief,s.research.activeTech,
    choices.map(([first])=>[first.worker.id,first.sites.map(target)])]);
  return {brief,choices,fingerprint};
}

export function briefFor(s:GameState):Brief {
  const {brief,choices,fingerprint}=inspect(s);
  if(brief.options.length) {
    const grant=s.living!.sessions;
    let session=sessions.get(s);
    if(!session||session.grant!==grant) {
      session={grant};
      sessions.set(s,session);
    }
    const candidates=choices.map((peers,i)=>peers.map(({worker,sites})=>({
      worker,sites:new Set(sites.map(target)),policy:permissions(s,worker,brief.options[i].job),
    })));
    const profiles=choices.map((peers,i)=>peers.map(({worker})=>({
      skill:bounded(worker.skills[jobs[brief.options[i].job][1]],20),
      priority:brief.options[i].priority,rest:bounded(worker.rest,100),food:bounded(worker.food,100),
    })));
    proposals.set(brief,{session,time:s.gameTime,fingerprint,request:JSON.stringify(brief),candidates,profiles});
  }
  return brief;
}

// An optional second tier. Never recompute positions when sending a brief
// or interpreting a reply. Copies expose no game objects or personal details.
export function crewFor(s:GameState,brief:Brief):Profile[][] {
  const proposal=proposals.get(brief);
  if(!proposal||proposal.session!==sessions.get(s)||proposal.session.grant!==s.living?.sessions||
    !calm(s)||!(s.gameTime>=proposal.time&&s.gameTime-proposal.time<=50)||
    JSON.stringify(brief)!==proposal.request)return [];
  return proposal.profiles.map(row=>row.map(profile=>({...profile})));
}

// A standing priority can outlive the jobs on screen. It is local to one
// Autopilot grant, never a permission to create new work or spend resources.
type Focus={job:Job;worker:Pawn;grant:number;until:number;reason:string;plan:string;decision:string;changes:number};
const focuses=new WeakMap<GameState,Focus>();
const future=new WeakMap<Brief,{s:GameState;at:number;grant:number;roster:Pawn[][];snapshot:string}>();
export function planningBrief(s:GameState){
  const index=getColonyIndex(s);
  const residents=s.pawns.filter(p=>availableForAssignment(s,p)&&!p.drafted);
  const count=residents.length;
  const r=s.resources;
  const brief:Brief={day:bounded(s.day),crew:bounded(count),meals:bounded(r.meal),raw:bounded(r.raw_food),
    wood:bounded(r.wood),steel:bounded(r.steel),options:[]};
  const roster:Pawn[][]=[],profiles:Profile[][]=[];
  if(calm(s)&&count){
    const gap=Math.max(0,count-index.shelteredBeds);
    const needs:Record<Job,number>={
      build:index.blueprints.length+gap*4+index.damagedStructures.length+
        (s.weaponOrders?.items?.length??0)+residents.filter(p=>p.sewingRequest).length,
      cook:Math.max(0,count*5-r.meal),
      harvest:index.growTiles.length+index.harvestTiles.length+Math.max(0,count*3-r.raw_food),
      mine:index.designations.mine.length+Math.ceil(Math.max(0,40-r.steel)/8),
      research:s.research.activeTech&&!s.research.unlocked[s.research.activeTech]?3:0,
      chop:index.designations.chop.length+Math.ceil(Math.max(0,Math.max(80,s.autonomy?.policy.reserve??0)-r.wood)/TREE_WOOD)
    };
    for(const job of Object.keys(jobs) as Job[]){
      const [role,skill]=jobs[job];
      const rank=(p:Pawn)=>p.priorities?.[role]??2;
      const all=residents.filter(p=>p.roles[role]&&rank(p)>0&&!p.aim?.guided)
        .sort((a,b)=>rank(a)-rank(b)||b.skills[skill]-a.skills[skill]);
      if(!all.length)continue;
      const peers=all.filter(p=>rank(p)===rank(all[0])).slice(0,6);
      const priority=bounded(rank(peers[0]),4,1);
      const stats=peers.map(p=>({priority,skill:bounded(p.skills[skill],20),food:bounded(p.food,100),rest:bounded(p.rest,100)}));
      roster.push(peers);profiles.push(stats);
      brief.options.push({job,priority,skill:stats[0].skill,count:Math.max(1,bounded(needs[job]+1))});
    }
    future.set(brief,{s,at:s.gameTime,grant:s.living!.sessions,roster,snapshot:JSON.stringify(brief)});
  }
  return {brief,profiles};
}
function hasStrategicCouncilScope(s:GameState):boolean{
  const idx=getColonyIndex(s);
  const counts=idx.structureCounts;
  const hasDistricts=
    (counts.forge??0)+(counts.mill??0)+(counts.loom??0)+(counts.sewing_table??0)+(counts.herb_bench??0)+
    (counts.tavern_bar??0)+(counts.hearth_cafe??0)+(counts.game_hall??0)>0 ||
    idx.rooms.size>0 ||
    idx.blueprints.length>0;
  const hasPendingStorylet=peekStoryletDirectorState(s)?.activeStorylet?.status==='pending';
  const hasConfiguredQuotas=Object.keys(s.autoIndustry?.quotas??{}).length>0;
  return hasDistricts||hasPendingStorylet||hasConfiguredQuotas;
}
/**
 * Safe strategic review fallback when direct & routine planning yields fewer than 2 work roles,
 * yet the colony has active districts, pending storylets, or configured quotas plus >= 1 active role.
 */
export function strategicFallbackBrief(s:GameState):{brief:Brief;profiles:Profile[][];strategicReview:boolean}|null{
  if(!calm(s))return null;
  const plan=planningBrief(s);
  if(plan.brief.options.length>=2){
    return {...plan,strategicReview:false};
  }
  if(plan.brief.options.length===1&&hasStrategicCouncilScope(s)){
    return {...plan,strategicReview:true};
  }
  return null;
}
export function adoptFocusResult(s:GameState,brief:Brief,choice:number,reason:string,worker=0,meta?:CouncilDecisionMeta):AdviceOutcome{
  const f=future.get(brief);future.delete(brief);
  const proposedJob=Number.isSafeInteger(choice)&&choice>=0&&brief?.options?.[choice]?.job
    ? brief.options[choice].job : 'invalid';
  const provider=meta?.provider??'local';
  const leaderModel=meta?.leaderModel??'local-validator';
  const leaderTokens=meta?.leaderTokens??estimateSingleCallTokens('leader',brief?.options?.length??2);
  const reject=(blocker:string):AdviceOutcome=>{
    recordCouncilFeed(s,{role:'leader',provider,model:leaderModel,proposal:'priority:'+proposedJob,status:'rejected',reason:blocker,estTokens:leaderTokens},meta?.secrets);
    return {ok:false,blocker};
  };
  const hold=adviceHold(s);
  if(hold)return reject(hold);
  if(!f||f.s!==s||f.grant!==s.living?.sessions)return reject('Autopilot session changed. Local AI kept control.');
  if(s.gameTime<f.at||s.gameTime-f.at>SECONDS_PER_DAY*2)return reject('Priority suggestion expired before arrival. Local AI kept control.');
  if(!Number.isInteger(choice)||!Number.isInteger(worker)||f.snapshot!==JSON.stringify(brief))
    return reject('Brief changed before reply arrived. Local AI kept control.');
  const o=brief.options[choice],p=f.roster[choice]?.[worker];
  if(!p||!o||!s.pawns.includes(p)||!availableForAssignment(s,p)||p.drafted||p.aim?.guided)
    return reject('Chosen worker is no longer available. Local AI kept control.');
  const role=jobs[o.job][0];
  if(!p.roles[role]||(p.priorities?.[role]??2)!==o.priority)
    return reject('Worker role or priority changed. Local AI kept control.');
  const plan='priority-'+f.grant+'-'+s.living!.serial;
  const why=sanitizeCouncilText(reason,150,meta?.secrets);
  const decision=emitLiving(s,{kind:'decision',actor:p.id,action:'adviser',plan,choice:o.job,why:'Standing priority approved for this session.',
    text:p.name+' will lead '+jobs[o.job][2].toLowerCase()+' as work opens up.'});
  sessions.delete(s);
  focuses.set(s,{job:o.job,worker:p,until:s.gameTime+3*SECONDS_PER_DAY,grant:f.grant,decision,reason:why,plan,changes:0});
  const dirOut=meta?.directives?applyCivDirectives(s,meta.directives,meta):undefined;
  const hasCrewModel=Boolean(meta?.crewModel&&meta.crewModel!=='local');
  const rawCrewVoice=meta?.crewSpeech&&!meta.crewFallback
    ? meta.crewSpeech
    : hasCrewModel
      ? buildCharacterfulCrewSpeech(s,p,o.job,meta?.secrets)
      : undefined;
  let spokenCrew:string|undefined;
  if(rawCrewVoice){
    const canBubble=!p.speechBubble||p.speechBubble.icon!=='👑'||p.speechBubble.until<=s.gameTime;
    spokenCrew=canBubble
      ? applyCrewSpeechBubble(s,p,rawCrewVoice,meta?.secrets)
      : sanitizeSpeechBubbleText(stripInternalIds(rawCrewVoice,s),95,meta?.secrets)||undefined;
    if(spokenCrew){
      emitLiving(s,{
        kind:'fact',
        actor:p.id,
        action:'crew_speech',
        plan:`crew-speech-${f.grant}-${s.living!.serial}`,
        text:`${p.name} said: "${spokenCrew}"`,
        x:Math.floor(p.x),
        y:Math.floor(p.y),
      });
    }
  }
  recordCouncilFeed(s,{
    role:'leader',provider,model:leaderModel,proposal:'priority:'+o.job+' -> '+p.name,
    status:'applied',reason:why||'Standing priority approved.',estTokens:leaderTokens,
    ...(dirOut?.strategicNote?{strategicNote:dirOut.strategicNote}:{}),
    ...(dirOut?.summary?{directiveSummary:dirOut.summary}:{}),
    ...(dirOut?.leaderSpeech?{speech:dirOut.leaderSpeech}:{}),
  },meta?.secrets);
  if(hasCrewModel){
    recordCouncilFeed(s,{
      role:'crew',provider,model:meta!.crewModel!,proposal:'priority:'+o.job+' -> '+p.name,
      status:meta?.crewFallback?'fallback':'applied',
      reason:meta?.crewReason||(meta?.crewFallback?'Crew model unavailable or capped. Local AI selected worker.':'Selected lead resident.'),
      estTokens:meta?.crewTokens??(meta?.crewFallback?0:estimateSingleCallTokens('crew',2)),
      ...(spokenCrew?{speech:spokenCrew}:{}),
    },meta?.secrets);
  }
  return {ok:true,actor:p.name,actorId:p.id,job:o.job,plan};
}
export function adoptFocus(s:GameState,brief:Brief,choice:number,reason:string,worker=0){
  const res=adoptFocusResult(s,brief,choice,reason,worker);
  return res.ok?res.actor:undefined;
}
function focus(s:GameState){
  const f=focuses.get(s);
  if(!f)return;
  if(!handsFreeActive(s)||s.gameTime>=f.until||f.grant!==s.living?.sessions||
    f.worker.dead||!s.pawns.includes(f.worker)||!f.worker.roles[jobs[f.job][0]]||
    f.worker.priorities?.[jobs[f.job][0]]===0){focuses.delete(s);return}
  return f;
}
export function focusLabel(s:GameState){
  const f=focus(s);
  return f?jobs[f.job][2]+' · '+f.worker.name+' · '+(f.changes?f.changes+' assignments changed':'Standing priority'):'';
}
function weighFocus(s:GameState,p:Pawn,options:Action[]){
  const f=focus(s);
  if(!f||!calm(s)||!available(s,p)||options.length<2||s.kitchen?.order||s.weaponOrders?.items?.length)return;
  const best=options.reduce((a,b)=>a.score>b.score?a:b);
  const bestRole=routineRole(best.jobType);
  if(!bestRole)return;
  const ceiling=scoreCeiling(s,p,bestRole);
  if(best.score>=ceiling)return;
  const offer=options.find(a=>a.jobType===f.job||(f.job==='harvest'&&a.jobType==='sow'));
  const role=jobs[f.job][0];
  if(!offer||offer===best||!p.roles[role]||p.priorities?.[role]===0||
    (p.priorities?.[role]??2)>(p.priorities?.[bestRole]??2))return;
  const bonus=f.worker===p?14:5;
  const nextScore=Math.min(ceiling,offer.score+bonus);
  if(nextScore<=best.score)return;
  offer.score=nextScore;
  return (chosen:Action)=>{
    if(chosen!==offer)return;
    f.changes++;
    offer.reason+=' · colony priority led by '+f.worker.name;
    emitLiving(s,{kind:'effect',actor:p.id,decision:f.decision,plan:f.plan,action:'adviser',
      text:p.name+' took '+offer.label+' for the crew.',before:best.label,after:offer.label,target:f.job,
      x:p.job.targetX,y:p.job.targetY});
  };
}

export function clearAdvice(s:GameState) {
  focuses.delete(s);
  sessions.delete(s);
  civDirectors.delete(s);
  clearLeaderResearchFocus(s);
}

export function acceptAdvice(s:GameState,brief:Brief,choice:number,reason:string):boolean {
  return acceptOutcome(s,brief,choice,reason,false,0).ok;
}

// A live reply may arrive after unrelated work changed the stock ledger or
// reordered the menu. The index always denotes the original job.
export function acceptLiveAdvice(s:GameState,brief:Brief,choice:number,reason:string,worker=0):boolean {
  return acceptOutcome(s,brief,choice,reason,true,worker).ok;
}

export function acceptLiveAdviceResult(s:GameState,brief:Brief,choice:number,reason:string,worker=0,meta?:CouncilDecisionMeta):AdviceOutcome {
  return acceptOutcome(s,brief,choice,reason,true,worker,meta);
}

// Ownership is session-local. A plan can neither clear a subsequent one-off
// suggestion nor claim its result, even if the two display labels match.
export function acceptPlanAdvice(s:GameState,brief:Brief,choice:number,reason:string,worker:number,owner:PlanOwner){
  if(!acceptLiveAdvice(s,brief,choice,reason,worker))return false;
  const a=sessions.get(s)!.advice!;
  a.owner=owner;
  a.until=Math.min(a.until,owner.until);
  return true;
}
export function planAdviceStatus(s:GameState,owner:PlanOwner){
  const a=currentAdvice(s);
  if(a)return {ours:a.owner===owner,worker:a.worker,job:a.job,started:!!a.started,done:!!a.done};
}

function acceptOutcome(s:GameState,brief:Brief,choice:number,reason:string,live:boolean,worker:number,meta?:CouncilDecisionMeta):AdviceOutcome {
  const proposal=proposals.get(brief);
  proposals.delete(brief);
  const proposedJob=Number.isSafeInteger(choice)&&choice>=0&&brief?.options?.[choice]?.job
    ? brief.options[choice].job : 'invalid';
  const provider=meta?.provider??'local';
  const leaderModel=meta?.leaderModel??'local-validator';
  const leaderTokens=meta?.leaderTokens??estimateSingleCallTokens('leader',brief?.options?.length??2);
  const reject=(blocker:string):AdviceOutcome=>{
    recordCouncilFeed(s,{role:'leader',provider,model:leaderModel,proposal:proposedJob,status:'rejected',reason:blocker,estTokens:leaderTokens},meta?.secrets);
    return {ok:false,blocker};
  };
  const hold=adviceHold(s);
  if(hold)return reject(hold);
  if(!proposal || proposal.session!==sessions.get(s) || proposal.session.grant!==s.living?.sessions)
    return reject('Autopilot session changed or another decision took precedence. Local AI kept control.');
  if(!(s.gameTime>=proposal.time&&s.gameTime-proposal.time<=(live?50:30)))
    return reject('Suggestion expired before reply arrived. Local AI kept control.');
  if(!Number.isSafeInteger(choice) || choice<0 || !Number.isSafeInteger(worker) || worker<0 ||
      typeof reason!=='string' || !reason.trim() || JSON.stringify(brief)!==proposal.request)
    return reject('Invalid or modified suggestion rejected. Local AI kept control.');
  const option=brief.options[choice];
  const candidate=proposal.candidates[choice]?.[worker];
  if(!option||!candidate||candidate.policy!==permissions(s,candidate.worker,option.job))
    return reject('Work roles or colony policy changed. Local AI kept control.');
  const current=inspect(s);
  const index=current.brief.options.findIndex(o=>o.job===option.job);
  const entry=current.choices[index]?.find(c=>c.worker===candidate.worker);
  if(!entry||!entry.sites.some(t=>candidate.sites.has(target(t))))
    return reject('Target work was already claimed or worker became busy. Local AI kept control.');
  if(!live&&proposal.fingerprint!==current.fingerprint)
    return reject('Colony conditions changed since brief was prepared. Local AI kept control.');
  if(live) {
    const now=current.brief;
    const reserve=s.autonomy?.policy.reserve??0;
    if(now.meals<now.crew*2 || now.wood<reserve ||
      (brief.steel>=30&&now.steel<30) || (brief.raw>=2&&now.raw<2))
      return reject('Colony reserves dropped while waiting. Local AI protected essentials.');
  }
  const note=sanitizeCouncilText(reason,160,meta?.secrets);
  if(!note)return reject('Suggestion reason was empty. Local AI kept control.');
  const plan='adviser-'+proposal.session.grant+'-'+(s.living?.serial??0);
  focuses.delete(s);
  // Rotate the session object so outstanding replies cannot supersede this choice.
  sessions.set(s,{grant:proposal.session.grant,advice:{job:option.job,note,plan,
    ...candidate,until:s.gameTime+SECONDS_PER_DAY}});
  const dirOut=meta?.directives?applyCivDirectives(s,meta.directives,meta):undefined;
  const hasCrewModel=Boolean(meta?.crewModel&&meta.crewModel!=='local');
  const rawCrewVoice=meta?.crewSpeech&&!meta.crewFallback
    ? meta.crewSpeech
    : hasCrewModel&&meta?.crewFallback
      ? buildCharacterfulCrewSpeech(s,candidate.worker,option.job,meta?.secrets)
      : undefined;
  let spokenCrew:string|undefined;
  if(rawCrewVoice){
    const canBubble=!candidate.worker.speechBubble||candidate.worker.speechBubble.icon!=='👑'||candidate.worker.speechBubble.until<=s.gameTime;
    spokenCrew=canBubble
      ? applyCrewSpeechBubble(s,candidate.worker,rawCrewVoice,meta?.secrets)
      : sanitizeSpeechBubbleText(stripInternalIds(rawCrewVoice,s),95,meta?.secrets)||undefined;
    if(spokenCrew){
      emitLiving(s,{
        kind:'fact',
        actor:candidate.worker.id,
        action:'crew_speech',
        plan:`crew-speech-${proposal.session.grant}-${s.living?.serial??0}`,
        text:`${candidate.worker.name} said: "${spokenCrew}"`,
        x:Math.floor(candidate.worker.x),
        y:Math.floor(candidate.worker.y),
      });
    }
  }
  recordCouncilFeed(s,{
    role:'leader',provider,model:leaderModel,proposal:option.job+' -> '+candidate.worker.name,
    status:'applied',reason:note,estTokens:leaderTokens,
    ...(dirOut?.strategicNote?{strategicNote:dirOut.strategicNote}:{}),
    ...(dirOut?.summary?{directiveSummary:dirOut.summary}:{}),
    ...(dirOut?.leaderSpeech?{speech:dirOut.leaderSpeech}:{}),
  },meta?.secrets);
  if(hasCrewModel){
    recordCouncilFeed(s,{
      role:'crew',provider,model:meta!.crewModel!,proposal:option.job+' -> '+candidate.worker.name,
      status:meta?.crewFallback?'fallback':'applied',
      reason:meta?.crewReason||(meta?.crewFallback?'Crew model unavailable or capped. Local AI selected worker.':'Selected qualified resident.'),
      estTokens:meta?.crewTokens??(meta?.crewFallback?0:estimateSingleCallTokens('crew',2)),
      ...(spokenCrew?{speech:spokenCrew}:{}),
    },meta?.secrets);
  }
  return {ok:true,actor:candidate.worker.name,actorId:candidate.worker.id,job:option.job,plan};
}

function currentAdvice(s:GameState) {
  const session=sessions.get(s);
  if(!session?.advice)return;
  const a=session.advice;
  if(!handsFreeActive(s)||session.grant!==s.living?.sessions||s.gameTime>=a.until||
     !s.pawns.includes(a.worker)||a.worker.dead||(!a.done&&a.started&&a.worker.job!==a.started.assignment)) {
    clearAdvice(s);
    return;
  }
  return a;
}

export function adviceLabel(s:GameState) {
  const a=currentAdvice(s);
  if(!a)return;
  const status=a.done??(jobs[a.job][2]+(a.started?' in progress':' suggested')+' · '+a.note);
  return a.worker.name+' · '+status;
}

// A mobile plan is an order of preferences, not an order to work. Compare
// the *current* alternatives before a shift starts. A busy peer is not an
// applicant for this shift, but its higher manual role priority still counts.
export function planOpportunity(s:GameState,p:Pawn,options:Action[],order:Job[],pick:(row:Profile[])=>number){
  if(options.length<2||!calm(s)||!available(s,p)||s.kitchen?.order||s.weaponOrders?.items?.length)return;
  const best=options.reduce((x,y)=>y.score>x.score?y:x);
  if(!routine(best.jobType))return;
  const ceiling=scoreCeiling(s,p,jobs[best.jobType][0]);
  if(best.score>=ceiling)return;
  const priority=(j:Job)=>p.priorities?.[jobs[j][0]]??2;
  const rank=priority(best.jobType);
  // If the locally winning job already has precedence, leave the choice
  // untouched. Never claim credit for an assignment we did not change.
  const limit=order.indexOf(best.jobType);
  const candidates=order.slice(0,limit<0?order.length:limit).filter(j=>{
    const offer=options.find(o=>o.jobType===j);
    return offer?.adviserSite&&Math.min(ceiling,offer.score+10)>best.score&&priority(j)>0&&priority(j)<=rank;
  });
  if(!candidates.length)return;
  const brief=briefFor(s),proposal=proposals.get(brief);
  if(!proposal||brief.meals<brief.crew*2||brief.wood<(s.autonomy?.policy.reserve??0))return;
  const rows=crewFor(s,brief);
  for(const job of candidates){
    const index=brief.options.findIndex(o=>o.job===job);
    if(index<0||!rows[index])continue;
    const peers=proposal.candidates[index];
    const indices=peers.map((_,i)=>i).filter(i=>peers[i].worker===p||peers[i].worker.job.type==='idle');
    if(!indices.length)continue;
    const worker=indices[pick(indices.map(i=>rows[index][i]))];
    const candidate=peers[worker];
    const site=options.find(o=>o.jobType===job)!.adviserSite!;
    if(candidate?.worker===p&&candidate.sites.has(target(site)))return {brief,index,job,worker};
  }
}

// Re-rank only offers already made by the normal scheduler. No direct command,
// no designation or permission changes, and no bonus to an emergency task.
export function weighAdvice(s:GameState,p:Pawn,options:Action[]) {
  const a=currentAdvice(s);
  if(!a)return weighFocus(s,p,options) ?? weighCivDirectives(s,p,options);
  if(a.worker!==p||a.started||a.done||!calm(s)||!available(s,p)||s.kitchen?.order||
     s.weaponOrders?.items?.length||options.length<2)return weighCivDirectives(s,p,options);
  const best=options.reduce((x,y)=>y.score>x.score?y:x);
  const offer=options.find(o=>o.jobType===a.job&&(!o.adviserSite||a.sites.has(target(o.adviserSite))));
  if(!offer||offer===best||!routine(best.jobType))return weighCivDirectives(s,p,options);
  const [role]=jobs[a.job];
  const [competing]=jobs[best.jobType];
  const ceiling=scoreCeiling(s,p,competing);
  const nextScore=Math.min(ceiling,offer.score+10);
  if(best.score>=ceiling||nextScore<=best.score)return weighCivDirectives(s,p,options);
  if(!p.roles[role]||p.priorities?.[role]===0||
     (p.priorities?.[role]??2)>(p.priorities?.[competing]??2))return weighCivDirectives(s,p,options);
  const {brief,choices}=inspect(s);
  const peers=choices[brief.options.findIndex(o=>o.job===a.job)];
  const entry=peers?.find(c=>c.worker===p);
  if(!entry || a.policy!==permissions(s,p,a.job) ||
    !(offer.adviserSite?a.sites.has(target(offer.adviserSite)):entry.sites.some(t=>a.sites.has(target(t)))))return weighCivDirectives(s,p,options);
  offer.score=nextScore;
  return (winner:Action)=>{
    if(winner!==offer||!entry.sites.some(t=>p.job.targetX===t.x&&p.job.targetY===t.y&&a.sites.has(target(t))))return;
    const plan=a.plan||'adviser-'+s.living!.sessions+'-'+s.living!.serial;
    const decision=emitLiving(s,{kind:'decision',actor:p.id,plan,action:'adviser',choice:a.job,
      alternative:best.label,why:a.owner?'The player’s shift plan favored this close choice.':'The player accepted a suggestion for one routine job.',
      text:p.name+' chose '+jobs[a.job][2].toLowerCase()+' over '+(best.jobType==='build'?'building':best.label.toLowerCase())+'.',
      x:p.job.targetX,y:p.job.targetY});
    a.started={assignment:p.job,decision,plan};
    offer.reason+=' · one player-approved suggestion';
  };
}

export function finishAdvice(s:GameState,p:Pawn,job:Job) {
  const a=currentAdvice(s);
  if(!a?.started||a.done||a.worker!==p||a.job!==job||p.job.type!==job)return;
  const {plan,decision}=a.started;
  const result={build:'One structure built',cook:'One meal cooked',mine:'One deposit mined',
    harvest:'One harvest gathered',chop:TREE_WOOD+' wood gathered',research:'Research advanced'}[job];
  a.done=result+' · suggestion fulfilled';
  const text=p.name+' followed the suggestion. '+result+'.';
  if(a.owner){
    a.owner.completed++;
    a.owner.result=text;
  }
  emitLiving(s,{kind:'effect',actor:p.id,plan,decision,action:'adviser',target:job,
    before:'In progress',after:result,text,
    x:p.job.targetX,y:p.job.targetY});
}

// ---------------------------------------------------------------------------
// Hybrid LLM Council — Multi-Provider Adapters, Endpoint Guard, Cost & Feed
// ---------------------------------------------------------------------------

export type CouncilProviderId = 'openai' | 'gemini' | 'anthropic' | 'custom_bridge';

export interface CouncilModelOption {
  slug: string;
  display_name: string;
  tier: 'leader' | 'crew' | 'both';
  inputUsdPer1M: number;
  outputUsdPer1M: number;
}

export interface ProviderPreset {
  id: CouncilProviderId;
  label: string;
  shortLabel: string;
  defaultEndpoint: string;
  officialHost?: string;
  requiresKey: boolean;
  allowsCustomEndpoint: boolean;
  keyPrefixHint: string;
  keyPlaceholder: string;
  authHeader: 'bearer' | 'x-api-key' | 'x-goog-api-key';
  wireFormat: 'openai_responses' | 'openai_chat' | 'gemini_generate' | 'anthropic_messages';
  privacyNote: string;
  billingNote: string;
  leaderModels: CouncilModelOption[];
  crewModels: CouncilModelOption[];
  defaultLeader: string;
  defaultCrew: string;
}

export const PROVIDER_PRESETS: Record<CouncilProviderId, ProviderPreset> = {
  openai: {
    id: 'openai',
    label: 'OpenAI',
    shortLabel: 'OpenAI',
    defaultEndpoint: 'https://api.openai.com/v1/responses',
    officialHost: 'api.openai.com',
    requiresKey: true,
    allowsCustomEndpoint: false,
    keyPrefixHint: 'sk-...',
    keyPlaceholder: 'sk-...',
    authHeader: 'bearer',
    wireFormat: 'openai_responses',
    privacyNote: 'Use a restricted personal key on a trusted device. Sent only to api.openai.com in Authorization header and kept only in memory for this tab.',
    billingNote: 'Uses your paid OpenAI API balance (separate from ChatGPT subscriptions).',
    leaderModels: [
      { slug: 'gpt-5.4-mini', display_name: 'GPT-5.4 Mini (Strategic)', tier: 'both', inputUsdPer1M: 0.40, outputUsdPer1M: 1.60 },
      { slug: 'gpt-4.1', display_name: 'GPT-4.1 (Deep Leader)', tier: 'leader', inputUsdPer1M: 2.00, outputUsdPer1M: 8.00 },
      { slug: 'gpt-4o', display_name: 'GPT-4o', tier: 'leader', inputUsdPer1M: 2.50, outputUsdPer1M: 10.00 },
      { slug: 'gpt-4o-mini', display_name: 'GPT-4o Mini', tier: 'both', inputUsdPer1M: 0.15, outputUsdPer1M: 0.60 },
    ],
    crewModels: [
      { slug: 'gpt-4o-mini', display_name: 'GPT-4o Mini (Fast Crew)', tier: 'both', inputUsdPer1M: 0.15, outputUsdPer1M: 0.60 },
      { slug: 'gpt-5.4-nano', display_name: 'GPT-5.4 Nano (Ultra-Light)', tier: 'crew', inputUsdPer1M: 0.10, outputUsdPer1M: 0.40 },
      { slug: 'gpt-4.1-mini', display_name: 'GPT-4.1 Mini', tier: 'crew', inputUsdPer1M: 0.40, outputUsdPer1M: 1.60 },
    ],
    defaultLeader: 'gpt-5.4-mini',
    defaultCrew: 'gpt-4o-mini',
  },
  gemini: {
    id: 'gemini',
    label: 'Google Gemini',
    shortLabel: 'Gemini',
    defaultEndpoint: 'https://generativelanguage.googleapis.com/v1beta/models',
    officialHost: 'generativelanguage.googleapis.com',
    requiresKey: true,
    allowsCustomEndpoint: false,
    keyPrefixHint: 'AIza...',
    keyPlaceholder: 'AIza...',
    authHeader: 'x-goog-api-key',
    wireFormat: 'gemini_generate',
    privacyNote: 'Sent only to generativelanguage.googleapis.com via x-goog-api-key header (never in the URL). Kept only in tab memory until disconnected or reloaded.',
    billingNote: 'Uses your Google AI Studio / Gemini API quota (separate from consumer Gemini plans).',
    leaderModels: [
      { slug: 'gemini-2.5-pro', display_name: 'Gemini 2.5 Pro (Strategic)', tier: 'leader', inputUsdPer1M: 1.25, outputUsdPer1M: 10.00 },
      { slug: 'gemini-2.5-flash', display_name: 'Gemini 2.5 Flash (Balanced)', tier: 'both', inputUsdPer1M: 0.30, outputUsdPer1M: 2.50 },
    ],
    crewModels: [
      { slug: 'gemini-2.5-flash', display_name: 'Gemini 2.5 Flash', tier: 'both', inputUsdPer1M: 0.30, outputUsdPer1M: 2.50 },
      { slug: 'gemini-2.5-flash-lite', display_name: 'Gemini 2.5 Flash-Lite (Fast Crew)', tier: 'crew', inputUsdPer1M: 0.10, outputUsdPer1M: 0.40 },
    ],
    defaultLeader: 'gemini-2.5-pro',
    defaultCrew: 'gemini-2.5-flash-lite',
  },
  anthropic: {
    id: 'anthropic',
    label: 'Anthropic',
    shortLabel: 'Anthropic',
    defaultEndpoint: 'https://api.anthropic.com/v1/messages',
    officialHost: 'api.anthropic.com',
    requiresKey: true,
    allowsCustomEndpoint: false,
    keyPrefixHint: 'sk-ant-...',
    keyPlaceholder: 'sk-ant-...',
    authHeader: 'x-api-key',
    wireFormat: 'anthropic_messages',
    privacyNote: 'Sent only to api.anthropic.com via x-api-key header. Kept only in tab memory and never saved to colony exports or logs.',
    billingNote: 'Uses your Anthropic Console API credit (separate from Claude Pro/Max consumer plans).',
    leaderModels: [
      { slug: 'claude-sonnet-4-5', display_name: 'Claude Sonnet 4.5 (Strategic)', tier: 'leader', inputUsdPer1M: 3.00, outputUsdPer1M: 15.00 },
      { slug: 'claude-3-7-sonnet-20250219', display_name: 'Claude 3.7 Sonnet', tier: 'leader', inputUsdPer1M: 3.00, outputUsdPer1M: 15.00 },
    ],
    crewModels: [
      { slug: 'claude-haiku-4-5', display_name: 'Claude Haiku 4.5 (Fast Crew)', tier: 'crew', inputUsdPer1M: 0.80, outputUsdPer1M: 4.00 },
      { slug: 'claude-3-5-haiku-20241022', display_name: 'Claude 3.5 Haiku', tier: 'crew', inputUsdPer1M: 0.80, outputUsdPer1M: 4.00 },
    ],
    defaultLeader: 'claude-sonnet-4-5',
    defaultCrew: 'claude-haiku-4-5',
  },
  custom_bridge: {
    id: 'custom_bridge',
    label: 'Local / Subscription Bridge',
    shortLabel: 'Bridge',
    defaultEndpoint: 'http://127.0.0.1:11434/v1/chat/completions',
    requiresKey: false,
    allowsCustomEndpoint: true,
    keyPrefixHint: 'Optional bearer token',
    keyPlaceholder: 'Optional bridge bearer token',
    authHeader: 'bearer',
    wireFormat: 'openai_chat',
    privacyNote: 'Connects only to HTTPS endpoints or localhost/127.0.0.1 bridges. Private LAN, cloud metadata, and non-HTTP schemes are blocked.',
    billingNote: 'Uses your own local model runner (Ollama / LM Studio) or OpenAI-compatible subscription bridge.',
    leaderModels: [
      { slug: 'bridge-leader-auto', display_name: 'Bridge Leader (Auto)', tier: 'leader', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'qwen2.5:14b', display_name: 'Qwen 2.5 14B (Local)', tier: 'leader', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'llama3.3:8b', display_name: 'Llama 3.3 8B (Local)', tier: 'both', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'gpt-4o-mini', display_name: 'GPT-4o Mini (Bridge)', tier: 'both', inputUsdPer1M: 0, outputUsdPer1M: 0 },
    ],
    crewModels: [
      { slug: 'bridge-crew-fast', display_name: 'Bridge Crew (Fast)', tier: 'crew', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'qwen2.5:7b', display_name: 'Qwen 2.5 7B (Local)', tier: 'crew', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'llama3.2:3b', display_name: 'Llama 3.2 3B (Local)', tier: 'crew', inputUsdPer1M: 0, outputUsdPer1M: 0 },
      { slug: 'gpt-4o-mini', display_name: 'GPT-4o Mini (Bridge)', tier: 'both', inputUsdPer1M: 0, outputUsdPer1M: 0 },
    ],
    defaultLeader: 'bridge-leader-auto',
    defaultCrew: 'bridge-crew-fast',
  },
};

export type CouncilFeedStatus = 'applied' | 'rejected' | 'fallback';

export interface CouncilFeedEntry {
  id: string;
  at: number;
  role: 'leader' | 'crew';
  provider: CouncilProviderId | 'local';
  model: string;
  proposal: string;
  status: CouncilFeedStatus;
  reason: string;
  estTokens: number;
  strategicNote?: string;
  directiveSummary?: string;
  speech?: string;
}

export interface CouncilDecisionMeta {
  provider: CouncilProviderId | 'local';
  leaderModel: string;
  leaderTokens?: number;
  crewModel?: string;
  crewTokens?: number;
  crewReason?: string;
  crewSpeech?: string;
  crewFallback?: boolean;
  directives?: LeaderCivDirectives;
  secrets?: string[];
}

export const COUNCIL_FEED_MAX = 12;

// Transient ring buffer stored off GameState so it NEVER bloats saves or chronicles.
const councilFeeds = new WeakMap<GameState, CouncilFeedEntry[]>();
let councilFeedSeq = 0;

/** Scrub control characters, bidi overrides, and any API key/token fragments. */
export function sanitizeCouncilText(raw: string, maxLen = 140, extraSecrets?: string[]): string {
  if (typeof raw !== 'string') return '';
  let text = raw.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, ' ');
  if (extraSecrets) {
    for (const secret of extraSecrets) {
      const trimmed = typeof secret === 'string' ? secret.trim() : '';
      if (trimmed.length >= 6 && text.includes(trimmed)) {
        text = text.split(trimmed).join('[redacted-key]');
      }
    }
  }
  text = text
    .replace(/\bsk-(?:proj-|ant-|svcacct-)?[a-zA-Z0-9_-]{8,}\b/gi, '[redacted-key]')
    .replace(/\bAIza[0-9A-Za-z_-]{12,}\b/g, '[redacted-key]')
    .replace(/\bBearer\s+[a-zA-Z0-9._-]{8,}\b/gi, 'Bearer [redacted]')
    .replace(/\b(?:api[_-]?key|x-api-key|x-goog-api-key|access[_-]?token|secret[_-]?key)\s*[:=]\s*[^\s,;]{6,}/gi, '[redacted-secret]');
  return text.replace(/\s+/g, ' ').trim().slice(0, maxLen);
}

const RAW_INTERNAL_ID_RE =
  /\b(?:col|pawn|practice|proj|project|plan|life|story|storylet|st|hl|off|echo|cf|ord|order|task|job|item|adviser|priority|mandate|council|ent|mem|rel|quest|node|exp|artisan|w\d+)[-_][a-zA-Z0-9._-]+\b/gi;

const RAW_SLUG_ID_RE =
  /\b(?:open_hearth_hospitality|double_watch_shifts|guild_craft_standards|festival_charter|harvest_feast|victory_toast|winter_hearth|founding_day|production_hall|hearth_cafe|tavern_bar|game_hall|mutual_trade_pact|federation_charter|request_emergency_aid|frontier_hospitality|iron_guild_oath|hearth_storytellers|vigilant_militia|forgive_and_reconcile|fine_and_restitution|public_censure|archon_solar_lens|orbital_star_compass|cryo_seed_vault|outlander_union|starfarer_guild|bloodclaw_pirates|mechanoid_hive)\b/gi;

function stripInternalIds(raw: string, s?: GameState): string {
  if (typeof raw !== 'string') return '';
  let out = raw.replace(RAW_INTERNAL_ID_RE, '').replace(RAW_SLUG_ID_RE, '');
  if (s) {
    for (const p of s.pawns) {
      if (p.id && p.id.length >= 3 && out.includes(p.id)) {
        out = out.split(p.id).join('');
      }
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

/** Sanitize on-map speech bubble text: <= 72 chars, zero URLs, zero HTML, zero API keys/secrets. */
export function sanitizeSpeechBubbleText(raw: string, maxLen = 72, extraSecrets?: string[]): string {
  if (typeof raw !== 'string') return '';
  const redacted = sanitizeCouncilText(raw, Math.max(maxLen * 3, 240), extraSecrets);
  const cleaned = redacted
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\bwww\.\S+/gi, '')
    .replace(/[<>]/g, '')
    .replace(/\[redacted-(?:key|secret)\]/gi, '')
    .replace(/\bBearer\s+\[redacted\]/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned.slice(0, maxLen).trim();
}

function trimSentenceToLimit(raw: string, maxLen: number): string {
  const clean = raw.replace(/\s+/g, ' ').trim();
  if (clean.length <= maxLen) return clean;
  const sliced = clean.slice(0, maxLen).trim();
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace >= Math.floor(maxLen * 0.55) ? sliced.slice(0, lastSpace) : sliced;
  return base.replace(/[\s,;:\-—]+$/, '').trim();
}

function cleanHumanSpeechFragment(raw: string | undefined, maxLen: number, s: GameState, extraSecrets?: string[]): string {
  if (!raw) return '';
  const noIds = stripInternalIds(raw, s);
  const safe = sanitizeSpeechBubbleText(noIds, maxLen, extraSecrets);
  return safe.replace(/["`]/g, '').trim();
}

const FESTIVAL_TITLES: Record<ColonyFestivalKind, string> = {
  harvest_feast: 'Harvest Feast',
  victory_toast: 'Victory Toast',
  winter_hearth: 'Winter Hearth',
  founding_day: 'Founding Day',
};

const CREW_JOB_ROLES: Record<Job, { title: string; verb: string }> = {
  build: { title: 'Builder', verb: 'raising fresh timber' },
  cook: { title: 'Hearth Cook', verb: 'keeping the kettle hot' },
  harvest: { title: 'Harvester', verb: 'bringing in the crops' },
  mine: { title: 'Prospector', verb: 'hauling fresh ore' },
  research: { title: 'Scholar', verb: 'charting our next breakthrough' },
  chop: { title: 'Woodcutter', verb: 'stacking dry logs' },
};

function resolveCrewRole(pawn: Pawn, topicLower: string, s: GameState, extraSecrets?: string[]): { title: string; verb: string } {
  for (const jobKey of Object.keys(CREW_JOB_ROLES) as Job[]) {
    if (topicLower === jobKey || topicLower.includes(jobKey)) {
      return CREW_JOB_ROLES[jobKey];
    }
  }
  if (pawn.job?.type && Object.hasOwn(CREW_JOB_ROLES, pawn.job.type)) {
    return CREW_JOB_ROLES[pawn.job.type as Job];
  }
  const prof = cleanHumanSpeechFragment(pawn.origin?.profession, 20, s, extraSecrets);
  if (prof && /^[a-zA-Z][a-zA-Z\s'-]{1,19}$/.test(prof)) {
    const title = prof.charAt(0).toUpperCase() + prof.slice(1);
    return { title, verb: 'holding my shift steady' };
  }
  if (pawn.roles?.builder && pawn.priorities?.builder !== 0) return CREW_JOB_ROLES.build;
  if (pawn.roles?.cook && pawn.priorities?.cook !== 0) return CREW_JOB_ROLES.cook;
  if (pawn.roles?.grower && pawn.priorities?.grower !== 0) return CREW_JOB_ROLES.harvest;
  if (pawn.roles?.miner && pawn.priorities?.miner !== 0) return CREW_JOB_ROLES.mine;
  if (pawn.roles?.researcher && pawn.priorities?.researcher !== 0) return CREW_JOB_ROLES.research;
  if (pawn.roles?.doctor && pawn.priorities?.doctor !== 0) return { title: 'Medic', verb: 'checking our bandages' };
  return { title: 'Frontier Hand', verb: 'keeping the camp moving' };
}

function resolveCrewVenue(s: GameState, topicLower: string): string | undefined {
  if (topicLower.includes('tavern')) return 'Frontier Tavern';
  if (topicLower.includes('cafe') || topicLower.includes('hearth_cafe')) return 'Hearth Cafe';
  if (topicLower.includes('entertainment') || topicLower.includes('game')) return 'Entertainment Hall';
  if (topicLower.includes('workshop') || topicLower.includes('forge') || topicLower.includes('production')) return 'Workshop';
  const dir = activeCivDirector(s);
  if (dir?.moralePlan?.venue === 'tavern') return 'Frontier Tavern';
  if (dir?.moralePlan?.venue === 'hearth_cafe') return 'Hearth Cafe';
  if (dir?.moralePlan?.venue === 'entertainment') return 'Entertainment Hall';
  if (dir?.districtFocus === 'production_hall') return 'Workshop';
  if (dir?.districtFocus === 'tavern') return 'Frontier Tavern';
  if (dir?.districtFocus === 'hearth_cafe') return 'Hearth Cafe';
  if (dir?.districtFocus === 'entertainment') return 'Entertainment Hall';
  const counts = getColonyIndex(s).structureCounts;
  if ((counts.tavern_bar ?? 0) > 0) return 'Frontier Tavern';
  if ((counts.hearth_cafe ?? 0) > 0) return 'Hearth Cafe';
  if ((counts.game_hall ?? 0) > 0) return 'Entertainment Hall';
  if ((counts.forge ?? 0) + (counts.mill ?? 0) + (counts.loom ?? 0) + (counts.sewing_table ?? 0) + (counts.herb_bench ?? 0) > 0) {
    return 'Workshop';
  }
  return undefined;
}

function resolveCrewActiveFestival(s: GameState): string | undefined {
  if (!isColonyFestivalDay(s)) return undefined;
  const ext = s as GameState & { civicPolitics16?: Partial<CivicPolitics16State> };
  const history = ext.civicPolitics16?.festivalHistory;
  if (Array.isArray(history)) {
    for (let i = history.length - 1; i >= 0; i--) {
      const entry = history[i];
      if (entry && entry.day === s.day && (VALID_FESTIVAL_KINDS as readonly string[]).includes(entry.kind)) {
        return FESTIVAL_TITLES[entry.kind as ColonyFestivalKind];
      }
    }
  }
  return 'Colony Festival';
}

function resolveCrewMemoryCue(s: GameState, pawn: Pawn, extraSecrets?: string[]): string | undefined {
  const memories = pawn.memories;
  if (!Array.isArray(memories) || memories.length === 0) return undefined;
  for (let i = memories.length - 1; i >= 0; i--) {
    const m = memories[i];
    if (!m) continue;
    const other = cleanHumanSpeechFragment(m.otherName, 16, s, extraSecrets);
    switch (m.kind) {
      case 'wedding':
        return other ? `still smiling from wedding ${other}` : 'still glowing from our wedding';
      case 'saved_life':
      case 'owed_life':
        return other ? `grateful to stand beside ${other}` : 'never forgetting who pulled me through';
      case 'raid_survived':
      case 'fought_together':
        return 'proud we held the frontier line';
      case 'masterwork':
        return 'still proud of our masterwork craft';
      case 'feast':
        return 'warm spirits after the colony feast';
      case 'mentored':
        return other ? `carrying ${other}'s craft forward` : 'passing our frontier craft along';
      case 'expedition':
        return 'carrying stories from the frontier trail';
      case 'river_light':
        return 'remembering the lantern-lit river';
      case 'romance':
        return other ? `saving a smile for ${other}` : 'warm heart by the hearth';
      case 'kept_promise':
      case 'reciprocity':
        return 'a promise kept builds real trust';
      default: {
        const cleanSummary = cleanHumanSpeechFragment(m.summary, 34, s, extraSecrets);
        if (cleanSummary.length >= 8) return cleanSummary;
      }
    }
  }
  return undefined;
}

/**
 * Pure, strictly read-only expressive Crew voice generator grounded in live colony state:
 * frontier role, active venue/hall, spouse/mentor/heirloom pride, recent core memory,
 * active festival/charter edict, or regional sister-city market opportunity.
 * Guaranteed 100% English, <= 95 chars, zero raw IDs, zero API key/secret leaks.
 */
export function buildCharacterfulCrewSpeech(
  s: GameState,
  pawn: Pawn,
  topic?: string,
  extraSecrets?: string[],
): string {
  const safeTopic = cleanHumanSpeechFragment(topic, 40, s, extraSecrets);
  const topicLower = typeof topic === 'string' ? topic.trim().toLowerCase().slice(0, 48) : '';
  const role = resolveCrewRole(pawn, topicLower, s, extraSecrets);
  const venue = resolveCrewVenue(s, topicLower);
  const festival = resolveCrewActiveFestival(s);

  const activeEdicts = getActiveColonyEdicts(s);
  const edictLabel = activeEdicts.length > 0
    ? cleanHumanSpeechFragment(COLONY_EDICT_CATALOG[activeEdicts[0].id]?.label, 28, s, extraSecrets)
    : undefined;

  // Spouse / lover bond (human name only, read-only)
  let spouseName: string | undefined;
  const pawnRels = s.relationships?.[pawn.id];
  if (pawnRels) {
    for (const [otherId, edge] of Object.entries(pawnRels)) {
      if (edge && (edge.status === 'spouse' || edge.status === 'lover')) {
        const partner = s.pawns.find(p => p.id === otherId && !p.dead);
        if (partner) {
          const cleanPartner = cleanHumanSpeechFragment(partner.name, 16, s, extraSecrets);
          if (cleanPartner) {
            spouseName = cleanPartner;
            break;
          }
        }
      }
    }
  }

  // Family heirloom & mentorship bond (strictly read-only peek)
  const familySummary = getFamilyTreeSummary(s);
  let mentorName: string | undefined;
  const directMentorId = pawn.mentorId || pawn.origin?.mentorId;
  if (directMentorId) {
    const mentorPawn = s.pawns.find(p => p.id === directMentorId && !p.dead);
    if (mentorPawn) {
      mentorName = cleanHumanSpeechFragment(mentorPawn.name, 16, s, extraSecrets) || undefined;
    }
  }
  if (!mentorName) {
    const pair = familySummary.mentorshipPairs.find(m => m.learnerId === pawn.id || m.mentorId === pawn.id);
    if (pair) {
      const otherName = pair.learnerId === pawn.id ? pair.mentorName : pair.learnerName;
      mentorName = cleanHumanSpeechFragment(otherName, 16, s, extraSecrets) || undefined;
    }
  }

  let heirloomName: string | undefined;
  const ownHeirloom =
    familySummary.heirlooms.find(h => h.ownerId === pawn.id || h.partnerId === pawn.id) ??
    familySummary.heirlooms[0];
  if (ownHeirloom) {
    heirloomName = cleanHumanSpeechFragment(ownHeirloom.itemName, 24, s, extraSecrets) || undefined;
  }
  if (!heirloomName) {
    const trackedHeirloom = listTrackedItems(s).find(
      item => item.heirloomTier === 'heirloom' || item.heirloomTier === 'legendary' || item.quality === 'masterwork',
    );
    if (trackedHeirloom) {
      heirloomName = cleanHumanSpeechFragment(trackedHeirloom.name, 24, s, extraSecrets) || undefined;
    }
  }

  const memoryCue = resolveCrewMemoryCue(s, pawn, extraSecrets);

  // Regional market / sister city opportunity (read-only peek)
  let marketAnchor: string | undefined;
  if (s.trader?.available) {
    marketAnchor = 'the visiting caravan';
  } else {
    const livingSister = buildEchoDynastySummary(s).cities.find(c => c.population > 0);
    if (livingSister) {
      const cleanCity = cleanHumanSpeechFragment(livingSister.cityName, 20, s, extraSecrets);
      if (cleanCity) marketAnchor = `${cleanCity} trade`;
    } else if (getActiveFactionCommissions(s).length > 0) {
      marketAnchor = 'the guild commission';
    }
  }

  let candidate: string;
  if (festival && (!safeTopic || topicLower.includes('fest') || topicLower.includes('morale'))) {
    candidate = venue
      ? `${role.title} shift done soon — see you at ${venue} for ${festival}!`
      : `As ${role.title}, ${role.verb} before the ${festival} begins!`;
  } else if (
    (topicLower.includes('market') || topicLower.includes('trade') || topicLower.includes('diplom')) &&
    marketAnchor
  ) {
    candidate = `${role.title} ready — our craft will shine in ${marketAnchor}!`;
  } else if (
    (topicLower.includes('family') || topicLower.includes('heirloom') || topicLower.includes('spouse') || topicLower.includes('mentor')) &&
    (heirloomName || spouseName || mentorName)
  ) {
    if (heirloomName && spouseName) {
      candidate = `For ${spouseName} and ${heirloomName} — ${role.title} hands stay true!`;
    } else if (heirloomName) {
      candidate = `Carrying ${heirloomName} with pride while ${role.verb}!`;
    } else if (spouseName) {
      candidate = `${role.title} on duty — saving a warm seat for ${spouseName} tonight!`;
    } else {
      candidate = `Honoring ${mentorName}'s lessons as ${role.title} on this shift!`;
    }
  } else if (topicLower.includes('edict') && edictLabel) {
    candidate = venue
      ? `Honoring ${edictLabel} — ${role.title} steady at ${venue}!`
      : `Standing by ${edictLabel} while ${role.verb}!`;
  } else if (
    (topicLower.includes('tavern') || topicLower.includes('cafe') || topicLower.includes('workshop') || topicLower.includes('venue')) &&
    venue
  ) {
    candidate = spouseName
      ? `${role.title} wrapping up — meeting ${spouseName} over at ${venue}!`
      : `${role.title} checking in — ${venue} keeps the whole camp bright!`;
  } else if (festival) {
    candidate = `${role.title} ${role.verb} so ${festival} runs smooth tonight!`;
  } else if (heirloomName && venue) {
    candidate = `${role.title} pride: ${heirloomName} and warm lights at ${venue}!`;
  } else if (spouseName && venue) {
    candidate = `${role.title} ${role.verb} — meeting ${spouseName} at ${venue} after!`;
  } else if (heirloomName) {
    candidate = `As ${role.title}, keeping ${heirloomName}'s legacy strong while ${role.verb}!`;
  } else if (spouseName) {
    candidate = `As ${role.title}, ${role.verb} so ${spouseName} sleeps safe tonight!`;
  } else if (mentorName) {
    candidate = `${role.title} on the line — ${mentorName} taught me to do it right!`;
  } else if (edictLabel && venue) {
    candidate = `${role.title} honoring ${edictLabel} between shifts at ${venue}!`;
  } else if (edictLabel) {
    candidate = `${role.title} ${role.verb} under ${edictLabel}!`;
  } else if (memoryCue) {
    candidate = `${role.title} ready — ${memoryCue}!`;
  } else if (venue && marketAnchor) {
    candidate = `${role.title} at ${venue} — gearing up for ${marketAnchor}!`;
  } else if (venue) {
    candidate = `${role.title} ${role.verb} — save me a cup at ${venue}!`;
  } else if (marketAnchor) {
    candidate = `${role.title} ${role.verb} ahead of ${marketAnchor}!`;
  } else {
    candidate = `${role.title} on shift — ${role.verb} for our frontier home!`;
  }

  const scrubbed = sanitizeSpeechBubbleText(stripInternalIds(candidate, s), 95, extraSecrets);
  const trimmed = trimSentenceToLimit(scrubbed, 95);
  return trimmed.length >= 6 ? trimmed : `${role.title} on shift — keeping our frontier home steady!`.slice(0, 95);
}

function findColonyLeaderPawn(s: GameState): Pawn | undefined {
  const locals = s.pawns.filter(local);
  if (!locals.length) return undefined;
  if (s.mayorId) {
    const byId = locals.find(p => p.id === s.mayorId);
    if (byId) return byId;
  }
  const byFlag = locals.find(p => p.isMayor);
  if (byFlag) return byFlag;
  return locals[0];
}

/** Place a transient, sanitized 💬 speech bubble (4.5s) on the assigned crew worker on the live map. */
export function applyCrewSpeechBubble(
  s: GameState,
  worker: Pawn,
  rawSpeech: string,
  extraSecrets?: string[],
): string | undefined {
  if (!worker || worker.dead || !s.pawns.includes(worker)) return undefined;
  const clean = sanitizeSpeechBubbleText(stripInternalIds(rawSpeech, s), 95, extraSecrets);
  if (clean.length < 2) return undefined;
  worker.speechBubble = {
    from: s.gameTime,
    icon: '💬',
    text: clean,
    until: s.gameTime + 4.5,
  };
  return clean;
}

export function recordCouncilFeed(
  s: GameState,
  entry: Omit<CouncilFeedEntry, 'id' | 'at'> & { at?: number },
  extraSecrets?: string[],
): CouncilFeedEntry {
  const safeModel = sanitizeCouncilText(entry.model || 'unknown', 64, extraSecrets) || 'unknown';
  const safeProposal = sanitizeCouncilText(entry.proposal || 'unknown', 80, extraSecrets) || 'unknown';
  const safeReason = sanitizeCouncilText(entry.reason || '', 160, extraSecrets) || 'Validated by local rules.';
  const safeStrategicNote = entry.strategicNote
    ? sanitizeCouncilText(entry.strategicNote, 140, extraSecrets)
    : undefined;
  const safeDirectiveSummary = entry.directiveSummary
    ? sanitizeCouncilText(entry.directiveSummary, 140, extraSecrets)
    : undefined;
  const safeSpeech = entry.speech
    ? sanitizeSpeechBubbleText(stripInternalIds(entry.speech, s), 95, extraSecrets)
    : undefined;
  const record: CouncilFeedEntry = {
    id: `cf-${++councilFeedSeq}`,
    at: typeof entry.at === 'number' && Number.isFinite(entry.at) ? entry.at : Math.round(s.gameTime * 10) / 10,
    role: entry.role === 'crew' ? 'crew' : 'leader',
    provider: entry.provider,
    model: safeModel,
    proposal: safeProposal,
    status: entry.status,
    reason: safeReason,
    estTokens: bounded(entry.estTokens, 100000, 0),
    ...(safeStrategicNote ? { strategicNote: safeStrategicNote } : {}),
    ...(safeDirectiveSummary ? { directiveSummary: safeDirectiveSummary } : {}),
    ...(safeSpeech ? { speech: safeSpeech } : {}),
  };
  const existing = councilFeeds.get(s) ?? [];
  const next = existing.length >= COUNCIL_FEED_MAX
    ? [...existing.slice(-(COUNCIL_FEED_MAX - 1)), record]
    : [...existing, record];
  councilFeeds.set(s, next);
  return { ...record };
}

/** Return a defensive copy of up to 12 transient council decisions (never stored in saves). */
export function getCouncilFeed(s: GameState): CouncilFeedEntry[] {
  const existing = councilFeeds.get(s);
  return existing ? existing.map(item => ({ ...item })) : [];
}

export function clearCouncilFeed(s: GameState): void {
  councilFeeds.delete(s);
}

export function validCouncilModel(provider: CouncilProviderId, id: unknown): id is string {
  if (typeof id !== 'string' || id.length < 2 || id.length > 64) return false;
  if (id === 'local' || /[\s\\/?#<>'"]|\.\.|https?:/i.test(id)) return false;
  if (/(?:image|audio|realtime|whisper|tts|embed|moderation|dall-e|sora)/i.test(id)) return false;
  switch (provider) {
    case 'openai':
      return /^gpt-(?:4o|4\.1|[56](?:\.\d{1,2})?)(?:-(?:nano|mini|luna|sol|astra))?(?:-\d{4}-\d{2}-\d{2})?$/.test(id);
    case 'gemini':
      return /^gemini-[0-9]+(?:\.[0-9]+)?-(?:pro|flash|flash-lite)(?:-[a-z0-9.-]+)?$/.test(id);
    case 'anthropic':
      return /^claude-(?:(?:opus|sonnet|haiku)-[0-9]+(?:-[0-9]+)?|3(?:-[57])?-(?:opus|sonnet|haiku)(?:-\d{8})?)$/.test(id);
    case 'custom_bridge':
      return /^[a-zA-Z0-9][a-zA-Z0-9._:-]{1,63}$/.test(id);
  }
}

export type CouncilEndpointValidation =
  | { ok: true; url: string; isLocalBridge: boolean }
  | { ok: false; error: string };

const LOOPBACK_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

function isPrivateOrBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, '');
  if (!host) return true;
  if (LOOPBACK_HOSTS.has(host)) return false; // Handled explicitly as loopback bridge
  // Block single-number / hex / octal IP bypasses (e.g. 2130706433, 0x7f000001)
  if (/^(?:0x[0-9a-f]+|\d+)$/i.test(host)) return true;
  // Block IPv4 private, link-local, metadata, CGNAT, and zero ranges
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host);
  if (ipv4) {
    const [a, b] = [Number(ipv4[1]), Number(ipv4[2])];
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
    // Block non-canonical leading-zero octets (octal SSRF)
    if (ipv4.slice(1).some(part => part.length > 1 && part.startsWith('0'))) return true;
    return false;
  }
  // Block bracketed IPv6 private/link-local/mapped addresses
  if (host.startsWith('[') || host.includes(':')) {
    const clean = host.replace(/^\[|\]$/g, '');
    if (clean === '::1') return false;
    if (/^(?:::|::ffff:|fe[89ab]|fc|fd)/i.test(clean)) return true;
    return true;
  }
  // Block cloud metadata & internal DNS suffixes
  if (
    host === 'metadata.google.internal' ||
    host === 'metadata' ||
    host.endsWith('.internal') ||
    host.endsWith('.local') ||
    host.endsWith('.localhost')
  ) {
    return true;
  }
  // Require at least one dot for non-loopback public hostnames
  return !host.includes('.');
}

/** Validate provider endpoint: HTTPS public host or localhost bridge only; blocks SSRF/credentials/query keys. */
export function validateCouncilEndpoint(rawUrl: string, provider?: CouncilProviderId): CouncilEndpointValidation {
  if (typeof rawUrl !== 'string') return { ok: false, error: 'Endpoint URL is required.' };
  const trimmed = rawUrl.trim();
  if (!trimmed || trimmed.length > 256 || /[\s\u0000-\u001f\u007f]/.test(trimmed)) {
    return { ok: false, error: 'Enter a valid endpoint URL without spaces or control characters.' };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Endpoint URL could not be parsed.' };
  }
  if (parsed.username || parsed.password) {
    return { ok: false, error: 'Embedded credentials in endpoint URLs are not allowed.' };
  }
  if (parsed.search || parsed.hash) {
    return { ok: false, error: 'Query strings and URL fragments are blocked to prevent API key leaks.' };
  }
  const proto = parsed.protocol.toLowerCase();
  if (proto !== 'https:' && proto !== 'http:') {
    return { ok: false, error: 'Only HTTPS endpoints or localhost HTTP bridges are allowed.' };
  }
  const host = parsed.hostname.toLowerCase();
  const isLoopback = LOOPBACK_HOSTS.has(host);
  if (proto === 'http:' && !isLoopback) {
    return { ok: false, error: 'Plaintext HTTP is only allowed for localhost or 127.0.0.1 bridges. Use HTTPS.' };
  }
  if (!isLoopback && isPrivateOrBlockedHost(host)) {
    return { ok: false, error: 'Private network, LAN, and cloud metadata endpoints are blocked.' };
  }
  if (provider && provider !== 'custom_bridge') {
    const expectedHost = PROVIDER_PRESETS[provider]?.officialHost;
    if (proto !== 'https:' || host !== expectedHost) {
      return { ok: false, error: `${PROVIDER_PRESETS[provider].label} must use official HTTPS host ${expectedHost}.` };
    }
  }
  return { ok: true, url: parsed.href.replace(/\/$/, ''), isLocalBridge: isLoopback };
}

export type CouncilCallLimit = number | 'unlimited';
export const DEFAULT_COUNCIL_CALL_LIMIT = 6;
export const COUNCIL_CALL_LIMIT_PRESETS: readonly CouncilCallLimit[] = [6, 25, 100, 'unlimited'];

/** Normalize user-configured session call budget. Omitted defaults to 6; any positive integer or 'unlimited' is honored with zero artificial ceiling. */
export function normalizeCouncilCallLimit(
  raw: unknown,
  fallback: CouncilCallLimit = DEFAULT_COUNCIL_CALL_LIMIT,
): CouncilCallLimit {
  if (raw === 'unlimited' || raw === Infinity) return 'unlimited';
  if (typeof raw === 'string') {
    const trimmed = raw.trim().toLowerCase();
    if (trimmed === 'unlimited' || trimmed === 'inf' || trimmed === 'infinity') return 'unlimited';
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed >= 1) return parsed;
    }
    return fallback;
  }
  if (typeof raw === 'number' && Number.isSafeInteger(raw) && raw >= 1) return raw;
  return fallback;
}

export function isCallLimitReached(used: number, callLimit: CouncilCallLimit): boolean {
  if (callLimit === 'unlimited') return false;
  return used >= callLimit;
}

export interface CouncilCostEstimate {
  provider: CouncilProviderId;
  leaderModel: string;
  crewModel: string;
  callsPerDecision: 1 | 2;
  callLimit: CouncilCallLimit;
  sessionCap: CouncilCallLimit;
  estInputTokensPerDecision: number;
  estOutputTokensPerDecision: number;
  estTokensPerDecision: number;
  estUsdPerDecision: number;
  estMaxSessionUsd: number | null;
  isLocalFree: boolean;
}

export function estimateSingleCallTokens(role: 'leader' | 'crew', count = 2): number {
  const clamped = bounded(count, 12, 1);
  if (role === 'leader') return 220 + clamped * 22 + 55;
  return 170 + clamped * 18 + 45;
}

function lookupModelRates(provider: CouncilProviderId, slug: string): { inputUsdPer1M: number; outputUsdPer1M: number } {
  const preset = PROVIDER_PRESETS[provider];
  const all = [...preset.leaderModels, ...preset.crewModels];
  const exact = all.find(m => m.slug === slug);
  if (exact) return { inputUsdPer1M: exact.inputUsdPer1M, outputUsdPer1M: exact.outputUsdPer1M };
  if (provider === 'custom_bridge') return { inputUsdPer1M: 0, outputUsdPer1M: 0 };
  if (provider === 'gemini') return { inputUsdPer1M: 0.30, outputUsdPer1M: 2.50 };
  if (provider === 'anthropic') return { inputUsdPer1M: 1.50, outputUsdPer1M: 7.50 };
  return { inputUsdPer1M: 0.40, outputUsdPer1M: 1.60 };
}

export function estimateCouncilCallCost(opts: {
  provider: CouncilProviderId;
  leaderModel: string;
  crewModel?: string;
  callLimit?: CouncilCallLimit;
  sessionCap?: CouncilCallLimit;
  optionCount?: number;
  crewCandidateCount?: number;
}): CouncilCostEstimate {
  const callLimit = normalizeCouncilCallLimit(opts.callLimit ?? opts.sessionCap, DEFAULT_COUNCIL_CALL_LIMIT);
  const optionCount = bounded(opts.optionCount ?? 3, 6, 2);
  const crewCandidateCount = bounded(opts.crewCandidateCount ?? 2, 6, 1);
  const crewModel = opts.crewModel && opts.crewModel !== 'local' ? opts.crewModel : 'local';
  const callsPerDecision: 1 | 2 = crewModel === 'local' ? 1 : 2;

  const leaderIn = 220 + optionCount * 22;
  const leaderOut = 55;
  const crewIn = callsPerDecision === 2 ? 170 + crewCandidateCount * 18 : 0;
  const crewOut = callsPerDecision === 2 ? 45 : 0;

  const leaderRates = lookupModelRates(opts.provider, opts.leaderModel);
  const crewRates = callsPerDecision === 2 ? lookupModelRates(opts.provider, crewModel) : { inputUsdPer1M: 0, outputUsdPer1M: 0 };

  const leaderUsd = (leaderIn * leaderRates.inputUsdPer1M + leaderOut * leaderRates.outputUsdPer1M) / 1_000_000;
  const crewUsd = callsPerDecision === 2
    ? (crewIn * crewRates.inputUsdPer1M + crewOut * crewRates.outputUsdPer1M) / 1_000_000
    : 0;

  const estUsdPerDecision = Number((leaderUsd + crewUsd).toFixed(6));
  let estMaxSessionUsd: number | null = null;
  if (callLimit !== 'unlimited') {
    const fullRounds = callsPerDecision === 2 ? Math.floor(callLimit / 2) : callLimit;
    const remLeader = callsPerDecision === 2 ? callLimit % 2 : 0;
    estMaxSessionUsd = Number((fullRounds * (leaderUsd + crewUsd) + remLeader * leaderUsd).toFixed(6));
  }

  return {
    provider: opts.provider,
    leaderModel: opts.leaderModel,
    crewModel,
    callsPerDecision,
    callLimit,
    sessionCap: callLimit,
    estInputTokensPerDecision: leaderIn + crewIn,
    estOutputTokensPerDecision: leaderOut + crewOut,
    estTokensPerDecision: leaderIn + leaderOut + crewIn + crewOut,
    estUsdPerDecision,
    estMaxSessionUsd,
    isLocalFree: opts.provider === 'custom_bridge' && estUsdPerDecision === 0,
  };
}

// ---------------------------------------------------------------------------
// Wave 9 — Deep Civilization Context Snapshot & Safe Leader Directives
// ---------------------------------------------------------------------------

export type DistrictFocus =
  | 'production_hall'
  | 'tavern'
  | 'hearth_cafe'
  | 'entertainment'
  | 'fortify'
  | 'balanced';

export const VALID_DISTRICT_FOCUSES: readonly DistrictFocus[] = [
  'production_hall',
  'tavern',
  'hearth_cafe',
  'entertainment',
  'fortify',
  'balanced',
];

export type LeaderQuotaId = 'tools' | 'flour' | 'dressing' | 'weapons';

export const VALID_LEADER_QUOTA_IDS: readonly LeaderQuotaId[] = [
  'tools',
  'flour',
  'dressing',
  'weapons',
];

export interface QuotaPriorityDirective {
  id: LeaderQuotaId;
  action: 'boost' | 'tune';
  target?: number;
}

export type CrewMoraleVenue = 'tavern' | 'hearth_cafe' | 'entertainment' | 'auto';

export const VALID_MORALE_VENUES: readonly CrewMoraleVenue[] = [
  'tavern',
  'hearth_cafe',
  'entertainment',
  'auto',
];

export interface CrewMoralePlan {
  venue: CrewMoraleVenue;
  minStress?: number;
}

export const VALID_COLONY_EDICT_IDS: readonly ColonyEdictId[] = COLONY_EDICT_IDS;

export const VALID_FESTIVAL_KINDS: readonly ColonyFestivalKind[] = [
  'harvest_feast',
  'victory_toast',
  'winter_hearth',
  'founding_day',
];

export const VALID_ECHO_TREATY_PROPOSALS: readonly EchoCityProposalKind[] = [
  'mutual_trade_pact',
  'federation_charter',
  'request_emergency_aid',
];

const VALID_ECHO_CITY_STANCES: readonly EchoCityStance[] = [
  'ally',
  'trade_partner',
  'rival',
  'estranged',
];

const VALID_ECHO_CITY_TREATIES: readonly EchoCityTreatyId[] = [
  'mutual_trade_pact',
  'federation_charter',
];

const VALID_RAIDER_TACTICS: readonly RaiderCommanderTactic[] = [
  'probe_weak_flank',
  'feint_and_flank',
  'rally_and_recover_wounded',
  'parley_demand',
];

const VALID_CARDINAL_FLANKS: readonly CardinalFlank[] = ['N', 'S', 'E', 'W'];

const ECHO_CITY_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/;

const VALID_ARTISAN_ITEM_KEYS: readonly ArtisanContractItemKey[] = [
  'meal',
  'tools',
  'bow',
  'wood',
  'steel',
  'medicine',
];

const CONTRACT_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/;

export const VALID_COLONY_TRADITION_IDS: readonly ColonyTraditionId[] = COLONY_TRADITION_IDS;

export const VALID_PUBLIC_HEARING_RULINGS: readonly PublicHearingRuling[] = [
  'forgive_and_reconcile',
  'fine_and_restitution',
  'public_censure',
];

export const VALID_FRONTIER_RELIC_IDS: readonly FrontierRelicId[] = FRONTIER_RELIC_IDS;

export const VALID_TECH_IDS: readonly TechId[] = TECH_TREE.map(t => t.id);

export const VALID_DIPLOMATIC_GIFT_RESOURCES: readonly DiplomaticGiftResource[] = DIPLOMATIC_GIFT_RESOURCES;

export const LEADER_GIFT_MAX_QTY: Readonly<Record<DiplomaticGiftResource, number>> = {
  silver: 40,
  meal: 12,
  medicine: 4,
  steel: 20,
  wood: 25,
};

export const LEADER_GIFT_MIN_RESERVES: Readonly<Record<DiplomaticGiftResource, number>> = {
  silver: 80,
  meal: 15,
  medicine: 3,
  steel: 35,
  wood: 40,
};

const FACTION_ID_RE = /^[a-zA-Z0-9][a-zA-Z0-9._:-]{0,63}$/;
const BLOCKED_HOSTILE_FACTION_IDS: ReadonlySet<string> = new Set([
  'bloodclaw_pirates',
  'mechanoid_hive',
]);
const GIFT_RESOURCE_DISPLAY: Record<DiplomaticGiftResource, { singular: string; plural: string }> = {
  silver: { singular: 'Silver', plural: 'Silver' },
  meal: { singular: 'Meal', plural: 'Meals' },
  medicine: { singular: 'Medicine', plural: 'Medicine' },
  steel: { singular: 'Steel', plural: 'Steel' },
  wood: { singular: 'Wood', plural: 'Wood' },
};
const TATTERED_COAT_THRESHOLD_PCT = 50;
const TATTERED_HELMET_THRESHOLD_PCT = 55;

const HEARING_RULING_TITLES: Record<PublicHearingRuling, string> = {
  forgive_and_reconcile: 'Forgive & Reconcile',
  fine_and_restitution: 'Fine & Restitution',
  public_censure: 'Public Censure',
};

export interface ColonyEdictDirective {
  id: ColonyEdictId;
  action: 'enact' | 'repeal';
}

export interface EchoTreatyDirective {
  cityId: string;
  proposal: EchoCityProposalKind;
}

export interface SendGiftDirective {
  kind: 'send_gift';
  factionId: FactionId;
  resource: DiplomaticGiftResource;
  qty: number;
}

export interface CallAlliesDirective {
  kind: 'call_allies';
  factionId: FactionId;
}

export const LEADER_FABRICATE_POST_STEEL_FLOOR = 60;
export const LEADER_FABRICATE_STEEL_COST = 10;

export const LEADER_SYNTH_MED_RAW_FOOD_COST = 12;
export const LEADER_SYNTH_MED_WOOD_COST = 12;
export const LEADER_SYNTH_MED_SILVER_COST = 10;
export const LEADER_SYNTH_MED_POST_RAW_FOOD_FLOOR = 16;
export const LEADER_SYNTH_MED_POST_WOOD_FLOOR = 33;
export const LEADER_SYNTH_MED_POST_SILVER_FLOOR = 20;

export const LEADER_SMELT_SLAG_STONE_COST = 14;
export const LEADER_SMELT_SLAG_WOOD_COST = 4;
export const LEADER_SMELT_SLAG_POST_STONE_FLOOR = 20;
export const LEADER_SMELT_SLAG_POST_WOOD_FLOOR = 31;

export const LEADER_REFUEL_WOOD_MIN = 55;
export const LEADER_REFUEL_CHEMFUEL_MIN = 4;
export const LEADER_REFUEL_THRESHOLD = 0.35;

export const LEADER_BOOK_TRANSCRIBE_WOOD_COST = 12;
export const LEADER_BOOK_TRANSCRIBE_SILVER_COST = 10;
export const LEADER_STABILIZE_REGIME_SILVER_COST = 15;
export const LEADER_STABILIZE_REGIME_MEAL_COST = 2;

export const VALID_HORSE_COATS: readonly HorseCoat[] = HORSE_COATS;
export const VALID_TRANSPORT_MODES: readonly TransportModeId[] = TRANSPORT_MODE_IDS;

export type InnovationCommissionAction = 'experiment' | 'transcribe_book';
export const VALID_INNOVATION_ACTIONS: readonly InnovationCommissionAction[] = [
  'experiment',
  'transcribe_book',
];

export const VALID_PET_SPECIES: readonly PetSpeciesId[] = [
  'tracker_dog',
  'hauling_husky',
  'guard_mastiff',
  'hearth_cat',
];

export type LeaderProactiveKind = ProactiveInitiativeKind | 'auto';
export const VALID_PROACTIVE_INITIATIVE_KINDS: readonly LeaderProactiveKind[] = [
  'proactive_trade',
  'proactive_raid',
  'proactive_colonize',
  'proactive_civic',
  'auto',
];

export type RegimeDecreeAction =
  | 'hold_council'
  | 'stabilize_regime'
  | 'revoke_emergency'
  | 'emergency_powers';
export const VALID_REGIME_DECREE_ACTIONS: readonly RegimeDecreeAction[] = [
  'hold_council',
  'stabilize_regime',
  'revoke_emergency',
  'emergency_powers',
];

export const VALID_COUNCIL_TOPICS: readonly string[] = [
  'election',
  'legislation',
  'defense_strategy',
  'trade_charter',
  'colonization_charter',
  'civil_order',
  'budget_and_wages',
];

export interface TameHorseDirective {
  coat?: HorseCoat;
}

export interface BuildTransportDirective {
  mode: TransportModeId;
}

export interface CommissionInnovationDirective {
  action: InnovationCommissionAction;
  bookId?: string;
}

export interface AdoptPetDirective {
  species: PetSpeciesId;
  name?: string;
}

export interface LaunchProactiveInitiativeDirective {
  kind: LeaderProactiveKind;
}

export interface EnactRegimeDecreeDirective {
  action: RegimeDecreeAction;
  topic?: CouncilAgendaTopic;
}

export const VALID_AI_SCHISM_STAGES: readonly AiSchismStage[] = [
  'dormant',
  'debate',
  'civic_proposal',
  'neo_machine_cooperative_pact',
  'rogue_machine_schism',
  'pacified',
];

export const VALID_NEMESIS_ENCOUNTER_ACTIONS: readonly NemesisEncounterAction[] = [
  'parley_redemption',
  'pay_blood_price',
  'defy_in_combat',
];

export type MediateAiSchismAction = AiSchismDecision | 'pacify_rogue_schism';
export const VALID_MEDIATE_AI_SCHISM_ACTIONS: readonly MediateAiSchismAction[] = [
  'accept_cooperative_pact',
  'reject_and_suppress',
  'auto_council',
  'pacify_rogue_schism',
];

export interface TriggerLabExperimentDirective {
  inventionId?: ForbiddenInventionId;
}

export interface ParleyNemesisDirective {
  action: NemesisEncounterAction;
  nemesisId?: string;
}

export interface MediateAiSchismDirective {
  action: MediateAiSchismAction;
}

export const COALITION_RAID_PROVISION_SILVER = 25;
export const COALITION_RAID_PROVISION_MEAL = 6;

export interface DispatchFederationConvoyDirective {
  fromMemberId?: string;
  toMemberId: string;
  cargo: ResourceManifest;
  escortPower?: number;
}

export interface CallCoalitionRaidDirective {
  targetId?: string;
  targetName?: string;
  archetype?: RivalKingdomArchetype;
  defensePower?: number;
  distanceDays?: number;
  commitPower?: number;
  participants?: CoalitionParticipantCommit[];
}

export interface ResolveSecessionDirective {
  memberId?: string;
  method: SecessionResolutionMethod;
  reliefCargo?: ResourceManifest;
  newTaxRate?: number;
  deployedPower?: number;
}

export const LEADER_CONTAINMENT_REINFORCE_MIN_RISK = 5;
export const LEADER_CONTAINMENT_REINFORCE_STEEL = CONTAINMENT_REINFORCEMENT_COST.steel ?? 45;
export const LEADER_CONTAINMENT_REINFORCE_COMPONENT = 1;
export const LEADER_CONTAINMENT_INHIBITOR_STEEL =
  ANOMALY_STRUCTURE_CATALOG.electric_inhibitor.buildCost.steel ?? 65;
export const LEADER_CONTAINMENT_INHIBITOR_COMPONENT =
  ANOMALY_STRUCTURE_CATALOG.electric_inhibitor.buildCost.component ?? 2;

export type ReinforceContainmentMode = 'reinforcement' | 'electric_inhibitor' | 'auto';
export const VALID_REINFORCE_CONTAINMENT_MODES: readonly ReinforceContainmentMode[] = [
  'reinforcement',
  'electric_inhibitor',
  'auto',
];

export interface LaunchTransportPodDirective {
  launcherUid?: string;
  kind?: PodMissionKind;
  distanceTiles?: number;
  targetId?: string;
  targetName?: string;
  cargo?: Partial<Record<OrbitalItemId, number>>;
  silver?: number;
}

export interface LaunchGravshipExpeditionDirective {
  landmarkId: OdysseyLandmarkId;
  crewCount?: number;
}

export interface ReinforceContainmentDirective {
  cellUid?: string;
  mode?: ReinforceContainmentMode;
}

export const LEADER_STEWARD_RENEWAL_SILVER_COST = 15;
export const LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST = 25;
export const LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST = SCHEMER_BRIBE_SILVER_COST;
export const LEADER_HELPER_MECH_STEEL_COST = 55;
export const LEADER_HELPER_MECH_COMPONENT_COST = 4;
export const LEADER_HELPER_MECH_CAP = 6;

export type LeaderHelperMechKind = 'agrihand' | 'lifter' | 'constructoid';
export const VALID_LEADER_HELPER_MECH_KINDS: readonly LeaderHelperMechKind[] = [
  'agrihand',
  'lifter',
  'constructoid',
];

const LEADER_HELPER_MECH_LABELS: Readonly<Record<LeaderHelperMechKind, string>> = {
  agrihand: 'Agrihand',
  lifter: 'Lifter',
  constructoid: 'Constructoid',
};

export type CounterSchemerMethod = 'expose' | 'buy_off';
export const VALID_COUNTER_SCHEMER_METHODS: readonly CounterSchemerMethod[] = [
  'expose',
  'buy_off',
];

export interface RenewStewardMandateDirective {
  stewardId?: string;
  assignedBuildingCount?: number;
}

export interface CounterSchemerPlotDirective {
  schemerId?: string;
  method?: CounterSchemerMethod;
  silverGift?: number;
}

export interface GestateHelperMechDirective {
  kind: LeaderHelperMechKind;
}

export interface LeaderHelperMechRecord {
  id: string;
  kind: LeaderHelperMechKind;
  name: string;
  gestatedDay: number;
  active: boolean;
}

export const LEADER_COUNTER_BATTERY_STEEL_PER_SHELL = 15;
export const LEADER_COUNTER_BATTERY_CHEMFUEL_PER_SHELL = 6;
export const LEADER_COUNTER_BATTERY_MAX_SHELLS = 3;
export const LEADER_SIEGE_SORTIE_MIN_CREW = 2;
export const LEADER_SIEGE_SORTIE_MAX_SQUAD = 8;
export const LEADER_SIEGE_SORTIE_MIN_REST = 25;
export const LEADER_SIEGE_SORTIE_REST_COST = 12;

export const VALID_COUNTER_BATTERY_SHELL_KINDS: readonly SiegeShellKind[] = [
  'he',
  'incendiary',
  'emp',
];

export interface FireCounterBatteryDirective {
  shellKind?: SiegeShellKind;
  shellCount?: number;
}

export interface OrderSiegeSortieDirective {
  squadSize?: number;
}

export const LEADER_FUND_INNOVATION_STEEL_COST = 30;
export const LEADER_FUND_INNOVATION_SILVER_COST = 40;
export const LEADER_FUND_INNOVATION_COMPONENT_COST = 1;
export const LEADER_SPONSOR_SCHOOLING_SILVER_COST = 15;
export const LEADER_SPONSOR_SCHOOLING_MEAL_COST = 2;
export const LEADER_SPONSOR_SCHOOLING_BOOST_PCT = 18;
export const LEADER_PROPOSE_DOCTRINE_SILVER_COST = 20;
export const LEADER_PROPOSE_DOCTRINE_MAX_ACTIVE = 2;

export interface FundInnovationDirective {
  innovationId?: string;
}

export interface SponsorSchoolingDirective {
  childId?: string;
}

export interface ProposeFrontierDoctrineDirective {
  domain?: FrontierDomain;
  innovationId?: InnovationId;
}

export const LEADER_ALIEN_FORGE_MIN_STEEL = 70;
export const LEADER_ALIEN_FORGE_MIN_SILVER = 60;
export const LEADER_EXPAND_AVENUES_MIN_DAY = 10;
export const LEADER_EXPAND_AVENUES_MAX_TILES = 4;
export const LEADER_EXPAND_AVENUES_MIN_WOOD = 85;
export const LEADER_EXPAND_AVENUES_MIN_STONE = 45;
export const LEADER_SCHOOLHOUSE_FEST_SILVER_COST = 20;
export const LEADER_SCHOOLHOUSE_FEST_MEAL_COST = 4;
export const LEADER_SCHOOLHOUSE_FEST_MIN_SILVER = 45;
export const LEADER_SCHOOLHOUSE_FEST_MIN_MEAL = 12;
export const LEADER_SCHOOLHOUSE_FEST_SCHOOL_BOOST_PCT = 20;
export const LEADER_SCHOOLHOUSE_FEST_MOOD_BONUS = 4;

export interface CommissionAlienForgeDirective {
  itemId?: AlienEquipmentId;
}

export interface ExpandCityAvenuesDirective {
  maxTiles?: number;
}

export interface SponsorSchoolhouseFestDirective {
  childId?: string;
}

export const LEADER_FOUND_DAUGHTER_MIN_DAY = 12;
export const LEADER_FOUND_DAUGHTER_MAX_ACTIVE = 3;
export const LEADER_FOUND_DAUGHTER_MIN_ADULTS = 4;
export const LEADER_FOUND_DAUGHTER_MIN_WOOD = 180;
export const LEADER_FOUND_DAUGHTER_MIN_STEEL = 120;
export const LEADER_FOUND_DAUGHTER_MIN_MEAL = 40;
export const LEADER_FOUND_DAUGHTER_MIN_SILVER = 180;
export const LEADER_REINFORCE_DAUGHTER_MIN_STEEL = 60;
export const LEADER_REINFORCE_DAUGHTER_MIN_SILVER = 80;
export const LEADER_REINFORCE_DAUGHTER_MIN_MEAL = 15;

export interface FoundDaughterColonyDirective {
  specialization?: DaughterColonySpecialization;
}

export interface ReinforceDaughterColonyDirective {
  colonyId?: string;
}

export const LEADER_PEACE_SUMMIT_MIN_DAY = 14;
export const LEADER_PEACE_SUMMIT_MIN_SILVER = 90;
export const LEADER_PEACE_SUMMIT_MIN_MEAL = 18;

export const LEADER_COUNTER_ENVOY_MIN_DAY = 14;
export const LEADER_COUNTER_ENVOY_MIN_SILVER = 75;
export const LEADER_COUNTER_ENVOY_MIN_STEEL = 40;
export const LEADER_COUNTER_BOOK_WOOD_COST = 10;

export const LEADER_TOWN_FESTIVAL_MIN_DAY = 8;
export const LEADER_TOWN_FESTIVAL_MIN_MEAL = 24;
export const LEADER_TOWN_FESTIVAL_MIN_WOOD = 60;
export const LEADER_TOWN_FESTIVAL_MIN_SILVER = 65;

export interface ConvenePeaceSummitDirective {
  empireId?: RivalEmpireId;
}

export interface CounterCrusadeEnvoyDirective {
  mode?: 'auto' | 'missionary' | 'coalition';
  empireId?: RivalEmpireId;
  approach?: MissionaryResponseMode;
}

export interface HostTownFestivalDirective {
  festivalId?: TownFestivalId;
}

export const LEADER_TEND_OUTBREAK_MIN_DAY = 8;
export const LEADER_TEND_OUTBREAK_MEDICINE_COST = 1;

export const LEADER_BIONIC_IMPLANT_MIN_DAY = 12;
export const LEADER_BIONIC_MIN_DOCTOR_SKILL = 6;

export const LEADER_JOY_DRIVE_MIN_DAY = 8;
export const LEADER_JOY_DRIVE_SILVER_COST = 35;
export const LEADER_JOY_DRIVE_MEAL_COST = 4;
export const LEADER_JOY_DRIVE_MIN_SILVER = 35;
export const LEADER_JOY_DRIVE_MIN_MEAL = 10;

export interface TendDiseaseOutbreakDirective {
  colonistId?: string;
  colonistName?: string;
  diseaseId?: DiseaseId;
  medicineTier?: MedicineTier;
}

export interface CommissionBionicImplantDirective {
  implantId?: BionicImplantId;
  colonistId?: string;
  colonistName?: string;
}

export interface LaunchJoyVarietyDriveDirective {
  joyKind?: JoyKind;
}

export const LEADER_QUARANTINE_BLIGHT_MIN_DAY = 8;

export const LEADER_TRAIN_ANIMAL_MIN_DAY = 8;

export const LEADER_DISPATCH_CARAVAN_MIN_DAY = 10;
export const LEADER_DISPATCH_CARAVAN_MIN_MEALS = 4;
export const LEADER_DISPATCH_CARAVAN_DEFAULT_MIN_MEALS = 6;
export const LEADER_DISPATCH_CARAVAN_MIN_HOME_MEAL_RESERVE = 8;

export interface QuarantineCropBlightDirective {
  plotId?: string;
  cropId?: CropId;
  allBlighted?: boolean;
}

export interface TrainColonyAnimalDirective {
  animalId?: string;
  animalName?: string;
  speciesId?: AnimalSpeciesId;
  skill?: AnimalTrainingSkill;
  handlerName?: string;
}

export interface DispatchQuestCaravanDirective {
  questId?: string;
  questType?: WorldQuestType;
  colonistCount?: number;
  animalIds?: string[];
  mealsPacked?: number;
  silver?: number;
  extraCargoKg?: number;
}

export const LEADER_EMP_STRIKE_MIN_DAY = 10;
export const LEADER_EMP_SHELL_FABRICATE_STEEL = 15;
export const LEADER_BESTOW_TITLE_MIN_DAY = 10;
export const LEADER_CAST_PSYCAST_MIN_DAY = 10;
export const WAVE65_COMPACT_MAX_BYTES = 850;

export const LEADER_GESTATE_COMBAT_MECH_MIN_DAY = 10;
export const LEADER_ATOMIZE_WASTEPACKS_MIN_DAY = 10;
export const LEADER_HOST_IDEOLOGY_RITUAL_MIN_DAY = 10;
export const LEADER_IDEO_RITUAL_TEA_BREW_MEAL_COST = 1;
export const LEADER_IDEO_RITUAL_TEA_BREW_SILVER_COST = 3;
export const WAVE66_COMPACT_MAX_BYTES = 850;

export const LEADER_SUMMON_MECHANOID_BOSS_MIN_DAY = 10;
export const LEADER_CONSECRATE_PSYCHIC_WARD_MIN_DAY = 10;
export const LEADER_RESOLVE_SIM_PROPOSAL_MIN_DAY = 10;
export const WAVE68_COMPACT_MAX_BYTES = Math.min(
  CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES,
  FREE_SIM_MINDS_COMPACT_MAX_BYTES,
);

export const LEADER_UPGRADE_ARCH_TIER_MIN_DAY = 10;
export const LEADER_COMMISSION_WING_MIN_DAY = 10;
export const LEADER_INSULATE_BIOME_ROOMS_MIN_DAY = 10;
export const WAVE69_COMPACT_MAX_BYTES = MULTI_ERA_COMPACT_SAVE_MAX_BYTES;

export type LeaderSimProposalDecision = 'approve' | 'defer' | 'veto';

export interface EmpStrikeMechClusterDirective {
  clusterId?: string;
  deliveryMode?: EmpDeliveryMode;
}

export interface BestowImperialTitleDirective {
  colonistId?: string;
  colonistName?: string;
  mode?: 'ceremony' | 'tribute_silver';
  silverTribute?: number;
}

export interface CastTacticalPsycastDirective {
  colonistId?: string;
  colonistName?: string;
  psycastId?: PsycastId;
  targetLabel?: string;
  enforceHeatLimiter?: boolean;
}

export interface GestateCombatMechDirective {
  mechType?: CombatMechTypeId;
  mechanitorId?: string;
  mechanitorName?: string;
  mechName?: string;
}

export interface AtomizeToxicWastepacksDirective {
  count?: number;
  bagPollution?: boolean;
}

export interface HostIdeologyRitualDirective {
  ritualId?: IdeologyRitualId;
  targetDissenterId?: string;
  targetDissenterName?: string;
}

export interface SummonMechanoidBossDirective {
  bossId?: MechanoidBossId;
  mechanitorId?: string;
  mechanitorName?: string;
}

export interface ConsecratePsychicWardDirective {
  moralGuideId?: string;
  moralGuideName?: string;
}

export interface ResolveSimProposalDirective {
  decision: LeaderSimProposalDecision;
  proposalId?: string;
}

export interface UpgradeArchitecturalTierDirective {
  targetTier?: MultiEraMaterialTierId;
  tileCount?: number;
}

export interface CommissionMegastructureWingDirective {
  wingId?: CivilizationWingId;
}

export interface InsulateBiomeRoomsDirective {
  roomCount?: number;
}

export interface LeaderCivDirectives {
  district_focus?: DistrictFocus;
  quota_priority?: QuotaPriorityDirective;
  crew_morale_plan?: CrewMoralePlan;
  strategic_note?: string;
  leader_speech?: string;
  storylet_option?: number;
  colony_edict?: ColonyEdictDirective;
  hold_festival?: ColonyFestivalKind;
  echo_treaty?: EchoTreatyDirective;
  fulfill_contract?: string;
  adopt_tradition?: ColonyTraditionId;
  convene_hearing?: PublicHearingRuling;
  install_relic?: FrontierRelicId;
  research_focus?: TechId;
  send_gift?: SendGiftDirective;
  call_allies?: CallAlliesDirective;
  repair_machines?: boolean;
  fabricate_component?: boolean;
  synthesize_medicine?: boolean;
  smelt_slag?: boolean;
  refuel_generators?: boolean;
  toggle_load_shed?: boolean;
  tame_horse?: boolean | TameHorseDirective;
  build_transport?: TransportModeId | BuildTransportDirective;
  commission_innovation?: InnovationCommissionAction | CommissionInnovationDirective;
  adopt_pet?: PetSpeciesId | AdoptPetDirective;
  launch_proactive_initiative?: LeaderProactiveKind | LaunchProactiveInitiativeDirective;
  enact_regime_decree?: RegimeDecreeAction | EnactRegimeDecreeDirective;
  trigger_lab_experiment?: boolean | ForbiddenInventionId | TriggerLabExperimentDirective;
  parley_nemesis?: NemesisEncounterAction | ParleyNemesisDirective;
  mediate_ai_schism?: MediateAiSchismAction | MediateAiSchismDirective;
  dispatch_federation_convoy?: DispatchFederationConvoyDirective;
  call_coalition_raid?: CallCoalitionRaidDirective;
  resolve_secession?: SecessionResolutionMethod | ResolveSecessionDirective;
  launch_transport_pod?: LaunchTransportPodDirective;
  launch_gravship_expedition?: OdysseyLandmarkId | LaunchGravshipExpeditionDirective;
  reinforce_containment?: boolean | ReinforceContainmentMode | ReinforceContainmentDirective;
  renew_steward_mandate?: boolean | string | RenewStewardMandateDirective;
  counter_schemer_plot?: boolean | CounterSchemerMethod | CounterSchemerPlotDirective;
  gestate_helper_mech?: LeaderHelperMechKind | GestateHelperMechDirective;
  fire_counter_battery?: boolean | SiegeShellKind | FireCounterBatteryDirective;
  order_siege_sortie?: boolean | OrderSiegeSortieDirective;
  fund_innovation?: boolean | string | FundInnovationDirective;
  sponsor_schooling?: boolean | SponsorSchoolingDirective;
  propose_frontier_doctrine?: boolean | FrontierDomain | InnovationId | ProposeFrontierDoctrineDirective;
  commission_alien_forge?: boolean | AlienEquipmentId | CommissionAlienForgeDirective;
  expand_city_avenues?: boolean | ExpandCityAvenuesDirective;
  sponsor_schoolhouse_fest?: boolean | SponsorSchoolhouseFestDirective;
  found_daughter_colony?: boolean | DaughterColonySpecialization | FoundDaughterColonyDirective;
  reinforce_daughter_colony?: boolean | string | ReinforceDaughterColonyDirective;
  convene_peace_summit?: boolean | RivalEmpireId | ConvenePeaceSummitDirective;
  counter_crusade_envoy?: boolean | 'missionary' | 'coalition' | RivalEmpireId | CounterCrusadeEnvoyDirective;
  host_town_festival?: boolean | TownFestivalId | HostTownFestivalDirective;
  tend_disease_outbreak?: boolean | DiseaseId | TendDiseaseOutbreakDirective;
  commission_bionic_implant?: boolean | BionicImplantId | CommissionBionicImplantDirective;
  launch_joy_variety_drive?: boolean | JoyKind | LaunchJoyVarietyDriveDirective;
  quarantine_crop_blight?: boolean | CropId | QuarantineCropBlightDirective;
  train_colony_animal?: boolean | AnimalTrainingSkill | AnimalSpeciesId | TrainColonyAnimalDirective;
  dispatch_quest_caravan?: boolean | WorldQuestType | DispatchQuestCaravanDirective;
  emp_strike_mech_cluster?: boolean | EmpDeliveryMode | EmpStrikeMechClusterDirective;
  bestow_imperial_title?: boolean | 'ceremony' | 'tribute_silver' | BestowImperialTitleDirective;
  cast_tactical_psycast?: boolean | PsycastId | CastTacticalPsycastDirective;
  gestate_combat_mech?: boolean | CombatMechTypeId | GestateCombatMechDirective;
  atomize_toxic_wastepacks?: boolean | number | AtomizeToxicWastepacksDirective;
  host_ideology_ritual?: boolean | IdeologyRitualId | HostIdeologyRitualDirective;
  summon_mechanoid_boss?: boolean | MechanoidBossId | SummonMechanoidBossDirective;
  consecrate_psychic_ward?: boolean | ConsecratePsychicWardDirective;
  resolve_sim_proposal?: LeaderSimProposalDecision | ResolveSimProposalDirective;
  upgrade_architectural_tier?: boolean | MultiEraMaterialTierId | UpgradeArchitecturalTierDirective;
  commission_megastructure_wing?: boolean | CivilizationWingId | CommissionMegastructureWingDirective;
  insulate_biome_rooms?: boolean | number | InsulateBiomeRoomsDirective;
}

export interface ProductionStationCounts {
  forge: number;
  mill: number;
  loom: number;
  sewing_table: number;
  herb_bench: number;
}

export interface SocialVenueCounts {
  tavern_bar: number;
  hearth_cafe: number;
  game_hall: number;
}

export interface CivThermalStatus {
  rooms: number;
  coldCellars: number;
  heatedBeds: number;
  shelteredBeds: number;
  totalBeds: number;
  ambientTempC: number;
}

export interface CivStressSnapshot {
  stress: number;
  maxStress: 400;
  level: 0 | 1 | 2 | 3 | 4;
  dominantAxis: PersonalityAxis | 'balanced';
  axisLabel: string;
  stressedCount: number;
}

export interface CivStoryletPromptOption {
  index: number;
  label: string;
  tradeoff: string;
}

export interface CivSocietySnapshot {
  topStressed: CivStressSnapshot;
  bonds: number;
  rivalries: number;
  pendingStorylets: number;
  activeStorylet?: {
    category: string;
    options: CivStoryletPromptOption[];
  };
  innGuests: number;
  factionCommissions: number;
}

export interface CivQuotaSnapshot {
  id: LeaderQuotaId;
  stock: number;
  target: number;
  seeking?: boolean;
  boosted?: boolean;
  paused?: boolean;
}

export interface CivEconomySnapshot {
  quotas: CivQuotaSnapshot[];
  forgedHeirlooms: number;
  foodBalance: {
    meals: number;
    rawFood: number;
    mealsPerCrew: number;
    cookableMeals: number;
  };
}

export interface CivCharterEdictsSnapshot {
  active: ColonyEdictId[];
  max: number;
  available: ColonyEdictId[];
}

export interface CivFestivalsSnapshot {
  active?: ColonyFestivalKind;
  cooldown: number;
  mealCost: number;
  eligible: ColonyFestivalKind[];
}

export interface CivEchoCitySnapshot {
  id: string;
  name: string;
  pop: number;
  stance: EchoCityStance;
  meals: number;
  steel: number;
  treaties: EchoCityTreatyId[];
}

export interface CivFamilySnapshot {
  gen2: number;
  couples: number;
  heirlooms: number;
}

export interface CivRaiderIntelSnapshot {
  lastTactic?: RaiderCommanderTactic;
  weakFlank?: CardinalFlank;
}

export interface CivMarketReadyContract {
  id: string;
  item: ArtisanContractItemKey;
  qty: number;
  silver: number;
  trust: number;
}

export interface CivMarketSnapshot {
  headline: string;
  hotGoods: string[];
  readyContracts: CivMarketReadyContract[];
}

export interface CivCultureSnapshot {
  activeTraditions: ColonyTraditionId[];
  unlockableTradition: ColonyTraditionId | null;
  pendingHearing: string | null;
  hearingReady: boolean;
}

export interface CivRelicsSnapshot {
  discoveredCount: number;
  installedIds: FrontierRelicId[];
  readyToInstall: FrontierRelicId | null;
}

export interface CivTechSnapshot {
  active: TechId | null;
  unlockedCount: number;
  nextOptions: TechId[];
  topBottleneck: string | null;
}

export interface CivDepotSnapshot {
  coats: number;
  weapons: number;
  growTiles: number;
  stoves: number;
  armorAvgPct: number;
  helmetsCount: number;
}

export interface CivShipHullSnapshot {
  reactor: number;
  beams: number;
  engines: number;
  aiCores: number;
  caskets: number;
  ready: boolean;
}

export interface CivilizationContext {
  districts: {
    productionStations: ProductionStationCounts;
    socialVenues: SocialVenueCounts;
    thermal: CivThermalStatus;
  };
  society: CivSocietySnapshot;
  economy: CivEconomySnapshot;
  charter_edicts: CivCharterEdictsSnapshot;
  festivals: CivFestivalsSnapshot;
  private_venues: number;
  echo_cities: CivEchoCitySnapshot[];
  family: CivFamilySnapshot;
  raider_intel?: CivRaiderIntelSnapshot;
  market: CivMarketSnapshot;
  culture: CivCultureSnapshot;
  relics: CivRelicsSnapshot;
  tech: CivTechSnapshot;
  depot: CivDepotSnapshot;
  shipHull?: CivShipHullSnapshot;
  tatteredGear?: number;
  alliedAidFactions?: FactionId[];
  components?: number;
  chemfuel?: number;
  brokenMachines?: number;
  deepDrills?: number;
  sculptures?: number;
  powerNetW?: number;
  generatorsDry?: number;
  geysersUntapped?: number;
  frontierTransport?: CivFrontierTransportSnapshot;
  norlandCourt?: CivNorlandCourtSnapshot;
  regime?: CivRegimeSnapshot;
  petsAndDrive?: CivPetsAndDriveSnapshot;
  aiSchismStage?: AiSchismStage;
  forbiddenInventions?: number;
  activeNemesis?: number;
  blackMarketHeat?: number;
  powerArmors?: number;
  shieldBelts?: number;
  fedMembers?: number;
  fedCrisis?: number;
  orbitalShip?: OrbitalShipArchetype;
  podsReady?: number;
  monolithLv?: 1 | 2 | 3;
  gravshipReady?: boolean;
  anomRisk?: number;
  stewardsDue?: number;
  schemers?: number;
  soleBooks?: number;
  helperMechs?: number;
  siegeType?: StrategicRaidArchetypeId;
  siegeMortars?: number;
  blindSpots?: number;
  innovActive?: string;
  innovReady?: number;
  marriages?: number;
  schoolKids?: number;
  civStage?: CivStageSnapshot;
  cityGrid?: CivCityGridSnapshot;
  alienGrid?: CivAlienGridSnapshot;
  expansion?: CivExpansionSnapshot;
  geopolitics?: CivGeopoliticsSnapshot;
  festival?: CivTownFestivalSnapshot;
  medMood?: CivMedMoodSnapshot;
  agriCaravan?: CivAgriCaravanSnapshot;
  mechRoyalty?: CivMechRoyaltySnapshot;
  biotechIdeo?: CivBiotechIdeoSnapshot;
  synMinds?: CivSynMindsSnapshot;
  multiEraArch?: CivMultiEraArchSnapshot;
  activeDirective?: {
    district_focus?: DistrictFocus;
    crew_morale_plan?: CrewMoraleVenue;
    research_focus?: TechId;
  };
}

export interface CivStageSnapshot {
  stage: CivilizationStageNumber;
  next?: string;
}

export interface CivCityGridSnapshot {
  score: number;
  schoolDesks: number;
}

export interface CivAlienGridSnapshot {
  operational: number;
  zeroPointW: number;
}

export interface CivExpansionSnapshot {
  daughters: number;
  raided: number;
  worlds: number;
  offworldReady: boolean;
}

export interface CivGeopoliticsSnapshot {
  ultimatums: number;
  missionaries: number;
  coalitionThreat: number;
  pacts: number;
}

export interface CivTownFestivalSnapshot {
  active: boolean;
  moodAura: number;
  memoirs: number;
}

export interface CivMedMoodSnapshot {
  diseases: number;
  worstGap: number;
  breaks: number;
  inspirations: number;
  avgRoom: number;
}

export interface CivAgriCaravanSnapshot {
  blighted: number;
  hazard: ClimateHazardId | null;
  tamed: number;
  bonded: number;
  caravans: number;
  quests: number;
}

export interface CivMechRoyaltySnapshot {
  clusters: number;
  shields: number;
  mortars: number;
  mechs: number;
  wreckage: number;
  nobles: number;
  readyBestow: number;
  avgFocus: number;
}

export interface CivBiotechIdeoSnapshot {
  mechs: number;
  freeBw: number;
  unfrozenWaste: number;
  pollution: number;
  genes: number;
  dissenters: number;
  ritualsReady: number;
  relics: number;
}

export interface CivSynMindsSnapshot {
  boss?: MechanoidBossId;
  bossHpPct?: number;
  chips: number;
  schism: number;
  wardDays: number;
  voidDread: number;
  minds: number;
  proposals: number;
  tension: number;
}

export interface CivMultiEraArchSnapshot {
  tier: MultiEraMaterialTierId;
  wings: number;
  building?: CivilizationWingId;
  next: MultiEraPlanActionKind;
  unins?: number;
  stall?: 1;
}

export interface CivFrontierTransportSnapshot {
  tamedHorses: number;
  wildHorses: number;
  vehicles: number;
  inTransit: number;
}

export interface CivNorlandCourtSnapshot {
  books: number;
  activeExp: number;
  doneExp: number;
  schemers: number;
}

export interface CivRegimeSnapshot {
  type: GovernmentRegimeId;
  legitimacy: number;
  drift: number;
  civilWarStage: number;
}

export interface CivPetsAndDriveSnapshot {
  pets: number;
  daughters: number;
  dispatches: number;
  topInitiative?: ProactiveInitiativeKind;
}

export interface ColonyBrief extends Brief {
  planning?: boolean;
  civ: CivilizationContext;
}

export interface ActiveCivDirectivesView {
  districtFocus?: DistrictFocus;
  moralePlan?: { venue: CrewMoraleVenue; minStress: number };
  lastQuota?: QuotaPriorityDirective;
  strategicNote?: string;
  lastLeaderSpeech?: string;
  lastStoryletOutcome?: string;
  lastEdictOutcome?: string;
  lastFestivalOutcome?: string;
  lastEchoTreatyOutcome?: string;
  lastContractOutcome?: string;
  lastTraditionOutcome?: string;
  lastHearingOutcome?: string;
  lastRelicOutcome?: string;
  researchFocus?: TechId;
  lastGiftOutcome?: string;
  lastAlliesOutcome?: string;
  lastRepairOutcome?: string;
  lastFabricateOutcome?: string;
  lastSynthMedicineOutcome?: string;
  lastSmeltSlagOutcome?: string;
  lastRefuelOutcome?: string;
  lastLoadShedOutcome?: string;
  lastHorseTameOutcome?: string;
  lastTransportOutcome?: string;
  lastInnovationOutcome?: string;
  lastPetOutcome?: string;
  lastProactiveOutcome?: string;
  lastRegimeDecreeOutcome?: string;
  lastLabExperimentOutcome?: string;
  lastNemesisParleyOutcome?: string;
  lastAiSchismOutcome?: string;
  lastFederationConvoyOutcome?: string;
  lastCoalitionRaidOutcome?: string;
  lastSecessionOutcome?: string;
  lastTransportPodOutcome?: string;
  lastGravshipExpeditionOutcome?: string;
  lastContainmentReinforceOutcome?: string;
  lastStewardMandateOutcome?: string;
  lastSchemerPlotOutcome?: string;
  lastHelperMechOutcome?: string;
  lastCounterBatteryOutcome?: string;
  lastSiegeSortieOutcome?: string;
  lastInnovationFundedOutcome?: string;
  lastSchoolingSponsoredOutcome?: string;
  lastFrontierDoctrineOutcome?: string;
  lastAlienForgeOutcome?: string;
  lastCityAvenuesOutcome?: string;
  lastSchoolhouseFestOutcome?: string;
  lastDaughterColonyFoundedOutcome?: string;
  lastDaughterColonyReinforcedOutcome?: string;
  lastPeaceSummitOutcome?: string;
  lastCounterEnvoyOutcome?: string;
  lastTownFestivalOutcome?: string;
  lastDiseaseTendOutcome?: string;
  lastBionicImplantOutcome?: string;
  lastJoyVarietyDriveOutcome?: string;
  lastCropBlightQuarantineOutcome?: string;
  lastAnimalTrainingOutcome?: string;
  lastQuestCaravanOutcome?: string;
  lastEmpStrikeOutcome?: string;
  lastImperialTitleOutcome?: string;
  lastTacticalPsycastOutcome?: string;
  lastCombatMechOutcome?: string;
  lastWastepackAtomizeOutcome?: string;
  lastIdeologyRitualOutcome?: string;
  lastMechanoidBossOutcome?: string;
  lastPsychicWardOutcome?: string;
  lastSimProposalOutcome?: string;
  lastArchTierUpgradeOutcome?: string;
  lastMegastructureWingOutcome?: string;
  lastBiomeInsulationOutcome?: string;
  districtApplied: number;
  moraleApplied: number;
  until: number;
}

type StoredCivDirector = {
  grant: number;
  until: number;
  districtFocus?: DistrictFocus;
  moralePlan?: { venue: CrewMoraleVenue; minStress: number; until: number };
  lastQuota?: QuotaPriorityDirective;
  strategicNote?: string;
  lastLeaderSpeech?: string;
  lastStoryletOutcome?: string;
  lastEdictOutcome?: string;
  lastFestivalOutcome?: string;
  lastEchoTreatyOutcome?: string;
  lastContractOutcome?: string;
  lastTraditionOutcome?: string;
  lastHearingOutcome?: string;
  lastRelicOutcome?: string;
  researchFocus?: TechId;
  lastGiftOutcome?: string;
  lastAlliesOutcome?: string;
  lastRepairOutcome?: string;
  lastFabricateOutcome?: string;
  lastSynthMedicineOutcome?: string;
  lastSmeltSlagOutcome?: string;
  lastRefuelOutcome?: string;
  lastLoadShedOutcome?: string;
  lastHorseTameOutcome?: string;
  lastTransportOutcome?: string;
  lastInnovationOutcome?: string;
  lastPetOutcome?: string;
  lastProactiveOutcome?: string;
  lastRegimeDecreeOutcome?: string;
  lastLabExperimentOutcome?: string;
  lastNemesisParleyOutcome?: string;
  lastAiSchismOutcome?: string;
  lastFederationConvoyOutcome?: string;
  lastCoalitionRaidOutcome?: string;
  lastSecessionOutcome?: string;
  lastTransportPodOutcome?: string;
  lastGravshipExpeditionOutcome?: string;
  lastContainmentReinforceOutcome?: string;
  lastStewardMandateOutcome?: string;
  lastSchemerPlotOutcome?: string;
  lastHelperMechOutcome?: string;
  lastCounterBatteryOutcome?: string;
  lastSiegeSortieOutcome?: string;
  lastInnovationFundedOutcome?: string;
  lastSchoolingSponsoredOutcome?: string;
  lastFrontierDoctrineOutcome?: string;
  lastAlienForgeOutcome?: string;
  lastCityAvenuesOutcome?: string;
  lastSchoolhouseFestOutcome?: string;
  lastDaughterColonyFoundedOutcome?: string;
  lastDaughterColonyReinforcedOutcome?: string;
  lastPeaceSummitOutcome?: string;
  lastCounterEnvoyOutcome?: string;
  lastTownFestivalOutcome?: string;
  lastDiseaseTendOutcome?: string;
  lastBionicImplantOutcome?: string;
  lastJoyVarietyDriveOutcome?: string;
  lastCropBlightQuarantineOutcome?: string;
  lastAnimalTrainingOutcome?: string;
  lastQuestCaravanOutcome?: string;
  lastEmpStrikeOutcome?: string;
  lastImperialTitleOutcome?: string;
  lastTacticalPsycastOutcome?: string;
  lastCombatMechOutcome?: string;
  lastWastepackAtomizeOutcome?: string;
  lastIdeologyRitualOutcome?: string;
  lastMechanoidBossOutcome?: string;
  lastPsychicWardOutcome?: string;
  lastSimProposalOutcome?: string;
  lastArchTierUpgradeOutcome?: string;
  lastMegastructureWingOutcome?: string;
  lastBiomeInsulationOutcome?: string;
  districtApplied: number;
  moraleApplied: number;
};

// Transient off-GameState storage so civilizational directives NEVER bloat colony saves.
const civDirectors = new WeakMap<GameState, StoredCivDirector>();

/** Wave 31 transient off-GameState runtime container for live Transport, Court/Books, Regime & Pets/Proactive Drive. */
export interface Wave31ColonyRuntimeState {
  horses: HorseRecord[];
  fleet: TransportFleetState;
  norland: NorlandCourtCombatState;
  government: GovernmentState;
  mayorPets: MayorPetsCivState;
}

const wave31RuntimeStates = new WeakMap<GameState, Wave31ColonyRuntimeState>();

/** Pure read-only peek of Wave 31 adviser runtime state (zero mutation, safe for Suite 108). */
export function peekWave31AdviserState(s: GameState): Wave31ColonyRuntimeState | undefined {
  return wave31RuntimeStates.get(s);
}

/** Attaches or updates Wave 31 runtime state for a GameState without bloating colony JSON saves. */
export function attachWave31AdviserState(
  s: GameState,
  partial?: Partial<Wave31ColonyRuntimeState>,
): Wave31ColonyRuntimeState {
  const existing = wave31RuntimeStates.get(s);
  const seed = Math.max(1, Math.trunc((s as GameState & { seed?: number }).seed ?? s.day * 131 + 31));
  const next: Wave31ColonyRuntimeState = {
    horses: partial?.horses ?? existing?.horses ?? [],
    fleet: partial?.fleet ?? existing?.fleet ?? createInitialTransportFleet(Math.max(1, s.day)),
    norland: partial?.norland ?? existing?.norland ?? createInitialNorlandCourtCombatState(),
    government: partial?.government ?? existing?.government ?? createInitialGovernmentState({ lastStepDay: Math.max(1, s.day) }),
    mayorPets: partial?.mayorPets ?? existing?.mayorPets ?? createMayorPetsCivState(),
  };
  wave31RuntimeStates.set(s, next);
  return next;
}

function ensureWave31AdviserState(s: GameState): Wave31ColonyRuntimeState {
  return wave31RuntimeStates.get(s) ?? attachWave31AdviserState(s);
}

const wave33EmergentStates = new WeakMap<GameState, EmergentSandboxState>();

/** Pure read-only peek of Wave 33 Emergent Sandbox runtime state (zero mutation, safe for Suite 108). */
export function peekWave33EmergentState(s: GameState): EmergentSandboxState | undefined {
  return wave33EmergentStates.get(s);
}

/** Attaches or initializes Wave 33 Emergent Sandbox state without bloating colony JSON saves. */
export function attachWave33EmergentState(
  s: GameState,
  state?: EmergentSandboxState,
): EmergentSandboxState {
  const existing = wave33EmergentStates.get(s);
  const seed = Math.max(1, Math.trunc((s as GameState & { seed?: number }).seed ?? s.day * 137 + 33));
  const next = state ?? existing ?? createInitialEmergentSandboxState(seed);
  wave33EmergentStates.set(s, next);
  return next;
}

function ensureWave33EmergentState(s: GameState): EmergentSandboxState {
  return wave33EmergentStates.get(s) ?? attachWave33EmergentState(s);
}

const wave35FederationStates = new WeakMap<GameState, FederationState>();

/** Pure read-only peek of Wave 35 Multi-Colony Federation state (zero mutation, safe for Suite 108). */
export function peekWave35FederationState(s: GameState): FederationState | undefined {
  return wave35FederationStates.get(s);
}

/** Attaches or updates Wave 35 Multi-Colony Federation state without bloating colony JSON saves. */
export function attachWave35FederationState(
  s: GameState,
  state?: FederationState,
): FederationState {
  const existing = wave35FederationStates.get(s);
  const seed = Math.max(1, Math.trunc((s as GameState & { mapSeed?: number; seed?: number }).mapSeed ?? (s as GameState & { seed?: number }).seed ?? s.day * 139 + 35));
  const next =
    state ??
    existing ??
    createInitialFederationState({
      seed,
      day: Math.max(1, s.day),
      charterName: `${s.colonyName || 'Frontier'} Federation`,
      homeName: s.colonyName || 'Home Colony',
      homePopulation: Math.max(1, s.pawns.filter(local).length),
      homeGarrisonPower: Math.max(20, s.pawns.filter(local).length * 14),
      homeStockpile: {
        wood: Math.max(0, Math.floor(s.resources.wood ?? 0)),
        stone: Math.max(0, Math.floor(s.resources.stone ?? 0)),
        steel: Math.max(0, Math.floor(s.resources.steel ?? 0)),
        raw_food: Math.max(0, Math.floor(s.resources.raw_food ?? 0)),
        meal: Math.max(0, Math.floor(s.resources.meal ?? 0)),
        medicine: Math.max(0, Math.floor(s.resources.medicine ?? 0)),
        component: Math.max(0, Math.floor(s.resources.component ?? 0)),
        chemfuel: Math.max(0, Math.floor(s.resources.chemfuel ?? 0)),
        silver: Math.max(0, Math.floor(s.resources.silver ?? 0)),
      },
    });
  wave35FederationStates.set(s, next);
  return next;
}

const wave38OrbitalStates = new WeakMap<GameState, CommsOrbitalPodsState>();

/** Pure read-only peek of Wave 38 Comms/Orbital/Pods state (zero mutation, safe for Suite 108). */
export function peekWave38OrbitalState(s: GameState): CommsOrbitalPodsState | undefined {
  return resolveWave38OrbitalStateReadOnly(s);
}

/** Attaches or initializes Wave 38 Comms/Orbital/Pods state without bloating colony JSON saves. */
export function attachWave38OrbitalState(
  s: GameState,
  state?: CommsOrbitalPodsState,
): CommsOrbitalPodsState {
  const existing = wave38OrbitalStates.get(s);
  const seed = Math.max(
    1,
    Math.trunc(
      (s as GameState & { mapSeed?: number; seed?: number }).mapSeed ??
        (s as GameState & { seed?: number }).seed ??
        s.day * 149 + 38,
    ),
  );
  const next = state ?? existing ?? createInitialCommsOrbitalPodsState({ seed, day: Math.max(1, s.day) });
  wave38OrbitalStates.set(s, next);
  return next;
}

function resolveWave38OrbitalStateReadOnly(s: GameState): CommsOrbitalPodsState | undefined {
  const attached = wave38OrbitalStates.get(s);
  if (attached) return attached;
  const aug = s as GameState & {
    livingExpansion?: { commsOrbital?: CommsOrbitalPodsState | CompactCommsOrbitalPodsSave };
    wave37CommsOrbital?: CommsOrbitalPodsState | CompactCommsOrbitalPodsSave;
  };
  const persisted = aug.livingExpansion?.commsOrbital ?? aug.wave37CommsOrbital;
  if (!persisted || typeof persisted !== 'object') return undefined;
  if (Array.isArray((persisted as CommsOrbitalPodsState).structures)) {
    return persisted as CommsOrbitalPodsState;
  }
  try {
    return deserializeCommsOrbitalPodsState(persisted as CompactCommsOrbitalPodsSave);
  } catch {
    return undefined;
  }
}

function persistWave38OrbitalState(s: GameState, next: CommsOrbitalPodsState): void {
  wave38OrbitalStates.set(s, next);
  const aug = s as GameState & {
    livingExpansion?: { commsOrbital?: CompactCommsOrbitalPodsSave };
    wave37CommsOrbital?: CompactCommsOrbitalPodsSave;
  };
  if (aug.livingExpansion?.commsOrbital || aug.wave37CommsOrbital) {
    const compact = serializeCommsOrbitalPodsState(next);
    if (aug.livingExpansion?.commsOrbital) {
      aug.livingExpansion.commsOrbital = compact;
    }
    if (aug.wave37CommsOrbital) {
      aug.wave37CommsOrbital = compact;
    }
  }
}

const wave38AnomalyOdysseyStates = new WeakMap<GameState, AnomalyOdysseyState>();

/** Pure read-only peek of Wave 38 Anomaly & Odyssey state (zero mutation, safe for Suite 108). */
export function peekWave38AnomalyOdysseyState(s: GameState): AnomalyOdysseyState | undefined {
  return resolveWave38AnomalyOdysseyStateReadOnly(s);
}

/** Attaches or initializes Wave 38 Anomaly & Odyssey state without bloating colony JSON saves. */
export function attachWave38AnomalyOdysseyState(
  s: GameState,
  state?: AnomalyOdysseyState,
): AnomalyOdysseyState {
  const existing = wave38AnomalyOdysseyStates.get(s);
  const seed = Math.max(
    1,
    Math.trunc(
      (s as GameState & { mapSeed?: number; seed?: number }).mapSeed ??
        (s as GameState & { seed?: number }).seed ??
        s.day * 151 + 38,
    ),
  );
  const next = state ?? existing ?? createInitialAnomalyOdysseyState({ seed, day: Math.max(1, s.day) });
  wave38AnomalyOdysseyStates.set(s, next);
  return next;
}

function resolveWave38AnomalyOdysseyStateReadOnly(s: GameState): AnomalyOdysseyState | undefined {
  const attached = wave38AnomalyOdysseyStates.get(s);
  if (attached) return attached;
  const aug = s as GameState & {
    livingExpansion?: { anomalyOdyssey?: AnomalyOdysseyState | SerializedAnomalyOdysseyStateV1 };
    wave38AnomalyOdyssey?: AnomalyOdysseyState | SerializedAnomalyOdysseyStateV1;
  };
  const persisted = aug.livingExpansion?.anomalyOdyssey ?? aug.wave38AnomalyOdyssey;
  if (!persisted || typeof persisted !== 'object') return undefined;
  if ((persisted as AnomalyOdysseyState).monolith && (persisted as AnomalyOdysseyState).gravship) {
    return persisted as AnomalyOdysseyState;
  }
  try {
    return deserializeAnomalyOdysseyState(persisted as SerializedAnomalyOdysseyStateV1);
  } catch {
    return undefined;
  }
}

function persistWave38AnomalyOdysseyState(s: GameState, next: AnomalyOdysseyState): void {
  wave38AnomalyOdysseyStates.set(s, next);
  const aug = s as GameState & {
    livingExpansion?: { anomalyOdyssey?: SerializedAnomalyOdysseyStateV1 };
    wave38AnomalyOdyssey?: SerializedAnomalyOdysseyStateV1;
  };
  if (aug.livingExpansion?.anomalyOdyssey || aug.wave38AnomalyOdyssey) {
    const compact = serializeAnomalyOdysseyState(next);
    if (aug.livingExpansion?.anomalyOdyssey) {
      aug.livingExpansion.anomalyOdyssey = compact;
    }
    if (aug.wave38AnomalyOdyssey) {
      aug.wave38AnomalyOdyssey = compact;
    }
  }
}

interface CompactWave39NorlandCourtLike {
  v?: number;
  d?: number;
  sd?: number;
  m?: Array<{ i: string; c: number; s: number; e: number }>;
  n?: Array<{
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
  b?: Array<{
    i: string;
    d: string;
    t: string;
    c: number;
    m: string[];
    s: KnowledgeBookSource;
  }>;
  gj?: Array<{ i: string; k: string }>;
  hm?: Array<{ i: string; k: string; g?: number; c?: number; a?: 0 }>;
  mandates?: StewardMandate[];
  nobles?: NoblePsycheState[];
  books?: KnowledgeBook[];
  gestationJobs?: Array<{ id?: string; mechKind?: string }>;
  helperMechs?: Array<{ id?: string; kind?: string; name?: string; gestatedDay?: number; active?: boolean }>;
}

interface ResolvedWave40CourtView {
  mandates: StewardMandate[];
  nobles: NoblePsycheState[];
  books: KnowledgeBook[];
  gestationJobCount: number;
}

const wave40HelperMechs = new WeakMap<GameState, LeaderHelperMechRecord[]>();

function isValidLeaderHelperMechKind(value: unknown): value is LeaderHelperMechKind {
  return value === 'agrihand' || value === 'lifter' || value === 'constructoid';
}

function isActiveCourtSchemer(n: NoblePsycheState): boolean {
  return (
    !n.exposed &&
    (Boolean(n.isSchemer) ||
      (n.coupPlotProgress ?? 0) > 0 ||
      (n.loyalty < SCHEMER_MAX_LOYALTY && n.ambition >= SCHEMER_MIN_AMBITION))
  );
}

function isSoleRiskKnowledgeBook(b: KnowledgeBook): boolean {
  const copies = Math.max(0, Math.floor(b.copies ?? 0));
  const masters = Array.isArray(b.masteredByPawnIds) ? b.masteredByPawnIds.length : 0;
  return (copies === 0 && masters === 1) || (copies === 1 && masters === 0);
}

/** Pure read-only peek of all active & recorded Biotech Helper Mechs across adviser, autopilot, and livingExpansion saves (zero mutation). */
export function peekWave40HelperMechs(s: GameState): LeaderHelperMechRecord[] {
  const seen = new Set<string>();
  const out: LeaderHelperMechRecord[] = [];
  const pushMech = (
    id: unknown,
    kind: unknown,
    name: unknown,
    gestatedDay: unknown,
    active: unknown,
  ): void => {
    if (typeof id !== 'string' || !id || seen.has(id) || !isValidLeaderHelperMechKind(kind)) return;
    seen.add(id);
    out.push({
      id,
      kind,
      name: typeof name === 'string' && name.trim() ? name : LEADER_HELPER_MECH_LABELS[kind],
      gestatedDay: typeof gestatedDay === 'number' && Number.isFinite(gestatedDay) ? Math.max(1, Math.floor(gestatedDay)) : 1,
      active: active !== false,
    });
  };

  for (const m of wave40HelperMechs.get(s) ?? []) {
    pushMech(m.id, m.kind, m.name, m.gestatedDay, m.active);
  }
  const autoMechs = (s.autoIndustry as { helperMechs?: ReadonlyArray<{ id?: string; kind?: string; name?: string; gestatedDay?: number; active?: boolean }> } | undefined)?.helperMechs;
  for (const m of autoMechs ?? []) {
    pushMech(m?.id, m?.kind, m?.name, m?.gestatedDay, m?.active);
  }
  const aug = s as GameState & {
    livingExpansion?: {
      norlandCourt?: CompactWave39NorlandCourtLike;
      helperMechs?: ReadonlyArray<{ id?: string; kind?: string; name?: string; gestatedDay?: number; active?: boolean }>;
    };
    wave39NorlandCourt?: CompactWave39NorlandCourtLike;
  };
  const persisted = aug.livingExpansion?.norlandCourt ?? aug.wave39NorlandCourt;
  if (persisted && typeof persisted === 'object') {
    if (Array.isArray(persisted.helperMechs)) {
      for (const m of persisted.helperMechs) {
        pushMech(m?.id, m?.kind, m?.name, m?.gestatedDay, m?.active);
      }
    }
    if (Array.isArray(persisted.hm)) {
      for (const m of persisted.hm) {
        pushMech(m?.i, m?.k, undefined, m?.g, m?.a !== 0);
      }
    }
  }
  for (const m of aug.livingExpansion?.helperMechs ?? []) {
    pushMech(m?.id, m?.kind, m?.name, m?.gestatedDay, m?.active);
  }
  return out;
}

/** Attaches Wave 40 Helper Mech records off-GameState (never bloats saves). */
export function attachWave40HelperMechs(
  s: GameState,
  mechs: readonly LeaderHelperMechRecord[],
): LeaderHelperMechRecord[] {
  const cloned = mechs.map(m => ({ ...m }));
  wave40HelperMechs.set(s, cloned);
  return cloned;
}

function resolveWave40NorlandCourtReadOnly(s: GameState): ResolvedWave40CourtView | undefined {
  const w31 = wave31RuntimeStates.get(s);
  const aug = s as GameState & {
    livingExpansion?: { norlandCourt?: CompactWave39NorlandCourtLike };
    wave39NorlandCourt?: CompactWave39NorlandCourtLike;
  };
  const persisted = aug.livingExpansion?.norlandCourt ?? aug.wave39NorlandCourt;
  const gestationJobCount =
    persisted && typeof persisted === 'object'
      ? Array.isArray(persisted.gestationJobs)
        ? persisted.gestationJobs.length
        : Array.isArray(persisted.gj)
          ? persisted.gj.length
          : 0
      : 0;

  if (w31?.norland) {
    return {
      mandates: w31.norland.mandates.map(m => ({ ...m })),
      nobles: w31.norland.nobles.map(n => ({ ...n })),
      books: w31.norland.books.map(b => ({ ...b, masteredByPawnIds: [...b.masteredByPawnIds] })),
      gestationJobCount,
    };
  }
  if (!persisted || typeof persisted !== 'object') return undefined;

  if (
    Array.isArray(persisted.mandates) ||
    Array.isArray(persisted.nobles) ||
    Array.isArray(persisted.books)
  ) {
    return {
      mandates: Array.isArray(persisted.mandates) ? persisted.mandates.map(m => ({ ...m })) : [],
      nobles: Array.isArray(persisted.nobles) ? persisted.nobles.map(n => ({ ...n })) : [],
      books: Array.isArray(persisted.books)
        ? persisted.books.map(b => ({ ...b, masteredByPawnIds: [...(b.masteredByPawnIds ?? [])] }))
        : [],
      gestationJobCount,
    };
  }

  if (Array.isArray(persisted.m) || Array.isArray(persisted.n) || Array.isArray(persisted.b)) {
    return {
      mandates: Array.isArray(persisted.m)
        ? persisted.m.map(m => ({
            stewardId: String(m.i),
            assignedBuildingCount: bounded(m.c, STEWARD_MAX_BUILDINGS, 0),
            issuedDay: Math.max(1, Math.floor(m.s)),
            expiresDay: Math.max(1, Math.floor(m.e)),
          }))
        : [],
      nobles: Array.isArray(persisted.n)
        ? persisted.n.map(n => ({
            nobleId: String(n.i),
            ...(n.n ? { name: String(n.n) } : {}),
            loyalty: bounded(n.l, 100, 0),
            ambition: bounded(n.a, 100, 0),
            jealousy: bounded(n.j, 100, 0),
            companionLongingDays: bounded(n.cl, 14, 0),
            personalSilver: Math.max(0, Math.floor(n.ps)),
            isSchemer: n.sc === 1,
            ...(n.hp === 1 ? { hasPartner: true } : {}),
            ...(typeof n.cp === 'number' ? { coupPlotProgress: bounded(n.cp, 100, 0) } : {}),
            ...(n.bt ? { bribeTarget: n.bt } : {}),
            ...(n.ex === 1 ? { exposed: true } : {}),
          }))
        : [],
      books: Array.isArray(persisted.b)
        ? persisted.b.map(b => ({
            id: String(b.i),
            doctrineId: String(b.d),
            title: String(b.t),
            copies: Math.max(0, Math.floor(b.c)),
            masteredByPawnIds: Array.isArray(b.m) ? b.m.map(id => String(id)) : [],
            source: b.s,
          }))
        : [],
      gestationJobCount,
    };
  }
  return undefined;
}

/** Pure read-only peek of Wave 40 Norland Noble Court state (zero mutation, safe for Suite 108). */
export function peekWave40NorlandCourtState(s: GameState): ResolvedWave40CourtView | undefined {
  return resolveWave40NorlandCourtReadOnly(s);
}

function persistWave40NorlandCourtUpdate(
  s: GameState,
  mandates: StewardMandate[],
  nobles: NoblePsycheState[],
): void {
  const w31 = wave31RuntimeStates.get(s);
  if (w31) {
    w31.norland = {
      ...w31.norland,
      mandates: mandates.map(m => ({ ...m })),
      nobles: nobles.map(n => ({ ...n })),
    };
  }
  const aug = s as GameState & {
    livingExpansion?: { norlandCourt?: CompactWave39NorlandCourtLike };
    wave39NorlandCourt?: CompactWave39NorlandCourtLike;
  };
  const applyToTarget = (target: CompactWave39NorlandCourtLike | undefined) => {
    if (!target || typeof target !== 'object') return;
    if (Array.isArray(target.mandates) || Array.isArray(target.nobles)) {
      target.mandates = mandates.map(m => ({ ...m }));
      target.nobles = nobles.map(n => ({ ...n }));
    }
    if (Array.isArray(target.m) || Array.isArray(target.n) || target.v === 1) {
      target.m = mandates.slice(-4).map(m => ({
        i: String(m.stewardId).slice(0, 24),
        c: bounded(m.assignedBuildingCount, STEWARD_MAX_BUILDINGS, 0),
        s: Math.max(1, Math.floor(m.issuedDay)),
        e: Math.max(1, Math.floor(m.expiresDay)),
      }));
      target.n = nobles.slice(-4).map((n, idx) => ({
        i: String(n.nobleId ?? `noble-${idx + 1}`).slice(0, 24),
        ...(n.name ? { n: String(n.name).slice(0, 22) } : {}),
        l: bounded(n.loyalty, 100, 0),
        a: bounded(n.ambition, 100, 0),
        j: bounded(n.jealousy, 100, 0),
        cl: bounded(n.companionLongingDays, 14, 0),
        ps: Math.max(0, Math.floor(n.personalSilver)),
        ...(n.isSchemer ? { sc: 1 as const } : {}),
        ...(n.hasPartner ? { hp: 1 as const } : {}),
        ...(n.coupPlotProgress ? { cp: bounded(n.coupPlotProgress, 100, 0) } : {}),
        ...(n.bribeTarget ? { bt: n.bribeTarget } : {}),
        ...(n.exposed ? { ex: 1 as const } : {}),
      }));
    }
  };
  applyToTarget(aug.livingExpansion?.norlandCourt);
  if (aug.wave39NorlandCourt && aug.wave39NorlandCourt !== aug.livingExpansion?.norlandCourt) {
    applyToTarget(aug.wave39NorlandCourt);
  }
}

const wave41StrategicSiegeStates = new WeakMap<GameState, StrategicSiegeState>();

function isValidCounterBatteryShellKind(value: unknown): value is SiegeShellKind {
  return value === 'he' || value === 'incendiary' || value === 'emp';
}

function isValidStrategicRaidArchetype(value: unknown): value is StrategicRaidArchetypeId {
  return (STRATEGIC_RAID_ARCHETYPE_IDS as readonly string[]).includes(String(value));
}

function resolveWave41StrategicSiegeReadOnly(s: GameState): StrategicSiegeState | undefined {
  const attached = wave41StrategicSiegeStates.get(s);
  if (attached) return attached;
  const aug = s as GameState & {
    livingExpansion?: { strategicSiege?: unknown };
    wave41StrategicSiege?: unknown;
  };
  const persisted = aug.livingExpansion?.strategicSiege ?? aug.wave41StrategicSiege;
  if (!persisted) return undefined;
  if (typeof persisted === 'string') {
    try {
      return deserializeStrategicSiegeState(persisted);
    } catch {
      return undefined;
    }
  }
  if (typeof persisted === 'object') {
    const obj = persisted as Record<string, unknown>;
    if (typeof obj.version === 'number' && typeof obj.nextRaidSeq === 'number') {
      return persisted as StrategicSiegeState;
    }
    if (typeof obj.v === 'number' && Array.isArray(obj.st)) {
      try {
        return deserializeStrategicSiegeState(obj);
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}

/** Pure read-only peek of Wave 41 Strategic Siege state (zero mutation, safe for Suite 108). */
export function peekWave41StrategicSiegeState(s: GameState): StrategicSiegeState | undefined {
  return resolveWave41StrategicSiegeReadOnly(s);
}

/** Attaches or initializes Wave 41 Strategic Siege state off-GameState (never bloats saves). */
export function attachWave41StrategicSiegeState(
  s: GameState,
  state?: StrategicSiegeState,
): StrategicSiegeState {
  const existing = wave41StrategicSiegeStates.get(s);
  const seed = Math.max(
    1,
    Math.trunc(
      (s as GameState & { mapSeed?: number; seed?: number }).mapSeed ??
        (s as GameState & { seed?: number }).seed ??
        Math.max(1, s.day) * 163 + 41,
    ),
  );
  const next = state ?? existing ?? createInitialStrategicSiegeState(seed, Math.max(1, Math.floor(s.day ?? 1)));
  wave41StrategicSiegeStates.set(s, next);
  return next;
}

function persistWave41StrategicSiegeState(s: GameState, next: StrategicSiegeState): void {
  wave41StrategicSiegeStates.set(s, next);
  const aug = s as GameState & {
    livingExpansion?: { strategicSiege?: unknown };
    wave41StrategicSiege?: unknown;
  };
  const encodeLikeExisting = (existing: unknown): unknown => {
    if (typeof existing === 'string') {
      return serializeStrategicSiegeState(next);
    }
    if (existing && typeof existing === 'object') {
      const obj = existing as Record<string, unknown>;
      if (typeof obj.v === 'number' && Array.isArray(obj.st)) {
        return JSON.parse(serializeStrategicSiegeState(next));
      }
      return next;
    }
    return existing;
  };
  if (aug.livingExpansion && aug.livingExpansion.strategicSiege !== undefined) {
    aug.livingExpansion.strategicSiege = encodeLikeExisting(aug.livingExpansion.strategicSiege);
  }
  if (aug.wave41StrategicSiege !== undefined) {
    aug.wave41StrategicSiege = encodeLikeExisting(aug.wave41StrategicSiege);
  }
}

interface CompactWave44MarriageEntry {
  id: string;
  a: string;
  an: string;
  b: string;
  bn: string;
  d: number;
  h: string;
  v: string;
}

interface CompactWave44ChildEntry {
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
}

interface CompactWave44InnovationEntry {
  id: string;
  pid: string;
  pn: string;
  d: number;
  st: 0 | 1 | 2;
  pr: number;
  fc: number;
  bd?: number;
}

interface CompactWave44DynastyInnovSave {
  v: 1;
  d: number;
  lb: number;
  tw: number;
  tg: number;
  tb: number;
  m: CompactWave44MarriageEntry[];
  c: CompactWave44ChildEntry[];
  i: CompactWave44InnovationEntry[];
}

const WAVE44_INNOVATION_ID_RE = /^[a-z0-9][a-z0-9_-]{1,39}$/;
const WAVE44_CHILD_ID_RE = /^[a-z0-9][a-z0-9_-]{0,23}$/;

function isValidFrontierDomain(v: unknown): v is FrontierDomain {
  return typeof v === 'string' && (FRONTIER_DOMAINS as readonly string[]).includes(v);
}

function isValidExperimentalInnovationId(v: unknown): v is InnovationId {
  return typeof v === 'string' && (EXPERIMENTAL_INNOVATION_IDS as readonly string[]).includes(v);
}

function isValidInnovationSlug(v: unknown, secretToBlock?: string): v is string {
  return (
    isSafeCouncilString(v, 2, 40, secretToBlock) &&
    WAVE44_INNOVATION_ID_RE.test(v.trim())
  );
}

function isValidChildSlug(v: unknown, secretToBlock?: string): v is string {
  return (
    isSafeCouncilString(v, 1, 24, secretToBlock) &&
    WAVE44_CHILD_ID_RE.test(v.trim())
  );
}

/** Pure read-only peek of persisted livingExpansion.dynastyInnov (zero mutation, safe for Suite 108). */
function resolveWave44DynastyInnovReadOnly(s: GameState): CompactWave44DynastyInnovSave | undefined {
  const aug = s as GameState & {
    livingExpansion?: { dynastyInnov?: unknown };
    wave43DynastyInnov?: unknown;
  };
  const raw = aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  return raw as CompactWave44DynastyInnovSave;
}

function cloneWave44DynastyInnov(
  raw: CompactWave44DynastyInnovSave | undefined,
  day: number,
): CompactWave44DynastyInnovSave {
  const safeDay = Math.max(1, Math.floor(day));
  return {
    v: 1,
    d: typeof raw?.d === 'number' && Number.isFinite(raw.d) ? Math.max(1, Math.floor(raw.d)) : safeDay,
    lb: typeof raw?.lb === 'number' && Number.isFinite(raw.lb) ? Math.max(0, Math.floor(raw.lb)) : 0,
    tw: typeof raw?.tw === 'number' && Number.isFinite(raw.tw) ? Math.max(0, Math.floor(raw.tw)) : 0,
    tg: typeof raw?.tg === 'number' && Number.isFinite(raw.tg) ? Math.max(0, Math.floor(raw.tg)) : 0,
    tb: typeof raw?.tb === 'number' && Number.isFinite(raw.tb) ? Math.max(0, Math.floor(raw.tb)) : 0,
    m: Array.isArray(raw?.m) ? raw.m.map(entry => ({ ...entry })) : [],
    c: Array.isArray(raw?.c) ? raw.c.map(entry => ({ ...entry })) : [],
    i: Array.isArray(raw?.i) ? raw.i.map(entry => ({ ...entry })) : [],
  };
}

function persistWave44DynastyInnov(s: GameState, next: CompactWave44DynastyInnovSave): void {
  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave43DynastyInnov?: unknown;
  };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.dynastyInnov = next;
  if (aug.wave43DynastyInnov !== undefined) {
    aug.wave43DynastyInnov = next;
  }
}

function readWave44DynastyInnovTelemetryReadOnly(s: GameState): {
  innovActive?: string;
  innovReady: number;
  marriages: number;
  schoolKids: number;
} {
  const raw = resolveWave44DynastyInnovReadOnly(s);
  if (!raw) {
    return { innovReady: 0, marriages: 0, schoolKids: 0 };
  }
  const marriages = bounded(Array.isArray(raw.m) ? raw.m.length : 0, 99, 0);
  let schoolKids = 0;
  if (Array.isArray(raw.c)) {
    for (const child of raw.c) {
      if (!child || typeof child !== 'object') continue;
      const stage = Math.floor(Number(child.st ?? -1));
      if (stage === 1 || stage === 2) {
        schoolKids += 1;
      }
    }
  }
  let innovActive: string | undefined;
  let innovReady = 0;
  if (Array.isArray(raw.i)) {
    for (const item of raw.i) {
      if (!item || typeof item !== 'object') continue;
      const st = Math.floor(Number(item.st ?? -1));
      if (st === 1 && !innovActive && isValidInnovationSlug(item.id)) {
        innovActive = item.id.trim();
      } else if (st === 0) {
        innovReady += 1;
      }
    }
  }
  return {
    ...(innovActive ? { innovActive } : {}),
    innovReady: bounded(innovReady, 9, 0),
    marriages,
    schoolKids: bounded(schoolKids, 99, 0),
  };
}

const WAVE49_ALIEN_MAX_SAVE_BYTES = 2048;

function isValidAlienEquipmentId(v: unknown): v is AlienEquipmentId {
  return typeof v === 'string' && (ALIEN_EQUIPMENT_IDS as readonly string[]).includes(v);
}

function shortenMissionStep(raw: string, maxLen = 28): string {
  const clean = sanitizeCouncilText(raw.replace(/_/g, ' '), 80);
  if (!clean) return '';
  if (clean.length <= maxLen) return clean.replace(/[.,;:!?]+$/, '').trim();
  const sliced = clean.slice(0, maxLen);
  const lastSpace = sliced.lastIndexOf(' ');
  const trimmed = (lastSpace >= 12 ? sliced.slice(0, lastSpace) : sliced).replace(/[.,;:!?]+$/, '').trim();
  return trimmed;
}

/** Pure read-only decoder of persisted AlienTechAscensionState (zero mutation, safe for Suite 108). */
function readWave49AlienAscensionReadOnly(s: GameState): AlienTechAscensionState {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 4901));
  const aug = s as GameState & {
    livingExpansion?: { alienAscension?: unknown };
    wave46AlienAscension?: unknown;
    wave45AlienAscension?: unknown;
  };
  const raw = aug.livingExpansion?.alienAscension ?? aug.wave46AlienAscension ?? aug.wave45AlienAscension;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return deserializeAlienTechAscension(raw);
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      if (typeof obj.p === 'string') return deserializeAlienTechAscension(obj.p);
      if (obj.p && typeof obj.p === 'object') {
        return deserializeAlienTechAscension(JSON.stringify(obj.p));
      }
    }
    if (Array.isArray(obj.sv) && Array.isArray(obj.eq)) {
      return deserializeAlienTechAscension(JSON.stringify(obj));
    }
    if (obj.salvage && typeof obj.salvage === 'object' && Array.isArray(obj.unlockedTechs)) {
      const full = obj as Partial<AlienTechAscensionState>;
      const seed =
        typeof full.seed === 'number' && Number.isFinite(full.seed) ? full.seed >>> 0 : fallbackSeed;
      const day =
        typeof full.day === 'number' && Number.isFinite(full.day)
          ? Math.max(1, Math.floor(full.day))
          : fallbackDay;
      const clone = createAlienTechAscensionState(seed, day);
      for (const sid of ALIEN_SALVAGE_IDS) {
        clone.salvage[sid] = Math.max(0, Math.floor(Number(full.salvage?.[sid]) || 0));
      }
      const seen = new Set<AlienBlueprintId>();
      for (const id of full.unlockedTechs ?? []) {
        if (id in ALIEN_BLUEPRINT_CATALOG && !seen.has(id)) {
          seen.add(id);
          clone.unlockedTechs.push(id);
        }
      }
      for (const eqId of ALIEN_EQUIPMENT_IDS) {
        clone.craftedEquipment[eqId] = Math.max(0, Math.floor(Number(full.craftedEquipment?.[eqId]) || 0));
      }
      if (full.builtTransports && typeof full.builtTransports === 'object') {
        clone.builtTransports.anti_grav_skimmer = Math.max(
          0,
          Math.floor(Number(full.builtTransports.anti_grav_skimmer) || 0),
        );
        clone.builtTransports.phase_gate_teleporter = Math.max(
          0,
          Math.floor(Number(full.builtTransports.phase_gate_teleporter) || 0),
        );
        clone.builtTransports.xeno_drive_gravship = Math.max(
          0,
          Math.floor(Number(full.builtTransports.xeno_drive_gravship) || 0),
        );
      }
      if (Array.isArray(full.androids)) {
        clone.androids = full.androids.slice(0, 6).map(a => ({ ...a }));
      }
      if (Array.isArray(full.provenance)) {
        clone.provenance = full.provenance.map(p => ({
          raidDay: Math.max(1, Math.floor(p.raidDay || day)),
          sourceFaction: sanitizeCouncilText(String(p.sourceFaction ?? 'Rival Stronghold').replace(/_/g, ' '), 24) || 'Rival Stronghold',
          artifacts: Array.isArray(p.artifacts)
            ? p.artifacts.filter((sid): sid is AlienSalvageId => sid in ALIEN_SALVAGE_CATALOG)
            : [],
          chronicleLine: sanitizeCouncilText(String(p.chronicleLine ?? '').replace(/_/g, ' '), 80),
        }));
      }
      if (Array.isArray(full.chronicle)) {
        clone.chronicle = full.chronicle.map(c => ({
          day: Math.max(1, Math.floor(c.day || day)),
          kind: c.kind ?? 'discovery',
          text: sanitizeCouncilText(String(c.text ?? '').replace(/_/g, ' '), 80),
        }));
      }
      return clone;
    }
  }
  return createAlienTechAscensionState(fallbackSeed, fallbackDay);
}

function persistWave49AlienAscensionCompact(s: GameState, nextSt: AlienTechAscensionState): void {
  const trimmed: AlienTechAscensionState = {
    ...nextSt,
    provenance: nextSt.provenance.slice(-4).map(p => ({
      ...p,
      sourceFaction: sanitizeCouncilText(p.sourceFaction.replace(/_/g, ' '), 20) || 'Rival Stronghold',
      chronicleLine: sanitizeCouncilText(p.chronicleLine.replace(/_/g, ' '), 80),
    })),
    chronicle: nextSt.chronicle.slice(-4).map(c => ({
      ...c,
      text: sanitizeCouncilText(c.text.replace(/_/g, ' '), 80),
    })),
  };
  const payloadObj = JSON.parse(serializeAlienTechAscension(trimmed)) as Record<string, unknown>;
  const wrapped = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: Math.max(1, Math.floor(nextSt.day)),
    p: payloadObj,
  };
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;
  if (bytes > WAVE49_ALIEN_MAX_SAVE_BYTES && Array.isArray(payloadObj.ch)) {
    while (bytes > WAVE49_ALIEN_MAX_SAVE_BYTES && payloadObj.ch.length > 0) {
      payloadObj.ch.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  if (bytes > WAVE49_ALIEN_MAX_SAVE_BYTES && Array.isArray(payloadObj.pr)) {
    while (bytes > WAVE49_ALIEN_MAX_SAVE_BYTES && payloadObj.pr.length > 0) {
      payloadObj.pr.shift();
      bytes = encoder.encode(JSON.stringify(wrapped)).length;
    }
  }
  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave46AlienAscension?: unknown;
  };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.alienAscension = wrapped;
  aug.wave46AlienAscension = wrapped;
}

/** Pure read-only Wave 49 telemetry (Civilization Mission Director, Master City Grid & Physical Alien Grid). */
function readWave49TelemetryReadOnly(s: GameState): {
  civStage?: CivStageSnapshot;
  cityGrid?: CivCityGridSnapshot;
  alienGrid?: CivAlienGridSnapshot;
} {
  const livingCrew = s.pawns.filter(local).length;
  const mission = evaluateCivilizationMission(s);
  const shortNext = shortenMissionStep(mission.nextObjective, 28);
  const civStage: CivStageSnapshot | undefined =
    livingCrew > 0
      ? {
          stage: mission.stage,
          ...(shortNext ? { next: shortNext } : {}),
        }
      : undefined;

  const masterplan = getCityMasterplanReport(s);
  const alienPhys = getAlienPhysicalGridSummary(s);

  const hasCityGrid =
    masterplan.specializedRooms.total > 0 ||
    masterplan.pavedAvenueTiles > 0 ||
    alienPhys.schoolDeskCount > 0;
  const cityGrid: CivCityGridSnapshot | undefined = hasCityGrid
    ? {
        score: bounded(masterplan.layoutScore, 100, 0),
        schoolDesks: bounded(alienPhys.schoolDeskCount, 99, 0),
      }
    : undefined;

  const hasAlienGrid =
    alienPhys.totalAlienMachinesOperational > 0 || alienPhys.zeroPointPowerW > 0;
  const alienGrid: CivAlienGridSnapshot | undefined = hasAlienGrid
    ? {
        operational: bounded(alienPhys.totalAlienMachinesOperational, 99, 0),
        zeroPointW: bounded(alienPhys.zeroPointPowerW, 50000, 0),
      }
    : undefined;

  return {
    ...(civStage ? { civStage } : {}),
    ...(cityGrid ? { cityGrid } : {}),
    ...(alienGrid ? { alienGrid } : {}),
  };
}

const WAVE50_OFFWORLD_MAX_SAVE_BYTES = 1350;

type Wave50OffworldWireFormat = 'none' | 'string' | 'wrapped_obj' | 'wrapped_str' | 'compact_obj' | 'full_obj';

function isValidDaughterSpecialization(value: unknown): value is DaughterColonySpecialization {
  return (
    typeof value === 'string' &&
    (DAUGHTER_COLONY_SPECIALIZATIONS as readonly string[]).includes(value)
  );
}

function isValidDaughterColonyId(value: unknown, secretToBlock?: string): value is string {
  if (!isSafeCouncilString(value, 2, 24, secretToBlock)) return false;
  return /^[a-z0-9_-]+$/i.test(value.trim());
}

/** Pure read-only decoder of persisted livingExpansion.offworld (zero mutation, safe for Suite 108). */
function readWave50OffworldReadOnly(s: GameState): {
  state: OffworldMigrationState;
  persisted: boolean;
  rawFormat: Wave50OffworldWireFormat;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 5004));
  const aug = s as GameState & {
    livingExpansion?: { offworld?: unknown };
    wave50Offworld?: unknown;
  };
  const raw = aug.livingExpansion?.offworld ?? aug.wave50Offworld;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeOffworldMigration(raw),
      persisted: true,
      rawFormat: 'string',
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      if (typeof obj.p === 'string') {
        return {
          state: deserializeOffworldMigration(obj.p),
          persisted: true,
          rawFormat: 'wrapped_str',
        };
      }
      if (obj.p && typeof obj.p === 'object') {
        return {
          state: deserializeOffworldMigration(JSON.stringify(obj.p)),
          persisted: true,
          rawFormat: 'wrapped_obj',
        };
      }
    }
    if (Array.isArray(obj.dc) && Array.isArray(obj.st)) {
      return {
        state: deserializeOffworldMigration(JSON.stringify(obj)),
        persisted: true,
        rawFormat: 'compact_obj',
      };
    }
    if (Array.isArray(obj.daughterColonies)) {
      const base = createOffworldMigrationState(
        typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        typeof obj.day === 'number' && Number.isFinite(obj.day)
          ? Math.max(1, Math.floor(obj.day))
          : fallbackDay,
      );
      const merged: OffworldMigrationState = {
        ...base,
        ...(obj as Partial<OffworldMigrationState>),
        chartedExoplanets: Array.isArray(obj.chartedExoplanets)
          ? [...(obj.chartedExoplanets as OffworldMigrationState['chartedExoplanets'])]
          : [],
        daughterColonies: [...(obj.daughterColonies as OffworldMigrationState['daughterColonies'])],
        legacyArchive: Array.isArray(obj.legacyArchive)
          ? [...(obj.legacyArchive as OffworldMigrationState['legacyArchive'])]
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? [...(obj.chronicle as OffworldMigrationState['chronicle'])]
          : [],
      };
      return {
        state: deserializeOffworldMigration(serializeOffworldMigration(merged)),
        persisted: true,
        rawFormat: 'full_obj',
      };
    }
  }
  return {
    state: createOffworldMigrationState(fallbackSeed, fallbackDay),
    persisted: false,
    rawFormat: 'none',
  };
}

function persistWave50OffworldCompact(
  s: GameState,
  nextSt: OffworldMigrationState,
  rawFormat: Wave50OffworldWireFormat,
): void {
  const trimmed: OffworldMigrationState = {
    ...nextSt,
    chronicle: nextSt.chronicle.slice(-4).map(c => ({
      ...c,
      text: sanitizeCouncilText(c.text.replace(/_/g, ' '), 72) || 'Frontier update.',
    })),
  };
  const payloadObj = JSON.parse(serializeOffworldMigration(trimmed)) as Record<string, unknown>;
  const day = Math.max(1, Math.floor(nextSt.day));
  const encoder = new TextEncoder();

  const buildEncoded = (): unknown => {
    if (rawFormat === 'string') return JSON.stringify(payloadObj);
    if (rawFormat === 'wrapped_str') {
      return { v: OFFWORLD_MIGRATION_SAVE_VERSION, d: day, p: JSON.stringify(payloadObj) };
    }
    if (rawFormat === 'compact_obj') return payloadObj;
    return { v: OFFWORLD_MIGRATION_SAVE_VERSION, d: day, p: payloadObj };
  };

  let encoded = buildEncoded();
  let bytes = encoder.encode(typeof encoded === 'string' ? encoded : JSON.stringify(encoded)).length;
  while (bytes > WAVE50_OFFWORLD_MAX_SAVE_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    encoded = buildEncoded();
    bytes = encoder.encode(typeof encoded === 'string' ? encoded : JSON.stringify(encoded)).length;
  }
  while (bytes > WAVE50_OFFWORLD_MAX_SAVE_BYTES && Array.isArray(payloadObj.la) && payloadObj.la.length > 1) {
    payloadObj.la.shift();
    encoded = buildEncoded();
    bytes = encoder.encode(typeof encoded === 'string' ? encoded : JSON.stringify(encoded)).length;
  }

  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave50Offworld?: unknown;
  };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.offworld = encoded;
  if (aug.wave50Offworld !== undefined) {
    aug.wave50Offworld = encoded;
  }
}

/** Pure read-only Wave 50 Territory Expansion & Off-World telemetry (omitted on Day 1-11 or when all zero). */
function readWave50ExpansionTelemetryReadOnly(s: GameState): CivExpansionSnapshot | undefined {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < MIN_DAUGHTER_COLONY_FOUND_DAY) return undefined;

  const { state: offworld } = readWave50OffworldReadOnly(s);
  const summary = getOffworldMigrationSummary(offworld);

  const shipChecklist = getModularShipChecklist(s);
  const alien = readWave49AlienAscensionReadOnly(s);
  const xenoGravshipBuilt = Math.max(
    0,
    Math.floor(alien.builtTransports?.xeno_drive_gravship ?? 0),
  );
  const livingAdults = s.pawns.filter(
    p => local(p) && p.isYouth !== true && !(typeof p.age === 'number' && p.age < 18),
  );
  const founderCap =
    shipChecklist.connectedCaskets > 0
      ? Math.min(6, shipChecklist.connectedCaskets)
      : 6;
  const foundersManifest = livingAdults.slice(0, founderCap).map(p => ({
    id: p.id,
    name: p.name,
  }));
  const androidManifest = (alien.androids ?? []).slice(0, 6).map(a => ({
    id: a.colonistId,
    name: a.colonistName,
  }));
  const supplies = createColonySupplyPool({
    wood: s.resources.wood,
    steel: s.resources.steel,
    stone: s.resources.stone,
    raw_food: s.resources.raw_food,
    meal: s.resources.meal,
    cloth: 0,
    silver: s.resources.silver,
    component: s.resources.component,
    chemfuel: s.resources.chemfuel,
  });

  const readiness = evaluateOffworldLaunchReadiness(offworld, {
    exoplanetId: 'verdant_gaia',
    starship: {
      hasReactor: shipChecklist.hasReactor,
      connectedBeams: shipChecklist.connectedBeams,
      requiredBeams: shipChecklist.requiredBeams,
      connectedEngines: shipChecklist.connectedEngines,
      requiredEngines: shipChecklist.requiredEngines,
      connectedAiCores: shipChecklist.connectedAiCores,
      requiredAiCores: shipChecklist.requiredAiCores,
      connectedCaskets: shipChecklist.connectedCaskets,
      requiredCaskets: Math.max(1, foundersManifest.length),
      hullComplete: shipChecklist.hullComplete,
    },
    alienTech: {
      xenoDriveGravshipBuilt: xenoGravshipBuilt,
      decodedAlienBlueprints: alien.unlockedTechs,
      ascendedAndroidCount: alien.androids.length,
    },
    supplies,
    manifest: {
      founders: foundersManifest,
      androids: androidManifest,
      knowledgeBooks: [],
      decodedAlienBlueprints: [],
    },
  });

  const daughters = bounded(summary.activeDaughterColonies, MAX_ACTIVE_DAUGHTER_COLONIES, 0);
  const raided = bounded(summary.activeFrontierRaids, MAX_ACTIVE_DAUGHTER_COLONIES, 0);
  const worlds = bounded(summary.totalMigrationsCompleted, 99, 0);
  const offworldReady = readiness.ready === true;

  if (daughters === 0 && raided === 0 && worlds === 0 && !offworldReady) {
    return undefined;
  }

  return {
    daughters,
    raided,
    worlds,
    offworldReady,
  };
}

const WAVE53_COMPACT_TARGET_BYTES = 1400;

function isValidRivalEmpireId(value: unknown): value is RivalEmpireId {
  return typeof value === 'string' && (RIVAL_EMPIRE_IDS as readonly string[]).includes(value);
}

function isValidTownFestivalId(value: unknown): value is TownFestivalId {
  return typeof value === 'string' && (TOWN_FESTIVAL_IDS as readonly string[]).includes(value);
}

function isValidMissionaryResponseMode(value: unknown): value is MissionaryResponseMode {
  return value === 'counter_debate' || value === 'tolerate_integrate';
}

function resolveWave53TownSeason(s: GameState, day: number): TownSeasonType {
  if (s.season === 'spring' || s.season === 'summer' || s.season === 'autumn' || s.season === 'winter') {
    return s.season;
  }
  return resolveTownSeason(day).season;
}

/** Pure read-only decoder of persisted livingExpansion.rivalGeopolitics (zero mutation, safe for Suite 108). */
function readWave53GeopoliticsReadOnly(s: GameState): {
  state: RivalGeopoliticsState;
  persisted: boolean;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 5301));
  const aug = s as GameState & {
    livingExpansion?: { rivalGeopolitics?: unknown };
    wave53RivalGeopolitics?: unknown;
  };
  const raw = aug.livingExpansion?.rivalGeopolitics ?? aug.wave53RivalGeopolitics;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return { state: deserializeRivalGeopolitics(raw), persisted: true };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      if (typeof obj.p === 'string') {
        return { state: deserializeRivalGeopolitics(obj.p), persisted: true };
      }
      if (obj.p && typeof obj.p === 'object') {
        return { state: deserializeRivalGeopolitics(JSON.stringify(obj.p)), persisted: true };
      }
    }
    if (Array.isArray(obj.e) && Array.isArray(obj.st)) {
      return { state: deserializeRivalGeopolitics(JSON.stringify(obj)), persisted: true };
    }
    if (Array.isArray(obj.empires)) {
      const base = createRivalGeopoliticsState(
        typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        typeof obj.day === 'number' && Number.isFinite(obj.day)
          ? Math.max(1, Math.floor(obj.day))
          : fallbackDay,
      );
      const merged: RivalGeopoliticsState = {
        ...base,
        ...(obj as Partial<RivalGeopoliticsState>),
        empires: (obj.empires as RivalGeopoliticsState['empires']).map(e => ({ ...e })),
        blocs: Array.isArray(obj.blocs)
          ? (obj.blocs as RivalGeopoliticsState['blocs']).map(b => ({ ...b, memberIds: [...b.memberIds] }))
          : [],
        activeMissionaries: Array.isArray(obj.activeMissionaries)
          ? (obj.activeMissionaries as RivalGeopoliticsState['activeMissionaries']).map(m => ({
              ...m,
              counterCost: { ...m.counterCost },
            }))
          : [],
        activeUltimatums: Array.isArray(obj.activeUltimatums)
          ? (obj.activeUltimatums as RivalGeopoliticsState['activeUltimatums']).map(u => ({
              ...u,
              tributeCost: { ...u.tributeCost },
              summitCost: { ...u.summitCost },
            }))
          : [],
        activeRaidAlerts: Array.isArray(obj.activeRaidAlerts)
          ? (obj.activeRaidAlerts as RivalGeopoliticsState['activeRaidAlerts']).map(r => ({ ...r }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as RivalGeopoliticsState['chronicle']).map(c => ({ ...c }))
          : [],
        aiMindLog: Array.isArray(obj.aiMindLog)
          ? (obj.aiMindLog as RivalGeopoliticsState['aiMindLog']).map(a => ({ ...a }))
          : [],
      };
      return {
        state: deserializeRivalGeopolitics(serializeRivalGeopolitics(merged)),
        persisted: true,
      };
    }
  }
  return {
    state: createRivalGeopoliticsState(fallbackSeed, fallbackDay),
    persisted: false,
  };
}

function persistWave53GeopoliticsCompact(
  s: GameState,
  nextSt: RivalGeopoliticsState,
): void {
  const payloadObj = JSON.parse(serializeRivalGeopolitics(nextSt)) as Record<string, unknown>;
  const day = Math.max(1, Math.floor(nextSt.day));
  const encoder = new TextEncoder();
  const buildEnvelope = () => ({
    v: RIVAL_GEOPOLITICS_SAVE_VERSION,
    d: day,
    p: payloadObj,
  });

  let envelope = buildEnvelope();
  let bytes = encoder.encode(JSON.stringify(envelope)).length;
  while (bytes > WAVE53_COMPACT_TARGET_BYTES && Array.isArray(payloadObj.am) && payloadObj.am.length > 1) {
    payloadObj.am.shift();
    envelope = buildEnvelope();
    bytes = encoder.encode(JSON.stringify(envelope)).length;
  }
  while (bytes > WAVE53_COMPACT_TARGET_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 1) {
    payloadObj.ch.shift();
    envelope = buildEnvelope();
    bytes = encoder.encode(JSON.stringify(envelope)).length;
  }
  while (bytes >= RIVAL_GEOPOLITICS_MAX_SAVE_BYTES && Array.isArray(payloadObj.am) && payloadObj.am.length > 0) {
    payloadObj.am.shift();
    envelope = buildEnvelope();
    bytes = encoder.encode(JSON.stringify(envelope)).length;
  }
  while (bytes >= RIVAL_GEOPOLITICS_MAX_SAVE_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    envelope = buildEnvelope();
    bytes = encoder.encode(JSON.stringify(envelope)).length;
  }

  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave53RivalGeopolitics?: unknown;
  };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.rivalGeopolitics = envelope;
  if (aug.wave53RivalGeopolitics !== undefined) {
    aug.wave53RivalGeopolitics = envelope;
  }
}

/** Pure read-only decoder of persisted livingExpansion.townMemoirs (zero mutation, safe for Suite 108). */
function readWave53TownMemoirsReadOnly(s: GameState): {
  state: LivingTownMemoirsState;
  persisted: boolean;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 5302));
  const fallbackSeason = resolveWave53TownSeason(s, fallbackDay);
  const aug = s as GameState & {
    livingExpansion?: { townMemoirs?: unknown };
    wave53TownMemoirs?: unknown;
  };
  const raw = aug.livingExpansion?.townMemoirs ?? aug.wave53TownMemoirs;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return { state: deserializeLivingTownMemoirs(raw), persisted: true };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      if (typeof obj.p === 'string') {
        return { state: deserializeLivingTownMemoirs(obj.p), persisted: true };
      }
      if (obj.p && typeof obj.p === 'object') {
        return { state: deserializeLivingTownMemoirs(JSON.stringify(obj.p)), persisted: true };
      }
    }
    if (Array.isArray(obj.st) && ('af' in obj || Array.isArray(obj.lm))) {
      return { state: deserializeLivingTownMemoirs(JSON.stringify(obj)), persisted: true };
    }
    if (Array.isArray(obj.livingMemoirs)) {
      const base = createLivingTownMemoirsState(
        typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        typeof obj.day === 'number' && Number.isFinite(obj.day)
          ? Math.max(1, Math.floor(obj.day))
          : fallbackDay,
        fallbackSeason,
      );
      const merged: LivingTownMemoirsState = {
        ...base,
        ...(obj as Partial<LivingTownMemoirsState>),
        festivalCooldownUntilDay: {
          ...(obj.festivalCooldownUntilDay as LivingTownMemoirsState['festivalCooldownUntilDay'] | undefined),
        },
        seasonFestivalsHostedThisYear: Array.isArray(obj.seasonFestivalsHostedThisYear)
          ? [...(obj.seasonFestivalsHostedThisYear as LivingTownMemoirsState['seasonFestivalsHostedThisYear'])]
          : [],
        livingMemoirs: (obj.livingMemoirs as LivingTownMemoirsState['livingMemoirs']).map(m => ({
          ...m,
          chapters: Array.isArray(m.chapters) ? m.chapters.map(ch => ({ ...ch })) : [],
        })),
        memorialHall: Array.isArray(obj.memorialHall)
          ? (obj.memorialHall as LivingTownMemoirsState['memorialHall']).map(m => ({
              ...m,
              notableKinds: Array.isArray(m.notableKinds) ? [...m.notableKinds] : [],
            }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as LivingTownMemoirsState['chronicle']).map(c => ({ ...c }))
          : [],
      };
      return {
        state: deserializeLivingTownMemoirs(serializeLivingTownMemoirs(merged)),
        persisted: true,
      };
    }
  }
  return {
    state: createLivingTownMemoirsState(fallbackSeed, fallbackDay, fallbackSeason),
    persisted: false,
  };
}

function persistWave53TownMemoirsCompact(
  s: GameState,
  nextSt: LivingTownMemoirsState,
): void {
  const payloadObj = JSON.parse(serializeLivingTownMemoirs(nextSt)) as Record<string, unknown>;
  const day = Math.max(1, Math.floor(nextSt.day));
  const encoder = new TextEncoder();
  const buildEnvelope = () => ({
    v: LIVING_TOWN_MEMOIRS_SAVE_VERSION,
    d: day,
    p: payloadObj,
  });

  let envelope = buildEnvelope();
  let bytes = encoder.encode(JSON.stringify(envelope)).length;
  while (bytes > WAVE53_COMPACT_TARGET_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 1) {
    payloadObj.ch.shift();
    envelope = buildEnvelope();
    bytes = encoder.encode(JSON.stringify(envelope)).length;
  }
  while (bytes >= LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    envelope = buildEnvelope();
    bytes = encoder.encode(JSON.stringify(envelope)).length;
  }

  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave53TownMemoirs?: unknown;
  };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.townMemoirs = envelope;
  if (aug.wave53TownMemoirs !== undefined) {
    aug.wave53TownMemoirs = envelope;
  }
}

/** Pure read-only Wave 53 Rival Geopolitics telemetry (omitted Day 1-13 or when all zero). */
function readWave53GeopoliticsTelemetryReadOnly(s: GameState): CivGeopoliticsSnapshot | undefined {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < LEADER_PEACE_SUMMIT_MIN_DAY) return undefined;

  const { state: geo, persisted } = readWave53GeopoliticsReadOnly(s);
  if (!persisted) return undefined;

  const summary = getRivalGeopoliticsSummary(geo);
  const ultimatums = bounded(summary.activeUltimatums.length, MAX_ACTIVE_ULTIMATUMS, 0);
  const missionaries = bounded(summary.activeMissionaries.length, MAX_ACTIVE_MISSIONARIES, 0);
  const coalitionThreat = bounded(summary.coalitionThreat, 100, 0);
  const pacts = bounded(summary.counterCoalitionCount, RIVAL_EMPIRE_IDS.length, 0);

  if (ultimatums === 0 && missionaries === 0 && coalitionThreat === 0 && pacts === 0) {
    return undefined;
  }

  return {
    ultimatums,
    missionaries,
    coalitionThreat,
    pacts,
  };
}

/** Pure read-only Wave 53 Living Town Festivals & Memoirs telemetry (omitted Day 1-7 or when all zero). */
function readWave53FestivalTelemetryReadOnly(s: GameState): CivTownFestivalSnapshot | undefined {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < LEADER_TOWN_FESTIVAL_MIN_DAY) return undefined;

  const { state: town, persisted } = readWave53TownMemoirsReadOnly(s);
  if (!persisted) return undefined;

  const summary = getLivingTownMemoirsSummary(town);
  const active = Boolean(summary.activeFestival && summary.activeFestival.endsOnDay >= day);
  const moodAura = bounded(summary.activeMoraleCapBonus, MAX_FESTIVAL_MORALE_BOOST, 0);
  const memoirs = bounded(
    summary.livingMemoirCount + summary.memorialEpitaphCount,
    MAX_LIVING_MEMOIRS + MAX_MEMORIAL_EPITAPHS,
    0,
  );

  if (!active && moodAura === 0 && memoirs === 0) {
    return undefined;
  }

  return {
    active,
    moodAura,
    memoirs,
  };
}

// ── Wave 62 Track 3: Pure Read-Only Med/Quality & Mood/Rooms Helpers (<=900 B compact) ──

const WAVE62_COMPACT_MAX_BYTES = 900;

function isValidDiseaseId(value: unknown): value is DiseaseId {
  return typeof value === 'string' && (DISEASE_IDS as readonly string[]).includes(value);
}

function isValidMedicineTier(value: unknown): value is MedicineTier {
  return typeof value === 'string' && (MEDICINE_TIERS as readonly string[]).includes(value);
}

function isValidBionicImplantId(value: unknown): value is BionicImplantId {
  return typeof value === 'string' && (BIONIC_IMPLANT_IDS as readonly string[]).includes(value);
}

function isValidJoyKind(value: unknown): value is JoyKind {
  return typeof value === 'string' && (JOY_KINDS as readonly string[]).includes(value);
}

function readWave62MedQualReadOnly(s: GameState): {
  state: RimworldMedicalQualityState;
  persisted: boolean;
  bridgeMeta: { ld?: number; od?: number };
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6201));
  const colonyName =
    sanitizeCouncilText((s.colonyName || 'Frontier Haven').replace(/_/g, ' '), 22) || 'Frontier Haven';
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const raw =
    aug.livingExpansion?.rimworldMedQual ??
    aug.livingExpansion?.medicalQuality ??
    aug.livingExpansion?.rimworldMedicalQuality;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeMedicalQualityFromSave(raw),
      persisted: true,
      bridgeMeta: {},
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta: { ld?: number; od?: number } = {};
    if (typeof obj.ld === 'number' && Number.isFinite(obj.ld)) bridgeMeta.ld = Math.floor(obj.ld);
    if (typeof obj.od === 'number' && Number.isFinite(obj.od)) bridgeMeta.od = Math.floor(obj.od);

    if ('p' in obj && obj.p !== undefined) {
      const inner = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      return {
        state: deserializeMedicalQualityFromSave(inner),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.st) && (Array.isArray(obj.ac) || typeof obj.v === 'number')) {
      return {
        state: deserializeMedicalQualityFromSave(JSON.stringify(obj)),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.activeCases)) {
      const base = createRimworldMedicalQualityState(
        typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        typeof obj.day === 'number' && Number.isFinite(obj.day) ? Math.max(1, Math.floor(obj.day)) : fallbackDay,
        typeof obj.colonyName === 'string' && obj.colonyName.trim() ? obj.colonyName : colonyName,
      );
      const merged: RimworldMedicalQualityState = {
        ...base,
        ...(obj as Partial<RimworldMedicalQualityState>),
        activeCases: (obj.activeCases as RimworldMedicalQualityState['activeCases']).map(c => ({ ...c })),
        bionicLoadouts: Array.isArray(obj.bionicLoadouts)
          ? (obj.bionicLoadouts as RimworldMedicalQualityState['bionicLoadouts']).map(b => ({
              ...b,
              implants: Array.isArray(b.implants) ? [...b.implants] : [],
            }))
          : [],
        fatalities: Array.isArray(obj.fatalities)
          ? (obj.fatalities as RimworldMedicalQualityState['fatalities']).map(f => ({ ...f }))
          : [],
        artWorks: Array.isArray(obj.artWorks)
          ? (obj.artWorks as RimworldMedicalQualityState['artWorks']).map(a => ({
              ...a,
              engraving: a.engraving ? { ...a.engraving } : a.engraving,
            }))
          : [],
        recentEvents: Array.isArray(obj.recentEvents)
          ? (obj.recentEvents as RimworldMedicalQualityState['recentEvents']).map(e => ({ ...e }))
          : [],
        stats:
          obj.stats && typeof obj.stats === 'object'
            ? { ...base.stats, ...(obj.stats as RimworldMedicalQualityState['stats']) }
            : base.stats,
      };
      return {
        state: deserializeMedicalQualityFromSave(serializeMedicalQualityForSave(merged)),
        persisted: true,
        bridgeMeta,
      };
    }
  }
  return {
    state: createRimworldMedicalQualityState(fallbackSeed, fallbackDay, colonyName),
    persisted: false,
    bridgeMeta: {},
  };
}

function persistWave62MedQualCompact(
  s: GameState,
  nextSt: RimworldMedicalQualityState,
  bridgeMeta?: { ld?: number; od?: number },
): void {
  const payloadObj = JSON.parse(serializeMedicalQualityForSave(nextSt)) as Record<string, unknown>;
  if (bridgeMeta?.ld !== undefined) payloadObj.ld = bridgeMeta.ld;
  if (bridgeMeta?.od !== undefined) payloadObj.od = bridgeMeta.od;

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  while (bytes > WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ev) && payloadObj.ev.length > 0) {
    payloadObj.ev.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  while (bytes > WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ft) && payloadObj.ft.length > 1) {
    payloadObj.ft.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  while (bytes > WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.aw) && payloadObj.aw.length > 2) {
    payloadObj.aw.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  while (bytes > WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ft) && payloadObj.ft.length > 0) {
    payloadObj.ft.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  while (bytes > MEDICAL_QUALITY_MAX_SAVE_BYTES && Array.isArray(payloadObj.aw) && payloadObj.aw.length > 0) {
    payloadObj.aw.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.rimworldMedQual = payloadObj;
}

function readWave62MoodMentalReadOnly(s: GameState): {
  state: RimworldMoodMentalState;
  persisted: boolean;
  bridgeMeta: { ld?: number };
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6202));
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const raw = aug.livingExpansion?.rimworldMoodMental ?? aug.livingExpansion?.moodMental;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeMoodMentalFromSave(raw),
      persisted: true,
      bridgeMeta: {},
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta: { ld?: number } = {};
    if (typeof obj.ld === 'number' && Number.isFinite(obj.ld)) bridgeMeta.ld = Math.floor(obj.ld);

    if ('p' in obj && obj.p !== undefined) {
      return {
        state: deserializeMoodMentalFromSave(obj.p),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.co) && Array.isArray(obj.st)) {
      return {
        state: deserializeMoodMentalFromSave(obj),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.colonists)) {
      const base = createRimworldMoodMentalState({
        seed: typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        day: typeof obj.day === 'number' && Number.isFinite(obj.day) ? Math.max(1, Math.floor(obj.day)) : fallbackDay,
      });
      const merged: RimworldMoodMentalState = {
        ...base,
        ...(obj as Partial<RimworldMoodMentalState>),
        colonists: (obj.colonists as RimworldMoodMentalState['colonists']).map(c => ({
          ...c,
          joyTolerance: { ...c.joyTolerance },
          activeBreak: c.activeBreak ? { ...c.activeBreak } : null,
          catharsis: c.catharsis ? { ...c.catharsis } : null,
          inspiration: c.inspiration ? { ...c.inspiration } : null,
        })),
        rooms: Array.isArray(obj.rooms)
          ? (obj.rooms as RimworldMoodMentalState['rooms']).map(r => ({ ...r }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as RimworldMoodMentalState['chronicle']).map(e => ({ ...e }))
          : [],
      };
      return {
        state: deserializeMoodMentalFromSave(serializeMoodMentalForSave(merged)),
        persisted: true,
        bridgeMeta,
      };
    }
  }
  return {
    state: createRimworldMoodMentalState({ seed: fallbackSeed, day: fallbackDay }),
    persisted: false,
    bridgeMeta: {},
  };
}

function persistWave62MoodMentalCompact(
  s: GameState,
  nextSt: RimworldMoodMentalState,
  bridgeMeta?: { ld?: number },
): void {
  const payloadObj = JSON.parse(serializeMoodMentalForSave(nextSt)) as Record<string, unknown>;
  if (bridgeMeta?.ld !== undefined) payloadObj.ld = bridgeMeta.ld;

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  while (bytes > WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  if (bytes > WAVE62_COMPACT_MAX_BYTES) {
    if (Array.isArray(payloadObj.co)) {
      for (const row of payloadObj.co as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[1] === 'string') {
          row[1] = row[1].slice(0, 12);
        }
      }
    }
    if (Array.isArray(payloadObj.rm)) {
      for (const row of payloadObj.rm as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[1] === 'string') {
          row[1] = row[1].slice(0, 14);
        }
      }
    }
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  while (bytes > WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.rm) && payloadObj.rm.length > 3) {
    payloadObj.rm.pop();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  while (bytes > MOOD_MENTAL_SAVE_MAX_BYTES && Array.isArray(payloadObj.rm) && payloadObj.rm.length > 0) {
    payloadObj.rm.pop();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.rimworldMoodMental = payloadObj;
}

/** Pure read-only clinic infrastructure detector for Leader medical & bionic directives. */
function detectAdviserClinicBonusesReadOnly(
  s: GameState,
  moodState?: RimworldMoodMentalState,
): {
  hasHospitalBed: boolean;
  hasVitalsMonitor: boolean;
  cleanRoom: boolean;
  roomCleanliness: number;
  roomLight: number;
} {
  const idx = getColonyIndex(s);
  const gridMedBeds = (idx.structureTiles.med_bed ?? []).filter(
    t => Boolean(t.structure && t.structure.hp > 0 && !t.structure.brokenDown),
  );
  const gridPowered = getColonyPower(s).powered && !isColonyLoadShedActive(s);

  let tempHasHospitalBed = false;
  let tempHasVitalsMonitor = false;
  const aug = s as GameState & {
    livingExpansion?: { structuresTemp?: unknown };
    wave36StructuresTemp?: unknown;
  };
  const stRaw = aug.livingExpansion?.structuresTemp ?? aug.wave36StructuresTemp;
  if (stRaw && typeof stRaw === 'object' && !Array.isArray(stRaw)) {
    const stObj = stRaw as Record<string, unknown>;
    if (Array.isArray(stObj.p)) {
      for (const row of stObj.p) {
        if (!Array.isArray(row) || row.length < 8) continue;
        const specIdx = Number(row[1]);
        const hp = Number(row[7]);
        if (!Number.isFinite(hp) || hp <= 0) continue;
        // STRUCTURE_IDS indices: 6 = hospital_bed, 7 = vitals_monitor
        if (specIdx === 6) tempHasHospitalBed = true;
        if (specIdx === 7 && gridPowered) tempHasVitalsMonitor = true;
      }
    } else if (Array.isArray(stObj.placements)) {
      for (const item of stObj.placements as Array<Record<string, unknown>>) {
        if (!item || typeof item !== 'object') continue;
        const hp = Number(item.hp ?? 0);
        if (!Number.isFinite(hp) || hp <= 0) continue;
        if (item.id === 'hospital_bed') tempHasHospitalBed = true;
        if (item.id === 'vitals_monitor' && gridPowered) tempHasVitalsMonitor = true;
      }
    }
  }

  const hasHospitalBed = gridMedBeds.length > 0 || tempHasHospitalBed;
  const hasVitalsMonitor = tempHasVitalsMonitor;
  const hospitalRoom = moodState?.rooms?.find(r => r.role === 'hospital');
  const enclosedMedBed = gridMedBeds.some(t => isTileEnclosed(s, t.x, t.y));
  const cleanRoom = hospitalRoom
    ? hospitalRoom.cleanliness >= 0
    : hasHospitalBed && (enclosedMedBed || tempHasHospitalBed) && idx.fireTiles.length === 0;
  const roomCleanliness = hospitalRoom
    ? Math.max(-2.0, Math.min(1.0, hospitalRoom.cleanliness))
    : cleanRoom
      ? 0.5
      : 0.0;
  const daylight = s.hour >= 6 && s.hour <= 20;
  const roomLight = hasHospitalBed && (gridPowered || daylight) ? 1.0 : daylight ? 0.85 : 0.65;

  return {
    hasHospitalBed,
    hasVitalsMonitor,
    cleanRoom,
    roomCleanliness,
    roomLight,
  };
}

function resolveAdviserAvailableJoyKinds(s: GameState): JoyKind[] {
  const counts = getColonyIndex(s).structureCounts;
  const kinds: JoyKind[] = ['social_hearth', 'solitary_walk'];
  if ((counts.tavern_bar ?? 0) > 0) kinds.push('tavern_brew');
  if ((counts.game_hall ?? 0) > 0) kinds.push('dexterity_games');
  if ((counts.research_bench ?? 0) > 0 || (counts.table ?? 0) > 0 || (counts.school_desk ?? 0) > 0) {
    kinds.push('cerebral_chess');
  }
  if ((counts.art_bench ?? 0) > 0 || (s.wardrobe?.sculptures?.length ?? 0) > 0) {
    kinds.push('art_gallery');
  }
  if ((counts.dream_dome ?? 0) > 0) kinds.push('cosmic_dream_dome');
  return kinds;
}

/** Pure read-only Wave 62 Medical/Quality & Mood/Rooms telemetry (omitted Day 1-7 or when all zero; zero PII, zero mutation). */
function readWave62MedMoodTelemetryReadOnly(s: GameState): CivMedMoodSnapshot | undefined {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < LEADER_TEND_OUTBREAK_MIN_DAY) return undefined;

  const medRead = readWave62MedQualReadOnly(s);
  const moodRead = readWave62MoodMentalReadOnly(s);
  if (!medRead.persisted && !moodRead.persisted) return undefined;

  const cases = medRead.persisted ? medRead.state.activeCases : [];
  const diseases = bounded(cases.length, MAX_ACTIVE_DISEASE_CASES, 0);
  let worstGap = 0;
  if (cases.length > 0) {
    let maxGap = -Infinity;
    for (const c of cases) {
      const gap = (c.severity - c.immunity) * 100;
      if (gap > maxGap) maxGap = gap;
    }
    worstGap = bounded(Math.round(maxGap), 100, -100);
  }

  const colonists = moodRead.persisted ? moodRead.state.colonists : [];
  const breaks = bounded(
    colonists.filter(c => c.activeBreak !== null && c.activeBreak.remainingDays > 0).length,
    16,
    0,
  );
  const inspirations = bounded(
    colonists.filter(c => c.inspiration !== null && c.inspiration.remainingDays > 0).length,
    16,
    0,
  );

  const rooms = moodRead.persisted ? moodRead.state.rooms : [];
  let avgRoom = 0;
  if (rooms.length > 0) {
    let totalScore = 0;
    for (const r of rooms) {
      totalScore += calculateRoomImpressiveness(r).score;
    }
    avgRoom = bounded(Math.round(totalScore / rooms.length), 100, 0);
  }

  if (diseases === 0 && worstGap === 0 && breaks === 0 && inspirations === 0 && avgRoom === 0) {
    return undefined;
  }

  return {
    diseases,
    worstGap,
    breaks,
    inspirations,
    avgRoom,
  };
}

// ── Wave 63 Track 3: Pure Read-Only Agri, Taming & World Caravan Helpers (<=900 B compact) ──

const WAVE63_COMPACT_MAX_BYTES = 900;

const WAVE63_HAZARD_PRIORITY: readonly ClimateHazardId[] = [
  'toxic_fallout',
  'volcanic_winter',
  'cold_snap',
  'heat_wave',
];

function isValidCropId(value: unknown): value is CropId {
  return typeof value === 'string' && (CROP_IDS as readonly string[]).includes(value);
}

function isValidClimateHazardId(value: unknown): value is ClimateHazardId {
  return typeof value === 'string' && (CLIMATE_HAZARD_IDS as readonly string[]).includes(value);
}

function isValidAnimalSpeciesId(value: unknown): value is AnimalSpeciesId {
  return typeof value === 'string' && (ANIMAL_SPECIES_IDS as readonly string[]).includes(value);
}

function isValidAnimalTrainingSkill(value: unknown): value is AnimalTrainingSkill {
  return typeof value === 'string' && (ANIMAL_TRAINING_SKILLS as readonly string[]).includes(value);
}

function isValidWorldQuestType(value: unknown): value is WorldQuestType {
  return typeof value === 'string' && (WORLD_QUEST_TYPES as readonly string[]).includes(value);
}

function readWave63AgriReadOnly(s: GameState): {
  state: AgriTamingCaravanState;
  persisted: boolean;
  bridgeMeta: { ld?: number; hd?: number };
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6204));
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const raw = aug.livingExpansion?.rimworldAgri;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeAgriTamingFromSave(raw),
      persisted: true,
      bridgeMeta: {},
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta: { ld?: number; hd?: number } = {};
    if (typeof obj.ld === 'number' && Number.isFinite(obj.ld)) bridgeMeta.ld = Math.floor(obj.ld);
    if (typeof obj.hd === 'number' && Number.isFinite(obj.hd)) bridgeMeta.hd = Math.floor(obj.hd);

    if ('p' in obj && obj.p !== undefined) {
      return {
        state: deserializeAgriTamingFromSave(obj.p),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.st) && (Array.isArray(obj.pl) || Array.isArray(obj.an) || typeof obj.v === 'number')) {
      return {
        state: deserializeAgriTamingFromSave(obj),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.plots) && Array.isArray(obj.animals)) {
      const base = createAgriTamingCaravanState({
        seed: typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        day: typeof obj.day === 'number' && Number.isFinite(obj.day) ? Math.max(1, Math.floor(obj.day)) : fallbackDay,
      });
      const merged: AgriTamingCaravanState = {
        ...base,
        ...(obj as Partial<AgriTamingCaravanState>),
        stockpile:
          obj.stockpile && typeof obj.stockpile === 'object'
            ? { ...base.stockpile, ...(obj.stockpile as Partial<AgriTamingCaravanState['stockpile']>) }
            : base.stockpile,
        plots: (obj.plots as AgriTamingCaravanState['plots']).map(p => ({ ...p })),
        activeHazards: Array.isArray(obj.activeHazards)
          ? (obj.activeHazards as AgriTamingCaravanState['activeHazards']).map(h => ({ ...h }))
          : [],
        colonistToxics: Array.isArray(obj.colonistToxics)
          ? (obj.colonistToxics as AgriTamingCaravanState['colonistToxics']).map(c => ({ ...c }))
          : [],
        animals: (obj.animals as AgriTamingCaravanState['animals']).map(a => ({
          ...a,
          training: { ...a.training },
        })),
        griefs: Array.isArray(obj.griefs)
          ? (obj.griefs as AgriTamingCaravanState['griefs']).map(g => ({ ...g }))
          : [],
        caravans: Array.isArray(obj.caravans)
          ? (obj.caravans as AgriTamingCaravanState['caravans']).map(c => ({
              ...c,
              animalIds: Array.isArray(c.animalIds) ? [...c.animalIds] : [],
            }))
          : [],
        quests: Array.isArray(obj.quests)
          ? (obj.quests as AgriTamingCaravanState['quests']).map(q => ({ ...q }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as AgriTamingCaravanState['chronicle']).map(e => ({ ...e }))
          : [],
      };
      return {
        state: deserializeAgriTamingFromSave(serializeAgriTamingForSave(merged)),
        persisted: true,
        bridgeMeta,
      };
    }
  }
  return {
    state: createAgriTamingCaravanState({ seed: fallbackSeed, day: fallbackDay }),
    persisted: false,
    bridgeMeta: {},
  };
}

function persistWave63AgriCompact(
  s: GameState,
  nextSt: AgriTamingCaravanState,
  bridgeMeta?: { ld?: number; hd?: number },
): void {
  const payloadObj = JSON.parse(serializeAgriTamingForSave(nextSt)) as Record<string, unknown>;
  if (bridgeMeta?.ld !== undefined) payloadObj.ld = bridgeMeta.ld;
  if (bridgeMeta?.hd !== undefined) payloadObj.hd = bridgeMeta.hd;

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  while (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  if (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.qs)) {
    payloadObj.qs = (payloadObj.qs as Array<unknown[]>).filter(row => !Array.isArray(row) || Number(row[5]) < 2);
    bytes = measure();
  }
  if (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cv)) {
    payloadObj.cv = (payloadObj.cv as Array<unknown[]>).filter(row => !Array.isArray(row) || Number(row[3]) < 3);
    bytes = measure();
  }
  if (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.tx)) {
    payloadObj.tx = (payloadObj.tx as Array<unknown[]>).filter(row => !Array.isArray(row) || Number(row[2]) > 0);
    bytes = measure();
  }
  if (bytes > WAVE63_COMPACT_MAX_BYTES) {
    if (Array.isArray(payloadObj.pl)) {
      for (const row of payloadObj.pl as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      }
    }
    if (Array.isArray(payloadObj.an)) {
      for (const row of payloadObj.an as Array<unknown[]>) {
        if (Array.isArray(row)) {
          if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
          if (typeof row[8] === 'string') row[8] = row[8].slice(0, 10);
        }
      }
    }
    if (Array.isArray(payloadObj.qs)) {
      for (const row of payloadObj.qs as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[2] === 'string') row[2] = row[2].slice(0, 14);
      }
    }
    if (Array.isArray(payloadObj.cv)) {
      for (const row of payloadObj.cv as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[1] === 'string') row[1] = row[1].slice(0, 12);
      }
    }
    if (Array.isArray(payloadObj.tx)) {
      for (const row of payloadObj.tx as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      }
    }
    if (Array.isArray(payloadObj.gr)) {
      for (const row of payloadObj.gr as Array<unknown[]>) {
        if (Array.isArray(row)) {
          if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
          if (typeof row[2] === 'string') row[2] = row[2].slice(0, 10);
        }
      }
    }
    bytes = measure();
  }
  while (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.tx) && payloadObj.tx.length > 0) {
    payloadObj.tx.pop();
    bytes = measure();
  }
  while (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.gr) && payloadObj.gr.length > 0) {
    payloadObj.gr.shift();
    bytes = measure();
  }
  while (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.qs)) {
    const qsArr = payloadObj.qs as Array<unknown[]>;
    let dropIdx = -1;
    for (let i = qsArr.length - 1; i >= 0; i -= 1) {
      if (Array.isArray(qsArr[i]) && Number(qsArr[i][5]) === 0) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) break;
    qsArr.splice(dropIdx, 1);
    bytes = measure();
  }
  while (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.pl)) {
    const plArr = payloadObj.pl as Array<unknown[]>;
    let dropIdx = -1;
    for (let i = plArr.length - 1; i >= 0; i -= 1) {
      if (Array.isArray(plArr[i]) && Number(plArr[i][7]) <= 0) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) break;
    plArr.splice(dropIdx, 1);
    bytes = measure();
  }
  while (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.an)) {
    const anArr = payloadObj.an as Array<unknown[]>;
    let dropIdx = -1;
    for (let i = anArr.length - 1; i >= 0; i -= 1) {
      if (Array.isArray(anArr[i]) && anArr[i][12] === 0) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) break;
    anArr.splice(dropIdx, 1);
    bytes = measure();
  }
  while (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.pl) && payloadObj.pl.length > 0) {
    payloadObj.pl.pop();
    bytes = measure();
  }
  while (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.qs) && payloadObj.qs.length > 0) {
    payloadObj.qs.pop();
    bytes = measure();
  }
  while (bytes > WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.an) && payloadObj.an.length > 0) {
    payloadObj.an.pop();
    bytes = measure();
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.rimworldAgri = payloadObj;
}

function resolveAdviserHandlingSkill(p: Pawn): number {
  const grow = Math.max(0, Math.floor(p.skills.growing ?? 0));
  const social = Math.max(0, Math.floor(p.origin?.socialSkill ?? 0));
  return Math.max(0, Math.min(20, Math.max(grow, social)));
}

function resolveAdviserSocialSkill(p: Pawn): number {
  const originSocial = Math.max(0, Math.floor(p.origin?.socialSkill ?? 0));
  const intel = Math.max(0, Math.floor(p.skills.intellectual ?? 0));
  const grow = Math.max(0, Math.floor(p.skills.growing ?? 0));
  return Math.max(0, Math.min(20, Math.max(originSocial, Math.round((intel + grow) / 2))));
}

function selectAdviserNextAnimalSkill(animal: ColonyAnimal): AnimalTrainingSkill | null {
  if (animal.training.obedience < ANIMAL_TRAINING_CATALOG.obedience.stepsRequired) {
    return 'obedience';
  }
  const order: readonly AnimalTrainingSkill[] =
    animal.speciesId === 'warg' || animal.speciesId === 'thrumbo'
      ? ['release_attack', 'rescue', 'haul']
      : ['haul', 'rescue', 'release_attack'];
  for (const sk of order) {
    if (animal.training[sk] < ANIMAL_TRAINING_CATALOG[sk].stepsRequired) {
      return sk;
    }
  }
  if (animal.trainingDecayProgress >= 35) {
    return 'obedience';
  }
  return null;
}

/** Pure read-only Wave 63 Agriculture, Animal Taming & World Caravan telemetry (omitted Day 1-7 or when all zero/clear; zero PII, zero mutation). */
function readWave63AgriCaravanTelemetryReadOnly(s: GameState): CivAgriCaravanSnapshot | undefined {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < LEADER_QUARANTINE_BLIGHT_MIN_DAY) return undefined;

  const agriRead = readWave63AgriReadOnly(s);
  if (!agriRead.persisted) return undefined;

  const st = agriRead.state;
  const blighted = bounded(st.plots.filter(p => p.blightedPct > 0).length, MAX_CROP_PLOTS, 0);
  let hazard: ClimateHazardId | null = null;
  for (const hid of WAVE63_HAZARD_PRIORITY) {
    if (st.activeHazards.some(h => h.id === hid && h.remainingDays > 0)) {
      hazard = hid;
      break;
    }
  }
  const livingAnimals = st.animals.filter(a => a.healthPct > 0);
  const tamed = bounded(livingAnimals.length, MAX_COLONY_ANIMALS, 0);
  const bonded = bounded(livingAnimals.filter(a => a.bondedColonistId !== null).length, MAX_COLONY_ANIMALS, 0);
  const caravans = bounded(
    st.caravans.filter(c => c.status === 'outbound' || c.status === 'at_site' || c.status === 'returning').length,
    MAX_ACTIVE_CARAVANS,
    0,
  );
  const quests = bounded(
    st.quests.filter(q => q.status === 'available' && q.expiresOnDay >= day).length,
    MAX_WORLD_QUESTS,
    0,
  );

  if (blighted === 0 && hazard === null && tamed === 0 && bonded === 0 && caravans === 0 && quests === 0) {
    return undefined;
  }

  return {
    blighted,
    hazard,
    tamed,
    bonded,
    caravans,
    quests,
  };
}

// ── Wave 65 Track 3: Mechanoid Clusters & Royalty Psycasts Read-Only Decoders, <=850 B Persistence & Telemetry ──

type AdviserWave65BridgeMeta = {
  ld?: number;
  hd?: number;
  sd?: number;
  ls?: number;
  cd?: number;
};

function isValidEmpDeliveryMode(value: unknown): value is EmpDeliveryMode {
  return typeof value === 'string' && (EMP_DELIVERY_MODES as readonly string[]).includes(value);
}

function isValidPsycastId(value: unknown): value is PsycastId {
  return typeof value === 'string' && (PSYCAST_IDS as readonly string[]).includes(value);
}

function extractAdviserWave65BridgeMeta(obj: Record<string, unknown>): AdviserWave65BridgeMeta {
  const meta: AdviserWave65BridgeMeta = {};
  if (typeof obj.ld === 'number' && Number.isFinite(obj.ld)) meta.ld = Math.floor(obj.ld);
  if (typeof obj.hd === 'number' && Number.isFinite(obj.hd)) meta.hd = Math.floor(obj.hd);
  if (typeof obj.sd === 'number' && Number.isFinite(obj.sd)) meta.sd = Math.floor(obj.sd);
  if (typeof obj.ls === 'number' && Number.isFinite(obj.ls)) meta.ls = Math.floor(obj.ls);
  if (typeof obj.cd === 'number' && Number.isFinite(obj.cd)) meta.cd = Math.floor(obj.cd);
  return meta;
}

function attachAdviserWave65BridgeMeta(
  payload: Record<string, unknown>,
  meta?: AdviserWave65BridgeMeta,
): void {
  if (!meta) return;
  if (meta.ld !== undefined) payload.ld = meta.ld;
  if (meta.hd !== undefined) payload.hd = meta.hd;
  if (meta.sd !== undefined) payload.sd = meta.sd;
  if (meta.ls !== undefined) payload.ls = meta.ls;
  if (meta.cd !== undefined) payload.cd = meta.cd;
}

/** Pure read-only decoder for `livingExpansion.mechClusters` (zero mutation, safe for Suite 108). */
function readWave65MechClustersReadOnly(s: GameState): {
  state: MechanoidClustersState;
  persisted: boolean;
  bridgeMeta: AdviserWave65BridgeMeta;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6401));
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const raw = aug.livingExpansion?.mechClusters;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeMechanoidClustersFromSave(raw),
      persisted: true,
      bridgeMeta: {},
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta = extractAdviserWave65BridgeMeta(obj);
    if ('p' in obj && obj.p !== undefined) {
      return {
        state: deserializeMechanoidClustersFromSave(obj.p),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.st) && (Array.isArray(obj.cl) || Array.isArray(obj.wk) || typeof obj.v === 'number')) {
      return {
        state: deserializeMechanoidClustersFromSave(obj),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.clusters)) {
      const base = createMechanoidClustersState({
        seed: typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        day: typeof obj.day === 'number' && Number.isFinite(obj.day) ? Math.max(1, Math.floor(obj.day)) : fallbackDay,
      });
      const merged: MechanoidClustersState = {
        ...base,
        ...(obj as Partial<MechanoidClustersState>),
        stockpile:
          obj.stockpile && typeof obj.stockpile === 'object'
            ? { ...base.stockpile, ...(obj.stockpile as Partial<MechanoidClustersState['stockpile']>) }
            : base.stockpile,
        clusters: (obj.clusters as MechanoidClustersState['clusters']).map(c => ({
          ...c,
          buildings: Array.isArray(c.buildings) ? c.buildings.map(b => ({ ...b })) : [],
          units: Array.isArray(c.units) ? c.units.map(u => ({ ...u })) : [],
        })),
        wreckages: Array.isArray(obj.wreckages)
          ? (obj.wreckages as MechanoidClustersState['wreckages']).map(w => ({ ...w }))
          : [],
        recentInjuries: Array.isArray(obj.recentInjuries)
          ? (obj.recentInjuries as MechanoidClustersState['recentInjuries']).map(inj => ({ ...inj }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as MechanoidClustersState['chronicle']).map(e => ({ ...e }))
          : [],
      };
      return {
        state: deserializeMechanoidClustersFromSave(serializeMechanoidClustersForSave(merged)),
        persisted: true,
        bridgeMeta,
      };
    }
  }
  return {
    state: createMechanoidClustersState({ seed: fallbackSeed, day: fallbackDay }),
    persisted: false,
    bridgeMeta: {},
  };
}

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.mechClusters`, preserving full 32-char IDs and bridge metadata. */
function persistWave65MechClustersCompact(
  s: GameState,
  nextSt: MechanoidClustersState,
  bridgeMeta?: AdviserWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(serializeMechanoidClustersForSave(nextSt)) as Record<string, unknown>;
  attachAdviserWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  if (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk)) {
    payloadObj.wk = (payloadObj.wk as Array<unknown[]>).filter(w => !Array.isArray(w) || Number(w[5]) === 0);
    bytes = measure();
  }
  if (bytes > WAVE65_COMPACT_MAX_BYTES) {
    if (Array.isArray(payloadObj.cl)) {
      for (const row of payloadObj.cl as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[1] === 'string') row[1] = row[1].slice(0, 12);
      }
    }
    if (Array.isArray(payloadObj.in)) {
      for (const row of payloadObj.in as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      }
    }
    bytes = measure();
  }
  if (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cl)) {
    payloadObj.cl = (payloadObj.cl as Array<unknown[]>).filter(c => !Array.isArray(c) || Number(c[2]) !== 2);
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.in) && payloadObj.in.length > 2) {
    payloadObj.in.shift();
    bytes = measure();
  }
  if (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cl)) {
    for (const c of payloadObj.cl as Array<unknown[]>) {
      if (!Array.isArray(c)) continue;
      if (Array.isArray(c[10])) {
        c[10] = (c[10] as Array<unknown[]>).filter(b => !Array.isArray(b) || Number(b[2]) > 0);
      }
      if (Array.isArray(c[11])) {
        c[11] = (c[11] as Array<unknown[]>).filter(u => !Array.isArray(u) || Number(u[2]) > 0);
      }
    }
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.in) && payloadObj.in.length > 1) {
    payloadObj.in.shift();
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk) && payloadObj.wk.length > 2) {
    payloadObj.wk.shift();
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cl) && payloadObj.cl.length > 1) {
    const clArr = payloadObj.cl as Array<unknown[]>;
    let dropIdx = -1;
    for (let i = clArr.length - 1; i >= 0; i -= 1) {
      if (Array.isArray(clArr[i]) && Number(clArr[i][2]) === 0) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) dropIdx = clArr.length - 1;
    clArr.splice(dropIdx, 1);
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.in) && payloadObj.in.length > 0) {
    payloadObj.in.shift();
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk) && payloadObj.wk.length > 0) {
    payloadObj.wk.shift();
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cl) && payloadObj.cl.length > 0) {
    const first = payloadObj.cl[0] as unknown[];
    if (Array.isArray(first) && Array.isArray(first[11]) && (first[11] as unknown[]).length > 1) {
      (first[11] as unknown[]).pop();
    } else if (Array.isArray(first) && Array.isArray(first[10]) && (first[10] as unknown[]).length > 1) {
      (first[10] as unknown[]).pop();
    } else {
      payloadObj.cl.pop();
    }
    bytes = measure();
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.mechClusters = payloadObj;
}

/** Pure read-only decoder for `livingExpansion.royaltyPsycasts` (zero mutation, safe for Suite 108). */
function readWave65RoyaltyPsycastsReadOnly(s: GameState): {
  state: RimworldRoyaltyPsycastsState;
  persisted: boolean;
  bridgeMeta: AdviserWave65BridgeMeta;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6402));
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const raw = aug.livingExpansion?.royaltyPsycasts;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeRoyaltyPsycastsFromSave(raw),
      persisted: true,
      bridgeMeta: {},
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta = extractAdviserWave65BridgeMeta(obj);
    if ('p' in obj && obj.p !== undefined) {
      return {
        state: deserializeRoyaltyPsycastsFromSave(obj.p),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.st) && (Array.isArray(obj.nb) || Array.isArray(obj.ef) || typeof obj.v === 'number')) {
      return {
        state: deserializeRoyaltyPsycastsFromSave(obj),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.colonists)) {
      const base = createRimworldRoyaltyPsycastsState({
        seed: typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        day: typeof obj.day === 'number' && Number.isFinite(obj.day) ? Math.max(1, Math.floor(obj.day)) : fallbackDay,
      });
      const merged: RimworldRoyaltyPsycastsState = {
        ...base,
        ...(obj as Partial<RimworldRoyaltyPsycastsState>),
        colonists: (obj.colonists as RimworldRoyaltyPsycastsState['colonists']).map(c => ({
          ...c,
          unlockedPsycasts: Array.isArray(c.unlockedPsycasts) ? [...c.unlockedPsycasts] : [],
          courtRooms: { ...c.courtRooms },
          permitCooldowns: { ...c.permitCooldowns },
        })),
        activeEffects: Array.isArray(obj.activeEffects)
          ? (obj.activeEffects as RimworldRoyaltyPsycastsState['activeEffects']).map(e => ({ ...e }))
          : [],
        claimedQuestIds: Array.isArray(obj.claimedQuestIds) ? [...(obj.claimedQuestIds as string[])] : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as RimworldRoyaltyPsycastsState['chronicle']).map(e => ({ ...e }))
          : [],
      };
      return {
        state: deserializeRoyaltyPsycastsFromSave(serializeRoyaltyPsycastsForSave(merged)),
        persisted: true,
        bridgeMeta,
      };
    }
  }
  return {
    state: createRimworldRoyaltyPsycastsState({ seed: fallbackSeed, day: fallbackDay }),
    persisted: false,
    bridgeMeta: {},
  };
}

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.royaltyPsycasts`, preserving full 32-char IDs and bridge metadata. */
function persistWave65RoyaltyPsycastsCompact(
  s: GameState,
  nextSt: RimworldRoyaltyPsycastsState,
  bridgeMeta?: AdviserWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(serializeRoyaltyPsycastsForSave(nextSt)) as Record<string, unknown>;
  attachAdviserWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ef) && payloadObj.ef.length > 0) {
    payloadObj.ef.shift();
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cq) && payloadObj.cq.length > 0) {
    payloadObj.cq.shift();
    bytes = measure();
  }
  if (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.nb)) {
    for (const row of payloadObj.nb as Array<unknown[]>) {
      if (!Array.isArray(row)) continue;
      if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      if (typeof row[9] === 'number') row[9] = Math.round(row[9]);
      if (typeof row[10] === 'number') row[10] = Math.round(row[10]);
    }
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.nb)) {
    const nbArr = payloadObj.nb as Array<unknown[]>;
    let dropIdx = -1;
    for (let i = nbArr.length - 1; i >= 0; i -= 1) {
      if (
        Array.isArray(nbArr[i]) &&
        Number(nbArr[i][2]) === 0 &&
        Number(nbArr[i][3]) === 0 &&
        Number(nbArr[i][6]) === 0
      ) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) break;
    nbArr.splice(dropIdx, 1);
    bytes = measure();
  }
  while (bytes > WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.nb) && payloadObj.nb.length > 1) {
    const nbArr = payloadObj.nb as Array<unknown[]>;
    let dropIdx = nbArr.length - 1;
    let lowestScore = Infinity;
    for (let i = 0; i < nbArr.length; i += 1) {
      const row = nbArr[i];
      if (!Array.isArray(row)) continue;
      const score = Number(row[2]) * 1000 + Number(row[6]) * 100 + Number(row[3]);
      if (score <= lowestScore) {
        lowestScore = score;
        dropIdx = i;
      }
    }
    nbArr.splice(dropIdx, 1);
    bytes = measure();
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.royaltyPsycasts = payloadObj;
}

/** Pure read-only Wave 65 Mechanoid Clusters & Imperial Royalty telemetry (strictly omitted Day 1-9 or when all zero; zero PII, zero mutation). */
function readWave65MechRoyaltyTelemetryReadOnly(s: GameState): CivMechRoyaltySnapshot | undefined {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < LEADER_EMP_STRIKE_MIN_DAY) return undefined;

  const mechRead = readWave65MechClustersReadOnly(s);
  const royaltyRead = readWave65RoyaltyPsycastsReadOnly(s);
  if (!mechRead.persisted && !royaltyRead.persisted) return undefined;

  let clusters = 0;
  let shields = 0;
  let mortars = 0;
  let mechs = 0;
  let wreckage = 0;

  if (mechRead.persisted) {
    const eff = computeColonyClusterEffects({
      ...mechRead.state,
      day: Math.max(mechRead.state.day, day),
    });
    clusters = bounded(eff.activeClusterCount + eff.dormantClusterCount, MAX_MECH_CLUSTERS, 0);
    shields = bounded(eff.activeHighShields + eff.activeLowShields, MAX_MECH_CLUSTERS * MAX_BUILDINGS_PER_CLUSTER, 0);
    mortars = bounded(eff.activeAutoMortars, MAX_MECH_CLUSTERS * MAX_BUILDINGS_PER_CLUSTER, 0);
    mechs = bounded(eff.activeHostileMechs, MAX_MECH_CLUSTERS * MAX_UNITS_PER_CLUSTER, 0);
    wreckage = bounded(eff.pendingWreckages, MAX_MECH_WRECKAGES, 0);
  }

  let nobles = 0;
  let readyBestow = 0;
  let avgFocus = 0;

  if (royaltyRead.persisted) {
    let psycasterCount = 0;
    let psyfocusSum = 0;
    for (const c of royaltyRead.state.colonists) {
      if (c.title !== 'none') nobles += 1;
      const nextTitle = getNextImperialTitle(c.title);
      if (nextTitle && c.psychicComaDays <= 0 && c.honor >= IMPERIAL_TITLE_CATALOG[nextTitle].honorCost) {
        readyBestow += 1;
      }
      if (c.psylinkLevel >= 1) {
        psycasterCount += 1;
        psyfocusSum += Math.max(0, Math.min(100, c.psyfocus));
      }
    }
    nobles = bounded(nobles, MAX_ROYALTY_COLONISTS, 0);
    readyBestow = bounded(readyBestow, MAX_ROYALTY_COLONISTS, 0);
    avgFocus = psycasterCount > 0 ? bounded(Math.round(psyfocusSum / psycasterCount), 100, 0) : 0;
  }

  if (
    clusters === 0 &&
    shields === 0 &&
    mortars === 0 &&
    mechs === 0 &&
    wreckage === 0 &&
    nobles === 0 &&
    readyBestow === 0 &&
    avgFocus === 0
  ) {
    return undefined;
  }

  return {
    clusters,
    shields,
    mortars,
    mechs,
    wreckage,
    nobles,
    readyBestow,
    avgFocus,
  };
}

function isValidCombatMechTypeId(v: unknown): v is CombatMechTypeId {
  return typeof v === 'string' && (COMBAT_MECH_TYPE_IDS as readonly string[]).includes(v);
}

function isValidIdeologyRitualId(v: unknown): v is IdeologyRitualId {
  return typeof v === 'string' && (RITUAL_IDS as readonly string[]).includes(v);
}

function getWave66SubcoreStock(st: RimworldBiotechXenogeneticsState['stockpile'], tier: SubcoreTierId): number {
  if (tier === 'basic') return Math.max(0, Math.floor(st.basicSubcores));
  if (tier === 'standard') return Math.max(0, Math.floor(st.standardSubcores));
  return Math.max(0, Math.floor(st.highSubcores));
}

/** Pure read-only decoder for `livingExpansion.biotechXeno` (supports JSON string, `{ p }` wrapper, compact obj, or full state; zero mutation). */
function readWave66BiotechXenoReadOnly(s: GameState): {
  state: RimworldBiotechXenogeneticsState;
  persisted: boolean;
  bridgeMeta: AdviserWave65BridgeMeta;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6403));
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const raw = aug.livingExpansion?.biotechXeno;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeBiotechXenogeneticsFromSave(raw),
      persisted: true,
      bridgeMeta: {},
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta = extractAdviserWave65BridgeMeta(obj);
    if ('p' in obj && obj.p !== undefined) {
      return {
        state: deserializeBiotechXenogeneticsFromSave(obj.p),
        persisted: true,
        bridgeMeta,
      };
    }
    if (
      Array.isArray(obj.st) &&
      (Array.isArray(obj.co) || Array.isArray(obj.mc) || Array.isArray(obj.gp) || typeof obj.v === 'number')
    ) {
      return {
        state: deserializeBiotechXenogeneticsFromSave(obj),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.colonists) || Array.isArray(obj.mechs)) {
      const base = createBiotechXenogeneticsState({
        seed: typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        day: typeof obj.day === 'number' && Number.isFinite(obj.day) ? Math.max(1, Math.floor(obj.day)) : fallbackDay,
      });
      const merged: RimworldBiotechXenogeneticsState = {
        ...base,
        ...(obj as Partial<RimworldBiotechXenogeneticsState>),
        stockpile:
          obj.stockpile && typeof obj.stockpile === 'object'
            ? { ...base.stockpile, ...(obj.stockpile as Partial<RimworldBiotechXenogeneticsState['stockpile']>) }
            : base.stockpile,
        colonists: Array.isArray(obj.colonists)
          ? (obj.colonists as RimworldBiotechXenogeneticsState['colonists']).map((c) => ({
              ...c,
              endogenes: Array.isArray(c.endogenes) ? [...c.endogenes] : [],
              xenogenes: Array.isArray(c.xenogenes) ? [...c.xenogenes] : [],
            }))
          : [],
        genepacks: Array.isArray(obj.genepacks)
          ? (obj.genepacks as RimworldBiotechXenogeneticsState['genepacks']).map((g) => ({
              ...g,
              geneIds: Array.isArray(g.geneIds) ? [...g.geneIds] : [],
            }))
          : [],
        xenogerms: Array.isArray(obj.xenogerms)
          ? (obj.xenogerms as RimworldBiotechXenogeneticsState['xenogerms']).map((x) => ({
              ...x,
              geneIds: Array.isArray(x.geneIds) ? [...x.geneIds] : [],
            }))
          : [],
        mechs: Array.isArray(obj.mechs)
          ? (obj.mechs as RimworldBiotechXenogeneticsState['mechs']).map((m) => ({ ...m }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as RimworldBiotechXenogeneticsState['chronicle']).map((e) => ({ ...e }))
          : [],
        stats:
          obj.stats && typeof obj.stats === 'object'
            ? { ...base.stats, ...(obj.stats as Partial<RimworldBiotechXenogeneticsState['stats']>) }
            : base.stats,
      };
      return {
        state: deserializeBiotechXenogeneticsFromSave(serializeBiotechXenogeneticsForSave(merged)),
        persisted: true,
        bridgeMeta,
      };
    }
  }
  return {
    state: createBiotechXenogeneticsState({ seed: fallbackSeed, day: fallbackDay }),
    persisted: false,
    bridgeMeta: {},
  };
}

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.biotechXeno`, preserving full 32-char IDs & bridge metadata. */
function persistWave66BiotechXenoCompact(
  s: GameState,
  nextSt: RimworldBiotechXenogeneticsState,
  bridgeMeta?: AdviserWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(serializeBiotechXenogeneticsForSave(nextSt)) as Record<string, unknown>;
  attachAdviserWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  const resolveMechMasters = (): string[] => {
    const coArr = Array.isArray(payloadObj.co) ? (payloadObj.co as Array<unknown[]>) : [];
    const mcArr = Array.isArray(payloadObj.mc) ? (payloadObj.mc as Array<unknown[]>) : [];
    return mcArr.map((m) => {
      if (!Array.isArray(m)) return '';
      const ref = m[3];
      if (typeof ref === 'number' && Number.isInteger(ref) && ref >= 0 && ref < coArr.length) {
        return String(coArr[ref]?.[0] ?? '');
      }
      return typeof ref === 'string' ? ref : '';
    });
  };
  const reindexMechMasters = (masters: string[]): void => {
    const coArr = Array.isArray(payloadObj.co) ? (payloadObj.co as Array<unknown[]>) : [];
    const mcArr = Array.isArray(payloadObj.mc) ? (payloadObj.mc as Array<unknown[]>) : [];
    const idToIdx = new Map<string, number>();
    coArr.forEach((row, idx) => {
      if (Array.isArray(row) && typeof row[0] === 'string') idToIdx.set(row[0], idx);
    });
    for (let i = 0; i < mcArr.length; i += 1) {
      const m = mcArr[i];
      const masterId = masters[i];
      if (!Array.isArray(m) || !masterId) continue;
      const mapped = idToIdx.get(masterId);
      m[3] = mapped !== undefined ? mapped : masterId;
    }
  };

  while (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length === 0) {
    delete payloadObj.ch;
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.mc)) {
    payloadObj.mc = (payloadObj.mc as Array<unknown[]>).filter((m) => !Array.isArray(m) || Number(m[6]) !== 3);
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES) {
    if (Array.isArray(payloadObj.co)) {
      for (const row of payloadObj.co as Array<unknown[]>) {
        if (!Array.isArray(row)) continue;
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
        if (typeof row[2] === 'string') row[2] = row[2].slice(0, 10);
        if (typeof row[11] === 'string') row[11] = row[11].slice(0, 20);
      }
    }
    if (Array.isArray(payloadObj.mc)) {
      for (const row of payloadObj.mc as Array<unknown[]>) {
        if (!Array.isArray(row)) continue;
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
        if (typeof row[4] === 'number') row[4] = Math.round(row[4]);
        if (typeof row[5] === 'number') row[5] = Math.round(row[5]);
      }
    }
    if (Array.isArray(payloadObj.gp)) {
      for (const row of payloadObj.gp as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[2] === 'string') row[2] = row[2].slice(0, 8);
      }
    }
    if (Array.isArray(payloadObj.xg)) {
      for (const row of payloadObj.xg as Array<unknown[]>) {
        if (Array.isArray(row) && typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      }
    }
    bytes = measure();
  }
  while (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.gp) && payloadObj.gp.length > 0) {
    payloadObj.gp.shift();
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.gp) && payloadObj.gp.length === 0) {
    delete payloadObj.gp;
    bytes = measure();
  }
  while (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.xg) && payloadObj.xg.length > 0) {
    payloadObj.xg.shift();
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.xg) && payloadObj.xg.length === 0) {
    delete payloadObj.xg;
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co)) {
    const masters = resolveMechMasters();
    const refSet = new Set(masters.filter(Boolean));
    const coArr = payloadObj.co as Array<unknown[]>;
    while (bytes > WAVE66_COMPACT_MAX_BYTES && coArr.length > 1) {
      let dropIdx = -1;
      let lowestScore = Infinity;
      for (let i = 0; i < coArr.length; i += 1) {
        const row = coArr[i];
        if (!Array.isArray(row)) continue;
        const cid = String(row[0] ?? '');
        const flags = Number(row[8]) || 0;
        const isMechanitor = (flags & 2) !== 0;
        const isAlive = (flags & 1) !== 0;
        const hasGenes = (Number(row[3]) || 0) !== 0 || (Number(row[4]) || 0) !== 0;
        const score =
          (refSet.has(cid) ? 10000 : 0) +
          (isMechanitor ? 5000 : 0) +
          (hasGenes ? 500 : 0) +
          (isAlive ? 100 : 0) +
          Number(row[9] ?? 0) * 10;
        if (score <= lowestScore) {
          lowestScore = score;
          dropIdx = i;
        }
      }
      if (dropIdx < 0) break;
      const dropRow = coArr[dropIdx];
      const dropCid = Array.isArray(dropRow) ? String(dropRow[0] ?? '') : '';
      if (refSet.has(dropCid)) break;
      coArr.splice(dropIdx, 1);
      reindexMechMasters(masters);
      bytes = measure();
    }
  }
  while (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.mc) && payloadObj.mc.length > 1) {
    payloadObj.mc.shift();
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co)) {
    const masters = resolveMechMasters();
    const coArr = payloadObj.co as Array<unknown[]>;
    while (bytes > WAVE66_COMPACT_MAX_BYTES && coArr.length > 1) {
      coArr.pop();
      reindexMechMasters(masters);
      bytes = measure();
    }
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.biotechXeno = payloadObj;
}

/** Pure read-only decoder for `livingExpansion.ideologyPrecepts` (supports JSON string, `{ p }` wrapper, compact obj, or full state; zero mutation). */
function readWave66IdeologyPreceptsReadOnly(s: GameState): {
  state: RimworldIdeologyPreceptsState;
  persisted: boolean;
  bridgeMeta: AdviserWave65BridgeMeta;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6404));
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const raw = aug.livingExpansion?.ideologyPrecepts;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeIdeologyPreceptsFromSave(raw),
      persisted: true,
      bridgeMeta: {},
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta = extractAdviserWave65BridgeMeta(obj);
    if ('p' in obj && obj.p !== undefined) {
      return {
        state: deserializeIdeologyPreceptsFromSave(obj.p),
        persisted: true,
        bridgeMeta,
      };
    }
    if (
      Array.isArray(obj.cr) &&
      (Array.isArray(obj.rl) || Array.isArray(obj.rc) || Array.isArray(obj.al) || typeof obj.v === 'number')
    ) {
      return {
        state: deserializeIdeologyPreceptsFromSave(obj),
        persisted: true,
        bridgeMeta,
      };
    }
    if (obj.creed && typeof obj.creed === 'object') {
      const base = createIdeologyPreceptsState({
        seed: typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        day: typeof obj.day === 'number' && Number.isFinite(obj.day) ? Math.max(1, Math.floor(obj.day)) : fallbackDay,
      });
      const rawCreed = obj.creed as Partial<RimworldIdeologyPreceptsState['creed']>;
      const merged: RimworldIdeologyPreceptsState = {
        ...base,
        ...(obj as Partial<RimworldIdeologyPreceptsState>),
        creed: {
          ...base.creed,
          ...rawCreed,
          memes: Array.isArray(rawCreed.memes) ? [...rawCreed.memes] : base.creed.memes,
          precepts:
            rawCreed.precepts && typeof rawCreed.precepts === 'object'
              ? { ...base.creed.precepts, ...rawCreed.precepts }
              : base.creed.precepts,
        },
        altar:
          obj.altar && typeof obj.altar === 'object'
            ? { ...base.altar, ...(obj.altar as Partial<RimworldIdeologyPreceptsState['altar']>) }
            : base.altar,
        festivalStockpile:
          obj.festivalStockpile && typeof obj.festivalStockpile === 'object'
            ? {
                ...base.festivalStockpile,
                ...(obj.festivalStockpile as Partial<RimworldIdeologyPreceptsState['festivalStockpile']>),
              }
            : base.festivalStockpile,
        ritualLastPerformedDay:
          obj.ritualLastPerformedDay && typeof obj.ritualLastPerformedDay === 'object'
            ? {
                ...base.ritualLastPerformedDay,
                ...(obj.ritualLastPerformedDay as Partial<RimworldIdeologyPreceptsState['ritualLastPerformedDay']>),
              }
            : base.ritualLastPerformedDay,
        relics:
          obj.relics && typeof obj.relics === 'object'
            ? {
                solar_chalice: {
                  ...base.relics.solar_chalice,
                  ...((obj.relics as RimworldIdeologyPreceptsState['relics']).solar_chalice ?? {}),
                },
                archon_codex: {
                  ...base.relics.archon_codex,
                  ...((obj.relics as RimworldIdeologyPreceptsState['relics']).archon_codex ?? {}),
                },
                hearthstone_crown: {
                  ...base.relics.hearthstone_crown,
                  ...((obj.relics as RimworldIdeologyPreceptsState['relics']).hearthstone_crown ?? {}),
                },
              }
            : base.relics,
        history:
          obj.history && typeof obj.history === 'object'
            ? { ...base.history, ...(obj.history as Partial<RimworldIdeologyPreceptsState['history']>) }
            : base.history,
        colonists: Array.isArray(obj.colonists)
          ? (obj.colonists as RimworldIdeologyPreceptsState['colonists']).map((c) => ({ ...c }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as RimworldIdeologyPreceptsState['chronicle']).map((e) => ({ ...e }))
          : [],
      };
      return {
        state: deserializeIdeologyPreceptsFromSave(serializeIdeologyPreceptsForSave(merged)),
        persisted: true,
        bridgeMeta,
      };
    }
  }
  return {
    state: createIdeologyPreceptsState({ seed: fallbackSeed, day: fallbackDay }),
    persisted: false,
    bridgeMeta: {},
  };
}

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.ideologyPrecepts`, preserving full 32-char IDs & bridge metadata. */
function persistWave66IdeologyPreceptsCompact(
  s: GameState,
  nextSt: RimworldIdeologyPreceptsState,
  bridgeMeta?: AdviserWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(serializeIdeologyPreceptsForSave(nextSt)) as Record<string, unknown>;
  attachAdviserWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  while (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length === 0) {
    delete payloadObj.ch;
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES) {
    if (Array.isArray(payloadObj.cr) && typeof payloadObj.cr[1] === 'string') {
      payloadObj.cr[1] = payloadObj.cr[1].slice(0, 18);
    }
    if (Array.isArray(payloadObj.cp)) {
      for (const entry of payloadObj.cp as Array<unknown[]>) {
        if (Array.isArray(entry) && typeof entry[1] === 'string') entry[1] = entry[1].slice(0, 14);
      }
    }
    if (Array.isArray(payloadObj.co)) {
      for (const row of payloadObj.co as Array<unknown[]>) {
        if (!Array.isArray(row)) continue;
        if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
        if (typeof row[3] === 'number') row[3] = Math.round(row[3]);
        if (typeof row[4] === 'number') row[4] = Math.round(row[4]);
        if (typeof row[5] === 'number') row[5] = Math.round(row[5]);
        if (typeof row[6] === 'number') row[6] = Math.round(row[6]);
      }
    }
    if (typeof payloadObj.d === 'number') payloadObj.d = Math.round(payloadObj.d);
    if (typeof payloadObj.pg === 'number') payloadObj.pg = Math.round(payloadObj.pg);
    if (Array.isArray(payloadObj.mg) && typeof payloadObj.mg[1] === 'number') {
      payloadObj.mg[1] = Math.round(payloadObj.mg[1]);
    }
    if (Array.isArray(payloadObj.rc)) {
      payloadObj.rc = (payloadObj.rc as number[]).map((n) => Math.round(Number(n) || 0));
    }
    if (Array.isArray(payloadObj.hi)) {
      payloadObj.hi = (payloadObj.hi as number[]).map((n) => Math.round(Number(n) || 0));
    }
    if (Array.isArray(payloadObj.rl)) {
      for (const row of payloadObj.rl as Array<unknown[]>) {
        if (!Array.isArray(row)) continue;
        if (typeof row[3] === 'number') row[3] = Math.round(row[3]);
        if (typeof row[4] === 'number') row[4] = Math.round(row[4]);
        if (typeof row[5] === 'number') row[5] = Math.round(row[5]);
      }
    }
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.rl)) {
    for (const row of payloadObj.rl as Array<unknown[]>) {
      if (Array.isArray(row) && Number(row[0]) >= 3 && Array.isArray(row[2])) {
        row[2] = [];
      }
    }
    bytes = measure();
  }
  const guideId =
    Array.isArray(payloadObj.mg) && typeof payloadObj.mg[0] === 'string' ? payloadObj.mg[0] : '';
  while (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co) && payloadObj.co.length > 1) {
    const coArr = payloadObj.co as Array<unknown[]>;
    let dropIdx = -1;
    let lowestScore = Infinity;
    for (let i = 0; i < coArr.length; i += 1) {
      const row = coArr[i];
      if (!Array.isArray(row)) continue;
      const cid = String(row[0] ?? '');
      const isGuide = guideId.length > 0 && cid === guideId;
      const isDissenter = Number(row[2]) !== 0;
      const hasRitualMood = Number(row[5]) > 0 && Number(row[4]) !== 0;
      const score = (isGuide ? 10000 : 0) + (isDissenter ? 2000 : 0) + (hasRitualMood ? 200 : 0);
      if (score <= lowestScore) {
        lowestScore = score;
        dropIdx = i;
      }
    }
    if (dropIdx < 0) break;
    const dropRow = coArr[dropIdx];
    if (Array.isArray(dropRow) && guideId.length > 0 && String(dropRow[0] ?? '') === guideId) {
      break;
    }
    coArr.splice(dropIdx, 1);
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co)) {
    for (const row of payloadObj.co as Array<unknown[]>) {
      if (Array.isArray(row) && typeof row[1] === 'string') row[1] = row[1].slice(0, 6);
    }
    if (Array.isArray(payloadObj.cr) && typeof payloadObj.cr[1] === 'string') {
      payloadObj.cr[1] = payloadObj.cr[1].slice(0, 12);
    }
    if (Array.isArray(payloadObj.cp)) {
      for (const entry of payloadObj.cp as Array<unknown[]>) {
        if (Array.isArray(entry) && typeof entry[1] === 'string') entry[1] = entry[1].slice(0, 10);
      }
    }
    bytes = measure();
  }
  if (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.rl)) {
    for (const row of payloadObj.rl as Array<unknown[]>) {
      if (Array.isArray(row) && Array.isArray(row[2]) && row[2].length > 0) {
        row[2] = [];
      }
    }
    bytes = measure();
  }
  while (bytes > WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co) && payloadObj.co.length > 1) {
    const coArr = payloadObj.co as Array<unknown[]>;
    let dropIdx = coArr.length - 1;
    if (guideId.length > 0 && Array.isArray(coArr[dropIdx]) && String(coArr[dropIdx][0] ?? '') === guideId) {
      dropIdx = 0;
    }
    coArr.splice(dropIdx, 1);
    bytes = measure();
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.ideologyPrecepts = payloadObj;
}

/** Pure read-only Wave 66 Biotech Xenogenetics & Deep Ideology telemetry (strictly omitted Day 1-9 or when all counts/threats are zero; zero PII, zero mutation). */
function readWave66BiotechIdeoTelemetryReadOnly(s: GameState): CivBiotechIdeoSnapshot | undefined {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < LEADER_GESTATE_COMBAT_MECH_MIN_DAY) return undefined;

  const bioRead = readWave66BiotechXenoReadOnly(s);
  const ideoRead = readWave66IdeologyPreceptsReadOnly(s);
  if (!bioRead.persisted && !ideoRead.persisted) return undefined;

  let mechs = 0;
  let freeBw = 0;
  let unfrozenWaste = 0;
  let pollution = 0;
  let genes = 0;

  if (bioRead.persisted) {
    const digest = getBiotechXenogeneticsDigest(bioRead.state);
    mechs = bounded(digest.activeMechCount, MAX_COMBAT_MECHS, 0);
    let totalFreeBw = 0;
    for (const c of bioRead.state.colonists) {
      if (c.alive && c.isMechanitor && c.implantationComaDays <= 0) {
        totalFreeBw += computeMechanitorBandwidth(bioRead.state, c.id).freeBandwidth;
      }
    }
    freeBw = bounded(totalFreeBw, 99, 0);
    unfrozenWaste = bounded(digest.unrefrigeratedWastepacks, 999, 0);
    pollution = bounded(Math.round(digest.tilePollutionPct), 100, 0);
    genes = bounded(digest.genepackCount + digest.xenogermCount, 99, 0);
  }

  let dissenters = 0;
  let ritualsReady = 0;
  let relics = 0;

  if (ideoRead.persisted) {
    const evalIdeo: RimworldIdeologyPreceptsState = {
      ...ideoRead.state,
      day: Math.max(ideoRead.state.day, day),
    };
    dissenters = bounded(
      evalIdeo.colonists.filter((c) => c.creedId !== evalIdeo.creed.id).length,
      MAX_TRACKED_COLONISTS,
      0,
    );
    const relicBonuses = getEnshrinedRelicBonuses(evalIdeo);
    relics = bounded(relicBonuses.enshrinedCount, 3, 0);
    if ((evalIdeo.altar.hasAltar || evalIdeo.altar.hasIdeogram) && evalIdeo.colonists.length > 0) {
      const readyCount = RITUAL_IDS.filter(
        (rid) => getRitualCooldownRemainingDays(evalIdeo, rid) <= 0,
      ).length;
      ritualsReady = bounded(readyCount, 5, 0);
    }
  }

  if (
    mechs === 0 &&
    freeBw === 0 &&
    unfrozenWaste === 0 &&
    pollution === 0 &&
    genes === 0 &&
    dissenters === 0 &&
    ritualsReady === 0 &&
    relics === 0
  ) {
    return undefined;
  }

  return {
    mechs,
    freeBw,
    unfrozenWaste,
    pollution,
    genes,
    dissenters,
    ritualsReady,
    relics,
  };
}

// ── Wave 68 Track 3: Cross-DLC Synergy & Free-Thinking Sim Minds Read-Only Decoders, <=850 B Persistence & Telemetry ──

function isValidMechanoidBossId(v: unknown): v is MechanoidBossId {
  return typeof v === 'string' && (MECHANOID_BOSS_IDS as readonly string[]).includes(v);
}

function isValidLeaderSimProposalDecision(v: unknown): v is LeaderSimProposalDecision {
  return v === 'approve' || v === 'defer' || v === 'veto';
}

function readWave68CrossDlcSynergyReadOnly(s: GameState): {
  state: CrossDlcSynergyState;
  persisted: boolean;
  bridgeMeta: AdviserWave65BridgeMeta;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6701));
  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave68CrossDlcSynergy?: unknown;
  };
  const raw = aug.livingExpansion?.crossDlcSynergy ?? aug.wave68CrossDlcSynergy;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeCrossDlcSynergyFromSave(raw),
      persisted: true,
      bridgeMeta: {},
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta = extractAdviserWave65BridgeMeta(obj);
    if ('p' in obj && obj.p !== undefined) {
      return {
        state: deserializeCrossDlcSynergyFromSave(obj.p),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.st)) {
      return {
        state: deserializeCrossDlcSynergyFromSave(obj),
        persisted: true,
        bridgeMeta,
      };
    }
    if (
      'activeBoss' in obj ||
      'voidWard' in obj ||
      Array.isArray(obj.bossWreckages) ||
      (obj.chips && typeof obj.chips === 'object')
    ) {
      const base = createCrossDlcSynergyState({
        seed: typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        day: typeof obj.day === 'number' && Number.isFinite(obj.day) ? Math.max(1, Math.floor(obj.day)) : fallbackDay,
      });
      const partial = obj as Partial<CrossDlcSynergyState>;
      const merged: CrossDlcSynergyState = {
        ...base,
        ...partial,
        resources: { ...base.resources, ...(partial.resources ?? {}) },
        chips: { ...base.chips, ...(partial.chips ?? {}) },
        unlocks: { ...base.unlocks, ...(partial.unlocks ?? {}) },
        activeBoss: partial.activeBoss
          ? {
              ...partial.activeBoss,
              escorts: Array.isArray(partial.activeBoss.escorts)
                ? partial.activeBoss.escorts.map((e) => ({ ...e }))
                : [],
            }
          : null,
        bossWreckages: Array.isArray(partial.bossWreckages)
          ? partial.bossWreckages.map((w) => ({ ...w }))
          : [],
        activeSchism: partial.activeSchism ? { ...partial.activeSchism } : null,
        voidWard: { ...base.voidWard, ...(partial.voidWard ?? {}) },
        recentCasualties: Array.isArray(partial.recentCasualties)
          ? partial.recentCasualties.map((c) => ({ ...c }))
          : [],
        counters: { ...base.counters, ...(partial.counters ?? {}) },
        chronicle: Array.isArray(partial.chronicle)
          ? partial.chronicle.map((c) => ({ ...c }))
          : [],
      };
      return {
        state: deserializeCrossDlcSynergyFromSave(serializeCrossDlcSynergyForSave(merged, { compact: false })),
        persisted: true,
        bridgeMeta,
      };
    }
  }
  return {
    state: createCrossDlcSynergyState({ seed: fallbackSeed, day: fallbackDay }),
    persisted: false,
    bridgeMeta: {},
  };
}

function persistWave68CrossDlcSynergyCompact(
  s: GameState,
  nextSt: CrossDlcSynergyState,
  bridgeMeta?: AdviserWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(
    serializeCrossDlcSynergyForSave(nextSt, { compact: true }),
  ) as Record<string, unknown>;
  attachAdviserWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  if (bytes > WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ab) && Array.isArray(payloadObj.ab[10])) {
    payloadObj.ab[10] = (payloadObj.ab[10] as unknown[][]).filter(
      (row) => Array.isArray(row) && (Number(row[4]) & 1) !== 0,
    );
    bytes = measure();
  }
  while (bytes > WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk) && payloadObj.wk.length > 1) {
    payloadObj.wk.shift();
    bytes = measure();
  }
  while (
    bytes > WAVE68_COMPACT_MAX_BYTES &&
    Array.isArray(payloadObj.ab) &&
    Array.isArray(payloadObj.ab[10]) &&
    (payloadObj.ab[10] as unknown[]).length > 1
  ) {
    (payloadObj.ab[10] as unknown[]).pop();
    bytes = measure();
  }
  if (bytes > WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk)) {
    delete payloadObj.wk;
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.crossDlcSynergy = payloadObj;
}

function readWave68FreeSimMindsReadOnly(s: GameState): {
  state: FreeThinkingSimMindsState;
  persisted: boolean;
  bridgeMeta: AdviserWave65BridgeMeta;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6703));
  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave68FreeSimMinds?: unknown;
  };
  const raw = aug.livingExpansion?.freeSimMinds ?? aug.wave68FreeSimMinds;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    return {
      state: deserializeFreeThinkingSimMindsFromSave(raw),
      persisted: true,
      bridgeMeta: {},
    };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta = extractAdviserWave65BridgeMeta(obj);
    if ('p' in obj && obj.p !== undefined) {
      return {
        state: deserializeFreeThinkingSimMindsFromSave(obj.p),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.co) || Array.isArray(obj.pr) || Array.isArray(obj.st)) {
      return {
        state: deserializeFreeThinkingSimMindsFromSave(obj),
        persisted: true,
        bridgeMeta,
      };
    }
    if (Array.isArray(obj.minds) && Array.isArray(obj.proposals)) {
      const base = createFreeThinkingSimMindsState({
        seed: typeof obj.seed === 'number' && Number.isFinite(obj.seed) ? obj.seed >>> 0 : fallbackSeed,
        day: typeof obj.day === 'number' && Number.isFinite(obj.day) ? Math.max(1, Math.floor(obj.day)) : fallbackDay,
      });
      const partial = obj as Partial<FreeThinkingSimMindsState>;
      const merged: FreeThinkingSimMindsState = {
        ...base,
        ...partial,
        minds: (partial.minds ?? []).map((m) => ({
          ...m,
          ideologyMemes: Array.isArray(m.ideologyMemes) ? [...m.ideologyMemes] : [],
          relations: m.relations ? { ...m.relations } : {},
        })),
        proposals: (partial.proposals ?? []).map((pr) => ({
          ...pr,
          cost: { ...pr.cost },
          endorserIds: Array.isArray(pr.endorserIds) ? [...pr.endorserIds] : [],
          questionerIds: Array.isArray(pr.questionerIds) ? [...pr.questionerIds] : [],
          opposerIds: Array.isArray(pr.opposerIds) ? [...pr.opposerIds] : [],
          transcript: Array.isArray(pr.transcript) ? pr.transcript.map((l) => ({ ...l })) : [],
        })),
        chronicle: Array.isArray(partial.chronicle) ? partial.chronicle.map((c) => ({ ...c })) : [],
      };
      return {
        state: deserializeFreeThinkingSimMindsFromSave(serializeFreeThinkingSimMindsForSave(merged, { compact: false })),
        persisted: true,
        bridgeMeta,
      };
    }
  }
  return {
    state: createFreeThinkingSimMindsState({ seed: fallbackSeed, day: fallbackDay }),
    persisted: false,
    bridgeMeta: {},
  };
}

function persistWave68FreeSimMindsCompact(
  s: GameState,
  nextSt: FreeThinkingSimMindsState,
  bridgeMeta?: AdviserWave65BridgeMeta,
  protectedColonistIds?: readonly string[],
): void {
  const encoder = new TextEncoder();
  const metaProbe: Record<string, unknown> = {};
  attachAdviserWave65BridgeMeta(metaProbe, bridgeMeta);
  const metaKeys = Object.keys(metaProbe);
  const metaOverhead = metaKeys.length > 0 ? encoder.encode(JSON.stringify(metaProbe)).length + 4 : 0;
  const targetBudget = Math.max(300, WAVE68_COMPACT_MAX_BYTES - metaOverhead);

  const payloadObj = JSON.parse(
    serializeFreeThinkingSimMindsForSave(nextSt, {
      compact: true,
      maxBytes: targetBudget,
      protectedColonistIds,
    }),
  ) as Record<string, unknown>;
  attachAdviserWave65BridgeMeta(payloadObj, bridgeMeta);

  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();
  const protectedSet = new Set(protectedColonistIds ?? []);

  while (bytes > WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.pr) && payloadObj.pr.length > 1) {
    payloadObj.pr.shift();
    bytes = measure();
  }
  if (bytes > WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co)) {
    for (const row of payloadObj.co as Array<unknown[]>) {
      if (Array.isArray(row) && typeof row[1] === 'string') row[1] = row[1].slice(0, 6);
    }
    bytes = measure();
  }
  while (bytes > WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co) && payloadObj.co.length > 1) {
    const coArr = payloadObj.co as Array<unknown[]>;
    let dropIdx = -1;
    for (let i = coArr.length - 1; i >= 0; i -= 1) {
      const cid = Array.isArray(coArr[i]) ? String(coArr[i][0] ?? '') : '';
      if (!protectedSet.has(cid)) {
        dropIdx = i;
        break;
      }
    }
    if (dropIdx < 0) dropIdx = coArr.length - 1;
    coArr.splice(dropIdx, 1);
    bytes = measure();
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.freeSimMinds = payloadObj;
}

function hasWave68BossRelayStructure(s: GameState): { hasCommsConsole: boolean; hasXenoLab: boolean } {
  const idx = getColonyIndex(s);
  const xenoTiles = idx.structureTiles.xeno_lab ?? [];
  const hasXenoLab = xenoTiles.some((t) => Boolean(t.structure && t.structure.hp > 0 && !t.structure.brokenDown));

  const commsTiles = (idx.structureTiles as Partial<Record<string, Tile[]>>).comms_console ?? [];
  let hasCommsConsole = commsTiles.some((t) => Boolean(t.structure && t.structure.hp > 0 && !t.structure.brokenDown));
  if (!hasCommsConsole) {
    const orb = resolveWave38OrbitalStateReadOnly(s);
    if (orb && Array.isArray(orb.structures)) {
      hasCommsConsole = orb.structures.some((st) => st.id === 'comms_console' && st.hp > 0);
    }
  }
  return { hasCommsConsole, hasXenoLab };
}

function mapAdviserIdeologyMemesToVoidResonance(memes: readonly string[]): VoidResonanceMemeId[] {
  const out: VoidResonanceMemeId[] = [];
  for (const m of memes) {
    if (
      m === 'flesh_purity' ||
      m === 'collectivist' ||
      m === 'transhumanist' ||
      m === 'void_worship'
    ) {
      out.push(m);
    }
  }
  return out;
}

/** Pure read-only Wave 68 Cross-DLC Synergy & Free-Thinking Sim Minds telemetry (strictly omitted Day 1-9 or when all zero; zero PII, zero mutation). */
function readWave68SynMindsTelemetryReadOnly(s: GameState): CivSynMindsSnapshot | undefined {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < LEADER_SUMMON_MECHANOID_BOSS_MIN_DAY) return undefined;

  const synRead = readWave68CrossDlcSynergyReadOnly(s);
  const mindsRead = readWave68FreeSimMindsReadOnly(s);
  if (!synRead.persisted && !mindsRead.persisted) return undefined;

  let boss: MechanoidBossId | undefined;
  let bossHpPct: number | undefined;
  let chips = 0;
  let schism = 0;
  let wardDays = 0;
  let voidDread = 0;

  if (synRead.persisted) {
    const syn = synRead.state;
    if (syn.activeBoss && syn.activeBoss.alive && syn.activeBoss.hp > 0) {
      boss = syn.activeBoss.bossId;
      bossHpPct = bounded(
        Math.round((syn.activeBoss.hp / Math.max(1, syn.activeBoss.maxHp)) * 100),
        100,
        1,
      );
    }
    chips = bounded(
      syn.chips.signal_chip + syn.chips.powerfocus_chip + syn.chips.nano_structuring_chip,
      99,
      0,
    );
    schism = syn.activeSchism ? 1 : 0;
    wardDays = bounded(syn.voidWard.activeDaysRemaining, 10, 0);

    const anom = resolveWave38AnomalyOdysseyStateReadOnly(s);
    const ideoRead = readWave66IdeologyPreceptsReadOnly(s);
    const monolithLevel = anom ? bounded(anom.monolith.level, 3, 0) : 0;
    const harvesters = anom ? bounded(anom.cells.filter((c) => c.hasHarvester).length, 6, 0) : 0;
    if (monolithLevel >= 2 && ideoRead.persisted) {
      const voidEval = evaluateVoidPsychicResonance({
        monolithLevel,
        bioferriteHarvesters: harvesters,
        activeMemes: mapAdviserIdeologyMemesToVoidResonance(ideoRead.state.creed.memes),
        wardConsecratedDaysRemaining: syn.voidWard.activeDaysRemaining,
        wardContainmentBonusPct: syn.voidWard.containmentStabilityBonusPct,
      });
      if (voidEval.faithTensionKind === 'void_dread') voidDread = 1;
    }
  }

  let minds = 0;
  let proposals = 0;
  let tension = 0;

  if (mindsRead.persisted) {
    const ms = mindsRead.state;
    minds = bounded(ms.minds.length, MAX_TRACKED_SIM_MINDS, 0);
    proposals = bounded(
      ms.proposals.filter((pr) => pr.status === 'proposed' || pr.status === 'debated' || pr.status === 'deferred').length,
      MAX_ACTIVE_PROPOSALS,
      0,
    );
    tension = minds > 0 || proposals > 0 ? bounded(Math.round(ms.factionTension), 100, 0) : 0;
  }

  if (
    !boss &&
    chips === 0 &&
    schism === 0 &&
    wardDays === 0 &&
    voidDread === 0 &&
    minds === 0 &&
    proposals === 0 &&
    tension === 0
  ) {
    return undefined;
  }

  return {
    ...(boss ? { boss, bossHpPct } : {}),
    chips,
    schism,
    wardDays,
    voidDread,
    minds,
    proposals,
    tension,
  };
}

// ── Wave 69 Track 3: Multi-Era Architectural Evolution Read-Only Decoders, <=850 B Persistence & Telemetry ──

const WAVE69_WING_ALIASES: Readonly<Record<string, CivilizationWingId>> = Object.freeze({
  hospital_wing: 'hospital_wing',
  throne_sanctuary: 'throne_sanctuary',
  throne_wing: 'throne_sanctuary',
  academy_university: 'academy_university',
  university_wing: 'academy_university',
  biotech_gene_lab: 'biotech_gene_lab',
  gene_lab_wing: 'biotech_gene_lab',
  orbital_spaceport: 'orbital_spaceport',
  spaceport_wing: 'orbital_spaceport',
});

const VALID_MULTI_ERA_PLAN_ACTION_KINDS = new Set<string>([
  'insulate_biome_rooms',
  'upgrade_material_tier',
  'commission_wing',
  'continue_wing_construction',
  'unlock_prerequisite',
  'expand_power_grid',
  'expand_citadel_district',
]);

function isValidMultiEraMaterialTierId(v: unknown): v is MultiEraMaterialTierId {
  return typeof v === 'string' && (MULTI_ERA_MATERIAL_TIER_ORDER as readonly string[]).includes(v);
}

function normalizeLeaderCivilizationWingId(v: unknown): CivilizationWingId | null {
  if (typeof v !== 'string') return null;
  return WAVE69_WING_ALIASES[v] ?? null;
}

function normalizeAdviserMultiEraBiome(raw: unknown): MultiEraBiome {
  return raw === 'tundra' || raw === 'desert' ? raw : 'temperate';
}

function readWave69MultiEraArchReadOnly(s: GameState): {
  state: MultiEraArchitectureState;
  persisted: boolean;
  idle: boolean;
  bridgeMeta: AdviserWave65BridgeMeta;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6901));
  const liveBiome = normalizeAdviserMultiEraBiome(s.biome);
  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
  };
  const raw = aug.livingExpansion?.multiEraArch;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (
        parsed &&
        typeof parsed === 'object' &&
        !Array.isArray(parsed) &&
        Number(parsed.m) !== 1 &&
        !Array.isArray(parsed.h) &&
        parsed.mode !== 'rich' &&
        typeof parsed.tier !== 'string' &&
        typeof parsed.currentMaterialTier !== 'string' &&
        Number(parsed.v) === 1
      ) {
        return {
          state: createMultiEraArchitectureState({
            seed: fallbackSeed,
            day: fallbackDay,
            biome: liveBiome,
          }),
          persisted: true,
          idle: true,
          bridgeMeta: extractAdviserWave65BridgeMeta(parsed),
        };
      }
    } catch {
      // Fall through to core deserializer fallback
    }
    return {
      state: deserializeMultiEraArchitectureFromSave(raw),
      persisted: true,
      idle: false,
      bridgeMeta: {},
    };
  }

  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const bridgeMeta = extractAdviserWave65BridgeMeta(obj);
    if ('p' in obj && obj.p !== undefined) {
      return {
        state: deserializeMultiEraArchitectureFromSave(obj.p),
        persisted: true,
        idle: false,
        bridgeMeta,
      };
    }
    if (Number(obj.m) === 1 && Array.isArray(obj.h)) {
      return {
        state: deserializeMultiEraArchitectureFromSave(obj),
        persisted: true,
        idle: false,
        bridgeMeta,
      };
    }
    if (obj.mode === 'rich' || typeof obj.tier === 'string') {
      return {
        state: deserializeMultiEraArchitectureFromSave(obj),
        persisted: true,
        idle: false,
        bridgeMeta,
      };
    }
    if (typeof obj.currentMaterialTier === 'string' && obj.wings && typeof obj.wings === 'object') {
      const partial = obj as Partial<MultiEraArchitectureState>;
      const base = createMultiEraArchitectureState({
        seed: typeof partial.seed === 'number' && Number.isFinite(partial.seed) ? partial.seed >>> 0 : fallbackSeed,
        day: typeof partial.day === 'number' && Number.isFinite(partial.day) ? Math.max(1, Math.floor(partial.day)) : fallbackDay,
        biome: normalizeAdviserMultiEraBiome(partial.biome ?? liveBiome),
        currentMaterialTier: partial.currentMaterialTier,
        upgradedTileCount: partial.upgradedTileCount,
        insulatedRoomCount: partial.insulatedRoomCount,
        totalRoomCount: partial.totalRoomCount,
        resources: partial.resources,
        unlockedTech: partial.unlockedTech,
        bossChips: partial.bossChips,
      });
      const merged: MultiEraArchitectureState = {
        ...base,
        ...partial,
        resources: { ...base.resources, ...(partial.resources ?? {}) },
        bossChips: { ...base.bossChips, ...(partial.bossChips ?? {}) },
        unlockedTech: Array.isArray(partial.unlockedTech) ? [...partial.unlockedTech] : base.unlockedTech,
        wings: {
          hospital_wing: { ...base.wings.hospital_wing, ...(partial.wings?.hospital_wing ?? {}) },
          throne_sanctuary: { ...base.wings.throne_sanctuary, ...(partial.wings?.throne_sanctuary ?? {}) },
          academy_university: { ...base.wings.academy_university, ...(partial.wings?.academy_university ?? {}) },
          biotech_gene_lab: { ...base.wings.biotech_gene_lab, ...(partial.wings?.biotech_gene_lab ?? {}) },
          orbital_spaceport: { ...base.wings.orbital_spaceport, ...(partial.wings?.orbital_spaceport ?? {}) },
        },
        counters: { ...base.counters, ...(partial.counters ?? {}) },
        chronicle: Array.isArray(partial.chronicle) ? partial.chronicle.map((c) => ({ ...c })) : base.chronicle,
      };
      return {
        state: deserializeMultiEraArchitectureFromSave(serializeMultiEraArchitectureForSave(merged, { compact: false })),
        persisted: true,
        idle: false,
        bridgeMeta,
      };
    }
    if (Number(obj.v) === 1) {
      return {
        state: createMultiEraArchitectureState({
          seed: fallbackSeed,
          day: fallbackDay,
          biome: liveBiome,
        }),
        persisted: true,
        idle: true,
        bridgeMeta,
      };
    }
  }

  return {
    state: createMultiEraArchitectureState({
      seed: fallbackSeed,
      day: fallbackDay,
      biome: liveBiome,
    }),
    persisted: false,
    idle: true,
    bridgeMeta: {},
  };
}

function persistWave69MultiEraArchCompact(
  s: GameState,
  nextSt: MultiEraArchitectureState,
  bridgeMeta?: AdviserWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(
    serializeMultiEraArchitectureForSave(nextSt, { compact: true }),
  ) as Record<string, unknown>;
  attachAdviserWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  while (bytes > WAVE69_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    if (payloadObj.ch.length === 0) delete payloadObj.ch;
    bytes = measure();
  }
  while (bytes > WAVE69_COMPACT_MAX_BYTES && Array.isArray(payloadObj.tx) && payloadObj.tx.length > 0) {
    payloadObj.tx.pop();
    if (payloadObj.tx.length === 0) delete payloadObj.tx;
    bytes = measure();
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.multiEraArch = payloadObj;
}

function collectAdviserMultiEraUnlockedTech(
  s: GameState,
  baseTechs: readonly string[],
): string[] {
  const set = new Set<string>();
  for (const t of baseTechs) {
    const clean = String(t ?? '').trim().toLowerCase();
    if (clean) set.add(clean);
  }
  const unlockedRec = (s.research?.unlocked ?? {}) as Record<string, unknown>;
  for (const [k, v] of Object.entries(unlockedRec)) {
    if (v === true) set.add(k.trim().toLowerCase());
  }
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const rawDeep = aug.livingExpansion?.deepTech;
  if (rawDeep && typeof rawDeep === 'object' && !Array.isArray(rawDeep)) {
    const dObj = rawDeep as Record<string, unknown>;
    const list = Array.isArray(dObj.u) ? dObj.u : Array.isArray(dObj.unlocked) ? dObj.unlocked : [];
    for (const item of list) {
      if (typeof item === 'string' && item.trim()) set.add(item.trim().toLowerCase());
    }
  }
  const alien = readWave49AlienAscensionReadOnly(s);
  if (Array.isArray(alien.unlockedTechs)) {
    for (const t of alien.unlockedTechs) {
      if (typeof t === 'string' && t.trim()) set.add(t.trim().toLowerCase());
    }
  }
  return Array.from(set).sort();
}

function collectAdviserMultiEraBossChips(
  s: GameState,
  baseChips: Readonly<MultiEraBossChipInventory>,
): MultiEraBossChipInventory {
  const synRead = readWave68CrossDlcSynergyReadOnly(s);
  return {
    signal_chip: Math.max(baseChips.signal_chip, synRead.persisted ? synRead.state.chips.signal_chip : 0),
    nano_structuring_chip: Math.max(
      baseChips.nano_structuring_chip,
      synRead.persisted ? synRead.state.chips.nano_structuring_chip : 0,
    ),
  };
}

function formatAdviserMultiEraDebitClause(cost: Readonly<MultiEraResourceStockpile>): string {
  const parts: string[] = [];
  if (cost.wood > 0) parts.push(`-${cost.wood} Wood`);
  if (cost.stone > 0) parts.push(`-${cost.stone} Stone`);
  if (cost.steel > 0) parts.push(`-${cost.steel} Steel`);
  if (cost.component > 0) parts.push(`-${cost.component} ${cost.component === 1 ? 'Component' : 'Components'}`);
  if (cost.silver > 0) parts.push(`-${cost.silver} Silver`);
  return parts.length > 0 ? parts.join(', ') : '0 spent';
}

/** Pure read-only Wave 69 Multi-Era Architectural telemetry (strictly omitted Day 1-9 or when absent/pristine idle; zero PII, zero mutation). */
function readWave69MultiEraArchTelemetryReadOnly(s: GameState): CivMultiEraArchSnapshot | undefined {
  const day = Math.max(1, Math.floor(s.day ?? 1));
  if (day < LEADER_UPGRADE_ARCH_TIER_MIN_DAY) return undefined;

  const archRead = readWave69MultiEraArchReadOnly(s);
  if (!archRead.persisted) return undefined;

  const arch = archRead.state;
  const biome = normalizeAdviserMultiEraBiome(s.biome);
  const idx = getColonyIndex(s);
  const totalRoomCount = Math.max(1, arch.totalRoomCount, idx.rooms.size);
  const uninsulatedRooms = Math.max(0, totalRoomCount - arch.insulatedRoomCount);
  const biomeProfile = MULTI_ERA_BIOME_PROFILES[biome];

  let wingsCompleted = 0;
  let buildingWing: CivilizationWingId | undefined;
  for (const wid of CIVILIZATION_WING_IDS) {
    const progress = arch.wings[wid];
    wingsCompleted += progress.completedCount;
    if (!buildingWing && progress.status === 'under_construction') {
      buildingWing = wid;
    }
  }

  const unlockedTech = collectAdviserMultiEraUnlockedTech(s, arch.unlockedTech);
  const bossChips = collectAdviserMultiEraBossChips(s, arch.bossChips);
  const powerSnap = getColonyPower(s);
  const powerBreak = getColonyPowerBreakdown(s);
  const powerSurplusW =
    s.weather?.type === 'solar_flare' || !powerSnap.powered
      ? 0
      : Math.max(0, Math.floor(powerBreak.netW));

  const plan = evaluateMultiEraCityEvolutionPlan(arch, {
    day,
    biome,
    unlockedTech,
    bossChips,
    resources: {
      wood: Math.max(0, Math.floor(Number(s.resources.wood ?? 0))),
      stone: Math.max(0, Math.floor(Number(s.resources.stone ?? 0))),
      steel: Math.max(0, Math.floor(Number(s.resources.steel ?? 0))),
      component: Math.max(0, Math.floor(Number(s.resources.component ?? 0))),
      silver: Math.max(0, Math.floor(Number(s.resources.silver ?? 0))),
    },
    powerSurplusW,
    totalRoomCount,
    uninsulatedRoomCount: uninsulatedRooms,
  });

  const needsHarshInsulation = biomeProfile.requiresThermalInsulation && uninsulatedRooms > 0;
  if (
    archRead.idle &&
    arch.currentMaterialTier === 'wood' &&
    wingsCompleted === 0 &&
    !buildingWing &&
    arch.insulatedRoomCount === 0 &&
    !needsHarshInsulation &&
    !plan.stallDetected
  ) {
    return undefined;
  }

  return {
    tier: arch.currentMaterialTier,
    wings: bounded(wingsCompleted, 15, 0),
    ...(buildingWing ? { building: buildingWing } : {}),
    next: plan.actionKind,
    ...(needsHarshInsulation ? { unins: bounded(uninsulatedRooms, 99, 1) } : {}),
    ...(plan.stallDetected ? { stall: 1 as const } : {}),
  };
}

function buildWave41TacticalSnapshotReadOnly(s: GameState): ColonyTacticalSnapshot {
  const height = Array.isArray(s.tiles) ? s.tiles.length : 0;
  const width = height > 0 && Array.isArray(s.tiles[0]) ? s.tiles[0].length : 0;
  const walls: ColonyPerimeterWall[] = [];
  const turrets: ColonyTurretSensor[] = [];
  const interiorTargets: ColonyInteriorTarget[] = [];

  for (let y = 0; y < height; y++) {
    const row = s.tiles[y];
    if (!row) continue;
    for (let x = 0; x < row.length; x++) {
      const st = row[x]?.structure;
      if (!st || st.hp <= 0 || st.brokenDown) continue;
      if ((st.type === 'wood_wall' || st.type === 'stone_wall') && walls.length < 96) {
        walls.push({
          id: `w_${x}_${y}`,
          x,
          y,
          hp: st.hp,
          maxHp: Math.max(1, st.maxHp || st.hp),
          material: st.type === 'stone_wall' ? 'stone' : 'wood',
          isPerimeter: true,
        });
      } else if (st.type === 'turret' && turrets.length < 32) {
        turrets.push({
          id: `t_${x}_${y}`,
          x,
          y,
          range: 11,
          enabled: !st.switchOff,
          powered: true,
        });
      } else if (interiorTargets.length < 32) {
        let kind: ColonyInteriorTarget['kind'] | null = null;
        if (st.type === 'bed') kind = 'bedroom';
        else if (st.type === 'med_bed') kind = 'hospital';
        else if (st.type === 'shelf') kind = 'depot';
        else if (st.type === 'battery') kind = 'battery';
        else if (
          st.type === 'wood_generator' ||
          st.type === 'chemfuel_generator' ||
          st.type === 'solar_panel' ||
          st.type === 'wind_turbine' ||
          st.type === 'geothermal_generator'
        ) {
          kind = 'generator';
        } else if (st.type === 'forge' || st.type === 'research_bench' || st.type === 'machining_table') {
          kind = 'workshop';
        }
        if (kind) {
          interiorTargets.push({
            id: `i_${x}_${y}`,
            kind,
            x,
            y,
            value: kind === 'bedroom' || kind === 'depot' ? 120 : 80,
            hp: st.hp,
            maxHp: Math.max(1, st.maxHp || st.hp),
          });
        }
      }
    }
  }

  return {
    width: Math.max(16, width),
    height: Math.max(16, height),
    ...(s.landing ? { colonyCenter: { x: s.landing.x, y: s.landing.y } } : {}),
    walls,
    turrets,
    interiorTargets,
  };
}

function getReadySortieCombatCrew(s: GameState): Pawn[] {
  return s.pawns
    .filter(
      p =>
        local(p) &&
        !p.downed &&
        !p.isYouth &&
        p.hp >= p.maxHp * 0.5 &&
        (p.bleeding ?? 0) <= 0 &&
        (p.rest ?? 0) >= LEADER_SIEGE_SORTIE_MIN_REST,
    )
    .sort((a, b) => {
      const aPow = Math.max(a.skills.shooting, a.skills.melee) + (a.weapon && a.weapon !== 'fists' ? 4 : 0);
      const bPow = Math.max(b.skills.shooting, b.skills.melee) + (b.weapon && b.weapon !== 'fists' ? 4 : 0);
      return bPow - aPow || a.id.localeCompare(b.id);
    });
}

const PET_DEFAULT_NAMES: Readonly<Record<PetSpeciesId, readonly string[]>> = {
  tracker_dog: ['Scout', 'Bramble', 'Kestrel', 'Flint'],
  hauling_husky: ['Tundra', 'Boreal', 'Sled', 'Frost'],
  guard_mastiff: ['Bastion', 'Ironjaw', 'Warden', 'Bulwark'],
  hearth_cat: ['Ember', 'Cinder', 'Mittens', 'Hearth'],
};

function colonyHasWaterAccess(s: GameState): boolean {
  for (const row of s.tiles) {
    for (const tile of row) {
      const terr = String(tile.terrain ?? '');
      if (terr === 'water' || terr === 'river' || terr === 'deep_water' || terr === 'shallow_water' || terr === 'marsh') {
        return true;
      }
    }
  }
  return false;
}

function resolveUnlockedTransportTechs(s: GameState): Set<string> {
  const unlocked = new Set<string>();
  const rawUnlocked = s.research?.unlocked as Record<string, boolean> | undefined;
  if (rawUnlocked) {
    for (const [k, v] of Object.entries(rawUnlocked)) {
      if (v) unlocked.add(k);
    }
    if (rawUnlocked.smithing || rawUnlocked.stonecutting || rawUnlocked.machining) {
      unlocked.add('sailing_wagons');
    }
    if (rawUnlocked.starship || rawUnlocked.fabrication) {
      unlocked.add('transport_pods');
    }
  }
  return unlocked;
}

function buildProactiveDirectorSnapshot(
  s: GameState,
  w31: Wave31ColonyRuntimeState,
): ProactiveCivDirectorSnapshot {
  const crew = s.pawns.filter(local);
  const seed = Math.max(1, Math.trunc((s as GameState & { seed?: number }).seed ?? s.day * 131 + crew.length * 17));
  const counts = getColonyIndex(s).structureCounts;
  const stoneWalls = counts.stone_wall ?? 0;
  const hasElectric = Boolean(s.research?.unlocked?.electricity);
  const architectureTier: 1 | 2 | 3 = hasElectric && stoneWalls >= 20 ? 3 : stoneWalls >= 8 || s.day >= 12 ? 2 : 1;
  const mealsAvail = Math.max(0, s.resources.meal) + Math.floor(Math.max(0, s.resources.raw_food) / 2);
  const foodDays = crew.length > 0 ? mealsAvail / Math.max(1, crew.length * 2) : 0;
  const activeHomeRaid = getActiveRaidAttackers(s).length > 0;

  const colonists: ProactiveColonistSnapshot[] = crew.map((p, idx) => ({
    id: p.id,
    name: p.name,
    role: p.roles.doctor ? 'doctor' : p.roles.builder ? 'builder' : 'colonist',
    alive: !p.dead,
    hpPct: p.maxHp > 0 ? Math.round((p.hp / p.maxHp) * 100) : 100,
    armed: Boolean(p.weapon && p.weapon !== 'fists'),
    combatSkill: Math.max(p.skills.shooting ?? 0, p.skills.melee ?? 0),
    socialSkill: p.skills.intellectual ?? 4,
    isMayor: idx === 0,
    isDoctor: Boolean(p.roles.doctor),
  }));

  const armedGuards = colonists.filter(c => c.armed);
  const avgGuardHpPct =
    armedGuards.length > 0
      ? Math.round(armedGuards.reduce((sum, g) => sum + g.hpPct, 0) / armedGuards.length)
      : 0;

  const neighbors: WorldNeighborSnapshot[] = (s.factions ?? []).map((f, idx) => {
    const standing = Math.max(-100, Math.min(100, Math.round(f.goodwill ?? 0)));
    const archetype: WorldNeighborSnapshot['archetype'] =
      f.kind === 'pirate'
        ? 'outlaw_syndicate'
        : f.kind === 'mech'
          ? 'spacer_enclave'
          : idx % 2 === 0
            ? 'feudal_kingdom'
            : 'viking_clan';
    return {
      id: f.id,
      name: f.name,
      settlementId: `set-${f.id}`,
      settlementName: `${f.name} Hold`,
      archetype,
      standing,
      treatyStatus:
        standing >= 60 ? 'allied' : standing >= 20 ? 'trade_pact' : standing <= -45 ? 'at_war' : 'neutral',
      distanceTiles: 8 + (idx % 4) * 4,
      defenseRating: Math.max(10, Math.min(95, Math.round(f.strength ?? 35))),
      wealthTier: standing >= 30 ? 3 : 2,
      hasWaterAccess: colonyHasWaterAccess(s),
      recentRaidCount: f.kind === 'pirate' ? 2 : 0,
      goodsSold: ['medicine', 'component', 'silver'],
      goodsDemanded: ['steel', 'cloth', 'ale', 'wood'],
    };
  });

  const unclaimedRegions: UnclaimedWorldRegionSnapshot[] =
    s.day >= 20
      ? [
          {
            regionId: `frontier-vale-${seed % 997}`,
            regionName: 'Greenwater Vale',
            x: 12,
            y: 8,
            terrain: 'river',
            fertilityScore: 84,
            resourceScore: 76,
            distanceTiles: 10,
            ownerFactionId: null,
            specialtyResource: 'steel',
            hazardRiskPct: 14,
          },
        ]
      : [];

  return {
    day: Math.max(1, s.day),
    hour: s.hour,
    seed,
    colonyName: s.colonyName,
    population: crew.length,
    architectureTier,
    foodDays,
    activeHomeRaid,
    mayorId: crew[0]?.id ?? null,
    mayorName: crew[0]?.name ?? null,
    legitimacy: w31.government.publicLegitimacy,
    coupDrift: w31.government.dictatorshipDrift,
    existingLandmarks: w31.mayorPets.builtLandmarks,
    pendingLandmarks: w31.mayorPets.pendingLandmarks,
    resources: {
      wood: s.resources.wood,
      stone: s.resources.stone,
      steel: s.resources.steel,
      component: s.resources.component ?? 0,
      silver: s.resources.silver,
      raw_food: s.resources.raw_food,
      meal: s.resources.meal,
      medicine: s.resources.medicine,
      chemfuel: s.resources.chemfuel ?? 0,
    },
    colonists,
    military: {
      armedGuards: armedGuards.length,
      avgGuardHpPct,
    },
    pets: w31.mayorPets.pets,
    neighbors,
    unclaimedRegions,
    daughterColonies: w31.mayorPets.daughterColonies,
    hasRiverPort: colonyHasWaterAccess(s),
    hasHorses: countTamedHorses(w31.horses) > 0,
    hasSteamRover: w31.fleet.vehicles.some(v => v.modeId === 'steam_rover'),
  };
}

const DISTRICT_STRUCTURES: Record<Exclude<DistrictFocus, 'balanced'>, ReadonlySet<StructureType>> = {
  production_hall: new Set<StructureType>([
    'forge',
    'mill',
    'loom',
    'sewing_table',
    'herb_bench',
    'research_bench',
    'shelf',
    'stonecutter',
    'machining_table',
    'tool_cabinet',
    'multi_analyzer',
    'butcher_table',
    'brewery',
    'biofuel_refinery',
    'fabrication_bench',
    'electric_smelter',
    'deep_drill',
    'drug_lab',
    'art_bench',
    'sun_lamp',
  ]),
  tavern: new Set<StructureType>(['tavern_bar', 'table', 'campfire', 'stove', 'lamp', 'torch']),
  hearth_cafe: new Set<StructureType>(['hearth_cafe', 'table', 'heater', 'lamp', 'campfire']),
  entertainment: new Set<StructureType>(['game_hall', 'horseshoe_pin', 'tavern_bar', 'hearth_cafe', 'table']),
  fortify: new Set<StructureType>(['wood_wall', 'stone_wall', 'door', 'sandbag', 'spike_trap', 'turret', 'mortar']),
};

const DISTRICT_LABELS: Record<DistrictFocus, string> = {
  production_hall: 'Production Hall',
  tavern: 'Frontier Tavern',
  hearth_cafe: 'Hearth Cafe',
  entertainment: 'Entertainment Hall',
  fortify: 'Fortify Perimeter',
  balanced: 'Balanced Growth',
};

const MORALE_VENUE_LABELS: Record<CrewMoraleVenue, string> = {
  tavern: 'Frontier Tavern',
  hearth_cafe: 'Hearth Cafe',
  entertainment: 'Entertainment Hall',
  auto: 'Social Venue',
};

function pawnEffectiveStress(p: Pawn): number {
  const psychStress = peekPawnPsychology(p).stress;
  const legacyStress = (p as Pawn & { psychology?: { stress?: number } }).psychology?.stress ?? 0;
  return bounded(Math.max(psychStress, legacyStress), 400, 0);
}

function activeCivDirector(s: GameState): StoredCivDirector | undefined {
  const d = civDirectors.get(s);
  if (!d) return undefined;
  if (!handsFreeActive(s) || d.grant !== s.living?.sessions || s.gameTime >= d.until) {
    civDirectors.delete(s);
    return undefined;
  }
  if (d.moralePlan && s.gameTime >= d.moralePlan.until) {
    delete d.moralePlan;
  }
  return d;
}

/** Read-only view of currently active Leader civilizational directives (never persisted in saves). */
export function getCivDirectives(s: GameState): ActiveCivDirectivesView | null {
  const d = activeCivDirector(s);
  if (!d) return null;
  return {
    ...(d.districtFocus ? { districtFocus: d.districtFocus } : {}),
    ...(d.moralePlan ? { moralePlan: { venue: d.moralePlan.venue, minStress: d.moralePlan.minStress } } : {}),
    ...(d.lastQuota ? { lastQuota: { ...d.lastQuota } } : {}),
    ...(d.strategicNote ? { strategicNote: d.strategicNote } : {}),
    ...(d.lastLeaderSpeech ? { lastLeaderSpeech: d.lastLeaderSpeech } : {}),
    ...(d.lastStoryletOutcome ? { lastStoryletOutcome: d.lastStoryletOutcome } : {}),
    ...(d.lastEdictOutcome ? { lastEdictOutcome: d.lastEdictOutcome } : {}),
    ...(d.lastFestivalOutcome ? { lastFestivalOutcome: d.lastFestivalOutcome } : {}),
    ...(d.lastEchoTreatyOutcome ? { lastEchoTreatyOutcome: d.lastEchoTreatyOutcome } : {}),
    ...(d.lastContractOutcome ? { lastContractOutcome: d.lastContractOutcome } : {}),
    ...(d.lastTraditionOutcome ? { lastTraditionOutcome: d.lastTraditionOutcome } : {}),
    ...(d.lastHearingOutcome ? { lastHearingOutcome: d.lastHearingOutcome } : {}),
    ...(d.lastRelicOutcome ? { lastRelicOutcome: d.lastRelicOutcome } : {}),
    ...(d.researchFocus ? { researchFocus: d.researchFocus } : {}),
    ...(d.lastGiftOutcome ? { lastGiftOutcome: d.lastGiftOutcome } : {}),
    ...(d.lastAlliesOutcome ? { lastAlliesOutcome: d.lastAlliesOutcome } : {}),
    ...(d.lastRepairOutcome ? { lastRepairOutcome: d.lastRepairOutcome } : {}),
    ...(d.lastFabricateOutcome ? { lastFabricateOutcome: d.lastFabricateOutcome } : {}),
    ...(d.lastSynthMedicineOutcome ? { lastSynthMedicineOutcome: d.lastSynthMedicineOutcome } : {}),
    ...(d.lastSmeltSlagOutcome ? { lastSmeltSlagOutcome: d.lastSmeltSlagOutcome } : {}),
    ...(d.lastRefuelOutcome ? { lastRefuelOutcome: d.lastRefuelOutcome } : {}),
    ...(d.lastLoadShedOutcome ? { lastLoadShedOutcome: d.lastLoadShedOutcome } : {}),
    ...(d.lastHorseTameOutcome ? { lastHorseTameOutcome: d.lastHorseTameOutcome } : {}),
    ...(d.lastTransportOutcome ? { lastTransportOutcome: d.lastTransportOutcome } : {}),
    ...(d.lastInnovationOutcome ? { lastInnovationOutcome: d.lastInnovationOutcome } : {}),
    ...(d.lastPetOutcome ? { lastPetOutcome: d.lastPetOutcome } : {}),
    ...(d.lastProactiveOutcome ? { lastProactiveOutcome: d.lastProactiveOutcome } : {}),
    ...(d.lastRegimeDecreeOutcome ? { lastRegimeDecreeOutcome: d.lastRegimeDecreeOutcome } : {}),
    ...(d.lastLabExperimentOutcome ? { lastLabExperimentOutcome: d.lastLabExperimentOutcome } : {}),
    ...(d.lastNemesisParleyOutcome ? { lastNemesisParleyOutcome: d.lastNemesisParleyOutcome } : {}),
    ...(d.lastAiSchismOutcome ? { lastAiSchismOutcome: d.lastAiSchismOutcome } : {}),
    ...(d.lastFederationConvoyOutcome ? { lastFederationConvoyOutcome: d.lastFederationConvoyOutcome } : {}),
    ...(d.lastCoalitionRaidOutcome ? { lastCoalitionRaidOutcome: d.lastCoalitionRaidOutcome } : {}),
    ...(d.lastSecessionOutcome ? { lastSecessionOutcome: d.lastSecessionOutcome } : {}),
    ...(d.lastTransportPodOutcome ? { lastTransportPodOutcome: d.lastTransportPodOutcome } : {}),
    ...(d.lastGravshipExpeditionOutcome ? { lastGravshipExpeditionOutcome: d.lastGravshipExpeditionOutcome } : {}),
    ...(d.lastContainmentReinforceOutcome ? { lastContainmentReinforceOutcome: d.lastContainmentReinforceOutcome } : {}),
    ...(d.lastStewardMandateOutcome ? { lastStewardMandateOutcome: d.lastStewardMandateOutcome } : {}),
    ...(d.lastSchemerPlotOutcome ? { lastSchemerPlotOutcome: d.lastSchemerPlotOutcome } : {}),
    ...(d.lastHelperMechOutcome ? { lastHelperMechOutcome: d.lastHelperMechOutcome } : {}),
    ...(d.lastCounterBatteryOutcome ? { lastCounterBatteryOutcome: d.lastCounterBatteryOutcome } : {}),
    ...(d.lastSiegeSortieOutcome ? { lastSiegeSortieOutcome: d.lastSiegeSortieOutcome } : {}),
    ...(d.lastInnovationFundedOutcome ? { lastInnovationFundedOutcome: d.lastInnovationFundedOutcome } : {}),
    ...(d.lastSchoolingSponsoredOutcome ? { lastSchoolingSponsoredOutcome: d.lastSchoolingSponsoredOutcome } : {}),
    ...(d.lastFrontierDoctrineOutcome ? { lastFrontierDoctrineOutcome: d.lastFrontierDoctrineOutcome } : {}),
    ...(d.lastAlienForgeOutcome ? { lastAlienForgeOutcome: d.lastAlienForgeOutcome } : {}),
    ...(d.lastCityAvenuesOutcome ? { lastCityAvenuesOutcome: d.lastCityAvenuesOutcome } : {}),
    ...(d.lastSchoolhouseFestOutcome ? { lastSchoolhouseFestOutcome: d.lastSchoolhouseFestOutcome } : {}),
    ...(d.lastDaughterColonyFoundedOutcome ? { lastDaughterColonyFoundedOutcome: d.lastDaughterColonyFoundedOutcome } : {}),
    ...(d.lastDaughterColonyReinforcedOutcome ? { lastDaughterColonyReinforcedOutcome: d.lastDaughterColonyReinforcedOutcome } : {}),
    ...(d.lastPeaceSummitOutcome ? { lastPeaceSummitOutcome: d.lastPeaceSummitOutcome } : {}),
    ...(d.lastCounterEnvoyOutcome ? { lastCounterEnvoyOutcome: d.lastCounterEnvoyOutcome } : {}),
    ...(d.lastTownFestivalOutcome ? { lastTownFestivalOutcome: d.lastTownFestivalOutcome } : {}),
    ...(d.lastDiseaseTendOutcome ? { lastDiseaseTendOutcome: d.lastDiseaseTendOutcome } : {}),
    ...(d.lastBionicImplantOutcome ? { lastBionicImplantOutcome: d.lastBionicImplantOutcome } : {}),
    ...(d.lastJoyVarietyDriveOutcome ? { lastJoyVarietyDriveOutcome: d.lastJoyVarietyDriveOutcome } : {}),
    ...(d.lastCropBlightQuarantineOutcome ? { lastCropBlightQuarantineOutcome: d.lastCropBlightQuarantineOutcome } : {}),
    ...(d.lastAnimalTrainingOutcome ? { lastAnimalTrainingOutcome: d.lastAnimalTrainingOutcome } : {}),
    ...(d.lastQuestCaravanOutcome ? { lastQuestCaravanOutcome: d.lastQuestCaravanOutcome } : {}),
    ...(d.lastEmpStrikeOutcome ? { lastEmpStrikeOutcome: d.lastEmpStrikeOutcome } : {}),
    ...(d.lastImperialTitleOutcome ? { lastImperialTitleOutcome: d.lastImperialTitleOutcome } : {}),
    ...(d.lastTacticalPsycastOutcome ? { lastTacticalPsycastOutcome: d.lastTacticalPsycastOutcome } : {}),
    ...(d.lastCombatMechOutcome ? { lastCombatMechOutcome: d.lastCombatMechOutcome } : {}),
    ...(d.lastWastepackAtomizeOutcome ? { lastWastepackAtomizeOutcome: d.lastWastepackAtomizeOutcome } : {}),
    ...(d.lastIdeologyRitualOutcome ? { lastIdeologyRitualOutcome: d.lastIdeologyRitualOutcome } : {}),
    ...(d.lastMechanoidBossOutcome ? { lastMechanoidBossOutcome: d.lastMechanoidBossOutcome } : {}),
    ...(d.lastPsychicWardOutcome ? { lastPsychicWardOutcome: d.lastPsychicWardOutcome } : {}),
    ...(d.lastSimProposalOutcome ? { lastSimProposalOutcome: d.lastSimProposalOutcome } : {}),
    ...(d.lastArchTierUpgradeOutcome ? { lastArchTierUpgradeOutcome: d.lastArchTierUpgradeOutcome } : {}),
    ...(d.lastMegastructureWingOutcome ? { lastMegastructureWingOutcome: d.lastMegastructureWingOutcome } : {}),
    ...(d.lastBiomeInsulationOutcome ? { lastBiomeInsulationOutcome: d.lastBiomeInsulationOutcome } : {}),
    districtApplied: d.districtApplied,
    moraleApplied: d.moraleApplied,
    until: d.until,
  };
}

/** Crisp English summary line for the active civilizational directives. */
export function civDirectiveLabel(s: GameState): string {
  const d = activeCivDirector(s);
  if (!d) return '';
  const parts: string[] = [];
  if (d.districtFocus) {
    parts.push(`District: ${DISTRICT_LABELS[d.districtFocus]}`);
  }
  if (d.lastQuota) {
    parts.push(
      d.lastQuota.action === 'tune' && d.lastQuota.target !== undefined
        ? `Quota: ${d.lastQuota.id} -> ${d.lastQuota.target}`
        : `Quota: boost ${d.lastQuota.id}`,
    );
  }
  if (d.moralePlan) {
    parts.push(`Morale: ${MORALE_VENUE_LABELS[d.moralePlan.venue]}`);
  }
  return parts.join(' · ');
}

function hasBuiltVenueForMorale(s: GameState, venue: CrewMoraleVenue): boolean {
  const counts = getColonyIndex(s).structureCounts;
  if (venue === 'tavern') return (counts.tavern_bar ?? 0) > 0;
  if (venue === 'hearth_cafe') return (counts.hearth_cafe ?? 0) > 0;
  if (venue === 'entertainment') return (counts.game_hall ?? 0) > 0;
  return (counts.tavern_bar ?? 0) + (counts.hearth_cafe ?? 0) + (counts.game_hall ?? 0) > 0;
}

function matchesMoraleVenueLabel(venue: CrewMoraleVenue, label: string): boolean {
  if (venue === 'tavern') return label === 'Tavern';
  if (venue === 'hearth_cafe') return label === 'Cafe';
  if (venue === 'entertainment') return label === 'Game Hall';
  return label === 'Tavern' || label === 'Cafe' || label === 'Game Hall';
}

export interface CivDirectiveOutcome {
  ok: boolean;
  applied: string[];
  rejected: string[];
  summary: string;
  strategicNote?: string;
  leaderSpeech?: string;
  storyletResolved?: string;
  edictOutcome?: string;
  festivalHeld?: ColonyFestivalKind;
  echoTreatyOutcome?: string;
  contractFulfilled?: string;
  traditionAdopted?: ColonyTraditionId;
  hearingConvened?: PublicHearingRuling;
  relicInstalled?: FrontierRelicId;
  researchFocused?: TechId;
  giftSent?: string;
  alliesCalled?: string;
  machineRepaired?: string;
  componentFabricated?: number;
  medicineSynthesized?: number;
  slagSmelted?: number;
  generatorRefueled?: string;
  loadShedToggled?: boolean;
  horseTamed?: string;
  transportBuilt?: string;
  innovationCommissioned?: string;
  petAdopted?: string;
  proactiveLaunched?: string;
  regimeDecreeEnacted?: string;
  labExperimentTriggered?: string;
  nemesisParleyed?: string;
  aiSchismMediated?: string;
  federationConvoyDispatched?: string;
  coalitionRaidCalled?: string;
  secessionResolved?: string;
  transportPodLaunched?: string;
  gravshipExpeditionLaunched?: string;
  containmentReinforced?: string;
  stewardMandateRenewed?: string;
  schemerPlotCountered?: string;
  helperMechGestated?: string;
  counterBatteryFired?: string;
  siegeSortieOrdered?: string;
  innovationFunded?: string;
  schoolingSponsored?: string;
  frontierDoctrineProposed?: string;
  alienForgeCommissioned?: string;
  cityAvenuesExpanded?: string;
  schoolhouseFestSponsored?: string;
  daughterColonyFounded?: string;
  daughterColonyReinforced?: string;
  peaceSummitConvened?: string;
  counterEnvoyDispatched?: string;
  townFestivalHosted?: string;
  diseaseOutbreakTended?: string;
  bionicImplantCommissioned?: string;
  joyVarietyDriveLaunched?: string;
  cropBlightQuarantined?: string;
  colonyAnimalTrained?: string;
  questCaravanDispatched?: string;
  empStrikeExecuted?: string;
  imperialTitleBestowed?: string;
  tacticalPsycastCast?: string;
  combatMechGestated?: string;
  wastepacksAtomized?: string;
  ideologyRitualHosted?: string;
  mechanoidBossSummoned?: string;
  psychicWardConsecrated?: string;
  simProposalResolved?: string;
  archTierUpgraded?: string;
  megastructureWingCommissioned?: string;
  biomeRoomsInsulated?: string;
}

function applyCallAlliesDirective(
  s: GameState,
  rawDirective: unknown,
  next: StoredCivDirector,
  grant: number,
  leaderSpeech: string | undefined,
  applied: string[],
  rejected: string[],
  meta?: { secrets?: string[] },
): { changed: boolean; alliesCalled?: string } {
  if (s.gameOver || s.victory || s.pendingEvent || s.pendingRaidNegotiation) {
    rejected.push('Cannot call allied aid while an event or raid negotiation is pending.');
    return { changed: false };
  }
  if (!isPlainObject(rawDirective)) {
    rejected.push('Invalid call_allies directive rejected.');
    return { changed: false };
  }
  const caKeys = Object.keys(rawDirective);
  const validKeys = caKeys.every(k => k === 'kind' || k === 'factionId');
  const validKind = rawDirective.kind === undefined || rawDirective.kind === 'call_allies';
  const rawFid = rawDirective.factionId;
  const trimmedFid = typeof rawFid === 'string' ? rawFid.trim() : '';
  const containsSecret = Boolean(
    meta?.secrets?.some(sec => typeof sec === 'string' && sec.trim().length >= 6 && trimmedFid.includes(sec.trim())),
  );
  const validFid =
    isSafeCouncilString(rawFid, 1, 64) &&
    !containsSecret &&
    FACTION_ID_RE.test(trimmedFid) &&
    !trimmedFid.includes('..');

  if (!validKeys || !validKind || !validFid) {
    rejected.push('Invalid call_allies directive rejected.');
    return { changed: false };
  }

  const faction = (s.factions ?? []).find(f => f.id === trimmedFid);
  if (
    BLOCKED_HOSTILE_FACTION_IDS.has(trimmedFid.toLowerCase()) ||
    (faction && (faction.kind === 'pirate' || faction.kind === 'mech' || (faction.isEchoColony && faction.strength <= 0)))
  ) {
    rejected.push('Hostile or pirate factions cannot be called for allied aid.');
    return { changed: false };
  }
  if (!faction) {
    rejected.push(`Unknown faction "${sanitizeCouncilText(trimmedFid, 48, meta?.secrets) || 'faction'}" rejected.`);
    return { changed: false };
  }
  if (getActiveRaidAttackers(s).length === 0) {
    rejected.push('Allied military aid can only be called during an active non-withdrawing raid.');
    return { changed: false };
  }
  if (!Number.isFinite(faction.goodwill) || faction.goodwill < ALLIED_AID_MIN_GOODWILL) {
    const safeName = sanitizeCouncilText(faction.name || 'Neighbor Faction', 40, meta?.secrets) || 'Neighbor Faction';
    rejected.push(`${safeName} requires at least +${ALLIED_AID_MIN_GOODWILL} Goodwill to dispatch Allied Rangers.`);
    return { changed: false };
  }

  const res = requestAlliedAid(s, faction.id);
  if (!res.ok) {
    const safeReason = sanitizeCouncilText(res.reason || 'rejected', 48, meta?.secrets) || 'rejected';
    const safeRef = sanitizeCouncilText(res.factionName || trimmedFid, 48, meta?.secrets) || 'faction';
    rejected.push(`Unable to call allies from "${safeRef}" (${safeReason}).`);
    return { changed: false };
  }

  const safeFactionName =
    sanitizeCouncilText(res.factionName || faction.name || 'Allied Faction', 40, meta?.secrets) || 'Allied Faction';
  next.lastAlliesOutcome = sanitizeCouncilText(
    `${safeFactionName} Rangers (-${res.goodwillSpent} Goodwill)`,
    96,
    meta?.secrets,
  );
  applied.push(`call_allies:${res.factionId}`);

  const leaderPawn = findColonyLeaderPawn(s);
  if (leaderPawn && s.living) {
    const aidBubble = sanitizeSpeechBubbleText(
      stripInternalIds(`Called ${safeFactionName} Rangers to defend camp!`, s),
      72,
      meta?.secrets,
    );
    if (aidBubble && !leaderSpeech) {
      leaderPawn.speechBubble = {
        from: s.gameTime,
        icon: '👑',
        text: aidBubble,
        until: s.gameTime + 5.5,
      };
    }
    emitLiving(s, {
      kind: 'fact',
      actor: leaderPawn.id,
      action: 'council_speech',
      plan: `council-allies-${res.factionId}-${grant}-${s.living.serial}`,
      text: sanitizeCouncilText(
        `${leaderPawn.name} called ${safeFactionName} Allied Rangers (-${res.goodwillSpent} Goodwill).`,
        160,
        meta?.secrets,
      ),
      x: Math.floor(leaderPawn.x),
      y: Math.floor(leaderPawn.y),
    });
    announce(s, {
      actor: leaderPawn,
      category: 'house',
      title: sanitizeCouncilText(`Leader Aid Call: ${safeFactionName}`, 72, meta?.secrets),
      text: sanitizeCouncilText(
        `${leaderPawn.name} summoned ${safeFactionName} Frontier Rangers (-${res.goodwillSpent} Goodwill).`,
        160,
        meta?.secrets,
      ),
      plan: `leader_call_allies_${res.factionId}_${s.day}_${s.living.serial}`,
    });
  }

  return { changed: true, alliesCalled: res.factionId };
}

function applyCastTacticalPsycastDirective(
  s: GameState,
  rawPsy: LeaderCivDirectives['cast_tactical_psycast'],
  next: StoredCivDirector,
  grant: number,
  leaderSpeech: string | undefined,
  applied: string[],
  rejected: string[],
  meta?: { secrets?: string[] },
  emitLeaderOrderCb?: (planKey: string, title: string, bubbleText: string, chronicleText: string) => void,
): { changed: boolean; tacticalPsycastCast?: string } {
  const crewCount = s.pawns.filter(local).length;
  if (s.gameOver || s.victory || crewCount === 0) {
    rejected.push('Casting a tactical psycast requires living colonists.');
    return { changed: false };
  }
  if (s.pendingEvent || s.pendingRaidNegotiation) {
    rejected.push('Cannot cast a tactical psycast while an event or raid negotiation is pending.');
    return { changed: false };
  }

  let requestedColonistId: string | undefined;
  let requestedColonistName: string | undefined;
  let requestedPsycastId: PsycastId | undefined;
  let requestedTargetLabel: string | undefined;
  let requestedEnforceHeatLimiter: boolean | undefined;
  let validPsyPayload = false;

  if (rawPsy === true) {
    validPsyPayload = true;
  } else if (isValidPsycastId(rawPsy)) {
    validPsyPayload = true;
    requestedPsycastId = rawPsy;
  } else if (isPlainObject(rawPsy)) {
    const keysOk = Object.keys(rawPsy).every(
      k =>
        k === 'colonistId' ||
        k === 'colonistName' ||
        k === 'psycastId' ||
        k === 'targetLabel' ||
        k === 'enforceHeatLimiter',
    );
    const secretBlock = meta?.secrets?.[0];
    const cidOk =
      rawPsy.colonistId === undefined || isSafeCouncilString(rawPsy.colonistId, 1, 32, secretBlock);
    const cnameOk =
      rawPsy.colonistName === undefined ||
      isSafeCouncilString(rawPsy.colonistName, 1, 32, secretBlock);
    const pidOk = rawPsy.psycastId === undefined || isValidPsycastId(rawPsy.psycastId);
    const tgtOk =
      rawPsy.targetLabel === undefined ||
      isSafeCouncilString(rawPsy.targetLabel, 1, 28, secretBlock);
    const limOk =
      rawPsy.enforceHeatLimiter === undefined || typeof rawPsy.enforceHeatLimiter === 'boolean';
    if (keysOk && cidOk && cnameOk && pidOk && tgtOk && limOk) {
      validPsyPayload = true;
      if (typeof rawPsy.colonistId === 'string') requestedColonistId = rawPsy.colonistId.trim();
      if (typeof rawPsy.colonistName === 'string') requestedColonistName = rawPsy.colonistName.trim();
      if (isValidPsycastId(rawPsy.psycastId)) requestedPsycastId = rawPsy.psycastId;
      if (typeof rawPsy.targetLabel === 'string') requestedTargetLabel = rawPsy.targetLabel.trim();
      if (typeof rawPsy.enforceHeatLimiter === 'boolean') {
        requestedEnforceHeatLimiter = rawPsy.enforceHeatLimiter;
      }
    }
  }

  if (!validPsyPayload) {
    rejected.push('Invalid Tactical Psycast payload rejected.');
    return { changed: false };
  }

  const currentDay = Math.max(1, Math.floor(s.day ?? 1));
  if (currentDay < LEADER_CAST_PSYCAST_MIN_DAY) {
    rejected.push(
      `Tactical Psycast directives unlock on Day ${LEADER_CAST_PSYCAST_MIN_DAY}+ (currently Day ${currentDay}).`,
    );
    return { changed: false };
  }

  const royaltyRead = readWave65RoyaltyPsycastsReadOnly(s);
  const localCrew65 = s.pawns.filter(local);
  const combatCapable65 = localCrew65.filter(p => !p.downed && p.mentalBreakUntil <= s.gameTime);
  const combatById65 = new Map<string, Pawn>(combatCapable65.map(p => [p.id, p]));
  const idx65 = getColonyIndex(s);
  const activeFires65 = idx65.fireTiles.filter(t => (t.fire ?? 0) > 0.05);
  const activeRaiders65 = s.pawns.filter(
    p => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && p.faction === 'raider',
  );

  if (!royaltyRead.persisted || royaltyRead.state.colonists.length === 0) {
    rejected.push('No psycaster is registered in the Imperial psylink ledger.');
    return { changed: false };
  }

  const matchingCasters = royaltyRead.state.colonists
    .filter(rec => {
      const pawn = combatById65.get(rec.id);
      if (!pawn) return false;
      if (requestedColonistId && rec.id !== requestedColonistId) return false;
      if (requestedColonistName && pawn.name.toLowerCase() !== requestedColonistName.toLowerCase()) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      const aCan = requestedPsycastId && a.unlockedPsycasts.includes(requestedPsycastId) ? 1 : 0;
      const bCan = requestedPsycastId && b.unlockedPsycasts.includes(requestedPsycastId) ? 1 : 0;
      if (bCan !== aCan) return bCan - aCan;
      if (b.psylinkLevel !== a.psylinkLevel) return b.psylinkLevel - a.psylinkLevel;
      if (Math.abs(b.psyfocus - a.psyfocus) > 1e-6) return b.psyfocus - a.psyfocus;
      return a.id.localeCompare(b.id);
    });

  if (matchingCasters.length === 0) {
    rejected.push('No matching capable psycaster is available at camp.');
    return { changed: false };
  }

  const casterRec: RoyaltyColonistRecord = matchingCasters[0];
  const casterPawn = combatById65.get(casterRec.id)!;
  let chosenPsycastId: PsycastId | undefined = requestedPsycastId;
  if (!chosenPsycastId) {
    if (activeFires65.length > 0 && casterRec.unlockedPsycasts.includes('waterskip')) {
      chosenPsycastId = 'waterskip';
    } else if (
      (activeRaiders65.length > 0 || s.defense) &&
      casterRec.unlockedPsycasts.includes('stun')
    ) {
      chosenPsycastId = 'stun';
    } else if (
      (activeRaiders65.length > 0 || s.defense) &&
      casterRec.unlockedPsycasts.includes('burden')
    ) {
      chosenPsycastId = 'burden';
    } else {
      chosenPsycastId = casterRec.unlockedPsycasts[0];
    }
  }

  if (!chosenPsycastId) {
    rejected.push(
      `${sanitizeCouncilText(casterPawn.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Colonist'} has not unlocked any tactical psycasts yet.`,
    );
    return { changed: false };
  }

  const pSpec = PSYCAST_CATALOG[chosenPsycastId];
  const enforceHeatLimiter = requestedEnforceHeatLimiter ?? true;
  const targetKind =
    pSpec.targetMode === 'area'
      ? ('area' as const)
      : pSpec.targetMode === 'ally_or_self'
        ? ('self' as const)
        : ('hostile' as const);
  const sortedRaiders = [...activeRaiders65].sort((a, b) => b.hp - a.hp || a.id.localeCompare(b.id));
  const targetRaider = targetKind === 'hostile' ? sortedRaiders[0] ?? null : null;
  const cleanTargetLabel =
    (requestedTargetLabel
      ? sanitizeCouncilText(requestedTargetLabel.replace(/_/g, ' '), 24, meta?.secrets)
      : '') ||
    (chosenPsycastId === 'waterskip'
      ? 'Colony Fire'
      : targetRaider
        ? sanitizeCouncilText(targetRaider.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Hostile Raider'
        : pSpec.targetMode === 'ally_or_self'
          ? sanitizeCouncilText(casterPawn.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Psycaster'
          : 'Hostile Target');

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const prevLivingExisted = Boolean(aug.livingExpansion);
  const prevRoyaltyEntry = aug.livingExpansion?.royaltyPsycasts;
  const savedFires: Array<{ tile: Tile; fire: number }> = [];
  let stunnedRaider: Pawn | null = null;
  let stunnedRaiderWaitBefore: number | undefined;

  const rollbackPsycast = () => {
    for (const sf of savedFires) {
      sf.tile.fire = sf.fire;
    }
    if (savedFires.length > 0) markGridDirty(s);
    if (stunnedRaider) {
      stunnedRaider.idleWaitUntil = stunnedRaiderWaitBefore;
    }
    try {
      if (prevLivingExisted && aug.livingExpansion) {
        if (prevRoyaltyEntry === undefined) {
          if ('royaltyPsycasts' in aug.livingExpansion) delete aug.livingExpansion.royaltyPsycasts;
        } else if (aug.livingExpansion.royaltyPsycasts !== prevRoyaltyEntry) {
          aug.livingExpansion.royaltyPsycasts = prevRoyaltyEntry;
        }
      } else if (
        !prevLivingExisted &&
        aug.livingExpansion &&
        Object.keys(aug.livingExpansion).length <= 1
      ) {
        delete aug.livingExpansion;
      }
    } catch {
      // Persisted slot already threw; tile fires & raider timers restored above.
    }
  };

  try {
    const workingRoyalty: RimworldRoyaltyPsycastsState = {
      ...royaltyRead.state,
      day: Math.max(royaltyRead.state.day, currentDay),
    };
    const castRes = castTacticalPsycast(workingRoyalty, {
      colonistId: casterRec.id,
      psycastId: chosenPsycastId,
      targetKind,
      targetLabel: cleanTargetLabel,
      targetCount:
        chosenPsycastId === 'waterskip'
          ? Math.min(3, Math.max(1, activeFires65.length))
          : chosenPsycastId === 'berserk_pulse'
            ? Math.min(4, Math.max(1, activeRaiders65.length))
            : 1,
      enforceHeatLimiter,
    });
    if (!castRes.result.ok) {
      rollbackPsycast();
      rejected.push(
        sanitizeCouncilText(castRes.result.summary.replace(/_/g, ' '), 96, meta?.secrets) ||
          'Tactical psycast rejected.',
      );
      return { changed: false };
    }

    if (chosenPsycastId === 'waterskip' && activeFires65.length > 0) {
      const orderedFires = [...activeFires65].sort((a, b) => {
        const da = Math.hypot(a.x - casterPawn.x, a.y - casterPawn.y);
        const db = Math.hypot(b.x - casterPawn.x, b.y - casterPawn.y);
        if (Math.abs(da - db) > 1e-6) return da - db;
        return a.y - b.y || a.x - b.x;
      });
      const extCap = Math.max(1, castRes.result.effect?.firesExtinguished ?? 3);
      for (const ft of orderedFires.slice(0, extCap)) {
        savedFires.push({ tile: ft, fire: ft.fire ?? 0 });
        ft.fire = 0;
      }
      if (savedFires.length > 0) markGridDirty(s);
    } else if (
      (chosenPsycastId === 'stun' ||
        chosenPsycastId === 'burden' ||
        chosenPsycastId === 'beckon' ||
        chosenPsycastId === 'berserk_pulse') &&
      targetRaider
    ) {
      stunnedRaider = targetRaider;
      stunnedRaiderWaitBefore = targetRaider.idleWaitUntil;
      targetRaider.idleWaitUntil = Math.max(
        targetRaider.idleWaitUntil ?? 0,
        s.gameTime + Math.max(2, Math.min(6, pSpec.durationSeconds || 4)),
      );
    }

    castRes.state.day = Math.max(castRes.state.day, currentDay);
    persistWave65RoyaltyPsycastsCompact(s, castRes.state, royaltyRead.bridgeMeta);

    const casterClean =
      sanitizeCouncilText(casterPawn.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Psycaster';
    const comaNote = castRes.result.psychicComaTriggered
      ? ` (Psychic Coma ${castRes.result.psychicComaDays}d)`
      : '';
    const label = `${casterClean} cast ${pSpec.label} on ${cleanTargetLabel} (${Math.round(castRes.result.psyfocusRemaining)}% Psyfocus, ${Math.round(castRes.result.neuralHeatAfter)}/${Math.round(castRes.result.maxNeuralHeat)} heat)${comaNote}`;
    next.lastTacticalPsycastOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
    applied.push(`Tactical Psycast: ${label}`);

    const planKey = `council-tactical-psycast-${chosenPsycastId.replace(/_/g, '-')}-d${currentDay}`;
    const title = `Leader Tactical Psycast: ${pSpec.label}`;
    const bubble = `${casterClean} cast ${pSpec.label} on ${cleanTargetLabel}!`;
    if (emitLeaderOrderCb) {
      emitLeaderOrderCb(planKey, title, bubble, label);
    } else if (s.living) {
      const leaderPawn = findColonyLeaderPawn(s) ?? casterPawn;
      if (leaderPawn && !leaderSpeech) {
        const cleanB = sanitizeSpeechBubbleText(stripInternalIds(bubble, s), 72, meta?.secrets);
        if (cleanB) {
          leaderPawn.speechBubble = {
            from: s.gameTime,
            icon: '👑',
            text: cleanB,
            until: s.gameTime + 5.5,
          };
        }
      }
      emitLiving(s, {
        kind: 'fact',
        actor: casterPawn.id,
        action: 'council_speech',
        plan: `${planKey}-${grant}-${s.living.serial}`,
        text: sanitizeCouncilText(label, 160, meta?.secrets),
        x: Math.floor(casterPawn.x),
        y: Math.floor(casterPawn.y),
      });
    }

    return { changed: true, tacticalPsycastCast: label };
  } catch {
    rollbackPsycast();
    rejected.push('Tactical psycast failed and was atomically rolled back.');
    return { changed: false };
  }
}

/**
 * Strictly validate and safely apply Leader civilizational directives.
 * Never spawns free buildings/items, never touches resources without honest costs, and never overrides emergencies or player pauses.
 */
export function applyCivDirectives(
  s: GameState,
  directives: LeaderCivDirectives | undefined,
  meta?: { secrets?: string[] },
): CivDirectiveOutcome {
  if (!directives || typeof directives !== 'object' || Array.isArray(directives)) {
    return { ok: true, applied: [], rejected: [], summary: '' };
  }
  if (!handsFreeActive(s) || !s.living) {
    return {
      ok: false,
      applied: [],
      rejected: [adviceHold(s) || 'Autopilot session inactive.'],
      summary: '',
    };
  }
  const hold = adviceHold(s);
  if (
    hold &&
    directives.call_allies === undefined &&
    directives.cast_tactical_psycast === undefined
  ) {
    return {
      ok: false,
      applied: [],
      rejected: [hold],
      summary: '',
    };
  }
  const crewCount = s.pawns.filter(local).length;
  const reserveWood = s.autonomy?.policy.reserve ?? 0;
  const reservesHealthy =
    s.resources.meal >= crewCount * 2 &&
    s.resources.wood >= reserveWood;

  const grant = s.living.sessions;
  const existing = activeCivDirector(s);
  const next: StoredCivDirector = existing
    ? { ...existing, until: Math.max(existing.until, s.gameTime + 3 * SECONDS_PER_DAY) }
    : {
        grant,
        until: s.gameTime + 3 * SECONDS_PER_DAY,
        districtApplied: 0,
        moraleApplied: 0,
      };

  const applied: string[] = [];
  const rejected: string[] = [];
  let changed = false;

  if (hold) {
    const hasOtherDirectives = Object.entries(directives).some(
      ([k, v]) => k !== 'call_allies' && k !== 'cast_tactical_psycast' && v !== undefined,
    );
    if (hasOtherDirectives) {
      rejected.push(hold);
    }
    let alliesCalledHold: string | undefined;
    let tacticalPsycastHold: string | undefined;
    if (directives.call_allies !== undefined) {
      const alliesResult = applyCallAlliesDirective(
        s,
        directives.call_allies,
        next,
        grant,
        undefined,
        applied,
        rejected,
        meta,
      );
      if (alliesResult.changed) changed = true;
      alliesCalledHold = alliesResult.alliesCalled;
    }
    if (directives.cast_tactical_psycast !== undefined) {
      const psyResult = applyCastTacticalPsycastDirective(
        s,
        directives.cast_tactical_psycast,
        next,
        grant,
        undefined,
        applied,
        rejected,
        meta,
      );
      if (psyResult.changed) changed = true;
      tacticalPsycastHold = psyResult.tacticalPsycastCast;
    }
    if (changed) {
      civDirectors.set(s, next);
    }
    return {
      ok: applied.length > 0 || rejected.length === 0,
      applied,
      rejected,
      summary: applied.join(' · '),
      ...(alliesCalledHold ? { alliesCalled: alliesCalledHold } : {}),
      ...(tacticalPsycastHold ? { tacticalPsycastCast: tacticalPsycastHold } : {}),
    };
  }

  if (directives.district_focus !== undefined) {
    if ((VALID_DISTRICT_FOCUSES as readonly string[]).includes(directives.district_focus)) {
      next.districtFocus = directives.district_focus;
      applied.push(`district:${directives.district_focus}`);
      changed = true;
    } else {
      rejected.push('Invalid district focus rejected.');
    }
  }

  if (directives.quota_priority !== undefined) {
    const qp = directives.quota_priority;
    if (!(VALID_LEADER_QUOTA_IDS as readonly string[]).includes(qp.id)) {
      rejected.push('Unsupported quota target rejected.');
    } else if (!reservesHealthy) {
      rejected.push('Colony reserves too low to raise quota priority.');
    } else if (s.autoIndustry?.quotas?.[qp.id]?.paused) {
      rejected.push(`Quota "${qp.id}" is paused by player.`);
    } else if (qp.action === 'boost') {
      if (boostOrderPriority(s, { kind: 'quota', id: qp.id }, true)) {
        next.lastQuota = { id: qp.id, action: 'boost' };
        applied.push(`quota:${qp.id}:boost`);
        changed = true;
      } else {
        rejected.push(`Unable to boost quota "${qp.id}".`);
      }
    } else if (qp.action === 'tune' && typeof qp.target === 'number' && Number.isSafeInteger(qp.target) && qp.target >= 1 && qp.target <= 120) {
      if (setQuotaTarget(s, qp.id, qp.target)) {
        next.lastQuota = { id: qp.id, action: 'tune', target: qp.target };
        applied.push(`quota:${qp.id}:target=${qp.target}`);
        changed = true;
      } else {
        rejected.push(`Unable to tune quota "${qp.id}".`);
      }
    } else {
      rejected.push('Invalid quota priority action or target rejected.');
    }
  }

  if (directives.crew_morale_plan !== undefined) {
    const mp = directives.crew_morale_plan;
    if (!(VALID_MORALE_VENUES as readonly string[]).includes(mp.venue)) {
      rejected.push('Unsupported morale venue rejected.');
    } else if (!reservesHealthy) {
      rejected.push('Colony reserves too low for leisure rotation.');
    } else if (!hasBuiltVenueForMorale(s, mp.venue)) {
      rejected.push(`No built ${MORALE_VENUE_LABELS[mp.venue]} available yet.`);
    } else {
      const minStress =
        typeof mp.minStress === 'number' && Number.isSafeInteger(mp.minStress)
          ? bounded(mp.minStress, 300, 40)
          : 65;
      next.moralePlan = {
        venue: mp.venue,
        minStress,
        until: s.gameTime + 1.5 * SECONDS_PER_DAY,
      };
      applied.push(`morale:${mp.venue}`);
      changed = true;
    }
  }

  let strategicNote: string | undefined;
  if (directives.strategic_note !== undefined) {
    const cleanNote = sanitizeCouncilText(directives.strategic_note, 140, meta?.secrets);
    if (cleanNote.length >= 4) {
      strategicNote = cleanNote;
      next.strategicNote = cleanNote;
      changed = true;
    }
  }

  let leaderSpeech: string | undefined;
  if (directives.leader_speech !== undefined) {
    const cleanSpeech = sanitizeSpeechBubbleText(directives.leader_speech, 72, meta?.secrets);
    if (cleanSpeech.length >= 2) {
      const leaderPawn = findColonyLeaderPawn(s);
      if (leaderPawn) {
        leaderPawn.speechBubble = {
          from: s.gameTime,
          icon: '👑',
          text: cleanSpeech,
          until: s.gameTime + 5.5,
        };
        emitLiving(s, {
          kind: 'fact',
          actor: leaderPawn.id,
          action: 'council_speech',
          plan: `council-speech-${grant}-${s.living.serial}`,
          text: `${leaderPawn.name} proclaimed: "${cleanSpeech}"`,
          x: Math.floor(leaderPawn.x),
          y: Math.floor(leaderPawn.y),
        });
        leaderSpeech = cleanSpeech;
        next.lastLeaderSpeech = cleanSpeech;
        applied.push('leader_speech');
        changed = true;
      } else {
        rejected.push('No camp colonist available to deliver leader speech.');
      }
    } else {
      rejected.push('Empty or unsafe leader_speech rejected.');
    }
  }

  let storyletResolved: string | undefined;
  if (directives.storylet_option !== undefined) {
    const idx = directives.storylet_option;
    const sd = peekStoryletDirectorState(s);
    const active = sd?.activeStorylet;
    if (!Number.isSafeInteger(idx) || idx < 0) {
      rejected.push('Invalid storylet_option index rejected.');
    } else if (!active || active.status !== 'pending') {
      rejected.push('No pending storylet available to resolve.');
    } else if (idx >= active.choices.length) {
      rejected.push(`Storylet option index ${idx} is out of range.`);
    } else {
      const chosen = active.choices[idx];
      const res = resolveStoryletChoice(s, active.id, chosen.id);
      if (res.ok) {
        storyletResolved = chosen.id;
        next.lastStoryletOutcome = sanitizeCouncilText(`${active.title}: ${chosen.label}`, 96, meta?.secrets);
        applied.push(`storylet:${chosen.id}`);
        changed = true;
      } else {
        rejected.push(res.reason || 'Unable to resolve pending storylet.');
      }
    }
  }

  let edictOutcome: string | undefined;
  if (directives.colony_edict !== undefined) {
    const ce = directives.colony_edict;
    if (
      !isPlainObject(ce) ||
      typeof ce.id !== 'string' ||
      !(VALID_COLONY_EDICT_IDS as readonly string[]).includes(ce.id) ||
      (ce.action !== 'enact' && ce.action !== 'repeal')
    ) {
      rejected.push('Invalid colony_edict directive rejected.');
    } else {
      const edictId = ce.id as ColonyEdictId;
      const res = ce.action === 'enact' ? enactColonyEdict(s, edictId) : repealColonyEdict(s, edictId);
      if (res.ok) {
        const def = COLONY_EDICT_CATALOG[edictId];
        const verb = ce.action === 'enact' ? 'enacted' : 'repealed';
        edictOutcome = `${ce.action}:${edictId}`;
        next.lastEdictOutcome = sanitizeCouncilText(`${def.label} (${verb})`, 96, meta?.secrets);
        applied.push(`edict:${ce.action}:${edictId}`);
        changed = true;
        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const decreeBubble = sanitizeSpeechBubbleText(
            ce.action === 'enact'
              ? `By charter decree: ${def.label} is now law!`
              : `Charter decree: ${def.label} is repealed.`,
            72,
            meta?.secrets,
          );
          if (decreeBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: decreeBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-edict-${ce.action}-${edictId}-${grant}-${s.living.serial}`,
            text: `${leaderPawn.name} ${verb} charter edict ${def.label}.`,
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: ce.action === 'enact' ? `Leader Decree: ${def.label}` : `Leader Repeal: ${def.label}`,
            text:
              ce.action === 'enact'
                ? `${leaderPawn.name} enacted ${def.label} (${def.upside}; tradeoff: ${def.downside}).`
                : `${leaderPawn.name} repealed ${def.label} by council decree.`,
            plan: `leader_edict_${ce.action}_${edictId}_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        rejected.push(`Unable to ${ce.action} edict "${edictId}" (${res.reason}).`);
      }
    }
  }

  let festivalHeld: ColonyFestivalKind | undefined;
  if (directives.hold_festival !== undefined) {
    const kind = directives.hold_festival;
    if (typeof kind !== 'string' || !(VALID_FESTIVAL_KINDS as readonly string[]).includes(kind)) {
      rejected.push('Invalid hold_festival kind rejected.');
    } else {
      const festKind = kind as ColonyFestivalKind;
      const res = triggerColonyFestival(s, festKind);
      if (res.ok && res.festival) {
        const fest = res.festival;
        festivalHeld = festKind;
        next.lastFestivalOutcome = sanitizeCouncilText(
          `${fest.title} (-${fest.mealsSpent} meals)`,
          96,
          meta?.secrets,
        );
        applied.push(`festival:${festKind}`);
        changed = true;
        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const festBubble = leaderSpeech
            ? leaderSpeech
            : sanitizeSpeechBubbleText(
                `By council decree, let the ${fest.title} begin!`,
                72,
                meta?.secrets,
              );
          if (festBubble) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: festBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-festival-${festKind}-${grant}-${s.living.serial}`,
            text: `${leaderPawn.name} proclaimed ${fest.title} (-${fest.mealsSpent} meals).`,
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: `Leader Decree: ${fest.title}`,
            text: `${leaderPawn.name} called the ${fest.title} (-${fest.mealsSpent} meals, +${fest.moodBonusApplied} mood).`,
            plan: `leader_festival_${festKind}_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        rejected.push(`Unable to hold festival "${festKind}" (${res.reason}).`);
      }
    }
  }

  let echoTreatyOutcome: string | undefined;
  if (directives.echo_treaty !== undefined) {
    const et = directives.echo_treaty;
    const rawCityId = isPlainObject(et) ? et.cityId : undefined;
    const trimmedCityId = typeof rawCityId === 'string' ? rawCityId.trim() : '';
    const containsSecret =
      Boolean(meta?.secrets?.some(sec => typeof sec === 'string' && sec.trim().length >= 6 && trimmedCityId.includes(sec.trim())));
    const validCityId =
      isSafeCouncilString(rawCityId, 1, 64) &&
      !containsSecret &&
      ECHO_CITY_ID_RE.test(trimmedCityId) &&
      !trimmedCityId.includes('..');
    const validProposal =
      isPlainObject(et) &&
      typeof et.proposal === 'string' &&
      (VALID_ECHO_TREATY_PROPOSALS as readonly string[]).includes(et.proposal);

    if (!validCityId || !validProposal) {
      rejected.push('Invalid echo_treaty directive rejected.');
    } else {
      const proposal = et.proposal as EchoCityProposalKind;
      const res = negotiateEchoCityTreaty(s, trimmedCityId, proposal);
      const safeCityName = sanitizeCouncilText(res.cityName || trimmedCityId, 40, meta?.secrets) || 'Sister City';
      const safeMsg = sanitizeCouncilText(res.message || '', 160, meta?.secrets);
      const leaderPawn = findColonyLeaderPawn(s);

      if (res.ok) {
        echoTreatyOutcome = `${proposal}:${res.cityId}`;
        applied.push(`echo_treaty:${proposal}:${res.cityId}`);
        changed = true;

        let bubbleRaw: string;
        let beatText: string;
        let newsTitle: string;
        let outcomeSummary: string;

        if (proposal === 'mutual_trade_pact') {
          const silverPaid = bounded(res.colonySilverCost ?? 0, 9999, 0);
          bubbleRaw = `Trade Pact sealed with ${safeCityName}! (-${silverPaid} Silver)`;
          beatText = `${leaderPawn?.name ?? 'Leader'} ratified a Mutual Trade Pact with ${safeCityName} (-${silverPaid} Silver).`;
          newsTitle = `Leader Treaty: ${safeCityName} Trade Pact`;
          outcomeSummary = `Trade Pact with ${safeCityName} (-${silverPaid} Silver)`;
        } else if (proposal === 'federation_charter') {
          const silverPaid = bounded(res.colonySilverCost ?? 0, 9999, 0);
          bubbleRaw = `Frontier Federation united with ${safeCityName}!`;
          beatText = `${leaderPawn?.name ?? 'Leader'} ratified a Frontier Federation Charter with ${safeCityName} (-${silverPaid} Silver).`;
          newsTitle = `Leader Federation: ${safeCityName}`;
          outcomeSummary = `Federation Charter with ${safeCityName} (-${silverPaid} Silver)`;
        } else {
          const mealsSent = bounded(res.transferred?.meals ?? 0, 9999, 0);
          const steelSent = bounded(res.transferred?.steel ?? 0, 9999, 0);
          const aidParts: string[] = [];
          if (mealsSent > 0) aidParts.push(`+${mealsSent} Meals`);
          if (steelSent > 0) aidParts.push(`+${steelSent} Steel`);
          const aidLabel = aidParts.join(', ') || 'supplies';
          bubbleRaw = `${safeCityName} dispatched emergency aid (${aidLabel})!`;
          beatText = `${leaderPawn?.name ?? 'Leader'} secured emergency aid from ${safeCityName} (${aidLabel}).`;
          newsTitle = `Leader Aid Convoy: ${safeCityName}`;
          outcomeSummary = `Emergency Aid from ${safeCityName} (${aidLabel})`;
        }

        next.lastEchoTreatyOutcome = sanitizeCouncilText(outcomeSummary, 96, meta?.secrets);
        if (leaderPawn) {
          const treatyBubble = sanitizeSpeechBubbleText(bubbleRaw, 72, meta?.secrets);
          if (treatyBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: treatyBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-echo-treaty-${proposal}-${res.cityId}-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(beatText, 160, meta?.secrets),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: sanitizeCouncilText(newsTitle, 72, meta?.secrets),
            text: safeMsg || sanitizeCouncilText(beatText, 160, meta?.secrets),
            plan: `leader_echo_treaty_${proposal}_${res.cityId}_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        const safeReason = sanitizeCouncilText(res.reason || 'refused', 48, meta?.secrets) || 'refused';
        rejected.push(`Unable to negotiate ${proposal} with "${trimmedCityId}" (${safeReason}).`);
        if (leaderPawn) {
          const proposalLabel =
            proposal === 'mutual_trade_pact'
              ? 'trade pact'
              : proposal === 'federation_charter'
                ? 'federation charter'
                : 'emergency aid';
          const refusalBubble = sanitizeSpeechBubbleText(
            res.reason === 'uninhabited_outpost'
              ? `${safeCityName} stands empty (0 pop) — no council to answer.`
              : `${safeCityName} declined our ${proposalLabel}.`,
            72,
            meta?.secrets,
          );
          if (refusalBubble && !leaderSpeech && !edictOutcome && !festivalHeld) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: refusalBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-echo-refused-${proposal}-${res.cityId}-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(
              `${leaderPawn.name} reported ${safeCityName} refused ${proposalLabel} (${safeReason}).`,
              160,
              meta?.secrets,
            ),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: sanitizeCouncilText(`Echo Diplomacy Refused: ${safeCityName}`, 72, meta?.secrets),
            text: safeMsg || sanitizeCouncilText(`${safeCityName} declined ${proposalLabel} (${safeReason}).`, 160, meta?.secrets),
            plan: `leader_echo_refused_${proposal}_${res.cityId}_${s.day}_${s.living.serial}`,
          });
        }
      }
    }
  }

  let contractFulfilled: string | undefined;
  if (directives.fulfill_contract !== undefined) {
    const rawContractId = directives.fulfill_contract;
    const trimmedContractId = typeof rawContractId === 'string' ? rawContractId.trim() : '';
    const containsSecret = Boolean(
      meta?.secrets?.some(sec => typeof sec === 'string' && sec.trim().length >= 6 && trimmedContractId.includes(sec.trim())),
    );
    const validContractId =
      isSafeCouncilString(rawContractId, 1, 64) &&
      !containsSecret &&
      CONTRACT_ID_RE.test(trimmedContractId) &&
      !trimmedContractId.includes('..');

    if (!validContractId) {
      rejected.push('Invalid fulfill_contract directive rejected.');
    } else {
      const existingContract =
        getOpenArtisanContracts(s).find(c => c.id === trimmedContractId) ??
        s.artisanContracts?.find(c => c.id === trimmedContractId);
      const res = fulfillArtisanContract(s, trimmedContractId);
      if (res.ok) {
        contractFulfilled = res.contractId;
        applied.push(`contract:${res.contractId}`);
        changed = true;

        const safeFaction =
          sanitizeCouncilText(existingContract?.factionName || 'Artisan Guild', 36, meta?.secrets) || 'Artisan Guild';
        const safeItem =
          sanitizeCouncilText(existingContract?.itemLabel || res.itemKey || 'goods', 24, meta?.secrets) || 'goods';
        const qty = bounded(res.quantityDeducted, 9999, 0);
        const silver = bounded(res.silverPaid, 9999, 0);
        const trust = bounded(res.trustGain, 100, 0);

        next.lastContractOutcome = sanitizeCouncilText(
          `${safeFaction} contract: ${qty} ${safeItem} (+${silver} Silver, +${trust} Trust)`,
          96,
          meta?.secrets,
        );

        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const contractBubble = sanitizeSpeechBubbleText(
            stripInternalIds(`Filled ${safeFaction} order: +${silver} Silver, +${trust} Trust!`, s),
            72,
            meta?.secrets,
          );
          if (contractBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: contractBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-contract-${res.contractId}-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(
              `${leaderPawn.name} fulfilled ${safeFaction} Artisan contract (${qty} ${safeItem} -> +${silver} Silver, +${trust} Trust).`,
              160,
              meta?.secrets,
            ),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: sanitizeCouncilText(`Leader Contract: ${safeFaction}`, 72, meta?.secrets),
            text: sanitizeCouncilText(
              `${leaderPawn.name} delivered ${qty} ${safeItem} to ${safeFaction} (+${silver} Silver, +${trust} Trust).`,
              160,
              meta?.secrets,
            ),
            plan: `leader_contract_${res.contractId}_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        const safeReason = sanitizeCouncilText(res.reason || 'rejected', 48, meta?.secrets) || 'rejected';
        const safeRef = sanitizeCouncilText(trimmedContractId, 64, meta?.secrets) || 'contract';
        rejected.push(`Unable to fulfill contract "${safeRef}" (${safeReason}).`);
      }
    }
  }

  let traditionAdopted: ColonyTraditionId | undefined;
  if (directives.adopt_tradition !== undefined) {
    const rawTradition = directives.adopt_tradition;
    if (
      typeof rawTradition !== 'string' ||
      !(VALID_COLONY_TRADITION_IDS as readonly string[]).includes(rawTradition)
    ) {
      rejected.push('Invalid adopt_tradition directive rejected.');
    } else {
      const traditionId = rawTradition as ColonyTraditionId;
      const res = adoptColonyTradition(s, traditionId);
      if (res.ok) {
        const def = COLONY_TRADITION_CATALOG[traditionId];
        traditionAdopted = traditionId;
        next.lastTraditionOutcome = sanitizeCouncilText(`${def.label} adopted`, 96, meta?.secrets);
        applied.push(`tradition:${traditionId}`);
        changed = true;

        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const tradBubble = sanitizeSpeechBubbleText(
            stripInternalIds(`By colony heritage, we adopt ${def.label}!`, s),
            72,
            meta?.secrets,
          );
          if (tradBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: tradBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-tradition-${traditionId}-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(
              `${leaderPawn.name} adopted colony tradition ${def.label} (${def.upside}; tradeoff: ${def.tradeoff}).`,
              160,
              meta?.secrets,
            ),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: sanitizeCouncilText(`Leader Tradition: ${def.label}`, 72, meta?.secrets),
            text: sanitizeCouncilText(
              `${leaderPawn.name} adopted ${def.label} (${def.upside}; tradeoff: ${def.tradeoff}).`,
              160,
              meta?.secrets,
            ),
            plan: `leader_tradition_${traditionId}_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        const safeReason = sanitizeCouncilText(res.reason || 'rejected', 48, meta?.secrets) || 'rejected';
        rejected.push(`Unable to adopt tradition "${traditionId}" (${safeReason}).`);
      }
    }
  }

  let hearingConvened: PublicHearingRuling | undefined;
  if (directives.convene_hearing !== undefined) {
    const rawRuling = directives.convene_hearing;
    if (
      typeof rawRuling !== 'string' ||
      !(VALID_PUBLIC_HEARING_RULINGS as readonly string[]).includes(rawRuling)
    ) {
      rejected.push('Invalid convene_hearing directive rejected.');
    } else {
      const ruling = rawRuling as PublicHearingRuling;
      const res = convenePublicHearing(s, ruling);
      if (res.ok && res.hearing) {
        const h = res.hearing;
        const rulingTitle = HEARING_RULING_TITLES[ruling];
        const safeSubject = sanitizeCouncilText(h.subjectName || 'a colonist', 32, meta?.secrets) || 'a colonist';
        const silverSettled = bounded(h.silverTransferred, 9999, 0);
        const silverNote = silverSettled > 0 ? ` (${silverSettled} Silver restitution)` : '';
        hearingConvened = ruling;
        next.lastHearingOutcome = sanitizeCouncilText(
          `${rulingTitle}: ${safeSubject}${silverNote}`,
          96,
          meta?.secrets,
        );
        applied.push(`hearing:${ruling}`);
        changed = true;

        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const hearingBubble = sanitizeSpeechBubbleText(
            stripInternalIds(
              silverSettled > 0
                ? `Hearth ruling: ${rulingTitle} (${silverSettled} Silver settled)!`
                : `Hearth ruling delivered: ${rulingTitle}!`,
              s,
            ),
            72,
            meta?.secrets,
          );
          if (hearingBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: hearingBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-hearing-${ruling}-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(
              `${leaderPawn.name} presided over a Public Hearing: ${rulingTitle} for ${safeSubject}${silverNote}.`,
              160,
              meta?.secrets,
            ),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: sanitizeCouncilText(`Leader Ruling: ${rulingTitle}`, 72, meta?.secrets),
            text: sanitizeCouncilText(
              h.narrative || `${leaderPawn.name} ruled ${rulingTitle} at ${h.venueLabel}.`,
              160,
              meta?.secrets,
            ),
            plan: `leader_hearing_${ruling}_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        const safeReason = sanitizeCouncilText(res.reason || 'rejected', 48, meta?.secrets) || 'rejected';
        rejected.push(`Unable to convene hearing "${ruling}" (${safeReason}).`);
      }
    }
  }

  let relicInstalled: FrontierRelicId | undefined;
  if (directives.install_relic !== undefined) {
    const rawRelic = directives.install_relic;
    if (
      typeof rawRelic !== 'string' ||
      !(VALID_FRONTIER_RELIC_IDS as readonly string[]).includes(rawRelic)
    ) {
      rejected.push('Invalid install_relic directive rejected.');
    } else {
      const relicId = rawRelic as FrontierRelicId;
      const res = installFrontierRelic(s, relicId);
      if (res.ok) {
        const def = res.relic ?? FRONTIER_RELIC_CATALOG[relicId];
        const steelSpent = bounded(res.costDeducted.steel, 999, 0);
        const stoneSpent = bounded(res.costDeducted.stone, 999, 0);
        relicInstalled = relicId;
        next.lastRelicOutcome = sanitizeCouncilText(
          `${def.name} (-${steelSpent} Steel, -${stoneSpent} Stone)`,
          96,
          meta?.secrets,
        );
        applied.push(`relic:${relicId}`);
        changed = true;

        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const relicBubble = sanitizeSpeechBubbleText(
            stripInternalIds(`Mounted ${def.name} (${def.effectLabel})!`, s),
            72,
            meta?.secrets,
          );
          if (relicBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: relicBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-relic-${relicId}-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(
              `${leaderPawn.name} mounted ${def.name} (-${steelSpent} Steel, -${stoneSpent} Stone; ${def.effectLabel}).`,
              160,
              meta?.secrets,
            ),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: sanitizeCouncilText(`Leader Monument: ${def.name}`, 72, meta?.secrets),
            text: sanitizeCouncilText(
              `${leaderPawn.name} raised the ${def.name} pedestal (-${steelSpent} Steel, -${stoneSpent} Stone; ${def.effectLabel}).`,
              160,
              meta?.secrets,
            ),
            plan: `leader_relic_${relicId}_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        const safeReason = sanitizeCouncilText(res.reason || 'rejected', 48, meta?.secrets) || 'rejected';
        rejected.push(`Unable to install relic "${relicId}" (${safeReason}).`);
      }
    }
  }

  let researchFocused: TechId | undefined;
  if (directives.research_focus !== undefined) {
    const rawTech = directives.research_focus;
    if (
      typeof rawTech !== 'string' ||
      !(VALID_TECH_IDS as readonly string[]).includes(rawTech)
    ) {
      rejected.push('Invalid research_focus directive rejected.');
    } else {
      const techId = rawTech as TechId;
      const techDef = TECH_TREE.find(t => t.id === techId);
      if (!techDef) {
        rejected.push(`Unknown research_focus tech "${techId}" rejected.`);
      } else if (s.research.unlocked[techId]) {
        rejected.push(`Tech "${techDef.name}" is already unlocked.`);
      } else if (techDef.requires && !techDef.requires.every(req => Boolean(s.research.unlocked[req]))) {
        rejected.push(`Prerequisites for "${techDef.name}" are not unlocked yet.`);
      } else {
        s.research.activeTech = techDef.id;
        if (s.research.study && s.research.study.tech !== techDef.id) {
          delete s.research.study;
        }
        setLeaderResearchFocus(s, techDef.id);
        researchFocused = techDef.id;
        next.researchFocus = techDef.id;
        applied.push(`research:${techDef.id}`);
        changed = true;

        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const researchBubble = sanitizeSpeechBubbleText(
            stripInternalIds(`Council decree: focus research on ${techDef.name}!`, s),
            72,
            meta?.secrets,
          );
          if (researchBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: researchBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-research-${techDef.id}-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(
              `${leaderPawn.name} set colony research focus to ${techDef.name} (${techDef.effectSummary}).`,
              160,
              meta?.secrets,
            ),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: sanitizeCouncilText(`Leader Research: ${techDef.name}`, 72, meta?.secrets),
            text: sanitizeCouncilText(
              `${leaderPawn.name} directed our scholars to study ${techDef.name} (${techDef.effectSummary}).`,
              160,
              meta?.secrets,
            ),
            plan: `leader_research_${techDef.id}_${s.day}_${s.living.serial}`,
          });
        }
      }
    }
  }

  let giftSent: string | undefined;
  if (directives.send_gift !== undefined) {
    const sg = directives.send_gift as unknown;
    if (!isPlainObject(sg)) {
      rejected.push('Invalid send_gift directive rejected.');
    } else {
      const sgKeys = Object.keys(sg);
      const validKeys = sgKeys.every(k => k === 'kind' || k === 'factionId' || k === 'resource' || k === 'qty');
      const validKind = sg.kind === undefined || sg.kind === 'send_gift';
      const rawFid = sg.factionId;
      const trimmedFid = typeof rawFid === 'string' ? rawFid.trim() : '';
      const containsSecret = Boolean(
        meta?.secrets?.some(sec => typeof sec === 'string' && sec.trim().length >= 6 && trimmedFid.includes(sec.trim())),
      );
      const validFid =
        isSafeCouncilString(rawFid, 1, 64) &&
        !containsSecret &&
        FACTION_ID_RE.test(trimmedFid) &&
        !trimmedFid.includes('..');
      const validResource =
        typeof sg.resource === 'string' &&
        (VALID_DIPLOMATIC_GIFT_RESOURCES as readonly string[]).includes(sg.resource);
      const qty = sg.qty;
      const validQtyInt = typeof qty === 'number' && Number.isSafeInteger(qty) && qty >= 1;

      if (!validKeys || !validKind || !validFid || !validResource || !validQtyInt) {
        rejected.push('Invalid send_gift directive rejected.');
      } else {
        const resource = sg.resource as DiplomaticGiftResource;
        const maxQty = LEADER_GIFT_MAX_QTY[resource];
        const faction = (s.factions ?? []).find(f => f.id === trimmedFid);
        if (qty > maxQty) {
          rejected.push(`Gift quantity ${qty} ${resource} exceeds Leader cap (${maxQty}).`);
        } else if (
          BLOCKED_HOSTILE_FACTION_IDS.has(trimmedFid.toLowerCase()) ||
          (faction && (faction.kind === 'pirate' || faction.kind === 'mech' || (faction.isEchoColony && faction.strength <= 0)))
        ) {
          rejected.push('Diplomatic gifts to hostile or pirate factions are strictly forbidden.');
        } else if (!faction) {
          rejected.push(`Unknown faction "${sanitizeCouncilText(trimmedFid, 48, meta?.secrets) || 'faction'}" rejected.`);
        } else {
          const currentStock = s.resources[resource] ?? 0;
          const minReserve =
            resource === 'meal'
              ? Math.max(LEADER_GIFT_MIN_RESERVES.meal, crewCount * 2)
              : resource === 'wood'
                ? Math.max(LEADER_GIFT_MIN_RESERVES.wood, reserveWood)
                : LEADER_GIFT_MIN_RESERVES[resource];
          if (!Number.isFinite(currentStock) || currentStock - qty < minReserve) {
            rejected.push(
              `Unsafe post-gift ${resource} reserve (${Math.floor(currentStock) - qty} < ${minReserve}) rejected.`,
            );
          } else {
            const res = dispatchDiplomaticGift(s, faction.id, resource, qty);
            if (res.ok) {
              const safeFactionName =
                sanitizeCouncilText(res.factionName || faction.name || 'Neighbor Faction', 40, meta?.secrets) ||
                'Neighbor Faction';
              const resLabel =
                res.quantitySent === 1
                  ? GIFT_RESOURCE_DISPLAY[resource].singular
                  : GIFT_RESOURCE_DISPLAY[resource].plural;
              giftSent = `${res.factionId}:${resource}:${res.quantitySent}`;
              next.lastGiftOutcome = sanitizeCouncilText(
                `${safeFactionName}: ${res.quantitySent} ${resLabel} (+${res.goodwillGain} Goodwill)`,
                96,
                meta?.secrets,
              );
              applied.push(`send_gift:${res.factionId}:${resource}:${res.quantitySent}`);
              changed = true;

              const leaderPawn = findColonyLeaderPawn(s);
              if (leaderPawn) {
                const giftBubble = sanitizeSpeechBubbleText(
                  stripInternalIds(`Sent ${res.quantitySent} ${resLabel} to ${safeFactionName}!`, s),
                  72,
                  meta?.secrets,
                );
                if (giftBubble && !leaderSpeech) {
                  leaderPawn.speechBubble = {
                    from: s.gameTime,
                    icon: '👑',
                    text: giftBubble,
                    until: s.gameTime + 5.5,
                  };
                }
                emitLiving(s, {
                  kind: 'fact',
                  actor: leaderPawn.id,
                  action: 'council_speech',
                  plan: `council-gift-${res.factionId}-${resource}-${grant}-${s.living.serial}`,
                  text: sanitizeCouncilText(
                    `${leaderPawn.name} dispatched ${res.quantitySent} ${resLabel} to ${safeFactionName} (+${res.goodwillGain} Goodwill).`,
                    160,
                    meta?.secrets,
                  ),
                  x: Math.floor(leaderPawn.x),
                  y: Math.floor(leaderPawn.y),
                });
                announce(s, {
                  actor: leaderPawn,
                  category: 'house',
                  title: sanitizeCouncilText(`Leader Gift: ${safeFactionName}`, 72, meta?.secrets),
                  text: sanitizeCouncilText(
                    `${leaderPawn.name} sent ${res.quantitySent} ${resLabel} to ${safeFactionName} (+${res.goodwillGain} Goodwill).`,
                    160,
                    meta?.secrets,
                  ),
                  plan: `leader_gift_${res.factionId}_${resource}_${s.day}_${s.living.serial}`,
                });
              }
            } else {
              const safeReason = sanitizeCouncilText(res.reason || 'rejected', 48, meta?.secrets) || 'rejected';
              const safeRef = sanitizeCouncilText(res.factionName || trimmedFid, 48, meta?.secrets) || 'faction';
              rejected.push(`Unable to send gift to "${safeRef}" (${safeReason}).`);
            }
          }
        }
      }
    }
  }

  let alliesCalled: string | undefined;
  if (directives.call_allies !== undefined) {
    const alliesResult = applyCallAlliesDirective(
      s,
      directives.call_allies,
      next,
      grant,
      leaderSpeech,
      applied,
      rejected,
      meta,
    );
    if (alliesResult.changed) {
      changed = true;
      alliesCalled = alliesResult.alliesCalled;
    }
  }

  let machineRepaired: string | undefined;
  if (directives.repair_machines !== undefined) {
    if (directives.repair_machines !== true) {
      rejected.push('Invalid repair_machines directive rejected.');
    } else if ((s.resources.component ?? 0) < 1) {
      rejected.push('Cannot repair broken machine: need at least 1 Component.');
    } else {
      const idx = getColonyIndex(s);
      const brokenElectric = idx.brokenMachineTiles
        .filter(
          t =>
            t.structure &&
            t.structure.hp > 0 &&
            t.structure.brokenDown === true &&
            isElectricMachineStructure(t.structure.type) &&
            !t.fire &&
            t.designation !== 'deconstruct',
        )
        .sort((a, b) => a.y - b.y || a.x - b.x);
      if (brokenElectric.length === 0) {
        rejected.push('No broken electric machine found to repair.');
      } else {
        const target = brokenElectric[0];
        const stType = target.structure!.type;
        const machineName =
          sanitizeCouncilText(STRUCTURES[stType]?.name || 'Electric Machine', 40, meta?.secrets) || 'Electric Machine';
        if (repairBrokenMachine(s, target.x, target.y)) {
          machineRepaired = `${stType}@${target.x},${target.y}`;
          next.lastRepairOutcome = sanitizeCouncilText(`Repaired ${machineName} (-1 Component)`, 96, meta?.secrets);
          applied.push(`repair_machines:${stType}`);
          changed = true;

          const leaderPawn = findColonyLeaderPawn(s);
          if (leaderPawn) {
            const repairBubble = sanitizeSpeechBubbleText(
              stripInternalIds(`Restored ${machineName} with 1 Component!`, s),
              72,
              meta?.secrets,
            );
            if (repairBubble && !leaderSpeech) {
              leaderPawn.speechBubble = {
                from: s.gameTime,
                icon: '👑',
                text: repairBubble,
                until: s.gameTime + 5.5,
              };
            }
            emitLiving(s, {
              kind: 'fact',
              actor: leaderPawn.id,
              action: 'council_speech',
              plan: `council-repair-${stType}-${grant}-${s.living.serial}`,
              text: sanitizeCouncilText(
                `${leaderPawn.name} authorized 1 Component to repair ${machineName}.`,
                160,
                meta?.secrets,
              ),
              x: target.x,
              y: target.y,
            });
            announce(s, {
              actor: leaderPawn,
              category: 'house',
              title: sanitizeCouncilText(`Leader Maintenance: ${machineName}`, 72, meta?.secrets),
              text: sanitizeCouncilText(
                `${leaderPawn.name} cleared the electrical breakdown on ${machineName} (-1 Component).`,
                160,
                meta?.secrets,
              ),
              plan: `leader_repair_${stType}_${s.day}_${s.living.serial}`,
            });
          }
        } else {
          rejected.push(`Unable to repair ${machineName}.`);
        }
      }
    }
  }

  let componentFabricated: number | undefined;
  if (directives.fabricate_component !== undefined) {
    if (directives.fabricate_component !== true) {
      rejected.push('Invalid fabricate_component directive rejected.');
    } else if (
      !Number.isFinite(s.resources.steel) ||
      s.resources.steel - LEADER_FABRICATE_STEEL_COST < LEADER_FABRICATE_POST_STEEL_FLOOR
    ) {
      rejected.push(
        `Unsafe post-craft steel reserve (${Math.floor(s.resources.steel ?? 0) - LEADER_FABRICATE_STEEL_COST} < ${LEADER_FABRICATE_POST_STEEL_FLOOR}) rejected.`,
      );
    } else {
      const fabRes = fabricateComponentAtBench(s);
      if (fabRes.ok) {
        componentFabricated = fabRes.componentsProduced;
        next.lastFabricateOutcome = sanitizeCouncilText(
          `Fabricated ${fabRes.componentsProduced} Component (-${LEADER_FABRICATE_STEEL_COST} Steel)`,
          96,
          meta?.secrets,
        );
        applied.push(`fabricate_component:${fabRes.componentsProduced}`);
        changed = true;

        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const fabBubble = sanitizeSpeechBubbleText(
            stripInternalIds('Fabricated 1 precision Component at the bench!', s),
            72,
            meta?.secrets,
          );
          if (fabBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: fabBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-fabricate-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(
              `${leaderPawn.name} commissioned ${fabRes.componentsProduced} precision Component (-${LEADER_FABRICATE_STEEL_COST} Steel).`,
              160,
              meta?.secrets,
            ),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: 'Leader Fabrication Order',
            text: sanitizeCouncilText(
              `${leaderPawn.name} fabricated ${fabRes.componentsProduced} Component at the Fabrication Bench (-${LEADER_FABRICATE_STEEL_COST} Steel).`,
              160,
              meta?.secrets,
            ),
            plan: `leader_fabricate_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        const safeReason = sanitizeCouncilText(fabRes.reason || 'rejected', 64, meta?.secrets) || 'rejected';
        rejected.push(`Unable to fabricate component (${safeReason}).`);
      }
    }
  }

  let medicineSynthesized: number | undefined;
  if (directives.synthesize_medicine !== undefined) {
    const rawAvail = s.resources.raw_food;
    const woodAvail = s.resources.wood;
    const silverAvail = s.resources.silver;
    const woodFloor = Math.max(LEADER_SYNTH_MED_POST_WOOD_FLOOR, reserveWood);
    if (directives.synthesize_medicine !== true) {
      rejected.push('Invalid synthesize_medicine directive rejected.');
    } else if (
      !Number.isFinite(rawAvail) ||
      !Number.isFinite(woodAvail) ||
      !Number.isFinite(silverAvail) ||
      rawAvail - LEADER_SYNTH_MED_RAW_FOOD_COST < LEADER_SYNTH_MED_POST_RAW_FOOD_FLOOR ||
      woodAvail - LEADER_SYNTH_MED_WOOD_COST < woodFloor ||
      silverAvail - LEADER_SYNTH_MED_SILVER_COST < LEADER_SYNTH_MED_POST_SILVER_FLOOR
    ) {
      rejected.push(
        `Unsafe post-synthesis reserves (require raw_food>=${LEADER_SYNTH_MED_RAW_FOOD_COST + LEADER_SYNTH_MED_POST_RAW_FOOD_FLOOR}, wood>=${LEADER_SYNTH_MED_WOOD_COST + woodFloor}, silver>=${LEADER_SYNTH_MED_SILVER_COST + LEADER_SYNTH_MED_POST_SILVER_FLOOR}) rejected.`,
      );
    } else {
      const medRes = synthesizeMedicineAtDrugLab(s);
      if (medRes.ok) {
        medicineSynthesized = medRes.medicineProduced;
        next.lastSynthMedicineOutcome = sanitizeCouncilText(
          `Synthesized +${medRes.medicineProduced} Medicine (-12 Raw Food, -12 Wood, -10 Silver)`,
          96,
          meta?.secrets,
        );
        applied.push(`synthesize_medicine:${medRes.medicineProduced}`);
        changed = true;

        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const medBubble = sanitizeSpeechBubbleText(
            stripInternalIds(`Synthesized +${medRes.medicineProduced} Medicine at the Drug Lab!`, s),
            72,
            meta?.secrets,
          );
          if (medBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: medBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-synth-med-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(
              `${leaderPawn.name} commissioned +${medRes.medicineProduced} Medicine at the Drug Lab (-12 Raw Food, -12 Wood, -10 Silver).`,
              160,
              meta?.secrets,
            ),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: 'Leader Apothecary Order',
            text: sanitizeCouncilText(
              `${leaderPawn.name} synthesized +${medRes.medicineProduced} Medicine at the Drug Lab (-12 Raw Food, -12 Wood, -10 Silver).`,
              160,
              meta?.secrets,
            ),
            plan: `leader_synth_med_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        const safeReason = sanitizeCouncilText(medRes.reason || 'rejected', 64, meta?.secrets) || 'rejected';
        rejected.push(`Unable to synthesize medicine (${safeReason}).`);
      }
    }
  }

  let slagSmelted: number | undefined;
  if (directives.smelt_slag !== undefined) {
    const stoneAvail = s.resources.stone;
    const woodAvail = s.resources.wood;
    const woodFloor = Math.max(LEADER_SMELT_SLAG_POST_WOOD_FLOOR, reserveWood);
    if (directives.smelt_slag !== true) {
      rejected.push('Invalid smelt_slag directive rejected.');
    } else if (
      !Number.isFinite(stoneAvail) ||
      !Number.isFinite(woodAvail) ||
      stoneAvail - LEADER_SMELT_SLAG_STONE_COST < LEADER_SMELT_SLAG_POST_STONE_FLOOR ||
      woodAvail - LEADER_SMELT_SLAG_WOOD_COST < woodFloor
    ) {
      rejected.push(
        `Unsafe post-smelt reserves (require stone>=${LEADER_SMELT_SLAG_STONE_COST + LEADER_SMELT_SLAG_POST_STONE_FLOOR}, wood>=${LEADER_SMELT_SLAG_WOOD_COST + woodFloor}) rejected.`,
      );
    } else {
      const smeltRes = smeltSlagAtSmelter(s);
      if (smeltRes.ok) {
        slagSmelted = smeltRes.steelGained;
        next.lastSmeltSlagOutcome = sanitizeCouncilText(
          `Smelted +${smeltRes.steelGained} Steel (-14 Stone, -4 Wood)`,
          96,
          meta?.secrets,
        );
        applied.push(`smelt_slag:${smeltRes.steelGained}`);
        changed = true;

        const leaderPawn = findColonyLeaderPawn(s);
        if (leaderPawn) {
          const smeltBubble = sanitizeSpeechBubbleText(
            stripInternalIds(`Smelted slag into +${smeltRes.steelGained} Steel at the smelter!`, s),
            72,
            meta?.secrets,
          );
          if (smeltBubble && !leaderSpeech) {
            leaderPawn.speechBubble = {
              from: s.gameTime,
              icon: '👑',
              text: smeltBubble,
              until: s.gameTime + 5.5,
            };
          }
          emitLiving(s, {
            kind: 'fact',
            actor: leaderPawn.id,
            action: 'council_speech',
            plan: `council-smelt-slag-${grant}-${s.living.serial}`,
            text: sanitizeCouncilText(
              `${leaderPawn.name} ordered slag smelting at the Electric Smelter (+${smeltRes.steelGained} Steel, -14 Stone, -4 Wood).`,
              160,
              meta?.secrets,
            ),
            x: Math.floor(leaderPawn.x),
            y: Math.floor(leaderPawn.y),
          });
          announce(s, {
            actor: leaderPawn,
            category: 'house',
            title: 'Leader Smelter Order',
            text: sanitizeCouncilText(
              `${leaderPawn.name} smelted slag into +${smeltRes.steelGained} Steel at the Electric Smelter (-14 Stone, -4 Wood).`,
              160,
              meta?.secrets,
            ),
            plan: `leader_smelt_slag_${s.day}_${s.living.serial}`,
          });
        }
      } else {
        const safeReason = sanitizeCouncilText(smeltRes.reason || 'rejected', 64, meta?.secrets) || 'rejected';
        rejected.push(`Unable to smelt slag (${safeReason}).`);
      }
    }
  }

  let generatorRefueled: string | undefined;
  if (directives.refuel_generators !== undefined) {
    if (directives.refuel_generators !== true) {
      rejected.push('Invalid refuel_generators directive rejected.');
    } else {
      const idx = getColonyIndex(s);
      const isOperationalFuelGen = (t: Tile): boolean =>
        Boolean(
          t.structure &&
            t.structure.hp > 0 &&
            !t.structure.brokenDown &&
            !t.fire &&
            t.designation !== 'deconstruct',
        );
      const effectiveFuel = (t: Tile): number => {
        const raw = t.structure?.fuelLevel;
        return typeof raw === 'number' && Number.isFinite(raw) ? Math.max(0, Math.min(1, raw)) : 0.5;
      };
      const dryGens = [
        ...(idx.structureTiles.wood_generator ?? []),
        ...(idx.structureTiles.chemfuel_generator ?? []),
      ]
        .filter(t => isOperationalFuelGen(t) && effectiveFuel(t) < LEADER_REFUEL_THRESHOLD)
        .sort((a, b) => effectiveFuel(a) - effectiveFuel(b) || a.y - b.y || a.x - b.x);

      if (dryGens.length === 0) {
        rejected.push('No dry fuel generator found to refuel.');
      } else {
        const safeWoodFloor = Math.max(LEADER_REFUEL_WOOD_MIN, reserveWood + 22);
        const target = dryGens.find(t => {
          const stType = t.structure!.type;
          if (stType === 'wood_generator') {
            return Number.isFinite(s.resources.wood) && s.resources.wood >= safeWoodFloor;
          }
          return (
            Number.isFinite(s.resources.chemfuel ?? 0) &&
            (s.resources.chemfuel ?? 0) >= LEADER_REFUEL_CHEMFUEL_MIN
          );
        });
        if (!target) {
          rejected.push(
            `Unsafe fuel reserves to refuel dry generator (require wood>=${safeWoodFloor} or chemfuel>=${LEADER_REFUEL_CHEMFUEL_MIN}).`,
          );
        } else {
          const stType = target.structure!.type;
          const genName =
            sanitizeCouncilText(STRUCTURES[stType]?.name || 'Fuel Generator', 40, meta?.secrets) || 'Fuel Generator';
          const refRes = refuelPowerGenerator(s, target.x, target.y);
          if (refRes.ok) {
            const fuelLabel = refRes.resourceSpent === 'chemfuel' ? 'Chemfuel' : 'Wood';
            generatorRefueled = `${stType}@${target.x},${target.y}`;
            next.lastRefuelOutcome = sanitizeCouncilText(
              `Refueled ${genName} (-${refRes.amountSpent} ${fuelLabel})`,
              96,
              meta?.secrets,
            );
            applied.push(`refuel_generators:${stType}`);
            changed = true;

            const leaderPawn = findColonyLeaderPawn(s);
            if (leaderPawn) {
              const refuelBubble = sanitizeSpeechBubbleText(
                stripInternalIds(`Refueled ${genName} (-${refRes.amountSpent} ${fuelLabel})!`, s),
                72,
                meta?.secrets,
              );
              if (refuelBubble && !leaderSpeech) {
                leaderPawn.speechBubble = {
                  from: s.gameTime,
                  icon: '👑',
                  text: refuelBubble,
                  until: s.gameTime + 5.5,
                };
              }
              emitLiving(s, {
                kind: 'fact',
                actor: leaderPawn.id,
                action: 'council_speech',
                plan: `council-refuel-${stType}-${grant}-${s.living.serial}`,
                text: sanitizeCouncilText(
                  `${leaderPawn.name} ordered refueling of ${genName} (-${refRes.amountSpent} ${fuelLabel}).`,
                  160,
                  meta?.secrets,
                ),
                x: target.x,
                y: target.y,
              });
              announce(s, {
                actor: leaderPawn,
                category: 'house',
                title: sanitizeCouncilText(`Leader Power Order: ${genName}`, 72, meta?.secrets),
                text: sanitizeCouncilText(
                  `${leaderPawn.name} refueled ${genName} (-${refRes.amountSpent} ${fuelLabel}) to steady the power grid.`,
                  160,
                  meta?.secrets,
                ),
                plan: `leader_refuel_${stType}_${s.day}_${s.living.serial}`,
              });
            }
          } else {
            const safeReason = sanitizeCouncilText(refRes.reason || 'rejected', 64, meta?.secrets) || 'rejected';
            rejected.push(`Unable to refuel ${genName} (${safeReason}).`);
          }
        }
      }
    }
  }

  let loadShedToggled: boolean | undefined;
  if (directives.toggle_load_shed !== undefined) {
    if (directives.toggle_load_shed !== true) {
      rejected.push('Invalid toggle_load_shed directive rejected.');
    } else {
      const idx = getColonyIndex(s);
      const operationalSwitches = (idx.structureTiles.power_switch ?? [])
        .filter(
          t =>
            t.structure &&
            t.structure.hp > 0 &&
            !t.structure.brokenDown &&
            !t.fire &&
            t.designation !== 'deconstruct',
        )
        .sort((a, b) => a.y - b.y || a.x - b.x);
      if (operationalSwitches.length === 0) {
        rejected.push('No operational Power Switch found to toggle load shedding.');
      } else {
        const wasShed = isColonyLoadShedActive(s);
        let toggledTile: Tile | null = null;
        let lastRes: ReturnType<typeof togglePowerSwitch> | null = null;
        if (wasShed) {
          const activeSwitches = operationalSwitches.filter(t => t.structure!.switchOff === true);
          for (const sw of activeSwitches) {
            const res = togglePowerSwitch(s, sw.x, sw.y);
            if (res.ok) {
              lastRes = res;
              toggledTile = sw;
            }
          }
        } else {
          const sw = operationalSwitches.find(t => !t.structure!.switchOff) ?? operationalSwitches[0];
          const res = togglePowerSwitch(s, sw.x, sw.y);
          if (res.ok) {
            lastRes = res;
            toggledTile = sw;
          }
        }
        if (lastRes && toggledTile) {
          loadShedToggled = lastRes.loadShedActive;
          next.lastLoadShedOutcome = sanitizeCouncilText(
            lastRes.loadShedActive
              ? 'Load Shedding ON (non-essential industrial load paused)'
              : 'Load Shedding OFF (full industrial power restored)',
            96,
            meta?.secrets,
          );
          applied.push(`toggle_load_shed:${lastRes.loadShedActive ? 'on' : 'off'}`);
          changed = true;

          const leaderPawn = findColonyLeaderPawn(s);
          if (leaderPawn) {
            const shedBubble = sanitizeSpeechBubbleText(
              stripInternalIds(
                lastRes.loadShedActive
                  ? 'Flipped Power Switch: shedding non-essential load!'
                  : 'Flipped Power Switch: industrial grid restored!',
                s,
              ),
              72,
              meta?.secrets,
            );
            if (shedBubble && !leaderSpeech) {
              leaderPawn.speechBubble = {
                from: s.gameTime,
                icon: '👑',
                text: shedBubble,
                until: s.gameTime + 5.5,
              };
            }
            emitLiving(s, {
              kind: 'fact',
              actor: leaderPawn.id,
              action: 'council_speech',
              plan: `council-load-shed-${lastRes.loadShedActive ? 'on' : 'off'}-${grant}-${s.living.serial}`,
              text: sanitizeCouncilText(
                lastRes.loadShedActive
                  ? `${leaderPawn.name} flipped the Power Switch ON to shed non-essential industrial load.`
                  : `${leaderPawn.name} flipped the Power Switch OFF to restore industrial machines.`,
                160,
                meta?.secrets,
              ),
              x: toggledTile.x,
              y: toggledTile.y,
            });
            announce(s, {
              actor: leaderPawn,
              category: 'house',
              title: lastRes.loadShedActive ? 'Leader Grid Order: Load Shedding ON' : 'Leader Grid Order: Grid Restored',
              text: sanitizeCouncilText(
                lastRes.loadShedActive
                  ? `${leaderPawn.name} shed non-essential industrial power draw to protect critical defenses and hearths.`
                  : `${leaderPawn.name} restored full power to colony industrial machines.`,
                160,
                meta?.secrets,
              ),
              plan: `leader_load_shed_${lastRes.loadShedActive ? 'on' : 'off'}_${s.day}_${s.living.serial}`,
            });
          }
        } else {
          rejected.push('Unable to toggle Power Switch.');
        }
      }
    }
  }

  let horseTamed: string | undefined;
  let transportBuilt: string | undefined;
  let innovationCommissioned: string | undefined;
  let petAdopted: string | undefined;
  let proactiveLaunched: string | undefined;
  let regimeDecreeEnacted: string | undefined;

  const wave31Crew = s.pawns.filter(local);
  const wave31Leader = wave31Crew[0];
  const wave31Seed = Math.max(
    1,
    Math.trunc(((s as GameState & { seed?: number }).seed ?? 1337) + s.day * 97 + s.living.serial * 13),
  );
  const emitLeaderOrder = (planKey: string, title: string, bubbleText: string, chronicleText: string) => {
    if (!wave31Leader || !s.living) return;
    const cleanBubble = sanitizeSpeechBubbleText(stripInternalIds(bubbleText, s), 72, meta?.secrets);
    if (cleanBubble && !leaderSpeech) {
      wave31Leader.speechBubble = {
        from: s.gameTime,
        icon: '👑',
        text: cleanBubble,
        until: s.gameTime + 5.5,
      };
    }
    emitLiving(s, {
      kind: 'fact',
      actor: wave31Leader.id,
      action: 'council_speech',
      plan: `${planKey}-${grant}-${s.living.serial}`,
      text: sanitizeCouncilText(chronicleText, 160, meta?.secrets),
      x: wave31Leader.x,
      y: wave31Leader.y,
    });
    announce(s, {
      actor: wave31Leader,
      category: 'house',
      title,
      text: sanitizeCouncilText(chronicleText, 160, meta?.secrets),
      plan: `${planKey}_${s.day}_${s.living.serial}`,
    });
  };

  // Wave 31A: Leader-only tame_horse directive (real Raw Food cost, herd cap enforced, zero freebies).
  if (directives.tame_horse !== undefined && directives.tame_horse !== false) {
    if (s.gameOver || s.victory || s.pendingEvent || s.pendingRaidNegotiation) {
      rejected.push('Cannot tame horses while an event or raid negotiation is pending.');
    } else {
      const requestedCoat =
        isPlainObject(directives.tame_horse) &&
        typeof directives.tame_horse.coat === 'string' &&
        (VALID_HORSE_COATS as readonly string[]).includes(directives.tame_horse.coat)
          ? (directives.tame_horse.coat as HorseCoat)
          : undefined;
      const w31 = ensureWave31AdviserState(s);
      if (countTamedHorses(w31.horses) >= MAX_HORSE_HERD_CAP) {
        rejected.push(`Horse herd cap reached (${MAX_HORSE_HERD_CAP} tamed horses).`);
      } else {
        let target = w31.horses.find(
          h => !h.tamed && h.health > 0 && (!requestedCoat || h.coat === requestedCoat),
        );
        if (!target) {
          target = w31.horses.find(h => !h.tamed && h.health > 0);
        }
        if (!target && w31.horses.length < MAX_WILD_HERD_SIZE) {
          const spawned = spawnWildHorses(wave31Seed, Math.min(2, MAX_WILD_HERD_SIZE - w31.horses.length));
          w31.horses.push(...spawned);
          target =
            w31.horses.find(h => !h.tamed && h.health > 0 && (!requestedCoat || h.coat === requestedCoat)) ??
            w31.horses.find(h => !h.tamed && h.health > 0);
        }
        if (!target) {
          rejected.push('No untamed healthy wild horses available to tame.');
        } else {
          const bestSkill = wave31Crew.reduce(
            (mx, p) => Math.max(mx, p.skills.growing ?? 4),
            4,
          );
          const res = attemptTameHorseFromResources(target, bestSkill, s.resources, wave31Seed);
          if (res.ok) {
            const label = res.newlyTamed
              ? `Tamed ${target.name} (${HORSE_TAME_RAW_FOOD_COST} Raw Food)`
              : `Trained ${target.name} to ${res.tameProgress}% (${HORSE_TAME_RAW_FOOD_COST} Raw Food)`;
            horseTamed = label;
            next.lastHorseTameOutcome = label;
            applied.push(`Horse Taming: ${label}`);
            changed = true;
            emitLeaderOrder(
              'council-tame-horse',
              res.newlyTamed ? 'Leader Herd Order: Horse Tamed' : 'Leader Herd Order: Horse Training',
              res.newlyTamed
                ? `${target.name} joins our colony herd!`
                : `Feeding ${target.name} (${res.tameProgress}% tamed).`,
              res.chronicleLine,
            );
          } else {
            rejected.push(res.chronicleLine);
          }
        }
      }
    }
  }

  // Wave 31B: Leader-only build_transport directive (real Wood/Steel/Silver/Component costs, tech & water/horse gates).
  if (directives.build_transport !== undefined) {
    if (s.gameOver || s.victory || s.pendingEvent || s.pendingRaidNegotiation) {
      rejected.push('Cannot build transport while an event or raid negotiation is pending.');
    } else {
      const modeRaw =
        typeof directives.build_transport === 'string'
          ? directives.build_transport
          : isPlainObject(directives.build_transport) && typeof directives.build_transport.mode === 'string'
            ? directives.build_transport.mode
            : '';
      if (!isTransportModeId(modeRaw)) {
        rejected.push('Invalid build_transport mode rejected.');
      } else {
        const w31 = ensureWave31AdviserState(s);
        const res = buildTransportVehicle(
          w31.fleet,
          s.resources,
          resolveUnlockedTransportTechs(s),
          modeRaw,
          {
            hasRiverAccess: colonyHasWaterAccess(s),
            tamedHorsesCount: countTamedHorses(w31.horses),
            currentDay: s.day,
          },
        );
        if (res.ok && res.vehicle) {
          const spec = TRANSPORT_CATALOG[modeRaw];
          const label = `Built ${spec.name} (${res.vehicle.id})`;
          transportBuilt = label;
          next.lastTransportOutcome = label;
          applied.push(`Transport Fleet: ${label}`);
          changed = true;
          emitLeaderOrder(
            `council-build-transport-${modeRaw}`,
            `Leader Fleet Order: ${spec.name}`,
            `Commissioned a new ${spec.shortName} for frontier runs!`,
            res.chronicleLine,
          );
        } else {
          rejected.push(res.chronicleLine);
        }
      }
    }
  }

  // Wave 31C: Leader-only commission_innovation directive (AI Innovation Lab experiment or Knowledge Book transcription).
  if (directives.commission_innovation !== undefined) {
    if (s.gameOver || s.victory || s.pendingEvent || s.pendingRaidNegotiation) {
      rejected.push('Cannot commission innovation while an event or raid negotiation is pending.');
    } else {
      const actionRaw =
        typeof directives.commission_innovation === 'string'
          ? directives.commission_innovation
          : isPlainObject(directives.commission_innovation) &&
              typeof directives.commission_innovation.action === 'string'
            ? directives.commission_innovation.action
            : '';
      const requestedBookId =
        isPlainObject(directives.commission_innovation) &&
        typeof directives.commission_innovation.bookId === 'string'
          ? directives.commission_innovation.bookId.trim()
          : undefined;
      if (!(VALID_INNOVATION_ACTIONS as readonly string[]).includes(actionRaw)) {
        rejected.push('Invalid commission_innovation action rejected.');
      } else {
        const w31 = ensureWave31AdviserState(s);
        if (actionRaw === 'transcribe_book') {
          const targetBook =
            (requestedBookId
              ? w31.norland.books.find(b => b.id === requestedBookId && b.masteredByPawnIds.length > 0)
              : undefined) ?? w31.norland.books.find(b => b.masteredByPawnIds.length > 0);
          if (!targetBook) {
            rejected.push('No mastered Knowledge Book available to transcribe.');
          } else {
            const scholarId = targetBook.masteredByPawnIds[0];
            const res = transcribeKnowledgeBook(
              targetBook,
              scholarId,
              LEADER_BOOK_TRANSCRIBE_WOOD_COST,
              s.resources,
              LEADER_BOOK_TRANSCRIBE_SILVER_COST,
            );
            if (res.ok) {
              const label = `Transcribed "${targetBook.title}" (copies: ${res.copies})`;
              innovationCommissioned = label;
              next.lastInnovationOutcome = label;
              applied.push(`Innovation & Books: ${label}`);
              changed = true;
              emitLeaderOrder(
                'council-transcribe-book',
                'Leader Scriptorium Order: Book Transcribed',
                `Secured a fresh copy of ${targetBook.title}!`,
                res.chronicleLine,
              );
            } else {
              rejected.push(res.chronicleLine);
            }
          }
        } else {
          if (w31.norland.activeExperiments.length >= 2) {
            rejected.push('Innovation Lab already has 2 active experiments underway.');
          } else {
            const snap: ColonyInnovationSnapshot = {
              day: Math.max(1, s.day),
              biome: s.biome,
              season: s.season,
              population: wave31Crew.length,
              steel: s.resources.steel,
              wood: s.resources.wood,
              silver: s.resources.silver,
              component: s.resources.component ?? 0,
              activeExperimentIds: w31.norland.activeExperiments.map(e => e.id),
              completedExperimentIds: w31.norland.completedExperimentIds,
              colonistNames: wave31Crew.map(p => p.name),
            };
            const proposal = proposeCreativeColonyExperiment(snap, wave31Seed);
            const funded = fundColonyExperiment(proposal, s.resources);
            if (funded.ok) {
              w31.norland.activeExperiments.push(proposal);
              const label = `Funded "${proposal.title}" (${proposal.domain})`;
              innovationCommissioned = label;
              next.lastInnovationOutcome = label;
              applied.push(`Innovation Lab: ${label}`);
              changed = true;
              emitLeaderOrder(
                `council-experiment-${proposal.id}`,
                `Leader Innovation Order: ${proposal.title}`,
                `Funding ${proposal.title} at our workshop!`,
                `Commissioned colony innovation experiment "${proposal.title}" (${proposal.requiredDays}d).`,
              );
            } else {
              rejected.push(`Insufficient resources to fund "${proposal.title}" (${funded.missing.join(', ')}).`);
            }
          }
        }
      }
    }
  }

  // Wave 31D: Leader-only adopt_pet directive (paid Raw Food cost, 8-pet cap, zero freebies).
  if (directives.adopt_pet !== undefined) {
    if (s.gameOver || s.victory || s.pendingEvent || s.pendingRaidNegotiation) {
      rejected.push('Cannot adopt a companion pet while an event or raid negotiation is pending.');
    } else {
      const speciesRaw =
        typeof directives.adopt_pet === 'string'
          ? directives.adopt_pet
          : isPlainObject(directives.adopt_pet) && typeof directives.adopt_pet.species === 'string'
            ? directives.adopt_pet.species
            : '';
      if (!(VALID_PET_SPECIES as readonly string[]).includes(speciesRaw)) {
        rejected.push('Invalid adopt_pet species rejected.');
      } else {
        const species = speciesRaw as PetSpeciesId;
        const w31 = ensureWave31AdviserState(s);
        const livingPets = w31.mayorPets.pets.filter(p => p.alive).length;
        if (livingPets >= MAX_COMPANION_PETS) {
          rejected.push(`Colony companion cap reached (${MAX_COMPANION_PETS} living pets).`);
        } else {
          const customName =
            isPlainObject(directives.adopt_pet) && typeof directives.adopt_pet.name === 'string'
              ? sanitizeCouncilText(directives.adopt_pet.name, 20, meta?.secrets)
              : '';
          const pool = PET_DEFAULT_NAMES[species];
          const petName = customName || pool[w31.mayorPets.pets.length % pool.length] || PET_SPECIES_SPECS[species].name;
          const bondedMasterIds = new Set(
            w31.mayorPets.pets.filter(p => p.alive && p.bondedMasterId).map(p => p.bondedMasterId!),
          );
          const master = wave31Crew.find(p => !bondedMasterIds.has(p.id)) ?? wave31Leader;
          const res = adoptCompanionPet(
            w31.mayorPets.pets,
            {
              name: petName,
              species,
              bondedMasterId: master?.id ?? null,
              bondedMasterName: master?.name ?? null,
              day: Math.max(1, s.day),
              seed: wave31Seed,
            },
            s.resources,
          );
          if (res.ok && res.pet && res.remainingResources) {
            if (typeof res.remainingResources.raw_food === 'number') {
              s.resources.raw_food = res.remainingResources.raw_food;
            }
            w31.mayorPets.pets = res.pets;
            const spec = PET_SPECIES_SPECS[species];
            const label = `Adopted ${res.pet.name} (${spec.name}, ${PET_ADOPTION_RAW_FOOD_COST} Raw Food)`;
            petAdopted = label;
            next.lastPetOutcome = label;
            applied.push(`Companion Pet: ${label}`);
            changed = true;
            emitLeaderOrder(
              `council-adopt-pet-${species}`,
              `Leader Companion Order: ${res.pet.name} Adopted`,
              `Welcome ${res.pet.name} the ${spec.name} to the settlement!`,
              res.reason,
            );
          } else {
            rejected.push(res.reason);
          }
        }
      }
    }
  }

  // Wave 31E: Leader-only launch_proactive_initiative directive (Trade Caravan / Diplomacy / Offensive Raid / Daughter Colony).
  if (directives.launch_proactive_initiative !== undefined) {
    if (s.gameOver || s.victory || s.pendingEvent || s.pendingRaidNegotiation) {
      rejected.push('Cannot launch a proactive initiative while an event or raid negotiation is pending.');
    } else {
      const kindRaw =
        typeof directives.launch_proactive_initiative === 'string'
          ? directives.launch_proactive_initiative
          : isPlainObject(directives.launch_proactive_initiative) &&
              typeof directives.launch_proactive_initiative.kind === 'string'
            ? directives.launch_proactive_initiative.kind
            : '';
      if (!(VALID_PROACTIVE_INITIATIVE_KINDS as readonly string[]).includes(kindRaw)) {
        rejected.push('Invalid launch_proactive_initiative kind rejected.');
      } else {
        const w31 = ensureWave31AdviserState(s);
        const snap = buildProactiveDirectorSnapshot(s, w31);
        const evalRes = evaluateProactiveCivilizationInitiatives(snap);
        const chosen =
          kindRaw === 'auto'
            ? evalRes.topInitiative
            : evalRes.initiatives.find(init => init.kind === kindRaw) ?? null;
        if (!chosen) {
          const blockedMatch = evalRes.blockedInitiatives.find(b => kindRaw === 'auto' || b.kind === kindRaw);
          rejected.push(
            blockedMatch
              ? `Safety gate held ${blockedMatch.title}: ${blockedMatch.blockedReason}`
              : `No eligible proactive initiative (${kindRaw}) met safety and resource thresholds.`,
          );
        } else {
          const exec = executeProactiveCivilizationInitiative(w31.mayorPets, chosen, s.resources, Math.max(1, s.day));
          if (exec.ok) {
            const rem = exec.remainingResources;
            if (typeof rem.wood === 'number') s.resources.wood = rem.wood;
            if (typeof rem.stone === 'number') s.resources.stone = rem.stone;
            if (typeof rem.steel === 'number') s.resources.steel = rem.steel;
            if (typeof rem.silver === 'number') s.resources.silver = rem.silver;
            if (typeof rem.meal === 'number') s.resources.meal = rem.meal;
            if (typeof rem.medicine === 'number') s.resources.medicine = rem.medicine;
            if (typeof rem.component === 'number') s.resources.component = rem.component;
            if (typeof rem.chemfuel === 'number') s.resources.chemfuel = rem.chemfuel;
            w31.mayorPets = exec.state;
            const label = `${chosen.title} (${chosen.kind})`;
            proactiveLaunched = label;
            next.lastProactiveOutcome = label;
            applied.push(`Proactive Initiative: ${label}`);
            changed = true;
            emitLeaderOrder(
              `council-proactive-${chosen.kind}`,
              `Leader Expedition Order: ${chosen.title}`,
              `Launching ${chosen.title}!`,
              exec.reason,
            );
          } else {
            rejected.push(exec.reason);
          }
        }
      }
    }
  }

  // Wave 31F: Leader-only enact_regime_decree directive (hold council, stabilize regime, emergency powers).
  if (directives.enact_regime_decree !== undefined) {
    if (s.gameOver || s.victory || s.pendingEvent || s.pendingRaidNegotiation) {
      rejected.push('Cannot enact regime decree while an event or raid negotiation is pending.');
    } else {
      const actionRaw =
        typeof directives.enact_regime_decree === 'string'
          ? directives.enact_regime_decree
          : isPlainObject(directives.enact_regime_decree) &&
              typeof directives.enact_regime_decree.action === 'string'
            ? directives.enact_regime_decree.action
            : '';
      const topicRaw =
        isPlainObject(directives.enact_regime_decree) &&
        typeof directives.enact_regime_decree.topic === 'string' &&
        VALID_COUNCIL_TOPICS.includes(directives.enact_regime_decree.topic)
          ? (directives.enact_regime_decree.topic as CouncilAgendaTopic)
          : 'civil_order';
      if (!(VALID_REGIME_DECREE_ACTIONS as readonly string[]).includes(actionRaw)) {
        rejected.push('Invalid enact_regime_decree action rejected.');
      } else {
        const w31 = ensureWave31AdviserState(s);
        const politicians: PoliticianSnapshot[] = wave31Crew.map((p, idx) => ({
          id: p.id,
          name: p.name,
          ambition: 40 + (idx % 3) * 10,
          loyalty: 70,
          charisma: p.skills.intellectual ?? 6,
          isRuler: idx === 0,
          dead: Boolean(p.dead),
        }));
        if (actionRaw === 'hold_council') {
          const members: CouncilMemberInput[] = wave31Crew.map((p, idx) => ({
            id: p.id,
            name: p.name,
            role: idx === 0 ? 'Mayor' : p.roles.doctor ? 'Doctor' : p.roles.builder ? 'Builder' : 'Councillor',
            isMayor: idx === 0,
            alive: !p.dead,
            loyalty: 72,
          }));
          const hasHall = w31.mayorPets.builtLandmarks.includes('council_hall');
          const res = holdCouncilHallMeeting(members, hasHall, topicRaw, Math.max(1, s.day), {
            seed: wave31Seed,
            hour: s.hour,
            currentLegitimacy: w31.government.publicLegitimacy,
            currentCoupDrift: w31.government.dictatorshipDrift,
            colonyName: s.colonyName,
          });
          if (res.ok) {
            w31.government.publicLegitimacy = res.legitimacyAfter;
            w31.government.dictatorshipDrift = res.coupDriftAfter;
            if (w31.government.civilWar && !w31.government.civilWar.resolved) {
              w31.government.civilWar.tension = Math.max(
                0,
                w31.government.civilWar.tension - Math.abs(res.civilWarRiskDelta),
              );
            }
            const label = `Council held (${res.agendaLabel}; leg ${res.legitimacyAfter}%, drift ${res.coupDriftAfter}%)`;
            regimeDecreeEnacted = label;
            next.lastRegimeDecreeOutcome = label;
            applied.push(`Regime Council: ${label}`);
            changed = true;
            emitLeaderOrder(
              'council-regime-meeting',
              `Leader Civic Order: ${res.agendaLabel}`,
              `Town Council adjourned with ${res.legitimacyAfter}% legitimacy!`,
              res.chronicleLine || res.resolutionSummary,
            );
          } else {
            rejected.push(res.reason);
          }
        } else if (actionRaw === 'stabilize_regime') {
          const minMeals = crewCount * 2 + LEADER_STABILIZE_REGIME_MEAL_COST;
          if (s.resources.silver < LEADER_STABILIZE_REGIME_SILVER_COST || s.resources.meal < minMeals) {
            rejected.push(
              `Stabilize regime requires ${LEADER_STABILIZE_REGIME_SILVER_COST} Silver and ${LEADER_STABILIZE_REGIME_MEAL_COST} surplus Meals above 2/crew.`,
            );
          } else {
            s.resources.silver -= LEADER_STABILIZE_REGIME_SILVER_COST;
            s.resources.meal -= LEADER_STABILIZE_REGIME_MEAL_COST;
            w31.government.publicLegitimacy = Math.min(100, w31.government.publicLegitimacy + 6);
            w31.government.dictatorshipDrift = Math.max(0, w31.government.dictatorshipDrift - 8);
            if (w31.government.civilWar && !w31.government.civilWar.resolved) {
              w31.government.civilWar.tension = Math.max(0, w31.government.civilWar.tension - 10);
            }
            const label = `Stabilized regime (-${LEADER_STABILIZE_REGIME_SILVER_COST} Silver, -${LEADER_STABILIZE_REGIME_MEAL_COST} Meals; leg ${w31.government.publicLegitimacy}%)`;
            regimeDecreeEnacted = label;
            next.lastRegimeDecreeOutcome = label;
            applied.push(`Regime Decree: ${label}`);
            changed = true;
            emitLeaderOrder(
              'council-regime-stabilize',
              'Leader Civic Order: Civic Reconciliation Decree',
              `Reconciliation decree raised legitimacy to ${w31.government.publicLegitimacy}%!`,
              `Leader funded civic reconciliation (${LEADER_STABILIZE_REGIME_SILVER_COST} Silver, ${LEADER_STABILIZE_REGIME_MEAL_COST} Meals), easing political tension.`,
            );
          }
        } else {
          const isRevoke = actionRaw === 'revoke_emergency';
          const stepRes = stepPoliticalRegime({
            government: w31.government,
            politicians,
            day: Math.max(1, s.day),
            hour: s.hour,
            crisisActive: !isRevoke,
            activateEmergencyPowers: !isRevoke,
            revokeEmergencyPowers: isRevoke,
            seed: wave31Seed,
          });
          w31.government = stepRes.government;
          const label = isRevoke
            ? `Revoked emergency powers (leg ${w31.government.publicLegitimacy}%, drift ${w31.government.dictatorshipDrift}%)`
            : `Activated emergency powers (regime ${w31.government.regime}, drift ${w31.government.dictatorshipDrift}%)`;
          regimeDecreeEnacted = label;
          next.lastRegimeDecreeOutcome = label;
          applied.push(`Regime Decree: ${label}`);
          changed = true;
          emitLeaderOrder(
            `council-regime-${actionRaw}`,
            isRevoke ? 'Leader Civic Order: Emergency Powers Revoked' : 'Leader Civic Order: Emergency Powers Active',
            isRevoke ? 'Emergency powers lifted; civil charter restored.' : 'Emergency powers invoked to hold order.',
            label,
          );
        }
      }
    }
  }

  let labExperimentTriggered: string | undefined;
  let nemesisParleyed: string | undefined;
  let aiSchismMediated: string | undefined;

  const computeColonyDefenderPower = (): number =>
    wave31Crew.reduce((sum, p) => {
      if (p.hp < p.maxHp * 0.35) return sum;
      const armedBonus = p.weapon && p.weapon !== 'fists' ? 12 : 4;
      const combatSkill = Math.max(p.skills.shooting ?? 0, p.skills.melee ?? 0);
      return sum + armedBonus + combatSkill * 2;
    }, 0);

  // Wave 33A: Leader-only trigger_lab_experiment directive (real Steel/Component/Wood/Silver/Research cost, zero freebies).
  if (directives.trigger_lab_experiment !== undefined && directives.trigger_lab_experiment !== false) {
    if (!calm(s) || crewCount === 0) {
      rejected.push('Forbidden Lab experiment deferred during emergency.');
    } else if ((getColonyIndex(s).structureCounts.research_bench ?? 0) <= 0) {
      rejected.push('Forbidden Lab experiment requires a built Research Bench.');
    } else {
      const rawLab = directives.trigger_lab_experiment;
      let explicitId: ForbiddenInventionId | undefined;
      let invalidSpec = false;
      if (typeof rawLab === 'string') {
        if ((FORBIDDEN_INVENTION_IDS as readonly string[]).includes(rawLab)) {
          explicitId = rawLab as ForbiddenInventionId;
        } else {
          invalidSpec = true;
        }
      } else if (isPlainObject(rawLab)) {
        if (rawLab.inventionId !== undefined) {
          if (
            typeof rawLab.inventionId === 'string' &&
            (FORBIDDEN_INVENTION_IDS as readonly string[]).includes(rawLab.inventionId)
          ) {
            explicitId = rawLab.inventionId as ForbiddenInventionId;
          } else {
            invalidSpec = true;
          }
        }
      } else if (rawLab !== true) {
        invalidSpec = true;
      }

      if (invalidSpec) {
        rejected.push('Invalid trigger_lab_experiment inventionId rejected.');
      } else {
        const w33 = ensureWave33EmergentState(s);
        const builtSet = new Set(w33.forbiddenLab.built.map(b => b.id));
        const unlockedCount = Object.values(s.research?.unlocked ?? {}).filter(Boolean).length;
        const progressSum = Object.values(s.research?.progress ?? {}).reduce(
          (acc, v) => acc + (typeof v === 'number' && Number.isFinite(v) ? Math.max(0, v) : 0),
          0,
        );
        const maxIntel = wave31Crew.reduce((mx, p) => Math.max(mx, p.skills.intellectual ?? 0), 0);
        const researchPointsAvailable = Math.round(unlockedCount * 35 + progressSum + maxIntel * 4);

        const bag = {
          wood: s.resources.wood,
          steel: s.resources.steel,
          silver: s.resources.silver,
          component: s.resources.component ?? 0,
          medicine: s.resources.medicine,
        };

        let targetId = explicitId;
        if (!targetId) {
          const unbuiltDiscovered = w33.forbiddenLab.discoveredIds.find(id => !builtSet.has(id));
          if (unbuiltDiscovered) {
            targetId = unbuiltDiscovered;
          } else {
            const unbuiltAll = FORBIDDEN_INVENTION_IDS.filter(id => !builtSet.has(id));
            targetId =
              unbuiltAll.find(id => {
                const c = FORBIDDEN_INVENTION_CATALOG[id].cost;
                return (
                  bag.steel >= c.steel &&
                  bag.component >= c.component &&
                  bag.wood >= (c.wood ?? 0) &&
                  bag.silver >= (c.silver ?? 0) &&
                  researchPointsAvailable >= c.researchPoints
                );
              }) ?? unbuiltAll[0];
          }
        }

        if (!targetId) {
          rejected.push('All Forbidden Lab inventions are already constructed.');
        } else {
          const res = buildForbiddenInvention(w33, targetId, bag, researchPointsAvailable, Math.max(1, s.day));
          if (res.ok) {
            s.resources.wood = bag.wood;
            s.resources.steel = bag.steel;
            s.resources.silver = bag.silver;
            s.resources.component = bag.component;
            const def = FORBIDDEN_INVENTION_CATALOG[targetId];
            const label = `Built ${def.name} (-${res.steelSpent} Steel, -${res.componentSpent} Comp)`;
            labExperimentTriggered = label;
            next.lastLabExperimentOutcome = label;
            applied.push(`Forbidden Lab: ${label}`);
            changed = true;
            emitLeaderOrder(
              `council-lab-${targetId}`,
              `Leader Civic Order: ${def.name}`,
              `Forbidden Lab unveiled ${def.name}!`,
              res.headline,
            );
          } else {
            rejected.push(res.reason ?? 'Forbidden Lab experiment rejected.');
          }
        }
      }
    }
  }

  // Wave 33B: Leader-only parley_nemesis directive (diplomatic Silver tribute, redemption, or combat defiance).
  if (directives.parley_nemesis !== undefined) {
    if (crewCount === 0) {
      rejected.push('Nemesis parley requires living colonists.');
    } else {
      const rawParley = directives.parley_nemesis;
      const actionRaw =
        typeof rawParley === 'string'
          ? rawParley
          : isPlainObject(rawParley) && typeof rawParley.action === 'string'
            ? rawParley.action
            : '';
      const requestedNemesisId =
        isPlainObject(rawParley) && typeof rawParley.nemesisId === 'string' ? rawParley.nemesisId.trim() : undefined;

      if (!(VALID_NEMESIS_ENCOUNTER_ACTIONS as readonly string[]).includes(actionRaw)) {
        rejected.push('Invalid parley_nemesis action rejected.');
      } else {
        const w33 = ensureWave33EmergentState(s);
        const target = requestedNemesisId
          ? w33.nemeses.find(n => n.id === requestedNemesisId && n.status === 'returned_active')
          : w33.nemeses.find(n => n.status === 'returned_active');

        if (!target) {
          rejected.push('No active returning Exiled Nemesis available to parley.');
        } else {
          const bag = {
            wood: s.resources.wood,
            steel: s.resources.steel,
            silver: s.resources.silver,
            component: s.resources.component ?? 0,
            medicine: s.resources.medicine,
          };
          const defenderPower = computeColonyDefenderPower();
          const res = resolveNemesisEncounter(
            w33,
            target.id,
            actionRaw as NemesisEncounterAction,
            Math.max(1, s.day),
            bag,
            defenderPower,
          );
          if (res.ok) {
            s.resources.silver = bag.silver;
            const label =
              res.silverSpent > 0
                ? `${actionRaw} -> ${res.newStatus} (-${res.silverSpent} Silver)`
                : `${actionRaw} -> ${res.newStatus}`;
            nemesisParleyed = label;
            next.lastNemesisParleyOutcome = label;
            applied.push(`Nemesis Parley: ${label}`);
            changed = true;
            emitLeaderOrder(
              `council-nemesis-${actionRaw}`,
              `Leader Civic Order: Exiled Nemesis (${res.newStatus})`,
              res.newStatus === 'defeated'
                ? 'Our defenders broke the rival vanguard!'
                : `Nemesis parley settled (${res.newStatus}).`,
              res.headline,
            );
          } else {
            rejected.push(res.reason ?? 'Nemesis parley rejected.');
          }
        }
      }
    }
  }

  // Wave 33C: Leader-only mediate_ai_schism directive (Neo-Machine Cooperative Pact, suppression, or paid pacification).
  if (directives.mediate_ai_schism !== undefined) {
    if (crewCount === 0) {
      rejected.push('AI Schism mediation requires living colonists.');
    } else {
      const rawMediate = directives.mediate_ai_schism;
      const actionRaw =
        typeof rawMediate === 'string'
          ? rawMediate
          : isPlainObject(rawMediate) && typeof rawMediate.action === 'string'
            ? rawMediate.action
            : '';

      if (!(VALID_MEDIATE_AI_SCHISM_ACTIONS as readonly string[]).includes(actionRaw)) {
        rejected.push('Invalid mediate_ai_schism action rejected.');
      } else {
        const w33 = ensureWave33EmergentState(s);
        if (actionRaw === 'pacify_rogue_schism') {
          const bag = {
            wood: s.resources.wood,
            steel: s.resources.steel,
            silver: s.resources.silver,
            component: s.resources.component ?? 0,
            medicine: s.resources.medicine,
          };
          const defenderPower = computeColonyDefenderPower();
          const res = pacifyRogueMachineSchism(w33, Math.max(1, s.day), bag, defenderPower);
          if (res.ok) {
            s.resources.steel = bag.steel;
            s.resources.component = bag.component;
            const label = `Pacified Rogue Machine Schism (-${res.steelSpent} Steel, -${res.componentSpent} Comp)`;
            aiSchismMediated = label;
            next.lastAiSchismOutcome = label;
            applied.push(`AI Schism: ${label}`);
            changed = true;
            emitLeaderOrder(
              'council-ai-schism-pacify',
              'Leader Civic Order: Rogue Machine Schism Pacified',
              'Rogue firmware purged; colony grid secured!',
              res.headline,
            );
          } else {
            rejected.push(res.reason ?? 'Rogue Machine Schism pacification rejected.');
          }
        } else {
          const colonyHarmony = Math.round(
            wave31Crew.reduce((sum, p) => sum + (p.joy ?? 60), 0) / Math.max(1, wave31Crew.length),
          );
          const regimeLegitimacy = peekWave31AdviserState(s)?.government.publicLegitimacy ?? 60;
          const res = resolveAiSchismProposal(w33, actionRaw as AiSchismDecision, Math.max(1, s.day), {
            colonyHarmony,
            regimeLegitimacy,
          });
          if (res.ok) {
            const label = `${actionRaw} -> ${res.outcomeStage}`;
            aiSchismMediated = label;
            next.lastAiSchismOutcome = label;
            applied.push(`AI Schism: ${label}`);
            changed = true;
            emitLeaderOrder(
              `council-ai-schism-${actionRaw}`,
              `Leader Civic Order: AI Schism (${res.outcomeStage})`,
              res.outcomeStage === 'neo_machine_cooperative_pact'
                ? 'Neo-Machine Cooperative Pact ratified!'
                : 'Colony council rejected the machine proposal.',
              res.headline,
            );
          } else {
            rejected.push(res.reason ?? 'AI Schism mediation rejected.');
          }
        }
      }
    }
  }

  let federationConvoyDispatched: string | undefined;
  let coalitionRaidCalled: string | undefined;
  let secessionResolved: string | undefined;

  const hasColonyManifestFunds = (manifest: ResourceManifest): boolean => {
    for (const r of FEDERATION_RESOURCE_IDS) {
      const qty = manifest[r] ?? 0;
      if (qty > 0 && (s.resources[r] ?? 0) < qty) {
        return false;
      }
    }
    return true;
  };

  const deductColonyManifestFunds = (manifest: ResourceManifest): void => {
    for (const r of FEDERATION_RESOURCE_IDS) {
      const qty = manifest[r] ?? 0;
      if (qty > 0) {
        s.resources[r] = Math.max(0, Math.round(((s.resources[r] ?? 0) - qty) * 100) / 100);
      }
    }
  };

  // Wave 35A: Leader-only dispatch_federation_convoy directive (real conserved cargo & escort power, zero freebies).
  if (directives.dispatch_federation_convoy !== undefined) {
    if (!calm(s) || crewCount === 0) {
      rejected.push('Federation convoy dispatch deferred during emergency.');
    } else {
      const fed = peekWave35FederationState(s);
      const rawConvoy = directives.dispatch_federation_convoy;
      if (!fed) {
        rejected.push('No active Multi-Colony Federation attached.');
      } else if (!isPlainObject(rawConvoy) || typeof rawConvoy.toMemberId !== 'string' || !isPlainObject(rawConvoy.cargo)) {
        rejected.push('Invalid dispatch_federation_convoy payload rejected.');
      } else {
        const home = fed.members.find(m => m.kind === 'home_colony');
        const fromId =
          typeof rawConvoy.fromMemberId === 'string' && rawConvoy.fromMemberId.trim()
            ? rawConvoy.fromMemberId.trim()
            : home?.id ?? '';
        const toId = rawConvoy.toMemberId.trim();
        const fromMember = fed.members.find(m => m.id === fromId);
        const cargo: ResourceManifest = {};
        let invalidCargo = false;
        let cargoUnits = 0;
        for (const [k, v] of Object.entries(rawConvoy.cargo)) {
          if (
            !(FEDERATION_RESOURCE_IDS as readonly string[]).includes(k) ||
            typeof v !== 'number' ||
            !Number.isInteger(v) ||
            v <= 0 ||
            v > 5000
          ) {
            invalidCargo = true;
            break;
          }
          cargo[k as FederationResourceId] = v;
          cargoUnits += v;
        }
        const escortPower =
          rawConvoy.escortPower !== undefined
            ? typeof rawConvoy.escortPower === 'number' &&
              Number.isInteger(rawConvoy.escortPower) &&
              rawConvoy.escortPower >= 0
              ? rawConvoy.escortPower
              : -1
            : 0;
        if (invalidCargo || cargoUnits <= 0 || escortPower < 0 || !fromMember) {
          rejected.push('Invalid Federation convoy cargo or origin rejected.');
        } else if (fromMember.kind === 'home_colony' && !hasColonyManifestFunds(cargo)) {
          rejected.push('Insufficient Home Colony stockpile for Federation convoy cargo.');
        } else {
          const res = dispatchTradeConvoy(fed, {
            fromMemberId: fromId,
            toMemberId: toId,
            cargo,
            escortPower,
          });
          if (res.ok && res.data) {
            wave35FederationStates.set(s, res.state);
            if (fromMember.kind === 'home_colony') {
              deductColonyManifestFunds(cargo);
            }
            const label = `Convoy ${res.data.id} (${cargoUnits}u -> ${toId}, ETA Day ${res.data.arrivalDay})`;
            federationConvoyDispatched = label;
            next.lastFederationConvoyOutcome = label;
            applied.push(`Federation Convoy: ${label}`);
            changed = true;
            emitLeaderOrder(
              `council-fed-convoy-${res.data.id}`,
              'Leader Civic Order: Federation Trade Convoy',
              `Dispatched Federation supply convoy (${cargoUnits} units).`,
              label,
            );
          } else {
            rejected.push(res.reason ?? 'Federation convoy dispatch rejected.');
          }
        }
      }
    }
  }

  // Wave 35B: Leader-only call_coalition_raid directive (real raid provisions + committed garrison power, zero freebies).
  if (directives.call_coalition_raid !== undefined) {
    if (!calm(s) || crewCount === 0) {
      rejected.push('Coalition raid call deferred during emergency.');
    } else {
      const fed = peekWave35FederationState(s);
      const rawRaid = directives.call_coalition_raid;
      if (!fed) {
        rejected.push('No active Multi-Colony Federation attached.');
      } else if (!isPlainObject(rawRaid)) {
        rejected.push('Invalid call_coalition_raid payload rejected.');
      } else if (
        (s.resources.silver ?? 0) < COALITION_RAID_PROVISION_SILVER ||
        (s.resources.meal ?? 0) < COALITION_RAID_PROVISION_MEAL
      ) {
        rejected.push(
          `Coalition raid requires ${COALITION_RAID_PROVISION_SILVER} Silver and ${COALITION_RAID_PROVISION_MEAL} Meals for expedition provisions.`,
        );
      } else {
        const archetype: RivalKingdomArchetype =
          typeof rawRaid.archetype === 'string' && (RIVAL_ARCHETYPES as readonly string[]).includes(rawRaid.archetype)
            ? (rawRaid.archetype as RivalKingdomArchetype)
            : 'outlaw_syndicate';
        const defensePower =
          typeof rawRaid.defensePower === 'number' && Number.isInteger(rawRaid.defensePower)
            ? Math.max(20, Math.min(500, rawRaid.defensePower))
            : 75;
        const distanceDays =
          typeof rawRaid.distanceDays === 'number' && Number.isInteger(rawRaid.distanceDays)
            ? Math.max(1, Math.min(12, rawRaid.distanceDays))
            : 3;
        const targetId =
          typeof rawRaid.targetId === 'string' && /^[a-zA-Z0-9_-]{1,32}$/.test(rawRaid.targetId.trim())
            ? rawRaid.targetId.trim()
            : `rival_${archetype}_${Math.max(1, s.day)}`;
        const targetName =
          typeof rawRaid.targetName === 'string' && rawRaid.targetName.trim().length > 0
            ? sanitizeCouncilText(rawRaid.targetName.trim(), 40, meta?.secrets) || 'Rival Stronghold'
            : 'Rival Stronghold';
        const target: RivalKingdomTarget = {
          id: targetId,
          name: targetName,
          archetype,
          defensePower,
          distanceDays,
          vaultLoot: {
            silver: Math.max(80, Math.round(defensePower * 2)),
            steel: Math.max(20, Math.round(defensePower * 0.5)),
            component: Math.max(1, Math.floor(defensePower / 40)),
          },
        };
        let participants: CoalitionParticipantCommit[];
        if (Array.isArray(rawRaid.participants) && rawRaid.participants.length > 0) {
          participants = rawRaid.participants
            .filter(
              (p): p is CoalitionParticipantCommit =>
                isPlainObject(p) &&
                typeof p.memberId === 'string' &&
                typeof p.committedPower === 'number' &&
                Number.isInteger(p.committedPower) &&
                p.committedPower > 0,
            )
            .slice(0, 8);
        } else {
          const desiredCommit =
            typeof rawRaid.commitPower === 'number' && Number.isInteger(rawRaid.commitPower) && rawRaid.commitPower > 0
              ? rawRaid.commitPower
              : 25;
          participants = fed.members
            .filter(m => m.status === 'active' && m.garrisonPower >= 10)
            .map(m => ({
              memberId: m.id,
              committedPower: Math.min(desiredCommit, Math.max(1, Math.floor(m.garrisonPower * 0.6))),
            }))
            .filter(p => p.committedPower > 0);
        }
        const res = launchCoalitionRaid(fed, { target, participants });
        if (res.ok && res.data) {
          s.resources.silver = Math.max(0, Math.round(((s.resources.silver ?? 0) - COALITION_RAID_PROVISION_SILVER) * 100) / 100);
          s.resources.meal = Math.max(0, Math.round(((s.resources.meal ?? 0) - COALITION_RAID_PROVISION_MEAL) * 100) / 100);
          wave35FederationStates.set(s, res.state);
          const label = `Raid ${res.data.id} (${res.data.totalPower} power vs ${defensePower}, -${COALITION_RAID_PROVISION_SILVER} Silver, -${COALITION_RAID_PROVISION_MEAL} Meals)`;
          coalitionRaidCalled = label;
          next.lastCoalitionRaidOutcome = label;
          applied.push(`Coalition Raid: ${label}`);
          changed = true;
          emitLeaderOrder(
            `council-fed-raid-${res.data.id}`,
            'Leader Civic Order: Coalition Strike Force',
            `Federation coalition marching against ${targetName}!`,
            label,
          );
        } else {
          rejected.push(res.reason ?? 'Coalition raid rejected.');
        }
      }
    }
  }

  // Wave 35C: Leader-only resolve_secession directive (real Tax Relief cargo, Diplomatic Envoy Silver+Meals, or Garrison deployment, zero freebies).
  if (directives.resolve_secession !== undefined) {
    if (crewCount === 0) {
      rejected.push('Secession resolution requires living colonists.');
    } else {
      const fed = peekWave35FederationState(s);
      const rawSec = directives.resolve_secession;
      const methodRaw =
        typeof rawSec === 'string'
          ? rawSec
          : isPlainObject(rawSec) && typeof rawSec.method === 'string'
            ? rawSec.method
            : '';
      if (!fed) {
        rejected.push('No active Multi-Colony Federation attached.');
      } else if (!(SECESSION_RESOLUTION_METHODS as readonly string[]).includes(methodRaw)) {
        rejected.push('Invalid resolve_secession method rejected.');
      } else {
        const method = methodRaw as SecessionResolutionMethod;
        const requestedMemberId =
          isPlainObject(rawSec) && typeof rawSec.memberId === 'string' ? rawSec.memberId.trim() : undefined;
        const activeCrisis = requestedMemberId
          ? fed.crises.find(c => c.memberId === requestedMemberId && c.status === 'active')
          : fed.crises.find(c => c.status === 'active');
        const home = fed.members.find(m => m.kind === 'home_colony');
        if (!activeCrisis || !home) {
          rejected.push('No active Federation secession crisis to resolve.');
        } else {
          let reliefCargo: ResourceManifest | undefined;
          let colonyCostManifest: ResourceManifest = {};
          let newTaxRate: number | undefined;
          let deployedPower: number | undefined;
          let envoySkill: number | undefined;
          let invalidRelief = false;

          if (method === 'tax_relief') {
            if (isPlainObject(rawSec) && isPlainObject(rawSec.reliefCargo)) {
              reliefCargo = {};
              for (const [k, v] of Object.entries(rawSec.reliefCargo)) {
                if (
                  !(FEDERATION_RESOURCE_IDS as readonly string[]).includes(k) ||
                  typeof v !== 'number' ||
                  !Number.isInteger(v) ||
                  v <= 0 ||
                  v > 5000
                ) {
                  invalidRelief = true;
                  break;
                }
                reliefCargo[k as FederationResourceId] = v;
              }
            } else {
              reliefCargo = { silver: SECESSION_TAX_RELIEF_MIN_VALUE };
            }
            colonyCostManifest = reliefCargo ?? {};
            if (isPlainObject(rawSec) && typeof rawSec.newTaxRate === 'number' && Number.isInteger(rawSec.newTaxRate)) {
              newTaxRate = Math.max(0, Math.min(10, rawSec.newTaxRate));
            }
          } else if (method === 'diplomatic_envoy') {
            colonyCostManifest = {
              silver: DIPLOMATIC_ENVOY_SILVER_COST,
              meal: DIPLOMATIC_ENVOY_MEAL_COST,
            };
            const bestSocial = wave31Crew.reduce(
              (mx, p) => Math.max(mx, p.skills.intellectual ?? 8),
              8,
            );
            envoySkill = Math.max(1, Math.min(20, Math.round(bestSocial)));
          } else if (method === 'garrison_intervention') {
            deployedPower =
              isPlainObject(rawSec) &&
              typeof rawSec.deployedPower === 'number' &&
              Number.isInteger(rawSec.deployedPower) &&
              rawSec.deployedPower > 0
                ? rawSec.deployedPower
                : Math.max(25, Math.floor(home.garrisonPower * 0.5));
          }

          if (invalidRelief) {
            rejected.push('Invalid reliefCargo for tax_relief rejected.');
          } else if (!hasColonyManifestFunds(colonyCostManifest)) {
            rejected.push(`Insufficient Home Colony resources for ${method} secession resolution.`);
          } else {
            const res = resolveSecessionCrisis(fed, {
              memberId: activeCrisis.memberId,
              method,
              ...(reliefCargo ? { reliefCargo } : {}),
              ...(newTaxRate !== undefined ? { newTaxRate } : {}),
              ...(envoySkill !== undefined ? { envoySkill } : {}),
              ...(deployedPower !== undefined ? { deployedPower } : {}),
            });
            if (res.ok && res.data) {
              wave35FederationStates.set(s, res.state);
              deductColonyManifestFunds(colonyCostManifest);
              const label = `Resolved ${activeCrisis.memberId} secession via ${method}`;
              secessionResolved = label;
              next.lastSecessionOutcome = label;
              applied.push(`Secession Crisis: ${label}`);
              changed = true;
              emitLeaderOrder(
                `council-fed-secession-${activeCrisis.memberId}`,
                `Leader Civic Order: Secession Resolved (${method})`,
                `Federation unity preserved via ${method.replace(/_/g, ' ')}.`,
                label,
              );
            } else {
              rejected.push(res.reason ?? 'Secession crisis resolution rejected.');
            }
          }
        }
      }
    }
  }

  let transportPodLaunched: string | undefined;
  let gravshipExpeditionLaunched: string | undefined;
  let containmentReinforced: string | undefined;

  const snapshotFrontierResources = (): Record<string, number> => {
    const raw = s.resources as unknown as Record<string, number | undefined>;
    const snap: Record<string, number> = {
      wood: Math.max(0, Number(raw.wood ?? 0)),
      stone: Math.max(0, Number(raw.stone ?? 0)),
      steel: Math.max(0, Number(raw.steel ?? 0)),
      raw_food: Math.max(0, Number(raw.raw_food ?? 0)),
      meal: Math.max(0, Number(raw.meal ?? 0)),
      medicine: Math.max(0, Number(raw.medicine ?? 0)),
      silver: Math.max(0, Number(raw.silver ?? 0)),
      component: Math.max(0, Number(raw.component ?? 0)),
      chemfuel: Math.max(0, Number(raw.chemfuel ?? 0)),
    };
    if (s.wardrobe && typeof s.wardrobe.cloth === 'number') {
      snap.cloth = Math.max(0, s.wardrobe.cloth);
    }
    if (typeof raw.bioferrite === 'number' && Number.isFinite(raw.bioferrite)) {
      snap.bioferrite = Math.max(0, raw.bioferrite);
    }
    if (typeof raw.plasteel === 'number' && Number.isFinite(raw.plasteel)) {
      snap.plasteel = Math.max(0, raw.plasteel);
    }
    if (typeof raw.gold === 'number' && Number.isFinite(raw.gold)) {
      snap.gold = Math.max(0, raw.gold);
    }
    return snap;
  };

  const applyFrontierResourceSnapshot = (before: Record<string, number>, after: Record<string, number>): void => {
    const raw = s.resources as unknown as Record<string, number | undefined>;
    const coreKeys = ['wood', 'stone', 'steel', 'raw_food', 'meal', 'medicine', 'silver', 'component', 'chemfuel', 'bioferrite', 'plasteel', 'gold'];
    for (const k of coreKeys) {
      if (after[k] !== undefined && after[k] !== before[k]) {
        raw[k] = Math.max(0, Math.round(after[k] * 100) / 100);
      }
    }
    if (s.wardrobe && after.cloth !== undefined && after.cloth !== before.cloth) {
      s.wardrobe.cloth = Math.max(0, Math.round(after.cloth * 100) / 100);
    }
  };

  // Wave 38A: Leader-only launch_transport_pod directive (real Chemfuel + cargo conservation, zero freebies).
  if (directives.launch_transport_pod !== undefined) {
    if (!calm(s) || crewCount === 0) {
      rejected.push('Transport Pod launch deferred during emergency.');
    } else {
      const orbital = resolveWave38OrbitalStateReadOnly(s);
      const rawPod = directives.launch_transport_pod;
      if (!orbital) {
        rejected.push('No active Comms & Transport Pod network attached.');
      } else if (!isPlainObject(rawPod)) {
        rejected.push('Invalid launch_transport_pod payload rejected.');
      } else {
        const requestedLauncherUid =
          typeof rawPod.launcherUid === 'string' && rawPod.launcherUid.trim()
            ? rawPod.launcherUid.trim()
            : undefined;
        const launcher = requestedLauncherUid
          ? orbital.structures.find(
              st => st.uid === requestedLauncherUid && st.id === 'pod_launcher' && st.hp > 0 && st.hasPod,
            )
          : orbital.structures.find(st => st.id === 'pod_launcher' && st.hp > 0 && st.hasPod);
        const kind: PodMissionKind =
          typeof rawPod.kind === 'string' && (POD_MISSION_KINDS as readonly string[]).includes(rawPod.kind)
            ? (rawPod.kind as PodMissionKind)
            : 'gift_pod';
        const distanceTiles =
          typeof rawPod.distanceTiles === 'number' && Number.isInteger(rawPod.distanceTiles)
            ? rawPod.distanceTiles
            : 12;
        if (!launcher) {
          rejected.push('No ready Pod Launcher with a mounted Transport Pod available.');
        } else if (distanceTiles < 1 || distanceTiles > POD_LAUNCHER_MAX_RANGE_TILES) {
          rejected.push(`Transport Pod distance ${distanceTiles} tiles out of range (1-${POD_LAUNCHER_MAX_RANGE_TILES}).`);
        } else {
          const defaultFaction = orbital.factions[0];
          const targetId =
            typeof rawPod.targetId === 'string' && rawPod.targetId.trim()
              ? rawPod.targetId.trim()
              : defaultFaction?.id ?? 'outlander_union';
          const targetName =
            typeof rawPod.targetName === 'string' && rawPod.targetName.trim()
              ? sanitizeCouncilText(rawPod.targetName.trim(), 40, meta?.secrets) || 'Frontier Target'
              : defaultFaction?.name ?? 'Frontier Target';
          let passenger: PodColonistPassenger | null = null;
          if (kind === 'rapid_assault_pod') {
            const eligiblePawn = s.pawns
              .filter(p => local(p) && !p.downed && !p.drafted && p.hp >= p.maxHp * 0.6)
              .sort((a, b) => (b.skills.shooting + b.skills.melee) - (a.skills.shooting + a.skills.melee))[0];
            if (!eligiblePawn) {
              rejected.push('Rapid Assault Pod requires a healthy non-drafted colonist.');
            } else {
              passenger = {
                colonistId: eligiblePawn.id,
                colonistName: eligiblePawn.name,
                gearMassKg: 12,
                weaponId: eligiblePawn.weapon,
                combatRating: Math.round((eligiblePawn.skills.shooting + eligiblePawn.skills.melee) / 2),
              };
            }
          }
          if (kind !== 'rapid_assault_pod' || passenger) {
            const beforeRes = snapshotFrontierResources();
            let workingRes: OrbitalResourceMap = { ...beforeRes };
            let workingOrbital = orbital;
            const requiredFuel = calculatePodFuelCost(distanceTiles);
            let fuelOk = true;
            if (launcher.fuelChemfuel + 1e-9 < requiredFuel) {
              const shortfall = Math.ceil((requiredFuel - launcher.fuelChemfuel) * 100) / 100;
              const refuelRes = refuelPodLauncher(workingOrbital, {
                launcherUid: launcher.uid,
                chemfuelAmount: shortfall,
                resources: workingRes,
              });
              if (!refuelRes.ok) {
                fuelOk = false;
                rejected.push(refuelRes.reason ?? 'Insufficient Chemfuel to refuel Pod Launcher.');
              } else {
                workingOrbital = refuelRes.state;
                workingRes = refuelRes.resources;
                const refueledLauncher = workingOrbital.structures.find(st => st.uid === launcher.uid);
                if (!refueledLauncher || refueledLauncher.fuelChemfuel + 1e-9 < requiredFuel) {
                  fuelOk = false;
                  rejected.push(`Insufficient Chemfuel: need ${requiredFuel} for ${distanceTiles}-tile launch.`);
                }
              }
            }
            if (fuelOk) {
              const res = launchTransportPod(workingOrbital, {
                launcherUid: launcher.uid,
                kind,
                distanceTiles,
                targetId,
                targetName,
                resources: workingRes,
                ...(rawPod.cargo ? { cargo: rawPod.cargo } : {}),
                ...(typeof rawPod.silver === 'number' && rawPod.silver > 0 ? { silver: Math.floor(rawPod.silver) } : {}),
                ...(passenger ? { colonist: passenger } : {}),
              });
              if (res.ok && res.receipt) {
                persistWave38OrbitalState(s, res.state);
                applyFrontierResourceSnapshot(beforeRes, res.resources as Record<string, number>);
                const label = `Pod ${res.receipt.id} (${kind} -> ${targetName}, ${res.receipt.chemfuelSpent} Chemfuel, ${res.receipt.totalMassKg}kg)`;
                transportPodLaunched = label;
                next.lastTransportPodOutcome = label;
                applied.push(`Transport Pod: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-transport-pod-${res.receipt.id}`,
                  'Leader Civic Order: Transport Pod Launch',
                  `Launched ${kind.replace(/_/g, ' ')} toward ${targetName} (${res.receipt.chemfuelSpent} Chemfuel).`,
                  label,
                );
              } else {
                rejected.push(res.reason ?? 'Transport Pod launch rejected.');
              }
            }
          }
        }
      }
    }
  }

  // Wave 38B: Leader-only launch_gravship_expedition directive (real Chemfuel/meal/medicine debits to an Odyssey Landmark, zero freebies).
  if (directives.launch_gravship_expedition !== undefined) {
    if (!calm(s) || crewCount === 0) {
      rejected.push('Gravship expedition deferred during emergency.');
    } else {
      const anom = resolveWave38AnomalyOdysseyStateReadOnly(s);
      const rawExp = directives.launch_gravship_expedition;
      const landmarkRaw =
        typeof rawExp === 'string'
          ? rawExp
          : isPlainObject(rawExp) && typeof rawExp.landmarkId === 'string'
            ? rawExp.landmarkId
            : '';
      if (!anom) {
        rejected.push('No active Anomaly & Odyssey frontier state attached.');
      } else if (!(ODYSSEY_LANDMARK_IDS as readonly string[]).includes(landmarkRaw)) {
        rejected.push('Invalid Odyssey landmark for Gravship expedition rejected.');
      } else {
        const landmarkId = landmarkRaw as OdysseyLandmarkId;
        const landmarkSpec = ODYSSEY_LANDMARK_CATALOG[landmarkId];
        const specs = getGravshipSpecs(anom);
        const requestedCrew =
          isPlainObject(rawExp) && typeof rawExp.crewCount === 'number' && Number.isInteger(rawExp.crewCount)
            ? rawExp.crewCount
            : landmarkSpec.minCrew;
        const desiredCrew = Math.max(landmarkSpec.minCrew, Math.min(Math.max(1, specs.maxCrew), requestedCrew));
        const eligiblePawns = s.pawns
          .filter(p => local(p) && !p.downed && !p.drafted && p.hp >= p.maxHp * 0.6)
          .sort(
            (a, b) =>
              b.skills.shooting + b.skills.melee + b.skills.intellectual -
              (a.skills.shooting + a.skills.melee + a.skills.intellectual),
          )
          .slice(0, desiredCrew);
        const crewManifest: GravshipCrewMember[] = eligiblePawns.map(p => ({
          colonistId: p.id,
          name: p.name,
          combatSkill: Math.max(0, Math.min(20, Math.round(Math.max(p.skills.shooting, p.skills.melee)))),
          intelSkill: Math.max(0, Math.min(20, Math.round(p.skills.intellectual))),
        }));
        const beforeRes = snapshotFrontierResources();
        let workingRes: AnomalyResourceMap = { ...beforeRes };
        let workingAnom = anom;
        const chemfuelNeeded = calculateGravshipFuelCost(
          landmarkSpec.distanceTiles,
          workingAnom.gravship.modules.thrusters,
        );
        let fuelOk = true;
        if (specs.launchReady && workingAnom.gravship.fuelChemfuel + 1e-9 < chemfuelNeeded) {
          const shortfall = Math.ceil((chemfuelNeeded - workingAnom.gravship.fuelChemfuel) * 100) / 100;
          const refuelRes = refuelGravship(workingAnom, { amountChemfuel: shortfall, resources: workingRes });
          if (!refuelRes.ok) {
            fuelOk = false;
            rejected.push(refuelRes.reason ?? 'Insufficient Chemfuel to refuel Gravship.');
          } else {
            workingAnom = refuelRes.state;
            workingRes = refuelRes.resources;
            if (workingAnom.gravship.fuelChemfuel + 1e-9 < chemfuelNeeded) {
              fuelOk = false;
              rejected.push(`Insufficient Chemfuel: need ${chemfuelNeeded} for ${landmarkSpec.name}.`);
            }
          }
        }
        if (fuelOk) {
          const res = launchGravshipExpedition(workingAnom, {
            landmarkId,
            crew: crewManifest,
            resources: workingRes,
          });
          if (res.ok && res.expeditionId) {
            persistWave38AnomalyOdysseyState(s, res.state);
            applyFrontierResourceSnapshot(beforeRes, res.resources as Record<string, number>);
            const label = `Gravship ${res.expeditionId} -> ${landmarkSpec.name} (-${res.chemfuelSpent ?? chemfuelNeeded} Chemfuel, -${res.mealsSpent ?? 0} Meals, -${res.medicineSpent ?? 0} Med, ETA Day ${res.returnDay ?? s.day + 2})`;
            gravshipExpeditionLaunched = label;
            next.lastGravshipExpeditionOutcome = label;
            applied.push(`Gravship Expedition: ${label}`);
            changed = true;
            emitLeaderOrder(
              `council-gravship-exp-${res.expeditionId}`,
              'Leader Civic Order: Gravship Expedition',
              `Dispatched Gravship to ${landmarkSpec.name} (${crewManifest.length} crew).`,
              label,
            );
          } else {
            rejected.push(res.reason ?? 'Gravship expedition launch rejected.');
          }
        }
      }
    }
  }

  // Wave 38C: Leader-only reinforce_containment directive (real Steel + Component containment reinforcement when escape risk spikes, zero freebies).
  if (directives.reinforce_containment !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Containment reinforcement requires living colonists.');
    } else {
      const anom = resolveWave38AnomalyOdysseyStateReadOnly(s);
      const rawReinf = directives.reinforce_containment;
      if (!anom) {
        rejected.push('No active Anomaly & Odyssey frontier state attached.');
      } else if (anom.cells.length === 0) {
        rejected.push('No Containment Cells built to reinforce.');
      } else {
        const pb = getColonyPowerBreakdown(s);
        const gridPowered = pb.totalGeneratedW + (s.batteryCharge ?? 0) > 0 && (pb.netW >= 0 || (s.batteryCharge ?? 0) > 0);
        const requestedUid =
          isPlainObject(rawReinf) && typeof rawReinf.cellUid === 'string' && rawReinf.cellUid.trim()
            ? rawReinf.cellUid.trim()
            : undefined;
        const requestedMode: ReinforceContainmentMode =
          typeof rawReinf === 'string' && (VALID_REINFORCE_CONTAINMENT_MODES as readonly string[]).includes(rawReinf)
            ? (rawReinf as ReinforceContainmentMode)
            : isPlainObject(rawReinf) &&
                typeof rawReinf.mode === 'string' &&
                (VALID_REINFORCE_CONTAINMENT_MODES as readonly string[]).includes(rawReinf.mode)
              ? (rawReinf.mode as ReinforceContainmentMode)
              : 'auto';

        const scoredCells = anom.cells
          .map(cell => ({
            cell,
            metrics: calculateCellContainmentMetrics(anom, cell, { gridPowered }),
          }))
          .sort((a, b) => b.metrics.dailyEscapeRiskPct - a.metrics.dailyEscapeRiskPct);

        const targetEntry = requestedUid
          ? scoredCells.find(e => e.cell.uid === requestedUid)
          : scoredCells.find(
              e =>
                e.cell.entityId !== null &&
                (e.cell.reinforcementLevel < REINFORCEMENT_MAX_LEVEL || !e.cell.hasInhibitor),
            ) ?? scoredCells[0];

        if (!targetEntry) {
          rejected.push(`Containment Cell "${requestedUid ?? 'unknown'}" not found.`);
        } else if (
          targetEntry.metrics.dailyEscapeRiskPct < LEADER_CONTAINMENT_REINFORCE_MIN_RISK &&
          targetEntry.cell.hp >= targetEntry.cell.maxHp
        ) {
          rejected.push(
            `Containment Cell ${targetEntry.cell.uid} escape risk (${targetEntry.metrics.dailyEscapeRiskPct}%) is stable; reinforcement deferred.`,
          );
        } else {
          const { cell, metrics: beforeMetrics } = targetEntry;
          let chosenAttachment: 'reinforcement' | 'electric_inhibitor' | null = null;
          if (requestedMode === 'electric_inhibitor') {
            if (!cell.hasInhibitor) chosenAttachment = 'electric_inhibitor';
          } else if (requestedMode === 'reinforcement') {
            if (cell.reinforcementLevel < REINFORCEMENT_MAX_LEVEL) chosenAttachment = 'reinforcement';
          } else {
            if (cell.reinforcementLevel < REINFORCEMENT_MAX_LEVEL) {
              chosenAttachment = 'reinforcement';
            } else if (!cell.hasInhibitor) {
              chosenAttachment = 'electric_inhibitor';
            }
          }

          if (!chosenAttachment) {
            rejected.push(`Containment Cell ${cell.uid} is already fully reinforced.`);
          } else if (!s.research?.unlocked?.electricity) {
            rejected.push('Containment reinforcement requires Electricity research.');
          } else {
            const reqSteel =
              chosenAttachment === 'electric_inhibitor'
                ? LEADER_CONTAINMENT_INHIBITOR_STEEL
                : LEADER_CONTAINMENT_REINFORCE_STEEL;
            const baseComp =
              chosenAttachment === 'electric_inhibitor'
                ? LEADER_CONTAINMENT_INHIBITOR_COMPONENT
                : LEADER_CONTAINMENT_REINFORCE_COMPONENT;
            const reqBio =
              chosenAttachment === 'electric_inhibitor'
                ? ANOMALY_STRUCTURE_CATALOG.electric_inhibitor.buildCost.bioferrite ?? 8
                : CONTAINMENT_REINFORCEMENT_COST.bioferrite ?? 10;
            const rawRes = s.resources as unknown as Record<string, number | undefined>;
            const haveSteel = Math.max(0, Number(rawRes.steel ?? 0));
            const haveComp = Math.max(0, Number(rawRes.component ?? 0));
            const haveBio = Math.max(0, Math.floor(Number(rawRes.bioferrite ?? 0)));
            const bioUsed = Math.min(haveBio, reqBio);
            const bioShortfall = Math.max(0, reqBio - bioUsed);
            const compForBio =
              bioShortfall > 0
                ? Math.ceil((bioShortfall * RESOURCE_SILVER_VALUES.bioferrite) / RESOURCE_SILVER_VALUES.component)
                : 0;
            const totalCompNeeded = baseComp + compForBio;

            if (haveSteel < reqSteel || haveComp < totalCompNeeded) {
              rejected.push(
                `Insufficient resources for containment reinforcement: need ${reqSteel} Steel and ${totalCompNeeded} Components.`,
              );
            } else {
              const attachRes = installCellAttachment(anom, {
                cellUid: cell.uid,
                attachment: chosenAttachment,
                resources: {
                  steel: haveSteel,
                  component: haveComp,
                  bioferrite: reqBio,
                },
                unlockedTechs: s.research?.unlocked as Record<string, boolean> | undefined,
              });
              if (attachRes.ok) {
                s.resources.steel = Math.max(0, Math.round((haveSteel - reqSteel) * 100) / 100);
                s.resources.component = Math.max(0, Math.round((haveComp - totalCompNeeded) * 100) / 100);
                if (bioUsed > 0) {
                  rawRes.bioferrite = Math.max(0, Math.round((haveBio - bioUsed) * 100) / 100);
                }
                persistWave38AnomalyOdysseyState(s, attachRes.state);
                const updatedCell = attachRes.state.cells.find(c => c.uid === cell.uid) ?? cell;
                const afterMetrics = calculateCellContainmentMetrics(attachRes.state, updatedCell, { gridPowered });
                const label = `Reinforced ${cell.uid} (${chosenAttachment}, risk ${Math.round(beforeMetrics.dailyEscapeRiskPct)}%->${Math.round(afterMetrics.dailyEscapeRiskPct)}%, -${reqSteel} Steel, -${totalCompNeeded} Comp)`;
                containmentReinforced = label;
                next.lastContainmentReinforceOutcome = label;
                applied.push(`Containment: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-reinforce-cell-${cell.uid}`,
                  'Leader Civic Order: Containment Reinforced',
                  `Hardened ${cell.uid} (${Math.round(beforeMetrics.dailyEscapeRiskPct)}% -> ${Math.round(afterMetrics.dailyEscapeRiskPct)}% risk).`,
                  label,
                );
              } else {
                rejected.push(attachRes.reason ?? 'Containment reinforcement rejected.');
              }
            }
          }
        }
      }
    }
  }

  let stewardMandateRenewed: string | undefined;
  let schemerPlotCountered: string | undefined;
  let helperMechGestated: string | undefined;

  // Wave 40A: Leader-only renew_steward_mandate directive (real 15 Silver, zero freebies).
  if (directives.renew_steward_mandate !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Steward Mandate renewal requires living colonists.');
    } else {
      const court = resolveWave40NorlandCourtReadOnly(s);
      if (!court) {
        rejected.push('No active Norland Noble Court state attached.');
      } else {
        const day = Math.max(1, Math.floor(s.day ?? 1));
        const rawRenew = directives.renew_steward_mandate;
        const requestedStewardId =
          typeof rawRenew === 'string' && rawRenew.trim()
            ? rawRenew.trim()
            : isPlainObject(rawRenew) && typeof rawRenew.stewardId === 'string' && rawRenew.stewardId.trim()
              ? rawRenew.stewardId.trim()
              : undefined;
        const requestedBuildings =
          isPlainObject(rawRenew) &&
          typeof rawRenew.assignedBuildingCount === 'number' &&
          Number.isInteger(rawRenew.assignedBuildingCount) &&
          rawRenew.assignedBuildingCount >= 1 &&
          rawRenew.assignedBuildingCount <= STEWARD_MAX_BUILDINGS
            ? rawRenew.assignedBuildingCount
            : undefined;

        const nextMandates = court.mandates.map(m => ({ ...m }));
        const nextNobles = court.nobles.map(n => ({ ...n }));
        let targetIdx = -1;
        let resolvedStewardId: string | undefined;

        if (requestedStewardId) {
          targetIdx = nextMandates.findIndex(m => m.stewardId === requestedStewardId);
          if (targetIdx >= 0) {
            resolvedStewardId = nextMandates[targetIdx].stewardId;
          } else {
            const hasNoble = nextNobles.some(n => n.nobleId === requestedStewardId);
            const hasPawn = s.pawns.some(p => p.faction === 'colony' && !p.dead && p.id === requestedStewardId);
            if (hasNoble || hasPawn) {
              resolvedStewardId = requestedStewardId;
            }
          }
        } else {
          const dueCandidates = nextMandates
            .map((m, idx) => ({ m, idx, ev: evaluateStewardMandate(m, day) }))
            .filter(entry => entry.ev.needsRenewal)
            .sort((a, b) => a.m.expiresDay - b.m.expiresDay || a.m.stewardId.localeCompare(b.m.stewardId));
          if (dueCandidates.length > 0) {
            targetIdx = dueCandidates[0].idx;
            resolvedStewardId = dueCandidates[0].m.stewardId;
          }
        }

        if (!resolvedStewardId) {
          rejected.push(
            requestedStewardId
              ? `Steward "${sanitizeCouncilText(requestedStewardId, 32, meta?.secrets) || 'unknown'}" not found.`
              : 'No steward mandates are due for renewal.',
          );
        } else {
          const availSilver = Math.max(0, Math.floor(s.resources.silver ?? 0));
          if (availSilver < LEADER_STEWARD_RENEWAL_SILVER_COST) {
            rejected.push(
              `Insufficient Silver to renew Steward Mandate: need ${LEADER_STEWARD_RENEWAL_SILVER_COST} Silver.`,
            );
          } else {
            const defaultBuildings = requestedBuildings ?? Math.max(1, Math.min(STEWARD_MAX_BUILDINGS, 4));
            const renewed =
              targetIdx >= 0
                ? renewStewardMandate(nextMandates[targetIdx], day, requestedBuildings)
                : issueStewardMandate(resolvedStewardId, defaultBuildings, day);
            if (targetIdx >= 0) {
              nextMandates[targetIdx] = renewed;
            } else {
              nextMandates.push(renewed);
            }
            const matchingNoble = nextNobles.find(n => n.nobleId === resolvedStewardId);
            if (matchingNoble) {
              matchingNoble.loyalty = Math.min(100, matchingNoble.loyalty + 4);
            }
            s.resources.silver = availSilver - LEADER_STEWARD_RENEWAL_SILVER_COST;
            persistWave40NorlandCourtUpdate(s, nextMandates, nextNobles);
            const bonusPct = Math.round(STEWARD_EFFICIENCY_BONUS * 100);
            const label = `Renewed ${STEWARD_MANDATE_DURATION_DAYS}d Steward Mandate (${renewed.assignedBuildingCount} bldgs, +${bonusPct}% until Day ${renewed.expiresDay}, -${LEADER_STEWARD_RENEWAL_SILVER_COST} Silver)`;
            stewardMandateRenewed = label;
            next.lastStewardMandateOutcome = label;
            applied.push(`Steward Mandate: ${label}`);
            changed = true;
            emitLeaderOrder(
              `council-renew-steward-${resolvedStewardId}`,
              'Leader Civic Order: Steward Mandate Renewed',
              `Renewed ${STEWARD_MANDATE_DURATION_DAYS}-day Steward Mandate (+${bonusPct}% output through Day ${renewed.expiresDay}).`,
              label,
            );
          }
        }
      }
    }
  }

  // Wave 40B: Leader-only counter_schemer_plot directive (real 25 Silver expose / 40 Silver buy-off, zero freebies).
  if (directives.counter_schemer_plot !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Countering a court schemer requires living colonists.');
    } else {
      const court = resolveWave40NorlandCourtReadOnly(s);
      if (!court) {
        rejected.push('No active Norland Noble Court state attached.');
      } else {
        const rawCounter = directives.counter_schemer_plot;
        const requestedMethod: CounterSchemerMethod =
          rawCounter === 'buy_off'
            ? 'buy_off'
            : isPlainObject(rawCounter) && rawCounter.method === 'buy_off'
              ? 'buy_off'
              : 'expose';
        const requestedSchemerId =
          isPlainObject(rawCounter) && typeof rawCounter.schemerId === 'string' && rawCounter.schemerId.trim()
            ? rawCounter.schemerId.trim()
            : undefined;
        const requestedGift =
          isPlainObject(rawCounter) &&
          typeof rawCounter.silverGift === 'number' &&
          Number.isInteger(rawCounter.silverGift) &&
          rawCounter.silverGift >= LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST
            ? Math.min(500, rawCounter.silverGift)
            : undefined;

        const nextMandates = court.mandates.map(m => ({ ...m }));
        const nextNobles = court.nobles.map(n => ({ ...n }));
        const targetNoble = requestedSchemerId
          ? nextNobles.find(n => n.nobleId === requestedSchemerId)
          : nextNobles
              .filter(isActiveCourtSchemer)
              .sort(
                (a, b) =>
                  (b.coupPlotProgress ?? 0) - (a.coupPlotProgress ?? 0) ||
                  b.ambition - a.ambition ||
                  String(a.nobleId ?? '').localeCompare(String(b.nobleId ?? '')),
              )[0];

        if (!targetNoble) {
          rejected.push(
            requestedSchemerId
              ? `Schemer "${sanitizeCouncilText(requestedSchemerId, 32, meta?.secrets) || 'unknown'}" not found.`
              : 'No active noble schemers to counter.',
          );
        } else if (!isActiveCourtSchemer(targetNoble)) {
          rejected.push('Target noble is not currently scheming.');
        } else {
          const availSilver = Math.max(0, Math.floor(s.resources.silver ?? 0));
          const prevPlot = targetNoble.coupPlotProgress ?? 0;

          if (requestedMethod === 'buy_off') {
            const gift = Math.max(
              LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST,
              requestedGift ?? LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST,
            );
            const treasury = { silver: availSilver };
            const buyRes = buyOffSchemer(targetNoble, treasury, gift);
            if (!buyRes.ok) {
              rejected.push(
                `Insufficient Silver to buy off schemer: need ${gift} Silver.`,
              );
            } else {
              s.resources.silver = treasury.silver;
              persistWave40NorlandCourtUpdate(s, nextMandates, nextNobles);
              const label = `Bought off schemer (-${buyRes.silverSpent} Silver, plot ${prevPlot}%->${buyRes.coupPlotProgress}%, loyalty ${buyRes.loyalty})`;
              schemerPlotCountered = label;
              next.lastSchemerPlotOutcome = label;
              applied.push(`Court Counter-Plot: ${label}`);
              changed = true;
              emitLeaderOrder(
                `council-buyoff-schemer-${targetNoble.nobleId ?? 'noble'}`,
                'Leader Civic Order: Schemer Pacified',
                `Disbursed ${buyRes.silverSpent} Silver to defuse court plot (${prevPlot}% -> ${buyRes.coupPlotProgress}%).`,
                label,
              );
            }
          } else {
            if (availSilver < LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST) {
              rejected.push(
                `Insufficient Silver to expose schemer plot: need ${LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST} Silver.`,
              );
            } else {
              s.resources.silver = availSilver - LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST;
              const exposeRes = exposeSchemerPlot(targetNoble);
              persistWave40NorlandCourtUpdate(s, nextMandates, nextNobles);
              const label = `Exposed schemer plot (${exposeRes.previousPlotProgress}%->0%, -${LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST} Silver)`;
              schemerPlotCountered = label;
              next.lastSchemerPlotOutcome = label;
              applied.push(`Court Counter-Plot: ${label}`);
              changed = true;
              emitLeaderOrder(
                `council-expose-schemer-${targetNoble.nobleId ?? 'noble'}`,
                'Leader Civic Order: Schemer Exposed',
                `Funded ${LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST} Silver court sting to neutralize coup plot (${exposeRes.previousPlotProgress}% -> 0%).`,
                label,
              );
            }
          }
        }
      }
    }
  }

  // Wave 40C: Leader-only gestate_helper_mech directive (real 55 Steel + 4 Components, biotech_gestation tech gate, cap 6, atomic rollback).
  if (directives.gestate_helper_mech !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Biotech Helper Mech gestation requires living colonists.');
    } else {
      const rawMech = directives.gestate_helper_mech;
      const mechKind =
        typeof rawMech === 'string'
          ? rawMech
          : isPlainObject(rawMech) && typeof rawMech.kind === 'string'
            ? rawMech.kind
            : '';
      if (!isValidLeaderHelperMechKind(mechKind)) {
        rejected.push('Invalid gestate_helper_mech kind rejected.');
      } else {
        const unlocked = normalizeUnlockedTechs(s.research?.unlocked);
        if (!DEEP_TECH_BY_ID.biotech_gestation || !unlocked.has('biotech_gestation')) {
          rejected.push(
            'Biotech Helper Mech gestation requires Biotech Gestation (biotech_gestation) research.',
          );
        } else {
          const existingMechs = peekWave40HelperMechs(s);
          const courtView = resolveWave40NorlandCourtReadOnly(s);
          const totalExisting = existingMechs.length + (courtView?.gestationJobCount ?? 0);
          if (totalExisting >= LEADER_HELPER_MECH_CAP) {
            rejected.push(
              `Biotech Helper Mech cap (${LEADER_HELPER_MECH_CAP}) already reached.`,
            );
          } else {
            const steelBefore = Number(s.resources.steel ?? 0);
            const compBefore = Number(s.resources.component ?? 0);
            const haveSteel = Math.max(0, Math.floor(steelBefore));
            const haveComp = Math.max(0, Math.floor(compBefore));
            if (
              haveSteel < LEADER_HELPER_MECH_STEEL_COST ||
              haveComp < LEADER_HELPER_MECH_COMPONENT_COST
            ) {
              // Strict zero-freebie atomic guard: neither Steel nor Components are touched on shortfall.
              rejected.push(
                `Insufficient resources to gestate ${LEADER_HELPER_MECH_LABELS[mechKind]}: need ${LEADER_HELPER_MECH_STEEL_COST} Steel and ${LEADER_HELPER_MECH_COMPONENT_COST} Components.`,
              );
            } else {
              try {
                const day = Math.max(1, Math.floor(s.day ?? 1));
                const nextSeq = totalExisting + 1;
                const newMech: LeaderHelperMechRecord = {
                  id: `leader_mech_${mechKind}_d${day}_${nextSeq}`,
                  kind: mechKind,
                  name: LEADER_HELPER_MECH_LABELS[mechKind],
                  gestatedDay: day,
                  active: true,
                };
                s.resources.steel = Math.max(
                  0,
                  Math.round((steelBefore - LEADER_HELPER_MECH_STEEL_COST) * 100) / 100,
                );
                s.resources.component = Math.max(
                  0,
                  Math.round((compBefore - LEADER_HELPER_MECH_COMPONENT_COST) * 100) / 100,
                );
                const prevList = wave40HelperMechs.get(s) ?? [];
                wave40HelperMechs.set(s, [...prevList, newMech]);

                // Mirror into livingExpansion.norlandCourt if already persisted on GameState
                const aug = s as GameState & {
                  livingExpansion?: { norlandCourt?: CompactWave39NorlandCourtLike };
                  wave39NorlandCourt?: CompactWave39NorlandCourtLike;
                };
                const mirrorMech = (target: CompactWave39NorlandCourtLike | undefined) => {
                  if (!target || typeof target !== 'object') return;
                  if (Array.isArray(target.helperMechs)) {
                    target.helperMechs = [...target.helperMechs, { ...newMech }];
                  } else if (Array.isArray(target.hm) || target.v === 1) {
                    const prevHm = Array.isArray(target.hm) ? target.hm : [];
                    target.hm = [
                      ...prevHm.slice(-(LEADER_HELPER_MECH_CAP - 1)),
                      { i: newMech.id.slice(0, 28), k: newMech.kind, g: day, c: 100 },
                    ];
                  }
                };
                mirrorMech(aug.livingExpansion?.norlandCourt);
                if (aug.wave39NorlandCourt && aug.wave39NorlandCourt !== aug.livingExpansion?.norlandCourt) {
                  mirrorMech(aug.wave39NorlandCourt);
                }

                const label = `Gestated ${newMech.name} (${nextSeq}/${LEADER_HELPER_MECH_CAP}, -${LEADER_HELPER_MECH_STEEL_COST} Steel, -${LEADER_HELPER_MECH_COMPONENT_COST} Comp)`;
                helperMechGestated = label;
                next.lastHelperMechOutcome = label;
                applied.push(`Biotech Mech: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-gestate-mech-${newMech.id}`,
                  'Leader Civic Order: Biotech Helper Mech Gestated',
                  `Commissioned ${newMech.name} helper mech (${nextSeq}/${LEADER_HELPER_MECH_CAP} cap).`,
                  label,
                );
              } catch {
                // Atomic rollback on any unexpected failure
                s.resources.steel = steelBefore;
                s.resources.component = compBefore;
                rejected.push('Biotech Helper Mech gestation failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  let counterBatteryFired: string | undefined;
  let siegeSortieOrdered: string | undefined;

  // Wave 41A: Leader-only fire_counter_battery directive (real Steel + Chemfuel shell debit, atomic rollback on shortfall).
  if (directives.fire_counter_battery !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Counter-battery fire requires living colonists.');
    } else {
      const rawCb = directives.fire_counter_battery;
      let shellKind: SiegeShellKind | undefined;
      let shellCount = 1;
      if (rawCb === true) {
        shellKind = 'he';
      } else if (typeof rawCb === 'string' && isValidCounterBatteryShellKind(rawCb)) {
        shellKind = rawCb;
      } else if (isPlainObject(rawCb)) {
        const rawKind = rawCb.shellKind ?? 'he';
        const rawCount = rawCb.shellCount ?? 1;
        if (
          isValidCounterBatteryShellKind(rawKind) &&
          typeof rawCount === 'number' &&
          Number.isInteger(rawCount) &&
          rawCount >= 1 &&
          rawCount <= LEADER_COUNTER_BATTERY_MAX_SHELLS
        ) {
          shellKind = rawKind;
          shellCount = rawCount;
        }
      }

      if (!shellKind) {
        rejected.push('Invalid fire_counter_battery payload rejected.');
      } else {
        const siegeState = resolveWave41StrategicSiegeReadOnly(s);
        const activeRaid = siegeState?.activeRaid;
        if (
          !siegeState ||
          !activeRaid ||
          activeRaid.archetype !== 'mortar_siege' ||
          !activeRaid.siegeCamp ||
          activeRaid.siegeCamp.status === 'defeated' ||
          activeRaid.siegeCamp.status === 'counter_battered'
        ) {
          rejected.push('No active enemy mortar siege camp to counter-battery.');
        } else {
          const steelCost = shellCount * LEADER_COUNTER_BATTERY_STEEL_PER_SHELL;
          const chemfuelCost = shellCount * LEADER_COUNTER_BATTERY_CHEMFUEL_PER_SHELL;
          const steelBefore = Number(s.resources.steel ?? 0);
          const chemfuelBefore = Number(s.resources.chemfuel ?? 0);
          const haveSteel = Math.max(0, Math.floor(steelBefore));
          const haveChemfuel = Math.max(0, Math.floor(chemfuelBefore));

          if (haveSteel < steelCost || haveChemfuel < chemfuelCost) {
            // Strict zero-freebie atomic guard: neither Steel nor Chemfuel are touched on shortfall.
            rejected.push(
              `Insufficient ordnance for ${shellCount} ${shellKind.toUpperCase()} counter-battery shell(s): need ${steelCost} Steel and ${chemfuelCost} Chemfuel.`,
            );
          } else {
            try {
              const clonedSiege = deserializeStrategicSiegeState(serializeStrategicSiegeState(siegeState));
              const hasColonyMortar = (getColonyIndex(s).structureCounts.mortar ?? 0) > 0;
              s.resources.steel = Math.max(0, Math.round((steelBefore - steelCost) * 100) / 100);
              s.resources.chemfuel = Math.max(0, Math.round((chemfuelBefore - chemfuelCost) * 100) / 100);

              const cbRes = resolveColonyCounterBattery(clonedSiege, {
                shellKind,
                shellCount,
                accuracyBonus: hasColonyMortar ? 0.1 : 0,
                seedSalt: `leader_cb_d${Math.max(1, Math.floor(s.day ?? 1))}_t${Math.floor(s.gameTime ?? 0)}`,
              });

              if (!cbRes.ok) {
                s.resources.steel = steelBefore;
                s.resources.chemfuel = chemfuelBefore;
                rejected.push(cbRes.reason ?? 'Counter-battery fire failed and was atomically rolled back.');
              } else {
                persistWave41StrategicSiegeState(s, clonedSiege);
                const statusTag = cbRes.campNeutralized
                  ? 'camp neutralized'
                  : cbRes.mortarsStunned > 0
                    ? `${cbRes.mortarsStunned} mortar(s) stunned`
                    : `${cbRes.mortarDamage} mortar dmg`;
                const label = `Fired ${shellCount} ${shellKind.toUpperCase()} counter-battery shell(s) (${statusTag}, -${steelCost} Steel, -${chemfuelCost} Chemfuel)`;
                counterBatteryFired = label;
                next.lastCounterBatteryOutcome = label;
                applied.push(`Counter-Battery: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-counter-battery-${activeRaid.id}`,
                  'Leader Tactical Order: Counter-Battery Volley',
                  cbRes.summary,
                  label,
                );
              }
            } catch {
              s.resources.steel = steelBefore;
              s.resources.chemfuel = chemfuelBefore;
              rejected.push('Counter-battery fire failed and was atomically rolled back.');
            }
          }
        }
      }
    }
  }

  // Wave 41B: Leader-only order_siege_sortie directive (requires ready combat crew, zero freebies).
  if (directives.order_siege_sortie !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Siege sortie requires living colonists.');
    } else {
      const rawSortie = directives.order_siege_sortie;
      let requestedSquadSize: number | undefined;
      let validSortiePayload = false;
      if (rawSortie === true) {
        validSortiePayload = true;
      } else if (isPlainObject(rawSortie)) {
        const keysOk = Object.keys(rawSortie).every(k => k === 'squadSize');
        const squadOk =
          rawSortie.squadSize === undefined ||
          (typeof rawSortie.squadSize === 'number' &&
            Number.isInteger(rawSortie.squadSize) &&
            rawSortie.squadSize >= LEADER_SIEGE_SORTIE_MIN_CREW &&
            rawSortie.squadSize <= LEADER_SIEGE_SORTIE_MAX_SQUAD);
        if (keysOk && squadOk) {
          validSortiePayload = true;
          requestedSquadSize = rawSortie.squadSize as number | undefined;
        }
      }

      if (!validSortiePayload) {
        rejected.push('Invalid order_siege_sortie payload rejected.');
      } else {
        const siegeState = resolveWave41StrategicSiegeReadOnly(s);
        const activeRaid = siegeState?.activeRaid;
        if (
          !siegeState ||
          !activeRaid ||
          activeRaid.archetype !== 'mortar_siege' ||
          !activeRaid.siegeCamp ||
          activeRaid.siegeCamp.status === 'defeated'
        ) {
          rejected.push('No active enemy mortar siege camp to sortie against.');
        } else {
          const readyCrew = getReadySortieCombatCrew(s);
          const minRequired = Math.max(LEADER_SIEGE_SORTIE_MIN_CREW, requestedSquadSize ?? LEADER_SIEGE_SORTIE_MIN_CREW);
          if (readyCrew.length < LEADER_SIEGE_SORTIE_MIN_CREW) {
            rejected.push(
              `Insufficient ready combat crew for siege sortie: need at least ${LEADER_SIEGE_SORTIE_MIN_CREW} healthy, rested colonists (found ${readyCrew.length}).`,
            );
          } else {
            const squadCount = Math.min(
              readyCrew.length,
              Math.max(LEADER_SIEGE_SORTIE_MIN_CREW, Math.min(minRequired, LEADER_SIEGE_SORTIE_MAX_SQUAD)),
            );
            const squad = readyCrew.slice(0, squadCount);
            const assaultDamage = squad.reduce((sum, pawn) => {
              const combatSkill = Math.max(pawn.skills.shooting, pawn.skills.melee);
              const weaponBonus = pawn.weapon && pawn.weapon !== 'fists' ? 14 : 0;
              return sum + 28 + combatSkill * 4 + weaponBonus;
            }, 0);

            const restSnapshot = squad.map(p => p.rest);
            try {
              const clonedSiege = deserializeStrategicSiegeState(serializeStrategicSiegeState(siegeState));
              const sortieRes = assaultSiegeCamp(clonedSiege, assaultDamage);
              if (!sortieRes.ok) {
                rejected.push(sortieRes.reason ?? 'Siege sortie failed.');
              } else {
                for (const fighter of squad) {
                  fighter.rest = Math.max(5, Math.round((fighter.rest - LEADER_SIEGE_SORTIE_REST_COST) * 10) / 10);
                }
                persistWave41StrategicSiegeState(s, clonedSiege);
                const label = `Ordered ${squad.length}-fighter siege sortie (${assaultDamage} assault dmg, ${sortieRes.raidersEliminated} raiders down, status=${sortieRes.newCampStatus ?? 'assaulting'})`;
                siegeSortieOrdered = label;
                next.lastSiegeSortieOutcome = label;
                applied.push(`Siege Sortie: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-siege-sortie-${activeRaid.id}`,
                  'Leader Tactical Order: Siege Camp Sortie',
                  sortieRes.summary,
                  label,
                );
              }
            } catch {
              for (let i = 0; i < squad.length; i++) {
                squad[i].rest = restSnapshot[i];
              }
              rejected.push('Siege sortie failed and was atomically rolled back.');
            }
          }
        }
      }
    }
  }

  let innovationFunded: string | undefined;
  let schoolingSponsored: string | undefined;
  let frontierDoctrineProposed: string | undefined;

  // Wave 44A: Leader-only fund_innovation directive (real Steel/Silver/Component debit + atomic rollback).
  if (directives.fund_innovation !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Funding a colony innovation requires living colonists.');
    } else {
      const rawFund = directives.fund_innovation;
      let targetInnovationId: string | undefined;
      let validFundPayload = false;
      if (rawFund === true) {
        validFundPayload = true;
      } else if (typeof rawFund === 'string' && isValidInnovationSlug(rawFund)) {
        validFundPayload = true;
        targetInnovationId = rawFund.trim();
      } else if (isPlainObject(rawFund)) {
        const keysOk = Object.keys(rawFund).every(k => k === 'innovationId');
        const idOk =
          rawFund.innovationId === undefined || isValidInnovationSlug(rawFund.innovationId);
        if (keysOk && idOk) {
          validFundPayload = true;
          targetInnovationId =
            typeof rawFund.innovationId === 'string' ? rawFund.innovationId.trim() : undefined;
        }
      }

      if (!validFundPayload) {
        rejected.push('Invalid fund_innovation payload rejected.');
      } else {
        const dynRead = resolveWave44DynastyInnovReadOnly(s);
        const rawItems = Array.isArray(dynRead?.i) ? dynRead.i : [];
        const openItems = rawItems.filter(
          item => item && typeof item === 'object' && Math.floor(Number(item.st ?? 2)) < 2 && Number(item.pr ?? 0) < 100,
        );
        const chosenSource = targetInnovationId
          ? openItems.find(item => item.id === targetInnovationId)
          : openItems.find(item => Math.floor(Number(item.st ?? 0)) === 1) ?? openItems[0];

        if (!chosenSource) {
          rejected.push(
            targetInnovationId
              ? `No open colony innovation "${targetInnovationId}" available to fund.`
              : 'No active or proposed colony innovation available to fund.',
          );
        } else {
          const steelBefore = Number(s.resources.steel ?? 0);
          const silverBefore = Number(s.resources.silver ?? 0);
          const compBefore = Number(s.resources.component ?? 0);
          const haveSteel = Math.max(0, Math.floor(steelBefore));
          const haveSilver = Math.max(0, Math.floor(silverBefore));
          const haveComp = Math.max(0, Math.floor(compBefore));

          if (
            haveSteel < LEADER_FUND_INNOVATION_STEEL_COST ||
            haveSilver < LEADER_FUND_INNOVATION_SILVER_COST ||
            haveComp < LEADER_FUND_INNOVATION_COMPONENT_COST
          ) {
            // Strict zero-freebie atomic guard: zero resources touched on any shortfall.
            rejected.push(
              `Insufficient reserves to fund colony innovation: need ${LEADER_FUND_INNOVATION_STEEL_COST} Steel, ${LEADER_FUND_INNOVATION_SILVER_COST} Silver, and ${LEADER_FUND_INNOVATION_COMPONENT_COST} Component.`,
            );
          } else {
            try {
              const day = Math.max(1, Math.floor(s.day ?? 1));
              const nextDyn = cloneWave44DynastyInnov(dynRead, day);
              const target = nextDyn.i.find(
                item => item.id === chosenSource.id && Math.floor(Number(item.st ?? 2)) < 2 && Number(item.pr ?? 0) < 100,
              );
              if (!target) {
                rejected.push('Target colony innovation could not be resolved.');
              } else {
                s.resources.steel = Math.max(
                  0,
                  Math.round((steelBefore - LEADER_FUND_INNOVATION_STEEL_COST) * 100) / 100,
                );
                s.resources.silver = Math.max(
                  0,
                  Math.round((silverBefore - LEADER_FUND_INNOVATION_SILVER_COST) * 100) / 100,
                );
                s.resources.component = Math.max(
                  0,
                  Math.round((compBefore - LEADER_FUND_INNOVATION_COMPONENT_COST) * 100) / 100,
                );

                target.fc = Math.max(0, Math.floor(Number(target.fc ?? 0))) + 1;
                target.pr = Math.min(100, Math.max(0, Math.round(Number(target.pr ?? 0))) + 50);
                const breakthrough = target.pr >= 100;
                target.st = breakthrough ? 2 : 1;
                if (breakthrough) {
                  target.bd = day;
                  nextDyn.tb = Math.max(0, Math.floor(Number(nextDyn.tb ?? 0))) + 1;
                }
                nextDyn.d = Math.max(nextDyn.d, day);
                persistWave44DynastyInnov(s, nextDyn);

                const def = getExperimentalInnovationDef(target.id);
                const title = def ? def.title : target.id;
                const label = breakthrough
                  ? `Funded ${title} to 100% breakthrough (-${LEADER_FUND_INNOVATION_STEEL_COST} Steel, -${LEADER_FUND_INNOVATION_SILVER_COST} Silver, -${LEADER_FUND_INNOVATION_COMPONENT_COST} Component)`
                  : `Funded ${title} to ${target.pr}% progress (-${LEADER_FUND_INNOVATION_STEEL_COST} Steel, -${LEADER_FUND_INNOVATION_SILVER_COST} Silver, -${LEADER_FUND_INNOVATION_COMPONENT_COST} Component)`;
                innovationFunded = label;
                next.lastInnovationFundedOutcome = label;
                applied.push(`Innovation Funded: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-fund-innov-${target.id}-${target.fc}`,
                  'Leader Innovation Grant: Frontier R&D',
                  `Allocated colony reserves to advance ${title} (${target.pr}%).`,
                  label,
                );
              }
            } catch {
              s.resources.steel = steelBefore;
              s.resources.silver = silverBefore;
              s.resources.component = compBefore;
              rejected.push('Innovation funding failed and was atomically rolled back.');
            }
          }
        }
      }
    }
  }

  // Wave 44B: Leader-only sponsor_schooling directive (real 15 Silver + 2 Meals debit + atomic rollback -> +18% schooling).
  if (directives.sponsor_schooling !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Sponsoring colony schooling requires living colonists.');
    } else {
      const rawSchool = directives.sponsor_schooling;
      let targetChildId: string | undefined;
      let validSchoolPayload = false;
      if (rawSchool === true) {
        validSchoolPayload = true;
      } else if (isPlainObject(rawSchool)) {
        const keysOk = Object.keys(rawSchool).every(k => k === 'childId');
        const idOk = rawSchool.childId === undefined || isValidChildSlug(rawSchool.childId);
        if (keysOk && idOk) {
          validSchoolPayload = true;
          targetChildId =
            typeof rawSchool.childId === 'string' ? rawSchool.childId.trim() : undefined;
        }
      }

      if (!validSchoolPayload) {
        rejected.push('Invalid sponsor_schooling payload rejected.');
      } else {
        const dynRead = resolveWave44DynastyInnovReadOnly(s);
        const rawKids = Array.isArray(dynRead?.c) ? dynRead.c : [];
        const eligibleKids = rawKids.filter(child => {
          if (!child || typeof child !== 'object') return false;
          const stage = Math.floor(Number(child.st ?? -1));
          const pct = Math.max(0, Math.min(100, Math.round(Number(child.sc ?? 0))));
          return (stage === 1 || stage === 2) && pct < 100;
        });
        const matchedKids = targetChildId
          ? eligibleKids.filter(k => k.id === targetChildId)
          : eligibleKids;

        if (matchedKids.length === 0) {
          rejected.push(
            targetChildId
              ? `No eligible child or apprentice "${targetChildId}" needs schooling sponsorship.`
              : 'No active child or apprentice students available for schooling sponsorship.',
          );
        } else {
          const silverBefore = Number(s.resources.silver ?? 0);
          const mealBefore = Number(s.resources.meal ?? 0);
          const haveSilver = Math.max(0, Math.floor(silverBefore));
          const haveMeal = Math.max(0, Math.floor(mealBefore));

          if (
            haveSilver < LEADER_SPONSOR_SCHOOLING_SILVER_COST ||
            haveMeal < LEADER_SPONSOR_SCHOOLING_MEAL_COST
          ) {
            // Strict zero-freebie atomic guard: neither Silver nor Meals touched on shortfall.
            rejected.push(
              `Insufficient reserves to sponsor schooling: need ${LEADER_SPONSOR_SCHOOLING_SILVER_COST} Silver and ${LEADER_SPONSOR_SCHOOLING_MEAL_COST} Meals.`,
            );
          } else {
            try {
              const day = Math.max(1, Math.floor(s.day ?? 1));
              const nextDyn = cloneWave44DynastyInnov(dynRead, day);
              const matchedIds = new Set(matchedKids.map(k => k.id));
              let boostedCount = 0;

              s.resources.silver = Math.max(
                0,
                Math.round((silverBefore - LEADER_SPONSOR_SCHOOLING_SILVER_COST) * 100) / 100,
              );
              s.resources.meal = Math.max(
                0,
                Math.round((mealBefore - LEADER_SPONSOR_SCHOOLING_MEAL_COST) * 100) / 100,
              );

              for (const child of nextDyn.c) {
                if (!matchedIds.has(child.id)) continue;
                const stage = Math.floor(Number(child.st ?? -1));
                if (stage !== 1 && stage !== 2) continue;
                const prevPct = Math.max(0, Math.min(100, Math.round(Number(child.sc ?? 0))));
                if (prevPct >= 100) continue;
                child.sc = Math.min(100, prevPct + LEADER_SPONSOR_SCHOOLING_BOOST_PCT);
                boostedCount += 1;
              }

              if (boostedCount === 0) {
                s.resources.silver = silverBefore;
                s.resources.meal = mealBefore;
                rejected.push('Schooling sponsorship had no eligible students and was atomically rolled back.');
              } else {
                nextDyn.d = Math.max(nextDyn.d, day);
                persistWave44DynastyInnov(s, nextDyn);
                const label = `Sponsored frontier schooling (+${LEADER_SPONSOR_SCHOOLING_BOOST_PCT}% for ${boostedCount} student(s), -${LEADER_SPONSOR_SCHOOLING_SILVER_COST} Silver, -${LEADER_SPONSOR_SCHOOLING_MEAL_COST} Meals)`;
                schoolingSponsored = label;
                next.lastSchoolingSponsoredOutcome = label;
                applied.push(`Schooling Sponsored: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-sponsor-schooling-d${day}-${boostedCount}`,
                  'Leader Dynasty Decree: Frontier Schooling Stipend',
                  `Funded primers and warm rations to accelerate youth apprenticeship by +${LEADER_SPONSOR_SCHOOLING_BOOST_PCT}%.`,
                  label,
                );
              }
            } catch {
              s.resources.silver = silverBefore;
              s.resources.meal = mealBefore;
              rejected.push('Schooling sponsorship failed and was atomically rolled back.');
            }
          }
        }
      }
    }
  }

  // Wave 44C: Leader-only propose_frontier_doctrine directive (real 20 Silver debit -> proposes out-of-the-box colony innovation across the 6 Frontier Domains when < 2 active proposals).
  if (directives.propose_frontier_doctrine !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Proposing a frontier doctrine requires living colonists.');
    } else {
      const rawDoctrine = directives.propose_frontier_doctrine;
      let preferredDomain: FrontierDomain | undefined;
      let requestedInnovationId: InnovationId | undefined;
      let validDoctrinePayload = false;

      if (rawDoctrine === true) {
        validDoctrinePayload = true;
      } else if (typeof rawDoctrine === 'string') {
        if (isValidFrontierDomain(rawDoctrine)) {
          validDoctrinePayload = true;
          preferredDomain = rawDoctrine;
        } else if (isValidExperimentalInnovationId(rawDoctrine)) {
          validDoctrinePayload = true;
          requestedInnovationId = rawDoctrine;
        }
      } else if (isPlainObject(rawDoctrine)) {
        const keysOk = Object.keys(rawDoctrine).every(k => k === 'domain' || k === 'innovationId');
        const domainOk = rawDoctrine.domain === undefined || isValidFrontierDomain(rawDoctrine.domain);
        const innovOk =
          rawDoctrine.innovationId === undefined ||
          isValidExperimentalInnovationId(rawDoctrine.innovationId);
        if (keysOk && domainOk && innovOk) {
          validDoctrinePayload = true;
          preferredDomain = rawDoctrine.domain as FrontierDomain | undefined;
          requestedInnovationId = rawDoctrine.innovationId as InnovationId | undefined;
        }
      }

      if (!validDoctrinePayload) {
        rejected.push('Invalid propose_frontier_doctrine payload rejected.');
      } else {
        const dynRead = resolveWave44DynastyInnovReadOnly(s);
        const existingItems = Array.isArray(dynRead?.i) ? dynRead.i : [];
        const openCount = existingItems.filter(
          item => item && typeof item === 'object' && Math.floor(Number(item.st ?? 2)) < 2,
        ).length;

        if (openCount >= LEADER_PROPOSE_DOCTRINE_MAX_ACTIVE) {
          rejected.push(
            `Frontier innovation docket full (${openCount}/${LEADER_PROPOSE_DOCTRINE_MAX_ACTIVE} active proposals). Fund or complete an open innovation first.`,
          );
        } else {
          const existingIds = new Set(existingItems.map(item => item.id));
          let chosenDef = requestedInnovationId
            ? getExperimentalInnovationDef(requestedInnovationId)
            : undefined;
          if (chosenDef && existingIds.has(chosenDef.id)) {
            chosenDef = undefined;
          }
          if (!chosenDef && !requestedInnovationId) {
            const candidates = EXPERIMENTAL_INNOVATION_CATALOG.filter(def => {
              if (existingIds.has(def.id)) return false;
              if (preferredDomain && def.domain !== preferredDomain) return false;
              return true;
            });
            if (candidates.length > 0) {
              const existingDomains = new Set<FrontierDomain>();
              for (const item of existingItems) {
                const def = getExperimentalInnovationDef(item.id);
                if (def) existingDomains.add(def.domain);
              }
              const novelCandidates = candidates.filter(c => !existingDomains.has(c.domain));
              const pool = novelCandidates.length > 0 ? novelCandidates : candidates;
              const day = Math.max(1, Math.floor(s.day ?? 1));
              chosenDef = pool[(day + existingItems.length) % pool.length];
            }
          }

          if (!chosenDef) {
            rejected.push('No eligible new Frontier Domain innovation available to propose.');
          } else {
            const silverBefore = Number(s.resources.silver ?? 0);
            const haveSilver = Math.max(0, Math.floor(silverBefore));
            if (haveSilver < LEADER_PROPOSE_DOCTRINE_SILVER_COST) {
              // Strict zero-freebie atomic guard: zero Silver deducted on shortfall.
              rejected.push(
                `Insufficient Silver to commission Frontier Doctrine proposal: need ${LEADER_PROPOSE_DOCTRINE_SILVER_COST} Silver.`,
              );
            } else {
              try {
                const day = Math.max(1, Math.floor(s.day ?? 1));
                const nextDyn = cloneWave44DynastyInnov(dynRead, day);
                const aliveAdults = s.pawns
                  .filter(p => p.faction === 'colony' && !p.dead)
                  .sort(
                    (a, b) =>
                      b.skills.intellectual +
                        b.skills.construction -
                        (a.skills.intellectual + a.skills.construction) ||
                      a.id.localeCompare(b.id),
                  );
                const proposer = aliveAdults[0];
                if (!proposer) {
                  rejected.push('No living colonist available to champion the Frontier Doctrine.');
                } else {
                  s.resources.silver = Math.max(
                    0,
                    Math.round((silverBefore - LEADER_PROPOSE_DOCTRINE_SILVER_COST) * 100) / 100,
                  );
                  nextDyn.i.push({
                    id: chosenDef.id,
                    pid: proposer.id,
                    pn: sanitizeCouncilText(proposer.name || 'Researcher', 18) || 'Researcher',
                    d: day,
                    st: 0,
                    pr: 0,
                    fc: 0,
                  });
                  nextDyn.d = Math.max(nextDyn.d, day);
                  persistWave44DynastyInnov(s, nextDyn);

                  const domainLabel = FRONTIER_DOMAIN_LABELS[chosenDef.domain];
                  const label = `Proposed ${chosenDef.title} (${domainLabel}, -${LEADER_PROPOSE_DOCTRINE_SILVER_COST} Silver)`;
                  frontierDoctrineProposed = label;
                  next.lastFrontierDoctrineOutcome = label;
                  applied.push(`Frontier Doctrine: ${label}`);
                  changed = true;
                  emitLeaderOrder(
                    `council-propose-doctrine-${chosenDef.id}`,
                    `Leader Frontier Doctrine: ${domainLabel}`,
                    `${chosenDef.title} commissioned for colony R&D: ${chosenDef.summary}`,
                    label,
                  );
                }
              } catch {
                s.resources.silver = silverBefore;
                rejected.push('Frontier Doctrine proposal failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  let alienForgeCommissioned: string | undefined;
  let cityAvenuesExpanded: string | undefined;
  let schoolhouseFestSponsored: string | undefined;

  // Wave 49A: Leader-only commission_alien_forge directive (requires operational powered xeno_forge or xeno_lab & steel >= 70, silver >= 60; delegates to real paid runXenoForgeCraft / craftAlienEquipment with 100% atomic rollback).
  if (directives.commission_alien_forge !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Commissioning the Alien Forge requires living colonists.');
    } else {
      const rawForge = directives.commission_alien_forge;
      let requestedItemId: AlienEquipmentId | undefined;
      let validForgePayload = false;
      if (rawForge === true) {
        validForgePayload = true;
      } else if (isValidAlienEquipmentId(rawForge)) {
        validForgePayload = true;
        requestedItemId = rawForge;
      } else if (isPlainObject(rawForge)) {
        const keysOk = Object.keys(rawForge).every(k => k === 'itemId');
        const idOk = rawForge.itemId === undefined || isValidAlienEquipmentId(rawForge.itemId);
        if (keysOk && idOk) {
          validForgePayload = true;
          requestedItemId = rawForge.itemId as AlienEquipmentId | undefined;
        }
      }

      if (!validForgePayload) {
        rejected.push('Invalid commission_alien_forge payload rejected.');
      } else {
        const alienPhys = getAlienPhysicalGridSummary(s);
        const hasForge = alienPhys.xenoForge.operational > 0;
        const hasLab = alienPhys.xenoLab.operational > 0;
        if (!hasForge && !hasLab) {
          rejected.push('No operational Xeno-Forge Foundry or Xeno-Decoding Lab built.');
        } else if (alienPhys.solarFlare || !alienPhys.gridPowered) {
          rejected.push('Alien forge facility requires active grid power.');
        } else {
          const steelBefore = Number(s.resources.steel ?? 0);
          const silverBefore = Number(s.resources.silver ?? 0);
          const compBefore = Number(s.resources.component ?? 0);
          const haveSteel = Math.max(0, Math.floor(steelBefore));
          const haveSilver = Math.max(0, Math.floor(silverBefore));
          const haveComp = Math.max(0, Math.floor(compBefore));

          if (haveSteel < LEADER_ALIEN_FORGE_MIN_STEEL || haveSilver < LEADER_ALIEN_FORGE_MIN_SILVER) {
            rejected.push(
              `Insufficient safe reserves for Alien Forge commission (need Steel >= ${LEADER_ALIEN_FORGE_MIN_STEEL} and Silver >= ${LEADER_ALIEN_FORGE_MIN_SILVER}).`,
            );
          } else {
            const alienSnap = readWave49AlienAscensionReadOnly(s);
            let targetItemId: AlienEquipmentId | undefined = requestedItemId;
            if (!targetItemId) {
              const unlockedEq = ALIEN_EQUIPMENT_IDS.filter(id => alienSnap.unlockedTechs.includes(id));
              if (unlockedEq.length > 0) {
                const canAffordEq = (id: AlienEquipmentId): boolean => {
                  const def = ALIEN_BLUEPRINT_CATALOG[id];
                  if ((def.buildMaterials.steel ?? 0) > haveSteel) return false;
                  if ((def.buildMaterials.silver ?? 0) > haveSilver) return false;
                  if ((def.buildMaterials.component ?? 0) > haveComp) return false;
                  for (const [sid, qty] of Object.entries(def.buildSalvage)) {
                    if ((alienSnap.salvage[sid as AlienSalvageId] ?? 0) < (qty ?? 0)) return false;
                  }
                  return true;
                };
                const affordableEq = unlockedEq
                  .filter(canAffordEq)
                  .sort(
                    (a, b) =>
                      (alienSnap.craftedEquipment[a] ?? 0) - (alienSnap.craftedEquipment[b] ?? 0) ||
                      ALIEN_EQUIPMENT_IDS.indexOf(a) - ALIEN_EQUIPMENT_IDS.indexOf(b),
                  );
                targetItemId = affordableEq[0] ?? unlockedEq[0];
              }
            }

            if (!targetItemId) {
              rejected.push('No decoded Alien weapon or exo-armor blueprint ready to forge.');
            } else {
              const aug = s as GameState & {
                livingExpansion?: Record<string, unknown>;
                wave46AlienAscension?: unknown;
              };
              const prevLivingExisted = Boolean(aug.livingExpansion);
              const prevAlienEntry = aug.livingExpansion?.alienAscension;
              const prevWave46Entry = aug.wave46AlienAscension;

              const rollbackAlienForge = () => {
                s.resources.steel = steelBefore;
                s.resources.silver = silverBefore;
                s.resources.component = compBefore;
                if (prevLivingExisted && aug.livingExpansion) {
                  if (prevAlienEntry === undefined) {
                    delete aug.livingExpansion.alienAscension;
                  } else {
                    aug.livingExpansion.alienAscension = prevAlienEntry;
                  }
                } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                  delete aug.livingExpansion;
                }
                if (prevWave46Entry === undefined) {
                  delete aug.wave46AlienAscension;
                } else {
                  aug.wave46AlienAscension = prevWave46Entry;
                }
              };

              try {
                let craftOk = false;
                let craftItemName = ALIEN_BLUEPRINT_CATALOG[targetItemId].name;
                let craftReason = '';

                if (hasForge) {
                  const forgeRes = runXenoForgeCraft(s, targetItemId);
                  craftOk = forgeRes.ok;
                  craftItemName = forgeRes.itemName || craftItemName;
                  craftReason = forgeRes.reason;
                } else {
                  const materials: ColonyMaterialPool = {
                    steel: haveSteel,
                    silver: haveSilver,
                    component: haveComp,
                  };
                  const crafter = [...s.pawns.filter(local)].sort(
                    (a, b) =>
                      (b.skills.construction ?? 0) - (a.skills.construction ?? 0) ||
                      (b.skills.intellectual ?? 0) - (a.skills.intellectual ?? 0) ||
                      a.id.localeCompare(b.id),
                  )[0];
                  const labRes = craftAlienEquipment(alienSnap, targetItemId, {
                    day: Math.max(1, Math.floor(s.day ?? 1)),
                    materials,
                    builderName: crafter?.name ?? 'Master Armorer',
                  });
                  craftOk = labRes.ok;
                  craftReason = labRes.reason;
                  if (craftOk) {
                    s.resources.steel = Math.max(0, Math.floor(materials.steel));
                    s.resources.silver = Math.max(0, Math.floor(materials.silver));
                    s.resources.component = Math.max(0, Math.floor(materials.component));
                    persistWave49AlienAscensionCompact(s, alienSnap);
                  }
                }

                if (!craftOk) {
                  rollbackAlienForge();
                  const safeReason =
                    sanitizeCouncilText(craftReason || 'Insufficient materials or salvage', 96, meta?.secrets) ||
                    'Insufficient materials or salvage';
                  rejected.push(`Alien Forge commission rejected: ${safeReason}`);
                } else {
                  const steelSpent = Math.max(0, Math.round((steelBefore - Number(s.resources.steel ?? 0)) * 100) / 100);
                  const silverSpent = Math.max(0, Math.round((silverBefore - Number(s.resources.silver ?? 0)) * 100) / 100);
                  const compSpent = Math.max(0, Math.round((compBefore - Number(s.resources.component ?? 0)) * 100) / 100);
                  const facilityLabel = hasForge ? 'Xeno-Forge Foundry' : 'Xeno-Decoding Lab';
                  const label = `Forged ${craftItemName} at ${facilityLabel} (-${steelSpent} Steel, -${silverSpent} Silver, -${compSpent} Component)`;
                  alienForgeCommissioned = label;
                  next.lastAlienForgeOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                  applied.push(`Alien Forge: ${label}`);
                  changed = true;
                  emitLeaderOrder(
                    `council-alien-forge-${targetItemId}`,
                    `Leader Xeno-Forge Order: ${craftItemName}`,
                    `Commissioned ${craftItemName} at the ${facilityLabel}!`,
                    label,
                  );
                }
              } catch {
                rollbackAlienForge();
                rejected.push('Alien Forge commission failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  // Wave 49B: Leader-only expand_city_avenues directive (Day >= 10, Autopilot/delegated mode, wood >= 85 or stone >= 45; real-cost batch up to 4 tiles via applyToolAtTile with 100% atomic rollback).
  if (directives.expand_city_avenues !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Expanding city avenues requires living colonists.');
    } else {
      const rawAve = directives.expand_city_avenues;
      let requestedCap = LEADER_EXPAND_AVENUES_MAX_TILES;
      let validAvePayload = false;
      if (rawAve === true) {
        validAvePayload = true;
      } else if (isPlainObject(rawAve)) {
        const keysOk = Object.keys(rawAve).every(k => k === 'maxTiles');
        const capOk =
          rawAve.maxTiles === undefined ||
          (typeof rawAve.maxTiles === 'number' &&
            Number.isInteger(rawAve.maxTiles) &&
            rawAve.maxTiles >= 1 &&
            rawAve.maxTiles <= LEADER_EXPAND_AVENUES_MAX_TILES);
        if (keysOk && capOk) {
          validAvePayload = true;
          if (typeof rawAve.maxTiles === 'number') {
            requestedCap = rawAve.maxTiles;
          }
        }
      }

      if (!validAvePayload) {
        rejected.push('Invalid expand_city_avenues payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        const delegatedMode =
          handsFreeActive(s) &&
          (s.autopilot?.enabled === true || s.autonomy?.policy?.mode === 'delegate') &&
          s.autonomy?.policy?.mode !== 'manual' &&
          s.autonomy?.policy?.overrides?.dorm !== 'manual';

        if (currentDay < LEADER_EXPAND_AVENUES_MIN_DAY) {
          rejected.push(
            `Masterplan avenue expansion requires Day ${LEADER_EXPAND_AVENUES_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else if (!delegatedMode) {
          rejected.push('Masterplan avenue expansion requires Autopilot or delegated mode.');
        } else {
          const woodBefore = Number(s.resources.wood ?? 0);
          const stoneBefore = Number(s.resources.stone ?? 0);
          const haveWood = Math.max(0, Math.floor(woodBefore));
          const haveStone = Math.max(0, Math.floor(stoneBefore));
          const canUseWood = haveWood >= LEADER_EXPAND_AVENUES_MIN_WOOD;
          const canUseStone = haveStone >= LEADER_EXPAND_AVENUES_MIN_STONE;

          if (!canUseWood && !canUseStone) {
            rejected.push(
              `Insufficient safe reserves to expand city avenues (need Wood >= ${LEADER_EXPAND_AVENUES_MIN_WOOD} or Stone >= ${LEADER_EXPAND_AVENUES_MIN_STONE}).`,
            );
          } else {
            const masterplan = computeCityMasterplan(s);
            const rawBatch = findMasterplanAvenuePavingTiles(s, masterplan, requestedCap);
            const targetBatch: Array<{ x: number; y: number; structure: 'wood_floor' | 'stone_floor' }> = [];
            for (const pt of rawBatch) {
              const tile = s.tiles[pt.y]?.[pt.x];
              if (!tile || tile.blueprint || tile.structure) continue;
              let structure = pt.structure;
              if (structure === 'stone_floor' && !canUseStone) {
                if (tile.terrain === 'wood_floor') continue;
                structure = 'wood_floor';
              } else if (structure === 'wood_floor' && !canUseWood) {
                if (tile.terrain === 'stone_floor') continue;
                structure = 'stone_floor';
              }
              targetBatch.push({ x: pt.x, y: pt.y, structure });
              if (targetBatch.length >= requestedCap) break;
            }

            if (targetBatch.length === 0) {
              rejected.push('No eligible Masterplan avenue tiles available to pave.');
            } else {
              const totalWoodCost = targetBatch.reduce(
                (sum, pt) => sum + (STRUCTURES[pt.structure].cost.wood ?? 0),
                0,
              );
              const totalStoneCost = targetBatch.reduce(
                (sum, pt) => sum + (STRUCTURES[pt.structure].cost.stone ?? 0),
                0,
              );
              const woodSafe =
                totalWoodCost === 0 ||
                (canUseWood && woodBefore - totalWoodCost >= reserveWood);
              const stoneSafe =
                totalStoneCost === 0 ||
                (canUseStone && stoneBefore >= totalStoneCost);

              if (!woodSafe || !stoneSafe) {
                rejected.push(
                  'Avenue paving batch exceeds safe post-build Wood/Stone reserves and was skipped.',
                );
              } else {
                const placedTiles: Array<{ x: number; y: number; structure: 'wood_floor' | 'stone_floor' }> = [];
                const rollbackAvenues = () => {
                  for (const pt of placedTiles) {
                    const t = s.tiles[pt.y]?.[pt.x];
                    if (t && t.blueprint?.structure === pt.structure) {
                      t.blueprint = null;
                    }
                  }
                  s.resources.wood = woodBefore;
                  s.resources.stone = stoneBefore;
                  markGridDirty(s);
                };

                try {
                  for (const pt of targetBatch) {
                    const ok = applyToolAtTile(
                      s,
                      pt.x,
                      pt.y,
                      { category: 'build', structure: pt.structure },
                      true,
                      false,
                    );
                    if (ok) {
                      placedTiles.push(pt);
                    }
                  }
                  if (placedTiles.length === 0) {
                    rollbackAvenues();
                    rejected.push('Unable to place Masterplan avenue floor blueprints.');
                  } else {
                    const woodSpent = Math.max(
                      0,
                      Math.round((woodBefore - Number(s.resources.wood ?? 0)) * 100) / 100,
                    );
                    const stoneSpent = Math.max(
                      0,
                      Math.round((stoneBefore - Number(s.resources.stone ?? 0)) * 100) / 100,
                    );
                    const isStone = placedTiles[0].structure === 'stone_floor';
                    const matName = isStone ? 'Stone Tile' : 'Wood Floor';
                    const costStr =
                      stoneSpent > 0 && woodSpent > 0
                        ? `-${stoneSpent} Stone, -${woodSpent} Wood`
                        : stoneSpent > 0
                          ? `-${stoneSpent} Stone`
                          : `-${woodSpent} Wood`;
                    const label = `Planned ${placedTiles.length} ${matName} Masterplan avenue tile${placedTiles.length === 1 ? '' : 's'} (${costStr})`;
                    cityAvenuesExpanded = label;
                    next.lastCityAvenuesOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`City Avenues: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-expand-avenues-d${currentDay}-${placedTiles.length}`,
                      'Leader Masterplan Order: City Avenues',
                      `Expanding our 2-tile Masterplan avenues with ${placedTiles.length} ${matName} tiles!`,
                      label,
                    );
                  }
                } catch {
                  rollbackAvenues();
                  rejected.push('Masterplan avenue expansion failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 49C: Leader-only sponsor_schoolhouse_fest directive (requires built school_desk, silver >= 45, meal >= 12 & active colony children; deducts exact -20 Silver & -4 Meals, boosts schooling +20% & colony mood +4 bounded).
  if (directives.sponsor_schoolhouse_fest !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Sponsoring a Schoolhouse Festival requires living colonists.');
    } else {
      const rawFest = directives.sponsor_schoolhouse_fest;
      let targetChildId: string | undefined;
      let validFestPayload = false;
      if (rawFest === true) {
        validFestPayload = true;
      } else if (isPlainObject(rawFest)) {
        const keysOk = Object.keys(rawFest).every(k => k === 'childId');
        const idOk = rawFest.childId === undefined || isValidChildSlug(rawFest.childId);
        if (keysOk && idOk) {
          validFestPayload = true;
          targetChildId = typeof rawFest.childId === 'string' ? rawFest.childId.trim() : undefined;
        }
      }

      if (!validFestPayload) {
        rejected.push('Invalid sponsor_schoolhouse_fest payload rejected.');
      } else {
        const alienPhys = getAlienPhysicalGridSummary(s);
        if (alienPhys.schoolDesk.operational <= 0) {
          rejected.push("Build a Children's School & Play Desk before sponsoring a Schoolhouse Festival.");
        } else {
          const silverBefore = Number(s.resources.silver ?? 0);
          const mealBefore = Number(s.resources.meal ?? 0);
          const haveSilver = Math.max(0, Math.floor(silverBefore));
          const haveMeal = Math.max(0, Math.floor(mealBefore));

          if (
            haveSilver < LEADER_SCHOOLHOUSE_FEST_MIN_SILVER ||
            haveMeal < LEADER_SCHOOLHOUSE_FEST_MIN_MEAL
          ) {
            rejected.push(
              `Insufficient safe reserves for Schoolhouse Festival (need Silver >= ${LEADER_SCHOOLHOUSE_FEST_MIN_SILVER} and Meals >= ${LEADER_SCHOOLHOUSE_FEST_MIN_MEAL}).`,
            );
          } else {
            const dynRead = resolveWave44DynastyInnovReadOnly(s);
            const rawKids = Array.isArray(dynRead?.c) ? dynRead.c : [];
            const activeDynKids = rawKids.filter(child => {
              if (!child || typeof child !== 'object') return false;
              const stage = Math.floor(Number(child.st ?? -1));
              return stage === 1 || stage === 2;
            });
            const matchedDynKids = targetChildId
              ? activeDynKids.filter(k => k.id === targetChildId)
              : activeDynKids;

            const localCrew = s.pawns.filter(local);
            const livingYouthPawns = localCrew.filter(
              p => p.isYouth === true || (typeof p.age === 'number' && p.age < 18),
            );
            const matchedYouthPawns = targetChildId
              ? livingYouthPawns.filter(p => p.id === targetChildId)
              : livingYouthPawns;

            if (matchedDynKids.length === 0 && matchedYouthPawns.length === 0) {
              rejected.push(
                targetChildId
                  ? `No active colony child "${targetChildId}" found for the Schoolhouse Festival.`
                  : 'No active colony children available for a Schoolhouse Festival.',
              );
            } else {
              const pawnSnapshots = localCrew.map(p => ({
                pawn: p,
                mood: p.mood,
                joy: p.joy,
                thoughts: p.thoughts.map(th => ({ ...th })),
              }));
              const aug = s as GameState & {
                livingExpansion?: Record<string, unknown>;
                wave43DynastyInnov?: unknown;
              };
              const prevLivingExisted = Boolean(aug.livingExpansion);
              const prevDynEntry = aug.livingExpansion?.dynastyInnov;
              const prevW43Entry = aug.wave43DynastyInnov;

              const rollbackSchoolFest = () => {
                s.resources.silver = silverBefore;
                s.resources.meal = mealBefore;
                for (const snap of pawnSnapshots) {
                  snap.pawn.mood = snap.mood;
                  snap.pawn.joy = snap.joy;
                  snap.pawn.thoughts = snap.thoughts;
                }
                if (prevLivingExisted && aug.livingExpansion) {
                  if (prevDynEntry === undefined) {
                    delete aug.livingExpansion.dynastyInnov;
                  } else {
                    aug.livingExpansion.dynastyInnov = prevDynEntry;
                  }
                }
                if (prevW43Entry === undefined) {
                  delete aug.wave43DynastyInnov;
                } else {
                  aug.wave43DynastyInnov = prevW43Entry;
                }
              };

              try {
                const day = Math.max(1, Math.floor(s.day ?? 1));
                s.resources.silver = Math.max(
                  0,
                  Math.round((silverBefore - LEADER_SCHOOLHOUSE_FEST_SILVER_COST) * 100) / 100,
                );
                s.resources.meal = Math.max(
                  0,
                  Math.round((mealBefore - LEADER_SCHOOLHOUSE_FEST_MEAL_COST) * 100) / 100,
                );

                let studentsCelebrated = 0;
                if (matchedDynKids.length > 0) {
                  const nextDyn = cloneWave44DynastyInnov(dynRead, day);
                  const matchedIds = new Set(matchedDynKids.map(k => k.id));
                  for (const child of nextDyn.c) {
                    if (!matchedIds.has(child.id)) continue;
                    const stage = Math.floor(Number(child.st ?? -1));
                    if (stage !== 1 && stage !== 2) continue;
                    const prevPct = Math.max(0, Math.min(100, Math.round(Number(child.sc ?? 0))));
                    child.sc = Math.min(100, prevPct + LEADER_SCHOOLHOUSE_FEST_SCHOOL_BOOST_PCT);
                    studentsCelebrated += 1;
                  }
                  nextDyn.d = Math.max(nextDyn.d, day);
                  persistWave44DynastyInnov(s, nextDyn);
                }
                for (const youth of matchedYouthPawns) {
                  youth.joy = Math.max(0, Math.min(100, Math.round((youth.joy ?? 75) + 8)));
                }
                if (studentsCelebrated === 0) {
                  studentsCelebrated = matchedYouthPawns.length;
                }

                for (const member of localCrew) {
                  member.mood = Math.max(
                    0,
                    Math.min(100, Math.round((member.mood ?? 65) + LEADER_SCHOOLHOUSE_FEST_MOOD_BONUS)),
                  );
                  addThought(
                    member,
                    'schoolhouse_fest',
                    'Schoolhouse Festival',
                    LEADER_SCHOOLHOUSE_FEST_MOOD_BONUS,
                    SECONDS_PER_DAY * 1.5,
                    s.gameTime,
                  );
                }

                const label = `Sponsored Schoolhouse Festival for ${studentsCelebrated} student${studentsCelebrated === 1 ? '' : 's'} (+${LEADER_SCHOOLHOUSE_FEST_SCHOOL_BOOST_PCT}% schooling, +${LEADER_SCHOOLHOUSE_FEST_MOOD_BONUS} mood, -${LEADER_SCHOOLHOUSE_FEST_SILVER_COST} Silver, -${LEADER_SCHOOLHOUSE_FEST_MEAL_COST} Meals)`;
                schoolhouseFestSponsored = label;
                next.lastSchoolhouseFestOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                applied.push(`Schoolhouse Festival: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-schoolhouse-fest-d${day}-${studentsCelebrated}`,
                  'Leader Civic Decree: Schoolhouse Festival',
                  `Hosted a lively Schoolhouse Festival (+${LEADER_SCHOOLHOUSE_FEST_SCHOOL_BOOST_PCT}% schooling, +${LEADER_SCHOOLHOUSE_FEST_MOOD_BONUS} colony mood)!`,
                  label,
                );
              } catch {
                rollbackSchoolFest();
                rejected.push('Schoolhouse Festival failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  let daughterColonyFounded: string | undefined;
  let daughterColonyReinforced: string | undefined;

  // Wave 50A: Leader-only reinforce_daughter_colony directive (requires an actively raided Daughter Colony & safe reserves steel >= 60, silver >= 80, meal >= 15; pays real defense relief via reinforceDaughterColonyDefense with 100% atomic rollback).
  if (directives.reinforce_daughter_colony !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Reinforcing a Daughter Colony requires living colonists.');
    } else {
      const rawReinforce = directives.reinforce_daughter_colony;
      let targetColonyId: string | undefined;
      let validReinforcePayload = false;
      if (rawReinforce === true) {
        validReinforcePayload = true;
      } else if (isValidDaughterColonyId(rawReinforce, meta?.secrets?.[0])) {
        validReinforcePayload = true;
        targetColonyId = rawReinforce.trim();
      } else if (isPlainObject(rawReinforce)) {
        const keysOk = Object.keys(rawReinforce).every(k => k === 'colonyId');
        const idOk =
          rawReinforce.colonyId === undefined ||
          isValidDaughterColonyId(rawReinforce.colonyId, meta?.secrets?.[0]);
        if (keysOk && idOk) {
          validReinforcePayload = true;
          targetColonyId =
            typeof rawReinforce.colonyId === 'string' ? rawReinforce.colonyId.trim() : undefined;
        }
      }

      if (!validReinforcePayload) {
        rejected.push('Invalid reinforce_daughter_colony payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        const readRes = readWave50OffworldReadOnly(s);
        const offworld = readRes.state;
        const raidedColonies = offworld.daughterColonies
          .filter(c => Boolean(c.activeRaid))
          .sort(
            (a, b) =>
              (a.activeRaid?.deadlineDay ?? 9999) - (b.activeRaid?.deadlineDay ?? 9999) ||
              (b.activeRaid?.threatStrength ?? 0) - (a.activeRaid?.threatStrength ?? 0) ||
              a.id.localeCompare(b.id),
          );
        const targetColony = targetColonyId
          ? raidedColonies.find(c => c.id === targetColonyId) ?? null
          : raidedColonies[0] ?? null;

        if (!targetColony || !targetColony.activeRaid) {
          rejected.push(
            targetColonyId
              ? `Daughter Colony "${sanitizeCouncilText(targetColonyId, 24, meta?.secrets) || 'outpost'}" is not currently under a frontier raid.`
              : 'No Daughter Colony is currently under a frontier raid.',
          );
        } else {
          const steelBefore = Number(s.resources.steel ?? 0);
          const silverBefore = Number(s.resources.silver ?? 0);
          const mealBefore = Number(s.resources.meal ?? 0);
          const woodBefore = Number(s.resources.wood ?? 0);
          const stoneBefore = Number(s.resources.stone ?? 0);
          const rawFoodBefore = Number(s.resources.raw_food ?? 0);
          const compBefore = Number(s.resources.component ?? 0);
          const chemfuelBefore = Number(s.resources.chemfuel ?? 0);

          const haveSteel = Math.max(0, Math.floor(steelBefore));
          const haveSilver = Math.max(0, Math.floor(silverBefore));
          const haveMeal = Math.max(0, Math.floor(mealBefore));

          if (
            haveSteel < LEADER_REINFORCE_DAUGHTER_MIN_STEEL ||
            haveSilver < LEADER_REINFORCE_DAUGHTER_MIN_SILVER ||
            haveMeal < LEADER_REINFORCE_DAUGHTER_MIN_MEAL
          ) {
            rejected.push(
              `Insufficient safe reserves to reinforce ${targetColony.name} (need Steel >= ${LEADER_REINFORCE_DAUGHTER_MIN_STEEL}, Silver >= ${LEADER_REINFORCE_DAUGHTER_MIN_SILVER}, Meals >= ${LEADER_REINFORCE_DAUGHTER_MIN_MEAL}).`,
            );
          } else {
            const aug = s as GameState & {
              livingExpansion?: Record<string, unknown>;
              wave50Offworld?: unknown;
            };
            const prevLivingExisted = Boolean(aug.livingExpansion);
            const prevOffworldEntry = aug.livingExpansion?.offworld;
            const prevWave50Entry = aug.wave50Offworld;
            const raiderFaction = targetColony.activeRaid.raiderFaction;

            const rollbackReinforce = () => {
              s.resources.steel = steelBefore;
              s.resources.silver = silverBefore;
              s.resources.meal = mealBefore;
              s.resources.wood = woodBefore;
              s.resources.stone = stoneBefore;
              s.resources.raw_food = rawFoodBefore;
              s.resources.component = compBefore;
              s.resources.chemfuel = chemfuelBefore;
              if (prevLivingExisted && aug.livingExpansion) {
                if (prevOffworldEntry === undefined) {
                  delete aug.livingExpansion.offworld;
                } else {
                  aug.livingExpansion.offworld = prevOffworldEntry;
                }
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                delete aug.livingExpansion;
              }
              if (prevWave50Entry === undefined) {
                delete aug.wave50Offworld;
              } else {
                aug.wave50Offworld = prevWave50Entry;
              }
            };

            try {
              const supplies = createColonySupplyPool({
                wood: Math.floor(woodBefore),
                steel: haveSteel,
                stone: Math.floor(stoneBefore),
                raw_food: Math.floor(rawFoodBefore),
                meal: haveMeal,
                cloth: 0,
                silver: haveSilver,
                component: Math.floor(compBefore),
                chemfuel: Math.floor(chemfuelBefore),
              });
              const reinforceRes = reinforceDaughterColonyDefense(offworld, targetColony.id, {
                day: currentDay,
                supplies,
              });
              if (!reinforceRes.ok || !reinforceRes.colony) {
                rollbackReinforce();
                const safeReason =
                  sanitizeCouncilText(reinforceRes.reason || 'Insufficient relief supplies', 96, meta?.secrets) ||
                  'Insufficient relief supplies';
                rejected.push(`Daughter Colony reinforcement rejected: ${safeReason}`);
              } else {
                const steelCost = Math.max(0, Math.floor(reinforceRes.costPaid.steel ?? 0));
                const silverCost = Math.max(0, Math.floor(reinforceRes.costPaid.silver ?? 0));
                const mealCost = Math.max(0, Math.floor(reinforceRes.costPaid.meal ?? 0));
                const woodCost = Math.max(0, Math.floor(reinforceRes.costPaid.wood ?? 0));
                const stoneCost = Math.max(0, Math.floor(reinforceRes.costPaid.stone ?? 0));
                const compCost = Math.max(0, Math.floor(reinforceRes.costPaid.component ?? 0));

                s.resources.steel = Math.max(0, Math.round((steelBefore - steelCost) * 100) / 100);
                s.resources.silver = Math.max(0, Math.round((silverBefore - silverCost) * 100) / 100);
                s.resources.meal = Math.max(0, Math.round((mealBefore - mealCost) * 100) / 100);
                if (woodCost > 0) {
                  s.resources.wood = Math.max(0, Math.round((woodBefore - woodCost) * 100) / 100);
                }
                if (stoneCost > 0) {
                  s.resources.stone = Math.max(0, Math.round((stoneBefore - stoneCost) * 100) / 100);
                }
                if (compCost > 0) {
                  s.resources.component = Math.max(0, Math.round((compBefore - compCost) * 100) / 100);
                }

                persistWave50OffworldCompact(s, offworld, readRes.rawFormat);

                const safeColonyName =
                  sanitizeCouncilText(reinforceRes.colony.name.replace(/_/g, ' '), 28, meta?.secrets) ||
                  'Frontier Outpost';
                const safeFaction =
                  sanitizeCouncilText(raiderFaction.replace(/_/g, ' '), 28, meta?.secrets) ||
                  'Frontier Raiders';
                const label = `Reinforced ${safeColonyName} and repelled ${safeFaction} (-${steelCost} Steel, -${silverCost} Silver, -${mealCost} Meals)`;
                daughterColonyReinforced = label;
                next.lastDaughterColonyReinforcedOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                applied.push(`Daughter Relief: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-reinforce-daughter-${reinforceRes.colony.id}-d${currentDay}`,
                  `Leader Defense Relief: ${safeColonyName}`,
                  `Dispatched defense relief to ${safeColonyName} and drove back ${safeFaction}!`,
                  label,
                );
              }
            } catch {
              rollbackReinforce();
              rejected.push('Daughter Colony reinforcement failed and was atomically rolled back.');
            }
          }
        }
      }
    }
  }

  // Wave 50B: Leader-only found_daughter_colony directive (Day >= 12, Autopilot/delegated mode, < 3 daughters, >= 4 awake adults, wood >= 180, steel >= 120, meal >= 40, silver >= 180; pays exact real costs via foundDaughterColony with 100% atomic rollback).
  if (directives.found_daughter_colony !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Chartering a Daughter Colony requires living colonists.');
    } else {
      const rawFound = directives.found_daughter_colony;
      let requestedSpec: DaughterColonySpecialization | undefined;
      let validFoundPayload = false;
      if (rawFound === true) {
        validFoundPayload = true;
      } else if (isValidDaughterSpecialization(rawFound)) {
        validFoundPayload = true;
        requestedSpec = rawFound;
      } else if (isPlainObject(rawFound)) {
        const keysOk = Object.keys(rawFound).every(k => k === 'specialization');
        const specOk =
          rawFound.specialization === undefined ||
          isValidDaughterSpecialization(rawFound.specialization);
        if (keysOk && specOk) {
          validFoundPayload = true;
          requestedSpec = rawFound.specialization as DaughterColonySpecialization | undefined;
        }
      }

      if (!validFoundPayload) {
        rejected.push('Invalid found_daughter_colony payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        const delegatedMode =
          handsFreeActive(s) &&
          (s.autopilot?.enabled === true || s.autonomy?.policy?.mode === 'delegate') &&
          s.autonomy?.policy?.mode !== 'manual';

        if (currentDay < LEADER_FOUND_DAUGHTER_MIN_DAY) {
          rejected.push(
            `Frontier Daughter Colonies unlock on Day ${LEADER_FOUND_DAUGHTER_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else if (!delegatedMode) {
          rejected.push('Founding a Daughter Colony requires Autopilot or delegated mode.');
        } else {
          const readRes = readWave50OffworldReadOnly(s);
          const offworld = readRes.state;
          const awakeAdults = s.pawns
            .filter(
              p =>
                local(p) &&
                !p.downed &&
                !p.drafted &&
                p.mentalBreakUntil <= s.gameTime &&
                p.isYouth !== true &&
                !(typeof p.age === 'number' && p.age < 18) &&
                p.job.type !== 'sleep',
            )
            .sort((a, b) => a.id.localeCompare(b.id));

          if (offworld.daughterColonies.length >= LEADER_FOUND_DAUGHTER_MAX_ACTIVE) {
            rejected.push(
              `Maximum of ${LEADER_FOUND_DAUGHTER_MAX_ACTIVE} active Daughter Colonies already established.`,
            );
          } else if (awakeAdults.length < LEADER_FOUND_DAUGHTER_MIN_ADULTS) {
            rejected.push(
              `Founding a Daughter Colony requires at least ${LEADER_FOUND_DAUGHTER_MIN_ADULTS} awake adult colonists (${awakeAdults.length} ready).`,
            );
          } else {
            const activeFounderIds = new Set<string>();
            for (const c of offworld.daughterColonies) {
              for (const f of c.founders) activeFounderIds.add(f.id);
            }
            const availableFounders = awakeAdults.filter(p => !activeFounderIds.has(p.id));
            if (availableFounders.length === 0) {
              rejected.push('All awake adult colonists are already assigned as Daughter Colony founders.');
            } else {
              const woodBefore = Number(s.resources.wood ?? 0);
              const steelBefore = Number(s.resources.steel ?? 0);
              const mealBefore = Number(s.resources.meal ?? 0);
              const silverBefore = Number(s.resources.silver ?? 0);
              const rawFoodBefore = Number(s.resources.raw_food ?? 0);
              const stoneBefore = Number(s.resources.stone ?? 0);
              const compBefore = Number(s.resources.component ?? 0);
              const chemfuelBefore = Number(s.resources.chemfuel ?? 0);

              const haveWood = Math.max(0, Math.floor(woodBefore));
              const haveSteel = Math.max(0, Math.floor(steelBefore));
              const haveMeal = Math.max(0, Math.floor(mealBefore));
              const haveSilver = Math.max(0, Math.floor(silverBefore));
              const haveRawFood = Math.max(0, Math.floor(rawFoodBefore));

              if (
                haveWood < LEADER_FOUND_DAUGHTER_MIN_WOOD ||
                haveSteel < LEADER_FOUND_DAUGHTER_MIN_STEEL ||
                haveMeal < LEADER_FOUND_DAUGHTER_MIN_MEAL ||
                haveSilver < LEADER_FOUND_DAUGHTER_MIN_SILVER
              ) {
                rejected.push(
                  `Insufficient safe reserves to charter a Daughter Colony (need Wood >= ${LEADER_FOUND_DAUGHTER_MIN_WOOD}, Steel >= ${LEADER_FOUND_DAUGHTER_MIN_STEEL}, Meals >= ${LEADER_FOUND_DAUGHTER_MIN_MEAL}, Silver >= ${LEADER_FOUND_DAUGHTER_MIN_SILVER}).`,
                );
              } else {
                const canAffordSpec = (specId: DaughterColonySpecialization): boolean => {
                  const cost = DAUGHTER_COLONY_CATALOG[specId].foundingCost;
                  return (
                    haveWood >= (cost.wood ?? 0) &&
                    haveSteel >= (cost.steel ?? 0) &&
                    haveMeal >= (cost.meal ?? 0) &&
                    haveSilver >= (cost.silver ?? 0)
                  );
                };
                const hasElectricityOrAlien =
                  Boolean(s.research?.unlocked?.electricity) ||
                  readWave49AlienAscensionReadOnly(s).unlockedTechs.length > 0 ||
                  getAlienPhysicalGridSummary(s).totalAlienMachinesBuilt > 0;
                const existingSpecs = new Set(offworld.daughterColonies.map(c => c.specialization));

                let chosenSpec: DaughterColonySpecialization;
                if (requestedSpec) {
                  chosenSpec = requestedSpec;
                } else if (haveSteel < 180) {
                  chosenSpec = 'mining_outpost';
                } else if (haveRawFood < 35) {
                  chosenSpec = 'agrarian_breadbasket';
                } else if (hasElectricityOrAlien && canAffordSpec('xeno_research_citadel')) {
                  chosenSpec = 'xeno_research_citadel';
                } else if (!existingSpecs.has('mining_outpost') && canAffordSpec('mining_outpost')) {
                  chosenSpec = 'mining_outpost';
                } else if (!existingSpecs.has('agrarian_breadbasket') && canAffordSpec('agrarian_breadbasket')) {
                  chosenSpec = 'agrarian_breadbasket';
                } else {
                  chosenSpec = 'mining_outpost';
                }

                const aug = s as GameState & {
                  livingExpansion?: Record<string, unknown>;
                  wave50Offworld?: unknown;
                };
                const prevLivingExisted = Boolean(aug.livingExpansion);
                const prevOffworldEntry = aug.livingExpansion?.offworld;
                const prevWave50Entry = aug.wave50Offworld;

                const rollbackFound = () => {
                  s.resources.wood = woodBefore;
                  s.resources.steel = steelBefore;
                  s.resources.meal = mealBefore;
                  s.resources.silver = silverBefore;
                  s.resources.raw_food = rawFoodBefore;
                  s.resources.stone = stoneBefore;
                  s.resources.component = compBefore;
                  s.resources.chemfuel = chemfuelBefore;
                  if (prevLivingExisted && aug.livingExpansion) {
                    if (prevOffworldEntry === undefined) {
                      delete aug.livingExpansion.offworld;
                    } else {
                      aug.livingExpansion.offworld = prevOffworldEntry;
                    }
                  } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                    delete aug.livingExpansion;
                  }
                  if (prevWave50Entry === undefined) {
                    delete aug.wave50Offworld;
                  } else {
                    aug.wave50Offworld = prevWave50Entry;
                  }
                };

                try {
                  const supplies = createColonySupplyPool({
                    wood: haveWood,
                    steel: haveSteel,
                    stone: Math.floor(stoneBefore),
                    raw_food: haveRawFood,
                    meal: haveMeal,
                    cloth: 0,
                    silver: haveSilver,
                    component: Math.floor(compBefore),
                    chemfuel: Math.floor(chemfuelBefore),
                  });
                  const leadFounder = availableFounders[0];
                  const foundRes = foundDaughterColony(offworld, {
                    day: currentDay,
                    specialization: chosenSpec,
                    founders: [
                      {
                        id: leadFounder.id,
                        name: leadFounder.name,
                        isAdult: true,
                      },
                    ],
                    supplies,
                  });

                  if (!foundRes.ok || !foundRes.colony) {
                    rollbackFound();
                    const safeReason =
                      sanitizeCouncilText(foundRes.reason || 'Insufficient founding supplies', 96, meta?.secrets) ||
                      'Insufficient founding supplies';
                    rejected.push(`Daughter Colony charter rejected: ${safeReason}`);
                  } else {
                    const woodCost = Math.max(0, Math.floor(foundRes.costPaid.wood ?? 0));
                    const steelCost = Math.max(0, Math.floor(foundRes.costPaid.steel ?? 0));
                    const mealCost = Math.max(0, Math.floor(foundRes.costPaid.meal ?? 0));
                    const silverCost = Math.max(0, Math.floor(foundRes.costPaid.silver ?? 0));
                    const compCost = Math.max(0, Math.floor(foundRes.costPaid.component ?? 0));

                    s.resources.wood = Math.max(0, Math.round((woodBefore - woodCost) * 100) / 100);
                    s.resources.steel = Math.max(0, Math.round((steelBefore - steelCost) * 100) / 100);
                    s.resources.meal = Math.max(0, Math.round((mealBefore - mealCost) * 100) / 100);
                    s.resources.silver = Math.max(0, Math.round((silverBefore - silverCost) * 100) / 100);
                    if (compCost > 0) {
                      s.resources.component = Math.max(0, Math.round((compBefore - compCost) * 100) / 100);
                    }

                    persistWave50OffworldCompact(s, offworld, readRes.rawFormat);

                    const specName = DAUGHTER_COLONY_CATALOG[foundRes.colony.specialization].name;
                    const safeColonyName =
                      sanitizeCouncilText(foundRes.colony.name.replace(/_/g, ' '), 28, meta?.secrets) ||
                      specName;
                    const label = `Chartered ${safeColonyName} (${specName}, -${woodCost} Wood, -${steelCost} Steel, -${mealCost} Meals, -${silverCost} Silver)`;
                    daughterColonyFounded = label;
                    next.lastDaughterColonyFoundedOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`Daughter Colony: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-found-daughter-${foundRes.colony.id}-d${currentDay}`,
                      `Leader Frontier Charter: ${safeColonyName}`,
                      `Chartered ${safeColonyName} as our new ${specName}!`,
                      label,
                    );
                  }
                } catch {
                  rollbackFound();
                  rejected.push('Daughter Colony charter failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  let peaceSummitConvened: string | undefined;
  let counterEnvoyDispatched: string | undefined;
  let townFestivalHosted: string | undefined;

  // Wave 53A: Leader-only convene_peace_summit directive (Day >= 14, active Crusade Ultimatum or hostile Rival Empire, safe reserves silver >= 90 & meal >= 18; executes convenePeaceSummit with exact atomic debit/rollback and compact { v: 1, d, p } persistence).
  if (directives.convene_peace_summit !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Convening a Peace Summit requires living colonists.');
    } else {
      const rawSummit = directives.convene_peace_summit;
      let requestedEmpireId: RivalEmpireId | undefined;
      let validSummitPayload = false;
      if (rawSummit === true) {
        validSummitPayload = true;
      } else if (isValidRivalEmpireId(rawSummit)) {
        validSummitPayload = true;
        requestedEmpireId = rawSummit;
      } else if (isPlainObject(rawSummit)) {
        const keysOk = Object.keys(rawSummit).every(k => k === 'empireId');
        const idOk = rawSummit.empireId === undefined || isValidRivalEmpireId(rawSummit.empireId);
        if (keysOk && idOk) {
          validSummitPayload = true;
          requestedEmpireId = rawSummit.empireId as RivalEmpireId | undefined;
        }
      }

      if (!validSummitPayload) {
        rejected.push('Invalid Peace Summit payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_PEACE_SUMMIT_MIN_DAY) {
          rejected.push(
            `Rival Empire Peace Summits unlock on Day ${LEADER_PEACE_SUMMIT_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const readGeo = readWave53GeopoliticsReadOnly(s);
          const geo = readGeo.state;
          const marchingRaidEmpires = new Set(geo.activeRaidAlerts.map(r => r.empireId));
          const sortedUltimatums = [...geo.activeUltimatums]
            .filter(u => !marchingRaidEmpires.has(u.empireId))
            .sort(
              (a, b) =>
                a.deadlineDay - b.deadlineDay ||
                b.projectedRaidStrength - a.projectedRaidStrength ||
                a.empireId.localeCompare(b.empireId),
            );
          const hostileEmpires = [...geo.empires]
            .filter(
              e =>
                !marchingRaidEmpires.has(e.id) &&
                (e.stance === 'crusade' || e.stance === 'hostile'),
            )
            .sort(
              (a, b) =>
                a.relation - b.relation ||
                b.militaryStrength - a.militaryStrength ||
                a.id.localeCompare(b.id),
            );

          let targetEmpireId: RivalEmpireId | undefined;
          let targetRejectReason: string | undefined;
          if (requestedEmpireId) {
            const emp = geo.empires.find(e => e.id === requestedEmpireId);
            const hasUlt = geo.activeUltimatums.some(u => u.empireId === requestedEmpireId);
            const isHostile = Boolean(emp && (emp.stance === 'hostile' || emp.stance === 'crusade'));
            if (!emp || (!hasUlt && !isHostile)) {
              const name = emp ? emp.name : RIVAL_EMPIRE_CATALOG[requestedEmpireId].name;
              targetRejectReason = `${name} has no active Crusade Ultimatum or hostile stance requiring a Peace Summit.`;
            } else {
              targetEmpireId = requestedEmpireId;
            }
          } else {
            targetEmpireId = sortedUltimatums[0]?.empireId ?? hostileEmpires[0]?.id;
            if (!targetEmpireId) {
              targetRejectReason =
                'No active Crusade Ultimatum or hostile Rival Empire requires a Peace Summit.';
            }
          }

          if (!targetEmpireId) {
            rejected.push(targetRejectReason ?? 'No eligible Rival Empire for a Peace Summit.');
          } else {
            const silverBefore = Number(s.resources.silver ?? 0);
            const mealBefore = Number(s.resources.meal ?? 0);
            const steelBefore = Number(s.resources.steel ?? 0);
            const woodBefore = Number(s.resources.wood ?? 0);
            const haveSilver = Math.max(0, Math.floor(silverBefore));
            const haveMeal = Math.max(0, Math.floor(mealBefore));
            const haveSteel = Math.max(0, Math.floor(steelBefore));
            const haveWood = Math.max(0, Math.floor(woodBefore));

            if (
              haveSilver < LEADER_PEACE_SUMMIT_MIN_SILVER ||
              haveMeal < LEADER_PEACE_SUMMIT_MIN_MEAL
            ) {
              rejected.push(
                `Insufficient safe reserves to convene a Peace Summit (need Silver >= ${LEADER_PEACE_SUMMIT_MIN_SILVER}, Meals >= ${LEADER_PEACE_SUMMIT_MIN_MEAL}).`,
              );
            } else {
              const localCrew53 = s.pawns.filter(local);
              const pawnSnapshots = localCrew53.map(p => ({
                pawn: p,
                mood: p.mood,
                thoughts: p.thoughts.map(th => ({ ...th })),
              }));
              const aug = s as GameState & {
                livingExpansion?: Record<string, unknown>;
                wave53RivalGeopolitics?: unknown;
              };
              const prevLivingExisted = Boolean(aug.livingExpansion);
              const prevGeoEntry = aug.livingExpansion?.rivalGeopolitics;
              const prevWave53GeoEntry = aug.wave53RivalGeopolitics;

              const rollbackSummit = () => {
                s.resources.silver = silverBefore;
                s.resources.meal = mealBefore;
                s.resources.steel = steelBefore;
                s.resources.wood = woodBefore;
                for (const snap of pawnSnapshots) {
                  snap.pawn.mood = snap.mood;
                  snap.pawn.thoughts = snap.thoughts;
                }
                if (prevLivingExisted && aug.livingExpansion) {
                  if (prevGeoEntry === undefined) {
                    delete aug.livingExpansion.rivalGeopolitics;
                  } else {
                    aug.livingExpansion.rivalGeopolitics = prevGeoEntry;
                  }
                } else if (
                  !prevLivingExisted &&
                  aug.livingExpansion &&
                  Object.keys(aug.livingExpansion).length <= 1
                ) {
                  delete aug.livingExpansion;
                }
                if (prevWave53GeoEntry === undefined) {
                  delete aug.wave53RivalGeopolitics;
                } else {
                  aug.wave53RivalGeopolitics = prevWave53GeoEntry;
                }
              };

              try {
                const supplies = createGeopoliticsSupplyPool({
                  silver: haveSilver,
                  meal: haveMeal,
                  steel: haveSteel,
                  books: Math.floor(haveWood / LEADER_COUNTER_BOOK_WOOD_COST),
                });
                const summitRes = convenePeaceSummit(geo, targetEmpireId, supplies, currentDay);
                if (!summitRes.ok) {
                  rollbackSummit();
                  const safeReason =
                    sanitizeCouncilText(summitRes.reason.replace(/_/g, ' '), 96, meta?.secrets) ||
                    'Peace Summit supplies insufficient';
                  rejected.push(`Peace Summit rejected: ${safeReason}`);
                } else {
                  const silverCost = Math.max(0, Math.floor(summitRes.costPaid.silver ?? 0));
                  const mealCost = Math.max(0, Math.floor(summitRes.costPaid.meal ?? 0));
                  const steelCost = Math.max(0, Math.floor(summitRes.costPaid.steel ?? 0));

                  s.resources.silver = Math.max(0, Math.round((silverBefore - silverCost) * 100) / 100);
                  s.resources.meal = Math.max(0, Math.round((mealBefore - mealCost) * 100) / 100);
                  if (steelCost > 0) {
                    s.resources.steel = Math.max(0, Math.round((steelBefore - steelCost) * 100) / 100);
                  }

                  persistWave53GeopoliticsCompact(s, geo);

                  if (summitRes.moodDelta > 0) {
                    const moodGain = Math.min(6, Math.floor(summitRes.moodDelta));
                    for (const member of localCrew53) {
                      if (member.downed) continue;
                      member.mood = Math.max(0, Math.min(100, Math.round((member.mood ?? 65) + moodGain)));
                      addThought(
                        member,
                        'peace_summit_relief',
                        'Peace Summit Accord',
                        moodGain,
                        SECONDS_PER_DAY * 1.5,
                        s.gameTime,
                      );
                    }
                  }

                  const empireName = RIVAL_EMPIRE_CATALOG[targetEmpireId].name;
                  const stanceLabel = summitRes.newStance
                    ? DIPLOMATIC_STANCE_LABELS[summitRes.newStance]
                    : 'Neutral';
                  const label = `Convened Peace Summit with ${empireName} (${stanceLabel}, -${silverCost} Silver, -${mealCost} Meals)`;
                  peaceSummitConvened = label;
                  next.lastPeaceSummitOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                  applied.push(`Peace Summit: ${label}`);
                  changed = true;
                  emitLeaderOrder(
                    `council-peace-summit-${targetEmpireId.replace(/_/g, '-')}-d${currentDay}`,
                    `Leader Peace Summit: ${empireName}`,
                    `Peace Summit with ${empireName} restored ${stanceLabel} frontier ties!`,
                    summitRes.chronicleEntry || label,
                  );
                }
              } catch {
                rollbackSummit();
                rejected.push('Peace Summit failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  // Wave 53B: Leader-only counter_crusade_envoy directive (Day >= 14, active Missionary wave or friendly Rival Empire for Counter-Coalition, safe reserves silver >= 75 & steel >= 40; runs dispatchCounterMissionary or forgeCounterCoalition with exact atomic debit/rollback and compact { v: 1, d, p } persistence).
  if (directives.counter_crusade_envoy !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Dispatching a Counter-Crusade Envoy requires living colonists.');
    } else {
      const rawEnvoy = directives.counter_crusade_envoy;
      let requestedMode: 'auto' | 'missionary' | 'coalition' = 'auto';
      let requestedEmpireId: RivalEmpireId | undefined;
      let requestedApproach: MissionaryResponseMode = 'counter_debate';
      let validEnvoyPayload = false;

      if (rawEnvoy === true) {
        validEnvoyPayload = true;
      } else if (rawEnvoy === 'missionary' || rawEnvoy === 'coalition') {
        validEnvoyPayload = true;
        requestedMode = rawEnvoy;
      } else if (isValidRivalEmpireId(rawEnvoy)) {
        validEnvoyPayload = true;
        requestedEmpireId = rawEnvoy;
      } else if (isPlainObject(rawEnvoy)) {
        const keysOk = Object.keys(rawEnvoy).every(
          k => k === 'mode' || k === 'empireId' || k === 'approach',
        );
        const modeOk =
          rawEnvoy.mode === undefined ||
          rawEnvoy.mode === 'auto' ||
          rawEnvoy.mode === 'missionary' ||
          rawEnvoy.mode === 'coalition';
        const empOk = rawEnvoy.empireId === undefined || isValidRivalEmpireId(rawEnvoy.empireId);
        const appOk =
          rawEnvoy.approach === undefined || isValidMissionaryResponseMode(rawEnvoy.approach);
        if (keysOk && modeOk && empOk && appOk) {
          validEnvoyPayload = true;
          if (
            rawEnvoy.mode === 'auto' ||
            rawEnvoy.mode === 'missionary' ||
            rawEnvoy.mode === 'coalition'
          ) {
            requestedMode = rawEnvoy.mode;
          }
          if (isValidRivalEmpireId(rawEnvoy.empireId)) {
            requestedEmpireId = rawEnvoy.empireId;
          }
          if (isValidMissionaryResponseMode(rawEnvoy.approach)) {
            requestedApproach = rawEnvoy.approach;
          }
        }
      }

      if (!validEnvoyPayload) {
        rejected.push('Invalid Counter-Crusade Envoy payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_COUNTER_ENVOY_MIN_DAY) {
          rejected.push(
            `Counter-Crusade Envoys unlock on Day ${LEADER_COUNTER_ENVOY_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const readGeo = readWave53GeopoliticsReadOnly(s);
          const geo = readGeo.state;
          const sortedMissionaries = [...geo.activeMissionaries].sort(
            (a, b) =>
              a.expiresDay - b.expiresDay ||
              b.intensity - a.intensity ||
              a.id.localeCompare(b.id),
          );
          const eligibleAllies = [...geo.empires]
            .filter(
              e =>
                e.coalitionId !== COUNTER_COALITION_BLOC_ID &&
                e.stance !== 'crusade' &&
                !geo.activeUltimatums.some(u => u.empireId === e.id) &&
                e.relation >= COUNTER_COALITION_MIN_RELATION,
            )
            .sort(
              (a, b) =>
                b.militaryStrength - a.militaryStrength ||
                b.relation - a.relation ||
                a.id.localeCompare(b.id),
            );

          let resolvedKind: 'missionary' | 'coalition' | null = null;
          let targetEmpireId: RivalEmpireId | undefined;
          let targetRejectReason: string | undefined;

          if (requestedMode === 'missionary') {
            const wave = requestedEmpireId
              ? sortedMissionaries.find(m => m.empireId === requestedEmpireId)
              : sortedMissionaries[0];
            if (wave) {
              resolvedKind = 'missionary';
              targetEmpireId = wave.empireId;
            } else {
              targetRejectReason = 'No active Ideoligion Missionary wave to counter.';
            }
          } else if (requestedMode === 'coalition') {
            const ally = requestedEmpireId
              ? eligibleAllies.find(e => e.id === requestedEmpireId)
              : eligibleAllies[0];
            if (ally) {
              resolvedKind = 'coalition';
              targetEmpireId = ally.id;
            } else {
              targetRejectReason =
                'No friendly Rival Empire meets the +20 relation requirement for a Counter-Coalition Pact.';
            }
          } else if (requestedEmpireId) {
            const wave = sortedMissionaries.find(m => m.empireId === requestedEmpireId);
            const ally = eligibleAllies.find(e => e.id === requestedEmpireId);
            if (wave) {
              resolvedKind = 'missionary';
              targetEmpireId = wave.empireId;
            } else if (ally) {
              resolvedKind = 'coalition';
              targetEmpireId = ally.id;
            } else {
              targetRejectReason = `${RIVAL_EMPIRE_CATALOG[requestedEmpireId].name} has neither an active Missionary wave nor eligible Counter-Coalition standing.`;
            }
          } else if (sortedMissionaries.length > 0) {
            resolvedKind = 'missionary';
            targetEmpireId = sortedMissionaries[0].empireId;
          } else if (eligibleAllies.length > 0) {
            resolvedKind = 'coalition';
            targetEmpireId = eligibleAllies[0].id;
          } else {
            targetRejectReason =
              'No active Missionary wave or friendly Rival Empire is available for Counter-Crusade diplomacy.';
          }

          if (!resolvedKind || !targetEmpireId) {
            rejected.push(targetRejectReason ?? 'No eligible target for Counter-Crusade Envoy.');
          } else {
            const silverBefore = Number(s.resources.silver ?? 0);
            const steelBefore = Number(s.resources.steel ?? 0);
            const woodBefore = Number(s.resources.wood ?? 0);
            const mealBefore = Number(s.resources.meal ?? 0);
            const haveSilver = Math.max(0, Math.floor(silverBefore));
            const haveSteel = Math.max(0, Math.floor(steelBefore));
            const haveWood = Math.max(0, Math.floor(woodBefore));
            const haveMeal = Math.max(0, Math.floor(mealBefore));

            if (
              haveSilver < LEADER_COUNTER_ENVOY_MIN_SILVER ||
              haveSteel < LEADER_COUNTER_ENVOY_MIN_STEEL
            ) {
              rejected.push(
                `Insufficient safe reserves for Counter-Crusade Envoy (need Silver >= ${LEADER_COUNTER_ENVOY_MIN_SILVER}, Steel >= ${LEADER_COUNTER_ENVOY_MIN_STEEL}).`,
              );
            } else {
              const localCrew53 = s.pawns.filter(local);
              const pawnSnapshots = localCrew53.map(p => ({
                pawn: p,
                mood: p.mood,
                thoughts: p.thoughts.map(th => ({ ...th })),
              }));
              const aug = s as GameState & {
                livingExpansion?: Record<string, unknown>;
                wave53RivalGeopolitics?: unknown;
              };
              const prevLivingExisted = Boolean(aug.livingExpansion);
              const prevGeoEntry = aug.livingExpansion?.rivalGeopolitics;
              const prevWave53GeoEntry = aug.wave53RivalGeopolitics;

              const rollbackEnvoy = () => {
                s.resources.silver = silverBefore;
                s.resources.steel = steelBefore;
                s.resources.wood = woodBefore;
                s.resources.meal = mealBefore;
                for (const snap of pawnSnapshots) {
                  snap.pawn.mood = snap.mood;
                  snap.pawn.thoughts = snap.thoughts;
                }
                if (prevLivingExisted && aug.livingExpansion) {
                  if (prevGeoEntry === undefined) {
                    delete aug.livingExpansion.rivalGeopolitics;
                  } else {
                    aug.livingExpansion.rivalGeopolitics = prevGeoEntry;
                  }
                } else if (
                  !prevLivingExisted &&
                  aug.livingExpansion &&
                  Object.keys(aug.livingExpansion).length <= 1
                ) {
                  delete aug.livingExpansion;
                }
                if (prevWave53GeoEntry === undefined) {
                  delete aug.wave53RivalGeopolitics;
                } else {
                  aug.wave53RivalGeopolitics = prevWave53GeoEntry;
                }
              };

              try {
                const supplies = createGeopoliticsSupplyPool({
                  silver: haveSilver,
                  meal: haveMeal,
                  steel: haveSteel,
                  books: Math.floor(haveWood / LEADER_COUNTER_BOOK_WOOD_COST),
                });
                const actionRes =
                  resolvedKind === 'missionary'
                    ? dispatchCounterMissionary(
                        geo,
                        targetEmpireId,
                        supplies,
                        currentDay,
                        requestedApproach,
                      )
                    : forgeCounterCoalition(geo, targetEmpireId, supplies, currentDay);

                if (!actionRes.ok) {
                  rollbackEnvoy();
                  const safeReason =
                    sanitizeCouncilText(actionRes.reason.replace(/_/g, ' '), 96, meta?.secrets) ||
                    'Insufficient diplomatic supplies';
                  rejected.push(`Counter-Crusade Envoy rejected: ${safeReason}`);
                } else {
                  const silverCost = Math.max(0, Math.floor(actionRes.costPaid.silver ?? 0));
                  const steelCost = Math.max(0, Math.floor(actionRes.costPaid.steel ?? 0));
                  const booksCost = Math.max(0, Math.floor(actionRes.costPaid.books ?? 0));
                  const woodCost = booksCost * LEADER_COUNTER_BOOK_WOOD_COST;

                  s.resources.silver = Math.max(0, Math.round((silverBefore - silverCost) * 100) / 100);
                  if (steelCost > 0) {
                    s.resources.steel = Math.max(0, Math.round((steelBefore - steelCost) * 100) / 100);
                  }
                  if (woodCost > 0) {
                    s.resources.wood = Math.max(0, Math.round((woodBefore - woodCost) * 100) / 100);
                  }

                  persistWave53GeopoliticsCompact(s, geo);

                  if (actionRes.moodDelta > 0) {
                    const moodGain = Math.min(6, Math.floor(actionRes.moodDelta));
                    for (const member of localCrew53) {
                      if (member.downed) continue;
                      member.mood = Math.max(0, Math.min(100, Math.round((member.mood ?? 65) + moodGain)));
                      addThought(
                        member,
                        resolvedKind === 'missionary'
                          ? 'counter_missionary_pride'
                          : 'counter_coalition_pact',
                        resolvedKind === 'missionary'
                          ? 'Scholarly Envoy Debate'
                          : 'Counter-Coalition Pact',
                        moodGain,
                        SECONDS_PER_DAY * 1.5,
                        s.gameTime,
                      );
                    }
                  }

                  const empireName = RIVAL_EMPIRE_CATALOG[targetEmpireId].name;
                  const label =
                    resolvedKind === 'missionary'
                      ? `Dispatched scholarly envoy to ${empireName} missionaries (-${silverCost} Silver, -${woodCost} Wood for ${booksCost} Book${booksCost === 1 ? '' : 's'})`
                      : `Forged Counter-Coalition Pact with ${empireName} (deterrence ${actionRes.counterCoalitionDeterrenceAfter}%, -${silverCost} Silver, -${steelCost} Steel)`;
                  counterEnvoyDispatched = label;
                  next.lastCounterEnvoyOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                  applied.push(`Counter-Crusade Envoy: ${label}`);
                  changed = true;
                  emitLeaderOrder(
                    `council-counter-envoy-${resolvedKind}-${targetEmpireId.replace(/_/g, '-')}-d${currentDay}`,
                    resolvedKind === 'missionary'
                      ? `Leader Scholarly Envoy: ${empireName}`
                      : `Leader Counter-Coalition Pact: ${empireName}`,
                    resolvedKind === 'missionary'
                      ? `Answered ${empireName} missionaries with reasoned frontier debate!`
                      : `${empireName} joined our Frontier Counter-Coalition Pact!`,
                    actionRes.chronicleEntry || label,
                  );
                }
              } catch {
                rollbackEnvoy();
                rejected.push('Counter-Crusade Envoy failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  // Wave 53C: Leader-only host_town_festival directive (Day >= 8, no active festival today, safe surplus meal >= 24, wood >= 60, silver >= 65; hosts seasonal Grand Festival or milestone ceremony via hostTownFestival with exact atomic debit/rollback and compact { v: 1, d, p } persistence).
  if (directives.host_town_festival !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Hosting a Grand Town Festival requires living colonists.');
    } else {
      const rawFest = directives.host_town_festival;
      let requestedFestivalId: TownFestivalId | undefined;
      let validFestPayload = false;
      if (rawFest === true) {
        validFestPayload = true;
      } else if (isValidTownFestivalId(rawFest)) {
        validFestPayload = true;
        requestedFestivalId = rawFest;
      } else if (isPlainObject(rawFest)) {
        const keysOk = Object.keys(rawFest).every(k => k === 'festivalId');
        const idOk = rawFest.festivalId === undefined || isValidTownFestivalId(rawFest.festivalId);
        if (keysOk && idOk) {
          validFestPayload = true;
          requestedFestivalId = rawFest.festivalId as TownFestivalId | undefined;
        }
      }

      if (!validFestPayload) {
        rejected.push('Invalid Town Festival payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_TOWN_FESTIVAL_MIN_DAY) {
          rejected.push(
            `Grand Town Festivals unlock on Day ${LEADER_TOWN_FESTIVAL_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const readTown = readWave53TownMemoirsReadOnly(s);
          const town = readTown.state;

          if (town.activeFestival && town.activeFestival.endsOnDay >= currentDay) {
            rejected.push(`${town.activeFestival.name} is already underway today.`);
          } else {
            const mealBefore = Number(s.resources.meal ?? 0);
            const woodBefore = Number(s.resources.wood ?? 0);
            const silverBefore = Number(s.resources.silver ?? 0);
            const haveMeal = Math.max(0, Math.floor(mealBefore));
            const haveWood = Math.max(0, Math.floor(woodBefore));
            const haveSilver = Math.max(0, Math.floor(silverBefore));

            if (
              haveMeal < LEADER_TOWN_FESTIVAL_MIN_MEAL ||
              haveWood < LEADER_TOWN_FESTIVAL_MIN_WOOD ||
              haveSilver < LEADER_TOWN_FESTIVAL_MIN_SILVER
            ) {
              rejected.push(
                `Insufficient safe surplus to host a Grand Town Festival (need Meals >= ${LEADER_TOWN_FESTIVAL_MIN_MEAL}, Wood >= ${LEADER_TOWN_FESTIVAL_MIN_WOOD}, Silver >= ${LEADER_TOWN_FESTIVAL_MIN_SILVER}).`,
              );
            } else {
              const currentSeason = resolveWave53TownSeason(s, currentDay);
              const localCrew53 = s.pawns.filter(local);
              const awakeCrew = localCrew53.filter(p => !p.downed && p.job.type !== 'sleep');
              const party =
                awakeCrew.length > 0
                  ? awakeCrew
                  : localCrew53.filter(p => !p.downed).length > 0
                    ? localCrew53.filter(p => !p.downed)
                    : localCrew53;
              const participants = party.map(p => ({ id: p.id, name: p.name }));
              const festivalOpts = {
                day: currentDay,
                season: currentSeason,
                participants,
                colonyPopulation: localCrew53.length,
                colonyName: s.colonyName,
              };
              const supplies = createTownFestivalSupplyPool({
                meal: haveMeal,
                wood: haveWood,
                silver: haveSilver,
              });

              let chosenFestivalId: TownFestivalId;
              if (requestedFestivalId) {
                chosenFestivalId = requestedFestivalId;
              } else {
                const seasonalId = getSeasonalFestivalForSeason(currentSeason);
                if (canHostTownFestival(town, seasonalId, supplies, festivalOpts).canHost) {
                  chosenFestivalId = seasonalId;
                } else {
                  const fallbackMilestone = MILESTONE_CEREMONY_IDS.find(
                    id => canHostTownFestival(town, id, supplies, festivalOpts).canHost,
                  );
                  chosenFestivalId = fallbackMilestone ?? seasonalId;
                }
              }

              const pawnSnapshots = localCrew53.map(p => ({
                pawn: p,
                mood: p.mood,
                joy: p.joy,
                thoughts: p.thoughts.map(th => ({ ...th })),
              }));
              const aug = s as GameState & {
                livingExpansion?: Record<string, unknown>;
                wave53TownMemoirs?: unknown;
              };
              const prevLivingExisted = Boolean(aug.livingExpansion);
              const prevTownEntry = aug.livingExpansion?.townMemoirs;
              const prevWave53TownEntry = aug.wave53TownMemoirs;

              const rollbackFestival = () => {
                s.resources.meal = mealBefore;
                s.resources.wood = woodBefore;
                s.resources.silver = silverBefore;
                for (const snap of pawnSnapshots) {
                  snap.pawn.mood = snap.mood;
                  snap.pawn.joy = snap.joy;
                  snap.pawn.thoughts = snap.thoughts;
                }
                if (prevLivingExisted && aug.livingExpansion) {
                  if (prevTownEntry === undefined) {
                    delete aug.livingExpansion.townMemoirs;
                  } else {
                    aug.livingExpansion.townMemoirs = prevTownEntry;
                  }
                } else if (
                  !prevLivingExisted &&
                  aug.livingExpansion &&
                  Object.keys(aug.livingExpansion).length <= 1
                ) {
                  delete aug.livingExpansion;
                }
                if (prevWave53TownEntry === undefined) {
                  delete aug.wave53TownMemoirs;
                } else {
                  aug.wave53TownMemoirs = prevWave53TownEntry;
                }
              };

              try {
                const festRes = hostTownFestival(town, chosenFestivalId, supplies, festivalOpts);
                if (!festRes.ok) {
                  rollbackFestival();
                  const safeReason =
                    sanitizeCouncilText(festRes.reason.replace(/_/g, ' '), 96, meta?.secrets) ||
                    'Festival requirements not met';
                  rejected.push(`Town Festival rejected: ${safeReason}`);
                } else {
                  const mealCost = Math.max(0, Math.floor(festRes.costPaid.meal));
                  const woodCost = Math.max(0, Math.floor(festRes.costPaid.wood));
                  const silverCost = Math.max(0, Math.floor(festRes.costPaid.silver));

                  s.resources.meal = Math.max(0, Math.round((mealBefore - mealCost) * 100) / 100);
                  s.resources.wood = Math.max(0, Math.round((woodBefore - woodCost) * 100) / 100);
                  s.resources.silver = Math.max(0, Math.round((silverBefore - silverCost) * 100) / 100);

                  persistWave53TownMemoirsCompact(s, town);

                  const moodDelta = Math.min(
                    MAX_FESTIVAL_MORALE_BOOST,
                    Math.max(1, Math.floor(festRes.effectiveMoraleApplied || festRes.moraleBoost)),
                  );
                  for (const member of party) {
                    member.mood = Math.max(0, Math.min(100, Math.round((member.mood ?? 65) + moodDelta)));
                    member.joy = Math.max(0, Math.min(100, Math.round((member.joy ?? 75) + 6)));
                    addThought(
                      member,
                      'town_grand_festival',
                      festRes.festivalName,
                      festRes.moraleBoost,
                      SECONDS_PER_DAY * 1.5,
                      s.gameTime,
                    );
                  }

                  const festName = TOWN_FESTIVAL_CATALOG[chosenFestivalId].name;
                  const label = `Hosted ${festName} (+${festRes.moraleBoost} mood, -${mealCost} Meals, -${woodCost} Wood, -${silverCost} Silver)`;
                  townFestivalHosted = label;
                  next.lastTownFestivalOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                  applied.push(`Town Festival: ${label}`);
                  changed = true;
                  emitLeaderOrder(
                    `council-town-festival-${chosenFestivalId.replace(/_/g, '-')}-d${currentDay}`,
                    `Leader Grand Celebration: ${festName}`,
                    `The town square glows for our ${festName}!`,
                    festRes.chronicleEntry || label,
                  );
                }
              } catch {
                rollbackFestival();
                rejected.push('Grand Town Festival failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  // Wave 62A: Leader-only tend_disease_outbreak directive (Day >= 8, spends 1 real Medicine to tend most critical sick colonist with best doctor + Hospital Bed / Vitals Monitor / Clean Room boost, atomic rollback, compact <=900 B persistence).
  let diseaseOutbreakTended: string | undefined;
  let bionicImplantCommissioned: string | undefined;
  let joyVarietyDriveLaunched: string | undefined;

  if (directives.tend_disease_outbreak !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Tending a disease outbreak requires living colonists.');
    } else {
      const rawTend = directives.tend_disease_outbreak;
      let requestedColonistId: string | undefined;
      let requestedColonistName: string | undefined;
      let requestedDiseaseId: DiseaseId | undefined;
      let requestedMedTier: MedicineTier | undefined;
      let validTendPayload = false;

      if (rawTend === true) {
        validTendPayload = true;
      } else if (isValidDiseaseId(rawTend)) {
        validTendPayload = true;
        requestedDiseaseId = rawTend;
      } else if (isPlainObject(rawTend)) {
        const keysOk = Object.keys(rawTend).every(
          k => k === 'colonistId' || k === 'colonistName' || k === 'diseaseId' || k === 'medicineTier',
        );
        const secretBlock = meta?.secrets?.[0];
        const cidOk =
          rawTend.colonistId === undefined || isSafeCouncilString(rawTend.colonistId, 1, 32, secretBlock);
        const cnameOk =
          rawTend.colonistName === undefined || isSafeCouncilString(rawTend.colonistName, 1, 32, secretBlock);
        const didOk = rawTend.diseaseId === undefined || isValidDiseaseId(rawTend.diseaseId);
        const medOk = rawTend.medicineTier === undefined || isValidMedicineTier(rawTend.medicineTier);
        if (keysOk && cidOk && cnameOk && didOk && medOk) {
          validTendPayload = true;
          if (typeof rawTend.colonistId === 'string') requestedColonistId = rawTend.colonistId.trim();
          if (typeof rawTend.colonistName === 'string') requestedColonistName = rawTend.colonistName.trim();
          if (isValidDiseaseId(rawTend.diseaseId)) requestedDiseaseId = rawTend.diseaseId;
          if (isValidMedicineTier(rawTend.medicineTier)) requestedMedTier = rawTend.medicineTier;
        }
      }

      if (!validTendPayload) {
        rejected.push('Invalid Disease Outbreak Tending payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_TEND_OUTBREAK_MIN_DAY) {
          rejected.push(
            `Medical Outbreak Tending directives unlock on Day ${LEADER_TEND_OUTBREAK_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const medRead = readWave62MedQualReadOnly(s);
          const moodRead = readWave62MoodMentalReadOnly(s);
          const localCrew62 = s.pawns.filter(local);
          const localById62 = new Map<string, Pawn>(localCrew62.map(p => [p.id, p]));
          const capableCrew62 = localCrew62.filter(
            p => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime,
          );

          const matchingCases = medRead.persisted
            ? medRead.state.activeCases
                .filter(c => {
                  const patient = localById62.get(c.colonistId);
                  if (!patient || patient.dead) return false;
                  if (requestedDiseaseId && c.diseaseId !== requestedDiseaseId) return false;
                  if (requestedColonistId && c.colonistId !== requestedColonistId) return false;
                  if (
                    requestedColonistName &&
                    patient.name.toLowerCase() !== requestedColonistName.toLowerCase() &&
                    c.colonistName.toLowerCase() !== requestedColonistName.toLowerCase()
                  ) {
                    return false;
                  }
                  return true;
                })
                .sort((a, b) => {
                  const aLethal = DISEASE_CATALOG[a.diseaseId]?.lethal ? 1 : 0;
                  const bLethal = DISEASE_CATALOG[b.diseaseId]?.lethal ? 1 : 0;
                  if (aLethal !== bLethal) return bLethal - aLethal;
                  const aUntended = a.tendRemainingDays <= 0 || a.lastTendedDay < currentDay ? 1 : 0;
                  const bUntended = b.tendRemainingDays <= 0 || b.lastTendedDay < currentDay ? 1 : 0;
                  if (aUntended !== bUntended) return bUntended - aUntended;
                  const gapDiff = b.severity - b.immunity - (a.severity - a.immunity);
                  if (Math.abs(gapDiff) > 1e-6) return gapDiff;
                  if (Math.abs(b.severity - a.severity) > 1e-6) return b.severity - a.severity;
                  return a.colonistId.localeCompare(b.colonistId) || a.diseaseId.localeCompare(b.diseaseId);
                })
            : [];

          if (matchingCases.length === 0) {
            rejected.push('No matching active disease case requires medical tending.');
          } else {
            const medBefore = Number(s.resources.medicine ?? 0);
            const haveMed = Math.max(0, Math.floor(medBefore));
            if (haveMed < LEADER_TEND_OUTBREAK_MEDICINE_COST) {
              rejected.push(
                `Insufficient Medicine to tend outbreak (need >= ${LEADER_TEND_OUTBREAK_MEDICINE_COST} real Medicine).`,
              );
            } else {
              const targetCase = matchingCases[0];
              const patient = localById62.get(targetCase.colonistId);
              const rankedDoctors = [...capableCrew62].sort((a, b) => {
                const aScore =
                  (a.roles.doctor && a.priorities?.doctor !== 0 ? 100 : 0) +
                  (a.id !== targetCase.colonistId ? 50 : 0) +
                  Math.max(0, Math.min(20, Math.floor(a.skills.medical ?? 0)));
                const bScore =
                  (b.roles.doctor && b.priorities?.doctor !== 0 ? 100 : 0) +
                  (b.id !== targetCase.colonistId ? 50 : 0) +
                  Math.max(0, Math.min(20, Math.floor(b.skills.medical ?? 0)));
                if (bScore !== aScore) return bScore - aScore;
                return (b.skills.medical ?? 0) - (a.skills.medical ?? 0) || a.id.localeCompare(b.id);
              });
              const doctor = rankedDoctors[0];
              if (!patient || !doctor) {
                rejected.push('No capable colony medic is available to tend the patient.');
              } else {
                const clinic = detectAdviserClinicBonusesReadOnly(
                  s,
                  moodRead.persisted ? moodRead.state : undefined,
                );
                const idx62 = getColonyIndex(s);
                const hasXenoLab = (idx62.structureTiles.xeno_lab ?? []).some(
                  t => Boolean(t.structure && t.structure.hp > 0 && !t.structure.brokenDown),
                );
                const hasDrugLab = (idx62.structureTiles.drug_lab ?? []).some(
                  t => Boolean(t.structure && t.structure.hp > 0 && !t.structure.brokenDown),
                );
                let medTier: MedicineTier;
                if (requestedMedTier === 'glitterworld') {
                  medTier = currentDay >= 24 && haveMed >= 6 && hasXenoLab ? 'glitterworld' : 'industrial';
                } else if (requestedMedTier) {
                  medTier = requestedMedTier;
                } else if (
                  DISEASE_CATALOG[targetCase.diseaseId].lethal ||
                  Boolean(s.research.unlocked.medicine_craft) ||
                  hasDrugLab
                ) {
                  medTier = 'industrial';
                } else {
                  medTier = 'herbal';
                }

                const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                const prevLivingExisted = Boolean(aug.livingExpansion);
                const prevMedEntry = aug.livingExpansion?.rimworldMedQual;
                const patientMoodBefore = patient.mood;
                const patientThoughtsBefore = patient.thoughts.map(th => ({ ...th }));

                const rollbackTend = () => {
                  s.resources.medicine = medBefore;
                  patient.mood = patientMoodBefore;
                  patient.thoughts = patientThoughtsBefore;
                  try {
                    if (prevLivingExisted && aug.livingExpansion) {
                      if (prevMedEntry === undefined) {
                        if ('rimworldMedQual' in aug.livingExpansion) delete aug.livingExpansion.rimworldMedQual;
                      } else if (aug.livingExpansion.rimworldMedQual !== prevMedEntry) {
                        aug.livingExpansion.rimworldMedQual = prevMedEntry;
                      }
                    } else if (
                      !prevLivingExisted &&
                      aug.livingExpansion &&
                      Object.keys(aug.livingExpansion).length <= 1
                    ) {
                      delete aug.livingExpansion;
                    }
                  } catch {
                    // Property already failed to mutate; resources and pawn state are atomically restored above.
                  }
                };

                try {
                  const stockPool = createMedicalSupplyPool({ [medTier]: haveMed });
                  const doctorSkill = Math.max(0, Math.min(20, Math.floor(doctor.skills.medical ?? 0)));
                  const docName =
                    sanitizeCouncilText(doctor.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Colony Medic';
                  const patName =
                    sanitizeCouncilText(patient.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Settler';
                  const tendRes = tendColonistDisease(medRead.state, {
                    colonistId: targetCase.colonistId,
                    diseaseId: targetCase.diseaseId,
                    medicineTier: medTier,
                    doctorSkill,
                    doctorName: docName,
                    inHospitalBed: clinic.hasHospitalBed,
                    hasVitalsMonitor: clinic.hasVitalsMonitor,
                    cleanRoom: clinic.cleanRoom,
                    medicineStock: stockPool,
                    day: currentDay,
                  });

                  if (!tendRes.ok || !tendRes.medicineConsumed) {
                    rollbackTend();
                    rejected.push('Medical outbreak tending rejected due to supply or case mismatch.');
                  } else {
                    s.resources.medicine = Math.max(
                      0,
                      Math.round((medBefore - LEADER_TEND_OUTBREAK_MEDICINE_COST) * 100) / 100,
                    );
                    persistWave62MedQualCompact(s, medRead.state, medRead.bridgeMeta);

                    patient.mood = Math.max(0, Math.min(100, Math.round((patient.mood ?? 65) + 2)));
                    addThought(
                      patient,
                      'disease_tended_care',
                      'Hospital Care',
                      2,
                      SECONDS_PER_DAY * 1.0,
                      s.gameTime,
                    );

                    const diseaseLabel = DISEASE_CATALOG[targetCase.diseaseId].label;
                    const qualPct = Math.round(tendRes.tendQuality * 100);
                    const clinicNote = clinic.hasHospitalBed ? ' with Hospital boost' : '';
                    const label = `${docName} tended ${patName} for ${diseaseLabel}${clinicNote} (${qualPct}% quality, -1 Medicine)`;
                    diseaseOutbreakTended = label;
                    next.lastDiseaseTendOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`Disease Care: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-tend-outbreak-${targetCase.diseaseId.replace(/_/g, '-')}-d${currentDay}`,
                      `Leader Outbreak Care: ${diseaseLabel}`,
                      `${docName} is treating ${patName} for ${diseaseLabel}!`,
                      label,
                    );
                  }
                } catch {
                  rollbackTend();
                  rejected.push('Disease outbreak tending failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 62B: Leader-only commission_bionic_implant directive (Day >= 12, requires Hospital Bed & skilled surgeon >= 6, spends exact catalog Steel/Component/Medicine/Silver on a named or auto-selected colonist with atomic rollback & compact <=900 B persistence).
  if (directives.commission_bionic_implant !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Commissioning a bionic implant requires living colonists.');
    } else {
      const rawBionic = directives.commission_bionic_implant;
      let requestedImplantId: BionicImplantId | undefined;
      let requestedColonistId: string | undefined;
      let requestedColonistName: string | undefined;
      let validBionicPayload = false;

      if (rawBionic === true) {
        validBionicPayload = true;
      } else if (isValidBionicImplantId(rawBionic)) {
        validBionicPayload = true;
        requestedImplantId = rawBionic;
      } else if (isPlainObject(rawBionic)) {
        const keysOk = Object.keys(rawBionic).every(
          k => k === 'implantId' || k === 'colonistId' || k === 'colonistName',
        );
        const secretBlock = meta?.secrets?.[0];
        const impOk = rawBionic.implantId === undefined || isValidBionicImplantId(rawBionic.implantId);
        const cidOk =
          rawBionic.colonistId === undefined || isSafeCouncilString(rawBionic.colonistId, 1, 32, secretBlock);
        const cnameOk =
          rawBionic.colonistName === undefined ||
          isSafeCouncilString(rawBionic.colonistName, 1, 32, secretBlock);
        if (keysOk && impOk && cidOk && cnameOk) {
          validBionicPayload = true;
          if (isValidBionicImplantId(rawBionic.implantId)) requestedImplantId = rawBionic.implantId;
          if (typeof rawBionic.colonistId === 'string') requestedColonistId = rawBionic.colonistId.trim();
          if (typeof rawBionic.colonistName === 'string') requestedColonistName = rawBionic.colonistName.trim();
        }
      }

      if (!validBionicPayload) {
        rejected.push('Invalid Bionic Implant surgery payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_BIONIC_IMPLANT_MIN_DAY) {
          rejected.push(
            `Bionic Implant surgeries unlock on Day ${LEADER_BIONIC_IMPLANT_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const medRead = readWave62MedQualReadOnly(s);
          const moodRead = readWave62MoodMentalReadOnly(s);
          const clinic = detectAdviserClinicBonusesReadOnly(
            s,
            moodRead.persisted ? moodRead.state : undefined,
          );
          if (!clinic.hasHospitalBed) {
            rejected.push('Bionic Implant surgery requires an operational Hospital Bed or Medical Bed.');
          } else {
            const localCrew62 = s.pawns.filter(local);
            const capableCrew62 = localCrew62.filter(
              p => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime,
            );
            const skilledSurgeons = capableCrew62
              .filter(p => (p.skills.medical ?? 0) >= LEADER_BIONIC_MIN_DOCTOR_SKILL)
              .sort((a, b) => (b.skills.medical ?? 0) - (a.skills.medical ?? 0) || a.id.localeCompare(b.id));

            if (skilledSurgeons.length === 0) {
              rejected.push(
                `Bionic Implant surgery requires a capable surgeon with Medical >= ${LEADER_BIONIC_MIN_DOCTOR_SKILL}.`,
              );
            } else {
              const adultCandidates = localCrew62.filter(
                p => !p.isYouth && (p.age ?? 18) >= 18 && !p.dead && !p.drafted,
              );
              let patient: Pawn | undefined;
              if (requestedColonistId || requestedColonistName) {
                patient = adultCandidates.find(
                  p =>
                    (requestedColonistId && p.id === requestedColonistId) ||
                    (requestedColonistName && p.name.toLowerCase() === requestedColonistName.toLowerCase()),
                );
                if (!patient) {
                  rejected.push('Requested colonist for Bionic Implant surgery was not found at camp.');
                }
              } else {
                const leadSurg = skilledSurgeons[0];
                patient = [...adultCandidates]
                  .filter(p => !(skilledSurgeons.length === 1 && p.id === leadSurg.id))
                  .sort((a, b) => {
                    const aWound = a.hp < a.maxHp ? 1 : 0;
                    const bWound = b.hp < b.maxHp ? 1 : 0;
                    if (aWound !== bWound) return bWound - aWound;
                    const aCnt =
                      medRead.state.bionicLoadouts.find(r => r.colonistId === a.id)?.implants.length ?? 0;
                    const bCnt =
                      medRead.state.bionicLoadouts.find(r => r.colonistId === b.id)?.implants.length ?? 0;
                    if (aCnt !== bCnt) return aCnt - bCnt;
                    return (
                      (b.skills.shooting ?? 0) +
                        (b.skills.construction ?? 0) +
                        (b.skills.intellectual ?? 0) -
                        ((a.skills.shooting ?? 0) +
                          (a.skills.construction ?? 0) +
                          (a.skills.intellectual ?? 0)) || a.id.localeCompare(b.id)
                    );
                  })[0] ?? adultCandidates[0];
                if (!patient) {
                  rejected.push('No eligible adult colonist is available for Bionic Implant surgery.');
                }
              }

              if (patient) {
                const surgeon = skilledSurgeons.find(d => d.id !== patient!.id) ?? skilledSurgeons[0];
                const installedSet = new Set<BionicImplantId>(
                  medRead.state.bionicLoadouts.find(r => r.colonistId === patient!.id)?.implants ?? [],
                );

                const steelBefore = Number(s.resources.steel ?? 0);
                const compBefore = Number(s.resources.component ?? 0);
                const medBefore = Number(s.resources.medicine ?? 0);
                const silverBefore = Number(s.resources.silver ?? 0);
                const haveSteel = Math.max(0, Math.floor(steelBefore));
                const haveComp = Math.max(0, Math.floor(compBefore));
                const haveMed = Math.max(0, Math.floor(medBefore));
                const haveSilver = Math.max(0, Math.floor(silverBefore));

                let chosenImplant: BionicImplantId | undefined;
                if (requestedImplantId) {
                  if (installedSet.has(requestedImplantId)) {
                    rejected.push(
                      `${sanitizeCouncilText(patient.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Settler'} already has a ${BIONIC_IMPLANT_CATALOG[requestedImplantId].label} installed.`,
                    );
                  } else {
                    chosenImplant = requestedImplantId;
                  }
                } else {
                  const defaultOrder: readonly BionicImplantId[] = [
                    'bionic_heart',
                    'bionic_eyes',
                    'bionic_arm',
                    'bionic_leg',
                    'bionic_spine',
                    'archotech_neural_core',
                  ];
                  chosenImplant = defaultOrder.find(id => {
                    if (installedSet.has(id)) return false;
                    const c = BIONIC_IMPLANT_CATALOG[id].cost;
                    return (
                      haveSteel >= c.steel &&
                      haveComp >= c.component &&
                      haveMed >= c.medicine &&
                      haveSilver >= c.silver
                    );
                  });
                  if (!chosenImplant) {
                    const firstMissing = defaultOrder.find(id => !installedSet.has(id));
                    if (!firstMissing) {
                      rejected.push('Target colonist already has all available bionic implants.');
                    } else {
                      const c = BIONIC_IMPLANT_CATALOG[firstMissing].cost;
                      rejected.push(
                        `Insufficient supplies for ${BIONIC_IMPLANT_CATALOG[firstMissing].label} surgery (need ${c.steel} Steel, ${c.component} Components, ${c.medicine} Medicine, ${c.silver} Silver).`,
                      );
                    }
                  }
                }

                if (chosenImplant) {
                  const spec = BIONIC_IMPLANT_CATALOG[chosenImplant];
                  if (
                    haveSteel < spec.cost.steel ||
                    haveComp < spec.cost.component ||
                    haveMed < spec.cost.medicine ||
                    haveSilver < spec.cost.silver
                  ) {
                    rejected.push(
                      `Insufficient supplies for ${spec.label} surgery (need ${spec.cost.steel} Steel, ${spec.cost.component} Components, ${spec.cost.medicine} Medicine, ${spec.cost.silver} Silver).`,
                    );
                  } else {
                    const surgeonMoodRec = moodRead.persisted
                      ? moodRead.state.colonists.find(c => c.id === surgeon.id)
                      : undefined;
                    const hasInspiredSurgery = Boolean(
                      surgeonMoodRec?.inspiration?.id === 'inspired_surgery' &&
                        surgeonMoodRec.inspiration.remainingDays > 0,
                    );
                    const idx62 = getColonyIndex(s);
                    const hasXenoLab = (idx62.structureTiles.xeno_lab ?? []).some(
                      t => Boolean(t.structure && t.structure.hp > 0 && !t.structure.brokenDown),
                    );
                    const medTier: MedicineTier =
                      currentDay >= 24 && haveMed >= 6 && hasXenoLab ? 'glitterworld' : 'industrial';

                    const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                    const prevLivingExisted = Boolean(aug.livingExpansion);
                    const prevMedEntry = aug.livingExpansion?.rimworldMedQual;
                    const prevMoodEntry = aug.livingExpansion?.rimworldMoodMental;
                    const patHpBefore = patient.hp;
                    const patMoodBefore = patient.mood;
                    const patThoughtsBefore = patient.thoughts.map(th => ({ ...th }));

                    const rollbackBionic = () => {
                      s.resources.steel = steelBefore;
                      s.resources.component = compBefore;
                      s.resources.medicine = medBefore;
                      s.resources.silver = silverBefore;
                      patient!.hp = patHpBefore;
                      patient!.mood = patMoodBefore;
                      patient!.thoughts = patThoughtsBefore;
                      try {
                        if (prevLivingExisted && aug.livingExpansion) {
                          if (prevMedEntry === undefined) {
                            if ('rimworldMedQual' in aug.livingExpansion) delete aug.livingExpansion.rimworldMedQual;
                          } else if (aug.livingExpansion.rimworldMedQual !== prevMedEntry) {
                            aug.livingExpansion.rimworldMedQual = prevMedEntry;
                          }
                          if (prevMoodEntry === undefined) {
                            if ('rimworldMoodMental' in aug.livingExpansion) delete aug.livingExpansion.rimworldMoodMental;
                          } else if (aug.livingExpansion.rimworldMoodMental !== prevMoodEntry) {
                            aug.livingExpansion.rimworldMoodMental = prevMoodEntry;
                          }
                        } else if (
                          !prevLivingExisted &&
                          aug.livingExpansion &&
                          Object.keys(aug.livingExpansion).length <= 2
                        ) {
                          delete aug.livingExpansion;
                        }
                      } catch {
                        // Property already failed to mutate; resources and pawn state are atomically restored above.
                      }
                    };

                    try {
                      const supplies = createSurgerySupplyPool({
                        steel: haveSteel,
                        component: haveComp,
                        medicine: haveMed,
                        silver: haveSilver,
                      });
                      const docName =
                        sanitizeCouncilText(surgeon.name.replace(/_/g, ' '), 20, meta?.secrets) ||
                        'Colony Surgeon';
                      const patName =
                        sanitizeCouncilText(patient.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Settler';
                      const surgeonSkill = Math.max(0, Math.min(20, Math.floor(surgeon.skills.medical ?? 0)));

                      const surgRes = performBionicSurgery(medRead.state, {
                        colonistId: patient.id,
                        colonistName: patName,
                        implantId: chosenImplant,
                        doctorSkill: surgeonSkill,
                        doctorName: docName,
                        supplies,
                        inHospitalBed: true,
                        hasVitalsMonitor: clinic.hasVitalsMonitor,
                        roomCleanliness: clinic.roomCleanliness,
                        roomLight: clinic.roomLight,
                        medicineTier: medTier,
                        inspiredSurgery: hasInspiredSurgery,
                        day: currentDay,
                      });

                      if (
                        surgRes.outcome === 'rejected_insufficient_resources' ||
                        surgRes.outcome === 'rejected_already_installed' ||
                        surgRes.outcome === 'rejected_invalid_implant'
                      ) {
                        rollbackBionic();
                        rejected.push(
                          sanitizeCouncilText(surgRes.summary.replace(/_/g, ' '), 96, meta?.secrets) ||
                            'Bionic surgery rejected.',
                        );
                      } else {
                        // Deduct exact real surgical supplies (zero freebies even on failure)
                        s.resources.steel = Math.max(
                          0,
                          Math.round((steelBefore - surgRes.costPaid.steel) * 100) / 100,
                        );
                        s.resources.component = Math.max(0, Math.floor(compBefore - surgRes.costPaid.component));
                        s.resources.medicine = Math.max(
                          0,
                          Math.round((medBefore - surgRes.costPaid.medicine) * 100) / 100,
                        );
                        s.resources.silver = Math.max(
                          0,
                          Math.round((silverBefore - surgRes.costPaid.silver) * 100) / 100,
                        );

                        if (hasInspiredSurgery) {
                          const consumed = consumeColonistInspiration(moodRead.state, {
                            colonistId: surgeon.id,
                            expectedInspiration: 'inspired_surgery',
                            baseSurgerySuccessChance: surgRes.successChance,
                          });
                          if (consumed.result.ok && consumed.result.consumed) {
                            persistWave62MoodMentalCompact(s, consumed.state, moodRead.bridgeMeta);
                          }
                        }

                        if (surgRes.installed) {
                          patient.mood = Math.max(0, Math.min(100, Math.round((patient.mood ?? 70) + 4)));
                          addThought(
                            patient,
                            'bionic_upgrade_installed',
                            `${surgRes.implantLabel} Implanted`,
                            4,
                            SECONDS_PER_DAY * 2.5,
                            s.gameTime,
                          );
                        } else if (surgRes.injuryDamage > 0) {
                          patient.hp = Math.max(15, Math.round(patient.hp - surgRes.injuryDamage));
                        }

                        persistWave62MedQualCompact(s, medRead.state, medRead.bridgeMeta);

                        const costText = `-${surgRes.costPaid.steel} Steel, -${surgRes.costPaid.component} Components, -${surgRes.costPaid.medicine} Medicine, -${surgRes.costPaid.silver} Silver`;
                        const label = surgRes.installed
                          ? `Implanted ${surgRes.implantLabel} in ${patName} by ${docName} (${costText})`
                          : `${surgRes.outcomeLabel} on ${patName} for ${surgRes.implantLabel} (${costText})`;
                        bionicImplantCommissioned = label;
                        next.lastBionicImplantOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                        applied.push(`Bionic Surgery: ${label}`);
                        changed = true;
                        emitLeaderOrder(
                          `council-bionic-${chosenImplant.replace(/_/g, '-')}-d${currentDay}`,
                          `Leader Bionic Surgery: ${surgRes.implantLabel}`,
                          surgRes.installed
                            ? `${patName} received a gleaming ${surgRes.implantLabel}!`
                            : `${surgRes.implantLabel} surgery for ${patName} suffered a setback!`,
                          label,
                        );
                      }
                    } catch {
                      rollbackBionic();
                      rejected.push('Bionic Implant surgery failed and was atomically rolled back.');
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 62C: Leader-only launch_joy_variety_drive directive (Day >= 8, spends real 35 Silver & 4 Meals with safe meal reserve >= 10 to rotate recreation venues, lower boredom tolerance, boost joy variety, and calm Minor mental break risk with atomic rollback & compact <=900 B persistence).
  if (directives.launch_joy_variety_drive !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Launching a Recreation Variety Drive requires living colonists.');
    } else {
      const rawJoy = directives.launch_joy_variety_drive;
      let requestedJoyKind: JoyKind | undefined;
      let validJoyPayload = false;

      if (rawJoy === true) {
        validJoyPayload = true;
      } else if (isValidJoyKind(rawJoy)) {
        validJoyPayload = true;
        requestedJoyKind = rawJoy;
      } else if (isPlainObject(rawJoy)) {
        const keysOk = Object.keys(rawJoy).every(k => k === 'joyKind');
        const kindOk = rawJoy.joyKind === undefined || isValidJoyKind(rawJoy.joyKind);
        if (keysOk && kindOk) {
          validJoyPayload = true;
          if (isValidJoyKind(rawJoy.joyKind)) requestedJoyKind = rawJoy.joyKind;
        }
      }

      if (!validJoyPayload) {
        rejected.push('Invalid Recreation Variety Drive payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_JOY_DRIVE_MIN_DAY) {
          rejected.push(
            `Recreation Variety Drives unlock on Day ${LEADER_JOY_DRIVE_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const silverBefore = Number(s.resources.silver ?? 0);
          const mealBefore = Number(s.resources.meal ?? 0);
          const haveSilver = Math.max(0, Math.floor(silverBefore));
          const haveMeal = Math.max(0, Math.floor(mealBefore));

          if (haveSilver < LEADER_JOY_DRIVE_MIN_SILVER || haveMeal < LEADER_JOY_DRIVE_MIN_MEAL) {
            rejected.push(
              `Insufficient safe supplies for a Recreation Variety Drive (need Silver >= ${LEADER_JOY_DRIVE_MIN_SILVER}, Meals >= ${LEADER_JOY_DRIVE_MIN_MEAL}).`,
            );
          } else {
            const localCrew62 = s.pawns.filter(local);
            const participants = localCrew62.filter(p => !p.downed);
            if (participants.length === 0) {
              rejected.push('No upright colonists are available for a Recreation Variety Drive.');
            } else {
              const pawnSnapshots = participants.map(p => ({
                pawn: p,
                mood: p.mood,
                joy: p.joy,
                thoughts: p.thoughts.map(th => ({ ...th })),
              }));
              const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
              const prevLivingExisted = Boolean(aug.livingExpansion);
              const prevMoodEntry = aug.livingExpansion?.rimworldMoodMental;

              const rollbackJoyDrive = () => {
                s.resources.silver = silverBefore;
                s.resources.meal = mealBefore;
                for (const snap of pawnSnapshots) {
                  snap.pawn.mood = snap.mood;
                  snap.pawn.joy = snap.joy;
                  snap.pawn.thoughts = snap.thoughts;
                }
                try {
                  if (prevLivingExisted && aug.livingExpansion) {
                    if (prevMoodEntry === undefined) {
                      if ('rimworldMoodMental' in aug.livingExpansion) delete aug.livingExpansion.rimworldMoodMental;
                    } else if (aug.livingExpansion.rimworldMoodMental !== prevMoodEntry) {
                      aug.livingExpansion.rimworldMoodMental = prevMoodEntry;
                    }
                  } else if (
                    !prevLivingExisted &&
                    aug.livingExpansion &&
                    Object.keys(aug.livingExpansion).length <= 1
                  ) {
                    delete aug.livingExpansion;
                  }
                } catch {
                  // Property already failed to mutate; resources and pawn state are atomically restored above.
                }
              };

              try {
                const moodRead = readWave62MoodMentalReadOnly(s);
                let moodState = moodRead.state;
                const availableKinds = resolveAdviserAvailableJoyKinds(s);
                let calmedMinorBreaks = 0;
                const rotatedLabels = new Set<string>();

                for (const member of participants) {
                  // Ensure colonist record exists, relieve stale boredom tolerance & break stress
                  let existingRec = moodState.colonists.find(c => c.id === member.id);
                  const chosenKind: JoyKind =
                    requestedJoyKind ??
                    [...availableKinds].sort((a, b) => {
                      const aTol = existingRec?.joyTolerance[a] ?? 0;
                      const bTol = existingRec?.joyTolerance[b] ?? 0;
                      if (Math.abs(aTol - bTol) > 1e-6) return aTol - bTol;
                      return a.localeCompare(b);
                    })[0] ??
                    'social_hearth';

                  if (existingRec) {
                    const nextColonists = moodState.colonists.map(c => {
                      if (c.id !== member.id) return c;
                      const nextTol = { ...c.joyTolerance };
                      for (const k of JOY_KINDS) {
                        const relief = k === chosenKind ? 14 : 18;
                        nextTol[k] = Math.max(0, Math.round((nextTol[k] - relief) * 100) / 100);
                      }
                      const nextBreakStress = Math.max(0, Math.round((c.breakStress - 18) * 100) / 100);
                      let nextBreak = c.activeBreak ? { ...c.activeBreak } : null;
                      // Calm Minor mental break risk only (never overrides Major or Extreme breaks!)
                      if (nextBreak && nextBreak.severity === 'minor') {
                        const rem = Math.max(0, Math.round((nextBreak.remainingDays - 0.5) * 100) / 100);
                        nextBreak = rem <= 0 ? null : { ...nextBreak, remainingDays: rem };
                        calmedMinorBreaks += 1;
                      }
                      return {
                        ...c,
                        joyTolerance: nextTol,
                        breakStress: nextBreakStress,
                        activeBreak: nextBreak,
                      };
                    });
                    moodState = { ...moodState, colonists: nextColonists };
                    existingRec = moodState.colonists.find(c => c.id === member.id);
                  }

                  const cleanName =
                    sanitizeCouncilText(member.name.replace(/_/g, ' '), 24, meta?.secrets) || 'Settler';
                  const joyRes = recordColonistJoyActivity(moodState, {
                    colonistId: member.id,
                    colonistName: cleanName,
                    joyKind: chosenKind,
                    durationHours: 1.5,
                    venueQualityMultiplier: 1.15,
                    festivalActive: true,
                  });
                  if (joyRes.result.ok) {
                    moodState = joyRes.state;
                    rotatedLabels.add(JOY_KIND_CATALOG[chosenKind].label);
                  }

                  member.joy = Math.max(0, Math.min(100, Math.round((member.joy ?? 70) + 12)));
                  member.mood = Math.max(0, Math.min(100, Math.round((member.mood ?? 65) + 6)));
                  addThought(
                    member,
                    'joy_variety_drive',
                    'Recreation Variety Drive',
                    5,
                    SECONDS_PER_DAY * 1.5,
                    s.gameTime,
                  );
                }

                s.resources.silver = Math.max(
                  0,
                  Math.round((silverBefore - LEADER_JOY_DRIVE_SILVER_COST) * 100) / 100,
                );
                s.resources.meal = Math.max(
                  0,
                  Math.round((mealBefore - LEADER_JOY_DRIVE_MEAL_COST) * 100) / 100,
                );

                persistWave62MoodMentalCompact(s, moodState, moodRead.bridgeMeta);

                const venueList = Array.from(rotatedLabels).slice(0, 3).join(', ') || 'Colony Venues';
                const calmSuffix =
                  calmedMinorBreaks > 0
                    ? `, calmed ${calmedMinorBreaks} minor break${calmedMinorBreaks === 1 ? '' : 's'}`
                    : '';
                const label = `Launched Recreation Variety Drive (${venueList}${calmSuffix}, -${LEADER_JOY_DRIVE_SILVER_COST} Silver, -${LEADER_JOY_DRIVE_MEAL_COST} Meals)`;
                joyVarietyDriveLaunched = label;
                next.lastJoyVarietyDriveOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                applied.push(`Recreation Drive: ${label}`);
                changed = true;
                emitLeaderOrder(
                  `council-joy-drive-d${currentDay}`,
                  'Leader Recreation Variety Drive',
                  `Fresh pastimes (${venueList}) lifted colony spirits!`,
                  label,
                );
              } catch {
                rollbackJoyDrive();
                rejected.push('Recreation Variety Drive failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  // Wave 63A: Leader-only quarantine_crop_blight directive (Day >= 8, cuts infected crop tiles immediately with 0 free harvest to halt +18%/day blight spread, atomic rollback & compact <=900 B persistence).
  let cropBlightQuarantined: string | undefined;
  let colonyAnimalTrained: string | undefined;
  let questCaravanDispatched: string | undefined;

  if (directives.quarantine_crop_blight !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Quarantining crop blight requires living colonists.');
    } else {
      const rawQ = directives.quarantine_crop_blight;
      let requestedPlotId: string | undefined;
      let requestedCropId: CropId | undefined;
      let quarantineAll = false;
      let validQPayload = false;

      if (rawQ === true) {
        validQPayload = true;
      } else if (isValidCropId(rawQ)) {
        validQPayload = true;
        requestedCropId = rawQ;
      } else if (isPlainObject(rawQ)) {
        const keysOk = Object.keys(rawQ).every(
          k => k === 'plotId' || k === 'cropId' || k === 'allBlighted',
        );
        const secretBlock = meta?.secrets?.[0];
        const pidOk = rawQ.plotId === undefined || isSafeCouncilString(rawQ.plotId, 1, 32, secretBlock);
        const cidOk = rawQ.cropId === undefined || isValidCropId(rawQ.cropId);
        const allOk = rawQ.allBlighted === undefined || typeof rawQ.allBlighted === 'boolean';
        if (keysOk && pidOk && cidOk && allOk) {
          validQPayload = true;
          if (typeof rawQ.plotId === 'string') requestedPlotId = rawQ.plotId.trim();
          if (isValidCropId(rawQ.cropId)) requestedCropId = rawQ.cropId;
          if (rawQ.allBlighted === true) quarantineAll = true;
        }
      }

      if (!validQPayload) {
        rejected.push('Invalid Crop Blight Quarantine payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_QUARANTINE_BLIGHT_MIN_DAY) {
          rejected.push(
            `Crop Blight Quarantine directives unlock on Day ${LEADER_QUARANTINE_BLIGHT_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const localCrew63 = s.pawns.filter(local);
          const capableCrew63 = localCrew63.filter(
            p => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime,
          );
          if (capableCrew63.length === 0) {
            rejected.push('No capable settler is available to cut blighted crops.');
          } else {
            const agriRead = readWave63AgriReadOnly(s);
            const matchingPlots = agriRead.persisted
              ? agriRead.state.plots
                  .filter(p => {
                    if (p.blightedPct <= 0) return false;
                    if (requestedPlotId && p.id !== requestedPlotId) return false;
                    if (requestedCropId && p.cropId !== requestedCropId) return false;
                    return true;
                  })
                  .sort((a, b) => {
                    if (Math.abs(b.blightedPct - a.blightedPct) > 1e-6) return b.blightedPct - a.blightedPct;
                    return a.id.localeCompare(b.id);
                  })
              : [];

            if (matchingPlots.length === 0) {
              rejected.push('No matching blighted crop plot requires quarantine.');
            } else {
              const growers = [...capableCrew63].sort((a, b) => {
                const aScore = (a.roles.grower && a.priorities?.grower !== 0 ? 100 : 0) + Math.floor(a.skills.growing ?? 0);
                const bScore = (b.roles.grower && b.priorities?.grower !== 0 ? 100 : 0) + Math.floor(b.skills.growing ?? 0);
                if (bScore !== aScore) return bScore - aScore;
                return a.id.localeCompare(b.id);
              });
              const leadGrower = growers[0];
              const workerCount = Math.min(
                3,
                Math.max(1, growers.filter(p => p.roles.grower && p.priorities?.grower !== 0).length || 1),
              );
              const workerSkill = Math.max(0, Math.min(20, Math.floor(leadGrower.skills.growing ?? 5)));

              const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
              const prevLivingExisted = Boolean(aug.livingExpansion);
              const prevAgriEntry = aug.livingExpansion?.rimworldAgri;
              const rawFoodBefore = Number(s.resources.raw_food ?? 0);
              const mealBefore = Number(s.resources.meal ?? 0);

              const rollbackQuarantine = () => {
                s.resources.raw_food = rawFoodBefore;
                s.resources.meal = mealBefore;
                try {
                  if (prevLivingExisted && aug.livingExpansion) {
                    if (prevAgriEntry === undefined) {
                      if ('rimworldAgri' in aug.livingExpansion) delete aug.livingExpansion.rimworldAgri;
                    } else if (aug.livingExpansion.rimworldAgri !== prevAgriEntry) {
                      aug.livingExpansion.rimworldAgri = prevAgriEntry;
                    }
                  } else if (
                    !prevLivingExisted &&
                    aug.livingExpansion &&
                    Object.keys(aug.livingExpansion).length <= 1
                  ) {
                    delete aug.livingExpansion;
                  }
                } catch {
                  // Persisted slot already failed to mutate; resources restored above.
                }
              };

              try {
                const targets = quarantineAll ? matchingPlots : [matchingPlots[0]];
                let workState = agriRead.state;
                let totalTilesCut = 0;
                const quarantinedPlotNames: string[] = [];

                for (const plot of targets) {
                  const qRes = quarantineCropBlight(workState, {
                    plotId: plot.id,
                    workerCount,
                    workerSkill,
                  });
                  if (qRes.result.ok) {
                    workState = qRes.state;
                    totalTilesCut += qRes.result.tilesDestroyed;
                    const cleanPlot =
                      sanitizeCouncilText(plot.name.replace(/_/g, ' '), 22, meta?.secrets) ||
                      CROP_CATALOG[plot.cropId].label;
                    quarantinedPlotNames.push(cleanPlot);
                  }
                }

                if (quarantinedPlotNames.length === 0) {
                  rollbackQuarantine();
                  rejected.push('Crop blight quarantine could not clear any blighted plot.');
                } else {
                  workState.day = Math.max(workState.day, currentDay);
                  persistWave63AgriCompact(s, workState, agriRead.bridgeMeta);

                  const growerClean =
                    sanitizeCouncilText(leadGrower.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Lead Grower';
                  const plotList = quarantinedPlotNames.slice(0, 2).join(', ');
                  const label = `${growerClean} quarantined blight in ${plotList} (cut ${totalTilesCut} infected tiles, 0 free harvest)`;
                  cropBlightQuarantined = label;
                  next.lastCropBlightQuarantineOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                  applied.push(`Blight Quarantine: ${label}`);
                  changed = true;
                  emitLeaderOrder(
                    `council-quarantine-blight-d${currentDay}`,
                    'Leader Crop Blight Quarantine',
                    `${growerClean} cut blighted plants in ${plotList} to halt spread!`,
                    label,
                  );
                }
              } catch {
                rollbackQuarantine();
                rejected.push('Crop blight quarantine failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  // Wave 63B: Leader-only train_colony_animal directive (Day >= 8, spends real Raw Food to advance tamed animal Obedience/Haul/Rescue/Release Attack training with atomic rollback & compact <=900 B persistence).
  if (directives.train_colony_animal !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Training a colony animal requires living colonists.');
    } else {
      const rawTrain = directives.train_colony_animal;
      let requestedAnimalId: string | undefined;
      let requestedAnimalName: string | undefined;
      let requestedSpeciesId: AnimalSpeciesId | undefined;
      let requestedSkill: AnimalTrainingSkill | undefined;
      let requestedHandlerName: string | undefined;
      let validTrainPayload = false;

      if (rawTrain === true) {
        validTrainPayload = true;
      } else if (isValidAnimalTrainingSkill(rawTrain)) {
        validTrainPayload = true;
        requestedSkill = rawTrain;
      } else if (isValidAnimalSpeciesId(rawTrain)) {
        validTrainPayload = true;
        requestedSpeciesId = rawTrain;
      } else if (isPlainObject(rawTrain)) {
        const keysOk = Object.keys(rawTrain).every(
          k =>
            k === 'animalId' ||
            k === 'animalName' ||
            k === 'speciesId' ||
            k === 'skill' ||
            k === 'handlerName',
        );
        const secretBlock = meta?.secrets?.[0];
        const aidOk = rawTrain.animalId === undefined || isSafeCouncilString(rawTrain.animalId, 1, 32, secretBlock);
        const anameOk =
          rawTrain.animalName === undefined || isSafeCouncilString(rawTrain.animalName, 1, 32, secretBlock);
        const spOk = rawTrain.speciesId === undefined || isValidAnimalSpeciesId(rawTrain.speciesId);
        const skOk = rawTrain.skill === undefined || isValidAnimalTrainingSkill(rawTrain.skill);
        const hnameOk =
          rawTrain.handlerName === undefined || isSafeCouncilString(rawTrain.handlerName, 1, 32, secretBlock);
        if (keysOk && aidOk && anameOk && spOk && skOk && hnameOk) {
          validTrainPayload = true;
          if (typeof rawTrain.animalId === 'string') requestedAnimalId = rawTrain.animalId.trim();
          if (typeof rawTrain.animalName === 'string') requestedAnimalName = rawTrain.animalName.trim();
          if (isValidAnimalSpeciesId(rawTrain.speciesId)) requestedSpeciesId = rawTrain.speciesId;
          if (isValidAnimalTrainingSkill(rawTrain.skill)) requestedSkill = rawTrain.skill;
          if (typeof rawTrain.handlerName === 'string') requestedHandlerName = rawTrain.handlerName.trim();
        }
      }

      if (!validTrainPayload) {
        rejected.push('Invalid Animal Training payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_TRAIN_ANIMAL_MIN_DAY) {
          rejected.push(
            `Animal Training directives unlock on Day ${LEADER_TRAIN_ANIMAL_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const agriRead = readWave63AgriReadOnly(s);
          const localCrew63 = s.pawns.filter(local);
          const capableCrew63 = localCrew63.filter(
            p => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime,
          );
          const homeAnimals = agriRead.persisted
            ? agriRead.state.animals.filter(a => {
                if (a.onCaravanId !== null || a.healthPct <= 0) return false;
                if (requestedAnimalId && a.id !== requestedAnimalId) return false;
                if (requestedAnimalName && a.name.toLowerCase() !== requestedAnimalName.toLowerCase()) return false;
                if (requestedSpeciesId && a.speciesId !== requestedSpeciesId) return false;
                return true;
              })
            : [];

          if (homeAnimals.length === 0) {
            rejected.push('No matching tamed colony animal is at camp for training.');
          } else {
            let handlerPool = capableCrew63;
            if (requestedHandlerName) {
              handlerPool = capableCrew63.filter(
                p => p.name.toLowerCase() === requestedHandlerName!.toLowerCase(),
              );
            }
            if (handlerPool.length === 0) {
              rejected.push('No capable animal handler is available at camp.');
            } else {
              // Select best animal + target skill
              const rankedAnimals = [...homeAnimals].sort((a, b) => {
                const decayDiff = b.trainingDecayProgress - a.trainingDecayProgress;
                if (Math.abs(decayDiff) > 1e-6) return decayDiff;
                const aNeedOb = a.training.obedience < ANIMAL_TRAINING_CATALOG.obedience.stepsRequired ? 1 : 0;
                const bNeedOb = b.training.obedience < ANIMAL_TRAINING_CATALOG.obedience.stepsRequired ? 1 : 0;
                if (bNeedOb !== aNeedOb) return bNeedOb - aNeedOb;
                return a.id.localeCompare(b.id);
              });

              let chosenAnimal: ColonyAnimal | undefined;
              let chosenSkill: AnimalTrainingSkill | undefined;
              let prereqError: string | undefined;

              for (const animal of rankedAnimals) {
                const skill = requestedSkill ?? selectAdviserNextAnimalSkill(animal);
                if (!skill) continue;
                const spec = ANIMAL_TRAINING_CATALOG[skill];
                if (spec.prerequisite) {
                  const prereq = ANIMAL_TRAINING_CATALOG[spec.prerequisite];
                  if (animal.training[spec.prerequisite] < prereq.stepsRequired) {
                    prereqError = `${sanitizeCouncilText(animal.name.replace(/_/g, ' '), 18, meta?.secrets) || 'Animal'} must master ${prereq.label} before training ${spec.label}.`;
                    continue;
                  }
                }
                chosenAnimal = animal;
                chosenSkill = skill;
                break;
              }

              if (!chosenAnimal || !chosenSkill) {
                rejected.push(
                  prereqError ?? 'All matching colony animals are already fully trained with low decay.',
                );
              } else {
                const sp = ANIMAL_SPECIES_CATALOG[chosenAnimal.speciesId];
                const qualifiedHandlers = handlerPool
                  .map(p => ({ pawn: p, skill: resolveAdviserHandlingSkill(p) }))
                  .filter(h => h.skill >= sp.minHandlingSkill)
                  .sort((a, b) => {
                    const aBond = chosenAnimal!.bondedColonistId === a.pawn.id ? 1 : 0;
                    const bBond = chosenAnimal!.bondedColonistId === b.pawn.id ? 1 : 0;
                    if (bBond !== aBond) return bBond - aBond;
                    if (b.skill !== a.skill) return b.skill - a.skill;
                    return a.pawn.id.localeCompare(b.pawn.id);
                  });

                if (qualifiedHandlers.length === 0) {
                  rejected.push(
                    `Training a ${sp.label} requires a capable handler with Handling skill >= ${sp.minHandlingSkill}.`,
                  );
                } else {
                  const rawFoodBefore = Number(s.resources.raw_food ?? 0);
                  const haveRawFood = Math.max(0, Math.floor(rawFoodBefore));
                  if (haveRawFood < sp.trainFoodCost) {
                    rejected.push(
                      `Insufficient Raw Food to train ${sp.label} (need >= ${sp.trainFoodCost} Raw Food, have ${haveRawFood}).`,
                    );
                  } else {
                    const handler = qualifiedHandlers[0].pawn;
                    const handlerSkill = qualifiedHandlers[0].skill;
                    const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                    const prevLivingExisted = Boolean(aug.livingExpansion);
                    const prevAgriEntry = aug.livingExpansion?.rimworldAgri;
                    const handlerMoodBefore = handler.mood;
                    const handlerThoughtsBefore = handler.thoughts.map(th => ({ ...th }));

                    const rollbackTrain = () => {
                      s.resources.raw_food = rawFoodBefore;
                      handler.mood = handlerMoodBefore;
                      handler.thoughts = handlerThoughtsBefore;
                      try {
                        if (prevLivingExisted && aug.livingExpansion) {
                          if (prevAgriEntry === undefined) {
                            if ('rimworldAgri' in aug.livingExpansion) delete aug.livingExpansion.rimworldAgri;
                          } else if (aug.livingExpansion.rimworldAgri !== prevAgriEntry) {
                            aug.livingExpansion.rimworldAgri = prevAgriEntry;
                          }
                        } else if (
                          !prevLivingExisted &&
                          aug.livingExpansion &&
                          Object.keys(aug.livingExpansion).length <= 1
                        ) {
                          delete aug.livingExpansion;
                        }
                      } catch {
                        // Persisted slot already failed to mutate; resources & handler state restored above.
                      }
                    };

                    try {
                      const handlerClean =
                        sanitizeCouncilText(handler.name.replace(/_/g, ' '), 18, meta?.secrets) || 'Handler';
                      const trainRes = trainColonyAnimal(agriRead.state, {
                        animalId: chosenAnimal.id,
                        skill: chosenSkill,
                        handlerId: handler.id,
                        handlerName: handlerClean,
                        handlerSkill,
                        foodAvailable: haveRawFood,
                      });
                      if (!trainRes.result.ok || trainRes.result.foodConsumed <= 0) {
                        rollbackTrain();
                        rejected.push(
                          sanitizeCouncilText(trainRes.result.summary.replace(/_/g, ' '), 96, meta?.secrets) ||
                            'Animal training directive rejected.',
                        );
                      } else {
                        s.resources.raw_food = Math.max(
                          0,
                          Math.round((rawFoodBefore - trainRes.result.foodConsumed) * 100) / 100,
                        );
                        trainRes.state.day = Math.max(trainRes.state.day, currentDay);
                        persistWave63AgriCompact(s, trainRes.state, agriRead.bridgeMeta);

                        if (trainRes.result.bondedNow) {
                          handler.mood = Math.max(
                            0,
                            Math.min(100, Math.round((handler.mood ?? 65) + BONDED_ANIMAL_MOOD_BONUS)),
                          );
                          addThought(
                            handler,
                            'bonded_animal_companion',
                            'Bonded Animal Companion',
                            BONDED_ANIMAL_MOOD_BONUS,
                            SECONDS_PER_DAY * 2.0,
                            s.gameTime,
                          );
                        }

                        const animalClean =
                          sanitizeCouncilText(chosenAnimal.name.replace(/_/g, ' '), 18, meta?.secrets) || sp.label;
                        const skillLabel = ANIMAL_TRAINING_CATALOG[chosenSkill].label;
                        const reqSteps = ANIMAL_TRAINING_CATALOG[chosenSkill].stepsRequired;
                        const label = trainRes.result.bondedNow
                          ? `${handlerClean} trained ${animalClean} in ${skillLabel} (${trainRes.result.levelAfter}/${reqSteps}) and bonded (-${trainRes.result.foodConsumed} Raw Food)`
                          : trainRes.result.trained
                            ? `${handlerClean} trained ${animalClean} in ${skillLabel} (${trainRes.result.levelAfter}/${reqSteps}, -${trainRes.result.foodConsumed} Raw Food)`
                            : `${handlerClean} drilled ${animalClean} in ${skillLabel} (-${trainRes.result.foodConsumed} Raw Food; stayed distracted)`;
                        colonyAnimalTrained = label;
                        next.lastAnimalTrainingOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                        applied.push(`Animal Training: ${label}`);
                        changed = true;
                        emitLeaderOrder(
                          `council-train-animal-${chosenAnimal.id.replace(/_/g, '-')}-d${currentDay}`,
                          `Leader Animal Training: ${skillLabel}`,
                          trainRes.result.trained
                            ? `${handlerClean} trained ${animalClean} in ${skillLabel}!`
                            : `${handlerClean} drilled ${animalClean} in ${skillLabel}!`,
                          label,
                        );
                      }
                    } catch {
                      rollbackTrain();
                      rejected.push('Animal training directive failed and was atomically rolled back.');
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 63C: Leader-only dispatch_quest_caravan directive (Day >= 10, spends real trail Meals & optional Silver enforcing real pack-animal kg carry capacity to send a caravan to an available timed World Quest, atomic rollback & compact <=900 B persistence).
  if (directives.dispatch_quest_caravan !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Dispatching a world quest caravan requires living colonists.');
    } else {
      const rawCv = directives.dispatch_quest_caravan;
      let requestedQuestId: string | undefined;
      let requestedQuestType: WorldQuestType | undefined;
      let requestedColonistCount: number | undefined;
      let requestedAnimalIds: string[] | undefined;
      let requestedMealsPacked: number | undefined;
      let requestedSilver = 0;
      let requestedExtraCargoKg = 0;
      let validCvPayload = false;

      if (rawCv === true) {
        validCvPayload = true;
      } else if (isValidWorldQuestType(rawCv)) {
        validCvPayload = true;
        requestedQuestType = rawCv;
      } else if (isPlainObject(rawCv)) {
        const keysOk = Object.keys(rawCv).every(
          k =>
            k === 'questId' ||
            k === 'questType' ||
            k === 'colonistCount' ||
            k === 'animalIds' ||
            k === 'mealsPacked' ||
            k === 'silver' ||
            k === 'extraCargoKg',
        );
        const secretBlock = meta?.secrets?.[0];
        const qidOk = rawCv.questId === undefined || isSafeCouncilString(rawCv.questId, 1, 32, secretBlock);
        const qtOk = rawCv.questType === undefined || isValidWorldQuestType(rawCv.questType);
        const ccOk =
          rawCv.colonistCount === undefined ||
          (typeof rawCv.colonistCount === 'number' &&
            Number.isInteger(rawCv.colonistCount) &&
            rawCv.colonistCount >= 1 &&
            rawCv.colonistCount <= 8);
        const aidsOk =
          rawCv.animalIds === undefined ||
          (Array.isArray(rawCv.animalIds) &&
            rawCv.animalIds.length <= 6 &&
            rawCv.animalIds.every(id => isSafeCouncilString(id, 1, 32, secretBlock)));
        const mealsOk =
          rawCv.mealsPacked === undefined ||
          (typeof rawCv.mealsPacked === 'number' &&
            Number.isInteger(rawCv.mealsPacked) &&
            rawCv.mealsPacked >= 1 &&
            rawCv.mealsPacked <= 200);
        const silvOk =
          rawCv.silver === undefined ||
          (typeof rawCv.silver === 'number' &&
            Number.isFinite(rawCv.silver) &&
            rawCv.silver >= 0 &&
            rawCv.silver <= 50000);
        const extraKgOk =
          rawCv.extraCargoKg === undefined ||
          (typeof rawCv.extraCargoKg === 'number' &&
            Number.isFinite(rawCv.extraCargoKg) &&
            rawCv.extraCargoKg >= 0 &&
            rawCv.extraCargoKg <= 2000);

        if (keysOk && qidOk && qtOk && ccOk && aidsOk && mealsOk && silvOk && extraKgOk) {
          validCvPayload = true;
          if (typeof rawCv.questId === 'string') requestedQuestId = rawCv.questId.trim();
          if (isValidWorldQuestType(rawCv.questType)) requestedQuestType = rawCv.questType;
          if (typeof rawCv.colonistCount === 'number') requestedColonistCount = Math.floor(rawCv.colonistCount);
          if (Array.isArray(rawCv.animalIds)) {
            requestedAnimalIds = rawCv.animalIds.map(id => String(id).trim());
          }
          if (typeof rawCv.mealsPacked === 'number') requestedMealsPacked = Math.floor(rawCv.mealsPacked);
          if (typeof rawCv.silver === 'number') requestedSilver = Math.floor(rawCv.silver);
          if (typeof rawCv.extraCargoKg === 'number') {
            requestedExtraCargoKg = Math.round(rawCv.extraCargoKg * 100) / 100;
          }
        }
      }

      if (!validCvPayload) {
        rejected.push('Invalid World Quest Caravan payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_DISPATCH_CARAVAN_MIN_DAY) {
          rejected.push(
            `World Quest Caravan directives unlock on Day ${LEADER_DISPATCH_CARAVAN_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const activeHomeRaid = Boolean(
            s.defense ||
              s.pendingRaidNegotiation ||
              s.pawns.some(p => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && p.faction === 'raider'),
          );
          if (activeHomeRaid) {
            rejected.push('Cannot dispatch a world quest caravan while the colony is under active raid.');
          } else {
            const agriRead = readWave63AgriReadOnly(s);
            const localCrew63 = s.pawns.filter(local);
            const capableAdults63 = localCrew63.filter(
              p => !p.isYouth && (p.age ?? 18) >= 18 && !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime,
            );
            const activeCaravans63 = agriRead.persisted
              ? agriRead.state.caravans.filter(
                  c => c.status === 'outbound' || c.status === 'at_site' || c.status === 'returning',
                )
              : [];

            if (!agriRead.persisted) {
              rejected.push('No active frontier world quest ledger is available for caravan dispatch.');
            } else if (activeCaravans63.length >= MAX_ACTIVE_CARAVANS) {
              rejected.push(`Maximum active world caravans reached (${MAX_ACTIVE_CARAVANS}).`);
            } else if (capableAdults63.length < 2) {
              rejected.push('Dispatching a caravan requires at least 2 capable adults so the camp stays guarded.');
            } else {
              const colCount =
                requestedColonistCount ?? Math.min(2, Math.max(1, capableAdults63.length - 1));
              if (colCount < 1 || colCount > capableAdults63.length - 1) {
                rejected.push(
                  `Cannot send ${colCount} settlers on caravan while keeping at least 1 capable adult defending camp.`,
                );
              } else {
                const openQuests = agriRead.state.quests
                  .filter(q => {
                    if (q.status !== 'available' || q.expiresOnDay < currentDay) return false;
                    if (requestedQuestId && q.id !== requestedQuestId) return false;
                    if (requestedQuestType && q.questType !== requestedQuestType) return false;
                    return true;
                  })
                  .sort((a, b) => a.expiresOnDay - b.expiresOnDay || a.id.localeCompare(b.id));

                if (openQuests.length === 0) {
                  rejected.push('No matching available timed world quest is open for caravan dispatch.');
                } else {
                  const targetQuest: WorldQuest = openQuests[0];
                  // Resolve pack animals
                  let selectedAnimals: ColonyAnimal[] = [];
                  let animalSelectionErr: string | undefined;
                  if (requestedAnimalIds !== undefined) {
                    const seenIds = new Set<string>();
                    for (const aid of requestedAnimalIds) {
                      if (seenIds.has(aid)) continue;
                      seenIds.add(aid);
                      const found = agriRead.state.animals.find(a => a.id === aid);
                      if (!found || found.healthPct <= 0) {
                        animalSelectionErr = 'Requested caravan pack animal was not found in colony herd.';
                        break;
                      }
                      if (found.onCaravanId !== null) {
                        animalSelectionErr = `${sanitizeCouncilText(found.name.replace(/_/g, ' '), 18, meta?.secrets) || 'Pack animal'} is already away on another caravan.`;
                        break;
                      }
                      selectedAnimals.push(found);
                    }
                  } else {
                    selectedAnimals = agriRead.state.animals
                      .filter(
                        a =>
                          a.onCaravanId === null &&
                          a.healthPct >= 50 &&
                          (a.speciesId === 'horse' || a.speciesId === 'muffalo'),
                      )
                      .sort((a, b) => {
                        const aH = a.speciesId === 'horse' ? 1 : 0;
                        const bH = b.speciesId === 'horse' ? 1 : 0;
                        if (bH !== aH) return bH - aH;
                        return b.healthPct - a.healthPct || a.id.localeCompare(b.id);
                      })
                      .slice(0, 2);
                  }

                  if (animalSelectionErr) {
                    rejected.push(animalSelectionErr);
                  } else {
                    const mealBefore = Number(s.resources.meal ?? 0);
                    const silverBefore = Number(s.resources.silver ?? 0);
                    const rawFoodBefore = Number(s.resources.raw_food ?? 0);
                    const medBefore = Number(s.resources.medicine ?? 0);
                    const clothBefore = s.wardrobe?.cloth ?? 0;
                    const haveMeal = Math.max(0, Math.floor(mealBefore));
                    const haveSilver = Math.max(0, Math.floor(silverBefore));
                    const haveRawFood = Math.max(0, Math.floor(rawFoodBefore));
                    const haveMed = Math.max(0, Math.floor(medBefore));
                    const haveCloth = Math.max(0, Math.floor(clothBefore));

                    const speedBonusPct = selectedAnimals.reduce((sum, a, idx) => {
                      if (idx >= colCount) return sum;
                      return sum + ANIMAL_SPECIES_CATALOG[a.speciesId].caravanSpeedBonusPct / colCount;
                    }, 0);
                    const estTilesPerDay = BASE_CARAVAN_TILES_PER_DAY * (1 + speedBonusPct / 100);
                    const estOneWayDays = Math.max(1, Math.ceil(targetQuest.distanceTiles / estTilesPerDay));

                    const maxSpendableMeals = Math.max(
                      0,
                      haveMeal - LEADER_DISPATCH_CARAVAN_MIN_HOME_MEAL_RESERVE,
                    );
                    const mealsToPack =
                      requestedMealsPacked !== undefined
                        ? requestedMealsPacked
                        : Math.min(
                            Math.max(
                              LEADER_DISPATCH_CARAVAN_DEFAULT_MIN_MEALS,
                              Math.min(20, Math.ceil(colCount * COLONIST_MEALS_PER_DAY * estOneWayDays * 1.15)),
                            ),
                            maxSpendableMeals,
                          );

                    // Resolve trade_request goods if required
                    let cargoGoodId: TradeGoodId | null = null;
                    let cargoGoodQty = 0;
                    let cargoSource: 'none' | 'agri_stockpile' | 'raw_food' | 'medicine' | 'cloth' = 'none';
                    let tradeGoodsShortfall: string | undefined;

                    if (
                      targetQuest.questType === 'trade_request' &&
                      targetQuest.requiredGoodId &&
                      targetQuest.requiredGoodQty > 0
                    ) {
                      const gid = targetQuest.requiredGoodId;
                      const qty = targetQuest.requiredGoodQty;
                      if ((agriRead.state.stockpile[gid] ?? 0) >= qty) {
                        cargoGoodId = gid;
                        cargoGoodQty = qty;
                        cargoSource = 'agri_stockpile';
                      } else if (gid === 'food' && haveRawFood >= qty) {
                        cargoGoodId = gid;
                        cargoGoodQty = qty;
                        cargoSource = 'raw_food';
                      } else if (gid === 'herbal_medicine' && haveMed >= qty) {
                        cargoGoodId = gid;
                        cargoGoodQty = qty;
                        cargoSource = 'medicine';
                      } else if (gid === 'devilstrand_cloth' && haveCloth >= qty) {
                        cargoGoodId = gid;
                        cargoGoodQty = qty;
                        cargoSource = 'cloth';
                      } else {
                        tradeGoodsShortfall = `Colony lacks ${qty} ${TRADE_GOOD_CATALOG[gid].label} for this Trade Request caravan.`;
                      }
                    }

                    if (mealsToPack < LEADER_DISPATCH_CARAVAN_MIN_MEALS) {
                      rejected.push(
                        `World caravan requires at least ${LEADER_DISPATCH_CARAVAN_MIN_MEALS} real trail Meals while preserving ${LEADER_DISPATCH_CARAVAN_MIN_HOME_MEAL_RESERVE} Meals at home.`,
                      );
                    } else if (haveMeal < mealsToPack + LEADER_DISPATCH_CARAVAN_MIN_HOME_MEAL_RESERVE) {
                      rejected.push(
                        `Insufficient Meals for caravan (need ${mealsToPack} trail Meals plus ${LEADER_DISPATCH_CARAVAN_MIN_HOME_MEAL_RESERVE} home reserve, have ${haveMeal}).`,
                      );
                    } else if (haveSilver < requestedSilver) {
                      rejected.push(
                        `Insufficient Silver for caravan stipend (need ${requestedSilver} Silver, have ${haveSilver}).`,
                      );
                    } else if (tradeGoodsShortfall) {
                      rejected.push(tradeGoodsShortfall);
                    } else {
                      const maxCarryKg = computeCaravanCarryCapacityKg(colCount, selectedAnimals);
                      const silverKg = Math.round(requestedSilver * SILVER_WEIGHT_KG * 100) / 100;
                      const cargoGoodKg =
                        cargoGoodId && cargoGoodQty > 0
                          ? cargoGoodQty * TRADE_GOOD_CATALOG[cargoGoodId].weightKg
                          : 0;
                      const combinedExtraKg = Math.round((silverKg + requestedExtraCargoKg) * 100) / 100;
                      const totalCargoKg =
                        Math.round((mealsToPack * MEAL_WEIGHT_KG + cargoGoodKg + combinedExtraKg) * 100) / 100;

                      if (totalCargoKg > maxCarryKg) {
                        rejected.push(
                          `Caravan cargo (${totalCargoKg} kg) exceeds pack-animal and settler capacity (${maxCarryKg} kg).`,
                        );
                      } else {
                        const rankedSettlers = [...capableAdults63].sort((a, b) => {
                          const aP = (a.skills.shooting ?? 0) + (a.skills.melee ?? 0) + resolveAdviserSocialSkill(a);
                          const bP = (b.skills.shooting ?? 0) + (b.skills.melee ?? 0) + resolveAdviserSocialSkill(b);
                          if (bP !== aP) return bP - aP;
                          return a.id.localeCompare(b.id);
                        });
                        const party = rankedSettlers.slice(0, colCount);
                        const colonistCombatPower = Math.max(
                          25,
                          Math.round(
                            party.reduce((sum, p) => {
                              const cs = Math.max(p.skills.shooting ?? 0, p.skills.melee ?? 0);
                              const wb =
                                p.weapon === 'charge_rifle'
                                  ? 24
                                  : p.weapon === 'rifle' || p.weapon === 'smg'
                                    ? 18
                                    : p.weapon === 'pistol' || p.weapon === 'bow'
                                      ? 10
                                      : 4;
                              return sum + 28 + cs * 3.5 + wb;
                            }, 0),
                          ),
                        );
                        const socialSkill = party.reduce((mx, p) => Math.max(mx, resolveAdviserSocialSkill(p)), 4);
                        const breachSkill = party.reduce(
                          (mx, p) => Math.max(mx, Math.floor(p.skills.intellectual ?? p.skills.construction ?? 4)),
                          4,
                        );
                        const plantsSkill = party.reduce(
                          (mx, p) => Math.max(mx, Math.floor(p.skills.growing ?? 4)),
                          4,
                        );

                        const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                        const prevLivingExisted = Boolean(aug.livingExpansion);
                        const prevAgriEntry = aug.livingExpansion?.rimworldAgri;

                        const rollbackCaravan = () => {
                          s.resources.meal = mealBefore;
                          s.resources.silver = silverBefore;
                          s.resources.raw_food = rawFoodBefore;
                          s.resources.medicine = medBefore;
                          if (s.wardrobe) s.wardrobe.cloth = clothBefore;
                          try {
                            if (prevLivingExisted && aug.livingExpansion) {
                              if (prevAgriEntry === undefined) {
                                if ('rimworldAgri' in aug.livingExpansion) delete aug.livingExpansion.rimworldAgri;
                              } else if (aug.livingExpansion.rimworldAgri !== prevAgriEntry) {
                                aug.livingExpansion.rimworldAgri = prevAgriEntry;
                              }
                            } else if (
                              !prevLivingExisted &&
                              aug.livingExpansion &&
                              Object.keys(aug.livingExpansion).length <= 1
                            ) {
                              delete aug.livingExpansion;
                            }
                          } catch {
                            // Persisted slot already failed to mutate; all resources restored above.
                          }
                        };

                        try {
                          const workingAgri: AgriTamingCaravanState = {
                            ...agriRead.state,
                            day: Math.max(agriRead.state.day, currentDay),
                            caravans: agriRead.state.caravans.filter(
                              c => c.status === 'outbound' || c.status === 'at_site' || c.status === 'returning',
                            ),
                          };
                          let caravanSuffix =
                            (workingAgri.caravans.length + workingAgri.totalCaravansCompleted + workingAgri.seq + 1) % 999;
                          let caravanId = `lcv-d${currentDay}-${caravanSuffix}`;
                          while (workingAgri.caravans.some(c => c.id === caravanId)) {
                            caravanSuffix = (caravanSuffix + 1) % 999;
                            caravanId = `lcv-d${currentDay}-${caravanSuffix}`;
                          }
                          const questTitleClean =
                            sanitizeCouncilText(targetQuest.title.replace(/_/g, ' '), 22, meta?.secrets) ||
                            WORLD_QUEST_CATALOG[targetQuest.questType].label;
                          const biomeForage =
                            s.biome === 'temperate' ? 0.55 : s.biome === 'desert' ? 0.25 : s.biome === 'tundra' ? 0.20 : 0.45;

                          const dispRes = dispatchWorldCaravan(workingAgri, {
                            id: caravanId,
                            name: `${questTitleClean.slice(0, 14)} Convoy`,
                            questId: targetQuest.id,
                            colonistCount: colCount,
                            colonistCombatPower,
                            socialSkill,
                            breachSkill,
                            plantsSkill,
                            animalIds: selectedAnimals.map(a => a.id),
                            mealsPacked: mealsToPack,
                            cargoGoodId,
                            cargoGoodQty,
                            extraCargoKg: combinedExtraKg,
                            biomeForageEfficiency: biomeForage,
                            useColonyStockpile: false,
                          });

                          if (!dispRes.result.ok) {
                            rollbackCaravan();
                            rejected.push(
                              sanitizeCouncilText(dispRes.result.summary.replace(/_/g, ' '), 110, meta?.secrets) ||
                                'World quest caravan dispatch rejected.',
                            );
                          } else {
                            s.resources.meal = Math.max(
                              0,
                              Math.round((mealBefore - mealsToPack) * 100) / 100,
                            );
                            if (requestedSilver > 0) {
                              s.resources.silver = Math.max(
                                0,
                                Math.round((silverBefore - requestedSilver) * 100) / 100,
                              );
                            }
                            if (cargoGoodId && cargoGoodQty > 0) {
                              if (cargoSource === 'agri_stockpile') {
                                dispRes.state.stockpile[cargoGoodId] = Math.max(
                                  0,
                                  dispRes.state.stockpile[cargoGoodId] - cargoGoodQty,
                                );
                              } else if (cargoSource === 'raw_food') {
                                s.resources.raw_food = Math.max(
                                  0,
                                  Math.round((rawFoodBefore - cargoGoodQty) * 100) / 100,
                                );
                              } else if (cargoSource === 'medicine') {
                                s.resources.medicine = Math.max(
                                  0,
                                  Math.round((medBefore - cargoGoodQty) * 100) / 100,
                                );
                              } else if (cargoSource === 'cloth' && s.wardrobe) {
                                s.wardrobe.cloth = Math.max(0, clothBefore - cargoGoodQty);
                              }
                            }

                            dispRes.state.day = Math.max(dispRes.state.day, currentDay);
                            persistWave63AgriCompact(s, dispRes.state, agriRead.bridgeMeta);

                            const qLabel = WORLD_QUEST_CATALOG[targetQuest.questType].label;
                            const silverSuffix = requestedSilver > 0 ? `, -${requestedSilver} Silver` : '';
                            const packSuffix =
                              selectedAnimals.length > 0
                                ? `, ${selectedAnimals.length} pack beast${selectedAnimals.length === 1 ? '' : 's'}`
                                : '';
                            const label = `Dispatched ${qLabel} caravan to ${questTitleClean} (${colCount} settlers${packSuffix}, ${dispRes.result.totalCargoKg}/${dispRes.result.maxCarryCapacityKg} kg, -${mealsToPack} Meals${silverSuffix})`;
                            questCaravanDispatched = label;
                            next.lastQuestCaravanOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                            applied.push(`World Caravan: ${label}`);
                            changed = true;
                            emitLeaderOrder(
                              `council-quest-caravan-${targetQuest.id.replace(/_/g, '-')}-d${currentDay}`,
                              `Leader World Caravan: ${qLabel}`,
                              `Caravan departed for ${questTitleClean} (${dispRes.result.totalCargoKg}/${dispRes.result.maxCarryCapacityKg} kg)!`,
                              label,
                            );
                          }
                        } catch {
                          rollbackCaravan();
                          rejected.push('World quest caravan dispatch failed and was atomically rolled back.');
                        }
                      }
                    }
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 65A: Leader-only emp_strike_mech_cluster directive (Day >= 10, real component/silver & optional shell steel debit, pops shields / pauses Auto-Mortar / stuns non-adapted mechs, atomic rollback & compact <=850 B persistence).
  let empStrikeExecuted: string | undefined;
  let imperialTitleBestowed: string | undefined;
  let tacticalPsycastCast: string | undefined;

  if (directives.emp_strike_mech_cluster !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Firing an EMP strike requires living colonists.');
    } else {
      const rawEmp = directives.emp_strike_mech_cluster;
      let requestedClusterId: string | undefined;
      let requestedDeliveryMode: EmpDeliveryMode | undefined;
      let validEmpPayload = false;

      if (rawEmp === true) {
        validEmpPayload = true;
      } else if (isValidEmpDeliveryMode(rawEmp)) {
        validEmpPayload = true;
        requestedDeliveryMode = rawEmp;
      } else if (isPlainObject(rawEmp)) {
        const keysOk = Object.keys(rawEmp).every(k => k === 'clusterId' || k === 'deliveryMode');
        const secretBlock = meta?.secrets?.[0];
        const cidOk =
          rawEmp.clusterId === undefined || isSafeCouncilString(rawEmp.clusterId, 1, 32, secretBlock);
        const modeOk =
          rawEmp.deliveryMode === undefined || isValidEmpDeliveryMode(rawEmp.deliveryMode);
        if (keysOk && cidOk && modeOk) {
          validEmpPayload = true;
          if (typeof rawEmp.clusterId === 'string') requestedClusterId = rawEmp.clusterId.trim();
          if (isValidEmpDeliveryMode(rawEmp.deliveryMode)) requestedDeliveryMode = rawEmp.deliveryMode;
        }
      }

      if (!validEmpPayload) {
        rejected.push('Invalid Mechanoid EMP Strike payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_EMP_STRIKE_MIN_DAY) {
          rejected.push(
            `Mechanoid EMP Strike directives unlock on Day ${LEADER_EMP_STRIKE_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const localCrew65 = s.pawns.filter(local);
          const capableCrew65 = localCrew65.filter(
            p => !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          if (capableCrew65.length === 0) {
            rejected.push('No capable settler is available to launch an EMP strike.');
          } else {
            const mechRead = readWave65MechClustersReadOnly(s);
            const evalDay = Math.max(mechRead.state.day, currentDay);
            const candidateClusters = mechRead.persisted
              ? mechRead.state.clusters
                  .filter(c => {
                    if (c.status === 'cleared') return false;
                    if (requestedClusterId && c.id !== requestedClusterId) return false;
                    return (
                      c.buildings.some(b => !b.destroyed && b.hp > 0) ||
                      c.units.some(u => u.alive && u.hp > 0)
                    );
                  })
                  .sort((a, b) => {
                    const aAwake = a.status === 'awakened' ? 10 : 0;
                    const bAwake = b.status === 'awakened' ? 10 : 0;
                    const aThreat =
                      aAwake +
                      a.buildings.filter(
                        x =>
                          !x.destroyed &&
                          x.hp > 0 &&
                          (x.type === 'auto_mortar' ||
                            ((x.type === 'high_shield' || x.type === 'low_shield') && x.shieldHp > 0)) &&
                          evalDay >= x.empDisabledUntilDay,
                      ).length;
                    const bThreat =
                      bAwake +
                      b.buildings.filter(
                        x =>
                          !x.destroyed &&
                          x.hp > 0 &&
                          (x.type === 'auto_mortar' ||
                            ((x.type === 'high_shield' || x.type === 'low_shield') && x.shieldHp > 0)) &&
                          evalDay >= x.empDisabledUntilDay,
                      ).length;
                    if (bThreat !== aThreat) return bThreat - aThreat;
                    return a.id.localeCompare(b.id);
                  })
              : [];

            if (candidateClusters.length === 0) {
              rejected.push('No active mechanoid cluster was found to target with EMP.');
            } else {
              const targetCluster: MechanoidCluster = candidateClusters[0];
              const hasActiveHighShield = targetCluster.buildings.some(
                b =>
                  !b.destroyed &&
                  b.hp > 0 &&
                  b.type === 'high_shield' &&
                  b.shieldHp > 0 &&
                  evalDay >= b.empDisabledUntilDay,
              );

              const steelBefore = Number(s.resources.steel ?? 0);
              const compBefore = Number(s.resources.component ?? 0);
              const silverBefore = Number(s.resources.silver ?? 0);
              const availSteel = Math.max(0, Math.floor(steelBefore));
              const availComp = Math.max(0, Math.floor(compBefore));
              const availSilver = Math.max(0, Math.floor(silverBefore));
              const stockEmpShells = Math.max(0, Math.floor(mechRead.state.stockpile.empShells));

              let deliveryMode: EmpDeliveryMode;
              if (requestedDeliveryMode) {
                deliveryMode = requestedDeliveryMode;
              } else if (stockEmpShells >= 1) {
                deliveryMode = 'emp_shell';
              } else if (hasActiveHighShield) {
                if (
                  availComp >= EMP_DELIVERY_CATALOG.emp_launcher.costComponents &&
                  availSilver >= EMP_DELIVERY_CATALOG.emp_launcher.costSilver
                ) {
                  deliveryMode = 'emp_launcher';
                } else {
                  deliveryMode = 'emp_shell';
                }
              } else {
                deliveryMode = 'emp_grenade';
              }

              const empSpec = EMP_DELIVERY_CATALOG[deliveryMode];
              const fabricateShellSteel =
                deliveryMode === 'emp_shell' && stockEmpShells < empSpec.costEmpShells
                  ? LEADER_EMP_SHELL_FABRICATE_STEEL
                  : 0;

              if (
                availComp < empSpec.costComponents ||
                availSilver < empSpec.costSilver ||
                availSteel < fabricateShellSteel
              ) {
                rejected.push(
                  `Insufficient supplies for ${empSpec.label} (need ${empSpec.costComponents} Components, ${empSpec.costSilver} Silver${fabricateShellSteel > 0 ? `, ${fabricateShellSteel} Steel for shell casing` : ''}).`,
                );
              } else {
                const shooter = [...capableCrew65].sort(
                  (a, b) => (b.skills.shooting ?? 0) - (a.skills.shooting ?? 0) || a.id.localeCompare(b.id),
                )[0];
                const shooterClean =
                  sanitizeCouncilText(shooter.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Colony Gunner';

                const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                const prevLivingExisted = Boolean(aug.livingExpansion);
                const prevMechEntry = aug.livingExpansion?.mechClusters;

                const rollbackEmp = () => {
                  s.resources.steel = steelBefore;
                  s.resources.component = compBefore;
                  s.resources.silver = silverBefore;
                  try {
                    if (prevLivingExisted && aug.livingExpansion) {
                      if (prevMechEntry === undefined) {
                        if ('mechClusters' in aug.livingExpansion) delete aug.livingExpansion.mechClusters;
                      } else if (aug.livingExpansion.mechClusters !== prevMechEntry) {
                        aug.livingExpansion.mechClusters = prevMechEntry;
                      }
                    } else if (
                      !prevLivingExisted &&
                      aug.livingExpansion &&
                      Object.keys(aug.livingExpansion).length <= 1
                    ) {
                      delete aug.livingExpansion;
                    }
                  } catch {
                    // Persisted slot already threw; colony resources restored above.
                  }
                };

                try {
                  const workingMech: MechanoidClustersState = {
                    ...mechRead.state,
                    day: evalDay,
                    stockpile: {
                      ...mechRead.state.stockpile,
                      empShells: stockEmpShells + (fabricateShellSteel > 0 ? 1 : 0),
                      components: availComp,
                      silver: availSilver,
                      steel: Math.max(0, availSteel - fabricateShellSteel),
                    },
                  };
                  const empRes = fireEmpStrikeOnCluster(workingMech, {
                    clusterId: targetCluster.id,
                    deliveryMode,
                    shooterColonistId: shooter.id,
                    shooterName: shooterClean,
                  });
                  if (!empRes.result.ok) {
                    rollbackEmp();
                    rejected.push(
                      sanitizeCouncilText(empRes.result.summary.replace(/_/g, ' '), 96, meta?.secrets) ||
                        'Mechanoid EMP strike rejected.',
                    );
                  } else {
                    const compSpent = empRes.result.costPaid.components;
                    const silvSpent = empRes.result.costPaid.silver;
                    s.resources.steel = Math.max(
                      0,
                      Math.round((steelBefore - fabricateShellSteel) * 100) / 100,
                    );
                    s.resources.component = Math.max(
                      0,
                      Math.round((compBefore - compSpent) * 100) / 100,
                    );
                    s.resources.silver = Math.max(
                      0,
                      Math.round((silverBefore - silvSpent) * 100) / 100,
                    );
                    empRes.state.stockpile.steel = Math.max(0, Math.floor(s.resources.steel));
                    empRes.state.stockpile.components = Math.max(0, Math.floor(s.resources.component ?? 0));
                    empRes.state.stockpile.silver = Math.max(0, Math.floor(s.resources.silver));

                    persistWave65MechClustersCompact(s, empRes.state, mechRead.bridgeMeta);

                    const clusterClean =
                      sanitizeCouncilText(targetCluster.name.replace(/_/g, ' '), 22, meta?.secrets) ||
                      'Mechanoid Cluster';
                    const shieldsPopped = empRes.result.highShieldsPopped + empRes.result.lowShieldsPopped;
                    const steelPart = fabricateShellSteel > 0 ? `-${fabricateShellSteel} Steel, ` : '';
                    const label = `${shooterClean} fired ${empSpec.label} at ${clusterClean} (${steelPart}-${compSpent} Comp, -${silvSpent} Silver; ${shieldsPopped} shields popped, ${empRes.result.autoMortarsPaused} mortars paused, ${empRes.result.stunnedUnitIds.length} stunned)`;
                    empStrikeExecuted = label;
                    next.lastEmpStrikeOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`EMP Strike: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-emp-strike-${targetCluster.id.replace(/_/g, '-')}-d${currentDay}`,
                      `Leader Mechanoid EMP Strike: ${empSpec.label}`,
                      `${shooterClean} disrupted ${clusterClean} with ${empSpec.label}!`,
                      label,
                    );
                  }
                } catch {
                  rollbackEmp();
                  rejected.push('Mechanoid EMP strike failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 65B: Leader-only bestow_imperial_title directive (Day >= 10, conducts earned Bestowing Ceremony or pays real Silver Honor tribute, atomic rollback & compact <=850 B persistence).
  if (directives.bestow_imperial_title !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Imperial title proceedings require living colonists.');
    } else {
      const rawBestow = directives.bestow_imperial_title;
      let requestedColonistId: string | undefined;
      let requestedColonistName: string | undefined;
      let requestedMode: 'ceremony' | 'tribute_silver' | undefined;
      let requestedSilverTribute: number | undefined;
      let validBestowPayload = false;

      if (rawBestow === true) {
        validBestowPayload = true;
      } else if (rawBestow === 'ceremony' || rawBestow === 'tribute_silver') {
        validBestowPayload = true;
        requestedMode = rawBestow;
      } else if (isPlainObject(rawBestow)) {
        const keysOk = Object.keys(rawBestow).every(
          k => k === 'colonistId' || k === 'colonistName' || k === 'mode' || k === 'silverTribute',
        );
        const secretBlock = meta?.secrets?.[0];
        const cidOk =
          rawBestow.colonistId === undefined ||
          isSafeCouncilString(rawBestow.colonistId, 1, 32, secretBlock);
        const cnameOk =
          rawBestow.colonistName === undefined ||
          isSafeCouncilString(rawBestow.colonistName, 1, 32, secretBlock);
        const modeOk =
          rawBestow.mode === undefined ||
          rawBestow.mode === 'ceremony' ||
          rawBestow.mode === 'tribute_silver';
        const tribOk =
          rawBestow.silverTribute === undefined ||
          (typeof rawBestow.silverTribute === 'number' &&
            Number.isInteger(rawBestow.silverTribute) &&
            rawBestow.silverTribute >= 1 &&
            rawBestow.silverTribute <= 50000);
        if (keysOk && cidOk && cnameOk && modeOk && tribOk) {
          validBestowPayload = true;
          if (typeof rawBestow.colonistId === 'string') requestedColonistId = rawBestow.colonistId.trim();
          if (typeof rawBestow.colonistName === 'string') requestedColonistName = rawBestow.colonistName.trim();
          if (rawBestow.mode === 'ceremony' || rawBestow.mode === 'tribute_silver') {
            requestedMode = rawBestow.mode;
          }
          if (typeof rawBestow.silverTribute === 'number') {
            requestedSilverTribute = Math.floor(rawBestow.silverTribute);
          }
        }
      }

      if (!validBestowPayload) {
        rejected.push('Invalid Imperial Title directive payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_BESTOW_TITLE_MIN_DAY) {
          rejected.push(
            `Imperial Title directives unlock on Day ${LEADER_BESTOW_TITLE_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const localCrew65 = s.pawns.filter(local);
          const capableCrew65 = localCrew65.filter(
            p => !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          const localById65 = new Map<string, Pawn>(capableCrew65.map(p => [p.id, p]));
          if (capableCrew65.length === 0) {
            rejected.push('No capable settler is available for an Imperial court proceeding.');
          } else {
            const royaltyRead = readWave65RoyaltyPsycastsReadOnly(s);
            const silverBefore = Number(s.resources.silver ?? 0);
            const availSilver = Math.max(0, Math.floor(silverBefore));
            const matchesPawnSelector = (p: Pawn): boolean => {
              if (requestedColonistId && p.id !== requestedColonistId) return false;
              if (
                requestedColonistName &&
                p.name.toLowerCase() !== requestedColonistName.toLowerCase()
              ) {
                return false;
              }
              return true;
            };

            const isExplicitTribute =
              requestedMode === 'tribute_silver' ||
              (requestedSilverTribute !== undefined && requestedMode !== 'ceremony');

            const ceremonyCandidates = royaltyRead.persisted
              ? royaltyRead.state.colonists
                  .filter(rec => {
                    if (rec.psychicComaDays > 0) return false;
                    const pawn = localById65.get(rec.id);
                    if (!pawn || !matchesPawnSelector(pawn)) return false;
                    const nextTitle = getNextImperialTitle(rec.title);
                    if (!nextTitle) return false;
                    return rec.honor >= IMPERIAL_TITLE_CATALOG[nextTitle].honorCost;
                  })
                  .sort((a, b) => b.honor - a.honor || a.id.localeCompare(b.id))
              : [];

            const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
            const prevLivingExisted = Boolean(aug.livingExpansion);
            const prevRoyaltyEntry = aug.livingExpansion?.royaltyPsycasts;

            if (!isExplicitTribute && ceremonyCandidates.length > 0) {
              // Conduct earned Bestowing Ceremony spending real accumulated Imperial Honor
              const rec = ceremonyCandidates[0];
              const pawn = localById65.get(rec.id)!;
              const moodBefore = pawn.mood;
              const thoughtsBefore = pawn.thoughts.map(th => ({ ...th }));

              const rollbackCeremony = () => {
                pawn.mood = moodBefore;
                pawn.thoughts = thoughtsBefore;
                try {
                  if (prevLivingExisted && aug.livingExpansion) {
                    if (prevRoyaltyEntry === undefined) {
                      if ('royaltyPsycasts' in aug.livingExpansion) delete aug.livingExpansion.royaltyPsycasts;
                    } else if (aug.livingExpansion.royaltyPsycasts !== prevRoyaltyEntry) {
                      aug.livingExpansion.royaltyPsycasts = prevRoyaltyEntry;
                    }
                  } else if (
                    !prevLivingExisted &&
                    aug.livingExpansion &&
                    Object.keys(aug.livingExpansion).length <= 1
                  ) {
                    delete aug.livingExpansion;
                  }
                } catch {
                  // Persisted slot already threw; pawn mood & thoughts restored above.
                }
              };

              try {
                const workingRoyalty: RimworldRoyaltyPsycastsState = {
                  ...royaltyRead.state,
                  day: Math.max(royaltyRead.state.day, currentDay),
                };
                const bRes = conductBestowingCeremony(workingRoyalty, {
                  colonistId: rec.id,
                  bestowerPresent: true,
                });
                if (!bRes.result.ok || bRes.result.newTitle === 'none') {
                  rollbackCeremony();
                  rejected.push(
                    sanitizeCouncilText(bRes.result.summary.replace(/_/g, ' '), 96, meta?.secrets) ||
                      'Bestowing Ceremony rejected.',
                  );
                } else {
                  if (bRes.result.courtEvaluation) {
                    const delta = bRes.result.courtEvaluation.throneRoomMoodDelta;
                    if (delta !== 0) {
                      pawn.mood = Math.max(0, Math.min(100, Math.round((pawn.mood ?? 65) + delta)));
                      addThought(
                        pawn,
                        delta > 0 ? 'royal_majesty_throne' : 'royal_discontent_throne',
                        delta > 0 ? 'Royal Majesty' : 'Royal Discontent',
                        delta,
                        SECONDS_PER_DAY * 2.0,
                        s.gameTime,
                      );
                    }
                  }

                  bRes.state.day = Math.max(bRes.state.day, currentDay);
                  persistWave65RoyaltyPsycastsCompact(s, bRes.state, royaltyRead.bridgeMeta);

                  const nobleClean =
                    sanitizeCouncilText(pawn.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Settler';
                  const label = `${nobleClean} ascended to ${bRes.result.newTitleLabel} via Bestowing Ceremony (Psylink Level ${bRes.result.newPsylinkLevel}, -${bRes.result.honorSpent} earned Honor)`;
                  imperialTitleBestowed = label;
                  next.lastImperialTitleOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                  applied.push(`Imperial Title: ${label}`);
                  changed = true;
                  emitLeaderOrder(
                    `council-bestow-title-${rec.id.replace(/_/g, '-')}-d${currentDay}`,
                    `Leader Imperial Bestowing: ${bRes.result.newTitleLabel}`,
                    `${nobleClean} was crowned ${bRes.result.newTitleLabel}!`,
                    label,
                  );
                }
              } catch {
                rollbackCeremony();
                rejected.push('Bestowing Ceremony failed and was atomically rolled back.');
              }
            } else if (requestedMode === 'ceremony') {
              rejected.push(
                'No matching capable colonist holds enough earned Imperial Honor for a Bestowing Ceremony.',
              );
            } else {
              // Paid real Silver Honor tribute (SILVER_PER_HONOR = 250 Silver per +1 Honor, zero freebies!)
              const tributeOffer = requestedSilverTribute ?? SILVER_PER_HONOR;
              if (tributeOffer < SILVER_PER_HONOR) {
                rejected.push(
                  `Imperial Tribute Collector requires at least ${SILVER_PER_HONOR} Silver per Honor point.`,
                );
              } else if (availSilver < tributeOffer) {
                rejected.push(
                  `Insufficient Silver for Imperial Honor tribute (need ${tributeOffer} Silver, have ${availSilver}).`,
                );
              } else {
                const matchingPawns = capableCrew65
                  .filter(matchesPawnSelector)
                  .sort((a, b) => {
                    const aReg = royaltyRead.state.colonists.some(c => c.id === a.id) ? 1 : 0;
                    const bReg = royaltyRead.state.colonists.some(c => c.id === b.id) ? 1 : 0;
                    if (bReg !== aReg) return bReg - aReg;
                    const aSoc = Math.floor(a.origin?.socialSkill ?? a.skills.intellectual ?? 0);
                    const bSoc = Math.floor(b.origin?.socialSkill ?? b.skills.intellectual ?? 0);
                    if (bSoc !== aSoc) return bSoc - aSoc;
                    return a.id.localeCompare(b.id);
                  });

                if (matchingPawns.length === 0) {
                  rejected.push('No matching capable colonist was found for Imperial Honor tribute.');
                } else {
                  const recipient = matchingPawns[0];
                  const rollbackTribute = () => {
                    s.resources.silver = silverBefore;
                    try {
                      if (prevLivingExisted && aug.livingExpansion) {
                        if (prevRoyaltyEntry === undefined) {
                          if ('royaltyPsycasts' in aug.livingExpansion) delete aug.livingExpansion.royaltyPsycasts;
                        } else if (aug.livingExpansion.royaltyPsycasts !== prevRoyaltyEntry) {
                          aug.livingExpansion.royaltyPsycasts = prevRoyaltyEntry;
                        }
                      } else if (
                        !prevLivingExisted &&
                        aug.livingExpansion &&
                        Object.keys(aug.livingExpansion).length <= 1
                      ) {
                        delete aug.livingExpansion;
                      }
                    } catch {
                      // Persisted slot already threw; Silver restored above.
                    }
                  };

                  try {
                    let workingRoyalty: RimworldRoyaltyPsycastsState = {
                      ...royaltyRead.state,
                      day: Math.max(royaltyRead.state.day, currentDay),
                    };
                    const recipientClean =
                      sanitizeCouncilText(recipient.name.replace(/_/g, ' '), 18, meta?.secrets) || 'Settler';
                    if (!workingRoyalty.colonists.some(c => c.id === recipient.id)) {
                      const regRes = registerRoyaltyColonist(workingRoyalty, {
                        id: recipient.id,
                        name: recipientClean,
                      });
                      if (!regRes.ok) {
                        rollbackTribute();
                        rejected.push(
                          sanitizeCouncilText(
                            (regRes.reason ?? 'Imperial registry full.').replace(/_/g, ' '),
                            96,
                            meta?.secrets,
                          ),
                        );
                        workingRoyalty = regRes.state;
                      } else {
                        workingRoyalty = regRes.state;
                      }
                    }

                    if (workingRoyalty.colonists.some(c => c.id === recipient.id)) {
                      const honorRes = awardImperialHonor(workingRoyalty, {
                        colonistId: recipient.id,
                        colonistName: recipientClean,
                        source: 'tribute_silver',
                        amount: tributeOffer,
                        tributeCollectorPresent: true,
                      });
                      if (!honorRes.result.ok || honorRes.result.resourceSpent <= 0) {
                        rollbackTribute();
                        rejected.push(
                          sanitizeCouncilText(honorRes.result.summary.replace(/_/g, ' '), 96, meta?.secrets) ||
                            'Imperial Honor tribute rejected.',
                        );
                      } else {
                        const spentSilver = honorRes.result.resourceSpent;
                        s.resources.silver = Math.max(
                          0,
                          Math.round((silverBefore - spentSilver) * 100) / 100,
                        );
                        honorRes.state.day = Math.max(honorRes.state.day, currentDay);
                        persistWave65RoyaltyPsycastsCompact(s, honorRes.state, royaltyRead.bridgeMeta);

                        const label = `${recipientClean} paid ${spentSilver} Silver Imperial tribute for +${honorRes.result.honorGained} Honor (${honorRes.result.honorTotal} total)`;
                        imperialTitleBestowed = label;
                        next.lastImperialTitleOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                        applied.push(`Imperial Tribute: ${label}`);
                        changed = true;
                        emitLeaderOrder(
                          `council-imperial-tribute-${recipient.id.replace(/_/g, '-')}-d${currentDay}`,
                          'Leader Imperial Honor Tribute',
                          `${recipientClean} paid ${spentSilver} Silver for +${honorRes.result.honorGained} Honor!`,
                          label,
                        );
                      }
                    }
                  } catch {
                    rollbackTribute();
                    rejected.push('Imperial Honor tribute failed and was atomically rolled back.');
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 65C: Leader-only cast_tactical_psycast directive (Day >= 10, casts an unlocked Psycast obeying Psyfocus & Neural Heat limits, atomic rollback & compact <=850 B persistence).
  if (directives.cast_tactical_psycast !== undefined) {
    const psyRes = applyCastTacticalPsycastDirective(
      s,
      directives.cast_tactical_psycast,
      next,
      grant,
      leaderSpeech,
      applied,
      rejected,
      meta,
      emitLeaderOrder,
    );
    if (psyRes.changed) changed = true;
    tacticalPsycastCast = psyRes.tacticalPsycastCast;
  }

  // Wave 66A: Leader-only gestate_combat_mech directive (Day >= 10, real Steel/Component/Subcore debit & Mechanitor Bandwidth check, atomic rollback & compact <=850 B persistence).
  let combatMechGestated: string | undefined;
  let wastepacksAtomized: string | undefined;
  let ideologyRitualHosted: string | undefined;

  if (directives.gestate_combat_mech !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Gestating a combat mechanoid requires living colonists.');
    } else {
      const rawMech = directives.gestate_combat_mech;
      let requestedMechType: CombatMechTypeId | undefined;
      let requestedMechanitorId: string | undefined;
      let requestedMechanitorName: string | undefined;
      let requestedMechName: string | undefined;
      let validMechPayload = false;

      if (rawMech === true) {
        validMechPayload = true;
      } else if (isValidCombatMechTypeId(rawMech)) {
        validMechPayload = true;
        requestedMechType = rawMech;
      } else if (isPlainObject(rawMech)) {
        const keysOk = Object.keys(rawMech).every(
          k => k === 'mechType' || k === 'mechanitorId' || k === 'mechanitorName' || k === 'mechName',
        );
        const secretBlock = meta?.secrets?.[0];
        const typeOk = rawMech.mechType === undefined || isValidCombatMechTypeId(rawMech.mechType);
        const midOk =
          rawMech.mechanitorId === undefined ||
          isSafeCouncilString(rawMech.mechanitorId, 1, 32, secretBlock);
        const mnameOk =
          rawMech.mechanitorName === undefined ||
          isSafeCouncilString(rawMech.mechanitorName, 1, 32, secretBlock);
        const nameOk =
          rawMech.mechName === undefined ||
          isSafeCouncilString(rawMech.mechName, 1, 18, secretBlock);
        if (keysOk && typeOk && midOk && mnameOk && nameOk) {
          validMechPayload = true;
          if (isValidCombatMechTypeId(rawMech.mechType)) requestedMechType = rawMech.mechType;
          if (typeof rawMech.mechanitorId === 'string') requestedMechanitorId = rawMech.mechanitorId.trim();
          if (typeof rawMech.mechanitorName === 'string') requestedMechanitorName = rawMech.mechanitorName.trim();
          if (typeof rawMech.mechName === 'string') requestedMechName = rawMech.mechName.trim();
        }
      }

      if (!validMechPayload) {
        rejected.push('Invalid Combat Mechanoid gestation payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_GESTATE_COMBAT_MECH_MIN_DAY) {
          rejected.push(
            `Combat Mechanoid gestation directives unlock on Day ${LEADER_GESTATE_COMBAT_MECH_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const localCrew66 = s.pawns.filter(local);
          const capableCrew66 = localCrew66.filter(
            p => !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          const localById66 = new Map<string, Pawn>(capableCrew66.map(p => [p.id, p]));
          if (capableCrew66.length === 0) {
            rejected.push('No capable settler is available to oversee combat mechanoid gestation.');
          } else {
            const bioRead = readWave66BiotechXenoReadOnly(s);
            const matchingMechanitors = bioRead.persisted
              ? bioRead.state.colonists
                  .filter(c => {
                    if (!c.alive || !c.isMechanitor || c.implantationComaDays > 0) return false;
                    const p = localById66.get(c.id);
                    if (!p) return false;
                    if (requestedMechanitorId && c.id !== requestedMechanitorId) return false;
                    if (
                      requestedMechanitorName &&
                      p.name.toLowerCase() !== requestedMechanitorName.toLowerCase()
                    ) {
                      return false;
                    }
                    return true;
                  })
                  .map(c => ({
                    rec: c,
                    pawn: localById66.get(c.id)!,
                    bw: computeMechanitorBandwidth(bioRead.state, c.id),
                  }))
                  .sort((a, b) => b.bw.freeBandwidth - a.bw.freeBandwidth || a.rec.id.localeCompare(b.rec.id))
              : [];

            if (matchingMechanitors.length === 0) {
              rejected.push('No linked living Mechanitor is available to gestate a combat mechanoid.');
            } else if (bioRead.state.mechs.length >= MAX_COMBAT_MECHS) {
              rejected.push(`Colony combat mechanoid bay limit (${MAX_COMBAT_MECHS}) reached.`);
            } else {
              const chosenMaster = matchingMechanitors[0];
              let mechType: CombatMechTypeId;
              if (requestedMechType) {
                mechType = requestedMechType;
              } else {
                const activeMechs = bioRead.state.mechs.filter(
                  m => m.status === 'active' || m.status === 'recharging',
                );
                const hasMilitor = activeMechs.some(m => m.mechType === 'militor');
                const hasScorcher = activeMechs.some(m => m.mechType === 'scorcher');
                const hasTunneler = activeMechs.some(m => m.mechType === 'tunneler');
                if (!hasMilitor) {
                  mechType = 'militor';
                } else if (!hasScorcher && chosenMaster.bw.freeBandwidth >= 2) {
                  mechType = 'scorcher';
                } else if (!hasTunneler && chosenMaster.bw.freeBandwidth >= 3) {
                  mechType = 'tunneler';
                } else if (chosenMaster.bw.freeBandwidth >= 4 && bioRead.state.stockpile.highSubcores > 0) {
                  mechType = 'diabolus';
                } else {
                  mechType = 'militor';
                }
              }

              const spec = COMBAT_MECH_CATALOG[mechType];
              if (chosenMaster.bw.freeBandwidth < spec.bandwidthCost) {
                rejected.push(
                  `Insufficient Mechanitor Bandwidth for ${spec.label} (needs ${spec.bandwidthCost} BW, ${chosenMaster.bw.freeBandwidth}/${chosenMaster.bw.totalBandwidth} BW free).`,
                );
              } else {
                const powerSnap = getColonyPower(s);
                const powerBreak = getColonyPowerBreakdown(s);
                const solarFlare = s.weather?.type === 'solar_flare';
                const gridPowered = !solarFlare && powerSnap.powered;
                const surplusPowerW = gridPowered ? Math.max(0, Math.floor(powerBreak.netW)) : 0;

                const steelBefore = Number(s.resources.steel ?? 0);
                const compBefore = Number(s.resources.component ?? 0);
                const availSteel = Math.max(0, Math.floor(steelBefore));
                const availComp = Math.max(0, Math.floor(compBefore));

                const hasSubcore = getWave66SubcoreStock(bioRead.state.stockpile, spec.subcoreTier) >= 1;
                const subSpec = SUBCORE_TIER_CATALOG[spec.subcoreTier];
                const reqSteel = spec.steelCost + (hasSubcore ? 0 : subSpec.steelCost);
                const reqComp = spec.componentCost + (hasSubcore ? 0 : subSpec.componentCost);
                const reqPowerW = hasSubcore
                  ? spec.gestatorPowerW
                  : Math.max(spec.gestatorPowerW, subSpec.powerRequiredW);

                if (!gridPowered || surplusPowerW < reqPowerW) {
                  rejected.push(
                    `Mech Gestator requires ${reqPowerW}W surplus grid power for ${spec.label} (${surplusPowerW}W available).`,
                  );
                } else if (availSteel < reqSteel || availComp < reqComp) {
                  rejected.push(
                    `Insufficient fabrication supplies for ${spec.label} (need ${reqSteel} Steel and ${reqComp} Components${hasSubcore ? '' : ` including ${subSpec.label}`}).`,
                  );
                } else {
                  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                  const prevLivingExisted = Boolean(aug.livingExpansion);
                  const prevBiotechEntry = aug.livingExpansion?.biotechXeno;

                  const rollbackGestate = () => {
                    s.resources.steel = steelBefore;
                    s.resources.component = compBefore;
                    try {
                      if (prevLivingExisted && aug.livingExpansion) {
                        if (prevBiotechEntry === undefined) {
                          if ('biotechXeno' in aug.livingExpansion) delete aug.livingExpansion.biotechXeno;
                        } else if (aug.livingExpansion.biotechXeno !== prevBiotechEntry) {
                          aug.livingExpansion.biotechXeno = prevBiotechEntry;
                        }
                      } else if (
                        !prevLivingExisted &&
                        aug.livingExpansion &&
                        Object.keys(aug.livingExpansion).length <= 1
                      ) {
                        delete aug.livingExpansion;
                      }
                    } catch {
                      // Persisted slot already threw; colony resources restored above.
                    }
                  };

                  try {
                    let workingBio: RimworldBiotechXenogeneticsState = {
                      ...bioRead.state,
                      day: Math.max(bioRead.state.day, currentDay),
                      stockpile: {
                        ...bioRead.state.stockpile,
                        steel: availSteel,
                        components: availComp,
                      },
                    };
                    let totalSteelSpent = 0;
                    let totalCompSpent = 0;
                    let subcoreCrafted = false;

                    if (!hasSubcore) {
                      const subRes = craftMechSubcore(workingBio, {
                        tier: spec.subcoreTier,
                        encoderPowered: gridPowered,
                        availablePowerW: surplusPowerW,
                      });
                      if (!subRes.result.ok) {
                        rollbackGestate();
                        rejected.push(
                          sanitizeCouncilText(
                            (subRes.result.reason ?? subRes.result.summary).replace(/_/g, ' '),
                            96,
                            meta?.secrets,
                          ) || 'Subcore fabrication rejected.',
                        );
                        workingBio = bioRead.state;
                      } else {
                        workingBio = subRes.state;
                        totalSteelSpent += subRes.result.steelSpent;
                        totalCompSpent += subRes.result.componentsSpent;
                        subcoreCrafted = true;
                      }
                    }

                    if (hasSubcore || subcoreCrafted) {
                      const gestRes = gestateCombatMech(workingBio, {
                        mechanitorId: chosenMaster.rec.id,
                        mechType,
                        mechName: requestedMechName
                          ? sanitizeCouncilText(requestedMechName.replace(/_/g, ' '), 18, meta?.secrets)
                          : undefined,
                        gestatorPowered: gridPowered,
                        availablePowerW: surplusPowerW,
                      });
                      if (!gestRes.result.ok || !gestRes.result.mech) {
                        rollbackGestate();
                        rejected.push(
                          sanitizeCouncilText(
                            (gestRes.result.reason ?? gestRes.result.summary).replace(/_/g, ' '),
                            96,
                            meta?.secrets,
                          ) || 'Combat mechanoid gestation rejected.',
                        );
                      } else {
                        totalSteelSpent += gestRes.result.steelSpent;
                        totalCompSpent += gestRes.result.componentsSpent;
                        s.resources.steel = Math.max(
                          0,
                          Math.round((steelBefore - totalSteelSpent) * 100) / 100,
                        );
                        s.resources.component = Math.max(
                          0,
                          Math.round((compBefore - totalCompSpent) * 100) / 100,
                        );
                        gestRes.state.stockpile.steel = Math.max(0, Math.floor(s.resources.steel));
                        gestRes.state.stockpile.components = Math.max(
                          0,
                          Math.floor(s.resources.component ?? 0),
                        );
                        gestRes.state.day = Math.max(gestRes.state.day, currentDay);

                        persistWave66BiotechXenoCompact(s, gestRes.state, bioRead.bridgeMeta);

                        const masterClean =
                          sanitizeCouncilText(
                            chosenMaster.pawn.name.replace(/_/g, ' '),
                            20,
                            meta?.secrets,
                          ) || 'Mechanitor';
                        const label = `${masterClean} gestated ${spec.label} (${gestRes.result.usedBandwidth}/${gestRes.result.totalBandwidth} BW; -${totalSteelSpent} Steel, -${totalCompSpent} Comp, ${subcoreCrafted ? `crafted & used ${subSpec.label}` : `used ${subSpec.label}`})`;
                        combatMechGestated = label;
                        next.lastCombatMechOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                        applied.push(`Combat Mech: ${label}`);
                        changed = true;
                        emitLeaderOrder(
                          `council-gestate-mech-${mechType}-d${currentDay}`,
                          `Leader Combat Mech Gestation: ${spec.label}`,
                          `${masterClean} brought a new ${spec.label} online!`,
                          label,
                        );
                      }
                    }
                  } catch {
                    rollbackGestate();
                    rejected.push('Combat mechanoid gestation failed and was atomically rolled back.');
                  }
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 66B: Leader-only atomize_toxic_wastepacks directive (Day >= 10, requires >= 800W surplus power & wastepacks > 0, atomic rollback & compact <=850 B persistence).
  if (directives.atomize_toxic_wastepacks !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Running the Wastepack Atomizer requires living colonists.');
    } else {
      const rawAtom = directives.atomize_toxic_wastepacks;
      let requestedCount: number | undefined;
      let requestedBagPollution = false;
      let validAtomPayload = false;

      if (rawAtom === true) {
        validAtomPayload = true;
      } else if (typeof rawAtom === 'number' && Number.isInteger(rawAtom) && rawAtom >= 1 && rawAtom <= 50) {
        validAtomPayload = true;
        requestedCount = rawAtom;
      } else if (isPlainObject(rawAtom)) {
        const keysOk = Object.keys(rawAtom).every(k => k === 'count' || k === 'bagPollution');
        const cntOk =
          rawAtom.count === undefined ||
          (typeof rawAtom.count === 'number' &&
            Number.isInteger(rawAtom.count) &&
            rawAtom.count >= 1 &&
            rawAtom.count <= 50);
        const bagOk = rawAtom.bagPollution === undefined || typeof rawAtom.bagPollution === 'boolean';
        if (keysOk && cntOk && bagOk) {
          validAtomPayload = true;
          if (typeof rawAtom.count === 'number') requestedCount = Math.floor(rawAtom.count);
          if (typeof rawAtom.bagPollution === 'boolean') requestedBagPollution = rawAtom.bagPollution;
        }
      }

      if (!validAtomPayload) {
        rejected.push('Invalid Wastepack Atomizer directive payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_ATOMIZE_WASTEPACKS_MIN_DAY) {
          rejected.push(
            `Wastepack Atomizer directives unlock on Day ${LEADER_ATOMIZE_WASTEPACKS_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const localCrew66 = s.pawns.filter(local);
          const capableCrew66 = localCrew66.filter(
            p => !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          if (capableCrew66.length === 0) {
            rejected.push('No capable settler is available to operate the Wastepack Atomizer.');
          } else {
            const powerSnap = getColonyPower(s);
            const powerBreak = getColonyPowerBreakdown(s);
            const solarFlare = s.weather?.type === 'solar_flare';
            const gridPowered = !solarFlare && powerSnap.powered;
            const surplusPowerW = gridPowered ? Math.max(0, Math.floor(powerBreak.netW)) : 0;

            if (!gridPowered || surplusPowerW < ATOMIZER_POWER_W) {
              rejected.push(
                `Wastepack Atomizer requires at least ${ATOMIZER_POWER_W}W surplus grid power (${surplusPowerW}W available).`,
              );
            } else {
              const bioRead = readWave66BiotechXenoReadOnly(s);
              const canBag = requestedBagPollution && bioRead.state.tilePollutionPct > 0;
              if (!bioRead.persisted || (bioRead.state.wastepacksStored <= 0 && !canBag)) {
                rejected.push('No Toxic Wastepacks are stored to atomize.');
              } else {
                const operator = [...capableCrew66].sort((a, b) => {
                  const aSk = Math.max(a.skills.intellectual ?? 0, a.skills.construction ?? 0);
                  const bSk = Math.max(b.skills.intellectual ?? 0, b.skills.construction ?? 0);
                  if (bSk !== aSk) return bSk - aSk;
                  return a.id.localeCompare(b.id);
                })[0];
                const prevRest = operator.rest;
                const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                const prevLivingExisted = Boolean(aug.livingExpansion);
                const prevBiotechEntry = aug.livingExpansion?.biotechXeno;

                const rollbackAtomize = () => {
                  operator.rest = prevRest;
                  try {
                    if (prevLivingExisted && aug.livingExpansion) {
                      if (prevBiotechEntry === undefined) {
                        if ('biotechXeno' in aug.livingExpansion) delete aug.livingExpansion.biotechXeno;
                      } else if (aug.livingExpansion.biotechXeno !== prevBiotechEntry) {
                        aug.livingExpansion.biotechXeno = prevBiotechEntry;
                      }
                    } else if (
                      !prevLivingExisted &&
                      aug.livingExpansion &&
                      Object.keys(aug.livingExpansion).length <= 1
                    ) {
                      delete aug.livingExpansion;
                    }
                  } catch {
                    // Persisted slot already threw; operator rest restored above.
                  }
                };

                try {
                  let workingBio: RimworldBiotechXenogeneticsState = {
                    ...bioRead.state,
                    day: Math.max(bioRead.state.day, currentDay),
                  };
                  let baggedCount = 0;
                  if (workingBio.wastepacksStored <= 0 && canBag) {
                    const bagRes = bagPollutedTerrain(workingBio, {
                      packsToBag: requestedCount ?? 2,
                      workPointsProvided: (requestedCount ?? 2) * BAG_POLLUTION_WORK_PER_PACK,
                    });
                    if (bagRes.result.ok && bagRes.result.packsCreated > 0) {
                      workingBio = bagRes.state;
                      baggedCount = bagRes.result.packsCreated;
                    }
                  }

                  const targetPacks = Math.min(
                    workingBio.wastepacksStored,
                    requestedCount ?? Math.min(workingBio.wastepacksStored, 6),
                  );
                  const atomRes = atomizeWastepacks(workingBio, {
                    count: targetPacks,
                    atomizerPowered: gridPowered,
                    availablePowerW: surplusPowerW,
                    workPointsProvided: targetPacks * ATOMIZER_WORK_PER_PACK,
                  });
                  if (!atomRes.result.ok || atomRes.result.atomizedCount <= 0) {
                    rollbackAtomize();
                    rejected.push(
                      sanitizeCouncilText(
                        (atomRes.result.reason ?? atomRes.result.summary).replace(/_/g, ' '),
                        96,
                        meta?.secrets,
                      ) || 'Wastepack Atomizer rejected.',
                    );
                  } else {
                    operator.rest = Math.max(
                      5,
                      Math.round((prevRest - Math.min(18, atomRes.result.atomizedCount * 2 + baggedCount)) * 100) / 100,
                    );
                    atomRes.state.day = Math.max(atomRes.state.day, currentDay);
                    persistWave66BiotechXenoCompact(s, atomRes.state, bioRead.bridgeMeta);

                    const opClean =
                      sanitizeCouncilText(operator.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Technician';
                    const bagClause = baggedCount > 0 ? `bagged ${baggedCount} polluted packs and ` : '';
                    const label = `${opClean} ${bagClause}atomized ${atomRes.result.atomizedCount} Toxic Wastepack${atomRes.result.atomizedCount === 1 ? '' : 's'} using ${ATOMIZER_POWER_W}W grid power (${atomRes.result.wastepacksRemaining} left)`;
                    wastepacksAtomized = label;
                    next.lastWastepackAtomizeOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`Wastepack Atomizer: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-atomize-wastepacks-d${currentDay}`,
                      'Leader Wastepack Atomization',
                      `${opClean} cleanly atomized ${atomRes.result.atomizedCount} Toxic Wastepacks!`,
                      label,
                    );
                  }
                } catch {
                  rollbackAtomize();
                  rejected.push('Wastepack atomization failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 66C: Leader-only host_ideology_ritual directive (Day >= 10, hosts one of the 5 Altar Rituals with real meal/wood/silver debit & 6d cooldown, atomic rollback & compact <=850 B persistence).
  if (directives.host_ideology_ritual !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Hosting an Altar Ritual requires living colonists.');
    } else {
      const rawRit = directives.host_ideology_ritual;
      let requestedRitualId: IdeologyRitualId | undefined;
      let requestedDissenterId: string | undefined;
      let requestedDissenterName: string | undefined;
      let validRitPayload = false;

      if (rawRit === true) {
        validRitPayload = true;
      } else if (isValidIdeologyRitualId(rawRit)) {
        validRitPayload = true;
        requestedRitualId = rawRit;
      } else if (isPlainObject(rawRit)) {
        const keysOk = Object.keys(rawRit).every(
          k => k === 'ritualId' || k === 'targetDissenterId' || k === 'targetDissenterName',
        );
        const secretBlock = meta?.secrets?.[0];
        const ridOk = rawRit.ritualId === undefined || isValidIdeologyRitualId(rawRit.ritualId);
        const didOk =
          rawRit.targetDissenterId === undefined ||
          isSafeCouncilString(rawRit.targetDissenterId, 1, 32, secretBlock);
        const dnameOk =
          rawRit.targetDissenterName === undefined ||
          isSafeCouncilString(rawRit.targetDissenterName, 1, 32, secretBlock);
        if (keysOk && ridOk && didOk && dnameOk) {
          validRitPayload = true;
          if (isValidIdeologyRitualId(rawRit.ritualId)) requestedRitualId = rawRit.ritualId;
          if (typeof rawRit.targetDissenterId === 'string') requestedDissenterId = rawRit.targetDissenterId.trim();
          if (typeof rawRit.targetDissenterName === 'string') requestedDissenterName = rawRit.targetDissenterName.trim();
        }
      }

      if (!validRitPayload) {
        rejected.push('Invalid Ideology Altar Ritual payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_HOST_IDEOLOGY_RITUAL_MIN_DAY) {
          rejected.push(
            `Ideology Altar Ritual directives unlock on Day ${LEADER_HOST_IDEOLOGY_RITUAL_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const localCrew66 = s.pawns.filter(local);
          const capableCrew66 = localCrew66.filter(
            p => !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          const localById66 = new Map<string, Pawn>(capableCrew66.map(p => [p.id, p]));
          if (capableCrew66.length === 0) {
            rejected.push('No capable settler is available to attend an Altar Ritual.');
          } else {
            const ideoRead = readWave66IdeologyPreceptsReadOnly(s);
            const evalDay = Math.max(ideoRead.state.day, currentDay);
            const ideoEval: RimworldIdeologyPreceptsState = {
              ...ideoRead.state,
              day: evalDay,
            };

            const enshrinedCount = getEnshrinedRelicBonuses(ideoEval).enshrinedCount;
            const matchingDissenter = ideoEval.colonists.find(c => {
              if (c.creedId === ideoEval.creed.id) return false;
              if (requestedDissenterId && c.id !== requestedDissenterId) return false;
              if (
                requestedDissenterName &&
                c.name.toLowerCase() !== requestedDissenterName.toLowerCase()
              ) {
                return false;
              }
              return true;
            });

            let chosenRitualId: IdeologyRitualId | undefined = requestedRitualId;
            if (!chosenRitualId) {
              const priorityOrder: IdeologyRitualId[] = [
                'lantern_festival',
                'duel_gladiator',
                'funeral_remembrance',
                ...(matchingDissenter ? (['conversion_ceremony'] as const) : []),
                ...(enshrinedCount > 0 ? (['relic_veneration'] as const) : []),
              ];
              chosenRitualId =
                priorityOrder.find(rid => getRitualCooldownRemainingDays(ideoEval, rid) <= 0) ??
                'lantern_festival';
            }

            const ritSpec = RITUAL_CATALOG[chosenRitualId];
            const cdRem = getRitualCooldownRemainingDays(ideoEval, chosenRitualId);
            if (cdRem > 0) {
              rejected.push(
                `${ritSpec.label} is on Altar Ritual cooldown (${cdRem}d remaining of ${ritSpec.cooldownDays}d).`,
              );
            } else if (ritSpec.requiresEnshrinedRelic && enshrinedCount <= 0) {
              rejected.push(
                `${ritSpec.label} requires at least one Sacred Relic enshrined on the colony Altar.`,
              );
            } else if (ritSpec.requiresDissenterTarget && !matchingDissenter) {
              rejected.push(
                `${ritSpec.label} requires a dissenting settler who follows another creed.`,
              );
            } else {
              const mealBefore = Number(s.resources.meal ?? 0);
              const woodBefore = Number(s.resources.wood ?? 0);
              const silverBefore = Number(s.resources.silver ?? 0);
              const availMeal = Math.max(0, Math.floor(mealBefore));
              const availWood = Math.max(0, Math.floor(woodBefore));
              const availSilver = Math.max(0, Math.floor(silverBefore));

              const cost = ritSpec.resourceCost;
              const stockTea = Math.max(0, Math.floor(ideoEval.festivalStockpile.teaBrew));
              const teaFromStock = Math.min(stockTea, cost.teaBrew);
              const missingTea = cost.teaBrew - teaFromStock;
              const totalMealDebit = cost.meals + missingTea * LEADER_IDEO_RITUAL_TEA_BREW_MEAL_COST;
              const totalWoodDebit = cost.wood;
              const totalSilverDebit = cost.silver + missingTea * LEADER_IDEO_RITUAL_TEA_BREW_SILVER_COST;

              if (
                availMeal < totalMealDebit ||
                availWood < totalWoodDebit ||
                availSilver < totalSilverDebit
              ) {
                rejected.push(
                  `Insufficient festival supplies for ${ritSpec.label} (need ${totalMealDebit} Meals, ${totalWoodDebit} Wood, ${totalSilverDebit} Silver).`,
                );
              } else {
                const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                const prevLivingExisted = Boolean(aug.livingExpansion);
                const prevIdeoEntry = aug.livingExpansion?.ideologyPrecepts;
                const moodSnapshots = capableCrew66.map(p => ({
                  pawn: p,
                  mood: p.mood,
                  thoughts: p.thoughts.map(th => ({ ...th })),
                }));

                const rollbackRitual = () => {
                  s.resources.meal = mealBefore;
                  s.resources.wood = woodBefore;
                  s.resources.silver = silverBefore;
                  for (const snap of moodSnapshots) {
                    snap.pawn.mood = snap.mood;
                    snap.pawn.thoughts = snap.thoughts;
                  }
                  try {
                    if (prevLivingExisted && aug.livingExpansion) {
                      if (prevIdeoEntry === undefined) {
                        if ('ideologyPrecepts' in aug.livingExpansion) delete aug.livingExpansion.ideologyPrecepts;
                      } else if (aug.livingExpansion.ideologyPrecepts !== prevIdeoEntry) {
                        aug.livingExpansion.ideologyPrecepts = prevIdeoEntry;
                      }
                    } else if (
                      !prevLivingExisted &&
                      aug.livingExpansion &&
                      Object.keys(aug.livingExpansion).length <= 1
                    ) {
                      delete aug.livingExpansion;
                    }
                  } catch {
                    // Persisted slot already threw; colony resources & mood restored above.
                  }
                };

                try {
                  let workingIdeo: RimworldIdeologyPreceptsState = {
                    ...ideoEval,
                  };
                  if (workingIdeo.colonists.length === 0) {
                    for (const p of capableCrew66) {
                      workingIdeo = registerIdeologyColonist(workingIdeo, {
                        id: p.id,
                        name:
                          sanitizeCouncilText(p.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Settler',
                      });
                    }
                  }
                  const guidePawn = workingIdeo.moralGuideId
                    ? localById66.get(workingIdeo.moralGuideId)
                    : undefined;
                  const moralGuidePresent = Boolean(guidePawn);
                  const guideSocialSkill = guidePawn
                    ? Math.max(
                        0,
                        Math.min(
                          20,
                          Math.floor(guidePawn.origin?.socialSkill ?? guidePawn.skills.intellectual ?? 8),
                        ),
                      )
                    : 6;

                  const ritRes = performIdeologyRitual(workingIdeo, {
                    ritualId: chosenRitualId,
                    participantIds: capableCrew66.map(p => p.id),
                    participantCount: capableCrew66.length,
                    moralGuidePresent,
                    guideSocialSkill,
                    targetDissenterId: matchingDissenter?.id,
                    availableResources: {
                      meals: cost.meals,
                      wood: cost.wood,
                      silver: cost.silver,
                      teaBrew: cost.teaBrew,
                    },
                    serveTeaBrewToast: cost.teaBrew > 0,
                  });
                  if (!ritRes.result.ok || !ritRes.result.outcomeTier) {
                    rollbackRitual();
                    rejected.push(
                      sanitizeCouncilText(
                        (ritRes.result.reason ?? ritRes.result.summary).replace(/_/g, ' '),
                        96,
                        meta?.secrets,
                      ) || 'Ideology Altar Ritual rejected.',
                    );
                  } else {
                    s.resources.meal = Math.max(
                      0,
                      Math.round((mealBefore - totalMealDebit) * 100) / 100,
                    );
                    s.resources.wood = Math.max(
                      0,
                      Math.round((woodBefore - totalWoodDebit) * 100) / 100,
                    );
                    s.resources.silver = Math.max(
                      0,
                      Math.round((silverBefore - totalSilverDebit) * 100) / 100,
                    );
                    if (teaFromStock > 0) {
                      ritRes.state.festivalStockpile.teaBrew = Math.max(
                        0,
                        ritRes.state.festivalStockpile.teaBrew - teaFromStock,
                      );
                    }

                    if (ritRes.result.moodDelta !== 0) {
                      const durationSec = SECONDS_PER_DAY * Math.max(1, ritRes.result.moodDurationDays);
                      const thoughtLabel = `${ritSpec.label} (${ritRes.result.outcomeLabel ?? 'Completed'})`;
                      for (const p of capableCrew66) {
                        p.mood = Math.max(
                          0,
                          Math.min(100, Math.round((p.mood ?? 65) + ritRes.result.moodDelta)),
                        );
                        addThought(
                          p,
                          'ideology_ritual_mood',
                          thoughtLabel,
                          ritRes.result.moodDelta,
                          durationSec,
                          s.gameTime,
                        );
                      }
                    }

                    ritRes.state.day = evalDay;
                    persistWave66IdeologyPreceptsCompact(s, ritRes.state, ideoRead.bridgeMeta);

                    const moodSign =
                      ritRes.result.moodDelta >= 0
                        ? `+${ritRes.result.moodDelta}`
                        : `${ritRes.result.moodDelta}`;
                    const label = `${ritSpec.label} rated ${ritRes.result.outcomeLabel ?? 'Completed'} (${moodSign} mood for ${ritRes.result.moodDurationDays}d; -${totalMealDebit} Meals, -${totalWoodDebit} Wood, -${totalSilverDebit} Silver)`;
                    ideologyRitualHosted = label;
                    next.lastIdeologyRitualOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`Ideology Ritual: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-ideology-ritual-${chosenRitualId.replace(/_/g, '-')}-d${currentDay}`,
                      `Leader Ideology Ritual: ${ritSpec.label}`,
                      `The colony gathered for ${ritSpec.label} (${ritRes.result.outcomeLabel ?? 'Completed'})!`,
                      label,
                    );
                  }
                } catch {
                  rollbackRitual();
                  rejected.push('Ideology Altar Ritual failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 68A: Leader-only summon_mechanoid_boss directive (Day >= 10, summons next unlocked boss diabolus -> warqueen -> apocriton with real Steel/Component/Silver/Chip & relay gates, atomic rollback & compact <=850 B persistence).
  let mechanoidBossSummoned: string | undefined;
  let psychicWardConsecrated: string | undefined;
  let simProposalResolved: string | undefined;

  if (directives.summon_mechanoid_boss !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Summoning a Mechanoid Boss requires living colonists.');
    } else {
      const rawBoss = directives.summon_mechanoid_boss;
      let requestedBossId: MechanoidBossId | undefined;
      let requestedMechId: string | undefined;
      let requestedMechName: string | undefined;
      let validBossPayload = false;

      if (rawBoss === true) {
        validBossPayload = true;
      } else if (isValidMechanoidBossId(rawBoss)) {
        validBossPayload = true;
        requestedBossId = rawBoss;
      } else if (isPlainObject(rawBoss)) {
        const keysOk = Object.keys(rawBoss).every(
          k => k === 'bossId' || k === 'mechanitorId' || k === 'mechanitorName',
        );
        const secretBlock = meta?.secrets?.[0];
        const bidOk = rawBoss.bossId === undefined || isValidMechanoidBossId(rawBoss.bossId);
        const midOk =
          rawBoss.mechanitorId === undefined ||
          isSafeCouncilString(rawBoss.mechanitorId, 1, 32, secretBlock);
        const mnameOk =
          rawBoss.mechanitorName === undefined ||
          isSafeCouncilString(rawBoss.mechanitorName, 1, 32, secretBlock);
        if (keysOk && bidOk && midOk && mnameOk) {
          validBossPayload = true;
          if (isValidMechanoidBossId(rawBoss.bossId)) requestedBossId = rawBoss.bossId;
          if (typeof rawBoss.mechanitorId === 'string') requestedMechId = rawBoss.mechanitorId.trim();
          if (typeof rawBoss.mechanitorName === 'string') requestedMechName = rawBoss.mechanitorName.trim();
        }
      }

      if (!validBossPayload) {
        rejected.push('Invalid Mechanoid Boss summon payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_SUMMON_MECHANOID_BOSS_MIN_DAY) {
          rejected.push(
            `Mechanoid Boss summoning unlocks on Day ${LEADER_SUMMON_MECHANOID_BOSS_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const localCrew68 = s.pawns.filter(local);
          const capableCrew68 = localCrew68.filter(
            p => !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          if (capableCrew68.length === 0) {
            rejected.push('No capable settler is available to operate the Mechanoid Boss relay.');
          } else {
            const relay = hasWave68BossRelayStructure(s);
            const synRead = readWave68CrossDlcSynergyReadOnly(s);
            const evalDay = Math.max(synRead.state.day, currentDay);

            if (!relay.hasCommsConsole && !relay.hasXenoLab) {
              rejected.push(
                'Summoning a Mechanoid Boss requires an operational Comms Console or Xeno Lab relay.',
              );
            } else if (synRead.state.activeBoss && synRead.state.activeBoss.alive) {
              const activeLabel = MECHANOID_BOSS_CATALOG[synRead.state.activeBoss.bossId].label;
              rejected.push(`Cannot summon another Mechanoid Boss while ${activeLabel} is active.`);
            } else {
              // Auto-pick next unlocked progression tier (Diabolus -> Warqueen -> Apocriton) when omitted
              let targetBossId: MechanoidBossId = requestedBossId ?? 'diabolus_boss';
              if (!requestedBossId) {
                if (
                  synRead.state.chips.signal_chip === 0 &&
                  synRead.state.counters.diabolusDefeated === 0
                ) {
                  targetBossId = 'diabolus_boss';
                } else if (
                  synRead.state.chips.powerfocus_chip === 0 &&
                  synRead.state.counters.warqueenDefeated === 0 &&
                  synRead.state.chips.signal_chip >= 1
                ) {
                  targetBossId = 'warqueen_boss';
                } else if (synRead.state.chips.powerfocus_chip >= 1) {
                  targetBossId = 'apocriton_boss';
                } else if (synRead.state.chips.signal_chip >= 1) {
                  targetBossId = 'warqueen_boss';
                } else {
                  targetBossId = 'diabolus_boss';
                }
              }

              const bossSpec = MECHANOID_BOSS_CATALOG[targetBossId];
              const steelBefore = Number(s.resources.steel ?? 0);
              const compBefore = Number(s.resources.component ?? 0);
              const silverBefore = Number(s.resources.silver ?? 0);
              const availSteel = Math.max(0, Math.floor(steelBefore));
              const availComp = Math.max(0, Math.floor(compBefore));
              const availSilver = Math.max(0, Math.floor(silverBefore));

              if (bossSpec.requiredChip && synRead.state.chips[bossSpec.requiredChip] < 1) {
                const reqChipLabel =
                  bossSpec.requiredChip === 'signal_chip'
                    ? 'Signal Chip'
                    : bossSpec.requiredChip === 'powerfocus_chip'
                      ? 'Powerfocus Chip'
                      : 'Nano Structuring Chip';
                rejected.push(
                  `Summoning ${bossSpec.label} requires at least 1 ${reqChipLabel} from the prior boss tier.`,
                );
              } else if (
                availSteel < bossSpec.summonCost.steel ||
                availComp < bossSpec.summonCost.component ||
                availSilver < bossSpec.summonCost.silver
              ) {
                rejected.push(
                  `Insufficient relay materials for ${bossSpec.label} (need ${bossSpec.summonCost.steel} Steel, ${bossSpec.summonCost.component} Components${bossSpec.summonCost.silver > 0 ? `, ${bossSpec.summonCost.silver} Silver` : ''}).`,
                );
              } else {
                const operatorPawn =
                  (requestedMechId ? capableCrew68.find(p => p.id === requestedMechId) : undefined) ??
                  (requestedMechName
                    ? capableCrew68.find(p => p.name.toLowerCase() === requestedMechName!.toLowerCase())
                    : undefined) ??
                  [...capableCrew68].sort(
                    (a, b) => (b.skills.intellectual ?? 0) - (a.skills.intellectual ?? 0) || a.id.localeCompare(b.id),
                  )[0];

                const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                const prevLivingExisted = Boolean(aug.livingExpansion);
                const prevSynEntry = aug.livingExpansion?.crossDlcSynergy;

                const rollbackSummon = () => {
                  s.resources.steel = steelBefore;
                  s.resources.component = compBefore;
                  s.resources.silver = silverBefore;
                  try {
                    if (prevLivingExisted && aug.livingExpansion) {
                      if (prevSynEntry === undefined) {
                        if ('crossDlcSynergy' in aug.livingExpansion) delete aug.livingExpansion.crossDlcSynergy;
                      } else if (aug.livingExpansion.crossDlcSynergy !== prevSynEntry) {
                        aug.livingExpansion.crossDlcSynergy = prevSynEntry;
                      }
                    } else if (
                      !prevLivingExisted &&
                      aug.livingExpansion &&
                      Object.keys(aug.livingExpansion).length <= 1
                    ) {
                      delete aug.livingExpansion;
                    }
                  } catch {
                    // Persisted slot already threw; colony resources restored above.
                  }
                };

                try {
                  const opClean =
                    sanitizeCouncilText(operatorPawn.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Relay Officer';
                  const workingSyn: CrossDlcSynergyState = {
                    ...synRead.state,
                    day: evalDay,
                    resources: {
                      ...synRead.state.resources,
                      steel: availSteel,
                      component: availComp,
                      silver: availSilver,
                    },
                  };
                  const sumRes = summonMechanoidBoss(workingSyn, {
                    bossId: targetBossId,
                    hasCommsConsole: relay.hasCommsConsole,
                    hasXenoLab: relay.hasXenoLab,
                    mechanitorId: operatorPawn.id,
                    mechanitorName: opClean,
                  });
                  if (!sumRes.result.ok || sumRes.result.rolledBack) {
                    rollbackSummon();
                    rejected.push(sumRes.result.summary || `Failed to summon ${bossSpec.label}.`);
                  } else {
                    s.resources.steel = Math.max(0, Math.round((steelBefore - sumRes.result.steelSpent) * 100) / 100);
                    s.resources.component = Math.max(0, Math.round((compBefore - sumRes.result.componentSpent) * 100) / 100);
                    s.resources.silver = Math.max(0, Math.round((silverBefore - sumRes.result.silverSpent) * 100) / 100);
                    sumRes.state.resources.steel = Math.max(0, Math.floor(s.resources.steel));
                    sumRes.state.resources.component = Math.max(0, Math.floor(s.resources.component ?? 0));
                    sumRes.state.resources.silver = Math.max(0, Math.floor(s.resources.silver));

                    persistWave68CrossDlcSynergyCompact(s, sumRes.state, synRead.bridgeMeta);

                    const silverClause =
                      sumRes.result.silverSpent > 0 ? `, -${sumRes.result.silverSpent} Silver` : '';
                    const label = `Summoned ${bossSpec.label} with ${sumRes.result.escortCount} escorts (-${sumRes.result.steelSpent} Steel, -${sumRes.result.componentSpent} Comp${silverClause})`;
                    mechanoidBossSummoned = label;
                    next.lastMechanoidBossOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`Mechanoid Boss Summoned: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-summon-boss-${targetBossId.replace(/_/g, '-')}-d${currentDay}`,
                      `Leader Boss Summon: ${bossSpec.label}`,
                      `${opClean} triggered the relay beacon to summon ${bossSpec.label}!`,
                      label,
                    );
                  }
                } catch {
                  rollbackSummon();
                  rejected.push('Mechanoid Boss summon failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 68B: Leader-only consecrate_psychic_ward directive (Day >= 10, paid 4-day Void-Relic Psychic Ward stabilizing containment & Void Dread, atomic rollback & compact <=850 B persistence).
  if (directives.consecrate_psychic_ward !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Consecrating a Psychic Ward requires living colonists.');
    } else {
      const rawWard = directives.consecrate_psychic_ward;
      let requestedGuideId: string | undefined;
      let requestedGuideName: string | undefined;
      let validWardPayload = false;

      if (rawWard === true) {
        validWardPayload = true;
      } else if (isPlainObject(rawWard)) {
        const keysOk = Object.keys(rawWard).every(
          k => k === 'moralGuideId' || k === 'moralGuideName',
        );
        const secretBlock = meta?.secrets?.[0];
        const gidOk =
          rawWard.moralGuideId === undefined ||
          isSafeCouncilString(rawWard.moralGuideId, 1, 32, secretBlock);
        const gnameOk =
          rawWard.moralGuideName === undefined ||
          isSafeCouncilString(rawWard.moralGuideName, 1, 32, secretBlock);
        if (keysOk && gidOk && gnameOk) {
          validWardPayload = true;
          if (typeof rawWard.moralGuideId === 'string') requestedGuideId = rawWard.moralGuideId.trim();
          if (typeof rawWard.moralGuideName === 'string') requestedGuideName = rawWard.moralGuideName.trim();
        }
      }

      if (!validWardPayload) {
        rejected.push('Invalid Psychic Ward consecration payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_CONSECRATE_PSYCHIC_WARD_MIN_DAY) {
          rejected.push(
            `Psychic Ward consecration unlocks on Day ${LEADER_CONSECRATE_PSYCHIC_WARD_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const localCrew68 = s.pawns.filter(local);
          const capableCrew68 = localCrew68.filter(
            p => !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          const localById68 = new Map<string, Pawn>(capableCrew68.map(p => [p.id, p]));
          if (capableCrew68.length === 0) {
            rejected.push('No capable settler is available to consecrate a Psychic Ward.');
          } else {
            const synRead = readWave68CrossDlcSynergyReadOnly(s);
            const ideoRead = readWave66IdeologyPreceptsReadOnly(s);
            const anom = resolveWave38AnomalyOdysseyStateReadOnly(s);
            const evalDay = Math.max(synRead.state.day, currentDay);

            const appointedGuideId = ideoRead.persisted ? ideoRead.state.moralGuideId : '';
            const guidePawn = appointedGuideId ? localById68.get(appointedGuideId) : undefined;
            const enshrinedCount = ideoRead.persisted
              ? getEnshrinedRelicBonuses(ideoRead.state).enshrinedCount
              : 0;
            const guideMatchesRequest =
              (!requestedGuideId || requestedGuideId === appointedGuideId) &&
              (!requestedGuideName ||
                (guidePawn && guidePawn.name.toLowerCase() === requestedGuideName.toLowerCase()));

            if (!appointedGuideId || !guidePawn) {
              rejected.push('Psychic Ward Consecration requires an appointed, capable Moral Guide.');
            } else if (!guideMatchesRequest) {
              rejected.push('Requested Moral Guide does not match the colony appointed Moral Guide.');
            } else if (enshrinedCount < 1) {
              rejected.push('Psychic Ward Consecration requires at least 1 Enshrined Sacred Relic.');
            } else if (synRead.state.voidWard.cooldownDaysRemaining > 0) {
              rejected.push(
                `Psychic Ward Consecration is on cooldown (${synRead.state.voidWard.cooldownDaysRemaining}d remaining).`,
              );
            } else {
              const silverBefore = Number(s.resources.silver ?? 0);
              const availSilver = Math.max(0, Math.floor(silverBefore));
              const availBioferrite = Math.max(0, Math.floor(synRead.state.resources.bioferrite));

              if (availSilver < VOID_WARD_SILVER_COST || availBioferrite < VOID_WARD_BIOFERRITE_COST) {
                rejected.push(
                  `Insufficient supplies for Psychic Ward Consecration (need ${VOID_WARD_SILVER_COST} Silver and ${VOID_WARD_BIOFERRITE_COST} Bioferrite).`,
                );
              } else {
                const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                const prevLivingExisted = Boolean(aug.livingExpansion);
                const prevSynEntry = aug.livingExpansion?.crossDlcSynergy;
                const moodSnapshots = capableCrew68.map(p => ({
                  pawn: p,
                  mood: p.mood,
                  thoughts: p.thoughts.map(th => ({ ...th })),
                }));

                const rollbackWard = () => {
                  s.resources.silver = silverBefore;
                  for (const snap of moodSnapshots) {
                    snap.pawn.mood = snap.mood;
                    snap.pawn.thoughts = snap.thoughts;
                  }
                  try {
                    if (prevLivingExisted && aug.livingExpansion) {
                      if (prevSynEntry === undefined) {
                        if ('crossDlcSynergy' in aug.livingExpansion) delete aug.livingExpansion.crossDlcSynergy;
                      } else if (aug.livingExpansion.crossDlcSynergy !== prevSynEntry) {
                        aug.livingExpansion.crossDlcSynergy = prevSynEntry;
                      }
                    } else if (
                      !prevLivingExisted &&
                      aug.livingExpansion &&
                      Object.keys(aug.livingExpansion).length <= 1
                    ) {
                      delete aug.livingExpansion;
                    }
                  } catch {
                    // Persisted slot already threw; silver & mood restored above.
                  }
                };

                try {
                  const guideClean =
                    sanitizeCouncilText(guidePawn.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Moral Guide';
                  const workingSyn: CrossDlcSynergyState = {
                    ...synRead.state,
                    day: evalDay,
                    resources: {
                      ...synRead.state.resources,
                      silver: availSilver,
                    },
                  };
                  const wardRes = performPsychicWardConsecration(workingSyn, {
                    hasMoralGuide: true,
                    moralGuideId: appointedGuideId,
                    moralGuideName: guideClean,
                    enshrinedRelicCount: enshrinedCount,
                    monolithLevel: anom ? anom.monolith.level : 0,
                  });
                  if (!wardRes.result.ok || wardRes.result.rolledBack) {
                    rollbackWard();
                    rejected.push(wardRes.result.summary || 'Psychic Ward Consecration failed.');
                  } else {
                    s.resources.silver = Math.max(
                      0,
                      Math.round((silverBefore - wardRes.result.silverSpent) * 100) / 100,
                    );
                    wardRes.state.resources.silver = Math.max(0, Math.floor(s.resources.silver));

                    const durationSec = SECONDS_PER_DAY * wardRes.result.durationDays;
                    for (const p of capableCrew68) {
                      p.thoughts = p.thoughts.filter(th => th.id !== 'rw_void_dread');
                      addThought(p, 'rw_psychic_ward', 'Psychic Ward Sanctuary', 3, durationSec, s.gameTime);
                      p.mood = Math.max(0, Math.min(100, Math.round((p.mood ?? 65) + 3)));
                    }

                    persistWave68CrossDlcSynergyCompact(s, wardRes.state, synRead.bridgeMeta);

                    const label = `${guideClean} consecrated ${wardRes.result.durationDays}d Psychic Ward (+${wardRes.result.containmentStabilityBonusPct}% containment, Void Dread calmed; -${wardRes.result.silverSpent} Silver, -${wardRes.result.bioferriteSpent} Bioferrite)`;
                    psychicWardConsecrated = label;
                    next.lastPsychicWardOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`Psychic Ward Consecrated: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-psychic-ward-d${currentDay}`,
                      'Leader Psychic Ward Consecration',
                      `${guideClean} raised a 4-day Relic Psychic Ward stabilizing containment and calming Void Dread!`,
                      label,
                    );
                  }
                } catch {
                  rollbackWard();
                  rejected.push('Psychic Ward Consecration failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 68C: Leader-only resolve_sim_proposal directive (Day >= 10, approves/defers/vetoes active Sim Proposal with real atomic cost deduction & rollback, compact <=850 B persistence).
  if (directives.resolve_sim_proposal !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Resolving a colony proposal requires living colonists.');
    } else {
      const rawProp = directives.resolve_sim_proposal;
      let requestedDecision: LeaderSimProposalDecision | undefined;
      let requestedProposalId: string | undefined;
      let validPropPayload = false;

      if (isValidLeaderSimProposalDecision(rawProp)) {
        validPropPayload = true;
        requestedDecision = rawProp;
      } else if (isPlainObject(rawProp)) {
        const keysOk = Object.keys(rawProp).every(k => k === 'decision' || k === 'proposalId');
        const secretBlock = meta?.secrets?.[0];
        const decOk = isValidLeaderSimProposalDecision(rawProp.decision);
        const pidOk =
          rawProp.proposalId === undefined ||
          isSafeCouncilString(rawProp.proposalId, 1, 24, secretBlock);
        if (keysOk && decOk && pidOk) {
          validPropPayload = true;
          requestedDecision = rawProp.decision as LeaderSimProposalDecision;
          if (typeof rawProp.proposalId === 'string') requestedProposalId = rawProp.proposalId.trim();
        }
      }

      if (!validPropPayload || !requestedDecision) {
        rejected.push('Invalid Sim Proposal resolution payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_RESOLVE_SIM_PROPOSAL_MIN_DAY) {
          rejected.push(
            `Sim Proposal governance directives unlock on Day ${LEADER_RESOLVE_SIM_PROPOSAL_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const localCrew68 = s.pawns.filter(local);
          const capableCrew68 = localCrew68.filter(
            p => !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          const localById68 = new Map<string, Pawn>(capableCrew68.map(p => [p.id, p]));
          if (capableCrew68.length === 0) {
            rejected.push('No capable settler is available to record the council proposal ruling.');
          } else {
            const mindsRead = readWave68FreeSimMindsReadOnly(s);
            if (!mindsRead.persisted || mindsRead.state.proposals.length === 0) {
              rejected.push('No active colony proposal is on the council docket to resolve.');
            } else {
              const activeCandidates = mindsRead.state.proposals
                .filter(pr => pr.status === 'proposed' || pr.status === 'debated' || pr.status === 'deferred')
                .sort((a, b) => {
                  const aOpen = a.status === 'deferred' ? 0 : 1;
                  const bOpen = b.status === 'deferred' ? 0 : 1;
                  if (bOpen !== aOpen) return bOpen - aOpen;
                  return b.urgency - a.urgency || a.id.localeCompare(b.id);
                });
              const targetProp = requestedProposalId
                ? mindsRead.state.proposals.find(pr => pr.id === requestedProposalId)
                : activeCandidates[0];

              if (!targetProp) {
                rejected.push('Requested colony proposal could not be found on the council docket.');
              } else if (targetProp.status === 'approved' || targetProp.status === 'vetoed') {
                rejected.push(`${SIM_PROPOSAL_CATALOG[targetProp.kind].label} was already resolved.`);
              } else {
                const silverBefore = Number(s.resources.silver ?? 0);
                const woodBefore = Number(s.resources.wood ?? 0);
                const steelBefore = Number(s.resources.steel ?? 0);
                const compBefore = Number(s.resources.component ?? 0);
                const mealBefore = Number(s.resources.meal ?? 0);
                const availSilver = Math.max(0, Math.floor(silverBefore));
                const availWood = Math.max(0, Math.floor(woodBefore));
                const availSteel = Math.max(0, Math.floor(steelBefore));
                const availComp = Math.max(0, Math.floor(compBefore));
                const availMeal = Math.max(0, Math.floor(mealBefore));

                const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                const prevLivingExisted = Boolean(aug.livingExpansion);
                const prevMindsEntry = aug.livingExpansion?.freeSimMinds;
                const moodSnapshots = capableCrew68.map(p => ({
                  pawn: p,
                  mood: p.mood,
                  thoughts: p.thoughts.map(th => ({ ...th })),
                }));

                const rollbackProposal = () => {
                  s.resources.silver = silverBefore;
                  s.resources.wood = woodBefore;
                  s.resources.steel = steelBefore;
                  s.resources.component = compBefore;
                  for (const snap of moodSnapshots) {
                    snap.pawn.mood = snap.mood;
                    snap.pawn.thoughts = snap.thoughts;
                  }
                  try {
                    if (prevLivingExisted && aug.livingExpansion) {
                      if (prevMindsEntry === undefined) {
                        if ('freeSimMinds' in aug.livingExpansion) delete aug.livingExpansion.freeSimMinds;
                      } else if (aug.livingExpansion.freeSimMinds !== prevMindsEntry) {
                        aug.livingExpansion.freeSimMinds = prevMindsEntry;
                      }
                    } else if (
                      !prevLivingExisted &&
                      aug.livingExpansion &&
                      Object.keys(aug.livingExpansion).length <= 1
                    ) {
                      delete aug.livingExpansion;
                    }
                  } catch {
                    // Persisted slot already threw; colony resources & mood restored above.
                  }
                };

                try {
                  const mayorPawn =
                    (s.mayorId ? localById68.get(s.mayorId) : undefined) ??
                    capableCrew68.find(p => p.isMayor) ??
                    capableCrew68[0];
                  const leaderClean =
                    sanitizeCouncilText(mayorPawn.name.replace(/_/g, ' '), 20, meta?.secrets) || 'Colony Leader';
                  const totalCrewCount = Math.max(1, localCrew68.length);
                  const cookableMeals = Math.floor(Math.max(0, Number(s.resources.raw_food ?? 0)) / 2);
                  const foodDaysRemaining =
                    Math.round(((availMeal + cookableMeals) / (totalCrewCount * 2)) * 10) / 10;

                  const treasury: SimColonyTreasury = {
                    silver: availSilver,
                    wood: availWood,
                    steel: availSteel,
                    component: availComp,
                    meal: availMeal,
                    foodDaysRemaining,
                  };
                  const workingMinds: FreeThinkingSimMindsState = {
                    ...mindsRead.state,
                    day: Math.max(mindsRead.state.day, currentDay),
                  };

                  const resOut = resolveSimProposalAutonomously(
                    workingMinds,
                    targetProp.id,
                    treasury,
                    {
                      mode: 'manual',
                      manualDecision: requestedDecision,
                      leaderName: leaderClean,
                      leaderId: mayorPawn.id,
                      day: currentDay,
                    },
                  );

                  if (!resOut.ok || resOut.rolledBack) {
                    rollbackProposal();
                    rejected.push(resOut.summary || 'Proposal approval rolled back due to insufficient reserves.');
                  } else {
                    const spentSilver = resOut.costsDeducted.silver;
                    const spentWood = resOut.costsDeducted.wood;
                    const spentSteel = resOut.costsDeducted.steel;
                    const spentComp = resOut.costsDeducted.component;

                    if (resOut.decision === 'approved') {
                      if (
                        silverBefore < spentSilver ||
                        woodBefore < spentWood ||
                        steelBefore < spentSteel ||
                        compBefore < spentComp
                      ) {
                        rollbackProposal();
                        rejected.push('Proposal approval rolled back due to insufficient colony reserves.');
                      } else {
                        s.resources.silver = Math.max(0, Math.round((silverBefore - spentSilver) * 100) / 100);
                        s.resources.wood = Math.max(0, Math.round((woodBefore - spentWood) * 100) / 100);
                        s.resources.steel = Math.max(0, Math.round((steelBefore - spentSteel) * 100) / 100);
                        s.resources.component = Math.max(0, Math.round((compBefore - spentComp) * 100) / 100);

                        const resolvedProp = resOut.proposal;
                        if (resolvedProp) {
                          for (const eid of resolvedProp.endorserIds) {
                            const ep = localById68.get(eid);
                            if (!ep) continue;
                            ep.mood = Math.max(0, Math.min(100, Math.round((ep.mood ?? 65) + resOut.supporterMoodDelta)));
                            addThought(ep, 'sim_council_endorse', 'Council Approved Proposal', resOut.supporterMoodDelta, SECONDS_PER_DAY * 3, s.gameTime);
                          }
                          for (const oid of resolvedProp.opposerIds) {
                            const op = localById68.get(oid);
                            if (!op) continue;
                            op.mood = Math.max(0, Math.min(100, Math.round((op.mood ?? 65) + resOut.opposerMoodDelta)));
                            addThought(op, 'sim_council_dissent', 'Council Dissent Over Proposal', resOut.opposerMoodDelta, SECONDS_PER_DAY * 2, s.gameTime);
                          }
                        }

                        const protectedIds = [
                          targetProp.proposerId,
                          ...capableCrew68.slice(0, 5).map(p => p.id),
                        ];
                        persistWave68FreeSimMindsCompact(s, resOut.state, mindsRead.bridgeMeta, protectedIds);

                        const propTitle = SIM_PROPOSAL_CATALOG[targetProp.kind].label;
                        const label = `Approved ${propTitle} (-${spentSilver} Silver, -${spentWood} Wood, -${spentSteel} Steel, -${spentComp} Comp)`;
                        simProposalResolved = label;
                        next.lastSimProposalOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                        applied.push(`Sim Proposal Resolved: ${label}`);
                        changed = true;
                        emitLeaderOrder(
                          `council-sim-proposal-approve-d${currentDay}`,
                          `Leader Proposal Ruling: ${propTitle}`,
                          `${leaderClean} approved ${propTitle} for the colony!`,
                          label,
                        );
                      }
                    } else {
                      if (resOut.decision === 'vetoed' && resOut.proposal) {
                        const pp = localById68.get(resOut.proposal.proposerId);
                        if (pp && resOut.proposerMoodDelta !== 0) {
                          pp.mood = Math.max(0, Math.min(100, Math.round((pp.mood ?? 65) + resOut.proposerMoodDelta)));
                          addThought(pp, 'sim_council_veto', 'Proposal Vetoed By Leader', resOut.proposerMoodDelta, SECONDS_PER_DAY * 3, s.gameTime);
                        }
                      }

                      const protectedIds = [
                        targetProp.proposerId,
                        ...capableCrew68.slice(0, 5).map(p => p.id),
                      ];
                      persistWave68FreeSimMindsCompact(s, resOut.state, mindsRead.bridgeMeta, protectedIds);

                      const propTitle = SIM_PROPOSAL_CATALOG[targetProp.kind].label;
                      const verb = resOut.decision === 'deferred' ? 'Deferred' : 'Vetoed';
                      const label = `${verb} ${propTitle} (0 reserves spent)`;
                      simProposalResolved = label;
                      next.lastSimProposalOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                      applied.push(`Sim Proposal Resolved: ${label}`);
                      changed = true;
                      emitLeaderOrder(
                        `council-sim-proposal-${resOut.decision}-d${currentDay}`,
                        `Leader Proposal Ruling: ${propTitle}`,
                        `${leaderClean} ${verb.toLowerCase()} ${propTitle} to safeguard colony priorities.`,
                        label,
                      );
                    }
                  }
                } catch {
                  rollbackProposal();
                  rejected.push('Sim Proposal resolution failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  // Wave 69A/69B/69C: Leader-only Multi-Era Architectural Evolution directives (Day >= 10, zero freebies, 100% atomic deduction & rollback, compact <=850 B persistence).
  let archTierUpgraded: string | undefined;
  let megastructureWingCommissioned: string | undefined;
  let biomeRoomsInsulated: string | undefined;

  if (directives.upgrade_architectural_tier !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Upgrading colony architectural tier requires living colonists.');
    } else {
      const rawTier = directives.upgrade_architectural_tier;
      let requestedTargetTier: MultiEraMaterialTierId | undefined;
      let requestedTileCount: number | undefined;
      let validTierPayload = false;

      if (rawTier === true) {
        validTierPayload = true;
      } else if (isValidMultiEraMaterialTierId(rawTier)) {
        validTierPayload = true;
        requestedTargetTier = rawTier;
      } else if (isPlainObject(rawTier)) {
        const keysOk = Object.keys(rawTier).every(k => k === 'targetTier' || k === 'tileCount');
        const tierOk = rawTier.targetTier === undefined || isValidMultiEraMaterialTierId(rawTier.targetTier);
        const tilesOk =
          rawTier.tileCount === undefined ||
          (typeof rawTier.tileCount === 'number' &&
            Number.isSafeInteger(rawTier.tileCount) &&
            rawTier.tileCount >= 1 &&
            rawTier.tileCount <= 200);
        if (keysOk && tierOk && tilesOk) {
          validTierPayload = true;
          if (isValidMultiEraMaterialTierId(rawTier.targetTier)) requestedTargetTier = rawTier.targetTier;
          if (typeof rawTier.tileCount === 'number') requestedTileCount = rawTier.tileCount;
        }
      }

      if (!validTierPayload) {
        rejected.push('Invalid architectural tier upgrade payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_UPGRADE_ARCH_TIER_MIN_DAY) {
          rejected.push(
            `Multi-era architectural tier upgrades unlock on Day ${LEADER_UPGRADE_ARCH_TIER_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const capableCrew69 = s.pawns.filter(
            p => local(p) && !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          if (capableCrew69.length === 0) {
            rejected.push('No capable settler is available to oversee the architectural tier upgrade.');
          } else {
            const archRead = readWave69MultiEraArchReadOnly(s);
            const biome = normalizeAdviserMultiEraBiome(s.biome);
            const idx = getColonyIndex(s);
            const totalRoomCount = Math.max(1, archRead.state.totalRoomCount, idx.rooms.size);
            const unlockedTech = collectAdviserMultiEraUnlockedTech(s, archRead.state.unlockedTech);
            const bossChips = collectAdviserMultiEraBossChips(s, archRead.state.bossChips);

            const woodBefore = Number(s.resources.wood ?? 0);
            const stoneBefore = Number(s.resources.stone ?? 0);
            const steelBefore = Number(s.resources.steel ?? 0);
            const compBefore = Number(s.resources.component ?? 0);
            const silverBefore = Number(s.resources.silver ?? 0);
            const avail: MultiEraResourceStockpile = {
              wood: Math.max(0, Math.floor(woodBefore)),
              stone: Math.max(0, Math.floor(stoneBefore)),
              steel: Math.max(0, Math.floor(steelBefore)),
              component: Math.max(0, Math.floor(compBefore)),
              silver: Math.max(0, Math.floor(silverBefore)),
            };

            const currentTierIdx = MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(archRead.state.currentMaterialTier);
            const targetTier: MultiEraMaterialTierId | null =
              requestedTargetTier ??
              (currentTierIdx >= 0 && currentTierIdx + 1 < MULTI_ERA_MATERIAL_TIER_ORDER.length
                ? MULTI_ERA_MATERIAL_TIER_ORDER[currentTierIdx + 1]
                : null);

            if (!targetTier) {
              rejected.push('Colony is already at Photonic Crystal-Alloy Bastion, the highest architectural tier.');
            } else {
              const tileCount = requestedTileCount ?? Math.max(1, archRead.state.upgradedTileCount);
              const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
              const prevLivingExisted = Boolean(aug.livingExpansion);
              const prevArchEntry = aug.livingExpansion?.multiEraArch;

              const rollbackTier = () => {
                s.resources.wood = woodBefore;
                s.resources.stone = stoneBefore;
                s.resources.steel = steelBefore;
                s.resources.component = compBefore;
                s.resources.silver = silverBefore;
                try {
                  if (prevLivingExisted && aug.livingExpansion) {
                    if (prevArchEntry === undefined) {
                      if ('multiEraArch' in aug.livingExpansion) delete aug.livingExpansion.multiEraArch;
                    } else if (aug.livingExpansion.multiEraArch !== prevArchEntry) {
                      aug.livingExpansion.multiEraArch = prevArchEntry;
                    }
                  } else if (
                    !prevLivingExisted &&
                    aug.livingExpansion &&
                    Object.keys(aug.livingExpansion).length <= 1
                  ) {
                    delete aug.livingExpansion;
                  }
                } catch {
                  // Persisted slot already threw; colony resources restored above.
                }
              };

              try {
                const workingArch: MultiEraArchitectureState = {
                  ...archRead.state,
                  day: Math.max(archRead.state.day, currentDay),
                  biome,
                  totalRoomCount,
                  insulatedRoomCount: Math.min(totalRoomCount, archRead.state.insulatedRoomCount),
                  resources: { ...avail },
                  unlockedTech,
                  bossChips,
                };
                const upRes = upgradeColonyArchitecturalTier(workingArch, targetTier, {
                  tileCount,
                  unlockedTech,
                  bossChips,
                  day: currentDay,
                });
                if (!upRes.result.ok || upRes.result.rolledBack) {
                  rollbackTier();
                  rejected.push(upRes.result.summary || 'Architectural tier upgrade rejected.');
                } else {
                  const deb = upRes.result.debited;
                  if (
                    woodBefore < deb.wood ||
                    stoneBefore < deb.stone ||
                    steelBefore < deb.steel ||
                    compBefore < deb.component ||
                    silverBefore < deb.silver
                  ) {
                    rollbackTier();
                    rejected.push('Architectural tier upgrade rolled back due to insufficient colony reserves.');
                  } else {
                    s.resources.wood = Math.max(0, Math.round((woodBefore - deb.wood) * 100) / 100);
                    s.resources.stone = Math.max(0, Math.round((stoneBefore - deb.stone) * 100) / 100);
                    s.resources.steel = Math.max(0, Math.round((steelBefore - deb.steel) * 100) / 100);
                    s.resources.component = Math.max(0, Math.round((compBefore - deb.component) * 100) / 100);
                    s.resources.silver = Math.max(0, Math.round((silverBefore - deb.silver) * 100) / 100);
                    upRes.state.resources = {
                      wood: Math.max(0, Math.floor(s.resources.wood)),
                      stone: Math.max(0, Math.floor(s.resources.stone)),
                      steel: Math.max(0, Math.floor(s.resources.steel)),
                      component: Math.max(0, Math.floor(s.resources.component ?? 0)),
                      silver: Math.max(0, Math.floor(s.resources.silver)),
                    };

                    persistWave69MultiEraArchCompact(s, upRes.state, archRead.bridgeMeta);

                    const toSpec = MULTI_ERA_MATERIAL_TIERS[upRes.result.toTier];
                    const label = `Upgraded ${upRes.result.tileCount} wall tiles to ${toSpec.label} (${toSpec.wallHp} HP; ${formatAdviserMultiEraDebitClause(deb)})`;
                    archTierUpgraded = label;
                    next.lastArchTierUpgradeOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`Architectural Tier Upgraded: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-arch-tier-${targetTier.replace(/_/g, '-')}-d${currentDay}`,
                      `Leader Architectural Upgrade: ${toSpec.label}`,
                      `Colony walls ascended to ${toSpec.label} (${toSpec.wallHp} HP)!`,
                      label,
                    );
                  }
                }
              } catch {
                rollbackTier();
                rejected.push('Architectural tier upgrade failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  if (directives.commission_megastructure_wing !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Commissioning a megastructure wing requires living colonists.');
    } else {
      const rawWing = directives.commission_megastructure_wing;
      let requestedWingId: CivilizationWingId | undefined;
      let validWingPayload = false;

      if (rawWing === true) {
        validWingPayload = true;
      } else {
        const normDirect = normalizeLeaderCivilizationWingId(rawWing);
        if (normDirect) {
          validWingPayload = true;
          requestedWingId = normDirect;
        } else if (isPlainObject(rawWing)) {
          const keysOk = Object.keys(rawWing).every(k => k === 'wingId');
          const normObj = rawWing.wingId === undefined ? null : normalizeLeaderCivilizationWingId(rawWing.wingId);
          const widOk = rawWing.wingId === undefined || normObj !== null;
          if (keysOk && widOk) {
            validWingPayload = true;
            if (normObj) requestedWingId = normObj;
          }
        }
      }

      if (!validWingPayload) {
        rejected.push('Invalid megastructure wing commission payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_COMMISSION_WING_MIN_DAY) {
          rejected.push(
            `Megastructure wing commissions unlock on Day ${LEADER_COMMISSION_WING_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const capableCrew69 = s.pawns.filter(
            p => local(p) && !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          if (capableCrew69.length === 0) {
            rejected.push('No capable settler is available to commission a megastructure wing.');
          } else {
            const archRead = readWave69MultiEraArchReadOnly(s);
            const biome = normalizeAdviserMultiEraBiome(s.biome);
            const idx = getColonyIndex(s);
            const totalRoomCount = Math.max(1, archRead.state.totalRoomCount, idx.rooms.size);
            const unlockedTech = collectAdviserMultiEraUnlockedTech(s, archRead.state.unlockedTech);
            const bossChips = collectAdviserMultiEraBossChips(s, archRead.state.bossChips);

            const woodBefore = Number(s.resources.wood ?? 0);
            const stoneBefore = Number(s.resources.stone ?? 0);
            const steelBefore = Number(s.resources.steel ?? 0);
            const compBefore = Number(s.resources.component ?? 0);
            const silverBefore = Number(s.resources.silver ?? 0);
            const avail: MultiEraResourceStockpile = {
              wood: Math.max(0, Math.floor(woodBefore)),
              stone: Math.max(0, Math.floor(stoneBefore)),
              steel: Math.max(0, Math.floor(steelBefore)),
              component: Math.max(0, Math.floor(compBefore)),
              silver: Math.max(0, Math.floor(silverBefore)),
            };

            const powerSnap = getColonyPower(s);
            const powerBreak = getColonyPowerBreakdown(s);
            const powerSurplusW =
              s.weather?.type === 'solar_flare' || !powerSnap.powered
                ? 0
                : Math.max(0, Math.floor(powerBreak.netW));

            const workingArch: MultiEraArchitectureState = {
              ...archRead.state,
              day: Math.max(archRead.state.day, currentDay),
              biome,
              totalRoomCount,
              insulatedRoomCount: Math.min(totalRoomCount, archRead.state.insulatedRoomCount),
              resources: { ...avail },
              unlockedTech,
              bossChips,
            };

            const activeBuildingWing = CIVILIZATION_WING_IDS.find(
              wid => workingArch.wings[wid].status === 'under_construction',
            );

            let targetWingId: CivilizationWingId | undefined = requestedWingId;
            if (!targetWingId) {
              if (activeBuildingWing) {
                rejected.push(
                  `${CIVILIZATION_WING_CATALOG[activeBuildingWing].label} is already under construction.`,
                );
              } else {
                const plan = evaluateMultiEraCityEvolutionPlan(workingArch, {
                  day: currentDay,
                  biome,
                  unlockedTech,
                  bossChips,
                  resources: avail,
                  powerSurplusW,
                  totalRoomCount,
                });
                if (plan.actionKind === 'commission_wing' && plan.targetWingId) {
                  targetWingId = plan.targetWingId;
                } else {
                  for (const wid of CIVILIZATION_WING_IDS) {
                    const prog = workingArch.wings[wid];
                    if (prog.status === 'under_construction' || prog.completedCount > 0) continue;
                    const specProbe = CIVILIZATION_WING_CATALOG[wid];
                    const probe = commissionWingConstruction(
                      { ...workingArch, resources: { ...specProbe.cost } },
                      wid,
                      { unlockedTech, day: currentDay },
                    );
                    if (probe.result.ok) {
                      targetWingId = wid;
                      break;
                    }
                  }
                  if (!targetWingId) {
                    targetWingId = CIVILIZATION_WING_IDS.find(
                      wid => workingArch.wings[wid].status !== 'under_construction' && workingArch.wings[wid].completedCount === 0,
                    );
                  }
                }
                if (!targetWingId) {
                  rejected.push('All five specialized megastructure wings are already built or under construction.');
                }
              }
            }

            if (targetWingId) {
              const spec = CIVILIZATION_WING_CATALOG[targetWingId];
              if (spec.powerDrawW > 0 && powerSurplusW < spec.powerDrawW) {
                rejected.push(
                  `Cannot commission ${spec.label}: requires ${spec.powerDrawW}W surplus grid power (currently ${powerSurplusW}W).`,
                );
              } else {
                const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
                const prevLivingExisted = Boolean(aug.livingExpansion);
                const prevArchEntry = aug.livingExpansion?.multiEraArch;

                const rollbackWing = () => {
                  s.resources.wood = woodBefore;
                  s.resources.stone = stoneBefore;
                  s.resources.steel = steelBefore;
                  s.resources.component = compBefore;
                  s.resources.silver = silverBefore;
                  try {
                    if (prevLivingExisted && aug.livingExpansion) {
                      if (prevArchEntry === undefined) {
                        if ('multiEraArch' in aug.livingExpansion) delete aug.livingExpansion.multiEraArch;
                      } else if (aug.livingExpansion.multiEraArch !== prevArchEntry) {
                        aug.livingExpansion.multiEraArch = prevArchEntry;
                      }
                    } else if (
                      !prevLivingExisted &&
                      aug.livingExpansion &&
                      Object.keys(aug.livingExpansion).length <= 1
                    ) {
                      delete aug.livingExpansion;
                    }
                  } catch {
                    // Persisted slot already threw; colony resources restored above.
                  }
                };

                try {
                  const comRes = commissionWingConstruction(workingArch, targetWingId, {
                    unlockedTech,
                    day: currentDay,
                  });
                  if (!comRes.result.ok || comRes.result.rolledBack) {
                    rollbackWing();
                    rejected.push(comRes.result.summary || `Failed to commission ${spec.label}.`);
                  } else {
                    const deb = comRes.result.debited;
                    if (
                      woodBefore < deb.wood ||
                      stoneBefore < deb.stone ||
                      steelBefore < deb.steel ||
                      compBefore < deb.component ||
                      silverBefore < deb.silver
                    ) {
                      rollbackWing();
                      rejected.push(`Commission of ${spec.label} rolled back due to insufficient colony reserves.`);
                    } else {
                      s.resources.wood = Math.max(0, Math.round((woodBefore - deb.wood) * 100) / 100);
                      s.resources.stone = Math.max(0, Math.round((stoneBefore - deb.stone) * 100) / 100);
                      s.resources.steel = Math.max(0, Math.round((steelBefore - deb.steel) * 100) / 100);
                      s.resources.component = Math.max(0, Math.round((compBefore - deb.component) * 100) / 100);
                      s.resources.silver = Math.max(0, Math.round((silverBefore - deb.silver) * 100) / 100);
                      comRes.state.resources = {
                        wood: Math.max(0, Math.floor(s.resources.wood)),
                        stone: Math.max(0, Math.floor(s.resources.stone)),
                        steel: Math.max(0, Math.floor(s.resources.steel)),
                        component: Math.max(0, Math.floor(s.resources.component ?? 0)),
                        silver: Math.max(0, Math.floor(s.resources.silver)),
                      };

                      persistWave69MultiEraArchCompact(s, comRes.state, archRead.bridgeMeta);

                      const label = `Commissioned ${spec.label} (${spec.powerDrawW}W, ${spec.constructionSteps} steps; ${formatAdviserMultiEraDebitClause(deb)})`;
                      megastructureWingCommissioned = label;
                      next.lastMegastructureWingOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                      applied.push(`Megastructure Wing Commissioned: ${label}`);
                      changed = true;
                      emitLeaderOrder(
                        `council-arch-wing-${targetWingId.replace(/_/g, '-')}-d${currentDay}`,
                        `Leader Wing Commission: ${spec.shortLabel}`,
                        `Ground broken on ${spec.label} (${spec.bonusSummary})!`,
                        label,
                      );
                    }
                  }
                } catch {
                  rollbackWing();
                  rejected.push('Megastructure wing commission failed and was atomically rolled back.');
                }
              }
            }
          }
        }
      }
    }
  }

  if (directives.insulate_biome_rooms !== undefined) {
    if (s.gameOver || s.victory || crewCount === 0) {
      rejected.push('Insulating colony rooms requires living colonists.');
    } else {
      const rawInsul = directives.insulate_biome_rooms;
      let requestedRoomCount: number | undefined;
      let validInsulPayload = false;

      if (rawInsul === true) {
        validInsulPayload = true;
      } else if (typeof rawInsul === 'number' && Number.isSafeInteger(rawInsul) && rawInsul >= 1 && rawInsul <= 50) {
        validInsulPayload = true;
        requestedRoomCount = rawInsul;
      } else if (isPlainObject(rawInsul)) {
        const keysOk = Object.keys(rawInsul).every(k => k === 'roomCount');
        const rcOk =
          rawInsul.roomCount === undefined ||
          (typeof rawInsul.roomCount === 'number' &&
            Number.isSafeInteger(rawInsul.roomCount) &&
            rawInsul.roomCount >= 1 &&
            rawInsul.roomCount <= 50);
        if (keysOk && rcOk) {
          validInsulPayload = true;
          if (typeof rawInsul.roomCount === 'number') requestedRoomCount = rawInsul.roomCount;
        }
      }

      if (!validInsulPayload) {
        rejected.push('Invalid biome thermal insulation payload rejected.');
      } else {
        const currentDay = Math.max(1, Math.floor(s.day ?? 1));
        if (currentDay < LEADER_INSULATE_BIOME_ROOMS_MIN_DAY) {
          rejected.push(
            `Biome thermal insulation directives unlock on Day ${LEADER_INSULATE_BIOME_ROOMS_MIN_DAY}+ (currently Day ${currentDay}).`,
          );
        } else {
          const capableCrew69 = s.pawns.filter(
            p => local(p) && !p.downed && p.mentalBreakUntil <= s.gameTime,
          );
          if (capableCrew69.length === 0) {
            rejected.push('No capable settler is available to install biome thermal insulation.');
          } else {
            const biome = normalizeAdviserMultiEraBiome(s.biome);
            const biomeProfile = MULTI_ERA_BIOME_PROFILES[biome];
            if (!biomeProfile.requiresThermalInsulation) {
              rejected.push(
                'Biome thermal insulation retrofits are only required in Frozen Tundra or Scorching Desert climates.',
              );
            } else {
              const archRead = readWave69MultiEraArchReadOnly(s);
              const idx = getColonyIndex(s);
              const totalRoomCount = Math.max(1, archRead.state.totalRoomCount, idx.rooms.size);
              const unlockedTech = collectAdviserMultiEraUnlockedTech(s, archRead.state.unlockedTech);
              const bossChips = collectAdviserMultiEraBossChips(s, archRead.state.bossChips);

              const woodBefore = Number(s.resources.wood ?? 0);
              const stoneBefore = Number(s.resources.stone ?? 0);
              const steelBefore = Number(s.resources.steel ?? 0);
              const compBefore = Number(s.resources.component ?? 0);
              const silverBefore = Number(s.resources.silver ?? 0);
              const avail: MultiEraResourceStockpile = {
                wood: Math.max(0, Math.floor(woodBefore)),
                stone: Math.max(0, Math.floor(stoneBefore)),
                steel: Math.max(0, Math.floor(steelBefore)),
                component: Math.max(0, Math.floor(compBefore)),
                silver: Math.max(0, Math.floor(silverBefore)),
              };

              const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
              const prevLivingExisted = Boolean(aug.livingExpansion);
              const prevArchEntry = aug.livingExpansion?.multiEraArch;

              const rollbackInsul = () => {
                s.resources.wood = woodBefore;
                s.resources.stone = stoneBefore;
                s.resources.steel = steelBefore;
                s.resources.component = compBefore;
                s.resources.silver = silverBefore;
                try {
                  if (prevLivingExisted && aug.livingExpansion) {
                    if (prevArchEntry === undefined) {
                      if ('multiEraArch' in aug.livingExpansion) delete aug.livingExpansion.multiEraArch;
                    } else if (aug.livingExpansion.multiEraArch !== prevArchEntry) {
                      aug.livingExpansion.multiEraArch = prevArchEntry;
                    }
                  } else if (
                    !prevLivingExisted &&
                    aug.livingExpansion &&
                    Object.keys(aug.livingExpansion).length <= 1
                  ) {
                    delete aug.livingExpansion;
                  }
                } catch {
                  // Persisted slot already threw; colony resources restored above.
                }
              };

              try {
                const workingArch: MultiEraArchitectureState = {
                  ...archRead.state,
                  day: Math.max(archRead.state.day, currentDay),
                  biome,
                  totalRoomCount,
                  insulatedRoomCount: Math.min(totalRoomCount, archRead.state.insulatedRoomCount),
                  resources: { ...avail },
                  unlockedTech,
                  bossChips,
                };
                const insRes = retrofitBiomeThermalInsulation(workingArch, {
                  ...(requestedRoomCount !== undefined ? { roomCount: requestedRoomCount } : {}),
                  day: currentDay,
                });
                if (!insRes.result.ok || insRes.result.rolledBack) {
                  rollbackInsul();
                  rejected.push(insRes.result.summary || 'Biome thermal insulation retrofit rejected.');
                } else {
                  const deb = insRes.result.debited;
                  if (
                    woodBefore < deb.wood ||
                    stoneBefore < deb.stone ||
                    steelBefore < deb.steel ||
                    compBefore < deb.component ||
                    silverBefore < deb.silver
                  ) {
                    rollbackInsul();
                    rejected.push('Biome thermal insulation retrofit rolled back due to insufficient colony reserves.');
                  } else {
                    s.resources.wood = Math.max(0, Math.round((woodBefore - deb.wood) * 100) / 100);
                    s.resources.stone = Math.max(0, Math.round((stoneBefore - deb.stone) * 100) / 100);
                    s.resources.steel = Math.max(0, Math.round((steelBefore - deb.steel) * 100) / 100);
                    s.resources.component = Math.max(0, Math.round((compBefore - deb.component) * 100) / 100);
                    s.resources.silver = Math.max(0, Math.round((silverBefore - deb.silver) * 100) / 100);
                    insRes.state.resources = {
                      wood: Math.max(0, Math.floor(s.resources.wood)),
                      stone: Math.max(0, Math.floor(s.resources.stone)),
                      steel: Math.max(0, Math.floor(s.resources.steel)),
                      component: Math.max(0, Math.floor(s.resources.component ?? 0)),
                      silver: Math.max(0, Math.floor(s.resources.silver)),
                    };

                    persistWave69MultiEraArchCompact(s, insRes.state, archRead.bridgeMeta);

                    const label = `Insulated ${insRes.result.roomsInsulated} ${insRes.result.roomsInsulated === 1 ? 'room' : 'rooms'} in ${biomeProfile.label} (${formatAdviserMultiEraDebitClause(deb)})`;
                    biomeRoomsInsulated = label;
                    next.lastBiomeInsulationOutcome = sanitizeCouncilText(label, 96, meta?.secrets);
                    applied.push(`Biome Rooms Insulated: ${label}`);
                    changed = true;
                    emitLeaderOrder(
                      `council-arch-insulate-${biome}-d${currentDay}`,
                      `Leader Thermal Insulation: ${biomeProfile.label}`,
                      `Sealed ${insRes.result.roomsInsulated} ${insRes.result.roomsInsulated === 1 ? 'room' : 'rooms'} for ${biomeProfile.label} climate resilience!`,
                      label,
                    );
                  }
                }
              } catch {
                rollbackInsul();
                rejected.push('Biome thermal insulation retrofit failed and was atomically rolled back.');
              }
            }
          }
        }
      }
    }
  }

  if (changed) {
    civDirectors.set(s, next);
  }

  return {
    ok: applied.length > 0 || Boolean(strategicNote) || rejected.length === 0,
    applied,
    rejected,
    summary: applied.join(' · '),
    ...(strategicNote ? { strategicNote } : {}),
    ...(leaderSpeech ? { leaderSpeech } : {}),
    ...(storyletResolved ? { storyletResolved } : {}),
    ...(edictOutcome ? { edictOutcome } : {}),
    ...(festivalHeld ? { festivalHeld } : {}),
    ...(echoTreatyOutcome ? { echoTreatyOutcome } : {}),
    ...(contractFulfilled ? { contractFulfilled } : {}),
    ...(traditionAdopted ? { traditionAdopted } : {}),
    ...(hearingConvened ? { hearingConvened } : {}),
    ...(relicInstalled ? { relicInstalled } : {}),
    ...(researchFocused ? { researchFocused } : {}),
    ...(giftSent ? { giftSent } : {}),
    ...(alliesCalled ? { alliesCalled } : {}),
    ...(machineRepaired ? { machineRepaired } : {}),
    ...(componentFabricated ? { componentFabricated } : {}),
    ...(medicineSynthesized ? { medicineSynthesized } : {}),
    ...(slagSmelted ? { slagSmelted } : {}),
    ...(generatorRefueled ? { generatorRefueled } : {}),
    ...(loadShedToggled !== undefined ? { loadShedToggled } : {}),
    ...(horseTamed ? { horseTamed } : {}),
    ...(transportBuilt ? { transportBuilt } : {}),
    ...(innovationCommissioned ? { innovationCommissioned } : {}),
    ...(petAdopted ? { petAdopted } : {}),
    ...(proactiveLaunched ? { proactiveLaunched } : {}),
    ...(regimeDecreeEnacted ? { regimeDecreeEnacted } : {}),
    ...(labExperimentTriggered ? { labExperimentTriggered } : {}),
    ...(nemesisParleyed ? { nemesisParleyed } : {}),
    ...(aiSchismMediated ? { aiSchismMediated } : {}),
    ...(federationConvoyDispatched ? { federationConvoyDispatched } : {}),
    ...(coalitionRaidCalled ? { coalitionRaidCalled } : {}),
    ...(secessionResolved ? { secessionResolved } : {}),
    ...(transportPodLaunched ? { transportPodLaunched } : {}),
    ...(gravshipExpeditionLaunched ? { gravshipExpeditionLaunched } : {}),
    ...(containmentReinforced ? { containmentReinforced } : {}),
    ...(stewardMandateRenewed ? { stewardMandateRenewed } : {}),
    ...(schemerPlotCountered ? { schemerPlotCountered } : {}),
    ...(helperMechGestated ? { helperMechGestated } : {}),
    ...(counterBatteryFired ? { counterBatteryFired } : {}),
    ...(siegeSortieOrdered ? { siegeSortieOrdered } : {}),
    ...(innovationFunded ? { innovationFunded } : {}),
    ...(schoolingSponsored ? { schoolingSponsored } : {}),
    ...(frontierDoctrineProposed ? { frontierDoctrineProposed } : {}),
    ...(alienForgeCommissioned ? { alienForgeCommissioned } : {}),
    ...(cityAvenuesExpanded ? { cityAvenuesExpanded } : {}),
    ...(schoolhouseFestSponsored ? { schoolhouseFestSponsored } : {}),
    ...(daughterColonyFounded ? { daughterColonyFounded } : {}),
    ...(daughterColonyReinforced ? { daughterColonyReinforced } : {}),
    ...(peaceSummitConvened ? { peaceSummitConvened } : {}),
    ...(counterEnvoyDispatched ? { counterEnvoyDispatched } : {}),
    ...(townFestivalHosted ? { townFestivalHosted } : {}),
    ...(diseaseOutbreakTended ? { diseaseOutbreakTended } : {}),
    ...(bionicImplantCommissioned ? { bionicImplantCommissioned } : {}),
    ...(joyVarietyDriveLaunched ? { joyVarietyDriveLaunched } : {}),
    ...(cropBlightQuarantined ? { cropBlightQuarantined } : {}),
    ...(colonyAnimalTrained ? { colonyAnimalTrained } : {}),
    ...(questCaravanDispatched ? { questCaravanDispatched } : {}),
    ...(empStrikeExecuted ? { empStrikeExecuted } : {}),
    ...(imperialTitleBestowed ? { imperialTitleBestowed } : {}),
    ...(tacticalPsycastCast ? { tacticalPsycastCast } : {}),
    ...(combatMechGestated ? { combatMechGestated } : {}),
    ...(wastepacksAtomized ? { wastepacksAtomized } : {}),
    ...(ideologyRitualHosted ? { ideologyRitualHosted } : {}),
    ...(mechanoidBossSummoned ? { mechanoidBossSummoned } : {}),
    ...(psychicWardConsecrated ? { psychicWardConsecrated } : {}),
    ...(simProposalResolved ? { simProposalResolved } : {}),
    ...(archTierUpgraded ? { archTierUpgraded } : {}),
    ...(megastructureWingCommissioned ? { megastructureWingCommissioned } : {}),
    ...(biomeRoomsInsulated ? { biomeRoomsInsulated } : {}),
  };
}

function weighCivDirectives(s: GameState, p: Pawn, options: Action[]) {
  const dir = activeCivDirector(s);
  if (!dir || !calm(s) || options.length < 2 || s.kitchen?.order || s.weaponOrders?.items?.length) return;
  if (!availableForAssignment(s, p) || p.drafted || p.carrying || p.hp < p.maxHp * 0.5 || p.food < 30 || p.rest < 25) return;

  const best = options.reduce((a, b) => (a.score > b.score ? a : b));
  const bestRole = routineRole(best.jobType);
  if (!bestRole) return;
  const ceiling = scoreCeiling(s, p, bestRole);
  if (best.score >= ceiling) return;

  const crewCount = s.pawns.filter(local).length;
  const reservesHealthy =
    s.resources.meal >= crewCount * 2 &&
    s.resources.wood >= (s.autonomy?.policy.reserve ?? 0);

  // 1. Crew Morale Plan: guide stressed/tired colonists to built Frontier Tavern / Hearth Cafe / Entertainment Hall when safe.
  if (dir.moralePlan && s.gameTime < dir.moralePlan.until && reservesHealthy) {
    const stress = pawnEffectiveStress(p);
    const needsBreak = stress >= dir.moralePlan.minStress || (p.joy ?? 75) < 48 || p.rest < 52;
    if (needsBreak) {
      const recOffer = options.find(
        o => o.jobType === 'recreation' && matchesMoraleVenueLabel(dir.moralePlan!.venue, o.label),
      );
      if (recOffer && recOffer !== best) {
        const nextScore = Math.min(ceiling, Math.max(recOffer.score + 16, best.score + 2));
        if (nextScore > best.score) {
          recOffer.score = nextScore;
          const venueName = MORALE_VENUE_LABELS[dir.moralePlan.venue];
          return (chosen: Action) => {
            if (chosen !== recOffer) return;
            dir.moraleApplied++;
            recOffer.reason += ` · council morale plan (${venueName})`;
          };
        }
      }
    }
  }

  // 2. District Focus: gently nudge honest construction priority for matching real blueprints (never spawns free buildings).
  if (dir.districtFocus && dir.districtFocus !== 'balanced' && available(s, p)) {
    const targetStructures = DISTRICT_STRUCTURES[dir.districtFocus];
    const buildOffer = options.find(
      o =>
        o.jobType === 'build' &&
        o.adviserSite?.blueprint &&
        targetStructures.has(o.adviserSite.blueprint.structure),
    );
    if (
      buildOffer &&
      buildOffer !== best &&
      p.roles.builder &&
      p.priorities?.builder !== 0 &&
      (p.priorities?.builder ?? 2) <= (p.priorities?.[bestRole] ?? 2)
    ) {
      const nextScore = Math.min(ceiling, buildOffer.score + 9);
      if (nextScore > best.score) {
        buildOffer.score = nextScore;
        const focusName = DISTRICT_LABELS[dir.districtFocus];
        return (chosen: Action) => {
          if (chosen !== buildOffer) return;
          dir.districtApplied++;
          buildOffer.reason += ` · district focus (${focusName})`;
        };
      }
    }
  }
}

/**
 * Pure read-only civilizational telemetry packet (bounded token budget, zero API keys, zero colonist names/IDs/PII).
 */
export function adviserContext(s: GameState): CivilizationContext {
  const idx = getColonyIndex(s);
  const counts = idx.structureCounts;
  const crew = s.pawns.filter(local);

  // 1. Districts, Venues & Thermal Status
  const productionStations: ProductionStationCounts = {
    forge: bounded(counts.forge ?? 0, 99),
    mill: bounded(counts.mill ?? 0, 99),
    loom: bounded(counts.loom ?? 0, 99),
    sewing_table: bounded(counts.sewing_table ?? 0, 99),
    herb_bench: bounded(counts.herb_bench ?? 0, 99),
  };
  const socialVenues: SocialVenueCounts = {
    tavern_bar: bounded(counts.tavern_bar ?? 0, 99),
    hearth_cafe: bounded(counts.hearth_cafe ?? 0, 99),
    game_hall: bounded(counts.game_hall ?? 0, 99),
  };

  let coldCellars = 0;
  for (const roomId of idx.rooms.keys()) {
    const storage = evaluatePassiveStorage(s, roomId);
    if (
      storage.kind === 'stone_cellar' ||
      storage.kind === 'active_freezer' ||
      (storage.insulation >= 0.8 && storage.roomTemp <= 5)
    ) {
      coldCellars++;
    }
  }

  let heatedBeds = 0;
  const bedTiles = [...(idx.structureTiles.bed ?? []), ...(idx.structureTiles.med_bed ?? [])];
  for (const tile of bedTiles) {
    const rid = idx.roomGrid[tile.y * idx.width + tile.x];
    const room = rid > 0 ? idx.rooms.get(rid) : undefined;
    const roomHeated = Boolean(room && (room.hasHeat || room.hasHeater));
    const nearHeat =
      roomHeated ||
      idx.heatTiles.some(h => Math.hypot(tile.x - h.x, tile.y - h.y) <= h.radius);
    if (nearHeat) heatedBeds++;
  }

  const thermal: CivThermalStatus = {
    rooms: bounded(idx.rooms.size, 99),
    coldCellars: bounded(coldCellars, 99),
    heatedBeds: bounded(heatedBeds, 99),
    shelteredBeds: bounded(idx.shelteredBeds, 99),
    totalBeds: bounded(idx.totalBeds, 99),
    ambientTempC: bounded(Math.round(getAmbientTemperature(s)), 80, -60),
  };

  // 2. Psychology & Society (strictly anonymous: zero pawn names or IDs)
  let topPawn: Pawn | null = null;
  let maxStress = -1;
  let stressedCount = 0;
  for (const p of crew) {
    const stress = pawnEffectiveStress(p);
    if (stress >= 100 || (p.joy ?? 75) < 40 || p.rest < 40) stressedCount++;
    if (stress > maxStress) {
      maxStress = stress;
      topPawn = p;
    }
  }
  const safeMaxStress = maxStress > 0 ? bounded(maxStress, 400, 0) : 0;
  const stressLevel: 0 | 1 | 2 | 3 | 4 =
    safeMaxStress >= 400 ? 4 : safeMaxStress >= 300 ? 3 : safeMaxStress >= 200 ? 2 : safeMaxStress >= 100 ? 1 : 0;
  let dominantAxis: PersonalityAxis | 'balanced' = 'balanced';
  let axisLabel = 'Steady';
  if (topPawn) {
    const dom = getDominantPersonalityAxis(topPawn);
    dominantAxis = dom.axis;
    axisLabel = sanitizeCouncilText(dom.label || dom.axis, 24) || dom.axis;
  }

  let bonds = 0;
  let rivalries = 0;
  const rels = s.relationships ?? {};
  for (let i = 0; i < crew.length; i++) {
    for (let j = i + 1; j < crew.length; j++) {
      const ab = rels[crew[i].id]?.[crew[j].id];
      const ba = rels[crew[j].id]?.[crew[i].id];
      if (!ab && !ba) continue;
      const isBond =
        ab?.status === 'friend' || ab?.status === 'lover' || ab?.status === 'spouse' ||
        ba?.status === 'friend' || ba?.status === 'lover' || ba?.status === 'spouse' ||
        Math.max(ab?.opinion ?? 0, ba?.opinion ?? 0) >= 35;
      const isRival =
        ab?.status === 'rival' || ba?.status === 'rival' ||
        Math.min(ab?.opinion ?? 0, ba?.opinion ?? 0) <= -25;
      if (isRival) rivalries++;
      else if (isBond) bonds++;
    }
  }

  const sd = peekStoryletDirectorState(s);
  const pendingStorylets = sd?.activeStorylet && sd.activeStorylet.status === 'pending' ? 1 : 0;
  const scrubPii = (text: string): string => {
    let out = text;
    for (const p of s.pawns) {
      if (p.name && p.name.length >= 2 && out.includes(p.name)) {
        out = out.split(p.name).join('a settler');
      }
      if (p.id && p.id.length >= 3 && out.includes(p.id)) {
        out = out.split(p.id).join('settler');
      }
    }
    return out;
  };
  const activeStoryletPrompt =
    sd?.activeStorylet && sd.activeStorylet.status === 'pending' && sd.activeStorylet.choices.length > 0
      ? {
          category: sanitizeCouncilText(sd.activeStorylet.category, 20) || 'event',
          options: sd.activeStorylet.choices.slice(0, 4).map((c, idx) => ({
            index: idx,
            label: sanitizeCouncilText(scrubPii(c.label), 48) || `Option ${idx + 1}`,
            tradeoff: sanitizeCouncilText(scrubPii(c.tradeoff), 36),
          })),
        }
      : undefined;

  type ExternalCivProbe = GameState & {
    civicPolitics16?: Partial<CivicPolitics16State>;
    geopoliticsLegacy17?: {
      lodgingGuests?: Array<{ status?: string }>;
      lineageRegistry?: { heirlooms?: Array<{ assetId?: string }> };
    };
    modularCraft?: {
      com?: Array<{ id?: string; status?: string }>;
    };
  };
  const ext = s as ExternalCivProbe;
  const innGuests = bounded(
    (ext.geopoliticsLegacy17?.lodgingGuests ?? []).filter(g => g?.status === 'staying').length,
    99,
  );

  const commissionIds = new Set<string>();
  for (const c of getActiveFactionCommissions(s)) {
    commissionIds.add(c.id);
  }
  for (const c of ext.modularCraft?.com ?? []) {
    if (c?.status === 'open' && typeof c.id === 'string') commissionIds.add(c.id);
  }

  // 3. Auto-Supply Quotas & Forged Heirlooms
  const allQuotas = getAutoSupplyQuotas(s);
  const quotas: CivQuotaSnapshot[] = VALID_LEADER_QUOTA_IDS.map(id => {
    const found = allQuotas.find(q => q.id === id);
    return {
      id,
      stock: bounded(found?.currentStock ?? 0, 999),
      target: bounded(found?.target ?? 1, 500, 1),
      ...(found?.seeking ? { seeking: true } : {}),
      ...(found?.boosted ? { boosted: true } : {}),
      ...(found?.paused ? { paused: true } : {}),
    };
  });

  const heirloomIds = new Set<string>();
  for (const item of listTrackedItems(s)) {
    if (
      item.heirloomTier === 'heirloom' ||
      item.heirloomTier === 'legendary' ||
      item.quality === 'masterwork'
    ) {
      heirloomIds.add(item.id);
    }
  }
  for (const h of ext.geopoliticsLegacy17?.lineageRegistry?.heirlooms ?? []) {
    if (typeof h?.assetId === 'string' && h.assetId) heirloomIds.add(h.assetId);
  }

  const meals = bounded(s.resources.meal);
  const rawFood = bounded(s.resources.raw_food);
  const mealsPerCrew = Number((meals / Math.max(1, crew.length)).toFixed(1));
  const cookableMeals = Math.floor(rawFood / 2);

  // 4. Civic Charter Edicts, Colony Festivals & Citizen-Run Private Venues (pure peek, zero state allocation)
  const activeEdicts = getActiveColonyEdicts(s).map(e => e.id);
  const activeEdictSet = new Set<ColonyEdictId>(activeEdicts);
  const charter_edicts: CivCharterEdictsSnapshot = {
    active: activeEdicts,
    max: MAX_ACTIVE_COLONY_EDICTS,
    available: COLONY_EDICT_IDS.filter(id => !activeEdictSet.has(id)),
  };

  let activeFestival: ColonyFestivalKind | undefined;
  if (isColonyFestivalDay(s)) {
    const history = ext.civicPolitics16?.festivalHistory;
    if (Array.isArray(history)) {
      for (let i = history.length - 1; i >= 0; i--) {
        const entry = history[i];
        if (entry && entry.day === s.day && (VALID_FESTIVAL_KINDS as readonly string[]).includes(entry.kind)) {
          activeFestival = entry.kind;
          break;
        }
      }
    }
  }
  const festElig = canHoldColonyFestival(s);
  const festivals: CivFestivalsSnapshot = {
    ...(activeFestival ? { active: activeFestival } : {}),
    cooldown: bounded(festElig.cooldownRemainingDays, 99, 0),
    mealCost: bounded(festElig.mealCost, 999, 0),
    eligible: festElig.allowed ? [...VALID_FESTIVAL_KINDS] : [],
  };

  const private_venues = bounded(
    (ext.civicPolitics16?.enterprises ?? []).filter(
      e => e?.active && (e.kind === 'tavern' || e.venueType === 'tavern_bar' || e.venueType === 'hearth_cafe'),
    ).length,
    99,
  );

  // 5. Echo Sister Cities, Frontier Family Legacy & Raider Commander Intel (strictly read-only peek, zero store allocation)
  const echoSummary = buildEchoDynastySummary(s);
  const echo_cities: CivEchoCitySnapshot[] = [];
  for (const c of echoSummary.cities) {
    if (echo_cities.length >= 3) break;
    const safeId = sanitizeCouncilText(c.cityId, 64);
    if (!safeId || !ECHO_CITY_ID_RE.test(safeId) || safeId.includes('..')) continue;
    const safeName = sanitizeCouncilText(scrubPii(c.cityName), 20) || 'Echo City';
    const stance: EchoCityStance = (VALID_ECHO_CITY_STANCES as readonly string[]).includes(c.stance)
      ? c.stance
      : 'estranged';
    const treaties = (c.treaties ?? [])
      .filter((t): t is EchoCityTreatyId => (VALID_ECHO_CITY_TREATIES as readonly string[]).includes(t))
      .slice(0, 2);
    echo_cities.push({
      id: safeId,
      name: safeName,
      pop: bounded(c.population, 999, 0),
      stance,
      meals: bounded(c.reserves.meals, 9999, 0),
      steel: bounded(c.reserves.steel, 9999, 0),
      treaties,
    });
  }

  const familySummary = getFamilyTreeSummary(s);
  let gen2Count = 0;
  for (const [genKey, count] of Object.entries(familySummary.generationCounts)) {
    const genNum = Number(genKey);
    if (Number.isFinite(genNum) && genNum >= 2 && typeof count === 'number' && Number.isFinite(count)) {
      gen2Count += Math.max(0, Math.floor(count));
    }
  }
  const couplesCount = familySummary.families.filter(f => f.spouseIds.length >= 2).length;
  const family: CivFamilySnapshot = {
    gen2: bounded(gen2Count, 99, 0),
    couples: bounded(couplesCount, 99, 0),
    heirlooms: bounded(familySummary.heirlooms.length, 99, 0),
  };

  const raiderSummary = getRaiderCommanderSummary(s);
  const validTactic =
    raiderSummary.lastTactic && (VALID_RAIDER_TACTICS as readonly string[]).includes(raiderSummary.lastTactic)
      ? raiderSummary.lastTactic
      : undefined;
  const validFlank =
    raiderSummary.lastPrimaryFlank && (VALID_CARDINAL_FLANKS as readonly string[]).includes(raiderSummary.lastPrimaryFlank)
      ? raiderSummary.lastPrimaryFlank
      : undefined;
  const raider_intel: CivRaiderIntelSnapshot | undefined =
    validTactic || validFlank
      ? {
          ...(validTactic ? { lastTactic: validTactic } : {}),
          ...(validFlank ? { weakFlank: validFlank } : {}),
        }
      : undefined;

  // 6. Regional Market Shifts & Ready Artisan Guild Contracts (strictly read-only peek, zero mutations)
  const marketSummary = evaluateMarketOpportunitySummary(s);
  const rawHeadline = marketSummary.marketHeadline.replace(/^Regional Market:\s*/i, '');
  const marketHeadline = sanitizeCouncilText(scrubPii(rawHeadline), 56) || 'Frontier Market Steady';

  const hotGoods: string[] = [];
  const seenHot = new Set<string>();
  for (const c of marketSummary.sellableSurpluses) {
    if (hotGoods.length >= 3) break;
    if (seenHot.has(c.resource)) continue;
    seenHot.add(c.resource);
    const sign = c.deltaPct >= 0 ? '+' : '';
    hotGoods.push(`${c.resource}:${sign}${c.deltaPct}%`);
  }
  if (hotGoods.length < 2) {
    const demandGoods = [...marketSummary.commodities]
      .filter(c => c.deltaPct >= 10 && !seenHot.has(c.resource))
      .sort((a, b) => b.deltaPct - a.deltaPct || a.resource.localeCompare(b.resource));
    for (const c of demandGoods) {
      if (hotGoods.length >= 3) break;
      seenHot.add(c.resource);
      hotGoods.push(`${c.resource}:+${c.deltaPct}%`);
    }
  }

  const readyContracts: CivMarketReadyContract[] = [];
  for (const c of marketSummary.readyContracts) {
    if (readyContracts.length >= 2) break;
    const safeId = sanitizeCouncilText(c.contractId, 64);
    if (!safeId || !CONTRACT_ID_RE.test(safeId) || safeId.includes('..')) continue;
    if (!(VALID_ARTISAN_ITEM_KEYS as readonly string[]).includes(c.itemKey)) continue;
    readyContracts.push({
      id: safeId,
      item: c.itemKey,
      qty: bounded(c.required, 999, 1),
      silver: bounded(c.silverPayout, 9999, 1),
      trust: bounded(c.trustGain, 50, 0),
    });
  }

  const market: CivMarketSnapshot = {
    headline: marketHeadline,
    hotGoods,
    readyContracts,
  };

  // 7. Cultural Traditions, Public Hearth Hearings & Frontier Relics (strictly read-only peek, zero mutations)
  const cultureSummary = buildCultureAndHearingsSummary(s);
  const activeTraditions = cultureSummary.activeTraditions
    .filter((id): id is ColonyTraditionId => (VALID_COLONY_TRADITION_IDS as readonly string[]).includes(id))
    .slice(0, MAX_COLONY_TRADITIONS);
  const unlockableTradition: ColonyTraditionId | null =
    cultureSummary.traditions.find(t => t.canAdopt)?.id ?? null;

  let pendingHearing: string | null = null;
  if (cultureSummary.pendingHearing) {
    const ph = cultureSummary.pendingHearing;
    const rawPending = ph.headline || ph.disputeLabel;
    const scrubbed = sanitizeCouncilText(scrubPii(rawPending), 42);
    pendingHearing = scrubbed || sanitizeCouncilText(ph.disputeLabel, 32) || ph.disputeKind;
  }

  const culture: CivCultureSnapshot = {
    activeTraditions,
    unlockableTradition,
    pendingHearing,
    hearingReady: Boolean(cultureSummary.hearingReady),
  };

  const relicsSummary = getInstalledRelicsSummary(s);
  const installedIds = relicsSummary.installedIds
    .filter((id): id is FrontierRelicId => (VALID_FRONTIER_RELIC_IDS as readonly string[]).includes(id))
    .slice(0, FRONTIER_RELIC_IDS.length);
  const readyToInstall: FrontierRelicId | null =
    relicsSummary.pendingInstallIds.find((id): id is FrontierRelicId =>
      (VALID_FRONTIER_RELIC_IDS as readonly string[]).includes(id),
    ) ?? null;

  const relics: CivRelicsSnapshot = {
    discoveredCount: bounded(relicsSummary.discoveredCount, FRONTIER_RELIC_IDS.length, 0),
    installedIds,
    readyToInstall,
  };

  // 8. Civilization Tech AI & Depot Telemetry (strictly read-only, zero PII, zero mutations)
  const rawActiveTech = s.research?.activeTech;
  const activeTech: TechId | null =
    typeof rawActiveTech === 'string' &&
    (VALID_TECH_IDS as readonly string[]).includes(rawActiveTech) &&
    !s.research?.unlocked?.[rawActiveTech as TechId]
      ? (rawActiveTech as TechId)
      : null;
  const unlockedCount = bounded(
    TECH_TREE.filter(t => Boolean(s.research?.unlocked?.[t.id])).length,
    TECH_TREE.length,
    0,
  );
  const scoredTechs = scoreTechChoicesForColony(s, crew[0]);
  const nextOptions: TechId[] = scoredTechs.slice(0, 3).map(sc => sc.techId);
  const pitch = crew[0] ? evaluateColonyInnovationPitch(s, crew[0]) : null;
  const topBottleneck: string | null = pitch
    ? sanitizeCouncilText(scrubPii(pitch.bottleneck), 24) || null
    : null;
  const tech: CivTechSnapshot = {
    active: activeTech,
    unlockedCount,
    nextOptions,
    topBottleneck,
  };

  const storedWeapons = Object.values(s.weaponStash ?? {}).reduce(
    (sum, n) => sum + (typeof n === 'number' && Number.isFinite(n) && n > 0 ? Math.floor(n) : 0),
    0,
  );
  let armorSum = 0;
  for (const p of crew) {
    const armor = computePawnCombatArmor(s, p);
    armorSum += Number.isFinite(armor.totalArmorPct) ? armor.totalArmorPct : 0;
  }
  const armorAvgPct = crew.length > 0 ? bounded(Math.round(armorSum / crew.length), 100, 0) : 0;
  const helmetsCount = bounded(
    Array.isArray(s.helmetStash)
      ? s.helmetStash.filter(h => h && typeof h.kind === 'string' && (h.condition ?? 0) > 0).length
      : 0,
    999,
    0,
  );
  const depot: CivDepotSnapshot = {
    coats: bounded(s.wardrobe?.shelf?.length ?? 0, 999, 0),
    weapons: bounded(storedWeapons, 999, 0),
    growTiles: bounded(idx.growTiles.length, 999, 0),
    stoves: bounded(counts.stove ?? 0, 99, 0),
    armorAvgPct,
    helmetsCount,
  };

  let shipHull: CivShipHullSnapshot | undefined;
  const anyShipTile = idx.shipModuleTiles.some(
    t => t.structure && t.structure.hp > 0 && !t.fire && t.designation !== 'deconstruct',
  );
  if (s.research?.unlocked?.starship || anyShipTile) {
    const checklist = getModularShipChecklist(s);
    shipHull = {
      reactor: bounded(checklist.connectedReactors, 9, 0),
      beams: bounded(checklist.connectedBeams, 99, 0),
      engines: bounded(checklist.connectedEngines, 99, 0),
      aiCores: bounded(checklist.connectedAiCores, 9, 0),
      caskets: bounded(checklist.connectedCaskets, 99, 0),
      ready: Boolean(checklist.hullComplete),
    };
  }

  // 9. Gear Maintenance & Allied Military Aid Telemetry (strictly read-only, zero PII, zero mutations)
  const tatteredGear = bounded(
    crew.filter(p => {
      const tatteredCoat = Boolean(
        p.worn && Number.isFinite(p.worn.condition) && p.worn.condition < TATTERED_COAT_THRESHOLD_PCT,
      );
      const tatteredHelmet = Boolean(
        p.helmet && Number.isFinite(p.helmet.condition) && p.helmet.condition < TATTERED_HELMET_THRESHOLD_PCT,
      );
      return tatteredCoat || tatteredHelmet;
    }).length,
    99,
    0,
  );

  const worldDip = (s as GameState & { worldDiplomacy?: WorldDiplomacyState }).worldDiplomacy;
  const alliedAidFactions: FactionId[] = (s.factions ?? [])
    .filter(f => {
      if (!f || typeof f.id !== 'string') return false;
      if (f.kind === 'pirate' || f.kind === 'mech') return false;
      if (f.isEchoColony && f.strength <= 0) return false;
      const trimmedId = f.id.trim();
      if (
        !trimmedId ||
        !FACTION_ID_RE.test(trimmedId) ||
        trimmedId.includes('..') ||
        BLOCKED_HOSTILE_FACTION_IDS.has(trimmedId.toLowerCase())
      ) {
        return false;
      }
      if (!Number.isFinite(f.goodwill) || f.goodwill < ALLIED_AID_MIN_GOODWILL) return false;
      const lastDay = worldDip?.lastAidDayByFaction?.[f.id];
      const lastTime = worldDip?.lastAidTimeByFaction?.[f.id];
      if (lastDay !== undefined && lastTime !== undefined) {
        const elapsed = Math.max(s.day - lastDay, (s.gameTime - lastTime) / SECONDS_PER_DAY);
        if (elapsed < ALLIED_AID_COOLDOWN_DAYS) return false;
      }
      return true;
    })
    .sort((a, b) => b.goodwill - a.goodwill || a.id.localeCompare(b.id))
    .slice(0, 4)
    .map(f => f.id);

  // 10. Industrial Machines & Components Telemetry (strictly read-only, zero PII, zero mutations)
  const brokenMachines = bounded(
    idx.brokenMachineTiles.filter(
      t =>
        t.structure &&
        t.structure.hp > 0 &&
        t.structure.brokenDown === true &&
        isElectricMachineStructure(t.structure.type) &&
        !t.fire &&
        t.designation !== 'deconstruct',
    ).length,
    99,
    0,
  );
  const hasMatureOrElectricCamp =
    s.day >= 8 ||
    Boolean(s.research?.unlocked?.electricity) ||
    (counts.solar_panel ?? 0) > 0 ||
    (counts.battery ?? 0) > 0 ||
    (counts.wood_generator ?? 0) > 0 ||
    (counts.chemfuel_generator ?? 0) > 0 ||
    (counts.wind_turbine ?? 0) > 0 ||
    (counts.watermill_generator ?? 0) > 0 ||
    (counts.geothermal_generator ?? 0) > 0 ||
    (counts.vanometric_cell ?? 0) > 0 ||
    (counts.power_switch ?? 0) > 0 ||
    (counts.machining_table ?? 0) > 0 ||
    (counts.multi_analyzer ?? 0) > 0 ||
    (counts.biofuel_refinery ?? 0) > 0 ||
    (counts.fabrication_bench ?? 0) > 0 ||
    (counts.nutrient_paste ?? 0) > 0 ||
    (counts.hydroponics_basin ?? 0) > 0 ||
    (counts.electric_smelter ?? 0) > 0 ||
    (counts.deep_drill ?? 0) > 0 ||
    (counts.sun_lamp ?? 0) > 0 ||
    brokenMachines > 0;
  const components = hasMatureOrElectricCamp ? bounded(s.resources.component ?? 0, 999, 0) : undefined;
  const chemfuel = bounded(s.resources.chemfuel ?? 0, 999, 0);
  const deepDrills = bounded(getDeepDrillYieldPerDay(s).activeCount, 99, 0);
  const sculptures = bounded(Array.isArray(s.sculptures) ? s.sculptures.length : 0, 99, 0);

  // 11. Wave 29 Power Grid Depth Telemetry (strictly read-only, zero PII, zero mutations)
  const powerBreakdown = getColonyPowerBreakdown(s);
  const hasElectricGrid =
    powerBreakdown.totalGeneratedW > 0 ||
    powerBreakdown.demandW > 0 ||
    powerBreakdown.maxWh > 0 ||
    (counts.solar_panel ?? 0) > 0 ||
    (counts.battery ?? 0) > 0 ||
    (counts.wood_generator ?? 0) > 0 ||
    (counts.chemfuel_generator ?? 0) > 0 ||
    (counts.wind_turbine ?? 0) > 0 ||
    (counts.watermill_generator ?? 0) > 0 ||
    (counts.geothermal_generator ?? 0) > 0 ||
    (counts.vanometric_cell ?? 0) > 0 ||
    (counts.power_switch ?? 0) > 0;
  const powerNetW = hasElectricGrid
    ? bounded(Math.round(powerBreakdown.netW), 99999, -99999)
    : undefined;
  const generatorsDry = bounded(
    [
      ...(idx.structureTiles.wood_generator ?? []),
      ...(idx.structureTiles.chemfuel_generator ?? []),
    ].filter(t => {
      const st = t.structure;
      if (!st || st.hp <= 0 || st.brokenDown || t.fire || t.designation === 'deconstruct') return false;
      const fuel = typeof st.fuelLevel === 'number' && Number.isFinite(st.fuelLevel) ? st.fuelLevel : 0.5;
      return fuel < LEADER_REFUEL_THRESHOLD;
    }).length,
    99,
    0,
  );
  const geysersUntapped = s.research?.unlocked?.electricity
    ? bounded(Math.max(0, powerBreakdown.geysersTotal - powerBreakdown.geysersTapped), 9, 0)
    : 0;

  // 12. Wave 31 Live Transport, Norland Court/Books, Regimes & Pets/Proactive Drive Telemetry (strictly read-only, zero PII, zero mutations)
  const w31 = peekWave31AdviserState(s);
  let frontierTransport: CivFrontierTransportSnapshot | undefined;
  let norlandCourt: CivNorlandCourtSnapshot | undefined;
  let regime: CivRegimeSnapshot | undefined;
  let petsAndDrive: CivPetsAndDriveSnapshot | undefined;
  if (w31) {
    const tamedHorses = bounded(countTamedHorses(w31.horses), 99, 0);
    const wildHorses = bounded(w31.horses.filter(h => !h.tamed && h.health > 0).length, 99, 0);
    const vehicles = bounded(w31.fleet.vehicles.length, 99, 0);
    const inTransit = bounded(w31.fleet.vehicles.filter(v => Boolean(v.inTransit)).length, 99, 0);
    if (tamedHorses > 0 || wildHorses > 0 || vehicles > 0 || inTransit > 0) {
      frontierTransport = { tamedHorses, wildHorses, vehicles, inTransit };
    }

    const booksCount = bounded(
      w31.norland.books.reduce((sum, b) => sum + Math.max(0, Math.floor(b.copies)), 0),
      99,
      0,
    );
    const activeExp = bounded(w31.norland.activeExperiments.length, 9, 0);
    const doneExp = bounded(w31.norland.completedExperimentIds.length, 99, 0);
    const schemers = bounded(
      w31.norland.nobles.filter(n => n.loyalty <= SCHEMER_MAX_LOYALTY && n.ambition >= SCHEMER_MIN_AMBITION).length,
      99,
      0,
    );
    if (booksCount > 0 || activeExp > 0 || doneExp > 0 || schemers > 0) {
      norlandCourt = { books: booksCount, activeExp, doneExp, schemers };
    }

    const gov = w31.government;
    const civilWarStage = gov.civilWar && !gov.civilWar.resolved ? bounded(gov.civilWar.stageNumber, 3, 0) : 0;
    if (
      gov.regime !== 'communal_collective' ||
      gov.dictatorshipDrift > 0 ||
      gov.emergencyPowersActive ||
      civilWarStage > 0 ||
      gov.publicLegitimacy !== 72
    ) {
      regime = {
        type: gov.regime,
        legitimacy: bounded(gov.publicLegitimacy, 100, 0),
        drift: bounded(gov.dictatorshipDrift, 100, 0),
        civilWarStage,
      };
    }

    const livingPets = bounded(w31.mayorPets.pets.filter(p => p.alive).length, 99, 0);
    const daughters = bounded(w31.mayorPets.daughterColonies.length, 9, 0);
    const dispatches = bounded(w31.mayorPets.activeDispatches.length, 9, 0);
    const proactiveEval = evaluateProactiveCivilizationInitiatives(buildProactiveDirectorSnapshot(s, w31));
    const topInitKind = proactiveEval.topInitiative?.kind;
    if (livingPets > 0 || daughters > 0 || dispatches > 0 || topInitKind) {
      petsAndDrive = {
        pets: livingPets,
        daughters,
        dispatches,
        ...(topInitKind ? { topInitiative: topInitKind } : {}),
      };
    }
  }

  // 13. Wave 33 Emergent Sandbox Telemetry (strictly read-only, zero PII, zero mutations)
  const w33 = peekWave33EmergentState(s);
  let aiSchismStage: AiSchismStage | undefined;
  let forbiddenInventions = 0;
  let activeNemesis = 0;
  let blackMarketHeat = 0;
  if (w33) {
    if (w33.aiSchism.stage !== 'dormant') {
      aiSchismStage = w33.aiSchism.stage;
    }
    forbiddenInventions = bounded(w33.forbiddenLab.built.length, 6, 0);
    activeNemesis = bounded(w33.nemeses.filter(n => n.status === 'returned_active').length, 6, 0);
    blackMarketHeat = bounded(w33.blackMarket.smugglingHeat, 60, 0);
  }

  // 14. Wave 35 Power Armor & Multi-Colony Federation Telemetry (strictly read-only, zero PII, zero mutations)
  let powerArmors = 0;
  let shieldBelts = 0;
  const rawArmory = (s as GameState & { rimworldArmory?: unknown }).rimworldArmory;
  if (rawArmory && typeof rawArmory === 'object') {
    const armory = getColonyPowerArmorState(s);
    for (const item of armory.stockpile) {
      if (item.kind === 'armor' && item.id !== 'cloth_duster') powerArmors++;
      else if (item.kind === 'shield_belt') shieldBelts++;
    }
    for (const lo of Object.values(armory.colonistLoadouts)) {
      for (const a of lo.armor) {
        if (a.id !== 'cloth_duster') powerArmors++;
      }
      if (lo.shieldBelt) shieldBelts++;
    }
    powerArmors = bounded(powerArmors, 99, 0);
    shieldBelts = bounded(shieldBelts, 99, 0);
  }
  const w35Fed = peekWave35FederationState(s);
  let fedMembers = 0;
  let fedCrisis = 0;
  if (w35Fed) {
    fedMembers = bounded(w35Fed.members.filter(m => m.status !== 'seceded').length, 20, 0);
    fedCrisis = bounded(w35Fed.crises.filter(c => c.status === 'active').length, 9, 0);
  }

  // 15. Wave 38 Orbital/Pods & Anomaly/Odyssey Telemetry (strictly read-only, zero PII, zero mutations)
  const w38Orbital = resolveWave38OrbitalStateReadOnly(s);
  let orbitalShip: OrbitalShipArchetype | undefined;
  let podsReady = 0;
  if (w38Orbital) {
    if (w38Orbital.activeShip && isShipInOrbit(w38Orbital.activeShip, w38Orbital.currentDay)) {
      orbitalShip = w38Orbital.activeShip.archetype;
    }
    podsReady = bounded(
      w38Orbital.structures.filter(st => st.id === 'pod_launcher' && st.hp > 0 && st.hasPod).length,
      99,
      0,
    );
  }
  const w38Anom = resolveWave38AnomalyOdysseyStateReadOnly(s);
  let monolithLv: 1 | 2 | 3 | undefined;
  let gravshipReady = false;
  let anomRisk = 0;
  if (w38Anom) {
    if (w38Anom.monolith.level >= 1 && w38Anom.monolith.level <= 3) {
      monolithLv = w38Anom.monolith.level as 1 | 2 | 3;
    }
    const gSpecs = getGravshipSpecs(w38Anom);
    gravshipReady =
      gSpecs.launchReady &&
      w38Anom.gravship.activeExpedition === null &&
      w38Anom.day >= w38Anom.gravship.cooldownUntilDay &&
      gSpecs.hullPct >= GRAVSHIP_MIN_LAUNCH_HULL_PCT;
    if (w38Anom.cells.length > 0) {
      const pb = getColonyPowerBreakdown(s);
      const gridPowered = pb.totalGeneratedW + (s.batteryCharge ?? 0) > 0 && (pb.netW >= 0 || (s.batteryCharge ?? 0) > 0);
      let maxRisk = 0;
      for (const cell of w38Anom.cells) {
        if (cell.entityId === null) continue;
        const m = calculateCellContainmentMetrics(w38Anom, cell, { gridPowered });
        if (m.dailyEscapeRiskPct > maxRisk) maxRisk = m.dailyEscapeRiskPct;
      }
      anomRisk = bounded(Math.round(maxRisk), 95, 0);
    }
  }

  // 16. Wave 40 Norland Noble Court & Biotech Helper Mech Telemetry (strictly read-only, zero PII, zero mutations)
  const w40Court = resolveWave40NorlandCourtReadOnly(s);
  let stewardsDue = 0;
  let schemers = 0;
  let soleBooks = 0;
  if (w40Court) {
    const dayNow = Math.max(1, Math.floor(s.day ?? 1));
    stewardsDue = bounded(
      w40Court.mandates.filter(m => evaluateStewardMandate(m, dayNow).needsRenewal).length,
      99,
      0,
    );
    schemers = bounded(
      w40Court.nobles.filter(isActiveCourtSchemer).length,
      99,
      0,
    );
    soleBooks = bounded(
      w40Court.books.filter(isSoleRiskKnowledgeBook).length,
      99,
      0,
    );
  }
  const helperMechs = bounded(
    peekWave40HelperMechs(s).filter(m => m.active !== false).length,
    99,
    0,
  );

  // 17. Wave 41 Strategic Siege Telemetry (strictly read-only, zero PII, zero mutations)
  const w41Siege = resolveWave41StrategicSiegeReadOnly(s);
  const w41ActiveRaid =
    w41Siege?.activeRaid &&
    w41Siege.activeRaid.phase !== 'repelled' &&
    w41Siege.activeRaid.raidersAlive > 0
      ? w41Siege.activeRaid
      : undefined;
  const siegeType: StrategicRaidArchetypeId | undefined = w41ActiveRaid?.archetype;
  const siegeMortars =
    w41ActiveRaid?.siegeCamp &&
    w41ActiveRaid.siegeCamp.status !== 'defeated' &&
    w41ActiveRaid.siegeCamp.status !== 'counter_battered'
      ? bounded(
          w41ActiveRaid.siegeCamp.mortars.filter(m => m.operational && m.hp > 0).length,
          99,
          0,
        )
      : 0;
  let blindSpots = 0;
  if (w41ActiveRaid || Math.max(1, Math.floor(s.day ?? 1)) >= 5) {
    const tactSnap = buildWave41TacticalSnapshotReadOnly(s);
    if (tactSnap.walls.length > 0) {
      const analysis = analyzeColonyWeaknesses(tactSnap);
      blindSpots = bounded(analysis.unprotectedWallCount, 99, 0);
    }
  }

  // 18. Wave 44 Innovation & Dynasty Telemetry (strictly read-only from livingExpansion.dynastyInnov, zero PII, zero mutations)
  const w44DynInnov = readWave44DynastyInnovTelemetryReadOnly(s);

  // 19. Wave 49 Civilization Mission, Master City Grid & Physical Alien Grid Telemetry (strictly read-only, zero PII, zero mutations)
  const w49Tel = readWave49TelemetryReadOnly(s);

  // 20. Wave 50 Territory Expansion & Off-World Launch Telemetry (strictly read-only, omitted Day 1-11 / when all zero)
  const w50Expansion = readWave50ExpansionTelemetryReadOnly(s);

  // 21. Wave 53 Rival Geopolitics & Living Town Festivals Telemetry (strictly read-only, omitted Day 1-13 / Day 1-7 or when all zero)
  const w53Geopolitics = readWave53GeopoliticsTelemetryReadOnly(s);
  const w53Festival = readWave53FestivalTelemetryReadOnly(s);

  // 22. Wave 62 Medical/Quality & Mood/Rooms Telemetry (strictly read-only, omitted Day 1-7 or when all zero, zero PII)
  const w62MedMood = readWave62MedMoodTelemetryReadOnly(s);

  // 23. Wave 63 Agriculture, Animal Taming & World Caravans Telemetry (strictly read-only, omitted Day 1-7 or when all zero/clear, zero PII)
  const w63AgriCaravan = readWave63AgriCaravanTelemetryReadOnly(s);

  // 24. Wave 65 Mechanoid Clusters & Imperial Royalty Telemetry (strictly read-only, omitted Day 1-9 or when all zero, zero PII)
  const w65MechRoyalty = readWave65MechRoyaltyTelemetryReadOnly(s);

  // 25. Wave 66 Biotech Xenogenetics & Deep Ideology Telemetry (strictly read-only, omitted Day 1-9 or when all zero, zero PII)
  const w66BiotechIdeo = readWave66BiotechIdeoTelemetryReadOnly(s);

  // 26. Wave 68 Cross-DLC Synergy & Free-Thinking Sim Minds Telemetry (strictly read-only, omitted Day 1-9 or when all zero, zero PII)
  const w68SynMinds = readWave68SynMindsTelemetryReadOnly(s);

  // 27. Wave 69 Multi-Era Architectural Evolution Telemetry (strictly read-only, omitted Day 1-9 or when absent/pristine idle, zero PII)
  const w69MultiEraArch = readWave69MultiEraArchTelemetryReadOnly(s);

  const activeDir = activeCivDirector(s);
  return {
    districts: {
      productionStations,
      socialVenues,
      thermal,
    },
    society: {
      topStressed: {
        stress: safeMaxStress,
        maxStress: 400,
        level: stressLevel,
        dominantAxis,
        axisLabel,
        stressedCount: bounded(stressedCount, 99),
      },
      bonds: bounded(bonds, 99),
      rivalries: bounded(rivalries, 99),
      pendingStorylets: bounded(pendingStorylets, 9),
      ...(activeStoryletPrompt ? { activeStorylet: activeStoryletPrompt } : {}),
      innGuests,
      factionCommissions: bounded(commissionIds.size, 99),
    },
    economy: {
      quotas,
      forgedHeirlooms: bounded(heirloomIds.size, 999),
      foodBalance: {
        meals,
        rawFood,
        mealsPerCrew,
        cookableMeals,
      },
    },
    charter_edicts,
    festivals,
    private_venues,
    echo_cities,
    family,
    ...(raider_intel ? { raider_intel } : {}),
    market,
    culture,
    relics,
    tech,
    depot,
    ...(shipHull ? { shipHull } : {}),
    ...(tatteredGear > 0 ? { tatteredGear } : {}),
    ...(alliedAidFactions.length > 0 ? { alliedAidFactions } : {}),
    ...(components !== undefined ? { components } : {}),
    ...(chemfuel > 0 ? { chemfuel } : {}),
    ...(brokenMachines > 0 ? { brokenMachines } : {}),
    ...(deepDrills > 0 ? { deepDrills } : {}),
    ...(sculptures > 0 ? { sculptures } : {}),
    ...(powerNetW !== undefined ? { powerNetW } : {}),
    ...(generatorsDry > 0 ? { generatorsDry } : {}),
    ...(geysersUntapped > 0 ? { geysersUntapped } : {}),
    ...(frontierTransport ? { frontierTransport } : {}),
    ...(norlandCourt ? { norlandCourt } : {}),
    ...(regime ? { regime } : {}),
    ...(petsAndDrive ? { petsAndDrive } : {}),
    ...(aiSchismStage ? { aiSchismStage } : {}),
    ...(forbiddenInventions > 0 ? { forbiddenInventions } : {}),
    ...(activeNemesis > 0 ? { activeNemesis } : {}),
    ...(blackMarketHeat > 0 ? { blackMarketHeat } : {}),
    ...(powerArmors > 0 ? { powerArmors } : {}),
    ...(shieldBelts > 0 ? { shieldBelts } : {}),
    ...(fedMembers > 0 ? { fedMembers } : {}),
    ...(fedCrisis > 0 ? { fedCrisis } : {}),
    ...(orbitalShip ? { orbitalShip } : {}),
    ...(podsReady > 0 ? { podsReady } : {}),
    ...(monolithLv ? { monolithLv } : {}),
    ...(gravshipReady ? { gravshipReady } : {}),
    ...(anomRisk > 0 ? { anomRisk } : {}),
    ...(stewardsDue > 0 ? { stewardsDue } : {}),
    ...(schemers > 0 ? { schemers } : {}),
    ...(soleBooks > 0 ? { soleBooks } : {}),
    ...(helperMechs > 0 ? { helperMechs } : {}),
    ...(siegeType ? { siegeType } : {}),
    ...(siegeMortars > 0 ? { siegeMortars } : {}),
    ...(blindSpots > 0 ? { blindSpots } : {}),
    ...(w44DynInnov.innovActive ? { innovActive: w44DynInnov.innovActive } : {}),
    ...(w44DynInnov.innovReady > 0 ? { innovReady: w44DynInnov.innovReady } : {}),
    ...(w44DynInnov.marriages > 0 ? { marriages: w44DynInnov.marriages } : {}),
    ...(w44DynInnov.schoolKids > 0 ? { schoolKids: w44DynInnov.schoolKids } : {}),
    ...(w49Tel.civStage ? { civStage: w49Tel.civStage } : {}),
    ...(w49Tel.cityGrid ? { cityGrid: w49Tel.cityGrid } : {}),
    ...(w49Tel.alienGrid ? { alienGrid: w49Tel.alienGrid } : {}),
    ...(w50Expansion ? { expansion: w50Expansion } : {}),
    ...(w53Geopolitics ? { geopolitics: w53Geopolitics } : {}),
    ...(w53Festival ? { festival: w53Festival } : {}),
    ...(w62MedMood ? { medMood: w62MedMood } : {}),
    ...(w63AgriCaravan ? { agriCaravan: w63AgriCaravan } : {}),
    ...(w65MechRoyalty ? { mechRoyalty: w65MechRoyalty } : {}),
    ...(w66BiotechIdeo ? { biotechIdeo: w66BiotechIdeo } : {}),
    ...(w68SynMinds ? { synMinds: w68SynMinds } : {}),
    ...(w69MultiEraArch ? { multiEraArch: w69MultiEraArch } : {}),
    ...(activeDir && (activeDir.districtFocus || activeDir.moralePlan || activeDir.researchFocus)
      ? {
          activeDirective: {
            ...(activeDir.districtFocus ? { district_focus: activeDir.districtFocus } : {}),
            ...(activeDir.moralePlan ? { crew_morale_plan: activeDir.moralePlan.venue } : {}),
            ...(activeDir.researchFocus ? { research_focus: activeDir.researchFocus } : {}),
          },
        }
      : {}),
  };
}

/**
 * Pure read-only rich colony brief combining survival job options with civilizational telemetry.
 * Strictly anonymous (zero colonist names, zero IDs, zero API keys) and bounded token size (<= 1650 chars).
 */
export function buildColonyBrief(s: GameState, opts?: { planning?: boolean }): ColonyBrief {
  const base = opts?.planning ? planningBrief(s).brief : inspect(s).brief;
  const brief: ColonyBrief = {
    day: bounded(base.day),
    crew: bounded(base.crew),
    meals: bounded(base.meals),
    raw: bounded(base.raw),
    wood: bounded(base.wood),
    steel: bounded(base.steel),
    ...(opts?.planning ? { planning: true } : {}),
    options: base.options.map(o => ({
      job: o.job,
      skill: bounded(o.skill, 20),
      priority: bounded(o.priority, 4, 1),
      count: bounded(o.count, 9999, 1),
    })),
    civ: adviserContext(s),
  };

  const budget =
    brief.civ.echo_cities.length > 0 ||
    brief.civ.market.readyContracts.length > 0 ||
    Boolean(brief.civ.shipHull) ||
    Boolean(brief.civ.frontierTransport) ||
    Boolean(brief.civ.norlandCourt) ||
    Boolean(brief.civ.regime) ||
    Boolean(brief.civ.petsAndDrive) ||
    Boolean(brief.civ.aiSchismStage) ||
    Boolean(brief.civ.forbiddenInventions) ||
    Boolean(brief.civ.activeNemesis) ||
    Boolean(brief.civ.blackMarketHeat) ||
    Boolean(brief.civ.powerArmors) ||
    Boolean(brief.civ.shieldBelts) ||
    Boolean(brief.civ.fedMembers) ||
    Boolean(brief.civ.fedCrisis) ||
    Boolean(brief.civ.orbitalShip) ||
    Boolean(brief.civ.podsReady) ||
    Boolean(brief.civ.monolithLv) ||
    Boolean(brief.civ.gravshipReady) ||
    Boolean(brief.civ.anomRisk) ||
    Boolean(brief.civ.stewardsDue) ||
    Boolean(brief.civ.schemers) ||
    Boolean(brief.civ.soleBooks) ||
    Boolean(brief.civ.helperMechs) ||
    Boolean(brief.civ.siegeType) ||
    Boolean(brief.civ.siegeMortars) ||
    Boolean(brief.civ.innovActive) ||
    (brief.civ.marriages ?? 0) > 0 ||
    (brief.civ.schoolKids ?? 0) > 0 ||
    Boolean(brief.civ.alienGrid) ||
    (brief.civ.cityGrid?.schoolDesks ?? 0) > 0 ||
    Boolean(brief.civ.expansion) ||
    Boolean(brief.civ.geopolitics) ||
    Boolean(brief.civ.festival) ||
    Boolean(brief.civ.medMood) ||
    Boolean(brief.civ.agriCaravan) ||
    Boolean(brief.civ.mechRoyalty) ||
    Boolean(brief.civ.biotechIdeo) ||
    Boolean(brief.civ.synMinds) ||
    Boolean(brief.civ.multiEraArch)
      ? 1650
      : 1600;

  if (JSON.stringify(brief).length > budget) {
    brief.civ.economy.quotas = brief.civ.economy.quotas.map(q => ({
      id: q.id,
      stock: q.stock,
      target: q.target,
      ...(q.boosted ? { boosted: true } : {}),
      ...(q.paused ? { paused: true } : {}),
    }));
    if (JSON.stringify(brief).length > budget && brief.civ.charter_edicts.available.length > 0) {
      brief.civ.charter_edicts = {
        active: brief.civ.charter_edicts.active,
        max: brief.civ.charter_edicts.max,
        available: [],
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.festivals.eligible.length > 1) {
      brief.civ.festivals = {
        ...brief.civ.festivals,
        eligible: brief.civ.festivals.eligible.slice(0, 1),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.echo_cities.length > 0) {
      brief.civ.echo_cities = brief.civ.echo_cities.map(c => ({
        ...c,
        name: c.name.slice(0, 14),
      }));
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.hotGoods.length > 2) {
      brief.civ.market = {
        ...brief.civ.market,
        hotGoods: brief.civ.market.hotGoods.slice(0, 2),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.headline.length > 36) {
      brief.civ.market = {
        ...brief.civ.market,
        headline: brief.civ.market.headline.slice(0, 36).trim(),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.readyContracts.length > 1) {
      brief.civ.market = {
        ...brief.civ.market,
        readyContracts: brief.civ.market.readyContracts.slice(0, 1),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.hotGoods.length > 1) {
      brief.civ.market = {
        ...brief.civ.market,
        hotGoods: brief.civ.market.hotGoods.slice(0, 1),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.society.activeStorylet) {
      brief.civ.society = {
        ...brief.civ.society,
        activeStorylet: {
          category: brief.civ.society.activeStorylet.category,
          options: brief.civ.society.activeStorylet.options.slice(0, 3).map(o => ({
            index: o.index,
            label: o.label.slice(0, 28).trim(),
            tradeoff: o.tradeoff.slice(0, 18).trim(),
          })),
        },
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.headline.length > 24) {
      brief.civ.market = {
        ...brief.civ.market,
        headline: brief.civ.market.headline.slice(0, 24).trim(),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.echo_cities.length > 0) {
      brief.civ.echo_cities = brief.civ.echo_cities.map(c => ({
        ...c,
        name: c.name.slice(0, 10),
      }));
    }
    if (JSON.stringify(brief).length > budget && brief.civ.festivals.eligible.length > 0) {
      brief.civ.festivals = {
        ...brief.civ.festivals,
        eligible: [],
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.economy.quotas.length > 2) {
      const seeking = brief.civ.economy.quotas.filter(q => q.stock < q.target || q.boosted);
      brief.civ.economy = {
        ...brief.civ.economy,
        quotas: (seeking.length > 0 ? seeking : brief.civ.economy.quotas).slice(0, 2),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.echo_cities.length > 1) {
      brief.civ.echo_cities = brief.civ.echo_cities.map((c, idx) =>
        idx === 0 ? c : { ...c, treaties: [] },
      );
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.hotGoods.length > 0) {
      brief.civ.market = {
        ...brief.civ.market,
        hotGoods: [],
      };
    }
    if (
      JSON.stringify(brief).length > budget &&
      brief.civ.culture.pendingHearing &&
      brief.civ.culture.pendingHearing.length > 26
    ) {
      brief.civ.culture = {
        ...brief.civ.culture,
        pendingHearing: brief.civ.culture.pendingHearing.slice(0, 26).trim(),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.headline.length > 16) {
      brief.civ.market = {
        ...brief.civ.market,
        headline: brief.civ.market.headline.slice(0, 16).trim(),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.society.activeStorylet) {
      brief.civ.society = {
        ...brief.civ.society,
        activeStorylet: {
          category: brief.civ.society.activeStorylet.category,
          options: brief.civ.society.activeStorylet.options.slice(0, 2).map(o => ({
            index: o.index,
            label: o.label.slice(0, 18).trim(),
            tradeoff: '',
          })),
        },
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.economy.quotas.length > 1) {
      brief.civ.economy = {
        ...brief.civ.economy,
        quotas: brief.civ.economy.quotas.slice(0, 1),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.echo_cities.length > 0) {
      brief.civ.echo_cities = brief.civ.echo_cities.map(c => ({
        ...c,
        name: c.name.slice(0, 8),
      }));
    }
    if (JSON.stringify(brief).length > budget && brief.civ.economy.quotas.length > 0) {
      brief.civ.economy = {
        ...brief.civ.economy,
        quotas: [],
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.society.activeStorylet) {
      const { activeStorylet: _droppedStorylet, ...restSociety } = brief.civ.society;
      brief.civ.society = restSociety;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.echo_cities.some(c => c.treaties.length > 0)) {
      brief.civ.echo_cities = brief.civ.echo_cities.map(c => ({
        ...c,
        treaties: [],
      }));
    }
    if (
      JSON.stringify(brief).length > budget &&
      brief.civ.culture.pendingHearing &&
      brief.civ.culture.pendingHearing.length > 16
    ) {
      brief.civ.culture = {
        ...brief.civ.culture,
        pendingHearing: brief.civ.culture.pendingHearing.slice(0, 16).trim(),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.headline.length > 10) {
      brief.civ.market = {
        ...brief.civ.market,
        headline: brief.civ.market.headline.slice(0, 10).trim(),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.echo_cities.some(c => c.name.length > 5)) {
      brief.civ.echo_cities = brief.civ.echo_cities.map(c => ({
        ...c,
        name: c.name.slice(0, 5),
      }));
    }
    if (JSON.stringify(brief).length > budget) {
      const compactCounts = <T extends object>(obj: T): T => {
        const out: Record<string, number> = {};
        for (const [k, v] of Object.entries(obj)) {
          if (typeof v === 'number' && v !== 0) out[k] = v;
        }
        return out as T;
      };
      brief.civ.districts = {
        ...brief.civ.districts,
        productionStations: compactCounts(brief.civ.districts.productionStations),
        socialVenues: compactCounts(brief.civ.districts.socialVenues),
      };
    }
    if (JSON.stringify(brief).length > budget) {
      const { foodBalance: _dupFood, ...restEconomy } = brief.civ.economy;
      brief.civ.economy = restEconomy as CivEconomySnapshot;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.society.topStressed.axisLabel.length > 0) {
      brief.civ.society = {
        ...brief.civ.society,
        topStressed: {
          ...brief.civ.society.topStressed,
          axisLabel: '',
        },
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.tech.nextOptions.length > 2) {
      brief.civ.tech = {
        ...brief.civ.tech,
        nextOptions: brief.civ.tech.nextOptions.slice(0, 2),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.tech.nextOptions.length > 1) {
      brief.civ.tech = {
        ...brief.civ.tech,
        nextOptions: brief.civ.tech.nextOptions.slice(0, 1),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.tech.topBottleneck) {
      brief.civ.tech = {
        ...brief.civ.tech,
        topBottleneck: null,
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.culture.pendingHearing && brief.civ.culture.pendingHearing.length > 10) {
      brief.civ.culture = {
        ...brief.civ.culture,
        pendingHearing: brief.civ.culture.pendingHearing.slice(0, 10).trim(),
      };
    }
    if (JSON.stringify(brief).length > budget) {
      const compactZeroNumbers = <T extends object>(obj: T): T => {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(obj)) {
          if (typeof v === 'number' && v === 0) continue;
          if (v === '') continue;
          out[k] = v;
        }
        return out as T;
      };
      brief.civ.family = compactZeroNumbers(brief.civ.family);
      brief.civ.districts = {
        ...brief.civ.districts,
        thermal: compactZeroNumbers(brief.civ.districts.thermal),
      };
    }
    if (JSON.stringify(brief).length > budget) {
      const { maxStress: _maxStress, axisLabel: _emptyAxis, ...restTopStressed } = brief.civ.society.topStressed;
      const compactSociety: Record<string, unknown> = { topStressed: restTopStressed };
      for (const [k, v] of Object.entries(brief.civ.society)) {
        if (k === 'topStressed') continue;
        if (typeof v === 'number' && v === 0) continue;
        compactSociety[k] = v;
      }
      brief.civ.society = compactSociety as unknown as CivSocietySnapshot;
    }
    if (JSON.stringify(brief).length > budget) {
      const { active: _emptyActive, ...restEdicts } = brief.civ.charter_edicts;
      if (brief.civ.charter_edicts.active.length === 0) {
        brief.civ.charter_edicts = restEdicts as CivCharterEdictsSnapshot;
      }
    }
    if (JSON.stringify(brief).length > budget) {
      const compactDepot: Record<string, number> = {};
      for (const [k, v] of Object.entries(brief.civ.depot)) {
        if (typeof v === 'number' && v !== 0) compactDepot[k] = v;
      }
      brief.civ.depot = compactDepot as unknown as CivDepotSnapshot;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.private_venues === 0) {
      delete (brief.civ as unknown as Record<string, unknown>).private_venues;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.economy.forgedHeirlooms === 0) {
      delete (brief.civ.economy as unknown as Record<string, unknown>).forgedHeirlooms;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.culture.activeTraditions.length === 0) {
      delete (brief.civ.culture as unknown as Record<string, unknown>).activeTraditions;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.relics.installedIds.length === 0) {
      delete (brief.civ.relics as unknown as Record<string, unknown>).installedIds;
    }
    if (
      JSON.stringify(brief).length > budget &&
      !brief.civ.festivals.active &&
      brief.civ.festivals.eligible.length === 0
    ) {
      brief.civ.festivals = { eligible: [] } as unknown as CivFestivalsSnapshot;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.shipHull) {
      const sh = brief.civ.shipHull;
      const compactShip: Record<string, number | boolean> = { ready: sh.ready };
      if (sh.reactor > 0) compactShip.reactor = sh.reactor;
      if (sh.beams > 0) compactShip.beams = sh.beams;
      if (sh.engines > 0) compactShip.engines = sh.engines;
      if (sh.aiCores > 0) compactShip.aiCores = sh.aiCores;
      if (sh.caskets > 0) compactShip.caskets = sh.caskets;
      brief.civ.shipHull = compactShip as unknown as CivShipHullSnapshot;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.readyContracts.length > 0) {
      brief.civ.market = {
        ...brief.civ.market,
        readyContracts: brief.civ.market.readyContracts.map(c => ({
          ...c,
          id: c.id.slice(0, 16),
        })),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.tech.nextOptions.length > 0) {
      brief.civ.tech = {
        ...brief.civ.tech,
        nextOptions: [],
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.headline.length > 0) {
      brief.civ.market = {
        ...brief.civ.market,
        headline: '',
      };
    }
    if (JSON.stringify(brief).length > budget) {
      const compactNulls = <T extends object>(obj: T): T => {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(obj)) {
          if (v === null || v === '') continue;
          if (Array.isArray(v) && v.length === 0) continue;
          out[k] = v;
        }
        return out as T;
      };
      brief.civ.tech = compactNulls(brief.civ.tech);
      brief.civ.culture = compactNulls(brief.civ.culture);
      brief.civ.relics = compactNulls(brief.civ.relics);
    }
    if (JSON.stringify(brief).length > budget && brief.civ.alliedAidFactions && brief.civ.alliedAidFactions.length > 2) {
      brief.civ.alliedAidFactions = brief.civ.alliedAidFactions.slice(0, 2);
    }
    if (JSON.stringify(brief).length > budget && brief.civ.alliedAidFactions && brief.civ.alliedAidFactions.length > 1) {
      brief.civ.alliedAidFactions = brief.civ.alliedAidFactions.slice(0, 1);
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.headline === '' && brief.civ.market.hotGoods.length === 0) {
      const { headline: _h, hotGoods: _hg, ...restMarket } = brief.civ.market;
      brief.civ.market = restMarket as CivMarketSnapshot;
    }
    if (
      JSON.stringify(brief).length > budget &&
      !brief.civ.festivals.active &&
      brief.civ.festivals.eligible.length === 0
    ) {
      delete (brief.civ as unknown as Record<string, unknown>).festivals;
    }
    if (JSON.stringify(brief).length > budget && Object.keys(brief.civ.family).length === 0) {
      delete (brief.civ as unknown as Record<string, unknown>).family;
    }
    if (
      JSON.stringify(brief).length > budget &&
      brief.civ.charter_edicts.available.length === 0 &&
      (!brief.civ.charter_edicts.active || brief.civ.charter_edicts.active.length === 0)
    ) {
      delete (brief.civ as unknown as Record<string, unknown>).charter_edicts;
    }
    if (
      JSON.stringify(brief).length > budget &&
      brief.civ.civStage?.next &&
      brief.civ.civStage.next.length > 18
    ) {
      brief.civ.civStage = {
        ...brief.civ.civStage,
        next: shortenMissionStep(brief.civ.civStage.next, 18),
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.civStage?.next) {
      brief.civ.civStage = { stage: brief.civ.civStage.stage };
    }
    if (
      JSON.stringify(brief).length > budget &&
      !brief.civ.alienGrid &&
      !(brief.civ.cityGrid?.schoolDesks) &&
      brief.civ.cityGrid !== undefined
    ) {
      delete brief.civ.cityGrid;
    }
    if (
      JSON.stringify(brief).length > budget &&
      !brief.civ.alienGrid &&
      !(brief.civ.cityGrid?.schoolDesks) &&
      brief.civ.civStage !== undefined
    ) {
      delete brief.civ.civStage;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.echo_cities.length > 2) {
      brief.civ.echo_cities = brief.civ.echo_cities.slice(0, 2);
    }
    if (JSON.stringify(brief).length > budget && brief.civ.echo_cities.length > 1) {
      brief.civ.echo_cities = brief.civ.echo_cities.slice(0, 1);
    }
    if (JSON.stringify(brief).length > budget && Object.keys(brief.civ.districts.socialVenues).length > 0) {
      brief.civ.districts = {
        ...brief.civ.districts,
        socialVenues: {} as SocialVenueCounts,
      };
    }
    if (JSON.stringify(brief).length > budget && Object.keys(brief.civ.districts.productionStations).length > 0) {
      brief.civ.districts = {
        ...brief.civ.districts,
        productionStations: {} as ProductionStationCounts,
      };
    }
    if (JSON.stringify(brief).length > budget && 'socialVenues' in brief.civ.districts) {
      const { socialVenues: _sv, ...restDist } = brief.civ.districts;
      brief.civ.districts = restDist as CivilizationContext['districts'];
    }
    if (JSON.stringify(brief).length > budget && 'productionStations' in brief.civ.districts) {
      const { productionStations: _ps, ...restDist } = brief.civ.districts;
      brief.civ.districts = restDist as CivilizationContext['districts'];
    }
    if (JSON.stringify(brief).length > budget && Object.keys(brief.civ.depot).length > 0) {
      brief.civ.depot = {} as CivDepotSnapshot;
    }
    if (JSON.stringify(brief).length > budget) {
      const compactZero = <T extends object>(obj: T): T => {
        const out: Record<string, unknown> = {};
        for (const [k, v] of Object.entries(obj)) {
          if (typeof v === 'number' && v === 0) continue;
          out[k] = v;
        }
        return out as T;
      };
      if (brief.civ.frontierTransport) {
        brief.civ.frontierTransport = compactZero(brief.civ.frontierTransport);
      }
      if (brief.civ.norlandCourt) {
        brief.civ.norlandCourt = compactZero(brief.civ.norlandCourt);
      }
      if (brief.civ.regime) {
        brief.civ.regime = compactZero(brief.civ.regime);
      }
      if (brief.civ.petsAndDrive) {
        brief.civ.petsAndDrive = compactZero(brief.civ.petsAndDrive);
      }
    }
    if (JSON.stringify(brief).length > budget && brief.civ.echo_cities.length > 0) {
      brief.civ.echo_cities = [];
    }
    if (JSON.stringify(brief).length > budget && brief.civ.market.readyContracts.length > 0) {
      brief.civ.market = { ...brief.civ.market, readyContracts: [] };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.norlandCourt) {
      delete brief.civ.norlandCourt;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.frontierTransport) {
      delete brief.civ.frontierTransport;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.petsAndDrive) {
      delete brief.civ.petsAndDrive;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.regime) {
      delete brief.civ.regime;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.blackMarketHeat !== undefined) {
      delete brief.civ.blackMarketHeat;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.forbiddenInventions !== undefined) {
      delete brief.civ.forbiddenInventions;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.activeNemesis !== undefined) {
      delete brief.civ.activeNemesis;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.aiSchismStage !== undefined) {
      delete brief.civ.aiSchismStage;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.powerArmors !== undefined) {
      delete brief.civ.powerArmors;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.shieldBelts !== undefined) {
      delete brief.civ.shieldBelts;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.fedMembers !== undefined) {
      delete brief.civ.fedMembers;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.fedCrisis !== undefined) {
      delete brief.civ.fedCrisis;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.orbitalShip !== undefined) {
      delete brief.civ.orbitalShip;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.podsReady !== undefined) {
      delete brief.civ.podsReady;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.monolithLv !== undefined) {
      delete brief.civ.monolithLv;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.gravshipReady !== undefined) {
      delete brief.civ.gravshipReady;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.anomRisk !== undefined) {
      delete brief.civ.anomRisk;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.soleBooks !== undefined) {
      delete brief.civ.soleBooks;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.helperMechs !== undefined) {
      delete brief.civ.helperMechs;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.stewardsDue !== undefined) {
      delete brief.civ.stewardsDue;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.schemers !== undefined) {
      delete brief.civ.schemers;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.blindSpots !== undefined) {
      delete brief.civ.blindSpots;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.siegeMortars !== undefined) {
      delete brief.civ.siegeMortars;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.siegeType !== undefined) {
      delete brief.civ.siegeType;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.schoolKids !== undefined) {
      delete brief.civ.schoolKids;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.marriages !== undefined) {
      delete brief.civ.marriages;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.innovReady !== undefined) {
      delete brief.civ.innovReady;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.innovActive !== undefined) {
      delete brief.civ.innovActive;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.civStage?.next) {
      brief.civ.civStage = { stage: brief.civ.civStage.stage };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.cityGrid !== undefined) {
      delete brief.civ.cityGrid;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.civStage !== undefined) {
      delete brief.civ.civStage;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.alienGrid !== undefined) {
      delete brief.civ.alienGrid;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.expansion !== undefined) {
      delete brief.civ.expansion;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.festival !== undefined) {
      delete brief.civ.festival;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.geopolitics !== undefined) {
      delete brief.civ.geopolitics;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.medMood !== undefined) {
      delete brief.civ.medMood;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.agriCaravan !== undefined) {
      delete brief.civ.agriCaravan;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.mechRoyalty !== undefined) {
      delete brief.civ.mechRoyalty;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.biotechIdeo !== undefined) {
      delete brief.civ.biotechIdeo;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.synMinds !== undefined) {
      delete brief.civ.synMinds;
    }
    if (JSON.stringify(brief).length > budget && brief.civ.multiEraArch !== undefined) {
      brief.civ.multiEraArch = {
        tier: brief.civ.multiEraArch.tier,
        wings: brief.civ.multiEraArch.wings,
        next: brief.civ.multiEraArch.next,
      };
    }
    if (JSON.stringify(brief).length > budget && brief.civ.multiEraArch !== undefined) {
      delete brief.civ.multiEraArch;
    }
  }

  return brief;
}

function sanitizeCivContextForPrompt(civ: CivilizationContext, secretToBlock?: string): CivilizationContext {
  const extraSecrets = secretToBlock ? [secretToBlock] : undefined;
  const ps = civ.districts.productionStations;
  const sv = civ.districts.socialVenues;
  const th = civ.districts.thermal;
  const ts = civ.society.topStressed;
  const rawStorylet = civ.society.activeStorylet;
  const safeStorylet =
    rawStorylet && Array.isArray(rawStorylet.options) && rawStorylet.options.length > 0
      ? {
          category: sanitizeCouncilText(rawStorylet.category || 'event', 20, extraSecrets) || 'event',
          options: rawStorylet.options.slice(0, 4).map((o, idx) => ({
            index: bounded(o.index ?? idx, 9, 0),
            label: sanitizeCouncilText(o.label || `Option ${idx + 1}`, 48, extraSecrets) || `Option ${idx + 1}`,
            tradeoff: sanitizeCouncilText(o.tradeoff || '', 36, extraSecrets),
          })),
        }
      : undefined;
  const rawEdicts = civ.charter_edicts;
  const activeEdicts = (rawEdicts?.active ?? [])
    .filter((id): id is ColonyEdictId => (VALID_COLONY_EDICT_IDS as readonly string[]).includes(id))
    .slice(0, MAX_ACTIVE_COLONY_EDICTS);
  const activeEdictSet = new Set<ColonyEdictId>(activeEdicts);
  const availableEdicts = (rawEdicts?.available ?? COLONY_EDICT_IDS.filter(id => !activeEdictSet.has(id)))
    .filter((id): id is ColonyEdictId => (VALID_COLONY_EDICT_IDS as readonly string[]).includes(id) && !activeEdictSet.has(id))
    .slice(0, COLONY_EDICT_IDS.length);
  const rawFest = civ.festivals;
  const activeFest =
    rawFest?.active && (VALID_FESTIVAL_KINDS as readonly string[]).includes(rawFest.active)
      ? rawFest.active
      : undefined;
  const eligibleFests = (rawFest?.eligible ?? [])
    .filter((k): k is ColonyFestivalKind => (VALID_FESTIVAL_KINDS as readonly string[]).includes(k))
    .slice(0, VALID_FESTIVAL_KINDS.length);
  const safeEchoCities: CivEchoCitySnapshot[] = [];
  for (const c of Array.isArray(civ.echo_cities) ? civ.echo_cities : []) {
    if (safeEchoCities.length >= 3) break;
    if (!c || typeof c !== 'object') continue;
    const safeId = sanitizeCouncilText(c.id || '', 64, extraSecrets);
    if (!safeId || !ECHO_CITY_ID_RE.test(safeId) || safeId.includes('..')) continue;
    const safeName = sanitizeCouncilText(c.name || 'Echo City', 20, extraSecrets) || 'Echo City';
    const stance: EchoCityStance = (VALID_ECHO_CITY_STANCES as readonly string[]).includes(c.stance)
      ? c.stance
      : 'estranged';
    const treaties = (Array.isArray(c.treaties) ? c.treaties : [])
      .filter((t): t is EchoCityTreatyId => (VALID_ECHO_CITY_TREATIES as readonly string[]).includes(t))
      .slice(0, 2);
    safeEchoCities.push({
      id: safeId,
      name: safeName,
      pop: bounded(c.pop, 999, 0),
      stance,
      meals: bounded(c.meals, 9999, 0),
      steel: bounded(c.steel, 9999, 0),
      treaties,
    });
  }
  const rawFamily = civ.family;
  const safeFamily: CivFamilySnapshot = {
    gen2: bounded(rawFamily?.gen2 ?? 0, 99, 0),
    couples: bounded(rawFamily?.couples ?? 0, 99, 0),
    heirlooms: bounded(rawFamily?.heirlooms ?? 0, 99, 0),
  };
  const rawRaider = civ.raider_intel;
  const safeRaiderTactic =
    rawRaider?.lastTactic && (VALID_RAIDER_TACTICS as readonly string[]).includes(rawRaider.lastTactic)
      ? rawRaider.lastTactic
      : undefined;
  const safeRaiderFlank =
    rawRaider?.weakFlank && (VALID_CARDINAL_FLANKS as readonly string[]).includes(rawRaider.weakFlank)
      ? rawRaider.weakFlank
      : undefined;
  const safeRaiderIntel: CivRaiderIntelSnapshot | undefined =
    safeRaiderTactic || safeRaiderFlank
      ? {
          ...(safeRaiderTactic ? { lastTactic: safeRaiderTactic } : {}),
          ...(safeRaiderFlank ? { weakFlank: safeRaiderFlank } : {}),
        }
      : undefined;

  const rawMarket = civ.market;
  const safeMarketHeadline =
    sanitizeCouncilText(rawMarket?.headline || 'Frontier Market Steady', 56, extraSecrets) || 'Frontier Market Steady';
  const safeHotGoods: string[] = [];
  for (const item of Array.isArray(rawMarket?.hotGoods) ? rawMarket.hotGoods : []) {
    if (safeHotGoods.length >= 3) break;
    if (!isSafeCouncilString(item, 2, 24, secretToBlock)) continue;
    const cleanGood = sanitizeCouncilText(item, 24, extraSecrets);
    if (cleanGood) safeHotGoods.push(cleanGood);
  }
  const safeReadyContracts: CivMarketReadyContract[] = [];
  for (const c of Array.isArray(rawMarket?.readyContracts) ? rawMarket.readyContracts : []) {
    if (safeReadyContracts.length >= 2) break;
    if (!c || typeof c !== 'object') continue;
    const trimmedId = typeof c.id === 'string' ? c.id.trim() : '';
    if (
      !isSafeCouncilString(c.id, 1, 64, secretToBlock) ||
      !CONTRACT_ID_RE.test(trimmedId) ||
      trimmedId.includes('..')
    ) {
      continue;
    }
    if (typeof c.item !== 'string' || !(VALID_ARTISAN_ITEM_KEYS as readonly string[]).includes(c.item)) continue;
    safeReadyContracts.push({
      id: trimmedId,
      item: c.item as ArtisanContractItemKey,
      qty: bounded(c.qty, 999, 1),
      silver: bounded(c.silver, 9999, 1),
      trust: bounded(c.trust, 50, 0),
    });
  }
  const safeMarket: CivMarketSnapshot = {
    headline: safeMarketHeadline,
    hotGoods: safeHotGoods,
    readyContracts: safeReadyContracts,
  };

  const rawCulture = civ.culture;
  const safeActiveTraditions = (Array.isArray(rawCulture?.activeTraditions) ? rawCulture.activeTraditions : [])
    .filter((id): id is ColonyTraditionId => (VALID_COLONY_TRADITION_IDS as readonly string[]).includes(id))
    .slice(0, MAX_COLONY_TRADITIONS);
  const safeUnlockableTradition: ColonyTraditionId | null =
    typeof rawCulture?.unlockableTradition === 'string' &&
    (VALID_COLONY_TRADITION_IDS as readonly string[]).includes(rawCulture.unlockableTradition)
      ? (rawCulture.unlockableTradition as ColonyTraditionId)
      : null;
  const safePendingHearing: string | null =
    typeof rawCulture?.pendingHearing === 'string' && rawCulture.pendingHearing.trim().length > 0
      ? sanitizeCouncilText(rawCulture.pendingHearing, 42, extraSecrets) || null
      : null;
  const safeCulture: CivCultureSnapshot = {
    activeTraditions: safeActiveTraditions,
    unlockableTradition: safeUnlockableTradition,
    pendingHearing: safePendingHearing,
    hearingReady: Boolean(rawCulture?.hearingReady),
  };

  const rawRelics = civ.relics;
  const safeInstalledRelics = (Array.isArray(rawRelics?.installedIds) ? rawRelics.installedIds : [])
    .filter((id): id is FrontierRelicId => (VALID_FRONTIER_RELIC_IDS as readonly string[]).includes(id))
    .slice(0, FRONTIER_RELIC_IDS.length);
  const safeReadyRelic: FrontierRelicId | null =
    typeof rawRelics?.readyToInstall === 'string' &&
    (VALID_FRONTIER_RELIC_IDS as readonly string[]).includes(rawRelics.readyToInstall)
      ? (rawRelics.readyToInstall as FrontierRelicId)
      : null;
  const safeRelics: CivRelicsSnapshot = {
    discoveredCount: bounded(rawRelics?.discoveredCount ?? 0, FRONTIER_RELIC_IDS.length, 0),
    installedIds: safeInstalledRelics,
    readyToInstall: safeReadyRelic,
  };

  const rawTech = civ.tech;
  const safeActiveTech: TechId | null =
    typeof rawTech?.active === 'string' &&
    (VALID_TECH_IDS as readonly string[]).includes(rawTech.active)
      ? (rawTech.active as TechId)
      : null;
  const safeNextOptions = (Array.isArray(rawTech?.nextOptions) ? rawTech.nextOptions : [])
    .filter((id): id is TechId => (VALID_TECH_IDS as readonly string[]).includes(id))
    .slice(0, 3);
  const safeTopBottleneck: string | null =
    typeof rawTech?.topBottleneck === 'string' && rawTech.topBottleneck.trim().length > 0
      ? sanitizeCouncilText(rawTech.topBottleneck, 24, extraSecrets) || null
      : null;
  const safeTech: CivTechSnapshot = {
    active: safeActiveTech,
    unlockedCount: bounded(rawTech?.unlockedCount ?? 0, TECH_TREE.length, 0),
    nextOptions: safeNextOptions,
    topBottleneck: safeTopBottleneck,
  };

  const rawDepot = civ.depot;
  const safeDepot: CivDepotSnapshot = {
    coats: bounded(rawDepot?.coats ?? 0, 999, 0),
    weapons: bounded(rawDepot?.weapons ?? 0, 999, 0),
    growTiles: bounded(rawDepot?.growTiles ?? 0, 999, 0),
    stoves: bounded(rawDepot?.stoves ?? 0, 99, 0),
    armorAvgPct: bounded(rawDepot?.armorAvgPct ?? 0, 100, 0),
    helmetsCount: bounded(rawDepot?.helmetsCount ?? 0, 999, 0),
  };

  const rawShipHull = civ.shipHull;
  const safeShipHull: CivShipHullSnapshot | undefined = rawShipHull
    ? {
        reactor: bounded(rawShipHull.reactor ?? 0, 9, 0),
        beams: bounded(rawShipHull.beams ?? 0, 99, 0),
        engines: bounded(rawShipHull.engines ?? 0, 99, 0),
        aiCores: bounded(rawShipHull.aiCores ?? 0, 9, 0),
        caskets: bounded(rawShipHull.caskets ?? 0, 99, 0),
        ready: Boolean(rawShipHull.ready),
      }
    : undefined;

  const safeTatteredGear =
    typeof civ.tatteredGear === 'number' && Number.isFinite(civ.tatteredGear)
      ? bounded(civ.tatteredGear, 99, 0)
      : 0;

  const safeComponents =
    typeof civ.components === 'number' && Number.isFinite(civ.components)
      ? bounded(civ.components, 999, 0)
      : undefined;
  const safeChemfuel =
    typeof civ.chemfuel === 'number' && Number.isFinite(civ.chemfuel)
      ? bounded(civ.chemfuel, 999, 0)
      : 0;
  const safeBrokenMachines =
    typeof civ.brokenMachines === 'number' && Number.isFinite(civ.brokenMachines)
      ? bounded(civ.brokenMachines, 99, 0)
      : 0;
  const safeDeepDrills =
    typeof civ.deepDrills === 'number' && Number.isFinite(civ.deepDrills)
      ? bounded(civ.deepDrills, 99, 0)
      : 0;
  const safeSculptures =
    typeof civ.sculptures === 'number' && Number.isFinite(civ.sculptures)
      ? bounded(civ.sculptures, 99, 0)
      : 0;
  const safePowerNetW =
    typeof civ.powerNetW === 'number' && Number.isFinite(civ.powerNetW)
      ? bounded(Math.round(civ.powerNetW), 99999, -99999)
      : undefined;
  const safeGeneratorsDry =
    typeof civ.generatorsDry === 'number' && Number.isFinite(civ.generatorsDry)
      ? bounded(civ.generatorsDry, 99, 0)
      : 0;
  const safeGeysersUntapped =
    typeof civ.geysersUntapped === 'number' && Number.isFinite(civ.geysersUntapped)
      ? bounded(civ.geysersUntapped, 9, 0)
      : 0;

  const rawTransport = civ.frontierTransport;
  const safeFrontierTransport: CivFrontierTransportSnapshot | undefined = rawTransport
    ? {
        tamedHorses: bounded(rawTransport.tamedHorses ?? 0, 99, 0),
        wildHorses: bounded(rawTransport.wildHorses ?? 0, 99, 0),
        vehicles: bounded(rawTransport.vehicles ?? 0, 99, 0),
        inTransit: bounded(rawTransport.inTransit ?? 0, 99, 0),
      }
    : undefined;

  const rawCourt = civ.norlandCourt;
  const safeNorlandCourt: CivNorlandCourtSnapshot | undefined = rawCourt
    ? {
        books: bounded(rawCourt.books ?? 0, 99, 0),
        activeExp: bounded(rawCourt.activeExp ?? 0, 9, 0),
        doneExp: bounded(rawCourt.doneExp ?? 0, 99, 0),
        schemers: bounded(rawCourt.schemers ?? 0, 99, 0),
      }
    : undefined;

  const rawRegime = civ.regime;
  const safeRegime: CivRegimeSnapshot | undefined =
    rawRegime &&
    typeof rawRegime.type === 'string' &&
    (GOVERNMENT_REGIME_IDS as readonly string[]).includes(rawRegime.type)
      ? {
          type: rawRegime.type as GovernmentRegimeId,
          legitimacy: bounded(rawRegime.legitimacy ?? 72, 100, 0),
          drift: bounded(rawRegime.drift ?? 0, 100, 0),
          civilWarStage: bounded(rawRegime.civilWarStage ?? 0, 3, 0),
        }
      : undefined;

  const rawPetsDrive = civ.petsAndDrive;
  const safeTopInit =
    rawPetsDrive?.topInitiative &&
    (VALID_PROACTIVE_INITIATIVE_KINDS as readonly string[]).includes(rawPetsDrive.topInitiative) &&
    (rawPetsDrive.topInitiative as string) !== 'auto'
      ? (rawPetsDrive.topInitiative as ProactiveInitiativeKind)
      : undefined;
  const safePetsAndDrive: CivPetsAndDriveSnapshot | undefined = rawPetsDrive
    ? {
        pets: bounded(rawPetsDrive.pets ?? 0, 99, 0),
        daughters: bounded(rawPetsDrive.daughters ?? 0, 9, 0),
        dispatches: bounded(rawPetsDrive.dispatches ?? 0, 9, 0),
        ...(safeTopInit ? { topInitiative: safeTopInit } : {}),
      }
    : undefined;

  const safeAiSchismStage: AiSchismStage | undefined =
    typeof civ.aiSchismStage === 'string' &&
    civ.aiSchismStage !== 'dormant' &&
    (VALID_AI_SCHISM_STAGES as readonly string[]).includes(civ.aiSchismStage)
      ? (civ.aiSchismStage as AiSchismStage)
      : undefined;
  const safeForbiddenInventions =
    typeof civ.forbiddenInventions === 'number' && Number.isFinite(civ.forbiddenInventions)
      ? bounded(civ.forbiddenInventions, 6, 0)
      : 0;
  const safeActiveNemesis =
    typeof civ.activeNemesis === 'number' && Number.isFinite(civ.activeNemesis)
      ? bounded(civ.activeNemesis, 6, 0)
      : 0;
  const safeBlackMarketHeat =
    typeof civ.blackMarketHeat === 'number' && Number.isFinite(civ.blackMarketHeat)
      ? bounded(civ.blackMarketHeat, 60, 0)
      : 0;
  const safePowerArmors =
    typeof civ.powerArmors === 'number' && Number.isFinite(civ.powerArmors)
      ? bounded(civ.powerArmors, 99, 0)
      : 0;
  const safeShieldBelts =
    typeof civ.shieldBelts === 'number' && Number.isFinite(civ.shieldBelts)
      ? bounded(civ.shieldBelts, 99, 0)
      : 0;
  const safeFedMembers =
    typeof civ.fedMembers === 'number' && Number.isFinite(civ.fedMembers)
      ? bounded(civ.fedMembers, 20, 0)
      : 0;
  const safeFedCrisis =
    typeof civ.fedCrisis === 'number' && Number.isFinite(civ.fedCrisis)
      ? bounded(civ.fedCrisis, 9, 0)
      : 0;
  const safeOrbitalShip: OrbitalShipArchetype | undefined =
    typeof civ.orbitalShip === 'string' &&
    (ORBITAL_SHIP_ARCHETYPES as readonly string[]).includes(civ.orbitalShip)
      ? (civ.orbitalShip as OrbitalShipArchetype)
      : undefined;
  const safePodsReady =
    typeof civ.podsReady === 'number' && Number.isFinite(civ.podsReady)
      ? bounded(civ.podsReady, 99, 0)
      : 0;
  const safeMonolithLv: 1 | 2 | 3 | undefined =
    typeof civ.monolithLv === 'number' &&
    Number.isInteger(civ.monolithLv) &&
    civ.monolithLv >= 1 &&
    civ.monolithLv <= 3
      ? (civ.monolithLv as 1 | 2 | 3)
      : undefined;
  const safeGravshipReady = civ.gravshipReady === true;
  const safeAnomRisk =
    typeof civ.anomRisk === 'number' && Number.isFinite(civ.anomRisk)
      ? bounded(civ.anomRisk, 95, 0)
      : 0;
  const safeStewardsDue =
    typeof civ.stewardsDue === 'number' && Number.isFinite(civ.stewardsDue)
      ? bounded(civ.stewardsDue, 99, 0)
      : 0;
  const safeSchemers =
    typeof civ.schemers === 'number' && Number.isFinite(civ.schemers)
      ? bounded(civ.schemers, 99, 0)
      : 0;
  const safeSoleBooks =
    typeof civ.soleBooks === 'number' && Number.isFinite(civ.soleBooks)
      ? bounded(civ.soleBooks, 99, 0)
      : 0;
  const safeHelperMechs =
    typeof civ.helperMechs === 'number' && Number.isFinite(civ.helperMechs)
      ? bounded(civ.helperMechs, 99, 0)
      : 0;
  const safeSiegeType = isValidStrategicRaidArchetype(civ.siegeType)
    ? civ.siegeType
    : undefined;
  const safeSiegeMortars =
    typeof civ.siegeMortars === 'number' && Number.isFinite(civ.siegeMortars)
      ? bounded(civ.siegeMortars, 99, 0)
      : 0;
  const safeBlindSpots =
    typeof civ.blindSpots === 'number' && Number.isFinite(civ.blindSpots)
      ? bounded(civ.blindSpots, 99, 0)
      : 0;
  const safeInnovActive = isValidInnovationSlug(civ.innovActive, secretToBlock)
    ? civ.innovActive.trim()
    : undefined;
  const safeInnovReady =
    typeof civ.innovReady === 'number' && Number.isFinite(civ.innovReady)
      ? bounded(civ.innovReady, 9, 0)
      : 0;
  const safeMarriages =
    typeof civ.marriages === 'number' && Number.isFinite(civ.marriages)
      ? bounded(civ.marriages, 99, 0)
      : 0;
  const safeSchoolKids =
    typeof civ.schoolKids === 'number' && Number.isFinite(civ.schoolKids)
      ? bounded(civ.schoolKids, 99, 0)
      : 0;

  const rawCivStage = civ.civStage;
  let safeCivStage: CivStageSnapshot | undefined;
  if (
    rawCivStage &&
    typeof rawCivStage === 'object' &&
    typeof rawCivStage.stage === 'number' &&
    Number.isFinite(rawCivStage.stage)
  ) {
    const clampedStage = bounded(rawCivStage.stage, 7, 1) as CivilizationStageNumber;
    const rawNext = rawCivStage.next;
    const safeNext =
      typeof rawNext === 'string' && isSafeCouncilString(rawNext, 1, 64, secretToBlock)
        ? sanitizeCouncilText(rawNext, 32, extraSecrets)
        : '';
    safeCivStage = {
      stage: clampedStage,
      ...(safeNext ? { next: safeNext } : {}),
    };
  }

  const rawCityGrid = civ.cityGrid;
  let safeCityGrid: CivCityGridSnapshot | undefined;
  if (rawCityGrid && typeof rawCityGrid === 'object') {
    const safeScore =
      typeof rawCityGrid.score === 'number' && Number.isFinite(rawCityGrid.score)
        ? bounded(rawCityGrid.score, 100, 0)
        : 0;
    const safeDesks =
      typeof rawCityGrid.schoolDesks === 'number' && Number.isFinite(rawCityGrid.schoolDesks)
        ? bounded(rawCityGrid.schoolDesks, 99, 0)
        : 0;
    if (safeScore > 0 || safeDesks > 0) {
      safeCityGrid = { score: safeScore, schoolDesks: safeDesks };
    }
  }

  const rawAlienGrid = civ.alienGrid;
  let safeAlienGrid: CivAlienGridSnapshot | undefined;
  if (rawAlienGrid && typeof rawAlienGrid === 'object') {
    const safeOps =
      typeof rawAlienGrid.operational === 'number' && Number.isFinite(rawAlienGrid.operational)
        ? bounded(rawAlienGrid.operational, 99, 0)
        : 0;
    const safeZpW =
      typeof rawAlienGrid.zeroPointW === 'number' && Number.isFinite(rawAlienGrid.zeroPointW)
        ? bounded(rawAlienGrid.zeroPointW, 50000, 0)
        : 0;
    if (safeOps > 0 || safeZpW > 0) {
      safeAlienGrid = { operational: safeOps, zeroPointW: safeZpW };
    }
  }

  const rawExpansion = civ.expansion;
  let safeExpansion: CivExpansionSnapshot | undefined;
  if (rawExpansion && typeof rawExpansion === 'object') {
    const safeDaughters =
      typeof rawExpansion.daughters === 'number' && Number.isFinite(rawExpansion.daughters)
        ? bounded(rawExpansion.daughters, MAX_ACTIVE_DAUGHTER_COLONIES, 0)
        : 0;
    const safeRaided =
      typeof rawExpansion.raided === 'number' && Number.isFinite(rawExpansion.raided)
        ? bounded(rawExpansion.raided, MAX_ACTIVE_DAUGHTER_COLONIES, 0)
        : 0;
    const safeWorlds =
      typeof rawExpansion.worlds === 'number' && Number.isFinite(rawExpansion.worlds)
        ? bounded(rawExpansion.worlds, 99, 0)
        : 0;
    const safeOffworldReady = rawExpansion.offworldReady === true;
    if (safeDaughters > 0 || safeRaided > 0 || safeWorlds > 0 || safeOffworldReady) {
      safeExpansion = {
        daughters: safeDaughters,
        raided: safeRaided,
        worlds: safeWorlds,
        offworldReady: safeOffworldReady,
      };
    }
  }

  const rawGeopolitics = civ.geopolitics;
  let safeGeopolitics: CivGeopoliticsSnapshot | undefined;
  if (rawGeopolitics && typeof rawGeopolitics === 'object') {
    const safeUltimatums =
      typeof rawGeopolitics.ultimatums === 'number' && Number.isFinite(rawGeopolitics.ultimatums)
        ? bounded(rawGeopolitics.ultimatums, MAX_ACTIVE_ULTIMATUMS, 0)
        : 0;
    const safeMissionaries =
      typeof rawGeopolitics.missionaries === 'number' && Number.isFinite(rawGeopolitics.missionaries)
        ? bounded(rawGeopolitics.missionaries, MAX_ACTIVE_MISSIONARIES, 0)
        : 0;
    const safeCoalitionThreat =
      typeof rawGeopolitics.coalitionThreat === 'number' &&
      Number.isFinite(rawGeopolitics.coalitionThreat)
        ? bounded(rawGeopolitics.coalitionThreat, 100, 0)
        : 0;
    const safePacts =
      typeof rawGeopolitics.pacts === 'number' && Number.isFinite(rawGeopolitics.pacts)
        ? bounded(rawGeopolitics.pacts, RIVAL_EMPIRE_IDS.length, 0)
        : 0;
    if (
      safeUltimatums > 0 ||
      safeMissionaries > 0 ||
      safeCoalitionThreat > 0 ||
      safePacts > 0
    ) {
      safeGeopolitics = {
        ultimatums: safeUltimatums,
        missionaries: safeMissionaries,
        coalitionThreat: safeCoalitionThreat,
        pacts: safePacts,
      };
    }
  }

  const rawTownFestival = civ.festival;
  let safeTownFestival: CivTownFestivalSnapshot | undefined;
  if (rawTownFestival && typeof rawTownFestival === 'object') {
    const safeActive = rawTownFestival.active === true;
    const safeMoodAura =
      typeof rawTownFestival.moodAura === 'number' && Number.isFinite(rawTownFestival.moodAura)
        ? bounded(rawTownFestival.moodAura, MAX_FESTIVAL_MORALE_BOOST, 0)
        : 0;
    const safeMemoirs =
      typeof rawTownFestival.memoirs === 'number' && Number.isFinite(rawTownFestival.memoirs)
        ? bounded(rawTownFestival.memoirs, MAX_LIVING_MEMOIRS + MAX_MEMORIAL_EPITAPHS, 0)
        : 0;
    if (safeActive || safeMoodAura > 0 || safeMemoirs > 0) {
      safeTownFestival = {
        active: safeActive,
        moodAura: safeMoodAura,
        memoirs: safeMemoirs,
      };
    }
  }

  const rawMedMood = civ.medMood;
  let safeMedMood: CivMedMoodSnapshot | undefined;
  if (rawMedMood && typeof rawMedMood === 'object') {
    const safeDiseases =
      typeof rawMedMood.diseases === 'number' && Number.isFinite(rawMedMood.diseases)
        ? bounded(rawMedMood.diseases, MAX_ACTIVE_DISEASE_CASES, 0)
        : 0;
    const safeWorstGap =
      typeof rawMedMood.worstGap === 'number' && Number.isFinite(rawMedMood.worstGap)
        ? bounded(rawMedMood.worstGap, 100, -100)
        : 0;
    const safeBreaks =
      typeof rawMedMood.breaks === 'number' && Number.isFinite(rawMedMood.breaks)
        ? bounded(rawMedMood.breaks, 16, 0)
        : 0;
    const safeInspirations =
      typeof rawMedMood.inspirations === 'number' && Number.isFinite(rawMedMood.inspirations)
        ? bounded(rawMedMood.inspirations, 16, 0)
        : 0;
    const safeAvgRoom =
      typeof rawMedMood.avgRoom === 'number' && Number.isFinite(rawMedMood.avgRoom)
        ? bounded(rawMedMood.avgRoom, 100, 0)
        : 0;
    if (
      safeDiseases > 0 ||
      safeWorstGap !== 0 ||
      safeBreaks > 0 ||
      safeInspirations > 0 ||
      safeAvgRoom > 0
    ) {
      safeMedMood = {
        diseases: safeDiseases,
        worstGap: safeWorstGap,
        breaks: safeBreaks,
        inspirations: safeInspirations,
        avgRoom: safeAvgRoom,
      };
    }
  }

  const rawAgriCaravan = civ.agriCaravan;
  let safeAgriCaravan: CivAgriCaravanSnapshot | undefined;
  if (rawAgriCaravan && typeof rawAgriCaravan === 'object') {
    const safeBlighted =
      typeof rawAgriCaravan.blighted === 'number' && Number.isFinite(rawAgriCaravan.blighted)
        ? bounded(rawAgriCaravan.blighted, MAX_CROP_PLOTS, 0)
        : 0;
    const safeHazard: ClimateHazardId | null = isValidClimateHazardId(rawAgriCaravan.hazard)
      ? rawAgriCaravan.hazard
      : null;
    const safeTamed =
      typeof rawAgriCaravan.tamed === 'number' && Number.isFinite(rawAgriCaravan.tamed)
        ? bounded(rawAgriCaravan.tamed, MAX_COLONY_ANIMALS, 0)
        : 0;
    const safeBonded =
      typeof rawAgriCaravan.bonded === 'number' && Number.isFinite(rawAgriCaravan.bonded)
        ? bounded(rawAgriCaravan.bonded, MAX_COLONY_ANIMALS, 0)
        : 0;
    const safeCaravans =
      typeof rawAgriCaravan.caravans === 'number' && Number.isFinite(rawAgriCaravan.caravans)
        ? bounded(rawAgriCaravan.caravans, MAX_ACTIVE_CARAVANS, 0)
        : 0;
    const safeQuests =
      typeof rawAgriCaravan.quests === 'number' && Number.isFinite(rawAgriCaravan.quests)
        ? bounded(rawAgriCaravan.quests, MAX_WORLD_QUESTS, 0)
        : 0;
    if (
      safeBlighted > 0 ||
      safeHazard !== null ||
      safeTamed > 0 ||
      safeBonded > 0 ||
      safeCaravans > 0 ||
      safeQuests > 0
    ) {
      safeAgriCaravan = {
        blighted: safeBlighted,
        hazard: safeHazard,
        tamed: safeTamed,
        bonded: safeBonded,
        caravans: safeCaravans,
        quests: safeQuests,
      };
    }
  }

  const rawMechRoyalty = civ.mechRoyalty;
  let safeMechRoyalty: CivMechRoyaltySnapshot | undefined;
  if (rawMechRoyalty && typeof rawMechRoyalty === 'object') {
    const safeClusters =
      typeof rawMechRoyalty.clusters === 'number' && Number.isFinite(rawMechRoyalty.clusters)
        ? bounded(rawMechRoyalty.clusters, MAX_MECH_CLUSTERS, 0)
        : 0;
    const safeShields =
      typeof rawMechRoyalty.shields === 'number' && Number.isFinite(rawMechRoyalty.shields)
        ? bounded(rawMechRoyalty.shields, MAX_MECH_CLUSTERS * MAX_BUILDINGS_PER_CLUSTER, 0)
        : 0;
    const safeMortars =
      typeof rawMechRoyalty.mortars === 'number' && Number.isFinite(rawMechRoyalty.mortars)
        ? bounded(rawMechRoyalty.mortars, MAX_MECH_CLUSTERS * MAX_BUILDINGS_PER_CLUSTER, 0)
        : 0;
    const safeMechs =
      typeof rawMechRoyalty.mechs === 'number' && Number.isFinite(rawMechRoyalty.mechs)
        ? bounded(rawMechRoyalty.mechs, MAX_MECH_CLUSTERS * MAX_UNITS_PER_CLUSTER, 0)
        : 0;
    const safeWreckage =
      typeof rawMechRoyalty.wreckage === 'number' && Number.isFinite(rawMechRoyalty.wreckage)
        ? bounded(rawMechRoyalty.wreckage, MAX_MECH_WRECKAGES, 0)
        : 0;
    const safeNobles =
      typeof rawMechRoyalty.nobles === 'number' && Number.isFinite(rawMechRoyalty.nobles)
        ? bounded(rawMechRoyalty.nobles, MAX_ROYALTY_COLONISTS, 0)
        : 0;
    const safeReadyBestow =
      typeof rawMechRoyalty.readyBestow === 'number' && Number.isFinite(rawMechRoyalty.readyBestow)
        ? bounded(rawMechRoyalty.readyBestow, MAX_ROYALTY_COLONISTS, 0)
        : 0;
    const safeAvgFocus =
      typeof rawMechRoyalty.avgFocus === 'number' && Number.isFinite(rawMechRoyalty.avgFocus)
        ? bounded(rawMechRoyalty.avgFocus, 100, 0)
        : 0;
    if (
      safeClusters > 0 ||
      safeShields > 0 ||
      safeMortars > 0 ||
      safeMechs > 0 ||
      safeWreckage > 0 ||
      safeNobles > 0 ||
      safeReadyBestow > 0 ||
      safeAvgFocus > 0
    ) {
      safeMechRoyalty = {
        clusters: safeClusters,
        shields: safeShields,
        mortars: safeMortars,
        mechs: safeMechs,
        wreckage: safeWreckage,
        nobles: safeNobles,
        readyBestow: safeReadyBestow,
        avgFocus: safeAvgFocus,
      };
    }
  }

  const rawBiotechIdeo = civ.biotechIdeo;
  let safeBiotechIdeo: CivBiotechIdeoSnapshot | undefined;
  if (rawBiotechIdeo && typeof rawBiotechIdeo === 'object') {
    const safeMechs =
      typeof rawBiotechIdeo.mechs === 'number' && Number.isFinite(rawBiotechIdeo.mechs)
        ? bounded(rawBiotechIdeo.mechs, MAX_COMBAT_MECHS, 0)
        : 0;
    const safeFreeBw =
      typeof rawBiotechIdeo.freeBw === 'number' && Number.isFinite(rawBiotechIdeo.freeBw)
        ? bounded(rawBiotechIdeo.freeBw, 99, 0)
        : 0;
    const safeUnfrozenWaste =
      typeof rawBiotechIdeo.unfrozenWaste === 'number' && Number.isFinite(rawBiotechIdeo.unfrozenWaste)
        ? bounded(rawBiotechIdeo.unfrozenWaste, 999, 0)
        : 0;
    const safePollution =
      typeof rawBiotechIdeo.pollution === 'number' && Number.isFinite(rawBiotechIdeo.pollution)
        ? bounded(rawBiotechIdeo.pollution, 100, 0)
        : 0;
    const safeGenes =
      typeof rawBiotechIdeo.genes === 'number' && Number.isFinite(rawBiotechIdeo.genes)
        ? bounded(rawBiotechIdeo.genes, 99, 0)
        : 0;
    const safeDissenters =
      typeof rawBiotechIdeo.dissenters === 'number' && Number.isFinite(rawBiotechIdeo.dissenters)
        ? bounded(rawBiotechIdeo.dissenters, MAX_TRACKED_COLONISTS, 0)
        : 0;
    const safeRitualsReady =
      typeof rawBiotechIdeo.ritualsReady === 'number' && Number.isFinite(rawBiotechIdeo.ritualsReady)
        ? bounded(rawBiotechIdeo.ritualsReady, 5, 0)
        : 0;
    const safeRelics =
      typeof rawBiotechIdeo.relics === 'number' && Number.isFinite(rawBiotechIdeo.relics)
        ? bounded(rawBiotechIdeo.relics, 3, 0)
        : 0;
    if (
      safeMechs > 0 ||
      safeFreeBw > 0 ||
      safeUnfrozenWaste > 0 ||
      safePollution > 0 ||
      safeGenes > 0 ||
      safeDissenters > 0 ||
      safeRitualsReady > 0 ||
      safeRelics > 0
    ) {
      safeBiotechIdeo = {
        mechs: safeMechs,
        freeBw: safeFreeBw,
        unfrozenWaste: safeUnfrozenWaste,
        pollution: safePollution,
        genes: safeGenes,
        dissenters: safeDissenters,
        ritualsReady: safeRitualsReady,
        relics: safeRelics,
      };
    }
  }

  const rawSynMinds = civ.synMinds;
  let safeSynMinds: CivSynMindsSnapshot | undefined;
  if (rawSynMinds && typeof rawSynMinds === 'object') {
    const safeBoss = isValidMechanoidBossId(rawSynMinds.boss) ? rawSynMinds.boss : undefined;
    const safeBossHpPct =
      safeBoss && typeof rawSynMinds.bossHpPct === 'number' && Number.isFinite(rawSynMinds.bossHpPct)
        ? bounded(rawSynMinds.bossHpPct, 100, 1)
        : safeBoss
          ? 100
          : undefined;
    const safeChips =
      typeof rawSynMinds.chips === 'number' && Number.isFinite(rawSynMinds.chips)
        ? bounded(rawSynMinds.chips, 99, 0)
        : 0;
    const safeSchism =
      typeof rawSynMinds.schism === 'number' && Number.isFinite(rawSynMinds.schism)
        ? bounded(rawSynMinds.schism, 1, 0)
        : 0;
    const safeWardDays =
      typeof rawSynMinds.wardDays === 'number' && Number.isFinite(rawSynMinds.wardDays)
        ? bounded(rawSynMinds.wardDays, 10, 0)
        : 0;
    const safeVoidDread =
      typeof rawSynMinds.voidDread === 'number' && Number.isFinite(rawSynMinds.voidDread)
        ? bounded(rawSynMinds.voidDread, 1, 0)
        : 0;
    const safeMinds =
      typeof rawSynMinds.minds === 'number' && Number.isFinite(rawSynMinds.minds)
        ? bounded(rawSynMinds.minds, MAX_TRACKED_SIM_MINDS, 0)
        : 0;
    const safeProposals =
      typeof rawSynMinds.proposals === 'number' && Number.isFinite(rawSynMinds.proposals)
        ? bounded(rawSynMinds.proposals, MAX_ACTIVE_PROPOSALS, 0)
        : 0;
    const safeTension =
      typeof rawSynMinds.tension === 'number' && Number.isFinite(rawSynMinds.tension)
        ? bounded(rawSynMinds.tension, 100, 0)
        : 0;
    if (
      safeBoss ||
      safeChips > 0 ||
      safeSchism > 0 ||
      safeWardDays > 0 ||
      safeVoidDread > 0 ||
      safeMinds > 0 ||
      safeProposals > 0 ||
      safeTension > 0
    ) {
      safeSynMinds = {
        ...(safeBoss ? { boss: safeBoss, bossHpPct: safeBossHpPct } : {}),
        chips: safeChips,
        schism: safeSchism,
        wardDays: safeWardDays,
        voidDread: safeVoidDread,
        minds: safeMinds,
        proposals: safeProposals,
        tension: safeTension,
      };
    }
  }

  const rawMultiEraArch = civ.multiEraArch;
  let safeMultiEraArch: CivMultiEraArchSnapshot | undefined;
  if (rawMultiEraArch && typeof rawMultiEraArch === 'object') {
    const safeTier = isValidMultiEraMaterialTierId(rawMultiEraArch.tier) ? rawMultiEraArch.tier : undefined;
    const safeNext =
      typeof rawMultiEraArch.next === 'string' && VALID_MULTI_ERA_PLAN_ACTION_KINDS.has(rawMultiEraArch.next)
        ? (rawMultiEraArch.next as MultiEraPlanActionKind)
        : undefined;
    if (safeTier && safeNext) {
      const safeWings =
        typeof rawMultiEraArch.wings === 'number' && Number.isFinite(rawMultiEraArch.wings)
          ? bounded(rawMultiEraArch.wings, 15, 0)
          : 0;
      const safeBuilding =
        rawMultiEraArch.building !== undefined
          ? normalizeLeaderCivilizationWingId(rawMultiEraArch.building) ?? undefined
          : undefined;
      const safeUnins =
        typeof rawMultiEraArch.unins === 'number' && Number.isFinite(rawMultiEraArch.unins) && rawMultiEraArch.unins > 0
          ? bounded(rawMultiEraArch.unins, 99, 1)
          : undefined;
      const safeStall = rawMultiEraArch.stall === 1 ? (1 as const) : undefined;
      safeMultiEraArch = {
        tier: safeTier,
        wings: safeWings,
        ...(safeBuilding ? { building: safeBuilding } : {}),
        next: safeNext,
        ...(safeUnins !== undefined ? { unins: safeUnins } : {}),
        ...(safeStall ? { stall: safeStall } : {}),
      };
    }
  }

  const safeAlliedAidFactions: FactionId[] = [];
  for (const rawFid of Array.isArray(civ.alliedAidFactions) ? civ.alliedAidFactions : []) {
    if (safeAlliedAidFactions.length >= 4) break;
    if (!isSafeCouncilString(rawFid, 1, 64, secretToBlock)) continue;
    const trimmedFid = rawFid.trim();
    if (
      !FACTION_ID_RE.test(trimmedFid) ||
      trimmedFid.includes('..') ||
      BLOCKED_HOSTILE_FACTION_IDS.has(trimmedFid.toLowerCase())
    ) {
      continue;
    }
    if (!safeAlliedAidFactions.includes(trimmedFid)) {
      safeAlliedAidFactions.push(trimmedFid);
    }
  }

  return {
    districts: {
      productionStations: {
        forge: bounded(ps.forge, 99),
        mill: bounded(ps.mill, 99),
        loom: bounded(ps.loom, 99),
        sewing_table: bounded(ps.sewing_table, 99),
        herb_bench: bounded(ps.herb_bench, 99),
      },
      socialVenues: {
        tavern_bar: bounded(sv.tavern_bar, 99),
        hearth_cafe: bounded(sv.hearth_cafe, 99),
        game_hall: bounded(sv.game_hall, 99),
      },
      thermal: {
        rooms: bounded(th.rooms, 99),
        coldCellars: bounded(th.coldCellars, 99),
        heatedBeds: bounded(th.heatedBeds, 99),
        shelteredBeds: bounded(th.shelteredBeds, 99),
        totalBeds: bounded(th.totalBeds, 99),
        ambientTempC: bounded(th.ambientTempC, 80, -60),
      },
    },
    society: {
      topStressed: {
        stress: bounded(ts.stress, 400),
        maxStress: 400,
        level: ts.level >= 0 && ts.level <= 4 ? ts.level : 0,
        dominantAxis: ts.dominantAxis,
        axisLabel: sanitizeCouncilText(ts.axisLabel || 'Steady', 24, extraSecrets) || 'Steady',
        stressedCount: bounded(ts.stressedCount, 99),
      },
      bonds: bounded(civ.society.bonds, 99),
      rivalries: bounded(civ.society.rivalries, 99),
      pendingStorylets: bounded(civ.society.pendingStorylets, 9),
      ...(safeStorylet ? { activeStorylet: safeStorylet } : {}),
      innGuests: bounded(civ.society.innGuests, 99),
      factionCommissions: bounded(civ.society.factionCommissions, 99),
    },
    economy: {
      quotas: (civ.economy.quotas ?? [])
        .filter(q => (VALID_LEADER_QUOTA_IDS as readonly string[]).includes(q.id))
        .slice(0, 4)
        .map(q => ({
          id: q.id,
          stock: bounded(q.stock, 999),
          target: bounded(q.target, 500, 1),
          ...(q.seeking ? { seeking: true } : {}),
          ...(q.boosted ? { boosted: true } : {}),
          ...(q.paused ? { paused: true } : {}),
        })),
      forgedHeirlooms: bounded(civ.economy.forgedHeirlooms, 999),
      foodBalance: {
        meals: bounded(civ.economy.foodBalance.meals),
        rawFood: bounded(civ.economy.foodBalance.rawFood),
        mealsPerCrew: Number.isFinite(civ.economy.foodBalance.mealsPerCrew)
          ? Math.max(0, Math.min(999, Number(civ.economy.foodBalance.mealsPerCrew.toFixed(1))))
          : 0,
        cookableMeals: bounded(civ.economy.foodBalance.cookableMeals),
      },
    },
    charter_edicts: {
      active: activeEdicts,
      max: bounded(rawEdicts?.max ?? MAX_ACTIVE_COLONY_EDICTS, MAX_ACTIVE_COLONY_EDICTS, 1),
      available: availableEdicts,
    },
    festivals: {
      ...(activeFest ? { active: activeFest } : {}),
      cooldown: bounded(rawFest?.cooldown ?? 0, 99, 0),
      mealCost: bounded(rawFest?.mealCost ?? 0, 999, 0),
      eligible: eligibleFests,
    },
    private_venues: bounded(civ.private_venues ?? 0, 99, 0),
    echo_cities: safeEchoCities,
    family: safeFamily,
    ...(safeRaiderIntel ? { raider_intel: safeRaiderIntel } : {}),
    market: safeMarket,
    culture: safeCulture,
    relics: safeRelics,
    tech: safeTech,
    depot: safeDepot,
    ...(safeShipHull ? { shipHull: safeShipHull } : {}),
    ...(safeTatteredGear > 0 ? { tatteredGear: safeTatteredGear } : {}),
    ...(safeAlliedAidFactions.length > 0 ? { alliedAidFactions: safeAlliedAidFactions } : {}),
    ...(safeComponents !== undefined ? { components: safeComponents } : {}),
    ...(safeChemfuel > 0 ? { chemfuel: safeChemfuel } : {}),
    ...(safeBrokenMachines > 0 ? { brokenMachines: safeBrokenMachines } : {}),
    ...(safeDeepDrills > 0 ? { deepDrills: safeDeepDrills } : {}),
    ...(safeSculptures > 0 ? { sculptures: safeSculptures } : {}),
    ...(safePowerNetW !== undefined ? { powerNetW: safePowerNetW } : {}),
    ...(safeGeneratorsDry > 0 ? { generatorsDry: safeGeneratorsDry } : {}),
    ...(safeGeysersUntapped > 0 ? { geysersUntapped: safeGeysersUntapped } : {}),
    ...(safeFrontierTransport ? { frontierTransport: safeFrontierTransport } : {}),
    ...(safeNorlandCourt ? { norlandCourt: safeNorlandCourt } : {}),
    ...(safeRegime ? { regime: safeRegime } : {}),
    ...(safePetsAndDrive ? { petsAndDrive: safePetsAndDrive } : {}),
    ...(safeAiSchismStage ? { aiSchismStage: safeAiSchismStage } : {}),
    ...(safeForbiddenInventions > 0 ? { forbiddenInventions: safeForbiddenInventions } : {}),
    ...(safeActiveNemesis > 0 ? { activeNemesis: safeActiveNemesis } : {}),
    ...(safeBlackMarketHeat > 0 ? { blackMarketHeat: safeBlackMarketHeat } : {}),
    ...(safePowerArmors > 0 ? { powerArmors: safePowerArmors } : {}),
    ...(safeShieldBelts > 0 ? { shieldBelts: safeShieldBelts } : {}),
    ...(safeFedMembers > 0 ? { fedMembers: safeFedMembers } : {}),
    ...(safeFedCrisis > 0 ? { fedCrisis: safeFedCrisis } : {}),
    ...(safeOrbitalShip ? { orbitalShip: safeOrbitalShip } : {}),
    ...(safePodsReady > 0 ? { podsReady: safePodsReady } : {}),
    ...(safeMonolithLv ? { monolithLv: safeMonolithLv } : {}),
    ...(safeGravshipReady ? { gravshipReady: true } : {}),
    ...(safeAnomRisk > 0 ? { anomRisk: safeAnomRisk } : {}),
    ...(safeStewardsDue > 0 ? { stewardsDue: safeStewardsDue } : {}),
    ...(safeSchemers > 0 ? { schemers: safeSchemers } : {}),
    ...(safeSoleBooks > 0 ? { soleBooks: safeSoleBooks } : {}),
    ...(safeHelperMechs > 0 ? { helperMechs: safeHelperMechs } : {}),
    ...(safeSiegeType ? { siegeType: safeSiegeType } : {}),
    ...(safeSiegeMortars > 0 ? { siegeMortars: safeSiegeMortars } : {}),
    ...(safeBlindSpots > 0 ? { blindSpots: safeBlindSpots } : {}),
    ...(safeInnovActive ? { innovActive: safeInnovActive } : {}),
    ...(safeInnovReady > 0 ? { innovReady: safeInnovReady } : {}),
    ...(safeMarriages > 0 ? { marriages: safeMarriages } : {}),
    ...(safeSchoolKids > 0 ? { schoolKids: safeSchoolKids } : {}),
    ...(safeCivStage ? { civStage: safeCivStage } : {}),
    ...(safeCityGrid ? { cityGrid: safeCityGrid } : {}),
    ...(safeAlienGrid ? { alienGrid: safeAlienGrid } : {}),
    ...(safeExpansion ? { expansion: safeExpansion } : {}),
    ...(safeGeopolitics ? { geopolitics: safeGeopolitics } : {}),
    ...(safeTownFestival ? { festival: safeTownFestival } : {}),
    ...(safeMedMood ? { medMood: safeMedMood } : {}),
    ...(safeAgriCaravan ? { agriCaravan: safeAgriCaravan } : {}),
    ...(safeMechRoyalty ? { mechRoyalty: safeMechRoyalty } : {}),
    ...(safeBiotechIdeo ? { biotechIdeo: safeBiotechIdeo } : {}),
    ...(safeSynMinds ? { synMinds: safeSynMinds } : {}),
    ...(safeMultiEraArch ? { multiEraArch: safeMultiEraArch } : {}),
    ...(civ.activeDirective
      ? {
          activeDirective: {
            ...(civ.activeDirective.district_focus &&
            (VALID_DISTRICT_FOCUSES as readonly string[]).includes(civ.activeDirective.district_focus)
              ? { district_focus: civ.activeDirective.district_focus }
              : {}),
            ...(civ.activeDirective.crew_morale_plan &&
            (VALID_MORALE_VENUES as readonly string[]).includes(civ.activeDirective.crew_morale_plan)
              ? { crew_morale_plan: civ.activeDirective.crew_morale_plan }
              : {}),
            ...(civ.activeDirective.research_focus &&
            (VALID_TECH_IDS as readonly string[]).includes(civ.activeDirective.research_focus)
              ? { research_focus: civ.activeDirective.research_focus }
              : {}),
          },
        }
      : {}),
  };
}

export interface CouncilInferenceRequest {
  provider: CouncilProviderId;
  role: 'leader' | 'crew';
  model: string;
  instructions: string;
  prompt: string;
  choiceCount: number;
}

export type CouncilInfer = (req: CouncilInferenceRequest, signal?: AbortSignal) => Promise<string>;

export interface CouncilVoteResult {
  choice: number;
  reason: string;
  directives?: LeaderCivDirectives;
  worker?: number;
  workerReason?: string;
  crewSpeech?: string;
  memberFailed?: boolean;
  used: 1 | 2;
  leaderTokens: number;
  crewTokens: number;
}

class CouncilError extends Error {
  constructor(message: string, readonly status = 0) {
    super(message);
  }
}

function isPlainObject(x: unknown): x is Record<string, unknown> {
  return x != null && typeof x === 'object' && !Array.isArray(x);
}

const UNSAFE_TEXT_RE = /[<>\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]|https?:|www\.|\bsk-(?:proj-|ant-|svcacct-)?[\w-]{8,}|\bAIza[0-9A-Za-z_-]{12,}/i;

function isSafeCouncilString(value: unknown, minLen: number, maxLen: number, secretToBlock?: string): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (trimmed.length < minLen || value.length > maxLen) return false;
  if (UNSAFE_TEXT_RE.test(value)) return false;
  if (secretToBlock && secretToBlock.length >= 6 && value.includes(secretToBlock)) return false;
  return true;
}

export const ALLOWED_LEADER_VOTE_KEYS: ReadonlySet<string> = new Set([
  'choice',
  'reason',
  'district_focus',
  'quota_priority',
  'crew_morale_plan',
  'strategic_note',
  'leader_speech',
  'storylet_option',
  'colony_edict',
  'hold_festival',
  'echo_treaty',
  'fulfill_contract',
  'adopt_tradition',
  'convene_hearing',
  'install_relic',
  'research_focus',
  'send_gift',
  'call_allies',
  'repair_machines',
  'fabricate_component',
  'synthesize_medicine',
  'smelt_slag',
  'refuel_generators',
  'toggle_load_shed',
  'tame_horse',
  'build_transport',
  'commission_innovation',
  'adopt_pet',
  'launch_proactive_initiative',
  'enact_regime_decree',
  'trigger_lab_experiment',
  'parley_nemesis',
  'mediate_ai_schism',
  'dispatch_federation_convoy',
  'call_coalition_raid',
  'resolve_secession',
  'launch_transport_pod',
  'launch_gravship_expedition',
  'reinforce_containment',
  'renew_steward_mandate',
  'counter_schemer_plot',
  'gestate_helper_mech',
  'fire_counter_battery',
  'order_siege_sortie',
  'fund_innovation',
  'sponsor_schooling',
  'propose_frontier_doctrine',
  'commission_alien_forge',
  'expand_city_avenues',
  'sponsor_schoolhouse_fest',
  'found_daughter_colony',
  'reinforce_daughter_colony',
  'convene_peace_summit',
  'counter_crusade_envoy',
  'host_town_festival',
  'tend_disease_outbreak',
  'commission_bionic_implant',
  'launch_joy_variety_drive',
  'quarantine_crop_blight',
  'train_colony_animal',
  'dispatch_quest_caravan',
  'emp_strike_mech_cluster',
  'bestow_imperial_title',
  'cast_tactical_psycast',
  'gestate_combat_mech',
  'atomize_toxic_wastepacks',
  'host_ideology_ritual',
  'summon_mechanoid_boss',
  'consecrate_psychic_ward',
  'resolve_sim_proposal',
  'upgrade_architectural_tier',
  'commission_megastructure_wing',
  'insulate_biome_rooms',
]);

const ALLOWED_CREW_VOTE_KEYS = new Set(['choice', 'reason', 'crew_speech']);

export function parseLeaderDirectives(
  parsed: Record<string, unknown>,
  secretToBlock?: string,
): LeaderCivDirectives | undefined {
  if (!isPlainObject(parsed)) return undefined;
  const directives: LeaderCivDirectives = {};
  let hasAny = false;

  if (parsed.district_focus !== undefined && parsed.district_focus !== null) {
    if (
      typeof parsed.district_focus !== 'string' ||
      !(VALID_DISTRICT_FOCUSES as readonly string[]).includes(parsed.district_focus)
    ) {
      throw new CouncilError('Invalid district_focus directive rejected. Local AI continues.', 502);
    }
    directives.district_focus = parsed.district_focus as DistrictFocus;
    hasAny = true;
  }

  if (parsed.quota_priority !== undefined && parsed.quota_priority !== null) {
    const qp = parsed.quota_priority;
    if (typeof qp === 'string') {
      if (!(VALID_LEADER_QUOTA_IDS as readonly string[]).includes(qp)) {
        throw new CouncilError('Invalid quota_priority directive rejected. Local AI continues.', 502);
      }
      directives.quota_priority = { id: qp as LeaderQuotaId, action: 'boost' };
      hasAny = true;
    } else if (isPlainObject(qp)) {
      const qKeys = Object.keys(qp);
      if (qKeys.some(k => k !== 'id' && k !== 'action' && k !== 'target')) {
        throw new CouncilError('Unexpected fields in quota_priority rejected. Local AI continues.', 502);
      }
      if (typeof qp.id !== 'string' || !(VALID_LEADER_QUOTA_IDS as readonly string[]).includes(qp.id)) {
        throw new CouncilError('Invalid quota_priority id rejected. Local AI continues.', 502);
      }
      const action = qp.action === undefined ? (qp.target !== undefined ? 'tune' : 'boost') : qp.action;
      if (action !== 'boost' && action !== 'tune') {
        throw new CouncilError('Invalid quota_priority action rejected. Local AI continues.', 502);
      }
      if (action === 'tune') {
        if (!Number.isSafeInteger(qp.target) || (qp.target as number) < 1 || (qp.target as number) > 120) {
          throw new CouncilError('Out-of-range quota_priority target rejected. Local AI continues.', 502);
        }
        directives.quota_priority = { id: qp.id as LeaderQuotaId, action: 'tune', target: qp.target as number };
      } else {
        if (qp.target !== undefined) {
          throw new CouncilError('Unexpected target on boost quota_priority rejected. Local AI continues.', 502);
        }
        directives.quota_priority = { id: qp.id as LeaderQuotaId, action: 'boost' };
      }
      hasAny = true;
    } else {
      throw new CouncilError('Invalid quota_priority payload rejected. Local AI continues.', 502);
    }
  }

  if (parsed.crew_morale_plan !== undefined && parsed.crew_morale_plan !== null) {
    const mp = parsed.crew_morale_plan;
    if (typeof mp === 'string') {
      if (!(VALID_MORALE_VENUES as readonly string[]).includes(mp)) {
        throw new CouncilError('Invalid crew_morale_plan venue rejected. Local AI continues.', 502);
      }
      directives.crew_morale_plan = { venue: mp as CrewMoraleVenue };
      hasAny = true;
    } else if (isPlainObject(mp)) {
      const mKeys = Object.keys(mp);
      if (mKeys.some(k => k !== 'venue' && k !== 'minStress')) {
        throw new CouncilError('Unexpected fields in crew_morale_plan rejected. Local AI continues.', 502);
      }
      if (typeof mp.venue !== 'string' || !(VALID_MORALE_VENUES as readonly string[]).includes(mp.venue)) {
        throw new CouncilError('Invalid crew_morale_plan venue rejected. Local AI continues.', 502);
      }
      if (mp.minStress !== undefined) {
        if (!Number.isSafeInteger(mp.minStress) || (mp.minStress as number) < 40 || (mp.minStress as number) > 300) {
          throw new CouncilError('Out-of-range crew_morale_plan minStress rejected. Local AI continues.', 502);
        }
        directives.crew_morale_plan = { venue: mp.venue as CrewMoraleVenue, minStress: mp.minStress as number };
      } else {
        directives.crew_morale_plan = { venue: mp.venue as CrewMoraleVenue };
      }
      hasAny = true;
    } else {
      throw new CouncilError('Invalid crew_morale_plan payload rejected. Local AI continues.', 502);
    }
  }

  if (parsed.strategic_note !== undefined && parsed.strategic_note !== null) {
    if (!isSafeCouncilString(parsed.strategic_note, 4, 140, secretToBlock)) {
      throw new CouncilError('Unsafe strategic_note rejected. Local AI continues.', 502);
    }
    directives.strategic_note = parsed.strategic_note.trim();
    hasAny = true;
  }

  if (parsed.leader_speech !== undefined && parsed.leader_speech !== null) {
    if (!isSafeCouncilString(parsed.leader_speech, 2, 160, secretToBlock)) {
      throw new CouncilError('Unsafe leader_speech rejected. Local AI continues.', 502);
    }
    const cleanSpeech = sanitizeSpeechBubbleText(parsed.leader_speech, 72, secretToBlock ? [secretToBlock] : undefined);
    if (cleanSpeech.length < 2) {
      throw new CouncilError('Empty leader_speech rejected. Local AI continues.', 502);
    }
    directives.leader_speech = cleanSpeech;
    hasAny = true;
  }

  if (parsed.storylet_option !== undefined && parsed.storylet_option !== null) {
    if (!Number.isSafeInteger(parsed.storylet_option) || (parsed.storylet_option as number) < 0 || (parsed.storylet_option as number) > 10) {
      throw new CouncilError('Out-of-range storylet_option directive rejected. Local AI continues.', 502);
    }
    directives.storylet_option = parsed.storylet_option as number;
    hasAny = true;
  }

  // Strictly validate colony_edict; reject unknown IDs, actions, or extra fields safely without throwing.
  if (parsed.colony_edict !== undefined && parsed.colony_edict !== null) {
    const ce = parsed.colony_edict;
    if (isPlainObject(ce)) {
      const ceKeys = Object.keys(ce);
      const validKeysOnly = ceKeys.every(k => k === 'id' || k === 'action');
      const validId =
        typeof ce.id === 'string' &&
        (VALID_COLONY_EDICT_IDS as readonly string[]).includes(ce.id);
      if (validKeysOnly && validId && (ce.action === 'enact' || ce.action === 'repeal')) {
        directives.colony_edict = {
          id: ce.id as ColonyEdictId,
          action: ce.action,
        };
        hasAny = true;
      }
    }
  }

  // Strictly validate hold_festival; reject unknown festival kinds safely without throwing.
  if (parsed.hold_festival !== undefined && parsed.hold_festival !== null) {
    if (
      typeof parsed.hold_festival === 'string' &&
      (VALID_FESTIVAL_KINDS as readonly string[]).includes(parsed.hold_festival)
    ) {
      directives.hold_festival = parsed.hold_festival as ColonyFestivalKind;
      hasAny = true;
    }
  }

  // Strictly validate echo_treaty; reject malformed cityId, unknown proposals, secrets, or extra fields safely without throwing.
  if (parsed.echo_treaty !== undefined && parsed.echo_treaty !== null) {
    const et = parsed.echo_treaty;
    if (isPlainObject(et)) {
      const etKeys = Object.keys(et);
      const validKeysOnly = etKeys.every(k => k === 'cityId' || k === 'proposal');
      const validProposal =
        typeof et.proposal === 'string' &&
        (VALID_ECHO_TREATY_PROPOSALS as readonly string[]).includes(et.proposal);
      const trimmedCityId = typeof et.cityId === 'string' ? et.cityId.trim() : '';
      const validCityId =
        isSafeCouncilString(et.cityId, 1, 64, secretToBlock) &&
        ECHO_CITY_ID_RE.test(trimmedCityId) &&
        !trimmedCityId.includes('..');
      if (validKeysOnly && validProposal && validCityId) {
        directives.echo_treaty = {
          cityId: trimmedCityId,
          proposal: et.proposal as EchoCityProposalKind,
        };
        hasAny = true;
      }
    }
  }

  // Strictly validate fulfill_contract; reject malformed/oversized/unsafe/secret contract IDs safely without throwing.
  if (parsed.fulfill_contract !== undefined && parsed.fulfill_contract !== null) {
    const fc = parsed.fulfill_contract;
    if (typeof fc === 'string') {
      const trimmedContractId = fc.trim();
      const validContractId =
        isSafeCouncilString(fc, 1, 64, secretToBlock) &&
        CONTRACT_ID_RE.test(trimmedContractId) &&
        !trimmedContractId.includes('..');
      if (validContractId) {
        directives.fulfill_contract = trimmedContractId;
        hasAny = true;
      }
    }
  }

  // Strictly validate adopt_tradition; reject unknown/malformed/secret tradition IDs safely without throwing.
  if (parsed.adopt_tradition !== undefined && parsed.adopt_tradition !== null) {
    if (
      typeof parsed.adopt_tradition === 'string' &&
      (VALID_COLONY_TRADITION_IDS as readonly string[]).includes(parsed.adopt_tradition)
    ) {
      directives.adopt_tradition = parsed.adopt_tradition as ColonyTraditionId;
      hasAny = true;
    }
  }

  // Strictly validate convene_hearing; reject unknown/malformed/secret rulings safely without throwing.
  if (parsed.convene_hearing !== undefined && parsed.convene_hearing !== null) {
    if (
      typeof parsed.convene_hearing === 'string' &&
      (VALID_PUBLIC_HEARING_RULINGS as readonly string[]).includes(parsed.convene_hearing)
    ) {
      directives.convene_hearing = parsed.convene_hearing as PublicHearingRuling;
      hasAny = true;
    }
  }

  // Strictly validate install_relic; reject unknown/malformed/secret relic IDs safely without throwing.
  if (parsed.install_relic !== undefined && parsed.install_relic !== null) {
    if (
      typeof parsed.install_relic === 'string' &&
      (VALID_FRONTIER_RELIC_IDS as readonly string[]).includes(parsed.install_relic)
    ) {
      directives.install_relic = parsed.install_relic as FrontierRelicId;
      hasAny = true;
    }
  }

  // Strictly validate research_focus; reject unknown/malformed/secret tech IDs safely without throwing.
  if (parsed.research_focus !== undefined && parsed.research_focus !== null) {
    if (
      typeof parsed.research_focus === 'string' &&
      (VALID_TECH_IDS as readonly string[]).includes(parsed.research_focus)
    ) {
      directives.research_focus = parsed.research_focus as TechId;
      hasAny = true;
    }
  }

  // Strictly validate send_gift; reject pirates, invalid resources, over-cap/non-positive qty, secrets, or extra fields safely without throwing.
  if (parsed.send_gift !== undefined && parsed.send_gift !== null) {
    const sg = parsed.send_gift;
    if (isPlainObject(sg)) {
      const sgKeys = Object.keys(sg);
      const validKeysOnly = sgKeys.every(k => k === 'kind' || k === 'factionId' || k === 'resource' || k === 'qty');
      const validKind = sg.kind === undefined || sg.kind === 'send_gift';
      const trimmedFid = typeof sg.factionId === 'string' ? sg.factionId.trim() : '';
      const validFid =
        isSafeCouncilString(sg.factionId, 1, 64, secretToBlock) &&
        FACTION_ID_RE.test(trimmedFid) &&
        !trimmedFid.includes('..') &&
        !BLOCKED_HOSTILE_FACTION_IDS.has(trimmedFid.toLowerCase());
      const validResource =
        typeof sg.resource === 'string' &&
        (VALID_DIPLOMATIC_GIFT_RESOURCES as readonly string[]).includes(sg.resource);
      const resource = validResource ? (sg.resource as DiplomaticGiftResource) : undefined;
      const validQty =
        resource !== undefined &&
        typeof sg.qty === 'number' &&
        Number.isSafeInteger(sg.qty) &&
        sg.qty >= 1 &&
        sg.qty <= LEADER_GIFT_MAX_QTY[resource];
      if (validKeysOnly && validKind && validFid && resource && validQty) {
        directives.send_gift = {
          kind: 'send_gift',
          factionId: trimmedFid,
          resource,
          qty: sg.qty as number,
        };
        hasAny = true;
      }
    }
  }

  // Strictly validate call_allies; reject pirates, malformed/secret factionIds, or extra fields safely without throwing.
  if (parsed.call_allies !== undefined && parsed.call_allies !== null) {
    const ca = parsed.call_allies;
    if (isPlainObject(ca)) {
      const caKeys = Object.keys(ca);
      const validKeysOnly = caKeys.every(k => k === 'kind' || k === 'factionId');
      const validKind = ca.kind === undefined || ca.kind === 'call_allies';
      const trimmedFid = typeof ca.factionId === 'string' ? ca.factionId.trim() : '';
      const validFid =
        isSafeCouncilString(ca.factionId, 1, 64, secretToBlock) &&
        FACTION_ID_RE.test(trimmedFid) &&
        !trimmedFid.includes('..') &&
        !BLOCKED_HOSTILE_FACTION_IDS.has(trimmedFid.toLowerCase());
      if (validKeysOnly && validKind && validFid) {
        directives.call_allies = {
          kind: 'call_allies',
          factionId: trimmedFid,
        };
        hasAny = true;
      }
    }
  }

  // Strictly validate repair_machines, fabricate_component, synthesize_medicine, smelt_slag,
  // refuel_generators & toggle_load_shed (boolean true only; ignore false/malformed safely without throwing).
  if (parsed.repair_machines === true) {
    directives.repair_machines = true;
    hasAny = true;
  }
  if (parsed.fabricate_component === true) {
    directives.fabricate_component = true;
    hasAny = true;
  }
  if (parsed.synthesize_medicine === true) {
    directives.synthesize_medicine = true;
    hasAny = true;
  }
  if (parsed.smelt_slag === true) {
    directives.smelt_slag = true;
    hasAny = true;
  }
  if (parsed.refuel_generators === true) {
    directives.refuel_generators = true;
    hasAny = true;
  }
  if (parsed.toggle_load_shed === true) {
    directives.toggle_load_shed = true;
    hasAny = true;
  }

  // Wave 31 strictly validated Leader-only directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.tame_horse !== undefined && parsed.tame_horse !== null) {
    const th = parsed.tame_horse;
    if (th === true) {
      directives.tame_horse = true;
      hasAny = true;
    } else if (isPlainObject(th)) {
      const thKeys = Object.keys(th);
      const validKeysOnly = thKeys.every(k => k === 'coat');
      if (validKeysOnly) {
        if (th.coat === undefined) {
          directives.tame_horse = {};
          hasAny = true;
        } else if (typeof th.coat === 'string' && (VALID_HORSE_COATS as readonly string[]).includes(th.coat)) {
          directives.tame_horse = { coat: th.coat as HorseCoat };
          hasAny = true;
        }
      }
    }
  }

  if (parsed.build_transport !== undefined && parsed.build_transport !== null) {
    const bt = parsed.build_transport;
    if (typeof bt === 'string' && isTransportModeId(bt)) {
      directives.build_transport = bt;
      hasAny = true;
    } else if (isPlainObject(bt)) {
      const btKeys = Object.keys(bt);
      if (btKeys.every(k => k === 'mode') && typeof bt.mode === 'string' && isTransportModeId(bt.mode)) {
        directives.build_transport = { mode: bt.mode };
        hasAny = true;
      }
    }
  }

  if (parsed.commission_innovation !== undefined && parsed.commission_innovation !== null) {
    const ci = parsed.commission_innovation;
    if (typeof ci === 'string' && (VALID_INNOVATION_ACTIONS as readonly string[]).includes(ci)) {
      directives.commission_innovation = ci as InnovationCommissionAction;
      hasAny = true;
    } else if (isPlainObject(ci)) {
      const ciKeys = Object.keys(ci);
      const validKeysOnly = ciKeys.every(k => k === 'action' || k === 'bookId');
      const validAction =
        typeof ci.action === 'string' && (VALID_INNOVATION_ACTIONS as readonly string[]).includes(ci.action);
      if (validKeysOnly && validAction) {
        if (ci.bookId === undefined) {
          directives.commission_innovation = { action: ci.action as InnovationCommissionAction };
          hasAny = true;
        } else if (
          isSafeCouncilString(ci.bookId, 1, 64, secretToBlock) &&
          CONTRACT_ID_RE.test(ci.bookId.trim()) &&
          !ci.bookId.includes('..')
        ) {
          directives.commission_innovation = {
            action: ci.action as InnovationCommissionAction,
            bookId: ci.bookId.trim(),
          };
          hasAny = true;
        }
      }
    }
  }

  if (parsed.adopt_pet !== undefined && parsed.adopt_pet !== null) {
    const ap = parsed.adopt_pet;
    if (typeof ap === 'string' && (VALID_PET_SPECIES as readonly string[]).includes(ap)) {
      directives.adopt_pet = ap as PetSpeciesId;
      hasAny = true;
    } else if (isPlainObject(ap)) {
      const apKeys = Object.keys(ap);
      const validKeysOnly = apKeys.every(k => k === 'species' || k === 'name');
      const validSpecies =
        typeof ap.species === 'string' && (VALID_PET_SPECIES as readonly string[]).includes(ap.species);
      if (validKeysOnly && validSpecies) {
        if (ap.name === undefined) {
          directives.adopt_pet = { species: ap.species as PetSpeciesId };
          hasAny = true;
        } else if (isSafeCouncilString(ap.name, 1, 24, secretToBlock)) {
          directives.adopt_pet = { species: ap.species as PetSpeciesId, name: ap.name.trim() };
          hasAny = true;
        }
      }
    }
  }

  if (parsed.launch_proactive_initiative !== undefined && parsed.launch_proactive_initiative !== null) {
    const lpi = parsed.launch_proactive_initiative;
    if (typeof lpi === 'string' && (VALID_PROACTIVE_INITIATIVE_KINDS as readonly string[]).includes(lpi)) {
      directives.launch_proactive_initiative = lpi as LeaderProactiveKind;
      hasAny = true;
    } else if (isPlainObject(lpi)) {
      const lpiKeys = Object.keys(lpi);
      if (
        lpiKeys.every(k => k === 'kind') &&
        typeof lpi.kind === 'string' &&
        (VALID_PROACTIVE_INITIATIVE_KINDS as readonly string[]).includes(lpi.kind)
      ) {
        directives.launch_proactive_initiative = { kind: lpi.kind as LeaderProactiveKind };
        hasAny = true;
      }
    }
  }

  if (parsed.enact_regime_decree !== undefined && parsed.enact_regime_decree !== null) {
    const erd = parsed.enact_regime_decree;
    if (typeof erd === 'string' && (VALID_REGIME_DECREE_ACTIONS as readonly string[]).includes(erd)) {
      directives.enact_regime_decree = erd as RegimeDecreeAction;
      hasAny = true;
    } else if (isPlainObject(erd)) {
      const erdKeys = Object.keys(erd);
      const validKeysOnly = erdKeys.every(k => k === 'action' || k === 'topic');
      const validAction =
        typeof erd.action === 'string' && (VALID_REGIME_DECREE_ACTIONS as readonly string[]).includes(erd.action);
      if (validKeysOnly && validAction) {
        if (erd.topic === undefined) {
          directives.enact_regime_decree = { action: erd.action as RegimeDecreeAction };
          hasAny = true;
        } else if (typeof erd.topic === 'string' && VALID_COUNCIL_TOPICS.includes(erd.topic)) {
          directives.enact_regime_decree = {
            action: erd.action as RegimeDecreeAction,
            topic: erd.topic as CouncilAgendaTopic,
          };
          hasAny = true;
        }
      }
    }
  }

  if (parsed.trigger_lab_experiment !== undefined && parsed.trigger_lab_experiment !== null) {
    const tle = parsed.trigger_lab_experiment;
    if (tle === true) {
      directives.trigger_lab_experiment = true;
      hasAny = true;
    } else if (typeof tle === 'string' && (FORBIDDEN_INVENTION_IDS as readonly string[]).includes(tle)) {
      directives.trigger_lab_experiment = tle as ForbiddenInventionId;
      hasAny = true;
    } else if (isPlainObject(tle)) {
      const tleKeys = Object.keys(tle);
      const validKeysOnly = tleKeys.every(k => k === 'inventionId');
      if (validKeysOnly) {
        if (tle.inventionId === undefined) {
          directives.trigger_lab_experiment = {};
          hasAny = true;
        } else if (
          typeof tle.inventionId === 'string' &&
          (FORBIDDEN_INVENTION_IDS as readonly string[]).includes(tle.inventionId)
        ) {
          directives.trigger_lab_experiment = { inventionId: tle.inventionId as ForbiddenInventionId };
          hasAny = true;
        }
      }
    }
  }

  if (parsed.parley_nemesis !== undefined && parsed.parley_nemesis !== null) {
    const pn = parsed.parley_nemesis;
    if (typeof pn === 'string' && (VALID_NEMESIS_ENCOUNTER_ACTIONS as readonly string[]).includes(pn)) {
      directives.parley_nemesis = pn as NemesisEncounterAction;
      hasAny = true;
    } else if (isPlainObject(pn)) {
      const pnKeys = Object.keys(pn);
      const validKeysOnly = pnKeys.every(k => k === 'action' || k === 'nemesisId');
      const validAction =
        typeof pn.action === 'string' && (VALID_NEMESIS_ENCOUNTER_ACTIONS as readonly string[]).includes(pn.action);
      if (validKeysOnly && validAction) {
        if (pn.nemesisId === undefined) {
          directives.parley_nemesis = { action: pn.action as NemesisEncounterAction };
          hasAny = true;
        } else if (
          isSafeCouncilString(pn.nemesisId, 1, 24, secretToBlock) &&
          /^[a-zA-Z0-9_-]{1,24}$/.test(pn.nemesisId.trim())
        ) {
          directives.parley_nemesis = {
            action: pn.action as NemesisEncounterAction,
            nemesisId: pn.nemesisId.trim(),
          };
          hasAny = true;
        }
      }
    }
  }

  if (parsed.mediate_ai_schism !== undefined && parsed.mediate_ai_schism !== null) {
    const mas = parsed.mediate_ai_schism;
    if (typeof mas === 'string' && (VALID_MEDIATE_AI_SCHISM_ACTIONS as readonly string[]).includes(mas)) {
      directives.mediate_ai_schism = mas as MediateAiSchismAction;
      hasAny = true;
    } else if (isPlainObject(mas)) {
      const masKeys = Object.keys(mas);
      if (
        masKeys.length === 1 &&
        masKeys[0] === 'action' &&
        typeof mas.action === 'string' &&
        (VALID_MEDIATE_AI_SCHISM_ACTIONS as readonly string[]).includes(mas.action)
      ) {
        directives.mediate_ai_schism = { action: mas.action as MediateAiSchismAction };
        hasAny = true;
      }
    }
  }

  const parseSafeManifest = (raw: unknown): ResourceManifest | null => {
    if (!isPlainObject(raw)) return null;
    const entries = Object.entries(raw);
    if (entries.length === 0 || entries.length > FEDERATION_RESOURCE_IDS.length) return null;
    const out: ResourceManifest = {};
    for (const [k, v] of entries) {
      if (
        !(FEDERATION_RESOURCE_IDS as readonly string[]).includes(k) ||
        typeof v !== 'number' ||
        !Number.isInteger(v) ||
        v <= 0 ||
        v > 5000
      ) {
        return null;
      }
      out[k as FederationResourceId] = v;
    }
    return out;
  };

  if (parsed.dispatch_federation_convoy !== undefined && parsed.dispatch_federation_convoy !== null) {
    const dfc = parsed.dispatch_federation_convoy;
    if (isPlainObject(dfc)) {
      const allowedDfcKeys = new Set(['fromMemberId', 'toMemberId', 'cargo', 'escortPower']);
      const validKeysOnly = Object.keys(dfc).every(k => allowedDfcKeys.has(k));
      const validTo =
        isSafeCouncilString(dfc.toMemberId, 1, 32, secretToBlock) &&
        /^[a-zA-Z0-9_-]{1,32}$/.test(dfc.toMemberId.trim());
      const validFrom =
        dfc.fromMemberId === undefined ||
        (isSafeCouncilString(dfc.fromMemberId, 1, 32, secretToBlock) &&
          /^[a-zA-Z0-9_-]{1,32}$/.test(dfc.fromMemberId.trim()));
      const validEscort =
        dfc.escortPower === undefined ||
        (typeof dfc.escortPower === 'number' &&
          Number.isInteger(dfc.escortPower) &&
          dfc.escortPower >= 0 &&
          dfc.escortPower <= 500);
      const safeCargo = parseSafeManifest(dfc.cargo);
      if (validKeysOnly && validTo && validFrom && validEscort && safeCargo) {
        directives.dispatch_federation_convoy = {
          toMemberId: (dfc.toMemberId as string).trim(),
          cargo: safeCargo,
          ...(dfc.fromMemberId !== undefined ? { fromMemberId: (dfc.fromMemberId as string).trim() } : {}),
          ...(dfc.escortPower !== undefined ? { escortPower: dfc.escortPower as number } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.call_coalition_raid !== undefined && parsed.call_coalition_raid !== null) {
    const ccr = parsed.call_coalition_raid;
    if (isPlainObject(ccr)) {
      const allowedCcrKeys = new Set([
        'targetId',
        'targetName',
        'archetype',
        'defensePower',
        'distanceDays',
        'commitPower',
        'participants',
      ]);
      const validKeysOnly = Object.keys(ccr).every(k => allowedCcrKeys.has(k));
      const validTargetId =
        ccr.targetId === undefined ||
        (isSafeCouncilString(ccr.targetId, 1, 32, secretToBlock) &&
          /^[a-zA-Z0-9_-]{1,32}$/.test(ccr.targetId.trim()));
      const validTargetName =
        ccr.targetName === undefined || isSafeCouncilString(ccr.targetName, 1, 40, secretToBlock);
      const validArchetype =
        ccr.archetype === undefined ||
        (typeof ccr.archetype === 'string' && (RIVAL_ARCHETYPES as readonly string[]).includes(ccr.archetype));
      const validDefense =
        ccr.defensePower === undefined ||
        (typeof ccr.defensePower === 'number' &&
          Number.isInteger(ccr.defensePower) &&
          ccr.defensePower >= 20 &&
          ccr.defensePower <= 500);
      const validDistance =
        ccr.distanceDays === undefined ||
        (typeof ccr.distanceDays === 'number' &&
          Number.isInteger(ccr.distanceDays) &&
          ccr.distanceDays >= 1 &&
          ccr.distanceDays <= 12);
      const validCommit =
        ccr.commitPower === undefined ||
        (typeof ccr.commitPower === 'number' &&
          Number.isInteger(ccr.commitPower) &&
          ccr.commitPower >= 5 &&
          ccr.commitPower <= 500);
      let safeParticipants: CoalitionParticipantCommit[] | undefined;
      let validParticipants = true;
      if (ccr.participants !== undefined) {
        if (!Array.isArray(ccr.participants) || ccr.participants.length === 0 || ccr.participants.length > 8) {
          validParticipants = false;
        } else {
          safeParticipants = [];
          for (const entry of ccr.participants) {
            if (
              !isPlainObject(entry) ||
              Object.keys(entry).some(k => k !== 'memberId' && k !== 'committedPower') ||
              !isSafeCouncilString(entry.memberId, 1, 32, secretToBlock) ||
              !/^[a-zA-Z0-9_-]{1,32}$/.test(entry.memberId.trim()) ||
              typeof entry.committedPower !== 'number' ||
              !Number.isInteger(entry.committedPower) ||
              entry.committedPower < 1 ||
              entry.committedPower > 500
            ) {
              validParticipants = false;
              break;
            }
            safeParticipants.push({
              memberId: entry.memberId.trim(),
              committedPower: entry.committedPower,
            });
          }
        }
      }
      const hasAnyField =
        ccr.targetId !== undefined ||
        ccr.archetype !== undefined ||
        ccr.commitPower !== undefined ||
        safeParticipants !== undefined;
      if (
        validKeysOnly &&
        validTargetId &&
        validTargetName &&
        validArchetype &&
        validDefense &&
        validDistance &&
        validCommit &&
        validParticipants &&
        hasAnyField
      ) {
        directives.call_coalition_raid = {
          ...(ccr.targetId !== undefined ? { targetId: (ccr.targetId as string).trim() } : {}),
          ...(ccr.targetName !== undefined ? { targetName: (ccr.targetName as string).trim() } : {}),
          ...(ccr.archetype !== undefined ? { archetype: ccr.archetype as RivalKingdomArchetype } : {}),
          ...(ccr.defensePower !== undefined ? { defensePower: ccr.defensePower as number } : {}),
          ...(ccr.distanceDays !== undefined ? { distanceDays: ccr.distanceDays as number } : {}),
          ...(ccr.commitPower !== undefined ? { commitPower: ccr.commitPower as number } : {}),
          ...(safeParticipants ? { participants: safeParticipants } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.resolve_secession !== undefined && parsed.resolve_secession !== null) {
    const rs = parsed.resolve_secession;
    if (typeof rs === 'string' && (SECESSION_RESOLUTION_METHODS as readonly string[]).includes(rs)) {
      directives.resolve_secession = rs as SecessionResolutionMethod;
      hasAny = true;
    } else if (isPlainObject(rs)) {
      const allowedRsKeys = new Set(['memberId', 'method', 'reliefCargo', 'newTaxRate', 'deployedPower']);
      const validKeysOnly = Object.keys(rs).every(k => allowedRsKeys.has(k));
      const validMethod =
        typeof rs.method === 'string' && (SECESSION_RESOLUTION_METHODS as readonly string[]).includes(rs.method);
      const validMember =
        rs.memberId === undefined ||
        (isSafeCouncilString(rs.memberId, 1, 32, secretToBlock) &&
          /^[a-zA-Z0-9_-]{1,32}$/.test(rs.memberId.trim()));
      const validTax =
        rs.newTaxRate === undefined ||
        (typeof rs.newTaxRate === 'number' &&
          Number.isInteger(rs.newTaxRate) &&
          rs.newTaxRate >= 0 &&
          rs.newTaxRate <= 10);
      const validPower =
        rs.deployedPower === undefined ||
        (typeof rs.deployedPower === 'number' &&
          Number.isInteger(rs.deployedPower) &&
          rs.deployedPower >= 1 &&
          rs.deployedPower <= 500);
      const safeRelief = rs.reliefCargo === undefined ? undefined : parseSafeManifest(rs.reliefCargo);
      if (validKeysOnly && validMethod && validMember && validTax && validPower && (rs.reliefCargo === undefined || safeRelief !== null)) {
        directives.resolve_secession = {
          method: rs.method as SecessionResolutionMethod,
          ...(rs.memberId !== undefined ? { memberId: (rs.memberId as string).trim() } : {}),
          ...(safeRelief ? { reliefCargo: safeRelief } : {}),
          ...(rs.newTaxRate !== undefined ? { newTaxRate: rs.newTaxRate as number } : {}),
          ...(rs.deployedPower !== undefined ? { deployedPower: rs.deployedPower as number } : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 38 strictly validated Leader-only directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.launch_transport_pod !== undefined && parsed.launch_transport_pod !== null) {
    const ltp = parsed.launch_transport_pod;
    if (isPlainObject(ltp)) {
      const allowedLtpKeys = new Set([
        'launcherUid',
        'kind',
        'distanceTiles',
        'targetId',
        'targetName',
        'cargo',
        'silver',
      ]);
      const validKeysOnly = Object.keys(ltp).every(k => allowedLtpKeys.has(k));
      const validLauncher =
        ltp.launcherUid === undefined ||
        (isSafeCouncilString(ltp.launcherUid, 1, 32, secretToBlock) &&
          /^[a-zA-Z0-9_-]{1,32}$/.test(ltp.launcherUid.trim()));
      const validKind =
        ltp.kind === undefined ||
        (typeof ltp.kind === 'string' && (POD_MISSION_KINDS as readonly string[]).includes(ltp.kind));
      const validDist =
        ltp.distanceTiles === undefined ||
        (typeof ltp.distanceTiles === 'number' &&
          Number.isInteger(ltp.distanceTiles) &&
          ltp.distanceTiles >= 1 &&
          ltp.distanceTiles <= POD_LAUNCHER_MAX_RANGE_TILES);
      const validTargetId =
        ltp.targetId === undefined ||
        (isSafeCouncilString(ltp.targetId, 1, 32, secretToBlock) &&
          /^[a-zA-Z0-9_-]{1,32}$/.test(ltp.targetId.trim()));
      const validTargetName =
        ltp.targetName === undefined || isSafeCouncilString(ltp.targetName, 1, 40, secretToBlock);
      const validSilver =
        ltp.silver === undefined ||
        (typeof ltp.silver === 'number' &&
          Number.isInteger(ltp.silver) &&
          ltp.silver >= 0 &&
          ltp.silver <= 10000);
      let safeCargo: Partial<Record<OrbitalItemId, number>> | undefined;
      let validCargo = true;
      if (ltp.cargo !== undefined) {
        if (!isPlainObject(ltp.cargo)) {
          validCargo = false;
        } else {
          const entries = Object.entries(ltp.cargo);
          if (entries.length > 8) {
            validCargo = false;
          } else {
            safeCargo = {};
            for (const [k, v] of entries) {
              if (
                !(ORBITAL_ITEM_IDS as readonly string[]).includes(k) ||
                typeof v !== 'number' ||
                !Number.isInteger(v) ||
                v <= 0 ||
                v > 2000
              ) {
                validCargo = false;
                break;
              }
              safeCargo[k as OrbitalItemId] = v;
            }
          }
        }
      }
      const hasPayload =
        (safeCargo && Object.keys(safeCargo).length > 0) ||
        (typeof ltp.silver === 'number' && ltp.silver > 0) ||
        ltp.kind === 'rapid_assault_pod';
      if (
        validKeysOnly &&
        validLauncher &&
        validKind &&
        validDist &&
        validTargetId &&
        validTargetName &&
        validSilver &&
        validCargo &&
        hasPayload
      ) {
        directives.launch_transport_pod = {
          ...(ltp.launcherUid !== undefined ? { launcherUid: (ltp.launcherUid as string).trim() } : {}),
          ...(ltp.kind !== undefined ? { kind: ltp.kind as PodMissionKind } : {}),
          ...(ltp.distanceTiles !== undefined ? { distanceTiles: ltp.distanceTiles as number } : {}),
          ...(ltp.targetId !== undefined ? { targetId: (ltp.targetId as string).trim() } : {}),
          ...(ltp.targetName !== undefined ? { targetName: (ltp.targetName as string).trim() } : {}),
          ...(safeCargo && Object.keys(safeCargo).length > 0 ? { cargo: safeCargo } : {}),
          ...(typeof ltp.silver === 'number' && ltp.silver > 0 ? { silver: ltp.silver } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.launch_gravship_expedition !== undefined && parsed.launch_gravship_expedition !== null) {
    const lge = parsed.launch_gravship_expedition;
    if (typeof lge === 'string' && (ODYSSEY_LANDMARK_IDS as readonly string[]).includes(lge)) {
      directives.launch_gravship_expedition = lge as OdysseyLandmarkId;
      hasAny = true;
    } else if (isPlainObject(lge)) {
      const validKeysOnly = Object.keys(lge).every(k => k === 'landmarkId' || k === 'crewCount');
      const validLandmark =
        typeof lge.landmarkId === 'string' && (ODYSSEY_LANDMARK_IDS as readonly string[]).includes(lge.landmarkId);
      const validCrew =
        lge.crewCount === undefined ||
        (typeof lge.crewCount === 'number' &&
          Number.isInteger(lge.crewCount) &&
          lge.crewCount >= 1 &&
          lge.crewCount <= 6);
      if (validKeysOnly && validLandmark && validCrew) {
        directives.launch_gravship_expedition = {
          landmarkId: lge.landmarkId as OdysseyLandmarkId,
          ...(lge.crewCount !== undefined ? { crewCount: lge.crewCount as number } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.reinforce_containment !== undefined && parsed.reinforce_containment !== null) {
    const rc = parsed.reinforce_containment;
    if (rc === true) {
      directives.reinforce_containment = true;
      hasAny = true;
    } else if (
      typeof rc === 'string' &&
      (VALID_REINFORCE_CONTAINMENT_MODES as readonly string[]).includes(rc)
    ) {
      directives.reinforce_containment = rc as ReinforceContainmentMode;
      hasAny = true;
    } else if (isPlainObject(rc)) {
      const validKeysOnly = Object.keys(rc).every(k => k === 'cellUid' || k === 'mode');
      const validCell =
        rc.cellUid === undefined ||
        (isSafeCouncilString(rc.cellUid, 1, 32, secretToBlock) &&
          /^[a-zA-Z0-9_-]{1,32}$/.test(rc.cellUid.trim()));
      const validMode =
        rc.mode === undefined ||
        (typeof rc.mode === 'string' && (VALID_REINFORCE_CONTAINMENT_MODES as readonly string[]).includes(rc.mode));
      if (validKeysOnly && validCell && validMode) {
        directives.reinforce_containment = {
          ...(rc.cellUid !== undefined ? { cellUid: (rc.cellUid as string).trim() } : {}),
          ...(rc.mode !== undefined ? { mode: rc.mode as ReinforceContainmentMode } : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 40 strictly validated Leader-only directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.renew_steward_mandate !== undefined && parsed.renew_steward_mandate !== null) {
    const rsm = parsed.renew_steward_mandate;
    if (rsm === true) {
      directives.renew_steward_mandate = true;
      hasAny = true;
    } else if (
      isSafeCouncilString(rsm, 1, 32, secretToBlock) &&
      /^[a-zA-Z0-9_-]{1,32}$/.test(rsm.trim())
    ) {
      directives.renew_steward_mandate = rsm.trim();
      hasAny = true;
    } else if (isPlainObject(rsm)) {
      const validKeysOnly = Object.keys(rsm).every(
        k => k === 'stewardId' || k === 'assignedBuildingCount',
      );
      const validSteward =
        rsm.stewardId === undefined ||
        (isSafeCouncilString(rsm.stewardId, 1, 32, secretToBlock) &&
          /^[a-zA-Z0-9_-]{1,32}$/.test(rsm.stewardId.trim()));
      const validCount =
        rsm.assignedBuildingCount === undefined ||
        (typeof rsm.assignedBuildingCount === 'number' &&
          Number.isInteger(rsm.assignedBuildingCount) &&
          rsm.assignedBuildingCount >= 1 &&
          rsm.assignedBuildingCount <= STEWARD_MAX_BUILDINGS);
      if (validKeysOnly && validSteward && validCount) {
        directives.renew_steward_mandate = {
          ...(rsm.stewardId !== undefined ? { stewardId: (rsm.stewardId as string).trim() } : {}),
          ...(rsm.assignedBuildingCount !== undefined
            ? { assignedBuildingCount: rsm.assignedBuildingCount as number }
            : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.counter_schemer_plot !== undefined && parsed.counter_schemer_plot !== null) {
    const csp = parsed.counter_schemer_plot;
    if (csp === true) {
      directives.counter_schemer_plot = true;
      hasAny = true;
    } else if (
      typeof csp === 'string' &&
      (VALID_COUNTER_SCHEMER_METHODS as readonly string[]).includes(csp)
    ) {
      directives.counter_schemer_plot = csp as CounterSchemerMethod;
      hasAny = true;
    } else if (isPlainObject(csp)) {
      const validKeysOnly = Object.keys(csp).every(
        k => k === 'schemerId' || k === 'method' || k === 'silverGift',
      );
      const validSchemer =
        csp.schemerId === undefined ||
        (isSafeCouncilString(csp.schemerId, 1, 32, secretToBlock) &&
          /^[a-zA-Z0-9_-]{1,32}$/.test(csp.schemerId.trim()));
      const validMethod =
        csp.method === undefined ||
        (typeof csp.method === 'string' &&
          (VALID_COUNTER_SCHEMER_METHODS as readonly string[]).includes(csp.method));
      const validGift =
        csp.silverGift === undefined ||
        (typeof csp.silverGift === 'number' &&
          Number.isInteger(csp.silverGift) &&
          csp.silverGift >= LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST &&
          csp.silverGift <= 500);
      if (validKeysOnly && validSchemer && validMethod && validGift) {
        directives.counter_schemer_plot = {
          ...(csp.schemerId !== undefined ? { schemerId: (csp.schemerId as string).trim() } : {}),
          ...(csp.method !== undefined ? { method: csp.method as CounterSchemerMethod } : {}),
          ...(csp.silverGift !== undefined ? { silverGift: csp.silverGift as number } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.gestate_helper_mech !== undefined && parsed.gestate_helper_mech !== null) {
    const ghm = parsed.gestate_helper_mech;
    if (
      typeof ghm === 'string' &&
      (VALID_LEADER_HELPER_MECH_KINDS as readonly string[]).includes(ghm)
    ) {
      directives.gestate_helper_mech = ghm as LeaderHelperMechKind;
      hasAny = true;
    } else if (isPlainObject(ghm)) {
      const validKeysOnly = Object.keys(ghm).every(k => k === 'kind');
      const validKind =
        typeof ghm.kind === 'string' &&
        (VALID_LEADER_HELPER_MECH_KINDS as readonly string[]).includes(ghm.kind);
      if (validKeysOnly && validKind) {
        directives.gestate_helper_mech = { kind: ghm.kind as LeaderHelperMechKind };
        hasAny = true;
      }
    }
  }

  // Wave 41 strictly validated Leader-only Strategic Siege directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.fire_counter_battery !== undefined && parsed.fire_counter_battery !== null) {
    const fcb = parsed.fire_counter_battery;
    if (fcb === true) {
      directives.fire_counter_battery = true;
      hasAny = true;
    } else if (
      typeof fcb === 'string' &&
      isValidCounterBatteryShellKind(fcb)
    ) {
      directives.fire_counter_battery = fcb;
      hasAny = true;
    } else if (isPlainObject(fcb)) {
      const validKeysOnly = Object.keys(fcb).every(
        k => k === 'shellKind' || k === 'shellCount',
      );
      const validKind =
        fcb.shellKind === undefined ||
        (typeof fcb.shellKind === 'string' && isValidCounterBatteryShellKind(fcb.shellKind));
      const validCount =
        fcb.shellCount === undefined ||
        (typeof fcb.shellCount === 'number' &&
          Number.isInteger(fcb.shellCount) &&
          fcb.shellCount >= 1 &&
          fcb.shellCount <= LEADER_COUNTER_BATTERY_MAX_SHELLS);
      if (validKeysOnly && validKind && validCount) {
        directives.fire_counter_battery = {
          ...(fcb.shellKind !== undefined ? { shellKind: fcb.shellKind as SiegeShellKind } : {}),
          ...(fcb.shellCount !== undefined ? { shellCount: fcb.shellCount as number } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.order_siege_sortie !== undefined && parsed.order_siege_sortie !== null) {
    const oss = parsed.order_siege_sortie;
    if (oss === true) {
      directives.order_siege_sortie = true;
      hasAny = true;
    } else if (isPlainObject(oss)) {
      const validKeysOnly = Object.keys(oss).every(k => k === 'squadSize');
      const validSquad =
        oss.squadSize === undefined ||
        (typeof oss.squadSize === 'number' &&
          Number.isInteger(oss.squadSize) &&
          oss.squadSize >= LEADER_SIEGE_SORTIE_MIN_CREW &&
          oss.squadSize <= LEADER_SIEGE_SORTIE_MAX_SQUAD);
      if (validKeysOnly && validSquad) {
        directives.order_siege_sortie = {
          ...(oss.squadSize !== undefined ? { squadSize: oss.squadSize as number } : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 44 strictly validated Leader-only Innovation & Dynasty directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.fund_innovation !== undefined && parsed.fund_innovation !== null) {
    const fi = parsed.fund_innovation;
    if (fi === true) {
      directives.fund_innovation = true;
      hasAny = true;
    } else if (typeof fi === 'string' && isValidInnovationSlug(fi, secretToBlock)) {
      directives.fund_innovation = fi.trim();
      hasAny = true;
    } else if (isPlainObject(fi)) {
      const validKeysOnly = Object.keys(fi).every(k => k === 'innovationId');
      const validId =
        fi.innovationId === undefined || isValidInnovationSlug(fi.innovationId, secretToBlock);
      if (validKeysOnly && validId) {
        directives.fund_innovation = {
          ...(typeof fi.innovationId === 'string' ? { innovationId: fi.innovationId.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.sponsor_schooling !== undefined && parsed.sponsor_schooling !== null) {
    const ss = parsed.sponsor_schooling;
    if (ss === true) {
      directives.sponsor_schooling = true;
      hasAny = true;
    } else if (isPlainObject(ss)) {
      const validKeysOnly = Object.keys(ss).every(k => k === 'childId');
      const validChild = ss.childId === undefined || isValidChildSlug(ss.childId, secretToBlock);
      if (validKeysOnly && validChild) {
        directives.sponsor_schooling = {
          ...(typeof ss.childId === 'string' ? { childId: ss.childId.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.propose_frontier_doctrine !== undefined && parsed.propose_frontier_doctrine !== null) {
    const pfd = parsed.propose_frontier_doctrine;
    if (pfd === true) {
      directives.propose_frontier_doctrine = true;
      hasAny = true;
    } else if (typeof pfd === 'string') {
      if (isValidFrontierDomain(pfd)) {
        directives.propose_frontier_doctrine = pfd;
        hasAny = true;
      } else if (isValidExperimentalInnovationId(pfd)) {
        directives.propose_frontier_doctrine = pfd;
        hasAny = true;
      }
    } else if (isPlainObject(pfd)) {
      const validKeysOnly = Object.keys(pfd).every(k => k === 'domain' || k === 'innovationId');
      const validDomain = pfd.domain === undefined || isValidFrontierDomain(pfd.domain);
      const validInnov =
        pfd.innovationId === undefined || isValidExperimentalInnovationId(pfd.innovationId);
      if (validKeysOnly && validDomain && validInnov) {
        directives.propose_frontier_doctrine = {
          ...(pfd.domain !== undefined ? { domain: pfd.domain as FrontierDomain } : {}),
          ...(pfd.innovationId !== undefined
            ? { innovationId: pfd.innovationId as InnovationId }
            : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 49 strictly validated Leader-only Alien Forge, Masterplan City & Schoolhouse directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.commission_alien_forge !== undefined && parsed.commission_alien_forge !== null) {
    const caf = parsed.commission_alien_forge;
    if (caf === true) {
      directives.commission_alien_forge = true;
      hasAny = true;
    } else if (isValidAlienEquipmentId(caf)) {
      directives.commission_alien_forge = caf;
      hasAny = true;
    } else if (isPlainObject(caf)) {
      const validKeysOnly = Object.keys(caf).every(k => k === 'itemId');
      const validItem = caf.itemId === undefined || isValidAlienEquipmentId(caf.itemId);
      if (validKeysOnly && validItem) {
        directives.commission_alien_forge = {
          ...(caf.itemId !== undefined ? { itemId: caf.itemId as AlienEquipmentId } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.expand_city_avenues !== undefined && parsed.expand_city_avenues !== null) {
    const eca = parsed.expand_city_avenues;
    if (eca === true) {
      directives.expand_city_avenues = true;
      hasAny = true;
    } else if (isPlainObject(eca)) {
      const validKeysOnly = Object.keys(eca).every(k => k === 'maxTiles');
      const validCap =
        eca.maxTiles === undefined ||
        (typeof eca.maxTiles === 'number' &&
          Number.isInteger(eca.maxTiles) &&
          eca.maxTiles >= 1 &&
          eca.maxTiles <= LEADER_EXPAND_AVENUES_MAX_TILES);
      if (validKeysOnly && validCap) {
        directives.expand_city_avenues = {
          ...(eca.maxTiles !== undefined ? { maxTiles: eca.maxTiles as number } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.sponsor_schoolhouse_fest !== undefined && parsed.sponsor_schoolhouse_fest !== null) {
    const ssf = parsed.sponsor_schoolhouse_fest;
    if (ssf === true) {
      directives.sponsor_schoolhouse_fest = true;
      hasAny = true;
    } else if (isPlainObject(ssf)) {
      const validKeysOnly = Object.keys(ssf).every(k => k === 'childId');
      const validChild = ssf.childId === undefined || isValidChildSlug(ssf.childId, secretToBlock);
      if (validKeysOnly && validChild) {
        directives.sponsor_schoolhouse_fest = {
          ...(typeof ssf.childId === 'string' ? { childId: ssf.childId.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 50 strictly validated Leader-only Frontier Daughter Colony directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.found_daughter_colony !== undefined && parsed.found_daughter_colony !== null) {
    const fdc = parsed.found_daughter_colony;
    if (fdc === true) {
      directives.found_daughter_colony = true;
      hasAny = true;
    } else if (isValidDaughterSpecialization(fdc)) {
      directives.found_daughter_colony = fdc;
      hasAny = true;
    } else if (isPlainObject(fdc)) {
      const validKeysOnly = Object.keys(fdc).every(k => k === 'specialization');
      const validSpec =
        fdc.specialization === undefined || isValidDaughterSpecialization(fdc.specialization);
      if (validKeysOnly && validSpec) {
        directives.found_daughter_colony = {
          ...(fdc.specialization !== undefined
            ? { specialization: fdc.specialization as DaughterColonySpecialization }
            : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.reinforce_daughter_colony !== undefined && parsed.reinforce_daughter_colony !== null) {
    const rdc = parsed.reinforce_daughter_colony;
    if (rdc === true) {
      directives.reinforce_daughter_colony = true;
      hasAny = true;
    } else if (isValidDaughterColonyId(rdc, secretToBlock)) {
      directives.reinforce_daughter_colony = rdc.trim();
      hasAny = true;
    } else if (isPlainObject(rdc)) {
      const validKeysOnly = Object.keys(rdc).every(k => k === 'colonyId');
      const validId =
        rdc.colonyId === undefined || isValidDaughterColonyId(rdc.colonyId, secretToBlock);
      if (validKeysOnly && validId) {
        directives.reinforce_daughter_colony = {
          ...(typeof rdc.colonyId === 'string' ? { colonyId: rdc.colonyId.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 53 strictly validated Leader-only Rival Geopolitics & Town Festival directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.convene_peace_summit !== undefined && parsed.convene_peace_summit !== null) {
    const cps = parsed.convene_peace_summit;
    if (cps === true) {
      directives.convene_peace_summit = true;
      hasAny = true;
    } else if (isValidRivalEmpireId(cps)) {
      directives.convene_peace_summit = cps;
      hasAny = true;
    } else if (isPlainObject(cps)) {
      const validKeysOnly = Object.keys(cps).every(k => k === 'empireId');
      const validEmp = cps.empireId === undefined || isValidRivalEmpireId(cps.empireId);
      if (validKeysOnly && validEmp) {
        directives.convene_peace_summit = {
          ...(cps.empireId !== undefined ? { empireId: cps.empireId as RivalEmpireId } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.counter_crusade_envoy !== undefined && parsed.counter_crusade_envoy !== null) {
    const cce = parsed.counter_crusade_envoy;
    if (cce === true) {
      directives.counter_crusade_envoy = true;
      hasAny = true;
    } else if (cce === 'missionary' || cce === 'coalition') {
      directives.counter_crusade_envoy = cce;
      hasAny = true;
    } else if (isValidRivalEmpireId(cce)) {
      directives.counter_crusade_envoy = cce;
      hasAny = true;
    } else if (isPlainObject(cce)) {
      const validKeysOnly = Object.keys(cce).every(
        k => k === 'mode' || k === 'empireId' || k === 'approach',
      );
      const validMode =
        cce.mode === undefined ||
        cce.mode === 'auto' ||
        cce.mode === 'missionary' ||
        cce.mode === 'coalition';
      const validEmp = cce.empireId === undefined || isValidRivalEmpireId(cce.empireId);
      const validApproach =
        cce.approach === undefined || isValidMissionaryResponseMode(cce.approach);
      if (validKeysOnly && validMode && validEmp && validApproach) {
        directives.counter_crusade_envoy = {
          ...(cce.mode !== undefined
            ? { mode: cce.mode as 'auto' | 'missionary' | 'coalition' }
            : {}),
          ...(cce.empireId !== undefined ? { empireId: cce.empireId as RivalEmpireId } : {}),
          ...(cce.approach !== undefined
            ? { approach: cce.approach as MissionaryResponseMode }
            : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.host_town_festival !== undefined && parsed.host_town_festival !== null) {
    const htf = parsed.host_town_festival;
    if (htf === true) {
      directives.host_town_festival = true;
      hasAny = true;
    } else if (isValidTownFestivalId(htf)) {
      directives.host_town_festival = htf;
      hasAny = true;
    } else if (isPlainObject(htf)) {
      const validKeysOnly = Object.keys(htf).every(k => k === 'festivalId');
      const validFest = htf.festivalId === undefined || isValidTownFestivalId(htf.festivalId);
      if (validKeysOnly && validFest) {
        directives.host_town_festival = {
          ...(htf.festivalId !== undefined ? { festivalId: htf.festivalId as TownFestivalId } : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 62 strictly validated Leader-only Medical Outbreak, Bionic Surgery & Joy Variety directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.tend_disease_outbreak !== undefined && parsed.tend_disease_outbreak !== null) {
    const tdo = parsed.tend_disease_outbreak;
    if (tdo === true) {
      directives.tend_disease_outbreak = true;
      hasAny = true;
    } else if (isValidDiseaseId(tdo)) {
      directives.tend_disease_outbreak = tdo;
      hasAny = true;
    } else if (isPlainObject(tdo)) {
      const validKeysOnly = Object.keys(tdo).every(
        k => k === 'colonistId' || k === 'colonistName' || k === 'diseaseId' || k === 'medicineTier',
      );
      const validCid =
        tdo.colonistId === undefined || isSafeCouncilString(tdo.colonistId, 1, 32, secretToBlock);
      const validCname =
        tdo.colonistName === undefined || isSafeCouncilString(tdo.colonistName, 1, 32, secretToBlock);
      const validDid = tdo.diseaseId === undefined || isValidDiseaseId(tdo.diseaseId);
      const validMed = tdo.medicineTier === undefined || isValidMedicineTier(tdo.medicineTier);
      if (validKeysOnly && validCid && validCname && validDid && validMed) {
        directives.tend_disease_outbreak = {
          ...(typeof tdo.colonistId === 'string' ? { colonistId: tdo.colonistId.trim() } : {}),
          ...(typeof tdo.colonistName === 'string' ? { colonistName: tdo.colonistName.trim() } : {}),
          ...(isValidDiseaseId(tdo.diseaseId) ? { diseaseId: tdo.diseaseId } : {}),
          ...(isValidMedicineTier(tdo.medicineTier) ? { medicineTier: tdo.medicineTier } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.commission_bionic_implant !== undefined && parsed.commission_bionic_implant !== null) {
    const cbi = parsed.commission_bionic_implant;
    if (cbi === true) {
      directives.commission_bionic_implant = true;
      hasAny = true;
    } else if (isValidBionicImplantId(cbi)) {
      directives.commission_bionic_implant = cbi;
      hasAny = true;
    } else if (isPlainObject(cbi)) {
      const validKeysOnly = Object.keys(cbi).every(
        k => k === 'implantId' || k === 'colonistId' || k === 'colonistName',
      );
      const validImp = cbi.implantId === undefined || isValidBionicImplantId(cbi.implantId);
      const validCid =
        cbi.colonistId === undefined || isSafeCouncilString(cbi.colonistId, 1, 32, secretToBlock);
      const validCname =
        cbi.colonistName === undefined || isSafeCouncilString(cbi.colonistName, 1, 32, secretToBlock);
      if (validKeysOnly && validImp && validCid && validCname) {
        directives.commission_bionic_implant = {
          ...(isValidBionicImplantId(cbi.implantId) ? { implantId: cbi.implantId } : {}),
          ...(typeof cbi.colonistId === 'string' ? { colonistId: cbi.colonistId.trim() } : {}),
          ...(typeof cbi.colonistName === 'string' ? { colonistName: cbi.colonistName.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.launch_joy_variety_drive !== undefined && parsed.launch_joy_variety_drive !== null) {
    const ljv = parsed.launch_joy_variety_drive;
    if (ljv === true) {
      directives.launch_joy_variety_drive = true;
      hasAny = true;
    } else if (isValidJoyKind(ljv)) {
      directives.launch_joy_variety_drive = ljv;
      hasAny = true;
    } else if (isPlainObject(ljv)) {
      const validKeysOnly = Object.keys(ljv).every(k => k === 'joyKind');
      const validKind = ljv.joyKind === undefined || isValidJoyKind(ljv.joyKind);
      if (validKeysOnly && validKind) {
        directives.launch_joy_variety_drive = {
          ...(isValidJoyKind(ljv.joyKind) ? { joyKind: ljv.joyKind } : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 63 strictly validated Leader-only Crop Blight Quarantine, Animal Training & World Quest Caravan directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.quarantine_crop_blight !== undefined && parsed.quarantine_crop_blight !== null) {
    const qcb = parsed.quarantine_crop_blight;
    if (qcb === true) {
      directives.quarantine_crop_blight = true;
      hasAny = true;
    } else if (isValidCropId(qcb)) {
      directives.quarantine_crop_blight = qcb;
      hasAny = true;
    } else if (isPlainObject(qcb)) {
      const validKeysOnly = Object.keys(qcb).every(
        k => k === 'plotId' || k === 'cropId' || k === 'allBlighted',
      );
      const validPid = qcb.plotId === undefined || isSafeCouncilString(qcb.plotId, 1, 32, secretToBlock);
      const validCid = qcb.cropId === undefined || isValidCropId(qcb.cropId);
      const validAll = qcb.allBlighted === undefined || typeof qcb.allBlighted === 'boolean';
      if (validKeysOnly && validPid && validCid && validAll) {
        directives.quarantine_crop_blight = {
          ...(typeof qcb.plotId === 'string' ? { plotId: qcb.plotId.trim() } : {}),
          ...(isValidCropId(qcb.cropId) ? { cropId: qcb.cropId } : {}),
          ...(typeof qcb.allBlighted === 'boolean' ? { allBlighted: qcb.allBlighted } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.train_colony_animal !== undefined && parsed.train_colony_animal !== null) {
    const tca = parsed.train_colony_animal;
    if (tca === true) {
      directives.train_colony_animal = true;
      hasAny = true;
    } else if (isValidAnimalTrainingSkill(tca)) {
      directives.train_colony_animal = tca;
      hasAny = true;
    } else if (isValidAnimalSpeciesId(tca)) {
      directives.train_colony_animal = tca;
      hasAny = true;
    } else if (isPlainObject(tca)) {
      const validKeysOnly = Object.keys(tca).every(
        k =>
          k === 'animalId' ||
          k === 'animalName' ||
          k === 'speciesId' ||
          k === 'skill' ||
          k === 'handlerName',
      );
      const validAid = tca.animalId === undefined || isSafeCouncilString(tca.animalId, 1, 32, secretToBlock);
      const validAname =
        tca.animalName === undefined || isSafeCouncilString(tca.animalName, 1, 32, secretToBlock);
      const validSp = tca.speciesId === undefined || isValidAnimalSpeciesId(tca.speciesId);
      const validSk = tca.skill === undefined || isValidAnimalTrainingSkill(tca.skill);
      const validHname =
        tca.handlerName === undefined || isSafeCouncilString(tca.handlerName, 1, 32, secretToBlock);
      if (validKeysOnly && validAid && validAname && validSp && validSk && validHname) {
        directives.train_colony_animal = {
          ...(typeof tca.animalId === 'string' ? { animalId: tca.animalId.trim() } : {}),
          ...(typeof tca.animalName === 'string' ? { animalName: tca.animalName.trim() } : {}),
          ...(isValidAnimalSpeciesId(tca.speciesId) ? { speciesId: tca.speciesId } : {}),
          ...(isValidAnimalTrainingSkill(tca.skill) ? { skill: tca.skill } : {}),
          ...(typeof tca.handlerName === 'string' ? { handlerName: tca.handlerName.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.dispatch_quest_caravan !== undefined && parsed.dispatch_quest_caravan !== null) {
    const dqc = parsed.dispatch_quest_caravan;
    if (dqc === true) {
      directives.dispatch_quest_caravan = true;
      hasAny = true;
    } else if (isValidWorldQuestType(dqc)) {
      directives.dispatch_quest_caravan = dqc;
      hasAny = true;
    } else if (isPlainObject(dqc)) {
      const validKeysOnly = Object.keys(dqc).every(
        k =>
          k === 'questId' ||
          k === 'questType' ||
          k === 'colonistCount' ||
          k === 'animalIds' ||
          k === 'mealsPacked' ||
          k === 'silver' ||
          k === 'extraCargoKg',
      );
      const validQid = dqc.questId === undefined || isSafeCouncilString(dqc.questId, 1, 32, secretToBlock);
      const validQt = dqc.questType === undefined || isValidWorldQuestType(dqc.questType);
      const validCc =
        dqc.colonistCount === undefined ||
        (typeof dqc.colonistCount === 'number' &&
          Number.isInteger(dqc.colonistCount) &&
          dqc.colonistCount >= 1 &&
          dqc.colonistCount <= 8);
      const validAids =
        dqc.animalIds === undefined ||
        (Array.isArray(dqc.animalIds) &&
          dqc.animalIds.length <= 6 &&
          dqc.animalIds.every(id => isSafeCouncilString(id, 1, 32, secretToBlock)));
      const validMeals =
        dqc.mealsPacked === undefined ||
        (typeof dqc.mealsPacked === 'number' &&
          Number.isInteger(dqc.mealsPacked) &&
          dqc.mealsPacked >= 1 &&
          dqc.mealsPacked <= 200);
      const validSilv =
        dqc.silver === undefined ||
        (typeof dqc.silver === 'number' &&
          Number.isFinite(dqc.silver) &&
          dqc.silver >= 0 &&
          dqc.silver <= 50000);
      const validExtraKg =
        dqc.extraCargoKg === undefined ||
        (typeof dqc.extraCargoKg === 'number' &&
          Number.isFinite(dqc.extraCargoKg) &&
          dqc.extraCargoKg >= 0 &&
          dqc.extraCargoKg <= 2000);
      if (validKeysOnly && validQid && validQt && validCc && validAids && validMeals && validSilv && validExtraKg) {
        directives.dispatch_quest_caravan = {
          ...(typeof dqc.questId === 'string' ? { questId: dqc.questId.trim() } : {}),
          ...(isValidWorldQuestType(dqc.questType) ? { questType: dqc.questType } : {}),
          ...(typeof dqc.colonistCount === 'number' ? { colonistCount: Math.floor(dqc.colonistCount) } : {}),
          ...(Array.isArray(dqc.animalIds) ? { animalIds: dqc.animalIds.map(id => String(id).trim()) } : {}),
          ...(typeof dqc.mealsPacked === 'number' ? { mealsPacked: Math.floor(dqc.mealsPacked) } : {}),
          ...(typeof dqc.silver === 'number' ? { silver: Math.floor(dqc.silver) } : {}),
          ...(typeof dqc.extraCargoKg === 'number'
            ? { extraCargoKg: Math.round(dqc.extraCargoKg * 100) / 100 }
            : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 65 strictly validated Leader-only Mechanoid Cluster EMP, Imperial Bestowing & Tactical Psycast directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.emp_strike_mech_cluster !== undefined && parsed.emp_strike_mech_cluster !== null) {
    const emp = parsed.emp_strike_mech_cluster;
    if (emp === true) {
      directives.emp_strike_mech_cluster = true;
      hasAny = true;
    } else if (isValidEmpDeliveryMode(emp)) {
      directives.emp_strike_mech_cluster = emp;
      hasAny = true;
    } else if (isPlainObject(emp)) {
      const validKeysOnly = Object.keys(emp).every(k => k === 'clusterId' || k === 'deliveryMode');
      const validCid = emp.clusterId === undefined || isSafeCouncilString(emp.clusterId, 1, 32, secretToBlock);
      const validMode = emp.deliveryMode === undefined || isValidEmpDeliveryMode(emp.deliveryMode);
      if (validKeysOnly && validCid && validMode) {
        directives.emp_strike_mech_cluster = {
          ...(typeof emp.clusterId === 'string' ? { clusterId: emp.clusterId.trim() } : {}),
          ...(isValidEmpDeliveryMode(emp.deliveryMode) ? { deliveryMode: emp.deliveryMode } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.bestow_imperial_title !== undefined && parsed.bestow_imperial_title !== null) {
    const bit = parsed.bestow_imperial_title;
    if (bit === true) {
      directives.bestow_imperial_title = true;
      hasAny = true;
    } else if (bit === 'ceremony' || bit === 'tribute_silver') {
      directives.bestow_imperial_title = bit;
      hasAny = true;
    } else if (isPlainObject(bit)) {
      const validKeysOnly = Object.keys(bit).every(
        k => k === 'colonistId' || k === 'colonistName' || k === 'mode' || k === 'silverTribute',
      );
      const validCid = bit.colonistId === undefined || isSafeCouncilString(bit.colonistId, 1, 32, secretToBlock);
      const validCname =
        bit.colonistName === undefined || isSafeCouncilString(bit.colonistName, 1, 32, secretToBlock);
      const validMode = bit.mode === undefined || bit.mode === 'ceremony' || bit.mode === 'tribute_silver';
      const validTrib =
        bit.silverTribute === undefined ||
        (typeof bit.silverTribute === 'number' &&
          Number.isInteger(bit.silverTribute) &&
          bit.silverTribute >= 1 &&
          bit.silverTribute <= 50000);
      if (validKeysOnly && validCid && validCname && validMode && validTrib) {
        directives.bestow_imperial_title = {
          ...(typeof bit.colonistId === 'string' ? { colonistId: bit.colonistId.trim() } : {}),
          ...(typeof bit.colonistName === 'string' ? { colonistName: bit.colonistName.trim() } : {}),
          ...(bit.mode === 'ceremony' || bit.mode === 'tribute_silver' ? { mode: bit.mode } : {}),
          ...(typeof bit.silverTribute === 'number' ? { silverTribute: Math.floor(bit.silverTribute) } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.cast_tactical_psycast !== undefined && parsed.cast_tactical_psycast !== null) {
    const ctp = parsed.cast_tactical_psycast;
    if (ctp === true) {
      directives.cast_tactical_psycast = true;
      hasAny = true;
    } else if (isValidPsycastId(ctp)) {
      directives.cast_tactical_psycast = ctp;
      hasAny = true;
    } else if (isPlainObject(ctp)) {
      const validKeysOnly = Object.keys(ctp).every(
        k =>
          k === 'colonistId' ||
          k === 'colonistName' ||
          k === 'psycastId' ||
          k === 'targetLabel' ||
          k === 'enforceHeatLimiter',
      );
      const validCid = ctp.colonistId === undefined || isSafeCouncilString(ctp.colonistId, 1, 32, secretToBlock);
      const validCname =
        ctp.colonistName === undefined || isSafeCouncilString(ctp.colonistName, 1, 32, secretToBlock);
      const validPid = ctp.psycastId === undefined || isValidPsycastId(ctp.psycastId);
      const validTgt =
        ctp.targetLabel === undefined || isSafeCouncilString(ctp.targetLabel, 1, 28, secretToBlock);
      const validLim = ctp.enforceHeatLimiter === undefined || typeof ctp.enforceHeatLimiter === 'boolean';
      if (validKeysOnly && validCid && validCname && validPid && validTgt && validLim) {
        directives.cast_tactical_psycast = {
          ...(typeof ctp.colonistId === 'string' ? { colonistId: ctp.colonistId.trim() } : {}),
          ...(typeof ctp.colonistName === 'string' ? { colonistName: ctp.colonistName.trim() } : {}),
          ...(isValidPsycastId(ctp.psycastId) ? { psycastId: ctp.psycastId } : {}),
          ...(typeof ctp.targetLabel === 'string' ? { targetLabel: ctp.targetLabel.trim() } : {}),
          ...(typeof ctp.enforceHeatLimiter === 'boolean'
            ? { enforceHeatLimiter: ctp.enforceHeatLimiter }
            : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 66 strictly validated Leader-only Combat Mech Gestation, Wastepack Atomizer & Ideology Altar Ritual directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.gestate_combat_mech !== undefined && parsed.gestate_combat_mech !== null) {
    const gcm = parsed.gestate_combat_mech;
    if (gcm === true) {
      directives.gestate_combat_mech = true;
      hasAny = true;
    } else if (isValidCombatMechTypeId(gcm)) {
      directives.gestate_combat_mech = gcm;
      hasAny = true;
    } else if (isPlainObject(gcm)) {
      const validKeysOnly = Object.keys(gcm).every(
        k => k === 'mechType' || k === 'mechanitorId' || k === 'mechanitorName' || k === 'mechName',
      );
      const validType = gcm.mechType === undefined || isValidCombatMechTypeId(gcm.mechType);
      const validMid =
        gcm.mechanitorId === undefined || isSafeCouncilString(gcm.mechanitorId, 1, 32, secretToBlock);
      const validMname =
        gcm.mechanitorName === undefined || isSafeCouncilString(gcm.mechanitorName, 1, 32, secretToBlock);
      const validName =
        gcm.mechName === undefined || isSafeCouncilString(gcm.mechName, 1, 18, secretToBlock);
      if (validKeysOnly && validType && validMid && validMname && validName) {
        directives.gestate_combat_mech = {
          ...(isValidCombatMechTypeId(gcm.mechType) ? { mechType: gcm.mechType } : {}),
          ...(typeof gcm.mechanitorId === 'string' ? { mechanitorId: gcm.mechanitorId.trim() } : {}),
          ...(typeof gcm.mechanitorName === 'string' ? { mechanitorName: gcm.mechanitorName.trim() } : {}),
          ...(typeof gcm.mechName === 'string' ? { mechName: gcm.mechName.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.atomize_toxic_wastepacks !== undefined && parsed.atomize_toxic_wastepacks !== null) {
    const atw = parsed.atomize_toxic_wastepacks;
    if (atw === true) {
      directives.atomize_toxic_wastepacks = true;
      hasAny = true;
    } else if (typeof atw === 'number' && Number.isInteger(atw) && atw >= 1 && atw <= 50) {
      directives.atomize_toxic_wastepacks = atw;
      hasAny = true;
    } else if (isPlainObject(atw)) {
      const validKeysOnly = Object.keys(atw).every(k => k === 'count' || k === 'bagPollution');
      const validCnt =
        atw.count === undefined ||
        (typeof atw.count === 'number' && Number.isInteger(atw.count) && atw.count >= 1 && atw.count <= 50);
      const validBag = atw.bagPollution === undefined || typeof atw.bagPollution === 'boolean';
      if (validKeysOnly && validCnt && validBag) {
        directives.atomize_toxic_wastepacks = {
          ...(typeof atw.count === 'number' ? { count: Math.floor(atw.count) } : {}),
          ...(typeof atw.bagPollution === 'boolean' ? { bagPollution: atw.bagPollution } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.host_ideology_ritual !== undefined && parsed.host_ideology_ritual !== null) {
    const hir = parsed.host_ideology_ritual;
    if (hir === true) {
      directives.host_ideology_ritual = true;
      hasAny = true;
    } else if (isValidIdeologyRitualId(hir)) {
      directives.host_ideology_ritual = hir;
      hasAny = true;
    } else if (isPlainObject(hir)) {
      const validKeysOnly = Object.keys(hir).every(
        k => k === 'ritualId' || k === 'targetDissenterId' || k === 'targetDissenterName',
      );
      const validRid = hir.ritualId === undefined || isValidIdeologyRitualId(hir.ritualId);
      const validDid =
        hir.targetDissenterId === undefined ||
        isSafeCouncilString(hir.targetDissenterId, 1, 32, secretToBlock);
      const validDname =
        hir.targetDissenterName === undefined ||
        isSafeCouncilString(hir.targetDissenterName, 1, 32, secretToBlock);
      if (validKeysOnly && validRid && validDid && validDname) {
        directives.host_ideology_ritual = {
          ...(isValidIdeologyRitualId(hir.ritualId) ? { ritualId: hir.ritualId } : {}),
          ...(typeof hir.targetDissenterId === 'string'
            ? { targetDissenterId: hir.targetDissenterId.trim() }
            : {}),
          ...(typeof hir.targetDissenterName === 'string'
            ? { targetDissenterName: hir.targetDissenterName.trim() }
            : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 68 strictly validated Leader-only Mechanoid Boss Summon, Psychic Ward Consecration & Sim Proposal Governance directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.summon_mechanoid_boss !== undefined && parsed.summon_mechanoid_boss !== null) {
    const smb = parsed.summon_mechanoid_boss;
    if (smb === true) {
      directives.summon_mechanoid_boss = true;
      hasAny = true;
    } else if (isValidMechanoidBossId(smb)) {
      directives.summon_mechanoid_boss = smb;
      hasAny = true;
    } else if (isPlainObject(smb)) {
      const validKeysOnly = Object.keys(smb).every(
        k => k === 'bossId' || k === 'mechanitorId' || k === 'mechanitorName',
      );
      const validBid = smb.bossId === undefined || isValidMechanoidBossId(smb.bossId);
      const validMid =
        smb.mechanitorId === undefined || isSafeCouncilString(smb.mechanitorId, 1, 32, secretToBlock);
      const validMname =
        smb.mechanitorName === undefined || isSafeCouncilString(smb.mechanitorName, 1, 32, secretToBlock);
      if (validKeysOnly && validBid && validMid && validMname) {
        directives.summon_mechanoid_boss = {
          ...(isValidMechanoidBossId(smb.bossId) ? { bossId: smb.bossId } : {}),
          ...(typeof smb.mechanitorId === 'string' ? { mechanitorId: smb.mechanitorId.trim() } : {}),
          ...(typeof smb.mechanitorName === 'string' ? { mechanitorName: smb.mechanitorName.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.consecrate_psychic_ward !== undefined && parsed.consecrate_psychic_ward !== null) {
    const cpw = parsed.consecrate_psychic_ward;
    if (cpw === true) {
      directives.consecrate_psychic_ward = true;
      hasAny = true;
    } else if (isPlainObject(cpw)) {
      const validKeysOnly = Object.keys(cpw).every(
        k => k === 'moralGuideId' || k === 'moralGuideName',
      );
      const validGid =
        cpw.moralGuideId === undefined || isSafeCouncilString(cpw.moralGuideId, 1, 32, secretToBlock);
      const validGname =
        cpw.moralGuideName === undefined || isSafeCouncilString(cpw.moralGuideName, 1, 32, secretToBlock);
      if (validKeysOnly && validGid && validGname) {
        directives.consecrate_psychic_ward = {
          ...(typeof cpw.moralGuideId === 'string' ? { moralGuideId: cpw.moralGuideId.trim() } : {}),
          ...(typeof cpw.moralGuideName === 'string' ? { moralGuideName: cpw.moralGuideName.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.resolve_sim_proposal !== undefined && parsed.resolve_sim_proposal !== null) {
    const rsp = parsed.resolve_sim_proposal;
    if (isValidLeaderSimProposalDecision(rsp)) {
      directives.resolve_sim_proposal = rsp;
      hasAny = true;
    } else if (isPlainObject(rsp)) {
      const validKeysOnly = Object.keys(rsp).every(k => k === 'decision' || k === 'proposalId');
      const validDec = isValidLeaderSimProposalDecision(rsp.decision);
      const validPid =
        rsp.proposalId === undefined || isSafeCouncilString(rsp.proposalId, 1, 24, secretToBlock);
      if (validKeysOnly && validDec && validPid) {
        directives.resolve_sim_proposal = {
          decision: rsp.decision as LeaderSimProposalDecision,
          ...(typeof rsp.proposalId === 'string' ? { proposalId: rsp.proposalId.trim() } : {}),
        };
        hasAny = true;
      }
    }
  }

  // Wave 69 strictly validated Leader-only Multi-Era Architectural Evolution directives (safe non-throwing ignore on invalid/secret payloads).
  if (parsed.upgrade_architectural_tier !== undefined && parsed.upgrade_architectural_tier !== null) {
    const uat = parsed.upgrade_architectural_tier;
    if (uat === true) {
      directives.upgrade_architectural_tier = true;
      hasAny = true;
    } else if (isValidMultiEraMaterialTierId(uat)) {
      directives.upgrade_architectural_tier = uat;
      hasAny = true;
    } else if (isPlainObject(uat)) {
      const validKeysOnly = Object.keys(uat).every(k => k === 'targetTier' || k === 'tileCount');
      const validTier = uat.targetTier === undefined || isValidMultiEraMaterialTierId(uat.targetTier);
      const validTiles =
        uat.tileCount === undefined ||
        (typeof uat.tileCount === 'number' &&
          Number.isSafeInteger(uat.tileCount) &&
          uat.tileCount >= 1 &&
          uat.tileCount <= 200);
      if (validKeysOnly && validTier && validTiles) {
        directives.upgrade_architectural_tier = {
          ...(isValidMultiEraMaterialTierId(uat.targetTier) ? { targetTier: uat.targetTier } : {}),
          ...(typeof uat.tileCount === 'number' ? { tileCount: uat.tileCount } : {}),
        };
        hasAny = true;
      }
    }
  }

  if (parsed.commission_megastructure_wing !== undefined && parsed.commission_megastructure_wing !== null) {
    const cmw = parsed.commission_megastructure_wing;
    if (cmw === true) {
      directives.commission_megastructure_wing = true;
      hasAny = true;
    } else {
      const normDirect = normalizeLeaderCivilizationWingId(cmw);
      if (normDirect) {
        directives.commission_megastructure_wing = normDirect;
        hasAny = true;
      } else if (isPlainObject(cmw)) {
        const validKeysOnly = Object.keys(cmw).every(k => k === 'wingId');
        const normObj = cmw.wingId === undefined ? null : normalizeLeaderCivilizationWingId(cmw.wingId);
        const validWid = cmw.wingId === undefined || normObj !== null;
        if (validKeysOnly && validWid) {
          directives.commission_megastructure_wing = {
            ...(normObj ? { wingId: normObj } : {}),
          };
          hasAny = true;
        }
      }
    }
  }

  if (parsed.insulate_biome_rooms !== undefined && parsed.insulate_biome_rooms !== null) {
    const ibr = parsed.insulate_biome_rooms;
    if (ibr === true) {
      directives.insulate_biome_rooms = true;
      hasAny = true;
    } else if (typeof ibr === 'number' && Number.isSafeInteger(ibr) && ibr >= 1 && ibr <= 50) {
      directives.insulate_biome_rooms = ibr;
      hasAny = true;
    } else if (isPlainObject(ibr)) {
      const validKeysOnly = Object.keys(ibr).every(k => k === 'roomCount');
      const validRc =
        ibr.roomCount === undefined ||
        (typeof ibr.roomCount === 'number' &&
          Number.isSafeInteger(ibr.roomCount) &&
          ibr.roomCount >= 1 &&
          ibr.roomCount <= 50);
      if (validKeysOnly && validRc) {
        directives.insulate_biome_rooms = {
          ...(typeof ibr.roomCount === 'number' ? { roomCount: ibr.roomCount } : {}),
        };
        hasAny = true;
      }
    }
  }

  return hasAny ? directives : undefined;
}

function parseStrictCouncilVote(
  raw: string,
  count: number,
  secretToBlock?: string,
  role: 'leader' | 'crew' = 'leader',
): { choice: number; reason: string; directives?: LeaderCivDirectives; crewSpeech?: string } {
  const maxRawLen = role === 'leader' ? 1200 : 750;
  if (typeof raw !== 'string' || raw.length > maxRawLen) {
    throw new CouncilError('No usable suggestion received. Local AI continues.', 502);
  }
  const trimmed = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '').trim();
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed);
  } catch {
    throw new CouncilError('Malformed council JSON rejected. Local AI continues.', 502);
  }
  if (!isPlainObject(parsed)) {
    throw new CouncilError('Unexpected council payload rejected. Local AI continues.', 502);
  }
  const keys = Object.keys(parsed);
  if (!keys.includes('choice') || !keys.includes('reason')) {
    throw new CouncilError('Missing required fields in council reply rejected. Local AI continues.', 502);
  }
  if (role === 'crew') {
    if (keys.some(k => !ALLOWED_CREW_VOTE_KEYS.has(k))) {
      throw new CouncilError('Crew model may only return tactical choice, reason, and optional crew_speech. Local AI continues.', 502);
    }
  } else if (keys.some(k => !ALLOWED_LEADER_VOTE_KEYS.has(k))) {
    throw new CouncilError('Unexpected fields in council reply rejected. Local AI continues.', 502);
  }
  const choice = parsed.choice;
  const reason = parsed.reason;
  if (!Number.isSafeInteger(choice) || (choice as number) < 0 || (choice as number) >= count) {
    throw new CouncilError('Out-of-range council choice rejected. Local AI continues.', 502);
  }
  if (!isSafeCouncilString(reason, 4, 160, secretToBlock)) {
    throw new CouncilError('Unsafe council reason rejected. Local AI continues.', 502);
  }
  let crewSpeech: string | undefined;
  if (role === 'crew' && parsed.crew_speech !== undefined && parsed.crew_speech !== null) {
    if (!isSafeCouncilString(parsed.crew_speech, 2, 160, secretToBlock)) {
      throw new CouncilError('Unsafe crew_speech rejected. Local AI continues.', 502);
    }
    const cleanCrew = sanitizeSpeechBubbleText(
      stripInternalIds(parsed.crew_speech),
      95,
      secretToBlock ? [secretToBlock] : undefined,
    );
    if (cleanCrew.length < 2) {
      throw new CouncilError('Empty crew_speech rejected. Local AI continues.', 502);
    }
    crewSpeech = cleanCrew;
  }
  const directives = role === 'leader' ? parseLeaderDirectives(parsed, secretToBlock) : undefined;
  return {
    choice: choice as number,
    reason: reason.trim(),
    ...(directives ? { directives } : {}),
    ...(crewSpeech ? { crewSpeech } : {}),
  };
}

/** Provider-agnostic Leader -> Crew council orchestrator with strict anonymous brief snapshot and vote validation. */
export async function requestCouncilAdvice(
  config: {
    provider: CouncilProviderId;
    leaderModel: string;
    crewModel?: string;
    planning?: boolean;
    strategicReview?: boolean;
    civContext?: CivilizationContext;
    secretToBlock?: string;
  },
  brief: Brief,
  crewOptions: Profile[][] | undefined,
  infer: CouncilInfer,
  signal?: AbortSignal,
  reserve?: () => boolean,
): Promise<CouncilVoteResult> {
  if (!validCouncilModel(config.provider, config.leaderModel)) {
    throw new CouncilError('Selected leader model is not valid for this provider.', 422);
  }
  const useCrew = Boolean(config.crewModel && config.crewModel !== 'local');
  if (useCrew && !validCouncilModel(config.provider, config.crewModel)) {
    throw new CouncilError('Selected crew model is not valid for this provider.', 422);
  }
  const minOptions = config.strategicReview ? 1 : 2;
  if (!Array.isArray(brief.options) || brief.options.length < minOptions) {
    throw new CouncilError('At least two safe job options are required.', 422);
  }
  // Snapshot only anonymous scalar fields — never names, pawn IDs, or save state.
  const safeCiv = config.civContext ? sanitizeCivContextForPrompt(config.civContext, config.secretToBlock) : undefined;
  const safeBrief = {
    day: bounded(brief.day),
    crew: bounded(brief.crew, 9999, 1),
    meals: bounded(brief.meals),
    raw: bounded(brief.raw),
    wood: bounded(brief.wood),
    steel: bounded(brief.steel),
    ...(config.planning ? { planning: true } : {}),
    ...(config.strategicReview ? { strategicReview: true } : {}),
    options: brief.options.map(o => ({
      job: o.job,
      skill: bounded(o.skill, 20),
      priority: bounded(o.priority, 4, 1),
      count: bounded(o.count, 9999, 1),
    })),
    ...(safeCiv ? { civ: safeCiv } : {}),
  };
  const safeCrew = crewOptions?.map(row =>
    row.slice(0, 6).map(p => ({
      skill: bounded(p.skill, 20),
      priority: bounded(p.priority, 4, 1),
      rest: bounded(p.rest, 100),
      food: bounded(p.food, 100),
    })),
  );

  if (signal?.aborted) {
    const err = new CouncilError('Request cancelled.', 0);
    err.name = 'AbortError';
    throw err;
  }
  if (reserve && !reserve()) {
    throw new CouncilError('Council request limit reached.', 429);
  }

  const leaderInstructions =
    (config.strategicReview
      ? 'Civilization Leader Strategic Review: review active districts, auto-supply quotas, crew morale venues, charter edicts, colony festivals, private venues, Echo sister cities, regional market shifts & Artisan contracts, cultural traditions & public hearings, frontier relics, frontier family legacy, raider intel, and any pending storylet. Protect two meals per person and never spawn free items or override emergencies.'
      : config.planning
        ? 'Civilization Leader: set a standing multi-day colony work priority and optional safe civilizational directives using districts, thermal cellars, crew stress, bonds, storylets, inn guests, commissions, quotas, heirlooms, charter edicts, festivals, private venues, Echo sister cities, regional market shifts & Artisan contracts, cultural traditions & public hearings, frontier relics, family legacy, and raider intel.'
        : 'Civilization Leader: choose one routine job and optional safe civilizational directives. Protect two meals per person (two raw food make a meal). Priority 1 is highest. Never spawn free items or override emergencies.') +
    ' Return JSON only: {"choice":0,"reason":"short English reason"} plus optional safe fields: ' +
    '"district_focus":"production_hall|tavern|hearth_cafe|entertainment|fortify|balanced", ' +
    '"quota_priority":{"id":"tools|dressing|flour|weapons","action":"boost|tune","target":10}, ' +
    '"crew_morale_plan":{"venue":"tavern|hearth_cafe|entertainment|auto"}, ' +
    '"colony_edict":{"id":"open_hearth_hospitality|double_watch_shifts|guild_craft_standards|festival_charter","action":"enact|repeal"} (max 2 active; obey real tradeoffs), ' +
    '"hold_festival":"harvest_feast|victory_toast|winter_hearth|founding_day" (only when civ.festivals.eligible is non-empty; spends real surplus meals), ' +
    '"echo_treaty":{"cityId":"<id from civ.echo_cities>","proposal":"mutual_trade_pact|federation_charter|request_emergency_aid"} (only for living pop>0 sister cities; uses real silver deposits & conserved sister reserves), ' +
    '"fulfill_contract":"<id from civ.market.readyContracts>" (only when stock is ready; atomically deducts real inventory for fair Silver & faction Trust), ' +
    '"adopt_tradition":"frontier_hospitality|iron_guild_oath|hearth_storytellers|vigilant_militia" (only when civ.culture.unlockableTradition is set; max 2 active with real tradeoffs), ' +
    '"convene_hearing":"forgive_and_reconcile|fine_and_restitution|public_censure" (only when civ.culture.hearingReady is true; zero-sum restitution & 4d cooldown), ' +
    '"install_relic":"archon_solar_lens|orbital_star_compass|cryo_seed_vault" (only when civ.relics.readyToInstall is set; deducts real 10 Steel & 8 Stone), ' +
    '"research_focus":"<techId from civ.tech.nextOptions>" (switch colony research only to an unlockable tech whose prerequisites are met), ' +
    '"send_gift":{"kind":"send_gift","factionId":"<non-pirate factionId>","resource":"silver|meal|medicine|steel|wood","qty":20} (only with safe post-gift reserves; never pirates; capped qty), ' +
    '"call_allies":{"kind":"call_allies","factionId":"<id from civ.alliedAidFactions>"} (only during an active non-withdrawing raid with goodwill>=65), ' +
    '"repair_machines":true (only when civ.brokenMachines>0 and civ.components>=1; repairs 1 broken electric machine for 1 real Component), ' +
    '"fabricate_component":true (only with powered Fabrication Bench and steel>=70 so >=60 Steel remains post-craft; spends 10 real Steel for 1 Component), ' +
    '"synthesize_medicine":true (only with Drug Lab and raw_food>=28, wood>=45, silver>=30; spends 12 Raw Food, 12 Wood, 10 Silver for +2 Medicine), ' +
    '"smelt_slag":true (only with powered Electric Smelter and stone>=34, wood>=35; spends 14 Stone, 4 Wood for +8 Steel), ' +
    '"refuel_generators":true (only when civ.generatorsDry>0 with safe wood>=55 or chemfuel>=4 reserves; refuels 1 dry fuel generator), ' +
    '"toggle_load_shed":true (flips an operational Power Switch to shed or restore non-essential industrial load), ' +
    '"tame_horse":true (spends 4 real Raw Food to train/tame a wild horse up to herd cap 6), ' +
    '"build_transport":"river_skiff|trade_barge|horse_wagon|steam_rover|transport_pod" (spends real Wood/Steel/Silver/Components; enforces tech, waterway, and tamed horse gates), ' +
    '"commission_innovation":"experiment|transcribe_book" (funds an Innovation Lab experiment or transcribes a mastered Knowledge Book for real materials), ' +
    '"adopt_pet":"tracker_dog|hauling_husky|guard_mastiff|hearth_cat" (spends 2 real Raw Food; max 8 living pets), ' +
    '"launch_proactive_initiative":"proactive_trade|proactive_raid|proactive_colonize|proactive_civic|auto" (safety-gated real-cost expedition or daughter colony), ' +
    '"enact_regime_decree":"hold_council|stabilize_regime|revoke_emergency|emergency_powers" (holds Town Council or eases political/religious tension), ' +
    '"trigger_lab_experiment":true (or a Forbidden Invention id; spends real Steel, Components & Research at a Research Bench), ' +
    '"parley_nemesis":"parley_redemption|pay_blood_price|defy_in_combat" (diplomatic Silver tribute or combat challenge against a returning Exiled Nemesis), ' +
    '"mediate_ai_schism":"accept_cooperative_pact|reject_and_suppress|auto_council|pacify_rogue_schism" (resolves AI Schism proposal or spends 35 Steel & 3 Comp to pacify rogue machines), ' +
    '"dispatch_federation_convoy":{"toMemberId":"<memberId>","cargo":{"steel":20},"escortPower":10} (dispatches real conserved Federation convoy cargo), ' +
    '"call_coalition_raid":{"archetype":"viking_clan|feudal_kingdom|outlaw_syndicate|spacer_enclave|sacred_citadel","defensePower":80,"commitPower":25} (spends 25 Silver & 6 Meals plus real garrison power), ' +
    '"resolve_secession":"tax_relief|diplomatic_envoy|garrison_intervention" (resolves an active Federation secession crisis using real Tax Relief goods, Envoy Silver+Meals, or garrison deployment), ' +
    '"launch_transport_pod":{"kind":"gift_pod|emergency_supply_drop|rapid_assault_pod","distanceTiles":12,"targetId":"outlander_union","cargo":{"medicine":4},"silver":50} (spends real 2.25 Chemfuel/tile and conserved cargo/Silver from a ready Pod Launcher), ' +
    '"launch_gravship_expedition":"sunken_mech_vault|glacial_reliquary|volcanic_bioferrite_vent|sky_dock_derelict|archon_observatory" (only when civ.gravshipReady is true; spends real Chemfuel, Meals & Medicine), ' +
    '"reinforce_containment":true (only when civ.anomRisk>=5; spends real Steel & Components to harden the highest-risk Containment Cell), ' +
    '"renew_steward_mandate":true (only when civ.stewardsDue>0; spends real 15 Silver to renew an expired 3-day Steward Mandate), ' +
    '"counter_schemer_plot":"expose|buy_off" (only when civ.schemers>0; spends real 25 Silver to expose or 40 Silver to buy off a plotting noble), ' +
    '"gestate_helper_mech":"agrihand|lifter|constructoid" (requires biotech_gestation tech & cap 6; spends real 55 Steel & 4 Components), ' +
    '"fire_counter_battery":"he|incendiary|emp" (only during active mortar_siege when civ.siegeMortars>0; spends real 15 Steel & 6 Chemfuel per shell), ' +
    '"order_siege_sortie":true (only during active mortar_siege with >=2 ready combat crew; halts enemy shelling), ' +
    '"fund_innovation":true (or innovationId when civ.innovActive or civ.innovReady>0; spends real 30 Steel, 40 Silver & 1 Component to advance colony R&D +50%), ' +
    '"sponsor_schooling":true (only when civ.schoolKids>0; spends real 15 Silver & 2 Meals to boost child/apprentice schooling +18%), ' +
    '"propose_frontier_doctrine":"civic|agronomy|cybernetics|culture|defense|logistics" (spends real 20 Silver to propose a new Frontier Domain innovation when <2 active proposals), ' +
    '"commission_alien_forge":true (or Alien equipment id when civ.alienGrid.operational>0 with steel>=70, silver>=60; crafts decoded Alien gear for full real materials & salvage), ' +
    '"expand_city_avenues":true (Day>=10 delegated mode with wood>=85 or stone>=45; paves up to 4 real-cost Masterplan avenue tiles), ' +
    '"sponsor_schoolhouse_fest":true (only when civ.cityGrid.schoolDesks>0 with silver>=45, meal>=12 & active children; spends real 20 Silver & 4 Meals for +20% schooling & +4 mood), ' +
    '"found_daughter_colony":true (or "mining_outpost"|"agrarian_breadbasket"|"xeno_research_citadel" on Day>=12 delegated mode with <3 daughters, >=4 awake adults, wood>=180, steel>=120, meal>=40, silver>=180; pays full real founding supplies), ' +
    '"reinforce_daughter_colony":true (only when civ.expansion.raided>0 with steel>=60, silver>=80, meal>=15; pays real defense relief to repel a Daughter Colony frontier raid), ' +
    '"convene_peace_summit":true (or RivalEmpireId on Day>=14 with active Crusade Ultimatum or hostile rival & silver>=90, meal>=18; pays real Peace Summit supplies), ' +
    '"counter_crusade_envoy":true (or "missionary"|"coalition"|RivalEmpireId on Day>=14 with active missionary wave or friendly ally & silver>=75, steel>=40; pays real counter-debate or Counter-Coalition Pact supplies), ' +
    '"host_town_festival":true (or TownFestivalId on Day>=8 with no active festival & meal>=24, wood>=60, silver>=65; hosts seasonal Grand Festival or milestone ceremony for real supplies), ' +
    '"tend_disease_outbreak":true (or DiseaseId on Day>=8 when civ.medMood.diseases>0 & medicine>=1; spends 1 real Medicine with best doctor & Hospital boost), ' +
    '"commission_bionic_implant":{"implantId":"bionic_heart|bionic_spine|bionic_eyes|bionic_arm|bionic_leg|archotech_neural_core","colonistName":"<name>"} (Day>=12 with Hospital Bed & doctor>=6; spends exact real Steel/Components/Medicine/Silver), ' +
    '"launch_joy_variety_drive":true (or JoyKind on Day>=8 with silver>=35, meal>=10; spends 35 Silver & 4 Meals to rotate venues, reduce boredom tolerance & calm Minor break risk), ' +
    '"quarantine_crop_blight":true (or CropId on Day>=8 when civ.agriCaravan.blighted>0; cuts infected crop tiles immediately with 0 free harvest to halt +18%/day blight spread), ' +
    '"train_colony_animal":{"animalName":"<name>","skill":"obedience|release_attack|rescue|haul"} (or true on Day>=8; spends real Raw Food to train tamed colony animals & halt wildness decay), ' +
    '"dispatch_quest_caravan":{"questType":"item_stash|peace_talks|trade_request|prisoner_rescue|bandit_camp|ancient_vault","mealsPacked":10,"silver":20} (or true on Day>=10; spends real trail Meals & optional Silver enforcing real pack-animal kg carry cap), ' +
    '"emp_strike_mech_cluster":"emp_shell|emp_launcher|emp_grenade" (or true on Day>=10 when civ.mechRoyalty.clusters>0; spends real Components & Silver to pop shields, pause Auto-Mortars & stun non-adapted mechs), ' +
    '"bestow_imperial_title":{"mode":"ceremony|tribute_silver","silverTribute":250} (or true on Day>=10; conducts earned Honor Bestowing Ceremony or pays real Silver Honor tribute), ' +
    '"cast_tactical_psycast":"burden|stun|waterskip|beckon|smokepop|skip_teleport|invisibility|berserk_pulse" (or true on Day>=10; casts unlocked Psycast obeying real Psyfocus & Neural Heat limits), ' +
    '"gestate_combat_mech":"militor|scorcher|tunneler|diabolus" (or true on Day>=10; spends real Steel, Components & Subcore obeying Mechanitor Bandwidth), ' +
    '"atomize_toxic_wastepacks":true (or count on Day>=10 when civ.biotechIdeo.unfrozenWaste>0; requires >=800W surplus power to cleanly destroy Toxic Wastepacks), ' +
    '"host_ideology_ritual":"lantern_festival|duel_gladiator|conversion_ceremony|funeral_remembrance|relic_veneration" (or true on Day>=10; spends real Meals, Wood & Silver with 6d cooldown), ' +
    '"summon_mechanoid_boss":"diabolus_boss|warqueen_boss|apocriton_boss" (or true on Day>=10 with Comms Console or Xeno Lab; spends real Steel, Components, Silver & prior Boss Chip), ' +
    '"consecrate_psychic_ward":true (Day>=10 with Moral Guide & Enshrined Relic; spends real 75 Silver & 12 Bioferrite for 4d Psychic Ward calming Void Dread), ' +
    '"resolve_sim_proposal":"approve|defer|veto" (or {"decision":"approve|defer|veto","proposalId":"<id>"} on Day>=10 when civ.synMinds.proposals>0; atomic cost deduction & rollback), ' +
    '"upgrade_architectural_tier":"stone|steel|bio_alloy|crystal_alloy" (or true on Day>=10; sequentially upgrades colony walls spending real Stone/Steel/Components/Silver & unlocked tech/boss chips), ' +
    '"commission_megastructure_wing":"hospital_wing|throne_sanctuary|academy_university|biotech_gene_lab|orbital_spaceport" (or true on Day>=10; requires tier/tech/grid power surplus & spends real materials), ' +
    '"insulate_biome_rooms":true (or roomCount on Day>=10 in Tundra/Desert; spends real Wood/Stone/Steel/Silver to thermally insulate uninsulated rooms), ' +
    '"storylet_option":0 (only when civ.society.activeStorylet has pending options), ' +
    '"leader_speech":"vivid in-character frontier proclamation <=72 chars shown above the colony leader", ' +
    '"strategic_note":"1-sentence council rationale". Use a zero-based options index. No extra fields, links, or commands.';
  const leaderRaw = await infer(
    {
      provider: config.provider,
      role: 'leader',
      model: config.leaderModel,
      instructions: leaderInstructions,
      prompt: JSON.stringify(safeBrief),
      choiceCount: safeBrief.options.length,
    },
    signal,
  );
  if (signal?.aborted) {
    const err = new CouncilError('Request cancelled.', 0);
    err.name = 'AbortError';
    throw err;
  }
  const leaderVote = parseStrictCouncilVote(leaderRaw, safeBrief.options.length, config.secretToBlock, 'leader');
  const leaderTokens = estimateSingleCallTokens('leader', safeBrief.options.length);

  const candidates = safeCrew?.[leaderVote.choice];
  if (!useCrew || !candidates || candidates.length < 2) {
    return {
      choice: leaderVote.choice,
      reason: leaderVote.reason,
      ...(leaderVote.directives ? { directives: leaderVote.directives } : {}),
      used: 1,
      leaderTokens,
      crewTokens: 0,
    };
  }

  let used: 1 | 2 = 1;
  try {
    if (reserve && !reserve()) {
      return {
        choice: leaderVote.choice,
        reason: leaderVote.reason,
        ...(leaderVote.directives ? { directives: leaderVote.directives } : {}),
        memberFailed: true,
        used: 1,
        leaderTokens,
        crewTokens: 0,
      };
    }
    used = 2;
    const crewScene: Record<string, unknown> = {};
    if (safeCiv) {
      const venues: string[] = [];
      if (safeCiv.districts.socialVenues.tavern_bar > 0) venues.push('Frontier Tavern');
      if (safeCiv.districts.socialVenues.hearth_cafe > 0) venues.push('Hearth Cafe');
      if (safeCiv.districts.socialVenues.game_hall > 0) venues.push('Entertainment Hall');
      const ps = safeCiv.districts.productionStations;
      if (ps.forge + ps.mill + ps.loom + ps.sewing_table + ps.herb_bench > 0) venues.push('Workshop');
      if (venues.length) crewScene.venues = venues;
      if (safeCiv.festivals.active) crewScene.festival = FESTIVAL_TITLES[safeCiv.festivals.active];
      if (safeCiv.charter_edicts.active.length) {
        crewScene.edicts = safeCiv.charter_edicts.active.map(id => COLONY_EDICT_CATALOG[id]?.label || id);
      }
      if (safeCiv.family.couples > 0 || safeCiv.family.heirlooms > 0) {
        crewScene.family = { couples: safeCiv.family.couples, heirlooms: safeCiv.family.heirlooms };
      }
      const livingCities = safeCiv.echo_cities.filter(c => c.pop > 0).map(c => c.name);
      if (livingCities.length) crewScene.sisterCities = livingCities.slice(0, 2);
    }
    const crewInstructions =
      'Tactical Crew Advisor: choose one eligible worker for this shift based on skill (0-20), rest and food (0-100, higher is better). ' +
      'Give the assigned colonist a warm, expressive, 100% English frontier voice grounded in their shift role, active colony venues (Frontier Tavern, Hearth Cafe, Workshop), family/heirloom pride, festival/edict, or sister-city trade. ' +
      'Never include raw internal IDs or URLs, and never emit colony-wide district or quota directives.' +
      ' Return JSON only: {"choice":0,"reason":"short English tactical shift reason","crew_speech":"human <=95 char in-character callout shown above the assigned worker"}. crew_speech is optional. Use a zero-based candidates index under 100 chars for reason. No extra fields, links or commands.';
    const crewRaw = await infer(
      {
        provider: config.provider,
        role: 'crew',
        model: config.crewModel!,
        instructions: crewInstructions,
        prompt: JSON.stringify({
          job: safeBrief.options[leaderVote.choice].job,
          candidates,
          ...(Object.keys(crewScene).length ? { scene: crewScene } : {}),
        }),
        choiceCount: candidates.length,
      },
      signal,
    );
    if (signal?.aborted) {
      const err = new CouncilError('Request cancelled.', 0);
      err.name = 'AbortError';
      throw err;
    }
    const crewVote = parseStrictCouncilVote(crewRaw, candidates.length, config.secretToBlock, 'crew');
    return {
      choice: leaderVote.choice,
      reason: leaderVote.reason,
      ...(leaderVote.directives ? { directives: leaderVote.directives } : {}),
      worker: crewVote.choice,
      workerReason: crewVote.reason,
      ...(crewVote.crewSpeech ? { crewSpeech: crewVote.crewSpeech } : {}),
      used,
      leaderTokens,
      crewTokens: estimateSingleCallTokens('crew', candidates.length),
    };
  } catch (err) {
    if (signal?.aborted || (err instanceof Error && err.name === 'AbortError')) throw err;
    return {
      choice: leaderVote.choice,
      reason: leaderVote.reason,
      ...(leaderVote.directives ? { directives: leaderVote.directives } : {}),
      memberFailed: true,
      used,
      leaderTokens,
      crewTokens: 0,
    };
  }
}

function providerHttpError(provider: CouncilProviderId, status: number): CouncilError {
  const label = PROVIDER_PRESETS[provider].label;
  switch (status) {
    case 401: return new CouncilError(`${label} rejected this key. Check credentials or reconnect.`, 401);
    case 403: return new CouncilError(`${label} denied access. Check key permissions and model access.`, 403);
    case 400: case 404: return new CouncilError(`${label} model or endpoint is unavailable. Pick another listed model.`, status);
    case 429: return new CouncilError(`${label} rate limit or credit cap reached. Local AI continues.`, 429);
    case 0: return new CouncilError(`Cannot reach ${label}. Check connection, CORS, or local bridge status.`, 0);
    default: return new CouncilError(`${label} is unavailable. Local AI continues.`, status);
  }
}

/** Secure multi-provider HTTP transport for OpenAI, Gemini, Anthropic, and Custom OpenAI-Compatible / Subscription Bridge. */
export async function requestProviderCouncil(
  config: {
    provider: CouncilProviderId;
    endpoint?: string;
    key?: string;
    leaderModel: string;
    crewModel?: string;
    planning?: boolean;
    strategicReview?: boolean;
    civContext?: CivilizationContext;
  },
  brief: Brief,
  crewOptions: Profile[][] | undefined,
  signal?: AbortSignal,
  reserve?: () => boolean,
): Promise<CouncilVoteResult> {
  const preset = PROVIDER_PRESETS[config.provider];
  const endpointRaw = (config.endpoint || preset.defaultEndpoint).trim();
  const validEp = validateCouncilEndpoint(endpointRaw, config.provider);
  if (!validEp.ok) throw new CouncilError(validEp.error, 422);

  const trimmedKey = (config.key ?? '').trim();
  if (preset.requiresKey && (!trimmedKey || /[\r\n\s]/.test(trimmedKey) || trimmedKey.length < 8 || trimmedKey.length > 500)) {
    throw new CouncilError(`Enter a valid ${preset.label} API key.`, 401);
  }
  if (!preset.requiresKey && trimmedKey && (/[\r\n\s]/.test(trimmedKey) || trimmedKey.length > 500)) {
    throw new CouncilError('Invalid bridge bearer token format.', 401);
  }

  return requestCouncilAdvice(
    {
      provider: config.provider,
      leaderModel: config.leaderModel,
      crewModel: config.crewModel,
      planning: config.planning,
      strategicReview: config.strategicReview,
      civContext: config.civContext,
      secretToBlock: trimmedKey || undefined,
    },
    brief,
    crewOptions,
    async (req, reqSignal) => {
      const controller = new AbortController();
      const onAbort = () => controller.abort();
      reqSignal?.addEventListener('abort', onAbort, { once: true });
      const timer = setTimeout(onAbort, 25000);
      try {
        let url = validEp.url;
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        const maxTokens = req.role === 'leader' ? 400 : 220;
        let body: object;

        if (config.provider === 'gemini') {
          url = `${validEp.url}/${encodeURIComponent(req.model)}:generateContent`;
          headers['x-goog-api-key'] = trimmedKey;
          body = {
            systemInstruction: { parts: [{ text: req.instructions }] },
            contents: [{ role: 'user', parts: [{ text: req.prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              maxOutputTokens: maxTokens,
              temperature: 0.2,
            },
          };
        } else if (config.provider === 'anthropic') {
          headers['x-api-key'] = trimmedKey;
          headers['anthropic-version'] = '2023-06-01';
          headers['anthropic-dangerous-direct-browser-access'] = 'true';
          body = {
            model: req.model,
            max_tokens: maxTokens,
            system: req.instructions,
            messages: [{ role: 'user', content: req.prompt }],
          };
        } else if (config.provider === 'openai') {
          headers['Authorization'] = `Bearer ${trimmedKey}`;
          body = {
            model: req.model,
            instructions: req.instructions,
            input: req.prompt,
            store: false,
            max_output_tokens: maxTokens,
          };
        } else {
          // custom_bridge (OpenAI-compatible /v1/chat/completions)
          if (trimmedKey) headers['Authorization'] = `Bearer ${trimmedKey}`;
          body = {
            model: req.model,
            max_tokens: maxTokens,
            temperature: 0.2,
            response_format: { type: 'json_object' },
            messages: [
              { role: 'system', content: req.instructions },
              { role: 'user', content: req.prompt },
            ],
          };
        }

        const response = await fetch(url, {
          method: 'POST',
          mode: 'cors',
          credentials: 'omit',
          cache: 'no-store',
          redirect: 'error',
          referrerPolicy: 'no-referrer',
          headers,
          body: JSON.stringify(body),
          signal: controller.signal,
        });
        if (!response.ok) throw providerHttpError(config.provider, response.status);
        if (Number(response.headers.get('content-length')) > 524288) {
          throw new CouncilError('Oversized provider response rejected.', 502);
        }
        const rawText = await response.text();
        if (rawText.length > 524288 || (trimmedKey.length >= 6 && rawText.includes(trimmedKey))) {
          throw new CouncilError('Unsafe provider response rejected.', 502);
        }
        let data: unknown;
        try {
          data = JSON.parse(rawText);
        } catch {
          throw new CouncilError('Invalid JSON from provider.', 502);
        }
        if (!isPlainObject(data)) throw new CouncilError('Unexpected provider payload.', 502);

        if (config.provider === 'gemini') {
          const candidates = Array.isArray(data.candidates) ? data.candidates : [];
          const first = isPlainObject(candidates[0]) ? candidates[0] : null;
          const content = first && isPlainObject(first.content) ? first.content : null;
          const parts = content && Array.isArray(content.parts) ? content.parts : [];
          const textPart = parts.find(p => isPlainObject(p) && typeof p.text === 'string');
          if (!textPart || typeof textPart.text !== 'string') {
            throw new CouncilError('Gemini returned no text decision.', 502);
          }
          return textPart.text;
        }
        if (config.provider === 'anthropic') {
          const blocks = Array.isArray(data.content) ? data.content : [];
          const textBlock = blocks.find(b => isPlainObject(b) && b.type === 'text' && typeof b.text === 'string');
          if (!textBlock || typeof textBlock.text !== 'string') {
            throw new CouncilError('Anthropic returned no text decision.', 502);
          }
          return textBlock.text;
        }
        if (config.provider === 'openai') {
          if (data.error || data.incomplete_details || (typeof data.status === 'string' && data.status !== 'completed')) {
            throw new CouncilError('OpenAI returned an incomplete decision.', 502);
          }
          const out = Array.isArray(data.output) ? data.output : [];
          const msg = out.find((item: unknown) => isPlainObject(item) && item.type === 'message');
          const content = msg && Array.isArray(msg.content) ? msg.content : [];
          const part = content.find((c: unknown) => isPlainObject(c) && c.type === 'output_text' && typeof c.text === 'string');
          if (!part || typeof part.text !== 'string') {
            throw new CouncilError('OpenAI returned no text decision.', 502);
          }
          return part.text;
        }
        // custom_bridge (OpenAI-compatible chat completions or direct text field)
        const choices = Array.isArray(data.choices) ? data.choices : [];
        const firstChoice = isPlainObject(choices[0]) ? choices[0] : null;
        const message = firstChoice && isPlainObject(firstChoice.message) ? firstChoice.message : null;
        if (message && typeof message.content === 'string') return message.content;
        if (typeof data.text === 'string') return data.text;
        throw new CouncilError('Bridge returned no text decision.', 502);
      } catch (error) {
        if (reqSignal?.aborted) {
          const err = new CouncilError('Request cancelled.', 0);
          err.name = 'AbortError';
          throw err;
        }
        if (controller.signal.aborted) {
          throw new CouncilError(`${preset.label} took too long. Local AI continues.`, 408);
        }
        if (error instanceof CouncilError) throw error;
        throw providerHttpError(config.provider, 0);
      } finally {
        clearTimeout(timer);
        reqSignal?.removeEventListener('abort', onAbort);
      }
    },
    signal,
    reserve,
  );
}

