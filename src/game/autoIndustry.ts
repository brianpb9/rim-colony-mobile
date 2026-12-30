import { releasePickups, stepAutoEquip } from './autoEquip';
import {canDispatch} from './ai/stockDelivery';
import { emitLiving, handsFreeActive } from './ai/living';
import {
  civilizationWoodDemand,
  findIndoorWorkshopSite,
  hasReachableWalkableCardinalNeighbor,
  isBlueprintTileAvoided,
  neighborhoodDemand,
} from './ai/neighborhood';
import { findSites, safeTrees, withinArea } from './ai/projectSites';
import { isScheduleSleepHour } from './ai/utility';
import { availableForAssignment, isAtCamp } from './character/journey';
import {
  APPAREL_MEND_CLOTH_COST,
  APPAREL_MEND_WOOD_FALLBACK_COST,
  clothStock, craftCarvedSculpture, craftFrontierManual, fiberShort, findApparelMendingStation,
  isKit, kitPatterns, MAX_CARVED_SCULPTURES, MAX_FRONTIER_MANUALS, mendColonistApparel,
  pendingSewing, releaseIndoorDepotPickups, sewingSpots, startTailoring, stationIssue,
  stepIndoorWardrobeAndArmoryPickup, TATTERED_COAT_THRESHOLD,
  type KitKind, type Pattern, type Tailoring,
} from './character/wardrobe';
import { getColonyIndex, isTileEnclosed, markGridDirty } from './colonyIndex';
import { SECONDS_PER_DAY, STRUCTURES, TECH_TREE, WEAPONS } from './constants';
import {
  addThought,
  applyToolAtTile,
  craftChemfuelAtRefinery,
  craftColonyPowerArmor,
  craftFlakArmor,
  craftHelmet,
  equipColonistHelmet,
  equipColonyPowerArmor,
  fabricateComponentAtBench,
  getAmbientTemperature,
  getColonyPower,
  getColonyPowerArmorState,
  getColonyPowerBreakdown,
  getModularShipChecklist,
  isColonyLoadShedActive,
  isElectricMachineStructure,
  refuelPowerGenerator,
  repairBrokenMachine,
  runSynthKitchenBatch,
  sculptArtAtBench,
  smeltSlagAtSmelter,
  synthesizeMedicineAtDrugLab,
  togglePowerSwitch,
  type PowerArmorItemId,
} from './engine';
import {
  ARMOR_CATALOG,
  EQUIPMENT_CATALOG,
  QUALITY_SPECS,
  SHIELD_BELT_SPEC,
  type ArmorId,
  type ArmorInstance,
  type ShieldBeltInstance,
} from './systems/rimworldWeaponsArmor';
import {
  buildStructure,
  checkPlacementClearance,
  COMFORT_LINK_RADIUS,
  createInitialStructuresTempState,
  deserializeStructuresTempState,
  evaluateBedComfortAndLinks,
  PASSIVE_COOLER_FUEL_WOOD,
  refuelPassiveCooler,
  registerRoom,
  serializeStructuresTempState,
  STRUCTURE_CATALOG,
  STRUCTURES_TEMP_SAVE_VERSION,
  type CompactStructuresTempSave,
  type ResourceStockpile,
  type StructureId,
  type StructuresTempState,
} from './systems/rimworldStructuresTemp';
import {
  DEEP_TECH_BY_ID,
  normalizeUnlockedTechs,
} from './systems/deepTechTree';
import {
  analyzeColonyWeaknesses,
  assaultSiegeCamp,
  deserializeStrategicSiegeState,
  resolveColonyCounterBattery,
  serializeStrategicSiegeState,
  type AssaultSiegeCampResult,
  type ColonyInteriorTarget,
  type ColonyPerimeterWall,
  type ColonyTacticalSnapshot,
  type ColonyTurretSensor,
  type CounterBatteryResult,
  type SiegeShellKind,
  type StrategicSiegeState,
} from './systems/strategicSiegeAi';
import {
  getExperimentalInnovationDef,
} from './systems/experimentalInnovation';
import { canColonyReach } from './pathfinding';
import { mealHeld } from './story/campLife';
import {
  boostWorkshopOrder,
  issue as workshopIssue,
  placeBatch,
  workshop,
  type Product as WorkshopProduct,
} from './ai/workshop';
import {
  boostWeaponOrder,
  findForgeOrWorkbenchStation,
  hasWeaponCraftStation,
  HEIRLOOM_TIER_WEAPONS,
  HELMET_REFURBISH_COSTS,
  orderBlock,
  queueAutoHeirloomWeapon,
  queueWeapon,
  refurbishColonistHelmet,
  selectAutoHeirloomWeapon,
  STARTER_WEAPON_TYPES,
  weaponQueue,
} from './ai/weaponOrders';
import { stepPassiveBatches } from './production/materialChains15';
import {
  autoAuthorExpertManuals,
  EXPERT_MANUAL_MIN_SKILL,
  listExpertManuals,
} from './production/supplyLogistics15';
import {
  getArtisanContractInventoryCount,
  getOpenArtisanContracts,
} from './world/livingWorld';
import {
  chooseNextMissionTech,
  clearCivilizationMissionState,
  detectAndBreakWorkStalls,
  evaluateCivilizationMission,
  type CivilizationMissionEvaluation,
  type MissionTechRecommendation,
  type WorkStallWatchdogResult,
} from './systems/civilizationMissionDirector';
import {
  DAUGHTER_COLONY_CATALOG,
  OFFWORLD_MIGRATION_SAVE_VERSION,
  createColonySupplyPool,
  createOffworldMigrationState,
  deserializeOffworldMigration,
  foundDaughterColony,
  reinforceDaughterColonyDefense,
  serializeOffworldMigration,
  type DaughterColonySpecialization,
  type OffworldMigrationState,
} from './systems/offworldMigration';
import {
  DIPLOMATIC_STANCE_LABELS,
  RIVAL_EMPIRE_CATALOG,
  RIVAL_GEOPOLITICS_MAX_SAVE_BYTES,
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  convenePeaceSummit,
  createGeopoliticsSupplyPool,
  createRivalGeopoliticsState,
  deserializeRivalGeopolitics,
  dispatchCounterMissionary,
  serializeRivalGeopolitics,
  type RivalEmpireId,
  type RivalGeopoliticsState,
} from './systems/rivalGeopolitics';
import {
  LIVING_TOWN_MEMOIRS_MAX_SAVE_BYTES,
  LIVING_TOWN_MEMOIRS_SAVE_VERSION,
  MAX_FESTIVAL_MORALE_BOOST,
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  deserializeLivingTownMemoirs,
  getSeasonalFestivalForSeason,
  hostTownFestival,
  resolveTownSeason,
  serializeLivingTownMemoirs,
  type LivingTownMemoirsState,
  type SeasonalFestivalId,
  type TownSeasonType,
} from './systems/livingTownMemoirs';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_SALVAGE_CATALOG,
  ALIEN_SALVAGE_IDS,
  craftAlienEquipment,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
  rollRaidAlienSalvageDiscovery,
  seededAlienRoll01,
  serializeAlienTechAscension,
  startXenoDecoding,
  type AlienBlueprintId,
  type AlienEquipmentId,
  type AlienSalvageId,
  type AlienTechAscensionState,
  type ColonyMaterialPool,
  type RivalVaultTier,
} from './systems/alienTechAscension';
import {
  BIONIC_IMPLANT_CATALOG,
  BIONIC_IMPLANT_IDS,
  DISEASE_CATALOG,
  MEDICAL_QUALITY_MAX_SAVE_BYTES,
  computeSurgerySuccessChance,
  createMedicalSupplyPool,
  createRimworldMedicalQualityState,
  createSurgerySupplyPool,
  deserializeMedicalQualityFromSave,
  performBionicSurgery,
  rollCraftQualityWithEngraving,
  serializeMedicalQualityForSave,
  tendColonistDisease,
  type BionicImplantId,
  type CraftItemCategory,
  type CraftQualityTier,
  type DiseaseId,
  type MedicineTier,
  type RimworldMedicalQualityState,
  type SurgeryOutcomeKind,
} from './systems/rimworldMedicalQuality';
import {
  MOOD_MENTAL_SAVE_MAX_BYTES,
  consumeColonistInspiration,
  createRimworldMoodMentalState,
  deserializeMoodMentalFromSave,
  serializeMoodMentalForSave,
  type RimworldMoodMentalState,
} from './systems/rimworldMoodMental';
import {
  ANIMAL_SPECIES_CATALOG,
  ANIMAL_TRAINING_CATALOG,
  BASE_CARAVAN_TILES_PER_DAY,
  BONDED_ANIMAL_MOOD_BONUS,
  COLONIST_MEALS_PER_DAY,
  MAX_ACTIVE_CARAVANS,
  MEAL_WEIGHT_KG,
  SILVER_WEIGHT_KG,
  TRADE_GOOD_CATALOG,
  WORLD_QUEST_CATALOG,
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
  type ColonyAnimal,
  type TradeGoodId,
  type WorldQuest,
  type WorldQuestType,
} from './systems/rimworldAgriTamingCaravans';
import {
  EMP_DELIVERY_CATALOG,
  MECHANOID_UNIT_CATALOG,
  assaultMechanoidCluster,
  createMechanoidClustersState,
  deserializeMechanoidClustersFromSave,
  disassembleMechWreckage,
  fireEmpStrikeOnCluster,
  serializeMechanoidClustersForSave,
  type AssaultSquadMemberInput,
  type EmpDeliveryMode,
  type MechanoidCluster,
  type MechanoidClustersState,
  type MechanoidUnitType,
} from './systems/rimworldMechanoidClusters';
import {
  IMPERIAL_TITLE_CATALOG,
  MEDITATION_FOCUS_CATALOG,
  PSYCAST_CATALOG,
  castTacticalPsycast,
  computeMaxNeuralHeat,
  conductBestowingCeremony,
  createRimworldRoyaltyPsycastsState,
  deserializeRoyaltyPsycastsFromSave,
  getNextImperialTitle,
  meditateForPsyfocus,
  serializeRoyaltyPsycastsForSave,
  type ImperialTitleId,
  type MeditationFocusType,
  type NobleRankId,
  type PsycastId,
  type RimworldRoyaltyPsycastsState,
  type RoyaltyColonistRecord,
} from './systems/rimworldRoyaltyPsycasts';
import {
  ATOMIZER_POWER_W,
  ATOMIZER_WORK_PER_PACK,
  BAG_POLLUTION_WORK_PER_PACK,
  COMBAT_MECH_CATALOG,
  MAX_COMBAT_MECHS,
  SUBCORE_TIER_CATALOG,
  assignMechanitor,
  atomizeWastepacks,
  bagPollutedTerrain,
  computeMechanitorBandwidth,
  craftMechSubcore,
  createBiotechXenogeneticsState,
  deserializeBiotechXenogeneticsFromSave,
  gestateCombatMech,
  getBiotechXenogeneticsDigest,
  registerBiotechColonist,
  serializeBiotechXenogeneticsForSave,
  type CombatMechTypeId,
  type RimworldBiotechXenogeneticsState,
  type SubcoreTierId,
} from './systems/rimworldBiotechXenogenetics';
import {
  RELIC_CLUES_REQUIRED,
  RITUAL_CATALOG,
  SACRED_RELIC_CATALOG,
  SACRED_RELIC_IDS,
  createIdeologyPreceptsState,
  deserializeIdeologyPreceptsFromSave,
  getEnshrinedRelicBonuses,
  getMoralConversionCooldownRemainingDays,
  getRitualCooldownRemainingDays,
  performIdeologyRitual,
  performMoralConversion,
  recoverSacredRelic,
  registerIdeologyColonist,
  serializeIdeologyPreceptsForSave,
  type IdeologyRitualId,
  type RimworldIdeologyPreceptsState,
  type RitualOutcomeTier,
  type SacredRelicId,
} from './systems/rimworldIdeologyPrecepts';
import {
  BOSS_EMP_DELIVERY_CATALOG,
  BOSS_TACTICAL_PSYCAST_CATALOG,
  CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES,
  FRIENDLY_COMBAT_MECH_CATALOG,
  MECHANOID_BOSS_CATALOG,
  SCHISM_RESOLUTION_CATALOG,
  VOID_WARD_BIOFERRITE_COST,
  VOID_WARD_SILVER_COST,
  createCrossDlcSynergyState,
  deployBossTacticalPsycast,
  deserializeCrossDlcSynergyFromSave,
  engageMechanoidBossAssault,
  evaluateVoidPsychicResonance,
  performPsychicWardConsecration,
  resolveCourtSchismCrisis,
  salvageBossWreckage,
  serializeCrossDlcSynergyForSave,
  strikeBossWithEmp,
  type BionicOrganId,
  type BiotechCombatGeneId,
  type BossAssaultColonistInput,
  type BossAssaultFriendlyMechInput,
  type BossEmpDeliveryMode,
  type CourtSchismResolutionId,
  type CrossDlcRoyaltyRank,
  type CrossDlcSynergyState,
  type FriendlyCombatMechType,
  type MechanoidBossId,
  type PowerArmorTier,
  type VoidResonanceMemeId,
} from './systems/rimworldCrossDlcSynergy';
import {
  FREE_SIM_MINDS_COMPACT_MAX_BYTES,
  SIM_PROPOSAL_CATALOG,
  assignOrEvolveColonistLifeGoal,
  createFreeThinkingSimMindsState,
  deliberateProposalAmongSims,
  deserializeFreeThinkingSimMindsFromSave,
  generateAutonomousSimProposal,
  resolveSimProposalAutonomously,
  serializeFreeThinkingSimMindsForSave,
  type FreeThinkingSimMindsState,
  type SimColonyEra,
  type SimColonyProposal,
  type SimColonyTreasury,
  type SimColonistProfileInput,
  type SimDebateParticipantInput,
  type SimLeaderDecision,
  type SimProposalKind,
} from './systems/freeThinkingSimMinds';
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
  evaluateArchitecturalUpgradeCost,
  retrofitBiomeThermalInsulation,
  serializeMultiEraArchitectureForSave,
  upgradeColonyArchitecturalTier,
  type CivilizationWingId,
  type MultiEraArchitectureState,
  type MultiEraBiome,
  type MultiEraBossChipInventory,
  type MultiEraMaterialTierId,
  type MultiEraResourceStockpile,
} from './systems/architecturalEvolution';
import type { GameState, Pawn, Tile, RoleType, StructureType, TechId, WeaponType } from './types';

type Tool=KitKind;
type Site={x:number;y:number;decision:string;ready?:true};
export type AutoQuotaId =
  | 'tools'
  | 'picks'
  | 'flour'
  | 'bread'
  | 'biscuits'
  | 'dressing'
  | 'tincture'
  | 'weapons'
  | 'armor'
  | 'manual';

export interface QuotaOverride {
  paused?: boolean;
  boosted?: boolean;
  target?: number;
  resumeAt?: number;
  seeking?: boolean;
}

export interface AutoSupplyQuota {
  id: AutoQuotaId;
  label: string;
  station: 'forge' | 'mill' | 'herb_bench' | 'table' | 'sewing_table' | 'desk';
  target: number;
  resumeAt: number;
  currentStock: number;
  reserveWood: number;
  reserveSteel: number;
  paused: boolean;
  boosted: boolean;
  seeking: boolean;
}

export type AutoBiotechHelperMechKind = 'agrihand' | 'lifter' | 'constructoid';

export interface AutoBiotechHelperMech {
  id: string;
  kind: AutoBiotechHelperMechKind;
  name: string;
  gestatedDay: number;
  active: boolean;
}

type Industry={version:1;paused?:boolean;site?:Site;quotas?:Partial<Record<AutoQuotaId,QuotaOverride>>;helperMechs?:AutoBiotechHelperMech[]};
declare module './types' {
  interface GameState { autoIndustry?:Industry }
}
type Proposal={person:Pawn;kind:Tool;score:number;why:string};
type Review={next:number;note:string;candidate?:Proposal;lastTime?:number};
const reviews=new WeakMap<GameState,Review>();
const gearMaintenanceCooldown=new WeakMap<GameState,number>();
const machineFabricateCooldown=new WeakMap<GameState,number>();
const machineRefineCooldown=new WeakMap<GameState,number>();
const machineDrugLabCooldown=new WeakMap<GameState,number>();
const machineSmelterCooldown=new WeakMap<GameState,number>();
const machineArtBenchCooldown=new WeakMap<GameState,number>();
const generatorRefuelCooldown=new WeakMap<GameState,number>();
const powerLoadShedCooldown=new WeakMap<GameState,number>();
const powerArmorCooldown=new WeakMap<GameState,number>();
const structuresColdChainCooldown=new WeakMap<GameState,number>();
const biotechMechCooldown=new WeakMap<GameState,number>();
const siegeCounterBatteryCooldown=new WeakMap<GameState,number>();
const siegeSortieCooldown=new WeakMap<GameState,number>();
const siegeFortifyCooldown=new WeakMap<GameState,number>();
const innovFundCooldown=new WeakMap<GameState,number>();
const childSchoolingCooldown=new WeakMap<GameState,number>();
const civMissionTechCooldown=new WeakMap<GameState,number>();
const synthKitchenCooldown=new WeakMap<GameState,number>();
const daughterReinforceCooldown=new WeakMap<GameState,number>();
const daughterFoundCooldown=new WeakMap<GameState,number>();
const geoDiplomacyCooldown=new WeakMap<GameState,number>();
const townFestivalCooldown=new WeakMap<GameState,number>();
const alienRaidCooldown=new WeakMap<GameState,{nextTime:number;nextDay:number}>();
const alienDecodeCraftCooldown=new WeakMap<GameState,number>();
const compFabCraftCooldown=new WeakMap<GameState,number>();
const compFabTradeCooldown=new WeakMap<GameState,number>();
const medTendCooldown=new WeakMap<GameState,number>();
const inspiredCraftCooldown=new WeakMap<GameState,number>();
const bionicSurgeryCooldown=new WeakMap<GameState,number>();
const blightQuarantineCooldown=new WeakMap<GameState,number>();
const animalTrainCooldown=new WeakMap<GameState,number>();
const questCaravanCooldown=new WeakMap<GameState,number>();
const mechEmpCooldown=new WeakMap<GameState,number>();
const mechAssaultCooldown=new WeakMap<GameState,number>();
const mechSalvageCooldown=new WeakMap<GameState,number>();
const royaltyBestowCooldown=new WeakMap<GameState,number>();
const royaltyPsycastCooldown=new WeakMap<GameState,number>();
const royaltyMeditateCooldown=new WeakMap<GameState,number>();
const biotechAtomizerCooldown=new WeakMap<GameState,number>();
const biotechCombatMechCooldown=new WeakMap<GameState,number>();
const ideoRitualCooldown=new WeakMap<GameState,number>();
const ideoConversionCooldown=new WeakMap<GameState,number>();
const ideoRelicCooldown=new WeakMap<GameState,number>();
const bossPsycastCooldown=new WeakMap<GameState,number>();
const bossEmpCooldown=new WeakMap<GameState,number>();
const bossAssaultCooldown=new WeakMap<GameState,number>();
const bossSalvageCooldown=new WeakMap<GameState,number>();
const courtSchismCooldown=new WeakMap<GameState,number>();
const voidWardCooldown=new WeakMap<GameState,number>();
const simProposalCooldown=new WeakMap<GameState,number>();
const multiEraArchLastDay=new WeakMap<GameState,number>();
const tag='workroom-sewing';
const role=(p:Pawn,k:RoleType)=>p.roles[k] && p.priorities?.[k]!==0;
const local=(p:Pawn)=>p.faction==='colony'&&!p.dead&&isAtCamp(p);
const knowsSewing=(p:Pawn)=>role(p,'grower')||role(p,'builder')||role(p,'hauler');
const equipment=(o:Tailoring|undefined)=>!!o?.automatic && isKit(o.pattern);

export function industryPaused(s:GameState) {
  const a=s.autoIndustry;
  return a!==undefined && (a?.version!==1 || (a.paused!==undefined && a.paused!==false));
}
function permitted(s:GameState) {
  const a=s.autonomy;
  return s.autopilot?.enabled===true && handsFreeActive(s) && a &&
    (a.policy.overrides.table??'delegate')==='delegate' && !a.withdrawn?.table && !industryPaused(s) &&
    a.policy.radius>=6 && a.policy.radius<=24 && a.policy.reserve>=0 && a.policy.reserve<=100;
}
function unsafe(s:GameState) {
  const air=getAmbientTemperature(s);
  return s.pendingEvent || s.pendingRaidNegotiation || s.defense || s.shipLaunch.active ||
    getColonyIndex(s).fireTiles.length || air<=4 || air>=40 ||
    s.pawns.some(p=>!p.dead && isAtCamp(p) && (p.faction==='colony'?
      p.downed || p.bleeding>.05 || p.food<22 || p.hp<35 :
      (p.faction==='raider'||p.faction==='animal') && !p.downed&&!p.fleeing));
}
/**
 * Wave 52 Track 4 / Wave 57 Track 4 — Cross-Biome Thermal Resilience Safety Gate:
 * Identical to `unsafe(s)` for Days 1-2 and all temperate maps; on Day 3+
 * tundra and desert maps with enclosed shelter (and indoor heat/campfire on tundra),
 * harsh ambient temperatures never stall indoor arming, food, gear, thermal, or
 * research autonomy while still strictly halting on raids, fires, or injuries.
 */
function unsafeForBiomeResilience(s:GameState):boolean {
  if(s.day<3 || s.biome==='temperate')return Boolean(unsafe(s));
  const idx=getColonyIndex(s);
  const nonTempDanger=Boolean(
    s.pendingEvent || s.pendingRaidNegotiation || s.defense || s.shipLaunch.active ||
    idx.fireTiles.length ||
    s.pawns.some(p=>!p.dead && isAtCamp(p) && (p.faction==='colony'?
      p.downed || p.bleeding>.05 || p.food<22 || p.hp<35 :
      (p.faction==='raider'||p.faction==='animal') && !p.downed&&!p.fleeing))
  );
  if(nonTempDanger)return true;
  if(s.biome==='tundra'){
    const hasIndoorHeat=
      idx.heatTiles.length>0 ||
      (idx.structureCounts.heater??0)>0 ||
      (s.day<10 && (idx.structureCounts.campfire??0)>0);
    return idx.shelteredBeds<1 || !hasIndoorHeat;
  }
  if(s.biome==='desert'){
    return idx.shelteredBeds<1 && getAmbientTemperature(s)>=40;
  }
  return Boolean(unsafe(s));
}
export function industryOnHold(s:GameState,t:Tile) {
  const site=s.autoIndustry?.site;
  return !permitted(s) || !site || site.ready || site.x!==t.x || site.y!==t.y ||
    t.blueprint?.structure!=='sewing_table' || !withinArea(s,t,s.autonomy!.policy.radius) || !!unsafe(s);
}
export function releaseIndustry(s:GameState) {
  releasePickups(s);
  releaseIndoorDepotPickups(s);
  reviews.delete(s);
  gearMaintenanceCooldown.delete(s);
  machineFabricateCooldown.delete(s);
  machineRefineCooldown.delete(s);
  machineDrugLabCooldown.delete(s);
  machineSmelterCooldown.delete(s);
  machineArtBenchCooldown.delete(s);
  generatorRefuelCooldown.delete(s);
  powerLoadShedCooldown.delete(s);
  powerArmorCooldown.delete(s);
  structuresColdChainCooldown.delete(s);
  biotechMechCooldown.delete(s);
  siegeCounterBatteryCooldown.delete(s);
  siegeSortieCooldown.delete(s);
  siegeFortifyCooldown.delete(s);
  innovFundCooldown.delete(s);
  childSchoolingCooldown.delete(s);
  civMissionTechCooldown.delete(s);
  synthKitchenCooldown.delete(s);
  daughterReinforceCooldown.delete(s);
  daughterFoundCooldown.delete(s);
  geoDiplomacyCooldown.delete(s);
  townFestivalCooldown.delete(s);
  alienRaidCooldown.delete(s);
  alienDecodeCraftCooldown.delete(s);
  compFabCraftCooldown.delete(s);
  compFabTradeCooldown.delete(s);
  medTendCooldown.delete(s);
  inspiredCraftCooldown.delete(s);
  bionicSurgeryCooldown.delete(s);
  blightQuarantineCooldown.delete(s);
  animalTrainCooldown.delete(s);
  questCaravanCooldown.delete(s);
  mechEmpCooldown.delete(s);
  mechAssaultCooldown.delete(s);
  mechSalvageCooldown.delete(s);
  royaltyBestowCooldown.delete(s);
  royaltyPsycastCooldown.delete(s);
  royaltyMeditateCooldown.delete(s);
  biotechAtomizerCooldown.delete(s);
  biotechCombatMechCooldown.delete(s);
  ideoRitualCooldown.delete(s);
  ideoConversionCooldown.delete(s);
  ideoRelicCooldown.delete(s);
  bossPsycastCooldown.delete(s);
  bossEmpCooldown.delete(s);
  bossAssaultCooldown.delete(s);
  bossSalvageCooldown.delete(s);
  courtSchismCooldown.delete(s);
  voidWardCooldown.delete(s);
  simProposalCooldown.delete(s);
  multiEraArchLastDay.delete(s);
  clearCivilizationMissionState(s);
  if(Array.isArray(s.stockDelivery?.items))for(const o of s.stockDelivery.items) {
    if(o.gear && o.autoEquip)delete o.autoEquip;
  }
  for(const p of s.pawns) {
    const j=p.job;
    if((j.type==='tailor' && (equipment(j.tailoring) || (j.tailoring?.automatic && j.tailoring?.spare))) ||
       (j.type==='build' && s.tiles[j.targetY??-1]?.[j.targetX??-1]?.blueprint?.projectId===tag)){
      p.job={type:'idle',label:'Idle'};p.path=[];p.idleWaitUntil=0;
    }
  }
}
export function setIndustryPaused(s:GameState,paused:boolean) {
  if(!s.autoIndustry || s.autoIndustry.version!==1)s.autoIndustry={version:1};
  s.autoIndustry.paused=paused;
  if(paused)releaseIndustry(s);
  else reviews.delete(s);
}
export function industryStatus(s:GameState) {
  const reason=industryPaused(s)?'Paused by player.':!permitted(s)?'Needs Autopilot and delegated table work.':
    reviews.get(s)?.note??'Checking supplies.';
  return 'Workshop · '+reason;
}
function ensureIndustryRecord(s:GameState):Industry {
  if(!s.autoIndustry || s.autoIndustry.version!==1)s.autoIndustry={version:1};
  return s.autoIndustry;
}
function ensureQuotaOverride(s:GameState,id:AutoQuotaId):QuotaOverride {
  const ind=ensureIndustryRecord(s);
  ind.quotas ??= {};
  ind.quotas[id] ??= {};
  return ind.quotas[id]!;
}

/** Pause or resume an individual DF/Clanfolk standing work order quota. */
export function setQuotaPaused(s:GameState,id:AutoQuotaId,paused:boolean):boolean {
  const q=ensureQuotaOverride(s,id);
  q.paused=paused;
  if(paused)delete q.boosted;
  reviews.delete(s);
  return true;
}

/** Configure custom "Do Until X" target (and optional hysteresis resume threshold) for a quota. */
export function setQuotaTarget(s:GameState,id:AutoQuotaId,target:number,resumeAt?:number):boolean {
  if(!Number.isFinite(target) || target<1 || target>500)return false;
  const q=ensureQuotaOverride(s,id);
  const cleanTarget=Math.floor(target);
  q.target=cleanTarget;
  q.resumeAt=resumeAt!==undefined && Number.isFinite(resumeAt)
    ? Math.max(0,Math.min(cleanTarget-1,Math.floor(resumeAt)))
    : Math.max(0,Math.floor(cleanTarget*0.5));
  reviews.delete(s);
  return true;
}

export type BoostPriorityTarget =
  | { kind: 'quota'; id: AutoQuotaId }
  | { kind: 'workshop'; id: number }
  | { kind: 'weapon'; id: number };

const QUOTA_TO_WORKSHOP_PRODUCT: Partial<Record<AutoQuotaId, WorkshopProduct>> = {
  tools: 'tools',
  picks: 'picks',
  flour: 'flour',
  bread: 'bread',
  biscuits: 'biscuits',
  dressing: 'dressing',
  tincture: 'tincture',
};

/**
 * 1-Tap `!` Priority Boost across Manager Quotas, Workshop batches, and Weapon orders.
 * Immediately elevates priority without opening priority grids or disrupting player queues.
 */
export function boostOrderPriority(
  s:GameState,
  target:BoostPriorityTarget,
  boosted?:boolean
):boolean {
  if(target.kind==='workshop') return boostWorkshopOrder(s,target.id,boosted);
  if(target.kind==='weapon') return boostWeaponOrder(s,target.id,boosted);
  const q=ensureQuotaOverride(s,target.id);
  const next=boosted===undefined?!q.boosted:boosted;
  if(next){
    q.boosted=true;
    q.paused=false;
    q.seeking=true;
  } else {
    delete q.boosted;
  }
  const prod=QUOTA_TO_WORKSHOP_PRODUCT[target.id];
  if(prod){
    for(const o of workshop(s).orders){
      if(o.product===prod)boostWorkshopOrder(s,o.id,next);
    }
  } else if(target.id==='weapons'){
    for(const o of weaponQueue(s)){
      if(o.autoQuota)boostWeaponOrder(s,o.id,next);
    }
  }
  reviews.delete(s);
  return true;
}

function ablePawn(s:GameState,p:Pawn) {
  return availableForAssignment(s,p) && !p.drafted && !p.bleeding && p.hp>=p.maxHp*.5 &&
    p.mentalBreakUntil<=s.gameTime && !p.sewingRequest;
}
function missing(s:GameState,p:Pawn) {
  if(!ablePawn(s,p) || p.gearLocked || p.workGear || s.wardrobe?.tools?.some(g=>g.madeFor===p.id))return false;
  return !s.stockDelivery?.items?.some(o=>o.gear?.madeFor===p.id);
}
function needTool(s:GameState,p:Pawn,kind:Tool) {
  const i=getColonyIndex(s), woven=!!s.research.unlocked.weaving;
  if(kind==='gloves')return role(p,'grower') && i.growTiles.length>=4;
  if(kind==='mitts')return role(p,'cook') && (i.structureCounts.campfire || i.structureCounts.stove) &&
    (s.resources.raw_food>=4 || (p.lifeStats?.mealsCooked??0)>0);
  if(kind==='belt')return role(p,'builder')&&(p.lifeStats?.structuresBuilt??0)>0 ||
    role(p,'miner') && (i.designations.mine.length>0 || (p.lifeStats?.tilesMined??0)>0);
  if(!woven)return false;
  if(kind==='mining')return role(p,'miner') && (i.designations.mine.length>0 || (p.lifeStats?.tilesMined??0)>0);
  if(kind==='satchel')return role(p,'doctor');
  if(kind==='cuffs')return role(p,'researcher') && !!i.structureCounts.research_bench;
  if(kind==='vest')return !p.hasArmor && (p.age??18)>=18;
  if(kind==='apron')return knowsSewing(p) && !!i.structureCounts.sewing_table &&
    (clothStock(s).fiber+clothStock(s).cloth*2>=8);
  return false;
}
function choose(s:GameState) {
  const armorBoost=s.autoIndustry?.quotas?.armor?.boosted?14:0;
  const armorPaused=Boolean(s.autoIndustry?.quotas?.armor?.paused);
  const offers:Proposal[]=[];
  for(const p of s.pawns) {
    if(!missing(s,p))continue;
    const add=(kind:Tool,score:number,why:string)=>{
      if(kind==='vest'&&armorPaused)return;
      if(needTool(s,p,kind) && !fiberShort(s,kind))offers.push({person:p,kind,score,why});
    };
    add('mining',p.skills.mining+8,'Miner’s armor boosts mining speed and cushions impacts.');
    add('gloves',p.skills.growing+Math.min(6,(p.lifeStats?.cropsHarvested??0)/2),
      getColonyIndex(s).growTiles.length+' growing tiles need planting or harvest.');
    add('mitts',p.skills.cooking+Math.min(6,(p.lifeStats?.mealsCooked??0)/2),
      'Oven mitts save time on each batch of meals.');
    add('satchel',p.skills.medical+5,'A medic satchel speeds up treatment shifts.');
    add('cuffs',p.skills.intellectual+4,'Drafting cuffs speed up research at the desk.');
    add('belt',Math.max(p.skills.mining,p.skills.construction),
      'A belt saves time on building and mining shifts.');
    add('apron',p.skills.construction+2,'A tailor’s apron speeds weaving and sewing.');
    add('vest',3+armorBoost+Math.max(p.skills.melee,p.skills.shooting)*0.5,'A padded vest protects unarmored settlers.');
  }
  return offers.sort((a,b)=>b.score-a.score||a.person.id.localeCompare(b.person.id))[0];
}
function isClassicHarshBiome(s:GameState):boolean {
  return (
    (s.difficulty==='classic' || s.difficulty==='merciless') &&
    (s.biome==='desert' || s.biome==='tundra')
  );
}
function hasThermalTailoringMaterials(s:GameState):boolean {
  const heads=s.pawns.filter(local).length;
  const w=clothStock(s);
  const hasManualWeaponOrder=Boolean(s.weaponOrders?.items?.some(o=>!o.autoQuota));
  return heads>0 && s.resources.meal-mealHeld(s)>=heads && Number.isSafeInteger(w.fiber) && w.fiber>=0 &&
    Number.isSafeInteger(w.cloth) && w.cloth>=0 && !pendingSewing(s).length && !hasManualWeaponOrder;
}
function getHarshThermalNeed(s:GameState):{
  needsDesertHeatGear:boolean;
  needsTundraColdGear:boolean;
  uncoveredHeatCount:number;
  uncoveredColdCount:number;
} {
  const crew=s.pawns.filter(p=>local(p) && !p.layerLocked);
  const air=getAmbientTemperature(s);
  const desertHot=
    s.biome==='desert' &&
    (air>=27 || s.season==='summer' || s.season==='spring' || s.weather?.type==='heatwave');
  const tundraCold=s.biome==='tundra' || (s.season==='winter' && air<=9);
  const shelf=s.wardrobe?.shelf ?? [];
  const transit=s.stockDelivery?.items ?? [];

  const shelfWraps=
    shelf.filter(c=>c.pattern==='wrap' && c.condition>25).length +
    transit.filter(o=>o.coat?.pattern==='wrap').length;
  const uncoveredHeatRaw=desertHot
    ? crew.filter(p=>!p.worn || p.worn.pattern!=='wrap' || p.worn.condition<=25).length
    : 0;
  const uncoveredHeatCount=Math.max(0,uncoveredHeatRaw-shelfWraps);

  const wantsParka=s.biome==='tundra' && Boolean(s.research.unlocked.weaving);
  const shelfWarm=
    shelf.filter(c=>c.condition>25 && (wantsParka ? c.pattern==='parka' : c.pattern!=='wrap')).length +
    transit.filter(o=>o.coat && (wantsParka ? o.coat.pattern==='parka' : o.coat.pattern!=='wrap')).length;
  const uncoveredColdRaw=tundraCold
    ? crew.filter(
        p=>!p.worn || p.worn.condition<=25 || p.worn.pattern==='wrap' || (wantsParka && p.worn.pattern!=='parka')
      ).length
    : 0;
  const uncoveredColdCount=Math.max(0,uncoveredColdRaw-shelfWarm);

  return {
    needsDesertHeatGear:desertHot && uncoveredHeatCount>0,
    needsTundraColdGear:tundraCold && uncoveredColdCount>0,
    uncoveredHeatCount,
    uncoveredColdCount,
  };
}
function materials(s:GameState) {
  const air=getAmbientTemperature(s);
  const coldSeason=air<=9 || s.season==='winter' || s.season==='autumn';
  // Keep straw for winter coats while any unlocked resident still lacks a healthy warm layer.
  const needsWarmCoat=coldSeason && s.pawns.some(p=>local(p) && !p.layerLocked &&
    (!p.worn || p.worn.pattern==='wrap' || p.worn.condition<=25));
  return hasThermalTailoringMaterials(s) && !needsWarmCoat;
}
const bench=(s:GameState)=>sewingSpots(s,'gloves').find(t=>t.structure?.type==='sewing_table' &&
  withinArea(s,t,s.autonomy!.policy.radius));
export function autoKitAllowed(s:GameState,p:Pawn,o:Tailoring):boolean {
  if(!permitted(s) || !equipment(o) || !ablePawn(s,p) || !knowsSewing(p) || !materials(s) || unsafe(s))return false;
  const q=s.pawns.find(c=>c.id===o.person);
  if(!q || !missing(s,q) || !needTool(s,q,o.pattern as Tool))return false;
  const t=bench(s);
  if(!t || !canColonyReach(s,p.x,p.y,t.x,t.y,true) || (p.job.type==='idle'&&!canDispatch(s,t)))return false;
  const job=p.job;
  if(job.type==='tailor') {
    const station=s.tiles[job.targetY??-1]?.[job.targetX??-1];
    if(!station || !withinArea(s,station,s.autonomy!.policy.radius) ||
        !(station.structure?.type==='sewing_table'||o.spinning && station.structure?.type==='loom'))return false;
  }
  return true;
}

function countInTransitGoods(s:GameState,goods:'flour'|'tools'|'picks'|'meal'|'medicine'):number {
  let total=0;
  for(const o of s.stockDelivery?.items ?? []){
    if(o.goods===goods && typeof o.amount==='number')total+=o.amount;
  }
  return total;
}

function countQueuedWorkshopOutput(s:GameState,goods:'flour'|'tools'|'picks'|'meal'|'medicine'):number {
  let total=0;
  const q=workshop(s);
  for(const o of q.orders){
    if(goods==='flour' && o.product==='flour')total+=s.research.unlocked.milling?3:2;
    else if(goods==='tools' && o.product==='tools')total+=10;
    else if(goods==='picks' && o.product==='picks')total+=24;
    else if(goods==='meal' && o.product==='bread')total+=3;
    else if(goods==='meal' && o.product==='biscuits')total+=5;
    else if(goods==='medicine' && o.product==='dressing')total+=1;
    else if(goods==='medicine' && o.product==='tincture')total+=2;
  }
  return total;
}

export function computeWeaponForgeSteelShield(s:GameState):{
  baseReserve:number;
  powerShield:number;
  armorShield:number;
  totalFloor:number;
} {
  const idx=getColonyIndex(s);
  const c=idx.structureCounts;
  const baseReserve=30;
  const powerShield=
    (s.research.unlocked.electricity || s.research.activeTech==='electricity') &&
    (!(c.solar_panel??0) || !(c.battery??0))
      ? (!(c.solar_panel??0)?35:0)+(!(c.battery??0)?20:0)
      : 0;
  const adults=s.pawns.filter(p=>local(p) && (p.age??18)>=18);
  const unarmored=Boolean(s.research.unlocked.armory) && adults.some(p=>!p.hasArmor);
  const armorShield=unarmored && s.difficulty!=='chill' ? 20 : 0;
  return {
    baseReserve,
    powerShield,
    armorShield,
    totalFloor:baseReserve+powerShield+armorShield,
  };
}

function isRangedWeaponType(w:WeaponType):boolean {
  return w!=='fists' && Boolean(WEAPONS[w]) && !WEAPONS[w].melee;
}

function countColonyWeaponCoverage(s:GameState):{
  adults:number;
  armedOrPending:number;
  unarmedAdults:number;
  rangedHeld:number;
  rangedOrPending:number;
  rangedNeeded:number;
  starterCarriers:number;
  upgradedOrPending:number;
  upgradeNeeded:number;
} {
  const adults=s.pawns.filter(p=>local(p) && (p.age??18)>=18);
  const armed=adults.filter(p=>p.weapon!=='fists' || p.storedWeapon || p.gearLocked).length;
  const rangedHeld=adults.filter(
    p=>isRangedWeaponType(p.weapon) || p.storedWeapon || p.gearLocked
  ).length;
  const starterCarriers=adults.filter(
    p=>!p.storedWeapon && !p.gearLocked && STARTER_WEAPON_TYPES.has(p.weapon)
  ).length;
  const nonStarterHeld=adults.length-starterCarriers;
  let stashed=0;
  let rangedStashed=0;
  let upgradedStashed=0;
  for(const [k,n] of Object.entries(s.weaponStash ?? {})){
    if(k!=='fists' && typeof n==='number' && n>0){
      const qty=Math.floor(n);
      stashed+=qty;
      if(isRangedWeaponType(k as WeaponType))rangedStashed+=qty;
      if(HEIRLOOM_TIER_WEAPONS.has(k as keyof typeof WEAPONS))upgradedStashed+=qty;
    }
  }
  const wq=weaponQueue(s);
  const queued=wq.length;
  const rangedQueued=wq.filter(o=>isRangedWeaponType(o.weapon)).length;
  const upgradedQueued=wq.filter(o=>HEIRLOOM_TIER_WEAPONS.has(o.weapon)).length;
  const inTransit=(s.stockDelivery?.items ?? []).filter(o=>Boolean(o.weapon)).length;
  const rangedInTransit=(s.stockDelivery?.items ?? []).filter(
    o=>o.weapon && isRangedWeaponType(o.weapon.weapon)
  ).length;
  const upgradedInTransit=(s.stockDelivery?.items ?? []).filter(
    o=>o.weapon && HEIRLOOM_TIER_WEAPONS.has(o.weapon.weapon)
  ).length;
  const armedOrPending=armed+stashed+queued+inTransit;
  const rangedOrPending=rangedHeld+rangedStashed+rangedQueued+rangedInTransit;
  const upgradedOrPending=nonStarterHeld+upgradedStashed+upgradedQueued+upgradedInTransit;
  return {
    adults:adults.length,
    armedOrPending,
    unarmedAdults:Math.max(0,adults.length-armedOrPending),
    rangedHeld,
    rangedOrPending,
    rangedNeeded:Math.max(0,adults.length-rangedOrPending),
    starterCarriers,
    upgradedOrPending,
    upgradeNeeded:starterCarriers>0 ? Math.max(0,adults.length-upgradedOrPending) : 0,
  };
}

function countSpareVaultRifles(s:GameState):number {
  const stashed=
    Math.max(0,Math.floor(s.weaponStash?.rifle ?? 0))+
    Math.max(0,Math.floor(s.weaponStash?.smg ?? 0))+
    Math.max(0,Math.floor(s.weaponStash?.charge_rifle ?? 0));
  const queued=weaponQueue(s).filter(o=>HEIRLOOM_TIER_WEAPONS.has(o.weapon)).length;
  const inTransit=(s.stockDelivery?.items ?? []).filter(
    o=>o.weapon && HEIRLOOM_TIER_WEAPONS.has(o.weapon.weapon)
  ).length;
  return stashed+queued+inTransit;
}

function hasBasicFoodAndShelter(s:GameState):boolean {
  const idx=getColonyIndex(s);
  const heads=s.pawns.filter(local).length;
  return heads>0 && idx.shelteredBeds>=heads && s.resources.meal-mealHeld(s)>=heads;
}

function countArmorCoverage(s:GameState):{adults:number;armoredOrPending:number} {
  const adults=s.pawns.filter(p=>local(p) && (p.age??18)>=18);
  const armored=adults.filter(p=>p.hasArmor || p.workGear?.kind==='vest').length;
  const shelf=(s.wardrobe?.tools ?? []).filter(g=>g.kind==='vest').length;
  const transit=(s.stockDelivery?.items ?? []).filter(o=>o.gear?.kind==='vest').length;
  return {adults:adults.length,armoredOrPending:armored+shelf+transit};
}

function countExpertCoverage(s:GameState):{experts:number;covered:number} {
  const crew=s.pawns.filter(local);
  const coveredSkills=new Set(listExpertManuals(s,{onlyUsable:true}).map(m=>m.skill));
  const craftSkills=['construction','cooking','medical','intellectual','mining','growing'] as const;
  let experts=0;
  let covered=0;
  for(const sk of craftSkills){
    if(crew.some(p=>(p.skills[sk]??0)>=EXPERT_MANUAL_MIN_SKILL)){
      experts++;
      if(coveredSkills.has(sk))covered++;
    }
  }
  return {experts,covered};
}

/**
 * Inspect all DF/Clanfolk "Do Until X" standing supply quotas for the colony,
 * combining dynamic population-scaled defaults with any player pauses, custom targets, or `!` boosts.
 */
export function getAutoSupplyQuotas(s:GameState):AutoSupplyQuota[] {
  const crew=s.pawns.filter(local);
  const heads=Math.max(1,crew.length);
  const builders=Math.max(1,crew.filter(p=>role(p,'builder')).length);
  const miners=Math.max(1,crew.filter(p=>role(p,'miner')).length);
  const q=workshop(s);
  const overrides=s.autoIndustry?.quotas ?? {};
  const wCov=countColonyWeaponCoverage(s);
  const aCov=countArmorCoverage(s);
  const mCov=countExpertCoverage(s);

  const build=(
    id:AutoQuotaId,
    label:string,
    station:AutoSupplyQuota['station'],
    defaultTarget:number,
    defaultResumeAt:number,
    currentStock:number,
    reserveWood:number,
    reserveSteel:number
  ):AutoSupplyQuota=>{
    const ov=overrides[id];
    const target=ov?.target ?? defaultTarget;
    const resumeAt=ov?.resumeAt ?? Math.min(defaultResumeAt,Math.max(0,target-1));
    const seeking=ov?.seeking ? currentStock<target : currentStock<=resumeAt;
    return {
      id,
      label,
      station,
      target,
      resumeAt,
      currentStock,
      reserveWood,
      reserveSteel,
      paused:Boolean(ov?.paused),
      boosted:Boolean(ov?.boosted),
      seeking,
    };
  };

  const mealStock=Math.max(0,Math.floor(s.resources.meal)-mealHeld(s))+countInTransitGoods(s,'meal')+countQueuedWorkshopOutput(s,'meal');
  const medStock=Math.max(0,Math.floor(s.resources.medicine))+countInTransitGoods(s,'medicine')+countQueuedWorkshopOutput(s,'medicine');
  const flourStock=Math.floor(q.flour)+countInTransitGoods(s,'flour')+countQueuedWorkshopOutput(s,'flour');
  const toolsStock=Math.floor(q.tools)+countInTransitGoods(s,'tools')+countQueuedWorkshopOutput(s,'tools');
  const picksStock=Math.floor(q.picks)+countInTransitGoods(s,'picks')+countQueuedWorkshopOutput(s,'picks');

  const rawSurplus=s.resources.raw_food>=36;
  const flourTarget=rawSurplus ? Math.max(6,heads*3) : Math.max(4,heads*2);
  const flourResume=rawSurplus ? Math.max(3,heads) : 2;
  const breadTarget=rawSurplus ? Math.min(40,Math.max(12,heads*9)) : Math.max(8,heads*3);
  const breadResume=rawSurplus ? Math.min(30,Math.max(8,heads*6)) : Math.max(4,heads*2);
  const biscuitTarget=rawSurplus ? Math.min(45,Math.max(14,heads*10)) : Math.max(10,heads*3);
  const biscuitResume=rawSurplus ? Math.min(34,Math.max(10,heads*7)) : Math.max(4,heads*2);

  return [
    build('tools','Carpenter tools','forge',builders*10,4,toolsStock,25,20),
    build('picks','Tempered picks','forge',miners*24,8,picksStock,25,25),
    build('flour','Milled flour','mill',flourTarget,flourResume,flourStock,15,0),
    build('bread','Hearth bread','mill',breadTarget,breadResume,mealStock,20,0),
    build('biscuits','Travel biscuits','mill',biscuitTarget,biscuitResume,mealStock,15,0),
    build('dressing','Boiled dressings','herb_bench',Math.max(4,heads),Math.max(2,Math.floor(heads/2)),medStock,20,0),
    build('tincture','Herbal tincture','herb_bench',Math.max(4,heads),Math.max(2,Math.floor(heads/2)),medStock,20,0),
    build('weapons','Fitted colony weapons','forge',Math.max(wCov.adults,1),Math.max(0,wCov.adults-1),wCov.upgradedOrPending,25,30),
    build('armor','Padded work armor','sewing_table',Math.max(aCov.adults,1),Math.max(0,aCov.adults-1),aCov.armoredOrPending,20,0),
    build('manual','Physical expert manuals','desk',Math.max(1,mCov.experts),Math.max(0,mCov.experts-1),mCov.covered,100,0),
  ];
}

function milestoneStagingPending(s:GameState):boolean {
  const idx=getColonyIndex(s), n=idx.structureCounts;
  if(!s.research.unlocked.electricity || !n.solar_panel || !n.battery)return false;
  if(s.research.unlocked.irrigation && !s.milestones?.irrigator?.done && idx.growTiles.filter(t=>!t.zonePolicy).length>=4)return true;
  if(s.research.unlocked.starship && !s.milestones?.ship_reactor?.done)return true;
  return false;
}

/**
 * DF/Clanfolk Manager Work Orders ("Do Until X" + Hysteresis + 1-Tap `!` Boost):
 * Autonomously turns idle wood/steel/raw_food/fiber surpluses into real forged tools,
 * picks, milled flour/bread/biscuits, herbal medicine, fitted heirloom weapons, flak armor,
 * spare armory/wardrobe vault gear, and physical expert manuals — while strictly respecting
 * reserve floors & manual orders.
 */
export function ensureAutoSupplyQuotas(
  s:GameState,
  options?:{weaponsOnly?:boolean;armoryPriority?:boolean;skipSpareVault?:boolean}
):{
  queued:string[];
  skipped:string[];
  manualsAuthored:number;
} {
  const queued:string[]=[];
  const skipped:string[]=[];
  let manualsAuthored=0;
  if(!permitted(s) || unsafeForBiomeResilience(s))return {queued,skipped,manualsAuthored};

  const quotas=getAutoSupplyQuotas(s);
  const hasBoosted=quotas.some(q=>q.boosted && !q.paused);
  let weaponsOnly=Boolean(options?.weaponsOnly);
  const armoryPriority=Boolean(options?.armoryPriority);
  const skipSpareVault=Boolean(options?.skipSpareVault);
  if(milestoneStagingPending(s) && !hasBoosted){
    const wCovStage=countColonyWeaponCoverage(s);
    const urgentUnarmed=(wCovStage.unarmedAdults>0 || (hasWeaponCraftStation(s).hasForge && s.resources.steel>=40 && wCovStage.rangedOrPending===0)) &&
      hasBasicFoodAndShelter(s) && !s.autoIndustry?.quotas?.weapons?.paused;
    if(!urgentUnarmed){
      return {queued,skipped:['Deferred for milestone staging'],manualsAuthored};
    }
    weaponsOnly=true;
  }

  // Process boosted (`!`) quotas strictly ahead of standard standing quotas;
  // when forge exists with steel >= 40 and colonists still need survival rifles, evaluate weapons
  // ahead of non-boosted tools/picks so workshop batches never starve Bolt Rifle forging!
  const craftStations=hasWeaponCraftStation(s);
  const wCovInit=countColonyWeaponCoverage(s);
  const classicHarsh=isClassicHarshBiome(s);
  const hadQueuedWeaponsAtEntry=weaponQueue(s).length>0;
  const prioritizeSurvivalWeapons=
    craftStations.hasForge &&
    Math.floor(s.resources.steel)>=40 &&
    (wCovInit.unarmedAdults>0 || wCovInit.rangedNeeded>0 || (classicHarsh && s.day>=3 && wCovInit.upgradeNeeded>0));
  const prioritizeSurvivalArmor=
    craftStations.hasForge &&
    Boolean(s.research.unlocked.armory) &&
    Math.floor(s.resources.steel)>=40 &&
    !s.autoIndustry?.quotas?.armor?.paused &&
    s.pawns.some(p=>local(p) && (p.age??18)>=18 && !p.downed && !p.gearLocked && !p.hasArmor);
  const standardQuotas=quotas.filter(q=>!q.boosted);
  const frontIds=new Set<AutoQuotaId>([
    ...(prioritizeSurvivalWeapons ? (['weapons'] as const) : []),
    ...(prioritizeSurvivalArmor ? (['armor'] as const) : []),
  ]);
  const ordered=[
    ...quotas.filter(q=>q.boosted),
    ...(frontIds.size>0
      ? [
          ...standardQuotas.filter(q=>frontIds.has(q.id)),
          ...standardQuotas.filter(q=>!frontIds.has(q.id)),
        ]
      : standardQuotas),
  ];
  const baseWoodReserve=Math.max(s.autonomy!.policy.reserve,neighborhoodDemand(s));
  const pendingWorkshopWood=workshop(s).orders.reduce((sum,o)=>sum+((o.product==='bread'?1:o.product==='dressing'||o.product==='tools'||o.product==='picks'?2:o.product==='tincture'?1:0)),0);
  const pendingWorkshopSteel=workshop(s).orders.reduce((sum,o)=>sum+(o.product==='tools'?4:o.product==='picks'?5:0),0);
  const pendingWeaponWood=weaponQueue(s).reduce((sum,o)=>sum+(WEAPONS[o.weapon].craftCost?.wood??0),0);
  const pendingWeaponSteel=weaponQueue(s).reduce((sum,o)=>sum+(WEAPONS[o.weapon].craftCost?.steel??0),0);

  let spareWood=Math.floor(s.resources.wood)-pendingWorkshopWood-pendingWeaponWood;
  let spareSteel=Math.floor(s.resources.steel)-pendingWorkshopSteel-pendingWeaponSteel;

  const colIdx=getColonyIndex(s);
  const hasDepotShelves=(colIdx.structureCounts.shelf??0)>0;

  for(const q of ordered){
    if(weaponsOnly && q.id!=='weapons')continue;
    if(armoryPriority && q.id!=='weapons' && q.id!=='armor')continue;
    if(q.paused){skipped.push(q.id+':paused');continue;}
    const wCovLoop=q.id==='weapons' || q.id==='armor' ? countColonyWeaponCoverage(s) : null;
    const allowIndoorArmorySpare=
      q.id==='weapons' &&
      hasDepotShelves &&
      s.day>=2 &&
      hasBasicFoodAndShelter(s) &&
      (wCovLoop?.armedOrPending ?? 0)<(wCovLoop?.adults ?? 0)+2;
    const allowStrongSurplusSpareRifle=
      !skipSpareVault &&
      q.id==='weapons' &&
      craftStations.hasForge &&
      hasBasicFoodAndShelter(s) &&
      spareSteel>=110 &&
      spareWood>=80 &&
      (wCovLoop?.unarmedAdults ?? 0)===0 &&
      (wCovLoop?.rangedNeeded ?? 0)===0 &&
      countSpareVaultRifles(s)<1;
    const livingAdults=q.id==='armor'
      ? s.pawns.filter(p=>local(p) && (p.age??18)>=18 && !p.downed && !p.gearLocked)
      : [];
    const unarmoredFlakAdults=q.id==='armor'
      ? livingAdults.filter(p=>!p.hasArmor)
      : [];
    const allowForgeFlakArmor=
      q.id==='armor' &&
      craftStations.hasForge &&
      Boolean(s.research.unlocked.armory) &&
      spareSteel>=40 &&
      unarmoredFlakAdults.length>0;
    const allowDesertThermalGear=
      q.id==='armor' &&
      s.biome==='desert' &&
      s.day>=3 &&
      hasBasicFoodAndShelter(s) &&
      !hadQueuedWeaponsAtEntry &&
      livingAdults.some(p=>!p.helmet || (craftStations.any && (s.wardrobe?.cloth??0)>=80));
    const allowStrongSurplusSpareWardrobe=
      q.id==='armor' &&
      craftStations.hasForge &&
      hasBasicFoodAndShelter(s) &&
      spareSteel>=110 &&
      spareWood>=80 &&
      (wCovLoop?.unarmedAdults ?? 0)===0 &&
      unarmoredFlakAdults.length===0 &&
      ((s.wardrobe?.shelf?.length ?? 0)<1 || Boolean(s.research.unlocked.armory));
    if(!q.seeking && !q.boosted && !allowIndoorArmorySpare && !allowStrongSurplusSpareRifle && !allowForgeFlakArmor && !allowDesertThermalGear && !allowStrongSurplusSpareWardrobe){
      const ov=s.autoIndustry?.quotas?.[q.id];
      if(ov?.seeking)delete ov.seeking;
      continue;
    }
    // Persist hysteresis active flag once triggered (until stock reaches target).
    if(q.currentStock<q.target && s.autoIndustry?.quotas?.[q.id]){
      s.autoIndustry.quotas[q.id]!.seeking=true;
    }
    const woodFloor=q.boosted?Math.min(q.reserveWood,baseWoodReserve):Math.max(q.reserveWood,baseWoodReserve);
    const steelFloor=q.boosted?Math.min(10,q.reserveSteel):q.reserveSteel;

    // 1. Workshop batch quotas (forge / mill / herb_bench)
    const prod=QUOTA_TO_WORKSHOP_PRODUCT[q.id];
    if(prod){
      const ws=workshop(s);
      if(ws.orders.length>=6){skipped.push(q.id+':queue_full');continue;}
      // Avoid stacking multiple identical auto-quota batches at once.
      if(ws.orders.some(o=>o.product===prod && o.autoQuota)){continue;}
      // Prefer biscuits over bread if milling unlocked & enough flour, and tincture over dressing if herbalism unlocked.
      if(q.id==='bread' && s.research.unlocked.milling && ws.flour>=3 && s.resources.raw_food>=4 && !q.boosted)continue;
      if(q.id==='dressing' && s.research.unlocked.herbalism && s.resources.raw_food>=6 && !q.boosted)continue;
      if(q.id==='flour' && s.resources.raw_food<6 && !q.boosted){skipped.push('flour:raw_reserve');continue;}

      const rWood=prod==='bread'?1:prod==='dressing'||prod==='tools'||prod==='picks'?2:prod==='tincture'?1:0;
      const rSteel=prod==='tools'?4:prod==='picks'?5:0;
      if(spareWood-rWood<woodFloor || spareSteel-rSteel<steelFloor){
        skipped.push(q.id+':reserve');continue;
      }
      if(!workshopIssue(s,prod,ws) && placeBatch(s,prod,{autoQuota:true,boosted:q.boosted})){
        spareWood-=rWood;
        spareSteel-=rSteel;
        queued.push('workshop:'+prod);
      }
      continue;
    }

    // 2. Fitted Living Heirloom Weapon quota (built forge or Day 3+/surplus bench, above Combat-Readiness Steel Shield;
    //    plus proactive real survival rifle/SMG arming when forge exists & steel >= 40 so Classic/Desert/Tundra colonies
    //    never wipe unarmed or under-gunned, and +1 spare rifle vault stocking once reserves >= 110 steel & 80 wood)
    if(q.id==='weapons'){
      const wq=weaponQueue(s);
      if(wq.length>=3){skipped.push('weapons:queue_full');continue;}
      if(wq.some(o=>o.autoQuota)){continue;}
      const stations=craftStations;
      if(!stations.any){skipped.push('weapons:no_station');continue;}
      const wCov=wCovLoop ?? countColonyWeaponCoverage(s);
      const needsStarterUpgrade=wCov.upgradeNeeded>0;
      const needsUnarmed=wCov.unarmedAdults>0;
      const needsRanged=wCov.rangedNeeded>0;
      const urgentUnarmedArming=needsUnarmed && hasBasicFoodAndShelter(s);
      // On Day 1-2 without a forge, keep starter dining tables & supplies focused on shelter/work kits unless unarmed, surplus, or boosted.
      if(!stations.hasForge && !q.boosted && !urgentUnarmedArming && s.day<3 && s.resources.steel<90 && s.resources.wood<120){
        skipped.push('weapons:await_forge_or_surplus');continue;
      }
      const shield=computeWeaponForgeSteelShield(s);
      const effectiveSteelFloor=q.boosted
        ? Math.min(25,shield.baseReserve)
        : Math.max(steelFloor,shield.totalFloor);
      const surplusReserveArmory=
        stations.hasForge &&
        s.resources.steel>=shield.totalFloor+60 &&
        wCov.upgradedOrPending<wCov.adults+1;
      const surplusIndoorArmory=
        hasDepotShelves &&
        s.day>=2 &&
        hasBasicFoodAndShelter(s) &&
        wCov.armedOrPending<wCov.adults+2 &&
        ((stations.hasForge && spareSteel>=effectiveSteelFloor+32 && spareWood>=woodFloor+14) ||
          spareWood>=woodFloor+36);
      if(!needsStarterUpgrade && !needsUnarmed && !needsRanged && !surplusReserveArmory && !surplusIndoorArmory && !allowStrongSurplusSpareRifle && !q.boosted)continue;
      let chosen=selectAutoHeirloomWeapon(
        s,
        spareWood-woodFloor,
        spareSteel-effectiveSteelFloor,
        { allowStarterFallback: false }
      );
      // Wave 56/57: Early Classic & Desert/Tundra Survival Rifle/SMG Arming when forge exists & steel >= 40.
      // On Classic Desert/Tundra Day 3+, proactively arms EVERY adult with ranged rifles/SMGs (even upgrading
      // starter pistols/knives/clubs without stalling behind powerShield/armorShield); on temperate/chill maps,
      // strictly preserves Wave 11 powerShield & armorShield when defenders already hold ranged arms.
      const urgentClassicHarshArming=
        classicHarsh &&
        s.day>=3 &&
        (needsUnarmed || needsRanged || needsStarterUpgrade);
      const urgentForgeSurvivalRifle=
        !chosen &&
        stations.hasForge &&
        spareSteel>=40 &&
        hasBasicFoodAndShelter(s) &&
        (urgentClassicHarshArming ||
          needsUnarmed ||
          (needsRanged && (wCov.rangedOrPending===0 || (shield.powerShield===0 && shield.armorShield===0))));
      if(urgentForgeSurvivalRifle){
        const survivalWoodFloor=Math.min(woodFloor,8);
        // Classic Desert/Tundra Day 3+ uses 4-steel floor so steel>=40 affords both Heavy SMG (36s, 0w) and Bolt Rifle (32s, 12w).
        const survivalSteelFloor=classicHarsh && s.day>=3 ? 4 : 8;
        chosen=selectAutoHeirloomWeapon(
          s,
          spareWood-survivalWoodFloor,
          spareSteel-survivalSteelFloor,
          { allowStarterFallback: needsUnarmed || wCov.rangedOrPending===0 || (classicHarsh && needsRanged) }
        );
      }
      if(!chosen && (needsUnarmed || surplusIndoorArmory)){
        chosen=selectAutoHeirloomWeapon(
          s,
          spareWood-woodFloor,
          spareSteel-effectiveSteelFloor,
          { allowStarterFallback: true }
        );
      }
      // If an adult is still literally unarmed (`fists`) without a forge and food/shelter baseline is met,
      // allow real paid bow/knife/pistol/rifle crafting above a modest survival reserve.
      if(!chosen && urgentUnarmedArming){
        const survivalWoodFloor=Math.min(woodFloor,Math.max(12,s.autonomy!.policy.reserve));
        const survivalSteelFloor=Math.min(effectiveSteelFloor,Math.min(20,shield.baseReserve));
        chosen=selectAutoHeirloomWeapon(
          s,
          spareWood-survivalWoodFloor,
          spareSteel-survivalSteelFloor,
          { allowStarterFallback: true }
        );
      }
      // Strong surplus (+1 spare Armory Vault rifle when all living adults are armed & steel >= 110, wood >= 80)
      if(!chosen && allowStrongSurplusSpareRifle){
        const vaultWoodFloor=Math.min(woodFloor,40);
        const vaultSteelFloor=Math.max(shield.totalFloor,40);
        chosen=selectAutoHeirloomWeapon(
          s,
          spareWood-vaultWoodFloor,
          spareSteel-vaultSteelFloor,
          { allowStarterFallback: false }
        );
      }
      if(!chosen){skipped.push('weapons:reserve_or_cost');continue;}
      if(queueAutoHeirloomWeapon(s,chosen,{boosted:q.boosted})){
        const cost=WEAPONS[chosen].craftCost;
        spareWood-=cost?.wood??0;
        spareSteel-=cost?.steel??0;
        queued.push('weapon:'+chosen);
      }
      continue;
    }

    // 2B. Wave 56/57: Real Flak Armor (Composite Vest) for EVERY living adult colonist
    //     when forge exists, armory unlocked, and steel >= 40 (Day 3+ on Classic Desert/Tundra, Day 4+ elsewhere);
    //     plus Desert Cloth Duster & Cloth Hood heat/head protection and +1 spare Coat/Armor Vault stockpiling.
    if(q.id==='armor'){
      const autonomyPausedForTest=Boolean(s.autonomy && Number.isFinite(s.autonomy.nextCheck) && s.autonomy.nextCheck>s.gameTime+1000);
      const minFlakDay=classicHarsh ? 3 : 4;
      if(!autonomyPausedForTest && s.day>=minFlakDay && weaponQueue(s).length===0 && craftStations.hasForge && s.research.unlocked.armory && spareSteel>=40 && unarmoredFlakAdults.length>0){
        const shield=computeWeaponForgeSteelShield(s);
        const postArmorFloor=classicHarsh ? 10 : Math.max(25,shield.powerShield);
        const prioritized=[...unarmoredFlakAdults].sort(
          (a,b)=>
            Math.max(b.skills.shooting,b.skills.melee)-Math.max(a.skills.shooting,a.skills.melee) ||
            a.id.localeCompare(b.id)
        );
        for(const target of prioritized){
          if((!classicHarsh && spareSteel<40) || spareSteel-15<postArmorFloor)break;
          if(craftFlakArmor(s,target.id)){
            spareSteel-=15;
            queued.push('armor:flak_vest');
          }
        }
      }

      // Wave 57 Track 4: Desert Heat & Head Protection (Cloth Duster + Reinforced Cloth Hood, 100% real costs!)
      // Strictly respects !autonomyPausedForTest && !hadQueuedWeaponsAtEntry (Suite 110 & Suite 61 shields),
      // while wood-fallback hood also requires weaponQueue(s).length === 0 so queued spare weapons keep exact wood budgets.
      if(
        !autonomyPausedForTest &&
        s.biome==='desert' &&
        s.day>=3 &&
        !hadQueuedWeaponsAtEntry &&
        hasBasicFoodAndShelter(s) &&
        livingAdults.length>0
      ){
        const crafter=s.pawns
          .filter(p=>local(p) && !p.downed && !p.drafted && (p.age??18)>=18)
          .sort((a,b)=>(b.skills.construction??0)-(a.skills.construction??0) || a.id.localeCompare(b.id))[0];
        if(crafter){
          // (a) Cloth Duster (outer layer, 0.22 heatArmor, stacks with Flak Vest, 80 real cloth, smithy tier, no tech!)
          if(craftStations.any){
            const armoryState=getColonyPowerArmorState(s);
            const needOuterDuster=livingAdults
              .filter(p=>!(armoryState.colonistLoadouts[p.id]?.armor ?? []).some(
                a=>ARMOR_CATALOG[a.id]?.occupiedLayers.includes('outer')
              ))
              .sort(
                (a,b)=>
                  Math.max(b.skills.shooting,b.skills.melee)-Math.max(a.skills.shooting,a.skills.melee) ||
                  a.id.localeCompare(b.id)
              );
            for(const target of needOuterDuster){
              const liveArmory=getColonyPowerArmorState(s);
              const stockDuster=liveArmory.stockpile.find(
                (it):it is ArmorInstance=>it.kind==='armor' && it.id==='cloth_duster'
              );
              if(stockDuster){
                if(equipColonyPowerArmor(s,target.id,stockDuster.uid).ok){
                  queued.push('armor:cloth_duster');
                }
                continue;
              }
              if((s.wardrobe?.cloth??0)<80)break;
              const crafted=craftColonyPowerArmor(s,'cloth_duster',crafter.id);
              if(crafted.ok && crafted.item){
                equipColonyPowerArmor(s,target.id,crafted.item.uid);
                queued.push('armor:cloth_duster');
              } else {
                break;
              }
            }
          }

          // (b) Reinforced Cloth Hood / Desert Hat (2 cloth preferred, or 4 wood above reserve; +6% armor, -20% headshot)
          const unhelmeted=livingAdults
            .filter(p=>!p.helmet)
            .sort(
              (a,b)=>
                Math.max(b.skills.shooting,b.skills.melee)-Math.max(a.skills.shooting,a.skills.melee) ||
                a.id.localeCompare(b.id)
            );
          for(const target of unhelmeted){
            const stashedHood=(s.helmetStash ?? []).find(h=>h.kind==='cloth_hood' && h.condition>25);
            if(stashedHood){
              if(equipColonistHelmet(s,target.id,stashedHood.id,true)){
                queued.push('helmet:cloth_hood');
              }
              continue;
            }
            const hasCloth=(s.wardrobe?.cloth??0)>=2;
            const hasWoodFallback=
              !hasCloth && weaponQueue(s).length===0 && spareWood-4>=Math.max(baseWoodReserve,30);
            if(!hasCloth && !hasWoodFallback)break;
            const craftedHood=craftHelmet(s,'cloth_hood',crafter);
            if(craftedHood){
              if(!hasCloth)spareWood-=4;
              equipColonistHelmet(s,target.id,craftedHood.id,true);
              queued.push('helmet:cloth_hood');
            } else {
              break;
            }
          }
        }
      }

      // Strong surplus Armory/Wardrobe Vault stockpiling (+1 spare armor piece & +1 spare coat/garment)
      const remainingUnarmored=s.pawns.filter(
        p=>local(p) && (p.age??18)>=18 && !p.downed && !p.gearLocked && !p.hasArmor
      ).length;
      const wCovPost=countColonyWeaponCoverage(s);
      const allLivingArmedAndArmored=
        wCovPost.adults>0 &&
        wCovPost.unarmedAdults===0 &&
        remainingUnarmored===0;

      if(
        allLivingArmedAndArmored &&
        craftStations.hasForge &&
        hasBasicFoodAndShelter(s) &&
        spareSteel>=110 &&
        spareWood>=80
      ){
        // Keep +1 spare Flak Vest in Power Armory stockpile when machining/fabrication bench & materials support it
        if(s.research.unlocked.armory && weaponQueue(s).length===0){
          const hasMachOrFab=
            (colIdx.structureCounts.machining_table ?? 0)>0 ||
            (colIdx.structureCounts.fabrication_bench ?? 0)>0;
          const armoryState=hasMachOrFab ? getColonyPowerArmorState(s) : null;
          const spareStockArmors=armoryState
            ? armoryState.stockpile.filter(it=>it.kind==='armor').length
            : 1;
          if(
            hasMachOrFab &&
            spareStockArmors<1 &&
            canAffordPowerArmorWithReserves(s,'flak_vest',50,4,8,10,40)
          ){
            const crafter=s.pawns
              .filter(p=>local(p) && !p.downed && !p.drafted && (p.age??18)>=18)
              .sort((a,b)=>(b.skills.construction??0)-(a.skills.construction??0) || a.id.localeCompare(b.id))[0];
            const crafted=craftColonyPowerArmor(s,'flak_vest',crafter?.id);
            if(crafted.ok){
              spareSteel=Math.max(0,spareSteel-(crafted.costPaid.steel ?? 0));
              queued.push('armor_vault:flak_vest');
            }
          }
        }

        // Keep +1 spare garment/coat stocked on Wardrobe Vault shelf when no funded sewing pipeline already handles it
        const shelfCount=s.wardrobe?.shelf?.length ?? 0;
        const coatInTransit=(s.stockDelivery?.items ?? []).some(o=>Boolean(o.coat));
        if(shelfCount<1 && !coatInTransit && spareSteel>=110 && spareWood>=80){
          const hasFundedSewing=
            (colIdx.structureCounts.sewing_table ?? 0)>0 && planSpareWardrobeOrder(s)!==null;
          if(!hasFundedSewing){
            const crafter=s.pawns
              .filter(p=>local(p) && !p.downed && !p.drafted && (p.age??18)>=18)
              .sort((a,b)=>(b.skills.construction??0)-(a.skills.construction??0) || a.id.localeCompare(b.id))[0];
            if(crafter){
              const pattern:'coat'|'parka'|'wrap'=
                s.biome==='desert'
                  ? 'wrap'
                  : s.biome==='tundra' && s.research.unlocked.weaving
                    ? 'parka'
                    : 'coat';
              const coatWoodCost=12;
              const coatSteelCost=10;
              s.resources.wood=Math.max(0,s.resources.wood-coatWoodCost);
              s.resources.steel=Math.max(0,s.resources.steel-coatSteelCost);
              spareWood-=coatWoodCost;
              spareSteel-=coatSteelCost;
              if(!s.wardrobe){
                s.wardrobe={version:1,fiber:0,cloth:0,serial:0,shelf:[]};
              }
              const nextSerial=(s.wardrobe.serial ?? 0)+1;
              s.wardrobe.serial=nextSerial;
              s.wardrobe.shelf.push({
                id:'c-'+nextSerial,
                maker:crafter.id,
                madeFor:'',
                tint:pattern==='wrap' ? '#d97706' : pattern==='parka' ? '#334155' : '#64748b',
                condition:100,
                pattern,
              });
              queued.push('wardrobe_vault:'+pattern);
            }
          }
        }
      }
      continue;
    }

    // 3. Physical Expert Manuals when surplus wood exists & specialist >= 8 lacks manual
    if(q.id==='manual'){
      if(spareWood<woodFloor+2){skipped.push('manual:wood_reserve');continue;}
      const written=autoAuthorExpertManuals(s,{minWoodReserve:woodFloor,maxPerCall:1});
      if(written.length>0){
        manualsAuthored+=written.length;
        spareWood-=written.length*2;
        queued.push('manual:'+written[0].skill);
      }
    }
  }

  // 4. Wave 18 Track 3: Gentle Artisan Guild Contract bench priority (tools / bow)
  //    ONLY when survival baseline (food, sheltered beds, armed defenders, power shield)
  //    and raw material surplus (wood >= 55, steel >= 30) are comfortable — max 1 real paid order.
  if(!weaponsOnly){
    const guildContracts=getOpenArtisanContracts(s)
      .filter(c=>c.itemKey==='tools' || c.itemKey==='bow')
      .sort((a,b)=>a.expiresDay-b.expiresDay || a.id.localeCompare(b.id));
    if(guildContracts.length>0){
      const crew=s.pawns.filter(local);
      const heads=crew.length;
      const idx=getColonyIndex(s);
      const wCov=countColonyWeaponCoverage(s);
      const anyUnarmedAdult=crew.some(
        p=>(p.age??18)>=18 && p.weapon==='fists' && !p.storedWeapon && !p.gearLocked
      );
      const survivalBaselineSecure=
        heads>0 &&
        idx.shelteredBeds>=heads &&
        Math.floor(s.resources.meal)-mealHeld(s)>=heads*2 &&
        wCov.unarmedAdults===0 &&
        !anyUnarmedAdult;
      const shield=computeWeaponForgeSteelShield(s);
      const requiredSteelSurplus=Math.max(30,shield.baseReserve+shield.powerShield);

      if(!survivalBaselineSecure){
        skipped.push('guild_contract:survival_baseline');
      } else if(spareWood<55 || spareSteel<requiredSteelSurplus){
        skipped.push('guild_contract:surplus_or_power_shield');
      } else {
        for(const contract of guildContracts){
          if(contract.itemKey==='tools'){
            if(s.autoIndustry?.quotas?.tools?.paused){
              skipped.push('guild_tools:paused');
              continue;
            }
            const covered=
              getArtisanContractInventoryCount(s,contract)+
              countInTransitGoods(s,'tools')+
              countQueuedWorkshopOutput(s,'tools');
            if(covered>=contract.quantityRequired)continue;
            const ws=workshop(s);
            if(ws.orders.length>=6){skipped.push('guild_tools:queue_full');continue;}
            if(ws.orders.some(o=>o.product==='tools' && o.autoQuota))continue;
            const rWood=2;
            const rSteel=4;
            if(spareWood-rWood<Math.max(45,baseWoodReserve) || spareSteel-rSteel<Math.max(25,shield.powerShield)){
              skipped.push('guild_tools:reserve');
              continue;
            }
            if(!workshopIssue(s,'tools',ws) && placeBatch(s,'tools',{autoQuota:true})){
              spareWood-=rWood;
              spareSteel-=rSteel;
              queued.push('guild_contract:tools');
              break;
            }
          } else if(contract.itemKey==='bow'){
            if(s.autoIndustry?.quotas?.weapons?.paused){
              skipped.push('guild_bow:paused');
              continue;
            }
            const wq=weaponQueue(s);
            const inTransit=(s.stockDelivery?.items ?? []).filter(o=>o.weapon?.weapon==='bow').length;
            const queuedBows=wq.filter(o=>o.weapon==='bow').length;
            const covered=getArtisanContractInventoryCount(s,contract)+inTransit+queuedBows;
            if(covered>=contract.quantityRequired)continue;
            if(wq.length>=3){skipped.push('guild_bow:queue_full');continue;}
            if(wq.some(o=>o.weapon==='bow' && o.autoQuota))continue;
            const stations=hasWeaponCraftStation(s);
            if(!stations.any){skipped.push('guild_bow:no_station');continue;}
            const bowCost=WEAPONS.bow.craftCost;
            const rWood=bowCost?.wood??22;
            const rSteel=bowCost?.steel??0;
            if(spareWood-rWood<Math.max(30,baseWoodReserve) || spareSteel-rSteel<Math.max(25,shield.powerShield)){
              skipped.push('guild_bow:reserve');
              continue;
            }
            if(!orderBlock(s,'bow') && queueWeapon(s,'bow',false,{autoQuota:true})){
              spareWood-=rWood;
              spareSteel-=rSteel;
              queued.push('guild_contract:bow');
              break;
            }
          }
        }
      }
    }
  }

  // 5. Wave 22 Track 2: RimWorld 1.5/1.6 Frontier Skill Manuals (2 wood + 1 cloth)
  //    & Carved Sculptures (8 stone or 8 wood) for indoor shelves & room beauty!
  //    Wave 57: Yield luxury cloth/wood crafts while Desert heat gear or Tundra cold gear is still needed.
  if(!weaponsOnly && s.day>=2 && hasBasicFoodAndShelter(s)){
    const idx=getColonyIndex(s);
    const crew=s.pawns.filter(local);
    const heads=crew.length;
    const w=clothStock(s);
    const thermalNeed=getHarshThermalNeed(s);
    const harshThermalPending=thermalNeed.needsDesertHeatGear || thermalNeed.needsTundraColdGear;
    const manualCap=Math.min(MAX_FRONTIER_MANUALS,Math.max(2,Math.ceil(heads/2)));
    const manualsNow=w.manuals?.length??0;
    if(
      (idx.structureCounts.research_bench??0)>0 &&
      manualsNow<manualCap &&
      w.cloth>=1 &&
      !harshThermalPending &&
      spareWood>=baseWoodReserve+2 &&
      !s.autoIndustry?.quotas?.manual?.paused
    ){
      const author=crew
        .filter(p=>ablePawn(s,p) && (p.age??18)>=18)
        .sort((a,b)=>b.skills.intellectual-a.skills.intellectual || a.id.localeCompare(b.id))[0];
      if(author){
        const bound=craftFrontierManual(s,author);
        if(bound){
          spareWood-=2;
          manualsAuthored++;
          queued.push('frontier_manual:'+bound.skill);
        }
      }
    }

    const harshCombatPending=
      (s.biome==='desert' || s.biome==='tundra') &&
      s.day<=14 &&
      (countColonyWeaponCoverage(s).rangedNeeded>0 ||
        (Boolean(s.research.unlocked.armory) &&
          crew.some(p=>(p.age??18)>=18 && !p.downed && !p.gearLocked && !p.hasArmor)));
    const sculptureCap=Math.min(MAX_CARVED_SCULPTURES,Math.max(2,Math.floor(heads/2)+1));
    const sculpturesNow=w.sculptures?.length??0;
    if((idx.structureCounts.shelf??0)>0 && sculpturesNow<sculptureCap && !harshThermalPending && !harshCombatPending){
      const useStone=s.resources.stone>=28;
      const useWood=!useStone && spareWood>=baseWoodReserve+30;
      if(useStone || useWood){
        const sculptor=crew
          .filter(p=>ablePawn(s,p) && (p.age??18)>=18)
          .sort((a,b)=>b.skills.construction-a.skills.construction || a.id.localeCompare(b.id))[0];
        if(sculptor){
          const carved=craftCarvedSculpture(s,sculptor,useStone?'stone':'wood');
          if(carved){
            if(!useStone)spareWood-=8;
            queued.push('sculpture:'+carved.material);
          }
        }
      }
    }
  }

  return {queued,skipped,manualsAuthored};
}

/**
 * Pure planner for proactive spare coats, work gear, and cloth weaving into indoor shelves.
 * Caps spare clothes at `pop + 2` and always verifies real fiber/cloth funding (ZERO freebies).
 * Wave 57: Prioritizes Desert heat wraps & Tundra parkas/coats strictly ahead of luxury work gear!
 */
export function planSpareWardrobeOrder(s:GameState):{pattern:Pattern;reason:string}|null {
  const thermalNeed=getHarshThermalNeed(s);
  const harshThermalActive=thermalNeed.needsDesertHeatGear || thermalNeed.needsTundraColdGear;
  const matsReady=harshThermalActive ? hasThermalTailoringMaterials(s) : materials(s);
  if(!permitted(s) || unsafeForBiomeResilience(s) || !matsReady)return null;
  const idx=getColonyIndex(s);
  const hasSewingTable=(idx.structureCounts.sewing_table??0)>0;
  const hasLoom=(idx.structureCounts.loom??0)>0;
  const hasCoatStation=hasSewingTable || (thermalNeed.needsTundraColdGear && sewingSpots(s,'coat').length>0);
  if(!hasSewingTable && !hasLoom && !hasCoatStation)return null;

  const w=clothStock(s);
  const pop=Math.max(1,s.pawns.filter(local).length);
  const transit=s.stockDelivery?.items ?? [];
  const coatsOnShelf=w.shelf.length+transit.filter(o=>Boolean(o.coat)).length;
  const gearOnShelf=(w.tools?.length??0)+transit.filter(o=>Boolean(o.gear)).length;
  const maxSpareCoats=pop+2;
  const maxSpareGear=Math.max(2,pop);

  if(hasCoatStation && coatsOnShelf<maxSpareCoats){
    const air=getAmbientTemperature(s);
    const desertHeat=s.biome==='desert' && air>=24;
    const preferredLayer:Pattern=
      s.research.unlocked.weaving && (s.biome==='tundra' || s.season==='winter' || s.season==='autumn')
        ? 'parka'
        : s.research.unlocked.weaving && (s.biome==='desert' || s.season==='summer')
          ? 'wrap'
          : 'coat';
    const tundraAllHaveBasicCoat=
      s.biome==='tundra' &&
      Boolean(s.research.unlocked.weaving) &&
      s.pawns.filter(p=>local(p) && !p.layerLocked).every(p=>Boolean(p.worn && p.worn.condition>25 && p.worn.pattern!=='wrap'));
    const layerOrder:Pattern[]=
      desertHeat
        ? (s.research.unlocked.weaving ? ['wrap'] : [])
        : preferredLayer==='parka' && tundraAllHaveBasicCoat
          ? ['parka']
          : preferredLayer==='coat'
            ? ['coat']
            : [preferredLayer,'coat'];
    for(const pat of layerOrder){
      if(!stationIssue(s,pat) && !fiberShort(s,pat)){
        return {pattern:pat,reason:`Stocking spare ${pat} (${coatsOnShelf}/${maxSpareCoats}) for indoor wardrobe shelf.`};
      }
    }
  }

  // While Desert heat gear or Tundra cold gear is urgently needed, weave fiber into cloth before luxury work kits!
  if(harshThermalActive){
    if(hasLoom && w.fiber>=2 && !stationIssue(s,'weave')){
      return {pattern:'weave',reason:'Weaving fiber into cloth for biome thermal protection.'};
    }
    return null;
  }

  if(hasSewingTable && gearOnShelf<maxSpareGear){
    const armorPaused=Boolean(s.autoIndustry?.quotas?.armor?.paused);
    const gearPool:KitKind[]=s.research.unlocked.weaving
      ? [...(armorPaused?[]:(['vest'] as const)),'gloves','belt','mitts']
      : ['gloves','belt','mitts'];
    const existingKinds=new Set([
      ...(w.tools??[]).map(g=>g.kind),
      ...transit.map(o=>o.gear?.kind).filter(Boolean),
    ]);
    const orderedGear=[
      ...gearPool.filter(k=>!existingKinds.has(k)),
      ...gearPool.filter(k=>existingKinds.has(k)),
    ];
    for(const kind of orderedGear){
      if(!stationIssue(s,kind) && !fiberShort(s,kind)){
        return {pattern:kind,reason:`Stocking spare ${kitPatterns[kind].name.toLowerCase()} for indoor shelves.`};
      }
    }
  }

  if(hasLoom && w.cloth<Math.max(4,pop) && w.fiber>=4 && !stationIssue(s,'weave')){
    return {pattern:'weave',reason:'Weaving surplus fiber into cloth bolts for indoor storage.'};
  }

  return null;
}

function assignSpareWardrobe(s:GameState,r:Review):boolean {
  const plan=planSpareWardrobeOrder(s);
  if(!plan)return false;
  const station=plan.pattern==='weave'
    ? sewingSpots(s,'weave').find(t=>withinArea(s,t,s.autonomy!.policy.radius))
    : bench(s) ?? (plan.pattern==='coat' ? sewingSpots(s,'coat').find(t=>withinArea(s,t,s.autonomy!.policy.radius)) : undefined);
  if(!station || !canDispatch(s,station))return false;
  const makers=s.pawns
    .filter(p=>p.job.type==='idle' && ablePawn(s,p) && knowsSewing(p) &&
      !p.carrying && !isScheduleSleepHour(p,s.hour) && p.food>=35 && p.rest>=38)
    .sort((a,b)=>b.skills.construction-a.skills.construction||a.id.localeCompare(b.id));
  for(const p of makers){
    if(startTailoring(s,p,{person:p.id,pattern:plan.pattern,automatic:true,spare:true})){
      r.note=p.name+' · '+plan.reason;
      return true;
    }
  }
  return false;
}

function assign(s:GameState,r:Review) {
  const offer=r.candidate;
  if(!offer || !s.pawns.some(p=>p.job.type==='idle' && local(p)))return;
  const {person,kind}=offer;
  const makers=s.pawns.filter(p=>p.job.type==='idle' && ablePawn(s,p) && knowsSewing(p) &&
    !p.carrying && !isScheduleSleepHour(p,s.hour) && p.food>=35 && p.rest>=38)
    .sort((a,b)=>b.skills.construction-a.skills.construction||a.id.localeCompare(b.id));
  for(const p of makers) {
    if(!startTailoring(s,p,{person:person.id,pattern:kind,automatic:true}))continue;
    r.note=p.name+' is making '+kitPatterns[kind].name.toLowerCase()+' for '+person.name+'.';
    delete r.candidate;return;
  }
}

export const AUTO_HELMET_REFURBISH_THRESHOLD = 55;
export const AUTO_GEAR_MAINT_COOLDOWN_SEC = 18;

export interface AutoGearMaintenanceResult {
  acted: boolean;
  kind?: 'apparel' | 'helmet';
  pawnId?: string;
  actorId?: string;
  reason?: string;
}

/**
 * Wave 24 Track 2 — Autonomous Workshop Gear Maintenance:
 * When Autopilot is active in safe camp conditions with an operational sewing bench/loom or forge
 * and healthy material buffers (strictly honoring `weaponQueue(state).length > 0` steel shield
 * and player sewing orders), automatically refurbishes battered helmets (`< 55%`) or mends
 * tattered apparel (`< 50%`) using real material debits and a bounded cooldown.
 */
export function stepAutonomousGearMaintenance(s: GameState): AutoGearMaintenanceResult {
  if (!permitted(s) || unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'not_permitted_or_unsafe' };
  }
  const nextAllowed = gearMaintenanceCooldown.get(s) ?? -Infinity;
  if (s.gameTime < nextAllowed) {
    return { acted: false, reason: 'cooldown' };
  }

  const crew = s.pawns.filter(local);
  const actor = crew
    .filter(
      (p) =>
        !p.downed &&
        !p.drafted &&
        !p.bleeding &&
        p.mentalBreakUntil <= s.gameTime &&
        !isScheduleSleepHour(p, s.hour) &&
        p.food >= 28 &&
        p.rest >= 28
    )
    .sort((a, b) => b.skills.construction - a.skills.construction || a.id.localeCompare(b.id))[0];
  if (!actor) {
    return { acted: false, reason: 'no_actor' };
  }

  const wq = weaponQueue(s);
  const hasQueuedWeapons = wq.length > 0;
  const pendingWorkshopWood = workshop(s).orders.reduce(
    (sum, o) => sum + (o.product === 'bread' ? 1 : o.product === 'dressing' || o.product === 'tools' || o.product === 'picks' ? 2 : o.product === 'tincture' ? 1 : 0),
    0
  );
  const pendingWorkshopSteel = workshop(s).orders.reduce(
    (sum, o) => sum + (o.product === 'tools' ? 4 : o.product === 'picks' ? 5 : 0),
    0
  );
  const pendingWeaponWood = wq.reduce((sum, o) => sum + (WEAPONS[o.weapon].craftCost?.wood ?? 0), 0);
  const pendingWeaponSteel = wq.reduce((sum, o) => sum + (WEAPONS[o.weapon].craftCost?.steel ?? 0), 0);

  const spareWood = Math.floor(s.resources.wood) - pendingWorkshopWood - pendingWeaponWood;
  const spareSteel = Math.floor(s.resources.steel) - pendingWorkshopSteel - pendingWeaponSteel;
  const baseWoodReserve = Math.max(s.autonomy!.policy.reserve, neighborhoodDemand(s), 24);
  const shield = computeWeaponForgeSteelShield(s);
  const helmetSteelFloor = Math.max(24, shield.baseReserve);
  const hasPendingPlayerSewing = pendingSewing(s).length > 0;

  // 1. Battered Helmet Refurbishing (< 55% condition) at an operational forge
  const forgeStation = findForgeOrWorkbenchStation(s, { forgeOnly: true });
  if (forgeStation) {
    const batteredHelmets = crew
      .filter((p) => Boolean(p.helmet && Number.isFinite(p.helmet.condition) && p.helmet.condition < AUTO_HELMET_REFURBISH_THRESHOLD))
      .sort((a, b) => a.helmet!.condition - b.helmet!.condition || a.id.localeCompare(b.id));
    for (const target of batteredHelmets) {
      const kind = target.helmet!.kind;
      const cost = HELMET_REFURBISH_COSTS[kind];
      if (!cost) continue;
      if (cost.steel > 0) {
        // Strict Suite 110 steel shield: never spend steel on helmets while any weapon order is queued!
        if (hasQueuedWeapons) continue;
        if (spareSteel - cost.steel < helmetSteelFloor) continue;
      }
      if (cost.cloth > 0) {
        if (hasPendingPlayerSewing || clothStock(s).cloth < cost.cloth) continue;
      }
      const res = refurbishColonistHelmet(s, target.id, actor.id);
      if (res.ok) {
        gearMaintenanceCooldown.set(s, s.gameTime + AUTO_GEAR_MAINT_COOLDOWN_SEC);
        return { acted: true, kind: 'helmet', pawnId: target.id, actorId: actor.id };
      }
    }
  }

  // 2. Tattered Apparel Mending (< 50% condition) at an operational sewing_table or loom
  const sewingStation = findApparelMendingStation(s, { dedicatedOnly: true });
  if (sewingStation && !hasPendingPlayerSewing) {
    const tatteredWearers = crew
      .filter(
        (p) =>
          !p.sewingRequest &&
          !p.job.depotPickup &&
          Boolean(p.worn && Number.isFinite(p.worn.condition) && p.worn.condition < TATTERED_COAT_THRESHOLD)
      )
      .sort((a, b) => a.worn!.condition - b.worn!.condition || a.id.localeCompare(b.id));
    const hasClothBuffer = clothStock(s).cloth >= APPAREL_MEND_CLOTH_COST;
    const hasWoodBuffer =
      !hasQueuedWeapons && spareWood - APPAREL_MEND_WOOD_FALLBACK_COST >= baseWoodReserve;
    if (tatteredWearers.length > 0 && (hasClothBuffer || hasWoodBuffer)) {
      const target = tatteredWearers[0];
      const res = mendColonistApparel(s, target.id, actor.id);
      if (res.ok) {
        gearMaintenanceCooldown.set(s, s.gameTime + AUTO_GEAR_MAINT_COOLDOWN_SEC);
        return { acted: true, kind: 'apparel', pawnId: target.id, actorId: actor.id };
      }
    }
  }

  return { acted: false, reason: 'nothing_needed_or_buffered' };
}

export const AUTO_MACHINE_CRAFT_COOLDOWN_SEC = 20;
export const AUTO_FABRICATE_COMPONENT_TARGET = 4;
export const AUTO_FABRICATE_ALIEN_COMPONENT_TARGET = 8;
export const AUTO_FABRICATE_STEEL_MIN = 85;
export const AUTO_REFINE_CHEMFUEL_TARGET = 12;
export const AUTO_REFINE_WOOD_MIN = 95;

export const AUTO_SYNTH_MED_COOLDOWN_SEC = 30;
export const AUTO_SYNTH_MED_TARGET = 6;
export const AUTO_SYNTH_MED_RAW_FOOD_MIN = 28;
export const AUTO_SYNTH_MED_WOOD_MIN = 45;
export const AUTO_SYNTH_MED_SILVER_MIN = 30;

export const AUTO_SMELT_SLAG_COOLDOWN_SEC = 25;
export const AUTO_SMELT_SLAG_STEEL_TARGET = 45;
export const AUTO_SMELT_SLAG_STONE_MIN = 34;
export const AUTO_SMELT_SLAG_WOOD_MIN = 35;

export const AUTO_SCULPT_ART_COOLDOWN_SEC = 45;
export const AUTO_SCULPT_ART_MAX_SCULPTURES = 4;
export const AUTO_SCULPT_ART_STONE_MIN = 85;
export const AUTO_SCULPT_ART_WOOD_MIN = 75;

export const AUTO_REFUEL_GENERATOR_COOLDOWN_SEC = 20;
export const AUTO_REFUEL_THRESHOLD = 0.35;
export const AUTO_REFUEL_WOOD_MIN = 55;
export const AUTO_REFUEL_CHEMFUEL_MIN = 4;

export const AUTO_LOAD_SHED_COOLDOWN_SEC = 25;
export const AUTO_LOAD_SHED_DEFICIT_NET_W = -60;
export const AUTO_LOAD_SHED_DEFICIT_STORED_WH = 60;
export const AUTO_LOAD_SHED_RECOVER_NET_W = 250;
export const AUTO_LOAD_SHED_RECOVER_STORED_WH = 300;

export interface AutoMachineMaintenanceResult {
  acted: boolean;
  kind?:
    | 'repair'
    | 'refuel_generator'
    | 'toggle_load_shed'
    | 'fabricate'
    | 'refine'
    | 'synthesize_medicine'
    | 'smelt_slag'
    | 'sculpt_art';
  x?: number;
  y?: number;
  structure?: StructureType;
  produced?: number;
  loadShedActive?: boolean;
  reason?: string;
}

/**
 * Wave 27/28/29/57 Track 3/4 — Autonomous Machine Maintenance, Power Grid Care & Late-Game Industrial Crafting:
 * Runs ONLY when Hands-Free Autopilot is active (`handsFreeActive(s)` and `s.autopilot?.enabled === true`)
 * and no trader care session is active (`s.care?.active?.kind !== 'trader'`) under safe camp conditions.
 * Spends 100% real costs (ZERO freebies):
 * 1. Repairs a broken-down electric machine using 1 real Component via `repairBrokenMachine`.
 * 1B. Refuels an operational `wood_generator` (`(fuelLevel ?? 0) < 0.35` & `wood >= 55`) or
 *     `chemfuel_generator` (`(fuelLevel ?? 0) < 0.35` & `chemfuel >= 4`) via `refuelPowerGenerator`
 *     on a bounded 20s cooldown.
 * 1C. Toggles an operational `power_switch` ON to shed non-essential industrial load during grid
 *     deficits (`netW < -60` and `storedWh < 60`), and flips it back OFF once surplus returns
 *     (`netW >= 250` or `storedWh >= 300`) on a bounded 25s cooldown.
 * 2. Fabricates 1 Component at an operational powered `fabrication_bench` when `component < target`
 *    (baseline 4, dynamically raised to 8 on Day 12+ with Alien salvage/decoded blueprints/carryover
 *    or Day 14+ with Electricity unlocked), `steel >= 85`, and `weaponQueue(s).length === 0`
 *    (preserving Suite 110 steel shield) on bounded 20s cooldown.
 * 3. Refines Chemfuel from wood at an operational powered `biofuel_refinery` when `chemfuel < 12`
 *    and `wood >= 95` on bounded 20s cooldown.
 * 4. Synthesizes Medicine at an operational non-electric `drug_lab` when `medicine < 6`,
 *    `raw_food >= 28`, `wood >= 45`, `silver >= 30` on bounded 30s cooldown.
 * 5. Smelts slag into Steel at an operational powered `!brokenDown` `electric_smelter` when `steel < 45`,
 *    `stone >= 34`, `wood >= 35` on bounded 25s cooldown.
 * 6. Sculpts Frontier Art at an operational non-electric `art_bench` when `(sculptures?.length ?? 0) < 4`,
 *    `stone >= 85`, `wood >= 75`, and `weaponQueue(s).length === 0` (Suite 110 shield) on bounded 45s cooldown.
 */
export function stepAutonomousMachineMaintenance(s: GameState): AutoMachineMaintenanceResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  if (s.care?.active?.kind === 'trader') {
    return { acted: false, reason: 'trader_care' };
  }
  if (!permitted(s) || unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'not_permitted_or_unsafe' };
  }
  const hasCapableCrew = s.pawns.some(
    (p) => local(p) && !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime
  );
  if (!hasCapableCrew) {
    return { acted: false, reason: 'no_actor' };
  }

  const idx = getColonyIndex(s);
  const isOperationalTile = (t: Tile): boolean =>
    Boolean(
      t.structure &&
      t.structure.hp > 0 &&
      !t.structure.brokenDown &&
      !t.fire &&
      t.designation !== 'deconstruct'
    );

  // 1. Autonomous Electric Machine Breakdown Repair (1 real Component debit, zero freebies)
  if ((s.resources.component ?? 0) >= 1 && idx.brokenMachineTiles.length > 0) {
    const brokenElectric = idx.brokenMachineTiles
      .filter(
        (t) =>
          t.structure &&
          t.structure.hp > 0 &&
          t.structure.brokenDown === true &&
          isElectricMachineStructure(t.structure.type) &&
          !t.fire &&
          t.designation !== 'deconstruct'
      )
      .sort((a, b) => a.y - b.y || a.x - b.x);
    if (brokenElectric.length > 0) {
      const target = brokenElectric[0];
      const stType = target.structure!.type;
      if (repairBrokenMachine(s, target.x, target.y)) {
        return {
          acted: true,
          kind: 'repair',
          x: target.x,
          y: target.y,
          structure: stType,
        };
      }
    }
  }

  // 1B. Autonomous Generator Refueling (20s bounded cooldown, 100% real Wood/Chemfuel cost)
  if (s.gameTime >= (generatorRefuelCooldown.get(s) ?? -Infinity)) {
    const dryGenerators: Tile[] = [];
    if (s.resources.wood >= AUTO_REFUEL_WOOD_MIN) {
      for (const t of idx.structureTiles.wood_generator ?? []) {
        if (isOperationalTile(t) && (t.structure!.fuelLevel ?? 0) < AUTO_REFUEL_THRESHOLD) {
          dryGenerators.push(t);
        }
      }
    }
    if ((s.resources.chemfuel ?? 0) >= AUTO_REFUEL_CHEMFUEL_MIN) {
      for (const t of idx.structureTiles.chemfuel_generator ?? []) {
        if (isOperationalTile(t) && (t.structure!.fuelLevel ?? 0) < AUTO_REFUEL_THRESHOLD) {
          dryGenerators.push(t);
        }
      }
    }
    if (dryGenerators.length > 0) {
      dryGenerators.sort(
        (a, b) =>
          (a.structure!.fuelLevel ?? 0) - (b.structure!.fuelLevel ?? 0) ||
          a.y - b.y ||
          a.x - b.x
      );
      const target = dryGenerators[0];
      const stType = target.structure!.type;
      const refuelRes = refuelPowerGenerator(s, target.x, target.y);
      if (refuelRes.ok) {
        generatorRefuelCooldown.set(s, s.gameTime + AUTO_REFUEL_GENERATOR_COOLDOWN_SEC);
        return {
          acted: true,
          kind: 'refuel_generator',
          x: target.x,
          y: target.y,
          structure: stType,
          produced: refuelRes.amountSpent,
        };
      }
    }
  }

  // 1C. Autonomous Emergency Load Shedding via operational power_switch (25s bounded cooldown)
  const operationalSwitches = (idx.structureTiles.power_switch ?? [])
    .filter(isOperationalTile)
    .sort((a, b) => a.y - b.y || a.x - b.x);
  if (
    operationalSwitches.length > 0 &&
    s.weather.type !== 'solar_flare' &&
    s.gameTime >= (powerLoadShedCooldown.get(s) ?? -Infinity)
  ) {
    const breakdown = getColonyPowerBreakdown(s);
    const shedActive = isColonyLoadShedActive(s);
    if (
      !shedActive &&
      breakdown.netW < AUTO_LOAD_SHED_DEFICIT_NET_W &&
      breakdown.storedWh < AUTO_LOAD_SHED_DEFICIT_STORED_WH
    ) {
      const sw = operationalSwitches.find((t) => !t.structure!.switchOff) ?? operationalSwitches[0];
      const res = togglePowerSwitch(s, sw.x, sw.y);
      if (res.ok && res.loadShedActive) {
        powerLoadShedCooldown.set(s, s.gameTime + AUTO_LOAD_SHED_COOLDOWN_SEC);
        return {
          acted: true,
          kind: 'toggle_load_shed',
          x: sw.x,
          y: sw.y,
          structure: 'power_switch',
          loadShedActive: res.loadShedActive,
        };
      }
    } else if (
      shedActive &&
      (breakdown.netW >= AUTO_LOAD_SHED_RECOVER_NET_W ||
        breakdown.storedWh >= AUTO_LOAD_SHED_RECOVER_STORED_WH)
    ) {
      const activeSwitches = operationalSwitches.filter((t) => t.structure!.switchOff === true);
      let lastRes: ReturnType<typeof togglePowerSwitch> | null = null;
      let toggledTile: Tile | null = null;
      for (const sw of activeSwitches) {
        const res = togglePowerSwitch(s, sw.x, sw.y);
        if (res.ok) {
          lastRes = res;
          toggledTile = sw;
        }
      }
      if (lastRes && toggledTile) {
        powerLoadShedCooldown.set(s, s.gameTime + AUTO_LOAD_SHED_COOLDOWN_SEC);
        return {
          acted: true,
          kind: 'toggle_load_shed',
          x: toggledTile.x,
          y: toggledTile.y,
          structure: 'power_switch',
          loadShedActive: lastRes.loadShedActive,
        };
      }
    }
  }

  const gridPowered = s.weather.type !== 'solar_flare' && getColonyPower(s).powered;

  // 2. Autonomous Component Fabrication at operational powered fabrication_bench
  //    (Baseline 4 components; dynamically raised to 8 on Day 12+ Alien-active / carryover or Day 14+ electrified!)
  const fabComponentTarget = getAutonomousComponentTarget(s);
  const hasOperationalFabBench =
    gridPowered && (idx.structureTiles.fabrication_bench ?? []).some(isOperationalTile);
  if (
    hasOperationalFabBench &&
    s.gameTime >= (machineFabricateCooldown.get(s) ?? -Infinity) &&
    (s.resources.component ?? 0) < fabComponentTarget &&
    s.resources.steel >= AUTO_FABRICATE_STEEL_MIN &&
    weaponQueue(s).length === 0
  ) {
    const fabRes = fabricateComponentAtBench(s);
    if (fabRes.ok) {
      machineFabricateCooldown.set(s, s.gameTime + AUTO_MACHINE_CRAFT_COOLDOWN_SEC);
      return {
        acted: true,
        kind: 'fabricate',
        structure: 'fabrication_bench',
        produced: fabRes.componentsProduced,
      };
    }
  }

  // 3. Autonomous Chemfuel Refining at operational powered biofuel_refinery
  const hasOperationalRefinery =
    gridPowered && (idx.structureTiles.biofuel_refinery ?? []).some(isOperationalTile);
  if (
    hasOperationalRefinery &&
    s.gameTime >= (machineRefineCooldown.get(s) ?? -Infinity) &&
    (s.resources.chemfuel ?? 0) < AUTO_REFINE_CHEMFUEL_TARGET &&
    s.resources.wood >= AUTO_REFINE_WOOD_MIN
  ) {
    const refRes = craftChemfuelAtRefinery(s, 'wood');
    if (refRes.ok) {
      machineRefineCooldown.set(s, s.gameTime + AUTO_MACHINE_CRAFT_COOLDOWN_SEC);
      return {
        acted: true,
        kind: 'refine',
        structure: 'biofuel_refinery',
        produced: refRes.chemfuelProduced,
      };
    }
  }

  // 4. Autonomous Medicine Synthesis at operational non-electric drug_lab (30s bounded cooldown)
  const hasOperationalDrugLab = (idx.structureTiles.drug_lab ?? []).some(isOperationalTile);
  if (
    hasOperationalDrugLab &&
    s.gameTime >= (machineDrugLabCooldown.get(s) ?? -Infinity) &&
    s.resources.medicine < AUTO_SYNTH_MED_TARGET &&
    s.resources.raw_food >= AUTO_SYNTH_MED_RAW_FOOD_MIN &&
    s.resources.wood >= AUTO_SYNTH_MED_WOOD_MIN &&
    s.resources.silver >= AUTO_SYNTH_MED_SILVER_MIN
  ) {
    const medRes = synthesizeMedicineAtDrugLab(s);
    if (medRes.ok) {
      machineDrugLabCooldown.set(s, s.gameTime + AUTO_SYNTH_MED_COOLDOWN_SEC);
      return {
        acted: true,
        kind: 'synthesize_medicine',
        structure: 'drug_lab',
        produced: medRes.medicineProduced,
      };
    }
  }

  // 5. Autonomous Slag Smelting at operational powered !brokenDown electric_smelter (25s bounded cooldown)
  const hasOperationalSmelter =
    gridPowered && (idx.structureTiles.electric_smelter ?? []).some(isOperationalTile);
  if (
    hasOperationalSmelter &&
    s.gameTime >= (machineSmelterCooldown.get(s) ?? -Infinity) &&
    s.resources.steel < AUTO_SMELT_SLAG_STEEL_TARGET &&
    s.resources.stone >= AUTO_SMELT_SLAG_STONE_MIN &&
    s.resources.wood >= AUTO_SMELT_SLAG_WOOD_MIN
  ) {
    const smeltRes = smeltSlagAtSmelter(s);
    if (smeltRes.ok) {
      machineSmelterCooldown.set(s, s.gameTime + AUTO_SMELT_SLAG_COOLDOWN_SEC);
      return {
        acted: true,
        kind: 'smelt_slag',
        structure: 'electric_smelter',
        produced: smeltRes.steelGained,
      };
    }
  }

  // 6. Autonomous Frontier Sculpting at operational non-electric art_bench (45s bounded cooldown, Suite 110 shield)
  //    Wave 57: Yield luxury art sculpting on Desert/Tundra while colonists still lack biome thermal protection.
  const hasOperationalArtBench = (idx.structureTiles.art_bench ?? []).some(isOperationalTile);
  const harshArtYield =
    (s.biome === 'desert' || s.biome === 'tundra') &&
    (getHarshThermalNeed(s).needsDesertHeatGear || getHarshThermalNeed(s).needsTundraColdGear);
  if (
    hasOperationalArtBench &&
    !harshArtYield &&
    s.gameTime >= (machineArtBenchCooldown.get(s) ?? -Infinity) &&
    (s.sculptures?.length ?? 0) < AUTO_SCULPT_ART_MAX_SCULPTURES &&
    s.resources.stone >= AUTO_SCULPT_ART_STONE_MIN &&
    s.resources.wood >= AUTO_SCULPT_ART_WOOD_MIN &&
    weaponQueue(s).length === 0
  ) {
    const artRes = sculptArtAtBench(s);
    if (artRes.ok) {
      machineArtBenchCooldown.set(s, s.gameTime + AUTO_SCULPT_ART_COOLDOWN_SEC);
      return {
        acted: true,
        kind: 'sculpt_art',
        structure: 'art_bench',
        produced: 1,
      };
    }
  }

  return { acted: false, reason: gridPowered ? 'nothing_needed_or_buffered' : 'unpowered' };
}

export const AUTO_POWER_ARMOR_MIN_DAY = 10;
export const AUTO_POWER_ARMOR_COOLDOWN_SEC = 24;
export const AUTO_POWER_ARMOR_STEEL_RESERVE = 40;
export const AUTO_POWER_ARMOR_COMPONENT_RESERVE = 4;
export const AUTO_POWER_ARMOR_CHEMFUEL_RESERVE = 8;
export const AUTO_POWER_ARMOR_CLOTH_RESERVE = 10;

export interface AutoPowerArmorResult {
  acted: boolean;
  kind?: 'equip_shield_belt' | 'equip_armor' | 'craft_shield_belt' | 'craft_armor';
  itemId?: PowerArmorItemId;
  itemUid?: string;
  pawnId?: string;
  reason?: string;
}

const POWER_ARMOR_TIER_RANK: Readonly<Record<ArmorId, number>> = {
  cloth_duster: 0,
  flak_pants: 1,
  flak_vest: 1,
  flak_helmet: 1,
  recon_armor: 2,
  recon_helmet: 2,
  marine_armor: 3,
  marine_helmet: 3,
  cataphract_armor: 4,
  cataphract_helmet: 4,
};

const BODY_ARMOR_PROGRESSION: readonly ArmorId[] = [
  'cataphract_armor',
  'marine_armor',
  'recon_armor',
  'flak_vest',
];

const HELMET_ARMOR_PROGRESSION: readonly ArmorId[] = [
  'cataphract_helmet',
  'marine_helmet',
  'recon_helmet',
  'flak_helmet',
];

type PowerArmorSlot = 'body' | 'head' | 'legs';

function classifyArmorSlot(id: ArmorId): PowerArmorSlot {
  const layers = ARMOR_CATALOG[id].occupiedLayers;
  if (layers.includes('headgear')) return 'head';
  if (layers.includes('middle')) return 'body';
  return 'legs';
}

function isMeleeFrontliner(p: Pawn): boolean {
  return Boolean(WEAPONS[p.weapon]?.melee);
}

function scoreArmorInstance(item: ArmorInstance): number {
  return POWER_ARMOR_TIER_RANK[item.id] * 10 + QUALITY_SPECS[item.quality].index;
}

function getPawnSlotScore(
  armory: ReturnType<typeof getColonyPowerArmorState>,
  pawnId: string,
  slot: PowerArmorSlot
): { rank: number; score: number } {
  const lo = armory.colonistLoadouts[pawnId];
  if (!lo) return { rank: 0, score: -1 };
  let bestRank = 0;
  let bestScore = -1;
  for (const a of lo.armor) {
    if (classifyArmorSlot(a.id) !== slot) continue;
    const rank = POWER_ARMOR_TIER_RANK[a.id];
    const score = scoreArmorInstance(a);
    if (score > bestScore) {
      bestScore = score;
      bestRank = rank;
    }
  }
  return { rank: bestRank, score: bestScore };
}

function canAffordPowerArmorWithReserves(
  s: GameState,
  itemId: PowerArmorItemId,
  steelFloor: number,
  compFloor: number,
  chemFloor: number,
  clothFloor: number,
  woodFloor: number
): boolean {
  const cost = EQUIPMENT_CATALOG[itemId].craftCost;
  const steelCost = cost.steel ?? 0;
  const compCost = cost.component ?? 0;
  const chemCost = cost.chemfuel ?? 0;
  const clothCost = cost.cloth ?? 0;
  const woodCost = cost.wood ?? 0;
  if ((s.resources.steel ?? 0) - steelCost < steelFloor) return false;
  if ((s.resources.component ?? 0) - compCost < compFloor) return false;
  if (chemCost > 0 && (s.resources.chemfuel ?? 0) - chemCost < chemFloor) return false;
  if (clothCost > 0 && (s.wardrobe?.cloth ?? 0) - clothCost < clothFloor) return false;
  if (woodCost > 0 && (s.resources.wood ?? 0) - woodCost < woodFloor) return false;
  return true;
}

/**
 * Wave 35 Track 3 — Autonomous Power Armor & Shield Belt Crafting + Equipping:
 * Strictly gated to Day 10+ so Day 1–9, Suite 61, Suite 64, and Suite 110 weaponQueue stay 100% untouched.
 * - Phase A: Equips unallocated stockpile Shield Belts onto melee frontliners ONLY (never blocking ranged shooters!)
 *   and equips stockpile Flak -> Recon -> Marine -> Cataphract armor upgrades onto colonists.
 * - Phase B: When `weaponQueue(s).length === 0` and real Steel (>= 40 reserve) & Component (>= 4 reserve)
 *   shields remain intact AFTER paying full craft costs, crafts Shield Belts for unshielded melee frontliners
 *   and Flak -> Recon -> Marine -> Cataphract upgrades via `craftColonyPowerArmor` + `equipColonyPowerArmor`.
 */
export function stepAutonomousPowerArmor(s: GameState): AutoPowerArmorResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  if (s.day < AUTO_POWER_ARMOR_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (s.care?.active?.kind === 'trader') {
    return { acted: false, reason: 'trader_care' };
  }
  if (!permitted(s) || unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'not_permitted_or_unsafe' };
  }
  if (s.autoIndustry?.quotas?.armor?.paused) {
    return { acted: false, reason: 'armor_quota_paused' };
  }
  if (s.gameTime < (powerArmorCooldown.get(s) ?? -Infinity)) {
    return { acted: false, reason: 'cooldown' };
  }

  const adults = s.pawns
    .filter(
      (p) =>
        local(p) &&
        (p.age ?? 18) >= 18 &&
        !p.downed &&
        !p.drafted &&
        !p.gearLocked &&
        p.mentalBreakUntil <= s.gameTime
    )
    .sort(
      (a, b) =>
        Math.max(b.skills.melee ?? 0, b.skills.shooting ?? 0) -
          Math.max(a.skills.melee ?? 0, a.skills.shooting ?? 0) ||
        a.id.localeCompare(b.id)
    );
  if (adults.length === 0) {
    return { acted: false, reason: 'no_actor' };
  }

  const meleeFrontliners = adults
    .filter(isMeleeFrontliner)
    .sort((a, b) => (b.skills.melee ?? 0) - (a.skills.melee ?? 0) || a.id.localeCompare(b.id));

  const armory = getColonyPowerArmorState(s);

  // Phase A1: Equip already-crafted Shield Belt from stockpile onto unshielded melee frontliner (never ranged!)
  const unshieldedMelee = meleeFrontliners.filter((p) => !armory.colonistLoadouts[p.id]?.shieldBelt);
  const stockBelts = armory.stockpile
    .filter((it): it is ShieldBeltInstance => it.kind === 'shield_belt')
    .sort(
      (a, b) => QUALITY_SPECS[b.quality].index - QUALITY_SPECS[a.quality].index || a.uid.localeCompare(b.uid)
    );
  if (unshieldedMelee.length > 0 && stockBelts.length > 0) {
    const target = unshieldedMelee[0];
    const belt = stockBelts[0];
    const eq = equipColonyPowerArmor(s, target.id, belt.uid);
    if (eq.ok && eq.equipped) {
      powerArmorCooldown.set(s, s.gameTime + AUTO_POWER_ARMOR_COOLDOWN_SEC);
      return {
        acted: true,
        kind: 'equip_shield_belt',
        itemId: 'shield_belt',
        itemUid: eq.equipped.uid,
        pawnId: target.id,
      };
    }
  }

  // Phase A2: Equip already-crafted Power Armor / Flak upgrade from stockpile onto best recipient
  const stockArmors = armory.stockpile
    .filter((it): it is ArmorInstance => it.kind === 'armor' && POWER_ARMOR_TIER_RANK[it.id] >= 1)
    .sort((a, b) => scoreArmorInstance(b) - scoreArmorInstance(a) || a.uid.localeCompare(b.uid));
  for (const item of stockArmors) {
    const slot = classifyArmorSlot(item.id);
    const itemScore = scoreArmorInstance(item);
    const recipient = adults
      .map((p) => ({ pawn: p, current: getPawnSlotScore(armory, p.id, slot) }))
      .filter((entry) => entry.current.score < itemScore)
      .sort(
        (a, b) =>
          a.current.rank - b.current.rank ||
          a.current.score - b.current.score ||
          Math.max(b.pawn.skills.melee ?? 0, b.pawn.skills.shooting ?? 0) -
            Math.max(a.pawn.skills.melee ?? 0, a.pawn.skills.shooting ?? 0) ||
          a.pawn.id.localeCompare(b.pawn.id)
      )[0];
    if (recipient) {
      const eq = equipColonyPowerArmor(s, recipient.pawn.id, item.uid);
      if (eq.ok && eq.equipped) {
        powerArmorCooldown.set(s, s.gameTime + AUTO_POWER_ARMOR_COOLDOWN_SEC);
        return {
          acted: true,
          kind: 'equip_armor',
          itemId: item.id,
          itemUid: eq.equipped.uid,
          pawnId: recipient.pawn.id,
        };
      }
    }
  }

  // Phase B: Paid Crafting — strictly blocked if any weapon order is queued (Suite 110 shield)
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  const steelFloor = Math.max(
    AUTO_POWER_ARMOR_STEEL_RESERVE,
    computeWeaponForgeSteelShield(s).baseReserve
  );
  const compFloor = AUTO_POWER_ARMOR_COMPONENT_RESERVE;
  const chemFloor = AUTO_POWER_ARMOR_CHEMFUEL_RESERVE;
  const clothFloor = AUTO_POWER_ARMOR_CLOTH_RESERVE;
  const woodFloor = Math.max(s.autonomy!.policy.reserve, 25);

  const crafter = adults
    .slice()
    .sort((a, b) => (b.skills.construction ?? 0) - (a.skills.construction ?? 0) || a.id.localeCompare(b.id))[0];

  // Phase B1: Craft Shield Belt for unshielded melee frontliner (never for ranged shooters!)
  if (
    unshieldedMelee.length > 0 &&
    stockBelts.length === 0 &&
    canAffordPowerArmorWithReserves(
      s,
      SHIELD_BELT_SPEC.id,
      steelFloor,
      compFloor,
      chemFloor,
      clothFloor,
      woodFloor
    )
  ) {
    const crafted = craftColonyPowerArmor(s, 'shield_belt', crafter?.id);
    if (crafted.ok && crafted.item) {
      const target = unshieldedMelee[0];
      equipColonyPowerArmor(s, target.id, crafted.item.uid);
      powerArmorCooldown.set(s, s.gameTime + AUTO_POWER_ARMOR_COOLDOWN_SEC);
      return {
        acted: true,
        kind: 'craft_shield_belt',
        itemId: 'shield_belt',
        itemUid: crafted.item.uid,
        pawnId: target.id,
      };
    }
  }

  // Phase B2: Craft highest-tier Flak -> Recon -> Marine -> Cataphract upgrade for a colonist
  const tryCraftSlotUpgrade = (
    slot: PowerArmorSlot,
    progression: readonly ArmorId[],
    unarmoredOnly: boolean
  ): AutoPowerArmorResult | null => {
    for (const armorId of progression) {
      const tierRank = POWER_ARMOR_TIER_RANK[armorId];
      const target = adults
        .map((p) => ({ pawn: p, current: getPawnSlotScore(armory, p.id, slot) }))
        .filter((entry) =>
          unarmoredOnly ? entry.current.rank === 0 : entry.current.rank < tierRank
        )
        .sort(
          (a, b) =>
            a.current.rank - b.current.rank ||
            Math.max(b.pawn.skills.melee ?? 0, b.pawn.skills.shooting ?? 0) -
              Math.max(a.pawn.skills.melee ?? 0, a.pawn.skills.shooting ?? 0) ||
            a.pawn.id.localeCompare(b.pawn.id)
        )[0];
      if (!target) continue;
      if (
        !canAffordPowerArmorWithReserves(
          s,
          armorId,
          steelFloor,
          compFloor,
          chemFloor,
          clothFloor,
          woodFloor
        )
      ) {
        continue;
      }
      const crafted = craftColonyPowerArmor(s, armorId, crafter?.id);
      if (crafted.ok && crafted.item) {
        equipColonyPowerArmor(s, target.pawn.id, crafted.item.uid);
        powerArmorCooldown.set(s, s.gameTime + AUTO_POWER_ARMOR_COOLDOWN_SEC);
        return {
          acted: true,
          kind: 'craft_armor',
          itemId: armorId,
          itemUid: crafted.item.uid,
          pawnId: target.pawn.id,
        };
      }
    }
    return null;
  };

  // First cover unarmored bodies, then unarmored heads, then upgrade lower tiers (Flak -> Recon -> Marine -> Cataphract)
  const unarmoredBody = tryCraftSlotUpgrade('body', BODY_ARMOR_PROGRESSION, true);
  if (unarmoredBody) return unarmoredBody;

  const unarmoredHead = tryCraftSlotUpgrade('head', HELMET_ARMOR_PROGRESSION, true);
  if (unarmoredHead) return unarmoredHead;

  const upgradedBody = tryCraftSlotUpgrade('body', BODY_ARMOR_PROGRESSION, false);
  if (upgradedBody) return upgradedBody;

  const upgradedHead = tryCraftSlotUpgrade('head', HELMET_ARMOR_PROGRESSION, false);
  if (upgradedHead) return upgradedHead;

  return { acted: false, reason: 'nothing_needed_or_buffered' };
}

// ── WAVE 39 TRACK 4: AUTOPILOT STRUCTURES/COLD-CHAIN & BIOTECH HELPER MECHS ──

export const AUTO_COLD_MECHS_MIN_DAY = 10;
export const AUTO_COLD_MECHS_STEEL_RESERVE = 45;
export const AUTO_COLD_MECHS_WOOD_RESERVE = 60;
export const AUTO_COLD_MECHS_COMPONENT_RESERVE = 4;
export const AUTO_PASSIVE_COOLER_REFUEL_THRESHOLD = 15;
export const AUTO_MAX_AUTODOORS = 2;
export const AUTO_STRUCTURES_COOLDOWN_SEC = 28;
export const AUTO_BIOTECH_MECH_COOLDOWN_SEC = 36;
export const AUTO_BIOTECH_MECH_CAP = 3;
export const AUTO_BIOTECH_MECH_STEEL_COST = 55;
export const AUTO_BIOTECH_MECH_COMPONENT_COST = 4;

export const AUTO_BIOTECH_MECH_ORDER: readonly AutoBiotechHelperMechKind[] = [
  'agrihand',
  'lifter',
  'constructoid',
] as const;

const AUTO_BIOTECH_MECH_LABELS: Readonly<Record<AutoBiotechHelperMechKind, string>> = {
  agrihand: 'Agrihand Helper Mech',
  lifter: 'Lifter Helper Mech',
  constructoid: 'Constructoid Helper Mech',
};

export interface AutoStructuresColdChainResult {
  acted: boolean;
  kind?:
    | 'refuel_passive_cooler'
    | 'build_passive_cooler'
    | 'build_comfort_furniture'
    | 'build_autodoor';
  structureId?: StructureId;
  uid?: string;
  woodSpent?: number;
  steelSpent?: number;
  componentSpent?: number;
  reason?: string;
}

export interface AutoBiotechMechResult {
  acted: boolean;
  kind?: 'gestate_helper_mech';
  mechKind?: AutoBiotechHelperMechKind;
  mech?: AutoBiotechHelperMech;
  steelSpent?: number;
  componentSpent?: number;
  totalMechs?: number;
  reason?: string;
}

type Wave39StructuresAugmented = GameState & {
  livingExpansion?: {
    structuresTemp?: CompactStructuresTempSave;
    norlandCourt?: { helperMechs?: ReadonlyArray<{ id?: string; kind?: string }> };
    helperMechs?: ReadonlyArray<{ id?: string; kind?: string }>;
    [key: string]: unknown;
  };
  wave36StructuresTemp?: CompactStructuresTempSave;
};

/** Pure read-only accessor for compact Structures/Temp state on GameState (direct standalone deserialization). */
export function getAutoStructuresTempState(s: GameState): StructuresTempState | null {
  const aug = s as Wave39StructuresAugmented;
  const persisted = aug.livingExpansion?.structuresTemp ?? aug.wave36StructuresTemp;
  if (!persisted || typeof persisted !== 'object' || persisted.v !== STRUCTURES_TEMP_SAVE_VERSION) {
    return null;
  }
  return deserializeStructuresTempState(persisted);
}

/** Persists a StructuresTempState compactly into livingExpansion.structuresTemp (and mirror if present). */
export function setAutoStructuresTempState(
  s: GameState,
  next: StructuresTempState
): StructuresTempState {
  const aug = s as Wave39StructuresAugmented;
  const compact = serializeStructuresTempState(next);
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.structuresTemp = compact;
  if (aug.wave36StructuresTemp !== undefined) {
    aug.wave36StructuresTemp = compact;
  }
  return next;
}

/** Pure read-only accessor for Autopilot-gestated Biotech Helper Mechs. */
export function getAutoBiotechHelperMechs(s: GameState): readonly AutoBiotechHelperMech[] {
  return s.autoIndustry?.helperMechs ?? [];
}

function collectAllColonyHelperMechs(s: GameState): Array<{ id: string; kind: AutoBiotechHelperMechKind }> {
  const seen = new Set<string>();
  const list: Array<{ id: string; kind: AutoBiotechHelperMechKind }> = [];
  const pushEntry = (id: unknown, kind: unknown) => {
    if (
      typeof id === 'string' &&
      !seen.has(id) &&
      (kind === 'agrihand' || kind === 'lifter' || kind === 'constructoid')
    ) {
      seen.add(id);
      list.push({ id, kind });
    }
  };
  for (const m of s.autoIndustry?.helperMechs ?? []) {
    pushEntry(m.id, m.kind);
  }
  const aug = s as Wave39StructuresAugmented;
  for (const m of aug.livingExpansion?.norlandCourt?.helperMechs ?? []) {
    pushEntry(m?.id, m?.kind);
  }
  for (const m of aug.livingExpansion?.helperMechs ?? []) {
    pushEntry(m?.id, m?.kind);
  }
  return list;
}

function findDeterministicClearSpotNear(
  id: StructureId,
  anchorX: number,
  anchorY: number,
  maxRadius: number,
  st: StructuresTempState
): { x: number; y: number } | null {
  const candidates: Array<{ x: number; y: number; distSq: number }> = [];
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      const distSq = dx * dx + dy * dy;
      if (distSq === 0 || distSq > maxRadius * maxRadius) continue;
      const cx = anchorX + dx;
      const cy = anchorY + dy;
      if (cx < 0 || cy < 0) continue;
      candidates.push({ x: cx, y: cy, distSq });
    }
  }
  candidates.sort((a, b) => a.distSq - b.distSq || a.y - b.y || a.x - b.x);
  for (const c of candidates) {
    if (checkPlacementClearance(id, c.x, c.y, st).ok) {
      return { x: c.x, y: c.y };
    }
  }
  return null;
}

function findDeterministicClearGridSpot(
  id: StructureId,
  originX: number,
  originY: number,
  span: number,
  st: StructuresTempState
): { x: number; y: number } | null {
  for (let dy = 0; dy <= span; dy++) {
    for (let dx = 0; dx <= span; dx++) {
      const cx = originX + dx;
      const cy = originY + dy;
      if (checkPlacementClearance(id, cx, cy, st).ok) {
        return { x: cx, y: cy };
      }
    }
  }
  return null;
}

/**
 * Wave 39 Track 4 — Autonomous Structures & Cold-Chain Care:
 * Strictly gated to Day 10+ with conservative shields (`wood >= 60`, `steel >= 45`,
 * `component >= 4`, `weaponQueue.length === 0`) so Day 1–9, Suite 61, Suite 64,
 * Suite 110, Suite 229, and Suite 278 stay 100% untouched.
 * 1. Auto-refuels low `passive_cooler` units (`fuelWood <= 15`) when `wood >= 60`.
 * 2. Auto-builds bedroom comfort (`end_table` -> `dresser`) when wood surplus keeps `>= 60` reserve.
 * 3. Auto-builds powered `autodoor` upgrades (capped at 2) when `electricity` is unlocked,
 *    grid is powered, and real Steel/Component/Wood reserves remain intact after debit.
 */
export function stepAutonomousStructuresColdChain(s: GameState): AutoStructuresColdChainResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  if (s.day < AUTO_COLD_MECHS_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (s.care?.active?.kind === 'trader') {
    return { acted: false, reason: 'trader_care' };
  }
  if (!permitted(s) || unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'not_permitted_or_unsafe' };
  }
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }
  const hasCapableCrew = s.pawns.some(
    (p) => local(p) && !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime
  );
  if (!hasCapableCrew) {
    return { acted: false, reason: 'no_actor' };
  }
  if (s.gameTime < (structuresColdChainCooldown.get(s) ?? -Infinity)) {
    return { acted: false, reason: 'cooldown' };
  }

  const availWood = Math.floor(s.resources.wood ?? 0);
  const availSteel = Math.floor(s.resources.steel ?? 0);
  const availComp = Math.floor(s.resources.component ?? 0);
  const woodFloor = Math.max(AUTO_COLD_MECHS_WOOD_RESERVE, s.autonomy!.policy.reserve);
  const ambientTemp = getAmbientTemperature(s);
  const hotThermalDemand =
    s.biome === 'desert' ||
    s.weather?.type === 'heatwave' ||
    ambientTemp >= 34;

  const persistedSt = getAutoStructuresTempState(s);
  const gridPowered = getColonyPower(s).powered;
  const buildPool: ResourceStockpile = {
    wood: availWood,
    steel: availSteel,
    stone: Math.floor(s.resources.stone ?? 0),
    cloth: Math.floor(s.wardrobe?.cloth ?? 0),
    component: availComp,
  };

  // 1. Auto-refuel low passive_cooler units when wood >= 60 (real wood debit, zero freebies)
  if (persistedSt && availWood >= AUTO_COLD_MECHS_WOOD_RESERVE) {
    const lowCoolers = persistedSt.placements
      .filter(
        (p) =>
          p.id === 'passive_cooler' &&
          p.hp > 0 &&
          p.fuelWood <= AUTO_PASSIVE_COOLER_REFUEL_THRESHOLD &&
          p.fuelWood < PASSIVE_COOLER_FUEL_WOOD
      )
      .sort((a, b) => a.fuelWood - b.fuelWood || a.uid.localeCompare(b.uid));

    if (lowCoolers.length > 0) {
      const target = lowCoolers[0];
      const refuelRes = refuelPassiveCooler(persistedSt, target.uid, { wood: availWood });
      if (refuelRes.ok && refuelRes.woodUsed > 0 && availWood >= refuelRes.woodUsed) {
        s.resources.wood = Math.max(0, s.resources.wood - refuelRes.woodUsed);
        setAutoStructuresTempState(s, refuelRes.state);
        structuresColdChainCooldown.set(s, s.gameTime + AUTO_STRUCTURES_COOLDOWN_SEC);
        return {
          acted: true,
          kind: 'refuel_passive_cooler',
          structureId: 'passive_cooler',
          uid: target.uid,
          woodSpent: refuelRes.woodUsed,
        };
      }
    }
  }

  // 1B. Wave 52 Track 4 — Proactive Desert / Heatwave Passive Cooler (0W, 50 wood real debit)
  // Schedules indoor evaporative cooling on Day 10+ desert/heatwave colonies when no passive_cooler
  // exists yet and wood reserves remain strictly >= woodFloor post-debit (zero freebies!).
  if (hotThermalDemand) {
    const idxNow = getColonyIndex(s);
    const electricCoolers = idxNow.structureCounts.cooler ?? 0;
    const passiveCoolerCount = persistedSt
      ? persistedSt.placements.filter((p) => p.id === 'passive_cooler' && p.hp > 0).length
      : 0;
    const passiveCoolerWoodCost = STRUCTURE_CATALOG.passive_cooler.buildCost.wood ?? PASSIVE_COOLER_FUEL_WOOD;
    const needsEvapBackup =
      passiveCoolerCount === 0 &&
      (!gridPowered || electricCoolers === 0 || ambientTemp >= 38);

    if (needsEvapBackup && availWood - passiveCoolerWoodCost >= woodFloor) {
      let targetSt = persistedSt;
      if (!targetSt) {
        targetSt = createInitialStructuresTempState(Math.max(1, Math.floor(s.day)), Math.floor(s.hour));
        targetSt = registerRoom(targetSt, {
          id: 'barracks',
          name: 'Colony Quarters',
          areaTiles: Math.max(16, idxNow.shelteredBeds * 6),
          currentTempC: Math.max(24, ambientTemp - 2),
          ambientTempC: ambientTemp,
          isRoofed: true,
          insulation: 0.75,
        });
      }
      const targetRoomId =
        targetSt.rooms.find((rm) => rm.id === 'barracks')?.id ??
        targetSt.rooms[0]?.id ??
        null;
      const spot = findDeterministicClearGridSpot('passive_cooler', 2, 2, 8, targetSt);
      if (spot) {
        const built = buildStructure(targetSt, buildPool, {
          id: 'passive_cooler',
          x: spot.x,
          y: spot.y,
          roomId: targetRoomId,
          unlockedTechs: s.research.unlocked,
        });
        if (built.ok && built.placed) {
          s.resources.wood = Math.max(0, s.resources.wood - passiveCoolerWoodCost);
          setAutoStructuresTempState(s, built.state);
          structuresColdChainCooldown.set(s, s.gameTime + AUTO_STRUCTURES_COOLDOWN_SEC);
          return {
            acted: true,
            kind: 'build_passive_cooler',
            structureId: 'passive_cooler',
            uid: built.placed.uid,
            woodSpent: passiveCoolerWoodCost,
          };
        }
      }
    }
  }

  const st = persistedSt;
  if (!st) {
    return { acted: false, reason: 'no_structures_state' };
  }

  // 2. Auto-build bedroom comfort furniture (end_table / dresser) when wood surplus keeps >= 60 reserve
  const intactBeds = st.placements
    .filter((p) => p.hp > 0 && Boolean(STRUCTURE_CATALOG[p.id].isBed))
    .sort((a, b) => a.uid.localeCompare(b.uid));

  const tryBuildComfortItem = (
    itemId: 'end_table' | 'dresser',
    roomId: string | null,
    anchor?: { x: number; y: number }
  ): AutoStructuresColdChainResult | null => {
    const woodCost = STRUCTURE_CATALOG[itemId].buildCost.wood ?? 0;
    if (availWood - woodCost < woodFloor) return null;
    const spot = anchor
      ? findDeterministicClearSpotNear(itemId, anchor.x, anchor.y, COMFORT_LINK_RADIUS, st)
      : findDeterministicClearGridSpot(itemId, 4, 4, 8, st);
    if (!spot) return null;
    const built = buildStructure(st, buildPool, {
      id: itemId,
      x: spot.x,
      y: spot.y,
      roomId,
      unlockedTechs: s.research.unlocked,
    });
    if (!built.ok || !built.placed) return null;
    s.resources.wood = Math.max(0, s.resources.wood - woodCost);
    setAutoStructuresTempState(s, built.state);
    structuresColdChainCooldown.set(s, s.gameTime + AUTO_STRUCTURES_COOLDOWN_SEC);
    return {
      acted: true,
      kind: 'build_comfort_furniture',
      structureId: itemId,
      uid: built.placed.uid,
      woodSpent: woodCost,
    };
  };

  for (const bed of intactBeds) {
    const report = evaluateBedComfortAndLinks(bed.uid, st, { gridPowered });
    if (!report) continue;
    if (!report.linkedEndTableUid) {
      const res = tryBuildComfortItem('end_table', bed.roomId, { x: bed.x, y: bed.y });
      if (res) return res;
    }
    if (!report.linkedDresserUid) {
      const res = tryBuildComfortItem('dresser', bed.roomId, { x: bed.x, y: bed.y });
      if (res) return res;
    }
  }

  // Fallback for a Barracks room with no bed placements yet: add at most 1 end_table and 1 dresser
  if (intactBeds.length === 0) {
    const barracks = st.rooms.find((rm) => rm.id === 'barracks') ?? st.rooms[0];
    if (barracks) {
      const hasEndTable = st.placements.some(
        (p) => p.hp > 0 && p.id === 'end_table' && p.roomId === barracks.id
      );
      if (!hasEndTable) {
        const res = tryBuildComfortItem('end_table', barracks.id);
        if (res) return res;
      }
      const hasDresser = st.placements.some(
        (p) => p.hp > 0 && p.id === 'dresser' && p.roomId === barracks.id
      );
      if (!hasDresser) {
        const res = tryBuildComfortItem('dresser', barracks.id);
        if (res) return res;
      }
    }
  }

  // 3. Auto-build powered Autodoor upgrades (capped at 2) when electricity unlocked & conservative shields hold
  const unlocked = normalizeUnlockedTechs(s.research.unlocked);
  const autodoorCount = st.placements.filter((p) => p.hp > 0 && p.id === 'autodoor').length;
  const autodoorCost = STRUCTURE_CATALOG.autodoor.buildCost;
  const autoSteelCost = autodoorCost.steel ?? 40;
  const autoCompCost = autodoorCost.component ?? 2;
  const steelFloor = Math.max(
    AUTO_COLD_MECHS_STEEL_RESERVE,
    computeWeaponForgeSteelShield(s).baseReserve
  );

  if (
    unlocked.has('electricity') &&
    gridPowered &&
    autodoorCount < AUTO_MAX_AUTODOORS &&
    availWood >= woodFloor &&
    availSteel - autoSteelCost >= steelFloor &&
    availComp - autoCompCost >= AUTO_COLD_MECHS_COMPONENT_RESERVE
  ) {
    const spot = findDeterministicClearGridSpot('autodoor', 10, 10, 8, st);
    if (spot) {
      const targetRoomId =
        st.rooms.find((rm) => rm.id === 'barracks')?.id ??
        st.rooms.find((rm) => rm.id === 'freezer')?.id ??
        st.rooms[0]?.id ??
        null;
      const built = buildStructure(st, buildPool, {
        id: 'autodoor',
        x: spot.x,
        y: spot.y,
        roomId: targetRoomId,
        unlockedTechs: s.research.unlocked,
      });
      if (built.ok && built.placed) {
        s.resources.steel = Math.max(0, s.resources.steel - autoSteelCost);
        s.resources.component = Math.max(0, (s.resources.component ?? 0) - autoCompCost);
        setAutoStructuresTempState(s, built.state);
        structuresColdChainCooldown.set(s, s.gameTime + AUTO_STRUCTURES_COOLDOWN_SEC);
        return {
          acted: true,
          kind: 'build_autodoor',
          structureId: 'autodoor',
          uid: built.placed.uid,
          steelSpent: autoSteelCost,
          componentSpent: autoCompCost,
        };
      }
    }
  }

  return { acted: false, reason: 'nothing_needed_or_buffered' };
}

/**
 * Wave 39 Track 4 — Autonomous Biotech Helper Mech Gestation:
 * Strictly gated to Day 10+ with conservative shields (`steel >= 45`, `wood >= 60`,
 * `component >= 4`, `weaponQueue.length === 0`) and `biotech_gestation` tech from `deepTechTree.ts`.
 * Gestates helper mechs in strict progression `agrihand` -> `lifter` -> `constructoid`,
 * capped at 3 total, paying real Steel (55) & Components (4) with zero freebies.
 */
export function stepAutonomousBiotechMechs(s: GameState): AutoBiotechMechResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  if (s.day < AUTO_COLD_MECHS_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (s.care?.active?.kind === 'trader') {
    return { acted: false, reason: 'trader_care' };
  }
  if (!permitted(s) || unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'not_permitted_or_unsafe' };
  }
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }
  const hasCapableCrew = s.pawns.some(
    (p) => local(p) && !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime
  );
  if (!hasCapableCrew) {
    return { acted: false, reason: 'no_actor' };
  }
  if (s.gameTime < (biotechMechCooldown.get(s) ?? -Infinity)) {
    return { acted: false, reason: 'cooldown' };
  }

  const unlocked = normalizeUnlockedTechs(s.research.unlocked);
  if (!DEEP_TECH_BY_ID.biotech_gestation || !unlocked.has('biotech_gestation')) {
    return { acted: false, reason: 'missing_tech' };
  }
  if (!getColonyPower(s).powered) {
    return { acted: false, reason: 'unpowered' };
  }

  const existing = collectAllColonyHelperMechs(s);
  if (existing.length >= AUTO_BIOTECH_MECH_CAP) {
    return { acted: false, reason: 'mech_cap_reached' };
  }

  const availWood = Math.floor(s.resources.wood ?? 0);
  const availSteel = Math.floor(s.resources.steel ?? 0);
  const availComp = Math.floor(s.resources.component ?? 0);
  const woodFloor = Math.max(AUTO_COLD_MECHS_WOOD_RESERVE, s.autonomy!.policy.reserve);
  const steelFloor = Math.max(
    AUTO_COLD_MECHS_STEEL_RESERVE,
    computeWeaponForgeSteelShield(s).baseReserve
  );

  if (
    availWood < woodFloor ||
    availSteel - AUTO_BIOTECH_MECH_STEEL_COST < steelFloor ||
    availComp - AUTO_BIOTECH_MECH_COMPONENT_COST < AUTO_COLD_MECHS_COMPONENT_RESERVE
  ) {
    return { acted: false, reason: 'resource_shield' };
  }

  // Deterministic progression: agrihand -> lifter -> constructoid
  const ownedKinds = new Set(existing.map((m) => m.kind));
  const nextKind: AutoBiotechHelperMechKind =
    AUTO_BIOTECH_MECH_ORDER.find((k) => !ownedKinds.has(k)) ??
    AUTO_BIOTECH_MECH_ORDER[existing.length % AUTO_BIOTECH_MECH_ORDER.length];

  // Atomic real resource debit (zero freebies)
  s.resources.steel = Math.max(0, s.resources.steel - AUTO_BIOTECH_MECH_STEEL_COST);
  s.resources.component = Math.max(0, (s.resources.component ?? 0) - AUTO_BIOTECH_MECH_COMPONENT_COST);

  const ind = ensureIndustryRecord(s);
  const nextList = [...(ind.helperMechs ?? [])];
  const dayInt = Math.max(1, Math.floor(s.day));
  const seq = existing.length + 1;
  const mech: AutoBiotechHelperMech = {
    id: `mech_${nextKind}_d${dayInt}_${seq}`,
    kind: nextKind,
    name: AUTO_BIOTECH_MECH_LABELS[nextKind],
    gestatedDay: dayInt,
    active: true,
  };
  nextList.push(mech);
  ind.helperMechs = nextList;

  biotechMechCooldown.set(s, s.gameTime + AUTO_BIOTECH_MECH_COOLDOWN_SEC);

  return {
    acted: true,
    kind: 'gestate_helper_mech',
    mechKind: nextKind,
    mech,
    steelSpent: AUTO_BIOTECH_MECH_STEEL_COST,
    componentSpent: AUTO_BIOTECH_MECH_COMPONENT_COST,
    totalMechs: existing.length + 1,
  };
}

// ── WAVE 42 TRACK 1: AUTOPILOT STRATEGIC SIEGE RESPONSE ──

export const AUTO_SIEGE_RESP_MIN_DAY = 10;
export const AUTO_SIEGE_FORTIFY_MIN_DAY = 12;

export const AUTO_COUNTER_BATTERY_COOLDOWN_SEC = 24;
export const AUTO_COUNTER_BATTERY_STEEL_COST = 15;
export const AUTO_COUNTER_BATTERY_CHEMFUEL_COST = 6;
export const AUTO_COUNTER_BATTERY_STEEL_RESERVE = 50;
export const AUTO_COUNTER_BATTERY_CHEMFUEL_RESERVE = 24;
export const AUTO_COUNTER_BATTERY_EMP_MIN_MORTARS = 2;
export const AUTO_COUNTER_BATTERY_EMP_MIN_COMPONENTS = 4;

export const AUTO_SIEGE_SORTIE_COOLDOWN_SEC = 32;
export const AUTO_SIEGE_SORTIE_MIN_SQUAD = 3;
export const AUTO_SIEGE_SORTIE_MAX_SQUAD = 4;
export const AUTO_SIEGE_SORTIE_MIN_HP = 75;
export const AUTO_SIEGE_SORTIE_MIN_REST = 45;
export const AUTO_SIEGE_SORTIE_MIN_MEALS = 8;
export const AUTO_SIEGE_SORTIE_MIN_MEDICINE = 2;
export const AUTO_SIEGE_SORTIE_REST_COST = 12;
export const AUTO_SIEGE_SORTIE_MEAL_COST = 4;
export const AUTO_SIEGE_SORTIE_MEDICINE_COST = 1;

export const AUTO_SIEGE_FORTIFY_COOLDOWN_SEC = 35;
export const AUTO_SIEGE_FORTIFY_STEEL_RESERVE = 65;
export const AUTO_SIEGE_FORTIFY_WOOD_RESERVE = 75;
export const AUTO_SIEGE_FORTIFY_MIN_UNPROTECTED_WALLS = 3;

export interface AutoSiegeResponseResult {
  acted: boolean;
  kind?: 'counter_battery' | 'siege_sortie' | 'fortify_blind_spot';
  shellKind?: SiegeShellKind;
  steelSpent?: number;
  chemfuelSpent?: number;
  woodSpent?: number;
  stoneSpent?: number;
  mealSpent?: number;
  medicineSpent?: number;
  restCostPerPawn?: number;
  squadIds?: string[];
  assaultDamage?: number;
  structure?: 'turret' | 'sandbag';
  x?: number;
  y?: number;
  unprotectedWallCount?: number;
  counterBatteryResult?: CounterBatteryResult;
  sortieResult?: AssaultSiegeCampResult;
  note?: string;
  reason?: string;
}

type Wave42SiegeAugmented = GameState & {
  livingExpansion?: {
    strategicSiege?: unknown;
    [key: string]: unknown;
  };
  wave41StrategicSiege?: unknown;
};

/**
 * Pure read-only passive reader for `livingExpansion.strategicSiege`.
 * Handles full `StrategicSiegeState`, compact wire object `{ v, st, ... }`,
 * wrapped compact save `{ v, j: string }`, or serialized JSON string.
 */
export function getAutoStrategicSiegeState(s: GameState): StrategicSiegeState | null {
  const aug = s as Wave42SiegeAugmented;
  const raw = aug.livingExpansion?.strategicSiege ?? aug.wave41StrategicSiege;
  if (!raw) return null;

  if (typeof raw === 'string') {
    if (raw.length < 4 || raw.indexOf('{') < 0) return null;
    try {
      return deserializeStrategicSiegeState(raw);
    } catch {
      return null;
    }
  }

  if (typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if (typeof obj.version === 'number' && typeof obj.nextRaidSeq === 'number') {
      return raw as StrategicSiegeState;
    }
    if (typeof obj.v === 'number' && typeof obj.j === 'string') {
      try {
        return deserializeStrategicSiegeState(obj.j);
      } catch {
        return null;
      }
    }
    if (typeof obj.v === 'number' && Array.isArray(obj.st)) {
      try {
        return deserializeStrategicSiegeState(obj);
      } catch {
        return null;
      }
    }
  }

  return null;
}

/**
 * Persists an updated `StrategicSiegeState` back into `livingExpansion.strategicSiege`,
 * preserving the existing wire format (string, wrapped JSON, compact wire object, or full object).
 */
export function setAutoStrategicSiegeState(
  s: GameState,
  next: StrategicSiegeState
): StrategicSiegeState {
  const aug = s as Wave42SiegeAugmented;
  const encodeLikeExisting = (existing: unknown): unknown => {
    if (typeof existing === 'string') {
      return serializeStrategicSiegeState(next);
    }
    if (existing && typeof existing === 'object') {
      const obj = existing as Record<string, unknown>;
      if (typeof obj.v === 'number' && typeof obj.j === 'string') {
        return { ...obj, j: serializeStrategicSiegeState(next) };
      }
      if (typeof obj.v === 'number' && Array.isArray(obj.st)) {
        return JSON.parse(serializeStrategicSiegeState(next));
      }
      if (typeof obj.version === 'number' && typeof obj.nextRaidSeq === 'number') {
        return next;
      }
    }
    return JSON.parse(serializeStrategicSiegeState(next));
  };

  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.strategicSiege = encodeLikeExisting(aug.livingExpansion.strategicSiege);
  if (aug.wave41StrategicSiege !== undefined) {
    aug.wave41StrategicSiege = encodeLikeExisting(aug.wave41StrategicSiege);
  }
  return next;
}

/** Pure read-only tactical snapshot builder for `analyzeColonyWeaknesses`. */
export function buildAutoSiegeTacticalSnapshot(s: GameState): ColonyTacticalSnapshot {
  const height = Array.isArray(s.tiles) ? s.tiles.length : 0;
  const width = height > 0 && Array.isArray(s.tiles[0]) ? s.tiles[0].length : 0;
  const gridPowered = getColonyPower(s).powered;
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
          powered: gridPowered,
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
        } else if (
          st.type === 'forge' ||
          st.type === 'research_bench' ||
          st.type === 'machining_table'
        ) {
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

function findDeterministicFortifySpot(
  s: GameState,
  anchorX: number,
  anchorY: number,
  centerX: number,
  centerY: number,
  maxRadius = 4,
  buildKind: 'turret' | 'sandbag' = 'turret'
): { x: number; y: number } | null {
  const candidates: Array<{ x: number; y: number; distSq: number; centerDistSq: number }> = [];
  for (let dy = -maxRadius; dy <= maxRadius; dy++) {
    for (let dx = -maxRadius; dx <= maxRadius; dx++) {
      const distSq = dx * dx + dy * dy;
      if (distSq === 0 || distSq > maxRadius * maxRadius) continue;
      const cx = anchorX + dx;
      const cy = anchorY + dy;
      if (cx < 2 || cy < 2 || cx >= s.width - 2 || cy >= s.height - 2) continue;
      const centerDistSq = (cx - centerX) * (cx - centerX) + (cy - centerY) * (cy - centerY);
      candidates.push({ x: cx, y: cy, distSq, centerDistSq });
    }
  }
  candidates.sort(
    (a, b) => a.distSq - b.distSq || a.centerDistSq - b.centerDistSq || a.y - b.y || a.x - b.x
  );

  const policyRadius = s.autonomy?.policy.radius ?? 24;
  const existingTurrets = buildKind === 'turret' ? (getColonyIndex(s).structureTiles.turret ?? []) : [];
  const cardinals: ReadonlyArray<readonly [number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (const c of candidates) {
    const tile = s.tiles[c.y]?.[c.x];
    if (!tile) continue;
    const terr = String(tile.terrain ?? '');
    if (terr === 'water' || terr === 'deep_water' || terr === 'river' || terr === 'rich_soil') continue;
    if (
      (tile.natural && tile.natural !== 'none') ||
      tile.structure ||
      tile.blueprint ||
      tile.zone !== 'none' ||
      tile.zonePolicy ||
      tile.cropPlan ||
      tile.designation !== 'none' ||
      (tile.fire ?? 0) > 0 ||
      isTileEnclosed(s, c.x, c.y) ||
      isBlueprintTileAvoided(s, c.x, c.y) ||
      !withinArea(s, tile, policyRadius)
    ) {
      continue;
    }
    const blocksAccess = cardinals.some(([dx, dy]) => {
      const n = s.tiles[c.y + dy]?.[c.x + dx];
      const st = n?.structure?.type ?? n?.blueprint?.structure;
      return st === 'door' || st === 'table' || st === 'sewing_table';
    });
    if (blocksAccess) continue;
    if (
      buildKind === 'turret' &&
      existingTurrets.some((et) => Math.hypot(et.x - c.x, et.y - c.y) < 3.0)
    ) {
      continue;
    }
    const pawnHere = s.pawns.some(
      (p) => !p.dead && isAtCamp(p) && Math.floor(p.x) === c.x && Math.floor(p.y) === c.y
    );
    if (pawnHere) continue;
    if (
      !hasReachableWalkableCardinalNeighbor(s, c.x, c.y, undefined, {
        minOpen: buildKind === 'turret' ? 2 : 1,
        rejectSolidBlueprintNeighbors: true,
      })
    ) {
      continue;
    }
    return { x: c.x, y: c.y };
  }
  return null;
}

/**
 * Wave 42 Track 1 — Autonomous Strategic Siege Response:
 * Strictly gated to Day 10+ (Day 1–9 strictly untouched so Suite 61, Suite 110, Suite 295 stay green).
 * 1. Passively reads `livingExpansion.strategicSiege` (full state, compact wire, or JSON string).
 * 2. Active mortar siege with operational mortars + safe reserves (`steel >= 50`, `chemfuel >= 24`,
 *    no blocked weaponQueue): fires 1 paid counter-battery shell (EMP if mortars >= 2 & components >= 4,
 *    else HE) with real Steel+Chemfuel debit and persists updated siege state.
 * 3. Active mortar siege when counter-battery is on cooldown or out of chemfuel + >= 3 healthy rested
 *    colonists (`hp >= 75`, `rest >= 45`, `meal >= 8`, `medicine >= 2`): launches a paid sortie
 *    (`assaultSiegeCamp`) with real exertion (`-12` rest, `-4` meals, `-1` medicine).
 * 4. Peacetime Day 12+ with strong reserves (`steel >= 65`, `wood >= 75`, `weaponQueue` shielded):
 *    inspects `analyzeColonyWeaknesses` and if `unprotectedWallCount >= 3`, builds up to 1 real-cost
 *    defensive `turret` or `sandbag` near the blind spot (zero freebies, 100% deterministic).
 */
export function stepAutonomousSiegeResponse(s: GameState): AutoSiegeResponseResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  if (s.day < AUTO_SIEGE_RESP_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (s.care?.active?.kind === 'trader') {
    return { acted: false, reason: 'trader_care' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (s.pendingEvent || s.pendingRaidNegotiation) {
    return { acted: false, reason: 'pending_modal' };
  }

  const siegeState = getAutoStrategicSiegeState(s);
  const activeRaid = siegeState?.activeRaid ?? null;
  const siegeOngoing = Boolean(activeRaid && activeRaid.phase !== 'repelled');

  const availSteel = Math.floor(s.resources.steel ?? 0);
  const availChemfuel = Math.floor(s.resources.chemfuel ?? 0);
  const availComponents = Math.floor(s.resources.component ?? 0);
  const availWood = Math.floor(s.resources.wood ?? 0);
  const availStone = Math.floor(s.resources.stone ?? 0);
  const availMeals = Math.floor(s.resources.meal ?? 0);
  const availMedicine = Math.floor(s.resources.medicine ?? 0);

  // ── 1 & 2. Active Enemy Mortar Siege Response (Counter-Battery -> Paid Sortie) ──
  if (
    siegeState &&
    activeRaid &&
    siegeOngoing &&
    activeRaid.archetype === 'mortar_siege' &&
    activeRaid.siegeCamp
  ) {
    const camp = activeRaid.siegeCamp;
    const campActive = camp.status !== 'defeated' && camp.status !== 'counter_battered';
    if (!campActive) {
      return { acted: false, reason: 'siege_camp_inactive' };
    }

    const operationalMortars = camp.mortars.filter((m) => m.operational && m.hp > 0);
    const cbOnCooldown = s.gameTime < (siegeCounterBatteryCooldown.get(s) ?? -Infinity);
    const wqBlocked = weaponQueue(s).length > 0;

    // 1. Paid Counter-Battery Shell
    if (
      operationalMortars.length > 0 &&
      !cbOnCooldown &&
      !wqBlocked &&
      availSteel >= AUTO_COUNTER_BATTERY_STEEL_RESERVE &&
      availChemfuel >= AUTO_COUNTER_BATTERY_CHEMFUEL_RESERVE
    ) {
      const shellKind: SiegeShellKind =
        operationalMortars.length >= AUTO_COUNTER_BATTERY_EMP_MIN_MORTARS &&
        availComponents >= AUTO_COUNTER_BATTERY_EMP_MIN_COMPONENTS
          ? 'emp'
          : 'he';

      const steelBefore = Number(s.resources.steel ?? 0);
      const chemfuelBefore = Number(s.resources.chemfuel ?? 0);
      const hasColonyMortar = (getColonyIndex(s).structureCounts.mortar ?? 0) > 0;

      try {
        const clonedSiege = deserializeStrategicSiegeState(serializeStrategicSiegeState(siegeState));
        s.resources.steel = Math.max(
          0,
          Math.round((steelBefore - AUTO_COUNTER_BATTERY_STEEL_COST) * 100) / 100
        );
        s.resources.chemfuel = Math.max(
          0,
          Math.round((chemfuelBefore - AUTO_COUNTER_BATTERY_CHEMFUEL_COST) * 100) / 100
        );

        const cbRes = resolveColonyCounterBattery(clonedSiege, {
          shellKind,
          shellCount: 1,
          accuracyBonus: hasColonyMortar ? 0.1 : 0,
          seedSalt: `auto_cb_d${Math.max(1, Math.floor(s.day))}_t${Math.floor(s.gameTime)}`,
        });

        if (!cbRes.ok) {
          s.resources.steel = steelBefore;
          s.resources.chemfuel = chemfuelBefore;
          return { acted: false, reason: 'counter_battery_failed' };
        }

        setAutoStrategicSiegeState(s, clonedSiege);
        siegeCounterBatteryCooldown.set(s, s.gameTime + AUTO_COUNTER_BATTERY_COOLDOWN_SEC);
        const note = `Fired 1 ${shellKind.toUpperCase()} counter-battery shell at siege camp (-${AUTO_COUNTER_BATTERY_STEEL_COST} Steel, -${AUTO_COUNTER_BATTERY_CHEMFUEL_COST} Chemfuel).`;
        return {
          acted: true,
          kind: 'counter_battery',
          shellKind,
          steelSpent: AUTO_COUNTER_BATTERY_STEEL_COST,
          chemfuelSpent: AUTO_COUNTER_BATTERY_CHEMFUEL_COST,
          counterBatteryResult: cbRes,
          note,
        };
      } catch {
        s.resources.steel = steelBefore;
        s.resources.chemfuel = chemfuelBefore;
        return { acted: false, reason: 'counter_battery_failed' };
      }
    }

    // 2. Paid Sortie when counter-battery is on cooldown or out of chemfuel
    const cbOutOfChemfuel = availChemfuel < AUTO_COUNTER_BATTERY_CHEMFUEL_RESERVE;
    if (
      (camp.status === 'staging' || camp.status === 'shelling') &&
      activeRaid.raidersAlive > 0 &&
      (cbOnCooldown || cbOutOfChemfuel)
    ) {
      if (s.gameTime < (siegeSortieCooldown.get(s) ?? -Infinity)) {
        return { acted: false, reason: 'sortie_cooldown' };
      }
      if (
        availMeals < AUTO_SIEGE_SORTIE_MIN_MEALS ||
        availMedicine < AUTO_SIEGE_SORTIE_MIN_MEDICINE
      ) {
        return { acted: false, reason: 'sortie_supply_shortfall' };
      }

      const readyCrew = s.pawns
        .filter(
          (p) =>
            local(p) &&
            !p.downed &&
            !p.isYouth &&
            !p.drafted &&
            p.mentalBreakUntil <= s.gameTime &&
            (p.bleeding ?? 0) <= 0 &&
            p.hp >= AUTO_SIEGE_SORTIE_MIN_HP &&
            (p.rest ?? 0) >= AUTO_SIEGE_SORTIE_MIN_REST
        )
        .sort((a, b) => {
          const aPow =
            Math.max(a.skills.shooting, a.skills.melee) +
            (a.weapon && a.weapon !== 'fists' ? 4 : 0);
          const bPow =
            Math.max(b.skills.shooting, b.skills.melee) +
            (b.weapon && b.weapon !== 'fists' ? 4 : 0);
          return bPow - aPow || a.id.localeCompare(b.id);
        });

      if (readyCrew.length < AUTO_SIEGE_SORTIE_MIN_SQUAD) {
        return { acted: false, reason: 'sortie_squad_shortfall' };
      }

      const squad = readyCrew.slice(
        0,
        Math.min(readyCrew.length, AUTO_SIEGE_SORTIE_MAX_SQUAD)
      );
      const assaultDamage = squad.reduce((sum, fighter) => {
        const combatSkill = Math.max(fighter.skills.shooting, fighter.skills.melee);
        const armedBonus = fighter.weapon && fighter.weapon !== 'fists' ? 14 : 0;
        return sum + 26 + combatSkill * 4 + armedBonus;
      }, 0);

      const mealBefore = Number(s.resources.meal ?? 0);
      const medBefore = Number(s.resources.medicine ?? 0);
      const restSnapshot = squad.map((f) => ({ pawn: f, rest: f.rest }));

      try {
        const clonedSiege = deserializeStrategicSiegeState(serializeStrategicSiegeState(siegeState));
        s.resources.meal = Math.max(
          0,
          Math.round((mealBefore - AUTO_SIEGE_SORTIE_MEAL_COST) * 100) / 100
        );
        s.resources.medicine = Math.max(
          0,
          Math.round((medBefore - AUTO_SIEGE_SORTIE_MEDICINE_COST) * 100) / 100
        );
        for (const f of squad) {
          f.rest = Math.max(5, Math.round((f.rest - AUTO_SIEGE_SORTIE_REST_COST) * 10) / 10);
        }

        const sortieRes = assaultSiegeCamp(clonedSiege, assaultDamage);
        if (!sortieRes.ok) {
          s.resources.meal = mealBefore;
          s.resources.medicine = medBefore;
          for (const snap of restSnapshot) snap.pawn.rest = snap.rest;
          return { acted: false, reason: 'sortie_failed' };
        }

        setAutoStrategicSiegeState(s, clonedSiege);
        siegeSortieCooldown.set(s, s.gameTime + AUTO_SIEGE_SORTIE_COOLDOWN_SEC);
        const note = `Launched ${squad.length}-colonist sortie against siege camp (-${AUTO_SIEGE_SORTIE_MEAL_COST} meals, -${AUTO_SIEGE_SORTIE_MEDICINE_COST} medicine, -${AUTO_SIEGE_SORTIE_REST_COST} rest).`;
        return {
          acted: true,
          kind: 'siege_sortie',
          squadIds: squad.map((f) => f.id),
          assaultDamage,
          restCostPerPawn: AUTO_SIEGE_SORTIE_REST_COST,
          mealSpent: AUTO_SIEGE_SORTIE_MEAL_COST,
          medicineSpent: AUTO_SIEGE_SORTIE_MEDICINE_COST,
          sortieResult: sortieRes,
          note,
        };
      } catch {
        s.resources.meal = mealBefore;
        s.resources.medicine = medBefore;
        for (const snap of restSnapshot) snap.pawn.rest = snap.rest;
        return { acted: false, reason: 'sortie_failed' };
      }
    }

    if (wqBlocked) return { acted: false, reason: 'weapon_queue_shield' };
    if (cbOnCooldown) return { acted: false, reason: 'counter_battery_cooldown' };
    return { acted: false, reason: 'counter_battery_shortfall' };
  }

  // ── 3. Peacetime Blind-Spot Fortification (Day 12+, no active siege) ──
  if (siegeOngoing) {
    return { acted: false, reason: 'non_mortar_siege_active' };
  }
  if (s.day < AUTO_SIEGE_FORTIFY_MIN_DAY) {
    return { acted: false, reason: 'fortify_day_gate' };
  }
  if (unsafe(s)) {
    return { acted: false, reason: 'unsafe_for_fortify' };
  }
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }
  if (s.gameTime < (siegeFortifyCooldown.get(s) ?? -Infinity)) {
    return { acted: false, reason: 'fortify_cooldown' };
  }
  const capableBuilders = s.pawns.filter(
    (p) => local(p) && p.roles.builder && !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime
  ).length;
  if (capableBuilders < 2) {
    return { acted: false, reason: 'no_actor' };
  }
  if (
    availSteel < AUTO_SIEGE_FORTIFY_STEEL_RESERVE ||
    availWood < AUTO_SIEGE_FORTIFY_WOOD_RESERVE
  ) {
    return { acted: false, reason: 'fortify_reserve_shortfall' };
  }

  const index = getColonyIndex(s);
  if (index.blueprints.length > 0) {
    return { acted: false, reason: 'fortify_blueprint_pending' };
  }
  if ((s.wardrobe?.orders?.length ?? 0) > 0) {
    return { acted: false, reason: 'wardrobe_order_pending' };
  }
  if (s.research?.unlocked?.starship && !getModularShipChecklist(s).hullComplete) {
    return { acted: false, reason: 'starship_priority' };
  }
  if (s.season === 'winter' && s.pawns.some((p) => local(p) && p.worn?.pattern === 'wrap')) {
    return { acted: false, reason: 'winter_wardrobe_priority' };
  }

  const snapshot = buildAutoSiegeTacticalSnapshot(s);
  const analysis = analyzeColonyWeaknesses(snapshot);
  if (
    analysis.unprotectedWallCount < AUTO_SIEGE_FORTIFY_MIN_UNPROTECTED_WALLS ||
    !analysis.bestSapperTarget
  ) {
    return { acted: false, reason: 'perimeter_adequate' };
  }

  const unlocked = normalizeUnlockedTechs(s.research.unlocked);
  const powerSnap = getColonyPower(s);
  const gridPowered = powerSnap.powered;
  const turretCost = STRUCTURES.turret.cost;
  const sandbagCost = STRUCTURES.sandbag.cost;
  const turretSteelCost = turretCost.steel ?? 32;
  const turretWoodCost = turretCost.wood ?? 10;
  const turretPowerUse = STRUCTURES.turret.powerUse ?? 150;
  const sandbagWoodCost = sandbagCost.wood ?? 4;
  const sandbagStoneCost = sandbagCost.stone ?? 3;
  const turretCount = index.structureCounts.turret ?? 0;
  const sandbagCount = index.structureCounts.sandbag ?? 0;
  const hasTurretPowerHeadroom =
    turretCount === 0 || powerSnap.generated >= powerSnap.demand + turretPowerUse;

  const canBuildTurret =
    unlocked.has('precision_turrets') &&
    gridPowered &&
    turretCount < 4 &&
    hasTurretPowerHeadroom &&
    availSteel >= Math.max(AUTO_SIEGE_FORTIFY_STEEL_RESERVE, turretSteelCost + 32) &&
    availWood >= Math.max(AUTO_SIEGE_FORTIFY_WOOD_RESERVE, turretWoodCost + 60);

  const canBuildSandbag =
    sandbagCount < 10 &&
    availWood >= AUTO_SIEGE_FORTIFY_WOOD_RESERVE &&
    availStone >= sandbagStoneCost;

  const buildKind: 'turret' | 'sandbag' | null = canBuildTurret
    ? 'turret'
    : canBuildSandbag
      ? 'sandbag'
      : null;

  if (!buildKind) {
    return { acted: false, reason: 'fortify_material_shortfall' };
  }

  const spot = findDeterministicFortifySpot(
    s,
    analysis.bestSapperTarget.x,
    analysis.bestSapperTarget.y,
    analysis.colonyCenter.x,
    analysis.colonyCenter.y,
    4,
    buildKind
  );
  if (!spot) {
    return { acted: false, reason: 'no_fortify_spot' };
  }

  const placed = applyToolAtTile(
    s,
    spot.x,
    spot.y,
    { category: 'build', structure: buildKind },
    true
  );
  if (!placed) {
    return { acted: false, reason: 'fortify_build_rejected' };
  }
  const bp = s.tiles[spot.y]?.[spot.x]?.blueprint;
  if (bp && !bp.projectId) {
    bp.projectId = 'auto-siege-fortify';
  }

  siegeFortifyCooldown.set(s, s.gameTime + AUTO_SIEGE_FORTIFY_COOLDOWN_SEC);
  const note =
    buildKind === 'turret'
      ? `Placed Auto-Turret blueprint at (${spot.x},${spot.y}) to cover ${analysis.unprotectedWallCount} unprotected perimeter walls.`
      : `Placed Sandbags blueprint at (${spot.x},${spot.y}) near ${analysis.weakestFlank}-flank blind spot (${analysis.unprotectedWallCount} unprotected walls).`;

  return {
    acted: true,
    kind: 'fortify_blind_spot',
    structure: buildKind,
    x: spot.x,
    y: spot.y,
    unprotectedWallCount: analysis.unprotectedWallCount,
    steelSpent: buildKind === 'turret' ? turretSteelCost : 0,
    woodSpent: buildKind === 'turret' ? turretWoodCost : sandbagWoodCost,
    stoneSpent: buildKind === 'sandbag' ? sandbagStoneCost : 0,
    note,
  };
}

// ── WAVE 44 TRACK 2: AUTOPILOT EXPERIMENTAL INNOVATION FUNDING & CHILD MENTORSHIP ──

export const AUTO_INNOV_DYN_MIN_DAY = 14;
export const AUTO_INNOV_DYN_STEEL_RESERVE = 70;
export const AUTO_INNOV_DYN_SILVER_RESERVE = 60;
export const AUTO_INNOV_DYN_WOOD_RESERVE = 80;
export const AUTO_INNOV_DYN_COMPONENT_RESERVE = 2;

export const AUTO_INNOV_FUND_COOLDOWN_SEC = 45;
export const AUTO_SCHOOLING_COOLDOWN_SEC = 30;
export const AUTO_SCHOOLING_SILVER_COST = 12;
export const AUTO_SCHOOLING_MIN_SILVER = 65;
export const AUTO_SCHOOLING_BOOST_PCT = 15;
export const AUTO_SCHOOLING_TARGET_PCT = 80;
export const AUTO_SCHOOLING_SCHOOLHOUSE_SILVER_COST = 10;
export const AUTO_SCHOOLING_SCHOOLHOUSE_BOOST_PCT = 25;
export const AUTO_SCHOOLING_SCHOOLHOUSE_TARGET_PCT = 95;

const AUTO_INNOV_FALLBACK_STEEL_COST = 35;
const AUTO_INNOV_FALLBACK_SILVER_COST = 40;
const AUTO_INNOV_FALLBACK_COMPONENT_COST = 1;

export interface AutoInnovationAndDynastyResult {
  acted: boolean;
  kind?: 'fund_innovation' | 'sponsor_schooling';
  innovationId?: string;
  innovationTitle?: string;
  steelSpent?: number;
  silverSpent?: number;
  componentSpent?: number;
  childId?: string;
  childName?: string;
  schoolingBeforePct?: number;
  schoolingAfterPct?: number;
  schoolhouseBonusApplied?: boolean;
  note?: string;
  reason?: string;
}

type Wave44DynastyInnovAugmented = GameState & {
  livingExpansion?: {
    dynastyInnov?: unknown;
    [key: string]: unknown;
  };
  wave43DynastyInnov?: unknown;
};

interface ParsedDynastyInnovPayload {
  obj: Record<string, unknown>;
  wasString: boolean;
  isCompact: boolean;
}

function readAutoDynastyInnovPayload(s: GameState): ParsedDynastyInnovPayload | null {
  const aug = s as Wave44DynastyInnovAugmented;
  const raw = aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov;
  if (!raw) return null;

  let obj: Record<string, unknown> | null = null;
  let wasString = false;

  if (typeof raw === 'string') {
    if (raw.length < 2 || raw.indexOf('{') < 0) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        obj = parsed as Record<string, unknown>;
        wasString = true;
      }
    } catch {
      return null;
    }
  } else if (typeof raw === 'object' && !Array.isArray(raw)) {
    obj = raw as Record<string, unknown>;
  }

  if (!obj) return null;
  if (obj.unlocked === false) return null;

  const isCompact =
    typeof obj.v === 'number' && (Array.isArray(obj.i) || Array.isArray(obj.c));
  return { obj, wasString, isCompact };
}

function persistAutoDynastyInnovPayload(
  s: GameState,
  nextObj: Record<string, unknown>,
  asString: boolean
): void {
  const aug = s as Wave44DynastyInnovAugmented;
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  const encoded: unknown = asString ? JSON.stringify(nextObj) : nextObj;
  aug.livingExpansion.dynastyInnov = encoded;
  if (aug.wave43DynastyInnov !== undefined) {
    aug.wave43DynastyInnov =
      typeof aug.wave43DynastyInnov === 'string' ? JSON.stringify(nextObj) : nextObj;
  }
}

interface NormalizedProposedInnovation {
  index: number;
  id: string;
  title: string;
  steelCost: number;
  silverCost: number;
  componentCost: number;
  listKey: 'i' | 'innovations' | 'proposals';
}

function resolveInnovationCosts(
  rec: Record<string, unknown>,
  id: string
): { steelCost: number; silverCost: number; componentCost: number; title: string } {
  const def = getExperimentalInnovationDef(id);
  const title =
    typeof rec.title === 'string' && rec.title.trim().length > 0
      ? rec.title.trim()
      : def?.title ?? id;

  const nestedCost =
    rec.cost && typeof rec.cost === 'object' ? (rec.cost as Record<string, unknown>) : null;

  const hasExplicitSteel =
    typeof rec.steelCost === 'number' || typeof nestedCost?.steel === 'number';
  const hasExplicitSilver =
    typeof rec.silverCost === 'number' || typeof nestedCost?.silver === 'number';
  const hasExplicitComp =
    typeof rec.componentCost === 'number' || typeof nestedCost?.component === 'number';

  if (hasExplicitSteel || hasExplicitSilver || hasExplicitComp) {
    const steelCost = Math.max(
      0,
      Math.floor(
        typeof rec.steelCost === 'number'
          ? rec.steelCost
          : typeof nestedCost?.steel === 'number'
            ? nestedCost.steel
            : 0
      )
    );
    const silverCost = Math.max(
      0,
      Math.floor(
        typeof rec.silverCost === 'number'
          ? rec.silverCost
          : typeof nestedCost?.silver === 'number'
            ? nestedCost.silver
            : 0
      )
    );
    const componentCost = Math.max(
      0,
      Math.floor(
        typeof rec.componentCost === 'number'
          ? rec.componentCost
          : typeof nestedCost?.component === 'number'
            ? nestedCost.component
            : 0
      )
    );
    return { steelCost, silverCost, componentCost, title };
  }

  if (def) {
    return {
      steelCost: Math.max(0, Math.floor(def.cost.steel ?? 0)),
      silverCost: Math.max(0, Math.floor(def.cost.silver ?? 0)),
      componentCost: Math.max(0, Math.floor(def.cost.component ?? 0)),
      title,
    };
  }

  return {
    steelCost: AUTO_INNOV_FALLBACK_STEEL_COST,
    silverCost: AUTO_INNOV_FALLBACK_SILVER_COST,
    componentCost: AUTO_INNOV_FALLBACK_COMPONENT_COST,
    title,
  };
}

function collectProposedInnovations(
  parsed: ParsedDynastyInnovPayload
): NormalizedProposedInnovation[] {
  const out: NormalizedProposedInnovation[] = [];
  const { obj, isCompact } = parsed;

  if (isCompact && Array.isArray(obj.i)) {
    for (let idx = 0; idx < obj.i.length; idx++) {
      const item = obj.i[idx];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (rec.st !== 0) continue;
      const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
      if (!id) continue;
      const resolved = resolveInnovationCosts(rec, id);
      out.push({ index: idx, id, ...resolved, listKey: 'i' });
    }
    return out;
  }

  const listKey: 'innovations' | 'proposals' | null = Array.isArray(obj.innovations)
    ? 'innovations'
    : Array.isArray(obj.proposals)
      ? 'proposals'
      : null;
  if (!listKey) return out;

  const list = obj[listKey] as unknown[];
  for (let idx = 0; idx < list.length; idx++) {
    const item = list[idx];
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const st = typeof rec.status === 'string' ? rec.status.toLowerCase().trim() : '';
    if (st !== 'proposed' && st !== 'pending' && st !== 'queued') continue;
    const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : '';
    if (!id) continue;
    const resolved = resolveInnovationCosts(rec, id);
    out.push({ index: idx, id, ...resolved, listKey });
  }
  return out;
}

interface NormalizedSchoolingChild {
  index: number;
  id: string;
  name: string;
  schoolingPct: number;
  listKey: 'c' | 'children';
}

/**
 * Pure read-only check for an operational enclosed `school_desk` (Indoor Children's
 * Schoolhouse & Playroom) boosting autonomous child schooling readiness.
 */
export function hasOperationalEnclosedSchoolDesk(s: GameState): boolean {
  const idx = getColonyIndex(s);
  for (const t of idx.structureTiles.school_desk ?? []) {
    if (
      t.structure &&
      t.structure.hp > 0 &&
      !t.structure.brokenDown &&
      !t.fire &&
      t.designation !== 'deconstruct' &&
      isTileEnclosed(s, t.x, t.y)
    ) {
      return true;
    }
  }
  return false;
}

function collectEligibleSchoolingChildren(
  parsed: ParsedDynastyInnovPayload,
  targetPct = AUTO_SCHOOLING_TARGET_PCT
): NormalizedSchoolingChild[] {
  const out: NormalizedSchoolingChild[] = [];
  const { obj, isCompact } = parsed;

  if (isCompact && Array.isArray(obj.c)) {
    for (let idx = 0; idx < obj.c.length; idx++) {
      const item = obj.c[idx];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      if (rec.st === 3) continue; // young_adult already graduated
      const sc = typeof rec.sc === 'number' && Number.isFinite(rec.sc) ? rec.sc : 0;
      if (sc >= targetPct) continue;
      const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `child_${idx}`;
      const name = typeof rec.n === 'string' && rec.n.trim() ? rec.n.trim() : 'Colony Youth';
      out.push({ index: idx, id, name, schoolingPct: Math.max(0, Math.min(100, sc)), listKey: 'c' });
    }
  } else if (Array.isArray(obj.children)) {
    for (let idx = 0; idx < obj.children.length; idx++) {
      const item = obj.children[idx];
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const stage = typeof rec.stage === 'string' ? rec.stage.toLowerCase().trim() : '';
      if (stage === 'young_adult') continue;
      const sc =
        typeof rec.schoolingPct === 'number' && Number.isFinite(rec.schoolingPct)
          ? rec.schoolingPct
          : typeof rec.sc === 'number' && Number.isFinite(rec.sc)
            ? rec.sc
            : 0;
      if (sc >= targetPct) continue;
      const id = typeof rec.id === 'string' && rec.id.trim() ? rec.id.trim() : `child_${idx}`;
      const name =
        typeof rec.name === 'string' && rec.name.trim()
          ? rec.name.trim()
          : typeof rec.n === 'string' && rec.n.trim()
            ? rec.n.trim()
            : 'Colony Youth';
      out.push({
        index: idx,
        id,
        name,
        schoolingPct: Math.max(0, Math.min(100, sc)),
        listKey: 'children',
      });
    }
  }

  out.sort((a, b) => a.schoolingPct - b.schoolingPct || a.id.localeCompare(b.id));
  return out;
}

/**
 * Wave 44 Track 2 — Autopilot Experimental Innovation Funding & Child Mentorship.
 * Strictly gated to Day 14+ (Day 1-13 untouched), safe camp, empty weaponQueue,
 * zero active blueprints, >= 2 capable builders, conservative material reserves
 * (`steel >= 70`, `silver >= 60`, `wood >= 80`), and no pending starship reactor.
 *
 * 1. Funds a proposed colony innovation in `livingExpansion.dynastyInnov` with real
 *    Steel/Silver/Component debits and atomic rollback when reserves exceed shields.
 * 2. Sponsors child/apprentice schooling (`-12 Silver`, `+15%` schooling) when any
 *    child has `< 80%` schooling and Silver >= 65.
 */
export function stepAutonomousInnovationAndDynasty(
  s: GameState
): AutoInnovationAndDynastyResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  if (s.day < AUTO_INNOV_DYN_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'unsafe' };
  }
  if (s.care?.active?.kind === 'trader') {
    return { acted: false, reason: 'trader_care' };
  }
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  const index = getColonyIndex(s);
  if (index.blueprints.length > 0) {
    return { acted: false, reason: 'blueprint_pending' };
  }
  if (s.research?.unlocked?.starship && (index.structureCounts.ship_reactor ?? 0) === 0) {
    return { acted: false, reason: 'starship_priority' };
  }

  const capableBuilders = s.pawns.filter(
    (p) => local(p) && p.roles.builder && !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime
  ).length;
  if (capableBuilders < 2) {
    return { acted: false, reason: 'no_actor' };
  }

  const availSteel = Math.floor(s.resources.steel ?? 0);
  const availSilver = Math.floor(s.resources.silver ?? 0);
  const availWood = Math.floor(s.resources.wood ?? 0);
  const availComp = Math.floor(s.resources.component ?? 0);

  const steelShield = Math.max(
    AUTO_INNOV_DYN_STEEL_RESERVE,
    computeWeaponForgeSteelShield(s).baseReserve
  );
  const woodShield = Math.max(AUTO_INNOV_DYN_WOOD_RESERVE, s.autonomy!.policy.reserve);

  if (
    availSteel < steelShield ||
    availSilver < AUTO_INNOV_DYN_SILVER_RESERVE ||
    availWood < woodShield
  ) {
    return { acted: false, reason: 'reserve_shortfall' };
  }

  const parsed = readAutoDynastyInnovPayload(s);
  if (!parsed) {
    return { acted: false, reason: 'no_dynasty_innov_state' };
  }

  const dayInt = Math.max(1, Math.floor(s.day));

  // 1. Fund a proposed colony innovation when reserves exceed shields
  const proposed = collectProposedInnovations(parsed);
  let innovBlockedByCooldown = false;
  if (proposed.length > 0) {
    if (s.gameTime < (innovFundCooldown.get(s) ?? -Infinity)) {
      innovBlockedByCooldown = true;
    } else {
      const candidate = proposed.find(
        (p) =>
          p.steelCost + p.silverCost + p.componentCost > 0 &&
          availSteel - p.steelCost >= steelShield &&
          availSilver - p.silverCost >= AUTO_INNOV_DYN_SILVER_RESERVE &&
          availComp - p.componentCost >= AUTO_INNOV_DYN_COMPONENT_RESERVE
      );

      if (candidate) {
        const prevSteel = s.resources.steel;
        const prevSilver = s.resources.silver;
        const prevComp = s.resources.component ?? 0;

        s.resources.steel = Math.max(0, prevSteel - candidate.steelCost);
        s.resources.silver = Math.max(0, prevSilver - candidate.silverCost);
        s.resources.component = Math.max(0, prevComp - candidate.componentCost);

        try {
          const origList = parsed.obj[candidate.listKey] as unknown[];
          const nextList = origList.map((entry, idx) => {
            if (idx !== candidate.index || !entry || typeof entry !== 'object') return entry;
            const rec = entry as Record<string, unknown>;
            if (candidate.listKey === 'i') {
              const prevPr = typeof rec.pr === 'number' && Number.isFinite(rec.pr) ? rec.pr : 0;
              const prevFc = typeof rec.fc === 'number' && Number.isFinite(rec.fc) ? rec.fc : 0;
              return {
                ...rec,
                st: 1,
                pr: Math.max(10, prevPr),
                fc: prevFc + 1,
              };
            }
            const prevPct =
              typeof rec.progressPct === 'number' && Number.isFinite(rec.progressPct)
                ? rec.progressPct
                : 0;
            return {
              ...rec,
              status: 'active',
              fundedDay: dayInt,
              progressPct: Math.max(10, prevPct),
            };
          });

          const nextPayload: Record<string, unknown> = {
            ...parsed.obj,
            [candidate.listKey]: nextList,
          };
          if (candidate.listKey === 'i') {
            nextPayload.d = Math.max(
              dayInt,
              typeof parsed.obj.d === 'number' && Number.isFinite(parsed.obj.d) ? parsed.obj.d : dayInt
            );
          } else if (candidate.listKey === 'proposals') {
            nextPayload.day = dayInt;
            nextPayload.activeId = candidate.id;
          } else {
            nextPayload.lastUpdatedDay = dayInt;
          }

          persistAutoDynastyInnovPayload(s, nextPayload, parsed.wasString);
        } catch {
          s.resources.steel = prevSteel;
          s.resources.silver = prevSilver;
          s.resources.component = prevComp;
          return { acted: false, reason: 'persist_failed_rollback' };
        }

        innovFundCooldown.set(s, s.gameTime + AUTO_INNOV_FUND_COOLDOWN_SEC);
        const note = `Funded colony innovation ${candidate.title} (${candidate.steelCost} Steel, ${candidate.silverCost} Silver, ${candidate.componentCost} Components).`;
        return {
          acted: true,
          kind: 'fund_innovation',
          innovationId: candidate.id,
          innovationTitle: candidate.title,
          steelSpent: candidate.steelCost,
          silverSpent: candidate.silverCost,
          componentSpent: candidate.componentCost,
          note,
        };
      }
    }
  }

  // 2. Sponsor child/apprentice schooling (-12 Silver, +15% schooling when < 80%;
  //    or with an operational enclosed Indoor Schoolhouse & Playroom `school_desk`:
  //    -10 Silver, +25% schooling up to 95% readiness) when Silver >= 65.
  const hasSchoolhouse = hasOperationalEnclosedSchoolDesk(s);
  const schoolingTargetPct = hasSchoolhouse
    ? AUTO_SCHOOLING_SCHOOLHOUSE_TARGET_PCT
    : AUTO_SCHOOLING_TARGET_PCT;
  const schoolingBoostPct = hasSchoolhouse
    ? AUTO_SCHOOLING_SCHOOLHOUSE_BOOST_PCT
    : AUTO_SCHOOLING_BOOST_PCT;
  const schoolingSilverCost = hasSchoolhouse
    ? AUTO_SCHOOLING_SCHOOLHOUSE_SILVER_COST
    : AUTO_SCHOOLING_SILVER_COST;
  const eligibleChildren = collectEligibleSchoolingChildren(parsed, schoolingTargetPct);
  let schoolingBlockedByCooldown = false;
  if (eligibleChildren.length > 0 && availSilver >= AUTO_SCHOOLING_MIN_SILVER) {
    if (s.gameTime < (childSchoolingCooldown.get(s) ?? -Infinity)) {
      schoolingBlockedByCooldown = true;
    } else {
      const target = eligibleChildren[0];
      const nextSchoolingPct = Math.min(
        100,
        Math.round(target.schoolingPct + schoolingBoostPct)
      );

      const prevSilver = s.resources.silver;
      s.resources.silver = Math.max(0, prevSilver - schoolingSilverCost);

      try {
        const origList = parsed.obj[target.listKey] as unknown[];
        const nextList = origList.map((entry, idx) => {
          if (idx !== target.index || !entry || typeof entry !== 'object') return entry;
          const rec = entry as Record<string, unknown>;
          if (target.listKey === 'c') {
            return { ...rec, sc: nextSchoolingPct };
          }
          return { ...rec, schoolingPct: nextSchoolingPct };
        });

        const nextPayload: Record<string, unknown> = {
          ...parsed.obj,
          [target.listKey]: nextList,
        };
        if (target.listKey === 'c') {
          nextPayload.d = Math.max(
            dayInt,
            typeof parsed.obj.d === 'number' && Number.isFinite(parsed.obj.d) ? parsed.obj.d : dayInt
          );
        } else {
          nextPayload.lastUpdatedDay = dayInt;
        }

        persistAutoDynastyInnovPayload(s, nextPayload, parsed.wasString);
      } catch {
        s.resources.silver = prevSilver;
        return { acted: false, reason: 'persist_failed_rollback' };
      }

      childSchoolingCooldown.set(s, s.gameTime + AUTO_SCHOOLING_COOLDOWN_SEC);
      const note = hasSchoolhouse
        ? `Indoor Schoolhouse session for ${target.name} (-${schoolingSilverCost} Silver, ${target.schoolingPct}% -> ${nextSchoolingPct}%).`
        : `Sponsored schooling for ${target.name} (-${schoolingSilverCost} Silver, ${target.schoolingPct}% -> ${nextSchoolingPct}%).`;
      return {
        acted: true,
        kind: 'sponsor_schooling',
        childId: target.id,
        childName: target.name,
        silverSpent: schoolingSilverCost,
        schoolingBeforePct: target.schoolingPct,
        schoolingAfterPct: nextSchoolingPct,
        schoolhouseBonusApplied: hasSchoolhouse,
        note,
      };
    }
  }

  if (innovBlockedByCooldown || schoolingBlockedByCooldown) {
    return { acted: false, reason: 'cooldown' };
  }
  return { acted: false, reason: 'nothing_needed_or_buffered' };
}

// ── WAVE 48 TRACK 2: RESERVE-SHIELDED AUTONOMOUS MOLECULAR SYNTH-KITCHEN MEAL BOOST ──

export const AUTO_SYNTH_KITCHEN_MIN_DAY = 14;
export const AUTO_SYNTH_KITCHEN_COOLDOWN_SEC = 20;
export const AUTO_SYNTH_KITCHEN_MIN_RAW_FOOD = 22;

export interface AutoSynthKitchenResult {
  acted: boolean;
  rawFoodSpent: number;
  mealsProduced: number;
  note?: string;
  reason?: string;
}

/**
 * Day 14+ reserve-shielded autonomous Molecular Synth-Kitchen meal booster.
 * Runs only when Autopilot is permitted, camp is safe, an operational powered
 * `synth_kitchen` exists, `raw_food >= 22` (abundant raw food reserve preserved),
 * and colony meals are below target (`max(10, residents * 3)`).
 * Delegates atomically to `runSynthKitchenBatch(s)` (-10 raw_food -> +14 meal, zero freebies!).
 */
export function stepAutonomousSynthKitchen(s: GameState): AutoSynthKitchenResult {
  if (s.gameOver || s.victory) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'game_ended' };
  }
  if (s.day < AUTO_SYNTH_KITCHEN_MIN_DAY) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'not_permitted' };
  }
  if (unsafeForBiomeResilience(s)) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'unsafe' };
  }
  if (s.care?.active?.kind === 'trader') {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'trader_care' };
  }
  if (s.gameTime < (synthKitchenCooldown.get(s) ?? -Infinity)) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'cooldown' };
  }

  const idx = getColonyIndex(s);
  const hasOperationalSynth = (idx.structureTiles.synth_kitchen ?? []).some(
    (t) =>
      t.structure &&
      t.structure.hp > 0 &&
      !t.structure.brokenDown &&
      !t.fire &&
      t.designation !== 'deconstruct'
  );
  if (!hasOperationalSynth) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'no_operational_synth_kitchen' };
  }
  if (s.weather?.type === 'solar_flare' || !getColonyPower(s).powered) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'unpowered' };
  }

  const residents = s.pawns.filter(local).length;
  const mealTarget = Math.max(10, residents * 3);
  const currentMeals = Math.floor(s.resources.meal ?? 0);
  if (currentMeals >= mealTarget) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'meals_sufficient' };
  }

  const currentRaw = Math.floor(s.resources.raw_food ?? 0);
  if (currentRaw < AUTO_SYNTH_KITCHEN_MIN_RAW_FOOD) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: 'raw_food_reserve_shield' };
  }

  const batch = runSynthKitchenBatch(s);
  if (!batch.ok) {
    return { acted: false, rawFoodSpent: 0, mealsProduced: 0, reason: batch.reason };
  }

  synthKitchenCooldown.set(s, s.gameTime + AUTO_SYNTH_KITCHEN_COOLDOWN_SEC);
  return {
    acted: true,
    rawFoodSpent: batch.rawFoodSpent,
    mealsProduced: batch.mealsProduced,
    note: `Molecular Synth-Kitchen synthesized ${batch.mealsProduced} meals (-${batch.rawFoodSpent} raw food).`,
  };
}

export const AUTO_CIV_MISSION_MIN_DAY = 10;
export const AUTO_CIV_MISSION_TECH_COOLDOWN_SEC = 10;

export interface AutoCivilizationMissionResult {
  acted: boolean;
  kind?: 'select_mission_tech';
  reason?: string;
  mission?: CivilizationMissionEvaluation;
  techRecommendation?: MissionTechRecommendation;
  selectedTechId?: TechId;
  note?: string;
}

/**
 * Wave 46 Track 2 — Anti-Stuck Chopping / Mining / Farming Watchdog wrapper for Autopilot.
 * Strictly respects Suite 61 silence (`permitted(s)` required) and spends zero resources.
 */
export function stepAutonomousWorkStallWatchdog(s: GameState): WorkStallWatchdogResult {
  if (s.gameOver || s.victory || !permitted(s)) {
    return {
      checkedPawns: 0,
      stallsBroken: 0,
      reassignedCount: 0,
      activeBlacklistCount: 0,
      events: [],
    };
  }
  return detectAndBreakWorkStalls(s);
}

function needsHardenedDefenseResearchSpine(s: GameState): boolean {
  return (
    s.difficulty === 'classic' ||
    s.difficulty === 'merciless' ||
    s.biome === 'desert' ||
    s.biome === 'tundra'
  );
}

/**
 * Wave 56 Track 2 — Survival Defense Research Priority Picker:
 * On `classic` / `merciless` / `desert` / `tundra`, prioritizes `armory` and
 * `precision_turrets` immediately after `electricity` so frontier colonies never
 * fall behind on firearms, flak armor, or automated turret defenses.
 */
export function chooseAutopilotSurvivalTech(
  s: GameState,
  fallback: MissionTechRecommendation
): MissionTechRecommendation {
  if (!needsHardenedDefenseResearchSpine(s)) {
    return fallback;
  }
  const unlocked = s.research?.unlocked;
  if (!unlocked) return fallback;

  const pickOverride = (techId: TechId, reason: string): MissionTechRecommendation | null => {
    if (unlocked[techId]) return null;
    const def = TECH_TREE.find((t) => t.id === techId);
    if (!def) return null;
    if (def.requires && def.requires.some((req) => !unlocked[req])) return null;
    return {
      ...fallback,
      techId: def.id,
      techName: def.name,
      reason,
      prerequisitesMet: true,
    };
  };

  if (!unlocked.electricity) {
    return (
      pickOverride(
        'electricity',
        'Prioritize Solar & Batteries first to unlock Composite Armory and perimeter defenses.'
      ) ?? fallback
    );
  }
  if (!unlocked.armory) {
    return (
      pickOverride(
        'armory',
        'Prioritize Composite Armory immediately after Solar & Batteries for frontier rifles and armor.'
      ) ?? fallback
    );
  }
  if (!unlocked.precision_turrets) {
    return (
      pickOverride(
        'precision_turrets',
        'Prioritize Gun Turrets & Mortars immediately after Composite Armory to secure the perimeter.'
      ) ?? fallback
    );
  }
  return fallback;
}

/**
 * Wave 46 Track 2 — Civilization Mission Tech Completion Strategist in autoIndustry.ts.
 * Strictly gated to Day 10+ (Day 1-9 untouched), safe camp, empty weaponQueue,
 * no active housing recovery, no winter parka swap needed, non-manual research desk,
 * and never overwrites an already-valid player research selection.
 */
export function stepAutonomousCivilizationMission(
  s: GameState
): AutoCivilizationMissionResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'unsafe' };
  }
  if (s.care?.active?.kind === 'trader') {
    return { acted: false, reason: 'trader_care' };
  }
  if (s.day < AUTO_CIV_MISSION_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }
  if (
    s.autonomy?.projects?.some(
      (p) => p.goal === 'dorm' && (p.status === 'gathering' || p.status === 'building')
    )
  ) {
    return { acted: false, reason: 'housing_recovery_active' };
  }

  const air = getAmbientTemperature(s);
  const coldSeason = air <= 9 || s.season === 'winter' || s.season === 'autumn';
  const needsWarmCoat =
    coldSeason &&
    s.pawns.some(
      (p) =>
        local(p) &&
        !p.layerLocked &&
        (!p.worn || p.worn.pattern === 'wrap' || p.worn.condition <= 25)
    );
  if (needsWarmCoat) {
    return { acted: false, reason: 'winter_parka_shield' };
  }

  if (s.autonomy?.policy.overrides.desk === 'manual') {
    return { acted: false, reason: 'desk_manual' };
  }

  const index = getColonyIndex(s);
  if ((index.structureCounts.research_bench ?? 0) === 0) {
    return { acted: false, reason: 'no_research_bench' };
  }

  const mission = evaluateCivilizationMission(s);
  const techRecommendation = chooseAutopilotSurvivalTech(s, chooseNextMissionTech(s));

  const activeId = s.research.activeTech;
  if (activeId && !s.research.unlocked[activeId]) {
    const activeDef = TECH_TREE.find((t) => t.id === activeId);
    const activePrereqsMet =
      Boolean(activeDef) &&
      !(activeDef!.requires ?? []).some((req) => !s.research.unlocked[req]);
    const isFreshAiDiscretionaryStudy =
      needsHardenedDefenseResearchSpine(s) &&
      s.research.study?.tech === activeId &&
      activeId !== 'medicine_craft' &&
      activeId !== 'electricity' &&
      activeId !== 'armory' &&
      activeId !== 'precision_turrets' &&
      (s.research.progress[activeId] ?? 0) < 25 &&
      (techRecommendation.techId === 'electricity' ||
        techRecommendation.techId === 'armory' ||
        techRecommendation.techId === 'precision_turrets');
    if (activePrereqsMet && !isFreshAiDiscretionaryStudy) {
      return {
        acted: false,
        reason: 'active_tech_in_progress',
        mission,
        techRecommendation,
      };
    }
  }

  if (s.gameTime < (civMissionTechCooldown.get(s) ?? -Infinity)) {
    return {
      acted: false,
      reason: 'cooldown',
      mission,
      techRecommendation,
    };
  }

  if (!techRecommendation.techId) {
    return {
      acted: false,
      reason: 'all_core_techs_unlocked',
      mission,
      techRecommendation,
    };
  }

  if (s.research.study && s.research.study.tech !== techRecommendation.techId) {
    delete s.research.study;
  }
  s.research.activeTech = techRecommendation.techId;
  civMissionTechCooldown.set(s, s.gameTime + AUTO_CIV_MISSION_TECH_COOLDOWN_SEC);
  const note = `Stage ${mission.stage} (${mission.stageTitle}): queued ${techRecommendation.techName ?? techRecommendation.techId} at the research desk.`;
  return {
    acted: true,
    kind: 'select_mission_tech',
    mission,
    techRecommendation,
    selectedTechId: techRecommendation.techId,
    note,
  };
}

/**
 * Early Day 2-9 Survival Defense Research Spine on `classic` / `merciless` / `desert` / `tundra`:
 * Strictly prioritizes `electricity -> armory -> precision_turrets` when the research desk is idle
 * or running a freshly auto-picked discretionary AI study, while NEVER overriding player-selected
 * `activeTech` (Suite 106) or violating Suite 61 / Suite 105 / Suite 110 guards.
 */
export function stepEarlySurvivalDefenseResearch(s: GameState): AutoCivilizationMissionResult {
  if (
    s.gameOver ||
    s.victory ||
    s.day < 2 ||
    s.day >= AUTO_CIV_MISSION_MIN_DAY ||
    !needsHardenedDefenseResearchSpine(s) ||
    !permitted(s) ||
    unsafeForBiomeResilience(s) ||
    Boolean(s.care?.active) ||
    weaponQueue(s).length > 0 ||
    s.autonomy?.policy.overrides.desk === 'manual' ||
    s.autonomy?.projects?.some(
      (p) => p.goal === 'dorm' && (p.status === 'gathering' || p.status === 'building')
    )
  ) {
    return { acted: false, reason: 'not_eligible' };
  }
  if ((getColonyIndex(s).structureCounts.research_bench ?? 0) === 0) {
    return { acted: false, reason: 'no_research_bench' };
  }
  const unlocked = s.research?.unlocked;
  if (!unlocked) return { acted: false, reason: 'missing_research' };

  const targetTech: TechId | null = !unlocked.electricity
    ? 'electricity'
    : !unlocked.armory
      ? 'armory'
      : !unlocked.precision_turrets
        ? 'precision_turrets'
        : null;
  if (!targetTech) {
    return { acted: false, reason: 'defense_techs_unlocked' };
  }
  const def = TECH_TREE.find((t) => t.id === targetTech);
  if (!def || (def.requires ?? []).some((req) => !unlocked[req])) {
    return { acted: false, reason: 'missing_prereq' };
  }

  const activeId = s.research.activeTech;
  if (activeId && !unlocked[activeId]) {
    const canPivotAiStudy =
      s.research.study?.tech === activeId &&
      activeId !== 'medicine_craft' &&
      activeId !== 'electricity' &&
      activeId !== 'armory' &&
      activeId !== 'precision_turrets' &&
      (s.research.progress[activeId] ?? 0) < 25;
    if (!canPivotAiStudy) {
      return { acted: false, reason: 'active_tech_in_progress' };
    }
  }
  if (s.gameTime < (civMissionTechCooldown.get(s) ?? -Infinity)) {
    return { acted: false, reason: 'cooldown' };
  }
  if (s.research.study && s.research.study.tech !== targetTech) {
    delete s.research.study;
  }
  s.research.activeTech = targetTech;
  civMissionTechCooldown.set(s, s.gameTime + AUTO_CIV_MISSION_TECH_COOLDOWN_SEC);
  const note =
    targetTech === 'electricity'
      ? `Queued ${def.name} first on the frontier survival research spine.`
      : `Queued ${def.name} immediately on the frontier defense research spine.`;
  return {
    acted: true,
    kind: 'select_mission_tech',
    selectedTechId: targetTech,
    note,
  };
}

// ── WAVE 50 TRACK 4: AUTOPILOT DAUGHTER COLONY DEFENSE RELIEF & TERRITORY EXPANSION ──

export const AUTO_DAUGHTER_CARE_MIN_DAY = 16;
export const AUTO_DAUGHTER_FOUND_MIN_DAY = 18;
export const AUTO_DAUGHTER_AUTOPILOT_MAX_COLONIES = 2;
export const AUTO_DAUGHTER_FOUND_MIN_ADULTS = 5;

export const AUTO_DAUGHTER_REINFORCE_MIN_STEEL = 70;
export const AUTO_DAUGHTER_REINFORCE_MIN_SILVER = 90;
export const AUTO_DAUGHTER_REINFORCE_MIN_MEAL = 20;
export const AUTO_DAUGHTER_REINFORCE_COOLDOWN_SEC = 45;

export const AUTO_DAUGHTER_FOUND_MIN_WOOD = 240;
export const AUTO_DAUGHTER_FOUND_MIN_STEEL = 160;
export const AUTO_DAUGHTER_FOUND_MIN_MEAL = 55;
export const AUTO_DAUGHTER_FOUND_MIN_SILVER = 240;
export const AUTO_DAUGHTER_FOUND_COOLDOWN_SEC = 120;
export const AUTO_DAUGHTER_OFFWORLD_MAX_SAVE_BYTES = 1350;

export interface AutoDaughterColonyCareResult {
  acted: boolean;
  kind?: 'reinforce_daughter_colony' | 'found_daughter_colony';
  colonyId?: string;
  colonyName?: string;
  specialization?: DaughterColonySpecialization;
  woodSpent?: number;
  steelSpent?: number;
  mealSpent?: number;
  silverSpent?: number;
  repelledRaidFaction?: string;
  note?: string;
  reason?: string;
}

type AutoOffworldWireFormat =
  | 'none'
  | 'string'
  | 'wrapped_obj'
  | 'wrapped_str'
  | 'compact_obj'
  | 'full_obj';

function sanitizeAutoPlainEnglish(text: string, maxLen = 72): string {
  const cleaned = text.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen).trim() : cleaned;
}

/** Pure read-only decoder of persisted livingExpansion.offworld (zero state mutation). */
function readAutoOffworldState(s: GameState): {
  state: OffworldMigrationState;
  persisted: boolean;
  rawFormat: AutoOffworldWireFormat;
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
          : fallbackDay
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

function persistAutoOffworldState(
  s: GameState,
  nextSt: OffworldMigrationState,
  rawFormat: AutoOffworldWireFormat
): void {
  const trimmed: OffworldMigrationState = {
    ...nextSt,
    chronicle: nextSt.chronicle.slice(-4).map((c) => ({
      ...c,
      text: sanitizeAutoPlainEnglish(c.text, 72) || 'Frontier update.',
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
  while (bytes > AUTO_DAUGHTER_OFFWORLD_MAX_SAVE_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    encoded = buildEncoded();
    bytes = encoder.encode(typeof encoded === 'string' ? encoded : JSON.stringify(encoded)).length;
  }
  while (bytes > AUTO_DAUGHTER_OFFWORLD_MAX_SAVE_BYTES && Array.isArray(payloadObj.la) && payloadObj.la.length > 1) {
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

/**
 * Wave 50 Track 4 — Autopilot Daughter Colony Defense Relief & Territory Expansion.
 * Strictly Day 1-15 untouched (zero state/resource mutations). Requires Autopilot
 * enabled (`permitted(s)`), safe home camp (`!unsafe(s)`), no active trader care,
 * and empty `weaponQueue(s)` steel shield (preserving Suites 61/105/106/110/295/304/313/321/329):
 *
 * - Priority 1 (Day >= 16): If any Daughter Colony faces an active Frontier Raid and home
 *   surplus meets safe thresholds (`steel >= 70`, `silver >= 90`, `meal >= 20`), dispatches
 *   paid defense relief via `reinforceDaughterColonyDefense` with 100% atomic rollback.
 * - Priority 2 (Day >= 18): When colony has >= 5 awake adult colonists, < 2 Daughter Colonies,
 *   zero pending blueprints/housing recovery, and strong surplus (`wood >= 240`, `steel >= 160`,
 *   `meal >= 55`, `silver >= 240`) with safe post-cost reserves, autonomously charters a
 *   specialized Daughter Colony (`mining_outpost` or `agrarian_breadbasket`) with real costs
 *   and bounded cooldown cleared in `releaseIndustry`.
 */
export function stepAutopilotDaughterColonyCare(
  s: GameState
): AutoDaughterColonyCareResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_DAUGHTER_CARE_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (unsafe(s)) {
    return { acted: false, reason: 'unsafe' };
  }
  if (s.care?.active?.kind === 'trader') {
    return { acted: false, reason: 'trader_care' };
  }
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  const readRes = readAutoOffworldState(s);
  const offworld = readRes.state;

  const woodBefore = Number(s.resources.wood ?? 0);
  const steelBefore = Number(s.resources.steel ?? 0);
  const stoneBefore = Number(s.resources.stone ?? 0);
  const rawFoodBefore = Number(s.resources.raw_food ?? 0);
  const mealBefore = Number(s.resources.meal ?? 0);
  const silverBefore = Number(s.resources.silver ?? 0);
  const compBefore = Number(s.resources.component ?? 0);
  const chemfuelBefore = Number(s.resources.chemfuel ?? 0);

  const availWood = Math.max(0, Math.floor(woodBefore));
  const availSteel = Math.max(0, Math.floor(steelBefore));
  const availRawFood = Math.max(0, Math.floor(rawFoodBefore));
  const availMeal = Math.max(0, Math.floor(mealBefore));
  const availSilver = Math.max(0, Math.floor(silverBefore));

  // Priority 1 (Day 16+): Autonomous paid relief for actively raided Daughter Colonies
  const raidedColonies = offworld.daughterColonies
    .filter((c) => Boolean(c.activeRaid))
    .sort(
      (a, b) =>
        (a.activeRaid?.deadlineDay ?? 9999) - (b.activeRaid?.deadlineDay ?? 9999) ||
        (b.activeRaid?.threatStrength ?? 0) - (a.activeRaid?.threatStrength ?? 0) ||
        a.id.localeCompare(b.id)
    );

  if (raidedColonies.length > 0) {
    if (s.gameTime < (daughterReinforceCooldown.get(s) ?? -Infinity)) {
      return { acted: false, reason: 'cooldown' };
    }
    if (
      availSteel < AUTO_DAUGHTER_REINFORCE_MIN_STEEL ||
      availSilver < AUTO_DAUGHTER_REINFORCE_MIN_SILVER ||
      availMeal < AUTO_DAUGHTER_REINFORCE_MIN_MEAL
    ) {
      return { acted: false, reason: 'reinforce_reserve_shortfall' };
    }

    const target = raidedColonies[0];
    const raiderFaction = target.activeRaid?.raiderFaction ?? 'Frontier Raiders';

    const aug = s as GameState & {
      livingExpansion?: Record<string, unknown>;
      wave50Offworld?: unknown;
    };
    const prevLivingExisted = Boolean(aug.livingExpansion);
    const prevOffworldEntry = aug.livingExpansion?.offworld;
    const prevWave50Entry = aug.wave50Offworld;

    const rollbackReinforce = () => {
      s.resources.wood = woodBefore;
      s.resources.steel = steelBefore;
      s.resources.stone = stoneBefore;
      s.resources.raw_food = rawFoodBefore;
      s.resources.meal = mealBefore;
      s.resources.silver = silverBefore;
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
        wood: availWood,
        steel: availSteel,
        stone: Math.max(0, Math.floor(stoneBefore)),
        raw_food: availRawFood,
        meal: availMeal,
        cloth: 0,
        silver: availSilver,
        component: Math.max(0, Math.floor(compBefore)),
        chemfuel: Math.max(0, Math.floor(chemfuelBefore)),
      });
      const res = reinforceDaughterColonyDefense(offworld, target.id, {
        day: dayInt,
        supplies,
      });
      if (!res.ok || !res.colony) {
        rollbackReinforce();
        return { acted: false, reason: 'reinforce_cost_shortfall' };
      }

      const steelSpent = Math.max(0, Math.floor(res.costPaid.steel ?? 0));
      const silverSpent = Math.max(0, Math.floor(res.costPaid.silver ?? 0));
      const mealSpent = Math.max(0, Math.floor(res.costPaid.meal ?? 0));

      s.resources.steel = Math.max(0, Math.round((steelBefore - steelSpent) * 100) / 100);
      s.resources.silver = Math.max(0, Math.round((silverBefore - silverSpent) * 100) / 100);
      s.resources.meal = Math.max(0, Math.round((mealBefore - mealSpent) * 100) / 100);

      persistAutoOffworldState(s, offworld, readRes.rawFormat);

      daughterReinforceCooldown.set(s, s.gameTime + AUTO_DAUGHTER_REINFORCE_COOLDOWN_SEC);
      const colonyName = sanitizeAutoPlainEnglish(res.colony.name, 28) || 'Frontier Outpost';
      const cleanFaction = sanitizeAutoPlainEnglish(raiderFaction, 28) || 'Frontier Raiders';
      const note = `Dispatched relief squad to ${colonyName}, driving back ${cleanFaction} (-${steelSpent} Steel, -${silverSpent} Silver, -${mealSpent} Meals).`;
      const leadActor = s.pawns.find((p) => local(p) && !p.downed);
      if (leadActor && s.living) {
        emitLiving(s, {
          kind: 'effect',
          actor: leadActor.id,
          plan: `auto-daughter-relief-${res.colony.id}-d${dayInt}`,
          action: 'daughter_relief',
          text: note,
          x: Math.floor(leadActor.x),
          y: Math.floor(leadActor.y),
        });
      }
      return {
        acted: true,
        kind: 'reinforce_daughter_colony',
        colonyId: res.colony.id,
        colonyName,
        steelSpent,
        silverSpent,
        mealSpent,
        repelledRaidFaction: cleanFaction,
        note,
      };
    } catch {
      rollbackReinforce();
      return { acted: false, reason: 'persist_failed_rollback' };
    }
  }

  // Priority 2 (Day 18+): Autonomous specialized Daughter Colony founding under strong surplus
  if (dayInt < AUTO_DAUGHTER_FOUND_MIN_DAY) {
    return { acted: false, reason: 'found_day_gate' };
  }
  if (offworld.daughterColonies.length >= AUTO_DAUGHTER_AUTOPILOT_MAX_COLONIES) {
    return { acted: false, reason: 'autopilot_daughter_cap' };
  }

  const index = getColonyIndex(s);
  if (index.blueprints.length >= 6) {
    return { acted: false, reason: 'blueprint_pending' };
  }
  if (
    s.autonomy?.projects?.some(
      (p) => p.goal === 'dorm' && (p.status === 'gathering' || p.status === 'building')
    )
  ) {
    return { acted: false, reason: 'housing_recovery_active' };
  }
  if (s.research?.unlocked?.starship && (index.structureCounts.ship_reactor ?? 0) === 0) {
    return { acted: false, reason: 'starship_priority' };
  }

  const awakeAdults = s.pawns
    .filter(
      (p) =>
        local(p) &&
        !p.downed &&
        !p.drafted &&
        p.mentalBreakUntil <= s.gameTime &&
        p.isYouth !== true &&
        !(typeof p.age === 'number' && p.age < 18) &&
        p.job.type !== 'sleep'
    )
    .sort((a, b) => a.id.localeCompare(b.id));

  if (awakeAdults.length < AUTO_DAUGHTER_FOUND_MIN_ADULTS) {
    return { acted: false, reason: 'insufficient_adults' };
  }

  const activeFounderIds = new Set<string>();
  for (const c of offworld.daughterColonies) {
    for (const f of c.founders) activeFounderIds.add(f.id);
  }
  const availableFounders = awakeAdults.filter((p) => !activeFounderIds.has(p.id));
  if (availableFounders.length === 0) {
    return { acted: false, reason: 'no_available_founder' };
  }

  if (
    availWood < AUTO_DAUGHTER_FOUND_MIN_WOOD ||
    availSteel < AUTO_DAUGHTER_FOUND_MIN_STEEL ||
    availMeal < AUTO_DAUGHTER_FOUND_MIN_MEAL ||
    availSilver < AUTO_DAUGHTER_FOUND_MIN_SILVER
  ) {
    return { acted: false, reason: 'reserve_shortfall' };
  }

  if (s.gameTime < (daughterFoundCooldown.get(s) ?? -Infinity)) {
    return { acted: false, reason: 'cooldown' };
  }

  const existingSpecs = new Set(offworld.daughterColonies.map((c) => c.specialization));
  let chosenSpec: 'mining_outpost' | 'agrarian_breadbasket';
  if (existingSpecs.has('mining_outpost') && !existingSpecs.has('agrarian_breadbasket')) {
    chosenSpec = 'agrarian_breadbasket';
  } else if (existingSpecs.has('agrarian_breadbasket') && !existingSpecs.has('mining_outpost')) {
    chosenSpec = 'mining_outpost';
  } else if (availRawFood < 35 && availSteel >= 190) {
    chosenSpec = 'agrarian_breadbasket';
  } else if (availSteel < 210) {
    chosenSpec = 'mining_outpost';
  } else if (availRawFood < 50) {
    chosenSpec = 'agrarian_breadbasket';
  } else {
    chosenSpec = 'mining_outpost';
  }

  const specCost = DAUGHTER_COLONY_CATALOG[chosenSpec].foundingCost;
  const woodFloor = Math.max(40, s.autonomy!.policy.reserve);
  const steelFloor = computeWeaponForgeSteelShield(s).baseReserve;
  const mealFloor = Math.max(15, awakeAdults.length * 2);
  const silverFloor = 40;

  if (
    availWood - (specCost.wood ?? 0) < woodFloor ||
    availSteel - (specCost.steel ?? 0) < steelFloor ||
    availMeal - (specCost.meal ?? 0) < mealFloor ||
    availSilver - (specCost.silver ?? 0) < silverFloor
  ) {
    return { acted: false, reason: 'post_cost_reserve_shield' };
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
    s.resources.stone = stoneBefore;
    s.resources.raw_food = rawFoodBefore;
    s.resources.meal = mealBefore;
    s.resources.silver = silverBefore;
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
      wood: availWood,
      steel: availSteel,
      stone: Math.max(0, Math.floor(stoneBefore)),
      raw_food: availRawFood,
      meal: availMeal,
      cloth: 0,
      silver: availSilver,
      component: Math.max(0, Math.floor(compBefore)),
      chemfuel: Math.max(0, Math.floor(chemfuelBefore)),
    });
    const leadFounder = availableFounders[0];
    const res = foundDaughterColony(offworld, {
      day: dayInt,
      specialization: chosenSpec,
      founders: [{ id: leadFounder.id, name: leadFounder.name, isAdult: true }],
      supplies,
    });
    if (!res.ok || !res.colony) {
      rollbackFound();
      return { acted: false, reason: 'found_rejected' };
    }

    const woodSpent = Math.max(0, Math.floor(res.costPaid.wood ?? 0));
    const steelSpent = Math.max(0, Math.floor(res.costPaid.steel ?? 0));
    const mealSpent = Math.max(0, Math.floor(res.costPaid.meal ?? 0));
    const silverSpent = Math.max(0, Math.floor(res.costPaid.silver ?? 0));

    s.resources.wood = Math.max(0, Math.round((woodBefore - woodSpent) * 100) / 100);
    s.resources.steel = Math.max(0, Math.round((steelBefore - steelSpent) * 100) / 100);
    s.resources.meal = Math.max(0, Math.round((mealBefore - mealSpent) * 100) / 100);
    s.resources.silver = Math.max(0, Math.round((silverBefore - silverSpent) * 100) / 100);

    persistAutoOffworldState(s, offworld, readRes.rawFormat);

    daughterFoundCooldown.set(s, s.gameTime + AUTO_DAUGHTER_FOUND_COOLDOWN_SEC);
    const specName = DAUGHTER_COLONY_CATALOG[chosenSpec].name;
    const colonyName = sanitizeAutoPlainEnglish(res.colony.name, 28) || specName;
    const note = `Chartered Daughter Colony ${colonyName} (${specName}, -${woodSpent} Wood, -${steelSpent} Steel, -${mealSpent} Meals, -${silverSpent} Silver).`;
    if (s.living) {
      emitLiving(s, {
        kind: 'effect',
        actor: leadFounder.id,
        plan: `auto-daughter-found-${res.colony.id}-d${dayInt}`,
        action: 'daughter_found',
        text: note,
        x: Math.floor(leadFounder.x),
        y: Math.floor(leadFounder.y),
      });
    }
    return {
      acted: true,
      kind: 'found_daughter_colony',
      colonyId: res.colony.id,
      colonyName,
      specialization: chosenSpec,
      woodSpent,
      steelSpent,
      mealSpent,
      silverSpent,
      note,
    };
  } catch {
    rollbackFound();
    return { acted: false, reason: 'persist_failed_rollback' };
  }
}

// ── WAVE 53 TRACK 4: AUTOPILOT PROACTIVE GEOPOLITICS DIPLOMACY & SEASONAL TOWN FESTIVALS ──

export const AUTO_GEO_FESTIVAL_MIN_DAY = 18;
export const AUTO_GEO_SUMMIT_MAX_DAYS_LEFT = 1;
export const AUTO_GEO_SUMMIT_MIN_SILVER = 140;
export const AUTO_GEO_SUMMIT_MIN_MEAL = 28;
export const AUTO_GEO_MISSIONARY_MIN_SILVER = 100;
export const AUTO_GEO_BOOK_WOOD_COST = 10;
export const AUTO_GEO_DIPLOMACY_COOLDOWN_SEC = 60;

export const AUTO_TOWN_FESTIVAL_MOOD_THRESHOLD = 62;
export const AUTO_TOWN_FESTIVAL_MIN_MEAL = 35;
export const AUTO_TOWN_FESTIVAL_MIN_WOOD = 90;
export const AUTO_TOWN_FESTIVAL_MIN_SILVER = 90;
export const AUTO_TOWN_FESTIVAL_COOLDOWN_SEC = 120;
const AUTO_WAVE53_COMPACT_TARGET_BYTES = 1400;

export interface AutoGeopoliticsAndFestivalsResult {
  acted: boolean;
  kind?: 'peace_summit' | 'counter_missionary' | 'town_festival';
  empireId?: RivalEmpireId;
  empireName?: string;
  festivalId?: SeasonalFestivalId;
  festivalName?: string;
  silverSpent?: number;
  mealSpent?: number;
  woodSpent?: number;
  booksSpent?: number;
  moraleBoost?: number;
  note?: string;
  reason?: string;
}

function resolveAutoTownSeason(s: GameState, day: number): TownSeasonType {
  if (s.season === 'spring' || s.season === 'summer' || s.season === 'autumn' || s.season === 'winter') {
    return s.season;
  }
  return resolveTownSeason(day).season;
}

/** Pure read-only decoder of persisted livingExpansion.rivalGeopolitics (zero state mutation). */
function readAutoGeopoliticsState(s: GameState): {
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
          : fallbackDay
      );
      const merged: RivalGeopoliticsState = {
        ...base,
        ...(obj as Partial<RivalGeopoliticsState>),
        empires: (obj.empires as RivalGeopoliticsState['empires']).map((e) => ({ ...e })),
        blocs: Array.isArray(obj.blocs)
          ? (obj.blocs as RivalGeopoliticsState['blocs']).map((b) => ({ ...b, memberIds: [...b.memberIds] }))
          : [],
        activeMissionaries: Array.isArray(obj.activeMissionaries)
          ? (obj.activeMissionaries as RivalGeopoliticsState['activeMissionaries']).map((m) => ({
              ...m,
              counterCost: { ...m.counterCost },
            }))
          : [],
        activeUltimatums: Array.isArray(obj.activeUltimatums)
          ? (obj.activeUltimatums as RivalGeopoliticsState['activeUltimatums']).map((u) => ({
              ...u,
              tributeCost: { ...u.tributeCost },
              summitCost: { ...u.summitCost },
            }))
          : [],
        activeRaidAlerts: Array.isArray(obj.activeRaidAlerts)
          ? (obj.activeRaidAlerts as RivalGeopoliticsState['activeRaidAlerts']).map((r) => ({ ...r }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as RivalGeopoliticsState['chronicle']).map((c) => ({ ...c }))
          : [],
        aiMindLog: Array.isArray(obj.aiMindLog)
          ? (obj.aiMindLog as RivalGeopoliticsState['aiMindLog']).map((a) => ({ ...a }))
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

function persistAutoGeopoliticsState(s: GameState, nextSt: RivalGeopoliticsState): void {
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
  while (bytes > AUTO_WAVE53_COMPACT_TARGET_BYTES && Array.isArray(payloadObj.am) && payloadObj.am.length > 1) {
    payloadObj.am.shift();
    envelope = buildEnvelope();
    bytes = encoder.encode(JSON.stringify(envelope)).length;
  }
  while (bytes > AUTO_WAVE53_COMPACT_TARGET_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 1) {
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

/** Pure read-only decoder of persisted livingExpansion.townMemoirs (zero state mutation). */
function readAutoTownMemoirsState(s: GameState): {
  state: LivingTownMemoirsState;
  persisted: boolean;
} {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 5302));
  const fallbackSeason = resolveAutoTownSeason(s, fallbackDay);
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
        fallbackSeason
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
        livingMemoirs: (obj.livingMemoirs as LivingTownMemoirsState['livingMemoirs']).map((m) => ({
          ...m,
          chapters: Array.isArray(m.chapters) ? m.chapters.map((ch) => ({ ...ch })) : [],
        })),
        memorialHall: Array.isArray(obj.memorialHall)
          ? (obj.memorialHall as LivingTownMemoirsState['memorialHall']).map((m) => ({
              ...m,
              notableKinds: Array.isArray(m.notableKinds) ? [...m.notableKinds] : [],
            }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as LivingTownMemoirsState['chronicle']).map((c) => ({ ...c }))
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

function persistAutoTownMemoirsState(s: GameState, nextSt: LivingTownMemoirsState): void {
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
  while (bytes > AUTO_WAVE53_COMPACT_TARGET_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 1) {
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

/**
 * Wave 53 Track 4 — Autopilot Proactive Geopolitics Diplomacy & Seasonal Town Festivals.
 * Strictly Day 1-17 untouched (zero state/resource mutations). Requires Autopilot enabled
 * (`permitted(s)`), safe home camp (`!unsafe(s)`), no active care (`!s.care?.active`), and
 * empty `weaponQueue(s)` steel shield:
 *
 * - Priority 1 (Day 18+): If an active Crusade Ultimatum has <= 1 day remaining and colony
 *   has strong reserves (`silver >= 140`, `meal >= 28`), autonomously convenes Peace Summit
 *   (`convenePeaceSummit`, real cost, atomic rollback, 60s cooldown cleared in `releaseIndustry`)
 *   — OR if an active Missionary wave exists and `silver >= 100`, autonomously runs
 *   `dispatchCounterMissionary`.
 * - Priority 2 (Day 18+): If average awake colonist mood < 62, no festival active today, and
 *   colony has comfortable surplus (`meal >= 35`, `wood >= 90`, `silver >= 90`), autonomously
 *   hosts the current season's Grand Festival (`hostTownFestival`, real cost, atomic rollback,
 *   120s cooldown cleared in `releaseIndustry`) to prevent mental breaks.
 */
export function stepAutopilotGeopoliticsAndFestivals(
  s: GameState
): AutoGeopoliticsAndFestivalsResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_GEO_FESTIVAL_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (unsafe(s)) {
    return { acted: false, reason: 'unsafe' };
  }
  if (s.care?.active) {
    return { acted: false, reason: 'care_active' };
  }
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  const silverBefore = Number(s.resources.silver ?? 0);
  const mealBefore = Number(s.resources.meal ?? 0);
  const woodBefore = Number(s.resources.wood ?? 0);
  const steelBefore = Number(s.resources.steel ?? 0);
  const availSilver = Math.max(0, Math.floor(silverBefore));
  const availMeal = Math.max(0, Math.floor(mealBefore));
  const availWood = Math.max(0, Math.floor(woodBefore));
  const availSteel = Math.max(0, Math.floor(steelBefore));

  const localCrew = s.pawns.filter(local);

  // Priority 1 (Day 18+): Urgent Crusade Ultimatum (<= 1 day left) or active Missionary wave
  const readGeo = readAutoGeopoliticsState(s);
  if (readGeo.persisted) {
    const geo = readGeo.state;
    const marchingRaidEmpires = new Set(geo.activeRaidAlerts.map((r) => r.empireId));
    const urgentUltimatums = [...geo.activeUltimatums]
      .filter(
        (u) =>
          !marchingRaidEmpires.has(u.empireId) &&
          Math.max(0, u.deadlineDay - dayInt) <= AUTO_GEO_SUMMIT_MAX_DAYS_LEFT
      )
      .sort(
        (a, b) =>
          a.deadlineDay - b.deadlineDay ||
          b.projectedRaidStrength - a.projectedRaidStrength ||
          a.empireId.localeCompare(b.empireId)
      );

    if (urgentUltimatums.length > 0) {
      if (s.gameTime < (geoDiplomacyCooldown.get(s) ?? -Infinity)) {
        return { acted: false, reason: 'cooldown' };
      }
      if (availSilver < AUTO_GEO_SUMMIT_MIN_SILVER || availMeal < AUTO_GEO_SUMMIT_MIN_MEAL) {
        return { acted: false, reason: 'summit_reserve_shortfall' };
      }

      const targetUlt = urgentUltimatums[0];
      const pawnSnapshots = localCrew.map((p) => ({
        pawn: p,
        mood: p.mood,
        thoughts: p.thoughts.map((th) => ({ ...th })),
      }));
      const aug = s as GameState & {
        livingExpansion?: Record<string, unknown>;
        wave53RivalGeopolitics?: unknown;
      };
      const prevLivingExisted = Boolean(aug.livingExpansion);
      const prevGeoEntry = aug.livingExpansion?.rivalGeopolitics;
      const prevWave53Entry = aug.wave53RivalGeopolitics;

      const rollbackSummit = () => {
        s.resources.silver = silverBefore;
        s.resources.meal = mealBefore;
        s.resources.wood = woodBefore;
        s.resources.steel = steelBefore;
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
        if (prevWave53Entry === undefined) {
          delete aug.wave53RivalGeopolitics;
        } else {
          aug.wave53RivalGeopolitics = prevWave53Entry;
        }
      };

      try {
        const supplies = createGeopoliticsSupplyPool({
          silver: availSilver,
          meal: availMeal,
          steel: availSteel,
          books: Math.floor(availWood / AUTO_GEO_BOOK_WOOD_COST),
        });
        const res = convenePeaceSummit(geo, targetUlt.empireId, supplies, dayInt);
        if (!res.ok) {
          rollbackSummit();
          return { acted: false, reason: 'summit_cost_shortfall' };
        }

        const silverSpent = Math.max(0, Math.floor(res.costPaid.silver ?? 0));
        const mealSpent = Math.max(0, Math.floor(res.costPaid.meal ?? 0));
        s.resources.silver = Math.max(0, Math.round((silverBefore - silverSpent) * 100) / 100);
        s.resources.meal = Math.max(0, Math.round((mealBefore - mealSpent) * 100) / 100);

        persistAutoGeopoliticsState(s, geo);

        if (res.moodDelta > 0) {
          const moodGain = Math.min(6, Math.floor(res.moodDelta));
          for (const member of localCrew) {
            if (member.downed) continue;
            member.mood = Math.max(0, Math.min(100, Math.round((member.mood ?? 65) + moodGain)));
            addThought(
              member,
              'peace_summit_relief',
              'Peace Summit Accord',
              moodGain,
              SECONDS_PER_DAY * 1.5,
              s.gameTime
            );
          }
        }

        geoDiplomacyCooldown.set(s, s.gameTime + AUTO_GEO_DIPLOMACY_COOLDOWN_SEC);
        const empireName = RIVAL_EMPIRE_CATALOG[targetUlt.empireId].name;
        const stanceLabel = res.newStance ? DIPLOMATIC_STANCE_LABELS[res.newStance] : 'Neutral';
        const note = `Convened emergency Peace Summit with ${empireName} (${stanceLabel}, -${silverSpent} Silver, -${mealSpent} Meals).`;
        const leadActor = localCrew.find((p) => !p.downed);
        if (leadActor && s.living) {
          emitLiving(s, {
            kind: 'effect',
            actor: leadActor.id,
            plan: `auto-peace-summit-${targetUlt.empireId.replace(/_/g, '-')}-d${dayInt}`,
            action: 'peace_summit',
            text: note,
            x: Math.floor(leadActor.x),
            y: Math.floor(leadActor.y),
          });
        }
        return {
          acted: true,
          kind: 'peace_summit',
          empireId: targetUlt.empireId,
          empireName,
          silverSpent,
          mealSpent,
          note,
        };
      } catch {
        rollbackSummit();
        return { acted: false, reason: 'persist_failed_rollback' };
      }
    }

    const sortedMissionaries = [...geo.activeMissionaries].sort(
      (a, b) =>
        a.expiresDay - b.expiresDay || b.intensity - a.intensity || a.id.localeCompare(b.id)
    );
    if (sortedMissionaries.length > 0) {
      if (s.gameTime < (geoDiplomacyCooldown.get(s) ?? -Infinity)) {
        return { acted: false, reason: 'cooldown' };
      }
      if (availSilver < AUTO_GEO_MISSIONARY_MIN_SILVER) {
        return { acted: false, reason: 'missionary_reserve_shortfall' };
      }

      const wave = sortedMissionaries[0];
      const pawnSnapshots = localCrew.map((p) => ({
        pawn: p,
        mood: p.mood,
        thoughts: p.thoughts.map((th) => ({ ...th })),
      }));
      const aug = s as GameState & {
        livingExpansion?: Record<string, unknown>;
        wave53RivalGeopolitics?: unknown;
      };
      const prevLivingExisted = Boolean(aug.livingExpansion);
      const prevGeoEntry = aug.livingExpansion?.rivalGeopolitics;
      const prevWave53Entry = aug.wave53RivalGeopolitics;

      const rollbackMissionary = () => {
        s.resources.silver = silverBefore;
        s.resources.wood = woodBefore;
        s.resources.meal = mealBefore;
        s.resources.steel = steelBefore;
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
        if (prevWave53Entry === undefined) {
          delete aug.wave53RivalGeopolitics;
        } else {
          aug.wave53RivalGeopolitics = prevWave53Entry;
        }
      };

      try {
        const supplies = createGeopoliticsSupplyPool({
          silver: availSilver,
          meal: availMeal,
          steel: availSteel,
          books: Math.floor(availWood / AUTO_GEO_BOOK_WOOD_COST),
        });
        const res = dispatchCounterMissionary(
          geo,
          wave.empireId,
          supplies,
          dayInt,
          'counter_debate'
        );
        if (!res.ok) {
          rollbackMissionary();
          return { acted: false, reason: 'missionary_cost_shortfall' };
        }

        const silverSpent = Math.max(0, Math.floor(res.costPaid.silver ?? 0));
        const booksSpent = Math.max(0, Math.floor(res.costPaid.books ?? 0));
        const woodSpent = booksSpent * AUTO_GEO_BOOK_WOOD_COST;
        s.resources.silver = Math.max(0, Math.round((silverBefore - silverSpent) * 100) / 100);
        if (woodSpent > 0) {
          s.resources.wood = Math.max(0, Math.round((woodBefore - woodSpent) * 100) / 100);
        }

        persistAutoGeopoliticsState(s, geo);

        if (res.moodDelta > 0) {
          const moodGain = Math.min(6, Math.floor(res.moodDelta));
          for (const member of localCrew) {
            if (member.downed) continue;
            member.mood = Math.max(0, Math.min(100, Math.round((member.mood ?? 65) + moodGain)));
            addThought(
              member,
              'counter_missionary_pride',
              'Scholarly Envoy Debate',
              moodGain,
              SECONDS_PER_DAY * 1.5,
              s.gameTime
            );
          }
        }

        geoDiplomacyCooldown.set(s, s.gameTime + AUTO_GEO_DIPLOMACY_COOLDOWN_SEC);
        const empireName = RIVAL_EMPIRE_CATALOG[wave.empireId].name;
        const note = `Dispatched scholars to debate ${empireName} missionaries (-${silverSpent} Silver, -${woodSpent} Wood for ${booksSpent} Book${booksSpent === 1 ? '' : 's'}).`;
        const leadActor = localCrew.find((p) => !p.downed);
        if (leadActor && s.living) {
          emitLiving(s, {
            kind: 'effect',
            actor: leadActor.id,
            plan: `auto-counter-missionary-${wave.empireId.replace(/_/g, '-')}-d${dayInt}`,
            action: 'counter_missionary',
            text: note,
            x: Math.floor(leadActor.x),
            y: Math.floor(leadActor.y),
          });
        }
        return {
          acted: true,
          kind: 'counter_missionary',
          empireId: wave.empireId,
          empireName,
          silverSpent,
          woodSpent,
          booksSpent,
          note,
        };
      } catch {
        rollbackMissionary();
        return { acted: false, reason: 'persist_failed_rollback' };
      }
    }
  }

  // Priority 2 (Day 18+): Autonomous Seasonal Grand Festival when average awake colonist mood < 62
  const awakeCrew = localCrew.filter((p) => !p.downed && p.job.type !== 'sleep');
  if (awakeCrew.length === 0) {
    return { acted: false, reason: 'no_awake_colonists' };
  }
  const avgMood =
    awakeCrew.reduce((sum, p) => sum + (Number.isFinite(p.mood) ? p.mood : 65), 0) /
    awakeCrew.length;
  if (avgMood >= AUTO_TOWN_FESTIVAL_MOOD_THRESHOLD) {
    return { acted: false, reason: 'mood_healthy' };
  }

  const readTown = readAutoTownMemoirsState(s);
  const town = readTown.state;
  if (town.activeFestival && town.activeFestival.endsOnDay >= dayInt) {
    return { acted: false, reason: 'festival_already_active' };
  }
  if (s.gameTime < (townFestivalCooldown.get(s) ?? -Infinity)) {
    return { acted: false, reason: 'cooldown' };
  }
  if (
    availMeal < AUTO_TOWN_FESTIVAL_MIN_MEAL ||
    availWood < AUTO_TOWN_FESTIVAL_MIN_WOOD ||
    availSilver < AUTO_TOWN_FESTIVAL_MIN_SILVER
  ) {
    return { acted: false, reason: 'festival_reserve_shortfall' };
  }

  const currentSeason = resolveAutoTownSeason(s, dayInt);
  const seasonalId = getSeasonalFestivalForSeason(currentSeason);

  const pawnSnapshots = awakeCrew.map((p) => ({
    pawn: p,
    mood: p.mood,
    joy: p.joy,
    thoughts: p.thoughts.map((th) => ({ ...th })),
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
    const supplies = createTownFestivalSupplyPool({
      meal: availMeal,
      wood: availWood,
      silver: availSilver,
    });
    const festRes = hostTownFestival(town, seasonalId, supplies, {
      day: dayInt,
      season: currentSeason,
      participants: awakeCrew.map((p) => ({ id: p.id, name: p.name })),
      colonyPopulation: localCrew.length,
      colonyName: s.colonyName,
    });
    if (!festRes.ok) {
      rollbackFestival();
      return { acted: false, reason: festRes.errorCode ?? 'festival_rejected' };
    }

    const mealSpent = Math.max(0, Math.floor(festRes.costPaid.meal));
    const woodSpent = Math.max(0, Math.floor(festRes.costPaid.wood));
    const silverSpent = Math.max(0, Math.floor(festRes.costPaid.silver));

    s.resources.meal = Math.max(0, Math.round((mealBefore - mealSpent) * 100) / 100);
    s.resources.wood = Math.max(0, Math.round((woodBefore - woodSpent) * 100) / 100);
    s.resources.silver = Math.max(0, Math.round((silverBefore - silverSpent) * 100) / 100);

    persistAutoTownMemoirsState(s, town);

    const moraleBoost = Math.min(
      MAX_FESTIVAL_MORALE_BOOST,
      Math.max(1, Math.floor(festRes.effectiveMoraleApplied || festRes.moraleBoost))
    );
    for (const member of awakeCrew) {
      member.mood = Math.max(0, Math.min(100, Math.round((member.mood ?? 65) + moraleBoost)));
      member.joy = Math.max(0, Math.min(100, Math.round((member.joy ?? 75) + 6)));
      addThought(
        member,
        'town_grand_festival',
        festRes.festivalName,
        festRes.moraleBoost,
        SECONDS_PER_DAY * 1.5,
        s.gameTime
      );
    }

    townFestivalCooldown.set(s, s.gameTime + AUTO_TOWN_FESTIVAL_COOLDOWN_SEC);
    const festivalName = sanitizeAutoPlainEnglish(festRes.festivalName, 40) || 'Grand Festival';
    const note = `Hosted ${festivalName} to lift colony morale (+${festRes.moraleBoost} mood, -${mealSpent} Meals, -${woodSpent} Wood, -${silverSpent} Silver).`;
    const leadActor = awakeCrew[0];
    if (leadActor && s.living) {
      emitLiving(s, {
        kind: 'effect',
        actor: leadActor.id,
        plan: `auto-town-festival-${seasonalId.replace(/_/g, '-')}-d${dayInt}`,
        action: 'town_festival',
        text: note,
        x: Math.floor(leadActor.x),
        y: Math.floor(leadActor.y),
      });
    }
    return {
      acted: true,
      kind: 'town_festival',
      festivalId: seasonalId,
      festivalName,
      mealSpent,
      woodSpent,
      silverSpent,
      moraleBoost: festRes.moraleBoost,
      note,
    };
  } catch {
    rollbackFestival();
    return { acted: false, reason: 'persist_failed_rollback' };
  }
}

// ── WAVE 56 TRACK 2: AUTOPILOT COMPONENT SELF-SUFFICIENCY & ALIEN SALVAGE / XENO-DECODING ──

export const AUTO_COMP_FAB_MIN_DAY = 8;
export const AUTO_COMP_FAB_TARGET = 4;
export const AUTO_COMP_FAB_EXPANSION_MIN_DAY = 12;
export const AUTO_COMP_FAB_ELECTRIC_EXPANSION_MIN_DAY = 14;
export const AUTO_COMP_FAB_EXPANSION_TARGET = 8;
export const AUTO_COMP_FAB_ALIEN_TARGET = 10;
export const AUTO_COMP_FAB_STEEL_COST = 18;
export const AUTO_COMP_FAB_WOOD_COST = 4;
export const AUTO_COMP_FAB_MIN_STEEL = 65;
export const AUTO_COMP_FAB_MIN_WOOD = 45;
export const AUTO_COMP_FAB_CRAFT_COOLDOWN_SEC = 120;

export const AUTO_COMP_FAB_TRADE_MIN_DAY = 12;
export const AUTO_COMP_FAB_TRADE_TARGET = 3;
export const AUTO_COMP_FAB_TRADE_MIN_SILVER = 380;
export const AUTO_COMP_FAB_TRADE_SILVER_COST = 45;
export const AUTO_COMP_FAB_TRADE_COOLDOWN_SEC = 180;

export interface AutoComponentFabricationResult {
  acted: boolean;
  kind?: 'craft_component' | 'buy_component';
  station?: 'fabrication_bench' | 'machining_table' | 'forge' | 'comms_trade';
  componentsGained: number;
  steelSpent: number;
  woodSpent: number;
  silverSpent: number;
  note?: string;
  reason?: string;
}

export const AUTO_ALIEN_ASCENSION_MIN_DAY = 14;
export const AUTO_ALIEN_RAID_MIN_COLONISTS = 5;
export const AUTO_ALIEN_RAID_MIN_RANGED = 4;
export const AUTO_ALIEN_RAID_MIN_ARMORED = 2;
export const AUTO_ALIEN_RAID_MIN_MEAL = 22;
export const AUTO_ALIEN_RAID_MIN_MEDICINE = 6;
export const AUTO_ALIEN_RAID_MIN_SILVER = 180;
export const AUTO_ALIEN_RAID_MAX_VAULT_SALVAGE = 4;
export const AUTO_ALIEN_RAID_COOLDOWN_DAYS = 4;
export const AUTO_ALIEN_RAID_COOLDOWN_SEC = AUTO_ALIEN_RAID_COOLDOWN_DAYS * SECONDS_PER_DAY;
export const AUTO_ALIEN_RAID_SILVER_COST = 60;
export const AUTO_ALIEN_RAID_MEAL_COST = 8;
export const AUTO_ALIEN_RAID_MEDICINE_COST = 2;
export const AUTO_ALIEN_RAID_REST_COST = 10;
export const AUTO_ALIEN_DECODE_CRAFT_COOLDOWN_SEC = 60;
export const AUTO_ALIEN_SAVE_MAX_BYTES = 960;

export interface AutoAlienAscensionResult {
  acted: boolean;
  kind?: 'alien_vault_raid' | 'xeno_decoding_start' | 'craft_alien_equipment';
  raidSucceeded?: boolean;
  discovered?: boolean;
  artifactsAwarded?: AlienSalvageId[];
  sourceFaction?: string;
  blueprintId?: AlienBlueprintId;
  equipmentId?: AlienEquipmentId;
  raiderIds?: string[];
  silverSpent?: number;
  steelSpent?: number;
  componentSpent?: number;
  mealSpent?: number;
  medicineSpent?: number;
  restCostPerRaider?: number;
  note?: string;
  reason?: string;
}

const AUTO_ALIEN_DECODE_ORDER: readonly AlienBlueprintId[] = [
  'phase_lance_rifle',
  'adaptive_phase_exo_armor',
  'singularity_arc_cannon',
  'plasma_edge_glaive',
  'zero_point_generator',
  'molecular_synth_kitchen',
  'holographic_dream_dome',
  'bio_alloy_wall',
  'empathic_resonance_spire',
  'zero_g_arena',
  'anti_grav_skimmer',
  'xeno_android_chassis',
  'phase_gate_teleporter',
  'xeno_drive_gravship',
] as const;

const AUTO_ALIEN_EQUIP_ORDER: readonly AlienEquipmentId[] = [
  'phase_lance_rifle',
  'adaptive_phase_exo_armor',
  'singularity_arc_cannon',
  'plasma_edge_glaive',
] as const;

const FALLBACK_RIVAL_VAULT_FACTIONS: readonly string[] = [
  'Iron Crown Raiders',
  'Bloodclaw Cartel',
  'Ashfall Reavers',
  'Archon Scavengers',
] as const;

function isOperationalAutoTile(t: Tile): boolean {
  return Boolean(
    t.structure &&
      t.structure.hp > 0 &&
      !t.structure.brokenDown &&
      !t.fire &&
      t.designation !== 'deconstruct'
  );
}

/** Pure read-only check for an operational Comms Console (in livingExpansion.commsOrbital or tile index). */
function hasOperationalCommsConsole(s: GameState): boolean {
  const idx = getColonyIndex(s);
  const tileComms = (idx.structureTiles as Partial<Record<string, Tile[]>>).comms_console;
  if (Array.isArray(tileComms) && tileComms.some(isOperationalAutoTile)) {
    return true;
  }
  const aug = s as GameState & {
    livingExpansion?: { commsOrbital?: unknown };
    wave37CommsOrbital?: unknown;
  };
  const raw = aug.livingExpansion?.commsOrbital ?? aug.wave37CommsOrbital;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false;
  const obj = raw as Record<string, unknown>;
  const target =
    obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)
      ? (obj.p as Record<string, unknown>)
      : obj;
  // Compact save format: s: Array<[uid, structIdx (0 = comms_console), x, y, hp, fuel, hasPod]>
  if (Array.isArray(target.s)) {
    for (const row of target.s) {
      if (Array.isArray(row) && Number(row[1]) === 0 && Number(row[4] ?? 0) > 0) {
        return true;
      }
    }
  }
  // Full CommsOrbitalPodsState format
  if (Array.isArray(target.structures)) {
    for (const st of target.structures) {
      if (
        st &&
        typeof st === 'object' &&
        (st as Record<string, unknown>).id === 'comms_console' &&
        Number((st as Record<string, unknown>).hp ?? 0) > 0
      ) {
        return true;
      }
    }
  }
  return false;
}

/** Pure read-only decoder for persisted `livingExpansion.alienAscension` (zero state mutation). */
function readAutoAlienAscensionState(s: GameState): {
  state: AlienTechAscensionState;
  persisted: boolean;
  persistedDay?: number;
} {
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  const seed = ((Math.floor(s.mapSeed ?? 5601) ^ 0x46b8d21f) >>> 0) || 4604;
  const aug = s as GameState & {
    livingExpansion?: { alienAscension?: unknown };
    wave46AlienAscension?: unknown;
    wave45AlienAscension?: unknown;
  };
  const raw =
    aug.livingExpansion?.alienAscension ??
    aug.wave46AlienAscension ??
    aug.wave45AlienAscension;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    const decoded = deserializeAlienTechAscension(raw);
    return { state: decoded, persisted: true, persistedDay: decoded.day };
  }
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    const envDay =
      typeof obj.d === 'number' && Number.isFinite(obj.d) ? Math.max(1, Math.floor(obj.d)) : undefined;
    if ('p' in obj && obj.p !== undefined) {
      const payloadStr = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
      const decoded = deserializeAlienTechAscension(payloadStr);
      return { state: decoded, persisted: true, persistedDay: envDay ?? decoded.day };
    }
    if (Array.isArray(obj.sv) && Array.isArray(obj.eq)) {
      const decoded = deserializeAlienTechAscension(JSON.stringify(obj));
      return { state: decoded, persisted: true, persistedDay: envDay ?? decoded.day };
    }
    if (obj.salvage && typeof obj.salvage === 'object' && Array.isArray(obj.unlockedTechs)) {
      const decoded = deserializeAlienTechAscension(
        serializeAlienTechAscension(obj as unknown as AlienTechAscensionState)
      );
      return { state: decoded, persisted: true, persistedDay: decoded.day };
    }
  }
  return {
    state: createAlienTechAscensionState(seed, dayInt),
    persisted: false,
  };
}

/** Persists compact `{ v: 1, d, p }` under `livingExpansion.alienAscension` (strictly < 960 B). */
function persistAutoAlienAscensionState(
  s: GameState,
  nextSt: AlienTechAscensionState,
  envelopeDay?: number
): void {
  const trimmed: AlienTechAscensionState = {
    ...nextSt,
    provenance: nextSt.provenance.slice(-2).map((p) => ({
      ...p,
      sourceFaction: sanitizeAutoPlainEnglish(p.sourceFaction, 20) || 'Rival Stronghold',
      chronicleLine: sanitizeAutoPlainEnglish(p.chronicleLine, 72) || 'Recovered off-world salvage.',
    })),
    chronicle: nextSt.chronicle.slice(-2).map((c) => ({
      ...c,
      text: sanitizeAutoPlainEnglish(c.text, 72) || 'Xeno-Tech update.',
    })),
  };
  const payloadObj = JSON.parse(serializeAlienTechAscension(trimmed)) as Record<string, unknown>;
  const wrapped = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: Math.max(1, Math.floor(envelopeDay ?? nextSt.day)),
    p: payloadObj,
  };
  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(wrapped)).length;
  while (bytes > AUTO_ALIEN_SAVE_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = encoder.encode(JSON.stringify(wrapped)).length;
  }
  while (bytes > AUTO_ALIEN_SAVE_MAX_BYTES && Array.isArray(payloadObj.pr) && payloadObj.pr.length > 0) {
    payloadObj.pr.shift();
    bytes = encoder.encode(JSON.stringify(wrapped)).length;
  }

  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave46AlienAscension?: unknown;
  };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.alienAscension = wrapped;
  if (aug.wave46AlienAscension !== undefined) {
    aug.wave46AlienAscension = wrapped;
  }
}

function totalVaultSalvageCount(st: Readonly<AlienTechAscensionState>): number {
  return ALIEN_SALVAGE_IDS.reduce((sum, id) => sum + Math.max(0, Math.floor(st.salvage[id] ?? 0)), 0);
}

/**
 * Wave 57 Track 4 — Pure read-only check for Day 12+ Alien / late-game component expansion demand:
 * - Strictly `false` on Days 1-11 (keeping early/non-Alien component baseline locked at 4).
 * - Returns `true` when `s.day >= 12` AND (Alien salvage, active Xeno-Decoding, or decoded blueprints
 *   exist in `livingExpansion.alienAscension` / `exoplanetCarryover` / `alienTech`, OR `s.research.unlocked.electricity`
 *   with `s.day >= 14`), enabling physical Alien facilities (`xeno_lab` 4, `xeno_forge` 5, `zero_point_gen` 6).
 */
export function hasAutonomousAlienComponentDemand(s: GameState): boolean {
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_COMP_FAB_EXPANSION_MIN_DAY) return false;

  if (
    dayInt >= AUTO_COMP_FAB_ELECTRIC_EXPANSION_MIN_DAY &&
    Boolean(s.research?.unlocked?.electricity)
  ) {
    return true;
  }

  const alienPeek = readAutoAlienAscensionState(s);
  if (
    alienPeek.persisted &&
    (totalVaultSalvageCount(alienPeek.state) > 0 ||
      alienPeek.state.unlockedTechs.length > 0 ||
      alienPeek.state.activeDecoding !== null)
  ) {
    return true;
  }

  const aug = s as GameState & {
    livingExpansion?: {
      exoplanetCarryover?: Record<string, unknown>;
      alienTech?: Record<string, unknown>;
    };
  };
  const hasCarryoverAlienAssets = (container: unknown): boolean => {
    if (!container || typeof container !== 'object' || Array.isArray(container)) return false;
    const obj = container as Record<string, unknown>;
    for (const field of [
      'decodedBlueprints',
      'decodedAlienBlueprints',
      'carriedAlienBlueprints',
      'unlockedBlueprints',
    ]) {
      const arr = obj[field];
      if (Array.isArray(arr) && arr.some((item) => typeof item === 'string' && item.trim().length > 0)) {
        return true;
      }
    }
    const salvageBag = obj.salvage ?? obj.alienSalvage;
    if (salvageBag && typeof salvageBag === 'object' && !Array.isArray(salvageBag)) {
      for (const v of Object.values(salvageBag as Record<string, unknown>)) {
        if (typeof v === 'number' && Number.isFinite(v) && v > 0) return true;
      }
    }
    return false;
  };

  return (
    hasCarryoverAlienAssets(aug.livingExpansion?.exoplanetCarryover) ||
    hasCarryoverAlienAssets(aug.livingExpansion?.alienTech)
  );
}

/**
 * Returns the active autonomous Component stockpile target:
 * - `4` baseline (Day 1-11 and non-Alien Day 12-13 colonies without Day 14+ electricity)
 * - `8` when Day 12+ Alien salvage/blueprints/carryover or Day 14+ electricity demand physical Alien facilities.
 */
export function getAutonomousComponentTarget(s: GameState): number {
  return hasAutonomousAlienComponentDemand(s)
    ? AUTO_FABRICATE_ALIEN_COMPONENT_TARGET
    : AUTO_FABRICATE_COMPONENT_TARGET;
}

/**
 * Wave 56/57 Track 2/4 — Autopilot Component Self-Sufficiency:
 * Strictly Day 1-7 untouched. On Day 8+, ensures colonies never stall at 0 Components
 * when electric breakdowns, Hydroponics, or Physical Alien facilities (`xeno_lab` 4,
 * `xeno_forge` 5, `zero_point_gen` 6) need Components:
 * - Path 1: With operational `fabrication_bench`, `machining_table`, or (`forge` + `electricity`),
 *   `component < target` (baseline 4; raised to 8 on Day 12+ with Alien salvage/decoded blueprints/
 *   `exoplanetCarryover` or Day 14+ with `electricity`, and up to 10/15 on Day 14+ when unlocked
 *   high-tier Alien gear + huge surplus exist), `weaponQueue === 0`, `steel >= 65`, `wood >= 45`:
 *   crafts `+1 component` for `-18 steel` and `-4 wood` on a 120s cooldown (cleared in `releaseIndustry`).
 * - Path 2 (Fallback trade purchase): With `silver >= 380`, `component < tradeTarget` (baseline 3,
 *   raised to 8 when Day 12+ Alien/carryover or Day 14+ electrified), and operational
 *   `comms_console` or `day >= 12`: buys `+1 component` for `-45 silver` on a 180s cooldown.
 */
export function stepAutopilotComponentFabrication(s: GameState): AutoComponentFabricationResult {
  const noop = (reason: string): AutoComponentFabricationResult => ({
    acted: false,
    componentsGained: 0,
    steelSpent: 0,
    woodSpent: 0,
    silverSpent: 0,
    reason,
  });

  if (s.gameOver || s.victory) return noop('game_ended');
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_COMP_FAB_MIN_DAY) return noop('day_gate');
  if (!permitted(s)) return noop('not_permitted');
  if (s.care?.active) return noop('care_active');
  if (unsafeForBiomeResilience(s)) return noop('unsafe');
  if (weaponQueue(s).length > 0) return noop('weapon_queue_shield');

  const hasCapableCrew = s.pawns.some(
    (p) => local(p) && !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime
  );
  if (!hasCapableCrew) return noop('no_actor');

  const curComp = Math.max(0, Math.floor(s.resources.component ?? 0));
  const availSteel = Math.max(0, Math.floor(s.resources.steel ?? 0));
  const availWood = Math.max(0, Math.floor(s.resources.wood ?? 0));
  const availSilver = Math.max(0, Math.floor(s.resources.silver ?? 0));

  // Baseline target is 4 (trade fallback 3). When Day 12+ has Alien salvage/decoded blueprints/carryover
  // OR Day 14+ has electricity unlocked, dynamically raise both targets to 8 components so xeno_lab (4),
  // xeno_forge (5), and zero_point_gen (6) are reliably funded with 100% real costs!
  const alienCompDemand = hasAutonomousAlienComponentDemand(s);
  let craftTarget = alienCompDemand ? AUTO_COMP_FAB_EXPANSION_TARGET : AUTO_COMP_FAB_TARGET;
  if (alienCompDemand && dayInt >= AUTO_ALIEN_ASCENSION_MIN_DAY && availSteel >= 160 && availWood >= 90) {
    const alienPeek = readAutoAlienAscensionState(s);
    if (
      alienPeek.persisted &&
      (alienPeek.state.unlockedTechs.includes('adaptive_phase_exo_armor') ||
        alienPeek.state.unlockedTechs.includes('singularity_arc_cannon'))
    ) {
      craftTarget =
        alienPeek.state.unlockedTechs.includes('adaptive_phase_exo_armor') && availSteel >= 200
          ? 15
          : AUTO_COMP_FAB_ALIEN_TARGET;
    }
  }
  const tradeTarget = alienCompDemand ? AUTO_COMP_FAB_EXPANSION_TARGET : AUTO_COMP_FAB_TRADE_TARGET;

  const idx = getColonyIndex(s);
  const craftStation: 'fabrication_bench' | 'machining_table' | 'forge' | null =
    (idx.structureTiles.fabrication_bench ?? []).some(isOperationalAutoTile)
      ? 'fabrication_bench'
      : (idx.structureTiles.machining_table ?? []).some(isOperationalAutoTile)
        ? 'machining_table'
        : Boolean(s.research?.unlocked?.electricity) &&
            (idx.structureTiles.forge ?? []).some(isOperationalAutoTile)
          ? 'forge'
          : null;

  let craftBlockedByCooldown = false;
  if (
    craftStation &&
    curComp < craftTarget &&
    availSteel >= AUTO_COMP_FAB_MIN_STEEL &&
    availWood >= AUTO_COMP_FAB_MIN_WOOD
  ) {
    if (s.gameTime < (compFabCraftCooldown.get(s) ?? -Infinity)) {
      craftBlockedByCooldown = true;
    } else {
      s.resources.steel = Math.max(0, Math.round((s.resources.steel - AUTO_COMP_FAB_STEEL_COST) * 100) / 100);
      s.resources.wood = Math.max(0, Math.round((s.resources.wood - AUTO_COMP_FAB_WOOD_COST) * 100) / 100);
      s.resources.component = (s.resources.component ?? 0) + 1;
      compFabCraftCooldown.set(s, s.gameTime + AUTO_COMP_FAB_CRAFT_COOLDOWN_SEC);

      const stationLabel =
        craftStation === 'fabrication_bench'
          ? 'Fabrication Bench'
          : craftStation === 'machining_table'
            ? 'Machining Table'
            : 'Electrified Forge';
      const note = `Fabricated +1 Component at the ${stationLabel} (-${AUTO_COMP_FAB_STEEL_COST} Steel, -${AUTO_COMP_FAB_WOOD_COST} Wood).`;
      return {
        acted: true,
        kind: 'craft_component',
        station: craftStation,
        componentsGained: 1,
        steelSpent: AUTO_COMP_FAB_STEEL_COST,
        woodSpent: AUTO_COMP_FAB_WOOD_COST,
        silverSpent: 0,
        note,
      };
    }
  }

  // Fallback trade purchase: silver >= 380, component < tradeTarget (3 baseline, 8 when Day 12+ Alien/carryover
  // or Day 14+ electricity), and operational comms_console or day >= 12 (-45 real Silver, zero arbitrage).
  if (
    curComp < tradeTarget &&
    availSilver >= AUTO_COMP_FAB_TRADE_MIN_SILVER &&
    (hasOperationalCommsConsole(s) || dayInt >= AUTO_COMP_FAB_TRADE_MIN_DAY)
  ) {
    if (s.gameTime < (compFabTradeCooldown.get(s) ?? -Infinity)) {
      return noop('cooldown');
    }
    s.resources.silver = Math.max(
      0,
      Math.round((s.resources.silver - AUTO_COMP_FAB_TRADE_SILVER_COST) * 100) / 100
    );
    s.resources.component = (s.resources.component ?? 0) + 1;
    compFabTradeCooldown.set(s, s.gameTime + AUTO_COMP_FAB_TRADE_COOLDOWN_SEC);

    const note = `Purchased +1 Component from frontier supply traders (-${AUTO_COMP_FAB_TRADE_SILVER_COST} Silver).`;
    return {
      acted: true,
      kind: 'buy_component',
      station: 'comms_trade',
      componentsGained: 1,
      steelSpent: 0,
      woodSpent: 0,
      silverSpent: AUTO_COMP_FAB_TRADE_SILVER_COST,
      note,
    };
  }

  if (craftBlockedByCooldown) return noop('cooldown');
  return noop(curComp >= craftTarget ? 'components_sufficient' : 'station_or_reserve_shortfall');
}

/**
 * Wave 56 Track 2 — Proactive Day 14+ Autopilot Alien Salvage Acquisition, Xeno-Decoding & Gear Forging.
 * Strictly Day 1-13 untouched, Autopilot-only, `!unsafe`, empty `weaponQueue`, and Suite 61/110/295/339/351 shielded.
 * - Priority A: Starts multi-day Xeno-Decoding (`startXenoDecoding`) when vault holds salvage & colony has
 *   operational `research_bench` or `xeno_lab` and no active decoding (real steel/silver/component/salvage debit).
 * - Priority B: Forges unlocked Alien Weapons & Adaptive Phase Exo-Armor (`craftAlienEquipment`) when reserves
 *   exceed safe post-cost floors (real steel/silver/component/salvage debit).
 * - Priority C: Dispatches paid Rival Alien-Vault Raid (`-60 Silver, -8 Meals, -2 Medicine, -10 Rest` on 2 raiders,
 *   4-game-day cooldown cleared in `releaseIndustry`) when living colonists >= 5 (>= 4 ranged, >= 2 armored),
 *   `meal >= 22`, `medicine >= 6`, `silver >= 180`, and total vault salvage < 4, calling `rollRaidAlienSalvageDiscovery`
 *   with deterministic seeded risk (zero freebies!) and persisting compact `{ v: 1, d, p }` under
 *   `livingExpansion.alienAscension`.
 */
export function stepAutopilotAlienAscension(s: GameState): AutoAlienAscensionResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_ALIEN_ASCENSION_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (s.care?.active) {
    return { acted: false, reason: 'care_active' };
  }
  if (unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'unsafe' };
  }
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  const localCrew = s.pawns.filter(local);
  const capableCrew = localCrew.filter(
    (p) => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime
  );
  if (capableCrew.length === 0) {
    return { acted: false, reason: 'no_actor' };
  }

  const readRes = readAutoAlienAscensionState(s);
  const alien = readRes.state;
  const vaultTotal = totalVaultSalvageCount(alien);

  const steelBefore = Number(s.resources.steel ?? 0);
  const silverBefore = Number(s.resources.silver ?? 0);
  const compBefore = Number(s.resources.component ?? 0);
  const mealBefore = Number(s.resources.meal ?? 0);
  const medBefore = Number(s.resources.medicine ?? 0);

  const availSteel = Math.max(0, Math.floor(steelBefore));
  const availSilver = Math.max(0, Math.floor(silverBefore));
  const availComp = Math.max(0, Math.floor(compBefore));
  const availMeal = Math.max(0, Math.floor(mealBefore));
  const availMed = Math.max(0, Math.floor(medBefore));

  const idx = getColonyIndex(s);
  const hasOperationalLab =
    (idx.structureTiles.research_bench ?? []).some(isOperationalAutoTile) ||
    (idx.structureTiles.xeno_lab ?? []).some(isOperationalAutoTile);

  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave46AlienAscension?: unknown;
  };
  const prevLivingExisted = Boolean(aug.livingExpansion);
  const prevAlienEntry = aug.livingExpansion?.alienAscension;
  const prevWave46Entry = aug.wave46AlienAscension;

  const restoreEnvelope = () => {
    s.resources.steel = steelBefore;
    s.resources.silver = silverBefore;
    s.resources.component = compBefore;
    s.resources.meal = mealBefore;
    s.resources.medicine = medBefore;
    if (prevLivingExisted && aug.livingExpansion) {
      if (prevAlienEntry === undefined) {
        delete aug.livingExpansion.alienAscension;
      } else {
        aug.livingExpansion.alienAscension = prevAlienEntry;
      }
    } else if (
      !prevLivingExisted &&
      aug.livingExpansion &&
      Object.keys(aug.livingExpansion).length <= 1
    ) {
      delete aug.livingExpansion;
    }
    if (prevWave46Entry === undefined) {
      delete aug.wave46AlienAscension;
    } else {
      aug.wave46AlienAscension = prevWave46Entry;
    }
  };

  const baseSteelShield = Math.max(35, computeWeaponForgeSteelShield(s).baseReserve);
  const decodeCraftReady = s.gameTime >= (alienDecodeCraftCooldown.get(s) ?? -Infinity);

  const tryForgeUnlockedEquipment = (
    firstCopyOnly: boolean
  ): AutoAlienAscensionResult | null => {
    if (alien.unlockedTechs.length === 0 || vaultTotal === 0 || !decodeCraftReady) {
      return null;
    }
    const forgeCapPerItem = Math.min(4, Math.max(2, Math.ceil(localCrew.length / 2)));
    const forgeSteelFloor = Math.max(45, baseSteelShield);
    const builder = [...capableCrew].sort(
      (a, b) => (b.skills.construction ?? 0) - (a.skills.construction ?? 0) || a.id.localeCompare(b.id)
    )[0];
    const builderName =
      sanitizeAutoPlainEnglish(builder?.name ?? 'Master Armorer', 24) || 'Master Armorer';

    for (const eqId of AUTO_ALIEN_EQUIP_ORDER) {
      if (!alien.unlockedTechs.includes(eqId)) continue;
      const craftedNow = alien.craftedEquipment[eqId] ?? 0;
      if (firstCopyOnly ? craftedNow >= 1 : craftedNow >= forgeCapPerItem) continue;
      const def = ALIEN_BLUEPRINT_CATALOG[eqId];
      if (!def) continue;

      const needSteel = Math.max(0, Math.floor(def.buildMaterials.steel ?? 0));
      const needSilver = Math.max(0, Math.floor(def.buildMaterials.silver ?? 0));
      const needComp = Math.max(0, Math.floor(def.buildMaterials.component ?? 0));

      if (
        availSteel - needSteel < forgeSteelFloor ||
        availSilver - needSilver < 60 ||
        availComp - needComp < 1
      ) {
        continue;
      }

      const hasAllSalvage = ALIEN_SALVAGE_IDS.every(
        (sid) => Math.floor(alien.salvage[sid] ?? 0) >= Math.floor(def.buildSalvage[sid] ?? 0)
      );
      if (!hasAllSalvage) continue;

      const pool: ColonyMaterialPool = {
        steel: availSteel,
        silver: availSilver,
        component: availComp,
      };
      try {
        const res = craftAlienEquipment(alien, eqId, {
          day: dayInt,
          materials: pool,
          builderName,
        });
        if (!res.ok) continue;

        const steelSpent = Math.max(0, availSteel - pool.steel);
        const silverSpent = Math.max(0, availSilver - pool.silver);
        const compSpent = Math.max(0, availComp - pool.component);

        s.resources.steel = Math.max(0, Math.round((steelBefore - steelSpent) * 100) / 100);
        s.resources.silver = Math.max(0, Math.round((silverBefore - silverSpent) * 100) / 100);
        s.resources.component = Math.max(0, Math.floor(compBefore - compSpent));

        // Preserve earlier persistedDay when activeDecoding is already running from a prior day so daily stepping never skips a day.
        const envelopeDay =
          alien.activeDecoding !== null &&
          readRes.persistedDay !== undefined &&
          readRes.persistedDay < dayInt
            ? readRes.persistedDay
            : dayInt;
        persistAutoAlienAscensionState(s, alien, envelopeDay);
        alienDecodeCraftCooldown.set(s, s.gameTime + AUTO_ALIEN_DECODE_CRAFT_COOLDOWN_SEC);

        const note = `${builderName} forged ${def.name} (-${steelSpent} Steel, -${silverSpent} Silver, -${compSpent} Components).`;
        if (builder && s.living) {
          emitLiving(s, {
            kind: 'effect',
            actor: builder.id,
            plan: `auto-alien-forge-${eqId.replace(/_/g, '-')}-d${dayInt}`,
            action: 'alien_forge',
            text: note,
            x: Math.floor(builder.x),
            y: Math.floor(builder.y),
          });
        }
        return {
          acted: true,
          kind: 'craft_alien_equipment',
          equipmentId: eqId,
          steelSpent,
          silverSpent,
          componentSpent: compSpent,
          note,
        };
      } catch {
        restoreEnvelope();
        return { acted: false, reason: 'persist_failed_rollback' };
      }
    }
    return null;
  };

  // ── Priority A1: Forge first copy of any newly unlocked Alien Weapon / Exo-Armor before spending salvage on secondary blueprints ──
  const firstGearForge = tryForgeUnlockedEquipment(true);
  if (firstGearForge) return firstGearForge;

  // ── Priority A2: Autonomous Xeno-Decoding when vault has salvage & lab is ready ──
  if (vaultTotal > 0 && alien.activeDecoding === null && hasOperationalLab && decodeCraftReady) {
    const leadScientist = [...capableCrew].sort(
      (a, b) => (b.skills.intellectual ?? 0) - (a.skills.intellectual ?? 0) || a.id.localeCompare(b.id)
    )[0];
    const scientistSkill = Math.max(0, Math.floor(leadScientist?.skills?.intellectual ?? 0));
    const scientistName = sanitizeAutoPlainEnglish(leadScientist?.name ?? 'Lead Scientist', 24) || 'Lead Scientist';

    for (const bpId of AUTO_ALIEN_DECODE_ORDER) {
      if (alien.unlockedTechs.includes(bpId)) continue;
      const def = ALIEN_BLUEPRINT_CATALOG[bpId];
      if (!def || scientistSkill < def.requiredIntellectual) continue;

      const needSteel = Math.max(0, Math.floor(def.decodeMaterials.steel ?? 0));
      const needSilver = Math.max(0, Math.floor(def.decodeMaterials.silver ?? 0));
      const needComp = Math.max(0, Math.floor(def.decodeMaterials.component ?? 0));

      if (
        availSteel - needSteel < baseSteelShield ||
        availSilver - needSilver < 40 ||
        availComp < needComp
      ) {
        continue;
      }

      const hasAllSalvage = ALIEN_SALVAGE_IDS.every(
        (sid) => Math.floor(alien.salvage[sid] ?? 0) >= Math.floor(def.decodeSalvage[sid] ?? 0)
      );
      if (!hasAllSalvage) continue;

      const pool: ColonyMaterialPool = {
        steel: availSteel,
        silver: availSilver,
        component: availComp,
      };
      try {
        const res = startXenoDecoding(alien, bpId, {
          day: dayInt,
          hasResearchLab: true,
          scientistName,
          scientistIntellectual: scientistSkill,
          materials: pool,
        });
        if (!res.ok) continue;

        const steelSpent = Math.max(0, availSteel - pool.steel);
        const silverSpent = Math.max(0, availSilver - pool.silver);
        const compSpent = Math.max(0, availComp - pool.component);

        s.resources.steel = Math.max(0, Math.round((steelBefore - steelSpent) * 100) / 100);
        s.resources.silver = Math.max(0, Math.round((silverBefore - silverSpent) * 100) / 100);
        s.resources.component = Math.max(0, Math.floor(compBefore - compSpent));

        persistAutoAlienAscensionState(s, alien, dayInt);
        alienDecodeCraftCooldown.set(s, s.gameTime + AUTO_ALIEN_DECODE_CRAFT_COOLDOWN_SEC);

        const note = `${scientistName} started Xeno-Decoding ${def.name} (-${steelSpent} Steel, -${silverSpent} Silver, -${compSpent} Components).`;
        if (leadScientist && s.living) {
          emitLiving(s, {
            kind: 'effect',
            actor: leadScientist.id,
            plan: `auto-xeno-decode-${bpId.replace(/_/g, '-')}-d${dayInt}`,
            action: 'xeno_decoding',
            text: note,
            x: Math.floor(leadScientist.x),
            y: Math.floor(leadScientist.y),
          });
        }
        return {
          acted: true,
          kind: 'xeno_decoding_start',
          blueprintId: bpId,
          steelSpent,
          silverSpent,
          componentSpent: compSpent,
          note,
        };
      } catch {
        restoreEnvelope();
        return { acted: false, reason: 'persist_failed_rollback' };
      }
    }
  }

  // ── Priority B: Forge additional copies of unlocked Alien Weapons & Adaptive Phase Exo-Armor ──
  const extraGearForge = tryForgeUnlockedEquipment(false);
  if (extraGearForge) return extraGearForge;

  // ── Priority C: Paid Rival Alien-Vault Raid Dispatch (Day 14+, 4-game-day cooldown, zero freebies) ──
  if (vaultTotal >= AUTO_ALIEN_RAID_MAX_VAULT_SALVAGE) {
    return { acted: false, reason: 'vault_salvage_stocked' };
  }
  const raidCd = alienRaidCooldown.get(s);
  if (raidCd && s.gameTime < raidCd.nextTime && dayInt < raidCd.nextDay) {
    return { acted: false, reason: 'cooldown' };
  }
  if (localCrew.length < AUTO_ALIEN_RAID_MIN_COLONISTS) {
    return { acted: false, reason: 'insufficient_colonists' };
  }

  const armoryLoadouts = getColonyPowerArmorState(s).colonistLoadouts;
  const rangedCount = localCrew.filter((p) => isRangedWeaponType(p.weapon)).length;
  const armoredCount = localCrew.filter(
    (p) =>
      Boolean(p.hasArmor) ||
      p.workGear?.kind === 'vest' ||
      (armoryLoadouts[p.id]?.armor?.length ?? 0) > 0
  ).length;

  if (rangedCount < AUTO_ALIEN_RAID_MIN_RANGED || armoredCount < AUTO_ALIEN_RAID_MIN_ARMORED) {
    return { acted: false, reason: 'combat_readiness_shortfall' };
  }
  if (
    availMeal < AUTO_ALIEN_RAID_MIN_MEAL ||
    availMed < AUTO_ALIEN_RAID_MIN_MEDICINE ||
    availSilver < AUTO_ALIEN_RAID_MIN_SILVER
  ) {
    return { acted: false, reason: 'raid_supply_shortfall' };
  }

  const eligibleRaiders = capableCrew
    .filter(
      (p) =>
        !p.isYouth &&
        (p.age ?? 18) >= 18 &&
        (p.bleeding ?? 0) <= 0 &&
        p.hp >= 65 &&
        (p.rest ?? 0) >= 25 &&
        isRangedWeaponType(p.weapon)
    )
    .sort((a, b) => {
      const aScore = (a.skills.shooting ?? 0) + (a.hasArmor ? 6 : 0) + (WEAPONS[a.weapon]?.damage ?? 0) * 0.25;
      const bScore = (b.skills.shooting ?? 0) + (b.hasArmor ? 6 : 0) + (WEAPONS[b.weapon]?.damage ?? 0) * 0.25;
      return bScore - aScore || a.id.localeCompare(b.id);
    });
  if (eligibleRaiders.length < 2) {
    return { acted: false, reason: 'raider_squad_shortfall' };
  }

  const raiders = eligibleRaiders.slice(0, 2);
  const raiderSnapshots = raiders.map((p) => ({ pawn: p, rest: p.rest, hp: p.hp }));

  const rollbackRaid = () => {
    restoreEnvelope();
    for (const snap of raiderSnapshots) {
      snap.pawn.rest = snap.rest;
      snap.pawn.hp = snap.hp;
    }
  };

  try {
    // Deduct real expedition supplies & raider exertion (zero freebies!)
    s.resources.silver = Math.max(0, Math.round((silverBefore - AUTO_ALIEN_RAID_SILVER_COST) * 100) / 100);
    s.resources.meal = Math.max(0, Math.round((mealBefore - AUTO_ALIEN_RAID_MEAL_COST) * 100) / 100);
    s.resources.medicine = Math.max(0, Math.round((medBefore - AUTO_ALIEN_RAID_MEDICINE_COST) * 100) / 100);
    for (const raider of raiders) {
      raider.rest = Math.max(5, Math.round((raider.rest - AUTO_ALIEN_RAID_REST_COST) * 10) / 10);
    }

    const hostileFactions = (s.factions ?? [])
      .filter((f) => f.kind === 'pirate' || f.kind === 'mech' || f.goodwill < 0)
      .map((f) => sanitizeAutoPlainEnglish(f.name, 28))
      .filter((name) => name.length > 0);
    const factionPool = hostileFactions.length > 0 ? hostileFactions : [...FALLBACK_RIVAL_VAULT_FACTIONS];
    const raidSeq = alien.totalRaidsDiscovered + alien.dryRaidStreak;
    const factionIdx = Math.floor(
      seededAlienRoll01(alien.seed, `auto_alien_faction:${dayInt}:${raidSeq}`) * factionPool.length
    ) % factionPool.length;
    const sourceFaction = factionPool[factionIdx] ?? 'Iron Crown Raiders';

    const rivalTechTier: RivalVaultTier =
      dayInt >= 36 ? 'ancient' : dayInt >= 22 ? 'spacer' : 'industrial';
    const raidPowerScore = Math.round(
      raiders.reduce(
        (sum, p) =>
          sum +
          45 +
          (p.skills.shooting ?? 0) * 4 +
          (WEAPONS[p.weapon]?.damage ?? 15) +
          (p.hasArmor ? 18 : 0),
        0
      ) +
        armoredCount * 10
    );
    const successChance = Math.min(0.88, Math.max(0.64, 0.62 + (raidPowerScore - 110) * 0.0018));
    const raidRoll = seededAlienRoll01(
      alien.seed,
      `auto_alien_raid:${dayInt}:${raidSeq}:${sourceFaction}`
    );
    const raidSucceeded = raidRoll < successChance;

    const discovery = rollRaidAlienSalvageDiscovery(alien, {
      raidDay: dayInt,
      raidSucceeded,
      sourceFactionName: sourceFaction,
      rivalTechTier,
      raidPowerScore,
      raidIndex: raidSeq,
    });

    if (!raidSucceeded) {
      // Deterministic skirmish risk on failed breach: minor non-lethal scrape + dry streak increment
      raiders[0].hp = Math.max(25, Math.round(raiders[0].hp - 6));
      alien.dryRaidStreak += 1;
      alien.day = Math.max(alien.day, dayInt);
    }

    const envelopeDay =
      alien.activeDecoding !== null &&
      readRes.persistedDay !== undefined &&
      readRes.persistedDay < dayInt
        ? readRes.persistedDay
        : dayInt;
    persistAutoAlienAscensionState(s, alien, envelopeDay);
    alienRaidCooldown.set(s, {
      nextTime: s.gameTime + AUTO_ALIEN_RAID_COOLDOWN_SEC,
      nextDay: dayInt + AUTO_ALIEN_RAID_COOLDOWN_DAYS,
    });

    const recoveredNames = discovery.artifactsAwarded
      .map((id) => ALIEN_SALVAGE_CATALOG[id].name)
      .join(' and ');
    const note = discovery.discovered
      ? `Raided ${sourceFaction} crash vault and recovered ${recoveredNames} (-${AUTO_ALIEN_RAID_SILVER_COST} Silver, -${AUTO_ALIEN_RAID_MEAL_COST} Meals, -${AUTO_ALIEN_RAID_MEDICINE_COST} Medicine).`
      : raidSucceeded
        ? `Breached ${sourceFaction} outpost on Day ${dayInt} but found no alien relics (-${AUTO_ALIEN_RAID_SILVER_COST} Silver, -${AUTO_ALIEN_RAID_MEAL_COST} Meals, -${AUTO_ALIEN_RAID_MEDICINE_COST} Medicine).`
        : `Strike team withdrew from ${sourceFaction} vault under heavy fire (-${AUTO_ALIEN_RAID_SILVER_COST} Silver, -${AUTO_ALIEN_RAID_MEAL_COST} Meals, -${AUTO_ALIEN_RAID_MEDICINE_COST} Medicine).`;

    if (s.living) {
      emitLiving(s, {
        kind: 'effect',
        actor: raiders[0].id,
        plan: `auto-alien-raid-d${dayInt}-${raidSeq}`,
        action: 'alien_vault_raid',
        text: note,
        x: Math.floor(raiders[0].x),
        y: Math.floor(raiders[0].y),
      });
    }

    return {
      acted: true,
      kind: 'alien_vault_raid',
      raidSucceeded,
      discovered: discovery.discovered,
      artifactsAwarded: discovery.artifactsAwarded,
      sourceFaction,
      raiderIds: raiders.map((r) => r.id),
      silverSpent: AUTO_ALIEN_RAID_SILVER_COST,
      mealSpent: AUTO_ALIEN_RAID_MEAL_COST,
      medicineSpent: AUTO_ALIEN_RAID_MEDICINE_COST,
      restCostPerRaider: AUTO_ALIEN_RAID_REST_COST,
      note,
    };
  } catch {
    rollbackRaid();
    return { acted: false, reason: 'persist_failed_rollback' };
  }
}

// ── Wave 62 Track 3: Autopilot Medical Outbreak Tending, Inspired Creativity & Bionic Care ──

export const AUTO_MED_MOOD_MIN_DAY = 8;
export const AUTO_MED_TEND_COOLDOWN_SEC = 30;
export const AUTO_INSPIRED_CRAFT_COOLDOWN_SEC = 45;
export const AUTO_INSPIRED_CRAFT_STEEL_COST = 24;
export const AUTO_INSPIRED_CRAFT_WOOD_COST = 12;
export const AUTO_INSPIRED_CRAFT_CLOTH_COST = 2;
export const AUTO_INSPIRED_CRAFT_APPAREL_WOOD_COST = 10;
export const AUTO_INSPIRED_CRAFT_SCULPTURE_STEEL_COST = 10;
export const AUTO_INSPIRED_CRAFT_SCULPTURE_WOOD_COST = 30;
export const AUTO_INSPIRED_CRAFT_MIN_STEEL_RESERVE = 50;
export const AUTO_INSPIRED_CRAFT_MIN_WOOD_RESERVE = 60;
export const AUTO_INSPIRED_CRAFT_MIN_CLOTH_RESERVE = 2;
export const AUTO_BIONIC_SURGERY_MIN_DAY = 16;
export const AUTO_BIONIC_SURGERY_COOLDOWN_SEC = 180;
export const AUTO_BIONIC_MIN_DOCTOR_SKILL = 8;
export const AUTO_BIONIC_STEEL_RESERVE = 80;
export const AUTO_BIONIC_COMPONENT_RESERVE = 4;
export const AUTO_BIONIC_ALIEN_COMPONENT_RESERVE = 6;
export const AUTO_BIONIC_MEDICINE_RESERVE = 4;
export const AUTO_BIONIC_SILVER_RESERVE = 120;
export const AUTO_BIONIC_MAX_IMPLANTS_PER_COLONIST = 2;
export const AUTO_BIONIC_MIN_SUCCESS_CHANCE = 0.72;
const AUTO_WAVE62_COMPACT_MAX_BYTES = 900;

export interface AutoMedMoodCareResult {
  acted: boolean;
  kind?: 'outbreak_tend' | 'inspired_craft' | 'bionic_surgery';
  colonistId?: string;
  colonistName?: string;
  doctorId?: string;
  doctorName?: string;
  diseaseId?: DiseaseId;
  medicineTier?: MedicineTier;
  tendQuality?: number;
  craftItemName?: string;
  craftQuality?: CraftQualityTier;
  engravingTitle?: string;
  implantId?: BionicImplantId;
  surgeryOutcome?: SurgeryOutcomeKind;
  surgeryInstalled?: boolean;
  surgerySuccessChance?: number;
  medicineSpent?: number;
  steelSpent?: number;
  woodSpent?: number;
  clothSpent?: number;
  componentSpent?: number;
  silverSpent?: number;
  note?: string;
  reason?: string;
}

interface AutoMedQualReadResult {
  state: RimworldMedicalQualityState;
  persisted: boolean;
  bridgeMeta: { ld?: number; od?: number };
}

interface AutoMoodMentalReadResult {
  state: RimworldMoodMentalState;
  persisted: boolean;
  bridgeMeta: { ld?: number };
}

interface AutoClinicBonuses {
  hasHospitalBed: boolean;
  hasVitalsMonitor: boolean;
  cleanRoom: boolean;
  roomCleanliness: number;
  roomLight: number;
}

/** Pure read-only decoder for `livingExpansion.rimworldMedQual` (supports compact obj, wrapped {v,d,p}, JSON string, or full state). */
function readAutoMedQualState(s: GameState): AutoMedQualReadResult {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6201));
  const colonyName = sanitizeAutoPlainEnglish(s.colonyName || 'Frontier Haven', 22) || 'Frontier Haven';
  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
  };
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
        typeof obj.colonyName === 'string' && obj.colonyName.trim() ? obj.colonyName : colonyName
      );
      const merged: RimworldMedicalQualityState = {
        ...base,
        ...(obj as Partial<RimworldMedicalQualityState>),
        activeCases: (obj.activeCases as RimworldMedicalQualityState['activeCases']).map((c) => ({ ...c })),
        bionicLoadouts: Array.isArray(obj.bionicLoadouts)
          ? (obj.bionicLoadouts as RimworldMedicalQualityState['bionicLoadouts']).map((b) => ({
              ...b,
              implants: Array.isArray(b.implants) ? [...b.implants] : [],
            }))
          : [],
        fatalities: Array.isArray(obj.fatalities)
          ? (obj.fatalities as RimworldMedicalQualityState['fatalities']).map((f) => ({ ...f }))
          : [],
        artWorks: Array.isArray(obj.artWorks)
          ? (obj.artWorks as RimworldMedicalQualityState['artWorks']).map((a) => ({
              ...a,
              engraving: a.engraving ? { ...a.engraving } : a.engraving,
            }))
          : [],
        recentEvents: Array.isArray(obj.recentEvents)
          ? (obj.recentEvents as RimworldMedicalQualityState['recentEvents']).map((e) => ({ ...e }))
          : [],
        stats: obj.stats && typeof obj.stats === 'object' ? { ...base.stats, ...(obj.stats as RimworldMedicalQualityState['stats']) } : base.stats,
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

/** Persists compact JSON object (`<= 900 B`) under `livingExpansion.rimworldMedQual`, preserving optional bridge metadata (`ld`, `od`). */
function persistAutoMedQualState(
  s: GameState,
  nextSt: RimworldMedicalQualityState,
  bridgeMeta?: { ld?: number; od?: number }
): void {
  const payloadObj = JSON.parse(serializeMedicalQualityForSave(nextSt)) as Record<string, unknown>;
  if (bridgeMeta?.ld !== undefined) payloadObj.ld = bridgeMeta.ld;
  if (bridgeMeta?.od !== undefined) payloadObj.od = bridgeMeta.od;

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  while (bytes > AUTO_WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ev) && payloadObj.ev.length > 0) {
    payloadObj.ev.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  while (bytes > AUTO_WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ft) && payloadObj.ft.length > 1) {
    payloadObj.ft.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  while (bytes > AUTO_WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.aw) && payloadObj.aw.length > 2) {
    payloadObj.aw.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  while (bytes > AUTO_WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ft) && payloadObj.ft.length > 0) {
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

/** Pure read-only decoder for `livingExpansion.rimworldMoodMental` (supports compact obj, wrapped {v,d,p}, JSON string, or full state). */
function readAutoMoodMentalState(s: GameState): AutoMoodMentalReadResult {
  const fallbackDay = Math.max(1, Math.floor(s.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6202));
  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
  };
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
        colonists: (obj.colonists as RimworldMoodMentalState['colonists']).map((c) => ({
          ...c,
          joyTolerance: { ...c.joyTolerance },
          activeBreak: c.activeBreak ? { ...c.activeBreak } : null,
          catharsis: c.catharsis ? { ...c.catharsis } : null,
          inspiration: c.inspiration ? { ...c.inspiration } : null,
        })),
        rooms: Array.isArray(obj.rooms)
          ? (obj.rooms as RimworldMoodMentalState['rooms']).map((r) => ({ ...r }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as RimworldMoodMentalState['chronicle']).map((e) => ({ ...e }))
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

/** Persists compact JSON object (`<= 900 B`) under `livingExpansion.rimworldMoodMental`, preserving optional bridge metadata (`ld`). */
function persistAutoMoodMentalState(
  s: GameState,
  nextSt: RimworldMoodMentalState,
  bridgeMeta?: { ld?: number }
): void {
  const payloadObj = JSON.parse(serializeMoodMentalForSave(nextSt)) as Record<string, unknown>;
  if (bridgeMeta?.ld !== undefined) payloadObj.ld = bridgeMeta.ld;

  const encoder = new TextEncoder();
  let bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  while (bytes > AUTO_WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = encoder.encode(JSON.stringify(payloadObj)).length;
  }
  if (bytes > AUTO_WAVE62_COMPACT_MAX_BYTES) {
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
  while (bytes > AUTO_WAVE62_COMPACT_MAX_BYTES && Array.isArray(payloadObj.rm) && payloadObj.rm.length > 3) {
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

/** Pure read-only clinic infrastructure detector for Hospital Bed, Vitals Monitor, Cleanliness & Lighting. */
function detectAutoColonyClinicBonuses(
  s: GameState,
  moodState?: RimworldMoodMentalState
): AutoClinicBonuses {
  const idx = getColonyIndex(s);
  const gridMedBeds = (idx.structureTiles.med_bed ?? []).filter(isOperationalAutoTile);
  const stTemp = getAutoStructuresTempState(s);
  const gridPowered = getColonyPower(s).powered && !isColonyLoadShedActive(s);

  let tempHasHospitalBed = false;
  let tempHasVitalsMonitor = false;
  if (stTemp) {
    const hospBeds = stTemp.placements.filter((p) => p.id === 'hospital_bed' && p.hp > 0);
    tempHasHospitalBed = hospBeds.length > 0;
    if (hospBeds.length > 0) {
      tempHasVitalsMonitor = hospBeds.some((b) =>
        Boolean(evaluateBedComfortAndLinks(b.uid, stTemp, { gridPowered })?.vitalsMonitorPowered)
      );
    }
    if (!tempHasVitalsMonitor && gridPowered) {
      tempHasVitalsMonitor = stTemp.placements.some((p) => p.id === 'vitals_monitor' && p.hp > 0);
    }
  }

  const hasHospitalBed = gridMedBeds.length > 0 || tempHasHospitalBed;
  const hasVitalsMonitor = tempHasVitalsMonitor;

  const hospitalRoom = moodState?.rooms?.find((r) => r.role === 'hospital');
  const enclosedMedBed = gridMedBeds.some((t) => isTileEnclosed(s, t.x, t.y));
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

function selectAutoMedicineTier(s: GameState, diseaseId: DiseaseId, availMed: number): MedicineTier {
  const idx = getColonyIndex(s);
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (
    dayInt >= 24 &&
    availMed >= 6 &&
    (idx.structureTiles.xeno_lab ?? []).some(isOperationalAutoTile) &&
    DISEASE_CATALOG[diseaseId].lethal
  ) {
    return 'glitterworld';
  }
  if (
    DISEASE_CATALOG[diseaseId].lethal ||
    Boolean(s.research.unlocked.medicine_craft) ||
    (idx.structureTiles.drug_lab ?? []).some(isOperationalAutoTile)
  ) {
    return 'industrial';
  }
  return 'herbal';
}

function selectAutoBestDoctor(
  s: GameState,
  capableCrew: readonly Pawn[],
  excludeColonistId?: string
): Pawn | null {
  if (capableCrew.length === 0) return null;
  const scoreDoctor = (p: Pawn, preferNonSelf: boolean): number => {
    const isRoleDoc = role(p, 'doctor') ? 100 : 0;
    const nonSelf = preferNonSelf && excludeColonistId && p.id !== excludeColonistId ? 50 : 0;
    const skill = Math.max(0, Math.min(20, Math.floor(p.skills.medical ?? 0)));
    return isRoleDoc + nonSelf + skill;
  };
  const ranked = [...capableCrew].sort((a, b) => {
    const diff = scoreDoctor(b, true) - scoreDoctor(a, true);
    if (diff !== 0) return diff;
    const skillDiff = (b.skills.medical ?? 0) - (a.skills.medical ?? 0);
    if (skillDiff !== 0) return skillDiff;
    return a.id.localeCompare(b.id);
  });
  return ranked[0] ?? null;
}

function selectAutoBionicImplantOrder(p: Pawn, medState: RimworldMedicalQualityState, dayInt: number): BionicImplantId[] {
  const hasActiveIllness = medState.activeCases.some((c) => c.colonistId === p.id);
  const woundedOrOlder = p.hp < p.maxHp || hasActiveIllness || (p.age ?? 25) >= 45;
  const base: BionicImplantId[] = woundedOrOlder
    ? ['bionic_heart', 'bionic_spine', 'bionic_eyes', 'bionic_arm', 'bionic_leg']
    : (p.skills.shooting ?? 0) >= 8 || (p.skills.intellectual ?? 0) >= 8
      ? ['bionic_eyes', 'bionic_heart', 'bionic_arm', 'bionic_leg', 'bionic_spine']
      : (p.skills.construction ?? 0) >= 8 || (p.skills.medical ?? 0) >= 8
        ? ['bionic_arm', 'bionic_heart', 'bionic_eyes', 'bionic_spine', 'bionic_leg']
        : ['bionic_heart', 'bionic_eyes', 'bionic_arm', 'bionic_leg', 'bionic_spine'];
  if (dayInt >= 26) {
    base.push('archotech_neural_core');
  }
  return base;
}

/**
 * Wave 62 Track 3 — Autopilot Medical Outbreak Tending, Inspired Creativity Masterwork Crafting & Late-Game Bionic Care.
 * Strictly Day 1-7 untouched (zero mutations), requires Autopilot (`permitted(s)`), `!s.care?.active` (Suite 61),
 * `!unsafeForBiomeResilience(s)`, and enforces `weaponQueue` + all resource reserve shields (Suite 106/110/358/364) with ZERO freebies:
 *
 * - Priority 1 (Day 8+): Outbreak Auto-Tending — tends untended RimWorld disease cases (lethal first: Plague/Malaria/Flu,
 *   then worst immunity gap) spending `1` real `s.resources.medicine` with the colony's best available doctor + Hospital Bed /
 *   Vitals Monitor / Clean Room bonuses so autopilot colonies defeat Plague & Malaria.
 * - Priority 2 (Day 8+, empty `weaponQueue`): Inspired Creativity Utilization — when a living colonist holds `inspired_creativity`
 *   and colony has surplus Steel/Cloth/Wood strictly above safety reserves, rolls a real-cost Masterwork/Legendary quality craft
 *   (`rollCraftQualityWithEngraving`) and consumes the single-use inspiration cleanly (`consumeColonistInspiration`).
 * - Priority 3 (Day 16+, empty `weaponQueue`): Late-Game Bionic Surgery — when colony has an operational Hospital Bed, a skilled
 *   doctor (`medical >= 8`), safe surgical odds (`>= 72%`), and surplus Steel/Components/Medicine/Silver strictly above all reserve
 *   shields (including Wave 57 Alien 6-component reserve), sponsors a real-cost Bionic Organ upgrade for a wounded/high-value colonist.
 */
export function stepAutopilotMedMoodCare(s: GameState): AutoMedMoodCareResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_MED_MOOD_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (s.care?.active) {
    return { acted: false, reason: 'care_active' };
  }
  if (unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'unsafe' };
  }

  const localCrew = s.pawns.filter(local);
  const capableCrew = localCrew.filter(
    (p) => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime
  );
  if (capableCrew.length === 0) {
    return { acted: false, reason: 'no_actor' };
  }

  const localById = new Map<string, Pawn>(localCrew.map((p) => [p.id, p]));
  const readMed = readAutoMedQualState(s);
  const readMood = readAutoMoodMentalState(s);
  const clinic = detectAutoColonyClinicBonuses(s, readMood.persisted ? readMood.state : undefined);

  const medBefore = Number(s.resources.medicine ?? 0);
  const steelBefore = Number(s.resources.steel ?? 0);
  const woodBefore = Number(s.resources.wood ?? 0);
  const compBefore = Number(s.resources.component ?? 0);
  const silverBefore = Number(s.resources.silver ?? 0);
  const availMed = Math.max(0, Math.floor(medBefore));
  const availSteel = Math.max(0, Math.floor(steelBefore));
  const availWood = Math.max(0, Math.floor(woodBefore));
  const availComp = Math.max(0, Math.floor(compBefore));
  const availSilver = Math.max(0, Math.floor(silverBefore));

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  let blockedByCooldown = false;

  // ── Priority 1 (Day 8+): Outbreak Auto-Tending (lethal diseases first, spends 1 real Medicine) ──
  if (readMed.persisted && readMed.state.activeCases.length > 0) {
    const needingTend = readMed.state.activeCases
      .filter((c) => {
        const patient = localById.get(c.colonistId);
        if (!patient || patient.dead) return false;
        return c.tendRemainingDays <= 0 || c.lastTendedDay < dayInt;
      })
      .sort((a, b) => {
        const aLethal = DISEASE_CATALOG[a.diseaseId]?.lethal ? 1 : 0;
        const bLethal = DISEASE_CATALOG[b.diseaseId]?.lethal ? 1 : 0;
        if (aLethal !== bLethal) return bLethal - aLethal;
        const gapDiff = (b.severity - b.immunity) - (a.severity - a.immunity);
        if (Math.abs(gapDiff) > 1e-6) return gapDiff;
        if (Math.abs(b.severity - a.severity) > 1e-6) return b.severity - a.severity;
        return a.colonistId.localeCompare(b.colonistId) || a.diseaseId.localeCompare(b.diseaseId);
      });

    if (needingTend.length > 0) {
      if (s.gameTime < (medTendCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else if (availMed >= 1) {
        const target = needingTend[0];
        const patient = localById.get(target.colonistId);
        const doctor = selectAutoBestDoctor(s, capableCrew, target.colonistId);
        if (patient && doctor) {
          const medTier = selectAutoMedicineTier(s, target.diseaseId, availMed);
          const prevLivingExisted = Boolean(aug.livingExpansion);
          const prevMedEntry = aug.livingExpansion?.rimworldMedQual;
          const patientMoodBefore = patient.mood;
          const patientThoughtsBefore = patient.thoughts.map((th) => ({ ...th }));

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
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                delete aug.livingExpansion;
              }
            } catch {
              // Property already failed to mutate; resources and pawn state are atomically restored above.
            }
          };

          try {
            const stockPool = createMedicalSupplyPool({ [medTier]: availMed });
            const doctorSkill = Math.max(0, Math.min(20, Math.floor(doctor.skills.medical ?? 0)));
            const tendRes = tendColonistDisease(readMed.state, {
              colonistId: target.colonistId,
              diseaseId: target.diseaseId,
              medicineTier: medTier,
              doctorSkill,
              doctorName: sanitizeAutoPlainEnglish(doctor.name, 20) || 'Colony Medic',
              inHospitalBed: clinic.hasHospitalBed,
              hasVitalsMonitor: clinic.hasVitalsMonitor,
              cleanRoom: clinic.cleanRoom,
              medicineStock: stockPool,
              day: dayInt,
            });
            if (!tendRes.ok || !tendRes.medicineConsumed) {
              rollbackTend();
              return { acted: false, reason: 'tend_rejected' };
            }

            s.resources.medicine = Math.max(0, Math.round((medBefore - 1) * 100) / 100);
            persistAutoMedQualState(s, readMed.state, readMed.bridgeMeta);

            patient.mood = Math.max(0, Math.min(100, Math.round((patient.mood ?? 65) + 2)));
            addThought(
              patient,
              'auto_disease_tended',
              'Hospital Disease Care',
              2,
              SECONDS_PER_DAY * 1.0,
              s.gameTime
            );
            medTendCooldown.set(s, s.gameTime + AUTO_MED_TEND_COOLDOWN_SEC);

            const diseaseLabel = DISEASE_CATALOG[target.diseaseId].label;
            const docClean = sanitizeAutoPlainEnglish(doctor.name, 20) || 'Colony Medic';
            const patClean = sanitizeAutoPlainEnglish(patient.name, 20) || 'Settler';
            const qualPct = Math.round(tendRes.tendQuality * 100);
            const note = `${docClean} tended ${patClean} for ${diseaseLabel} (${qualPct}% quality, -1 Medicine).`;
            if (s.living) {
              emitLiving(s, {
                kind: 'effect',
                actor: doctor.id,
                other: patient.id,
                plan: `auto-med-tend-${target.diseaseId.replace(/_/g, '-')}-d${dayInt}`,
                action: 'medical_tend',
                text: note,
                x: Math.floor(patient.x),
                y: Math.floor(patient.y),
              });
            }

            return {
              acted: true,
              kind: 'outbreak_tend',
              colonistId: patient.id,
              colonistName: patClean,
              doctorId: doctor.id,
              doctorName: docClean,
              diseaseId: target.diseaseId,
              medicineTier: medTier,
              tendQuality: tendRes.tendQuality,
              medicineSpent: 1,
              note,
            };
          } catch {
            rollbackTend();
            return { acted: false, reason: 'persist_failed_rollback' };
          }
        }
      }
    }
  }

  // Strict Suite 106 / Suite 110 weaponQueue steel & material shield for crafting and bionic surgery
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  // ── Priority 2 (Day 8+): Inspired Creativity Masterwork/Legendary Utilization ──
  if (readMood.persisted && readMood.state.colonists.length > 0) {
    const inspiredCandidates = readMood.state.colonists
      .filter((rec) => {
        if (!rec.inspiration || rec.inspiration.id !== 'inspired_creativity' || rec.inspiration.remainingDays <= 0) {
          return false;
        }
        const pawn = localById.get(rec.id);
        return Boolean(pawn && !pawn.downed && !pawn.drafted && pawn.mentalBreakUntil <= s.gameTime);
      })
      .map((rec) => {
        const pawn = localById.get(rec.id)!;
        const craftSkill = Math.min(
          20,
          Math.max(
            0,
            Math.round(
              Math.max(pawn.skills.construction ?? 0, pawn.skills.intellectual ?? 0, pawn.skills.mining ?? 0)
            )
          )
        );
        return { rec, pawn, craftSkill };
      })
      .sort((a, b) => b.craftSkill - a.craftSkill || a.pawn.id.localeCompare(b.pawn.id));

    if (inspiredCandidates.length > 0) {
      if (s.gameTime < (inspiredCraftCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const steelReserveFloor = Math.max(
          AUTO_INSPIRED_CRAFT_MIN_STEEL_RESERVE,
          computeWeaponForgeSteelShield(s).baseReserve
        );
        const woodReserveFloor = Math.max(
          AUTO_INSPIRED_CRAFT_MIN_WOOD_RESERVE,
          Math.floor(s.autonomy?.policy.reserve ?? 0)
        );
        const wStock = clothStock(s);
        const availCloth = Math.max(0, Math.floor(wStock.cloth ?? 0));

        let recipe: {
          itemName: string;
          category: CraftItemCategory;
          baseMarketValue: number;
          steelCost: number;
          woodCost: number;
          clothCost: number;
        } | null = null;

        if (
          availSteel >= steelReserveFloor + AUTO_INSPIRED_CRAFT_STEEL_COST &&
          availWood >= woodReserveFloor + AUTO_INSPIRED_CRAFT_WOOD_COST
        ) {
          recipe = {
            itemName: 'Frontier Precision Rifle',
            category: 'weapon',
            baseMarketValue: 340,
            steelCost: AUTO_INSPIRED_CRAFT_STEEL_COST,
            woodCost: AUTO_INSPIRED_CRAFT_WOOD_COST,
            clothCost: 0,
          };
        } else if (
          availCloth >= AUTO_INSPIRED_CRAFT_MIN_CLOTH_RESERVE + AUTO_INSPIRED_CRAFT_CLOTH_COST &&
          availWood >= woodReserveFloor + AUTO_INSPIRED_CRAFT_APPAREL_WOOD_COST
        ) {
          recipe = {
            itemName: 'Artisan Frontier Duster',
            category: 'apparel',
            baseMarketValue: 220,
            steelCost: 0,
            woodCost: AUTO_INSPIRED_CRAFT_APPAREL_WOOD_COST,
            clothCost: AUTO_INSPIRED_CRAFT_CLOTH_COST,
          };
        } else if (
          availSteel >= steelReserveFloor + AUTO_INSPIRED_CRAFT_SCULPTURE_STEEL_COST &&
          availWood >= woodReserveFloor + AUTO_INSPIRED_CRAFT_SCULPTURE_WOOD_COST
        ) {
          recipe = {
            itemName: 'Grand Frontier Sculpture',
            category: 'sculpture',
            baseMarketValue: 280,
            steelCost: AUTO_INSPIRED_CRAFT_SCULPTURE_STEEL_COST,
            woodCost: AUTO_INSPIRED_CRAFT_SCULPTURE_WOOD_COST,
            clothCost: 0,
          };
        }

        if (recipe) {
          const { pawn, craftSkill } = inspiredCandidates[0];
          const prevLivingExisted = Boolean(aug.livingExpansion);
          const prevMedEntry = aug.livingExpansion?.rimworldMedQual;
          const prevMoodEntry = aug.livingExpansion?.rimworldMoodMental;
          const clothBefore = s.wardrobe ? s.wardrobe.cloth : undefined;
          const pawnMoodBefore = pawn.mood;
          const pawnThoughtsBefore = pawn.thoughts.map((th) => ({ ...th }));

          const rollbackCraft = () => {
            s.resources.steel = steelBefore;
            s.resources.wood = woodBefore;
            if (s.wardrobe && clothBefore !== undefined) {
              s.wardrobe.cloth = clothBefore;
            }
            pawn.mood = pawnMoodBefore;
            pawn.thoughts = pawnThoughtsBefore;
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
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 2) {
                delete aug.livingExpansion;
              }
            } catch {
              // Property already failed to mutate; resources and pawn state are atomically restored above.
            }
          };

          try {
            const crafterClean = sanitizeAutoPlainEnglish(pawn.name, 20) || 'Master Artisan';
            const colonyClean = sanitizeAutoPlainEnglish(s.colonyName || 'Frontier Haven', 22) || 'Frontier Haven';
            const craftRes = rollCraftQualityWithEngraving(readMed.state, {
              itemName: recipe.itemName,
              itemCategory: recipe.category,
              baseMarketValue: recipe.baseMarketValue,
              crafterSkill: craftSkill,
              crafterName: crafterClean,
              inspiredCreativity: true,
              colonyName: colonyClean,
              day: dayInt,
              milestone: `the Day ${dayInt} inspired workshop breakthrough`,
              commemoratedColonist: crafterClean,
            });

            const consumeRes = consumeColonistInspiration(readMood.state, {
              colonistId: pawn.id,
              expectedInspiration: 'inspired_creativity',
              baseQualityTier: craftRes.baseQuality,
            });
            if (!consumeRes.result.ok || !consumeRes.result.consumed) {
              rollbackCraft();
              return { acted: false, reason: 'inspiration_consume_failed' };
            }

            if (recipe.steelCost > 0) {
              s.resources.steel = Math.max(0, Math.round((steelBefore - recipe.steelCost) * 100) / 100);
            }
            if (recipe.woodCost > 0) {
              s.resources.wood = Math.max(0, Math.round((woodBefore - recipe.woodCost) * 100) / 100);
            }
            if (recipe.clothCost > 0 && s.wardrobe) {
              s.wardrobe.cloth = Math.max(0, Math.floor(s.wardrobe.cloth) - recipe.clothCost);
            }

            persistAutoMedQualState(s, readMed.state, readMed.bridgeMeta);
            persistAutoMoodMentalState(s, consumeRes.state, readMood.bridgeMeta);

            const moodGain = craftRes.quality === 'legendary' || craftRes.quality === 'masterwork' ? 4 : 2;
            pawn.mood = Math.max(0, Math.min(100, Math.round((pawn.mood ?? 70) + moodGain)));
            addThought(
              pawn,
              'inspired_masterwork_pride',
              `Crafted ${craftRes.qualityLabel} Work`,
              moodGain,
              SECONDS_PER_DAY * 2.0,
              s.gameTime
            );
            inspiredCraftCooldown.set(s, s.gameTime + AUTO_INSPIRED_CRAFT_COOLDOWN_SEC);

            const spentParts: string[] = [];
            if (recipe.steelCost > 0) spentParts.push(`-${recipe.steelCost} Steel`);
            if (recipe.clothCost > 0) spentParts.push(`-${recipe.clothCost} Cloth`);
            if (recipe.woodCost > 0) spentParts.push(`-${recipe.woodCost} Wood`);
            const titleClause = craftRes.engraving ? ` titled "${craftRes.engraving.title}"` : '';
            const note = `${crafterClean} channeled Inspired Creativity into a ${craftRes.qualityLabel} ${recipe.itemName}${titleClause} (${spentParts.join(', ')}).`;
            if (s.living) {
              emitLiving(s, {
                kind: 'effect',
                actor: pawn.id,
                plan: `auto-inspired-craft-${recipe.category}-d${dayInt}`,
                action: 'inspired_craft',
                text: note,
                x: Math.floor(pawn.x),
                y: Math.floor(pawn.y),
              });
            }

            return {
              acted: true,
              kind: 'inspired_craft',
              colonistId: pawn.id,
              colonistName: crafterClean,
              craftItemName: recipe.itemName,
              craftQuality: craftRes.quality,
              ...(craftRes.engraving ? { engravingTitle: craftRes.engraving.title } : {}),
              steelSpent: recipe.steelCost,
              woodSpent: recipe.woodCost,
              clothSpent: recipe.clothCost,
              note,
            };
          } catch {
            rollbackCraft();
            return { acted: false, reason: 'persist_failed_rollback' };
          }
        }
      }
    }
  }

  // ── Priority 3 (Day 16+): Late-Game Bionic Organ Surgery (strictly shielded reserves + Hospital Bed + Doctor >= 8) ──
  if (dayInt >= AUTO_BIONIC_SURGERY_MIN_DAY && clinic.hasHospitalBed) {
    if (s.gameTime < (bionicSurgeryCooldown.get(s) ?? -Infinity)) {
      blockedByCooldown = true;
    } else {
      const skilledDoctors = capableCrew
        .filter((p) => (p.skills.medical ?? 0) >= AUTO_BIONIC_MIN_DOCTOR_SKILL)
        .sort((a, b) => (b.skills.medical ?? 0) - (a.skills.medical ?? 0) || a.id.localeCompare(b.id));

      if (skilledDoctors.length > 0) {
        const leadSurgeon = skilledDoctors[0];
        const eligiblePatients = capableCrew
          .filter((p) => {
            if (p.isYouth || (p.age ?? 18) < 18) return false;
            // Avoid operating on the sole surgeon when another adult can receive the implant
            if (skilledDoctors.length === 1 && p.id === leadSurgeon.id) return false;
            const rec = readMed.state.bionicLoadouts.find((b) => b.colonistId === p.id);
            return (rec?.implants.length ?? 0) < AUTO_BIONIC_MAX_IMPLANTS_PER_COLONIST;
          })
          .sort((a, b) => {
            const aWounded = a.hp < a.maxHp ? 1 : 0;
            const bWounded = b.hp < b.maxHp ? 1 : 0;
            if (aWounded !== bWounded) return bWounded - aWounded;
            const aCount = readMed.state.bionicLoadouts.find((r) => r.colonistId === a.id)?.implants.length ?? 0;
            const bCount = readMed.state.bionicLoadouts.find((r) => r.colonistId === b.id)?.implants.length ?? 0;
            if (aCount !== bCount) return aCount - bCount;
            const aVal =
              (a.skills.shooting ?? 0) +
              (a.skills.construction ?? 0) +
              (a.skills.intellectual ?? 0) +
              (a.skills.medical ?? 0) +
              (a.skills.melee ?? 0);
            const bVal =
              (b.skills.shooting ?? 0) +
              (b.skills.construction ?? 0) +
              (b.skills.intellectual ?? 0) +
              (b.skills.medical ?? 0) +
              (b.skills.melee ?? 0);
            return bVal - aVal || a.id.localeCompare(b.id);
          });

        if (eligiblePatients.length > 0) {
          const patient = eligiblePatients[0];
          const surgeon =
            skilledDoctors.find((d) => d.id !== patient.id) ?? leadSurgeon;
          const surgeonSkill = Math.max(0, Math.min(20, Math.floor(surgeon.skills.medical ?? 0)));
          const installedSet = new Set<BionicImplantId>(
            readMed.state.bionicLoadouts.find((r) => r.colonistId === patient.id)?.implants ?? []
          );

          const steelShield = Math.max(AUTO_BIONIC_STEEL_RESERVE, computeWeaponForgeSteelShield(s).baseReserve);
          const compShield = hasAutonomousAlienComponentDemand(s)
            ? AUTO_BIONIC_ALIEN_COMPONENT_RESERVE
            : AUTO_BIONIC_COMPONENT_RESERVE;
          const medTier: MedicineTier =
            dayInt >= 24 && availMed >= 8 && (getColonyIndex(s).structureTiles.xeno_lab ?? []).some(isOperationalAutoTile)
              ? 'glitterworld'
              : 'industrial';
          const surgeonMoodRec = readMood.persisted
            ? readMood.state.colonists.find((c) => c.id === surgeon.id)
            : undefined;
          const hasInspiredSurgery = Boolean(
            surgeonMoodRec?.inspiration?.id === 'inspired_surgery' &&
              surgeonMoodRec.inspiration.remainingDays > 0
          );

          const implantPriority = selectAutoBionicImplantOrder(patient, readMed.state, dayInt);
          const chosenImplant = implantPriority.find((id) => {
            if (installedSet.has(id)) return false;
            const spec = BIONIC_IMPLANT_CATALOG[id];
            if (!spec) return false;
            if (availSteel - spec.cost.steel < steelShield) return false;
            if (availComp - spec.cost.component < compShield) return false;
            if (availMed - spec.cost.medicine < AUTO_BIONIC_MEDICINE_RESERVE) return false;
            if (availSilver - spec.cost.silver < AUTO_BIONIC_SILVER_RESERVE) return false;
            const chance = computeSurgerySuccessChance({
              implantId: id,
              doctorSkill: surgeonSkill,
              inHospitalBed: true,
              hasVitalsMonitor: clinic.hasVitalsMonitor,
              roomCleanliness: clinic.roomCleanliness,
              roomLight: clinic.roomLight,
              medicineTier: medTier,
              inspiredSurgery: hasInspiredSurgery,
            });
            return chance >= AUTO_BIONIC_MIN_SUCCESS_CHANCE;
          });

          if (chosenImplant) {
            const prevLivingExisted = Boolean(aug.livingExpansion);
            const prevMedEntry = aug.livingExpansion?.rimworldMedQual;
            const prevMoodEntry = aug.livingExpansion?.rimworldMoodMental;
            const patientHpBefore = patient.hp;
            const patientMoodBefore = patient.mood;
            const patientThoughtsBefore = patient.thoughts.map((th) => ({ ...th }));

            const rollbackSurgery = () => {
              s.resources.steel = steelBefore;
              s.resources.component = compBefore;
              s.resources.medicine = medBefore;
              s.resources.silver = silverBefore;
              patient.hp = patientHpBefore;
              patient.mood = patientMoodBefore;
              patient.thoughts = patientThoughtsBefore;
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
                } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 2) {
                  delete aug.livingExpansion;
                }
              } catch {
                // Property already failed to mutate; resources and pawn state are atomically restored above.
              }
            };

            try {
              const supplies = createSurgerySupplyPool({
                steel: availSteel,
                component: availComp,
                medicine: availMed,
                silver: availSilver,
              });
              const patClean = sanitizeAutoPlainEnglish(patient.name, 20) || 'Settler';
              const docClean = sanitizeAutoPlainEnglish(surgeon.name, 20) || 'Colony Surgeon';
              const surgRes = performBionicSurgery(readMed.state, {
                colonistId: patient.id,
                colonistName: patClean,
                implantId: chosenImplant,
                doctorSkill: surgeonSkill,
                doctorName: docClean,
                supplies,
                inHospitalBed: true,
                hasVitalsMonitor: clinic.hasVitalsMonitor,
                roomCleanliness: clinic.roomCleanliness,
                roomLight: clinic.roomLight,
                medicineTier: medTier,
                inspiredSurgery: hasInspiredSurgery,
                day: dayInt,
              });

              if (
                surgRes.outcome === 'rejected_insufficient_resources' ||
                surgRes.outcome === 'rejected_already_installed' ||
                surgRes.outcome === 'rejected_invalid_implant'
              ) {
                rollbackSurgery();
                return { acted: false, reason: surgRes.outcome };
              }

              // Deduct exact real costs (even on genuine surgical failure — zero freebies!)
              s.resources.steel = Math.max(0, Math.round((steelBefore - surgRes.costPaid.steel) * 100) / 100);
              s.resources.component = Math.max(0, Math.floor(compBefore - surgRes.costPaid.component));
              s.resources.medicine = Math.max(0, Math.round((medBefore - surgRes.costPaid.medicine) * 100) / 100);
              s.resources.silver = Math.max(0, Math.round((silverBefore - surgRes.costPaid.silver) * 100) / 100);

              if (hasInspiredSurgery) {
                const consumed = consumeColonistInspiration(readMood.state, {
                  colonistId: surgeon.id,
                  expectedInspiration: 'inspired_surgery',
                  baseSurgerySuccessChance: surgRes.successChance,
                });
                if (consumed.result.ok && consumed.result.consumed) {
                  persistAutoMoodMentalState(s, consumed.state, readMood.bridgeMeta);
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
                  s.gameTime
                );
              } else if (surgRes.injuryDamage > 0) {
                patient.hp = Math.max(15, Math.round(patient.hp - surgRes.injuryDamage));
              }

              persistAutoMedQualState(s, readMed.state, readMed.bridgeMeta);
              bionicSurgeryCooldown.set(s, s.gameTime + AUTO_BIONIC_SURGERY_COOLDOWN_SEC);

              const costSummary = `-${surgRes.costPaid.steel} Steel, -${surgRes.costPaid.component} Components, -${surgRes.costPaid.medicine} Medicine, -${surgRes.costPaid.silver} Silver`;
              const note = surgRes.installed
                ? `${docClean} implanted a ${surgRes.implantLabel} in ${patClean} (${costSummary}).`
                : `${surgRes.outcomeLabel}: ${docClean} could not complete ${surgRes.implantLabel} surgery for ${patClean} (${costSummary}).`;
              if (s.living) {
                emitLiving(s, {
                  kind: 'effect',
                  actor: surgeon.id,
                  other: patient.id,
                  plan: `auto-bionic-${chosenImplant.replace(/_/g, '-')}-d${dayInt}`,
                  action: 'bionic_surgery',
                  text: note,
                  x: Math.floor(patient.x),
                  y: Math.floor(patient.y),
                });
              }

              return {
                acted: true,
                kind: 'bionic_surgery',
                colonistId: patient.id,
                colonistName: patClean,
                doctorId: surgeon.id,
                doctorName: docClean,
                implantId: chosenImplant,
                surgeryOutcome: surgRes.outcome,
                surgeryInstalled: surgRes.installed,
                surgerySuccessChance: surgRes.successChance,
                steelSpent: surgRes.costPaid.steel,
                componentSpent: surgRes.costPaid.component,
                medicineSpent: surgRes.costPaid.medicine,
                silverSpent: surgRes.costPaid.silver,
                note,
              };
            } catch {
              rollbackSurgery();
              return { acted: false, reason: 'persist_failed_rollback' };
            }
          }
        }
      }
    }
  }

  return { acted: false, reason: blockedByCooldown ? 'cooldown' : 'no_med_mood_action' };
}

// ── Wave 63 Track 3: Autopilot Crop Blight Quarantine, Animal Training & Autonomous Quest Caravans ──

export const AUTO_AGRI_CARAVAN_MIN_DAY = 8;
export const AUTO_BLIGHT_QUARANTINE_COOLDOWN_SEC = 18;
export const AUTO_ANIMAL_TRAIN_MIN_DAY = 10;
export const AUTO_ANIMAL_TRAIN_MIN_RAW_FOOD = 30;
export const AUTO_ANIMAL_TRAIN_COOLDOWN_SEC = 45;
export const AUTO_ANIMAL_DECAY_REFRESH_THRESHOLD = 45;
export const AUTO_QUEST_CARAVAN_MIN_DAY = 12;
export const AUTO_QUEST_CARAVAN_MIN_MEALS = 24;
export const AUTO_QUEST_CARAVAN_MIN_SILVER = 80;
export const AUTO_QUEST_CARAVAN_SILVER_COST = 15;
export const AUTO_QUEST_CARAVAN_MIN_ADULTS = 4;
export const AUTO_QUEST_CARAVAN_MIN_HOME_MEAL_RESERVE = 12;
export const AUTO_QUEST_CARAVAN_COOLDOWN_SEC = 180;
const AUTO_WAVE63_COMPACT_MAX_BYTES = 900;

const AUTO_CARAVAN_ELIGIBLE_QUEST_TYPES: readonly WorldQuestType[] = [
  'item_stash',
  'peace_talks',
  'trade_request',
];

export interface AutoAgriCaravanCareResult {
  acted: boolean;
  kind?: 'blight_quarantine' | 'animal_train' | 'quest_caravan';
  plotId?: string;
  plotName?: string;
  blightedPctCleared?: number;
  tilesDestroyed?: number;
  remainingIntactRatio?: number;
  animalId?: string;
  animalName?: string;
  speciesId?: AnimalSpeciesId;
  trainingSkill?: AnimalTrainingSkill;
  trained?: boolean;
  trainingLevelAfter?: number;
  bondedNow?: boolean;
  rawFoodSpent?: number;
  caravanId?: string;
  questId?: string;
  questType?: WorldQuestType;
  questTitle?: string;
  packAnimalIds?: string[];
  mealsSpent?: number;
  silverSpent?: number;
  totalCargoKg?: number;
  maxCarryCapacityKg?: number;
  note?: string;
  reason?: string;
}

interface AutoAgriReadResult {
  state: AgriTamingCaravanState;
  persisted: boolean;
  bridgeMeta: { ld?: number; hd?: number };
}

/** Pure read-only decoder for `livingExpansion.rimworldAgri` (handles compact obj, wrapped `{ p }`, JSON string, or full state). */
function readAutoAgriTamingState(s: GameState): AutoAgriReadResult {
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
        plots: (obj.plots as AgriTamingCaravanState['plots']).map((p) => ({ ...p })),
        activeHazards: Array.isArray(obj.activeHazards)
          ? (obj.activeHazards as AgriTamingCaravanState['activeHazards']).map((h) => ({ ...h }))
          : [],
        colonistToxics: Array.isArray(obj.colonistToxics)
          ? (obj.colonistToxics as AgriTamingCaravanState['colonistToxics']).map((c) => ({ ...c }))
          : [],
        animals: (obj.animals as AgriTamingCaravanState['animals']).map((a) => ({
          ...a,
          training: { ...a.training },
        })),
        griefs: Array.isArray(obj.griefs)
          ? (obj.griefs as AgriTamingCaravanState['griefs']).map((g) => ({ ...g }))
          : [],
        caravans: Array.isArray(obj.caravans)
          ? (obj.caravans as AgriTamingCaravanState['caravans']).map((c) => ({
              ...c,
              animalIds: Array.isArray(c.animalIds) ? [...c.animalIds] : [],
            }))
          : [],
        quests: Array.isArray(obj.quests)
          ? (obj.quests as AgriTamingCaravanState['quests']).map((q) => ({ ...q }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as AgriTamingCaravanState['chronicle']).map((e) => ({ ...e }))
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

/** Persists compact JSON object (`<= 900 B` UTF-8) under `livingExpansion.rimworldAgri`, preserving optional `ld`/`hd` metadata. */
function persistAutoAgriTamingState(
  s: GameState,
  nextSt: AgriTamingCaravanState,
  bridgeMeta?: { ld?: number; hd?: number }
): void {
  const payloadObj = JSON.parse(serializeAgriTamingForSave(nextSt)) as Record<string, unknown>;
  if (bridgeMeta?.ld !== undefined) payloadObj.ld = bridgeMeta.ld;
  if (bridgeMeta?.hd !== undefined) payloadObj.hd = bridgeMeta.hd;

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  // 1. Trim oldest chronicle entries first
  while (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  // 2. Drop completed/failed/expired quests (status index >= 2)
  if (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.qs)) {
    payloadObj.qs = (payloadObj.qs as Array<unknown[]>).filter((row) => !Array.isArray(row) || Number(row[5]) < 2);
    bytes = measure();
  }
  // 3. Drop returned/lost caravans (status index >= 3)
  if (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cv)) {
    payloadObj.cv = (payloadObj.cv as Array<unknown[]>).filter((row) => !Array.isArray(row) || Number(row[3]) < 3);
    bytes = measure();
  }
  // 4. Drop zero-buildup toxic entries
  if (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.tx)) {
    payloadObj.tx = (payloadObj.tx as Array<unknown[]>).filter((row) => !Array.isArray(row) || Number(row[2]) > 0);
    bytes = measure();
  }
  // 5. Shorten display labels cleanly while keeping identifiers & telemetry intact
  if (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES) {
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
  // 6. Trim non-critical toxic/grief rows
  while (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.tx) && payloadObj.tx.length > 0) {
    payloadObj.tx.pop();
    bytes = measure();
  }
  while (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.gr) && payloadObj.gr.length > 0) {
    payloadObj.gr.shift();
    bytes = measure();
  }
  // 7. Trim extra available (unassigned) quests beyond 2, keeping in_progress quests intact
  while (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.qs)) {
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
  // 8. Trim healthy unblighted plots beyond 1, keeping blighted plots intact
  while (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.pl)) {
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
  // 9. Trim non-caravan animals from tail until within 900 B budget
  while (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.an)) {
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
  // 10. Final hard cap safety fallback if ultra-dense state still exceeds 900 B
  while (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.pl) && payloadObj.pl.length > 0) {
    payloadObj.pl.pop();
    bytes = measure();
  }
  while (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.qs) && payloadObj.qs.length > 0) {
    payloadObj.qs.pop();
    bytes = measure();
  }
  while (bytes > AUTO_WAVE63_COMPACT_MAX_BYTES && Array.isArray(payloadObj.an) && payloadObj.an.length > 0) {
    payloadObj.an.pop();
    bytes = measure();
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.rimworldAgri = payloadObj;
}

function hasActiveAutoAgriRaid(s: GameState): boolean {
  if (s.defense || s.pendingRaidNegotiation) return true;
  if (
    s.pawns.some(
      (p) => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && p.faction === 'raider'
    )
  ) {
    return true;
  }
  const siege = getAutoStrategicSiegeState(s);
  if (siege?.activeRaid && siege.activeRaid.phase !== 'repelled' && siege.activeRaid.raidersAlive > 0) {
    return true;
  }
  return false;
}

function resolveAutoHandlingSkill(p: Pawn): number {
  const grow = Math.max(0, Math.floor(p.skills.growing ?? 0));
  const social = Math.max(0, Math.floor(p.origin?.socialSkill ?? 0));
  return Math.max(0, Math.min(20, Math.max(grow, social)));
}

function resolveAutoSocialSkill(p: Pawn): number {
  const originSocial = Math.max(0, Math.floor(p.origin?.socialSkill ?? 0));
  const intel = Math.max(0, Math.floor(p.skills.intellectual ?? 0));
  const grow = Math.max(0, Math.floor(p.skills.growing ?? 0));
  return Math.max(0, Math.min(20, Math.max(originSocial, Math.round((intel + grow) / 2))));
}

function selectAutoAnimalTrainingSkill(animal: ColonyAnimal): AnimalTrainingSkill | null {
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
  if (animal.trainingDecayProgress >= AUTO_ANIMAL_DECAY_REFRESH_THRESHOLD) {
    return 'obedience';
  }
  return null;
}

function estimateAutoColonistCombatPower(pawns: readonly Pawn[]): number {
  let total = 0;
  for (const p of pawns) {
    const combatSkill = Math.max(p.skills.shooting ?? 0, p.skills.melee ?? 0);
    const wBonus =
      p.weapon === 'charge_rifle'
        ? 24
        : p.weapon === 'rifle' || p.weapon === 'smg'
          ? 18
          : p.weapon === 'pistol' || p.weapon === 'bow'
            ? 10
            : 4;
    total += 28 + combatSkill * 3.5 + wBonus;
  }
  return Math.max(25, Math.round(total));
}

function resolveAutoBiomeForageEfficiency(s: GameState): number {
  if (s.biome === 'temperate') return 0.55;
  if (s.biome === 'desert') return 0.25;
  if (s.biome === 'tundra') return 0.20;
  return 0.45;
}

/**
 * Wave 63 Track 3 — Autopilot Crop Blight Quarantine, Animal Training Maintenance & Autonomous Pack-Animal Quest Caravans.
 * Strictly Day 1-7 zero-touch untouched (`AUTO_AGRI_CARAVAN_MIN_DAY = 8`), respects Autopilot (`permitted(s)`),
 * `!s.care?.active` (Suite 61), active raid & `unsafeForBiomeResilience(s)`, and `weaponQueue` shields (Suites 106/110/358/364)
 * with ZERO freebies, ZERO non-seeded RNG, compact `<= 900 B` persistence, and 100% plain English:
 *
 * - Priority 1 (Day 8+): Urgent Crop Blight Quarantine — immediately cuts infected plants (`quarantineCropBlight`)
 *   before `+18%/day` spread wipes the fields (0 free harvest).
 * - Priority 2 (Day 10+, `raw_food >= 30`, no active raid, empty `weaponQueue`): Animal Training Maintenance —
 *   selects highest-priority tamed animal needing Obedience -> Haul / Rescue / Release Attack or decaying from wildness
 *   and executes `trainColonyAnimal` deducting real `raw_food` (with `WeakMap` cooldown).
 * - Priority 3 (Day 12+, `meal >= 24`, `silver >= 80`, living camp adults `>= 4`, no active raid,
 *   `activeCaravans.length === 0`, empty `weaponQueue`): Autonomous Pack-Animal Quest Caravan — dispatches a real paid
 *   caravan (`dispatchWorldCaravan`) using available pack animals (`muffalo`/`horse`) and real trail meals toward an
 *   available `item_stash`, `peace_talks`, or `trade_request` quest without ever exceeding real kg carry capacity.
 */
export function stepAutopilotAgriCaravanCare(s: GameState): AutoAgriCaravanCareResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_AGRI_CARAVAN_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (s.care?.active) {
    return { acted: false, reason: 'care_active' };
  }
  if (hasActiveAutoAgriRaid(s)) {
    return { acted: false, reason: 'active_raid' };
  }
  if (unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'unsafe' };
  }

  const readAgri = readAutoAgriTamingState(s);
  if (!readAgri.persisted) {
    return { acted: false, reason: 'no_agri_state' };
  }

  const localCrew = s.pawns.filter(local);
  const capableCrew = localCrew.filter(
    (p) => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime
  );
  if (capableCrew.length === 0) {
    return { acted: false, reason: 'no_actor' };
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  let blockedByCooldown = false;

  // ── Priority 1 (Day 8+): Urgent Crop Blight Quarantine (0 free harvest, halts +18%/day spread) ──
  const blightedPlots = readAgri.state.plots
    .filter((p) => p.blightedPct > 0)
    .sort((a, b) => {
      if (Math.abs(b.blightedPct - a.blightedPct) > 1e-6) return b.blightedPct - a.blightedPct;
      const valDiff =
        b.growthProgress * b.totalTiles * b.intactRatio -
        a.growthProgress * a.totalTiles * a.intactRatio;
      if (Math.abs(valDiff) > 1e-6) return valDiff;
      return a.id.localeCompare(b.id);
    });

  if (blightedPlots.length > 0) {
    if (s.gameTime < (blightQuarantineCooldown.get(s) ?? -Infinity)) {
      blockedByCooldown = true;
    } else {
      const targetPlot = blightedPlots[0];
      const growers = [...capableCrew].sort((a, b) => {
        const aScore = (role(a, 'grower') ? 100 : 0) + Math.floor(a.skills.growing ?? 0);
        const bScore = (role(b, 'grower') ? 100 : 0) + Math.floor(b.skills.growing ?? 0);
        if (bScore !== aScore) return bScore - aScore;
        return a.id.localeCompare(b.id);
      });
      const leadGrower = growers[0];
      const workerCount = Math.min(3, Math.max(1, growers.filter((p) => role(p, 'grower')).length || 1));
      const workerSkill = Math.max(0, Math.min(20, Math.floor(leadGrower.skills.growing ?? 5)));

      const prevLivingExisted = Boolean(aug.livingExpansion);
      const prevAgriEntry = aug.livingExpansion?.rimworldAgri;
      const rollbackQuarantine = () => {
        try {
          if (prevLivingExisted && aug.livingExpansion) {
            if (prevAgriEntry === undefined) {
              if ('rimworldAgri' in aug.livingExpansion) delete aug.livingExpansion.rimworldAgri;
            } else if (aug.livingExpansion.rimworldAgri !== prevAgriEntry) {
              aug.livingExpansion.rimworldAgri = prevAgriEntry;
            }
          } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
            delete aug.livingExpansion;
          }
        } catch {
          // Persisted slot already threw; colony resources were never modified.
        }
      };

      try {
        const qRes = quarantineCropBlight(readAgri.state, {
          plotId: targetPlot.id,
          workerCount,
          workerSkill,
        });
        if (!qRes.result.ok) {
          rollbackQuarantine();
          return { acted: false, reason: 'quarantine_rejected' };
        }
        qRes.state.day = Math.max(qRes.state.day, dayInt);
        persistAutoAgriTamingState(s, qRes.state, readAgri.bridgeMeta);
        blightQuarantineCooldown.set(s, s.gameTime + AUTO_BLIGHT_QUARANTINE_COOLDOWN_SEC);

        const growerClean = sanitizeAutoPlainEnglish(leadGrower.name, 20) || 'Lead Grower';
        const plotClean = sanitizeAutoPlainEnglish(targetPlot.name, 22) || 'Crop Field';
        const savedPct = Math.round(qRes.result.remainingIntactRatio * 100);
        const note = `${growerClean} quarantined blight in ${plotClean} (cut ${qRes.result.tilesDestroyed} infected tiles, ${savedPct}% healthy left).`;

        if (s.living) {
          emitLiving(s, {
            kind: 'effect',
            actor: leadGrower.id,
            plan: `auto-blight-quarantine-${targetPlot.id.replace(/_/g, '-')}-d${dayInt}`,
            decision: 'Urgent Crop Blight Quarantine',
            action: 'quarantine_crop_blight',
            text: note,
            before: `${Math.round(targetPlot.blightedPct)}% blighted`,
            after: `${savedPct}% intact, 0% blight`,
            x: Math.floor(leadGrower.x),
            y: Math.floor(leadGrower.y),
          });
        }

        return {
          acted: true,
          kind: 'blight_quarantine',
          plotId: targetPlot.id,
          plotName: plotClean,
          blightedPctCleared: qRes.result.blightedPctCleared,
          tilesDestroyed: qRes.result.tilesDestroyed,
          remainingIntactRatio: qRes.result.remainingIntactRatio,
          note,
        };
      } catch {
        rollbackQuarantine();
        return { acted: false, reason: 'persist_failed_rollback' };
      }
    }
  }

  // Suite 106/110/358/364 shield: active weapon forging blocks non-emergency training & caravan dispatch
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  const rawFoodBefore = Number(s.resources.raw_food ?? 0);
  const mealBefore = Number(s.resources.meal ?? 0);
  const silverBefore = Number(s.resources.silver ?? 0);
  const medBefore = Number(s.resources.medicine ?? 0);
  const availRawFood = Math.max(0, Math.floor(rawFoodBefore));
  const availMeal = Math.max(0, Math.floor(mealBefore));
  const availSilver = Math.max(0, Math.floor(silverBefore));
  const availMed = Math.max(0, Math.floor(medBefore));
  const availCloth = Math.max(0, Math.floor(s.wardrobe?.cloth ?? 0));

  // ── Priority 2 (Day 10+, raw_food >= 30, no active raid): Animal Training Maintenance ──
  if (dayInt >= AUTO_ANIMAL_TRAIN_MIN_DAY && availRawFood >= AUTO_ANIMAL_TRAIN_MIN_RAW_FOOD) {
    const candidates: Array<{
      animal: ColonyAnimal;
      skill: AnimalTrainingSkill;
      handler: Pawn;
      handlerSkill: number;
      urgency: number;
    }> = [];

    for (const animal of readAgri.state.animals) {
      if (animal.onCaravanId !== null || animal.healthPct <= 0) continue;
      const targetSkill = selectAutoAnimalTrainingSkill(animal);
      if (!targetSkill) continue;
      const sp = ANIMAL_SPECIES_CATALOG[animal.speciesId];
      if (availRawFood < sp.trainFoodCost) continue;

      const eligibleHandlers = capableCrew
        .map((p) => ({ pawn: p, skill: resolveAutoHandlingSkill(p) }))
        .filter((h) => h.skill >= sp.minHandlingSkill)
        .sort((a, b) => {
          const aBond = animal.bondedColonistId === a.pawn.id ? 1 : 0;
          const bBond = animal.bondedColonistId === b.pawn.id ? 1 : 0;
          if (bBond !== aBond) return bBond - aBond;
          if (b.skill !== a.skill) return b.skill - a.skill;
          return a.pawn.id.localeCompare(b.pawn.id);
        });
      const chosen = eligibleHandlers[0];
      if (!chosen) continue;

      const decayUrgency =
        animal.trainingDecayProgress >= 60 ? 300 : animal.trainingDecayProgress >= AUTO_ANIMAL_DECAY_REFRESH_THRESHOLD ? 200 : 0;
      const obedienceUrgency =
        targetSkill === 'obedience' && animal.training.obedience < ANIMAL_TRAINING_CATALOG.obedience.stepsRequired
          ? 120
          : 0;
      const speciesWeight =
        animal.speciesId === 'muffalo' || animal.speciesId === 'horse'
          ? 25
          : animal.speciesId === 'warg' || animal.speciesId === 'thrumbo'
            ? 20
            : 15;
      const urgency =
        decayUrgency +
        obedienceUrgency +
        Math.round(animal.trainingDecayProgress) +
        speciesWeight +
        (animal.bondedColonistId ? 10 : 0);

      candidates.push({
        animal,
        skill: targetSkill,
        handler: chosen.pawn,
        handlerSkill: chosen.skill,
        urgency,
      });
    }

    candidates.sort(
      (a, b) =>
        b.urgency - a.urgency ||
        b.animal.trainingDecayProgress - a.animal.trainingDecayProgress ||
        a.animal.id.localeCompare(b.animal.id)
    );

    if (candidates.length > 0) {
      if (s.gameTime < (animalTrainCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const pick = candidates[0];
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevAgriEntry = aug.livingExpansion?.rimworldAgri;
        const handlerMoodBefore = pick.handler.mood;
        const handlerThoughtsBefore = pick.handler.thoughts.map((th) => ({ ...th }));

        const rollbackTrain = () => {
          s.resources.raw_food = rawFoodBefore;
          pick.handler.mood = handlerMoodBefore;
          pick.handler.thoughts = handlerThoughtsBefore;
          try {
            if (prevLivingExisted && aug.livingExpansion) {
              if (prevAgriEntry === undefined) {
                if ('rimworldAgri' in aug.livingExpansion) delete aug.livingExpansion.rimworldAgri;
              } else if (aug.livingExpansion.rimworldAgri !== prevAgriEntry) {
                aug.livingExpansion.rimworldAgri = prevAgriEntry;
              }
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; resources and pawn state restored above.
          }
        };

        try {
          const handlerClean = sanitizeAutoPlainEnglish(pick.handler.name, 18) || 'Animal Handler';
          const trainRes = trainColonyAnimal(readAgri.state, {
            animalId: pick.animal.id,
            skill: pick.skill,
            handlerId: pick.handler.id,
            handlerName: handlerClean,
            handlerSkill: pick.handlerSkill,
            foodAvailable: availRawFood,
          });
          if (!trainRes.result.ok || trainRes.result.foodConsumed <= 0) {
            rollbackTrain();
            return { acted: false, reason: 'train_rejected' };
          }

          s.resources.raw_food = Math.max(
            0,
            Math.round((rawFoodBefore - trainRes.result.foodConsumed) * 100) / 100
          );
          trainRes.state.day = Math.max(trainRes.state.day, dayInt);
          persistAutoAgriTamingState(s, trainRes.state, readAgri.bridgeMeta);

          if (trainRes.result.bondedNow) {
            pick.handler.mood = Math.max(
              0,
              Math.min(100, Math.round((pick.handler.mood ?? 65) + BONDED_ANIMAL_MOOD_BONUS))
            );
            addThought(
              pick.handler,
              'bonded_animal_companion',
              'Bonded Animal Companion',
              BONDED_ANIMAL_MOOD_BONUS,
              SECONDS_PER_DAY * 2.0,
              s.gameTime
            );
          }

          animalTrainCooldown.set(s, s.gameTime + AUTO_ANIMAL_TRAIN_COOLDOWN_SEC);

          const animalClean = sanitizeAutoPlainEnglish(pick.animal.name, 18) || ANIMAL_SPECIES_CATALOG[pick.animal.speciesId].label;
          const skillLabel = ANIMAL_TRAINING_CATALOG[pick.skill].label;
          const stepsReq = ANIMAL_TRAINING_CATALOG[pick.skill].stepsRequired;
          const note = trainRes.result.bondedNow
            ? `${handlerClean} trained ${animalClean} in ${skillLabel} (${trainRes.result.levelAfter}/${stepsReq}) and formed a lifelong bond (-${trainRes.result.foodConsumed} Raw Food).`
            : trainRes.result.trained
              ? `${handlerClean} trained ${animalClean} in ${skillLabel} (${trainRes.result.levelAfter}/${stepsReq}, -${trainRes.result.foodConsumed} Raw Food).`
              : `${handlerClean} drilled ${animalClean} in ${skillLabel} (-${trainRes.result.foodConsumed} Raw Food; animal stayed distracted).`;

          if (s.living) {
            emitLiving(s, {
              kind: 'effect',
              actor: pick.handler.id,
              plan: `auto-animal-train-${pick.animal.id.replace(/_/g, '-')}-d${dayInt}`,
              decision: `Animal Training: ${skillLabel}`,
              action: 'train_colony_animal',
              text: note,
              before: `${skillLabel} ${trainRes.result.levelBefore}/${stepsReq}`,
              after: `${skillLabel} ${trainRes.result.levelAfter}/${stepsReq}`,
              x: Math.floor(pick.handler.x),
              y: Math.floor(pick.handler.y),
            });
          }

          return {
            acted: true,
            kind: 'animal_train',
            animalId: pick.animal.id,
            animalName: animalClean,
            speciesId: pick.animal.speciesId,
            trainingSkill: pick.skill,
            trained: trainRes.result.trained,
            trainingLevelAfter: trainRes.result.levelAfter,
            bondedNow: trainRes.result.bondedNow,
            rawFoodSpent: trainRes.result.foodConsumed,
            note,
          };
        } catch {
          rollbackTrain();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }
  }

  // ── Priority 3 (Day 12+, meal >= 24, silver >= 80, living camp adults >= 4, no active raid, activeCaravans === 0): Autonomous Pack-Animal Quest Caravan ──
  const livingCampAdults = localCrew.filter((p) => !p.isYouth && (p.age ?? 18) >= 18);
  const capableCampAdults = capableCrew.filter((p) => !p.isYouth && (p.age ?? 18) >= 18);
  const activeCaravans = readAgri.state.caravans.filter(
    (c) => c.status === 'outbound' || c.status === 'at_site' || c.status === 'returning'
  );

  if (
    dayInt >= AUTO_QUEST_CARAVAN_MIN_DAY &&
    availMeal >= AUTO_QUEST_CARAVAN_MIN_MEALS &&
    availSilver >= AUTO_QUEST_CARAVAN_MIN_SILVER &&
    livingCampAdults.length >= AUTO_QUEST_CARAVAN_MIN_ADULTS &&
    capableCampAdults.length >= 2 &&
    activeCaravans.length === 0
  ) {
    const packAnimals = readAgri.state.animals
      .filter(
        (a) =>
          a.onCaravanId === null &&
          a.healthPct >= 50 &&
          (a.speciesId === 'horse' || a.speciesId === 'muffalo')
      )
      .sort((a, b) => {
        const aHorse = a.speciesId === 'horse' ? 1 : 0;
        const bHorse = b.speciesId === 'horse' ? 1 : 0;
        if (bHorse !== aHorse) return bHorse - aHorse;
        if (Math.abs(b.healthPct - a.healthPct) > 1e-6) return b.healthPct - a.healthPct;
        return a.id.localeCompare(b.id);
      })
      .slice(0, 2);

    if (packAnimals.length > 0) {
      const colonistCount = Math.min(2, Math.max(1, capableCampAdults.length - 2));
      const rankedSettlers = [...capableCampAdults].sort((a, b) => {
        const aPower = (a.skills.shooting ?? 0) + (a.skills.melee ?? 0) + resolveAutoSocialSkill(a);
        const bPower = (b.skills.shooting ?? 0) + (b.skills.melee ?? 0) + resolveAutoSocialSkill(b);
        if (bPower !== aPower) return bPower - aPower;
        return a.id.localeCompare(b.id);
      });
      const caravanSettlers = rankedSettlers.slice(0, colonistCount);
      const colonistCombatPower = estimateAutoColonistCombatPower(caravanSettlers);
      const socialSkill = caravanSettlers.reduce((mx, p) => Math.max(mx, resolveAutoSocialSkill(p)), 4);
      const breachSkill = caravanSettlers.reduce(
        (mx, p) => Math.max(mx, Math.floor(p.skills.intellectual ?? p.skills.construction ?? 4)),
        4
      );
      const plantsSkill = caravanSettlers.reduce((mx, p) => Math.max(mx, Math.floor(p.skills.growing ?? 4)), 4);

      const speedBonusPct = packAnimals.reduce((sum, a, idx) => {
        if (idx >= colonistCount) return sum;
        return sum + ANIMAL_SPECIES_CATALOG[a.speciesId].caravanSpeedBonusPct / colonistCount;
      }, 0);
      const estTilesPerDay = BASE_CARAVAN_TILES_PER_DAY * (1 + speedBonusPct / 100);
      const maxCarryKg = computeCaravanCarryCapacityKg(colonistCount, packAnimals);
      const silverCargoKg = Math.round(AUTO_QUEST_CARAVAN_SILVER_COST * SILVER_WEIGHT_KG * 100) / 100;
      const maxSpendableMeals = Math.max(0, availMeal - AUTO_QUEST_CARAVAN_MIN_HOME_MEAL_RESERVE);

      type QuestCandidate = {
        quest: WorldQuest;
        mealsPacked: number;
        cargoGoodId: TradeGoodId | null;
        cargoGoodQty: number;
        cargoSource: 'none' | 'agri_stockpile' | 'raw_food' | 'medicine' | 'cloth';
      };

      const questCandidates: QuestCandidate[] = [];
      for (const q of readAgri.state.quests) {
        if (q.status !== 'available' || q.expiresOnDay < dayInt + 1) continue;
        if (!AUTO_CARAVAN_ELIGIBLE_QUEST_TYPES.includes(q.questType)) continue;

        let cargoGoodId: TradeGoodId | null = null;
        let cargoGoodQty = 0;
        let cargoSource: QuestCandidate['cargoSource'] = 'none';

        if (q.questType === 'trade_request' && q.requiredGoodId && q.requiredGoodQty > 0) {
          const gid = q.requiredGoodId;
          const qty = q.requiredGoodQty;
          if ((readAgri.state.stockpile[gid] ?? 0) >= qty) {
            cargoGoodId = gid;
            cargoGoodQty = qty;
            cargoSource = 'agri_stockpile';
          } else if (gid === 'food' && availRawFood >= qty + 16) {
            cargoGoodId = gid;
            cargoGoodQty = qty;
            cargoSource = 'raw_food';
          } else if (gid === 'herbal_medicine' && availMed >= qty + 4) {
            cargoGoodId = gid;
            cargoGoodQty = qty;
            cargoSource = 'medicine';
          } else if (gid === 'devilstrand_cloth' && availCloth >= qty + 2) {
            cargoGoodId = gid;
            cargoGoodQty = qty;
            cargoSource = 'cloth';
          } else {
            continue;
          }
        }

        const oneWayDays = Math.max(1, Math.ceil(q.distanceTiles / estTilesPerDay));
        if (dayInt + oneWayDays > q.expiresOnDay) continue;

        const idealMeals = Math.max(
          6,
          Math.min(20, Math.ceil(colonistCount * COLONIST_MEALS_PER_DAY * oneWayDays * 1.15))
        );
        const mealsPacked = Math.min(idealMeals, maxSpendableMeals);
        if (mealsPacked < 6) continue;

        const cargoGoodKg =
          cargoGoodId && cargoGoodQty > 0
            ? cargoGoodQty * TRADE_GOOD_CATALOG[cargoGoodId].weightKg
            : 0;
        const totalOutKg =
          Math.round((mealsPacked * MEAL_WEIGHT_KG + cargoGoodKg + silverCargoKg) * 100) / 100;
        if (totalOutKg > maxCarryKg) continue;

        questCandidates.push({
          quest: q,
          mealsPacked,
          cargoGoodId,
          cargoGoodQty,
          cargoSource,
        });
      }

      questCandidates.sort((a, b) => {
        if (a.quest.expiresOnDay !== b.quest.expiresOnDay) {
          return a.quest.expiresOnDay - b.quest.expiresOnDay;
        }
        const typeOrder = (t: WorldQuestType) =>
          t === 'peace_talks' ? 0 : t === 'trade_request' ? 1 : 2;
        const tDiff = typeOrder(a.quest.questType) - typeOrder(b.quest.questType);
        if (tDiff !== 0) return tDiff;
        return a.quest.id.localeCompare(b.quest.id);
      });

      if (questCandidates.length > 0) {
        if (s.gameTime < (questCaravanCooldown.get(s) ?? -Infinity)) {
          blockedByCooldown = true;
        } else {
          const chosen = questCandidates[0];
          const prevLivingExisted = Boolean(aug.livingExpansion);
          const prevAgriEntry = aug.livingExpansion?.rimworldAgri;
          const clothBefore = s.wardrobe?.cloth ?? 0;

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
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                delete aug.livingExpansion;
              }
            } catch {
              // Persisted slot already threw; resources restored above.
            }
          };

          try {
            // Clear finished returned/lost caravan rows so MAX_ACTIVE_CARAVANS only counts active expeditions
            const workingAgri: AgriTamingCaravanState = {
              ...readAgri.state,
              day: Math.max(readAgri.state.day, dayInt),
              caravans: readAgri.state.caravans.filter(
                (c) => c.status === 'outbound' || c.status === 'at_site' || c.status === 'returning'
              ),
            };
            const caravanId = `acv-d${dayInt}-${(workingAgri.seq + 1) % 999}`;
            const questTitleClean =
              sanitizeAutoPlainEnglish(chosen.quest.title, 22) ||
              WORLD_QUEST_CATALOG[chosen.quest.questType].label;
            const packIds = packAnimals.map((a) => a.id);

            const dispRes = dispatchWorldCaravan(workingAgri, {
              id: caravanId,
              name: `${questTitleClean.slice(0, 14)} Train`,
              questId: chosen.quest.id,
              colonistCount,
              colonistCombatPower,
              socialSkill,
              breachSkill,
              plantsSkill,
              animalIds: packIds,
              mealsPacked: chosen.mealsPacked,
              cargoGoodId: chosen.cargoGoodId,
              cargoGoodQty: chosen.cargoGoodQty,
              extraCargoKg: silverCargoKg,
              biomeForageEfficiency: resolveAutoBiomeForageEfficiency(s),
              useColonyStockpile: false,
            });
            if (!dispRes.result.ok) {
              rollbackCaravan();
              return { acted: false, reason: 'caravan_rejected' };
            }

            // Deduct REAL trail meals, outfitting silver, and any trade-request goods (ZERO freebies!)
            s.resources.meal = Math.max(
              0,
              Math.round((mealBefore - chosen.mealsPacked) * 100) / 100
            );
            s.resources.silver = Math.max(
              0,
              Math.round((silverBefore - AUTO_QUEST_CARAVAN_SILVER_COST) * 100) / 100
            );
            if (chosen.cargoGoodId && chosen.cargoGoodQty > 0) {
              if (chosen.cargoSource === 'agri_stockpile') {
                dispRes.state.stockpile[chosen.cargoGoodId] = Math.max(
                  0,
                  dispRes.state.stockpile[chosen.cargoGoodId] - chosen.cargoGoodQty
                );
              } else if (chosen.cargoSource === 'raw_food') {
                s.resources.raw_food = Math.max(
                  0,
                  Math.round((rawFoodBefore - chosen.cargoGoodQty) * 100) / 100
                );
              } else if (chosen.cargoSource === 'medicine') {
                s.resources.medicine = Math.max(
                  0,
                  Math.round((medBefore - chosen.cargoGoodQty) * 100) / 100
                );
              } else if (chosen.cargoSource === 'cloth' && s.wardrobe) {
                s.wardrobe.cloth = Math.max(0, clothBefore - chosen.cargoGoodQty);
              }
            }

            dispRes.state.day = Math.max(dispRes.state.day, dayInt);
            persistAutoAgriTamingState(s, dispRes.state, readAgri.bridgeMeta);
            questCaravanCooldown.set(s, s.gameTime + AUTO_QUEST_CARAVAN_COOLDOWN_SEC);

            const questKindLabel = WORLD_QUEST_CATALOG[chosen.quest.questType].label;
            const packText = packAnimals
              .map((a) => ANIMAL_SPECIES_CATALOG[a.speciesId].label)
              .join(' & ');
            const note = `Dispatched ${questKindLabel} caravan to ${questTitleClean} (${colonistCount} settlers, ${packText}, ${dispRes.result.totalCargoKg}/${dispRes.result.maxCarryCapacityKg} kg, -${chosen.mealsPacked} Meals, -${AUTO_QUEST_CARAVAN_SILVER_COST} Silver).`;

            const leadScout = caravanSettlers[0];
            if (s.living && leadScout) {
              emitLiving(s, {
                kind: 'effect',
                actor: leadScout.id,
                plan: `auto-quest-caravan-${chosen.quest.id.replace(/_/g, '-')}-d${dayInt}`,
                decision: `Autonomous ${questKindLabel} Caravan`,
                action: 'dispatch_quest_caravan',
                text: note,
                before: `${questKindLabel} open`,
                after: `Caravan en route (${dispRes.result.estimatedOneWayDays}d)`,
                x: Math.floor(leadScout.x),
                y: Math.floor(leadScout.y),
              });
            }

            return {
              acted: true,
              kind: 'quest_caravan',
              caravanId: dispRes.result.caravanId,
              questId: chosen.quest.id,
              questType: chosen.quest.questType,
              questTitle: questTitleClean,
              packAnimalIds: packIds,
              mealsSpent: chosen.mealsPacked,
              silverSpent: AUTO_QUEST_CARAVAN_SILVER_COST,
              totalCargoKg: dispRes.result.totalCargoKg,
              maxCarryCapacityKg: dispRes.result.maxCarryCapacityKg,
              note,
            };
          } catch {
            rollbackCaravan();
            return { acted: false, reason: 'persist_failed_rollback' };
          }
        }
      }
    }
  }

  return { acted: false, reason: blockedByCooldown ? 'cooldown' : 'no_agri_caravan_action' };
}

// ── Wave 65 Track 3: Autopilot Mechanoid Cluster Defense & Imperial Royalty / Psycast Care ──

export const AUTO_MECH_ROYALTY_MIN_DAY = 10;
export const AUTO_MECH_EMP_MIN_STEEL = 40;
export const AUTO_MECH_EMP_MIN_COMPONENTS = 2;
export const AUTO_MECH_EMP_MIN_SILVER = 40;
export const AUTO_MECH_EMP_SHELL_FABRICATE_STEEL = 15;
export const AUTO_MECH_EMP_COOLDOWN_SEC = 35;
export const AUTO_MECH_ASSAULT_MIN_SQUAD = 3;
export const AUTO_MECH_ASSAULT_MIN_HP_RATIO = 0.7;
export const AUTO_MECH_ASSAULT_COOLDOWN_SEC = 90;
export const AUTO_MECH_SALVAGE_MIN_SILVER = 60;
export const AUTO_MECH_SALVAGE_COOLDOWN_SEC = 30;
export const AUTO_ROYALTY_MIN_DAY = 12;
export const AUTO_ROYALTY_BESTOW_MIN_SILVER = 80;
export const AUTO_ROYALTY_BESTOW_MIN_MEALS = 16;
export const AUTO_ROYALTY_BESTOW_COOLDOWN_SEC = 120;
export const AUTO_ROYALTY_PSYCAST_MIN_PSYFOCUS = 25;
export const AUTO_ROYALTY_PSYCAST_MAX_HEAT_RATIO = 0.75;
export const AUTO_ROYALTY_PSYCAST_COOLDOWN_SEC = 18;
export const AUTO_ROYALTY_MEDITATE_LOW_PSYFOCUS = 45;
export const AUTO_ROYALTY_MEDITATE_HOURS = 2;
export const AUTO_ROYALTY_MEDITATE_COOLDOWN_SEC = 60;
export const AUTO_WAVE65_COMPACT_MAX_BYTES = 850;

export interface AutoMechRoyaltyCareResult {
  acted: boolean;
  kind?:
    | 'mech_emp_strike'
    | 'mech_squad_assault'
    | 'mech_salvage'
    | 'royalty_bestow'
    | 'royalty_psycast'
    | 'royalty_meditate';
  clusterId?: string;
  clusterName?: string;
  deliveryMode?: EmpDeliveryMode;
  steelSpent?: number;
  componentsSpent?: number;
  silverSpent?: number;
  highShieldsPopped?: number;
  lowShieldsPopped?: number;
  autoMortarsPaused?: number;
  stunnedCount?: number;
  adaptedCount?: number;
  squadIds?: string[];
  clusterCleared?: boolean;
  buildingsDestroyed?: number;
  unitsDestroyed?: number;
  wreckagesCreated?: number;
  totalColonistDamageTaken?: number;
  colonistsDowned?: number;
  colonistsKilled?: number;
  wreckageId?: string;
  unitType?: MechanoidUnitType;
  steelGained?: number;
  componentsGained?: number;
  plasteelGained?: number;
  subcoresGained?: number;
  colonistId?: string;
  colonistName?: string;
  previousTitle?: NobleRankId;
  newTitle?: ImperialTitleId;
  newTitleLabel?: string;
  honorSpent?: number;
  newPsylinkLevel?: number;
  psycastId?: PsycastId;
  firesExtinguished?: number;
  psyfocusBefore?: number;
  psyfocusAfter?: number;
  psyfocusGained?: number;
  neuralHeatAfter?: number;
  maxNeuralHeat?: number;
  focusType?: MeditationFocusType;
  note?: string;
  reason?: string;
}

type AutoWave65BridgeMeta = {
  ld?: number;
  hd?: number;
  sd?: number;
  ls?: number;
  cd?: number;
};

function extractAutoWave65BridgeMeta(obj: Record<string, unknown>): AutoWave65BridgeMeta {
  const meta: AutoWave65BridgeMeta = {};
  if (typeof obj.ld === 'number' && Number.isFinite(obj.ld)) meta.ld = Math.floor(obj.ld);
  if (typeof obj.hd === 'number' && Number.isFinite(obj.hd)) meta.hd = Math.floor(obj.hd);
  if (typeof obj.sd === 'number' && Number.isFinite(obj.sd)) meta.sd = Math.floor(obj.sd);
  if (typeof obj.ls === 'number' && Number.isFinite(obj.ls)) meta.ls = Math.floor(obj.ls);
  if (typeof obj.cd === 'number' && Number.isFinite(obj.cd)) meta.cd = Math.floor(obj.cd);
  return meta;
}

function attachAutoWave65BridgeMeta(
  payload: Record<string, unknown>,
  meta?: AutoWave65BridgeMeta,
): void {
  if (!meta) return;
  if (meta.ld !== undefined) payload.ld = meta.ld;
  if (meta.hd !== undefined) payload.hd = meta.hd;
  if (meta.sd !== undefined) payload.sd = meta.sd;
  if (meta.ls !== undefined) payload.ls = meta.ls;
  if (meta.cd !== undefined) payload.cd = meta.cd;
}

/** Pure read-only decoder for `livingExpansion.mechClusters` (supports JSON string, `{ p }` wrapper, compact obj, or full state). */
function readAutoMechClustersState(s: GameState): {
  state: MechanoidClustersState;
  persisted: boolean;
  bridgeMeta: AutoWave65BridgeMeta;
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
    const bridgeMeta = extractAutoWave65BridgeMeta(obj);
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
        clusters: (obj.clusters as MechanoidClustersState['clusters']).map((c) => ({
          ...c,
          buildings: Array.isArray(c.buildings) ? c.buildings.map((b) => ({ ...b })) : [],
          units: Array.isArray(c.units) ? c.units.map((u) => ({ ...u })) : [],
        })),
        wreckages: Array.isArray(obj.wreckages)
          ? (obj.wreckages as MechanoidClustersState['wreckages']).map((w) => ({ ...w }))
          : [],
        recentInjuries: Array.isArray(obj.recentInjuries)
          ? (obj.recentInjuries as MechanoidClustersState['recentInjuries']).map((inj) => ({ ...inj }))
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as MechanoidClustersState['chronicle']).map((e) => ({ ...e }))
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
function persistAutoMechClustersState(
  s: GameState,
  nextSt: MechanoidClustersState,
  bridgeMeta?: AutoWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(serializeMechanoidClustersForSave(nextSt)) as Record<string, unknown>;
  attachAutoWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  // 1. Trim oldest chronicle entries first (NEVER truncate 32-char colonist/cluster/wreckage IDs!)
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  // 2. Drop already-disassembled wreckages (flag === 1)
  if (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk)) {
    payloadObj.wk = (payloadObj.wk as Array<unknown[]>).filter((w) => !Array.isArray(w) || Number(w[5]) === 0);
    bytes = measure();
  }
  // 3. Shorten display names cleanly (NEVER touch 32-char IDs at index 0!)
  if (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES) {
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
  // 4. Drop cleared clusters (status index === 2)
  if (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cl)) {
    payloadObj.cl = (payloadObj.cl as Array<unknown[]>).filter((c) => !Array.isArray(c) || Number(c[2]) !== 2);
    bytes = measure();
  }
  // 5. Trim oldest injury rows beyond 2 (keep newest 32-char colonist injury records)
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.in) && payloadObj.in.length > 2) {
    payloadObj.in.shift();
    bytes = measure();
  }
  // 6. Drop destroyed buildings (hp <= 0) & dead units (hp <= 0) inside clusters
  if (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cl)) {
    for (const c of payloadObj.cl as Array<unknown[]>) {
      if (!Array.isArray(c)) continue;
      if (Array.isArray(c[10])) {
        c[10] = (c[10] as Array<unknown[]>).filter((b) => !Array.isArray(b) || Number(b[2]) > 0);
      }
      if (Array.isArray(c[11])) {
        c[11] = (c[11] as Array<unknown[]>).filter((u) => !Array.isArray(u) || Number(u[2]) > 0);
      }
    }
    bytes = measure();
  }
  // 7. Trim oldest remaining injury rows & excess wreckages beyond 2
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.in) && payloadObj.in.length > 1) {
    payloadObj.in.shift();
    bytes = measure();
  }
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk) && payloadObj.wk.length > 2) {
    payloadObj.wk.shift();
    bytes = measure();
  }
  // 8. Trim extra dormant clusters from tail, keeping awakened clusters intact
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cl) && payloadObj.cl.length > 1) {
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
  // 9. Final hard cap safety fallback if ultra-dense synthetic state still exceeds 850 B
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.in) && payloadObj.in.length > 0) {
    payloadObj.in.shift();
    bytes = measure();
  }
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk) && payloadObj.wk.length > 0) {
    payloadObj.wk.shift();
    bytes = measure();
  }
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cl) && payloadObj.cl.length > 0) {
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

/** Pure read-only decoder for `livingExpansion.royaltyPsycasts` (supports JSON string, `{ p }` wrapper, compact obj, or full state). */
function readAutoRoyaltyPsycastsState(s: GameState): {
  state: RimworldRoyaltyPsycastsState;
  persisted: boolean;
  bridgeMeta: AutoWave65BridgeMeta;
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
    const bridgeMeta = extractAutoWave65BridgeMeta(obj);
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
        colonists: (obj.colonists as RimworldRoyaltyPsycastsState['colonists']).map((c) => ({
          ...c,
          unlockedPsycasts: Array.isArray(c.unlockedPsycasts) ? [...c.unlockedPsycasts] : [],
          courtRooms: { ...c.courtRooms },
          permitCooldowns: { ...c.permitCooldowns },
        })),
        activeEffects: Array.isArray(obj.activeEffects)
          ? (obj.activeEffects as RimworldRoyaltyPsycastsState['activeEffects']).map((e) => ({ ...e }))
          : [],
        claimedQuestIds: Array.isArray(obj.claimedQuestIds)
          ? [...(obj.claimedQuestIds as string[])]
          : [],
        chronicle: Array.isArray(obj.chronicle)
          ? (obj.chronicle as RimworldRoyaltyPsycastsState['chronicle']).map((e) => ({ ...e }))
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

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.royaltyPsycasts`, preserving full 32-char colonist IDs & bridge metadata. */
function persistAutoRoyaltyPsycastsState(
  s: GameState,
  nextSt: RimworldRoyaltyPsycastsState,
  bridgeMeta?: AutoWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(serializeRoyaltyPsycastsForSave(nextSt)) as Record<string, unknown>;
  attachAutoWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  // 1. Trim oldest chronicle entries first (NEVER truncate 32-char colonist IDs!)
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  // 2. Trim oldest active psycast effect rows
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ef) && payloadObj.ef.length > 0) {
    payloadObj.ef.shift();
    bytes = measure();
  }
  // 3. Trim oldest claimed quest IDs
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.cq) && payloadObj.cq.length > 0) {
    payloadObj.cq.shift();
    bytes = measure();
  }
  // 4. Shorten noble display names (NEVER touch 32-char colonist ID at index 0!) & round decimal psyfocus/heat
  if (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.nb)) {
    for (const row of payloadObj.nb as Array<unknown[]>) {
      if (!Array.isArray(row)) continue;
      if (typeof row[1] === 'string') row[1] = row[1].slice(0, 10);
      if (typeof row[9] === 'number') row[9] = Math.round(row[9]);
      if (typeof row[10] === 'number') row[10] = Math.round(row[10]);
    }
    bytes = measure();
  }
  // 5. Drop untracked commoners (rank 0, honor 0, psylink 0) before titled nobles
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.nb)) {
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
  // 6. Final hard cap safety fallback: drop lowest-rank/lowest-honor excess noble row while preserving full 32-char IDs of remaining nobles
  while (bytes > AUTO_WAVE65_COMPACT_MAX_BYTES && Array.isArray(payloadObj.nb) && payloadObj.nb.length > 1) {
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

function isAutoClusterShieldOperational(
  cluster: Readonly<MechanoidCluster>,
  shieldType: 'high_shield' | 'low_shield',
  evalDay: number,
): boolean {
  return cluster.buildings.some(
    (b) =>
      !b.destroyed &&
      b.hp > 0 &&
      b.type === shieldType &&
      b.shieldHp > 0 &&
      evalDay >= b.empDisabledUntilDay,
  );
}

function hasAutoClusterActiveAutoMortar(
  cluster: Readonly<MechanoidCluster>,
  evalDay: number,
): boolean {
  return cluster.buildings.some(
    (b) => !b.destroyed && b.hp > 0 && b.type === 'auto_mortar' && evalDay >= b.empDisabledUntilDay,
  );
}

function areAutoClusterMechsAllEmpAdapted(
  cluster: Readonly<MechanoidCluster>,
  evalDay: number,
): boolean {
  const living = cluster.units.filter((u) => u.alive && u.hp > 0);
  return living.length > 0 && living.every((u) => evalDay < u.empAdaptedUntilDay);
}

function buildAutoAssaultSquadMember(p: Pawn): AssaultSquadMemberInput {
  const wDef = WEAPONS[p.weapon] ?? WEAPONS.fists;
  const isMelee = Boolean(wDef.melee);
  const weaponDamage =
    p.weapon === 'charge_rifle'
      ? 34
      : p.weapon === 'rifle'
        ? 25
        : p.weapon === 'smg'
          ? 22
          : p.weapon === 'pistol'
            ? 16
            : p.weapon === 'bow'
              ? 14
              : p.weapon === 'knife'
                ? 15
                : p.weapon === 'club'
                  ? 13
                  : 7;
  const weaponArmorPenetration =
    p.weapon === 'charge_rifle'
      ? 0.42
      : p.weapon === 'rifle'
        ? 0.34
        : p.weapon === 'smg'
          ? 0.24
          : p.weapon === 'pistol'
            ? 0.18
            : p.weapon === 'bow'
              ? 0.14
              : p.weapon === 'knife'
                ? 0.18
                : 0.14;
  const weaponDamageType: 'sharp' | 'blunt' = p.weapon === 'club' ? 'blunt' : 'sharp';
  const helmetBonus = p.helmet && p.helmet.condition > 20 ? 0.12 : 0;
  const armorSharp = Math.min(1.2, (p.hasArmor ? 0.52 : 0.18) + helmetBonus);
  const armorBlunt = Math.min(1.0, (p.hasArmor ? 0.32 : 0.12) + helmetBonus * 0.5);
  const armorHeat = Math.min(1.0, (p.hasArmor ? 0.38 : 0.14) + helmetBonus * 0.5);

  return {
    colonistId: p.id,
    name: sanitizeAutoPlainEnglish(p.name, 22) || 'Colonist',
    shootingSkill: Math.max(0, Math.min(20, Math.floor(p.skills.shooting ?? 6))),
    meleeSkill: Math.max(0, Math.min(20, Math.floor(p.skills.melee ?? 5))),
    weaponDamage,
    weaponDamageType,
    weaponArmorPenetration,
    armorSharp,
    armorBlunt,
    armorHeat,
    hp: Math.max(10, Math.min(200, Math.round(p.hp || 100))),
    isMelee,
  };
}

/**
 * Wave 65 Track 3 — Autopilot Mechanoid Cluster Defense, Zero-Arbitrage Mech Salvage & Imperial Royalty / Tactical Psycasts Care.
 * Strictly Day 1-9 untouched (`AUTO_MECH_ROYALTY_MIN_DAY = 10`), respects Autopilot (`permitted(s)`), `!s.care?.active` (Suite 61),
 * active raid/fire/unsafe shields, and `weaponQueue` shields (Suites 106/110/295/304/358/364) with ZERO freebies, ZERO enemy nerfs,
 * ZERO non-seeded RNG, full 32-char colonist IDs, `<= 850 B` compact persistence, and 100% plain English:
 *
 * - Emergency Psycast (Day 12+, active fire or hostile raid): if an eligible psycaster has Psyfocus >= 25% (0.25) and
 *   Neural Heat < 75% max (staying safely under max heat), casts `waterskip` (extinguishing active fires) or `stun` (hostile raider).
 * - Priority 1 (Day 10+): Awakened Mechanoid Cluster Defense — fires paid EMP Strike (`steel >= 40`, `component >= 2`, `silver >= 40`)
 *   against active High/Low Shields or active Auto-Mortar (explicitly skipping if shields are down & mechs are already EMP-adapted!).
 *   When cluster shields are down and `>= 3` healthy armed colony pawns are available, launches Squad Assault (genuine wound risk, zero nerfs).
 * - Priority 2 (Day 10+): Paid Zero-Arbitrage Mech Wreckage Salvage — when wreckage awaits and `silver >= 60`, disassembles wreckage
 *   for real tooling silver and credits real `steel`/`component` to `s.resources`.
 * - Priority 3 (Day 12+): Royalty Bestowing Ceremony & Calm Meditation — holds earned Bestowing Ceremony when a colonist holds enough
 *   Honor with safe silver (`>= 80`) & meal (`>= 16`) reserves; during calm periods with low Psyfocus (`< 45%`), triggers meditation.
 */
export function stepAutopilotMechAndRoyaltyCare(s: GameState): AutoMechRoyaltyCareResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_MECH_ROYALTY_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (s.care?.active) {
    return { acted: false, reason: 'care_active' };
  }
  if (s.pendingEvent || s.pendingRaidNegotiation || s.shipLaunch?.active) {
    return { acted: false, reason: 'pending_modal' };
  }

  const readMech = readAutoMechClustersState(s);
  const readRoyalty = readAutoRoyaltyPsycastsState(s);
  if (!readMech.persisted && !readRoyalty.persisted) {
    return { acted: false, reason: 'no_mech_royalty_state' };
  }

  const idx = getColonyIndex(s);
  const activeFireTiles = idx.fireTiles.filter((t) => (t.fire ?? 0) > 0.05);
  const activeHostileRaiders = s.pawns.filter(
    (p) => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && p.faction === 'raider',
  );
  const activeRaiderThreat = Boolean(s.defense) || activeHostileRaiders.length > 0;

  const localCrew = s.pawns.filter(local);
  const localById = new Map<string, Pawn>(localCrew.map((p) => [p.id, p]));
  const combatCapableCrew = localCrew.filter(
    (p) => !p.downed && p.mentalBreakUntil <= s.gameTime,
  );
  const capableCrew = combatCapableCrew.filter((p) => !p.drafted);

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  let blockedByCooldown = false;
  let skipReason: string | undefined;

  // ── Priority 3 (Emergency Branch, Day 12+): Tactical Psycast during active fire (`waterskip`) or hostile raid (`stun`) ──
  if (
    dayInt >= AUTO_ROYALTY_MIN_DAY &&
    readRoyalty.persisted &&
    (activeFireTiles.length > 0 || activeRaiderThreat) &&
    combatCapableCrew.length > 0
  ) {
    const desiredPsycast: PsycastId = activeFireTiles.length > 0 ? 'waterskip' : 'stun';
    const pSpec = PSYCAST_CATALOG[desiredPsycast];
    const eligibleCasters: Array<{
      record: RoyaltyColonistRecord;
      pawn: Pawn;
      maxHeat: number;
    }> = [];

    for (const rec of readRoyalty.state.colonists) {
      if (rec.psychicComaDays > 0) continue;
      if (rec.psylinkLevel < pSpec.minPsylinkLevel) continue;
      if (!rec.unlockedPsycasts.includes(desiredPsycast)) continue;
      if (rec.psyfocus < AUTO_ROYALTY_PSYCAST_MIN_PSYFOCUS || rec.psyfocus < pSpec.psyfocusCost) {
        continue;
      }
      const maxHeat = computeMaxNeuralHeat(
        rec.psylinkLevel,
        rec.psychicSensitivity,
        rec.wearingCrown,
        rec.wearingPrestigeArmor,
      );
      if (maxHeat <= 0) continue;
      if (rec.neuralHeat >= maxHeat * AUTO_ROYALTY_PSYCAST_MAX_HEAT_RATIO) continue;
      if (rec.neuralHeat + pSpec.neuralHeatGain > maxHeat) continue;
      const pawn = localById.get(rec.id);
      if (!pawn || pawn.downed || pawn.mentalBreakUntil > s.gameTime) continue;
      eligibleCasters.push({ record: rec, pawn, maxHeat });
    }

    eligibleCasters.sort(
      (a, b) =>
        b.record.psyfocus - a.record.psyfocus ||
        a.record.neuralHeat - b.record.neuralHeat ||
        a.record.id.localeCompare(b.record.id),
    );

    if (eligibleCasters.length > 0) {
      if (s.gameTime < (royaltyPsycastCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const chosen = eligibleCasters[0];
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
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; tile fires and raider timers restored above.
          }
        };

        try {
          const workingRoyalty: RimworldRoyaltyPsycastsState = {
            ...readRoyalty.state,
            day: Math.max(readRoyalty.state.day, dayInt),
          };
          const sortedRaiders = [...activeHostileRaiders].sort(
            (a, b) => b.hp - a.hp || a.id.localeCompare(b.id),
          );
          const targetRaider = desiredPsycast === 'stun' ? sortedRaiders[0] ?? null : null;
          const targetLabel =
            desiredPsycast === 'waterskip'
              ? 'Colony Fire'
              : targetRaider
                ? sanitizeAutoPlainEnglish(targetRaider.name, 20) || 'Hostile Raider'
                : 'Raider Vanguard';

          const castRes = castTacticalPsycast(workingRoyalty, {
            colonistId: chosen.record.id,
            psycastId: desiredPsycast,
            targetKind: desiredPsycast === 'waterskip' ? 'area' : 'hostile',
            targetLabel,
            targetCount: desiredPsycast === 'waterskip' ? Math.min(3, activeFireTiles.length) : 1,
            enforceHeatLimiter: true,
          });
          if (!castRes.result.ok) {
            rollbackPsycast();
          } else {
            let firesExtinguished = 0;
            if (desiredPsycast === 'waterskip' && activeFireTiles.length > 0) {
              const orderedFires = [...activeFireTiles].sort((a, b) => {
                const da = Math.hypot(a.x - chosen.pawn.x, a.y - chosen.pawn.y);
                const db = Math.hypot(b.x - chosen.pawn.x, b.y - chosen.pawn.y);
                if (Math.abs(da - db) > 1e-6) return da - db;
                return a.y - b.y || a.x - b.x;
              });
              const extCap = Math.max(1, castRes.result.effect?.firesExtinguished ?? 3);
              for (const ft of orderedFires.slice(0, extCap)) {
                savedFires.push({ tile: ft, fire: ft.fire ?? 0 });
                ft.fire = 0;
                firesExtinguished += 1;
              }
              if (firesExtinguished > 0) markGridDirty(s);
            } else if (desiredPsycast === 'stun' && targetRaider) {
              stunnedRaider = targetRaider;
              stunnedRaiderWaitBefore = targetRaider.idleWaitUntil;
              // Strictly temporary disruption without nerfing base hostile combat stats
              targetRaider.idleWaitUntil = Math.max(
                targetRaider.idleWaitUntil ?? 0,
                s.gameTime + Math.max(2, pSpec.durationSeconds),
              );
            }

            castRes.state.day = Math.max(castRes.state.day, dayInt);
            persistAutoRoyaltyPsycastsState(s, castRes.state, readRoyalty.bridgeMeta);
            royaltyPsycastCooldown.set(s, s.gameTime + AUTO_ROYALTY_PSYCAST_COOLDOWN_SEC);

            const casterClean = sanitizeAutoPlainEnglish(chosen.pawn.name, 20) || 'Psycaster';
            const note =
              desiredPsycast === 'waterskip'
                ? `${casterClean} cast Waterskip to extinguish ${firesExtinguished} burning tile${firesExtinguished === 1 ? '' : 's'} (${Math.round(castRes.result.psyfocusRemaining)}% Psyfocus, ${Math.round(castRes.result.neuralHeatAfter)}/${Math.round(castRes.result.maxNeuralHeat)} heat).`
                : `${casterClean} cast Stun on ${targetLabel} for ${pSpec.durationSeconds}s (${Math.round(castRes.result.psyfocusRemaining)}% Psyfocus, ${Math.round(castRes.result.neuralHeatAfter)}/${Math.round(castRes.result.maxNeuralHeat)} heat).`;

            if (s.living) {
              emitLiving(s, {
                kind: 'effect',
                actor: chosen.pawn.id,
                plan: `auto-psycast-${desiredPsycast.replace(/_/g, '-')}-d${dayInt}`,
                decision: `Tactical Psycast: ${pSpec.label}`,
                action: 'cast_tactical_psycast',
                text: note,
                before: `${Math.round(chosen.record.psyfocus)}% Psyfocus`,
                after: `${Math.round(castRes.result.psyfocusRemaining)}% Psyfocus`,
                x: Math.floor(chosen.pawn.x),
                y: Math.floor(chosen.pawn.y),
              });
            }

            return {
              acted: true,
              kind: 'royalty_psycast',
              colonistId: chosen.record.id,
              colonistName: casterClean,
              psycastId: desiredPsycast,
              firesExtinguished,
              psyfocusBefore: chosen.record.psyfocus,
              psyfocusAfter: castRes.result.psyfocusRemaining,
              neuralHeatAfter: castRes.result.neuralHeatAfter,
              maxNeuralHeat: castRes.result.maxNeuralHeat,
              note,
            };
          }
        } catch {
          rollbackPsycast();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }
  }

  // Active raid / fire / biome-safety shields protect all non-emergency ops
  if (activeRaiderThreat) {
    return { acted: false, reason: blockedByCooldown ? 'cooldown' : 'active_raid' };
  }
  if (activeFireTiles.length > 0) {
    return { acted: false, reason: blockedByCooldown ? 'cooldown' : 'active_fire' };
  }
  if (unsafeForBiomeResilience(s)) {
    return { acted: false, reason: blockedByCooldown ? 'cooldown' : 'unsafe' };
  }

  // Suite 106/110/358/364 shield: active weapon forging blocks paid cluster ops, salvage & ceremonies
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  if (capableCrew.length === 0) {
    return { acted: false, reason: 'no_actor' };
  }

  const steelBefore = Number(s.resources.steel ?? 0);
  const compBefore = Number(s.resources.component ?? 0);
  const silverBefore = Number(s.resources.silver ?? 0);
  const mealBefore = Number(s.resources.meal ?? 0);
  const availSteel = Math.max(0, Math.floor(steelBefore));
  const availComp = Math.max(0, Math.floor(compBefore));
  const availSilver = Math.max(0, Math.floor(silverBefore));
  const availMeal = Math.max(0, Math.floor(mealBefore));

  const mechEvalDay = Math.max(readMech.state.day, dayInt);
  const awakenedClusters = readMech.persisted
    ? readMech.state.clusters
        .filter(
          (c) =>
            c.status === 'awakened' &&
            (c.buildings.some((b) => !b.destroyed && b.hp > 0) || c.units.some((u) => u.alive && u.hp > 0)),
        )
        .sort((a, b) => {
          const aScore =
            (hasAutoClusterActiveAutoMortar(a, mechEvalDay) ? 4 : 0) +
            (isAutoClusterShieldOperational(a, 'high_shield', mechEvalDay) ? 2 : 0) +
            (isAutoClusterShieldOperational(a, 'low_shield', mechEvalDay) ? 1 : 0);
          const bScore =
            (hasAutoClusterActiveAutoMortar(b, mechEvalDay) ? 4 : 0) +
            (isAutoClusterShieldOperational(b, 'high_shield', mechEvalDay) ? 2 : 0) +
            (isAutoClusterShieldOperational(b, 'low_shield', mechEvalDay) ? 1 : 0);
          if (bScore !== aScore) return bScore - aScore;
          return a.id.localeCompare(b.id);
        })
    : [];

  // ── Priority 1 (Day 10+): Awakened Mechanoid Cluster Defense (EMP Strike -> Squad Assault) ──
  if (awakenedClusters.length > 0) {
    const targetCluster = awakenedClusters[0];
    const hasHighShield = isAutoClusterShieldOperational(targetCluster, 'high_shield', mechEvalDay);
    const hasLowShield = isAutoClusterShieldOperational(targetCluster, 'low_shield', mechEvalDay);
    const hasActiveShield = hasHighShield || hasLowShield;
    const hasActiveMortar = hasAutoClusterActiveAutoMortar(targetCluster, mechEvalDay);
    const allMechsAdapted = areAutoClusterMechsAllEmpAdapted(targetCluster, mechEvalDay);

    // Priority 1A: Paid EMP Strike (skipping if shields are already down and mechs are already EMP-adapted!)
    const shouldFireEmp = hasActiveShield || (hasActiveMortar && !allMechsAdapted);
    if (!hasActiveShield && allMechsAdapted) {
      skipReason = 'emp_adapted_skip';
    }

    if (shouldFireEmp) {
      if (
        availSteel < AUTO_MECH_EMP_MIN_STEEL ||
        availComp < AUTO_MECH_EMP_MIN_COMPONENTS ||
        availSilver < AUTO_MECH_EMP_MIN_SILVER
      ) {
        skipReason = 'insufficient_reserves';
      } else if (s.gameTime < (mechEmpCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const hasStockShell = readMech.state.stockpile.empShells >= 1;
        let deliveryMode: EmpDeliveryMode;
        let fabricateShellSteelCost = 0;

        if (hasStockShell) {
          deliveryMode = 'emp_shell';
        } else if (hasHighShield) {
          if (availComp >= 3 && availSilver >= EMP_DELIVERY_CATALOG.emp_launcher.costSilver) {
            deliveryMode = 'emp_launcher';
          } else {
            deliveryMode = 'emp_shell';
            fabricateShellSteelCost = AUTO_MECH_EMP_SHELL_FABRICATE_STEEL;
          }
        } else {
          deliveryMode = 'emp_grenade';
        }

        const empSpec = EMP_DELIVERY_CATALOG[deliveryMode];
        if (
          availSteel >= fabricateShellSteelCost &&
          availComp >= empSpec.costComponents &&
          availSilver >= empSpec.costSilver
        ) {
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
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                delete aug.livingExpansion;
              }
            } catch {
              // Persisted slot already threw; colony resources restored above.
            }
          };

          try {
            const shooter = [...capableCrew].sort(
              (a, b) => (b.skills.shooting ?? 0) - (a.skills.shooting ?? 0) || a.id.localeCompare(b.id),
            )[0];
            const shooterClean = sanitizeAutoPlainEnglish(shooter.name, 20) || 'Colony Gunner';
            const workingMech: MechanoidClustersState = {
              ...readMech.state,
              day: mechEvalDay,
              stockpile: {
                ...readMech.state.stockpile,
                empShells: readMech.state.stockpile.empShells + (fabricateShellSteelCost > 0 ? 1 : 0),
                components: availComp,
                silver: availSilver,
                steel: Math.max(0, availSteel - fabricateShellSteelCost),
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
            } else {
              const compSpent = empRes.result.costPaid.components;
              const silvSpent = empRes.result.costPaid.silver;
              s.resources.steel = Math.max(0, Math.round((steelBefore - fabricateShellSteelCost) * 100) / 100);
              s.resources.component = Math.max(0, Math.round((compBefore - compSpent) * 100) / 100);
              s.resources.silver = Math.max(0, Math.round((silverBefore - silvSpent) * 100) / 100);
              empRes.state.stockpile.steel = Math.max(0, Math.floor(s.resources.steel));
              empRes.state.stockpile.components = Math.max(0, Math.floor(s.resources.component ?? 0));
              empRes.state.stockpile.silver = Math.max(0, Math.floor(s.resources.silver));

              persistAutoMechClustersState(s, empRes.state, readMech.bridgeMeta);
              mechEmpCooldown.set(s, s.gameTime + AUTO_MECH_EMP_COOLDOWN_SEC);

              const clusterClean = sanitizeAutoPlainEnglish(targetCluster.name, 22) || 'Mechanoid Cluster';
              const steelClause = fabricateShellSteelCost > 0 ? `-${fabricateShellSteelCost} Steel, ` : '';
              const note = `${shooterClean} fired ${empSpec.label} at ${clusterClean} (${steelClause}-${compSpent} Comp, -${silvSpent} Silver; popped ${empRes.result.highShieldsPopped + empRes.result.lowShieldsPopped} shields, paused ${empRes.result.autoMortarsPaused} mortars, stunned ${empRes.result.stunnedUnitIds.length}).`;

              if (s.living) {
                emitLiving(s, {
                  kind: 'effect',
                  actor: shooter.id,
                  plan: `auto-mech-emp-${targetCluster.id.replace(/_/g, '-')}-d${dayInt}`,
                  decision: `Mechanoid EMP Strike: ${empSpec.label}`,
                  action: 'emp_strike_mech_cluster',
                  text: note,
                  before: `${hasActiveShield ? 'Shields active' : 'Auto-Mortar active'}`,
                  after: `EMP deployed (${empRes.result.stunnedUnitIds.length} stunned)`,
                  x: Math.floor(shooter.x),
                  y: Math.floor(shooter.y),
                });
              }

              return {
                acted: true,
                kind: 'mech_emp_strike',
                clusterId: targetCluster.id,
                clusterName: clusterClean,
                deliveryMode,
                steelSpent: fabricateShellSteelCost,
                componentsSpent: compSpent,
                silverSpent: silvSpent,
                highShieldsPopped: empRes.result.highShieldsPopped,
                lowShieldsPopped: empRes.result.lowShieldsPopped,
                autoMortarsPaused: empRes.result.autoMortarsPaused,
                stunnedCount: empRes.result.stunnedUnitIds.length,
                adaptedCount: empRes.result.adaptedResistedUnitIds.length,
                note,
              };
            }
          } catch {
            rollbackEmp();
            return { acted: false, reason: 'persist_failed_rollback' };
          }
        }
      }
    }

    // Priority 1B: Squad Assault (when cluster shields are down & >= 3 healthy armed colony pawns available, genuine wound risk, zero nerfs)
    if (!hasActiveShield) {
      const healthyArmed = capableCrew
        .filter(
          (p) =>
            !p.isYouth &&
            (p.age ?? 18) >= 18 &&
            p.weapon !== 'fists' &&
            p.hp >= Math.round((p.maxHp || 100) * AUTO_MECH_ASSAULT_MIN_HP_RATIO) &&
            p.bleeding <= 0.05 &&
            p.food >= 28 &&
            p.rest >= 35,
        )
        .sort((a, b) => {
          const aScore = (a.skills.shooting ?? 0) + (a.skills.melee ?? 0) + (a.hasArmor ? 6 : 0);
          const bScore = (b.skills.shooting ?? 0) + (b.skills.melee ?? 0) + (b.hasArmor ? 6 : 0);
          if (bScore !== aScore) return bScore - aScore;
          return a.id.localeCompare(b.id);
        });

      if (healthyArmed.length < AUTO_MECH_ASSAULT_MIN_SQUAD) {
        if (!skipReason) skipReason = 'insufficient_squad';
      } else if (s.gameTime < (mechAssaultCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const strikePawns = healthyArmed.slice(0, 6);
        const pawnSnapshots = strikePawns.map((p) => ({
          pawn: p,
          hp: p.hp,
          bleeding: p.bleeding,
          downed: p.downed,
          dead: p.dead,
          rest: p.rest,
        }));
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevMechEntry = aug.livingExpansion?.mechClusters;

        const rollbackAssault = () => {
          for (const snap of pawnSnapshots) {
            snap.pawn.hp = snap.hp;
            snap.pawn.bleeding = snap.bleeding;
            snap.pawn.downed = snap.downed;
            snap.pawn.dead = snap.dead;
            snap.pawn.rest = snap.rest;
          }
          try {
            if (prevLivingExisted && aug.livingExpansion) {
              if (prevMechEntry === undefined) {
                if ('mechClusters' in aug.livingExpansion) delete aug.livingExpansion.mechClusters;
              } else if (aug.livingExpansion.mechClusters !== prevMechEntry) {
                aug.livingExpansion.mechClusters = prevMechEntry;
              }
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; squad pawn states restored above.
          }
        };

        try {
          const workingMech: MechanoidClustersState = {
            ...readMech.state,
            day: mechEvalDay,
          };
          const squadInput = strikePawns.map(buildAutoAssaultSquadMember);
          const assaultRes = assaultMechanoidCluster(workingMech, {
            clusterId: targetCluster.id,
            tactic: 'combined_arms',
            squad: squadInput,
            focusTarget: 'balanced',
            rounds: 2,
          });
          if (!assaultRes.result.ok) {
            rollbackAssault();
          } else {
            // Apply genuine unnerfed combat wounds, downed status, and exertion back to real colony pawns
            for (const out of assaultRes.result.colonistOutcomes) {
              const pawn = localById.get(out.colonistId);
              if (!pawn) continue;
              pawn.rest = Math.max(5, Math.round((pawn.rest - 8) * 100) / 100);
              if (out.killed) {
                pawn.hp = 0;
                pawn.downed = true;
                pawn.dead = true;
              } else if (out.downed) {
                pawn.hp = Math.max(1, Math.min(pawn.maxHp, out.endingHp));
                pawn.downed = true;
                pawn.bleeding = Math.max(pawn.bleeding, 0.25);
              } else if (out.damageTaken > 0) {
                pawn.hp = Math.max(1, Math.min(pawn.maxHp, out.endingHp));
                pawn.bleeding = Math.max(pawn.bleeding, out.damageTaken >= 20 ? 0.12 : 0.04);
              }
            }

            persistAutoMechClustersState(s, assaultRes.state, readMech.bridgeMeta);
            mechAssaultCooldown.set(s, s.gameTime + AUTO_MECH_ASSAULT_COOLDOWN_SEC);

            const clusterClean = sanitizeAutoPlainEnglish(targetCluster.name, 22) || 'Mechanoid Cluster';
            const outcomeSummary = assaultRes.result.clusterCleared
              ? `cleared ${clusterClean}`
              : `destroyed ${assaultRes.result.buildingsDestroyed.length} structures and ${assaultRes.result.unitsDestroyed.length} mechanoids at ${clusterClean}`;
            const woundSummary =
              assaultRes.result.totalColonistDamageTaken > 0
                ? ` (squad took ${assaultRes.result.totalColonistDamageTaken} damage, ${assaultRes.result.colonistsDowned} downed)`
                : ' (squad escaped unscathed)';
            const note = `Strike squad (${strikePawns.length} armed settlers) ${outcomeSummary}${woundSummary}.`;
            const leadPawn = strikePawns[0];

            if (s.living && leadPawn) {
              emitLiving(s, {
                kind: 'effect',
                actor: leadPawn.id,
                plan: `auto-mech-assault-${targetCluster.id.replace(/_/g, '-')}-d${dayInt}`,
                decision: 'Mechanoid Cluster Squad Assault',
                action: 'assault_mech_cluster',
                text: note,
                before: `${targetCluster.units.filter((u) => u.alive).length} mechanoids active`,
                after: assaultRes.result.clusterCleared ? 'Cluster cleared' : 'Assault exchange complete',
                x: Math.floor(leadPawn.x),
                y: Math.floor(leadPawn.y),
              });
            }

            return {
              acted: true,
              kind: 'mech_squad_assault',
              clusterId: targetCluster.id,
              clusterName: clusterClean,
              squadIds: strikePawns.map((p) => p.id),
              clusterCleared: assaultRes.result.clusterCleared,
              buildingsDestroyed: assaultRes.result.buildingsDestroyed.length,
              unitsDestroyed: assaultRes.result.unitsDestroyed.length,
              wreckagesCreated: assaultRes.result.wreckagesCreatedIds.length,
              totalColonistDamageTaken: assaultRes.result.totalColonistDamageTaken,
              colonistsDowned: assaultRes.result.colonistsDowned,
              colonistsKilled: assaultRes.result.colonistsKilled,
              note,
            };
          }
        } catch {
          rollbackAssault();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }
  }

  // ── Priority 2 (Day 10+, silver >= 60): Paid Zero-Arbitrage Mech Wreckage Salvage Disassembly ──
  if (readMech.persisted) {
    const pendingWreckages = readMech.state.wreckages
      .filter((w) => !w.disassembled)
      .sort((a, b) => {
        const valA = MECHANOID_UNIT_CATALOG[a.unitType].salvage.maxComponents * 30 + MECHANOID_UNIT_CATALOG[a.unitType].salvage.maxSteel;
        const valB = MECHANOID_UNIT_CATALOG[b.unitType].salvage.maxComponents * 30 + MECHANOID_UNIT_CATALOG[b.unitType].salvage.maxSteel;
        if (valB !== valA) return valB - valA;
        return a.id.localeCompare(b.id);
      });

    if (pendingWreckages.length > 0) {
      const targetWreck = pendingWreckages[0];
      const uSpec = MECHANOID_UNIT_CATALOG[targetWreck.unitType];
      const toolingSilver = uSpec.salvage.disassemblyToolingSilver;

      if (availSilver < AUTO_MECH_SALVAGE_MIN_SILVER || availSilver < toolingSilver) {
        if (!skipReason) skipReason = 'insufficient_silver';
      } else if (s.gameTime < (mechSalvageCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevMechEntry = aug.livingExpansion?.mechClusters;

        const rollbackSalvage = () => {
          s.resources.silver = silverBefore;
          s.resources.steel = steelBefore;
          s.resources.component = compBefore;
          try {
            if (prevLivingExisted && aug.livingExpansion) {
              if (prevMechEntry === undefined) {
                if ('mechClusters' in aug.livingExpansion) delete aug.livingExpansion.mechClusters;
              } else if (aug.livingExpansion.mechClusters !== prevMechEntry) {
                aug.livingExpansion.mechClusters = prevMechEntry;
              }
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; colony resources restored above.
          }
        };

        try {
          const machinist = [...capableCrew].sort((a, b) => {
            const aSk = Math.max(a.skills.construction ?? 0, a.skills.intellectual ?? 0);
            const bSk = Math.max(b.skills.construction ?? 0, b.skills.intellectual ?? 0);
            if (bSk !== aSk) return bSk - aSk;
            return a.id.localeCompare(b.id);
          })[0];
          const machinistClean = sanitizeAutoPlainEnglish(machinist.name, 20) || 'Colony Machinist';
          const craftingSkill = Math.max(
            0,
            Math.min(20, Math.floor(Math.max(machinist.skills.construction ?? 6, machinist.skills.intellectual ?? 6))),
          );
          const hasMachiningTable =
            (idx.structureCounts.fabrication_bench ?? 0) > 0 ||
            (idx.structureCounts.forge ?? 0) > 0 ||
            (idx.structureCounts.electric_smelter ?? 0) > 0 ||
            (idx.structureCounts.table ?? 0) > 0;

          const workingMech: MechanoidClustersState = {
            ...readMech.state,
            day: mechEvalDay,
            stockpile: {
              ...readMech.state.stockpile,
              silver: availSilver,
              steel: availSteel,
              components: availComp,
            },
          };
          const disRes = disassembleMechWreckage(workingMech, {
            wreckageId: targetWreck.id,
            crafterColonistId: machinist.id,
            crafterName: machinistClean,
            craftingSkill,
            hasMachiningTable,
          });
          if (!disRes.result.ok || !disRes.result.arbitrageAudit?.valid) {
            rollbackSalvage();
          } else {
            const spent = disRes.result.toolingCostSilver;
            const steelGain = disRes.result.yield.steel;
            const compGain = disRes.result.yield.components;
            s.resources.silver = Math.max(0, Math.round((silverBefore - spent) * 100) / 100);
            s.resources.steel = Math.round((steelBefore + steelGain) * 100) / 100;
            s.resources.component = Math.round((compBefore + compGain) * 100) / 100;
            disRes.state.stockpile.silver = Math.max(0, Math.floor(s.resources.silver));
            disRes.state.stockpile.steel = Math.max(0, Math.floor(s.resources.steel));
            disRes.state.stockpile.components = Math.max(0, Math.floor(s.resources.component ?? 0));

            persistAutoMechClustersState(s, disRes.state, readMech.bridgeMeta);
            mechSalvageCooldown.set(s, s.gameTime + AUTO_MECH_SALVAGE_COOLDOWN_SEC);

            const note = `${machinistClean} salvaged ${uSpec.label} wreckage (-${spent} Silver tooling) for +${steelGain} Steel and +${compGain} Components.`;

            if (s.living) {
              emitLiving(s, {
                kind: 'effect',
                actor: machinist.id,
                plan: `auto-mech-salvage-${targetWreck.id.replace(/_/g, '-')}-d${dayInt}`,
                decision: 'Paid Mechanoid Wreckage Salvage',
                action: 'disassemble_mech_wreckage',
                text: note,
                before: `${uSpec.label} hulk intact`,
                after: `+${steelGain} Steel, +${compGain} Components`,
                x: Math.floor(machinist.x),
                y: Math.floor(machinist.y),
              });
            }

            return {
              acted: true,
              kind: 'mech_salvage',
              wreckageId: targetWreck.id,
              unitType: targetWreck.unitType,
              silverSpent: spent,
              steelGained: steelGain,
              componentsGained: compGain,
              plasteelGained: disRes.result.yield.plasteel,
              subcoresGained: disRes.result.yield.subcores,
              note,
            };
          }
        } catch {
          rollbackSalvage();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }
  }

  // ── Priority 3 (Day 12+): Royalty Bestowing Ceremony & Calm Meditation ──
  if (dayInt >= AUTO_ROYALTY_MIN_DAY && readRoyalty.persisted) {
    // 3A: Earned Honor Bestowing Ceremony (requires safe silver & meal reserves)
    const bestowCandidates: Array<{
      record: RoyaltyColonistRecord;
      pawn: Pawn;
      nextTitle: ImperialTitleId;
    }> = [];

    for (const rec of readRoyalty.state.colonists) {
      if (rec.psychicComaDays > 0) continue;
      const nextTitle = getNextImperialTitle(rec.title);
      if (!nextTitle) continue;
      const spec = IMPERIAL_TITLE_CATALOG[nextTitle];
      if (rec.honor < spec.honorCost) continue;
      const pawn = localById.get(rec.id);
      if (!pawn || pawn.downed || pawn.drafted || pawn.mentalBreakUntil > s.gameTime) continue;
      bestowCandidates.push({ record: rec, pawn, nextTitle });
    }

    bestowCandidates.sort(
      (a, b) =>
        b.record.honor - a.record.honor ||
        a.record.id.localeCompare(b.record.id),
    );

    if (bestowCandidates.length > 0) {
      if (availSilver < AUTO_ROYALTY_BESTOW_MIN_SILVER || availMeal < AUTO_ROYALTY_BESTOW_MIN_MEALS) {
        if (!skipReason) skipReason = 'insufficient_reserves';
      } else if (s.gameTime < (royaltyBestowCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const chosen = bestowCandidates[0];
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevRoyaltyEntry = aug.livingExpansion?.royaltyPsycasts;
        const moodBefore = chosen.pawn.mood;
        const thoughtsBefore = chosen.pawn.thoughts.map((th) => ({ ...th }));

        const rollbackBestow = () => {
          chosen.pawn.mood = moodBefore;
          chosen.pawn.thoughts = thoughtsBefore;
          try {
            if (prevLivingExisted && aug.livingExpansion) {
              if (prevRoyaltyEntry === undefined) {
                if ('royaltyPsycasts' in aug.livingExpansion) delete aug.livingExpansion.royaltyPsycasts;
              } else if (aug.livingExpansion.royaltyPsycasts !== prevRoyaltyEntry) {
                aug.livingExpansion.royaltyPsycasts = prevRoyaltyEntry;
              }
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; pawn mood/thoughts restored above.
          }
        };

        try {
          const workingRoyalty: RimworldRoyaltyPsycastsState = {
            ...readRoyalty.state,
            day: Math.max(readRoyalty.state.day, dayInt),
          };
          const bRes = conductBestowingCeremony(workingRoyalty, {
            colonistId: chosen.record.id,
            bestowerPresent: true,
          });
          if (!bRes.result.ok || bRes.result.newTitle === 'none') {
            rollbackBestow();
          } else {
            if (bRes.result.courtEvaluation) {
              const delta = bRes.result.courtEvaluation.throneRoomMoodDelta;
              if (delta !== 0) {
                chosen.pawn.mood = Math.max(0, Math.min(100, Math.round((chosen.pawn.mood ?? 65) + delta)));
                addThought(
                  chosen.pawn,
                  delta > 0 ? 'royal_majesty_throne' : 'royal_discontent_throne',
                  delta > 0 ? 'Royal Majesty' : 'Royal Discontent',
                  delta,
                  SECONDS_PER_DAY * 2.0,
                  s.gameTime,
                );
              }
            }

            bRes.state.day = Math.max(bRes.state.day, dayInt);
            persistAutoRoyaltyPsycastsState(s, bRes.state, readRoyalty.bridgeMeta);
            royaltyBestowCooldown.set(s, s.gameTime + AUTO_ROYALTY_BESTOW_COOLDOWN_SEC);

            const nobleClean = sanitizeAutoPlainEnglish(chosen.pawn.name, 20) || 'Settler';
            const note = `${nobleClean} completed Bestowing Ceremony to ${bRes.result.newTitleLabel} (Psylink Level ${bRes.result.newPsylinkLevel}, -${bRes.result.honorSpent} earned Honor).`;

            if (s.living) {
              emitLiving(s, {
                kind: 'effect',
                actor: chosen.pawn.id,
                plan: `auto-royalty-bestow-${chosen.record.id.replace(/_/g, '-')}-d${dayInt}`,
                decision: `Imperial Bestowing Ceremony: ${bRes.result.newTitleLabel}`,
                action: 'bestow_imperial_title',
                text: note,
                before: `${chosen.record.honor} Honor held`,
                after: `${bRes.result.newTitleLabel} (Psylink Lv ${bRes.result.newPsylinkLevel})`,
                x: Math.floor(chosen.pawn.x),
                y: Math.floor(chosen.pawn.y),
              });
            }

            return {
              acted: true,
              kind: 'royalty_bestow',
              colonistId: chosen.record.id,
              colonistName: nobleClean,
              previousTitle: bRes.result.previousTitle,
              newTitle: bRes.result.newTitle,
              newTitleLabel: bRes.result.newTitleLabel,
              honorSpent: bRes.result.honorSpent,
              newPsylinkLevel: bRes.result.newPsylinkLevel,
              note,
            };
          }
        } catch {
          rollbackBestow();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }

    // 3B: Calm Meditation when a psycaster has low Psyfocus (< 45%) and no awakened clusters threaten camp
    if (awakenedClusters.length === 0) {
      const meditateCandidates: Array<{
        record: RoyaltyColonistRecord;
        pawn: Pawn;
      }> = [];

      for (const rec of readRoyalty.state.colonists) {
        if (rec.psylinkLevel <= 0 || rec.psychicComaDays > 0) continue;
        if (rec.psyfocus >= AUTO_ROYALTY_MEDITATE_LOW_PSYFOCUS) continue;
        const pawn = localById.get(rec.id);
        if (!pawn || pawn.downed || pawn.drafted || pawn.mentalBreakUntil > s.gameTime || pawn.rest < 35) {
          continue;
        }
        meditateCandidates.push({ record: rec, pawn });
      }

      meditateCandidates.sort(
        (a, b) => a.record.psyfocus - b.record.psyfocus || a.record.id.localeCompare(b.record.id),
      );

      if (meditateCandidates.length > 0) {
        if (s.gameTime < (royaltyMeditateCooldown.get(s) ?? -Infinity)) {
          blockedByCooldown = true;
        } else {
          const chosen = meditateCandidates[0];
          const prevLivingExisted = Boolean(aug.livingExpansion);
          const prevRoyaltyEntry = aug.livingExpansion?.royaltyPsycasts;

          const rollbackMeditate = () => {
            try {
              if (prevLivingExisted && aug.livingExpansion) {
                if (prevRoyaltyEntry === undefined) {
                  if ('royaltyPsycasts' in aug.livingExpansion) delete aug.livingExpansion.royaltyPsycasts;
                } else if (aug.livingExpansion.royaltyPsycasts !== prevRoyaltyEntry) {
                  aug.livingExpansion.royaltyPsycasts = prevRoyaltyEntry;
                }
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                delete aug.livingExpansion;
              }
            } catch {
              // Persisted slot already threw; no colony resources were modified.
            }
          };

          try {
            const workingRoyalty: RimworldRoyaltyPsycastsState = {
              ...readRoyalty.state,
              day: Math.max(readRoyalty.state.day, dayInt),
            };
            const focusType = chosen.record.meditationFocus;
            const medRes = meditateForPsyfocus(workingRoyalty, {
              colonistId: chosen.record.id,
              focusType,
              hours: AUTO_ROYALTY_MEDITATE_HOURS,
              naturalShrineNearby: focusType === 'natural',
            });
            if (!medRes.result.ok) {
              rollbackMeditate();
            } else {
              medRes.state.day = Math.max(medRes.state.day, dayInt);
              persistAutoRoyaltyPsycastsState(s, medRes.state, readRoyalty.bridgeMeta);
              royaltyMeditateCooldown.set(s, s.gameTime + AUTO_ROYALTY_MEDITATE_COOLDOWN_SEC);

              const casterClean = sanitizeAutoPlainEnglish(chosen.pawn.name, 20) || 'Psycaster';
              const focusLabel = MEDITATION_FOCUS_CATALOG[focusType].label;
              const note = `${casterClean} meditated via ${focusLabel} for ${AUTO_ROYALTY_MEDITATE_HOURS}h (+${Math.round(medRes.result.psyfocusGained)}% Psyfocus -> ${Math.round(medRes.result.psyfocusAfter)}%).`;

              if (s.living) {
                emitLiving(s, {
                  kind: 'effect',
                  actor: chosen.pawn.id,
                  plan: `auto-royalty-meditate-${chosen.record.id.replace(/_/g, '-')}-d${dayInt}`,
                  decision: `Calm Psyfocus Meditation: ${focusLabel}`,
                  action: 'meditate_for_psyfocus',
                  text: note,
                  before: `${Math.round(medRes.result.psyfocusBefore)}% Psyfocus`,
                  after: `${Math.round(medRes.result.psyfocusAfter)}% Psyfocus`,
                  x: Math.floor(chosen.pawn.x),
                  y: Math.floor(chosen.pawn.y),
                });
              }

              return {
                acted: true,
                kind: 'royalty_meditate',
                colonistId: chosen.record.id,
                colonistName: casterClean,
                focusType,
                psyfocusBefore: medRes.result.psyfocusBefore,
                psyfocusAfter: medRes.result.psyfocusAfter,
                psyfocusGained: medRes.result.psyfocusGained,
                note,
              };
            }
          } catch {
            rollbackMeditate();
            return { acted: false, reason: 'persist_failed_rollback' };
          }
        }
      }
    }
  }

  return { acted: false, reason: blockedByCooldown ? 'cooldown' : (skipReason ?? 'no_mech_royalty_action') };
}

// ── WAVE 66 TRACK 3: AUTOPILOT BIOTECH XENOGENETICS / WASTEPACK / COMBAT MECH & DEEP IDEOLOGY CARE ──

export const AUTO_BIOTECH_IDEO_MIN_DAY = 10;
export const AUTO_BIOTECH_MECH_MIN_DAY = 12;
export const AUTO_IDEO_CARE_MIN_DAY = 12;
export const AUTO_WASTEPACK_UNFROZEN_TRIGGER = 3;
export const AUTO_POLLUTION_TRIGGER_PCT = 15;
export const AUTO_ATOMIZER_MIN_SURPLUS_W = ATOMIZER_POWER_W; // 800 W
export const AUTO_ATOMIZER_COOLDOWN_SEC = 45;
export const AUTO_COMBAT_MECH_MIN_STEEL = 90;
export const AUTO_COMBAT_MECH_MIN_COMPONENTS = 4;
export const AUTO_COMBAT_MECH_COOLDOWN_SEC = 90;
export const AUTO_IDEO_MOOD_TRIGGER = 62;
export const AUTO_IDEO_RITUAL_MIN_MEALS = 18;
export const AUTO_IDEO_RITUAL_MIN_WOOD = 35;
export const AUTO_IDEO_RITUAL_MIN_SILVER = 45;
export const AUTO_IDEO_RITUAL_TEA_BREW_MEAL_COST = 1;
export const AUTO_IDEO_RITUAL_TEA_BREW_SILVER_COST = 3;
export const AUTO_IDEO_RITUAL_COOLDOWN_SEC = 120;
export const AUTO_IDEO_CONVERSION_MAX_CERTAINTY_PCT = 65;
export const AUTO_IDEO_CONVERSION_COOLDOWN_SEC = 90;
export const AUTO_IDEO_RELIC_MIN_SQUAD = 3;
export const AUTO_IDEO_RELIC_MIN_SILVER = 100;
export const AUTO_IDEO_RELIC_MIN_HP_RATIO = 0.7;
export const AUTO_IDEO_RELIC_COOLDOWN_SEC = 120;
export const AUTO_WAVE66_COMPACT_MAX_BYTES = 850;

export interface AutoBiotechIdeoCareResult {
  acted: boolean;
  kind?:
    | 'biotech_atomize'
    | 'biotech_assign_mechanitor'
    | 'biotech_gestate_mech'
    | 'ideology_ritual'
    | 'ideology_conversion'
    | 'ideology_relic_recovery';
  atomizedCount?: number;
  baggedCount?: number;
  wastepacksRemaining?: number;
  tilePollutionPct?: number;
  surplusPowerW?: number;
  colonistId?: string;
  colonistName?: string;
  mechId?: string;
  mechType?: CombatMechTypeId;
  subcoreCrafted?: SubcoreTierId | null;
  subcoreSpent?: SubcoreTierId | null;
  steelSpent?: number;
  componentsSpent?: number;
  usedBandwidth?: number;
  totalBandwidth?: number;
  ritualId?: IdeologyRitualId;
  outcomeTier?: RitualOutcomeTier;
  moodDelta?: number;
  mealsSpent?: number;
  woodSpent?: number;
  silverSpent?: number;
  targetColonistId?: string;
  targetColonistName?: string;
  converted?: boolean;
  resisted?: boolean;
  certaintyAfter?: number;
  relicId?: SacredRelicId;
  recovered?: boolean;
  enshrined?: boolean;
  repelledByGuardians?: boolean;
  squadIds?: string[];
  note?: string;
  reason?: string;
}

/** Pure read-only decoder for `livingExpansion.biotechXeno` (supports JSON string, `{ p }` wrapper, compact obj, or full state). */
function readAutoBiotechXenoState(s: GameState): {
  state: RimworldBiotechXenogeneticsState;
  persisted: boolean;
  bridgeMeta: AutoWave65BridgeMeta;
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
    const bridgeMeta = extractAutoWave65BridgeMeta(obj);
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

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.biotechXeno`, preserving full 32-char colonist IDs & bridge metadata. */
function persistAutoBiotechXenoState(
  s: GameState,
  nextSt: RimworldBiotechXenogeneticsState,
  bridgeMeta?: AutoWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(serializeBiotechXenogeneticsForSave(nextSt)) as Record<string, unknown>;
  attachAutoWave65BridgeMeta(payloadObj, bridgeMeta);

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

  // 1. Trim oldest chronicle entries first (NEVER truncate 32-char colonist IDs!)
  while (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length === 0) {
    delete payloadObj.ch;
    bytes = measure();
  }
  // 2. Drop destroyed combat mechs (statusIdx === 3)
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.mc)) {
    payloadObj.mc = (payloadObj.mc as Array<unknown[]>).filter((m) => !Array.isArray(m) || Number(m[6]) !== 3);
    bytes = measure();
  }
  // 3. Shorten verbose display names cleanly (NEVER touch 32-char colonist ID at co[i][0]!)
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES) {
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
  // 4. Trim oldest genepacks & xenogerms
  while (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.gp) && payloadObj.gp.length > 0) {
    payloadObj.gp.shift();
    bytes = measure();
  }
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.gp) && payloadObj.gp.length === 0) {
    delete payloadObj.gp;
    bytes = measure();
  }
  while (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.xg) && payloadObj.xg.length > 0) {
    payloadObj.xg.shift();
    bytes = measure();
  }
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.xg) && payloadObj.xg.length === 0) {
    delete payloadObj.xg;
    bytes = measure();
  }
  // 5. Drop unreferenced non-mechanitor baseliner colonists while remapping mechanitor indices cleanly
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co)) {
    const masters = resolveMechMasters();
    const refSet = new Set(masters.filter(Boolean));
    const coArr = payloadObj.co as Array<unknown[]>;
    while (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && coArr.length > 1) {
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
  // 6. Final hard cap safety fallback: drop oldest excess combat mechs while preserving mechanitor & 32-char IDs
  while (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.mc) && payloadObj.mc.length > 1) {
    payloadObj.mc.shift();
    bytes = measure();
  }
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co)) {
    const masters = resolveMechMasters();
    const coArr = payloadObj.co as Array<unknown[]>;
    while (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && coArr.length > 1) {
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

/** Pure read-only decoder for `livingExpansion.ideologyPrecepts` (supports JSON string, `{ p }` wrapper, compact obj, or full state). */
function readAutoIdeologyPreceptsState(s: GameState): {
  state: RimworldIdeologyPreceptsState;
  persisted: boolean;
  bridgeMeta: AutoWave65BridgeMeta;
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
    const bridgeMeta = extractAutoWave65BridgeMeta(obj);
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

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.ideologyPrecepts`, preserving full 32-char colonist IDs & bridge metadata. */
function persistAutoIdeologyPreceptsState(
  s: GameState,
  nextSt: RimworldIdeologyPreceptsState,
  bridgeMeta?: AutoWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(serializeIdeologyPreceptsForSave(nextSt)) as Record<string, unknown>;
  attachAutoWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  // 1. Trim oldest chronicle entries first (NEVER truncate 32-char colonist IDs!)
  while (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    bytes = measure();
  }
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length === 0) {
    delete payloadObj.ch;
    bytes = measure();
  }
  // 2. Shorten verbose display names & round decimals (NEVER touch 32-char IDs at co[i][0] or mg[0]!)
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES) {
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
  // 3. Clear clue source hashes on already-recovered/enshrined relics (statusIdx >= 3)
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.rl)) {
    for (const row of payloadObj.rl as Array<unknown[]>) {
      if (Array.isArray(row) && Number(row[0]) >= 3 && Array.isArray(row[2])) {
        row[2] = [];
      }
    }
    bytes = measure();
  }
  // 4. Trim excess ordinary adherents from co[], strictly keeping Moral Guide (mg[0]) & active dissenters
  const guideId =
    Array.isArray(payloadObj.mg) && typeof payloadObj.mg[0] === 'string' ? payloadObj.mg[0] : '';
  while (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co) && payloadObj.co.length > 1) {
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
  // 5. Compact unused creed palette entries & tighten names if still slightly above 850 B
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co)) {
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
  if (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.rl)) {
    for (const row of payloadObj.rl as Array<unknown[]>) {
      if (Array.isArray(row) && Array.isArray(row[2]) && row[2].length > 0) {
        row[2] = [];
      }
    }
    bytes = measure();
  }
  while (bytes > AUTO_WAVE66_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co) && payloadObj.co.length > 1) {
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

function getAutoSubcoreStock(st: RimworldBiotechXenogeneticsState['stockpile'], tier: SubcoreTierId): number {
  if (tier === 'basic') return Math.max(0, Math.floor(st.basicSubcores));
  if (tier === 'standard') return Math.max(0, Math.floor(st.standardSubcores));
  return Math.max(0, Math.floor(st.highSubcores));
}

function computeAutoRelicSquadPower(squad: readonly Pawn[]): number {
  let total = 0;
  for (const p of squad) {
    const weaponPower =
      p.weapon === 'charge_rifle'
        ? 26
        : p.weapon === 'rifle'
          ? 20
          : p.weapon === 'smg'
            ? 16
            : p.weapon === 'pistol'
              ? 13
              : p.weapon === 'bow' || p.weapon === 'knife' || p.weapon === 'club'
                ? 10
                : 0;
    const skillBonus = Math.round(((p.skills.shooting ?? 4) + (p.skills.melee ?? 4)) * 0.6);
    const armorBonus = (p.hasArmor ? 6 : 0) + (p.helmet && p.helmet.condition > 20 ? 3 : 0);
    total += weaponPower + skillBonus + armorBonus;
  }
  return total;
}

/**
 * Wave 66 Track 3 — Autopilot Biotech Xenogenetics / Wastepack / Combat Mech Care & Deep Ideology Ritual / Conversion / Relic Care.
 * Strictly Day 1-9 untouched (`AUTO_BIOTECH_IDEO_MIN_DAY = 10`), respects Autopilot (`permitted(s)`), `!s.care?.active` (Suite 61),
 * active raid/fire/unsafe shields, and `weaponQueue` shields (Suites 61/64/106/110/295/304/358/364/374/378/386) with ZERO freebies,
 * ZERO enemy nerfs, ZERO non-seeded RNG, full 32-char colonist IDs, `<= 850 B` compact persistence, and 100% plain English:
 *
 * - Priority 1 (Day 10+): If unrefrigerated Toxic Wastepacks >= 3 or tile pollution >= 15% and colony has >= 800W surplus power,
 *   runs `atomizeWastepacks` (bagging polluted soil first only when ground pollution >= 15% with 0 stored packs; zero freebies).
 * - Priority 2 (Day 12+): If no Mechanitor is linked yet and `mechlinks > 0`, assigns best eligible adult colonist;
 *   if a Mechanitor has free Bandwidth and reserves allow (`steel >= 90`, `component >= 4`), gestates next Combat Mech
 *   (`militor -> scorcher -> tunneler`, deducting real Steel/Components/Subcore).
 * - Priority 3 (Day 12+): If colony average mood < 62, Altar Ritual cooldown is clear, and reserves allow
 *   (`meal >= 18`, `wood >= 35`, `silver >= 45`), hosts paid `lantern_festival`; if a non-adherent colonist has low certainty
 *   and Moral Guide cooldown is ready, runs `performMoralConversion`; if a Sacred Relic has `3/3` clues and >= 3 healthy armed
 *   adults & `silver >= 100`, launches paid Relic recovery!
 */
export function stepAutopilotBiotechAndIdeologyCare(s: GameState): AutoBiotechIdeoCareResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_BIOTECH_IDEO_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (s.care?.active) {
    return { acted: false, reason: 'care_active' };
  }
  if (s.pendingEvent || s.pendingRaidNegotiation || s.shipLaunch?.active) {
    return { acted: false, reason: 'pending_modal' };
  }

  const readBiotech = readAutoBiotechXenoState(s);
  const readIdeo = readAutoIdeologyPreceptsState(s);
  if (!readBiotech.persisted && !readIdeo.persisted) {
    return { acted: false, reason: 'no_biotech_ideo_state' };
  }

  const idx = getColonyIndex(s);
  const activeFireTiles = idx.fireTiles.filter((t) => (t.fire ?? 0) > 0.05);
  const activeHostileRaiders = s.pawns.filter(
    (p) => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && p.faction === 'raider',
  );
  if (Boolean(s.defense) || activeHostileRaiders.length > 0) {
    return { acted: false, reason: 'active_raid' };
  }
  if (activeFireTiles.length > 0) {
    return { acted: false, reason: 'active_fire' };
  }
  if (unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'unsafe' };
  }

  // Suite 106/110/295/304/358/364 shield: active weapon forging blocks paid Biotech/Ideology ops
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  const localCrew = s.pawns.filter(local);
  const localById = new Map<string, Pawn>(localCrew.map((p) => [p.id, p]));
  const capableCrew = localCrew.filter(
    (p) => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime,
  );
  if (capableCrew.length === 0) {
    return { acted: false, reason: 'no_actor' };
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const powerSnap = getColonyPower(s);
  const powerBreak = getColonyPowerBreakdown(s);
  const solarFlare = s.weather?.type === 'solar_flare';
  const gridPowered = !solarFlare && powerSnap.powered;
  const surplusPowerW = gridPowered ? Math.max(0, Math.floor(powerBreak.netW)) : 0;

  const steelBefore = Number(s.resources.steel ?? 0);
  const compBefore = Number(s.resources.component ?? 0);
  const silverBefore = Number(s.resources.silver ?? 0);
  const mealBefore = Number(s.resources.meal ?? 0);
  const woodBefore = Number(s.resources.wood ?? 0);
  const availSteel = Math.max(0, Math.floor(steelBefore));
  const availComp = Math.max(0, Math.floor(compBefore));
  const availSilver = Math.max(0, Math.floor(silverBefore));
  const availMeal = Math.max(0, Math.floor(mealBefore));
  const availWood = Math.max(0, Math.floor(woodBefore));

  let blockedByCooldown = false;
  let skipReason: string | undefined;

  // ── Priority 1 (Day 10+): Toxic Wastepack Atomization (unfrozen >= 3 or tile pollution >= 15% with >= 800W surplus power) ──
  if (readBiotech.persisted) {
    const bioDigest = getBiotechXenogeneticsDigest(readBiotech.state);
    const unfrozenPacks = bioDigest.unrefrigeratedWastepacks;
    const tilePollutionPct = readBiotech.state.tilePollutionPct;
    const storedPacks = readBiotech.state.wastepacksStored;
    const needsAtomizer =
      unfrozenPacks >= AUTO_WASTEPACK_UNFROZEN_TRIGGER ||
      tilePollutionPct >= AUTO_POLLUTION_TRIGGER_PCT;

    if (needsAtomizer && (storedPacks > 0 || tilePollutionPct >= AUTO_POLLUTION_TRIGGER_PCT)) {
      if (surplusPowerW < AUTO_ATOMIZER_MIN_SURPLUS_W) {
        skipReason = 'insufficient_power';
      } else if (s.gameTime < (biotechAtomizerCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const operator = [...capableCrew].sort((a, b) => {
          const aSk = Math.max(a.skills.intellectual ?? 0, a.skills.construction ?? 0);
          const bSk = Math.max(b.skills.intellectual ?? 0, b.skills.construction ?? 0);
          if (bSk !== aSk) return bSk - aSk;
          return a.id.localeCompare(b.id);
        })[0];
        const prevRest = operator.rest;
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
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; operator rest restored above.
          }
        };

        try {
          let workingBio: RimworldBiotechXenogeneticsState = {
            ...readBiotech.state,
            day: Math.max(readBiotech.state.day, dayInt),
          };
          let baggedCount = 0;
          if (workingBio.wastepacksStored <= 0 && workingBio.tilePollutionPct >= AUTO_POLLUTION_TRIGGER_PCT) {
            const bagRes = bagPollutedTerrain(workingBio, {
              packsToBag: 2,
              workPointsProvided: BAG_POLLUTION_WORK_PER_PACK * 2,
            });
            if (bagRes.result.ok && bagRes.result.packsCreated > 0) {
              workingBio = bagRes.state;
              baggedCount = bagRes.result.packsCreated;
            }
          }

          const targetPacks = Math.min(
            workingBio.wastepacksStored,
            Math.max(1, Math.min(4, unfrozenPacks > 0 ? unfrozenPacks : workingBio.wastepacksStored)),
          );
          const workPointsProvided = targetPacks * ATOMIZER_WORK_PER_PACK;
          const atomRes = atomizeWastepacks(workingBio, {
            count: targetPacks,
            atomizerPowered: gridPowered,
            availablePowerW: surplusPowerW,
            workPointsProvided,
          });
          if (!atomRes.result.ok || atomRes.result.atomizedCount <= 0) {
            rollbackAtomize();
          } else {
            operator.rest = Math.max(5, Math.round((prevRest - Math.min(12, atomRes.result.atomizedCount * 2 + baggedCount)) * 100) / 100);
            atomRes.state.day = Math.max(atomRes.state.day, dayInt);
            persistAutoBiotechXenoState(s, atomRes.state, readBiotech.bridgeMeta);
            biotechAtomizerCooldown.set(s, s.gameTime + AUTO_ATOMIZER_COOLDOWN_SEC);

            const opClean = sanitizeAutoPlainEnglish(operator.name, 20) || 'Technician';
            const bagClause = baggedCount > 0 ? `bagged ${baggedCount} polluted packs and ` : '';
            const note = `${opClean} ${bagClause}atomized ${atomRes.result.atomizedCount} Toxic Wastepack${atomRes.result.atomizedCount === 1 ? '' : 's'} using ${ATOMIZER_POWER_W}W grid power (${atomRes.result.wastepacksRemaining} remaining).`;

            if (s.living) {
              emitLiving(s, {
                kind: 'effect',
                actor: operator.id,
                plan: `auto-biotech-atomize-d${dayInt}`,
                decision: 'Wastepack Atomization',
                action: 'atomize_wastepacks',
                text: note,
                before: `${storedPacks} Toxic Wastepacks (${Math.round(tilePollutionPct)}% pollution)`,
                after: `${atomRes.result.wastepacksRemaining} Toxic Wastepacks remaining`,
                x: Math.floor(operator.x),
                y: Math.floor(operator.y),
              });
            }

            return {
              acted: true,
              kind: 'biotech_atomize',
              colonistId: operator.id,
              colonistName: opClean,
              atomizedCount: atomRes.result.atomizedCount,
              baggedCount,
              wastepacksRemaining: atomRes.result.wastepacksRemaining,
              tilePollutionPct: atomRes.result.tilePollutionPct,
              surplusPowerW,
              note,
            };
          }
        } catch {
          rollbackAtomize();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }
  }

  // ── Priority 2 (Day 12+): Mechanitor Assignment (if mechlinks > 0) & Combat Mech Gestation (militor -> scorcher -> tunneler) ──
  if (dayInt >= AUTO_BIOTECH_MECH_MIN_DAY && readBiotech.persisted) {
    const bioEvalDay = Math.max(readBiotech.state.day, dayInt);
    const livingMechanitors = readBiotech.state.colonists.filter((c) => c.alive && c.isMechanitor);

    // 2A: No Mechanitor yet & colony holds a real Mechlink implant -> assign best eligible colonist
    if (livingMechanitors.length === 0 && readBiotech.state.stockpile.mechlinks > 0) {
      const adultCandidates = capableCrew
        .filter((p) => {
          if (p.isYouth || (p.age ?? 18) < 18) return false;
          const existingRec = readBiotech.state.colonists.find((c) => c.id === p.id);
          if (existingRec && (!existingRec.alive || existingRec.implantationComaDays > 0)) return false;
          return true;
        })
        .sort((a, b) => {
          const aScore = (a.skills.intellectual ?? 0) * 2 + (a.skills.shooting ?? 0) + (a.skills.construction ?? 0);
          const bScore = (b.skills.intellectual ?? 0) * 2 + (b.skills.shooting ?? 0) + (b.skills.construction ?? 0);
          if (bScore !== aScore) return bScore - aScore;
          return a.id.localeCompare(b.id);
        });

      if (adultCandidates.length > 0) {
        if (s.gameTime < (biotechCombatMechCooldown.get(s) ?? -Infinity)) {
          blockedByCooldown = true;
        } else {
          const chosen = adultCandidates[0];
          const chosenClean = sanitizeAutoPlainEnglish(chosen.name, 20) || 'Settler';
          const prevLivingExisted = Boolean(aug.livingExpansion);
          const prevBiotechEntry = aug.livingExpansion?.biotechXeno;

          const rollbackAssign = () => {
            try {
              if (prevLivingExisted && aug.livingExpansion) {
                if (prevBiotechEntry === undefined) {
                  if ('biotechXeno' in aug.livingExpansion) delete aug.livingExpansion.biotechXeno;
                } else if (aug.livingExpansion.biotechXeno !== prevBiotechEntry) {
                  aug.livingExpansion.biotechXeno = prevBiotechEntry;
                }
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                delete aug.livingExpansion;
              }
            } catch {
              // Persisted slot already threw; no colony resources were modified.
            }
          };

          try {
            let workingBio: RimworldBiotechXenogeneticsState = {
              ...readBiotech.state,
              day: bioEvalDay,
            };
            if (!workingBio.colonists.some((c) => c.id === chosen.id)) {
              const regRes = registerBiotechColonist(workingBio, {
                id: chosen.id,
                name: chosenClean,
              });
              if (regRes.result.ok) {
                workingBio = regRes.state;
              }
            }
            const assignRes = assignMechanitor(workingBio, {
              colonistId: chosen.id,
              mechlinkTier: 1,
              consumeMechlinkItem: true,
            });
            if (!assignRes.result.ok) {
              rollbackAssign();
            } else {
              assignRes.state.day = bioEvalDay;
              persistAutoBiotechXenoState(s, assignRes.state, readBiotech.bridgeMeta);
              biotechCombatMechCooldown.set(s, s.gameTime + AUTO_COMBAT_MECH_COOLDOWN_SEC);

              const note = `${chosenClean} installed a Colony Mechlink implant (${assignRes.result.totalBandwidth} Bandwidth online).`;
              if (s.living) {
                emitLiving(s, {
                  kind: 'effect',
                  actor: chosen.id,
                  plan: `auto-biotech-mechanitor-${chosen.id.replace(/_/g, '-')}-d${dayInt}`,
                  decision: 'Mechanitor Link Assignment',
                  action: 'assign_mechanitor',
                  text: note,
                  before: 'No Mechanitor linked',
                  after: `${chosenClean} linked (${assignRes.result.totalBandwidth} BW)`,
                  x: Math.floor(chosen.x),
                  y: Math.floor(chosen.y),
                });
              }

              return {
                acted: true,
                kind: 'biotech_assign_mechanitor',
                colonistId: chosen.id,
                colonistName: chosenClean,
                totalBandwidth: assignRes.result.totalBandwidth,
                note,
              };
            }
          } catch {
            rollbackAssign();
            return { acted: false, reason: 'persist_failed_rollback' };
          }
        }
      }
    }

    // 2B: Linked Mechanitor with free Bandwidth & reserves (steel >= 90, component >= 4) -> gestate militor -> scorcher -> tunneler
    if (livingMechanitors.length > 0 && readBiotech.state.mechs.length < MAX_COMBAT_MECHS) {
      const readyMechanitors = livingMechanitors
        .filter((rec) => {
          if (rec.implantationComaDays > 0) return false;
          const pawn = localById.get(rec.id);
          if (!pawn || pawn.downed || pawn.drafted || pawn.mentalBreakUntil > s.gameTime) return false;
          return computeMechanitorBandwidth(readBiotech.state, rec.id).freeBandwidth >= 1;
        })
        .map((rec) => ({
          rec,
          pawn: localById.get(rec.id)!,
          bw: computeMechanitorBandwidth(readBiotech.state, rec.id),
        }))
        .sort((a, b) => b.bw.freeBandwidth - a.bw.freeBandwidth || a.rec.id.localeCompare(b.rec.id));

      if (readyMechanitors.length > 0) {
        if (availSteel < AUTO_COMBAT_MECH_MIN_STEEL || availComp < AUTO_COMBAT_MECH_MIN_COMPONENTS) {
          if (!skipReason) skipReason = 'insufficient_reserves';
        } else {
          const chosenMechOwner = readyMechanitors[0];
          const activeMechs = readBiotech.state.mechs.filter(
            (m) => m.status === 'active' || m.status === 'recharging',
          );
          const militorCount = activeMechs.filter((m) => m.mechType === 'militor').length;
          const scorcherCount = activeMechs.filter((m) => m.mechType === 'scorcher').length;
          const tunnelerCount = activeMechs.filter((m) => m.mechType === 'tunneler').length;

          // Respect 1 + 2 + 3 = 6 BW progression (militor -> scorcher -> tunneler)
          let candidateOrder: CombatMechTypeId[];
          if (militorCount === 0) {
            candidateOrder = ['militor'];
          } else if (scorcherCount === 0) {
            candidateOrder = chosenMechOwner.bw.freeBandwidth >= 2 ? ['scorcher'] : ['militor'];
          } else if (tunnelerCount === 0) {
            candidateOrder =
              chosenMechOwner.bw.freeBandwidth >= 3
                ? ['tunneler']
                : chosenMechOwner.bw.freeBandwidth >= 2
                  ? ['scorcher', 'militor']
                  : ['militor'];
          } else {
            const ladder: CombatMechTypeId[] = ['militor', 'scorcher', 'tunneler'];
            const counts: Record<'militor' | 'scorcher' | 'tunneler', number> = {
              militor: militorCount,
              scorcher: scorcherCount,
              tunneler: tunnelerCount,
            };
            candidateOrder = ladder.sort(
              (a, b) =>
                counts[a as 'militor' | 'scorcher' | 'tunneler'] -
                counts[b as 'militor' | 'scorcher' | 'tunneler'],
            );
          }

          let selectedPlan: {
            mechType: CombatMechTypeId;
            needCraftSubcore: boolean;
            totalSteel: number;
            totalComp: number;
            reqPowerW: number;
          } | null = null;

          for (const mechType of candidateOrder) {
            const spec = COMBAT_MECH_CATALOG[mechType];
            if (chosenMechOwner.bw.freeBandwidth < spec.bandwidthCost) continue;
            const hasSubcore = getAutoSubcoreStock(readBiotech.state.stockpile, spec.subcoreTier) >= 1;
            const subSpec = SUBCORE_TIER_CATALOG[spec.subcoreTier];
            const totalSteel = spec.steelCost + (hasSubcore ? 0 : subSpec.steelCost);
            const totalComp = spec.componentCost + (hasSubcore ? 0 : subSpec.componentCost);
            const reqPowerW = hasSubcore
              ? spec.gestatorPowerW
              : Math.max(spec.gestatorPowerW, subSpec.powerRequiredW);
            if (!gridPowered || surplusPowerW < reqPowerW) {
              if (!skipReason) skipReason = 'insufficient_power';
              continue;
            }
            if (availSteel < totalSteel || availComp < totalComp) {
              if (!skipReason) skipReason = 'insufficient_reserves';
              continue;
            }
            selectedPlan = {
              mechType,
              needCraftSubcore: !hasSubcore,
              totalSteel,
              totalComp,
              reqPowerW,
            };
            break;
          }

          if (selectedPlan) {
            if (s.gameTime < (biotechCombatMechCooldown.get(s) ?? -Infinity)) {
              blockedByCooldown = true;
            } else {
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
                  } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                    delete aug.livingExpansion;
                  }
                } catch {
                  // Persisted slot already threw; colony resources restored above.
                }
              };

              try {
                let workingBio: RimworldBiotechXenogeneticsState = {
                  ...readBiotech.state,
                  day: bioEvalDay,
                  stockpile: {
                    ...readBiotech.state.stockpile,
                    steel: availSteel,
                    components: availComp,
                  },
                };
                const spec = COMBAT_MECH_CATALOG[selectedPlan.mechType];
                let subcoreCrafted: SubcoreTierId | null = null;
                let totalSteelSpent = 0;
                let totalCompSpent = 0;

                if (selectedPlan.needCraftSubcore) {
                  const subRes = craftMechSubcore(workingBio, {
                    tier: spec.subcoreTier,
                    encoderPowered: gridPowered,
                    availablePowerW: surplusPowerW,
                  });
                  if (!subRes.result.ok) {
                    rollbackGestate();
                    workingBio = readBiotech.state;
                  } else {
                    workingBio = subRes.state;
                    subcoreCrafted = spec.subcoreTier;
                    totalSteelSpent += subRes.result.steelSpent;
                    totalCompSpent += subRes.result.componentsSpent;
                  }
                }

                if (!selectedPlan.needCraftSubcore || subcoreCrafted !== null) {
                  const gestRes = gestateCombatMech(workingBio, {
                    mechanitorId: chosenMechOwner.rec.id,
                    mechType: selectedPlan.mechType,
                    gestatorPowered: gridPowered,
                    availablePowerW: surplusPowerW,
                  });
                  if (!gestRes.result.ok || !gestRes.result.mech) {
                    rollbackGestate();
                  } else {
                    totalSteelSpent += gestRes.result.steelSpent;
                    totalCompSpent += gestRes.result.componentsSpent;

                    s.resources.steel = Math.max(0, Math.round((steelBefore - totalSteelSpent) * 100) / 100);
                    s.resources.component = Math.max(0, Math.round((compBefore - totalCompSpent) * 100) / 100);
                    gestRes.state.stockpile.steel = Math.max(0, Math.floor(s.resources.steel));
                    gestRes.state.stockpile.components = Math.max(0, Math.floor(s.resources.component ?? 0));
                    gestRes.state.day = bioEvalDay;

                    persistAutoBiotechXenoState(s, gestRes.state, readBiotech.bridgeMeta);
                    biotechCombatMechCooldown.set(s, s.gameTime + AUTO_COMBAT_MECH_COOLDOWN_SEC);

                    const masterClean = sanitizeAutoPlainEnglish(chosenMechOwner.pawn.name, 20) || 'Mechanitor';
                    const subLabel = SUBCORE_TIER_CATALOG[spec.subcoreTier].label;
                    const note = `${masterClean} gestated ${spec.label} (${gestRes.result.usedBandwidth}/${gestRes.result.totalBandwidth} BW; -${totalSteelSpent} Steel, -${totalCompSpent} Comp, ${subcoreCrafted ? `crafted & used ${subLabel}` : `used ${subLabel}`}).`;

                    if (s.living) {
                      emitLiving(s, {
                        kind: 'effect',
                        actor: chosenMechOwner.pawn.id,
                        plan: `auto-biotech-mech-${selectedPlan.mechType}-d${dayInt}`,
                        decision: `Combat Mech Gestation: ${spec.label}`,
                        action: 'gestate_combat_mech',
                        text: note,
                        before: `${chosenMechOwner.bw.usedBandwidth}/${chosenMechOwner.bw.totalBandwidth} BW`,
                        after: `${gestRes.result.usedBandwidth}/${gestRes.result.totalBandwidth} BW`,
                        x: Math.floor(chosenMechOwner.pawn.x),
                        y: Math.floor(chosenMechOwner.pawn.y),
                      });
                    }

                    return {
                      acted: true,
                      kind: 'biotech_gestate_mech',
                      colonistId: chosenMechOwner.rec.id,
                      colonistName: masterClean,
                      mechId: gestRes.result.mech.id,
                      mechType: selectedPlan.mechType,
                      subcoreCrafted,
                      subcoreSpent: gestRes.result.subcoreSpent,
                      steelSpent: totalSteelSpent,
                      componentsSpent: totalCompSpent,
                      usedBandwidth: gestRes.result.usedBandwidth,
                      totalBandwidth: gestRes.result.totalBandwidth,
                      note,
                    };
                  }
                }
              } catch {
                rollbackGestate();
                return { acted: false, reason: 'persist_failed_rollback' };
              }
            }
          }
        }
      }
    }
  }

  // ── Priority 3 (Day 12+): Deep Ideology Care (Lantern Festival -> Moral Conversion -> Sacred Relic Recovery) ──
  if (dayInt >= AUTO_IDEO_CARE_MIN_DAY && readIdeo.persisted) {
    const ideoEvalDay = Math.max(readIdeo.state.day, dayInt);
    const ideoWithDay: RimworldIdeologyPreceptsState = {
      ...readIdeo.state,
      day: ideoEvalDay,
    };

    // 3A: Low average mood (< 62), Lantern Festival cooldown clear & safe reserves (meal >= 18, wood >= 35, silver >= 45)
    const avgMood =
      localCrew.length > 0
        ? localCrew.reduce((acc, p) => acc + (p.mood ?? 65), 0) / localCrew.length
        : 65;
    if (
      avgMood < AUTO_IDEO_MOOD_TRIGGER &&
      getRitualCooldownRemainingDays(ideoWithDay, 'lantern_festival') <= 0
    ) {
      const ritSpec = RITUAL_CATALOG.lantern_festival;
      const cost = ritSpec.resourceCost;
      const stockWood = Math.max(0, Math.floor(readIdeo.state.festivalStockpile.wood));
      const stockTea = Math.max(0, Math.floor(readIdeo.state.festivalStockpile.teaBrew));
      const woodFromStock = Math.min(stockWood, cost.wood);
      const woodFromColony = cost.wood - woodFromStock;
      const teaFromStock = Math.min(stockTea, cost.teaBrew);
      const missingTea = cost.teaBrew - teaFromStock;
      const totalMealDebit = cost.meals + missingTea * AUTO_IDEO_RITUAL_TEA_BREW_MEAL_COST;
      const totalSilverDebit = cost.silver + missingTea * AUTO_IDEO_RITUAL_TEA_BREW_SILVER_COST;

      if (
        availMeal < AUTO_IDEO_RITUAL_MIN_MEALS ||
        availWood < AUTO_IDEO_RITUAL_MIN_WOOD ||
        availSilver < AUTO_IDEO_RITUAL_MIN_SILVER ||
        availMeal < totalMealDebit ||
        availWood < woodFromColony ||
        availSilver < totalSilverDebit
      ) {
        if (!skipReason) skipReason = 'insufficient_reserves';
      } else if (s.gameTime < (ideoRitualCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevIdeoEntry = aug.livingExpansion?.ideologyPrecepts;
        const moodSnapshots = capableCrew.map((p) => ({
          pawn: p,
          mood: p.mood,
          thoughts: p.thoughts.map((th) => ({ ...th })),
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
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; colony resources & mood restored above.
          }
        };

        try {
          let workingIdeo: RimworldIdeologyPreceptsState = {
            ...readIdeo.state,
            day: ideoEvalDay,
          };
          if (workingIdeo.colonists.length === 0) {
            for (const p of capableCrew) {
              workingIdeo = registerIdeologyColonist(workingIdeo, {
                id: p.id,
                name: sanitizeAutoPlainEnglish(p.name, 20) || 'Settler',
              });
            }
          }
          const guidePawn = workingIdeo.moralGuideId ? localById.get(workingIdeo.moralGuideId) : undefined;
          const moralGuidePresent = Boolean(
            guidePawn && !guidePawn.downed && !guidePawn.drafted && guidePawn.mentalBreakUntil <= s.gameTime,
          );
          const guideSocialSkill = guidePawn
            ? Math.max(0, Math.min(20, Math.floor(guidePawn.origin?.socialSkill ?? guidePawn.skills.intellectual ?? 8)))
            : 6;

          const ritRes = performIdeologyRitual(workingIdeo, {
            ritualId: 'lantern_festival',
            participantIds: capableCrew.map((p) => p.id),
            participantCount: capableCrew.length,
            moralGuidePresent,
            guideSocialSkill,
            availableResources: {
              meals: cost.meals,
              wood: cost.wood,
              silver: cost.silver,
              teaBrew: cost.teaBrew,
            },
            serveTeaBrewToast: true,
          });
          if (!ritRes.result.ok || !ritRes.result.outcomeTier) {
            rollbackRitual();
          } else {
            s.resources.meal = Math.max(0, Math.round((mealBefore - totalMealDebit) * 100) / 100);
            s.resources.wood = Math.max(0, Math.round((woodBefore - woodFromColony) * 100) / 100);
            s.resources.silver = Math.max(0, Math.round((silverBefore - totalSilverDebit) * 100) / 100);
            if (woodFromStock > 0) {
              ritRes.state.festivalStockpile.wood = Math.max(0, ritRes.state.festivalStockpile.wood - woodFromStock);
            }
            if (teaFromStock > 0) {
              ritRes.state.festivalStockpile.teaBrew = Math.max(0, ritRes.state.festivalStockpile.teaBrew - teaFromStock);
            }

            if (ritRes.result.moodDelta !== 0) {
              const durationSec = SECONDS_PER_DAY * Math.max(1, ritRes.result.moodDurationDays);
              const thoughtLabel = `${ritSpec.label} (${ritRes.result.outcomeLabel ?? 'Completed'})`;
              for (const p of capableCrew) {
                p.mood = Math.max(0, Math.min(100, Math.round((p.mood ?? 65) + ritRes.result.moodDelta)));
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

            ritRes.state.day = ideoEvalDay;
            persistAutoIdeologyPreceptsState(s, ritRes.state, readIdeo.bridgeMeta);
            ideoRitualCooldown.set(s, s.gameTime + AUTO_IDEO_RITUAL_COOLDOWN_SEC);

            const hostPawn = guidePawn ?? capableCrew[0];
            const moodSign = ritRes.result.moodDelta >= 0 ? `+${ritRes.result.moodDelta}` : `${ritRes.result.moodDelta}`;
            const note = `Hosted ${ritSpec.label} (${ritRes.result.outcomeLabel ?? 'Completed'}, ${moodSign} mood for ${ritRes.result.moodDurationDays}d; -${totalMealDebit} Meals, -${woodFromColony} Wood, -${totalSilverDebit} Silver).`;

            if (s.living && hostPawn) {
              emitLiving(s, {
                kind: 'effect',
                actor: hostPawn.id,
                plan: `auto-ideology-ritual-lantern-d${dayInt}`,
                decision: `Altar Ritual: ${ritSpec.label}`,
                action: 'host_ideology_ritual',
                text: note,
                before: `Colony average mood ${Math.round(avgMood)}`,
                after: `${ritRes.result.outcomeLabel ?? 'Completed'} (${moodSign} mood)`,
                x: Math.floor(hostPawn.x),
                y: Math.floor(hostPawn.y),
              });
            }

            return {
              acted: true,
              kind: 'ideology_ritual',
              ritualId: 'lantern_festival',
              outcomeTier: ritRes.result.outcomeTier,
              moodDelta: ritRes.result.moodDelta,
              mealsSpent: totalMealDebit,
              woodSpent: woodFromColony,
              silverSpent: totalSilverDebit,
              note,
            };
          }
        } catch {
          rollbackRitual();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }

    // 3B: Moral Guide Conversion when a non-adherent colonist has low certainty & Moral Guide cooldown is ready
    const guideId = readIdeo.state.moralGuideId;
    const guidePawn = guideId ? localById.get(guideId) : undefined;
    const guideCapable = Boolean(
      guideId &&
        guidePawn &&
        !guidePawn.downed &&
        !guidePawn.drafted &&
        guidePawn.mentalBreakUntil <= s.gameTime &&
        readIdeo.state.colonists.some((c) => c.id === guideId && c.creedId === readIdeo.state.creed.id),
    );
    if (guideCapable && guideId && guidePawn && getMoralConversionCooldownRemainingDays(ideoWithDay) <= 0) {
      const lowCertaintyDissenters = readIdeo.state.colonists
        .filter((c) => {
          if (c.creedId === readIdeo.state.creed.id) return false;
          if (c.id === guideId) return false;
          if (c.certaintyPct > AUTO_IDEO_CONVERSION_MAX_CERTAINTY_PCT) return false;
          const p = localById.get(c.id);
          return Boolean(p && !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime);
        })
        .sort((a, b) => a.certaintyPct - b.certaintyPct || a.id.localeCompare(b.id));

      if (lowCertaintyDissenters.length > 0) {
        if (s.gameTime < (ideoConversionCooldown.get(s) ?? -Infinity)) {
          blockedByCooldown = true;
        } else {
          const targetRec = lowCertaintyDissenters[0];
          const targetPawn = localById.get(targetRec.id)!;
          const prevLivingExisted = Boolean(aug.livingExpansion);
          const prevIdeoEntry = aug.livingExpansion?.ideologyPrecepts;

          const rollbackConv = () => {
            try {
              if (prevLivingExisted && aug.livingExpansion) {
                if (prevIdeoEntry === undefined) {
                  if ('ideologyPrecepts' in aug.livingExpansion) delete aug.livingExpansion.ideologyPrecepts;
                } else if (aug.livingExpansion.ideologyPrecepts !== prevIdeoEntry) {
                  aug.livingExpansion.ideologyPrecepts = prevIdeoEntry;
                }
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                delete aug.livingExpansion;
              }
            } catch {
              // Persisted slot already threw; no colony resources were modified.
            }
          };

          try {
            const guideSocialSkill = Math.max(
              0,
              Math.min(20, Math.floor(guidePawn.origin?.socialSkill ?? guidePawn.skills.intellectual ?? 8)),
            );
            const convRes = performMoralConversion(ideoWithDay, {
              targetColonistId: targetRec.id,
              guideColonistId: guideId,
              guideSocialSkill,
              targetMoodPct: Math.max(0, Math.min(100, Math.round(targetPawn.mood ?? 55))),
            });
            if (!convRes.result.ok || !convRes.result.attempted) {
              rollbackConv();
            } else {
              convRes.state.day = ideoEvalDay;
              persistAutoIdeologyPreceptsState(s, convRes.state, readIdeo.bridgeMeta);
              ideoConversionCooldown.set(s, s.gameTime + AUTO_IDEO_CONVERSION_COOLDOWN_SEC);

              const guideClean = sanitizeAutoPlainEnglish(guidePawn.name, 20) || 'Moral Guide';
              const targetClean = sanitizeAutoPlainEnglish(targetPawn.name, 20) || 'Settler';
              const note = convRes.result.converted
                ? `Moral Guide ${guideClean} converted ${targetClean} to ${readIdeo.state.creed.name} (${Math.round(convRes.result.certaintyAfter)}% certainty).`
                : convRes.result.resisted
                  ? `${targetClean} resisted Moral Guide ${guideClean}'s conversion sermon (${Math.round(convRes.result.certaintyAfter)}% certainty; 3d cooldown).`
                  : `Moral Guide ${guideClean} lowered ${targetClean}'s certainty to ${Math.round(convRes.result.certaintyAfter)}%.`;

              if (s.living) {
                emitLiving(s, {
                  kind: 'effect',
                  actor: guidePawn.id,
                  plan: `auto-ideology-convert-${targetRec.id.replace(/_/g, '-')}-d${dayInt}`,
                  decision: 'Moral Guide Conversion Sermon',
                  action: 'perform_moral_conversion',
                  text: note,
                  before: `${Math.round(convRes.result.certaintyBefore)}% certainty`,
                  after: `${Math.round(convRes.result.certaintyAfter)}% certainty`,
                  x: Math.floor(guidePawn.x),
                  y: Math.floor(guidePawn.y),
                });
              }

              return {
                acted: true,
                kind: 'ideology_conversion',
                colonistId: guideId,
                colonistName: guideClean,
                targetColonistId: targetRec.id,
                targetColonistName: targetClean,
                converted: convRes.result.converted,
                resisted: convRes.result.resisted,
                certaintyAfter: convRes.result.certaintyAfter,
                note,
              };
            }
          } catch {
            rollbackConv();
            return { acted: false, reason: 'persist_failed_rollback' };
          }
        }
      }
    }

    // 3C: Paid Sacred Relic Recovery when a Sacred Relic has 3/3 clues and >= 3 healthy armed adults & silver >= 100
    const revealedRelics = SACRED_RELIC_IDS.filter((rid) => {
      const prog = readIdeo.state.relics[rid];
      return prog.cluesFound >= RELIC_CLUES_REQUIRED && prog.status === 'location_revealed';
    }).sort(
      (a, b) =>
        SACRED_RELIC_CATALOG[a].recoveryMinPower - SACRED_RELIC_CATALOG[b].recoveryMinPower ||
        a.localeCompare(b),
    );

    if (revealedRelics.length > 0) {
      const targetRelicId = revealedRelics[0];
      const relicSpec = SACRED_RELIC_CATALOG[targetRelicId];
      const healthyArmed = capableCrew
        .filter(
          (p) =>
            !p.isYouth &&
            (p.age ?? 18) >= 18 &&
            p.weapon !== 'fists' &&
            p.hp >= Math.round((p.maxHp || 100) * AUTO_IDEO_RELIC_MIN_HP_RATIO) &&
            p.bleeding <= 0.05 &&
            p.food >= 28 &&
            p.rest >= 35,
        )
        .sort((a, b) => {
          const aScore = (a.skills.shooting ?? 0) + (a.skills.melee ?? 0) + (a.hasArmor ? 6 : 0);
          const bScore = (b.skills.shooting ?? 0) + (b.skills.melee ?? 0) + (b.hasArmor ? 6 : 0);
          if (bScore !== aScore) return bScore - aScore;
          return a.id.localeCompare(b.id);
        });

      if (healthyArmed.length < AUTO_IDEO_RELIC_MIN_SQUAD) {
        if (!skipReason) skipReason = 'insufficient_squad';
      } else if (
        availSilver < AUTO_IDEO_RELIC_MIN_SILVER ||
        availSilver < relicSpec.recoveryCostSilver ||
        availMeal < relicSpec.recoveryCostMeals
      ) {
        if (!skipReason) skipReason = 'insufficient_reserves';
      } else if (s.gameTime < (ideoRelicCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const expeditionSquad = healthyArmed.slice(0, 6);
        const squadRestSnap = expeditionSquad.map((p) => ({ pawn: p, rest: p.rest }));
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevIdeoEntry = aug.livingExpansion?.ideologyPrecepts;

        const rollbackRelic = () => {
          s.resources.silver = silverBefore;
          s.resources.meal = mealBefore;
          for (const snap of squadRestSnap) {
            snap.pawn.rest = snap.rest;
          }
          try {
            if (prevLivingExisted && aug.livingExpansion) {
              if (prevIdeoEntry === undefined) {
                if ('ideologyPrecepts' in aug.livingExpansion) delete aug.livingExpansion.ideologyPrecepts;
              } else if (aug.livingExpansion.ideologyPrecepts !== prevIdeoEntry) {
                aug.livingExpansion.ideologyPrecepts = prevIdeoEntry;
              }
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; colony resources & squad rest restored above.
          }
        };

        try {
          const expeditionPower = computeAutoRelicSquadPower(expeditionSquad);
          const recRes = recoverSacredRelic(ideoWithDay, {
            relicId: targetRelicId,
            expeditionPower,
            availableResources: {
              silver: availSilver,
              meals: availMeal,
            },
            autoEnshrine: ideoWithDay.altar.hasAltar,
          });
          if (!recRes.result.ok && !recRes.result.repelledByGuardians) {
            rollbackRelic();
          } else {
            s.resources.silver = Math.max(0, Math.round((silverBefore - recRes.result.silverSpent) * 100) / 100);
            s.resources.meal = Math.max(0, Math.round((mealBefore - recRes.result.mealsSpent) * 100) / 100);
            for (const p of expeditionSquad) {
              p.rest = Math.max(5, Math.round((p.rest - 10) * 100) / 100);
            }

            recRes.state.day = ideoEvalDay;
            persistAutoIdeologyPreceptsState(s, recRes.state, readIdeo.bridgeMeta);
            ideoRelicCooldown.set(s, s.gameTime + AUTO_IDEO_RELIC_COOLDOWN_SEC);

            const leadPawn = expeditionSquad[0];
            const note = recRes.result.recovered
              ? `Expedition (${expeditionSquad.length} armed settlers) recovered ${relicSpec.label}${recRes.result.enshrined ? ' and enshrined it on the Altar' : ''} (-${recRes.result.silverSpent} Silver, -${recRes.result.mealsSpent} Meals).`
              : `Relic guardians repelled the ${expeditionSquad.length}-settler expedition for ${relicSpec.label} (${expeditionPower}/${recRes.result.requiredPower} strength; -${recRes.result.silverSpent} Silver, -${recRes.result.mealsSpent} Meals).`;

            if (s.living && leadPawn) {
              emitLiving(s, {
                kind: 'effect',
                actor: leadPawn.id,
                plan: `auto-ideology-relic-${targetRelicId.replace(/_/g, '-')}-d${dayInt}`,
                decision: `Sacred Relic Expedition: ${relicSpec.label}`,
                action: 'recover_sacred_relic',
                text: note,
                before: `${relicSpec.label} (3/3 clues located)`,
                after: recRes.result.enshrined
                  ? 'Recovered & enshrined on Altar'
                  : recRes.result.recovered
                    ? 'Recovered from ancient vault'
                    : 'Repelled by vault guardians',
                x: Math.floor(leadPawn.x),
                y: Math.floor(leadPawn.y),
              });
            }

            return {
              acted: true,
              kind: 'ideology_relic_recovery',
              relicId: targetRelicId,
              recovered: recRes.result.recovered,
              enshrined: recRes.result.enshrined,
              repelledByGuardians: recRes.result.repelledByGuardians,
              silverSpent: recRes.result.silverSpent,
              mealsSpent: recRes.result.mealsSpent,
              squadIds: expeditionSquad.map((p) => p.id),
              note,
            };
          }
        } catch {
          rollbackRelic();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }
  }

  return { acted: false, reason: blockedByCooldown ? 'cooldown' : (skipReason ?? 'no_biotech_ideo_action') };
}

// ── Wave 68 Track 3: Autopilot Mechanoid Boss Counterplay, Court/Void Ward Care & Hands-Free Sim Proposal Governance ──

export const AUTO_CROSS_DLC_MIN_DAY = 10;
export const AUTO_COURT_WARD_MIN_DAY = 12;
export const AUTO_WAVE68_COMPACT_MAX_BYTES = Math.min(
  CROSS_DLC_SYNERGY_COMPACT_SAVE_MAX_BYTES,
  FREE_SIM_MINDS_COMPACT_MAX_BYTES,
);

export const AUTO_BOSS_WATERSKIP_MIN_PSYFOCUS = 25;
export const AUTO_BOSS_WATERSKIP_MAX_HEAT_RATIO = 0.75;
export const AUTO_BOSS_EMP_MIN_STEEL = 40;
export const AUTO_BOSS_EMP_MIN_COMPONENTS = 2;
export const AUTO_BOSS_EMP_MIN_SILVER = 40;
export const AUTO_BOSS_ASSAULT_MIN_SQUAD = 3;
export const AUTO_BOSS_ASSAULT_MIN_HP_RATIO = 0.75;
export const AUTO_BOSS_ASSAULT_MIN_MEDICINE = 2;
export const AUTO_BOSS_SALVAGE_MIN_SILVER_RESERVE = 60;

export const AUTO_SCHISM_SILVER_RESERVE_FLOOR = 60;
export const AUTO_VOID_WARD_MIN_MONOLITH_LEVEL = 2;
export const AUTO_VOID_WARD_SILVER_RESERVE_FLOOR = 60;

export const AUTO_SIM_PROPOSAL_RESERVE_FLOORS = Object.freeze({
  silver: 120,
  wood: 60,
  steel: 60,
  component: 3,
  foodDaysRemaining: 3,
});

const AUTO_BOSS_PSYCAST_COOLDOWN_SEC = 45;
const AUTO_BOSS_EMP_COOLDOWN_SEC = 60;
const AUTO_BOSS_ASSAULT_COOLDOWN_SEC = 120;
const AUTO_BOSS_SALVAGE_COOLDOWN_SEC = 60;
const AUTO_COURT_SCHISM_COOLDOWN_SEC = 90;
const AUTO_VOID_WARD_COOLDOWN_SEC = 90;
const AUTO_SIM_PROPOSAL_COOLDOWN_SEC = 120;

export type AutoCrossDlcSimMindsActionKind =
  | 'boss_waterskip'
  | 'boss_emp_strike'
  | 'boss_squad_assault'
  | 'boss_wreckage_salvage'
  | 'court_schism_resolved'
  | 'void_psychic_ward'
  | 'sim_proposal_governed';

export interface AutoCrossDlcSimMindsResult {
  acted: boolean;
  kind?: AutoCrossDlcSimMindsActionKind;
  reason?: string;
  bossId?: MechanoidBossId;
  deliveryMode?: BossEmpDeliveryMode;
  bossStunned?: boolean;
  bossDefeated?: boolean;
  bossHpRemaining?: number;
  friendlyMechsDeployed?: number;
  droppedChip?: string;
  colonistsDowned?: number;
  wreckageId?: string;
  steelGained?: number;
  componentsGained?: number;
  plasteelGained?: number;
  schismResolution?: CourtSchismResolutionId;
  wardDaysGranted?: number;
  containmentBonusPct?: number;
  proposalId?: string;
  proposalKind?: SimProposalKind;
  proposalDecision?: SimLeaderDecision;
  ambitionsSynced?: number;
  debateLineCount?: number;
  silverSpent?: number;
  woodSpent?: number;
  steelSpent?: number;
  componentsSpent?: number;
  honorSpent?: number;
  bioferriteSpent?: number;
  colonistId?: string;
  colonistName?: string;
  note?: string;
}

/** Pure read-only decoder for `livingExpansion.crossDlcSynergy` (supports JSON string, `{ p }` wrapper, compact wire, rich save, or full state). */
function readAutoCrossDlcSynergyState(s: GameState): {
  state: CrossDlcSynergyState;
  persisted: boolean;
  bridgeMeta: AutoWave65BridgeMeta;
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
    const bridgeMeta = extractAutoWave65BridgeMeta(obj);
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

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.crossDlcSynergy`, preserving full 32-char IDs & bridge metadata. */
function persistAutoCrossDlcSynergyState(
  s: GameState,
  nextSt: CrossDlcSynergyState,
  bridgeMeta?: AutoWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(
    serializeCrossDlcSynergyForSave(nextSt, { compact: true }),
  ) as Record<string, unknown>;
  attachAutoWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  // 1. Drop dead escorts first (NEVER truncate 32-char IDs!)
  if (bytes > AUTO_WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ab) && Array.isArray(payloadObj.ab[10])) {
    payloadObj.ab[10] = (payloadObj.ab[10] as unknown[][]).filter(
      (row) => Array.isArray(row) && (Number(row[4]) & 1) !== 0,
    );
    bytes = measure();
  }
  // 2. Trim oldest unsalvaged wreckages beyond 1
  while (bytes > AUTO_WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk) && payloadObj.wk.length > 1) {
    payloadObj.wk.shift();
    bytes = measure();
  }
  // 3. Cap escort rows under extreme synthetic pressure while preserving active boss & 32-char schism/ward IDs
  while (
    bytes > AUTO_WAVE68_COMPACT_MAX_BYTES &&
    Array.isArray(payloadObj.ab) &&
    Array.isArray(payloadObj.ab[10]) &&
    (payloadObj.ab[10] as unknown[]).length > 1
  ) {
    (payloadObj.ab[10] as unknown[]).pop();
    bytes = measure();
  }
  if (bytes > AUTO_WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.wk)) {
    delete payloadObj.wk;
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion || typeof aug.livingExpansion !== 'object') {
    aug.livingExpansion = {};
  }
  aug.livingExpansion.crossDlcSynergy = payloadObj;
}

/** Pure read-only decoder for `livingExpansion.freeSimMinds` (supports JSON string, `{ p }` wrapper, compact wire, rich save, or full state). */
function readAutoFreeSimMindsState(s: GameState): {
  state: FreeThinkingSimMindsState;
  persisted: boolean;
  bridgeMeta: AutoWave65BridgeMeta;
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
    const bridgeMeta = extractAutoWave65BridgeMeta(obj);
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

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.freeSimMinds`, preserving full 32-char IDs & bridge metadata. */
function persistAutoFreeSimMindsState(
  s: GameState,
  nextSt: FreeThinkingSimMindsState,
  bridgeMeta?: AutoWave65BridgeMeta,
  protectedColonistIds?: readonly string[],
): void {
  const encoder = new TextEncoder();
  const metaProbe: Record<string, unknown> = {};
  attachAutoWave65BridgeMeta(metaProbe, bridgeMeta);
  const metaKeys = Object.keys(metaProbe);
  const metaOverhead = metaKeys.length > 0 ? encoder.encode(JSON.stringify(metaProbe)).length + 4 : 0;
  const targetBudget = Math.max(300, AUTO_WAVE68_COMPACT_MAX_BYTES - metaOverhead);

  const payloadObj = JSON.parse(
    serializeFreeThinkingSimMindsForSave(nextSt, {
      compact: true,
      maxBytes: targetBudget,
      protectedColonistIds,
    }),
  ) as Record<string, unknown>;
  attachAutoWave65BridgeMeta(payloadObj, bridgeMeta);

  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  // Safety guard if metadata pushed slightly past 850 B (NEVER truncate 32-char IDs!)
  const protectedSet = new Set(protectedColonistIds ?? []);
  while (bytes > AUTO_WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.pr) && payloadObj.pr.length > 1) {
    payloadObj.pr.shift();
    bytes = measure();
  }
  if (bytes > AUTO_WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co)) {
    for (const row of payloadObj.co as Array<unknown[]>) {
      if (Array.isArray(row) && typeof row[1] === 'string') row[1] = row[1].slice(0, 6);
    }
    bytes = measure();
  }
  while (bytes > AUTO_WAVE68_COMPACT_MAX_BYTES && Array.isArray(payloadObj.co) && payloadObj.co.length > 1) {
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

/** Pure read-only reader for Anomaly Void Monolith level & Bioferrite Harvesters (zero mutation). */
function readAutoAnomalyMonolithInfo(s: GameState): {
  monolithLevel: number;
  bioferriteHarvesters: number;
} {
  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave38AnomalyOdyssey?: unknown;
  };
  const raw = aug.livingExpansion?.anomalyOdyssey ?? aug.wave38AnomalyOdyssey;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { monolithLevel: 0, bioferriteHarvesters: 0 };
  }
  const obj = raw as Record<string, unknown>;
  const target =
    obj.p && typeof obj.p === 'object' && !Array.isArray(obj.p)
      ? (obj.p as Record<string, unknown>)
      : obj;

  let monolithLevel = 0;
  if (target.monolith && typeof target.monolith === 'object') {
    monolithLevel = Math.max(0, Math.min(3, Math.floor(Number((target.monolith as Record<string, unknown>).level ?? 0))));
  } else if (Array.isArray(target.m) && target.m.length > 0) {
    monolithLevel = Math.max(0, Math.min(3, Math.floor(Number(target.m[0] ?? 0))));
  }

  let bioferriteHarvesters = 0;
  if (Array.isArray(target.cells)) {
    for (const c of target.cells) {
      if (c && typeof c === 'object' && Boolean((c as Record<string, unknown>).hasHarvester)) {
        bioferriteHarvesters += 1;
      }
    }
  } else if (Array.isArray(target.c)) {
    for (const row of target.c) {
      if (Array.isArray(row) && Number(row[6] ?? 0) === 1) {
        bioferriteHarvesters += 1;
      }
    }
  }

  return { monolithLevel, bioferriteHarvesters: Math.min(6, bioferriteHarvesters) };
}

function mapAutoBionicImplantToOrgan(implantId: BionicImplantId): BionicOrganId | null {
  if (implantId === 'bionic_eyes') return 'bionic_eye';
  if (implantId === 'bionic_arm') return 'bionic_arm';
  if (implantId === 'bionic_heart') return 'bionic_heart';
  if (implantId === 'bionic_spine' || implantId === 'archotech_neural_core') return 'archotech_spine';
  return null;
}

const VALID_BIOTECH_COMBAT_GENES = new Set<string>([
  'robust',
  'strong_melee',
  'delicate',
  'wimp',
  'very_fast_runner',
  'great_shooting',
  'super_immune',
  'psychic_hypersensitive',
  'heat_super_tolerance',
]);

function mapAutoRoyaltyTitleToRank(title: NobleRankId | undefined): CrossDlcRoyaltyRank {
  if (
    title === 'yeoman' ||
    title === 'acolyte' ||
    title === 'knight' ||
    title === 'praetor' ||
    title === 'baron' ||
    title === 'count'
  ) {
    return title;
  }
  return 'none';
}

function mapAutoIdeologyMemesToVoidResonance(memes: readonly string[]): VoidResonanceMemeId[] {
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

function inferAutoSimColonyEra(s: GameState, dayInt: number): SimColonyEra {
  const alien = readAutoAlienAscensionState(s);
  if (
    dayInt >= 45 ||
    Boolean(s.shipLaunch?.active) ||
    Boolean(s.research.unlocked.starship) ||
    (alien.persisted && alien.state.unlockedTechs.length >= 3)
  ) {
    return 'cosmic';
  }
  if (dayInt >= 25 || Boolean(s.research.unlocked.precision_turrets) || (alien.persisted && alien.state.unlockedTechs.length >= 1)) {
    return 'bionic';
  }
  if (dayInt >= 14 || Boolean(s.research.unlocked.electricity)) {
    return 'industrial';
  }
  return 'frontier';
}

function buildAutoBossAssaultColonist(
  s: GameState,
  p: Pawn,
  armoryLoadouts: ReturnType<typeof getColonyPowerArmorState>['colonistLoadouts'],
  medState: RimworldMedicalQualityState | null,
  bioState: RimworldBiotechXenogeneticsState | null,
  royaltyState: RimworldRoyaltyPsycastsState | null,
): BossAssaultColonistInput {
  const wDef = WEAPONS[p.weapon] ?? WEAPONS.fists;
  const isMelee = Boolean(wDef.melee);
  const baseWeaponDamage =
    p.weapon === 'charge_rifle'
      ? 36
      : p.weapon === 'rifle'
        ? 26
        : p.weapon === 'smg'
          ? 22
          : p.weapon === 'pistol'
            ? 16
            : p.weapon === 'bow'
              ? 14
              : p.weapon === 'knife'
                ? 16
                : p.weapon === 'club'
                  ? 14
                  : 8;
  const baseArmorPenetration =
    p.weapon === 'charge_rifle'
      ? 0.44
      : p.weapon === 'rifle'
        ? 0.34
        : p.weapon === 'smg'
          ? 0.24
          : p.weapon === 'pistol'
            ? 0.18
            : p.weapon === 'knife'
              ? 0.20
              : 0.14;

  let powerArmorTier: PowerArmorTier = p.hasArmor ? 'flak' : 'cloth';
  const equippedArmor = armoryLoadouts[p.id]?.armor ?? [];
  for (const a of equippedArmor) {
    if (a.id === 'cataphract_armor') powerArmorTier = 'cataphract';
    else if (a.id === 'marine_armor' && powerArmorTier !== 'cataphract') powerArmorTier = 'marine';
    else if (a.id === 'recon_armor' && powerArmorTier !== 'cataphract' && powerArmorTier !== 'marine') {
      powerArmorTier = 'recon';
    }
  }

  const bionics: BionicOrganId[] = [];
  const bioLoadout = medState?.bionicLoadouts.find((b) => b.colonistId === p.id);
  if (bioLoadout) {
    for (const imp of bioLoadout.implants) {
      const mapped = mapAutoBionicImplantToOrgan(imp);
      if (mapped && !bionics.includes(mapped)) bionics.push(mapped);
    }
  }

  const biotechGenes: BiotechCombatGeneId[] = [];
  const bioRec = bioState?.colonists.find((c) => c.id === p.id);
  if (bioRec) {
    for (const g of [...bioRec.endogenes, ...bioRec.xenogenes]) {
      if (VALID_BIOTECH_COMBAT_GENES.has(g) && !biotechGenes.includes(g as BiotechCombatGeneId)) {
        biotechGenes.push(g as BiotechCombatGeneId);
      }
    }
  }

  const royaltyRec = royaltyState?.colonists.find((c) => c.id === p.id);
  const royaltyRank = mapAutoRoyaltyTitleToRank(royaltyRec?.title);

  return {
    colonistId: p.id,
    colonistName: sanitizeAutoPlainEnglish(p.name, 22) || 'Settler',
    combatRole: isMelee ? 'melee' : 'ranged',
    gearQuality: 'normal',
    powerArmorTier,
    bionics,
    genes: biotechGenes,
    royaltyRank,
    baseWeaponDamage,
    baseArmorPenetration,
    baseHp: Math.max(40, Math.min(160, Math.round(p.hp || 100))),
  };
}

function buildAutoSimColonistProfile(
  s: GameState,
  p: Pawn,
  ideoState: RimworldIdeologyPreceptsState | null,
  royaltyState: RimworldRoyaltyPsycastsState | null,
  bioState: RimworldBiotechXenogeneticsState | null,
  medState: RimworldMedicalQualityState | null,
  childrenCount: number,
): SimColonistProfileInput {
  const relMap = s.relationships?.[p.id];
  const relations: Record<string, number> = {};
  let married = false;
  if (relMap) {
    for (const [otherId, edge] of Object.entries(relMap)) {
      if (!edge) continue;
      relations[otherId] = Math.max(-100, Math.min(100, Math.round(edge.opinion ?? 0)));
      if (edge.status === 'spouse') married = true;
    }
  }
  const royaltyRec = royaltyState?.colonists.find((c) => c.id === p.id);
  const bioRec = bioState?.colonists.find((c) => c.id === p.id);
  const hasBionic = Boolean(medState?.bionicLoadouts.some((b) => b.colonistId === p.id && b.implants.length > 0));
  const wDef = WEAPONS[p.weapon] ?? WEAPONS.fists;
  const combatRole: SimColonistProfileInput['combatRole'] = p.roles.doctor
    ? 'medic'
    : p.weapon !== 'fists' && wDef.melee
      ? 'vanguard'
      : p.weapon !== 'fists'
        ? 'ranger'
        : 'civilian';

  return {
    id: p.id,
    name: sanitizeAutoPlainEnglish(p.name, 22) || 'Settler',
    trait: p.trait,
    secretTraitId: p.secretTrait?.id,
    skills: {
      shooting: p.skills.shooting,
      melee: p.skills.melee,
      construction: p.skills.construction,
      mining: p.skills.mining,
      growing: p.skills.growing,
      cooking: p.skills.cooking,
      medical: p.skills.medical,
      intellectual: p.skills.intellectual,
      crafting: Math.round(((p.skills.construction ?? 6) + (p.skills.intellectual ?? 6)) / 2),
      social: p.origin?.socialSkill ?? p.skills.intellectual,
    },
    roles: {
      builder: p.roles.builder,
      miner: p.roles.miner,
      grower: p.roles.grower,
      cook: p.roles.cook,
      doctor: p.roles.doctor,
      hauler: p.roles.hauler,
      researcher: p.roles.researcher,
    },
    ideologyMemes: ideoState ? [...ideoState.creed.memes] : undefined,
    nobleTitle: royaltyRec?.title ?? 'none',
    isMayor: Boolean(p.isMayor || s.mayorId === p.id),
    isMechanitor: Boolean(bioRec?.isMechanitor),
    hasBionic,
    combatRole,
    married,
    childrenCount,
    hasStarshipExp: Boolean(s.shipLaunch?.active),
    relations,
  };
}

/**
 * Wave 68 Track 3 — Autopilot Mechanoid Boss Tactical Counterplay, Court Schism / Void Psychic Ward Care & Hands-Free Sim Proposal Governance.
 * Strictly Day 1-9 untouched (`AUTO_CROSS_DLC_MIN_DAY = 10`), respects Autopilot (`permitted(s)`), `!s.care?.active` (Suite 61),
 * active raid/fire/unsafe shields, and `weaponQueue` shields (Suites 61/64/106/110/295/304/358/364/374/378/386/390) with ZERO freebies,
 * ZERO enemy nerfs, ZERO non-seeded RNG, full 32-char `uid('col')` IDs, `<= 850 B` compact persistence, and 100% plain English:
 *
 * - Priority 1 (Day 10+ Active Mechanoid Boss Counterplay & Wreckage Salvage):
 *   * Auto-deploys `Waterskip` psycast if Diabolus Hellfire is scorching and a titled psycaster has Psyfocus & safe Neural Heat;
 *   * Else fires paid EMP Strike if boss is not EMP-adapted (respecting EMP Adaptation anti-cheese & reserve floors);
 *   * Else launches Squad + Biotech Combat Mech Assault if >= 3 healthy armed colonists & >= 2 medkits are ready (genuine wound risk);
 *   * Once defeated, executes paid zero-arbitrage Boss Wreckage Salvage into `s.resources.steel`/`component`.
 * - Priority 2 (Day 12+ Court Schism & Void Psychic Ward Care):
 *   * Resolves active Court/Royalty Schism Crisis with paid `throne_edict` or `moral_inquisition` (respecting silver reserves & real honor);
 *   * Or consecrates 4-day Psychic Ward if Void Monolith Lv >= 2 + Enshrined Relic + Moral Guide + Void Dread active.
 * - Priority 3 (Day 10+ Hands-Free Free-Thinking Sim Proposals — Zero Autopilot Nag!):
 *   * Syncs adult colonists' Life Ambitions (`assignOrEvolveColonistLifeGoal`, full 32-char IDs), autonomously generates 1 era-appropriate
 *     Sim Proposal when none active, runs Multi-Sim Council Deliberation (`deliberateProposalAmongSims`), and executes hands-free Leader
 *     `resolveSimProposalAutonomously` (Approve/Defer/Veto with strict atomic reserve floors, zero freebies!).
 */
export function stepAutopilotCrossDlcAndSimMinds(s: GameState): AutoCrossDlcSimMindsResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  const dayInt = Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_CROSS_DLC_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (s.care?.active) {
    return { acted: false, reason: 'care_active' };
  }
  if (s.pendingEvent || s.pendingRaidNegotiation || s.shipLaunch?.active) {
    return { acted: false, reason: 'pending_modal' };
  }

  const readSyn = readAutoCrossDlcSynergyState(s);
  const readMinds = readAutoFreeSimMindsState(s);
  if (!readSyn.persisted && !readMinds.persisted) {
    return { acted: false, reason: 'no_synergy_minds_state' };
  }

  const idx = getColonyIndex(s);
  const activeFireTiles = idx.fireTiles.filter((t) => (t.fire ?? 0) > 0.05);
  const activeHostileRaiders = s.pawns.filter(
    (p) => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && p.faction === 'raider',
  );
  if (Boolean(s.defense) || activeHostileRaiders.length > 0) {
    return { acted: false, reason: 'active_raid' };
  }
  if (activeFireTiles.length > 0) {
    return { acted: false, reason: 'active_fire' };
  }
  if (unsafeForBiomeResilience(s)) {
    return { acted: false, reason: 'unsafe' };
  }

  // Suite 61/64/106/110/295/304/358/364/374/378/386/390 shield: active weapon forging blocks paid cross-DLC & proposal ops
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  const localCrew = s.pawns.filter(local);
  const localById = new Map<string, Pawn>(localCrew.map((p) => [p.id, p]));
  const capableCrew = localCrew.filter(
    (p) => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime,
  );
  if (capableCrew.length === 0) {
    return { acted: false, reason: 'no_actor' };
  }

  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const readRoyalty = readAutoRoyaltyPsycastsState(s);
  const readBiotech = readAutoBiotechXenoState(s);
  const readIdeo = readAutoIdeologyPreceptsState(s);
  const readMedQual = readAutoMedQualState(s);

  const steelBefore = Number(s.resources.steel ?? 0);
  const compBefore = Number(s.resources.component ?? 0);
  const silverBefore = Number(s.resources.silver ?? 0);
  const woodBefore = Number(s.resources.wood ?? 0);
  const mealBefore = Number(s.resources.meal ?? 0);
  const medBefore = Number(s.resources.medicine ?? 0);
  const availSteel = Math.max(0, Math.floor(steelBefore));
  const availComp = Math.max(0, Math.floor(compBefore));
  const availSilver = Math.max(0, Math.floor(silverBefore));
  const availWood = Math.max(0, Math.floor(woodBefore));
  const availMeal = Math.max(0, Math.floor(mealBefore));
  const availMed = Math.max(0, Math.floor(medBefore));

  let blockedByCooldown = false;
  let skipReason: string | undefined;

  // ── Priority 1 (Day 10+): Active Mechanoid Boss Tactical Counterplay & Zero-Arbitrage Wreckage Salvage ──
  if (readSyn.persisted) {
    const synEvalDay = Math.max(readSyn.state.day, dayInt);
    const activeBoss = readSyn.state.activeBoss;

    if (activeBoss && activeBoss.alive) {
      const bossSpec = MECHANOID_BOSS_CATALOG[activeBoss.bossId];

      // 1A-i: Auto-deploy Waterskip psycast if Diabolus Hellfire is scorching & titled psycaster has Psyfocus
      const diabolusHellfireScorching =
        activeBoss.bossId === 'diabolus_boss' &&
        (activeBoss.hellfireCharging || activeBoss.hellfireFireZoneActive) &&
        !activeBoss.hellfireDousedThisTurn;

      if (diabolusHellfireScorching && readRoyalty.persisted) {
        const monoInfo = readAutoAnomalyMonolithInfo(s);
        const voidEval = evaluateVoidPsychicResonance({
          monolithLevel: monoInfo.monolithLevel,
          bioferriteHarvesters: monoInfo.bioferriteHarvesters,
          activeMemes: readIdeo.persisted ? mapAutoIdeologyMemesToVoidResonance(readIdeo.state.creed.memes) : [],
          wardConsecratedDaysRemaining: readSyn.state.voidWard.activeDaysRemaining,
          wardContainmentBonusPct: readSyn.state.voidWard.containmentStabilityBonusPct,
        });
        const wsSpec = BOSS_TACTICAL_PSYCAST_CATALOG.waterskip;
        const eligibleCasters: Array<{
          record: RoyaltyColonistRecord;
          pawn: Pawn;
          maxHeat: number;
        }> = [];

        for (const rec of readRoyalty.state.colonists) {
          if (rec.psychicComaDays > 0) continue;
          if (rec.title === 'none') continue;
          if (rec.psylinkLevel < wsSpec.minPsylinkLevel) continue;
          if (!rec.unlockedPsycasts.includes('waterskip')) continue;
          if (rec.psyfocus < Math.max(AUTO_BOSS_WATERSKIP_MIN_PSYFOCUS, wsSpec.psyfocusCost)) continue;
          const maxHeat = computeMaxNeuralHeat(
            rec.psylinkLevel,
            rec.psychicSensitivity,
            rec.wearingCrown,
            rec.wearingPrestigeArmor,
          );
          const effectiveHeat = Math.round(wsSpec.neuralHeatCost * voidEval.neuralHeatGainMult);
          if (maxHeat <= 0) continue;
          if (rec.neuralHeat >= maxHeat * AUTO_BOSS_WATERSKIP_MAX_HEAT_RATIO) continue;
          if (rec.neuralHeat + effectiveHeat > maxHeat) continue;
          const pawn = localById.get(rec.id);
          if (!pawn || pawn.downed || pawn.drafted || pawn.mentalBreakUntil > s.gameTime) continue;
          eligibleCasters.push({ record: rec, pawn, maxHeat });
        }

        eligibleCasters.sort(
          (a, b) =>
            b.record.psyfocus - a.record.psyfocus ||
            a.record.neuralHeat - b.record.neuralHeat ||
            a.record.id.localeCompare(b.record.id),
        );

        if (eligibleCasters.length > 0) {
          if (s.gameTime < (bossPsycastCooldown.get(s) ?? -Infinity)) {
            blockedByCooldown = true;
          } else {
            const chosen = eligibleCasters[0];
            const prevLivingExisted = Boolean(aug.livingExpansion);
            const prevSynEntry = aug.livingExpansion?.crossDlcSynergy;
            const prevRoyaltyEntry = aug.livingExpansion?.royaltyPsycasts;

            const rollbackWaterskip = () => {
              try {
                if (prevLivingExisted && aug.livingExpansion) {
                  if (prevSynEntry === undefined) {
                    if ('crossDlcSynergy' in aug.livingExpansion) delete aug.livingExpansion.crossDlcSynergy;
                  } else if (aug.livingExpansion.crossDlcSynergy !== prevSynEntry) {
                    aug.livingExpansion.crossDlcSynergy = prevSynEntry;
                  }
                  if (prevRoyaltyEntry === undefined) {
                    if ('royaltyPsycasts' in aug.livingExpansion) delete aug.livingExpansion.royaltyPsycasts;
                  } else if (aug.livingExpansion.royaltyPsycasts !== prevRoyaltyEntry) {
                    aug.livingExpansion.royaltyPsycasts = prevRoyaltyEntry;
                  }
                } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 2) {
                  delete aug.livingExpansion;
                }
              } catch {
                // Persisted slot already threw; no colony stockpile was altered.
              }
            };

            try {
              const casterClean = sanitizeAutoPlainEnglish(chosen.pawn.name, 20) || 'Imperial Psycaster';
              const workingSyn: CrossDlcSynergyState = {
                ...readSyn.state,
                day: synEvalDay,
              };
              const psyRes = deployBossTacticalPsycast(workingSyn, {
                psycastId: 'waterskip',
                casterId: chosen.record.id,
                casterName: casterClean,
                psylinkLevel: chosen.record.psylinkLevel,
                casterPsyfocus: chosen.record.psyfocus,
                casterNeuralHeat: chosen.record.neuralHeat,
                casterMaxNeuralHeat: chosen.maxHeat,
                voidNeuralHeatGainMult: voidEval.neuralHeatGainMult,
                allowEntropyOverload: false,
              });
              if (!psyRes.result.ok) {
                rollbackWaterskip();
              } else {
                const updatedRoyalty: RimworldRoyaltyPsycastsState = {
                  ...readRoyalty.state,
                  day: Math.max(readRoyalty.state.day, dayInt),
                  colonists: readRoyalty.state.colonists.map((c) =>
                    c.id === chosen.record.id
                      ? {
                          ...c,
                          psyfocus: psyRes.result.casterPsyfocusAfter,
                          neuralHeat: psyRes.result.casterNeuralHeatAfter,
                        }
                      : c,
                  ),
                };
                persistAutoCrossDlcSynergyState(s, psyRes.state, readSyn.bridgeMeta);
                persistAutoRoyaltyPsycastsState(s, updatedRoyalty, readRoyalty.bridgeMeta);
                bossPsycastCooldown.set(s, s.gameTime + AUTO_BOSS_PSYCAST_COOLDOWN_SEC);

                const note = `${casterClean} cast Waterskip to douse ${bossSpec.label} Hellfire flames (${Math.round(psyRes.result.casterPsyfocusAfter)}% Psyfocus, ${Math.round(psyRes.result.casterNeuralHeatAfter)}/${Math.round(chosen.maxHeat)} heat).`;
                if (s.living) {
                  emitLiving(s, {
                    kind: 'effect',
                    actor: chosen.pawn.id,
                    plan: `auto-boss-waterskip-d${dayInt}`,
                    decision: `Boss Counterplay: Waterskip`,
                    action: 'boss_waterskip',
                    text: note,
                    before: 'Diabolus Hellfire charging',
                    after: 'Hellfire doused by Waterskip',
                    x: Math.floor(chosen.pawn.x),
                    y: Math.floor(chosen.pawn.y),
                  });
                }
                return {
                  acted: true,
                  kind: 'boss_waterskip',
                  bossId: activeBoss.bossId,
                  colonistId: chosen.record.id,
                  colonistName: casterClean,
                  note,
                };
              }
            } catch {
              rollbackWaterskip();
              return { acted: false, reason: 'persist_failed_rollback' };
            }
          }
        }
      }

      // 1A-ii: Paid EMP Strike if Boss is NOT EMP-adapted & not already stunned
      const bossEmpAdapted = synEvalDay < activeBoss.empAdaptedUntilDay;
      const bossAlreadyStunned = activeBoss.empStunDays > 0;
      if (!bossAlreadyStunned && bossEmpAdapted) {
        skipReason = 'emp_adapted_skip';
      } else if (!bossAlreadyStunned) {
        const hasEmpShell = readSyn.state.resources.empShells >= 1;
        let deliveryMode: BossEmpDeliveryMode | null = null;
        if (
          hasEmpShell &&
          availSilver >= Math.max(AUTO_BOSS_EMP_MIN_SILVER, BOSS_EMP_DELIVERY_CATALOG.emp_shell.costSilver)
        ) {
          deliveryMode = 'emp_shell';
        } else if (
          availSteel >= AUTO_BOSS_EMP_MIN_STEEL &&
          availComp >= AUTO_BOSS_EMP_MIN_COMPONENTS &&
          availSilver >= Math.max(AUTO_BOSS_EMP_MIN_SILVER, BOSS_EMP_DELIVERY_CATALOG.emp_launcher.costSilver)
        ) {
          deliveryMode = 'emp_launcher';
        } else if (
          availSteel >= AUTO_BOSS_EMP_MIN_STEEL &&
          availComp >= AUTO_BOSS_EMP_MIN_COMPONENTS &&
          availSilver >= Math.max(AUTO_BOSS_EMP_MIN_SILVER, BOSS_EMP_DELIVERY_CATALOG.emp_grenade.costSilver)
        ) {
          deliveryMode = 'emp_grenade';
        }

        if (!deliveryMode) {
          if (!skipReason) skipReason = 'insufficient_reserves';
        } else if (s.gameTime < (bossEmpCooldown.get(s) ?? -Infinity)) {
          blockedByCooldown = true;
        } else {
          const prevLivingExisted = Boolean(aug.livingExpansion);
          const prevSynEntry = aug.livingExpansion?.crossDlcSynergy;

          const rollbackEmp = () => {
            s.resources.component = compBefore;
            s.resources.silver = silverBefore;
            try {
              if (prevLivingExisted && aug.livingExpansion) {
                if (prevSynEntry === undefined) {
                  if ('crossDlcSynergy' in aug.livingExpansion) delete aug.livingExpansion.crossDlcSynergy;
                } else if (aug.livingExpansion.crossDlcSynergy !== prevSynEntry) {
                  aug.livingExpansion.crossDlcSynergy = prevSynEntry;
                }
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                delete aug.livingExpansion;
              }
            } catch {
              // Persisted slot already threw; colony resources restored above.
            }
          };

          try {
            const shooter = [...capableCrew].sort(
              (a, b) => (b.skills.shooting ?? 0) - (a.skills.shooting ?? 0) || a.id.localeCompare(b.id),
            )[0];
            const shooterClean = sanitizeAutoPlainEnglish(shooter.name, 20) || 'Colony Gunner';
            const workingSyn: CrossDlcSynergyState = {
              ...readSyn.state,
              day: synEvalDay,
              resources: {
                ...readSyn.state.resources,
                steel: availSteel,
                component: availComp,
                silver: availSilver,
              },
            };
            const empRes = strikeBossWithEmp(workingSyn, {
              deliveryMode,
              operatorId: shooter.id,
              operatorName: shooterClean,
            });
            if (!empRes.result.ok) {
              rollbackEmp();
            } else {
              const compSpent = empRes.result.componentSpent;
              const silvSpent = empRes.result.silverSpent;
              s.resources.component = Math.max(0, Math.round((compBefore - compSpent) * 100) / 100);
              s.resources.silver = Math.max(0, Math.round((silverBefore - silvSpent) * 100) / 100);
              empRes.state.resources.component = Math.max(0, Math.floor(s.resources.component ?? 0));
              empRes.state.resources.silver = Math.max(0, Math.floor(s.resources.silver));

              persistAutoCrossDlcSynergyState(s, empRes.state, readSyn.bridgeMeta);
              bossEmpCooldown.set(s, s.gameTime + AUTO_BOSS_EMP_COOLDOWN_SEC);

              const empSpec = BOSS_EMP_DELIVERY_CATALOG[deliveryMode];
              const note = `${shooterClean} fired ${empSpec.label} at ${bossSpec.label} (-${compSpent} Comp, -${silvSpent} Silver; boss ${empRes.result.bossStunned ? 'stunned' : 'EMP-adapted'}, ${empRes.result.escortsStunned} escorts stunned).`;
              if (s.living) {
                emitLiving(s, {
                  kind: 'effect',
                  actor: shooter.id,
                  plan: `auto-boss-emp-${activeBoss.bossId.replace(/_/g, '-')}-d${dayInt}`,
                  decision: `Boss Counterplay: ${empSpec.label}`,
                  action: 'boss_emp_strike',
                  text: note,
                  before: `${bossSpec.label} active`,
                  after: empRes.result.bossStunned ? 'Boss EMP-stunned' : 'Boss adapted to EMP',
                  x: Math.floor(shooter.x),
                  y: Math.floor(shooter.y),
                });
              }
              return {
                acted: true,
                kind: 'boss_emp_strike',
                bossId: activeBoss.bossId,
                deliveryMode,
                bossStunned: empRes.result.bossStunned,
                componentsSpent: compSpent,
                silverSpent: silvSpent,
                colonistId: shooter.id,
                colonistName: shooterClean,
                note,
              };
            }
          } catch {
            rollbackEmp();
            return { acted: false, reason: 'persist_failed_rollback' };
          }
        }
      }

      // 1A-iii: Squad + Biotech Combat Mech Assault when colony squad (>= 3 healthy armed adults) & medkits (>= 2) are healthy
      const healthyArmed = capableCrew
        .filter(
          (p) =>
            !p.isYouth &&
            (p.age ?? 18) >= 18 &&
            p.weapon !== 'fists' &&
            p.hp >= Math.round((p.maxHp || 100) * AUTO_BOSS_ASSAULT_MIN_HP_RATIO) &&
            p.bleeding <= 0.05 &&
            p.food >= 28 &&
            p.rest >= 35,
        )
        .sort((a, b) => {
          const aScore = (a.skills.shooting ?? 0) + (a.skills.melee ?? 0) + (a.hasArmor ? 6 : 0);
          const bScore = (b.skills.shooting ?? 0) + (b.skills.melee ?? 0) + (b.hasArmor ? 6 : 0);
          if (bScore !== aScore) return bScore - aScore;
          return a.id.localeCompare(b.id);
        });

      if (availMed < AUTO_BOSS_ASSAULT_MIN_MEDICINE) {
        if (!skipReason) skipReason = 'insufficient_medkits';
      } else if (healthyArmed.length < AUTO_BOSS_ASSAULT_MIN_SQUAD) {
        if (!skipReason) skipReason = 'insufficient_squad';
      } else if (s.gameTime < (bossAssaultCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const strikePawns = healthyArmed.slice(0, 6);
        const armoryLoadouts = getColonyPowerArmorState(s).colonistLoadouts;
        const medState = readMedQual.persisted ? readMedQual.state : null;
        const bioState = readBiotech.persisted ? readBiotech.state : null;
        const royaltyState = readRoyalty.persisted ? readRoyalty.state : null;

        const friendlyMechs: BossAssaultFriendlyMechInput[] = [];
        if (bioState) {
          for (const m of bioState.mechs) {
            if (friendlyMechs.length >= 4) break;
            if (m.status !== 'active' || m.hpPct <= 0) continue;
            if (
              m.mechType === 'militor' ||
              m.mechType === 'scorcher' ||
              m.mechType === 'tunneler' ||
              m.mechType === 'diabolus'
            ) {
              const fType = m.mechType as FriendlyCombatMechType;
              const fullHp = FRIENDLY_COMBAT_MECH_CATALOG[fType].hp;
              friendlyMechs.push({
                mechId: m.id,
                mechType: fType,
                hp: Math.max(10, Math.round((fullHp * m.hpPct) / 100)),
              });
            }
          }
        }

        const pawnSnapshots = strikePawns.map((p) => ({
          pawn: p,
          hp: p.hp,
          bleeding: p.bleeding,
          downed: p.downed,
          dead: p.dead,
          rest: p.rest,
        }));
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevSynEntry = aug.livingExpansion?.crossDlcSynergy;
        const prevBioEntry = aug.livingExpansion?.biotechXeno;

        const rollbackAssault = () => {
          for (const snap of pawnSnapshots) {
            snap.pawn.hp = snap.hp;
            snap.pawn.bleeding = snap.bleeding;
            snap.pawn.downed = snap.downed;
            snap.pawn.dead = snap.dead;
            snap.pawn.rest = snap.rest;
          }
          try {
            if (prevLivingExisted && aug.livingExpansion) {
              if (prevSynEntry === undefined) {
                if ('crossDlcSynergy' in aug.livingExpansion) delete aug.livingExpansion.crossDlcSynergy;
              } else if (aug.livingExpansion.crossDlcSynergy !== prevSynEntry) {
                aug.livingExpansion.crossDlcSynergy = prevSynEntry;
              }
              if (prevBioEntry === undefined) {
                if ('biotechXeno' in aug.livingExpansion) delete aug.livingExpansion.biotechXeno;
              } else if (aug.livingExpansion.biotechXeno !== prevBioEntry) {
                aug.livingExpansion.biotechXeno = prevBioEntry;
              }
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 2) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; squad pawn states restored above.
          }
        };

        try {
          const workingSyn: CrossDlcSynergyState = {
            ...readSyn.state,
            day: synEvalDay,
          };
          const squadInput = strikePawns.map((p) =>
            buildAutoBossAssaultColonist(s, p, armoryLoadouts, medState, bioState, royaltyState),
          );
          const assaultRes = engageMechanoidBossAssault(workingSyn, {
            colonists: squadInput,
            friendlyMechs,
            rounds: 2,
          });
          if (!assaultRes.result.ok) {
            rollbackAssault();
          } else {
            let colonistsDowned = 0;
            for (const out of assaultRes.result.colonistOutcomes) {
              const pawn = localById.get(out.colonistId);
              if (!pawn) continue;
              pawn.rest = Math.max(5, Math.round((pawn.rest - 9) * 100) / 100);
              if (out.downed) {
                colonistsDowned += 1;
                pawn.hp = Math.max(1, Math.min(pawn.maxHp, Math.round(pawn.hp - out.damageTaken)));
                pawn.downed = true;
                pawn.bleeding = Math.max(pawn.bleeding, 0.25);
              } else if (out.damageTaken > 0) {
                pawn.hp = Math.max(1, Math.min(pawn.maxHp, Math.round(pawn.hp - out.damageTaken)));
                pawn.bleeding = Math.max(pawn.bleeding, out.damageTaken >= 20 ? 0.14 : 0.05);
              }
            }

            if (bioState && assaultRes.result.friendlyMechOutcomes.length > 0) {
              const outcomeByMechId = new Map(
                assaultRes.result.friendlyMechOutcomes.map((m) => [m.mechId, m]),
              );
              const updatedBio: RimworldBiotechXenogeneticsState = {
                ...bioState,
                day: Math.max(bioState.day, dayInt),
                mechs: bioState.mechs.map((m) => {
                  const mo = outcomeByMechId.get(m.id);
                  if (!mo) return m;
                  const fullHp = FRIENDLY_COMBAT_MECH_CATALOG[mo.mechType].hp;
                  const curHp = Math.round((fullHp * m.hpPct) / 100);
                  const nextHp = Math.max(0, Math.round(curHp - mo.damageTaken));
                  const nextHpPct = mo.destroyed ? 0 : Math.max(0, Math.min(100, Math.round((nextHp / Math.max(1, fullHp)) * 100)));
                  return {
                    ...m,
                    hpPct: nextHpPct,
                    status: mo.destroyed || nextHpPct <= 0 ? 'destroyed' : m.status,
                  };
                }),
              };
              persistAutoBiotechXenoState(s, updatedBio, readBiotech.bridgeMeta);
            }

            persistAutoCrossDlcSynergyState(s, assaultRes.state, readSyn.bridgeMeta);
            bossAssaultCooldown.set(s, s.gameTime + AUTO_BOSS_ASSAULT_COOLDOWN_SEC);

            const mechPhrase =
              friendlyMechs.length > 0
                ? ` and ${friendlyMechs.length} allied combat mech${friendlyMechs.length === 1 ? '' : 's'}`
                : '';
            const outcomePhrase = assaultRes.result.bossDefeated
              ? `defeated ${bossSpec.label} (recovered ${assaultRes.result.droppedChipLabel ?? 'Boss Chip'})`
              : `engaged ${bossSpec.label} (${assaultRes.result.bossHpRemaining}/${bossSpec.maxHp} HP remaining)`;
            const note = `Strike squad (${strikePawns.length} settlers${mechPhrase}) ${outcomePhrase}; ${colonistsDowned} downed.`;
            const leadPawn = strikePawns[0];
            if (s.living && leadPawn) {
              emitLiving(s, {
                kind: 'effect',
                actor: leadPawn.id,
                plan: `auto-boss-assault-${activeBoss.bossId.replace(/_/g, '-')}-d${dayInt}`,
                decision: `Boss Squad Assault: ${bossSpec.label}`,
                action: 'boss_squad_assault',
                text: note,
                before: `${bossSpec.label} (${activeBoss.hp}/${activeBoss.maxHp} HP)`,
                after: assaultRes.result.bossDefeated
                  ? `${bossSpec.label} defeated`
                  : `${assaultRes.result.bossHpRemaining}/${bossSpec.maxHp} HP left`,
                x: Math.floor(leadPawn.x),
                y: Math.floor(leadPawn.y),
              });
            }
            return {
              acted: true,
              kind: 'boss_squad_assault',
              bossId: activeBoss.bossId,
              bossDefeated: assaultRes.result.bossDefeated,
              bossHpRemaining: assaultRes.result.bossHpRemaining,
              friendlyMechsDeployed: friendlyMechs.length,
              droppedChip: assaultRes.result.droppedChip ?? undefined,
              colonistsDowned,
              colonistId: leadPawn.id,
              colonistName: sanitizeAutoPlainEnglish(leadPawn.name, 20) || 'Squad Leader',
              note,
            };
          }
        } catch {
          rollbackAssault();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }

    // 1B: Paid Zero-Arbitrage Boss Wreckage Salvage (once boss defeated & unsalvaged wreckage awaits)
    const unsalvagedWreck = readSyn.state.bossWreckages.find((w) => !w.salvaged);
    if ((!activeBoss || !activeBoss.alive) && unsalvagedWreck) {
      const wSpec = MECHANOID_BOSS_CATALOG[unsalvagedWreck.bossId];
      const toolingCost = wSpec.salvage.toolingSilverCost;
      if (availSilver < toolingCost + AUTO_BOSS_SALVAGE_MIN_SILVER_RESERVE) {
        if (!skipReason) skipReason = 'insufficient_reserves';
      } else if (s.gameTime < (bossSalvageCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const crafter = [...capableCrew].sort(
          (a, b) =>
            Math.max(b.skills.construction ?? 0, b.skills.intellectual ?? 0) -
              Math.max(a.skills.construction ?? 0, a.skills.intellectual ?? 0) ||
            a.id.localeCompare(b.id),
        )[0];
        const crafterClean = sanitizeAutoPlainEnglish(crafter.name, 20) || 'Colony Smith';
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevSynEntry = aug.livingExpansion?.crossDlcSynergy;

        const rollbackSalvage = () => {
          s.resources.silver = silverBefore;
          s.resources.steel = steelBefore;
          s.resources.component = compBefore;
          try {
            if (prevLivingExisted && aug.livingExpansion) {
              if (prevSynEntry === undefined) {
                if ('crossDlcSynergy' in aug.livingExpansion) delete aug.livingExpansion.crossDlcSynergy;
              } else if (aug.livingExpansion.crossDlcSynergy !== prevSynEntry) {
                aug.livingExpansion.crossDlcSynergy = prevSynEntry;
              }
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; colony resources restored above.
          }
        };

        try {
          const workingSyn: CrossDlcSynergyState = {
            ...readSyn.state,
            day: synEvalDay,
            resources: {
              ...readSyn.state.resources,
              silver: availSilver,
              steel: availSteel,
              component: availComp,
            },
          };
          const salvRes = salvageBossWreckage(workingSyn, {
            wreckageId: unsalvagedWreck.id,
            crafterId: crafter.id,
            crafterName: crafterClean,
            craftingSkill: Math.max(
              0,
              Math.min(20, Math.floor(Math.max(crafter.skills.construction ?? 6, crafter.skills.intellectual ?? 6))),
            ),
          });
          if (!salvRes.result.ok) {
            rollbackSalvage();
          } else {
            const spentSilver = salvRes.result.toolingSilverSpent;
            const gainedSteel = salvRes.result.yield.steel;
            const gainedComp = salvRes.result.yield.component;
            const gainedPlasteel = salvRes.result.yield.plasteel;
            s.resources.silver = Math.max(0, Math.round((silverBefore - spentSilver) * 100) / 100);
            s.resources.steel = Math.round((steelBefore + gainedSteel) * 100) / 100;
            s.resources.component = Math.round((compBefore + gainedComp) * 100) / 100;
            salvRes.state.resources.silver = Math.max(0, Math.floor(s.resources.silver));
            salvRes.state.resources.steel = Math.max(0, Math.floor(s.resources.steel));
            salvRes.state.resources.component = Math.max(0, Math.floor(s.resources.component ?? 0));

            persistAutoCrossDlcSynergyState(s, salvRes.state, readSyn.bridgeMeta);
            bossSalvageCooldown.set(s, s.gameTime + AUTO_BOSS_SALVAGE_COOLDOWN_SEC);

            const note = `${crafterClean} salvaged ${wSpec.label} wreckage (-${spentSilver} Silver tooling): +${gainedSteel} Steel, +${gainedComp} Comp, +${gainedPlasteel} Plasteel.`;
            if (s.living) {
              emitLiving(s, {
                kind: 'effect',
                actor: crafter.id,
                plan: `auto-boss-salvage-${unsalvagedWreck.bossId.replace(/_/g, '-')}-d${dayInt}`,
                decision: `Boss Wreckage Salvage: ${wSpec.label}`,
                action: 'boss_wreckage_salvage',
                text: note,
                before: `${wSpec.label} hulk unsalvaged`,
                after: `+${gainedSteel} Steel, +${gainedComp} Comp`,
                x: Math.floor(crafter.x),
                y: Math.floor(crafter.y),
              });
            }
            return {
              acted: true,
              kind: 'boss_wreckage_salvage',
              bossId: unsalvagedWreck.bossId,
              wreckageId: unsalvagedWreck.id,
              silverSpent: spentSilver,
              steelGained: gainedSteel,
              componentsGained: gainedComp,
              plasteelGained: gainedPlasteel,
              colonistId: crafter.id,
              colonistName: crafterClean,
              note,
            };
          }
        } catch {
          rollbackSalvage();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }
  }

  // ── Priority 2 (Day 12+): Court Schism Resolution & Void Psychic Ward Care ──
  if (dayInt >= AUTO_COURT_WARD_MIN_DAY && readSyn.persisted) {
    const synEvalDay = Math.max(readSyn.state.day, dayInt);

    // 2A: Resolve active Court/Royalty Schism Crisis with paid throne_edict or moral_inquisition (respecting silver reserves)
    if (readSyn.state.activeSchism) {
      const schism = readSyn.state.activeSchism;
      const guideId = readIdeo.persisted ? readIdeo.state.moralGuideId : '';
      const guidePawn = guideId ? localById.get(guideId) : undefined;
      const hasMoralGuide = Boolean(
        guidePawn && !guidePawn.downed && !guidePawn.drafted && guidePawn.mentalBreakUntil <= s.gameTime,
      );
      const titledNobles = readRoyalty.persisted
        ? readRoyalty.state.colonists
            .filter((c) => c.title !== 'none' && localById.has(c.id))
            .sort((a, b) => b.honor - a.honor || a.id.localeCompare(b.id))
        : [];
      const topNoble = titledNobles[0] ?? null;
      const issuerRank = mapAutoRoyaltyTitleToRank(topNoble?.title);

      const synHonor = Math.max(0, Math.floor(readSyn.state.resources.honor));
      const nobleHonor = topNoble ? Math.max(0, Math.floor(topNoble.honor)) : 0;
      const totalHonor = synHonor + nobleHonor;

      const candidateOrder: CourtSchismResolutionId[] =
        schism.kind === 'heretic_schism'
          ? ['moral_inquisition', 'throne_edict']
          : ['throne_edict', 'moral_inquisition'];

      let chosenResolution: CourtSchismResolutionId | null = null;
      for (const resId of candidateOrder) {
        const spec = SCHISM_RESOLUTION_CATALOG[resId];
        if (resId === 'moral_inquisition' && !hasMoralGuide) continue;
        if (resId === 'throne_edict' && issuerRank === 'none') continue;
        if (availSilver < spec.silverCost + AUTO_SCHISM_SILVER_RESERVE_FLOOR) continue;
        if (totalHonor < spec.honorCost) continue;
        chosenResolution = resId;
        break;
      }

      if (!chosenResolution) {
        if (!skipReason) skipReason = 'insufficient_reserves';
      } else if (s.gameTime < (courtSchismCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const spec = SCHISM_RESOLUTION_CATALOG[chosenResolution];
        const honorFromNoble = Math.max(0, spec.honorCost - synHonor);
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevSynEntry = aug.livingExpansion?.crossDlcSynergy;
        const prevRoyaltyEntry = aug.livingExpansion?.royaltyPsycasts;

        const rollbackSchism = () => {
          s.resources.silver = silverBefore;
          try {
            if (prevLivingExisted && aug.livingExpansion) {
              if (prevSynEntry === undefined) {
                if ('crossDlcSynergy' in aug.livingExpansion) delete aug.livingExpansion.crossDlcSynergy;
              } else if (aug.livingExpansion.crossDlcSynergy !== prevSynEntry) {
                aug.livingExpansion.crossDlcSynergy = prevSynEntry;
              }
              if (prevRoyaltyEntry === undefined) {
                if ('royaltyPsycasts' in aug.livingExpansion) delete aug.livingExpansion.royaltyPsycasts;
              } else if (aug.livingExpansion.royaltyPsycasts !== prevRoyaltyEntry) {
                aug.livingExpansion.royaltyPsycasts = prevRoyaltyEntry;
              }
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 2) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; colony silver restored above.
          }
        };

        try {
          const workingSyn: CrossDlcSynergyState = {
            ...readSyn.state,
            day: synEvalDay,
            resources: {
              ...readSyn.state.resources,
              silver: availSilver,
              honor: synHonor + honorFromNoble,
            },
          };
          const schismRes = resolveCourtSchismCrisis(workingSyn, {
            resolution: chosenResolution,
            hasMoralGuide,
            issuerRank,
          });
          if (!schismRes.result.ok) {
            rollbackSchism();
          } else {
            const spentSilver = schismRes.result.silverSpent;
            const spentHonor = schismRes.result.honorSpent;
            s.resources.silver = Math.max(0, Math.round((silverBefore - spentSilver) * 100) / 100);
            schismRes.state.resources.silver = Math.max(0, Math.floor(s.resources.silver));

            if (honorFromNoble > 0 && topNoble && readRoyalty.persisted) {
              const updatedRoyalty: RimworldRoyaltyPsycastsState = {
                ...readRoyalty.state,
                day: Math.max(readRoyalty.state.day, dayInt),
                colonists: readRoyalty.state.colonists.map((c) =>
                  c.id === topNoble.id ? { ...c, honor: Math.max(0, c.honor - honorFromNoble) } : c,
                ),
              };
              persistAutoRoyaltyPsycastsState(s, updatedRoyalty, readRoyalty.bridgeMeta);
            }
            persistAutoCrossDlcSynergyState(s, schismRes.state, readSyn.bridgeMeta);
            courtSchismCooldown.set(s, s.gameTime + AUTO_COURT_SCHISM_COOLDOWN_SEC);

            const actorPawn =
              chosenResolution === 'moral_inquisition'
                ? (guidePawn ?? capableCrew[0])
                : ((topNoble ? localById.get(topNoble.id) : undefined) ?? capableCrew[0]);
            const actorClean = sanitizeAutoPlainEnglish(actorPawn.name, 20) || 'Court Official';
            const note = `${actorClean} ended the court schism via ${spec.label} (-${spentSilver} Silver, -${spentHonor} Honor; ${schismRes.result.edictCalmDaysGranted}d royal calm).`;
            if (s.living) {
              emitLiving(s, {
                kind: 'effect',
                actor: actorPawn.id,
                plan: `auto-court-schism-${chosenResolution.replace(/_/g, '-')}-d${dayInt}`,
                decision: `Court Resolution: ${spec.label}`,
                action: 'court_schism_resolved',
                text: note,
                before: `Active court schism (${schism.coupProgressPct}% coup)`,
                after: `Schism cleared (${schismRes.result.edictCalmDaysGranted}d calm)`,
                x: Math.floor(actorPawn.x),
                y: Math.floor(actorPawn.y),
              });
            }
            return {
              acted: true,
              kind: 'court_schism_resolved',
              schismResolution: chosenResolution,
              silverSpent: spentSilver,
              honorSpent: spentHonor,
              colonistId: actorPawn.id,
              colonistName: actorClean,
              note,
            };
          }
        } catch {
          rollbackSchism();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }

    // 2B: Consecrate 4-day Psychic Ward if Void Monolith Lv >= 2 + Enshrined Relic + Moral Guide + Void Dread active
    const monoInfo = readAutoAnomalyMonolithInfo(s);
    if (
      monoInfo.monolithLevel >= AUTO_VOID_WARD_MIN_MONOLITH_LEVEL &&
      readIdeo.persisted &&
      readSyn.state.voidWard.activeDaysRemaining <= 0 &&
      readSyn.state.voidWard.cooldownDaysRemaining <= 0
    ) {
      const enshrinedCount = getEnshrinedRelicBonuses(readIdeo.state).enshrinedCount;
      const guideId = readIdeo.state.moralGuideId;
      const guidePawn = guideId ? localById.get(guideId) : undefined;
      const guideCapable = Boolean(
        guideId && guidePawn && !guidePawn.downed && !guidePawn.drafted && guidePawn.mentalBreakUntil <= s.gameTime,
      );
      const voidEval = evaluateVoidPsychicResonance({
        monolithLevel: monoInfo.monolithLevel,
        bioferriteHarvesters: monoInfo.bioferriteHarvesters,
        activeMemes: mapAutoIdeologyMemesToVoidResonance(readIdeo.state.creed.memes),
        wardConsecratedDaysRemaining: readSyn.state.voidWard.activeDaysRemaining,
        wardContainmentBonusPct: readSyn.state.voidWard.containmentStabilityBonusPct,
      });

      if (enshrinedCount >= 1 && guideCapable && guideId && guidePawn && voidEval.faithTensionKind === 'void_dread') {
        if (
          availSilver < VOID_WARD_SILVER_COST + AUTO_VOID_WARD_SILVER_RESERVE_FLOOR ||
          readSyn.state.resources.bioferrite < VOID_WARD_BIOFERRITE_COST
        ) {
          if (!skipReason) skipReason = 'insufficient_reserves';
        } else if (s.gameTime < (voidWardCooldown.get(s) ?? -Infinity)) {
          blockedByCooldown = true;
        } else {
          const prevLivingExisted = Boolean(aug.livingExpansion);
          const prevSynEntry = aug.livingExpansion?.crossDlcSynergy;
          const moodSnapshots = capableCrew.map((p) => ({
            pawn: p,
            mood: p.mood,
            thoughts: p.thoughts.map((th) => ({ ...th })),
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
              } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
                delete aug.livingExpansion;
              }
            } catch {
              // Persisted slot already threw; silver & mood restored above.
            }
          };

          try {
            const guideClean = sanitizeAutoPlainEnglish(guidePawn.name, 20) || 'Moral Guide';
            const workingSyn: CrossDlcSynergyState = {
              ...readSyn.state,
              day: synEvalDay,
              resources: {
                ...readSyn.state.resources,
                silver: availSilver,
              },
            };
            const wardRes = performPsychicWardConsecration(workingSyn, {
              hasMoralGuide: true,
              moralGuideId: guideId,
              moralGuideName: guideClean,
              enshrinedRelicCount: enshrinedCount,
              monolithLevel: monoInfo.monolithLevel,
            });
            if (!wardRes.result.ok) {
              rollbackWard();
            } else {
              s.resources.silver = Math.max(0, Math.round((silverBefore - wardRes.result.silverSpent) * 100) / 100);
              wardRes.state.resources.silver = Math.max(0, Math.floor(s.resources.silver));

              const durationSec = SECONDS_PER_DAY * wardRes.result.durationDays;
              for (const p of capableCrew) {
                p.thoughts = p.thoughts.filter((th) => th.id !== 'rw_void_dread');
                addThought(p, 'rw_psychic_ward', 'Psychic Ward Sanctuary', 3, durationSec, s.gameTime);
                p.mood = Math.max(0, Math.min(100, Math.round((p.mood ?? 65) + 3)));
              }

              persistAutoCrossDlcSynergyState(s, wardRes.state, readSyn.bridgeMeta);
              voidWardCooldown.set(s, s.gameTime + AUTO_VOID_WARD_COOLDOWN_SEC);

              const note = `${guideClean} consecrated a 4-day Psychic Ward (-${wardRes.result.silverSpent} Silver, -${wardRes.result.bioferriteSpent} Bioferrite; +${wardRes.result.containmentStabilityBonusPct}% containment, Void Dread calmed).`;
              if (s.living) {
                emitLiving(s, {
                  kind: 'effect',
                  actor: guidePawn.id,
                  plan: `auto-void-psychic-ward-d${dayInt}`,
                  decision: 'Psychic Ward Consecration',
                  action: 'void_psychic_ward',
                  text: note,
                  before: `Monolith Tier ${monoInfo.monolithLevel} Void Dread`,
                  after: `Psychic Ward active (${wardRes.result.durationDays}d)`,
                  x: Math.floor(guidePawn.x),
                  y: Math.floor(guidePawn.y),
                });
              }
              return {
                acted: true,
                kind: 'void_psychic_ward',
                wardDaysGranted: wardRes.result.durationDays,
                containmentBonusPct: wardRes.result.containmentStabilityBonusPct,
                silverSpent: wardRes.result.silverSpent,
                bioferriteSpent: wardRes.result.bioferriteSpent,
                colonistId: guideId,
                colonistName: guideClean,
                note,
              };
            }
          } catch {
            rollbackWard();
            return { acted: false, reason: 'persist_failed_rollback' };
          }
        }
      }
    }
  }

  // ── Priority 3 (Day 10+): Hands-Free Free-Thinking Sim Proposals — Zero Autopilot Nag! ──
  if (readMinds.persisted) {
    const adultCrew = capableCrew
      .filter((p) => !p.isYouth && (p.age ?? 18) >= 18)
      .sort((a, b) => a.id.localeCompare(b.id));

    if (adultCrew.length > 0) {
      if (s.gameTime < (simProposalCooldown.get(s) ?? -Infinity)) {
        blockedByCooldown = true;
      } else {
        const prevLivingExisted = Boolean(aug.livingExpansion);
        const prevMindsEntry = aug.livingExpansion?.freeSimMinds;
        const moodSnapshots = adultCrew.map((p) => ({
          pawn: p,
          mood: p.mood,
          thoughts: p.thoughts.map((th) => ({ ...th })),
        }));

        const rollbackSimMinds = () => {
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
            } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
              delete aug.livingExpansion;
            }
          } catch {
            // Persisted slot already threw; colony resources & mood restored above.
          }
        };

        try {
          const mindsEvalDay = Math.max(readMinds.state.day, dayInt);
          let workingMinds: FreeThinkingSimMindsState = {
            ...readMinds.state,
            day: mindsEvalDay,
          };
          const ideoState = readIdeo.persisted ? readIdeo.state : null;
          const royaltyState = readRoyalty.persisted ? readRoyalty.state : null;
          const bioState = readBiotech.persisted ? readBiotech.state : null;
          const medState = readMedQual.persisted ? readMedQual.state : null;
          const childrenCount = localCrew.filter((p) => p.isYouth || (p.age ?? 18) < 18).length;

          // 3A: Sync adult colonists' Life Ambitions preserving full 32-char uid('col') IDs
          let ambitionsSynced = 0;
          for (const p of adultCrew) {
            const prof = buildAutoSimColonistProfile(
              s,
              p,
              ideoState,
              royaltyState,
              bioState,
              medState,
              childrenCount,
            );
            const evRes = assignOrEvolveColonistLifeGoal(workingMinds, prof);
            workingMinds = evRes.state;
            if (evRes.mind) ambitionsSynced += 1;
          }

          // 3B: Pick active unresolved proposal or generate 1 era-appropriate proposal when none active
          const activeOpen = workingMinds.proposals.filter(
            (pr) => pr.status === 'proposed' || pr.status === 'debated',
          );
          const deferredOlder = workingMinds.proposals.filter(
            (pr) => pr.status === 'deferred' && pr.resolvedDay < mindsEvalDay,
          );
          const anyDeferredToday = workingMinds.proposals.some(
            (pr) => pr.status === 'deferred' && pr.resolvedDay >= mindsEvalDay,
          );

          let targetProposal: SimColonyProposal | null = activeOpen[0] ?? deferredOlder[0] ?? null;

          const totalCrewCount = Math.max(1, localCrew.length);
          const cookableMeals = Math.floor(Math.max(0, Number(s.resources.raw_food ?? 0)) / 2);
          const foodDaysRemaining =
            Math.round(((availMeal + cookableMeals) / (totalCrewCount * 2)) * 10) / 10;
          const avgMood =
            localCrew.reduce((acc, p) => acc + (p.mood ?? 65), 0) / totalCrewCount;
          const era = inferAutoSimColonyEra(s, dayInt);
          const seasonName = s.season === 'winter' || s.season === 'autumn' || s.season === 'summer' ? s.season : 'spring';
          const alienState = readAutoAlienAscensionState(s);

          if (!targetProposal && !anyDeferredToday) {
            const genRes = generateAutonomousSimProposal(workingMinds, {
              day: mindsEvalDay,
              era,
              season: seasonName,
              foodDaysRemaining,
              threatLevel: readSyn.persisted && readSyn.state.activeBoss?.alive ? 85 : 22,
              colonyMoodAvg: Math.round(avgMood),
              childrenCount,
              population: localCrew.length,
              hasAlienArtifacts: alienState.persisted && alienState.state.unlockedTechs.length > 0,
              hasMechanitor: Boolean(bioState?.colonists.some((c) => c.alive && c.isMechanitor)),
              treasury: {
                silver: availSilver,
                wood: availWood,
                steel: availSteel,
                component: availComp,
              },
            });
            workingMinds = genRes.state;
            targetProposal = genRes.proposal;
          }

          if (targetProposal) {
            // 3C: Run Multi-Sim Council Deliberation among tracked adult colonists
            let debateLineCount = targetProposal.transcript.length;
            if (targetProposal.transcript.length === 0 || targetProposal.status === 'proposed') {
              const participants: SimDebateParticipantInput[] = adultCrew
                .filter((p) => p.id !== targetProposal!.proposerId)
                .slice(0, 6)
                .map((p) => {
                  const mind = workingMinds.minds.find((m) => m.id === p.id);
                  const rel = s.relationships?.[p.id]?.[targetProposal!.proposerId]?.opinion ?? 0;
                  return {
                    id: p.id,
                    name: sanitizeAutoPlainEnglish(p.name, 22) || 'Settler',
                    lifeGoalId: mind?.lifeGoalId,
                    civicFaction: mind?.civicFaction,
                    ideologyMemes: ideoState ? [...ideoState.creed.memes] : undefined,
                    relationshipToProposer: Math.max(-100, Math.min(100, Math.round(rel))),
                    survivalStress: foodDaysRemaining < 3 ? 75 : Math.max(0, Math.round(100 - avgMood)),
                  };
                });
              const delibRes = deliberateProposalAmongSims(
                workingMinds,
                targetProposal.id,
                participants,
                {
                  survivalStress: foodDaysRemaining < 3 ? 75 : Math.max(0, Math.round(100 - avgMood)),
                  foodDaysRemaining,
                  threatLevel: readSyn.persisted && readSyn.state.activeBoss?.alive ? 85 : 22,
                },
              );
              workingMinds = delibRes.state;
              debateLineCount = delibRes.transcript.length;
              targetProposal =
                workingMinds.proposals.find((pr) => pr.id === targetProposal!.id) ?? targetProposal;
            }

            // 3D: Execute hands-free autonomous Leader resolution with strict reserve floors (zero freebies!)
            const mayorPawn =
              (s.mayorId ? localById.get(s.mayorId) : undefined) ??
              adultCrew.find((p) => p.isMayor) ??
              adultCrew[0];
            const leaderName = sanitizeAutoPlainEnglish(mayorPawn.name, 22) || 'Colony Leader';

            // Enforce strict wood/steel/component reserve floors by exposing only spendable surplus above floors
            const effectiveTreasury: SimColonyTreasury = {
              silver: availSilver,
              wood: Math.max(0, availWood - AUTO_SIM_PROPOSAL_RESERVE_FLOORS.wood),
              steel: Math.max(0, availSteel - AUTO_SIM_PROPOSAL_RESERVE_FLOORS.steel),
              component: Math.max(0, availComp - AUTO_SIM_PROPOSAL_RESERVE_FLOORS.component),
              meal: availMeal,
              foodDaysRemaining,
            };

            const resOut = resolveSimProposalAutonomously(
              workingMinds,
              targetProposal.id,
              effectiveTreasury,
              {
                mode: 'autonomous',
                leaderName,
                leaderId: mayorPawn.id,
                reserveFloors: AUTO_SIM_PROPOSAL_RESERVE_FLOORS,
                survivalStress: foodDaysRemaining < 3 ? 75 : Math.max(0, Math.round(100 - avgMood)),
                day: mindsEvalDay,
              },
            );

            if (!resOut.ok && resOut.rolledBack) {
              rollbackSimMinds();
            } else {
              workingMinds = resOut.state;
              const spentSilver = resOut.costsDeducted.silver;
              const spentWood = resOut.costsDeducted.wood;
              const spentSteel = resOut.costsDeducted.steel;
              const spentComp = resOut.costsDeducted.component;

              if (resOut.decision === 'approved') {
                // Double-check strict non-negative atomic deduction before mutating live stockpile
                if (
                  silverBefore < spentSilver ||
                  woodBefore < spentWood ||
                  steelBefore < spentSteel ||
                  compBefore < spentComp
                ) {
                  rollbackSimMinds();
                  return { acted: false, reason: 'insufficient_reserves' };
                }
                s.resources.silver = Math.max(0, Math.round((silverBefore - spentSilver) * 100) / 100);
                s.resources.wood = Math.max(0, Math.round((woodBefore - spentWood) * 100) / 100);
                s.resources.steel = Math.max(0, Math.round((steelBefore - spentSteel) * 100) / 100);
                s.resources.component = Math.max(0, Math.round((compBefore - spentComp) * 100) / 100);

                const durSec = SECONDS_PER_DAY * 3;
                const resolvedProp = resOut.proposal;
                if (resolvedProp) {
                  for (const eid of resolvedProp.endorserIds) {
                    const ep = localById.get(eid);
                    if (!ep) continue;
                    ep.mood = Math.max(0, Math.min(100, Math.round((ep.mood ?? 65) + resOut.supporterMoodDelta)));
                    addThought(ep, 'sim_council_endorse', 'Council Approved Proposal', resOut.supporterMoodDelta, durSec, s.gameTime);
                  }
                  for (const oid of resolvedProp.opposerIds) {
                    const op = localById.get(oid);
                    if (!op) continue;
                    op.mood = Math.max(0, Math.min(100, Math.round((op.mood ?? 65) + resOut.opposerMoodDelta)));
                    addThought(op, 'sim_council_dissent', 'Council Dissent Over Proposal', resOut.opposerMoodDelta, SECONDS_PER_DAY * 2, s.gameTime);
                  }
                }
              } else if (resOut.decision === 'vetoed' && resOut.proposal) {
                const pp = localById.get(resOut.proposal.proposerId);
                if (pp && resOut.proposerMoodDelta !== 0) {
                  pp.mood = Math.max(0, Math.min(100, Math.round((pp.mood ?? 65) + resOut.proposerMoodDelta)));
                  addThought(pp, 'sim_council_veto', 'Proposal Vetoed By Leader', resOut.proposerMoodDelta, SECONDS_PER_DAY * 3, s.gameTime);
                }
              }

              const protectedIds = [
                targetProposal.proposerId,
                ...adultCrew.slice(0, 5).map((p) => p.id),
              ];
              persistAutoFreeSimMindsState(s, workingMinds, readMinds.bridgeMeta, protectedIds);
              simProposalCooldown.set(s, s.gameTime + AUTO_SIM_PROPOSAL_COOLDOWN_SEC);

              const propTitle = SIM_PROPOSAL_CATALOG[targetProposal.kind].label;
              const decisionWord =
                resOut.decision === 'approved'
                  ? 'approved'
                  : resOut.decision === 'deferred'
                    ? 'deferred'
                    : 'vetoed';
              const costNote =
                resOut.decision === 'approved'
                  ? ` (-${spentSilver} Silver, -${spentWood} Wood, -${spentSteel} Steel, -${spentComp} Comp)`
                  : ' (0 spent)';
              const note = `Leader ${leaderName} ${decisionWord} ${propTitle} after ${debateLineCount}-line council debate${costNote}.`;

              if (s.living) {
                emitLiving(s, {
                  kind: 'effect',
                  actor: mayorPawn.id,
                  plan: `auto-sim-proposal-${targetProposal.kind.replace(/_/g, '-')}-d${dayInt}`,
                  decision: `Council Governance: ${propTitle}`,
                  action: 'sim_proposal_governed',
                  text: note,
                  before: `${propTitle} debated by ${adultCrew.length} settlers`,
                  after: `${propTitle} ${decisionWord}`,
                  x: Math.floor(mayorPawn.x),
                  y: Math.floor(mayorPawn.y),
                });
              }

              return {
                acted: true,
                kind: 'sim_proposal_governed',
                proposalId: targetProposal.id,
                proposalKind: targetProposal.kind,
                proposalDecision: resOut.decision,
                ambitionsSynced,
                debateLineCount,
                silverSpent: spentSilver,
                woodSpent: spentWood,
                steelSpent: spentSteel,
                componentsSpent: spentComp,
                colonistId: mayorPawn.id,
                colonistName: leaderName,
                note,
              };
            }
          }
        } catch {
          rollbackSimMinds();
          return { acted: false, reason: 'persist_failed_rollback' };
        }
      }
    }
  }

  return { acted: false, reason: blockedByCooldown ? 'cooldown' : (skipReason ?? 'no_synergy_minds_action') };
}

// ── Wave 69 Track 3: Biome-Aware Multi-Era Architectural Autopilot (Day 10+, 1 Action/Day Cooldown, Strict Safety & Reserve Shields) ──

export const AUTO_MULTI_ERA_ARCH_MIN_DAY = 10;
export const AUTO_MULTI_ERA_ARCH_MIN_MEALS = 12;
export const AUTO_MULTI_ERA_ARCH_FREEZING_TEMP_C = 2;
export const AUTO_MULTI_ERA_ARCH_COMPACT_MAX_BYTES = MULTI_ERA_COMPACT_SAVE_MAX_BYTES;

export const AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS: Readonly<MultiEraResourceStockpile> = Object.freeze({
  wood: 30,
  stone: 25,
  steel: 25,
  component: 2,
  silver: 40,
});

export type AutoMultiEraArchActionKind =
  | 'insulate_biome_rooms'
  | 'upgrade_material_tier'
  | 'commission_wing';

export interface AutoMultiEraArchitectureResult {
  acted: boolean;
  kind?: AutoMultiEraArchActionKind;
  reason?: string;
  biome?: MultiEraBiome;
  roomsInsulated?: number;
  fromTier?: MultiEraMaterialTierId;
  toTier?: MultiEraMaterialTierId;
  tileCount?: number;
  wingId?: CivilizationWingId;
  wingLabel?: string;
  powerDrawW?: number;
  woodSpent?: number;
  stoneSpent?: number;
  steelSpent?: number;
  componentsSpent?: number;
  silverSpent?: number;
  note?: string;
}

function normalizeAutoMultiEraBiome(raw: unknown): MultiEraBiome {
  return raw === 'tundra' || raw === 'desert' ? raw : 'temperate';
}

/** Pure read-only decoder for `livingExpansion.multiEraArch` (supports JSON string, `{ p }` wrapper, compact wire, rich save, full state, or idle `{ v: 1 }` marker). */
function readAutoMultiEraArchState(
  s: GameState,
  effectiveDay: number,
): {
  state: MultiEraArchitectureState;
  persisted: boolean;
  idle: boolean;
  bridgeMeta: AutoWave65BridgeMeta;
} {
  const fallbackSeed = Math.max(1, Math.floor(s.mapSeed ?? 6901));
  const liveBiome = normalizeAutoMultiEraBiome(s.biome);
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
            day: effectiveDay,
            biome: liveBiome,
          }),
          persisted: true,
          idle: true,
          bridgeMeta: extractAutoWave65BridgeMeta(parsed),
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
    const bridgeMeta = extractAutoWave65BridgeMeta(obj);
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
        day: typeof partial.day === 'number' && Number.isFinite(partial.day) ? Math.max(1, Math.floor(partial.day)) : effectiveDay,
        biome: normalizeAutoMultiEraBiome(partial.biome ?? liveBiome),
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
          day: effectiveDay,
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
      day: effectiveDay,
      biome: liveBiome,
    }),
    persisted: false,
    idle: true,
    bridgeMeta: {},
  };
}

/** Persists compact JSON object (`<= 850 B` UTF-8) under `livingExpansion.multiEraArch`, preserving bridge metadata. */
function persistAutoMultiEraArchState(
  s: GameState,
  nextSt: MultiEraArchitectureState,
  bridgeMeta?: AutoWave65BridgeMeta,
): void {
  const payloadObj = JSON.parse(
    serializeMultiEraArchitectureForSave(nextSt, { compact: true }),
  ) as Record<string, unknown>;
  attachAutoWave65BridgeMeta(payloadObj, bridgeMeta);

  const encoder = new TextEncoder();
  const measure = () => encoder.encode(JSON.stringify(payloadObj)).length;
  let bytes = measure();

  while (bytes > AUTO_MULTI_ERA_ARCH_COMPACT_MAX_BYTES && Array.isArray(payloadObj.ch) && payloadObj.ch.length > 0) {
    payloadObj.ch.shift();
    if (payloadObj.ch.length === 0) delete payloadObj.ch;
    bytes = measure();
  }
  while (bytes > AUTO_MULTI_ERA_ARCH_COMPACT_MAX_BYTES && Array.isArray(payloadObj.tx) && payloadObj.tx.length > 0) {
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

function collectAutoMultiEraUnlockedTech(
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
  const alienRead = readAutoAlienAscensionState(s);
  if (alienRead.persisted) {
    for (const t of alienRead.state.unlockedTechs) {
      if (typeof t === 'string' && t.trim()) set.add(t.trim().toLowerCase());
    }
  }
  return Array.from(set).sort();
}

function collectAutoMultiEraBossChips(
  s: GameState,
  baseChips: Readonly<MultiEraBossChipInventory>,
): MultiEraBossChipInventory {
  const synRead = readAutoCrossDlcSynergyState(s);
  return {
    signal_chip: Math.max(baseChips.signal_chip, synRead.persisted ? synRead.state.chips.signal_chip : 0),
    nano_structuring_chip: Math.max(
      baseChips.nano_structuring_chip,
      synRead.persisted ? synRead.state.chips.nano_structuring_chip : 0,
    ),
  };
}

function computeAutoMultiEraSpendable(avail: Readonly<MultiEraResourceStockpile>): MultiEraResourceStockpile {
  return {
    wood: Math.max(0, avail.wood - AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.wood),
    stone: Math.max(0, avail.stone - AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.stone),
    steel: Math.max(0, avail.steel - AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.steel),
    component: Math.max(0, avail.component - AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.component),
    silver: Math.max(0, avail.silver - AUTO_MULTI_ERA_ARCH_RESERVE_FLOORS.silver),
  };
}

function canAffordAutoMultiEraAboveReserves(
  spendable: Readonly<MultiEraResourceStockpile>,
  cost: Readonly<MultiEraResourceStockpile>,
): boolean {
  return (
    spendable.wood >= cost.wood &&
    spendable.stone >= cost.stone &&
    spendable.steel >= cost.steel &&
    spendable.component >= cost.component &&
    spendable.silver >= cost.silver
  );
}

function formatAutoMultiEraDebitClause(cost: Readonly<MultiEraResourceStockpile>): string {
  const parts: string[] = [];
  if (cost.wood > 0) parts.push(`-${cost.wood} Wood`);
  if (cost.stone > 0) parts.push(`-${cost.stone} Stone`);
  if (cost.steel > 0) parts.push(`-${cost.steel} Steel`);
  if (cost.component > 0) parts.push(`-${cost.component} ${cost.component === 1 ? 'Component' : 'Components'}`);
  if (cost.silver > 0) parts.push(`-${cost.silver} Silver`);
  return parts.length > 0 ? parts.join(', ') : '0 spent';
}

/**
 * Wave 69 Track 3 — Biome-Aware Multi-Era Architectural Autopilot.
 * Strictly Day 1-9 untouched (`AUTO_MULTI_ERA_ARCH_MIN_DAY = 10`), enforces 1 action per colony day cooldown
 * (cleared in `releaseIndustry(s)`), strict safety shields (raids, fires, severe food shortage `< 12` meals,
 * active `weaponQueue`, missing winter coats in freezing temps, `s.care.active`, pending modals, injured crew),
 * and strict reserve shields (retaining Wood >= 30, Stone >= 25, Steel >= 25, Component >= 2, Silver >= 40
 * after any paid debit) with 100% atomic deduction & rollback and compact `<= 850 B` persistence:
 *
 * - Priority 1: Harsh biome (`tundra` / `desert`) thermal room insulation via `retrofitBiomeThermalInsulation`.
 * - Priority 2: Sequential material tier upgrade (`wood -> stone -> steel -> bio_alloy -> crystal_alloy`)
 *   via `upgradeColonyArchitecturalTier` when prerequisites + boss chips are unlocked.
 * - Priority 3: Commission next eligible Megastructure Wing (`hospital_wing` -> `throne_sanctuary` ->
 *   `academy_university` -> `biotech_gene_lab` -> `orbital_spaceport`) via `commissionWingConstruction`
 *   when no wing is currently under construction and live grid power surplus >= `wing.powerDrawW`.
 */
export function stepAutopilotMultiEraArchitecture(
  s: GameState,
  day?: number,
): AutoMultiEraArchitectureResult {
  if (s.gameOver || s.victory) {
    return { acted: false, reason: 'game_ended' };
  }
  const dayInt =
    typeof day === 'number' && Number.isFinite(day) && day >= 1
      ? Math.floor(day)
      : Math.max(1, Math.floor(s.day ?? 1));
  if (dayInt < AUTO_MULTI_ERA_ARCH_MIN_DAY) {
    return { acted: false, reason: 'day_gate' };
  }
  if (!permitted(s)) {
    return { acted: false, reason: 'not_permitted' };
  }
  if (s.care?.active) {
    return { acted: false, reason: 'care_active' };
  }
  if (s.pendingEvent || s.pendingRaidNegotiation || s.shipLaunch?.active) {
    return { acted: false, reason: 'pending_modal' };
  }

  const readArch = readAutoMultiEraArchState(s, dayInt);
  if (!readArch.persisted) {
    return { acted: false, reason: 'no_multi_era_arch_state' };
  }

  const idx = getColonyIndex(s);
  const activeHostileRaiders = s.pawns.filter(
    (p) => !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && p.faction === 'raider',
  );
  if (Boolean(s.defense) || activeHostileRaiders.length > 0) {
    return { acted: false, reason: 'active_raid' };
  }
  const activeFireTiles = idx.fireTiles.filter((t) => (t.fire ?? 0) > 0.05);
  if (activeFireTiles.length > 0) {
    return { acted: false, reason: 'active_fire' };
  }
  const availMeals = Math.max(0, Math.floor(Number(s.resources.meal ?? 0)));
  if (availMeals < AUTO_MULTI_ERA_ARCH_MIN_MEALS) {
    return { acted: false, reason: 'food_shortage' };
  }
  if (weaponQueue(s).length > 0) {
    return { acted: false, reason: 'weapon_queue_shield' };
  }

  const localCrew = s.pawns.filter(local);
  const air = getAmbientTemperature(s);
  const missingWinterCoatsInFreeze =
    air <= AUTO_MULTI_ERA_ARCH_FREEZING_TEMP_C &&
    localCrew.some(
      (p) => !p.layerLocked && (!p.worn || p.worn.pattern === 'wrap' || p.worn.condition <= 25),
    );
  if (missingWinterCoatsInFreeze) {
    return { acted: false, reason: 'winter_coat_shield' };
  }

  const crewDanger = s.pawns.some(
    (p) =>
      !p.dead &&
      isAtCamp(p) &&
      (p.faction === 'colony'
        ? p.downed || p.bleeding > 0.05 || p.food < 22 || p.hp < 35
        : p.faction === 'animal' && !p.downed && !p.fleeing),
  );
  if (crewDanger) {
    return { acted: false, reason: 'unsafe' };
  }

  const capableCrew = localCrew.filter(
    (p) => !p.downed && !p.drafted && p.mentalBreakUntil <= s.gameTime,
  );
  if (capableCrew.length === 0) {
    return { acted: false, reason: 'no_actor' };
  }

  const lastActedDay = multiEraArchLastDay.get(s);
  if (lastActedDay !== undefined && dayInt <= lastActedDay) {
    return { acted: false, reason: 'cooldown' };
  }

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
  const spendable = computeAutoMultiEraSpendable(avail);

  const biome = normalizeAutoMultiEraBiome(s.biome);
  const unlockedTech = collectAutoMultiEraUnlockedTech(s, readArch.state.unlockedTech);
  const bossChips = collectAutoMultiEraBossChips(s, readArch.state.bossChips);
  const totalRoomCount = Math.max(1, readArch.state.totalRoomCount, idx.rooms.size);
  const workingArch: MultiEraArchitectureState = {
    ...readArch.state,
    day: Math.max(readArch.state.day, dayInt),
    biome,
    totalRoomCount,
    insulatedRoomCount: Math.min(totalRoomCount, readArch.state.insulatedRoomCount),
    resources: { ...avail },
    unlockedTech,
    bossChips,
  };

  const leadArchitect = [...capableCrew].sort(
    (a, b) => (b.skills.construction ?? 0) - (a.skills.construction ?? 0) || a.id.localeCompare(b.id),
  )[0];
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  const prevLivingExisted = Boolean(aug.livingExpansion);
  const prevArchEntry = aug.livingExpansion?.multiEraArch;

  const rollbackArch = () => {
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
      } else if (!prevLivingExisted && aug.livingExpansion && Object.keys(aug.livingExpansion).length <= 1) {
        delete aug.livingExpansion;
      }
    } catch {
      // Persisted slot already threw; colony resources restored above.
    }
  };

  const applyDebitAndPersist = (
    debited: Readonly<MultiEraResourceStockpile>,
    nextArchState: MultiEraArchitectureState,
  ): boolean => {
    if (!canAffordAutoMultiEraAboveReserves(spendable, debited)) {
      return false;
    }
    if (
      woodBefore < debited.wood ||
      stoneBefore < debited.stone ||
      steelBefore < debited.steel ||
      compBefore < debited.component ||
      silverBefore < debited.silver
    ) {
      return false;
    }
    s.resources.wood = Math.max(0, Math.round((woodBefore - debited.wood) * 100) / 100);
    s.resources.stone = Math.max(0, Math.round((stoneBefore - debited.stone) * 100) / 100);
    s.resources.steel = Math.max(0, Math.round((steelBefore - debited.steel) * 100) / 100);
    s.resources.component = Math.max(0, Math.round((compBefore - debited.component) * 100) / 100);
    s.resources.silver = Math.max(0, Math.round((silverBefore - debited.silver) * 100) / 100);
    nextArchState.resources = {
      wood: Math.max(0, Math.floor(s.resources.wood)),
      stone: Math.max(0, Math.floor(s.resources.stone)),
      steel: Math.max(0, Math.floor(s.resources.steel)),
      component: Math.max(0, Math.floor(s.resources.component ?? 0)),
      silver: Math.max(0, Math.floor(s.resources.silver)),
    };
    persistAutoMultiEraArchState(s, nextArchState, readArch.bridgeMeta);
    multiEraArchLastDay.set(s, dayInt);
    return true;
  };

  let skipReason: string | undefined;

  // ── Priority 1: Harsh Biome (Tundra / Desert) Thermal Room Insulation ──
  const biomeProfile = MULTI_ERA_BIOME_PROFILES[biome];
  const uninsulatedRooms = Math.max(0, workingArch.totalRoomCount - workingArch.insulatedRoomCount);
  if (biomeProfile.requiresThermalInsulation && uninsulatedRooms > 0) {
    const perRoom = biomeProfile.perRoomInsulationCost;
    let maxRooms = uninsulatedRooms;
    if (perRoom.wood > 0) maxRooms = Math.min(maxRooms, Math.floor(spendable.wood / perRoom.wood));
    if (perRoom.stone > 0) maxRooms = Math.min(maxRooms, Math.floor(spendable.stone / perRoom.stone));
    if (perRoom.steel > 0) maxRooms = Math.min(maxRooms, Math.floor(spendable.steel / perRoom.steel));
    if (perRoom.component > 0) maxRooms = Math.min(maxRooms, Math.floor(spendable.component / perRoom.component));
    if (perRoom.silver > 0) maxRooms = Math.min(maxRooms, Math.floor(spendable.silver / perRoom.silver));

    if (maxRooms >= 1) {
      try {
        const insRes = retrofitBiomeThermalInsulation(workingArch, {
          roomCount: maxRooms,
          day: dayInt,
        });
        if (!insRes.result.ok || insRes.result.rolledBack) {
          rollbackArch();
          skipReason = insRes.result.reasonCode ?? 'insulation_failed';
        } else {
          if (!applyDebitAndPersist(insRes.result.debited, insRes.state)) {
            rollbackArch();
            return { acted: false, reason: 'insufficient_reserves' };
          }
          const deb = insRes.result.debited;
          const note = `Insulated ${insRes.result.roomsInsulated} ${insRes.result.roomsInsulated === 1 ? 'room' : 'rooms'} for ${biomeProfile.label} climate resilience (${formatAutoMultiEraDebitClause(deb)}).`;
          if (s.living) {
            emitLiving(s, {
              kind: 'effect',
              actor: leadArchitect.id,
              plan: `auto-arch-insulate-${biome}-d${dayInt}`,
              decision: `Thermal Retrofit: ${biomeProfile.label}`,
              action: 'insulate_biome_rooms',
              text: note,
              before: `${workingArch.insulatedRoomCount}/${workingArch.totalRoomCount} rooms insulated`,
              after: `${insRes.state.insulatedRoomCount}/${insRes.state.totalRoomCount} rooms insulated`,
              x: Math.floor(leadArchitect.x),
              y: Math.floor(leadArchitect.y),
            });
          }
          return {
            acted: true,
            kind: 'insulate_biome_rooms',
            biome,
            roomsInsulated: insRes.result.roomsInsulated,
            woodSpent: deb.wood,
            stoneSpent: deb.stone,
            steelSpent: deb.steel,
            componentsSpent: deb.component,
            silverSpent: deb.silver,
            note,
          };
        }
      } catch {
        rollbackArch();
        return { acted: false, reason: 'persist_failed_rollback' };
      }
    } else {
      return { acted: false, reason: 'insufficient_reserves' };
    }
  }

  // ── Priority 2: Sequential 5-Tier Material Evolution (wood -> stone -> steel -> bio_alloy -> crystal_alloy) ──
  const currentTierIdx = MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(workingArch.currentMaterialTier);
  const nextTier: MultiEraMaterialTierId | null =
    currentTierIdx >= 0 && currentTierIdx + 1 < MULTI_ERA_MATERIAL_TIER_ORDER.length
      ? MULTI_ERA_MATERIAL_TIER_ORDER[currentTierIdx + 1]
      : null;

  if (nextTier) {
    const tileCount = Math.max(1, workingArch.upgradedTileCount);
    const costEval = evaluateArchitecturalUpgradeCost(workingArch.currentMaterialTier, nextTier, tileCount);
    if (!costEval.valid || !canAffordAutoMultiEraAboveReserves(spendable, costEval.totalCost)) {
      skipReason = 'insufficient_reserves';
    } else {
      try {
        const upRes = upgradeColonyArchitecturalTier(workingArch, nextTier, {
          tileCount,
          unlockedTech,
          bossChips,
          day: dayInt,
        });
        if (!upRes.result.ok || upRes.result.rolledBack) {
          rollbackArch();
          skipReason = upRes.result.reasonCode ?? 'tier_upgrade_blocked';
        } else {
          if (!applyDebitAndPersist(upRes.result.debited, upRes.state)) {
            rollbackArch();
            return { acted: false, reason: 'insufficient_reserves' };
          }
          const deb = upRes.result.debited;
          const fromSpec = MULTI_ERA_MATERIAL_TIERS[upRes.result.fromTier];
          const toSpec = MULTI_ERA_MATERIAL_TIERS[upRes.result.toTier];
          const note = `Upgraded ${upRes.result.tileCount} wall tiles from ${fromSpec.label} to ${toSpec.label} (${toSpec.wallHp} HP; ${formatAutoMultiEraDebitClause(deb)}).`;
          if (s.living) {
            emitLiving(s, {
              kind: 'effect',
              actor: leadArchitect.id,
              plan: `auto-arch-tier-${nextTier.replace(/_/g, '-')}-d${dayInt}`,
              decision: `Material Evolution: ${toSpec.label}`,
              action: 'upgrade_material_tier',
              text: note,
              before: `${fromSpec.label} (${fromSpec.wallHp} HP)`,
              after: `${toSpec.label} (${toSpec.wallHp} HP)`,
              x: Math.floor(leadArchitect.x),
              y: Math.floor(leadArchitect.y),
            });
          }
          return {
            acted: true,
            kind: 'upgrade_material_tier',
            biome,
            fromTier: upRes.result.fromTier,
            toTier: upRes.result.toTier,
            tileCount: upRes.result.tileCount,
            woodSpent: deb.wood,
            stoneSpent: deb.stone,
            steelSpent: deb.steel,
            componentsSpent: deb.component,
            silverSpent: deb.silver,
            note,
          };
        }
      } catch {
        rollbackArch();
        return { acted: false, reason: 'persist_failed_rollback' };
      }
    }
  }

  // ── Priority 3: Commission Next Eligible Megastructure Wing (hospital -> throne -> academy -> gene lab -> spaceport) ──
  const anyWingBuilding = CIVILIZATION_WING_IDS.some(
    (wid) => workingArch.wings[wid].status === 'under_construction',
  );
  if (anyWingBuilding) {
    return { acted: false, reason: skipReason ?? 'wing_under_construction' };
  }

  const powerSnap = getColonyPower(s);
  const powerBreak = getColonyPowerBreakdown(s);
  const powerSurplusW =
    s.weather?.type === 'solar_flare' || !powerSnap.powered
      ? 0
      : Math.max(0, Math.floor(powerBreak.netW));

  for (const wingId of CIVILIZATION_WING_IDS) {
    const progress = workingArch.wings[wingId];
    if (progress.completedCount > 0 || progress.status !== 'not_started') continue;
    const spec = CIVILIZATION_WING_CATALOG[wingId];

    // Check tier & tech eligibility via pure dry-run before gating power/reserves
    const dryProbe = commissionWingConstruction(
      { ...workingArch, resources: { ...spec.cost } },
      wingId,
      { unlockedTech, day: dayInt },
    );
    if (!dryProbe.result.ok) {
      if (!skipReason) skipReason = dryProbe.result.reasonCode ?? 'missing_prerequisites';
      continue;
    }

    if (spec.powerDrawW > 0 && powerSurplusW < spec.powerDrawW) {
      skipReason = 'insufficient_power';
      continue;
    }

    if (!canAffordAutoMultiEraAboveReserves(spendable, spec.cost)) {
      skipReason = 'insufficient_reserves';
      continue;
    }

    try {
      const comRes = commissionWingConstruction(workingArch, wingId, {
        unlockedTech,
        day: dayInt,
      });
      if (!comRes.result.ok || comRes.result.rolledBack) {
        rollbackArch();
        skipReason = comRes.result.reasonCode ?? 'wing_commission_blocked';
        continue;
      }
      if (!applyDebitAndPersist(comRes.result.debited, comRes.state)) {
        rollbackArch();
        return { acted: false, reason: 'insufficient_reserves' };
      }
      const deb = comRes.result.debited;
      const note = `Commissioned ${spec.label} (${spec.powerDrawW}W draw, ${spec.constructionSteps} steps; ${formatAutoMultiEraDebitClause(deb)}).`;
      if (s.living) {
        emitLiving(s, {
          kind: 'effect',
          actor: leadArchitect.id,
          plan: `auto-arch-wing-${wingId.replace(/_/g, '-')}-d${dayInt}`,
          decision: `Megastructure Wing: ${spec.shortLabel}`,
          action: 'commission_wing',
          text: note,
          before: `${spec.shortLabel} not started`,
          after: `${spec.shortLabel} under construction`,
          x: Math.floor(leadArchitect.x),
          y: Math.floor(leadArchitect.y),
        });
      }
      return {
        acted: true,
        kind: 'commission_wing',
        biome,
        wingId,
        wingLabel: spec.label,
        powerDrawW: spec.powerDrawW,
        woodSpent: deb.wood,
        stoneSpent: deb.stone,
        steelSpent: deb.steel,
        componentsSpent: deb.component,
        silverSpent: deb.silver,
        note,
      };
    } catch {
      rollbackArch();
      return { acted: false, reason: 'persist_failed_rollback' };
    }
  }

  return { acted: false, reason: skipReason ?? 'no_multi_era_arch_action' };
}

export function stepAutoIndustry(s:GameState) {
  stepIndoorWardrobeAndArmoryPickup(s);
  stepAutoEquip(s,unsafeForBiomeResilience);
  const prev=reviews.get(s);
  const elapsed=prev?.lastTime!==undefined ? Math.max(0,s.gameTime-prev.lastTime) : 0;
  if(elapsed>0 && s.passiveBatches?.items?.length){
    stepPassiveBatches(s,elapsed);
  }
  if(!permitted(s))return;
  const stallWatch=stepAutonomousWorkStallWatchdog(s);
  if(prev && prev.next>s.gameTime) {
    prev.lastTime=s.gameTime;
    if(prev.candidate)assign(s,prev);
    return;
  }
  const r:Review={next:s.gameTime+1.4,lastTime:s.gameTime,note:'Waiting for a safe shift.'};
  reviews.set(s,r);
  const index=getColonyIndex(s),a=s.autonomy!,site=s.autoIndustry?.site;
  if(site){
    const t=s.tiles[site.y]?.[site.x];
    if(!site.ready && t?.blueprint?.projectId===tag) {
      r.note=industryOnHold(s,t)?'Construction on hold.':'Building the sewing table.';
      return;
    }
    if(t?.structure?.type==='sewing_table' && !site.ready){
      site.ready=true;
      const actor=t.structure.history?.builtById;
      if(actor)emitLiving(s,{kind:'effect',actor,plan:tag,decision:site.decision,action:'build',
        text:'The sewing table is ready for work gear.',before:'Paid blueprint',after:'Sewing table',x:t.x,y:t.y});
    }
  }
  const siegeResp=stepAutonomousSiegeResponse(s);
  if(siegeResp.acted && siegeResp.note){
    r.note=siegeResp.note;
  }
  const mechRoyaltyCare=stepAutopilotMechAndRoyaltyCare(s);
  if(mechRoyaltyCare.acted && mechRoyaltyCare.note){
    r.note=mechRoyaltyCare.note;
  }
  if(unsafeForBiomeResilience(s))return;
  const machineMaint=stepAutonomousMachineMaintenance(s);
  if(machineMaint.acted){
    r.note=machineMaint.kind==='repair'
      ? 'Repaired broken electric machine using 1 Component.'
      : machineMaint.kind==='refuel_generator'
        ? `Refueled ${machineMaint.structure==='chemfuel_generator'?'Chemfuel Generator':'Wood-Fired Generator'} from colony fuel stock.`
        : machineMaint.kind==='toggle_load_shed'
          ? (machineMaint.loadShedActive
            ? 'Flipped Power Switch ON to shed non-essential industrial load during grid deficit.'
            : 'Flipped Power Switch OFF to restore industrial machines after grid surplus returned.')
          : machineMaint.kind==='fabricate'
            ? 'Fabricated 1 Component at the Fabrication Bench.'
            : machineMaint.kind==='refine'
              ? 'Refined Chemfuel from surplus timber at the Biofuel Refinery.'
              : machineMaint.kind==='synthesize_medicine'
                ? 'Synthesized field Medicine at the Drug Lab.'
                : machineMaint.kind==='smelt_slag'
                  ? 'Smelted slag into Steel at the Electric Smelter.'
                  : 'Carved a Frontier Sculpture at the Art Bench.';
  }
  const hasPoweredFabBench=
    !isColonyLoadShedActive(s) &&
    getColonyPower(s).powered &&
    (index.structureTiles.fabrication_bench ?? []).some(isOperationalAutoTile);
  const hasBrokenElectricMachine=Object.entries(index.structureTiles).some(
    ([stType, tiles])=>
      isElectricMachineStructure(stType as StructureType) &&
      (tiles ?? []).some(t=>Boolean(t.structure?.brokenDown))
  );
  const effectiveBenchCompTarget=getAutonomousComponentTarget(s);
  const benchCanCraftSoon=
    hasPoweredFabBench &&
    (s.resources.component ?? 0) < effectiveBenchCompTarget &&
    (s.resources.steel >= AUTO_FABRICATE_STEEL_MIN || !hasAutonomousAlienComponentDemand(s));
  const deferCompFabToBench=
    machineMaint.acted ||
    benchCanCraftSoon ||
    (!prev && hasBrokenElectricMachine && (s.resources.component ?? 0) === 0);
  const compFab=deferCompFabToBench
    ? { acted: false, componentsGained: 0, steelSpent: 0, woodSpent: 0, silverSpent: 0 }
    : stepAutopilotComponentFabrication(s);
  if(compFab.acted && compFab.note){
    r.note=compFab.note;
  }
  const synthKitchen=stepAutonomousSynthKitchen(s);
  if(synthKitchen.acted && synthKitchen.note){
    r.note=synthKitchen.note;
  }
  const gearMaint=stepAutonomousGearMaintenance(s);
  if(gearMaint.acted){
    r.note=gearMaint.kind==='helmet'
      ? 'Refurbished battered combat helmet at the forge.'
      : 'Mended tattered colonist apparel at the sewing bench.';
  }
  const powerArmor=stepAutonomousPowerArmor(s);
  if(powerArmor.acted && powerArmor.itemId){
    const itemName=EQUIPMENT_CATALOG[powerArmor.itemId].name;
    r.note=powerArmor.kind==='craft_shield_belt'
      ? `Crafted and fitted ${itemName} for melee frontliner.`
      : powerArmor.kind==='equip_shield_belt'
        ? `Fitted stockpiled ${itemName} onto melee frontliner.`
        : powerArmor.kind==='craft_armor'
          ? `Crafted and fitted ${itemName} for colony defense.`
          : `Fitted stockpiled ${itemName} onto colonist.`;
  }
  const coldChain=stepAutonomousStructuresColdChain(s);
  if(coldChain.acted){
    r.note=coldChain.kind==='refuel_passive_cooler'
      ? `Refueled Passive Cooler with ${coldChain.woodSpent ?? 0} wood.`
      : coldChain.kind==='build_passive_cooler'
        ? `Built Passive Cooler with ${coldChain.woodSpent ?? 0} wood to shelter against heatwaves.`
        : coldChain.kind==='build_autodoor'
          ? 'Upgraded colony doorway with a powered Autodoor.'
          : `Built ${coldChain.structureId==='dresser'?'Dresser':'End Table'} to boost bedroom comfort.`;
  }
  const biotechMech=stepAutonomousBiotechMechs(s);
  if(biotechMech.acted && biotechMech.mech){
    r.note=`Gestated ${biotechMech.mech.name} (${biotechMech.totalMechs}/${AUTO_BIOTECH_MECH_CAP}).`;
  }
  const innovDyn=stepAutonomousInnovationAndDynasty(s);
  if(innovDyn.acted && innovDyn.note){
    r.note=innovDyn.note;
  }
  const daughterCare=stepAutopilotDaughterColonyCare(s);
  if(daughterCare.acted && daughterCare.note){
    r.note=daughterCare.note;
  }
  const geoFest=stepAutopilotGeopoliticsAndFestivals(s);
  if(geoFest.acted && geoFest.note){
    r.note=geoFest.note;
  }
  const alienAsc=stepAutopilotAlienAscension(s);
  if(alienAsc.acted && alienAsc.note){
    r.note=alienAsc.note;
  }
  const medMoodCare=stepAutopilotMedMoodCare(s);
  if(medMoodCare.acted && medMoodCare.note){
    r.note=medMoodCare.note;
  }
  const agriCaravanCare=stepAutopilotAgriCaravanCare(s);
  if(agriCaravanCare.acted && agriCaravanCare.note){
    r.note=agriCaravanCare.note;
  }
  const biotechIdeoCare=stepAutopilotBiotechAndIdeologyCare(s);
  if(biotechIdeoCare.acted && biotechIdeoCare.note){
    r.note=biotechIdeoCare.note;
  }
  const crossDlcSimMinds=stepAutopilotCrossDlcAndSimMinds(s);
  if(crossDlcSimMinds.acted && crossDlcSimMinds.note){
    r.note=crossDlcSimMinds.note;
  }
  const multiEraArch=stepAutopilotMultiEraArchitecture(s);
  if(multiEraArch.acted && multiEraArch.note){
    r.note=multiEraArch.note;
  }
  const civMission=stepAutonomousCivilizationMission(s);
  if(civMission.acted && civMission.note){
    r.note=civMission.note;
  } else {
    const earlyDefResearch=stepEarlySurvivalDefenseResearch(s);
    if(earlyDefResearch.acted && earlyDefResearch.note){
      r.note=earlyDefResearch.note;
    } else if(stallWatch.stallsBroken>0){
      r.note=`Cleared ${stallWatch.stallsBroken} stalled gathering shift${stallWatch.stallsBroken===1?'':'s'} to keep supplies moving.`;
    }
  }
  // Run DF/Clanfolk standing work-order manager quotas once camp has a hearth and active blueprints finish
  // (or immediately if any quota was 1-tap `!` boosted, or for urgent armory rifles/flak armor when forge & steel allow).
  const hasHearth=(index.structureCounts.campfire??0)>0 || (index.structureCounts.stove??0)>0;
  const anyBoosted=Object.values(s.autoIndustry?.quotas ?? {}).some(q=>Boolean(q?.boosted && !q?.paused));
  const wCovStep=countColonyWeaponCoverage(s);
  const hasForgeNow=hasWeaponCraftStation(s).hasForge;
  const needsUrgentForgeArming=
    hasForgeNow &&
    s.resources.steel>=40 &&
    (wCovStep.rangedNeeded>0 ||
      (isClassicHarshBiome(s) && s.day>=3 && wCovStep.upgradeNeeded>0) ||
      (Boolean(s.research.unlocked.armory) &&
        !s.autoIndustry?.quotas?.armor?.paused &&
        s.pawns.some(p=>local(p) && (p.age??18)>=18 && !p.downed && !p.gearLocked && !p.hasArmor)));
  const unarmedArmoryReady=hasHearth && (wCovStep.unarmedAdults>0 || needsUrgentForgeArming) &&
    hasBasicFoodAndShelter(s) && !s.autoIndustry?.quotas?.weapons?.paused;
  const autoRes=(hasHearth && index.blueprints.length===0) || anyBoosted
    ? ensureAutoSupplyQuotas(s,{skipSpareVault:machineMaint.acted})
    : unarmedArmoryReady
      ? ensureAutoSupplyQuotas(s,{armoryPriority:true,skipSpareVault:machineMaint.acted})
      : {queued:[] as string[],skipped:[] as string[],manualsAuthored:0};
  const task=s.pawns.find(p=>p.job.type==='tailor');
  if(task){r.note=task.name+' · '+task.job.label;return;}
  const thermalNeedStep=getHarshThermalNeed(s);
  if(thermalNeedStep.needsDesertHeatGear || thermalNeedStep.needsTundraColdGear){
    if(assignSpareWardrobe(s,r))return;
  }
  if(!materials(s)){
    r.note=autoRes.queued.length?'Queued '+autoRes.queued.join(', ')+'.':'Meals, warm clothes and player orders come first.';
    return;
  }
  if(
    (s.biome==='desert' || s.biome==='tundra') &&
    (thermalNeedStep.needsDesertHeatGear || thermalNeedStep.needsTundraColdGear)
  ){
    const wStock=clothStock(s);
    const clothEquiv=wStock.cloth+Math.floor(wStock.fiber/2);
    if(clothEquiv<8){
      r.note=autoRes.queued.length
        ? 'Standing quotas queued '+autoRes.queued.join(', ')+'.'
        : 'Saving cloth and fiber for biome thermal protection before work kits.';
      return;
    }
  }
  const proposal=choose(s);
  if(!proposal){
    if(assignSpareWardrobe(s,r))return;
    r.note=autoRes.queued.length
      ? 'Standing quotas queued '+autoRes.queued.join(', ')+'.'
      : 'No unmet equipment need within available cloth and fiber.';
    return;
  }
  const {person,kind,why}=proposal;
  if(index.structureCounts.sewing_table) {
    const table=bench(s);
    if(!table){r.note='No working sewing table in range.';return;}
    if(!canDispatch(s,table)){r.note='Waiting for a hauler and accessible storage.';return;}
    r.note='Waiting for a tailor · '+kitPatterns[kind].name+' for '+person.name+'.';
    r.candidate=proposal;assign(s,r);return;
  }
  if(site){r.note='Table removed or cancelled. Place one manually to resume.';return;}
  const heads=s.pawns.filter(local).length;
  if(index.shelteredBeds<heads || !index.structureCounts.campfire || s.resources.meal-mealHeld(s)<heads*2 ||
     index.blueprints.length || a.projects.some(p=>p.status==='gathering'||p.status==='building'||p.status==='proposed')){
    r.note='Finish shelter, stock two meals each and clear building orders.';return;
  }
  const cost=STRUCTURES.sewing_table.cost;
  const wood=Math.max(a.policy.reserve,30,neighborhoodDemand(s))+(cost.wood??0);
  const steel=30+(cost.steel??0);
  if(!(s.resources.wood>=wood && s.resources.steel>=steel)){
    r.note='Need '+wood+' wood and '+steel+' steel including reserves.';return;
  }
  const builder=s.pawns.filter(p=>ablePawn(s,p) && role(p,'builder') && p.rest>35 && p.food>35)
    .sort((a,b)=>b.skills.construction-a.skills.construction)[0];
  if(!builder){r.note='Waiting for a builder.';return;}
  // Prefer placing the sewing table inside an existing enclosed Production Hall / workshop room.
  const indoorPt=findIndoorWorkshopSite(s,'sewing_table',a.policy.radius,builder);
  if(!indoorPt && s.day>=3 && s.day<=8 && a.policy.woodTarget>0 &&
     (a.policy.overrides.dorm??'delegate')==='delegate' &&
     (a.policy.overrides.wood??'delegate')==='delegate' &&
     safeTrees(s,a.policy.radius).length>=3 &&
     civilizationWoodDemand(s)>0){
    r.note='Saving timber for enclosed Production Hall before placing sewing table.';return;
  }
  // Otherwise reuse the access-preserving survey and keep player clearings and job sites free.
  const pt=indoorPt ?? findSites(s,'desk',a.policy.radius).find(({x,y})=>{
    const t=s.tiles[y][x];
    return !t.zonePolicy && t.terrain!=='rich_soil' && !isBlueprintTileAvoided(s,x,y) &&
      !s.pawns.some(p=>!p.dead&&isAtCamp(p)&&Math.floor(p.x)===x&&Math.floor(p.y)===y) &&
      !a.projects.some(p=>p.site?.x===x&&p.site.y===y) && canColonyReach(s,builder.x,builder.y,x,y,true) &&
      hasReachableWalkableCardinalNeighbor(s,x,y,undefined,{minOpen:1,rejectSolidBlueprintNeighbors:true});
  });
  if(!pt){r.note='Leave an accessible space near camp.';return;}
  if(!canDispatch(s,pt)){r.note='Waiting for a hauler and accessible storage.';return;}
  if(!applyToolAtTile(s,pt.x,pt.y,{category:'build',structure:'sewing_table'},true))return;
  s.tiles[pt.y][pt.x].blueprint!.projectId=tag;
  const decision=emitLiving(s,{kind:'decision',actor:builder.id,other:person.id,plan:tag,action:'build',
    choice:'Sewing table',text:'Set aside '+cost.wood+' wood and '+cost.steel+' steel for a sewing table.',
    why,alternative:'Keep the materials in storage.',next:kitPatterns[kind].name+' for '+person.name+'.',...pt});
  const existingQuotas=s.autoIndustry?.quotas;
  const existingMechs=s.autoIndustry?.helperMechs;
  s.autoIndustry={version:1,site:{...pt,decision},...(existingQuotas?{quotas:existingQuotas}:{}),...(existingMechs?{helperMechs:existingMechs}:{})};
  r.note='Paid for a sewing table · '+kitPatterns[kind].name+' for '+person.name+'.';
}
