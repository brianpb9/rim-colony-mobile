import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Anchor,
  ArrowUpCircle,
  BatteryCharging,
  BookOpen,
  Building2,
  CheckCircle2,
  Cog,
  Droplets,
  Flame,
  HeartPulse,
  Home,
  Link2,
  Moon,
  Package,
  Power,
  Rocket,
  Shield,
  Snowflake,
  Sparkles,
  Sun,
  Trash2,
  Unlink2,
  Wind,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { handsFreeActive } from '../game/ai/living';
import { getIndoorDepotInventory } from '../game/ai/stockDelivery';
import { isAtCamp } from '../game/character/journey';
import { isTileIndoors } from '../game/colonyIndex';
import { HELMETS, SECONDS_PER_DAY, STRUCTURES } from '../game/constants';
import {
  ALE_BREW_COOLDOWN_SEC,
  brewFrontierAleAtBrewery,
  countBuiltStructure,
  craftChemfuelAtRefinery,
  dispenseNutrientPasteMeal,
  extractDeepDrillVein,
  fabricateComponentAtBench,
  getColonyPower,
  getColonyPowerBreakdown,
  getColonySculptureBeautyBonus,
  getDeepDrillYieldPerDay,
  getHydroponicsYieldPerDay,
  getModularShipChecklist,
  getWatermillOutput,
  getWindTurbineOutput,
  getAlienPhysicalGridSummary,
  getWorkshopLinkBonus,
  hasNearbyVitalsMonitor,
  hasSunLampNear,
  isColonyLoadShedActive,
  isElectricMachineStructure,
  isSunLampActiveHour,
  launchStatus,
  refuelPowerGenerator,
  repairBrokenMachine,
  runAndroidCradleAscension,
  runSynthKitchenBatch,
  runXenoForgeCraft,
  sculptArtAtBench,
  smeltSlagAtSmelter,
  synthesizeMedicineAtDrugLab,
  togglePowerSwitch,
} from '../game/engine';
import {
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_BLUEPRINT_IDS,
  ALIEN_EQUIPMENT_IDS,
  ALIEN_EQUIPMENT_STATS,
  ALIEN_SALVAGE_CATALOG,
  ALIEN_SALVAGE_IDS,
  MAX_ANDROIDS,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
  evaluateAndroidIdeoligionReaction,
  getAlienAscensionModifiers,
  type AlienBlueprintId,
  type AlienEquipmentId,
  type AlienSalvageId,
  type AlienTechAscensionState,
  type IdeoligionReactionStance,
  type MaterialCost as AlienMaterialCost,
  type SalvageCost,
} from '../game/systems/alienTechAscension';
import {
  ARCHITECTURE_EPOCHS,
  CIVILIZATION_WING_CATALOG,
  CIVILIZATION_WING_IDS,
  MAX_COPIES_PER_CIVILIZATION_WING,
  MULTI_ERA_BIOME_PROFILES,
  MULTI_ERA_MATERIAL_TIERS,
  MULTI_ERA_MATERIAL_TIER_ORDER,
  UPGRADE_COSTS,
  computeWallUpgradeBatch,
  createMultiEraArchitectureState,
  deserializeMultiEraArchitectureFromSave,
  evaluateArchitecturalUpgradeCost,
  formatArchitecturalPlainEnglishLabel,
  type CivilizationWingId,
  type CivilizationWingProgress,
  type CivilizationWingStatus,
  type MaterialCost,
  type MultiEraArchitectureState,
  type MultiEraBiome,
  type MultiEraBossChipInventory,
  type MultiEraMaterialTierId,
  type MultiEraResourceStockpile,
} from '../game/systems/architecturalEvolution';
import {
  FISHING_PIER_BUILD_COST,
  FISHING_PIER_CATCH_BONUS,
  FISHING_SEASON_MULTIPLIERS,
  TRANSPORT_CATALOG,
  stepFishingCatch,
} from '../game/systems/frontierTransport';
import {
  COVER_LOW_BARRICADE_PCT,
  COVER_WALL_CORNER_PEEK_PCT,
  DEFENSE_TRAP_CATALOG,
  DEFENSE_TURRET_CATALOG,
  TURRET_CHAIN_RISK_DISTANCE,
  computeDirectionalCoverPct,
  isBlastWallType,
  isDefenseWallType,
  isLowCoverType,
  isSeparatedByBlastWall,
} from '../game/systems/layeredDefense';
import {
  BED_REST_RATE_HOSPITAL_BED,
  BED_REST_RATE_NORMAL_BED,
  BED_REST_RATE_OFF_BED,
  BED_REST_VITALS_MONITOR_BONUS,
  createInitialMedicalRecoveryState,
  stepBedRestRecovery,
} from '../game/systems/prostheticsBionics';
import {
  AUTODOOR_BLACKOUT_OPEN_SPEED,
  AUTODOOR_POWER_W,
  AUTODOOR_POWERED_OPEN_SPEED,
  COMFORT_LINK_BONUS,
  COMFORT_LINK_RADIUS,
  FREEZER_FROZEN_MAX_C,
  FREEZER_REFRIGERATED_MAX_C,
  PASSIVE_COOLER_COOLING_DELTA_C,
  PASSIVE_COOLER_DURATION_DAYS,
  PASSIVE_COOLER_FLOOR_C,
  PASSIVE_COOLER_FUEL_WOOD,
  PASSIVE_COOLER_WOOD_PER_DAY,
  QUALITY_SPECS,
  ROOF_COLUMN_SUPPORT_RADIUS,
  STRUCTURE_CATALOG,
  buildStructure,
  canBuildStructure,
  checkPlacementClearance,
  createInitialStructuresTempState,
  evaluateAutodoor,
  evaluateBedComfortAndLinks,
  evaluateFreezerColdChain,
  evaluateRoomComfort,
  refuelPassiveCooler,
  type BedComfortLinkReport,
  type BuildCost,
  type BuildMaterialType,
  type PlacedStructure,
  type ResourceStockpile,
  type RoomTempState,
  type StructureId,
  type StructuresTempState,
} from '../game/systems/rimworldStructuresTemp';
import {
  evaluateColonyDistrictQuarters,
  type DistrictQuarterId,
  type DistrictQuarterName,
  type DistrictQuarterTier,
} from '../game/ai/neighborhood';
import {
  SIEGE_SANDBAG_COVER_PCT,
  SIEGE_SANDBAG_MAX_HP,
  STRATEGIC_RAID_ARCHETYPE_CATALOG,
  analyzeColonyWeaknesses,
  countTurretCoverageAtTile,
  deserializeStrategicSiegeState,
  type ColonyInteriorTarget,
  type ColonyPerimeterWall,
  type ColonyShieldBeltWearer,
  type ColonyTacticalSnapshot,
  type ColonyTurretSensor,
  type SiegeFlank,
  type StrategicRaidPhase,
  type StrategicSiegeState,
  type WallMaterialKind,
} from '../game/systems/strategicSiegeAi';
import {
  CRAFT_CATEGORY_LABELS,
  QUALITY_TIER_CATALOG,
  computeQualityMarketValue,
  deserializeMedicalQualityFromSave,
  type CraftItemCategory,
  type CraftQualityTier,
  type CraftedMasterworkRecord,
  type RimworldMedicalQualityState,
} from '../game/systems/rimworldMedicalQuality';
import {
  ROOM_IMPRESSIVENESS_CATALOG,
  calculateRoomImpressiveness,
  deserializeMoodMentalFromSave,
  sanitizePlainEnglishLabel,
  type RimworldMoodMentalState,
  type RoomImpressivenessTier,
  type RoomRole,
  type RoomStatFactor,
  type TrackedColonyRoom,
} from '../game/systems/rimworldMoodMental';
import type { GameState, SeasonType, ShipModuleType, StructureType, Tile } from '../game/types';
import { getRelicEffectModifiers } from '../game/world/livingWorld';
import { BuildIcon } from './BuildIcon';

const SHIP_MODULE_TYPES: ReadonlySet<string> = new Set<ShipModuleType>([
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
]);

export type PowerContextStructureType =
  | 'wood_generator'
  | 'chemfuel_generator'
  | 'wind_turbine'
  | 'watermill_generator'
  | 'geothermal_generator'
  | 'vanometric_cell'
  | 'zero_point_gen'
  | 'power_switch'
  | 'solar_panel'
  | 'battery';

const POWER_CONTEXT_STRUCTURES: ReadonlySet<string> = new Set<PowerContextStructureType>([
  'wood_generator',
  'chemfuel_generator',
  'wind_turbine',
  'watermill_generator',
  'geothermal_generator',
  'vanometric_cell',
  'zero_point_gen',
  'power_switch',
  'solar_panel',
  'battery',
]);

const BREAKABLE_POWER_GENERATORS: ReadonlySet<string> = new Set<PowerContextStructureType>([
  'wood_generator',
  'chemfuel_generator',
  'wind_turbine',
  'watermill_generator',
  'geothermal_generator',
  'zero_point_gen',
]);

const POWER_FALLBACK_TITLES: Record<PowerContextStructureType, string> = {
  wood_generator: 'Wood-Fired Generator',
  chemfuel_generator: 'Chemfuel Generator',
  wind_turbine: 'Wind Turbine',
  watermill_generator: 'Watermill Generator',
  geothermal_generator: 'Geothermal Generator',
  vanometric_cell: 'Vanometric Power Cell',
  zero_point_gen: 'Zero-Point Reactor',
  power_switch: 'Power Switch',
  solar_panel: 'Solar Panel',
  battery: 'Power Battery',
};

const MACHINE_CONTEXT_STRUCTURES: ReadonlySet<string> = new Set<StructureType>([
  'forge',
  'sewing_table',
  'loom',
  'mill',
  'herb_bench',
  'research_bench',
  'stonecutter',
  'machining_table',
  'tool_cabinet',
  'multi_analyzer',
  'butcher_table',
  'nutrient_paste',
  'brewery',
  'hydroponics_basin',
  'biofuel_refinery',
  'fabrication_bench',
  'electric_smelter',
  'deep_drill',
  'drug_lab',
  'art_bench',
  'sun_lamp',
  'xeno_lab',
  'xeno_forge',
  'android_cradle',
  'synth_kitchen',
  'bio_alloy_wall',
  'dream_dome',
  'grav_pad',
  'phase_gate',
  'school_desk',
]);

const WORKSHOP_LINK_RECEIVERS: ReadonlySet<string> = new Set<StructureType>([
  'forge',
  'mill',
  'loom',
  'sewing_table',
  'herb_bench',
  'stonecutter',
  'machining_table',
  'butcher_table',
  'brewery',
  'biofuel_refinery',
  'fabrication_bench',
  'electric_smelter',
  'drug_lab',
  'art_bench',
  'stove',
  'xeno_lab',
  'xeno_forge',
  'android_cradle',
  'synth_kitchen',
]);

const WORKSHOP_LINK_RADIUS = 5;

const SHIP_MODULE_FALLBACK_TITLES: Record<ShipModuleType, string> = {
  ship_reactor: 'Ship Reactor',
  ship_beam: 'Ship Structural Beam',
  ship_engine: 'Ship Thruster Engine',
  ship_ai_core: 'Ship Computer & Sensor Core',
  ship_casket: 'Ship Cryptosleep Casket',
};

export interface DepotInventorySummaryRow {
  key:
    | 'coats'
    | 'helmets'
    | 'weapons'
    | 'manuals'
    | 'sculptures'
    | 'medicine'
    | 'meals';
  label: string;
  count: number;
}

export interface DepotTileContextViewModel {
  kind: 'depot';
  tx: number;
  ty: number;
  tileType: 'shelf' | 'stockpile';
  structureType: StructureType | null;
  title: string;
  indoors: boolean;
  enclosureBadge: 'Indoor Depot' | 'Open Stockpile';
  enclosureNote: string;
  hp: number | null;
  maxHp: number | null;
  isDamaged: boolean;
  markedForDeconstruct: boolean;
  canDeconstruct: boolean;
  indoorShelfCount: number;
  indoorStockpileCount: number;
  foldedCoats: number;
  storedHelmets: number;
  armoryWeapons: number;
  frontierManuals: number;
  carvedSculptures: number;
  medicine: number;
  meals: number;
  totalStoredItems: number;
  inventoryRows: DepotInventorySummaryRow[];
}

export interface StarshipChecklistRow {
  key: 'reactor' | 'beams' | 'engines' | 'ai_core' | 'caskets' | 'power';
  label: string;
  progressText: string;
  met: boolean;
}

export interface StarshipTileContextViewModel {
  kind: 'starship';
  tx: number;
  ty: number;
  moduleType: ShipModuleType;
  title: string;
  hp: number;
  maxHp: number;
  isDamaged: boolean;
  connected: boolean;
  connectionBadge: 'Connected to Hull' | 'Detached';
  hullComplete: boolean;
  powerReady: boolean;
  availablePowerW: number;
  requiredPowerW: number;
  launchActive: boolean;
  launchProgress: number;
  launchWavesSpawned: number;
  canLaunch: boolean;
  markedForDeconstruct: boolean;
  canDeconstruct: boolean;
  checklist: StarshipChecklistRow[];
  missingReasons: string[];
  detachedModules: number;
}

export type MachineActionKind =
  | 'dispense_paste'
  | 'brew_ale'
  | 'refine_chemfuel'
  | 'fabricate_component'
  | 'smelt_slag'
  | 'extract_deep_vein'
  | 'synthesize_medicine'
  | 'sculpt_art';

export interface MachineActionView {
  kind: MachineActionKind;
  label: string;
  costLabel: string;
  feedstock?: 'wood' | 'raw_food';
  canRun: boolean;
  disabledReason: string | null;
}

export interface MachineTileContextViewModel {
  kind: 'machine';
  tx: number;
  ty: number;
  structureType: StructureType;
  title: string;
  description: string;
  hp: number;
  maxHp: number;
  isDamaged: boolean;
  electric: boolean;
  powerDrawW: number;
  powerTag: string;
  brokenDown: boolean;
  gridPowered: boolean;
  solarFlare: boolean;
  operational: boolean;
  statusBadge:
    | 'Broken Down'
    | 'Powered'
    | 'Unpowered'
    | 'Operational'
    | 'Deconstructing'
    | 'Daytime Active'
    | 'Night Standby';
  componentsAvailable: number;
  canRepair: boolean;
  repairLabel: string;
  repairDisabledReason: string | null;
  toolCabinetCount: number;
  workSpeedMultiplier: number;
  workSpeedBonusPct: number;
  multiAnalyzerLinked: boolean;
  researchSpeedMultiplier: number;
  linkBonusLabel: string | null;
  hydroponicsYieldPerDay: number | null;
  sunLampDaytimeActive: boolean | null;
  sunLampBoostActive: boolean;
  sunLampBoostLabel: string | null;
  deepDrillYieldPerDay: { steelPerDay: number; stonePerDay: number; activeCount: number } | null;
  sculpturesCount: number | null;
  sculptureBeautyBonus: number | null;
  machineAction: MachineActionView | null;
  markedForDeconstruct: boolean;
  canDeconstruct: boolean;
}

export interface PowerFuelDetailView {
  fuelLevel: number;
  fuelPct: number;
  fuelResource: 'wood' | 'chemfuel';
  fuelResourceLabel: 'Wood' | 'Chemfuel';
  availableStock: number;
  minCost: number;
  estimatedCost: number;
  burnRateLabel: string;
  canRefuel: boolean;
  refuelLabel: string;
  refuelDisabledReason: string | null;
}

export interface PowerWindDetailView {
  watts: number;
  clearancePct: number;
  obstructions: number;
  clearanceLabel: string;
  obstructionWarning: string | null;
}

export interface PowerWatermillDetailView {
  watts: number;
  overlapCount: number;
  efficiencyPct: number;
  overlapWarning: string | null;
}

export interface PowerSwitchDetailView {
  switchOff: boolean;
  loadShedActive: boolean;
  canToggle: boolean;
  toggleLabel: string;
  toggleDisabledReason: string | null;
  explanation: string;
}

export interface PowerBatteryDetailView {
  storedWh: number;
  maxWh: number;
  chargePct: number;
  supplyWatts: number;
  gridNetW: number;
}

export interface PowerTileContextViewModel {
  kind: 'power';
  tx: number;
  ty: number;
  structureType: PowerContextStructureType;
  title: string;
  description: string;
  hp: number;
  maxHp: number;
  isDamaged: boolean;
  liveWatts: number;
  maxWatts: number;
  wattageLabel: string;
  statusBadge:
    | 'Generating'
    | 'Out of Fuel'
    | 'Broken Down'
    | 'Load Shed ON'
    | 'Load Shed OFF'
    | 'Solar Flare'
    | 'Night Standby'
    | 'Charging'
    | 'Full Charge'
    | 'Reserve Ready'
    | 'Depleted'
    | 'Deconstructing'
    | 'Offline';
  brokenDown: boolean;
  breakable: boolean;
  solarFlare: boolean;
  operational: boolean;
  componentsAvailable: number;
  canRepair: boolean;
  repairLabel: string;
  repairDisabledReason: string | null;
  specialtyBadge: string | null;
  fuel: PowerFuelDetailView | null;
  wind: PowerWindDetailView | null;
  watermill: PowerWatermillDetailView | null;
  powerSwitch: PowerSwitchDetailView | null;
  battery: PowerBatteryDetailView | null;
  markedForDeconstruct: boolean;
  canDeconstruct: boolean;
}

export interface Wave32LayeredDefenseReadout {
  roleLabel: string;
  sandbagCoverPct: number;
  wallCornerPeekCoverPct: number;
  tileCoverPct: number;
  hasCornerPeekLane: boolean;
  isBlastWall: boolean;
  coverComparisonLabel: string;
  coverDetail: string;
  turretCount: number;
  unsafeTurretPairCount: number;
  shieldedTurretPairCount: number;
  blastSpacingSafe: boolean;
  blastSpacingBadge: 'Blast-Spacing Safe' | 'Chain-Blast Risk' | 'No Turrets Built';
  blastSpacingDetail: string;
  mortarCount: number;
  trapAndIedCount: number;
  mortarReady: boolean;
  iedReady: boolean;
  mortarReadinessLabel: string;
  iedReadinessLabel: string;
}

export interface Wave32WallTierUpReadout {
  currentTier: 1 | 2 | 3;
  currentTierName: string;
  targetTier: 2 | 3 | null;
  targetTierName: string | null;
  isMaxTier: boolean;
  actionLabel: string | null;
  cost: MaterialCost;
  costLabel: string;
  hpGain: number;
  shortfall: MaterialCost;
  canUpgrade: boolean;
  disabledReason: string | null;
}

export interface Wave32MedicalBedRestReadout {
  bedLabel: string;
  isHospitalGrade: boolean;
  hasVitalsMonitorLink: boolean;
  linkedDeviceLabel: string;
  baseBedMultiplier: number;
  offBedMultiplier: number;
  vitalsBonusPct: number;
  untendedMultiplier: number;
  tendedMultiplier: number;
  bestDoctorSkill: number;
  bedRestRateLabel: string;
  vitalsMonitorHint: string | null;
}

export interface Wave32RiverbankFrontierReadout {
  isRiverbank: boolean;
  seasonLabel: string;
  fishingPierBonusPct: number;
  baseCatchPerDay: number;
  pierCatchPerDay: number;
  pierCostLabel: string;
  canAffordPier: boolean;
  pierReadinessLabel: string;
  riverSkiffName: string;
  riverSkiffSpeedMult: number;
  riverSkiffCargoKg: number;
  riverSkiffCostLabel: string;
  canAffordRiverSkiff: boolean;
  riverSkiffReady: boolean;
  riverSkiffReadinessLabel: string;
}

export interface Wave32TileFrontierSummary {
  tx: number;
  ty: number;
  hasFrontierContext: boolean;
  primaryCategory: 'wall' | 'defense' | 'medical' | 'riverbank' | null;
  layeredDefense: Wave32LayeredDefenseReadout | null;
  wallTierUp: Wave32WallTierUpReadout | null;
  medicalBedRest: Wave32MedicalBedRestReadout | null;
  riverbankFrontier: Wave32RiverbankFrontierReadout | null;
}

export interface Wave32WallTierUpExecutionResult {
  ok: boolean;
  from: 'wood_wall' | 'stone_wall' | null;
  to: 'stone_wall' | 'steel_citadel' | null;
  label: string;
  costPaid: MaterialCost;
  shortfall: MaterialCost;
  message: string;
}

export interface FrontierTileContextViewModel {
  kind: 'frontier';
  tx: number;
  ty: number;
  structureType: StructureType | null;
  title: string;
  description: string;
  statusBadge: string;
  hp: number | null;
  maxHp: number | null;
  isDamaged: boolean;
  markedForDeconstruct: boolean;
  canDeconstruct: boolean;
  frontier: Wave32TileFrontierSummary;
}

export interface Wave36InspectedPlacementSummary {
  uid: string;
  id: StructureId;
  title: string;
  categoryLabel: string;
  qualityLabel: string;
  hp: number;
  maxHp: number;
  powerDrawW: number;
  description: string;
  roofSupportNote: string | null;
}

export interface Wave36RoomComfortReadout {
  roomId: string | null;
  roomName: string;
  bedCount: number;
  bedLabel: string | null;
  qualityLabel: string | null;
  baseComfortPct: number;
  totalComfortPct: number;
  averageComfortPct: number;
  dresserLinked: boolean;
  endTableLinked: boolean;
  dresserBonusPct: number;
  endTableBonusPct: number;
  linkRuleLabel: string;
  restMultiplier: number;
  spouseMoodBonus: number;
  noblePrestigeBonus: number;
  immunityBonusPct: number;
  surgeryBonusPct: number;
  vitalsMonitorLinked: boolean;
  vitalsMonitorPowered: boolean;
  totalBeauty: number;
}

export interface Wave36ColdChainReadout {
  roomId: string | null;
  roomName: string;
  tempC: number;
  ambientTempC: number;
  status: 'frozen' | 'refrigerated' | 'uncooled';
  statusBadge: 'Freezer Frozen' | 'Chilled Cold-Chain' | 'Uncooled';
  spoilageLabel: string;
  comparisonLabel: string;
  spoilageReductionPct: number;
  stopsSpoilageCompletely: boolean;
  isRoofed: boolean;
  insulationPct: number;
}

export interface Wave36AutodoorReadout {
  uid: string;
  powered: boolean;
  mode: 'powered' | 'manual_blackout' | 'broken';
  statusBadge: 'Powered 4×' | 'Blackout 0.45×' | 'Broken';
  openSpeedMultiplier: number;
  powerDrawW: number;
  speedComparisonLabel: string;
  detailLabel: string;
}

export interface Wave36PassiveCoolerReadout {
  uid: string;
  fuelWood: number;
  maxFuelWood: number;
  fuelPct: number;
  daysRemaining: number;
  coolingDeltaC: number;
  floorTempC: number;
  statusBadge: 'Cooling Active' | 'Out of Fuel';
  specLabel: string;
  woodAvailable: number;
  refuelWoodNeeded: number;
  canRefuel: boolean;
  refuelLabel: string;
  refuelDisabledReason: string | null;
}

export interface Wave36RecreationReadout {
  uid: string;
  structureId: 'chess_table' | 'billiards_table';
  title: string;
  qualityLabel: string;
  recreationKindLabel: 'Cerebral Joy' | 'Dexterity Joy';
  joyPerHourPct: number;
  trainedSkillLabel: 'Intellect' | 'Shooting';
  xpPerHour: number;
  clearanceLabel: string;
  summaryLabel: string;
}

export interface Wave36BuildActionView {
  structureId: StructureId;
  label: string;
  costLabel: string;
  cost: BuildCost;
  targetX: number;
  targetY: number;
  roomId: string | null;
  canBuild: boolean;
  disabledReason: string | null;
}

export interface Wave36StructuresTempViewModel {
  tx: number;
  ty: number;
  hasContext: boolean;
  gridPowered: boolean;
  solarFlare: boolean;
  inspectedPlacement: Wave36InspectedPlacementSummary | null;
  roomComfort: Wave36RoomComfortReadout | null;
  coldChain: Wave36ColdChainReadout | null;
  autodoor: Wave36AutodoorReadout | null;
  passiveCooler: Wave36PassiveCoolerReadout | null;
  recreation: Wave36RecreationReadout | null;
  quickBuildActions: Wave36BuildActionView[];
}

export interface Wave36RefuelCoolerResult {
  ok: boolean;
  woodUsed: number;
  message: string;
}

export interface Wave36BuildStructureResult {
  ok: boolean;
  structureId: StructureId;
  placed: PlacedStructure | null;
  costPaid: BuildCost;
  message: string;
}

export interface StructuresTempTileContextViewModel {
  kind: 'structures_temp';
  tx: number;
  ty: number;
  structureType: StructureType | null;
  title: string;
  description: string;
  statusBadge: string;
  hp: number | null;
  maxHp: number | null;
  isDamaged: boolean;
  markedForDeconstruct: boolean;
  canDeconstruct: boolean;
  structuresTemp: Wave36StructuresTempViewModel;
}

export type TileContextViewModel =
  | DepotTileContextViewModel
  | StarshipTileContextViewModel
  | MachineTileContextViewModel
  | PowerTileContextViewModel
  | FrontierTileContextViewModel
  | StructuresTempTileContextViewModel;

const WAVE32_EXPLOSIVE_TURRET_TYPES: ReadonlySet<string> = new Set([
  'turret',
  'mini_turret',
  'autocannon_turret',
  'uranium_slug_turret',
  'rocketswarm_launcher',
]);

const WAVE32_ALL_DEFENSE_EMPLACEMENT_TYPES: ReadonlySet<string> = new Set([
  'sandbag',
  'barricade',
  'turret',
  'mortar',
  'spike_trap',
  'mini_turret',
  'autocannon_turret',
  'uranium_slug_turret',
  'firefoam_turret',
  'rocketswarm_launcher',
  'mortar_battery',
  'ied_he',
  'ied_emp',
  'ied_firefoam',
  'ied_incendiary',
  'ied_smoke',
]);

const WAVE32_MORTAR_TYPES: ReadonlySet<string> = new Set(['mortar', 'mortar_battery']);

const WAVE32_TRAP_AND_IED_TYPES: ReadonlySet<string> = new Set([
  'spike_trap',
  'ied_he',
  'ied_emp',
  'ied_firefoam',
  'ied_incendiary',
  'ied_smoke',
]);

const WAVE32_MEDICAL_BED_TYPES: ReadonlySet<string> = new Set(['hospital_bed', 'med_bed']);

const REINFORCED_CITADEL_TITLE = 'Reinforced Steel Citadel';

function isReinforcedSteelCitadelWall(
  st: { type?: string; qualityTitle?: string } | null | undefined
): boolean {
  if (!st) return false;
  const rawType = st.type as string | undefined;
  if (rawType === 'steel_wall' || rawType === 'plasteel_wall') return true;
  return rawType === 'stone_wall' && st.qualityTitle === REINFORCED_CITADEL_TITLE;
}

function formatMaterialCostList(cost: Partial<MaterialCost>): string {
  const parts: string[] = [];
  if ((cost.stone ?? 0) > 0) parts.push(`${cost.stone} Stone`);
  if ((cost.steel ?? 0) > 0) parts.push(`${cost.steel} Steel`);
  if ((cost.component ?? 0) > 0) {
    parts.push(`${cost.component} ${(cost.component ?? 0) === 1 ? 'Component' : 'Components'}`);
  }
  if ((cost.wood ?? 0) > 0) parts.push(`${cost.wood} Wood`);
  return parts.length > 0 ? parts.join(', ') : 'None';
}

function formatSeasonDisplay(season: SeasonType | undefined): string {
  switch (season) {
    case 'summer':
      return 'Summer';
    case 'autumn':
      return 'Autumn';
    case 'winter':
      return 'Winter';
    case 'spring':
    default:
      return 'Spring';
  }
}

function isRiverbankTile(state: GameState, tx: number, ty: number): boolean {
  const tile = state.tiles[ty]?.[tx];
  if (!tile) return false;
  const stType = tile.structure?.type as string | undefined;
  if (stType === 'fishing_pier' || stType === 'watermill_generator') return true;
  const isWater = tile.terrain === 'water';
  const cardinals: ReadonlyArray<readonly [number, number]> = [
    [0, -1],
    [0, 1],
    [-1, 0],
    [1, 0],
  ];
  for (const [dx, dy] of cardinals) {
    const nt = state.tiles[ty + dy]?.[tx + dx];
    if (!nt) continue;
    if (!isWater && nt.terrain === 'water') return true;
    if (isWater && nt.terrain !== 'water') return true;
  }
  return false;
}

function detectNearbyVitalsDevice(
  state: GameState,
  tx: number,
  ty: number
): 'Vitals Monitor' | 'Multi-Analyzer' | null {
  let foundMultiAnalyzer = false;
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      const t = state.tiles[ty + dy]?.[tx + dx];
      if (!t?.structure || (t.structure.hp ?? 0) <= 0 || t.fire || t.designation === 'deconstruct') {
        continue;
      }
      const stType = t.structure.type as string;
      if (stType === 'vitals_monitor' || Boolean((t.structure as { vitalsMonitor?: boolean }).vitalsMonitor)) {
        return 'Vitals Monitor';
      }
      if (stType === 'multi_analyzer') {
        foundMultiAnalyzer = true;
      }
    }
  }
  return foundMultiAnalyzer ? 'Multi-Analyzer' : null;
}

/**
 * Pure zero-mutation Wave 32 Frontier Tile inspector summary builder.
 * Evaluates Layered Defense cover/blast-spacing/IED & Mortar readiness,
 * Architectural Wall Tier-Up (Wood -> Stone Masonry -> Reinforced Steel Citadel),
 * Hospital/Med Bed mandatory Bed Rest multipliers, and Riverbank Fishing Pier &
 * River Skiff launch readiness without mutating `state`.
 */
export function buildWave32TileFrontierSummary(
  state: GameState,
  tileX: number,
  tileY: number
): Wave32TileFrontierSummary | null {
  if (!isValidGrid(state)) return null;
  if (!Number.isInteger(tileX) || !Number.isInteger(tileY)) return null;
  if (tileX < 0 || tileY < 0 || tileX >= state.width || tileY >= state.height) return null;

  const tile = state.tiles[tileY]?.[tileX];
  if (!tile) return null;

  const st = tile.structure;
  const stType = st?.type as string | undefined;
  const isWall = isDefenseWallType(stType);
  const isLowCover = isLowCoverType(stType);
  const isDefenseEmplacement = Boolean(stType && WAVE32_ALL_DEFENSE_EMPLACEMENT_TYPES.has(stType));
  const isMedicalBed = Boolean(stType && (WAVE32_MEDICAL_BED_TYPES.has(stType) || stType === 'bed'));
  const riverbank = isRiverbankTile(state, tileX, tileY);

  let layeredDefense: Wave32LayeredDefenseReadout | null = null;
  let wallTierUp: Wave32WallTierUpReadout | null = null;
  let medicalBedRest: Wave32MedicalBedRestReadout | null = null;
  let riverbankFrontier: Wave32RiverbankFrontierReadout | null = null;

  // 1. Layered Defense Readout (55% Sandbag vs 75% Wall Corner-Peek, Turret Blast-Spacing, IED/Mortar)
  if (st && (isWall || isLowCover || isDefenseEmplacement)) {
    const grid = { width: state.width, height: state.height, tiles: state.tiles };
    const explosiveTurrets: Array<{ x: number; y: number; type: string }> = [];
    let mortarCount = 0;
    let trapAndIedCount = 0;

    for (let y = 0; y < state.height; y++) {
      const row = state.tiles[y];
      if (!row) continue;
      for (let x = 0; x < state.width; x++) {
        const t = row[x];
        const tType = t?.structure?.type as string | undefined;
        if (!tType || (t.structure?.hp ?? 0) <= 0 || t.designation === 'deconstruct') continue;
        if (WAVE32_EXPLOSIVE_TURRET_TYPES.has(tType)) {
          explosiveTurrets.push({ x, y, type: tType });
        }
        if (WAVE32_MORTAR_TYPES.has(tType)) {
          mortarCount += 1;
        }
        if (WAVE32_TRAP_AND_IED_TYPES.has(tType)) {
          trapAndIedCount += 1;
        }
      }
    }

    const blastRiskRadius = Math.max(
      TURRET_CHAIN_RISK_DISTANCE,
      DEFENSE_TURRET_CATALOG.mini_turret.explosionRadius
    );
    let unsafeTurretPairCount = 0;
    let shieldedTurretPairCount = 0;
    const inspectedIsExplosiveTurret = Boolean(stType && WAVE32_EXPLOSIVE_TURRET_TYPES.has(stType));

    for (let i = 0; i < explosiveTurrets.length; i++) {
      for (let j = i + 1; j < explosiveTurrets.length; j++) {
        const a = explosiveTurrets[i];
        const b = explosiveTurrets[j];
        if (
          inspectedIsExplosiveTurret &&
          !(a.x === tileX && a.y === tileY) &&
          !(b.x === tileX && b.y === tileY)
        ) {
          continue;
        }
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        if (dist <= blastRiskRadius + 1e-6) {
          if (isSeparatedByBlastWall(grid, a, b)) {
            shieldedTurretPairCount += 1;
          } else {
            unsafeTurretPairCount += 1;
          }
        }
      }
    }

    let hasCornerPeekLane = false;
    let tileCoverPct = 0;
    let coverDetail = `Sandbags grant ${COVER_LOW_BARRICADE_PCT}% cover with clear line of sight; wall corner-peek grants ${COVER_WALL_CORNER_PEEK_PCT}%.`;

    if (isWall) {
      const cardinals: ReadonlyArray<readonly [number, number]> = [
        [0, -1],
        [0, 1],
        [-1, 0],
        [1, 0],
      ];
      for (const [dx, dy] of cardinals) {
        const defPos = { x: tileX - dx, y: tileY - dy };
        const atkPos = { x: tileX + dx * 4, y: tileY + dy * 4 };
        const res = computeDirectionalCoverPct(grid, defPos, atkPos);
        if (res.category === 'wall_corner_peek' && res.coverPct >= COVER_WALL_CORNER_PEEK_PCT) {
          hasCornerPeekLane = true;
          break;
        }
      }
      tileCoverPct = hasCornerPeekLane ? COVER_WALL_CORNER_PEEK_PCT : 0;
      const blastShieldNote = isBlastWallType(stType)
        ? 'Blocks turret chain-blast explosions.'
        : 'Timber wall — upgrade to Stone or Steel to shield adjacent turrets.';
      coverDetail = hasCornerPeekLane
        ? `${COVER_WALL_CORNER_PEEK_PCT}% wall corner-peek active vs ${COVER_LOW_BARRICADE_PCT}% sandbag cover. ${blastShieldNote}`
        : `Unbroken wall (add an adjacent open or sandbag tile for ${COVER_WALL_CORNER_PEEK_PCT}% corner-peek vs ${COVER_LOW_BARRICADE_PCT}% sandbags). ${blastShieldNote}`;
    } else if (isLowCover) {
      tileCoverPct = COVER_LOW_BARRICADE_PCT;
      coverDetail = `${COVER_LOW_BARRICADE_PCT}% directional cover with clear friendly line of sight (pair beside a wall for ${COVER_WALL_CORNER_PEEK_PCT}% corner-peek).`;
    } else if (stType && WAVE32_MORTAR_TYPES.has(stType)) {
      const mortarSpec = DEFENSE_TURRET_CATALOG.mortar_battery;
      coverDetail = `${mortarSpec.name}: 0W non-electric indirect artillery (Solar-Flare safe). Pair perimeter firing lines with ${COVER_LOW_BARRICADE_PCT}% sandbags and ${COVER_WALL_CORNER_PEEK_PCT}% wall corners.`;
    } else if (stType && WAVE32_TRAP_AND_IED_TYPES.has(stType)) {
      const iedCountKinds = Object.keys(DEFENSE_TRAP_CATALOG).length;
      coverDetail = `Chokepoint trap (${iedCountKinds} trap and IED doctrines supported). Funnel raiders past ${COVER_LOW_BARRICADE_PCT}% sandbags and ${COVER_WALL_CORNER_PEEK_PCT}% wall corners.`;
    }

    const blastSpacingSafe = explosiveTurrets.length === 0 || unsafeTurretPairCount === 0;
    const blastSpacingBadge: Wave32LayeredDefenseReadout['blastSpacingBadge'] =
      explosiveTurrets.length === 0
        ? 'No Turrets Built'
        : unsafeTurretPairCount > 0
          ? 'Chain-Blast Risk'
          : 'Blast-Spacing Safe';
    const blastSpacingDetail =
      explosiveTurrets.length === 0
        ? 'Build turrets spaced >2 tiles apart or separated by Stone/Steel blast walls.'
        : unsafeTurretPairCount > 0
          ? `${unsafeTurretPairCount} unshielded turret ${unsafeTurretPairCount === 1 ? 'pair' : 'pairs'} within ${TURRET_CHAIN_RISK_DISTANCE} tiles — insert a Stone/Steel blast wall or increase spacing.`
          : shieldedTurretPairCount > 0
            ? `Safe: ${explosiveTurrets.length} ${explosiveTurrets.length === 1 ? 'turret' : 'turrets'} protected (${shieldedTurretPairCount} blast-wall ${shieldedTurretPairCount === 1 ? 'shield' : 'shields'} active).`
            : `Safe: ${explosiveTurrets.length} ${explosiveTurrets.length === 1 ? 'turret' : 'turrets'} cleanly spaced >${TURRET_CHAIN_RISK_DISTANCE} tiles apart.`;

    const roleLabel = isWall
      ? isReinforcedSteelCitadelWall(st)
        ? 'Citadel Blast Wall'
        : isBlastWallType(stType)
          ? 'Masonry Blast Wall'
          : 'Timber Perimeter Wall'
      : isLowCover
        ? 'Low Directional Cover'
        : stType && WAVE32_MORTAR_TYPES.has(stType)
          ? 'Indirect Artillery (0W)'
          : stType && WAVE32_TRAP_AND_IED_TYPES.has(stType)
            ? 'Chokepoint Trap / IED'
            : 'Automated Defense Turret';

    layeredDefense = {
      roleLabel,
      sandbagCoverPct: COVER_LOW_BARRICADE_PCT,
      wallCornerPeekCoverPct: COVER_WALL_CORNER_PEEK_PCT,
      tileCoverPct,
      hasCornerPeekLane,
      isBlastWall: isBlastWallType(stType),
      coverComparisonLabel: `${COVER_LOW_BARRICADE_PCT}% Sandbag vs ${COVER_WALL_CORNER_PEEK_PCT}% Wall Corner-Peek`,
      coverDetail,
      turretCount: explosiveTurrets.length,
      unsafeTurretPairCount,
      shieldedTurretPairCount,
      blastSpacingSafe,
      blastSpacingBadge,
      blastSpacingDetail,
      mortarCount,
      trapAndIedCount,
      mortarReady: mortarCount > 0,
      iedReady: trapAndIedCount > 0,
      mortarReadinessLabel:
        mortarCount > 0
          ? `${mortarCount} Mortar ${mortarCount === 1 ? 'Battery' : 'Batteries'} Ready (0W · Solar-Flare Safe)`
          : 'No Mortar Battery (0W indirect artillery)',
      iedReadinessLabel:
        trapAndIedCount > 0
          ? `${trapAndIedCount} Choke Trap & IED ${trapAndIedCount === 1 ? 'Emplacement' : 'Emplacements'} Armed`
          : 'No IEDs or Spike Traps Armed',
    };
  }

  // 2. 1-Tap Architectural Wall Tier-Up (Wood -> Stone Masonry -> Reinforced Steel Citadel)
  if (st && isWall) {
    const campaignLocked = Boolean(state.gameOver || state.victory);
    const markedForDeconstruct = tile.designation === 'deconstruct';
    const burning = (tile.fire ?? 0) > 0;
    const pool = {
      wood: Math.max(0, Math.floor(state.resources?.wood ?? 0)),
      stone: Math.max(0, Math.floor(state.resources?.stone ?? 0)),
      steel: Math.max(0, Math.floor(state.resources?.steel ?? 0)),
      component: Math.max(0, Math.floor(state.resources?.component ?? 0)),
    };

    if (isReinforcedSteelCitadelWall(st)) {
      wallTierUp = {
        currentTier: 3,
        currentTierName: ARCHITECTURE_EPOCHS[3].name,
        targetTier: null,
        targetTierName: null,
        isMaxTier: true,
        actionLabel: null,
        cost: { wood: 0, stone: 0, steel: 0, component: 0 },
        costLabel: 'Max Architectural Tier',
        hpGain: 0,
        shortfall: { wood: 0, stone: 0, steel: 0, component: 0 },
        canUpgrade: false,
        disabledReason: null,
      };
    } else if (stType === 'wood_wall') {
      const batch = computeWallUpgradeBatch(
        [{ x: tileX, y: tileY, kind: 'wood_wall', role: 'perimeter' }],
        2,
        pool,
        1
      );
      const cost: MaterialCost = { ...UPGRADE_COSTS.woodWallToStone };
      const shortfall: MaterialCost =
        batch.upgrades.length > 0
          ? { wood: 0, stone: 0, steel: 0, component: 0 }
          : { ...batch.shortfall };
      const costLabel = formatMaterialCostList(cost);
      const disabledReason = campaignLocked
        ? 'Campaign ended'
        : markedForDeconstruct
          ? 'Marked for deconstruction'
          : burning
            ? 'Extinguish fire first'
            : batch.upgrades.length === 0
              ? `Short ${formatMaterialCostList(shortfall)}`
              : null;

      wallTierUp = {
        currentTier: 1,
        currentTierName: ARCHITECTURE_EPOCHS[1].name,
        targetTier: 2,
        targetTierName: 'Stone Masonry',
        isMaxTier: false,
        actionLabel: 'Wood → Stone Masonry',
        cost,
        costLabel,
        hpGain: batch.upgrades[0]?.hpGain ?? 200,
        shortfall,
        canUpgrade: disabledReason === null,
        disabledReason,
      };
    } else if (stType === 'stone_wall') {
      const batch = computeWallUpgradeBatch(
        [{ x: tileX, y: tileY, kind: 'stone_wall', role: 'perimeter' }],
        3,
        pool,
        1
      );
      const cost: MaterialCost = { ...UPGRADE_COSTS.wallToSteelCitadel };
      const shortfall: MaterialCost =
        batch.upgrades.length > 0
          ? { wood: 0, stone: 0, steel: 0, component: 0 }
          : { ...batch.shortfall };
      const costLabel = formatMaterialCostList(cost);
      const disabledReason = campaignLocked
        ? 'Campaign ended'
        : markedForDeconstruct
          ? 'Marked for deconstruction'
          : burning
            ? 'Extinguish fire first'
            : batch.upgrades.length === 0
              ? `Short ${formatMaterialCostList(shortfall)}`
              : null;

      wallTierUp = {
        currentTier: 2,
        currentTierName: ARCHITECTURE_EPOCHS[2].name,
        targetTier: 3,
        targetTierName: REINFORCED_CITADEL_TITLE,
        isMaxTier: false,
        actionLabel: 'Stone → Reinforced Steel Citadel',
        cost,
        costLabel,
        hpGain: batch.upgrades[0]?.hpGain ?? 200,
        shortfall,
        canUpgrade: disabledReason === null,
        disabledReason,
      };
    }
  }

  // 3. Hospital Bed / Med Bed Mandatory Bed Rest Readout
  if (st && isMedicalBed) {
    const isHospitalGrade = Boolean(stType && WAVE32_MEDICAL_BED_TYPES.has(stType));
    const hasVitalsLink = hasNearbyVitalsMonitor(state, tileX, tileY);
    const linkedDevice = hasVitalsLink ? detectNearbyVitalsDevice(state, tileX, tileY) ?? 'Vitals Monitor' : null;
    let bestDoctorSkill = 0;
    if (Array.isArray(state.pawns)) {
      for (const p of state.pawns) {
        if (p && p.faction === 'colony' && !p.dead && !p.downed) {
          const med = Number.isFinite(p.skills?.medical) ? Math.floor(p.skills.medical) : 0;
          if (med > bestDoctorSkill) bestDoctorSkill = med;
        }
      }
    }

    const baseRecovery = createInitialMedicalRecoveryState();
    const untendedStep = stepBedRestRecovery(baseRecovery, 0, {
      inBed: true,
      inHospitalBed: isHospitalGrade,
      hasVitalsMonitor: hasVitalsLink,
      tended: false,
    });
    const tendedStep = stepBedRestRecovery(baseRecovery, 0, {
      inBed: true,
      inHospitalBed: isHospitalGrade,
      hasVitalsMonitor: hasVitalsLink,
      tended: true,
      doctorSkill: bestDoctorSkill,
    });

    const vitalsBonusPct = Math.round(BED_REST_VITALS_MONITOR_BONUS * 100);
    const bedLabel =
      stType === 'hospital_bed'
        ? 'Hospital Bed'
        : stType === 'med_bed'
          ? 'Medical Bed'
          : 'Colony Bed';

    medicalBedRest = {
      bedLabel,
      isHospitalGrade,
      hasVitalsMonitorLink: hasVitalsLink,
      linkedDeviceLabel: linkedDevice ? `${linkedDevice} Linked (+${vitalsBonusPct}%)` : 'No Vitals Monitor within 2 tiles',
      baseBedMultiplier: isHospitalGrade ? BED_REST_RATE_HOSPITAL_BED : BED_REST_RATE_NORMAL_BED,
      offBedMultiplier: BED_REST_RATE_OFF_BED,
      vitalsBonusPct,
      untendedMultiplier: untendedStep.recoveryRate,
      tendedMultiplier: tendedStep.recoveryRate,
      bestDoctorSkill,
      bedRestRateLabel: `${untendedStep.recoveryRate.toFixed(2)}x Bed Rest (${tendedStep.recoveryRate.toFixed(2)}x Doctor-tended)`,
      vitalsMonitorHint: hasVitalsLink
        ? null
        : `Place a Vitals Monitor or Multi-Analyzer within 2 tiles for +${vitalsBonusPct}% Bed Rest speed.`,
    };
  }

  // 4. Riverbank Fishing Pier (+40% catch) & River Skiff Launch Readiness
  if (riverbank) {
    const season: SeasonType =
      state.season && state.season in FISHING_SEASON_MULTIPLIERS ? state.season : 'spring';
    const seasonLabel = formatSeasonDisplay(season);
    let bestAnglerSkill = 4;
    if (Array.isArray(state.pawns)) {
      let maxFound = 0;
      for (const p of state.pawns) {
        if (p && p.faction === 'colony' && !p.dead && !p.downed) {
          const sk = Math.max(
            Number.isFinite(p.skills?.growing) ? Math.floor(p.skills.growing) : 0,
            Number.isFinite(p.skills?.shooting) ? Math.floor(p.skills.shooting) : 0
          );
          if (sk > maxFound) maxFound = sk;
        }
      }
      if (maxFound > 0) bestAnglerSkill = Math.max(1, Math.min(20, maxFound));
    }

    const baseCatch = stepFishingCatch(bestAnglerSkill, season, false, 1, 0);
    const pierCatch = stepFishingCatch(bestAnglerSkill, season, true, 1, 0);
    const woodStock = Math.max(0, Math.floor(state.resources?.wood ?? 0));
    const steelStock = Math.max(0, Math.floor(state.resources?.steel ?? 0));

    const pierWood = FISHING_PIER_BUILD_COST.wood ?? 30;
    const pierSteel = FISHING_PIER_BUILD_COST.steel ?? 6;
    const canAffordPier = woodStock >= pierWood && steelStock >= pierSteel;
    const fishingPierBonusPct = Math.round(FISHING_PIER_CATCH_BONUS * 100);
    const pierCostLabel = `${pierWood} Wood, ${pierSteel} Steel`;

    const skiff = TRANSPORT_CATALOG.river_skiff;
    const skiffWood = skiff.buildCost.wood ?? 45;
    const skiffSteel = skiff.buildCost.steel ?? 8;
    const canAffordRiverSkiff = woodStock >= skiffWood && steelStock >= skiffSteel;
    const riverSkiffCostLabel = `${skiffWood} Wood, ${skiffSteel} Steel`;

    riverbankFrontier = {
      isRiverbank: true,
      seasonLabel,
      fishingPierBonusPct,
      baseCatchPerDay: baseCatch.effectiveRatePerDay,
      pierCatchPerDay: pierCatch.effectiveRatePerDay,
      pierCostLabel,
      canAffordPier,
      pierReadinessLabel: canAffordPier
        ? `Fishing Pier Ready (+${fishingPierBonusPct}% catch · ${pierCostLabel})`
        : `Fishing Pier (+${fishingPierBonusPct}% catch · need ${pierCostLabel})`,
      riverSkiffName: skiff.name,
      riverSkiffSpeedMult: skiff.speedMultiplier,
      riverSkiffCargoKg: skiff.cargoCapacityKg,
      riverSkiffCostLabel,
      canAffordRiverSkiff,
      riverSkiffReady: canAffordRiverSkiff,
      riverSkiffReadinessLabel: canAffordRiverSkiff
        ? `${skiff.name} Launch Ready (${skiff.speedMultiplier}x speed · ${skiff.cargoCapacityKg} kg · 0 fuel)`
        : `${skiff.name} Dock Site (need ${riverSkiffCostLabel} · 0 fuel)`,
    };
  }

  const hasFrontierContext = Boolean(
    layeredDefense || wallTierUp || medicalBedRest || riverbankFrontier
  );
  const primaryCategory: Wave32TileFrontierSummary['primaryCategory'] = wallTierUp
    ? 'wall'
    : layeredDefense
      ? 'defense'
      : medicalBedRest
        ? 'medical'
        : riverbankFrontier
          ? 'riverbank'
          : null;

  return {
    tx: tileX,
    ty: tileY,
    hasFrontierContext,
    primaryCategory,
    layeredDefense,
    wallTierUp,
    medicalBedRest,
    riverbankFrontier,
  };
}

/**
 * Paid 1-tap Architectural Wall Tier-Up executor (`Wood -> Stone Masonry` or
 * `Stone -> Reinforced Steel Citadel`). Uses `computeWallUpgradeBatch` with exact
 * real resource debits and atomic shortfall guards (zero freebies).
 */
export function executeWave32WallTierUp(
  state: GameState,
  tx: number,
  ty: number
): Wave32WallTierUpExecutionResult {
  const zero: MaterialCost = { wood: 0, stone: 0, steel: 0, component: 0 };
  if (!isValidGrid(state) || tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) {
    return {
      ok: false,
      from: null,
      to: null,
      label: 'Wall Tier-Up',
      costPaid: zero,
      shortfall: zero,
      message: 'Selected tile is out of bounds.',
    };
  }
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      from: null,
      to: null,
      label: 'Wall Tier-Up',
      costPaid: zero,
      shortfall: zero,
      message: 'Campaign has ended.',
    };
  }

  const tile = state.tiles[ty]?.[tx];
  const st = tile?.structure;
  if (!tile || !st) {
    return {
      ok: false,
      from: null,
      to: null,
      label: 'Wall Tier-Up',
      costPaid: zero,
      shortfall: zero,
      message: 'No upgradeable wall on this tile.',
    };
  }
  if (tile.designation === 'deconstruct') {
    return {
      ok: false,
      from: null,
      to: null,
      label: 'Wall Tier-Up',
      costPaid: zero,
      shortfall: zero,
      message: 'Cancel deconstruction before upgrading this wall.',
    };
  }
  if ((tile.fire ?? 0) > 0) {
    return {
      ok: false,
      from: null,
      to: null,
      label: 'Wall Tier-Up',
      costPaid: zero,
      shortfall: zero,
      message: 'Extinguish fire before upgrading this wall.',
    };
  }

  const stType = st.type as string;
  if (stType === 'wood_wall') {
    const batch = computeWallUpgradeBatch(
      [{ x: tx, y: ty, kind: 'wood_wall', role: 'perimeter' }],
      2,
      state.resources,
      1
    );
    if (batch.upgrades.length === 0) {
      return {
        ok: false,
        from: 'wood_wall',
        to: 'stone_wall',
        label: 'Wood → Stone Masonry',
        costPaid: zero,
        shortfall: { ...batch.shortfall },
        message: `Insufficient resources (short ${formatMaterialCostList(batch.shortfall)}).`,
      };
    }
    const upg = batch.upgrades[0];
    state.resources.stone = Math.max(0, Math.floor(state.resources.stone ?? 0) - upg.cost.stone);
    st.type = 'stone_wall';
    const nextMaxHp = Math.max(STRUCTURES.stone_wall?.maxHp ?? 340, (st.maxHp ?? 140) + upg.hpGain);
    st.maxHp = nextMaxHp;
    st.hp = Math.min(nextMaxHp, Math.max(1, Math.ceil(st.hp ?? 140)) + upg.hpGain);
    state.gridVersion = (state.gridVersion ?? 0) + 1;
    return {
      ok: true,
      from: 'wood_wall',
      to: 'stone_wall',
      label: 'Wood → Stone Masonry',
      costPaid: { ...upg.cost },
      shortfall: zero,
      message: `Upgraded Wood Wall to Stone Masonry (-${formatMaterialCostList(upg.cost)}).`,
    };
  }

  if (stType === 'stone_wall' && !isReinforcedSteelCitadelWall(st)) {
    const batch = computeWallUpgradeBatch(
      [{ x: tx, y: ty, kind: 'stone_wall', role: 'perimeter' }],
      3,
      state.resources,
      1
    );
    if (batch.upgrades.length === 0) {
      return {
        ok: false,
        from: 'stone_wall',
        to: 'steel_citadel',
        label: 'Stone → Reinforced Steel Citadel',
        costPaid: zero,
        shortfall: { ...batch.shortfall },
        message: `Insufficient resources (short ${formatMaterialCostList(batch.shortfall)}).`,
      };
    }
    const upg = batch.upgrades[0];
    state.resources.steel = Math.max(0, Math.floor(state.resources.steel ?? 0) - upg.cost.steel);
    state.resources.component = Math.max(
      0,
      Math.floor(state.resources.component ?? 0) - upg.cost.component
    );
    st.quality = 'masterwork';
    st.qualityTitle = REINFORCED_CITADEL_TITLE;
    const nextMaxHp = Math.max(540, (st.maxHp ?? 340) + upg.hpGain);
    st.maxHp = nextMaxHp;
    st.hp = Math.min(nextMaxHp, Math.max(1, Math.ceil(st.hp ?? 340)) + upg.hpGain);
    state.gridVersion = (state.gridVersion ?? 0) + 1;
    return {
      ok: true,
      from: 'stone_wall',
      to: 'steel_citadel',
      label: 'Stone → Reinforced Steel Citadel',
      costPaid: { ...upg.cost },
      shortfall: zero,
      message: `Reinforced Stone Wall to Steel Citadel (-${formatMaterialCostList(upg.cost)}).`,
    };
  }

  return {
    ok: false,
    from: null,
    to: null,
    label: 'Wall Tier-Up',
    costPaid: zero,
    shortfall: zero,
    message: 'Wall is already at maximum Reinforced Steel Citadel tier.',
  };
}

function formatWattsInt(watts: number): string {
  const rounded = Math.round(Math.abs(watts));
  return rounded.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function formatSignedWatts(watts: number): string {
  const rounded = Math.round(watts);
  if (rounded > 0) return `+${formatWattsInt(rounded)}W`;
  if (rounded < 0) return `-${formatWattsInt(rounded)}W`;
  return '0W';
}

function isValidGrid(state: GameState | null | undefined): state is GameState {
  return Boolean(
    state &&
      Array.isArray(state.tiles) &&
      state.tiles.length > 0 &&
      typeof state.width === 'number' &&
      state.width > 0 &&
      typeof state.height === 'number' &&
      state.height > 0
  );
}

function isOperationalShipTile(tile: Tile | undefined | null): boolean {
  if (!tile || !tile.structure) return false;
  if (!SHIP_MODULE_TYPES.has(tile.structure.type)) return false;
  if ((tile.structure.hp ?? 0) <= 0) return false;
  if (tile.designation === 'deconstruct' || (tile.fire ?? 0) > 0) return false;
  return true;
}

function isTileConnectedToReactor(
  state: GameState,
  reactorTile: { x: number; y: number } | null,
  tx: number,
  ty: number
): boolean {
  if (!reactorTile) return false;
  const target = state.tiles[ty]?.[tx];
  if (!isOperationalShipTile(target)) return false;
  if (reactorTile.x === tx && reactorTile.y === ty) return true;

  const w = state.width;
  const h = state.height;
  const startTile = state.tiles[reactorTile.y]?.[reactorTile.x];
  if (!isOperationalShipTile(startTile)) return false;

  const visited = new Set<number>([reactorTile.y * w + reactorTile.x]);
  const queue: Array<{ x: number; y: number }> = [{ x: reactorTile.x, y: reactorTile.y }];
  let head = 0;

  while (head < queue.length) {
    const cur = queue[head++];
    const neighbors = [
      [cur.x + 1, cur.y],
      [cur.x - 1, cur.y],
      [cur.x, cur.y + 1],
      [cur.x, cur.y - 1],
    ];
    for (let i = 0; i < 4; i++) {
      const nx = neighbors[i][0];
      const ny = neighbors[i][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const key = ny * w + nx;
      if (visited.has(key)) continue;
      const nt = state.tiles[ny]?.[nx];
      if (!isOperationalShipTile(nt)) continue;
      if (nx === tx && ny === ty) return true;
      visited.add(key);
      queue.push({ x: nx, y: ny });
    }
  }

  return false;
}

// ── WAVE 36: ROOM COMFORT, COLD-CHAIN FREEZER & RIMWORLD STRUCTURES/FURNITURE ─

type StateWithStructuresTemp = GameState & {
  livingExpansion?: {
    structuresTemp?: StructuresTempState;
    [key: string]: unknown;
  };
};

const WAVE36_BUILD_OFFSETS: ReadonlyArray<readonly [number, number]> = [
  [0, 0],
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [-1, 1],
  [1, -1],
  [-1, -1],
  [2, 0],
  [-2, 0],
  [0, 2],
  [0, -2],
];

const WAVE36_TECH_LABELS: Readonly<Record<string, string>> = {
  electricity: 'Electricity',
  stonecutting: 'Stonecutting',
  medicine_craft: 'Medicine Craft',
  grand_architecture: 'Grand Architecture',
};

const WAVE36_MATERIAL_LABELS: Readonly<Record<BuildMaterialType, { singular: string; plural: string }>> = {
  wood: { singular: 'Wood', plural: 'Wood' },
  stone: { singular: 'Stone', plural: 'Stone' },
  steel: { singular: 'Steel', plural: 'Steel' },
  cloth: { singular: 'Cloth', plural: 'Cloth' },
  gold: { singular: 'Gold', plural: 'Gold' },
  component: { singular: 'Component', plural: 'Components' },
};

const WAVE36_CATEGORY_LABELS: Readonly<Record<string, string>> = {
  structure: 'Structure',
  furniture: 'Furniture',
  temperature: 'Climate Control',
  recreation: 'Recreation',
};

function isWave36StructureId(raw: string | undefined): raw is StructureId {
  return Boolean(raw && Object.prototype.hasOwnProperty.call(STRUCTURE_CATALOG, raw));
}

function formatWave36TechLabel(techId: string): string {
  if (WAVE36_TECH_LABELS[techId]) return WAVE36_TECH_LABELS[techId];
  return techId
    .split('_')
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(' ');
}

function formatWave36BuildCost(cost: BuildCost): string {
  const order: readonly BuildMaterialType[] = ['wood', 'stone', 'steel', 'cloth', 'gold', 'component'];
  const parts: string[] = [];
  for (const mat of order) {
    const qty = cost[mat];
    if (typeof qty === 'number' && qty > 0) {
      const lbl = WAVE36_MATERIAL_LABELS[mat];
      parts.push(`${qty} ${qty === 1 ? lbl.singular : lbl.plural}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'None';
}

function readWave36StructuresTempState(state: GameState): {
  structuresTemp: StructuresTempState;
  isPersisted: boolean;
} {
  const raw = (state as unknown as StateWithStructuresTemp)?.livingExpansion?.structuresTemp;
  if (raw && typeof raw === 'object' && Array.isArray(raw.rooms) && Array.isArray(raw.placements)) {
    return { structuresTemp: raw, isPersisted: true };
  }
  return {
    structuresTemp: createInitialStructuresTempState(state?.day ?? 1, state?.hour ?? 8),
    isPersisted: false,
  };
}

function readWave36ResourceStockpile(state: GameState): ResourceStockpile {
  const res = (state?.resources ?? {}) as unknown as Record<string, unknown>;
  const num = (key: string): number => {
    const val = res[key];
    return typeof val === 'number' && Number.isFinite(val) ? Math.max(0, Math.floor(val)) : 0;
  };
  return {
    wood: num('wood'),
    stone: num('stone'),
    steel: num('steel'),
    cloth: num('cloth'),
    gold: num('gold'),
    component: num('component'),
  };
}

function readWave36UnlockedTechs(state: GameState): string[] {
  const tech = (state as unknown as { tech?: { unlocked?: unknown } })?.tech;
  const unlocked = tech?.unlocked;
  if (Array.isArray(unlocked)) {
    return unlocked.filter((id): id is string => typeof id === 'string');
  }
  if (unlocked && typeof unlocked === 'object') {
    return Object.entries(unlocked as Record<string, unknown>)
      .filter(([, v]) => Boolean(v))
      .map(([k]) => k);
  }
  return [];
}

function resolveWave36GridPowered(state: GameState): { gridPowered: boolean; solarFlare: boolean } {
  const solarFlare = state?.weather?.type === 'solar_flare';
  if (solarFlare) return { gridPowered: false, solarFlare: true };
  try {
    const pwr = getColonyPower(state);
    const gridPowered = pwr.powered && (pwr.generated > 0 || pwr.storedWh > 0);
    return { gridPowered, solarFlare: false };
  } catch {
    if ((state?.batteryCharge ?? 0) > 0) {
      return { gridPowered: true, solarFlare: false };
    }
    const powerGenTypes = new Set([
      'solar_panel',
      'wood_generator',
      'chemfuel_generator',
      'wind_turbine',
      'watermill_generator',
      'geothermal_generator',
      'vanometric_cell',
      'zero_point_gen',
    ]);
    for (let y = 0; y < (state?.height ?? 0); y++) {
      const row = state.tiles[y];
      if (!row) continue;
      for (let x = 0; x < (state?.width ?? 0); x++) {
        const st = row[x]?.structure;
        if (st && (st.hp ?? 0) > 0 && !st.brokenDown && powerGenTypes.has(st.type as string)) {
          return { gridPowered: true, solarFlare: false };
        }
      }
    }
    return { gridPowered: false, solarFlare: false };
  }
}

function findWave36PlacementAtTile(
  structuresTemp: StructuresTempState,
  tile: Tile | undefined,
  tileX: number,
  tileY: number
): { placement: PlacedStructure; fromEngineState: boolean } | null {
  for (const p of structuresTemp.placements) {
    if (p.hp <= 0) continue;
    const spec = STRUCTURE_CATALOG[p.id];
    if (!spec) continue;
    if (
      tileX >= p.x &&
      tileX < p.x + spec.width &&
      tileY >= p.y &&
      tileY < p.y + spec.height
    ) {
      return { placement: p, fromEngineState: true };
    }
  }

  const st = tile?.structure;
  const stType = st?.type as string | undefined;
  if (st && (st.hp ?? 0) > 0 && isWave36StructureId(stType)) {
    const spec = STRUCTURE_CATALOG[stType];
    const fuelFraction =
      typeof st.fuelLevel === 'number' && Number.isFinite(st.fuelLevel)
        ? Math.max(0, Math.min(1, st.fuelLevel))
        : 1;
    return {
      placement: {
        uid: `tile_${tileX}_${tileY}`,
        id: stType,
        x: tileX,
        y: tileY,
        roomId: null,
        linkedRoomId: null,
        quality: 'normal',
        hp: Math.max(1, Math.ceil(st.hp ?? spec.maxHp)),
        isOpen: stType === 'vent',
        fuelWood: stType === 'passive_cooler' ? Math.round(fuelFraction * PASSIVE_COOLER_FUEL_WOOD) : 0,
      },
      fromEngineState: false,
    };
  }

  return null;
}

function findWave36BuildPlacementCoord(
  structuresTemp: StructuresTempState,
  id: StructureId,
  anchorX: number,
  anchorY: number,
  state: GameState
): { ok: boolean; x: number; y: number } {
  const bounds = { width: state.width, height: state.height };
  for (const [dx, dy] of WAVE36_BUILD_OFFSETS) {
    const cx = anchorX + dx;
    const cy = anchorY + dy;
    const check = checkPlacementClearance(id, cx, cy, structuresTemp, bounds);
    if (check.ok) {
      return { ok: true, x: cx, y: cy };
    }
  }
  return { ok: false, x: anchorX, y: anchorY };
}

function buildWave36BuildActionView(
  id: StructureId,
  structuresTemp: StructuresTempState,
  resources: ResourceStockpile,
  unlockedTechs: readonly string[],
  anchorX: number,
  anchorY: number,
  roomId: string | null,
  campaignLocked: boolean,
  state: GameState
): Wave36BuildActionView {
  const spec = STRUCTURE_CATALOG[id];
  const cost: BuildCost = { ...spec.buildCost };
  const costLabel = formatWave36BuildCost(cost);
  const coord = findWave36BuildPlacementCoord(structuresTemp, id, anchorX, anchorY, state);

  let disabledReason: string | null = null;
  if (campaignLocked) {
    disabledReason = 'Campaign ended';
  } else {
    const afford = canBuildStructure(id, resources, unlockedTechs);
    if (!afford.ok) {
      if (spec.requiredTech && afford.reason?.includes('Requires technology')) {
        disabledReason = `Requires ${formatWave36TechLabel(spec.requiredTech)}`;
      } else {
        const missingParts: string[] = [];
        for (const [mat, needed] of Object.entries(spec.buildCost) as [BuildMaterialType, number | undefined][]) {
          if (typeof needed === 'number' && needed > 0) {
            const have = resources[mat] ?? 0;
            if (have < needed) {
              const shortfall = needed - have;
              const lbl = WAVE36_MATERIAL_LABELS[mat];
              missingParts.push(`${shortfall} ${shortfall === 1 ? lbl.singular : lbl.plural}`);
            }
          }
        }
        disabledReason = missingParts.length > 0 ? `Need ${missingParts.join(', ')}` : 'Insufficient materials';
      }
    } else if (!coord.ok) {
      disabledReason = `No ${spec.width}×${spec.height} space nearby`;
    }
  }

  return {
    structureId: id,
    label: `Build ${spec.name}`,
    costLabel,
    cost,
    targetX: coord.x,
    targetY: coord.y,
    roomId,
    canBuild: disabledReason === null,
    disabledReason,
  };
}

function formatColdChainSpoilageLabel(status: 'frozen' | 'refrigerated' | 'uncooled'): string {
  if (status === 'frozen') {
    return `Freezer <= ${FREEZER_FROZEN_MAX_C}°C: 0% spoilage`;
  }
  if (status === 'refrigerated') {
    return `Chilled 0–${FREEZER_REFRIGERATED_MAX_C}°C: -70% spoilage`;
  }
  return `Uncooled (> ${FREEZER_REFRIGERATED_MAX_C}°C): 100% spoilage`;
}

/**
 * Pure zero-mutation Wave 36 Room Comfort, Cold-Chain Freezer & RimWorld
 * Structures/Furniture view-model builder.
 * Reads `(state as any)?.livingExpansion?.structuresTemp` cleanly without
 * mutating `state` and imports directly from `rimworldStructuresTemp.ts`.
 */
export function buildWave36StructuresTempViewModel(
  state: GameState,
  tileX: number,
  tileY: number
): Wave36StructuresTempViewModel | null {
  if (!isValidGrid(state)) return null;
  if (!Number.isInteger(tileX) || !Number.isInteger(tileY)) return null;
  if (tileX < 0 || tileY < 0 || tileX >= state.width || tileY >= state.height) return null;

  const tile = state.tiles[tileY]?.[tileX];
  if (!tile) return null;

  const { structuresTemp } = readWave36StructuresTempState(state);
  const { gridPowered, solarFlare } = resolveWave36GridPowered(state);
  const resources = readWave36ResourceStockpile(state);
  const unlockedTechs = readWave36UnlockedTechs(state);
  const campaignLocked = Boolean(state.gameOver || state.victory);

  const match = findWave36PlacementAtTile(structuresTemp, tile, tileX, tileY);
  const placement = match?.placement ?? null;

  // Build an ephemeral read-only evaluation state if the placement came only from tile.structure
  const evalState: StructuresTempState =
    placement && !match?.fromEngineState
      ? {
          ...structuresTemp,
          placements: [...structuresTemp.placements, placement],
        }
      : structuresTemp;

  // Resolve active room (from placement.roomId or cold-chain depot room if tile is an indoor shelf/stockpile)
  const stType = tile.structure?.type as string | undefined;
  const isDepotTile =
    stType === 'shelf' || stType === 'stockpile' || (!tile.structure && tile.zone === 'stockpile');
  let activeRoom: RoomTempState | null = null;
  if (placement?.roomId) {
    activeRoom = structuresTemp.rooms.find((r) => r.id === placement.roomId) ?? null;
  } else if (isDepotTile && structuresTemp.rooms.length > 0) {
    let tileIndoors = false;
    try {
      tileIndoors = isTileIndoors(state, tileX, tileY);
    } catch {
      tileIndoors = false;
    }
    if (tileIndoors) {
      // Prefer a freezer/chilled room for indoor depots when present
      activeRoom =
        structuresTemp.rooms.find((r) => evaluateFreezerColdChain(r.currentTempC).status === 'frozen') ??
        structuresTemp.rooms.find((r) => evaluateFreezerColdChain(r.currentTempC).status === 'refrigerated') ??
        structuresTemp.rooms[0] ??
        null;
    }
  }

  // 1. Inspected placement summary
  let inspectedPlacement: Wave36InspectedPlacementSummary | null = null;
  if (placement) {
    const spec = STRUCTURE_CATALOG[placement.id];
    const qSpec = QUALITY_SPECS[placement.quality] ?? QUALITY_SPECS.normal;
    inspectedPlacement = {
      uid: placement.uid,
      id: placement.id,
      title: spec.name,
      categoryLabel: WAVE36_CATEGORY_LABELS[spec.category] ?? 'Structure',
      qualityLabel: qSpec.label,
      hp: Math.max(0, Math.ceil(placement.hp)),
      maxHp: spec.maxHp,
      powerDrawW: spec.powerDrawW,
      description: spec.description,
      roofSupportNote:
        placement.id === 'roof_column'
          ? `Supports overhead roofs up to radius ${ROOF_COLUMN_SUPPORT_RADIUS} tiles to prevent cave-ins.`
          : null,
    };
  }

  // 2. Room Comfort (dresser / end_table max-1 links within 3 tiles + bed bonuses)
  let roomComfort: Wave36RoomComfortReadout | null = null;
  const isBedPlacement = Boolean(placement && STRUCTURE_CATALOG[placement.id].isBed);
  const isComfortFacility =
    placement?.id === 'dresser' || placement?.id === 'end_table' || placement?.id === 'vitals_monitor';

  let primaryBedReport: BedComfortLinkReport | null = null;
  if (placement && isBedPlacement) {
    primaryBedReport = evaluateBedComfortAndLinks(placement.uid, evalState, {
      hasSpouseSharing: placement.id === 'double_bed' || placement.id === 'royal_bed',
      occupantIsNobleOrMayor: placement.id === 'royal_bed',
      gridPowered,
    });
  } else if (placement && isComfortFacility) {
    // Find a bed in the same room (or any intact bed in evalState linked to this facility)
    const candidateBeds = evalState.placements.filter(
      (p) =>
        p.hp > 0 &&
        STRUCTURE_CATALOG[p.id].isBed &&
        (placement.roomId === null || p.roomId === null || p.roomId === placement.roomId)
    );
    for (const bed of candidateBeds) {
      const rep = evaluateBedComfortAndLinks(bed.uid, evalState, {
        hasSpouseSharing: bed.id === 'double_bed' || bed.id === 'royal_bed',
        occupantIsNobleOrMayor: bed.id === 'royal_bed',
        gridPowered,
      });
      if (
        rep &&
        (rep.linkedDresserUid === placement.uid ||
          rep.linkedEndTableUid === placement.uid ||
          rep.linkedVitalsMonitorUid === placement.uid)
      ) {
        primaryBedReport = rep;
        break;
      }
    }
    if (!primaryBedReport && candidateBeds.length > 0) {
      primaryBedReport = evaluateBedComfortAndLinks(candidateBeds[0].uid, evalState, {
        hasSpouseSharing: candidateBeds[0].id === 'double_bed' || candidateBeds[0].id === 'royal_bed',
        occupantIsNobleOrMayor: candidateBeds[0].id === 'royal_bed',
        gridPowered,
      });
    }
  }

  const roomReport = activeRoom
    ? evaluateRoomComfort(activeRoom.id, evalState, {
        hasSpouseSharing: true,
        occupantIsNobleOrMayor: true,
        gridPowered,
      })
    : null;

  if (primaryBedReport || (roomReport && roomReport.bedCount > 0)) {
    const bedRep = primaryBedReport ?? roomReport!.beds[0] ?? null;
    const bedSpec = bedRep ? STRUCTURE_CATALOG[bedRep.bedId] : null;
    const bedQuality = bedRep ? QUALITY_SPECS[bedRep.quality]?.label ?? 'Normal' : null;
    const comfortBonusPct = Math.round(COMFORT_LINK_BONUS * 100);
    roomComfort = {
      roomId: activeRoom?.id ?? placement?.roomId ?? null,
      roomName: activeRoom?.name ?? 'Colony Quarters',
      bedCount: roomReport ? Math.max(roomReport.bedCount, bedRep ? 1 : 0) : bedRep ? 1 : 0,
      bedLabel: bedSpec?.name ?? null,
      qualityLabel: bedQuality,
      baseComfortPct: bedRep ? Math.round(bedRep.baseComfort * 100) : 0,
      totalComfortPct: bedRep ? Math.round(bedRep.totalComfort * 100) : 0,
      averageComfortPct: roomReport && roomReport.bedCount > 0
        ? Math.round(roomReport.averageComfort * 100)
        : bedRep
          ? Math.round(bedRep.totalComfort * 100)
          : 0,
      dresserLinked: Boolean(bedRep?.linkedDresserUid),
      endTableLinked: Boolean(bedRep?.linkedEndTableUid),
      dresserBonusPct: bedRep && bedRep.dresserBonus > 0 ? Math.round(bedRep.dresserBonus * 100) : 0,
      endTableBonusPct: bedRep && bedRep.endTableBonus > 0 ? Math.round(bedRep.endTableBonus * 100) : 0,
      linkRuleLabel: `Max 1 Dresser (+${comfortBonusPct}%) & 1 End Table (+${comfortBonusPct}%) within ${COMFORT_LINK_RADIUS} tiles`,
      restMultiplier: bedRep?.restMultiplier ?? 1.0,
      spouseMoodBonus: bedRep?.spouseMoodBonus ?? 0,
      noblePrestigeBonus: bedRep?.noblePrestigeBonus ?? 0,
      immunityBonusPct: bedRep ? Math.round(bedRep.immunityGainBonus * 100) : 0,
      surgeryBonusPct: bedRep ? Math.round(bedRep.surgerySuccessBonus * 100) : 0,
      vitalsMonitorLinked: Boolean(bedRep?.linkedVitalsMonitorUid),
      vitalsMonitorPowered: Boolean(bedRep?.vitalsMonitorPowered),
      totalBeauty: roomReport ? roomReport.totalBeauty : (placement ? STRUCTURE_CATALOG[placement.id].beauty ?? 0 : 0),
    };
  } else if (isComfortFacility && placement) {
    const comfortBonusPct = Math.round(COMFORT_LINK_BONUS * 100);
    roomComfort = {
      roomId: activeRoom?.id ?? placement.roomId ?? null,
      roomName: activeRoom?.name ?? 'Colony Quarters',
      bedCount: 0,
      bedLabel: null,
      qualityLabel: null,
      baseComfortPct: 0,
      totalComfortPct: 0,
      averageComfortPct: 0,
      dresserLinked: false,
      endTableLinked: false,
      dresserBonusPct: 0,
      endTableBonusPct: 0,
      linkRuleLabel: `Max 1 Dresser (+${comfortBonusPct}%) & 1 End Table (+${comfortBonusPct}%) within ${COMFORT_LINK_RADIUS} tiles`,
      restMultiplier: 1.0,
      spouseMoodBonus: 0,
      noblePrestigeBonus: 0,
      immunityBonusPct: 0,
      surgeryBonusPct: 0,
      vitalsMonitorLinked: false,
      vitalsMonitorPowered: false,
      totalBeauty: STRUCTURE_CATALOG[placement.id].beauty ?? 0,
    };
  }

  // 3. Cold-Chain Freezer Status
  let coldChain: Wave36ColdChainReadout | null = null;
  if (activeRoom) {
    const cc = evaluateFreezerColdChain(activeRoom.currentTempC);
    const statusBadge: Wave36ColdChainReadout['statusBadge'] =
      cc.status === 'frozen'
        ? 'Freezer Frozen'
        : cc.status === 'refrigerated'
          ? 'Chilled Cold-Chain'
          : 'Uncooled';
    coldChain = {
      roomId: activeRoom.id,
      roomName: activeRoom.name,
      tempC: cc.tempC,
      ambientTempC: activeRoom.ambientTempC,
      status: cc.status,
      statusBadge,
      spoilageLabel: formatColdChainSpoilageLabel(cc.status),
      comparisonLabel: `Freezer <= ${FREEZER_FROZEN_MAX_C}°C: 0% spoilage vs Chilled 0–${FREEZER_REFRIGERATED_MAX_C}°C: -70% spoilage`,
      spoilageReductionPct: cc.spoilageReductionPct,
      stopsSpoilageCompletely: cc.stopsSpoilageCompletely,
      isRoofed: activeRoom.isRoofed,
      insulationPct: Math.round(activeRoom.insulation * 100),
    };
  }

  // 4. Autodoor 50W Speed (4× powered vs 0.45× blackout)
  let autodoor: Wave36AutodoorReadout | null = null;
  if (placement && placement.id === 'autodoor') {
    const status = evaluateAutodoor(placement, gridPowered);
    const statusBadge: Wave36AutodoorReadout['statusBadge'] =
      status.mode === 'powered'
        ? 'Powered 4×'
        : status.mode === 'manual_blackout'
          ? 'Blackout 0.45×'
          : 'Broken';
    const detailLabel =
      status.mode === 'powered'
        ? `Motorized ${AUTODOOR_POWERED_OPEN_SPEED}× opening speed drawing ${AUTODOOR_POWER_W}W.`
        : status.mode === 'manual_blackout'
          ? `Grid blackout — manual fallback at ${AUTODOOR_BLACKOUT_OPEN_SPEED}× opening speed (0W).`
          : 'Autodoor is damaged and inoperable.';
    autodoor = {
      uid: placement.uid,
      powered: status.powered,
      mode: status.mode,
      statusBadge,
      openSpeedMultiplier: status.openSpeedMultiplier,
      powerDrawW: status.powerDrawW,
      speedComparisonLabel: `${AUTODOOR_POWERED_OPEN_SPEED}× powered (${AUTODOOR_POWER_W}W) vs ${AUTODOOR_BLACKOUT_OPEN_SPEED}× blackout`,
      detailLabel,
    };
  }

  // 5. Passive Cooler Wood Fuel + 1-Tap Paid Refuel
  let passiveCooler: Wave36PassiveCoolerReadout | null = null;
  if (placement && placement.id === 'passive_cooler') {
    const fuelWood = Math.max(0, Math.min(PASSIVE_COOLER_FUEL_WOOD, Math.round(placement.fuelWood * 100) / 100));
    const fuelPct = Math.round((fuelWood / PASSIVE_COOLER_FUEL_WOOD) * 100);
    const daysRemaining = Math.round((fuelWood / PASSIVE_COOLER_WOOD_PER_DAY) * 10) / 10;
    const refuelWoodNeeded = Math.ceil(Math.max(0, PASSIVE_COOLER_FUEL_WOOD - fuelWood));
    const woodAvailable = resources.wood ?? 0;
    const refuelDisabledReason = campaignLocked
      ? 'Campaign ended'
      : refuelWoodNeeded <= 0
        ? 'Cooler fuel is full'
        : woodAvailable <= 0
          ? `Need Wood (0 in stock)`
          : null;
    const woodToSpend = Math.min(refuelWoodNeeded, woodAvailable);
    passiveCooler = {
      uid: placement.uid,
      fuelWood,
      maxFuelWood: PASSIVE_COOLER_FUEL_WOOD,
      fuelPct,
      daysRemaining,
      coolingDeltaC: PASSIVE_COOLER_COOLING_DELTA_C,
      floorTempC: PASSIVE_COOLER_FLOOR_C,
      statusBadge: fuelWood > 0 ? 'Cooling Active' : 'Out of Fuel',
      specLabel: `0W · ${PASSIVE_COOLER_FUEL_WOOD} Wood / ${PASSIVE_COOLER_DURATION_DAYS}d · -${PASSIVE_COOLER_COOLING_DELTA_C}°C to ${PASSIVE_COOLER_FLOOR_C}°C floor`,
      woodAvailable,
      refuelWoodNeeded,
      canRefuel: refuelDisabledReason === null,
      refuelLabel:
        refuelWoodNeeded > 0
          ? `Refuel Cooler (${woodToSpend > 0 ? woodToSpend : refuelWoodNeeded} Wood)`
          : 'Refuel Cooler (Full)',
      refuelDisabledReason,
    };
  }

  // 6. Recreation Joy (Chess Table / Billiards Table)
  let recreation: Wave36RecreationReadout | null = null;
  if (placement && (placement.id === 'chess_table' || placement.id === 'billiards_table')) {
    const spec = STRUCTURE_CATALOG[placement.id];
    const qSpec = QUALITY_SPECS[placement.quality] ?? QUALITY_SPECS.normal;
    const joyPerHourPct = Math.round((spec.baseJoyPerHour ?? 0.14) * qSpec.joyMultiplier * 100);
    const trainedSkillLabel: 'Intellect' | 'Shooting' =
      spec.trainedSkill === 'shooting' ? 'Shooting' : 'Intellect';
    const recreationKindLabel: 'Cerebral Joy' | 'Dexterity Joy' =
      spec.recreationKind === 'dexterity' ? 'Dexterity Joy' : 'Cerebral Joy';
    const xpPerHour = spec.xpPerHour ?? 36;
    const clearanceLabel =
      placement.id === 'billiards_table' ? '3×2 clearance required' : '1×1 footprint';
    recreation = {
      uid: placement.uid,
      structureId: placement.id,
      title: spec.name,
      qualityLabel: qSpec.label,
      recreationKindLabel,
      joyPerHourPct,
      trainedSkillLabel,
      xpPerHour,
      clearanceLabel,
      summaryLabel: `+${joyPerHourPct}% joy/hr · +${xpPerHour} ${trainedSkillLabel} XP/hr`,
    };
  }

  // 7. Context-aware 1-tap Paid Build Actions (strict resource & tech gating)
  const buildIds: StructureId[] = [];
  if (placement) {
    if (isBedPlacement || isComfortFacility) {
      if (!roomComfort?.dresserLinked) buildIds.push('dresser');
      if (!roomComfort?.endTableLinked) buildIds.push('end_table');
      buildIds.push('passive_cooler');
    } else if (placement.id === 'passive_cooler' || placement.id === 'vent') {
      buildIds.push('passive_cooler');
      buildIds.push('vent');
    } else if (placement.id === 'chess_table' || placement.id === 'billiards_table') {
      buildIds.push(placement.id === 'chess_table' ? 'billiards_table' : 'chess_table');
      buildIds.push('passive_cooler');
    } else {
      buildIds.push('passive_cooler');
    }
  } else if (coldChain) {
    buildIds.push('passive_cooler');
  }

  const uniqueBuildIds = Array.from(new Set(buildIds)).slice(0, 3);
  const quickBuildActions: Wave36BuildActionView[] = uniqueBuildIds.map((id) =>
    buildWave36BuildActionView(
      id,
      evalState,
      resources,
      unlockedTechs,
      tileX,
      tileY,
      activeRoom?.id ?? placement?.roomId ?? null,
      campaignLocked,
      state
    )
  );

  const hasContext = Boolean(
    inspectedPlacement || roomComfort || coldChain || autodoor || passiveCooler || recreation
  );

  return {
    tx: tileX,
    ty: tileY,
    hasContext,
    gridPowered,
    solarFlare,
    inspectedPlacement,
    roomComfort,
    coldChain,
    autodoor,
    passiveCooler,
    recreation,
    quickBuildActions,
  };
}

/**
 * 1-tap paid Passive Cooler wood refuel executor.
 * Strictly debits exact Wood needed from `state.resources.wood` and updates
 * `(state as any).livingExpansion.structuresTemp` with zero freebies on shortfall.
 */
export function executeWave36RefuelPassiveCooler(
  state: GameState,
  coolerUid: string
): Wave36RefuelCoolerResult {
  if (!isValidGrid(state)) {
    return { ok: false, woodUsed: 0, message: 'Colony state unavailable.' };
  }
  if (state.gameOver || state.victory) {
    return { ok: false, woodUsed: 0, message: 'Campaign ended.' };
  }

  const { structuresTemp, isPersisted } = readWave36StructuresTempState(state);
  if (!isPersisted) {
    return { ok: false, woodUsed: 0, message: 'Passive Cooler is not registered in colony climate state.' };
  }

  const resources = readWave36ResourceStockpile(state);
  const res = refuelPassiveCooler(structuresTemp, coolerUid, resources);
  if (!res.ok || res.woodUsed <= 0) {
    const target = structuresTemp.placements.find((p) => p.uid === coolerUid && p.id === 'passive_cooler');
    const reason = !target
      ? 'Passive Cooler not found.'
      : target.fuelWood >= PASSIVE_COOLER_FUEL_WOOD
        ? 'Passive Cooler fuel is already full.'
        : 'Insufficient Wood to refuel Passive Cooler.';
    return { ok: false, woodUsed: 0, message: reason };
  }

  state.resources.wood = Math.max(0, (state.resources.wood ?? 0) - res.woodUsed);
  const ext = state as unknown as StateWithStructuresTemp;
  if (!ext.livingExpansion) {
    ext.livingExpansion = {};
  }
  ext.livingExpansion.structuresTemp = res.state;
  return {
    ok: true,
    woodUsed: res.woodUsed,
    message: `Refueled Passive Cooler (-${res.woodUsed} Wood).`,
  };
}

/**
 * 1-tap paid RimWorld Structure/Furniture build executor.
 * Strictly enforces tech unlocks, material costs, and footprint clearance via
 * `buildStructure`, debiting exact resources from `state.resources` with zero freebies.
 */
export function executeWave36BuildStructure(
  state: GameState,
  params: {
    id: StructureId;
    x: number;
    y: number;
    roomId?: string | null;
  }
): Wave36BuildStructureResult {
  if (!isValidGrid(state)) {
    return {
      ok: false,
      structureId: params.id,
      placed: null,
      costPaid: {},
      message: 'Colony state unavailable.',
    };
  }
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      structureId: params.id,
      placed: null,
      costPaid: {},
      message: 'Campaign ended.',
    };
  }

  const { structuresTemp } = readWave36StructuresTempState(state);
  const resources = readWave36ResourceStockpile(state);
  const unlockedTechs = readWave36UnlockedTechs(state);
  const spec = STRUCTURE_CATALOG[params.id];

  const coord = findWave36BuildPlacementCoord(structuresTemp, params.id, params.x, params.y, state);
  if (!coord.ok) {
    return {
      ok: false,
      structureId: params.id,
      placed: null,
      costPaid: {},
      message: `No clear ${spec.width}×${spec.height} space nearby for ${spec.name}.`,
    };
  }

  const res = buildStructure(structuresTemp, resources, {
    id: params.id,
    x: coord.x,
    y: coord.y,
    roomId: params.roomId ?? null,
    unlockedTechs,
    mapBounds: { width: state.width, height: state.height },
  });

  if (!res.ok || !res.placed) {
    const cleanReason =
      spec.requiredTech && res.reason?.includes('Requires technology')
        ? `Requires ${formatWave36TechLabel(spec.requiredTech)} to build ${spec.name}.`
        : `Insufficient materials for ${spec.name} (${formatWave36BuildCost(spec.buildCost)}).`;
    return {
      ok: false,
      structureId: params.id,
      placed: null,
      costPaid: {},
      message: cleanReason,
    };
  }

  const costPaid: BuildCost = {};
  const mutableResources = state.resources as unknown as Record<string, number>;
  for (const [mat, qty] of Object.entries(spec.buildCost) as [BuildMaterialType, number | undefined][]) {
    if (typeof qty === 'number' && qty > 0) {
      costPaid[mat] = qty;
      mutableResources[mat] = Math.max(0, (mutableResources[mat] ?? 0) - qty);
    }
  }

  const ext = state as unknown as StateWithStructuresTemp;
  if (!ext.livingExpansion) {
    ext.livingExpansion = {};
  }
  ext.livingExpansion.structuresTemp = res.state;

  return {
    ok: true,
    structureId: params.id,
    placed: res.placed,
    costPaid,
    message: `Built ${spec.name} (-${formatWave36BuildCost(costPaid)}).`,
  };
}

/**
 * Pure zero-mutation context view-model builder for 1-tap map tile inspection.
 * Returns null for empty or non-depot/non-starship tiles; returns a structured
 * view model for Indoor Shelves, Stockpiles, and Modular Starship modules.
 */
export function buildTileContextViewModel(
  state: GameState,
  tx: number,
  ty: number
): TileContextViewModel | null {
  if (!isValidGrid(state)) return null;
  if (!Number.isInteger(tx) || !Number.isInteger(ty)) return null;
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return null;

  const tile = state.tiles[ty]?.[tx];
  if (!tile) return null;

  const isManual = !handsFreeActive(state) && !state.autopilot?.enabled;
  const st = tile.structure;
  const stType = st?.type as string | undefined;

  // 1. Modular Starship module tile
  if (st && stType && SHIP_MODULE_TYPES.has(stType)) {
    const moduleType = stType as ShipModuleType;
    const structDef = STRUCTURES[moduleType];
    const title = structDef?.name ?? SHIP_MODULE_FALLBACK_TITLES[moduleType];
    const hp = Math.max(0, Math.ceil(st.hp ?? 0));
    const maxHp = Math.max(1, Math.round(st.maxHp ?? structDef?.maxHp ?? 300));
    const isDamaged = hp < maxHp;
    const markedForDeconstruct = tile.designation === 'deconstruct';

    const checklist = getModularShipChecklist(state);
    const connected = isTileConnectedToReactor(state, checklist.reactorTile, tx, ty);
    const connectionBadge: 'Connected to Hull' | 'Detached' = connected
      ? 'Connected to Hull'
      : 'Detached';

    const launch = launchStatus(state) as ReturnType<typeof launchStatus> & {
      canLaunch?: boolean;
    };
    const pwr = getColonyPower(state);
    const solarFlare = state.weather?.type === 'solar_flare';
    const relicMods = getRelicEffectModifiers(state);
    const solarW =
      !solarFlare && state.hour >= 6 && state.hour <= 19
        ? countBuiltStructure(state, 'solar_panel') * 420 * relicMods.solarMult
        : 0;
    const batteryW =
      !solarFlare && pwr.storedWh >= 60 ? countBuiltStructure(state, 'battery') * 320 : 0;
    const launchActive = Boolean(state.shipLaunch?.active);
    const requiredPowerW = launchActive ? pwr.demand : pwr.demand + 200;
    const availablePowerW = Math.round(solarW + batteryW);
    const powerReady = !solarFlare && availablePowerW >= requiredPowerW && (!launchActive || pwr.powered);

    const hasMobileCrew = Array.isArray(state.pawns)
      ? state.pawns.some(
          (p) => p && p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
        )
      : false;

    const computedCanLaunch = Boolean(
      !launchActive &&
        !state.victory &&
        !state.gameOver &&
        launch.reactor &&
        checklist.hullComplete &&
        powerReady &&
        hasMobileCrew &&
        !solarFlare
    );
    const canLaunch =
      typeof launch.canLaunch === 'boolean' ? launch.canLaunch && computedCanLaunch : computedCanLaunch;

    const checklistRows: StarshipChecklistRow[] = [
      {
        key: 'reactor',
        label: 'Reactor',
        progressText: `${Math.min(checklist.connectedReactors, 1)}/1`,
        met: checklist.hasReactor,
      },
      {
        key: 'beams',
        label: 'Beams',
        progressText: `${checklist.connectedBeams}/${checklist.requiredBeams}`,
        met: checklist.connectedBeams >= checklist.requiredBeams,
      },
      {
        key: 'engines',
        label: 'Engines',
        progressText: `${checklist.connectedEngines}/${checklist.requiredEngines}`,
        met: checklist.connectedEngines >= checklist.requiredEngines,
      },
      {
        key: 'ai_core',
        label: 'AI Core',
        progressText: `${checklist.connectedAiCores}/${checklist.requiredAiCores}`,
        met: checklist.connectedAiCores >= checklist.requiredAiCores,
      },
      {
        key: 'caskets',
        label: 'Caskets',
        progressText: `${checklist.connectedCaskets}/${checklist.requiredCaskets}`,
        met: checklist.connectedCaskets >= checklist.requiredCaskets,
      },
      {
        key: 'power',
        label: 'Power',
        progressText: solarFlare ? 'Solar Flare' : `${availablePowerW}W / ${requiredPowerW}W`,
        met: powerReady,
      },
    ];

    const missingReasons: string[] = [...checklist.missingReasons];
    if (!connected && checklist.hasReactor && !missingReasons.some((r) => /detached/i.test(r))) {
      missingReasons.push('Connect this module orthogonally to the Ship Reactor with Structural Beams.');
    }
    if (solarFlare) {
      missingReasons.push('Wait for the solar flare to pass before igniting the Ship Reactor.');
    } else if (!powerReady) {
      missingReasons.push('Build Solar Panels or Batteries to sustain +200W reactor launch power.');
    }
    if (!hasMobileCrew) {
      missingReasons.push('At least one healthy colonist must be at camp to launch.');
    }

    return {
      kind: 'starship',
      tx,
      ty,
      moduleType,
      title,
      hp,
      maxHp,
      isDamaged,
      connected,
      connectionBadge,
      hullComplete: checklist.hullComplete,
      powerReady,
      availablePowerW,
      requiredPowerW,
      launchActive,
      launchProgress: Math.max(0, Math.min(100, Math.floor(state.shipLaunch?.progress ?? 0))),
      launchWavesSpawned: state.shipLaunch?.wavesSpawned ?? 0,
      canLaunch,
      markedForDeconstruct,
      canDeconstruct: isManual && !markedForDeconstruct && !launchActive,
      checklist: checklistRows,
      missingReasons,
      detachedModules: checklist.detachedModules,
    };
  }

  // 2. Indoor Shelf / Stockpile tile
  const isShelfStructure = stType === 'shelf';
  const isStockpileStructure = stType === 'stockpile';
  const isStockpileZone = !st && tile.zone === 'stockpile';

  if (isShelfStructure || isStockpileStructure || isStockpileZone) {
    const indoors = isTileIndoors(state, tx, ty);
    const tileType: 'shelf' | 'stockpile' = isShelfStructure ? 'shelf' : 'stockpile';
    const title = isShelfStructure
      ? STRUCTURES.shelf?.name ?? 'Storage Shelf'
      : indoors
        ? 'Indoor Stockpile'
        : 'Stockpile Zone';
    const enclosureBadge: 'Indoor Depot' | 'Open Stockpile' = indoors
      ? 'Indoor Depot'
      : 'Open Stockpile';
    const enclosureNote = indoors
      ? 'Enclosed & roofed depot protecting coats, helmets, weapons, manuals & meals.'
      : 'Outdoors — enclose with walls & a door to shelter goods as an Indoor Depot.';

    const hp = st ? Math.max(0, Math.ceil(st.hp ?? 0)) : null;
    const maxHp = st ? Math.max(1, Math.round(st.maxHp ?? STRUCTURES.shelf?.maxHp ?? 100)) : null;
    const isDamaged = hp !== null && maxHp !== null && hp < maxHp;
    const markedForDeconstruct = Boolean(st && tile.designation === 'deconstruct');

    const inv = getIndoorDepotInventory(state);
    const foldedCoats = inv.coats.length;
    const storedHelmets = Array.isArray(state.helmetStash)
      ? state.helmetStash.filter((h) => Boolean(h && typeof h.id === 'string' && HELMETS[h.kind])).length
      : 0;
    const armoryWeapons = Object.values(inv.weapons).reduce((sum, n) => sum + n, 0);
    const frontierManuals = inv.manuals.length;
    const carvedSculptures = inv.sculptures.length;
    const medicine = inv.medicine;
    const meals = inv.meals;

    const inventoryRows: DepotInventorySummaryRow[] = [
      { key: 'coats', label: 'Folded Coats', count: foldedCoats },
      { key: 'helmets', label: 'Stored Helmets', count: storedHelmets },
      { key: 'weapons', label: 'Armory Weapons', count: armoryWeapons },
      { key: 'manuals', label: 'Frontier Manuals', count: frontierManuals },
      { key: 'sculptures', label: 'Carved Sculptures', count: carvedSculptures },
      { key: 'medicine', label: 'Medicine', count: medicine },
      { key: 'meals', label: 'Meals', count: meals },
    ];

    const totalStoredItems = inventoryRows.reduce((sum, r) => sum + r.count, 0);

    return {
      kind: 'depot',
      tx,
      ty,
      tileType,
      structureType: isShelfStructure ? 'shelf' : null,
      title,
      indoors,
      enclosureBadge,
      enclosureNote,
      hp,
      maxHp,
      isDamaged,
      markedForDeconstruct,
      canDeconstruct: Boolean(st && isManual && !markedForDeconstruct),
      indoorShelfCount: inv.indoorShelfCount,
      indoorStockpileCount: inv.indoorStockpileCount,
      foldedCoats,
      storedHelmets,
      armoryWeapons,
      frontierManuals,
      carvedSculptures,
      medicine,
      meals,
      totalStoredItems,
      inventoryRows,
    };
  }

  // 2b. Wave 29 RimWorld Power Generators, Storage & Switches
  const normalizedPowerType =
    stType === 'solar'
      ? 'solar_panel'
      : stType === 'geothermal_gen'
        ? 'geothermal_generator'
        : stType;
  if (st && normalizedPowerType && POWER_CONTEXT_STRUCTURES.has(normalizedPowerType)) {
    const structureType = normalizedPowerType as PowerContextStructureType;
    const structDef = STRUCTURES[structureType];
    const title = structDef?.name ?? POWER_FALLBACK_TITLES[structureType];
    const description = structDef?.description ?? '';
    const hp = Math.max(0, Math.ceil(st.hp ?? structDef?.maxHp ?? 150));
    const maxHp = Math.max(1, Math.round(st.maxHp ?? structDef?.maxHp ?? 150));
    const isDamaged = hp < maxHp;
    const breakable = BREAKABLE_POWER_GENERATORS.has(structureType);
    const brokenDown = breakable && st.brokenDown === true;
    const markedForDeconstruct = tile.designation === 'deconstruct';
    const burning = (tile.fire ?? 0) > 0;
    const campaignLocked = Boolean(state.gameOver || state.victory);
    const solarFlare = state.weather?.type === 'solar_flare';
    const componentsAvailable = Math.max(0, Math.floor(state.resources?.component ?? 0));
    const repairLabel = 'Repair Machine (1 Component)';
    const canRepair = brokenDown && !campaignLocked && componentsAvailable >= 1;
    const repairDisabledReason = !brokenDown
      ? null
      : campaignLocked
        ? 'Campaign ended'
        : componentsAvailable < 1
          ? 'Need 1 Component'
          : null;

    let liveWatts = 0;
    let maxWatts = Math.max(0, Math.round(structDef?.powerGen ?? 0));
    let wattageLabel = '0W';
    let statusBadge: PowerTileContextViewModel['statusBadge'] = 'Offline';
    let operational = hp > 0 && !brokenDown && !markedForDeconstruct && !burning;
    let specialtyBadge: string | null = null;
    let fuel: PowerFuelDetailView | null = null;
    let wind: PowerWindDetailView | null = null;
    let watermill: PowerWatermillDetailView | null = null;
    let powerSwitch: PowerSwitchDetailView | null = null;
    let battery: PowerBatteryDetailView | null = null;

    if (structureType === 'wood_generator' || structureType === 'chemfuel_generator') {
      const isWood = structureType === 'wood_generator';
      const fuelLevel = Math.max(
        0,
        Math.min(1, typeof st.fuelLevel === 'number' && Number.isFinite(st.fuelLevel) ? st.fuelLevel : 0.5)
      );
      const fuelPct = Math.round(fuelLevel * 100);
      const fuelResource: 'wood' | 'chemfuel' = isWood ? 'wood' : 'chemfuel';
      const fuelResourceLabel: 'Wood' | 'Chemfuel' = isWood ? 'Wood' : 'Chemfuel';
      const maxCost = isWood ? 22 : 5;
      const minCost = isWood ? 4 : 1;
      const missing = Math.max(0, 1 - fuelLevel);
      const fullNeeded = fuelLevel >= 0.98 ? 0 : Math.min(maxCost, Math.max(minCost, Math.ceil(missing * maxCost)));
      const availableStock = Math.max(
        0,
        Math.floor((isWood ? state.resources?.wood : state.resources?.chemfuel) ?? 0)
      );
      const estimatedCost =
        fuelLevel >= 0.98
          ? 0
          : availableStock >= minCost
            ? Math.min(fullNeeded, availableStock)
            : fullNeeded;
      const refuelDisabledReason = campaignLocked
        ? 'Campaign ended'
        : markedForDeconstruct
          ? 'Marked for deconstruction'
          : burning
            ? 'Extinguish fire first'
            : fuelLevel >= 0.98
              ? 'Fuel tank is full (>= 98%)'
              : availableStock < minCost
                ? isWood
                  ? 'Need at least 4 Wood'
                  : 'Need at least 1 Chemfuel'
                : null;

      maxWatts = 1000;
      liveWatts = operational && !solarFlare && fuelLevel > 0 ? 1000 : 0;
      wattageLabel = formatSignedWatts(liveWatts);
      operational = operational && !solarFlare && fuelLevel > 0;
      statusBadge = brokenDown
        ? 'Broken Down'
        : markedForDeconstruct
          ? 'Deconstructing'
          : burning
            ? 'Offline'
            : solarFlare
              ? 'Solar Flare'
              : fuelLevel <= 0
                ? 'Out of Fuel'
                : 'Generating';

      fuel = {
        fuelLevel,
        fuelPct,
        fuelResource,
        fuelResourceLabel,
        availableStock,
        minCost,
        estimatedCost,
        burnRateLabel: isWood ? '22 Wood/day · +1,000W' : '4.5 Chemfuel/day · +1,000W',
        canRefuel: refuelDisabledReason === null,
        refuelLabel: 'Refuel Generator',
        refuelDisabledReason,
      };
    } else if (structureType === 'wind_turbine') {
      const out = getWindTurbineOutput(state, tx, ty);
      maxWatts = 2300;
      liveWatts = brokenDown || markedForDeconstruct || burning || hp <= 0 || solarFlare ? 0 : out.watts;
      wattageLabel = formatSignedWatts(liveWatts);
      operational = operational && !solarFlare && liveWatts > 0;
      statusBadge = brokenDown
        ? 'Broken Down'
        : markedForDeconstruct
          ? 'Deconstructing'
          : burning
            ? 'Offline'
            : solarFlare
              ? 'Solar Flare'
              : liveWatts > 0
                ? 'Generating'
                : 'Offline';
      wind = {
        watts: liveWatts,
        clearancePct: out.clearancePct,
        obstructions: out.obstructions,
        clearanceLabel: `Clearance: ${out.clearancePct}%`,
        obstructionWarning:
          out.obstructions > 0 ? 'Clear trees/walls in front/back for 2,300W peak' : null,
      };
    } else if (structureType === 'watermill_generator') {
      const out = getWatermillOutput(state, tx, ty);
      maxWatts = 1100;
      liveWatts = brokenDown || markedForDeconstruct || burning || hp <= 0 || solarFlare ? 0 : out.watts;
      wattageLabel = formatSignedWatts(liveWatts);
      operational = operational && !solarFlare && liveWatts > 0;
      statusBadge = brokenDown
        ? 'Broken Down'
        : markedForDeconstruct
          ? 'Deconstructing'
          : burning
            ? 'Offline'
            : solarFlare
              ? 'Solar Flare'
              : liveWatts > 0
                ? 'Generating'
                : 'Offline';
      const efficiencyPct = Math.round(Math.max(0.33, 1 - out.overlapCount * 0.33) * 100);
      watermill = {
        watts: liveWatts,
        overlapCount: out.overlapCount,
        efficiencyPct,
        overlapWarning:
          out.overlapCount > 0
            ? `River overlap penalty (-${Math.min(67, out.overlapCount * 33)}% from ${out.overlapCount} nearby ${out.overlapCount === 1 ? 'watermill' : 'watermills'}). Space >3 tiles apart.`
            : null,
      };
    } else if (structureType === 'geothermal_generator') {
      maxWatts = 3600;
      liveWatts = operational && !solarFlare ? 3600 : 0;
      wattageLabel = formatSignedWatts(liveWatts);
      operational = operational && !solarFlare;
      statusBadge = brokenDown
        ? 'Broken Down'
        : markedForDeconstruct
          ? 'Deconstructing'
          : burning
            ? 'Offline'
            : solarFlare
              ? 'Solar Flare'
              : 'Generating';
      specialtyBadge = '3,600W Steady (Day & Night)';
    } else if (structureType === 'vanometric_cell') {
      maxWatts = 1000;
      liveWatts = operational && !solarFlare ? 1000 : 0;
      wattageLabel = formatSignedWatts(liveWatts);
      operational = operational && !solarFlare;
      statusBadge = markedForDeconstruct
        ? 'Deconstructing'
        : burning
          ? 'Offline'
          : solarFlare
            ? 'Solar Flare'
            : 'Generating';
      specialtyBadge = '1,000W Archotech Relic · Never Breaks';
    } else if (structureType === 'zero_point_gen') {
      maxWatts = 5000;
      liveWatts = operational && !solarFlare ? 5000 : 0;
      wattageLabel = formatSignedWatts(liveWatts);
      operational = operational && !solarFlare;
      statusBadge = brokenDown
        ? 'Broken Down'
        : markedForDeconstruct
          ? 'Deconstructing'
          : burning
            ? 'Offline'
            : solarFlare
              ? 'Solar Flare'
              : 'Generating';
      specialtyBadge = '+5,000W Clean Alien Power · 0 Fuel Required';
    } else if (structureType === 'power_switch') {
      const switchOff = st.switchOff === true;
      const loadShedActive = isColonyLoadShedActive(state);
      const toggleDisabledReason = campaignLocked
        ? 'Campaign ended'
        : markedForDeconstruct
          ? 'Marked for deconstruction'
          : burning
            ? 'Extinguish fire first'
            : null;
      maxWatts = 0;
      liveWatts = 0;
      wattageLabel = '0W Breaker';
      operational = hp > 0 && !markedForDeconstruct && !burning;
      statusBadge = markedForDeconstruct
        ? 'Deconstructing'
        : burning
          ? 'Offline'
          : switchOff
            ? 'Load Shed ON'
            : 'Load Shed OFF';
      powerSwitch = {
        switchOff,
        loadShedActive,
        canToggle: toggleDisabledReason === null,
        toggleLabel: switchOff
          ? 'Flip Switch: Load Shedding OFF'
          : 'Flip Switch: Load Shedding ON',
        toggleDisabledReason,
        explanation:
          'Sheds Sun Lamps, Electric Smelters, Deep Drills, Fabrication Benches, and Biofuel Refineries to protect defenses, kitchen stoves, heaters, coolers, and medical beds.',
      };
    } else if (structureType === 'solar_panel') {
      const hour = typeof state.hour === 'number' && Number.isFinite(state.hour) ? state.hour : 12;
      const isDay = hour >= 6 && hour <= 19;
      const relicMods = getRelicEffectModifiers(state);
      maxWatts = Math.round(420 * relicMods.solarMult);
      liveWatts = operational && !solarFlare && isDay ? maxWatts : 0;
      wattageLabel = formatSignedWatts(liveWatts);
      operational = operational && !solarFlare && isDay;
      statusBadge = markedForDeconstruct
        ? 'Deconstructing'
        : burning
          ? 'Offline'
          : solarFlare
            ? 'Solar Flare'
            : isDay
              ? 'Generating'
              : 'Night Standby';
      specialtyBadge = solarFlare
        ? 'Offline during Solar Flare'
        : isDay
          ? 'Daylight Solar Array (06:00–19:00)'
          : 'Night Standby · Resumes 06:00';
    } else if (structureType === 'battery') {
      const canQueryPower = Array.isArray(state.pawns);
      let storedWh = 0;
      let maxWh = 600;
      let gridNetW = 0;
      if (canQueryPower) {
        const bd = getColonyPowerBreakdown(state);
        storedWh = bd.storedWh;
        maxWh = Math.max(600, bd.maxWh);
        gridNetW = bd.netW;
      } else {
        let battCount = 0;
        for (const row of state.tiles) {
          if (!Array.isArray(row)) continue;
          for (const t of row) {
            if (t?.structure?.type === 'battery' && (t.structure.hp ?? 1) > 0) battCount += 1;
          }
        }
        maxWh = Math.max(600, battCount * 600);
        storedWh = Math.max(0, Math.min(maxWh, Math.round(state.batteryCharge ?? 0)));
      }
      const chargePct = maxWh > 0 ? Math.min(100, Math.round((storedWh / maxWh) * 100)) : 0;
      maxWatts = 320;
      liveWatts = operational && !solarFlare && storedWh > 2 ? 320 : 0;
      wattageLabel = liveWatts > 0 ? '+320W Reserve' : '0W Reserve';
      operational = operational && !solarFlare && (storedWh > 2 || gridNetW > 0);
      statusBadge = markedForDeconstruct
        ? 'Deconstructing'
        : burning
          ? 'Offline'
          : solarFlare
            ? 'Solar Flare'
            : maxWh > 0 && storedWh >= maxWh
              ? 'Full Charge'
              : gridNetW > 0
                ? 'Charging'
                : storedWh > 2
                  ? 'Reserve Ready'
                  : 'Depleted';
      battery = {
        storedWh,
        maxWh,
        chargePct,
        supplyWatts: liveWatts,
        gridNetW,
      };
    }

    return {
      kind: 'power',
      tx,
      ty,
      structureType,
      title,
      description,
      hp,
      maxHp,
      isDamaged,
      liveWatts,
      maxWatts,
      wattageLabel,
      statusBadge,
      brokenDown,
      breakable,
      solarFlare,
      operational,
      componentsAvailable,
      canRepair,
      repairLabel,
      repairDisabledReason,
      specialtyBadge,
      fuel,
      wind,
      watermill,
      powerSwitch,
      battery,
      markedForDeconstruct,
      canDeconstruct: isManual && !markedForDeconstruct,
    };
  }

  // 3. Wave 26/27/28 Production & Link Machines OR ANY broken electric machine
  if (st && stType && (MACHINE_CONTEXT_STRUCTURES.has(stType) || st.brokenDown === true)) {
    const structureType = stType as StructureType;
    const structDef = STRUCTURES[structureType];
    const title = structDef?.name ?? 'Colony Machine';
    const description = structDef?.description ?? '';
    const hp = Math.max(0, Math.ceil(st.hp ?? 0));
    const maxHp = Math.max(1, Math.round(st.maxHp ?? structDef?.maxHp ?? 120));
    const isDamaged = hp < maxHp;
    const electric = isElectricMachineStructure(structureType);
    const powerDrawW = Math.max(0, Math.round(structDef?.powerDraw ?? 0));
    const powerTag =
      structureType === 'sun_lamp'
        ? 'Electric (350W Daytime)'
        : structureType === 'drug_lab' ||
            structureType === 'art_bench' ||
            structureType === 'bio_alloy_wall' ||
            structureType === 'school_desk'
          ? '0W Non-Electric'
          : electric
            ? `Electric (${powerDrawW}W)`
            : 'Non-Electric (0W)';
    const brokenDown = st.brokenDown === true;
    const markedForDeconstruct = tile.designation === 'deconstruct';
    const burning = (tile.fire ?? 0) > 0;
    const campaignLocked = Boolean(state.gameOver || state.victory);
    const solarFlare = state.weather?.type === 'solar_flare';

    const canQueryEngine = Boolean(state.weather && state.shipLaunch);
    const gridPowered = canQueryEngine ? getColonyPower(state).powered : false;
    const sunLampDaytimeActive =
      structureType === 'sun_lamp'
        ? isSunLampActiveHour({ hour: typeof state.hour === 'number' ? state.hour : 12 })
        : null;
    const operational =
      structureType === 'sun_lamp'
        ? hp > 0 &&
          !brokenDown &&
          !markedForDeconstruct &&
          !burning &&
          Boolean(sunLampDaytimeActive) &&
          gridPowered &&
          !solarFlare
        : hp > 0 && !brokenDown && !markedForDeconstruct && !burning && (!electric || gridPowered);

    const statusBadge: MachineTileContextViewModel['statusBadge'] = brokenDown
      ? 'Broken Down'
      : markedForDeconstruct
        ? 'Deconstructing'
        : structureType === 'sun_lamp'
          ? !sunLampDaytimeActive
            ? 'Night Standby'
            : gridPowered && !solarFlare
              ? 'Daytime Active'
              : 'Unpowered'
          : electric
            ? gridPowered
              ? 'Powered'
              : 'Unpowered'
            : 'Operational';

    const componentsAvailable = Math.max(0, Math.floor(state.resources?.component ?? 0));
    const repairLabel = 'Repair Machine (1 Component)';
    const canRepair = brokenDown && !campaignLocked && componentsAvailable >= 1;
    const repairDisabledReason = !brokenDown
      ? null
      : campaignLocked
        ? 'Campaign ended'
        : componentsAvailable < 1
          ? 'Need 1 Component'
          : null;

    // Live workshop link bonus via getWorkshopLinkBonus (strictly read-only)
    const rawBonus = canQueryEngine
      ? getWorkshopLinkBonus(state, tx, ty)
      : {
          toolCabinetCount: 0,
          workSpeedMultiplier: 1.0,
          multiAnalyzerLinked: false,
          researchSpeedMultiplier: 1.0,
        };
    const toolCabinetCount = rawBonus.toolCabinetCount;
    const workSpeedMultiplier = rawBonus.workSpeedMultiplier;
    const workSpeedBonusPct = Math.max(0, Math.round((workSpeedMultiplier - 1) * 100));

    let multiAnalyzerLinked = rawBonus.multiAnalyzerLinked;
    let researchSpeedMultiplier = rawBonus.researchSpeedMultiplier;

    if (structureType === 'multi_analyzer' && operational && !solarFlare && canQueryEngine) {
      // Check if an operational Research Desk or Xeno-Decoding Lab within link radius benefits from this Multi-Analyzer
      outer: for (let ry = Math.max(0, ty - WORKSHOP_LINK_RADIUS); ry <= Math.min(state.height - 1, ty + WORKSHOP_LINK_RADIUS); ry++) {
        const row = state.tiles[ry];
        if (!row) continue;
        for (let rx = Math.max(0, tx - WORKSHOP_LINK_RADIUS); rx <= Math.min(state.width - 1, tx + WORKSHOP_LINK_RADIUS); rx++) {
          if (rx === tx && ry === ty) continue;
          if (Math.hypot(rx - tx, ry - ty) > WORKSHOP_LINK_RADIUS + 1e-6) continue;
          const rt = row[rx];
          if (
            (rt?.structure?.type === 'research_bench' || rt?.structure?.type === 'xeno_lab') &&
            rt.structure.hp > 0 &&
            !rt.fire &&
            rt.designation !== 'deconstruct' &&
            getWorkshopLinkBonus(state, rx, ry).multiAnalyzerLinked
          ) {
            multiAnalyzerLinked = true;
            researchSpeedMultiplier = 1.2;
            break outer;
          }
        }
      }
    }

    let linkBonusLabel: string | null = null;
    if (structureType === 'xeno_lab') {
      if (multiAnalyzerLinked && toolCabinetCount > 0) {
        linkBonusLabel = `Multi-Analyzer Linked (+20% Research) · Tool Cabinets: ${toolCabinetCount}/2 (+${workSpeedBonusPct}% Work)`;
      } else if (multiAnalyzerLinked) {
        linkBonusLabel = 'Multi-Analyzer Linked (+20% Research)';
      } else {
        linkBonusLabel = `Tool Cabinets: ${toolCabinetCount}/2 (+${workSpeedBonusPct}% Work)`;
      }
    } else if (multiAnalyzerLinked) {
      linkBonusLabel = 'Multi-Analyzer Linked (+20% Research)';
    } else if (structureType === 'multi_analyzer') {
      linkBonusLabel = brokenDown
        ? 'Research Link Offline (Broken Down)'
        : !gridPowered
          ? 'Research Link Offline (Unpowered)'
          : 'Place within 5 tiles of Research Desk or Xeno-Decoding Lab (+20% Research)';
    } else if (structureType === 'tool_cabinet') {
      let linkedWorkshops = 0;
      if (operational) {
        for (let wy = Math.max(0, ty - WORKSHOP_LINK_RADIUS); wy <= Math.min(state.height - 1, ty + WORKSHOP_LINK_RADIUS); wy++) {
          const row = state.tiles[wy];
          if (!row) continue;
          for (let wx = Math.max(0, tx - WORKSHOP_LINK_RADIUS); wx <= Math.min(state.width - 1, tx + WORKSHOP_LINK_RADIUS); wx++) {
            if (wx === tx && wy === ty) continue;
            if (Math.hypot(wx - tx, wy - ty) > WORKSHOP_LINK_RADIUS + 1e-6) continue;
            const wt = row[wx];
            if (
              wt?.structure &&
              wt.structure.hp > 0 &&
              !wt.structure.brokenDown &&
              !wt.fire &&
              wt.designation !== 'deconstruct' &&
              WORKSHOP_LINK_RECEIVERS.has(wt.structure.type)
            ) {
              linkedWorkshops += 1;
            }
          }
        }
      }
      linkBonusLabel =
        linkedWorkshops > 0
          ? `Tool Cabinets: ${Math.min(2, toolCabinetCount + 1)}/2 (+${Math.min(24, (toolCabinetCount + 1) * 12)}% Work · ${linkedWorkshops} ${linkedWorkshops === 1 ? 'Workshop' : 'Workshops'})`
          : `Tool Cabinets: ${toolCabinetCount}/2 (+${workSpeedBonusPct}% Work)`;
    } else if (
      structureType === 'sun_lamp' ||
      structureType === 'deep_drill' ||
      structureType === 'bio_alloy_wall' ||
      structureType === 'dream_dome' ||
      structureType === 'grav_pad' ||
      structureType === 'phase_gate' ||
      structureType === 'school_desk'
    ) {
      linkBonusLabel = null;
    } else {
      linkBonusLabel = `Tool Cabinets: ${toolCabinetCount}/2 (+${workSpeedBonusPct}% Work)`;
    }

    const hydroponicsYieldPerDay =
      structureType === 'hydroponics_basin'
        ? canQueryEngine
          ? getHydroponicsYieldPerDay(state)
          : 0
        : null;

    let sunLampBoostActive = false;
    let sunLampBoostLabel: string | null = null;
    if (structureType === 'hydroponics_basin') {
      sunLampBoostActive = Boolean(
        operational && !solarFlare && canQueryEngine && hasSunLampNear(state, tx, ty)
      );
      sunLampBoostLabel = sunLampBoostActive ? 'Sun Lamp +35% Growth Boost' : null;
    } else if (structureType === 'sun_lamp') {
      sunLampBoostActive = Boolean(operational);
      sunLampBoostLabel = brokenDown
        ? 'Grow Lamp Offline (Broken Down)'
        : !sunLampDaytimeActive
          ? 'Daytime Sleep (0W Night · resumes 06:00)'
          : solarFlare
            ? 'Offline during Solar Flare'
            : !gridPowered
              ? 'Requires grid power (350W Daytime)'
              : 'Active 06:00-20:00 (+35% Hydroponics within 4 tiles)';
    }

    const deepDrillYieldPerDay =
      structureType === 'deep_drill'
        ? canQueryEngine
          ? getDeepDrillYieldPerDay(state)
          : { steelPerDay: 0, stonePerDay: 0, activeCount: 0 }
        : null;

    const sculpturesCount =
      structureType === 'art_bench'
        ? Array.isArray(state.sculptures)
          ? state.sculptures.length
          : 0
        : null;
    const sculptureBeautyBonus =
      structureType === 'art_bench' ? getColonySculptureBeautyBonus(state) : null;

    // Machine-specific 1-tap paid action when not broken down
    let machineAction: MachineActionView | null = null;
    if (!brokenDown) {
      const rawFood = Math.max(0, Math.floor(state.resources?.raw_food ?? 0));
      const wood = Math.max(0, Math.floor(state.resources?.wood ?? 0));
      const steel = Math.max(0, Math.floor(state.resources?.steel ?? 0));
      const stone = Math.max(0, Math.floor(state.resources?.stone ?? 0));
      const silver = Math.max(0, Math.floor(state.resources?.silver ?? 0));
      const nowSec = typeof state.gameTime === 'number' && Number.isFinite(state.gameTime) ? state.gameTime : 0;
      const baseBlockReason = campaignLocked
        ? 'Campaign ended'
        : markedForDeconstruct
          ? 'Marked for deconstruction'
          : burning
            ? 'Extinguish fire first'
            : electric && solarFlare
              ? 'Offline during Solar Flare'
              : electric && !gridPowered
                ? `Requires grid power (${powerDrawW}W)`
                : null;

      if (structureType === 'nutrient_paste') {
        const disabledReason = baseBlockReason ?? (rawFood < 4 ? 'Need 4 Raw Food' : null);
        machineAction = {
          kind: 'dispense_paste',
          label: 'Dispense 4 Paste Meals',
          costLabel: '4 Raw Food',
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'brewery') {
        let brewCooldownReason: string | null = null;
        if (
          state.lastAleBrewAt !== undefined &&
          Number.isFinite(state.lastAleBrewAt) &&
          typeof state.gameTime === 'number' &&
          state.gameTime >= state.lastAleBrewAt &&
          state.gameTime - state.lastAleBrewAt < ALE_BREW_COOLDOWN_SEC
        ) {
          const remHours = Math.max(
            1,
            Math.ceil(((ALE_BREW_COOLDOWN_SEC - (state.gameTime - state.lastAleBrewAt)) / SECONDS_PER_DAY) * 24)
          );
          brewCooldownReason = `Fermenting (${remHours}h cooldown)`;
        }
        const materialReason =
          rawFood < 4 && wood < 2
            ? 'Need 4 Raw Food & 2 Wood'
            : rawFood < 4
              ? 'Need 4 Raw Food'
              : wood < 2
                ? 'Need 2 Wood'
                : null;
        const disabledReason = baseBlockReason ?? brewCooldownReason ?? materialReason;
        machineAction = {
          kind: 'brew_ale',
          label: 'Brew Frontier Ale',
          costLabel: '4 Raw Food + 2 Wood',
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'biofuel_refinery') {
        const feedstock: 'wood' | 'raw_food' | undefined =
          wood >= 12 ? 'wood' : rawFood >= 10 ? 'raw_food' : undefined;
        const costLabel =
          feedstock === 'wood'
            ? '12 Wood'
            : feedstock === 'raw_food'
              ? '10 Raw Food'
              : '12 Wood or 10 Raw Food';
        const disabledReason =
          baseBlockReason ?? (!feedstock ? 'Need 12 Wood or 10 Raw Food' : null);
        machineAction = {
          kind: 'refine_chemfuel',
          label: 'Refine 8 Chemfuel',
          costLabel,
          feedstock,
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'fabrication_bench') {
        const disabledReason = baseBlockReason ?? (steel < 10 ? 'Need 10 Steel' : null);
        machineAction = {
          kind: 'fabricate_component',
          label: 'Fabricate 1 Component',
          costLabel: '10 Steel',
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'electric_smelter') {
        const cdRem =
          state.smelterCooldownUntil !== undefined &&
          Number.isFinite(state.smelterCooldownUntil) &&
          nowSec < state.smelterCooldownUntil
            ? Math.max(1, Math.ceil(state.smelterCooldownUntil - nowSec))
            : 0;
        const cooldownReason = cdRem > 0 ? `Cooling down (${cdRem}s)` : null;
        const materialReason =
          stone < 14 && wood < 4
            ? 'Need 14 Stone & 4 Wood'
            : stone < 14
              ? 'Need 14 Stone'
              : wood < 4
                ? 'Need 4 Wood'
                : null;
        const disabledReason = baseBlockReason ?? cooldownReason ?? materialReason;
        machineAction = {
          kind: 'smelt_slag',
          label: 'Smelt Slag (+8 Steel)',
          costLabel: '14 Stone, 4 Wood',
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'deep_drill') {
        const cdRem =
          state.deepDrillManualCooldownUntil !== undefined &&
          Number.isFinite(state.deepDrillManualCooldownUntil) &&
          nowSec < state.deepDrillManualCooldownUntil
            ? Math.max(1, Math.ceil(state.deepDrillManualCooldownUntil - nowSec))
            : 0;
        const cooldownReason = cdRem > 0 ? `Core bit cooling (${cdRem}s)` : null;
        const disabledReason = baseBlockReason ?? cooldownReason;
        machineAction = {
          kind: 'extract_deep_vein',
          label: 'Extract Deep Vein (+4 Steel, +3 Stone)',
          costLabel: 'Powered Deep Core (45s cooldown)',
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'drug_lab') {
        const cdRem =
          state.drugLabCooldownUntil !== undefined &&
          Number.isFinite(state.drugLabCooldownUntil) &&
          nowSec < state.drugLabCooldownUntil
            ? Math.max(1, Math.ceil(state.drugLabCooldownUntil - nowSec))
            : 0;
        const cooldownReason = cdRem > 0 ? `Synthesizing (${cdRem}s)` : null;
        const missing: string[] = [];
        if (rawFood < 12) missing.push('12 Raw Food');
        if (wood < 12) missing.push('12 Wood');
        if (silver < 10) missing.push('10 Silver');
        const materialReason = missing.length > 0 ? `Need ${missing.join(', ')}` : null;
        const disabledReason = baseBlockReason ?? cooldownReason ?? materialReason;
        machineAction = {
          kind: 'synthesize_medicine',
          label: 'Synthesize Medicine (+2 Med)',
          costLabel: '12 Raw Food, 12 Wood, 10 Silver',
          canRun: disabledReason === null,
          disabledReason,
        };
      } else if (structureType === 'art_bench') {
        const cdRem =
          state.artBenchCooldownUntil !== undefined &&
          Number.isFinite(state.artBenchCooldownUntil) &&
          nowSec < state.artBenchCooldownUntil
            ? Math.max(1, Math.ceil(state.artBenchCooldownUntil - nowSec))
            : 0;
        const cooldownReason = cdRem > 0 ? `Carving (${cdRem}s)` : null;
        const galleryFullReason =
          (sculpturesCount ?? 0) >= 12 ? 'Gallery full (12/12 sculptures)' : null;
        const materialReason =
          stone < 24 && wood < 16
            ? 'Need 24 Stone & 16 Wood'
            : stone < 24
              ? 'Need 24 Stone'
              : wood < 16
                ? 'Need 16 Wood'
                : null;
        const disabledReason = baseBlockReason ?? cooldownReason ?? galleryFullReason ?? materialReason;
        machineAction = {
          kind: 'sculpt_art',
          label: 'Sculpt Frontier Art',
          costLabel: '24 Stone, 16 Wood',
          canRun: disabledReason === null,
          disabledReason,
        };
      }
    }

    return {
      kind: 'machine',
      tx,
      ty,
      structureType,
      title,
      description,
      hp,
      maxHp,
      isDamaged,
      electric,
      powerDrawW,
      powerTag,
      brokenDown,
      gridPowered,
      solarFlare,
      operational,
      statusBadge,
      componentsAvailable,
      canRepair,
      repairLabel,
      repairDisabledReason,
      toolCabinetCount,
      workSpeedMultiplier,
      workSpeedBonusPct,
      multiAnalyzerLinked,
      researchSpeedMultiplier,
      linkBonusLabel,
      hydroponicsYieldPerDay,
      sunLampDaytimeActive,
      sunLampBoostActive,
      sunLampBoostLabel,
      deepDrillYieldPerDay,
      sculpturesCount,
      sculptureBeautyBonus,
      machineAction,
      markedForDeconstruct,
      canDeconstruct: isManual && !markedForDeconstruct,
    };
  }

  // 4. Wave 32 Layered Defense, Wall Tier-Up, Hospital/Med Bed & Riverbank Frontier Tiles
  const isLegacyPlainBed = stType === 'bed';
  const isDay1PlainWoodWall = stType === 'wood_wall' && Math.floor(state.day ?? 1) < 2;
  const frontier =
    !isLegacyPlainBed && !isDay1PlainWoodWall
      ? buildWave32TileFrontierSummary(state, tx, ty)
      : null;
  if (frontier && frontier.hasFrontierContext) {
    const structDef = stType && stType in STRUCTURES ? STRUCTURES[stType as StructureType] : null;
    const isReinforcedWall = isReinforcedSteelCitadelWall(st);
    const title = isReinforcedWall
      ? REINFORCED_CITADEL_TITLE
      : structDef?.name ??
        (frontier.medicalBedRest?.bedLabel ??
          (frontier.layeredDefense?.roleLabel ??
            (frontier.riverbankFrontier ? 'Riverbank Frontier Shore' : 'Frontier Tile')));
    const description = isReinforcedWall
      ? 'Tier 3 reinforced citadel wall shielding colonists and turrets against heavy raids and chain blasts.'
      : structDef?.description ??
        (frontier.medicalBedRest
          ? 'Clinical recovery bed supporting mandatory multi-day bed rest and doctor tending.'
          : frontier.riverbankFrontier
            ? 'Navigable riverbank frontage suited for a Fishing Pier (+40% catch) and zero-fuel River Skiff launches.'
            : 'Fortified frontier tile.');
    const hp = st ? Math.max(0, Math.ceil(st.hp ?? 0)) : null;
    const maxHp = st ? Math.max(1, Math.round(st.maxHp ?? structDef?.maxHp ?? 140)) : null;
    const isDamaged = hp !== null && maxHp !== null && hp < maxHp;
    const markedForDeconstruct = Boolean(st && tile.designation === 'deconstruct');
    const statusBadge = markedForDeconstruct
      ? 'Deconstructing'
      : frontier.wallTierUp
        ? `Tier ${frontier.wallTierUp.currentTier} · ${frontier.wallTierUp.currentTierName}`
        : frontier.layeredDefense
          ? frontier.layeredDefense.blastSpacingBadge
          : frontier.medicalBedRest
            ? frontier.medicalBedRest.hasVitalsMonitorLink
              ? 'Vitals Linked'
              : 'Bed Rest Ready'
            : 'Riverbank Ready';

    return {
      kind: 'frontier',
      tx,
      ty,
      structureType: structDef ? (stType as StructureType) : null,
      title,
      description,
      statusBadge,
      hp,
      maxHp,
      isDamaged,
      markedForDeconstruct,
      canDeconstruct: Boolean(st && isManual && !markedForDeconstruct),
      frontier,
    };
  }

  // 5. Wave 36 RimWorld Structures, Room Comfort, Cold-Chain Freezer & Recreation
  // Preserve Suites 211, 224 & 266 regression guards: plain bed, Day-1 wood_wall,
  // non-interactive table, and healthy stove MUST still return null.
  const isLegacyPlainNonInteractive =
    stType === 'bed' ||
    stType === 'table' ||
    stType === 'stove' ||
    (stType === 'wood_wall' && Math.floor(state.day ?? 1) < 2);
  if (!isLegacyPlainNonInteractive) {
    const wave36 = buildWave36StructuresTempViewModel(state, tx, ty);
    if (wave36 && wave36.inspectedPlacement) {
      const placed = wave36.inspectedPlacement;
      const markedForDeconstruct = Boolean(st && tile.designation === 'deconstruct');
      const statusBadge = markedForDeconstruct
        ? 'Deconstructing'
        : wave36.autodoor
          ? wave36.autodoor.statusBadge
          : wave36.passiveCooler
            ? wave36.passiveCooler.statusBadge
            : wave36.recreation
              ? wave36.recreation.recreationKindLabel
              : wave36.coldChain && wave36.coldChain.status !== 'uncooled'
                ? wave36.coldChain.statusBadge
                : wave36.roomComfort && wave36.roomComfort.totalComfortPct > 0
                  ? `${wave36.roomComfort.totalComfortPct}% Comfort`
                  : placed.categoryLabel;
      return {
        kind: 'structures_temp',
        tx,
        ty,
        structureType:
          stType && stType in STRUCTURES ? (stType as StructureType) : null,
        title: placed.title,
        description: placed.description,
        statusBadge,
        hp: placed.hp,
        maxHp: placed.maxHp,
        isDamaged: placed.hp < placed.maxHp,
        markedForDeconstruct,
        canDeconstruct: Boolean(st && isManual && !markedForDeconstruct),
        structuresTemp: wave36,
      };
    }
  }

  return null;
}

// ============================================================================
// Wave 42 Track 4 — 1-Tap District Quarter & Siege Fortification Inspector
// ============================================================================

export type Wave42FortificationActionKind = 'sandbag' | 'wall_reinforce';

export type Wave42DefenseCoverageBadge =
  | 'Bastion Covered'
  | 'Turret Blind Spot'
  | 'Active Siege Threat';

export interface Wave42FortificationActionAvailability {
  kind: Wave42FortificationActionKind;
  label: string;
  costLabel: string;
  cost: { wood: number; steel: number };
  shortfall: { wood: number; steel: number };
  applicable: boolean;
  canExecute: boolean;
  disabledReason: string | null;
}

export interface Wave42TileDistrictFortViewModel {
  tx: number;
  ty: number;
  quarterId: DistrictQuarterId | null;
  quarterName: DistrictQuarterName | 'Frontier Outskirts';
  quarterTier: 0 | 1 | 2 | 3 | 4;
  quarterTierLabel: string;
  quarterScore: number;
  quarterSource: 'snapshot' | 'evaluated';
  defenseCoverageBadge: Wave42DefenseCoverageBadge;
  turretCoverageCount: number;
  weakestFlank: SiegeFlank;
  weakestFlankLabel: 'North' | 'South' | 'East' | 'West';
  unprotectedWallCount: number;
  overallVulnerabilityScore: number;
  activeSiegeActive: boolean;
  activeSiegeLabel: string | null;
  tacticalSummary: string;
  sandbagAction: Wave42FortificationActionAvailability;
  wallReinforceAction: Wave42FortificationActionAvailability;
}

export interface Wave42FortificationActionResult {
  ok: boolean;
  kind: Wave42FortificationActionKind;
  tx: number;
  ty: number;
  costPaid: { wood: number; steel: number };
  shortfall: { wood: number; steel: number };
  coverPct: number | null;
  hpAfter: number | null;
  maxHpAfter: number | null;
  armorTierLabel: string | null;
  chronicleEntry: string | null;
  message: string;
}

export const WAVE42_SANDBAG_COST = { wood: 10, steel: 5 } as const;
export const WAVE42_WALL_REINFORCE_COST = { wood: 0, steel: 15 } as const;

type Wave42StateWithLivingExpansion = GameState & {
  livingExpansion?: {
    cityQuarters?: unknown;
    strategicSiege?: unknown;
  };
  wave41StrategicSiege?: unknown;
};

interface Wave42QuarterRecord {
  id: DistrictQuarterId;
  name: DistrictQuarterName;
  score: number;
  tier: 1 | 2 | 3 | 4;
  tierLabel: string;
  structureCount: number;
  anchor: { x: number; y: number } | null;
}

const WAVE42_QUARTER_DISPLAY_NAMES: Record<DistrictQuarterId, DistrictQuarterName> = {
  residential_estate: 'Residential Estate Quarter',
  industrial_forge: 'Industrial Forge Quarter',
  biotech_research: 'Biotech & Research Quarter',
  fortified_bastion: 'Fortified Bastion Perimeter',
};

const WAVE42_RESIDENTIAL_STRUCTURES: ReadonlySet<string> = new Set([
  'bed',
  'double_bed',
  'royal_bed',
  'dresser',
  'end_table',
  'table',
  'tavern_bar',
  'hearth_cafe',
  'game_hall',
  'horseshoe_pin',
  'chess_table',
  'billiards_table',
  'lamp',
  'torch',
  'shelf',
  'campfire',
  'heater',
  'cooler',
  'passive_cooler',
  'vent',
  'dream_dome',
  'school_desk',
]);

const WAVE42_INDUSTRIAL_STRUCTURES: ReadonlySet<string> = new Set([
  'forge',
  'mill',
  'loom',
  'sewing_table',
  'stove',
  'stonecutter',
  'machining_table',
  'tool_cabinet',
  'butcher_table',
  'nutrient_paste',
  'brewery',
  'biofuel_refinery',
  'fabrication_bench',
  'electric_smelter',
  'deep_drill',
  'art_bench',
  'wood_generator',
  'chemfuel_generator',
  'wind_turbine',
  'watermill_generator',
  'geothermal_generator',
  'solar_panel',
  'battery',
  'power_switch',
  'vanometric_cell',
  'zero_point_gen',
  'xeno_forge',
  'synth_kitchen',
]);

const WAVE42_BIOTECH_STRUCTURES: ReadonlySet<string> = new Set([
  'research_bench',
  'multi_analyzer',
  'herb_bench',
  'drug_lab',
  'med_bed',
  'hospital_bed',
  'vitals_monitor',
  'hydroponics_basin',
  'sun_lamp',
  'comms_console',
  'orbital_beacon',
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
  'xeno_lab',
  'android_cradle',
  'grav_pad',
  'phase_gate',
]);

const WAVE42_BASTION_STRUCTURES: ReadonlySet<string> = new Set([
  'wood_wall',
  'stone_wall',
  'steel_wall',
  'plasteel_wall',
  'bio_alloy_wall',
  'door',
  'autodoor',
  'sandbag',
  'barricade',
  'turret',
  'mini_turret',
  'autocannon_turret',
  'uranium_slug_turret',
  'firefoam_turret',
  'rocketswarm_launcher',
  'mortar',
  'mortar_battery',
  'spike_trap',
  'ied_he',
  'ied_emp',
  'ied_firefoam',
  'ied_incendiary',
  'ied_smoke',
]);

const WAVE42_TURRET_RANGES: Record<string, number> = {
  turret: 10,
  mini_turret: 10,
  autocannon_turret: 15,
  uranium_slug_turret: 18,
  firefoam_turret: 8,
  rocketswarm_launcher: 14,
};

function formatWave42QuarterTier(tier: DistrictQuarterTier | number | undefined, score: number): {
  num: 1 | 2 | 3 | 4;
  label: string;
} {
  if (tier === 'metropolitan' || tier === 4 || score >= 85) {
    return { num: 4, label: 'Tier 4 · Metropolitan' };
  }
  if (tier === 'established' || tier === 3 || score >= 60) {
    return { num: 3, label: 'Tier 3 · Established' };
  }
  if (tier === 'developing' || tier === 2 || score >= 30) {
    return { num: 2, label: 'Tier 2 · Developing' };
  }
  return { num: 1, label: 'Tier 1 · Nascent' };
}

function formatWave42Flank(flank: SiegeFlank): 'North' | 'South' | 'East' | 'West' {
  switch (flank) {
    case 'N':
      return 'North';
    case 'S':
      return 'South';
    case 'E':
      return 'East';
    case 'W':
    default:
      return 'West';
  }
}

function formatWave42RaidPhase(phase: StrategicRaidPhase): string {
  switch (phase) {
    case 'approaching':
      return 'Approaching';
    case 'staging':
      return 'Staging Camp';
    case 'shelling':
      return 'Mortar Shelling';
    case 'sapping_wall':
      return 'Sapping Perimeter';
    case 'breaching_drop':
      return 'Drop-Pod Breach';
    case 'assaulting':
      return 'Active Assault';
    case 'counter_battered':
      return 'Counter-Battered';
    case 'repelled':
    default:
      return 'Repelled';
  }
}

function normalizeWave42QuarterId(raw: unknown): DistrictQuarterId | null {
  if (
    raw === 'residential_estate' ||
    raw === 'industrial_forge' ||
    raw === 'biotech_research' ||
    raw === 'fortified_bastion'
  ) {
    return raw;
  }
  return null;
}

function readWave42QuarterRecords(state: GameState): {
  records: Wave42QuarterRecord[];
  source: 'snapshot' | 'evaluated';
} {
  const aug = state as Wave42StateWithLivingExpansion;
  const rawSnap = aug.livingExpansion?.cityQuarters;
  let evaluated: ReturnType<typeof evaluateColonyDistrictQuarters> | null = null;
  try {
    evaluated = evaluateColonyDistrictQuarters(state);
  } catch {
    evaluated = null;
  }
  const evalById = new Map<DistrictQuarterId, NonNullable<typeof evaluated>['quarters'][number]>();
  if (evaluated) {
    for (const q of evaluated.quarters) {
      evalById.set(q.id, q);
    }
  }

  if (rawSnap && typeof rawSnap === 'object') {
    const obj = rawSnap as Record<string, unknown>;
    const list = Array.isArray(obj.quarters)
      ? obj.quarters
      : Array.isArray(obj.q)
        ? obj.q
        : null;
    if (list && list.length > 0) {
      const parsed: Wave42QuarterRecord[] = [];
      for (const item of list) {
        if (!item || typeof item !== 'object') continue;
        const rec = item as Record<string, unknown>;
        const id = normalizeWave42QuarterId(rec.id ?? rec.i);
        if (!id) continue;
        const fallback = evalById.get(id);
        const rawScore =
          typeof rec.score === 'number'
            ? rec.score
            : typeof rec.s === 'number'
              ? rec.s
              : fallback?.score ?? 0;
        const score = Math.max(0, Math.min(100, Math.round(rawScore)));
        const rawTier =
          (rec.tier as DistrictQuarterTier | number | undefined) ??
          (rec.t as DistrictQuarterTier | number | undefined) ??
          fallback?.tier;
        const tierInfo = formatWave42QuarterTier(rawTier, score);
        let anchor: { x: number; y: number } | null = fallback?.anchor ?? null;
        if (
          rec.anchor &&
          typeof rec.anchor === 'object' &&
          typeof (rec.anchor as Record<string, unknown>).x === 'number' &&
          typeof (rec.anchor as Record<string, unknown>).y === 'number'
        ) {
          anchor = {
            x: Math.round((rec.anchor as Record<string, unknown>).x as number),
            y: Math.round((rec.anchor as Record<string, unknown>).y as number),
          };
        } else if (typeof rec.x === 'number' && typeof rec.y === 'number') {
          anchor = { x: Math.round(rec.x), y: Math.round(rec.y) };
        }
        const structureCount =
          typeof rec.structureCount === 'number'
            ? rec.structureCount
            : typeof rec.c === 'number'
              ? rec.c
              : fallback?.structureCount ?? 0;
        parsed.push({
          id,
          name: WAVE42_QUARTER_DISPLAY_NAMES[id],
          score,
          tier: tierInfo.num,
          tierLabel: tierInfo.label,
          structureCount,
          anchor,
        });
      }
      if (parsed.length > 0) {
        return { records: parsed, source: 'snapshot' };
      }
    }
  }

  return {
    records: (evaluated?.quarters ?? []).map((q) => {
      const tierInfo = formatWave42QuarterTier(q.tier, q.score);
      return {
        id: q.id,
        name: q.name,
        score: q.score,
        tier: tierInfo.num,
        tierLabel: tierInfo.label,
        structureCount: q.structureCount,
        anchor: q.anchor,
      };
    }),
    source: 'evaluated',
  };
}

function readWave42PassiveSiegeState(state: GameState): StrategicSiegeState | null {
  const aug = state as Wave42StateWithLivingExpansion;
  const raw = aug.livingExpansion?.strategicSiege ?? aug.wave41StrategicSiege;
  if (!raw) return null;
  if (
    typeof raw === 'object' &&
    raw !== null &&
    'activeRaid' in (raw as Record<string, unknown>) &&
    'version' in (raw as Record<string, unknown>)
  ) {
    return raw as StrategicSiegeState;
  }
  return deserializeStrategicSiegeState(raw);
}

function buildWave42TacticalSnapshot(state: GameState): {
  snapshot: ColonyTacticalSnapshot;
  wallSet: Set<string>;
} {
  const walls: ColonyPerimeterWall[] = [];
  const turrets: ColonyTurretSensor[] = [];
  const interiorTargets: ColonyInteriorTarget[] = [];
  const wallSet = new Set<string>();
  let gridPowered = false;
  try {
    const power = getColonyPower(state);
    const solarFlare = state.weather?.type === 'solar_flare';
    gridPowered = !solarFlare && (power.powered || power.generated > 0);
  } catch {
    gridPowered = false;
  }

  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const st = row[x]?.structure;
      if (!st || (st.hp ?? 0) <= 0) continue;
      const stType = st.type as string;
      if (
        stType === 'wood_wall' ||
        stType === 'stone_wall' ||
        stType === 'steel_wall' ||
        stType === 'plasteel_wall' ||
        stType === 'bio_alloy_wall'
      ) {
        const material: WallMaterialKind =
          stType === 'plasteel_wall' || stType === 'bio_alloy_wall'
            ? 'plasteel'
            : stType === 'steel_wall' || isReinforcedSteelCitadelWall(st)
              ? 'steel'
              : stType === 'stone_wall'
                ? 'stone'
                : 'wood';
        walls.push({
          id: `w_${x}_${y}`,
          x,
          y,
          hp: Math.max(1, Math.round(st.hp)),
          maxHp: Math.max(1, Math.round(st.maxHp || st.hp)),
          material,
          isPerimeter: true,
        });
        wallSet.add(`${x},${y}`);
      } else if (stType in WAVE42_TURRET_RANGES) {
        turrets.push({
          id: `t_${x}_${y}`,
          x,
          y,
          range: WAVE42_TURRET_RANGES[stType],
          enabled: !st.brokenDown && !st.switchOff,
          powered: gridPowered,
        });
      } else if (stType === 'bed' || stType === 'double_bed' || stType === 'royal_bed') {
        interiorTargets.push({ id: `bed_${x}_${y}`, kind: 'bedroom', x, y, value: 80 });
      } else if (stType === 'shelf') {
        interiorTargets.push({ id: `dep_${x}_${y}`, kind: 'depot', x, y, value: 90 });
      } else if (stType === 'med_bed' || stType === 'hospital_bed') {
        interiorTargets.push({ id: `med_${x}_${y}`, kind: 'hospital', x, y, value: 95 });
      } else if (stType === 'battery') {
        interiorTargets.push({ id: `bat_${x}_${y}`, kind: 'battery', x, y, value: 75 });
      } else if (BREAKABLE_POWER_GENERATORS.has(stType) || stType === 'solar_panel') {
        interiorTargets.push({ id: `gen_${x}_${y}`, kind: 'generator', x, y, value: 85 });
      }
    }
  }

  const shieldBeltWearers: ColonyShieldBeltWearer[] = [];
  for (const pawn of state.pawns ?? []) {
    if (!pawn || pawn.dead || pawn.faction !== 'colony') continue;
    const belt = (
      pawn as unknown as {
        shieldBelt?: { energy?: number; maxEnergy?: number };
      }
    ).shieldBelt;
    if (belt && (belt.energy ?? 0) > 0 && (belt.maxEnergy ?? 0) > 0) {
      shieldBeltWearers.push({
        id: pawn.id,
        name: pawn.name,
        x: Math.round(pawn.x),
        y: Math.round(pawn.y),
        shieldHp: Math.round(belt.energy ?? 0),
        shieldMaxHp: Math.round(belt.maxEnergy ?? 0),
      });
    }
  }

  return {
    snapshot: {
      width: Math.max(16, Math.floor(state.width || 40)),
      height: Math.max(16, Math.floor(state.height || 30)),
      walls,
      turrets,
      interiorTargets,
      shieldBeltWearers,
    },
    wallSet,
  };
}

function classifyWave42StructureQuarter(stType: string | undefined): DistrictQuarterId | null {
  if (!stType) return null;
  if (WAVE42_BASTION_STRUCTURES.has(stType)) return 'fortified_bastion';
  if (WAVE42_BIOTECH_STRUCTURES.has(stType)) return 'biotech_research';
  if (WAVE42_INDUSTRIAL_STRUCTURES.has(stType)) return 'industrial_forge';
  if (WAVE42_RESIDENTIAL_STRUCTURES.has(stType)) return 'residential_estate';
  return null;
}

function formatWave42Shortfall(shortfall: { wood: number; steel: number }): string {
  const parts: string[] = [];
  if (shortfall.wood > 0) parts.push(`${shortfall.wood} Wood`);
  if (shortfall.steel > 0) parts.push(`${shortfall.steel} Steel`);
  return parts.join(', ');
}

function appendWave42Chronicle(
  state: GameState,
  title: string,
  detail: string,
  tx: number,
  ty: number
): string {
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
    id: `w42_fort_${day}_${tx}_${ty}_${state.eventHistory.length + 1}`,
    day,
    hour: hourVal,
    severity: 'good',
    title,
    detail,
    focusX: tx,
    focusY: ty,
  });
  if (state.eventHistory.length > 60) state.eventHistory.length = 60;
  return line;
}

/**
 * Pure zero-mutation view-model identifying the tile's named City Quarter
 * (or Frontier Outskirts), tactical siege defense coverage, and 1-tap paid
 * fortification readiness.
 */
export function buildWave42TileDistrictFortViewModel(
  state: GameState,
  x: number,
  y: number
): Wave42TileDistrictFortViewModel | null {
  if (!isValidGrid(state) || x < 0 || y < 0 || x >= state.width || y >= state.height) {
    return null;
  }
  const tile = state.tiles[y]?.[x];
  if (!tile) return null;

  // 1. Identify named City Quarter (or Frontier Outskirts)
  const { records, source } = readWave42QuarterRecords(state);
  const directQuarterId = classifyWave42StructureQuarter(tile.structure?.type as string | undefined);
  let matchedQuarter: Wave42QuarterRecord | null = null;
  if (directQuarterId) {
    matchedQuarter = records.find((q) => q.id === directQuarterId) ?? null;
  }
  if (!matchedQuarter) {
    let bestDist = Infinity;
    for (const q of records) {
      if (!q.anchor || q.structureCount <= 0) continue;
      const dist = Math.hypot(q.anchor.x - x, q.anchor.y - y);
      if (dist <= 7 && dist < bestDist) {
        bestDist = dist;
        matchedQuarter = q;
      }
    }
  }

  const quarterId: DistrictQuarterId | null = matchedQuarter ? matchedQuarter.id : null;
  const quarterName: DistrictQuarterName | 'Frontier Outskirts' = matchedQuarter
    ? matchedQuarter.name
    : 'Frontier Outskirts';
  const quarterTier: 0 | 1 | 2 | 3 | 4 = matchedQuarter ? matchedQuarter.tier : 0;
  const quarterTierLabel = matchedQuarter ? matchedQuarter.tierLabel : 'Unzoned';
  const quarterScore = matchedQuarter ? matchedQuarter.score : 0;

  // 2. Tactical Siege Defense coverage via analyzeColonyWeaknesses + passive strategicSiege
  const { snapshot, wallSet } = buildWave42TacticalSnapshot(state);
  const weakness = analyzeColonyWeaknesses(snapshot);
  const activeTurrets = snapshot.turrets.filter((t) => t.enabled && t.powered !== false);
  const wallTargetEntry = weakness.rankedSapperTargets.find((t) => t.x === x && t.y === y);
  const turretCoverageCount = wallTargetEntry
    ? wallTargetEntry.turretCoverageCount
    : countTurretCoverageAtTile(x, y, activeTurrets, wallSet);

  const siegeState = readWave42PassiveSiegeState(state);
  const activeRaid =
    siegeState?.activeRaid && siegeState.activeRaid.phase !== 'repelled'
      ? siegeState.activeRaid
      : null;

  const activeSiegeActive = Boolean(activeRaid);
  const activeSiegeLabel = activeRaid
    ? `${STRATEGIC_RAID_ARCHETYPE_CATALOG[activeRaid.archetype].label} · ${formatWave42Flank(activeRaid.flank)} Flank (${formatWave42RaidPhase(activeRaid.phase)})`
    : null;

  const defenseCoverageBadge: Wave42DefenseCoverageBadge = activeSiegeActive
    ? 'Active Siege Threat'
    : turretCoverageCount > 0
      ? 'Bastion Covered'
      : 'Turret Blind Spot';

  const weakestFlankLabel = formatWave42Flank(weakness.weakestFlank);
  let tacticalSummary: string;
  if (activeRaid && activeSiegeLabel) {
    tacticalSummary = `${activeSiegeLabel} · ${turretCoverageCount > 0 ? `${turretCoverageCount} active turret fire cone${turretCoverageCount === 1 ? '' : 's'} covering tile` : 'Tile sits outside active turret fire cones'}.`;
  } else if (turretCoverageCount > 0) {
    tacticalSummary = `Covered by ${turretCoverageCount} active turret fire cone${turretCoverageCount === 1 ? '' : 's'} · Weakest colony flank: ${weakestFlankLabel} (${weakness.unprotectedWallCount} unguarded wall${weakness.unprotectedWallCount === 1 ? '' : 's'}).`;
  } else {
    tacticalSummary = `No active turret fire cone covers this tile · Weakest colony flank: ${weakestFlankLabel} (${weakness.unprotectedWallCount} unguarded wall${weakness.unprotectedWallCount === 1 ? '' : 's'}).`;
  }

  // 3. Paid 1-tap fortification action readiness (zero freebies)
  const woodAvail = Math.max(0, Math.floor(state.resources?.wood ?? 0));
  const steelAvail = Math.max(0, Math.floor(state.resources?.steel ?? 0));
  const ended = Boolean(state.gameOver || state.victory);
  const onFire = (tile.fire ?? 0) > 0;
  const deconstructing = tile.designation === 'deconstruct';

  const sandbagShortfall = {
    wood: Math.max(0, WAVE42_SANDBAG_COST.wood - woodAvail),
    steel: Math.max(0, WAVE42_SANDBAG_COST.steel - steelAvail),
  };
  const emptyBuildable =
    !tile.structure &&
    !tile.blueprint &&
    tile.terrain !== 'water' &&
    tile.natural === 'none' &&
    !onFire;

  let sandbagDisabledReason: string | null = null;
  if (ended) sandbagDisabledReason = 'Campaign has ended';
  else if (onFire) sandbagDisabledReason = 'Extinguish fire first';
  else if (!emptyBuildable) sandbagDisabledReason = 'Requires open buildable ground';
  else if (sandbagShortfall.wood > 0 || sandbagShortfall.steel > 0) {
    sandbagDisabledReason = `Short ${formatWave42Shortfall(sandbagShortfall)}`;
  }

  const sandbagAction: Wave42FortificationActionAvailability = {
    kind: 'sandbag',
    label: 'Emplace Sandbag',
    costLabel: `${WAVE42_SANDBAG_COST.wood} Wood, ${WAVE42_SANDBAG_COST.steel} Steel`,
    cost: { ...WAVE42_SANDBAG_COST },
    shortfall: sandbagShortfall,
    applicable: emptyBuildable,
    canExecute: emptyBuildable && sandbagDisabledReason === null,
    disabledReason: sandbagDisabledReason,
  };

  const st = tile.structure;
  const reinforceableWall =
    Boolean(st && (st.type === 'wood_wall' || st.type === 'stone_wall')) &&
    !deconstructing &&
    !onFire;
  const reinforceShortfall = {
    wood: 0,
    steel: Math.max(0, WAVE42_WALL_REINFORCE_COST.steel - steelAvail),
  };

  let reinforceDisabledReason: string | null = null;
  if (ended) reinforceDisabledReason = 'Campaign has ended';
  else if (onFire) reinforceDisabledReason = 'Extinguish fire first';
  else if (deconstructing) reinforceDisabledReason = 'Cancel deconstruction first';
  else if (!reinforceableWall) reinforceDisabledReason = 'Requires Wood or Stone Wall';
  else if (reinforceShortfall.steel > 0) {
    reinforceDisabledReason = `Short ${formatWave42Shortfall(reinforceShortfall)}`;
  }

  const wallReinforceAction: Wave42FortificationActionAvailability = {
    kind: 'wall_reinforce',
    label: 'Reinforce Wall Armor',
    costLabel: `${WAVE42_WALL_REINFORCE_COST.steel} Steel`,
    cost: { ...WAVE42_WALL_REINFORCE_COST },
    shortfall: reinforceShortfall,
    applicable: reinforceableWall,
    canExecute: reinforceableWall && reinforceDisabledReason === null,
    disabledReason: reinforceDisabledReason,
  };

  return {
    tx: x,
    ty: y,
    quarterId,
    quarterName,
    quarterTier,
    quarterTierLabel,
    quarterScore,
    quarterSource: source,
    defenseCoverageBadge,
    turretCoverageCount,
    weakestFlank: weakness.weakestFlank,
    weakestFlankLabel,
    unprotectedWallCount: weakness.unprotectedWallCount,
    overallVulnerabilityScore: weakness.overallVulnerabilityScore,
    activeSiegeActive,
    activeSiegeLabel,
    tacticalSummary,
    sandbagAction,
    wallReinforceAction,
  };
}

/**
 * 1-tap paid zero-freebie tile fortification action:
 * - `'sandbag'`: 10 Wood + 5 Steel on empty buildable tile -> places sandbag (55% cover)
 * - `'wall_reinforce'`: 15 Steel on existing wood/stone wall -> upgrades/repairs wall HP + armor
 * Strictly zero mutation on shortfall or invalid target; logs to Chronicle on success.
 */
export function buildWave42TileFortificationAction(
  state: GameState,
  x: number,
  y: number,
  kind: Wave42FortificationActionKind
): Wave42FortificationActionResult {
  const zero = { wood: 0, steel: 0 };
  if (!isValidGrid(state) || x < 0 || y < 0 || x >= state.width || y >= state.height) {
    return {
      ok: false,
      kind,
      tx: x,
      ty: y,
      costPaid: zero,
      shortfall: zero,
      coverPct: null,
      hpAfter: null,
      maxHpAfter: null,
      armorTierLabel: null,
      chronicleEntry: null,
      message: 'Selected tile is out of bounds.',
    };
  }
  if (state.gameOver || state.victory) {
    return {
      ok: false,
      kind,
      tx: x,
      ty: y,
      costPaid: zero,
      shortfall: zero,
      coverPct: null,
      hpAfter: null,
      maxHpAfter: null,
      armorTierLabel: null,
      chronicleEntry: null,
      message: 'Campaign has ended.',
    };
  }

  const tile = state.tiles[y]?.[x];
  if (!tile) {
    return {
      ok: false,
      kind,
      tx: x,
      ty: y,
      costPaid: zero,
      shortfall: zero,
      coverPct: null,
      hpAfter: null,
      maxHpAfter: null,
      armorTierLabel: null,
      chronicleEntry: null,
      message: 'Tile not found.',
    };
  }
  if ((tile.fire ?? 0) > 0) {
    return {
      ok: false,
      kind,
      tx: x,
      ty: y,
      costPaid: zero,
      shortfall: zero,
      coverPct: null,
      hpAfter: null,
      maxHpAfter: null,
      armorTierLabel: null,
      chronicleEntry: null,
      message: 'Extinguish fire before fortifying this tile.',
    };
  }

  const woodAvail = Math.max(0, Math.floor(state.resources?.wood ?? 0));
  const steelAvail = Math.max(0, Math.floor(state.resources?.steel ?? 0));

  if (kind === 'sandbag') {
    const emptyBuildable =
      !tile.structure &&
      !tile.blueprint &&
      tile.terrain !== 'water' &&
      tile.natural === 'none';
    if (!emptyBuildable) {
      return {
        ok: false,
        kind,
        tx: x,
        ty: y,
        costPaid: zero,
        shortfall: zero,
        coverPct: null,
        hpAfter: null,
        maxHpAfter: null,
        armorTierLabel: null,
        chronicleEntry: null,
        message: 'Sandbags require an open buildable ground tile.',
      };
    }

    const shortfall = {
      wood: Math.max(0, WAVE42_SANDBAG_COST.wood - woodAvail),
      steel: Math.max(0, WAVE42_SANDBAG_COST.steel - steelAvail),
    };
    if (shortfall.wood > 0 || shortfall.steel > 0) {
      return {
        ok: false,
        kind,
        tx: x,
        ty: y,
        costPaid: zero,
        shortfall,
        coverPct: null,
        hpAfter: null,
        maxHpAfter: null,
        armorTierLabel: null,
        chronicleEntry: null,
        message: `Insufficient resources for Sandbag (short ${formatWave42Shortfall(shortfall)}).`,
      };
    }

    state.resources.wood = woodAvail - WAVE42_SANDBAG_COST.wood;
    state.resources.steel = steelAvail - WAVE42_SANDBAG_COST.steel;
    tile.structure = {
      type: 'sandbag',
      hp: SIEGE_SANDBAG_MAX_HP,
      maxHp: SIEGE_SANDBAG_MAX_HP,
    };
    state.gridVersion = (state.gridVersion ?? 0) + 1;
    const detail = `Sandbag Barricade (${SIEGE_SANDBAG_COVER_PCT}% cover) emplaced at (${x}, ${y}) for ${WAVE42_SANDBAG_COST.wood} Wood, ${WAVE42_SANDBAG_COST.steel} Steel.`;
    const chronicleEntry = appendWave42Chronicle(state, 'Bastion Fortification', detail, x, y);
    return {
      ok: true,
      kind,
      tx: x,
      ty: y,
      costPaid: { ...WAVE42_SANDBAG_COST },
      shortfall: zero,
      coverPct: SIEGE_SANDBAG_COVER_PCT,
      hpAfter: SIEGE_SANDBAG_MAX_HP,
      maxHpAfter: SIEGE_SANDBAG_MAX_HP,
      armorTierLabel: `${SIEGE_SANDBAG_COVER_PCT}% Cover Barricade`,
      chronicleEntry,
      message: `Emplaced Sandbag Barricade (${SIEGE_SANDBAG_COVER_PCT}% cover, -10 Wood, -5 Steel).`,
    };
  }

  // kind === 'wall_reinforce'
  if (tile.designation === 'deconstruct') {
    return {
      ok: false,
      kind,
      tx: x,
      ty: y,
      costPaid: zero,
      shortfall: zero,
      coverPct: null,
      hpAfter: null,
      maxHpAfter: null,
      armorTierLabel: null,
      chronicleEntry: null,
      message: 'Cancel deconstruction before reinforcing this wall.',
    };
  }
  const st = tile.structure;
  if (!st || (st.type !== 'wood_wall' && st.type !== 'stone_wall')) {
    return {
      ok: false,
      kind,
      tx: x,
      ty: y,
      costPaid: zero,
      shortfall: zero,
      coverPct: null,
      hpAfter: null,
      maxHpAfter: null,
      armorTierLabel: null,
      chronicleEntry: null,
      message: 'Wall reinforcement requires an existing Wood or Stone Wall.',
    };
  }

  const shortfall = {
    wood: 0,
    steel: Math.max(0, WAVE42_WALL_REINFORCE_COST.steel - steelAvail),
  };
  if (shortfall.steel > 0) {
    return {
      ok: false,
      kind,
      tx: x,
      ty: y,
      costPaid: zero,
      shortfall,
      coverPct: null,
      hpAfter: null,
      maxHpAfter: null,
      armorTierLabel: null,
      chronicleEntry: null,
      message: `Insufficient Steel to reinforce wall (short ${formatWave42Shortfall(shortfall)}).`,
    };
  }

  state.resources.steel = steelAvail - WAVE42_WALL_REINFORCE_COST.steel;
  const wasWood = st.type === 'wood_wall';
  if (wasWood) {
    st.type = 'stone_wall';
    const nextMaxHp = Math.max(380, (st.maxHp ?? 140) + 240);
    st.maxHp = nextMaxHp;
    st.hp = nextMaxHp;
    st.qualityTitle = 'Steel-Braced Masonry';
  } else {
    const nextMaxHp = Math.min(660, Math.max(540, (st.maxHp ?? 340) + 120));
    st.maxHp = nextMaxHp;
    st.hp = nextMaxHp;
    st.qualityTitle = 'Bastion Steel Armor';
  }
  state.gridVersion = (state.gridVersion ?? 0) + 1;
  const armorTierLabel = st.qualityTitle ?? 'Bastion Steel Armor';
  const detail = `Reinforced perimeter wall at (${x}, ${y}) to ${armorTierLabel} (${st.hp}/${st.maxHp} HP) for ${WAVE42_WALL_REINFORCE_COST.steel} Steel.`;
  const chronicleEntry = appendWave42Chronicle(state, 'Bastion Fortification', detail, x, y);
  return {
    ok: true,
    kind,
    tx: x,
    ty: y,
    costPaid: { ...WAVE42_WALL_REINFORCE_COST },
    shortfall: zero,
    coverPct: COVER_WALL_CORNER_PEEK_PCT,
    hpAfter: st.hp,
    maxHpAfter: st.maxHp,
    armorTierLabel,
    chronicleEntry,
    message: `Reinforced wall to ${armorTierLabel} (${st.hp} HP, -15 Steel).`,
  };
}

// ============================================================================
// Wave 48 Track 4 — 1-Tap Alien Production, Power, Citadel & Schoolhouse UI
// ============================================================================

export type Wave48AlienTileStructureType =
  | 'xeno_lab'
  | 'xeno_forge'
  | 'android_cradle'
  | 'synth_kitchen'
  | 'zero_point_gen'
  | 'bio_alloy_wall'
  | 'dream_dome'
  | 'grav_pad'
  | 'phase_gate'
  | 'school_desk';

export const WAVE48_ALIEN_TILE_STRUCTURE_TYPES: readonly Wave48AlienTileStructureType[] = [
  'xeno_lab',
  'xeno_forge',
  'android_cradle',
  'synth_kitchen',
  'zero_point_gen',
  'bio_alloy_wall',
  'dream_dome',
  'grav_pad',
  'phase_gate',
  'school_desk',
] as const;

const WAVE48_ALIEN_TILE_TYPE_SET: ReadonlySet<string> = new Set<Wave48AlienTileStructureType>(
  WAVE48_ALIEN_TILE_STRUCTURE_TYPES
);

export const WAVE48_STUDY_SLATES_SILVER_COST = 10;
export const WAVE48_STUDY_SLATES_SCHOOLING_GAIN = 12;
export const WAVE48_SYNTH_KITCHEN_RAW_FOOD_COST = 10;
export const WAVE48_SYNTH_KITCHEN_MEAL_OUTPUT = 14;
export const WAVE48_ZERO_POINT_WATTS = 5000;
export const WAVE48_BIO_ALLOY_REGEN_HP_PER_SEC = 3;
export const WAVE48_BIO_ALLOY_COVER_PCT = 75;

const WAVE48_FORGE_DISPLAY_ORDER: readonly AlienEquipmentId[] = [
  'phase_lance_rifle',
  'plasma_edge_glaive',
  'singularity_arc_cannon',
  'adaptive_phase_exo_armor',
] as const;

const WAVE48_CHILD_FALLBACK_NAMES: readonly string[] = [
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
] as const;

export type Wave48TileTarget = Tile | { x: number; y: number } | null | undefined;

export interface Wave48SalvageVaultItemView {
  id: AlienSalvageId;
  name: string;
  count: number;
}

export interface Wave48XenoLabView {
  powerDrawW: number;
  salvageVault: Wave48SalvageVaultItemView[];
  totalSalvageCount: number;
  unlockedBlueprintCount: number;
  totalBlueprintCount: number;
  activeDecoding: {
    blueprintName: string;
    scientistName: string;
    progressDays: number;
    durationDays: number;
    progressPct: number;
    eurekaCount: number;
    glitchCount: number;
    statusLabel: string;
  } | null;
  decodingStatusLabel: string;
  toolCabinetCount: number;
  workSpeedBonusPct: number;
  multiAnalyzerLinked: boolean;
  researchSpeedBonusPct: number;
  linkSummaryLabel: string;
}

export interface Wave48ForgeItemView {
  itemId: AlienEquipmentId;
  name: string;
  categoryLabel: 'Alien Weapon' | 'Alien Exo-Armor';
  statsLabel: string;
  craftedCount: number;
  unlocked: boolean;
  costLabel: string;
  canCraft: boolean;
  disabledReason: string | null;
}

export interface Wave48XenoForgeView {
  powerDrawW: number;
  totalForgedCount: number;
  items: Wave48ForgeItemView[];
}

export interface Wave48AndroidCandidateView {
  colonistId: string;
  colonistName: string;
  creedLabel: string;
  creedReactionLabel: string;
  stance: IdeoligionReactionStance;
  moraleDelta: number;
  canAscend: boolean;
  disabledReason: string | null;
}

export interface Wave48AndroidCradleView {
  powerDrawW: number;
  chassisUnlocked: boolean;
  costLabel: string;
  ascendedCount: number;
  maxAndroids: number;
  ascendedNames: string[];
  candidates: Wave48AndroidCandidateView[];
}

export interface Wave48SynthKitchenView {
  powerDrawW: number;
  rawFoodAvailable: number;
  rawFoodCost: number;
  mealsStock: number;
  mealsProduced: number;
  actionLabel: string;
  canRun: boolean;
  disabledReason: string | null;
}

export interface Wave48ZeroPointGenView {
  liveWatts: number;
  ratedWatts: number;
  wattageHeadline: string;
  fuelRequirementLabel: string;
  operationalReactors: number;
  builtReactors: number;
  totalZeroPointPowerW: number;
  colonyGeneratedW: number;
  colonyDemandW: number;
  colonyNetSurplusW: number;
  gridSummaryLabel: string;
}

export interface Wave48BioAlloyWallView {
  hp: number;
  maxHp: number;
  hpPct: number;
  regenRateHpPerSec: number;
  regenActive: boolean;
  regenPausedByFire: boolean;
  regenStatusLabel: string;
  combatCoverPct: number;
  coverLabel: string;
  insulationNote: string;
  colonyBioAlloyWallCount: number;
}

export interface Wave48AlienCivPerkView {
  structureType: 'dream_dome' | 'grav_pad' | 'phase_gate';
  powerDrawW: number;
  perkTitle: string;
  perkStatusBadge: string;
  perkSummary: string;
  perkMetrics: string[];
  activeUnits: number;
  builtUnits: number;
}

export interface Wave48SchoolChildView {
  id: string;
  name: string;
  stageLabel: 'Infant' | 'Child' | 'Apprentice' | 'Young Adult';
  daysToAdult: number;
  schoolingPct: number;
  summaryLabel: string;
  activityLabel: string;
  traitLabel: string;
}

export interface Wave48SchoolhouseView {
  indoors: boolean;
  shelterBadge: 'Indoor Sheltered' | 'Outdoors (Build Walls & Door)';
  shelterNote: string;
  schoolDeskCount: number;
  children: Wave48SchoolChildView[];
  silverAvailable: number;
  supplySlatesCostSilver: number;
  supplySlatesGainPct: number;
  supplySlatesLabel: string;
  canSupplySlates: boolean;
  supplySlatesDisabledReason: string | null;
}

export interface Wave48AlienTileViewModel {
  tx: number;
  ty: number;
  structureType: Wave48AlienTileStructureType;
  title: string;
  electric: boolean;
  powerDrawW: number;
  powerGenW: number;
  gridPowered: boolean;
  solarFlare: boolean;
  brokenDown: boolean;
  operational: boolean;
  statusLabel: string;
  xenoLab: Wave48XenoLabView | null;
  xenoForge: Wave48XenoForgeView | null;
  androidCradle: Wave48AndroidCradleView | null;
  synthKitchen: Wave48SynthKitchenView | null;
  zeroPointGen: Wave48ZeroPointGenView | null;
  bioAlloyWall: Wave48BioAlloyWallView | null;
  civilizationPerk: Wave48AlienCivPerkView | null;
  schoolhouse: Wave48SchoolhouseView | null;
}

export type Wave48AlienTileAction =
  | { kind: 'craft_alien_equipment'; itemId: AlienEquipmentId }
  | { kind: 'ascend_android'; colonistId: string }
  | { kind: 'synth_kitchen_batch' }
  | { kind: 'supply_study_slates' };

export interface Wave48AlienTileActionResult {
  ok: boolean;
  actionKind: Wave48AlienTileAction['kind'];
  structureType: Wave48AlienTileStructureType | null;
  message: string;
  mealsProduced?: number;
  rawFoodSpent?: number;
  itemId?: AlienEquipmentId;
  craftedCount?: number;
  colonistId?: string;
  colonistName?: string;
  silverSpent?: number;
  schoolingGainPct?: number;
  affectedChildrenCount?: number;
  missingMaterials?: AlienMaterialCost;
  missingSalvage?: SalvageCost;
}

type Wave48AugmentedState = GameState & {
  livingExpansion?: {
    alienAscension?: unknown;
    dynastyInnov?: unknown;
    ideoligion?: {
      colonyCreed?: string;
    };
    [key: string]: unknown;
  };
  wave46AlienAscension?: unknown;
  wave43DynastyInnov?: unknown;
  dynastyInnov?: unknown;
  ideoligion?: {
    colonyCreed?: string;
  };
};

function sanitizeWave48PlainText(raw: unknown, fallback: string, maxLen = 40): string {
  const str = typeof raw === 'string' ? raw : '';
  const cleaned = str.replace(/_/g, ' ').replace(/\s+/g, ' ').trim();
  return cleaned ? cleaned.slice(0, maxLen) : fallback;
}

function hashWave48String(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function resolveWave48Tile(state: GameState, target: Wave48TileTarget): Tile | null {
  if (!isValidGrid(state) || !target || typeof target !== 'object') return null;
  const tx = target.x;
  const ty = target.y;
  if (!Number.isInteger(tx) || !Number.isInteger(ty)) return null;
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return null;
  return state.tiles[ty]?.[tx] ?? null;
}

function decodeWave48AlienStateReadOnly(state: GameState): AlienTechAscensionState {
  const fallbackDay = Math.max(1, Math.floor(state?.day ?? 1));
  const fallbackSeed = Math.max(1, Math.floor(state?.mapSeed ?? 4804));
  const aug = state as Wave48AugmentedState;
  const raw = aug?.livingExpansion?.alienAscension ?? aug?.wave46AlienAscension;

  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      if (parsed && typeof parsed === 'object' && 'p' in parsed && parsed.p !== undefined) {
        const inner = typeof parsed.p === 'string' ? parsed.p : JSON.stringify(parsed.p);
        return deserializeAlienTechAscension(inner);
      }
      return deserializeAlienTechAscension(raw);
    } catch {
      return createAlienTechAscensionState(fallbackSeed, fallbackDay);
    }
  }

  if (raw && typeof raw === 'object') {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      try {
        const inner = typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p);
        const decoded = deserializeAlienTechAscension(inner);
        if (typeof obj.d === 'number' && Number.isFinite(obj.d)) {
          decoded.day = Math.max(decoded.day, Math.floor(obj.d));
        }
        return decoded;
      } catch {
        return createAlienTechAscensionState(fallbackSeed, fallbackDay);
      }
    }
    if (Array.isArray(obj.sv)) {
      try {
        return deserializeAlienTechAscension(JSON.stringify(obj));
      } catch {
        return createAlienTechAscensionState(fallbackSeed, fallbackDay);
      }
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
      if (full.activeDecoding && full.activeDecoding.blueprintId in ALIEN_BLUEPRINT_CATALOG) {
        clone.activeDecoding = {
          blueprintId: full.activeDecoding.blueprintId,
          startedDay: Math.max(1, Math.floor(full.activeDecoding.startedDay || day)),
          durationDays: Math.max(1, Math.floor(full.activeDecoding.durationDays || 2)),
          progressDays: Math.max(0, Number(full.activeDecoding.progressDays) || 0),
          scientistName: sanitizeWave48PlainText(full.activeDecoding.scientistName, 'Lead Scientist', 24),
          eurekaCount: Math.max(0, Math.floor(full.activeDecoding.eurekaCount || 0)),
          glitchCount: Math.max(0, Math.floor(full.activeDecoding.glitchCount || 0)),
        };
      }
      for (const eqId of ALIEN_EQUIPMENT_IDS) {
        clone.craftedEquipment[eqId] = Math.max(0, Math.floor(Number(full.craftedEquipment?.[eqId]) || 0));
      }
      if (Array.isArray(full.androids)) {
        clone.androids = full.androids.slice(0, MAX_ANDROIDS).map((a) => ({
          colonistId: String(a.colonistId ?? 'col'),
          colonistName: sanitizeWave48PlainText(a.colonistName, 'Colonist', 24),
          ascendedDay: Math.max(1, Math.floor(a.ascendedDay || day)),
          bleedingImmunity: true,
          minSafeTempC: -70,
          maxSafeTempC: 80,
          workEfficiencyBonusPct: 28,
          combatEfficiencyBonusPct: 28,
          immuneToInfection: true,
          ideoligionStance: a.ideoligionStance ?? 'pragmatic',
          moraleImpact: Math.floor(Number(a.moraleImpact) || 0),
        }));
      }
      return clone;
    }
  }

  return createAlienTechAscensionState(fallbackSeed, fallbackDay);
}

function formatWave48AlienCost(
  materials: Readonly<AlienMaterialCost>,
  salvage: Readonly<SalvageCost>
): string {
  const parts: string[] = [];
  if ((materials.steel ?? 0) > 0) parts.push(`${materials.steel} Steel`);
  if ((materials.silver ?? 0) > 0) parts.push(`${materials.silver} Silver`);
  if ((materials.component ?? 0) > 0) {
    parts.push(`${materials.component} ${materials.component === 1 ? 'Component' : 'Components'}`);
  }
  for (const sid of ALIEN_SALVAGE_IDS) {
    const qty = salvage[sid] ?? 0;
    if (qty > 0) {
      parts.push(`${qty} ${ALIEN_SALVAGE_CATALOG[sid].name}`);
    }
  }
  return parts.length > 0 ? parts.join(', ') : 'None';
}

function computeWave48AlienShortfallLabel(
  state: GameState,
  alien: Readonly<AlienTechAscensionState>,
  materials: Readonly<AlienMaterialCost>,
  salvage: Readonly<SalvageCost>
): string | null {
  const missing: string[] = [];
  const haveSteel = Math.max(0, Math.floor(state.resources?.steel ?? 0));
  const haveSilver = Math.max(0, Math.floor(state.resources?.silver ?? 0));
  const haveComp = Math.max(0, Math.floor(state.resources?.component ?? 0));

  const needSteel = Math.max(0, Math.floor(materials.steel ?? 0));
  const needSilver = Math.max(0, Math.floor(materials.silver ?? 0));
  const needComp = Math.max(0, Math.floor(materials.component ?? 0));

  if (haveSteel < needSteel) missing.push(`${needSteel - haveSteel} Steel`);
  if (haveSilver < needSilver) missing.push(`${needSilver - haveSilver} Silver`);
  if (haveComp < needComp) {
    const diff = needComp - haveComp;
    missing.push(`${diff} ${diff === 1 ? 'Component' : 'Components'}`);
  }
  for (const sid of ALIEN_SALVAGE_IDS) {
    const need = Math.max(0, Math.floor(salvage[sid] ?? 0));
    const have = Math.max(0, Math.floor(alien.salvage[sid] ?? 0));
    if (have < need) {
      missing.push(`${need - have} ${ALIEN_SALVAGE_CATALOG[sid].name}`);
    }
  }

  return missing.length > 0 ? `Need ${missing.join(', ')}` : null;
}

function formatWave48EquipmentStats(itemId: AlienEquipmentId): string {
  const stats = ALIEN_EQUIPMENT_STATS[itemId];
  if (stats.kind === 'armor') {
    return `${Math.round(stats.sharpArmor * 100)}% Sharp · 0% Slow · +${stats.shieldRegenPerSec} Shield/s`;
  }
  const apPct = Math.round(stats.armorPenetration * 100);
  const burstText = stats.burstCount > 1 ? ` ×${stats.burstCount}` : '';
  const empText = stats.empDisruption >= 0.5 ? ' · EMP' : '';
  return `${stats.damage} dmg${burstText} · ${apPct}% AP · Range ${stats.range}${empText}`;
}

function readWave48ColonyCreed(state: GameState): string {
  const aug = state as Wave48AugmentedState;
  const beliefObj = state.beliefs as
    | { creed?: string; ethos?: string; name?: string; tradition?: string }
    | undefined;
  return (
    aug.livingExpansion?.ideoligion?.colonyCreed ??
    aug.ideoligion?.colonyCreed ??
    beliefObj?.creed ??
    beliefObj?.ethos ??
    beliefObj?.tradition ??
    beliefObj?.name ??
    'pragmatic'
  );
}

function resolveWave48ChildStageLabel(
  rawStage: unknown,
  schoolingPct: number
): 'Infant' | 'Child' | 'Apprentice' | 'Young Adult' {
  if (rawStage === 3 || rawStage === 'young_adult' || rawStage === 'Young Adult') {
    return 'Young Adult';
  }
  if (rawStage === 2 || rawStage === 'apprentice' || rawStage === 'Apprentice') {
    return 'Apprentice';
  }
  if (rawStage === 1 || rawStage === 'child' || rawStage === 'Child') {
    return 'Child';
  }
  if (rawStage === 0 || rawStage === 'infant' || rawStage === 'Infant') {
    return 'Infant';
  }
  if (schoolingPct >= 100) return 'Young Adult';
  if (schoolingPct >= 55) return 'Apprentice';
  if (schoolingPct >= 20) return 'Child';
  return 'Infant';
}

function resolveWave48ChildActivityLabel(rawActivity: unknown, indoors: boolean): string {
  if (rawActivity === 3 || rawActivity === 'schooling_desk') {
    return indoors ? 'Studying at indoor desk' : 'Studying at school desk';
  }
  if (rawActivity === 1 || rawActivity === 'shadowing_mentor') {
    return indoors ? 'Mentor study indoors' : 'Shadowing mentor';
  }
  if (rawActivity === 2 || rawActivity === 'light_errands') {
    return indoors ? 'Sorting classroom slates' : 'Helping with light errands';
  }
  return indoors ? 'Playing & studying indoors' : 'Playing in courtyard';
}

function resolveWave48ChildDisplayName(rawName: unknown, childId: string): string {
  const cleaned = sanitizeWave48PlainText(rawName, '', 24);
  if (cleaned && !/^apprentice\s*\d*$/i.test(cleaned) && !/^child\s*\d*$/i.test(cleaned)) {
    return cleaned;
  }
  const idx = hashWave48String(childId) % WAVE48_CHILD_FALLBACK_NAMES.length;
  return WAVE48_CHILD_FALLBACK_NAMES[idx];
}

function readWave48DynastyObjectReadOnly(state: GameState): Record<string, unknown> | null {
  const aug = state as Wave48AugmentedState;
  let raw = aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov ?? aug.dynastyInnov;
  if (!raw) return null;
  if (typeof raw === 'string') {
    if (!raw.trim().startsWith('{')) return null;
    try {
      raw = JSON.parse(raw);
    } catch {
      return null;
    }
  }
  if (!raw || typeof raw !== 'object') return null;
  return raw as Record<string, unknown>;
}

function readWave48SchoolChildrenReadOnly(
  state: GameState,
  indoors: boolean
): Wave48SchoolChildView[] {
  const out: Wave48SchoolChildView[] = [];
  const seenIds = new Set<string>();
  const currentDay = Math.max(1, Math.floor(state.day ?? 1));
  const dynObj = readWave48DynastyObjectReadOnly(state);

  const rawList = Array.isArray(dynObj?.c)
    ? (dynObj.c as unknown[])
    : Array.isArray(dynObj?.children)
      ? (dynObj.children as unknown[])
      : [];

  for (let i = 0; i < rawList.length; i += 1) {
    const entry = rawList[i];
    if (!entry || typeof entry !== 'object') continue;
    const rec = entry as Record<string, unknown>;
    const stageRaw = rec.st ?? rec.stage ?? rec.growthStage;
    const graduated =
      rec.graduatedToAdult === true ||
      rec.graduated === true ||
      Boolean(rec.ad) ||
      Boolean(rec.ap) ||
      String(stageRaw ?? '').toLowerCase() === 'adult';
    if (graduated) continue;

    const id = String(rec.id ?? rec.i ?? `child-${i}`);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const rawSchool = Number(rec.sc ?? rec.schoolingPct ?? rec.schooling ?? rec.progressPct ?? 0);
    const schoolingPct = Math.max(
      0,
      Math.min(
        100,
        Math.round(Number.isFinite(rawSchool) ? (rawSchool > 0 && rawSchool <= 1 ? rawSchool * 100 : rawSchool) : 0)
      )
    );
    const stageLabel = resolveWave48ChildStageLabel(stageRaw, schoolingPct);
    const explicitDays = Number(rec.daysToAdult ?? rec.growthDaysRemaining ?? rec.daysRemaining ?? rec.dta ?? Number.NaN);
    const birthDay = Number(rec.bd ?? rec.birthDay ?? Number.NaN);
    let daysToAdult: number;
    if (Number.isFinite(explicitDays)) {
      daysToAdult = Math.max(0, Math.round(explicitDays));
    } else if (Number.isFinite(birthDay)) {
      const ageDays = Math.max(0, currentDay - Math.floor(birthDay));
      daysToAdult = Math.max(0, 8 - ageDays);
    } else {
      daysToAdult =
        stageLabel === 'Infant'
          ? 6
          : stageLabel === 'Child'
            ? Math.max(1, Math.round(6 - (schoolingPct / 100) * 3))
            : stageLabel === 'Apprentice'
              ? Math.max(1, Math.round(3 - (schoolingPct / 100) * 2))
              : 1;
    }

    const name = resolveWave48ChildDisplayName(rec.n ?? rec.name, id);
    const traitLabel = sanitizeWave48PlainText(rec.tr ?? rec.inheritedTrait ?? rec.trait, 'Curious', 24);
    const activityLabel = resolveWave48ChildActivityLabel(rec.ac ?? rec.activity, indoors);

    out.push({
      id,
      name,
      stageLabel,
      daysToAdult,
      schoolingPct,
      summaryLabel: `${name} · ${stageLabel} · ${daysToAdult}d to adult`,
      activityLabel,
      traitLabel,
    });
  }

  for (const pawn of state.pawns ?? []) {
    if (!pawn || pawn.faction !== 'colony' || pawn.dead || !pawn.isYouth) continue;
    if (seenIds.has(pawn.id)) continue;
    seenIds.add(pawn.id);
    const name = resolveWave48ChildDisplayName(pawn.name, pawn.id);
    const schoolingPct = Math.max(
      0,
      Math.min(100, Math.round(((pawn.skills?.intellectual ?? 0) / 10) * 100))
    );
    const stageLabel = resolveWave48ChildStageLabel(undefined, schoolingPct);
    const daysToAdult = Math.max(1, Math.round(4 - (schoolingPct / 100) * 3));
    out.push({
      id: pawn.id,
      name,
      stageLabel,
      daysToAdult,
      schoolingPct,
      summaryLabel: `${name} · ${stageLabel} · ${daysToAdult}d to adult`,
      activityLabel: indoors ? 'Studying & playing indoors' : 'Studying at school desk',
      traitLabel: 'Youth Apprentice',
    });
  }

  return out;
}

/**
 * Pure zero-mutation Wave 48 Alien Production, Power, Citadel Wall & Children's
 * Schoolhouse Tile Inspector view-model builder.
 * Supports all 10 Wave 48 physical structures and never mutates `state`.
 */
export function buildWave48AlienTileViewModel(
  state: GameState,
  tileTarget: Wave48TileTarget
): Wave48AlienTileViewModel | null {
  const tile = resolveWave48Tile(state, tileTarget);
  if (!tile || !tile.structure) return null;
  const st = tile.structure;
  const rawType = st.type as string;
  if (!WAVE48_ALIEN_TILE_TYPE_SET.has(rawType)) return null;

  const structureType = rawType as Wave48AlienTileStructureType;
  const def = STRUCTURES[structureType];
  const title = def?.name ?? 'Alien Facility';
  const electric = isElectricMachineStructure(structureType);
  const powerDrawW = Math.max(0, Math.round(def?.powerDraw ?? 0));
  const powerGenW = Math.max(0, Math.round(def?.powerGen ?? 0));
  const brokenDown = st.brokenDown === true;
  const burning = (tile.fire ?? 0) > 0;
  const markedForDeconstruct = tile.designation === 'deconstruct';
  const hp = Math.max(0, Math.ceil(st.hp ?? def?.maxHp ?? 100));
  const maxHp = Math.max(1, Math.round(st.maxHp ?? def?.maxHp ?? 100));
  const campaignLocked = Boolean(state.gameOver || state.victory);
  const solarFlare = state.weather?.type === 'solar_flare';

  const canQueryEngine = Boolean(state.weather && state.shipLaunch);
  const gridSummary = canQueryEngine ? getAlienPhysicalGridSummary(state) : null;
  const gridPowered = gridSummary ? gridSummary.gridPowered : false;
  const operational =
    hp > 0 &&
    !brokenDown &&
    !burning &&
    !markedForDeconstruct &&
    (powerGenW > 0 ? !solarFlare : !electric || (gridPowered && !solarFlare));

  const statusLabel = brokenDown
    ? 'Broken Down'
    : markedForDeconstruct
      ? 'Deconstructing'
      : burning
        ? 'On Fire'
        : solarFlare && (electric || powerGenW > 0)
          ? 'Solar Flare Offline'
          : powerGenW > 0
            ? 'Generating +5,000W'
            : electric
              ? gridPowered
                ? 'Powered'
                : 'Unpowered'
              : 'Operational';

  const alien = decodeWave48AlienStateReadOnly(state);
  const alienMods = getAlienAscensionModifiers(alien, 'spacer');

  let xenoLab: Wave48XenoLabView | null = null;
  let xenoForge: Wave48XenoForgeView | null = null;
  let androidCradle: Wave48AndroidCradleView | null = null;
  let synthKitchen: Wave48SynthKitchenView | null = null;
  let zeroPointGen: Wave48ZeroPointGenView | null = null;
  let bioAlloyWall: Wave48BioAlloyWallView | null = null;
  let civilizationPerk: Wave48AlienCivPerkView | null = null;
  let schoolhouse: Wave48SchoolhouseView | null = null;

  if (structureType === 'xeno_lab') {
    const salvageVault: Wave48SalvageVaultItemView[] = ALIEN_SALVAGE_IDS.map((id) => ({
      id,
      name: ALIEN_SALVAGE_CATALOG[id].name,
      count: Math.max(0, Math.floor(alien.salvage[id] ?? 0)),
    }));
    const totalSalvageCount = salvageVault.reduce((sum, item) => sum + item.count, 0);
    const linkBonus = canQueryEngine
      ? getWorkshopLinkBonus(state, tile.x, tile.y)
      : {
          toolCabinetCount: 0,
          workSpeedMultiplier: 1.0,
          multiAnalyzerLinked: false,
          researchSpeedMultiplier: 1.0,
        };
    const workSpeedBonusPct = Math.max(0, Math.round((linkBonus.workSpeedMultiplier - 1) * 100));
    const researchSpeedBonusPct = linkBonus.multiAnalyzerLinked ? 20 : 0;

    let activeDecoding: Wave48XenoLabView['activeDecoding'] = null;
    if (alien.activeDecoding) {
      const activeDef = ALIEN_BLUEPRINT_CATALOG[alien.activeDecoding.blueprintId];
      const dur = Math.max(1, alien.activeDecoding.durationDays);
      const prog = Math.max(0, Math.min(dur, alien.activeDecoding.progressDays));
      const pct = Math.min(100, Math.round((prog / dur) * 100));
      activeDecoding = {
        blueprintName: activeDef?.name ?? 'Alien Blueprint',
        scientistName: alien.activeDecoding.scientistName,
        progressDays: Number(prog.toFixed(1)),
        durationDays: dur,
        progressPct: pct,
        eurekaCount: alien.activeDecoding.eurekaCount,
        glitchCount: alien.activeDecoding.glitchCount,
        statusLabel: `Decoding ${activeDef?.name ?? 'Alien Blueprint'} (${prog.toFixed(1)}/${dur}d · ${pct}%)`,
      };
    }

    const linkParts: string[] = [
      `Tool Cabinets: ${linkBonus.toolCabinetCount}/2 (+${workSpeedBonusPct}% Work)`,
      linkBonus.multiAnalyzerLinked
        ? 'Multi-Analyzer Linked (+20% Research)'
        : 'Multi-Analyzer: Not Linked',
    ];

    xenoLab = {
      powerDrawW: powerDrawW || 300,
      salvageVault,
      totalSalvageCount,
      unlockedBlueprintCount: alien.unlockedTechs.length,
      totalBlueprintCount: ALIEN_BLUEPRINT_IDS.length,
      activeDecoding,
      decodingStatusLabel: activeDecoding
        ? activeDecoding.statusLabel
        : totalSalvageCount > 0
          ? `Idle — ${totalSalvageCount} Alien Salvage ready for decoding (${alien.unlockedTechs.length}/${ALIEN_BLUEPRINT_IDS.length} decoded)`
          : `Idle — Raid rival vaults on Day 10+ to recover Alien Salvage (${alien.unlockedTechs.length}/${ALIEN_BLUEPRINT_IDS.length} decoded)`,
      toolCabinetCount: linkBonus.toolCabinetCount,
      workSpeedBonusPct,
      multiAnalyzerLinked: linkBonus.multiAnalyzerLinked,
      researchSpeedBonusPct,
      linkSummaryLabel: linkParts.join(' · '),
    };
  } else if (structureType === 'xeno_forge') {
    const baseBlockReason = campaignLocked
      ? 'Campaign ended'
      : brokenDown
        ? 'Broken down (needs 1 Component)'
        : markedForDeconstruct
          ? 'Marked for deconstruction'
          : burning
            ? 'Extinguish fire first'
            : solarFlare
              ? 'Offline during Solar Flare'
              : !gridPowered
                ? `Requires grid power (${powerDrawW || 420}W)`
                : null;

    const items: Wave48ForgeItemView[] = WAVE48_FORGE_DISPLAY_ORDER.map((itemId) => {
      const bp = ALIEN_BLUEPRINT_CATALOG[itemId];
      const unlocked = alien.unlockedTechs.includes(itemId);
      const shortfallLabel = computeWave48AlienShortfallLabel(
        state,
        alien,
        bp.buildMaterials,
        bp.buildSalvage
      );
      const disabledReason =
        baseBlockReason ??
        (!unlocked ? `Decode ${bp.name} in Xeno-Decoding Lab first` : shortfallLabel);
      return {
        itemId,
        name: bp.name,
        categoryLabel: itemId === 'adaptive_phase_exo_armor' ? 'Alien Exo-Armor' : 'Alien Weapon',
        statsLabel: formatWave48EquipmentStats(itemId),
        craftedCount: Math.max(0, Math.floor(alien.craftedEquipment[itemId] ?? 0)),
        unlocked,
        costLabel: formatWave48AlienCost(bp.buildMaterials, bp.buildSalvage),
        canCraft: disabledReason === null,
        disabledReason,
      };
    });

    xenoForge = {
      powerDrawW: powerDrawW || 420,
      totalForgedCount: items.reduce((sum, item) => sum + item.craftedCount, 0),
      items,
    };
  } else if (structureType === 'android_cradle') {
    const chassisBp = ALIEN_BLUEPRINT_CATALOG.xeno_android_chassis;
    const chassisUnlocked = alien.unlockedTechs.includes('xeno_android_chassis');
    const ascendedIds = new Set(alien.androids.map((a) => a.colonistId));
    const atCapacity = alien.androids.length >= MAX_ANDROIDS;
    const shortfallLabel = computeWave48AlienShortfallLabel(
      state,
      alien,
      chassisBp.buildMaterials,
      chassisBp.buildSalvage
    );
    const baseBlockReason = campaignLocked
      ? 'Campaign ended'
      : brokenDown
        ? 'Broken down (needs 1 Component)'
        : markedForDeconstruct
          ? 'Marked for deconstruction'
          : burning
            ? 'Extinguish fire first'
            : solarFlare
              ? 'Offline during Solar Flare'
              : !gridPowered
                ? `Requires grid power (${powerDrawW || 480}W)`
                : !chassisUnlocked
                  ? 'Decode Xeno-Android Chassis in Xeno-Decoding Lab first'
                  : atCapacity
                    ? `Android roster full (${MAX_ANDROIDS}/${MAX_ANDROIDS})`
                    : shortfallLabel;

    const colonyCreed = readWave48ColonyCreed(state);
    const eligiblePawns = (state.pawns ?? [])
      .filter((p) => p && p.faction === 'colony' && !p.dead && !p.isYouth && !ascendedIds.has(p.id))
      .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));

    const candidates: Wave48AndroidCandidateView[] = eligiblePawns.map((pawn) => {
      const cleanName = sanitizeWave48PlainText(pawn.name, 'Colonist', 24);
      const reaction = evaluateAndroidIdeoligionReaction(colonyCreed, cleanName);
      const moraleSign = reaction.colonyMoraleDelta >= 0 ? '+' : '';
      return {
        colonistId: pawn.id,
        colonistName: cleanName,
        creedLabel: reaction.creedLabel,
        creedReactionLabel: `${reaction.creedLabel} (${moraleSign}${reaction.colonyMoraleDelta} morale)`,
        stance: reaction.stance,
        moraleDelta: reaction.colonyMoraleDelta,
        canAscend: baseBlockReason === null,
        disabledReason: baseBlockReason,
      };
    });

    androidCradle = {
      powerDrawW: powerDrawW || 480,
      chassisUnlocked,
      costLabel: formatWave48AlienCost(chassisBp.buildMaterials, chassisBp.buildSalvage),
      ascendedCount: alien.androids.length,
      maxAndroids: MAX_ANDROIDS,
      ascendedNames: alien.androids.map((a) => sanitizeWave48PlainText(a.colonistName, 'Colonist', 24)),
      candidates,
    };
  } else if (structureType === 'synth_kitchen') {
    const rawFoodAvailable = Math.max(0, Math.floor(state.resources?.raw_food ?? 0));
    const mealsStock = Math.max(0, Math.floor(state.resources?.meal ?? 0));
    const disabledReason = campaignLocked
      ? 'Campaign ended'
      : brokenDown
        ? 'Broken down (needs 1 Component)'
        : markedForDeconstruct
          ? 'Marked for deconstruction'
          : burning
            ? 'Extinguish fire first'
            : solarFlare
              ? 'Offline during Solar Flare'
              : !gridPowered
                ? `Requires grid power (${powerDrawW || 260}W)`
                : rawFoodAvailable < WAVE48_SYNTH_KITCHEN_RAW_FOOD_COST
                  ? `Need ${WAVE48_SYNTH_KITCHEN_RAW_FOOD_COST} Raw Food (have ${rawFoodAvailable})`
                  : null;

    synthKitchen = {
      powerDrawW: powerDrawW || 260,
      rawFoodAvailable,
      rawFoodCost: WAVE48_SYNTH_KITCHEN_RAW_FOOD_COST,
      mealsStock,
      mealsProduced: WAVE48_SYNTH_KITCHEN_MEAL_OUTPUT,
      actionLabel: `Synthesize ${WAVE48_SYNTH_KITCHEN_MEAL_OUTPUT} Meals (-${WAVE48_SYNTH_KITCHEN_RAW_FOOD_COST} Raw Food)`,
      canRun: disabledReason === null,
      disabledReason,
    };
  } else if (structureType === 'zero_point_gen') {
    const liveWatts = operational && !solarFlare ? WAVE48_ZERO_POINT_WATTS : 0;
    const bd = canQueryEngine ? getColonyPowerBreakdown(state) : null;
    const colonyGeneratedW = bd ? Math.round(bd.totalGeneratedW) : liveWatts;
    const colonyDemandW = bd ? Math.round(bd.demandW) : 0;
    const colonyNetSurplusW = colonyGeneratedW - colonyDemandW;
    const operationalReactors = gridSummary ? gridSummary.zeroPointGen.operational : operational ? 1 : 0;
    const builtReactors = gridSummary ? gridSummary.zeroPointGen.built : 1;
    const totalZeroPointPowerW = gridSummary ? gridSummary.zeroPointPowerW : liveWatts;
    const surplusText =
      colonyNetSurplusW >= 0
        ? `Surplus +${formatWattsInt(colonyNetSurplusW)}W`
        : `Deficit -${formatWattsInt(colonyNetSurplusW)}W`;

    zeroPointGen = {
      liveWatts,
      ratedWatts: WAVE48_ZERO_POINT_WATTS,
      wattageHeadline: `+${formatWattsInt(WAVE48_ZERO_POINT_WATTS)}W Clean Alien Power`,
      fuelRequirementLabel: '0 Fuel required · Continuous Day & Night',
      operationalReactors,
      builtReactors,
      totalZeroPointPowerW,
      colonyGeneratedW,
      colonyDemandW,
      colonyNetSurplusW,
      gridSummaryLabel: solarFlare
        ? 'Grid offline during Solar Flare'
        : `${surplusText} · Load ${formatWattsInt(colonyDemandW)}W / Output ${formatWattsInt(colonyGeneratedW)}W`,
    };
  } else if (structureType === 'bio_alloy_wall') {
    const hpPct = Math.max(0, Math.min(100, Math.round((hp / maxHp) * 100)));
    const regenActive = hp > 0 && hp < maxHp && !burning;
    const regenStatusLabel = burning
      ? 'Regeneration paused while burning (extinguish fire to resume)'
      : hp < maxHp
        ? `Self-Healing Active (+${WAVE48_BIO_ALLOY_REGEN_HP_PER_SEC} HP/s)`
        : `Full Integrity (+${WAVE48_BIO_ALLOY_REGEN_HP_PER_SEC} HP/s ready when damaged)`;

    bioAlloyWall = {
      hp,
      maxHp,
      hpPct,
      regenRateHpPerSec: WAVE48_BIO_ALLOY_REGEN_HP_PER_SEC,
      regenActive,
      regenPausedByFire: burning,
      regenStatusLabel,
      combatCoverPct: WAVE48_BIO_ALLOY_COVER_PCT,
      coverLabel: `${WAVE48_BIO_ALLOY_COVER_PCT}% Combat Cover`,
      insulationNote: 'Encloses fireproof insulated rooms (95%+ insulation, 0W non-electric, never breaks down).',
      colonyBioAlloyWallCount: gridSummary ? gridSummary.bioAlloyWallCount : 1,
    };
  } else if (
    structureType === 'dream_dome' ||
    structureType === 'grav_pad' ||
    structureType === 'phase_gate'
  ) {
    const isOnline = operational && gridPowered && !solarFlare;
    if (structureType === 'dream_dome') {
      const moraleBonus = Math.max(8, alienMods.colonyMoodBonus);
      const joyBonus = Math.max(25, alienMods.recreationBonusPct);
      civilizationPerk = {
        structureType,
        powerDrawW: powerDrawW || 320,
        perkTitle: 'Morale Aurora Pavilion',
        perkStatusBadge: isOnline ? 'Morale Aurora Active' : 'Aurora Offline',
        perkSummary:
          'Projects soothing holographic starscapes across the colony, elevating recreation joy and daily morale.',
        perkMetrics: [`+${moraleBonus} Colony Morale`, `+${joyBonus}% Recreation Joy`, '320W Power Draw'],
        activeUnits: gridSummary ? gridSummary.dreamDome.operational : isOnline ? 1 : 0,
        builtUnits: gridSummary ? gridSummary.dreamDome.built : 1,
      };
    } else if (structureType === 'grav_pad') {
      const raidSpd = Math.max(22, alienMods.raidSpeedBonusPct);
      const caravanSpd = Math.max(25, alienMods.caravanSpeedBonusPct);
      civilizationPerk = {
        structureType,
        powerDrawW: powerDrawW || 250,
        perkTitle: 'Rapid Skimmer Launchpad',
        perkStatusBadge: isOnline ? 'Rapid Skimmer Launch Ready' : 'Launchpad Offline',
        perkSummary:
          'Stages hovering anti-grav skimmers for faster frontier caravans, expeditions, and strike launches.',
        perkMetrics: [`+${raidSpd}% Strike Launch Speed`, `+${caravanSpd}% Caravan Speed`, '250W Power Draw'],
        activeUnits: gridSummary ? gridSummary.gravPad.operational : isOnline ? 1 : 0,
        builtUnits: gridSummary ? gridSummary.gravPad.built : 1,
      };
    } else {
      const logCap = Math.max(30, alienMods.logisticsCapacityBonusPct);
      const raidSpd = Math.max(32, alienMods.raidSpeedBonusPct);
      civilizationPerk = {
        structureType,
        powerDrawW: powerDrawW || 400,
        perkTitle: 'Instant Logistics Phase-Relay',
        perkStatusBadge: isOnline ? 'Instant Logistics Online' : 'Relay Offline',
        perkSummary:
          'Opens a short-hop spatial aperture for instant colony logistics and rapid expedition deployment.',
        perkMetrics: [`+${logCap}% Instant Logistics`, `+${raidSpd}% Expedition Reach`, '400W Power Draw'],
        activeUnits: gridSummary ? gridSummary.phaseGate.operational : isOnline ? 1 : 0,
        builtUnits: gridSummary ? gridSummary.phaseGate.built : 1,
      };
    }
  } else if (structureType === 'school_desk') {
    let indoors = false;
    try {
      indoors = isTileIndoors(state, tile.x, tile.y);
    } catch {
      indoors = false;
    }
    const children = readWave48SchoolChildrenReadOnly(state, indoors);
    const eligibleToStudyCount = children.filter((c) => c.schoolingPct < 100).length;
    const silverAvailable = Math.max(0, Math.floor(state.resources?.silver ?? 0));
    const silverShortfall = Math.max(0, WAVE48_STUDY_SLATES_SILVER_COST - silverAvailable);
    const supplySlatesDisabledReason = campaignLocked
      ? 'Campaign ended'
      : markedForDeconstruct
        ? 'Marked for deconstruction'
        : burning
          ? 'Extinguish fire first'
          : children.length === 0
            ? 'No colony children enrolled yet'
            : eligibleToStudyCount === 0
              ? 'All enrolled children reached 100% schooling'
              : silverShortfall > 0
                ? `Need ${WAVE48_STUDY_SLATES_SILVER_COST} Silver (short ${silverShortfall} Silver)`
                : null;

    schoolhouse = {
      indoors,
      shelterBadge: indoors ? 'Indoor Sheltered' : 'Outdoors (Build Walls & Door)',
      shelterNote: indoors
        ? "Enclosed Indoor Children's Schoolhouse & Playroom — children study and play safely indoors in any weather."
        : "Currently outdoors — enclose with walls and a door to shelter children in an Indoor Schoolhouse & Playroom.",
      schoolDeskCount: gridSummary ? gridSummary.schoolDeskCount : 1,
      children,
      silverAvailable,
      supplySlatesCostSilver: WAVE48_STUDY_SLATES_SILVER_COST,
      supplySlatesGainPct: WAVE48_STUDY_SLATES_SCHOOLING_GAIN,
      supplySlatesLabel: `Supply Study Slates (-${WAVE48_STUDY_SLATES_SILVER_COST} Silver → +${WAVE48_STUDY_SLATES_SCHOOLING_GAIN}% Schooling)`,
      canSupplySlates: supplySlatesDisabledReason === null,
      supplySlatesDisabledReason,
    };
  }

  return {
    tx: tile.x,
    ty: tile.y,
    structureType,
    title,
    electric,
    powerDrawW,
    powerGenW,
    gridPowered,
    solarFlare,
    brokenDown,
    operational,
    statusLabel,
    xenoLab,
    xenoForge,
    androidCradle,
    synthKitchen,
    zeroPointGen,
    bioAlloyWall,
    civilizationPerk,
    schoolhouse,
  };
}

/**
 * Atomic, strictly paid zero-freebie executor for Wave 48 Alien Production &
 * Children's Schoolhouse 1-tap tile actions:
 * - `craft_alien_equipment`: validates operational `xeno_forge` -> delegates to `runXenoForgeCraft`
 * - `ascend_android`: validates operational `android_cradle` -> delegates to `runAndroidCradleAscension`
 * - `synth_kitchen_batch`: validates operational `synth_kitchen` -> delegates to `runSynthKitchenBatch`
 * - `supply_study_slates`: validates operational `school_desk` + >=10 Silver + enrolled child -> deducts 10 Silver & boosts schooling +12%
 * Strictly zero state mutation on shortfall or invalid state.
 */
export function executeWave48AlienTileAction(
  state: GameState,
  tileTarget: Wave48TileTarget,
  action: Wave48AlienTileAction
): Wave48AlienTileActionResult {
  const tile = resolveWave48Tile(state, tileTarget);
  if (!tile || !tile.structure) {
    return {
      ok: false,
      actionKind: action.kind,
      structureType: null,
      message: 'Selected structure tile is unavailable.',
    };
  }

  const rawType = tile.structure.type as string;
  const structureType = WAVE48_ALIEN_TILE_TYPE_SET.has(rawType)
    ? (rawType as Wave48AlienTileStructureType)
    : null;

  if (state.gameOver || state.victory) {
    return {
      ok: false,
      actionKind: action.kind,
      structureType,
      message: 'Campaign has ended.',
    };
  }

  if (tile.designation === 'deconstruct') {
    return {
      ok: false,
      actionKind: action.kind,
      structureType,
      message: 'Cancel deconstruction before operating this structure.',
    };
  }

  if ((tile.fire ?? 0) > 0) {
    return {
      ok: false,
      actionKind: action.kind,
      structureType,
      message: 'Extinguish fire before operating this structure.',
    };
  }

  if ((tile.structure.hp ?? 0) <= 0) {
    return {
      ok: false,
      actionKind: action.kind,
      structureType,
      message: 'Structure is destroyed.',
    };
  }

  if (action.kind === 'synth_kitchen_batch') {
    if (structureType !== 'synth_kitchen') {
      return {
        ok: false,
        actionKind: action.kind,
        structureType,
        message: 'Select a Molecular Synth-Kitchen to synthesize meals.',
      };
    }
    if (tile.structure.brokenDown) {
      return {
        ok: false,
        actionKind: action.kind,
        structureType,
        message: 'Molecular Synth-Kitchen is broken down (needs 1 Component to repair).',
      };
    }
    const res = runSynthKitchenBatch(state);
    return {
      ok: res.ok,
      actionKind: action.kind,
      structureType,
      mealsProduced: res.mealsProduced,
      rawFoodSpent: res.rawFoodSpent,
      message: res.reason,
    };
  }

  if (action.kind === 'craft_alien_equipment') {
    if (structureType !== 'xeno_forge') {
      return {
        ok: false,
        actionKind: action.kind,
        structureType,
        itemId: action.itemId,
        message: 'Select a Xeno-Forge Foundry to craft Alien Arsenal gear.',
      };
    }
    if (tile.structure.brokenDown) {
      return {
        ok: false,
        actionKind: action.kind,
        structureType,
        itemId: action.itemId,
        message: 'Xeno-Forge Foundry is broken down (needs 1 Component to repair).',
      };
    }
    const res = runXenoForgeCraft(state, action.itemId);
    return {
      ok: res.ok,
      actionKind: action.kind,
      structureType,
      itemId: res.itemId,
      craftedCount: res.craftedCount,
      missingMaterials: res.missingMaterials,
      missingSalvage: res.missingSalvage,
      message: res.reason,
    };
  }

  if (action.kind === 'ascend_android') {
    if (structureType !== 'android_cradle') {
      return {
        ok: false,
        actionKind: action.kind,
        structureType,
        colonistId: action.colonistId,
        message: 'Select an Android Ascension Cradle to perform Xeno-Android Ascension.',
      };
    }
    if (tile.structure.brokenDown) {
      return {
        ok: false,
        actionKind: action.kind,
        structureType,
        colonistId: action.colonistId,
        message: 'Android Ascension Cradle is broken down (needs 1 Component to repair).',
      };
    }
    const res = runAndroidCradleAscension(state, action.colonistId);
    return {
      ok: res.ok,
      actionKind: action.kind,
      structureType,
      colonistId: res.colonistId,
      colonistName: res.colonistName,
      missingMaterials: res.missingMaterials,
      missingSalvage: res.missingSalvage,
      message: res.reason,
    };
  }

  // action.kind === 'supply_study_slates'
  if (structureType !== 'school_desk') {
    return {
      ok: false,
      actionKind: action.kind,
      structureType,
      silverSpent: 0,
      schoolingGainPct: 0,
      affectedChildrenCount: 0,
      message: "Select a Children's School & Play Desk to supply Study Slates.",
    };
  }

  let indoors = false;
  try {
    indoors = isTileIndoors(state, tile.x, tile.y);
  } catch {
    indoors = false;
  }
  const enrolled = readWave48SchoolChildrenReadOnly(state, indoors);
  const eligible = enrolled.filter((c) => c.schoolingPct < 100);
  if (enrolled.length === 0) {
    return {
      ok: false,
      actionKind: action.kind,
      structureType,
      silverSpent: 0,
      schoolingGainPct: 0,
      affectedChildrenCount: 0,
      message: 'No colony children are currently enrolled in schooling.',
    };
  }
  if (eligible.length === 0) {
    return {
      ok: false,
      actionKind: action.kind,
      structureType,
      silverSpent: 0,
      schoolingGainPct: 0,
      affectedChildrenCount: 0,
      message: 'All enrolled colony children have already reached 100% schooling.',
    };
  }

  const silverAvail = Math.max(0, Math.floor(state.resources?.silver ?? 0));
  if (silverAvail < WAVE48_STUDY_SLATES_SILVER_COST) {
    const shortSilver = WAVE48_STUDY_SLATES_SILVER_COST - silverAvail;
    return {
      ok: false,
      actionKind: action.kind,
      structureType,
      silverSpent: 0,
      schoolingGainPct: 0,
      affectedChildrenCount: 0,
      message: `Insufficient Silver for Study Slates (need ${WAVE48_STUDY_SLATES_SILVER_COST} Silver, short ${shortSilver} Silver).`,
    };
  }

  // Atomic deduction after all guards succeed
  state.resources.silver = Math.max(0, silverAvail - WAVE48_STUDY_SLATES_SILVER_COST);

  const aug = state as Wave48AugmentedState;
  let affected = 0;
  const boostedNames: string[] = [];

  const applyGainToDynastyObj = (obj: Record<string, unknown>): number => {
    let count = 0;
    const list = Array.isArray(obj.c)
      ? (obj.c as Array<Record<string, unknown>>)
      : Array.isArray(obj.children)
        ? (obj.children as Array<Record<string, unknown>>)
        : [];
    for (let i = 0; i < list.length; i += 1) {
      const rec = list[i];
      if (!rec || typeof rec !== 'object') continue;
      const stageRaw = rec.st ?? rec.stage ?? rec.growthStage;
      const graduated =
        rec.graduatedToAdult === true ||
        rec.graduated === true ||
        Boolean(rec.ad) ||
        Boolean(rec.ap) ||
        String(stageRaw ?? '').toLowerCase() === 'adult';
      if (graduated) continue;
      const curRaw = Number(rec.sc ?? rec.schoolingPct ?? rec.schooling ?? 0);
      const curPct = Math.max(0, Math.min(100, Math.round(Number.isFinite(curRaw) ? curRaw : 0)));
      if (curPct >= 100) continue;
      const nextPct = Math.min(100, curPct + WAVE48_STUDY_SLATES_SCHOOLING_GAIN);
      if ('sc' in rec || Array.isArray(obj.c)) {
        rec.sc = nextPct;
        rec.st = nextPct >= 100 ? 3 : nextPct >= 55 ? 2 : nextPct >= 20 ? 1 : 0;
      }
      if ('schoolingPct' in rec) {
        rec.schoolingPct = nextPct;
      } else if ('schooling' in rec) {
        rec.schooling = nextPct;
      }
      const id = String(rec.id ?? rec.i ?? `child-${i}`);
      boostedNames.push(resolveWave48ChildDisplayName(rec.n ?? rec.name, id));
      count += 1;
    }
    return count;
  };

  const rawPrimary = aug.livingExpansion?.dynastyInnov ?? aug.wave43DynastyInnov ?? aug.dynastyInnov;
  if (typeof rawPrimary === 'string' && rawPrimary.trim().startsWith('{')) {
    try {
      const parsed = JSON.parse(rawPrimary) as Record<string, unknown>;
      affected = applyGainToDynastyObj(parsed);
      const serialized = JSON.stringify(parsed);
      if (aug.livingExpansion && 'dynastyInnov' in aug.livingExpansion) {
        aug.livingExpansion.dynastyInnov = serialized;
      }
      if (aug.wave43DynastyInnov !== undefined) {
        aug.wave43DynastyInnov = serialized;
      }
    } catch {
      affected = 0;
    }
  } else if (rawPrimary && typeof rawPrimary === 'object') {
    affected = applyGainToDynastyObj(rawPrimary as Record<string, unknown>);
    if (
      aug.wave43DynastyInnov &&
      typeof aug.wave43DynastyInnov === 'object' &&
      aug.wave43DynastyInnov !== rawPrimary
    ) {
      applyGainToDynastyObj(aug.wave43DynastyInnov as Record<string, unknown>);
    }
  }

  if (affected === 0) {
    for (const pawn of state.pawns ?? []) {
      if (!pawn || pawn.faction !== 'colony' || pawn.dead || !pawn.isYouth) continue;
      const curSkill = Math.max(0, Math.floor(pawn.skills?.intellectual ?? 0));
      if (curSkill >= 10) continue;
      pawn.skills.intellectual = Math.min(20, curSkill + 1);
      boostedNames.push(resolveWave48ChildDisplayName(pawn.name, pawn.id));
      affected += 1;
    }
  }

  const namesSummary =
    boostedNames.length > 0 ? boostedNames.slice(0, 3).join(', ') : 'colony children';
  const detail = `Supplied Study Slates at the Schoolhouse (-${WAVE48_STUDY_SLATES_SILVER_COST} Silver, +${WAVE48_STUDY_SLATES_SCHOOLING_GAIN}% schooling for ${namesSummary}).`;
  appendWave42Chronicle(state, 'Schoolhouse Study Slates', detail, tile.x, tile.y);

  return {
    ok: true,
    actionKind: action.kind,
    structureType,
    silverSpent: WAVE48_STUDY_SLATES_SILVER_COST,
    schoolingGainPct: WAVE48_STUDY_SLATES_SCHOOLING_GAIN,
    affectedChildrenCount: affected,
    message: `Supplied Study Slates (-${WAVE48_STUDY_SLATES_SILVER_COST} Silver → +${WAVE48_STUDY_SLATES_SCHOOLING_GAIN}% Schooling for ${namesSummary}).`,
  };
}

// ============================================================================
// Wave 54 Track 4 — Mobile Tile Inspector Power & Role Clarity
// ============================================================================

export const WAVE54_POWER_AUTOLINK_RANGE_TILES = 6;
export const WAVE54_POWER_AUTOLINK_GUIDANCE =
  'Auto-links within 6 tiles of batteries/conduits.';

export type Wave54TileClarityCategory =
  | 'power'
  | 'production'
  | 'armory'
  | 'schoolhouse'
  | 'defense'
  | 'medical'
  | 'depot'
  | 'starship'
  | 'comfort';

export type Wave54PowerLinkState = 'connected' | 'bridged' | 'needs_conduit' | 'no_partner';

export interface Wave54TilePowerClarityDetail {
  structureKind: 'generator' | 'battery' | 'conduit' | 'switch';
  partnerKind: 'battery' | 'generator' | 'grid';
  partnerLabel: 'Battery' | 'Generator' | 'Power Node';
  nearestDistanceTiles: number | null;
  autolinkRangeTiles: number;
  connected: boolean;
  bridgedByConduit: boolean;
  linkState: Wave54PowerLinkState;
  statusBadge: string;
  distanceLabel: string;
  guidance: string;
  outputLabel: string;
}

export interface Wave54TilePowerAndRoleClarityViewModel {
  tx: number;
  ty: number;
  structureType: string;
  title: string;
  category: Wave54TileClarityCategory;
  roleBadge: string;
  statLabel: string;
  guidance: string;
  tone: 'good' | 'warn' | 'info';
  power: Wave54TilePowerClarityDetail | null;
}

const WAVE54_POWER_GENERATOR_TYPES: ReadonlySet<string> = new Set([
  'solar',
  'solar_panel',
  'wind_turbine',
  'wood_generator',
  'chemfuel_generator',
  'watermill_generator',
  'geothermal_gen',
  'geothermal_generator',
  'vanometric_cell',
  'zero_point_gen',
]);

const WAVE54_POWER_RELAY_TYPES: ReadonlySet<string> = new Set([
  'power_conduit',
  'power_switch',
]);

const WAVE54_POWER_OUTPUT_LABELS: Readonly<Record<string, { title: string; output: string }>> = {
  solar: { title: 'Solar Panel', output: '+420W Daytime Solar' },
  solar_panel: { title: 'Solar Panel', output: '+420W Daytime Solar' },
  battery: { title: 'Power Battery', output: '600 Wh · 320W Reserve' },
  wind_turbine: { title: 'Wind Turbine', output: 'Up to +2,300W Wind' },
  wood_generator: { title: 'Wood-Fired Generator', output: '+1,000W · 22 Wood/day' },
  chemfuel_generator: { title: 'Chemfuel Generator', output: '+1,000W · 4.5 Chemfuel/day' },
  watermill_generator: { title: 'Watermill Generator', output: '+1,100W Steady River' },
  geothermal_gen: { title: 'Geothermal Generator', output: '+3,600W Steady Geyser' },
  geothermal_generator: { title: 'Geothermal Generator', output: '+3,600W Steady Geyser' },
  vanometric_cell: { title: 'Vanometric Power Cell', output: '+1,000W Relic Power' },
  zero_point_gen: { title: 'Zero-Point Reactor', output: '+5,000W Clean Power · 0 Fuel' },
  power_conduit: { title: 'Power Conduit', output: '6-Tile Power Relay' },
  power_switch: { title: 'Power Switch', output: 'Load Shedding Breaker' },
};

interface Wave54RoleSpec {
  category: Wave54TileClarityCategory;
  title?: string;
  roleBadge: string;
  statLabel: string;
  guidance: string;
  tone: 'good' | 'warn' | 'info';
}

const WAVE54_STRUCTURE_ROLE_SPECS: Readonly<Record<string, Wave54RoleSpec>> = {
  // Defense & Cover
  sandbag: {
    category: 'defense',
    title: 'Sandbags',
    roleBadge: '55% Cover',
    statLabel: '55% cover · 75% wall peek beside corners',
    guidance:
      'Grants 55% ballistic cover to defenders behind it; pair with corner walls for 75% wall peek.',
    tone: 'good',
  },
  wood_wall: {
    category: 'defense',
    title: 'Wood Wall',
    roleBadge: '75% Wall Peek',
    statLabel: '75% wall peek · Encloses rooms & corners',
    guidance:
      'Defenders leaning around corners gain 75% wall peek cover (vs 55% cover behind sandbags).',
    tone: 'info',
  },
  stone_wall: {
    category: 'defense',
    title: 'Stone Wall',
    roleBadge: '75% Wall Peek',
    statLabel: '75% wall peek · Fireproof Blast Shield',
    guidance:
      'Grants 75% wall peek cover and separates nearby turrets to prevent chain explosions.',
    tone: 'good',
  },
  steel_wall: {
    category: 'defense',
    title: 'Steel Wall',
    roleBadge: '75% Wall Peek',
    statLabel: '75% wall peek · Reinforced Bastion Wall',
    guidance:
      'High-HP bastion wall granting 75% wall peek cover and blast shielding for turrets.',
    tone: 'good',
  },
  plasteel_wall: {
    category: 'defense',
    title: 'Plasteel Wall',
    roleBadge: '75% Wall Peek',
    statLabel: '75% wall peek · Citadel Blast Armor',
    guidance:
      'Top-tier fortification granting 75% wall peek cover and maximum siege durability.',
    tone: 'good',
  },
  bio_alloy_wall: {
    category: 'defense',
    title: 'Bio-Alloy Citadel Wall',
    roleBadge: '75% Wall Peek · +3 HP/s',
    statLabel: '75% wall peek · Self-Healing (+3 HP/s)',
    guidance:
      'Provides 75% wall peek cover and self-heals +3 HP/s whenever not burning.',
    tone: 'good',
  },
  turret: {
    category: 'defense',
    title: 'Auto-Turret',
    roleBadge: '150W Auto-Turret',
    statLabel: '150W Automated Fire · 35% cover · Space 3+ tiles',
    guidance:
      'Auto-fires on raiders while powered; pair with 55% cover sandbags or 75% wall peek corners and blast walls.',
    tone: 'info',
  },
  mini_turret: {
    category: 'defense',
    title: 'Mini-Turret',
    roleBadge: 'Automated Defense',
    statLabel: 'Automated Perimeter Fire · 35% cover · Space 3+ tiles',
    guidance:
      'Fires automatically at approaching raiders; separate close turrets with a blast wall.',
    tone: 'info',
  },
  autocannon_turret: {
    category: 'defense',
    title: 'Autocannon Turret',
    roleBadge: 'Heavy Auto-Turret',
    statLabel: 'Heavy Autocannon Fire · 40% cover · Space 3+ tiles',
    guidance:
      'High-impact perimeter gun; keep blast walls between nearby turrets to prevent chain blasts.',
    tone: 'info',
  },
  uranium_slug_turret: {
    category: 'defense',
    title: 'Uranium Slug Turret',
    roleBadge: 'Long-Range Turret',
    statLabel: 'Armor-Piercing Slug Fire · 40% cover · Space 3+ tiles',
    guidance:
      'Long-range anti-armor turret; keep clear firing lanes and blast-wall separation.',
    tone: 'info',
  },
  mortar: {
    category: 'defense',
    title: 'Mortar Artillery',
    roleBadge: '0W Siege Artillery',
    statLabel: '26-Tile Explosive Shells · 0W Solar-Flare Safe · 40% cover',
    guidance:
      'Fires indirect explosive shells across 26 tiles with zero power draw, even during solar flares.',
    tone: 'good',
  },
  mortar_battery: {
    category: 'defense',
    title: 'Mortar Artillery',
    roleBadge: '0W Siege Artillery',
    statLabel: '26-Tile Explosive Shells · 0W Solar-Flare Safe · 40% cover',
    guidance:
      'Fires indirect explosive shells across 26 tiles with zero power draw.',
    tone: 'good',
  },
  spike_trap: {
    category: 'defense',
    title: 'Spike Trap',
    roleBadge: 'Chokepoint Trap',
    statLabel: '42 Damage + Heavy Bleed · 0W Concealed',
    guidance:
      'Place in narrow corridors and doorway approaches to wound raiders before contact.',
    tone: 'info',
  },

  // Armor & Weapon Crafting Stations
  forge: {
    category: 'armory',
    title: 'Charcoal Forge',
    roleBadge: 'Crafts Armor & Helmets',
    statLabel: 'Crafts Armor & Helmets · Steel Tools & Blades (0W)',
    guidance:
      'Non-electric smithy crafting armor, helmets, and steel tools; links with up to 2 Tool Cabinets (+24% speed).',
    tone: 'good',
  },
  machining_table: {
    category: 'armory',
    title: 'Machining Table',
    roleBadge: 'Crafts Armor & Weapons',
    statLabel: 'Crafts Armor & Helmets · Firearms & Precision Parts (150W)',
    guidance:
      'Electric lathe (150W) assembling firearms, armor plates, and precision components; links with Tool Cabinets (+24%).',
    tone: 'info',
  },
  xeno_forge: {
    category: 'armory',
    title: 'Xeno-Forge Foundry',
    roleBadge: 'Crafts Alien Arsenal',
    statLabel: 'Crafts Armor & Helmets · Alien Weapons & Exo-Armor (420W)',
    guidance:
      'Alien plasma foundry (420W) forging Phase-Lance Rifles, Plasma-Edge Glaives, and Adaptive Phase Exo-Armor.',
    tone: 'good',
  },
  sewing_table: {
    category: 'armory',
    title: 'Sewing Table',
    roleBadge: 'Crafts Armor & Coats',
    statLabel: 'Crafts Armor & Helmets · Protective Coats & Hoods (0W)',
    guidance:
      'Non-electric tailoring bench crafting insulated coats, protective hoods, and field gear from cloth.',
    tone: 'good',
  },
  armor_bench: {
    category: 'armory',
    title: 'Armor Bench',
    roleBadge: 'Crafts Armor & Helmets',
    statLabel: 'Crafts Armor & Helmets · Ballistic Gear Outfitting',
    guidance:
      'Outfits colony defenders with ballistic vests, coats, and steel or flak helmets.',
    tone: 'good',
  },
  weapons_bench: {
    category: 'armory',
    title: 'Weapons Bench',
    roleBadge: 'Crafts Weapons & Ammo',
    statLabel: 'Crafts Armor & Helmets · Firearms & Melee Weapons',
    guidance:
      'Equips colonists with ranged firearms and forged melee weapons for perimeter defense.',
    tone: 'good',
  },

  // Production Benches & Industrial Facilities
  fabrication_bench: {
    category: 'production',
    title: 'Fabrication Bench',
    roleBadge: '10 Steel → 1 Component',
    statLabel: 'Crafts Precision Components (10 Steel → 1 Component · 250W)',
    guidance:
      'Electric CNC fabricator (250W) keeping mature colonies supplied with precision components.',
    tone: 'info',
  },
  electric_smelter: {
    category: 'production',
    title: 'Electric Smelter',
    roleBadge: '+8 Steel / Batch',
    statLabel: 'Smelts Stone & Scrap into Steel (+8 Steel · 175W)',
    guidance:
      'Electric furnace (175W) converting stone slag and surplus weapons into usable Steel.',
    tone: 'info',
  },
  deep_drill: {
    category: 'production',
    title: 'Deep Drill',
    roleBadge: '+8 Steel · +6 Stone/day',
    statLabel: 'Deep-Core Ore Extraction (+8 Steel, +6 Stone/day · 200W)',
    guidance:
      'Powered subsurface drill (200W) extracting underground Steel and Stone veins steadily.',
    tone: 'info',
  },
  biofuel_refinery: {
    category: 'production',
    title: 'Biofuel Refinery',
    roleBadge: '+8 Chemfuel / Batch',
    statLabel: 'Refines Timber or Food into Chemfuel (+8 Chemfuel · 170W)',
    guidance:
      'Electric distillery (170W) turning Wood or Raw Food into steady Chemfuel for generators and trade.',
    tone: 'info',
  },
  nutrient_paste: {
    category: 'production',
    title: 'Nutrient Paste Dispenser',
    roleBadge: '2× Food Efficiency',
    statLabel: 'Dispenses 4 Paste Meals from 4 Raw Food (200W)',
    guidance:
      'High-efficiency electric hopper (200W) doubling colony food stretch during tight harvests.',
    tone: 'info',
  },
  synth_kitchen: {
    category: 'production',
    title: 'Molecular Synth-Kitchen',
    roleBadge: '10 Food → 14 Meals',
    statLabel: 'Synthesizes 14 Meals from 10 Raw Food (Zero Waste · 260W)',
    guidance:
      'Alien nutrient synthesizer (260W) producing 14 high-nutrition meals per 10 Raw Food.',
    tone: 'good',
  },
  brewery: {
    category: 'production',
    title: 'Brewery & Barrel',
    roleBadge: 'Brews Frontier Ale',
    statLabel: 'Brews Frontier Ale (+4 Mood & Tavern Silver · 0W)',
    guidance:
      'Non-electric mash kettle brewing Frontier Ale from Raw Food and Wood with zero power draw.',
    tone: 'good',
  },
  butcher_table: {
    category: 'production',
    title: 'Butcher Table',
    roleBadge: '+25% Hunt Meat Yield',
    statLabel: 'Boosts Hunted Wildlife Meat Yield +25% (0W)',
    guidance:
      'Non-electric butcher block increasing Raw Food yields from every wildlife hunt.',
    tone: 'good',
  },
  hydroponics_basin: {
    category: 'production',
    title: 'Hydroponics Basin',
    roleBadge: 'Year-Round Indoor Food',
    statLabel: 'Indoor Raw Food Harvest (70W · +35% with Sun Lamp)',
    guidance:
      'Powered indoor grow trough (70W) producing crops even through winter frost or heatwaves.',
    tone: 'good',
  },
  sun_lamp: {
    category: 'production',
    title: 'Sun Lamp',
    roleBadge: '+35% Hydroponics',
    statLabel: 'Daytime +35% Hydroponics Boost (350W Day · 0W Night)',
    guidance:
      'Draws 350W from 06:00 to 20:00 and sleeps at 0W overnight; boosts basins within 4 tiles.',
    tone: 'info',
  },
  drug_lab: {
    category: 'production',
    title: 'Drug Lab',
    roleBadge: '+2 Medicine / Batch',
    statLabel: 'Synthesizes +2 Field Medicine per Batch (0W)',
    guidance:
      'Non-electric apothecary bench synthesizing field medicine with zero electrical breakdowns.',
    tone: 'good',
  },
  art_bench: {
    category: 'production',
    title: 'Art Bench',
    roleBadge: 'Carves Sculptures',
    statLabel: 'Carves Frontier Sculptures (+Beauty, +Mood & Silver · 0W)',
    guidance:
      'Non-electric sculptor bench creating permanent colony beauty and high-value trade art.',
    tone: 'good',
  },
  stonecutter: {
    category: 'production',
    title: "Stonecutter's Table",
    roleBadge: 'Cuts Masonry Blocks',
    statLabel: 'Cuts Stone Blocks for Fireproof Walls & Floors (0W)',
    guidance:
      'Non-electric masonry bench (0W); links with up to 2 Tool Cabinets (+24% work speed).',
    tone: 'good',
  },
  tool_cabinet: {
    category: 'production',
    title: 'Tool Cabinet',
    roleBadge: '+12% Workshop Speed',
    statLabel: 'Passive +12% Work Speed within 5 Tiles (Max 2 = +24% · 0W)',
    guidance:
      'Place within 5 tiles of workshops to accelerate crafting with zero power draw.',
    tone: 'good',
  },
  multi_analyzer: {
    category: 'production',
    title: 'Multi-Analyzer',
    roleBadge: '+20% Research Speed',
    statLabel: 'Links to Research & Xeno Labs within 5 Tiles (+20% · 120W)',
    guidance:
      'Powered research pedestal (120W) accelerating linked Research Desks and Xeno-Decoding Labs.',
    tone: 'info',
  },
  xeno_lab: {
    category: 'production',
    title: 'Xeno-Decoding Lab',
    roleBadge: 'Decodes Alien Tech',
    statLabel: 'Decodes Alien Salvage into Endgame Blueprints (300W)',
    guidance:
      'High-tech xeno chamber (300W) unlocking alien weapons, androids, and zero-point reactors.',
    tone: 'info',
  },
  android_cradle: {
    category: 'production',
    title: 'Android Ascension Cradle',
    roleBadge: 'Xeno-Android Upgrade',
    statLabel: 'Ascends Adult Colonists into Xeno-Androids (+28% Work · 480W)',
    guidance:
      'Cybernetic ascension bay (480W) granting climate immunity, zero bleeding, and +28% efficiency.',
    tone: 'info',
  },
  dream_dome: {
    category: 'production',
    title: 'Holographic Dream-Dome',
    roleBadge: 'Colony Morale Aura',
    statLabel: 'Projects Colony-Wide Morale & Joy Starscapes (320W)',
    guidance:
      'Immersive holographic pavilion (320W) raising recreation and morale across the colony.',
    tone: 'good',
  },
  grav_pad: {
    category: 'production',
    title: 'Anti-Grav Skimmer Pad',
    roleBadge: 'Rapid Skimmer Launch',
    statLabel: 'Accelerates Caravans & Strike Launches (250W)',
    guidance:
      'Powered launchpad (250W) speeding up frontier expeditions and offensive strike squads.',
    tone: 'info',
  },
  phase_gate: {
    category: 'production',
    title: 'Phase-Gate Teleporter',
    roleBadge: 'Instant Logistics',
    statLabel: 'Spatial Logistics & Rapid Deployment Relay (400W)',
    guidance:
      'Powered relay archway (400W) boosting colony logistics and expedition turnaround.',
    tone: 'good',
  },
  loom: {
    category: 'production',
    title: 'Weaving Loom',
    roleBadge: 'Weaves Cloth',
    statLabel: 'Weaves Plant Fiber into Cloth for Apparel (0W)',
    guidance:
      'Non-electric loom supplying woven cloth to Sewing Tables for coats and protective gear.',
    tone: 'good',
  },
  mill: {
    category: 'production',
    title: 'Grain Mill',
    roleBadge: 'Mills Flour & Bread',
    statLabel: 'Mills Raw Food into Flour & Travel Bread (0W)',
    guidance:
      'Non-electric grain mill producing durable travel rations for expeditions and caravans.',
    tone: 'good',
  },
  herb_bench: {
    category: 'production',
    title: 'Herbalist Bench',
    roleBadge: 'Crafts Bandages',
    statLabel: 'Turns Herbs & Fiber into Infirmary Bandages (0W)',
    guidance:
      'Non-electric herbalist station keeping the colony infirmary stocked with bandages.',
    tone: 'good',
  },
  research_bench: {
    category: 'production',
    title: 'Research Desk',
    roleBadge: 'Unlocks Tech Tree',
    statLabel: 'Researches Colony Tech (+35% Powered · +20% Analyzer)',
    guidance:
      'Works at 0W or draws 80W when powered for faster research; link a Multi-Analyzer within 5 tiles.',
    tone: 'info',
  },
  irrigator: {
    category: 'production',
    title: 'Irrigation Tank',
    roleBadge: '+35% Crop Growth',
    statLabel: 'Boosts Crop Growth +35% within 5 Tiles (0W)',
    guidance:
      'Gravity-fed water tank accelerating nearby farm plots with zero power needed.',
    tone: 'good',
  },
  stove: {
    category: 'production',
    title: 'Electric Stove',
    roleBadge: '2× Cooking Speed',
    statLabel: 'Cooks Fine Meals 2× Faster when Powered (140W)',
    guidance:
      'Draws 140W when cooking; pair with batteries so kitchen stays online overnight.',
    tone: 'info',
  },
  med_bed: {
    category: 'medical',
    title: 'Medical Bed',
    roleBadge: '1.45×–1.74× Bed Rest',
    statLabel: 'Clinical Healing Bed (+20% with Vitals Monitor or Analyzer)',
    guidance:
      'Accelerates injury recovery and immunity; place a Vitals Monitor or Multi-Analyzer within 2 tiles.',
    tone: 'good',
  },
  hospital_bed: {
    category: 'medical',
    title: 'Hospital Bed',
    roleBadge: '1.45×–1.74× Bed Rest',
    statLabel: 'Clinical Healing Bed (+20% with Vitals Monitor)',
    guidance:
      'Supports mandatory multi-day bed rest and surgery recovery with higher survival odds.',
    tone: 'good',
  },
  shelf: {
    category: 'depot',
    title: 'Storage Shelf',
    roleBadge: 'Protected Storage',
    statLabel: 'Organizes Coats, Helmets, Weapons & Supplies (+3 Beauty)',
    guidance:
      'Place inside an enclosed room to shield stored gear and meals from outdoor weather decay.',
    tone: 'info',
  },
};

function formatWave54TileDistance(dist: number): string {
  const rounded =
    Math.abs(dist - Math.round(dist)) < 0.05
      ? Math.round(dist)
      : Math.round(dist * 10) / 10;
  return `${rounded} ${rounded === 1 ? 'tile' : 'tiles'}`;
}

function sanitizeWave54PlainEnglish(raw: string, fallback: string): string {
  const cleaned = raw
    .replace(/\b([a-z0-9]+_[a-z0-9_]+)\b/gi, (token) =>
      token
        .split('_')
        .filter(Boolean)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1).toLowerCase())
        .join(' ')
    )
    .replace(/\s+/g, ' ')
    .trim();
  return cleaned || fallback;
}

function isWave54PowerNodeActive(tile: Tile): boolean {
  const st = tile.structure;
  if (!st) return false;
  if (typeof st.hp === 'number' && st.hp <= 0) return false;
  if ((tile.fire ?? 0) > 0) return false;
  if (tile.designation === 'deconstruct') return false;
  return true;
}

interface Wave54PowerNodePoint {
  x: number;
  y: number;
  kind: 'generator' | 'battery' | 'relay';
}

function isWave54BridgedByConduit(
  startX: number,
  startY: number,
  relays: readonly Wave54PowerNodePoint[],
  targets: readonly Wave54PowerNodePoint[]
): boolean {
  if (relays.length === 0 || targets.length === 0) return false;
  const maxHop = WAVE54_POWER_AUTOLINK_RANGE_TILES + 1e-6;
  const visited = new Set<number>();
  const queue: number[] = [];

  for (let i = 0; i < relays.length; i += 1) {
    const relay = relays[i];
    if (Math.hypot(relay.x - startX, relay.y - startY) <= maxHop) {
      visited.add(i);
      queue.push(i);
    }
  }

  let head = 0;
  while (head < queue.length) {
    const idx = queue[head];
    head += 1;
    const cur = relays[idx];

    for (let t = 0; t < targets.length; t += 1) {
      const target = targets[t];
      if (Math.hypot(cur.x - target.x, cur.y - target.y) <= maxHop) {
        return true;
      }
    }

    for (let j = 0; j < relays.length; j += 1) {
      if (visited.has(j)) continue;
      const next = relays[j];
      if (Math.hypot(cur.x - next.x, cur.y - next.y) <= maxHop) {
        visited.add(j);
        queue.push(j);
      }
    }
  }

  return false;
}

/**
 * Pure zero-mutation Wave 54 helper giving mobile players instant 1-glance clarity
 * inside TileContextCard:
 * - Power generators, batteries & conduits: exact nearest battery/generator distance,
 *   Connected (<= 6 tiles or bridged by conduit) vs Needs Conduit (> 6 tiles), and
 *   clear 1-sentence guidance ("Auto-links within 6 tiles of batteries/conduits.").
 * - Production benches, armor/weapon stations, school desks & defense cover/turrets:
 *   plain-English output/cover stats with zero raw snake_case leaks.
 */
export function buildWave54TilePowerAndRoleClarity(
  state: GameState,
  tx: number,
  ty: number
): Wave54TilePowerAndRoleClarityViewModel | null {
  if (!isValidGrid(state)) return null;
  if (!Number.isInteger(tx) || !Number.isInteger(ty)) return null;
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return null;

  const tile = state.tiles[ty]?.[tx];
  if (!tile) return null;

  const stType = (tile.structure?.type as string | undefined) ?? null;

  // 1. Power generators, batteries, conduits & switches
  if (
    stType &&
    (WAVE54_POWER_GENERATOR_TYPES.has(stType) ||
      stType === 'battery' ||
      WAVE54_POWER_RELAY_TYPES.has(stType))
  ) {
    const isGenerator = WAVE54_POWER_GENERATOR_TYPES.has(stType);
    const isBattery = stType === 'battery';
    const isConduit = stType === 'power_conduit';
    const structureKind: Wave54TilePowerClarityDetail['structureKind'] = isGenerator
      ? 'generator'
      : isBattery
        ? 'battery'
        : isConduit
          ? 'conduit'
          : 'switch';

    const generators: Wave54PowerNodePoint[] = [];
    const batteries: Wave54PowerNodePoint[] = [];
    const relays: Wave54PowerNodePoint[] = [];

    for (let y = 0; y < state.height; y += 1) {
      const row = state.tiles[y];
      if (!row) continue;
      for (let x = 0; x < state.width; x += 1) {
        if (x === tx && y === ty) continue;
        const other = row[x];
        if (!other || !isWave54PowerNodeActive(other)) continue;
        const otherType = other.structure?.type as string | undefined;
        if (!otherType) continue;
        if (WAVE54_POWER_GENERATOR_TYPES.has(otherType)) {
          generators.push({ x, y, kind: 'generator' });
        } else if (otherType === 'battery') {
          batteries.push({ x, y, kind: 'battery' });
        } else if (WAVE54_POWER_RELAY_TYPES.has(otherType)) {
          relays.push({ x, y, kind: 'relay' });
        }
      }
    }

    const powerMeta = WAVE54_POWER_OUTPUT_LABELS[stType] ?? {
      title: sanitizeWave54PlainEnglish(stType, 'Power Unit'),
      output: 'Colony Power Grid',
    };
    const canonicalDef =
      stType in STRUCTURES ? STRUCTURES[stType as StructureType] : undefined;
    const title = sanitizeWave54PlainEnglish(canonicalDef?.name ?? powerMeta.title, powerMeta.title);
    const outputLabel = powerMeta.output;

    const findNearestDist = (nodes: readonly Wave54PowerNodePoint[]): number | null => {
      let best = Infinity;
      for (let i = 0; i < nodes.length; i += 1) {
        const d = Math.hypot(nodes[i].x - tx, nodes[i].y - ty);
        if (d < best) best = d;
      }
      return Number.isFinite(best) ? Math.round(best * 10) / 10 : null;
    };

    if (isGenerator || isBattery) {
      const partnerKind: 'battery' | 'generator' = isGenerator ? 'battery' : 'generator';
      const partnerLabel: 'Battery' | 'Generator' = isGenerator ? 'Battery' : 'Generator';
      const targets = isGenerator ? batteries : generators;
      const nearestDistanceTiles = findNearestDist(targets);
      const directConnected =
        nearestDistanceTiles !== null &&
        nearestDistanceTiles <= WAVE54_POWER_AUTOLINK_RANGE_TILES + 1e-6;
      const bridgedByConduit =
        !directConnected &&
        nearestDistanceTiles !== null &&
        isWave54BridgedByConduit(tx, ty, relays, targets);
      const connected = directConnected || bridgedByConduit;

      let linkState: Wave54PowerLinkState;
      let statusBadge: string;
      let distanceLabel: string;
      let guidance: string;
      let tone: 'good' | 'warn' | 'info';

      if (nearestDistanceTiles === null) {
        linkState = 'no_partner';
        if (stType === 'zero_point_gen') {
          statusBadge = 'Connected (+5,000W Direct)';
          distanceLabel = 'No battery built yet · +5,000W clean power active';
          guidance = `${WAVE54_POWER_AUTOLINK_GUIDANCE} Outputs +5,000W continuously with zero fuel.`;
          tone = 'good';
        } else {
          statusBadge = isGenerator ? 'No Battery Built' : 'No Generator Built';
          distanceLabel = isGenerator
            ? 'No battery built yet (place within 6 tiles)'
            : 'No generator built yet (place within 6 tiles)';
          guidance = `${WAVE54_POWER_AUTOLINK_GUIDANCE} Place a ${partnerLabel.toLowerCase()} within 6 tiles to complete the link.`;
          tone = 'warn';
        }
      } else if (directConnected) {
        linkState = 'connected';
        const distText = formatWave54TileDistance(nearestDistanceTiles);
        statusBadge = 'Connected';
        distanceLabel = `Nearest ${partnerLabel}: ${distText} (<= 6 tiles)`;
        guidance = WAVE54_POWER_AUTOLINK_GUIDANCE;
        tone = 'good';
      } else if (bridgedByConduit) {
        linkState = 'bridged';
        const distText = formatWave54TileDistance(nearestDistanceTiles);
        statusBadge = 'Connected (Conduit Bridge)';
        distanceLabel = `Nearest ${partnerLabel}: ${distText} (Bridged by Conduit)`;
        guidance = `${WAVE54_POWER_AUTOLINK_GUIDANCE} Conduit relay bridges this ${distText} span cleanly.`;
        tone = 'good';
      } else {
        linkState = 'needs_conduit';
        const distText = formatWave54TileDistance(nearestDistanceTiles);
        statusBadge = 'Needs Conduit (> 6 tiles)';
        distanceLabel = `Nearest ${partnerLabel}: ${distText} (> 6 tiles)`;
        guidance = `${WAVE54_POWER_AUTOLINK_GUIDANCE} Build a conduit relay to bridge ${distText}.`;
        tone = 'warn';
      }

      const effectiveConnected = connected || stType === 'zero_point_gen';
      return {
        tx,
        ty,
        structureType: stType,
        title,
        category: 'power',
        roleBadge: statusBadge,
        statLabel: `${title} · ${outputLabel}`,
        guidance,
        tone,
        power: {
          structureKind,
          partnerKind,
          partnerLabel,
          nearestDistanceTiles,
          autolinkRangeTiles: WAVE54_POWER_AUTOLINK_RANGE_TILES,
          connected: effectiveConnected,
          bridgedByConduit,
          linkState,
          statusBadge,
          distanceLabel,
          guidance,
          outputLabel,
        },
      };
    }

    // Power Conduit or Power Switch
    const allPowerEndpoints = [...generators, ...batteries];
    const nearestGenDist = findNearestDist(generators);
    const nearestBatDist = findNearestDist(batteries);
    const nearestDistanceTiles = findNearestDist(allPowerEndpoints);
    const reachesGen =
      (nearestGenDist !== null && nearestGenDist <= WAVE54_POWER_AUTOLINK_RANGE_TILES + 1e-6) ||
      isWave54BridgedByConduit(tx, ty, relays, generators);
    const reachesBat =
      (nearestBatDist !== null && nearestBatDist <= WAVE54_POWER_AUTOLINK_RANGE_TILES + 1e-6) ||
      isWave54BridgedByConduit(tx, ty, relays, batteries);
    const directNear =
      nearestDistanceTiles !== null &&
      nearestDistanceTiles <= WAVE54_POWER_AUTOLINK_RANGE_TILES + 1e-6;
    const bridgedByConduit = reachesGen && reachesBat;
    const connected = directNear || bridgedByConduit || reachesGen || reachesBat;

    const linkState: Wave54PowerLinkState =
      nearestDistanceTiles === null
        ? 'no_partner'
        : bridgedByConduit
          ? 'bridged'
          : connected
            ? 'connected'
            : 'needs_conduit';
    const statusBadge =
      linkState === 'bridged'
        ? 'Connected (Bridging Grid)'
        : linkState === 'connected'
          ? 'Connected'
          : linkState === 'needs_conduit'
            ? 'Needs Conduit (> 6 tiles)'
            : 'Awaiting Power Node';
    const distText =
      nearestDistanceTiles !== null ? formatWave54TileDistance(nearestDistanceTiles) : null;
    const distanceLabel =
      distText !== null
        ? `Nearest Power Node: ${distText} (${connected ? '<= 6 tiles' : '> 6 tiles'})`
        : 'No generator or battery built yet';
    const guidance = WAVE54_POWER_AUTOLINK_GUIDANCE;
    const tone: 'good' | 'warn' | 'info' = connected ? 'good' : 'warn';

    return {
      tx,
      ty,
      structureType: stType,
      title,
      category: 'power',
      roleBadge: statusBadge,
      statLabel: `${title} · ${outputLabel}`,
      guidance,
      tone,
      power: {
        structureKind,
        partnerKind: 'grid',
        partnerLabel: 'Power Node',
        nearestDistanceTiles,
        autolinkRangeTiles: WAVE54_POWER_AUTOLINK_RANGE_TILES,
        connected,
        bridgedByConduit,
        linkState,
        statusBadge,
        distanceLabel,
        guidance,
        outputLabel,
      },
    };
  }

  // 2. Indoor Children's Schoolhouse Desk
  if (stType === 'school_desk') {
    const indoors = isTileIndoors(state, tx, ty);
    return {
      tx,
      ty,
      structureType: 'school_desk',
      title: "Children's School & Play Desk",
      category: 'schoolhouse',
      roleBadge: indoors ? 'Indoor Schoolhouse +8%/day' : 'Needs Walls & Door',
      statLabel: indoors
        ? 'Indoor Schoolhouse +8%/day · Sheltered Playroom'
        : 'Indoor Schoolhouse +8%/day once enclosed indoors',
      guidance: indoors
        ? 'Enrolled colony children study safely indoors (+8%/day schooling) in any weather.'
        : 'Enclose with walls and a door to activate Indoor Schoolhouse +8%/day schooling.',
      tone: indoors ? 'good' : 'warn',
      power: null,
    };
  }

  // 3. Modular Starship Modules
  if (stType && SHIP_MODULE_TYPES.has(stType)) {
    const def = STRUCTURES[stType as ShipModuleType];
    return {
      tx,
      ty,
      structureType: stType,
      title: sanitizeWave54PlainEnglish(
        def?.name ?? SHIP_MODULE_FALLBACK_TITLES[stType as ShipModuleType],
        'Starship Module'
      ),
      category: 'starship',
      roleBadge: 'Orbital Launch Module',
      statLabel: 'Modular Starship Hull · Connect orthogonally to Ship Reactor',
      guidance:
        'Connect Reactor, Beams, Thrusters, AI Core, and Caskets orthogonally with +200W grid power to launch.',
      tone: 'info',
      power: null,
    };
  }

  // 4. Production benches, armor/weapon stations, defense turrets/cover & medical beds
  if (stType && WAVE54_STRUCTURE_ROLE_SPECS[stType]) {
    const spec = WAVE54_STRUCTURE_ROLE_SPECS[stType];
    const def = stType in STRUCTURES ? STRUCTURES[stType as StructureType] : undefined;
    const title = sanitizeWave54PlainEnglish(
      spec.title ?? def?.name ?? stType,
      'Colony Structure'
    );
    return {
      tx,
      ty,
      structureType: stType,
      title,
      category: spec.category,
      roleBadge: spec.roleBadge,
      statLabel: spec.statLabel,
      guidance: spec.guidance,
      tone: spec.tone,
      power: null,
    };
  }

  // 5. Wave 36 RimWorld placed structures (double_bed, royal_bed, autodoor, passive_cooler, chess_table, billiards_table)
  const wave36 = buildWave36StructuresTempViewModel(state, tx, ty);
  if (wave36 && wave36.inspectedPlacement) {
    const p = wave36.inspectedPlacement;
    const statLabel = wave36.autodoor
      ? `Autodoor Speed: ${wave36.autodoor.openSpeedMultiplier}× (${wave36.autodoor.powerDrawW}W)`
      : wave36.passiveCooler
        ? `Passive Cooling ${wave36.passiveCooler.coolingDeltaC}°C · ${wave36.passiveCooler.fuelPct}% Wood Fuel`
        : wave36.recreation
          ? `${wave36.recreation.recreationKindLabel} · Trains ${wave36.recreation.trainedSkillLabel}`
          : wave36.roomComfort && wave36.roomComfort.totalComfortPct > 0
            ? `${wave36.roomComfort.totalComfortPct}% Room Comfort · Max-1 Dresser & End Table Links`
            : sanitizeWave54PlainEnglish(p.description, p.title);
    return {
      tx,
      ty,
      structureType: p.id,
      title: sanitizeWave54PlainEnglish(p.title, 'Colony Furniture'),
      category: 'comfort',
      roleBadge: sanitizeWave54PlainEnglish(p.categoryLabel, 'Colony Fixture'),
      statLabel,
      guidance: sanitizeWave54PlainEnglish(p.description, 'Improves colony comfort and daily life.'),
      tone: 'info',
      power: null,
    };
  }

  // 6. Open stockpile depot fallback
  if (tile.zone === 'stockpile') {
    return {
      tx,
      ty,
      structureType: 'stockpile',
      title: 'Supply Stockpile',
      category: 'depot',
      roleBadge: isTileIndoors(state, tx, ty) ? 'Indoor Depot' : 'Open Stockpile',
      statLabel: isTileIndoors(state, tx, ty)
        ? 'Indoor Supply Storage · Protected from Weather'
        : 'Outdoor Stockpile · Move indoors to prevent decay',
      guidance:
        'Build walls, a door, and Storage Shelves to shield colony gear and food from weather.',
      tone: isTileIndoors(state, tx, ty) ? 'good' : 'warn',
      power: null,
    };
  }

  return null;
}

// ============================================================================
// Wave 62 Track 2: 1-Tap RimWorld 7-Tier Room Impressiveness & Masterwork Engraving
// Pure zero-mutation view-model backed strictly by rimworldMoodMental &
// rimworldMedicalQuality (zero runtime-bridge imports, sparse-legacy safe).
// ============================================================================

type Wave62TileAugmentedState = GameState & {
  livingExpansion?: {
    rimworldMedQual?: unknown;
    rimworldMoodMental?: unknown;
    structuresTemp?: StructuresTempState;
    [key: string]: unknown;
  };
};

export interface Wave62RoomImpressivenessVm {
  roomId: string;
  roomName: string;
  role: RoomRole;
  roleLabel: string;
  roomCategoryLabel: string;
  tier: RoomImpressivenessTier;
  tierLabel: string;
  tierIndex: number;
  tierRankLabel: string;
  score: number;
  areaTiles: number;
  wealthSilver: number;
  beautyValue: number;
  cleanlinessValue: number;
  filthyTileCount: number;
  subscores: {
    spacePct: number;
    wealthPct: number;
    beautyPct: number;
    cleanlinessPct: number;
  };
  bottleneckFactor: RoomStatFactor;
  bottleneckLabel: string;
  dampedByBottleneck: boolean;
  filthBottleneckActive: boolean;
  bottleneckAlert: string | null;
  moodDelta: number;
  workSpeedBonusPct: number;
  joyGainBonusPct: number;
  medicalTendBonusPct: number;
  immunityGainBonusPct: number;
  royalPrestigeBonus: number;
  thoughtLabel: string;
  activeBonusBadges: string[];
  summary: string;
}

export interface Wave62TileEngravingVm {
  quality: CraftQualityTier;
  qualityLabel: string;
  itemName: string;
  categoryLabel: string;
  title: string;
  description: string;
  crafterName: string;
  commemoratedDay: number;
  beautyMultiplierLabel: string;
  marketValueSilver: number;
}

export interface Wave62TileRoomQualityViewModel {
  tx: number;
  ty: number;
  hasContext: boolean;
  headerTitle: string;
  room: Wave62RoomImpressivenessVm | null;
  engraving: Wave62TileEngravingVm | null;
}

function wave62TileSafeNum(value: unknown, fallback = 0): number {
  const n = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function wave62TilePlainEnglish(raw: unknown, fallback: string, maxLen = 160): string {
  const base = String(raw ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\b([a-z][a-z0-9]*(?:_[a-z0-9]+)+)\b/g, (token) =>
      token
        .split('_')
        .filter((part) => part.length > 0)
        .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
        .join(' ')
    )
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const clean = sanitizePlainEnglishLabel(base, fallback, maxLen);
  return clean || fallback;
}

function readWave62TileMedQualState(
  state: GameState | null | undefined
): RimworldMedicalQualityState | null {
  const host = state as Wave62TileAugmentedState | null | undefined;
  const candidate: unknown = host?.livingExpansion?.rimworldMedQual;
  if (!candidate) return null;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      return deserializeMedicalQualityFromSave(trimmed);
    } catch {
      return null;
    }
  }
  if (typeof candidate === 'object' && !Array.isArray(candidate)) {
    const obj = candidate as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const inner = obj.p;
      try {
        if (typeof inner === 'string') return deserializeMedicalQualityFromSave(inner);
        if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
          const rec = inner as Record<string, unknown>;
          if (Array.isArray(rec.artWorks)) return rec as unknown as RimworldMedicalQualityState;
          return deserializeMedicalQualityFromSave(JSON.stringify(rec));
        }
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.artWorks)) {
      return obj as unknown as RimworldMedicalQualityState;
    }
    if (Array.isArray(obj.ac) || Array.isArray(obj.aw) || Array.isArray(obj.st)) {
      try {
        return deserializeMedicalQualityFromSave(JSON.stringify(obj));
      } catch {
        return null;
      }
    }
  }
  return null;
}

function readWave62TileMoodMentalState(
  state: GameState | null | undefined
): RimworldMoodMentalState | null {
  const host = state as Wave62TileAugmentedState | null | undefined;
  const candidate: unknown = host?.livingExpansion?.rimworldMoodMental;
  if (!candidate) return null;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return null;
    try {
      return deserializeMoodMentalFromSave(trimmed);
    } catch {
      return null;
    }
  }
  if (typeof candidate === 'object' && !Array.isArray(candidate)) {
    const obj = candidate as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      const inner = obj.p;
      try {
        if (typeof inner === 'string') return deserializeMoodMentalFromSave(inner);
        if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
          const rec = inner as Record<string, unknown>;
          if (Array.isArray(rec.rooms)) return rec as unknown as RimworldMoodMentalState;
          return deserializeMoodMentalFromSave(rec);
        }
      } catch {
        return null;
      }
    }
    if (Array.isArray(obj.rooms)) {
      return obj as unknown as RimworldMoodMentalState;
    }
    if (Array.isArray(obj.co) || Array.isArray(obj.rm) || Array.isArray(obj.st)) {
      try {
        return deserializeMoodMentalFromSave(obj);
      } catch {
        return null;
      }
    }
  }
  return null;
}

const WAVE62_ROOM_BOUNDARY_TYPES: ReadonlySet<string> = new Set([
  'wood_wall',
  'stone_wall',
  'bio_alloy_wall',
  'door',
  'autodoor',
]);

const WAVE62_WALL_ONLY_TYPES: ReadonlySet<string> = new Set([
  'wood_wall',
  'stone_wall',
  'bio_alloy_wall',
]);

const WAVE62_WORKSHOP_STRUCTURE_TYPES: ReadonlySet<string> = new Set([
  'forge',
  'mill',
  'loom',
  'sewing_table',
  'herb_bench',
  'stonecutter',
  'machining_table',
  'butcher_table',
  'nutrient_paste',
  'brewery',
  'hydroponics_basin',
  'biofuel_refinery',
  'fabrication_bench',
  'electric_smelter',
  'deep_drill',
  'drug_lab',
  'art_bench',
  'research_bench',
  'multi_analyzer',
  'tool_cabinet',
  'xeno_lab',
  'xeno_forge',
  'android_cradle',
  'synth_kitchen',
  'school_desk',
  'armor_bench',
  'weapons_bench',
]);

function isWave62RoomBoundaryTile(tile: Tile | undefined): boolean {
  if (!tile) return true;
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return true;
  const stType = tile.structure?.type as string | undefined;
  return Boolean(stType && WAVE62_ROOM_BOUNDARY_TYPES.has(stType));
}

function normalizeWave62QualityTier(raw: unknown): CraftQualityTier | null {
  const s = String(raw ?? '').toLowerCase().trim();
  if (
    s === 'awful' ||
    s === 'poor' ||
    s === 'normal' ||
    s === 'good' ||
    s === 'excellent' ||
    s === 'masterwork' ||
    s === 'legendary'
  ) {
    return s;
  }
  return null;
}

function estimateWave62StructureValueAndBeauty(
  stType: string,
  quality: CraftQualityTier | null
): { wealth: number; beauty: number } {
  const qSpec = QUALITY_TIER_CATALOG[quality ?? 'normal'] ?? QUALITY_TIER_CATALOG.normal;
  let baseWealth = 95;
  let baseBeauty = 0.6;
  if (stType === 'royal_bed' || stType === 'throne') {
    baseWealth = 480;
    baseBeauty = 4.2;
  } else if (
    stType === 'sculpture' ||
    stType === 'grand_sculpture' ||
    stType === 'large_sculpture' ||
    stType === 'small_sculpture'
  ) {
    baseWealth = 360;
    baseBeauty = 5.5;
  } else if (stType === 'art_bench') {
    baseWealth = 260;
    baseBeauty = 2.6;
  } else if (stType === 'med_bed' || stType === 'hospital_bed' || stType === 'vitals_monitor') {
    baseWealth = 290;
    baseBeauty = 1.6;
  } else if (stType === 'double_bed' || stType === 'bed') {
    baseWealth = 180;
    baseBeauty = 1.4;
  } else if (stType === 'tavern_bar' || stType === 'hearth_cafe' || stType === 'dream_dome') {
    baseWealth = 320;
    baseBeauty = 3.2;
  } else if (
    stType === 'game_hall' ||
    stType === 'billiards_table' ||
    stType === 'chess_table' ||
    stType === 'horseshoe_pin'
  ) {
    baseWealth = 230;
    baseBeauty = 2.2;
  } else if (stType === 'table' || stType === 'dresser' || stType === 'end_table') {
    baseWealth = 140;
    baseBeauty = 1.4;
  } else if (stType === 'weapon_rack' || stType === 'shelf') {
    baseWealth = 170;
    baseBeauty = 1.1;
  } else if (WAVE62_WORKSHOP_STRUCTURE_TYPES.has(stType)) {
    baseWealth = 240;
    baseBeauty = 0.8;
  } else if (stType === 'lamp' || stType === 'heater' || stType === 'cooler') {
    baseWealth = 110;
    baseBeauty = 0.7;
  }

  return {
    wealth: Math.round(baseWealth * qSpec.marketValueMultiplier),
    beauty: baseBeauty * (stType.includes('sculpture') ? qSpec.statMultipliers.sculptureBeauty : qSpec.marketValueMultiplier),
  };
}

function resolveWave62TileCategoryForEngraving(stType: string): CraftItemCategory | null {
  const lower = stType.toLowerCase();
  if (lower.includes('sculpture') || lower === 'art_bench') return 'sculpture';
  if (lower.includes('bed')) return 'bed';
  if (lower === 'weapon_rack' || lower === 'weapons_bench' || lower === 'forge') return 'weapon';
  if (lower === 'armor_bench') return 'armor';
  if (lower === 'shelf' || lower === 'table' || lower === 'tavern_bar') return 'sculpture';
  return null;
}

function resolveWave62TileEngraving(
  state: GameState,
  tile: Tile,
  tx: number,
  ty: number,
  medQual: RimworldMedicalQualityState | null
): Wave62TileEngravingVm | null {
  const st = tile.structure;
  const stType = st ? String(st.type ?? '') : '';
  const host = state as Wave62TileAugmentedState;
  const placements = Array.isArray(host?.livingExpansion?.structuresTemp?.placements)
    ? host.livingExpansion!.structuresTemp!.placements
    : [];
  const placementAtTile = placements.find(
    (p) => p && p.hp > 0 && Math.floor(p.x) === tx && Math.floor(p.y) === ty
  );

  // Skip plain perimeter walls (including Reinforced Steel Citadel Wall) unless an explicit engraving exists
  const stRec = st as unknown as Record<string, unknown> | null;
  const explicitEngraving =
    stRec && stRec.engraving && typeof stRec.engraving === 'object'
      ? (stRec.engraving as Record<string, unknown>)
      : null;

  if (!explicitEngraving && stType && WAVE62_WALL_ONLY_TYPES.has(stType)) {
    return null;
  }

  const effectiveType = stType || String(placementAtTile?.id ?? '');
  if (!effectiveType && !explicitEngraving) return null;

  const structQuality =
    normalizeWave62QualityTier(stRec?.quality) ??
    normalizeWave62QualityTier(placementAtTile?.quality) ??
    normalizeWave62QualityTier(explicitEngraving?.quality);

  const isSculptureOrRack =
    effectiveType.includes('sculpture') ||
    effectiveType === 'art_bench' ||
    effectiveType === 'weapon_rack';

  // 1. Explicit engraving attached directly on tile.structure
  if (explicitEngraving) {
    const qTier = structQuality ?? 'masterwork';
    const qSpec = QUALITY_TIER_CATALOG[qTier];
    const cat = resolveWave62TileCategoryForEngraving(effectiveType) ?? 'sculpture';
    const itemName = wave62TilePlainEnglish(
      explicitEngraving.itemName ?? st?.qualityTitle ?? effectiveType,
      CRAFT_CATEGORY_LABELS[cat],
      36
    );
    const title = wave62TilePlainEnglish(explicitEngraving.title, `Engraving of ${itemName}`, 52);
    const crafterName = wave62TilePlainEnglish(
      explicitEngraving.crafterName ?? st?.history?.builtByName,
      'Master Artisan',
      28
    );
    const commDay = Math.max(
      1,
      Math.floor(wave62TileSafeNum(explicitEngraving.commemoratedDay ?? st?.history?.builtDay, state.day || 1))
    );
    const description = wave62TilePlainEnglish(
      explicitEngraving.description,
      `This ${qSpec.label} ${itemName} by ${crafterName} commemorates frontier triumph on Day ${commDay}.`,
      180
    );
    const val = computeQualityMarketValue({ baseValue: 280, quality: qTier, itemCategory: cat });
    return {
      quality: qTier,
      qualityLabel: qSpec.label,
      itemName,
      categoryLabel: CRAFT_CATEGORY_LABELS[cat],
      title,
      description,
      crafterName,
      commemoratedDay: commDay,
      beautyMultiplierLabel: `${qSpec.statMultipliers.sculptureBeauty.toFixed(1)}× Beauty`,
      marketValueSilver: val.marketValue,
    };
  }

  // 2. Match against RimWorld Medical/Quality ArtWorks for Masterwork/Legendary sculptures, beds & weapon racks
  const desiredCat = resolveWave62TileCategoryForEngraving(effectiveType);
  const titleHint = String(st?.qualityTitle ?? '').trim().toLowerCase();
  const hasHighQuality =
    structQuality === 'masterwork' ||
    structQuality === 'legendary' ||
    structQuality === 'excellent';

  if (medQual && Array.isArray(medQual.artWorks) && medQual.artWorks.length > 0) {
    let matched: CraftedMasterworkRecord | null = null;
    if (titleHint.length > 0) {
      matched =
        medQual.artWorks.find(
          (w) =>
            w.engraving?.title?.toLowerCase() === titleHint ||
            w.itemName?.toLowerCase() === titleHint
        ) ?? null;
    }
    if (!matched && desiredCat && (isSculptureOrRack || hasHighQuality)) {
      const catCandidates = medQual.artWorks
        .filter((w) => w.itemCategory === desiredCat)
        .sort(
          (a, b) =>
            QUALITY_TIER_CATALOG[b.quality].index - QUALITY_TIER_CATALOG[a.quality].index ||
            b.day - a.day
        );
      matched = catCandidates[0] ?? null;
    }
    if (!matched && isSculptureOrRack) {
      const sorted = [...medQual.artWorks].sort(
        (a, b) =>
          QUALITY_TIER_CATALOG[b.quality].index - QUALITY_TIER_CATALOG[a.quality].index ||
          b.day - a.day
      );
      matched = sorted[0] ?? null;
    }

    if (matched) {
      const qSpec = QUALITY_TIER_CATALOG[matched.quality];
      const itemName = wave62TilePlainEnglish(
        matched.itemName,
        CRAFT_CATEGORY_LABELS[matched.itemCategory] ?? 'Crafted Work',
        36
      );
      const val = computeQualityMarketValue({
        baseValue: 280,
        quality: matched.quality,
        itemCategory: matched.itemCategory,
      });
      return {
        quality: matched.quality,
        qualityLabel: qSpec.label,
        itemName,
        categoryLabel: CRAFT_CATEGORY_LABELS[matched.itemCategory] ?? 'Art',
        title: wave62TilePlainEnglish(matched.engraving?.title, `Chronicle of ${itemName}`, 52),
        description: wave62TilePlainEnglish(
          matched.engraving?.description,
          `This ${qSpec.label} ${itemName} honors colony resilience on Day ${matched.day}.`,
          180
        ),
        crafterName: wave62TilePlainEnglish(matched.crafterName, 'Master Artisan', 28),
        commemoratedDay: Math.max(1, Math.floor(matched.day)),
        beautyMultiplierLabel: `${qSpec.statMultipliers.sculptureBeauty.toFixed(1)}× Beauty`,
        marketValueSilver: val.marketValue,
      };
    }
  }

  // 3. Colony sculptures array when inspecting a sculpture or art_bench tile
  if (
    (effectiveType.includes('sculpture') || effectiveType === 'art_bench') &&
    Array.isArray(state.sculptures) &&
    state.sculptures.length > 0
  ) {
    const sorted = [...state.sculptures].sort((a, b) => {
      const qa = QUALITY_TIER_CATALOG[normalizeWave62QualityTier(a.quality) ?? 'normal'].index;
      const qb = QUALITY_TIER_CATALOG[normalizeWave62QualityTier(b.quality) ?? 'normal'].index;
      return qb - qa || (b.createdDay ?? 0) - (a.createdDay ?? 0);
    });
    const top = sorted[0];
    const qTier = normalizeWave62QualityTier(top.quality) ?? 'normal';
    if (qTier === 'excellent' || qTier === 'masterwork' || qTier === 'legendary') {
      const qSpec = QUALITY_TIER_CATALOG[qTier];
      const artist = wave62TilePlainEnglish(top.artist, 'Colony Sculptor', 28);
      const title = wave62TilePlainEnglish(top.title, 'Frontier Sculpture', 52);
      const createdDay = Math.max(1, Math.floor(wave62TileSafeNum(top.createdDay, state.day || 1)));
      return {
        quality: qTier,
        qualityLabel: qSpec.label,
        itemName: 'Frontier Sculpture',
        categoryLabel: 'Sculpture',
        title,
        description: `Carved by ${artist} on Day ${createdDay}, this ${qSpec.label} sculpture radiates +${Math.round(wave62TileSafeNum(top.beauty, 20))} beauty across the room.`,
        crafterName: artist,
        commemoratedDay: createdDay,
        beautyMultiplierLabel: `${qSpec.statMultipliers.sculptureBeauty.toFixed(1)}× Beauty`,
        marketValueSilver: Math.max(10, Math.round(wave62TileSafeNum(top.silverValue, 672))),
      };
    }
  }

  // 4. Direct Masterwork / Legendary structure (bed, weapon rack, furniture) without external artWorks entry
  if (structQuality === 'masterwork' || structQuality === 'legendary') {
    const qSpec = QUALITY_TIER_CATALOG[structQuality];
    const cat = desiredCat ?? 'bed';
    const fallbackLabel =
      effectiveType in STRUCTURES
        ? STRUCTURES[effectiveType as StructureType].name
        : effectiveType in STRUCTURE_CATALOG
          ? STRUCTURE_CATALOG[effectiveType as StructureId].name
          : wave62TilePlainEnglish(effectiveType, 'Fine Furnishings', 32);
    const title = wave62TilePlainEnglish(
      st?.qualityTitle,
      `Finest ${fallbackLabel} of ${wave62TilePlainEnglish(state.colonyName, 'Frontier Haven', 24)}`,
      52
    );
    const crafterName = wave62TilePlainEnglish(st?.history?.builtByName, 'Colony Artisan', 28);
    const commDay = Math.max(1, Math.floor(wave62TileSafeNum(st?.history?.builtDay, state.day || 1)));
    const val = computeQualityMarketValue({ baseValue: 260, quality: structQuality, itemCategory: cat });
    return {
      quality: structQuality,
      qualityLabel: qSpec.label,
      itemName: fallbackLabel,
      categoryLabel: CRAFT_CATEGORY_LABELS[cat],
      title,
      description: `Hand-finished by ${crafterName} on Day ${commDay}, this ${qSpec.label} ${fallbackLabel} bears fine frontier relief work celebrating colony endurance.`,
      crafterName,
      commemoratedDay: commDay,
      beautyMultiplierLabel: `${qSpec.statMultipliers.sculptureBeauty.toFixed(1)}× Beauty`,
      marketValueSilver: val.marketValue,
    };
  }

  return null;
}

/**
 * Pure zero-mutation Wave 62 view-model builder for TileContextCard:
 * Computes live 7-tier RimWorld Room Impressiveness (Awful -> Unbelievably Impressive)
 * using calculateRoomImpressiveness from rimworldMoodMental.ts for enclosed rooms,
 * plus any Masterwork/Legendary Quality Tier & Art Engraving on the inspected tile.
 */
export function buildWave62TileRoomQualityViewModel(
  state: GameState | null | undefined,
  tx: number,
  ty: number
): Wave62TileRoomQualityViewModel | null {
  if (!isValidGrid(state)) return null;
  if (!Number.isInteger(tx) || !Number.isInteger(ty)) return null;
  if (tx < 0 || ty < 0 || tx >= state.width || ty >= state.height) return null;

  const tile = state.tiles[ty]?.[tx];
  if (!tile) return null;

  const medQual = readWave62TileMedQualState(state);
  const moodMental = readWave62TileMoodMentalState(state);
  const engraving = resolveWave62TileEngraving(state, tile, tx, ty, medQual);

  // Live zero-mutation BFS to detect enclosed room containing (tx, ty)
  let roomVm: Wave62RoomImpressivenessVm | null = null;
  if (!isWave62RoomBoundaryTile(tile)) {
    const w = state.width;
    const h = state.height;
    const visited = new Set<number>([ty * w + tx]);
    const queue: Array<{ x: number; y: number }> = [{ x: tx, y: ty }];
    let head = 0;
    let touchesEdge = false;

    while (head < queue.length && queue.length <= 400) {
      const cur = queue[head++];
      if (cur.x === 0 || cur.y === 0 || cur.x === w - 1 || cur.y === h - 1) {
        touchesEdge = true;
        break;
      }
      const neighbors: ReadonlyArray<readonly [number, number]> = [
        [cur.x + 1, cur.y],
        [cur.x - 1, cur.y],
        [cur.x, cur.y + 1],
        [cur.x, cur.y - 1],
      ];
      for (let i = 0; i < 4; i += 1) {
        const nx = neighbors[i][0];
        const ny = neighbors[i][1];
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
          touchesEdge = true;
          break;
        }
        const key = ny * w + nx;
        if (visited.has(key)) continue;
        const nt = state.tiles[ny]?.[nx];
        if (isWave62RoomBoundaryTile(nt)) continue;
        visited.add(key);
        queue.push({ x: nx, y: ny });
      }
    }

    if (!touchesEdge && queue.length >= 1 && queue.length <= 400) {
      const area = queue.length;
      const host = state as Wave62TileAugmentedState;
      const placements = Array.isArray(host?.livingExpansion?.structuresTemp?.placements)
        ? host.livingExpansion!.structuresTemp!.placements
        : [];
      const placementByCoord = new Map<number, PlacedStructure>();
      for (const pl of placements) {
        if (!pl || pl.hp <= 0) continue;
        const key = Math.floor(pl.y) * w + Math.floor(pl.x);
        placementByCoord.set(key, pl);
      }

      let beds = 0;
      let medBeds = 0;
      let royalBeds = 0;
      let tavernCount = 0;
      let cafeCount = 0;
      let recCount = 0;
      let tableCount = 0;
      let workshopCount = 0;
      let storageCount = 0;
      let stoneFloors = 0;
      let woodFloors = 0;
      let filthSum = 0;
      let filthyTileCount = 0;
      let hasExplicitTileFilth = false;
      let wealthSum = 0;
      let beautySum = 0;
      let hasSculptureOrArt = false;

      for (let i = 0; i < queue.length; i += 1) {
        const pt = queue[i];
        const rt = state.tiles[pt.y]?.[pt.x];
        if (!rt) continue;

        if (rt.terrain === 'stone_floor') {
          stoneFloors += 1;
          wealthSum += 32;
          beautySum += 0.9;
        } else if (rt.terrain === 'wood_floor') {
          woodFloors += 1;
          wealthSum += 18;
          beautySum += 0.5;
        } else {
          beautySum -= 0.25;
        }

        if (typeof rt.filth === 'number' && Number.isFinite(rt.filth)) {
          hasExplicitTileFilth = true;
          const fv = Math.max(0, Math.min(1, rt.filth));
          filthSum += fv;
          if (fv >= 0.25) filthyTileCount += 1;
        }

        const st = rt.structure;
        const pl = placementByCoord.get(pt.y * w + pt.x);
        const stType = st ? String(st.type) : pl ? String(pl.id) : '';
        const qTier =
          normalizeWave62QualityTier((st as unknown as Record<string, unknown> | null)?.quality) ??
          normalizeWave62QualityTier(pl?.quality);

        if (stType) {
          const est = estimateWave62StructureValueAndBeauty(stType, qTier);
          wealthSum += est.wealth;
          beautySum += est.beauty;

          if (stType === 'med_bed' || stType === 'hospital_bed' || stType === 'vitals_monitor') {
            medBeds += 1;
          } else if (stType === 'royal_bed' || stType === 'throne') {
            royalBeds += 1;
          } else if (stType === 'bed' || stType === 'double_bed') {
            beds += 1;
          } else if (stType === 'tavern_bar') {
            tavernCount += 1;
          } else if (stType === 'hearth_cafe') {
            cafeCount += 1;
          } else if (
            stType === 'game_hall' ||
            stType === 'dream_dome' ||
            stType === 'horseshoe_pin' ||
            stType === 'chess_table' ||
            stType === 'billiards_table'
          ) {
            recCount += 1;
          } else if (stType === 'table' || stType === 'stove') {
            tableCount += 1;
          } else if (WAVE62_WORKSHOP_STRUCTURE_TYPES.has(stType)) {
            workshopCount += 1;
          } else if (stType === 'shelf' || stType === 'cooler') {
            storageCount += 1;
          }

          if (stType.includes('sculpture') || stType === 'art_bench') {
            hasSculptureOrArt = true;
          }
        }
        if (rt.zone === 'stockpile') {
          storageCount += 1;
        }
      }

      // Add sculpture beauty/wealth when colony art graces an art/rec/royal room
      if (
        (hasSculptureOrArt || royalBeds > 0 || tavernCount > 0 || recCount > 0) &&
        Array.isArray(state.sculptures) &&
        state.sculptures.length > 0
      ) {
        const topSc = state.sculptures[0];
        wealthSum += Math.max(120, Math.round(wave62TileSafeNum(topSc.silverValue, 320)));
        beautySum += Math.max(2, wave62TileSafeNum(topSc.beauty, 12) * 0.45);
      }
      if (engraving) {
        wealthSum += engraving.marketValueSilver;
        beautySum +=
          engraving.quality === 'legendary' ? 10 : engraving.quality === 'masterwork' ? 6 : 3;
      }

      let role: RoomRole = 'bedroom';
      let roomCategoryLabel = 'Enclosed Chamber';
      if (medBeds > 0) {
        role = 'hospital';
        roomCategoryLabel = 'Hospital';
      } else if (royalBeds > 0) {
        role = 'throne_room';
        roomCategoryLabel = 'Throne Room';
      } else if (beds > 0) {
        role = 'bedroom';
        roomCategoryLabel = beds >= 2 ? 'Barracks' : 'Bedroom';
      } else if (tavernCount > 0) {
        role = 'rec_room';
        roomCategoryLabel = 'Frontier Tavern';
      } else if (cafeCount > 0) {
        role = 'rec_room';
        roomCategoryLabel = 'Hearth Cafe';
      } else if (recCount > 0) {
        role = 'rec_room';
        roomCategoryLabel = 'Recreation Room';
      } else if (tableCount > 0) {
        role = 'dining_room';
        roomCategoryLabel = 'Dining Hall';
      } else if (workshopCount > 0) {
        role = 'dining_room';
        roomCategoryLabel = 'Workshop';
      } else if (storageCount > 0) {
        role = 'dining_room';
        roomCategoryLabel = 'Storage Hall';
      }

      const floorRatio = (stoneFloors + woodFloors) / Math.max(1, area);
      const stoneRatio = stoneFloors / Math.max(1, area);
      const baseClean =
        role === 'hospital' && stoneRatio >= 0.5
          ? 0.85
          : stoneRatio >= 0.5
            ? 0.55
            : floorRatio >= 0.5
              ? 0.25
              : -0.2;
      const avgFilth = filthSum / Math.max(1, area);
      let cleanliness =
        avgFilth <= 0.02
          ? baseClean
          : Math.max(-6, baseClean - avgFilth * 4.2 - Math.min(2.0, (filthyTileCount / area) * 2.4));

      let effectiveWealth = wealthSum;
      let effectiveBeauty = Math.round((beautySum / Math.max(1, Math.sqrt(area))) * 100) / 100;

      // Cross-check tracked RimWorld rooms when no explicit tile filth override exists
      const trackedMatch: TrackedColonyRoom | undefined = moodMental?.rooms?.find(
        (r) => r.role === role
      );
      if (trackedMatch) {
        if (!hasExplicitTileFilth) {
          cleanliness = Math.min(cleanliness, trackedMatch.cleanliness);
        }
        effectiveWealth = Math.max(effectiveWealth, trackedMatch.wealth);
        effectiveBeauty = Math.max(effectiveBeauty, trackedMatch.beauty);
      }

      const report = calculateRoomImpressiveness({
        id: `room-${role}-${tx}-${ty}`,
        name: roomCategoryLabel,
        role,
        area,
        wealth: effectiveWealth,
        beauty: effectiveBeauty,
        cleanliness,
      });

      let bottleneckAlert: string | null = null;
      if (report.filthBottleneckActive || avgFilth >= 0.25) {
        bottleneckAlert = 'Filthy floor dragging room down — clean for instant mood boost!';
      } else if (report.dampedByBottleneck) {
        if (report.bottleneckFactor === 'area') {
          bottleneckAlert = 'Cramped floor space dragging room down — expand walls for a higher tier.';
        } else if (report.bottleneckFactor === 'wealth') {
          bottleneckAlert = 'Low furnishings value holding room back — add fine furniture or art.';
        } else if (report.bottleneckFactor === 'beauty') {
          bottleneckAlert = 'Plain interior limiting room tier — place sculptures or finished flooring.';
        } else {
          bottleneckAlert = 'Floor dirtiness lowering room score — sweep for an immediate boost.';
        }
      }

      const buff = report.roleBuff;
      const activeBonusBadges: string[] = [];
      const moodSign = buff.moodDelta >= 0 ? `+${buff.moodDelta}` : `${buff.moodDelta}`;
      activeBonusBadges.push(`${moodSign} Mood`);
      if (buff.workSpeedBonusPct !== 0) {
        activeBonusBadges.push(
          `${buff.workSpeedBonusPct > 0 ? '+' : ''}${buff.workSpeedBonusPct}% Work Speed`
        );
      }
      if (buff.joyGainBonusPct !== 0) {
        activeBonusBadges.push(
          `${buff.joyGainBonusPct > 0 ? '+' : ''}${buff.joyGainBonusPct}% Joy Gain`
        );
      }
      if (buff.medicalTendBonusPct !== 0 || buff.immunityGainBonusPct !== 0) {
        activeBonusBadges.push(
          `${buff.medicalTendBonusPct >= 0 ? '+' : ''}${buff.medicalTendBonusPct}% Tend · ${
            buff.immunityGainBonusPct >= 0 ? '+' : ''
          }${buff.immunityGainBonusPct}% Immunity`
        );
      }
      if (buff.royalPrestigeBonus !== 0) {
        activeBonusBadges.push(
          `${buff.royalPrestigeBonus > 0 ? '+' : ''}${buff.royalPrestigeBonus} Prestige`
        );
      }

      const tierSpec = ROOM_IMPRESSIVENESS_CATALOG[report.tier];
      roomVm = {
        roomId: report.id,
        roomName: roomCategoryLabel,
        role: report.role,
        roleLabel: report.roleLabel,
        roomCategoryLabel,
        tier: report.tier,
        tierLabel: report.tierLabel,
        tierIndex: tierSpec.index,
        tierRankLabel: `Tier ${tierSpec.index + 1}/7`,
        score: Math.round(report.score),
        areaTiles: area,
        wealthSilver: Math.round(effectiveWealth),
        beautyValue: Math.round(effectiveBeauty * 10) / 10,
        cleanlinessValue: Math.round(cleanliness * 100) / 100,
        filthyTileCount,
        subscores: {
          spacePct: Math.round(report.subscores.area),
          wealthPct: Math.round(report.subscores.wealth),
          beautyPct: Math.round(report.subscores.beauty),
          cleanlinessPct: Math.round(report.subscores.cleanliness),
        },
        bottleneckFactor: report.bottleneckFactor,
        bottleneckLabel: report.bottleneckLabel,
        dampedByBottleneck: report.dampedByBottleneck,
        filthBottleneckActive: report.filthBottleneckActive,
        bottleneckAlert,
        moodDelta: buff.moodDelta,
        workSpeedBonusPct: buff.workSpeedBonusPct,
        joyGainBonusPct: buff.joyGainBonusPct,
        medicalTendBonusPct: buff.medicalTendBonusPct,
        immunityGainBonusPct: buff.immunityGainBonusPct,
        royalPrestigeBonus: buff.royalPrestigeBonus,
        thoughtLabel: buff.thoughtLabel,
        activeBonusBadges,
        summary: wave62TilePlainEnglish(report.summary, `${roomCategoryLabel}: ${report.tierLabel}.`, 160),
      };
    }
  }

  if (!roomVm && !engraving) return null;

  const headerTitle = engraving
    ? `${engraving.qualityLabel} ${engraving.itemName}`
    : roomVm
      ? `${roomVm.roomCategoryLabel} Interior`
      : 'Room Inspector';

  return {
    tx,
    ty,
    hasContext: true,
    headerTitle,
    room: roomVm,
    engraving,
  };
}

export type TileMultiEraContextKind = 'wall' | 'room' | 'wing';

export type TileMultiEraPersistedFormat =
  | 'absent'
  | 'idle'
  | 'compact'
  | 'rich'
  | 'hydrated';

export interface TileMultiEraArchInfo {
  tx: number;
  ty: number;
  contextKind: TileMultiEraContextKind;
  hasExplicitMultiEraArch: boolean;
  persistedFormat: TileMultiEraPersistedFormat;
  currentTier: MultiEraMaterialTierId;
  currentTierRank: 1 | 2 | 3 | 4 | 5;
  currentTierLabel: string;
  currentEraLabel: string;
  wallHp: number;
  wallHpLabel: string;
  selfRepairHpPerSec: number;
  selfRepairLabel: string;
  thermalInsulationBonusPct: number;
  biome: MultiEraBiome;
  biomeLabel: string;
  insulatedRoomCount: number;
  totalRoomCount: number;
  uninsulatedRoomCount: number;
  needsInsulation: boolean;
  thermalStatusBadge: 'Insulated' | 'Needs Insulation';
  coverageLabel: string;
  operationalWingTypesCount: number;
  totalOperationalWings: number;
  underConstructionWingsCount: number;
  wingsSummaryLabel: string;
  nextTier: MultiEraMaterialTierId | null;
  nextTierLabel: string | null;
  upgradeCostLabel: string | null;
  canUpgradeTier: boolean;
  upgradeDisabledReason: string | null;
  upgradeButtonLabel: string | null;
  insulateCostLabel: string | null;
  canInsulateRooms: boolean;
  insulateDisabledReason: string | null;
  insulateButtonLabel: string;
}

interface Wave69TileAugmentedState {
  livingExpansion?: {
    multiEraArch?: unknown;
    crossDlcSynergy?: unknown;
    structuresTemp?: {
      placements?: Array<{ x?: number; y?: number; id?: string }>;
    };
    [key: string]: unknown;
  };
}

const WAVE69_TILE_WALL_TYPES: ReadonlySet<string> = new Set([
  'wood_wall',
  'stone_wall',
  'bio_alloy_wall',
  'door',
]);

const WAVE69_TILE_WING_TYPES: ReadonlySet<string> = new Set([
  'med_bed',
  'school_desk',
  'research_bench',
  'multi_analyzer',
  'xeno_lab',
  'xeno_forge',
  'android_cradle',
  'synth_kitchen',
  'grav_pad',
  'phase_gate',
  'dream_dome',
  'drug_lab',
  'tavern_bar',
  'hearth_cafe',
  'ship_reactor',
  'ship_beam',
  'ship_engine',
  'ship_ai_core',
  'ship_casket',
]);

const WAVE69_TILE_THERMAL_ROOM_TYPES: ReadonlySet<string> = new Set([
  'heater',
  'cooler',
]);

function wave69TileSafeInt(value: unknown, fallback = 0): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return fallback;
  return Math.max(0, Math.floor(value));
}

function wave69TileFormatCommaInt(value: number): string {
  const safe = Number.isFinite(value) ? Math.round(value) : 0;
  return safe.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function wave69TileFormatCost(cost: Readonly<MultiEraResourceStockpile>): string {
  const parts: string[] = [];
  if (cost.wood > 0) parts.push(`${wave69TileFormatCommaInt(cost.wood)} Wood`);
  if (cost.stone > 0) parts.push(`${wave69TileFormatCommaInt(cost.stone)} Stone`);
  if (cost.steel > 0) parts.push(`${wave69TileFormatCommaInt(cost.steel)} Steel`);
  if (cost.component > 0) {
    parts.push(
      `${wave69TileFormatCommaInt(cost.component)} ${cost.component === 1 ? 'Component' : 'Components'}`
    );
  }
  if (cost.silver > 0) parts.push(`${wave69TileFormatCommaInt(cost.silver)} Silver`);
  return parts.length > 0 ? parts.join(', ') : 'No material cost';
}

function wave69TileZeroResources(): MultiEraResourceStockpile {
  return { wood: 0, stone: 0, steel: 0, component: 0, silver: 0 };
}

function wave69TileScaleResources(
  cost: Readonly<MultiEraResourceStockpile>,
  count: number
): MultiEraResourceStockpile {
  const n = Math.max(0, Math.floor(Number.isFinite(count) ? count : 0));
  return {
    wood: cost.wood * n,
    stone: cost.stone * n,
    steel: cost.steel * n,
    component: cost.component * n,
    silver: cost.silver * n,
  };
}

function wave69TileCanAfford(
  pool: Readonly<MultiEraResourceStockpile>,
  cost: Readonly<MultiEraResourceStockpile>
): boolean {
  return (
    pool.wood >= cost.wood &&
    pool.stone >= cost.stone &&
    pool.steel >= cost.steel &&
    pool.component >= cost.component &&
    pool.silver >= cost.silver
  );
}

function wave69TileShortfall(
  pool: Readonly<MultiEraResourceStockpile>,
  cost: Readonly<MultiEraResourceStockpile>
): MultiEraResourceStockpile {
  return {
    wood: Math.max(0, cost.wood - pool.wood),
    stone: Math.max(0, cost.stone - pool.stone),
    steel: Math.max(0, cost.steel - pool.steel),
    component: Math.max(0, cost.component - pool.component),
    silver: Math.max(0, cost.silver - pool.silver),
  };
}

function wave69TileNormalizeHydrated(
  rawObj: Record<string, unknown>,
  fallbackDay: number,
  fallbackBiome: MultiEraBiome
): MultiEraArchitectureState {
  const tierRaw = String(rawObj.currentMaterialTier ?? 'wood') as MultiEraMaterialTierId;
  const currentMaterialTier: MultiEraMaterialTierId = MULTI_ERA_MATERIAL_TIER_ORDER.includes(
    tierRaw
  )
    ? tierRaw
    : 'wood';
  const biomeRaw = String(rawObj.biome ?? fallbackBiome);
  const biome: MultiEraBiome =
    biomeRaw === 'tundra' || biomeRaw === 'desert' ? biomeRaw : 'temperate';
  const totalRoomCount = Math.max(1, wave69TileSafeInt(rawObj.totalRoomCount, 4));
  const insulatedRoomCount = Math.min(totalRoomCount, wave69TileSafeInt(rawObj.insulatedRoomCount, 0));
  const upgradedTileCount = Math.max(1, wave69TileSafeInt(rawObj.upgradedTileCount, 24));
  const day = Math.max(1, wave69TileSafeInt(rawObj.day, fallbackDay));

  const resRaw =
    rawObj.resources && typeof rawObj.resources === 'object'
      ? (rawObj.resources as Partial<MultiEraResourceStockpile>)
      : undefined;
  const chipsRaw =
    rawObj.bossChips && typeof rawObj.bossChips === 'object'
      ? (rawObj.bossChips as Partial<MultiEraBossChipInventory>)
      : undefined;
  const unlockedTech = Array.isArray(rawObj.unlockedTech)
    ? rawObj.unlockedTech.map((t) => String(t ?? '').trim().toLowerCase()).filter(Boolean)
    : [];

  const base = createMultiEraArchitectureState({
    seed: wave69TileSafeInt(rawObj.seed, 6801),
    day,
    biome,
    currentMaterialTier,
    upgradedTileCount,
    insulatedRoomCount,
    totalRoomCount,
    resources: resRaw,
    unlockedTech,
    bossChips: chipsRaw,
  });

  const rawWings =
    rawObj.wings && typeof rawObj.wings === 'object' && !Array.isArray(rawObj.wings)
      ? (rawObj.wings as Record<string, Partial<CivilizationWingProgress>>)
      : null;
  if (rawWings) {
    for (const wingId of CIVILIZATION_WING_IDS) {
      const rw = rawWings[wingId];
      if (!rw || typeof rw !== 'object') continue;
      const spec = CIVILIZATION_WING_CATALOG[wingId];
      const status: CivilizationWingStatus =
        rw.status === 'under_construction' || rw.status === 'operational'
          ? rw.status
          : 'not_started';
      const stepsRequired = Math.max(1, wave69TileSafeInt(rw.stepsRequired, spec.constructionSteps));
      const stepsCompleted = Math.min(
        stepsRequired,
        Math.max(
          0,
          typeof rw.stepsCompleted === 'number' && Number.isFinite(rw.stepsCompleted)
            ? Math.round(rw.stepsCompleted * 100) / 100
            : 0
        )
      );
      const completedCount = Math.min(
        MAX_COPIES_PER_CIVILIZATION_WING,
        wave69TileSafeInt(rw.completedCount, status === 'operational' ? 1 : 0)
      );
      const builtRaw = String(rw.materialTierBuilt ?? '') as MultiEraMaterialTierId;
      base.wings[wingId] = {
        wingId,
        status,
        stepsCompleted,
        stepsRequired,
        completedCount,
        startedDay:
          typeof rw.startedDay === 'number' && rw.startedDay > 0 ? Math.floor(rw.startedDay) : null,
        completedDay:
          typeof rw.completedDay === 'number' && rw.completedDay > 0
            ? Math.floor(rw.completedDay)
            : null,
        materialTierBuilt: MULTI_ERA_MATERIAL_TIER_ORDER.includes(builtRaw) ? builtRaw : null,
      };
    }
  }
  return base;
}

function wave69TileDecodeMultiEraArch(state: GameState): {
  arch: MultiEraArchitectureState;
  persistedFormat: TileMultiEraPersistedFormat;
  hasExplicitMultiEraArch: boolean;
} {
  const safeDay = Math.max(1, wave69TileSafeInt(state?.day, 1));
  const stateBiome: MultiEraBiome =
    state?.biome === 'tundra' || state?.biome === 'desert' ? state.biome : 'temperate';
  const liveResources: MultiEraResourceStockpile =
    state?.resources && typeof state.resources === 'object'
      ? {
          wood: wave69TileSafeInt(state.resources.wood, 0),
          stone: wave69TileSafeInt(state.resources.stone, 0),
          steel: wave69TileSafeInt(state.resources.steel, 0),
          component: wave69TileSafeInt(state.resources.component, 0),
          silver: wave69TileSafeInt(state.resources.silver, 0),
        }
      : wave69TileZeroResources();
  const liveTech: string[] = [];
  if (state?.research?.unlocked && typeof state.research.unlocked === 'object') {
    for (const [k, v] of Object.entries(state.research.unlocked)) {
      if (v) liveTech.push(k.trim().toLowerCase());
    }
  }

  const makeFresh = (
    persistedFormat: 'absent' | 'idle'
  ): {
    arch: MultiEraArchitectureState;
    persistedFormat: TileMultiEraPersistedFormat;
    hasExplicitMultiEraArch: boolean;
  } => ({
    arch: createMultiEraArchitectureState({
      day: safeDay,
      biome: stateBiome,
      resources: liveResources,
      unlockedTech: liveTech,
    }),
    persistedFormat,
    hasExplicitMultiEraArch: false,
  });

  const rawTop = (state as unknown as Wave69TileAugmentedState)?.livingExpansion?.multiEraArch;
  if (rawTop === undefined || rawTop === null || rawTop === '') {
    return makeFresh('absent');
  }

  let candidate: unknown = rawTop;
  if (typeof candidate === 'string') {
    const trimmed = candidate.trim();
    if (!trimmed.startsWith('{')) return makeFresh('absent');
    try {
      candidate = JSON.parse(trimmed);
    } catch {
      return makeFresh('absent');
    }
  }
  if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
    return makeFresh('absent');
  }

  let obj = candidate as Record<string, unknown>;
  if ('p' in obj && obj.p !== undefined && !('h' in obj) && !('tier' in obj) && !('currentMaterialTier' in obj)) {
    const inner = obj.p;
    if (typeof inner === 'string') {
      try {
        const parsed = JSON.parse(inner);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
          obj = parsed as Record<string, unknown>;
        } else {
          return makeFresh('idle');
        }
      } catch {
        return makeFresh('idle');
      }
    } else if (inner && typeof inner === 'object' && !Array.isArray(inner)) {
      obj = inner as Record<string, unknown>;
    } else {
      return makeFresh('idle');
    }
  }

  const isCompact = Number(obj.m) === 1 && Array.isArray(obj.h);
  const isHydrated =
    typeof obj.currentMaterialTier === 'string' &&
    Boolean(obj.wings) &&
    typeof obj.wings === 'object' &&
    !Array.isArray(obj.wings);
  const isRich =
    !isCompact &&
    !isHydrated &&
    (obj.mode === 'rich' ||
      typeof obj.tier === 'string' ||
      Array.isArray(obj.wings) ||
      typeof obj.biome === 'string' ||
      typeof obj.rooms === 'number');

  if (!isCompact && !isHydrated && !isRich) {
    return makeFresh('idle');
  }
  if (isCompact) {
    return {
      arch: deserializeMultiEraArchitectureFromSave(obj),
      persistedFormat: 'compact',
      hasExplicitMultiEraArch: true,
    };
  }
  if (isHydrated) {
    return {
      arch: wave69TileNormalizeHydrated(obj, safeDay, stateBiome),
      persistedFormat: 'hydrated',
      hasExplicitMultiEraArch: true,
    };
  }
  return {
    arch: deserializeMultiEraArchitectureFromSave(obj),
    persistedFormat: 'rich',
    hasExplicitMultiEraArch: true,
  };
}

function wave69TileMissingTierPrereqs(
  targetTier: MultiEraMaterialTierId,
  techSet: ReadonlySet<string>,
  chips: Readonly<MultiEraBossChipInventory>
): string[] {
  const missing: string[] = [];
  if (targetTier === 'stone') {
    if (!techSet.has('stonecutting')) missing.push('Stonecutting');
  } else if (targetTier === 'steel') {
    if (!techSet.has('electricity')) missing.push('Electricity');
    if (!techSet.has('metallurgy') && !techSet.has('fabrication')) missing.push('Metallurgy');
  } else if (targetTier === 'bio_alloy') {
    if (
      !techSet.has('xeno_decoding') &&
      !techSet.has('alien_xeno_decoding') &&
      !techSet.has('bio_alloy_wall')
    ) {
      missing.push('Alien Xeno-Decoding');
    }
  } else if (targetTier === 'crystal_alloy') {
    if (
      !techSet.has('zero_point') &&
      !techSet.has('zero_point_generator') &&
      !techSet.has('alien_tech')
    ) {
      missing.push('Zero-Point Alien Tech');
    }
    if (
      chips.nano_structuring_chip < 1 &&
      chips.signal_chip < 1 &&
      !techSet.has('nano_structuring_chip') &&
      !techSet.has('signal_chip')
    ) {
      missing.push('Nano Structuring Chip or Signal Chip');
    }
  }
  return missing;
}

/**
 * Pure zero-mutation Wave 69 contextual Citadel Material Era & Thermal Status
 * view model for colony walls, enclosed rooms, and specialized wing structures.
 */
export function buildTileMultiEraArchInfo(
  state: GameState,
  x: number,
  y: number
): TileMultiEraArchInfo | null {
  if (!state || !Array.isArray(state.tiles) || !Number.isInteger(x) || !Number.isInteger(y)) {
    return null;
  }
  if (y < 0 || y >= state.height || x < 0 || x >= state.width) return null;
  const tile = state.tiles[y]?.[x];
  if (!tile) return null;

  const stType = tile.structure?.type ?? null;
  const host = state as unknown as Wave69TileAugmentedState;
  const placements = host?.livingExpansion?.structuresTemp?.placements;
  const matchingPlacement = Array.isArray(placements)
    ? placements.find((p) => p && p.x === x && p.y === y)
    : undefined;

  let isIndoorTile = false;
  try {
    isIndoorTile = isTileIndoors(state, x, y);
  } catch {
    isIndoorTile = false;
  }

  let contextKind: TileMultiEraContextKind | null = null;
  if (stType && WAVE69_TILE_WALL_TYPES.has(stType)) {
    contextKind = 'wall';
  } else if (
    matchingPlacement?.id &&
    (matchingPlacement.id === 'autodoor' ||
      matchingPlacement.id === 'door' ||
      matchingPlacement.id.includes('wall'))
  ) {
    contextKind = 'wall';
  } else if (stType && WAVE69_TILE_WING_TYPES.has(stType)) {
    contextKind = 'wing';
  } else if (isIndoorTile) {
    contextKind = 'room';
  } else if (stType && WAVE69_TILE_THERMAL_ROOM_TYPES.has(stType)) {
    contextKind = 'room';
  } else if (matchingPlacement) {
    contextKind = 'room';
  }

  if (!contextKind) return null;

  const decoded = wave69TileDecodeMultiEraArch(state);
  const arch = decoded.arch;
  const stateBiome: MultiEraBiome =
    state?.biome === 'tundra' || state?.biome === 'desert' ? state.biome : 'temperate';
  const effectiveBiome: MultiEraBiome = !decoded.hasExplicitMultiEraArch
    ? stateBiome
    : arch.biome !== 'temperate'
      ? arch.biome
      : stateBiome;

  const effectiveResources: MultiEraResourceStockpile =
    state?.resources && typeof state.resources === 'object'
      ? {
          wood: wave69TileSafeInt(state.resources.wood, 0),
          stone: wave69TileSafeInt(state.resources.stone, 0),
          steel: wave69TileSafeInt(state.resources.steel, 0),
          component: wave69TileSafeInt(state.resources.component, 0),
          silver: wave69TileSafeInt(state.resources.silver, 0),
        }
      : { ...arch.resources };

  const techSet = new Set<string>(
    arch.unlockedTech.map((t) => String(t ?? '').trim().toLowerCase()).filter(Boolean)
  );
  if (state?.research?.unlocked && typeof state.research.unlocked === 'object') {
    for (const [k, v] of Object.entries(state.research.unlocked)) {
      if (v) techSet.add(k.trim().toLowerCase());
    }
  }

  let signalChip = wave69TileSafeInt(arch.bossChips.signal_chip, 0);
  let nanoChip = wave69TileSafeInt(arch.bossChips.nano_structuring_chip, 0);
  const syn = host?.livingExpansion?.crossDlcSynergy;
  if (syn && typeof syn === 'object' && !Array.isArray(syn)) {
    const sObj = syn as Record<string, unknown>;
    const chipsObj =
      sObj.chips && typeof sObj.chips === 'object' && !Array.isArray(sObj.chips)
        ? (sObj.chips as Record<string, unknown>)
        : sObj.cp && typeof sObj.cp === 'object' && !Array.isArray(sObj.cp)
          ? (sObj.cp as Record<string, unknown>)
          : null;
    if (chipsObj) {
      signalChip = Math.max(signalChip, wave69TileSafeInt(chipsObj.signal_chip, 0));
      nanoChip = Math.max(nanoChip, wave69TileSafeInt(chipsObj.nano_structuring_chip, 0));
    }
  }
  const effectiveChips: MultiEraBossChipInventory = {
    signal_chip: signalChip,
    nano_structuring_chip: nanoChip,
  };

  const currentTier = arch.currentMaterialTier;
  const currentSpec = MULTI_ERA_MATERIAL_TIERS[currentTier];
  const currentIdx = MULTI_ERA_MATERIAL_TIER_ORDER.indexOf(currentTier);
  const nextTier: MultiEraMaterialTierId | null =
    currentIdx >= 0 && currentIdx + 1 < MULTI_ERA_MATERIAL_TIER_ORDER.length
      ? MULTI_ERA_MATERIAL_TIER_ORDER[currentIdx + 1]
      : null;

  const tileCount = Math.max(1, arch.upgradedTileCount);
  const totalRoomCount = Math.max(1, arch.totalRoomCount);
  const insulatedRoomCount = Math.min(totalRoomCount, Math.max(0, arch.insulatedRoomCount));
  const uninsulatedRoomCount = Math.max(0, totalRoomCount - insulatedRoomCount);

  const biomeProfile = MULTI_ERA_BIOME_PROFILES[effectiveBiome];
  const needsInsulation = biomeProfile.requiresThermalInsulation && uninsulatedRoomCount > 0;
  const thermalStatusBadge: 'Insulated' | 'Needs Insulation' = needsInsulation
    ? 'Needs Insulation'
    : 'Insulated';

  let operationalWingTypesCount = 0;
  let totalOperationalWings = 0;
  let underConstructionWingsCount = 0;
  for (const wingId of CIVILIZATION_WING_IDS) {
    const w = arch.wings[wingId];
    if (w.completedCount > 0) operationalWingTypesCount += 1;
    totalOperationalWings += w.completedCount;
    if (w.status === 'under_construction') underConstructionWingsCount += 1;
  }

  let nextTierLabel: string | null = null;
  let upgradeCostLabel: string | null = null;
  let canUpgradeTier = false;
  let upgradeDisabledReason: string | null = null;
  let upgradeButtonLabel: string | null = null;

  if (nextTier) {
    const nextSpec = MULTI_ERA_MATERIAL_TIERS[nextTier];
    nextTierLabel = nextSpec.label;
    const costEval = evaluateArchitecturalUpgradeCost(currentTier, nextTier, tileCount);
    upgradeCostLabel = wave69TileFormatCost(costEval.totalCost);
    const missing = wave69TileMissingTierPrereqs(nextTier, techSet, effectiveChips);
    const affordable = wave69TileCanAfford(effectiveResources, costEval.totalCost);
    const shortfall = wave69TileShortfall(effectiveResources, costEval.totalCost);
    canUpgradeTier = missing.length === 0 && affordable;
    upgradeDisabledReason =
      missing.length > 0
        ? `Requires ${missing.map((m) => formatArchitecturalPlainEnglishLabel(m, m)).join(' & ')}.`
        : !affordable
          ? `Short by ${wave69TileFormatCost(shortfall)}.`
          : null;
    upgradeButtonLabel = `Upgrade to ${nextSpec.label}`;
  }

  const insulCost =
    uninsulatedRoomCount > 0
      ? wave69TileScaleResources(biomeProfile.perRoomInsulationCost, uninsulatedRoomCount)
      : wave69TileZeroResources();
  const insulAffordable = wave69TileCanAfford(effectiveResources, insulCost);
  const insulShortfall = wave69TileShortfall(effectiveResources, insulCost);
  const canInsulateRooms = uninsulatedRoomCount > 0 && insulAffordable;
  const insulateDisabledReason =
    uninsulatedRoomCount <= 0
      ? 'All colony rooms are thermally insulated.'
      : !insulAffordable
        ? `Short by ${wave69TileFormatCost(insulShortfall)}.`
        : null;

  const wallHpLabel = `${wave69TileFormatCommaInt(currentSpec.wallHp)} HP`;
  const selfRepairLabel =
    currentSpec.selfRepairHpPerSec > 0
      ? `+${currentSpec.selfRepairHpPerSec} HP/s Self-Repair`
      : 'Manual Repair';
  const wingsSummaryLabel =
    underConstructionWingsCount > 0
      ? `${operationalWingTypesCount}/5 Wings Operational · ${underConstructionWingsCount} Building`
      : `${operationalWingTypesCount}/5 Wings Operational`;

  return {
    tx: x,
    ty: y,
    contextKind,
    hasExplicitMultiEraArch: decoded.hasExplicitMultiEraArch,
    persistedFormat: decoded.persistedFormat,
    currentTier,
    currentTierRank: currentSpec.tierRank,
    currentTierLabel: currentSpec.label,
    currentEraLabel: currentSpec.eraLabel,
    wallHp: currentSpec.wallHp,
    wallHpLabel,
    selfRepairHpPerSec: currentSpec.selfRepairHpPerSec,
    selfRepairLabel,
    thermalInsulationBonusPct: currentSpec.thermalInsulationBonusPct,
    biome: effectiveBiome,
    biomeLabel: biomeProfile.label,
    insulatedRoomCount,
    totalRoomCount,
    uninsulatedRoomCount,
    needsInsulation,
    thermalStatusBadge,
    coverageLabel: `Insulated ${insulatedRoomCount}/${totalRoomCount} Rooms`,
    operationalWingTypesCount,
    totalOperationalWings,
    underConstructionWingsCount,
    wingsSummaryLabel,
    nextTier,
    nextTierLabel,
    upgradeCostLabel,
    canUpgradeTier,
    upgradeDisabledReason,
    upgradeButtonLabel,
    insulateCostLabel: uninsulatedRoomCount > 0 ? wave69TileFormatCost(insulCost) : null,
    canInsulateRooms,
    insulateDisabledReason,
    insulateButtonLabel: 'Insulate Rooms',
  };
}

export interface TileContextCardProps {
  state: GameState;
  tx: number;
  ty: number;
  compactLandscape?: boolean;
  onClose: () => void;
  onOpenDepotLedger: () => void;
  onDeconstruct: (tx: number, ty: number, title: string) => void;
  onLaunchStarship: () => void;
  onOpenLaunchStatus?: () => void;
  onMutate?: () => void;
  onUpgradeMaterialTier?: (tier: MultiEraMaterialTierId) => void;
  onInsulateBiomeRooms?: () => void;
}

export function TileContextCard({
  state,
  tx,
  ty,
  compactLandscape = false,
  onClose,
  onOpenDepotLedger,
  onDeconstruct,
  onLaunchStarship,
  onOpenLaunchStatus,
  onMutate,
  onUpgradeMaterialTier,
  onInsulateBiomeRooms,
}: TileContextCardProps) {
  const [actionTick, setActionTick] = useState(0);
  const [machineFeedback, setMachineFeedback] = useState<{ ok: boolean; text: string } | null>(null);
  const [wave62ShowDetails, setWave62ShowDetails] = useState(false);

  useEffect(() => {
    setMachineFeedback(null);
    setWave62ShowDetails(false);
  }, [tx, ty]);

  const inspectedStruct = state.tiles?.[ty]?.[tx]?.structure ?? null;

  const vm = useMemo(() => buildTileContextViewModel(state, tx, ty), [
    state,
    tx,
    ty,
    actionTick,
    state.gridVersion,
    inspectedStruct?.type,
    inspectedStruct?.qualityTitle,
    inspectedStruct?.hp,
    inspectedStruct?.brokenDown,
    inspectedStruct?.fuelLevel,
    inspectedStruct?.switchOff,
    state.resources.wood,
    state.resources.steel,
    state.resources.stone,
    state.resources.raw_food,
    state.resources.meal,
    state.resources.medicine,
    state.resources.silver,
    state.resources.component,
    state.resources.chemfuel,
    state.batteryCharge,
    state.hour,
    state.season,
    state.gameTime,
    state.lastAleBrewAt,
    state.smelterCooldownUntil,
    state.deepDrillManualCooldownUntil,
    state.drugLabCooldownUntil,
    state.artBenchCooldownUntil,
    state.sculptures?.length,
    state.shipLaunch.active,
    state.shipLaunch.progress,
    state.shipLaunch.wavesSpawned,
    state.helmetStash?.length,
    state.wardrobe?.shelf?.length,
    state.wardrobe?.manuals?.length,
    state.wardrobe?.sculptures?.length,
    state.autopilot?.enabled,
    state.weather?.type,
  ]);

  const livingStructuresTemp = (state as unknown as StateWithStructuresTemp)?.livingExpansion
    ?.structuresTemp;

  const wave36Vm = useMemo(() => {
    if (!vm) return null;
    if (vm.kind === 'structures_temp') return vm.structuresTemp;
    return buildWave36StructuresTempViewModel(state, tx, ty);
  }, [
    state,
    vm,
    tx,
    ty,
    actionTick,
    livingStructuresTemp,
    state.resources.wood,
    state.resources.stone,
    state.resources.steel,
    state.resources.component,
    state.weather?.type,
  ]);

  const livingExpansionWave42 = (state as unknown as Wave42StateWithLivingExpansion)
    ?.livingExpansion;

  const wave42Vm = useMemo(() => {
    if (!vm) return null;
    return buildWave42TileDistrictFortViewModel(state, tx, ty);
  }, [
    state,
    vm,
    tx,
    ty,
    actionTick,
    state.gridVersion,
    livingExpansionWave42?.cityQuarters,
    livingExpansionWave42?.strategicSiege,
    state.resources.wood,
    state.resources.steel,
    state.weather?.type,
  ]);

  const livingExpansionWave48 = (state as unknown as Wave48AugmentedState)?.livingExpansion;

  const wave48Vm = useMemo(() => {
    if (!vm) return null;
    return buildWave48AlienTileViewModel(state, state.tiles?.[ty]?.[tx]);
  }, [
    state,
    vm,
    tx,
    ty,
    actionTick,
    state.gridVersion,
    inspectedStruct?.type,
    inspectedStruct?.hp,
    inspectedStruct?.brokenDown,
    livingExpansionWave48?.alienAscension,
    livingExpansionWave48?.dynastyInnov,
    state.resources.steel,
    state.resources.silver,
    state.resources.component,
    state.resources.raw_food,
    state.resources.meal,
    state.pawns?.length,
    state.weather?.type,
  ]);

  const wave54Clarity = useMemo(
    () => buildWave54TilePowerAndRoleClarity(state, tx, ty),
    [
      state,
      tx,
      ty,
      actionTick,
      state.gridVersion,
      inspectedStruct?.type,
      inspectedStruct?.hp,
      inspectedStruct?.brokenDown,
      state.weather?.type,
    ]
  );

  const renderWave54ClarityPill = () => {
    if (!wave54Clarity) return null;
    return (
      <div
        data-testid="wave54-tile-clarity-pill"
        className={`min-h-[44px] rounded-lg border px-2.5 py-2 space-y-1 text-[11px] min-w-0 disabled:text-slate-400 ${
          wave54Clarity.tone === 'warn'
            ? 'bg-[#2B2016]/90 border-[#F1A543]/60'
            : wave54Clarity.tone === 'good'
              ? 'bg-[#172821]/85 border-[#71BD88]/55'
              : 'bg-[#13262E]/85 border-[#65B5CE]/50'
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
          <span className="flex items-center gap-1.5 font-semibold text-[#F1EDE2] min-w-0">
            {wave54Clarity.category === 'power' ? (
              <Zap className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
            ) : wave54Clarity.category === 'defense' ? (
              <Shield className="w-3.5 h-3.5 text-[#98DBEC] shrink-0" aria-hidden />
            ) : wave54Clarity.category === 'schoolhouse' ? (
              <BookOpen className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" aria-hidden />
            ) : (
              <Wrench className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
            )}
            <span data-testid="wave54-tile-clarity-stat" className="break-words">
              {wave54Clarity.statLabel}
            </span>
          </span>
          <span
            data-testid="wave54-tile-clarity-badge"
            className={`inline-flex items-center self-start sm:self-auto px-1.5 py-0.5 rounded-md border text-[10px] font-bold leading-none shrink-0 ${
              wave54Clarity.tone === 'warn'
                ? 'bg-[#351E19] border-[#F1A543]/70 text-[#FFD08A]'
                : wave54Clarity.tone === 'good'
                  ? 'bg-[#13262E] border-[#71BD88]/60 text-[#9CE3B2]'
                  : 'bg-[#11191C] border-[#65B5CE]/55 text-[#98DBEC]'
            }`}
          >
            {wave54Clarity.roleBadge}
          </span>
        </div>
        {wave54Clarity.power && (
          <div
            data-testid="wave54-tile-power-distance"
            className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[#C9D6D9] min-w-0"
          >
            <span className="font-semibold break-words">
              {wave54Clarity.power.distanceLabel}
            </span>
            <span className="rf-nums font-bold text-[#98DBEC] shrink-0">
              {wave54Clarity.power.outputLabel}
            </span>
          </div>
        )}
        <p
          data-testid="wave54-tile-clarity-guidance"
          className="text-[#AEC0C1] leading-snug break-words"
        >
          {wave54Clarity.guidance}
        </p>
      </div>
    );
  };

  const livingExpansionWave62 = (state as unknown as Wave62TileAugmentedState)?.livingExpansion;
  const inspectedTileFilth = state.tiles?.[ty]?.[tx]?.filth ?? 0;

  const wave62RoomVm = useMemo(
    () => buildWave62TileRoomQualityViewModel(state, tx, ty),
    [
      state,
      tx,
      ty,
      actionTick,
      state.gridVersion,
      inspectedStruct?.type,
      inspectedStruct?.quality,
      inspectedStruct?.qualityTitle,
      inspectedTileFilth,
      state.sculptures?.length,
      livingExpansionWave62?.rimworldMedQual,
      livingExpansionWave62?.rimworldMoodMental,
      livingExpansionWave62?.structuresTemp,
    ]
  );

  const renderWave62RoomQualityCard = () => {
    if (!wave62RoomVm || !wave62RoomVm.hasContext) return null;
    const room = wave62RoomVm.room;
    const eng = wave62RoomVm.engraving;
    return (
      <div
        data-testid="wave62-room-quality-card"
        className="rounded-lg bg-[#11191C]/90 border border-[#E8AD55]/50 px-2.5 py-2 space-y-2 text-[11px] min-w-0"
      >
        {room && (
          <div data-testid="wave62-room-impressiveness-section" className="space-y-1.5 min-w-0">
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
              <span className="flex items-center gap-1.5 font-semibold text-[#F1EDE2] min-w-0">
                <Home className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                <span data-testid="wave62-room-name" className="break-words">
                  {room.roomCategoryLabel} · Room Impressiveness
                </span>
              </span>
              <span
                data-testid="wave62-room-tier-badge"
                className={`inline-flex items-center self-start sm:self-auto px-1.5 py-0.5 rounded-md border text-[10px] font-bold leading-none shrink-0 ${
                  room.tier === 'awful' || room.tier === 'dull'
                    ? 'bg-[#351E19] border-[#E56358]/70 text-[#FFB4AC]'
                    : room.tier === 'unbelievably_impressive' || room.tier === 'very_impressive'
                      ? 'bg-[#2A2210] border-[#FDE047]/70 text-[#FDE047]'
                      : room.tier === 'slightly_impressive' || room.tier === 'decent'
                        ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                        : 'bg-[#13262E] border-[#65B5CE]/55 text-[#98DBEC]'
                }`}
              >
                {room.tierLabel} · {room.score}/100 ({room.tierRankLabel})
              </span>
            </div>

            {/* 4-Factor Subscore Grid: Space, Wealth, Beauty, Cleanliness */}
            <div
              data-testid="wave62-room-factors-grid"
              className="grid grid-cols-2 sm:grid-cols-4 gap-1.5 min-w-0"
            >
              {[
                {
                  key: 'area' as const,
                  label: 'Space',
                  pct: room.subscores.spacePct,
                  detail: `${room.areaTiles} tiles`,
                },
                {
                  key: 'wealth' as const,
                  label: 'Wealth',
                  pct: room.subscores.wealthPct,
                  detail: `${room.wealthSilver} Ag`,
                },
                {
                  key: 'beauty' as const,
                  label: 'Beauty',
                  pct: room.subscores.beautyPct,
                  detail: `${room.beautyValue}`,
                },
                {
                  key: 'cleanliness' as const,
                  label: 'Cleanliness',
                  pct: room.subscores.cleanlinessPct,
                  detail: `${room.cleanlinessValue >= 0 ? '+' : ''}${room.cleanlinessValue}`,
                },
              ].map((fac) => {
                const isBottleneck =
                  (room.dampedByBottleneck || room.filthBottleneckActive) &&
                  room.bottleneckFactor === fac.key;
                return (
                  <div
                    key={fac.key}
                    className={`rounded-md border px-2 py-1 min-w-0 ${
                      isBottleneck
                        ? 'bg-[#2B1B18]/90 border-[#E56358]/65'
                        : 'bg-[#182327]/85 border-[#3E5056]/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1 text-[10px]">
                      <span className="font-semibold text-[#CBD8D9]">{fac.label}</span>
                      <span className="rf-nums font-bold text-[#F1EDE2]">{fac.pct}%</span>
                    </div>
                    <div className="text-[10px] text-[#8FA3A8] rf-nums break-words">
                      {fac.detail}
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Bottleneck Alert (e.g. Filthy Floor dragging room down) */}
            {room.bottleneckAlert && (
              <div
                data-testid="wave62-room-bottleneck-alert"
                className="rounded-md bg-[#2B2016]/90 border border-[#F1A543]/65 px-2 py-1.5 flex items-start gap-1.5 text-[#FFD08A] font-semibold leading-snug min-w-0"
              >
                <AlertTriangle className="w-3.5 h-3.5 text-[#F1A543] shrink-0 mt-0.5" aria-hidden />
                <span className="break-words">{room.bottleneckAlert}</span>
              </div>
            )}

            {/* Active Mood / Work / Joy / Medical Bonus Chips */}
            <div
              data-testid="wave62-room-bonuses"
              className="flex flex-wrap items-center gap-1.5 min-w-0"
            >
              <span className="text-[10px] font-semibold text-[#AEC0C1] break-words">
                {room.thoughtLabel}:
              </span>
              {room.activeBonusBadges.map((badge, idx) => (
                <span
                  key={`${badge}-${idx}`}
                  className={`px-1.5 py-0.5 rounded border text-[10px] font-bold rf-nums ${
                    badge.startsWith('-')
                      ? 'bg-[#351E19] border-[#E56358]/60 text-[#FFB4AC]'
                      : 'bg-[#172821] border-[#71BD88]/55 text-[#9CE3B2]'
                  }`}
                >
                  {badge}
                </span>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 pt-0.5 min-w-0">
              <span className="text-[10px] text-[#8FA3A8] break-words">
                Lowest factor: <strong className="text-[#CBD8D9]">{room.bottleneckLabel}</strong>
                {room.filthyTileCount > 0 ? ` · ${room.filthyTileCount} dirty floor tiles` : ''}
              </span>
              <button
                type="button"
                data-testid="wave62-room-details-toggle"
                onClick={() => setWave62ShowDetails((prev) => !prev)}
                className="min-h-[44px] w-full sm:w-auto px-2.5 rounded-xl bg-[#182327] hover:bg-[#223238] border border-[#3E5056]/80 text-[11px] font-bold text-[#CBD8D9] flex items-center justify-center gap-1.5 shrink-0 disabled:text-slate-400 disabled:bg-slate-800/80 disabled:border-slate-700/80"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                <span>{wave62ShowDetails ? 'Hide Room Summary' : 'Room Details'}</span>
              </button>
            </div>

            {wave62ShowDetails && (
              <p
                data-testid="wave62-room-summary-detail"
                className="rounded-md bg-[#182327]/85 border border-white/10 px-2 py-1.5 text-[#CBD8D9] leading-snug break-words"
              >
                {room.summary}
              </p>
            )}
          </div>
        )}

        {eng && (
          <div
            data-testid="wave62-tile-engraving-card"
            className="rounded-md bg-[#221C10]/90 border border-[#E8AD55]/65 px-2.5 py-2 space-y-1 min-w-0"
          >
            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
              <span className="flex items-center gap-1.5 font-bold text-[#FDE047] min-w-0">
                <Sparkles className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                <span className="break-words">
                  {eng.qualityLabel} {eng.itemName} — &ldquo;{eng.title}&rdquo;
                </span>
              </span>
              <span className="text-[10px] font-bold rf-nums text-[#9CE3B2] shrink-0">
                {eng.beautyMultiplierLabel} · {eng.marketValueSilver} Silver
              </span>
            </div>
            <p className="text-[11px] text-[#F1EDE2] leading-snug break-words">
              {eng.description}
            </p>
            <div className="text-[10px] text-[#CBD8D9] break-words">
              Engraved by <strong className="text-[#F1EDE2]">{eng.crafterName}</strong> · Day{' '}
              {eng.commemoratedDay} · {eng.categoryLabel}
            </div>
          </div>
        )}
      </div>
    );
  };

  const livingExpansionWave69 = (state as unknown as Wave69TileAugmentedState)?.livingExpansion;

  const wave69ArchInfo = useMemo(
    () => buildTileMultiEraArchInfo(state, tx, ty),
    [
      state,
      tx,
      ty,
      actionTick,
      state.gridVersion,
      state.day,
      state.biome,
      inspectedStruct?.type,
      state.resources.wood,
      state.resources.stone,
      state.resources.steel,
      state.resources.component,
      state.resources.silver,
      livingExpansionWave69?.multiEraArch,
      livingExpansionWave69?.crossDlcSynergy,
      livingExpansionWave69?.structuresTemp,
    ]
  );

  const renderWave69TileArchStrip = () => {
    if (!wave69ArchInfo) return null;
    return (
      <div
        data-testid="wave69-tile-arch-strip"
        className="rounded-lg bg-[#101C23]/95 border border-[#38BDF8]/45 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
      >
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
          <span className="flex items-center gap-1.5 font-semibold text-[#E0F2FE] min-w-0">
            <Building2 className="w-3.5 h-3.5 text-[#7DD3FC] shrink-0" aria-hidden />
            <span className="break-words">Citadel Material Era &amp; Thermal Status</span>
          </span>
          <span
            data-testid="wave69-tile-arch-thermal-badge"
            className={`inline-flex items-center self-start sm:self-auto gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold leading-none shrink-0 ${
              wave69ArchInfo.needsInsulation
                ? 'bg-[#351E19] border-[#E56358]/70 text-[#FFB4AC]'
                : 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
            }`}
          >
            {wave69ArchInfo.biome === 'desert' ? (
              <Flame className="w-3 h-3 shrink-0" aria-hidden />
            ) : (
              <Snowflake className="w-3 h-3 shrink-0" aria-hidden />
            )}
            <span>{wave69ArchInfo.thermalStatusBadge}</span>
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[#C9D6D9] min-w-0">
          <span data-testid="wave69-tile-arch-tier-badge" className="font-bold text-[#F5EFE2] break-words">
            Tier {wave69ArchInfo.currentTierRank}/5 · {wave69ArchInfo.currentTierLabel}
          </span>
          <span className="rf-nums font-semibold text-[#BAE6FD] shrink-0">
            {wave69ArchInfo.wallHpLabel} · {wave69ArchInfo.selfRepairLabel}
          </span>
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[10px] text-[#AEC0C1] min-w-0">
          <span className="break-words">
            {wave69ArchInfo.biomeLabel} · {wave69ArchInfo.coverageLabel}
            {wave69ArchInfo.thermalInsulationBonusPct > 0
              ? ` · +${wave69ArchInfo.thermalInsulationBonusPct}% Crystal Insulation`
              : ''}
          </span>
          <span
            data-testid="wave69-tile-arch-wings-badge"
            className="rf-nums font-bold text-[#A7F3D0] shrink-0"
          >
            {wave69ArchInfo.wingsSummaryLabel}
          </span>
        </div>

        {(wave69ArchInfo.nextTier || wave69ArchInfo.needsInsulation) && (
          <div className="flex flex-col sm:flex-row gap-1.5 pt-0.5 min-w-0">
            {wave69ArchInfo.nextTier && wave69ArchInfo.upgradeButtonLabel && (
              <button
                type="button"
                data-testid="wave69-tile-upgrade-tier-btn"
                disabled={!wave69ArchInfo.canUpgradeTier}
                title={
                  wave69ArchInfo.upgradeDisabledReason ??
                  `${wave69ArchInfo.upgradeButtonLabel} (${wave69ArchInfo.upgradeCostLabel ?? ''})`
                }
                onClick={() => onUpgradeMaterialTier?.(wave69ArchInfo.nextTier!)}
                className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span>{wave69ArchInfo.upgradeButtonLabel}</span>
              </button>
            )}
            {wave69ArchInfo.needsInsulation && (
              <button
                type="button"
                data-testid="wave69-tile-insulate-rooms-btn"
                disabled={!wave69ArchInfo.canInsulateRooms}
                title={
                  wave69ArchInfo.insulateDisabledReason ??
                  `${wave69ArchInfo.insulateButtonLabel} (${wave69ArchInfo.insulateCostLabel ?? ''})`
                }
                onClick={() => onInsulateBiomeRooms?.()}
                className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-steel border border-[#38BDF8]/55 disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Snowflake className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span>{wave69ArchInfo.insulateButtonLabel}</span>
              </button>
            )}
          </div>
        )}

        {wave69ArchInfo.upgradeDisabledReason && wave69ArchInfo.nextTier && (
          <p className="text-[10px] font-semibold text-[#FFD08A] leading-snug break-words">
            {wave69ArchInfo.upgradeDisabledReason}
          </p>
        )}
      </div>
    );
  };

  if (!vm) {
    if (
      wave54Clarity &&
      (wave54Clarity.structureType === 'power_conduit' ||
        wave54Clarity.structureType === 'armor_bench' ||
        wave54Clarity.structureType === 'weapons_bench')
    ) {
      return (
        <section
          data-testid="tile-context-card"
          data-tile-context-kind={wave54Clarity.category}
          aria-label={`${wave54Clarity.title} inspector`}
          style={{
            maxHeight: 'min(58dvh, calc(100dvh - 148px - var(--sat) - var(--sab)))',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
          }}
          className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#E8AD55]/75 px-3 py-2.5 shadow-2xl space-y-2 text-xs ${
            compactLandscape
              ? 'max-w-[min(560px,calc(100vw-84px))] self-start mr-[68px]'
              : 'max-w-[min(374px,calc(100vw-16px))] sm:max-w-xl'
          }`}
        >
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
              <Zap className="w-4 h-4 text-[#E8AD55] shrink-0" aria-hidden />
              <span className="rim-display text-sm font-bold text-[#F1EDE2] leading-tight truncate">
                {wave54Clarity.title}
              </span>
            </div>
            <button
              type="button"
              data-testid="tile-context-close-btn"
              onClick={onClose}
              aria-label="Close tile inspector"
              className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {renderWave54ClarityPill()}
          {renderWave62RoomQualityCard()}
        </section>
      );
    }

    if (wave62RoomVm && wave62RoomVm.hasContext) {
      return (
        <section
          data-testid="tile-context-card"
          data-tile-context-kind="room_quality"
          aria-label={`${wave62RoomVm.headerTitle} inspector`}
          style={{
            maxHeight: 'min(58dvh, calc(100dvh - 148px - var(--sat) - var(--sab)))',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
          }}
          className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#E8AD55]/75 px-3 py-2.5 shadow-2xl space-y-2 text-xs ${
            compactLandscape
              ? 'max-w-[min(560px,calc(100vw-84px))] self-start mr-[68px]'
              : 'max-w-[min(374px,calc(100vw-16px))] sm:max-w-xl'
          }`}
        >
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
              <Home className="w-4 h-4 text-[#E8AD55] shrink-0" aria-hidden />
              <span className="rim-display text-sm font-bold text-[#F1EDE2] leading-tight break-words">
                {wave62RoomVm.headerTitle}
              </span>
            </div>
            <button
              type="button"
              data-testid="tile-context-close-btn"
              onClick={onClose}
              aria-label="Close tile inspector"
              className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {renderWave54ClarityPill()}
          {renderWave62RoomQualityCard()}
          {renderWave69TileArchStrip()}
        </section>
      );
    }

    if (wave69ArchInfo && wave69ArchInfo.hasExplicitMultiEraArch) {
      return (
        <section
          data-testid="tile-context-card"
          data-tile-context-kind="multi_era_arch"
          aria-label={`${wave69ArchInfo.currentTierLabel} architecture inspector`}
          style={{
            maxHeight: 'min(58dvh, calc(100dvh - 148px - var(--sat) - var(--sab)))',
            overflowY: 'auto',
            overscrollBehavior: 'contain',
          }}
          className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#38BDF8]/65 px-3 py-2.5 shadow-2xl space-y-2 text-xs ${
            compactLandscape
              ? 'max-w-[min(560px,calc(100vw-84px))] self-start mr-[68px]'
              : 'max-w-[min(374px,calc(100vw-16px))] sm:max-w-xl'
          }`}
        >
          <div className="flex items-start justify-between gap-2 min-w-0">
            <div className="min-w-0 flex-1 flex items-center gap-1.5 flex-wrap">
              <Building2 className="w-4 h-4 text-[#7DD3FC] shrink-0" aria-hidden />
              <span className="rim-display text-sm font-bold text-[#F1EDE2] leading-tight break-words">
                {wave69ArchInfo.currentTierLabel}
              </span>
            </div>
            <button
              type="button"
              data-testid="tile-context-close-btn"
              onClick={onClose}
              aria-label="Close tile inspector"
              className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {renderWave69TileArchStrip()}
        </section>
      );
    }

    return null;
  }

  const handleWave48Action = (action: Wave48AlienTileAction) => {
    const res = executeWave48AlienTileAction(state, state.tiles?.[ty]?.[tx], action);
    setMachineFeedback({ ok: res.ok, text: res.message });
    setActionTick((t) => t + 1);
    if (res.ok) onMutate?.();
  };

  const handleWave42FortificationAction = (kind: Wave42FortificationActionKind) => {
    const res = buildWave42TileFortificationAction(state, tx, ty, kind);
    setMachineFeedback({ ok: res.ok, text: res.message });
    setActionTick((t) => t + 1);
    if (res.ok) onMutate?.();
  };

  const handleWave36RefuelCooler = (coolerUid: string) => {
    const res = executeWave36RefuelPassiveCooler(state, coolerUid);
    setMachineFeedback({ ok: res.ok, text: res.message });
    setActionTick((t) => t + 1);
    if (res.ok) onMutate?.();
  };

  const handleWave36BuildStructure = (action: Wave36BuildActionView) => {
    const res = executeWave36BuildStructure(state, {
      id: action.structureId,
      x: action.targetX,
      y: action.targetY,
      roomId: action.roomId,
    });
    setMachineFeedback({ ok: res.ok, text: res.message });
    setActionTick((t) => t + 1);
    if (res.ok) onMutate?.();
  };

  const handleWallTierUp = () => {
    if (vm.kind !== 'frontier' || !vm.frontier.wallTierUp) return;
    const res = executeWave32WallTierUp(state, vm.tx, vm.ty);
    setMachineFeedback({ ok: res.ok, text: res.message });
    setActionTick((t) => t + 1);
    if (res.ok) onMutate?.();
  };

  const handleRepairMachine = () => {
    if (vm.kind !== 'machine' && vm.kind !== 'power') return;
    const ok = repairBrokenMachine(state, vm.tx, vm.ty);
    setMachineFeedback(
      ok
        ? { ok: true, text: `Repaired ${vm.title} (-1 Component).` }
        : { ok: false, text: vm.repairDisabledReason ?? `Could not repair ${vm.title}.` }
    );
    setActionTick((t) => t + 1);
    if (ok) onMutate?.();
  };

  const handleRefuelGenerator = () => {
    if (vm.kind !== 'power' || !vm.fuel) return;
    const res = refuelPowerGenerator(state, vm.tx, vm.ty);
    setMachineFeedback(
      res.ok
        ? {
            ok: true,
            text: `Refueled ${vm.title} (-${res.amountSpent} ${res.resourceSpent === 'chemfuel' ? 'Chemfuel' : 'Wood'}).`,
          }
        : {
            ok: false,
            text: res.reason ?? vm.fuel.refuelDisabledReason ?? `Could not refuel ${vm.title}.`,
          }
    );
    setActionTick((t) => t + 1);
    if (res.ok) onMutate?.();
  };

  const handleTogglePowerSwitch = () => {
    if (vm.kind !== 'power' || !vm.powerSwitch) return;
    const res = togglePowerSwitch(state, vm.tx, vm.ty);
    setMachineFeedback(
      res.ok
        ? {
            ok: true,
            text: res.switchOff
              ? 'Load Shedding ON — industrial loads paused to protect defenses and kitchen.'
              : 'Load Shedding OFF — full industrial grid restored.',
          }
        : {
            ok: false,
            text: res.reason ?? vm.powerSwitch.toggleDisabledReason ?? 'Could not flip Power Switch.',
          }
    );
    setActionTick((t) => t + 1);
    if (res.ok) onMutate?.();
  };

  const handleMachineAction = () => {
    if (vm.kind !== 'machine' || !vm.machineAction) return;
    const action = vm.machineAction;
    let ok = false;
    let reason = action.disabledReason ?? 'Action unavailable.';
    if (action.kind === 'dispense_paste') {
      const res = dispenseNutrientPasteMeal(state);
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'brew_ale') {
      const res = brewFrontierAleAtBrewery(state);
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'refine_chemfuel') {
      const res = craftChemfuelAtRefinery(state, action.feedstock ?? 'wood');
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'fabricate_component') {
      const res = fabricateComponentAtBench(state);
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'smelt_slag') {
      const res = smeltSlagAtSmelter(state);
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'extract_deep_vein') {
      const res = extractDeepDrillVein(state, vm.tx, vm.ty);
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'synthesize_medicine') {
      const res = synthesizeMedicineAtDrugLab(state);
      ok = res.ok;
      reason = res.reason;
    } else if (action.kind === 'sculpt_art') {
      const res = sculptArtAtBench(state);
      ok = res.ok;
      reason = res.reason;
    }
    setMachineFeedback({ ok, text: reason });
    setActionTick((t) => t + 1);
    if (ok) onMutate?.();
  };

  return (
    <section
      data-testid="tile-context-card"
      data-tile-context-kind={vm.kind}
      aria-label={`${vm.title} inspector`}
      style={{
        maxHeight: 'min(58dvh, calc(100dvh - 148px - var(--sat) - var(--sab)))',
        overflowY: 'auto',
        overscrollBehavior: 'contain',
      }}
      className={`pointer-events-auto w-full rim-panel-warm rounded-2xl border border-[#E8AD55]/75 px-3 py-2.5 shadow-2xl space-y-2 text-xs ${
        compactLandscape
          ? 'max-w-[min(560px,calc(100vw-84px))] self-start mr-[68px]'
          : 'max-w-[min(374px,calc(100vw-16px))] sm:max-w-xl'
      }`}
    >
      {/* Header row */}
      <div className="flex items-start justify-between gap-2 min-w-0">
        <div className="min-w-0 flex-1 space-y-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            {vm.kind === 'starship' ? (
              <BuildIcon type={vm.moduleType} className="w-4 h-4 shrink-0" />
            ) : vm.structureType ? (
              <BuildIcon type={vm.structureType} className="w-4 h-4 shrink-0" />
            ) : vm.kind === 'frontier' && vm.frontier.medicalBedRest ? (
              <HeartPulse className="w-4 h-4 text-[#9CE3B2] shrink-0" aria-hidden />
            ) : vm.kind === 'frontier' && vm.frontier.layeredDefense ? (
              <Shield className="w-4 h-4 text-[#E8AD55] shrink-0" aria-hidden />
            ) : vm.kind === 'frontier' && vm.frontier.riverbankFrontier ? (
              <Anchor className="w-4 h-4 text-[#65B5CE] shrink-0" aria-hidden />
            ) : (
              <Package className="w-4 h-4 text-[#E8AD55] shrink-0" aria-hidden />
            )}
            <span className="rim-display text-sm font-bold text-[#F1EDE2] leading-tight truncate">
              {vm.title}
            </span>

            {vm.kind === 'depot' ? (
              <span
                data-testid="tile-context-enclosure-badge"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold leading-none ${
                  vm.indoors
                    ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                    : 'bg-[#2B2016] border-[#F1A543]/65 text-[#FFD08A]'
                }`}
              >
                {vm.indoors ? (
                  <Home className="w-3 h-3 shrink-0" aria-hidden />
                ) : (
                  <Sun className="w-3 h-3 shrink-0" aria-hidden />
                )}
                <span>{vm.enclosureBadge}</span>
              </span>
            ) : vm.kind === 'starship' ? (
              <span
                data-testid="tile-context-connection-badge"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold leading-none ${
                  vm.connected
                    ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                    : 'bg-[#351E19] border-[#E56358]/65 text-[#FFB4AC]'
                }`}
              >
                {vm.connected ? (
                  <Link2 className="w-3 h-3 shrink-0" aria-hidden />
                ) : (
                  <Unlink2 className="w-3 h-3 shrink-0" aria-hidden />
                )}
                <span>{vm.connectionBadge}</span>
              </span>
            ) : vm.kind === 'power' ? (
              <>
                <span
                  data-testid="tile-context-power-status-badge"
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold leading-none ${
                    vm.brokenDown || vm.statusBadge === 'Solar Flare' || vm.statusBadge === 'Deconstructing'
                      ? 'bg-[#351E19] border-[#E56358]/70 text-[#FFB4AC]'
                      : vm.statusBadge === 'Night Standby'
                        ? 'bg-[#1A2433] border-[#8FA8C9]/55 text-[#C7D9F0]'
                        : vm.statusBadge === 'Out of Fuel' ||
                            vm.statusBadge === 'Load Shed ON' ||
                            vm.statusBadge === 'Depleted' ||
                            vm.statusBadge === 'Offline'
                          ? 'bg-[#2B2016] border-[#F1A543]/65 text-[#FFD08A]'
                          : 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                  }`}
                >
                  {vm.brokenDown || vm.statusBadge === 'Out of Fuel' || vm.statusBadge === 'Solar Flare' ? (
                    <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden />
                  ) : vm.statusBadge === 'Night Standby' ? (
                    <Moon className="w-3 h-3 shrink-0" aria-hidden />
                  ) : vm.structureType === 'power_switch' ? (
                    <Power className="w-3 h-3 shrink-0" aria-hidden />
                  ) : vm.structureType === 'battery' ? (
                    <BatteryCharging className="w-3 h-3 shrink-0" aria-hidden />
                  ) : (
                    <Zap className="w-3 h-3 shrink-0" aria-hidden />
                  )}
                  <span>{vm.statusBadge}</span>
                </span>
                <span
                  data-testid="tile-context-power-wattage"
                  className={`px-1.5 py-0.5 rounded-md border text-[11px] font-bold rf-nums leading-none ${
                    vm.liveWatts > 0
                      ? 'bg-[#13262E]/85 border-[#65B5CE]/55 text-[#98DBEC]'
                      : 'bg-[#11191C]/75 border-[#3E5056]/70 text-[#AEC0C1]'
                  }`}
                >
                  {vm.wattageLabel}
                </span>
              </>
            ) : vm.kind === 'frontier' ? (
              <span
                data-testid="tile-context-frontier-status-badge"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold leading-none ${
                  vm.markedForDeconstruct || vm.statusBadge === 'Chain-Blast Risk'
                    ? 'bg-[#351E19] border-[#E56358]/70 text-[#FFB4AC]'
                    : vm.frontier.riverbankFrontier && !vm.frontier.layeredDefense && !vm.frontier.medicalBedRest
                      ? 'bg-[#13262E] border-[#65B5CE]/60 text-[#98DBEC]'
                      : 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                }`}
              >
                {vm.statusBadge === 'Chain-Blast Risk' ? (
                  <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden />
                ) : vm.frontier.medicalBedRest ? (
                  <HeartPulse className="w-3 h-3 shrink-0" aria-hidden />
                ) : vm.frontier.layeredDefense ? (
                  <Shield className="w-3 h-3 shrink-0" aria-hidden />
                ) : (
                  <Anchor className="w-3 h-3 shrink-0" aria-hidden />
                )}
                <span>{vm.statusBadge}</span>
              </span>
            ) : vm.kind === 'structures_temp' ? (
              <span
                data-testid="tile-context-wave36-status-badge"
                className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold leading-none ${
                  vm.markedForDeconstruct ||
                  vm.statusBadge === 'Out of Fuel' ||
                  vm.statusBadge === 'Blackout 0.45×' ||
                  vm.statusBadge === 'Broken'
                    ? 'bg-[#351E19] border-[#E56358]/70 text-[#FFB4AC]'
                    : vm.statusBadge === 'Freezer Frozen' || vm.statusBadge === 'Chilled Cold-Chain'
                      ? 'bg-[#13262E] border-[#65B5CE]/65 text-[#98DBEC]'
                      : 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                }`}
              >
                {vm.statusBadge === 'Out of Fuel' || vm.statusBadge === 'Blackout 0.45×' ? (
                  <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden />
                ) : vm.structuresTemp.autodoor ? (
                  <Zap className="w-3 h-3 shrink-0" aria-hidden />
                ) : vm.structuresTemp.passiveCooler || vm.structuresTemp.coldChain ? (
                  <Wind className="w-3 h-3 shrink-0" aria-hidden />
                ) : vm.structuresTemp.recreation ? (
                  <Sparkles className="w-3 h-3 shrink-0" aria-hidden />
                ) : (
                  <Home className="w-3 h-3 shrink-0" aria-hidden />
                )}
                <span>{vm.statusBadge}</span>
              </span>
            ) : (
              <>
                <span
                  data-testid="tile-context-machine-status-badge"
                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md border text-[11px] font-bold leading-none ${
                    vm.brokenDown
                      ? 'bg-[#351E19] border-[#E56358]/70 text-[#FFB4AC]'
                      : vm.statusBadge === 'Night Standby'
                        ? 'bg-[#1A2433] border-[#8FA8C9]/55 text-[#C7D9F0]'
                        : vm.operational
                          ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                          : 'bg-[#2B2016] border-[#F1A543]/65 text-[#FFD08A]'
                  }`}
                >
                  {vm.brokenDown ? (
                    <AlertTriangle className="w-3 h-3 shrink-0" aria-hidden />
                  ) : vm.statusBadge === 'Night Standby' ? (
                    <Moon className="w-3 h-3 shrink-0" aria-hidden />
                  ) : vm.statusBadge === 'Daytime Active' ? (
                    <Sun className="w-3 h-3 shrink-0" aria-hidden />
                  ) : vm.electric ? (
                    <Zap className="w-3 h-3 shrink-0" aria-hidden />
                  ) : (
                    <CheckCircle2 className="w-3 h-3 shrink-0" aria-hidden />
                  )}
                  <span>{vm.statusBadge}</span>
                </span>
                <span
                  data-testid="tile-context-power-tag"
                  className={`px-1.5 py-0.5 rounded-md border text-[11px] font-semibold leading-none ${
                    vm.electric
                      ? 'bg-[#13262E]/85 border-[#65B5CE]/50 text-[#98DBEC]'
                      : 'bg-[#11191C]/75 border-[#3E5056]/70 text-[#AEC0C1]'
                  }`}
                >
                  {vm.powerTag}
                </span>
              </>
            )}

            {vm.hp !== null && vm.maxHp !== null && (
              <span
                data-testid="tile-context-hp"
                className={`px-1.5 py-0.5 rounded-md border text-[11px] font-bold rf-nums leading-none ${
                  vm.isDamaged
                    ? 'bg-[#B9382F]/25 border-[#E56358]/55 text-[#F08076]'
                    : 'bg-[#11191C]/75 border-[#3E5056]/70 text-[#C9D6D9]'
                }`}
              >
                HP {vm.hp}/{vm.maxHp}
              </span>
            )}

            {vm.markedForDeconstruct &&
              vm.kind !== 'machine' &&
              vm.kind !== 'power' &&
              vm.kind !== 'frontier' && (
              <span className="px-1.5 py-0.5 rounded-md bg-[#B9382F]/25 border border-[#E56358]/55 text-[#FFB4AC] text-[10px] font-bold leading-none">
                Deconstructing
              </span>
            )}
          </div>

          {vm.kind === 'depot' && (
            <p className="text-[11px] text-[#AEC0C1] leading-snug">{vm.enclosureNote}</p>
          )}
          {(vm.kind === 'machine' || vm.kind === 'power' || vm.kind === 'frontier') && vm.description && (
            <p className="text-[11px] text-[#AEC0C1] leading-snug">{vm.description}</p>
          )}
        </div>

        <button
          type="button"
          data-testid="tile-context-close-btn"
          onClick={onClose}
          aria-label="Close tile inspector"
          className="min-h-[44px] min-w-[44px] -mr-1 -mt-1 rounded-lg flex items-center justify-center text-[#AEC0C1] hover:text-[#F1EDE2] shrink-0"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Wave 54: Mobile Tile Power & Role Clarity Pill */}
      {renderWave54ClarityPill()}

      {/* Body: Indoor Shelf / Stockpile Inventory Summary */}
      {vm.kind === 'depot' && (
        <div
          data-testid="tile-context-depot-inventory"
          className="grid grid-cols-2 sm:grid-cols-4 gap-1.5"
        >
          {vm.inventoryRows.map((row) => (
            <div
              key={row.key}
              className="min-w-0 rounded-lg bg-[#11191C]/80 border border-[#3E5056]/60 px-2 py-1 flex items-center justify-between gap-1.5"
            >
              <span className="text-[11px] text-[#AEC0C1] truncate">{row.label}</span>
              <span
                className={`text-xs font-bold rf-nums shrink-0 ${
                  row.count > 0 ? 'text-[#F1EDE2]' : 'text-[#74888B]'
                }`}
              >
                {row.count}
              </span>
            </div>
          ))}
        </div>
      )}

      {/* Body: Modular Starship 5-System + Power Checklist */}
      {vm.kind === 'starship' && (
        <div className="space-y-1.5">
          {vm.launchActive && (
            <div className="rounded-lg bg-[#13262E]/90 border border-[#65B5CE]/60 px-2.5 py-1.5 flex items-center justify-between gap-2 text-[11px]">
              <span className="font-bold text-[#98DBEC] flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                <span>Reactor Charging</span>
              </span>
              <span className="rf-nums font-bold text-[#F1EDE2]">
                {vm.launchProgress}% · Wave {vm.launchWavesSpawned}/3
              </span>
            </div>
          )}

          <div
            data-testid="tile-context-ship-checklist"
            className="grid grid-cols-2 sm:grid-cols-3 gap-1.5"
          >
            {vm.checklist.map((item) => (
              <div
                key={item.key}
                className={`min-w-0 rounded-lg border px-2 py-1 flex items-center justify-between gap-1.5 ${
                  item.met
                    ? 'bg-[#172821]/85 border-[#71BD88]/50 text-[#C8F3D6]'
                    : 'bg-[#11191C]/80 border-[#3E5056]/70 text-[#D4E0E0]'
                }`}
              >
                <span className="flex items-center gap-1 min-w-0">
                  {item.met ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-[#71BD88] shrink-0" aria-hidden />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-[#F1A543] shrink-0" aria-hidden />
                  )}
                  <span className="text-[11px] font-semibold truncate">{item.label}</span>
                </span>
                <span className="text-[11px] font-bold rf-nums shrink-0">{item.progressText}</span>
              </div>
            ))}
          </div>

          {vm.missingReasons.length > 0 && (
            <div
              data-testid="tile-context-ship-missing"
              className="rounded-lg bg-[#2B2016]/85 border border-[#F1A543]/50 px-2.5 py-1.5 space-y-0.5 text-[11px] text-[#FFD08A]"
            >
              {vm.missingReasons.slice(0, 3).map((reason, idx) => (
                <div key={idx} className="leading-snug">
                  • {reason}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Body: RimWorld Power Generators, Batteries & Breakers */}
      {vm.kind === 'power' && (
        <div data-testid="tile-context-power-details" className="space-y-1.5">
          {vm.specialtyBadge && (
            <div
              data-testid="tile-context-power-specialty-badge"
              className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold ${
                vm.structureType === 'vanometric_cell' || vm.structureType === 'zero_point_gen'
                  ? 'bg-[#13262E]/90 border-[#38BDF8]/55 text-[#BAE6FD]'
                  : vm.structureType === 'geothermal_generator'
                    ? 'bg-[#132926]/90 border-[#2DD4BF]/55 text-[#99F6E4]'
                    : vm.statusBadge === 'Night Standby'
                      ? 'bg-[#1A2433]/85 border-[#8FA8C9]/50 text-[#C7D9F0]'
                      : 'bg-[#172821]/85 border-[#71BD88]/50 text-[#C8F3D6]'
              }`}
            >
              {vm.structureType === 'vanometric_cell' || vm.structureType === 'zero_point_gen' ? (
                <Sparkles className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden />
              ) : vm.structureType === 'solar_panel' && vm.statusBadge === 'Night Standby' ? (
                <Moon className="w-3.5 h-3.5 text-[#9BB7DB] shrink-0" aria-hidden />
              ) : (
                <Zap className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
              )}
              <span className="min-w-0 leading-snug">{vm.specialtyBadge}</span>
            </div>
          )}

          {vm.fuel && (
            <div
              data-testid="tile-context-power-fuel"
              className="rounded-lg bg-[#11191C]/85 border border-[#3E5056]/70 px-2.5 py-2 space-y-1.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 font-semibold text-[#F1EDE2]">
                  <Flame className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" aria-hidden />
                  <span>Fuel Tank</span>
                </span>
                <span className="font-bold rf-nums text-[#F1EDE2]">
                  {vm.fuel.fuelPct}% · {vm.fuel.burnRateLabel}
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#1C282C] border border-white/10 overflow-hidden">
                <div
                  data-testid="tile-context-power-fuel-bar"
                  className={`h-full rounded-full transition-all ${
                    vm.fuel.fuelPct <= 0
                      ? 'bg-[#E56358]'
                      : vm.fuel.fuelPct < 35
                        ? 'bg-[#F59E0B]'
                        : 'bg-[#71BD88]'
                  }`}
                  style={{ width: `${vm.fuel.fuelPct}%` }}
                />
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[#AEC0C1]">
                <span className="rf-nums">
                  {vm.fuel.fuelResourceLabel} in stock:{' '}
                  <strong className="text-[#F1EDE2]">{vm.fuel.availableStock}</strong>
                </span>
                {vm.fuel.refuelDisabledReason ? (
                  <span
                    data-testid="tile-context-refuel-reason"
                    className="font-semibold text-[#FFD08A]"
                  >
                    {vm.fuel.refuelDisabledReason}
                  </span>
                ) : (
                  <span className="rf-nums text-[#9CE3B2] font-semibold">
                    Refuel cost: {vm.fuel.estimatedCost} {vm.fuel.fuelResourceLabel}
                  </span>
                )}
              </div>
            </div>
          )}

          {vm.wind && (
            <div
              data-testid="tile-context-power-wind"
              className="rounded-lg bg-[#13262E]/85 border border-[#65B5CE]/45 px-2.5 py-1.5 space-y-1 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-[#98DBEC]">
                  <Wind className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span data-testid="tile-context-wind-clearance">{vm.wind.clearanceLabel}</span>
                </span>
                <span className="font-bold text-[#F1EDE2] rf-nums">
                  Live Output: {formatSignedWatts(vm.wind.watts)}
                </span>
              </div>
              {vm.wind.obstructionWarning && (
                <div
                  data-testid="tile-context-wind-obstruction-warning"
                  className="rounded-md bg-[#2B2016]/90 border border-[#F1A543]/55 px-2 py-1 text-[#FFD08A] font-semibold leading-snug"
                >
                  {vm.wind.obstructionWarning}
                </div>
              )}
            </div>
          )}

          {vm.watermill && (
            <div
              data-testid="tile-context-power-watermill"
              className="rounded-lg bg-[#13262E]/85 border border-[#65B5CE]/45 px-2.5 py-1.5 space-y-1 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-1.5 font-semibold text-[#98DBEC]">
                  <Droplets className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>River Flow Efficiency: {vm.watermill.efficiencyPct}%</span>
                </span>
                <span className="font-bold text-[#F1EDE2] rf-nums">
                  Live Output: {formatSignedWatts(vm.watermill.watts)}
                </span>
              </div>
              {vm.watermill.overlapWarning && (
                <div
                  data-testid="tile-context-watermill-overlap-warning"
                  className="rounded-md bg-[#2B2016]/90 border border-[#F1A543]/55 px-2 py-1 text-[#FFD08A] font-semibold leading-snug"
                >
                  {vm.watermill.overlapWarning}
                </div>
              )}
            </div>
          )}

          {vm.powerSwitch && (
            <div
              data-testid="tile-context-power-switch"
              className="rounded-lg bg-[#11191C]/85 border border-[#3E5056]/70 px-2.5 py-1.5 space-y-1 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-semibold text-[#F1EDE2]">Colony Breaker</span>
                <span
                  className={`font-bold ${
                    vm.powerSwitch.loadShedActive ? 'text-[#FFD08A]' : 'text-[#9CE3B2]'
                  }`}
                >
                  {vm.powerSwitch.loadShedActive ? 'Load Shedding Active' : 'Full Industrial Power'}
                </span>
              </div>
              <p className="text-[#AEC0C1] leading-snug">{vm.powerSwitch.explanation}</p>
            </div>
          )}

          {vm.battery && (
            <div
              data-testid="tile-context-power-battery"
              className="rounded-lg bg-[#13262E]/85 border border-[#65B5CE]/45 px-2.5 py-2 space-y-1.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="font-semibold text-[#98DBEC]">Colony Battery Reserve</span>
                <span className="font-bold text-[#F1EDE2] rf-nums">
                  {vm.battery.storedWh} / {vm.battery.maxWh} Wh ({vm.battery.chargePct}%)
                </span>
              </div>
              <div className="w-full h-2 rounded-full bg-[#11191C] border border-white/10 overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#65B5CE] transition-all"
                  style={{ width: `${vm.battery.chargePct}%` }}
                />
              </div>
            </div>
          )}

          {vm.brokenDown && (
            <div
              data-testid="tile-context-breakdown-banner"
              className="rounded-lg bg-[#351E19]/90 border border-[#E56358]/60 px-2.5 py-1.5 space-y-0.5 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2 font-bold text-[#FFB4AC]">
                <span>Electrical Breakdown</span>
                <span className="rf-nums text-[#F1EDE2]">
                  Components: {vm.componentsAvailable}
                </span>
              </div>
              <div className="text-[#FFD08A] leading-snug">
                {vm.repairDisabledReason
                  ? `${vm.repairDisabledReason} to restore operation.`
                  : 'Spend 1 Component to immediately restore this generator.'}
              </div>
            </div>
          )}

          {machineFeedback && (
            <div
              role="status"
              data-testid="tile-context-power-feedback"
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border ${
                machineFeedback.ok
                  ? 'bg-[#172821] border-[#71BD88]/45 text-[#9CE3B2]'
                  : 'bg-[#2A1D1B] border-[#E56358]/45 text-[#FFB4AC]'
              }`}
            >
              {machineFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* Body: Production / Link / Broken Electric Machine Status & Controls */}
      {vm.kind === 'machine' && (
        <div data-testid="tile-context-machine-details" className="space-y-1.5">
          {vm.linkBonusLabel && (
            <div
              data-testid="tile-context-link-bonus"
              className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold ${
                vm.multiAnalyzerLinked || vm.workSpeedBonusPct > 0
                  ? 'bg-[#172821]/85 border-[#71BD88]/50 text-[#C8F3D6]'
                  : 'bg-[#11191C]/80 border-[#3E5056]/70 text-[#C9D6D9]'
              }`}
            >
              <Link2 className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
              <span className="min-w-0 leading-snug">{vm.linkBonusLabel}</span>
            </div>
          )}

          {vm.hydroponicsYieldPerDay !== null && (
            <div className="rounded-lg bg-[#13262E]/85 border border-[#65B5CE]/45 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]">
              <span className="flex items-center gap-1.5 min-w-0">
                <span className="text-[#98DBEC] font-semibold">Colony Hydroponics Output</span>
                {vm.sunLampBoostActive && (
                  <span
                    data-testid="tile-context-sun-lamp-boost"
                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#2B2413] border border-[#FACC15]/60 text-[#FDE047] text-[10px] font-bold leading-none shrink-0"
                  >
                    <Sun className="w-3 h-3 shrink-0" aria-hidden />
                    <span>Sun Lamp +35%</span>
                  </span>
                )}
              </span>
              <span className="font-bold text-[#F1EDE2] rf-nums">
                +{vm.hydroponicsYieldPerDay} Raw Food/day
              </span>
            </div>
          )}

          {vm.structureType === 'sun_lamp' && vm.sunLampBoostLabel && (
            <div
              data-testid="tile-context-sun-lamp-status"
              className={`rounded-lg border px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] font-semibold ${
                vm.sunLampBoostActive
                  ? 'bg-[#2B2413]/85 border-[#FACC15]/55 text-[#FEF08A]'
                  : vm.statusBadge === 'Night Standby'
                    ? 'bg-[#1A2433]/85 border-[#8FA8C9]/50 text-[#C7D9F0]'
                    : 'bg-[#2B2016]/85 border-[#F1A543]/55 text-[#FFD08A]'
              }`}
            >
              {vm.statusBadge === 'Night Standby' ? (
                <Moon className="w-3.5 h-3.5 text-[#9BB7DB] shrink-0" aria-hidden />
              ) : (
                <Sun className="w-3.5 h-3.5 text-[#FACC15] shrink-0" aria-hidden />
              )}
              <span className="min-w-0 leading-snug">{vm.sunLampBoostLabel}</span>
            </div>
          )}

          {vm.deepDrillYieldPerDay !== null && (
            <div
              data-testid="tile-context-deep-drill-yield"
              className="rounded-lg bg-[#13262E]/85 border border-[#65B5CE]/45 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
            >
              <span className="text-[#98DBEC] font-semibold">
                Passive Drill Output ({vm.deepDrillYieldPerDay.activeCount}/3 online)
              </span>
              <span className="font-bold text-[#F1EDE2] rf-nums">
                +{vm.deepDrillYieldPerDay.steelPerDay} Steel, +{vm.deepDrillYieldPerDay.stonePerDay} Stone/day
              </span>
            </div>
          )}

          {vm.sculpturesCount !== null && (
            <div
              data-testid="tile-context-art-gallery"
              className="rounded-lg bg-[#1D1B2E]/85 border border-[#A78BFA]/45 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
            >
              <span className="flex items-center gap-1.5 text-[#D8CCF8] font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-[#A78BFA] shrink-0" aria-hidden />
                <span>Frontier Gallery: {vm.sculpturesCount}/12</span>
              </span>
              <span className="font-bold text-[#F1EDE2] rf-nums">
                +{vm.sculptureBeautyBonus ?? 0} Colony Beauty
              </span>
            </div>
          )}

          {vm.brokenDown && (
            <div
              data-testid="tile-context-breakdown-banner"
              className="rounded-lg bg-[#351E19]/90 border border-[#E56358]/60 px-2.5 py-1.5 space-y-0.5 text-[11px]"
            >
              <div className="flex items-center justify-between gap-2 font-bold text-[#FFB4AC]">
                <span>Electrical Breakdown</span>
                <span className="rf-nums text-[#F1EDE2]">
                  Components: {vm.componentsAvailable}
                </span>
              </div>
              <div className="text-[#FFD08A] leading-snug">
                {vm.repairDisabledReason
                  ? `${vm.repairDisabledReason} to restore operation.`
                  : 'Spend 1 Component to immediately restore this machine.'}
              </div>
            </div>
          )}

          {!vm.brokenDown && vm.machineAction && (
            <div className="rounded-lg bg-[#11191C]/80 border border-[#3E5056]/70 px-2.5 py-1.5 flex flex-wrap items-center justify-between gap-1.5 text-[11px]">
              <span className="text-[#AEC0C1]">
                Cost: <strong className="text-[#F1EDE2]">{vm.machineAction.costLabel}</strong>
              </span>
              {vm.machineAction.disabledReason && (
                <span
                  data-testid="tile-context-machine-action-reason"
                  className="font-semibold text-[#FFD08A]"
                >
                  {vm.machineAction.disabledReason}
                </span>
              )}
            </div>
          )}

          {machineFeedback && (
            <div
              role="status"
              data-testid="tile-context-machine-feedback"
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border ${
                machineFeedback.ok
                  ? 'bg-[#172821] border-[#71BD88]/45 text-[#9CE3B2]'
                  : 'bg-[#2A1D1B] border-[#E56358]/45 text-[#FFB4AC]'
              }`}
            >
              {machineFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* Body: Wave 48 Alien Production, Power, Citadel Wall & Children's Schoolhouse */}
      {wave48Vm && (
        <div data-testid="wave48-alien-tile-panel" className="space-y-1.5 min-w-0">
          {wave48Vm.xenoLab && (
            <div
              data-testid="wave48-xeno-lab-card"
              className="rounded-lg bg-[#0F1E26]/90 border border-[#22D3EE]/55 px-2.5 py-2 space-y-2 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#A5F3FC] min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" aria-hidden />
                  <span className="break-words">Alien Salvage Vault &amp; Decoding Lab</span>
                </span>
                <span className="font-bold rf-nums text-[#F1EDE2] shrink-0">
                  {wave48Vm.xenoLab.powerDrawW}W · {wave48Vm.xenoLab.totalSalvageCount} Salvage
                </span>
              </div>

              <div
                data-testid="wave48-xeno-lab-vault"
                className="grid grid-cols-2 gap-1.5"
              >
                {wave48Vm.xenoLab.salvageVault.map((artifact) => (
                  <div
                    key={artifact.id}
                    className="min-w-0 rounded-md bg-[#11191C]/85 border border-[#3E5056]/70 px-2 py-1 flex items-center justify-between gap-1.5"
                  >
                    <span className="text-[#C9D6D9] truncate">{artifact.name}</span>
                    <span
                      className={`font-bold rf-nums shrink-0 ${
                        artifact.count > 0 ? 'text-[#22D3EE]' : 'text-[#74888B]'
                      }`}
                    >
                      {artifact.count}
                    </span>
                  </div>
                ))}
              </div>

              <div
                data-testid="wave48-xeno-lab-decoding"
                className="rounded-md bg-[#11191C]/80 border border-[#22D3EE]/40 px-2 py-1.5 space-y-1 min-w-0"
              >
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                  <span className="font-semibold text-[#F1EDE2] break-words">
                    {wave48Vm.xenoLab.decodingStatusLabel}
                  </span>
                  <span className="rf-nums text-[#98DBEC] shrink-0">
                    {wave48Vm.xenoLab.unlockedBlueprintCount}/{wave48Vm.xenoLab.totalBlueprintCount} Blueprints
                  </span>
                </div>
                {wave48Vm.xenoLab.activeDecoding && (
                  <>
                    <div className="h-1.5 rounded-full bg-[#1D2B30] overflow-hidden">
                      <div
                        className="h-full rounded-full bg-[#22D3EE]"
                        style={{ width: `${wave48Vm.xenoLab.activeDecoding.progressPct}%` }}
                      />
                    </div>
                    <div className="text-[#AEC0C1] leading-snug break-words">
                      Lead Scientist: {wave48Vm.xenoLab.activeDecoding.scientistName} ·{' '}
                      {wave48Vm.xenoLab.activeDecoding.eurekaCount} Eurekas ·{' '}
                      {wave48Vm.xenoLab.activeDecoding.glitchCount} Glitches
                    </div>
                  </>
                )}
              </div>

              <div
                data-testid="wave48-xeno-lab-links"
                className="flex items-center gap-1.5 text-[#C8F3D6] leading-snug break-words"
              >
                <Link2 className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                <span>{wave48Vm.xenoLab.linkSummaryLabel}</span>
              </div>
            </div>
          )}

          {wave48Vm.xenoForge && (
            <div
              data-testid="wave48-xeno-forge-card"
              className="rounded-lg bg-[#1A1228]/90 border border-[#A855F7]/55 px-2.5 py-2 space-y-2 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#E9D5FF] min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-[#C084FC] shrink-0" aria-hidden />
                  <span className="break-words">Alien Arsenal Crafting Bay</span>
                </span>
                <span className="font-bold rf-nums text-[#F1EDE2] shrink-0">
                  {wave48Vm.xenoForge.powerDrawW}W · {wave48Vm.xenoForge.totalForgedCount} Forged
                </span>
              </div>

              <div className="space-y-1.5">
                {wave48Vm.xenoForge.items.map((item) => (
                  <div
                    key={item.itemId}
                    data-testid={`wave48-forge-row-${item.itemId}`}
                    className="rounded-md bg-[#11191C]/85 border border-[#3E5056]/70 px-2 py-1.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0"
                  >
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-bold text-[#F1EDE2] break-words">{item.name}</span>
                        <span className="text-[10px] px-1.5 py-0.5 rounded bg-[#271C3B] border border-[#A855F7]/45 text-[#D8B4FE] font-semibold">
                          {item.categoryLabel}
                        </span>
                        <span className="rf-nums text-[#98DBEC] font-semibold">
                          Owned: {item.craftedCount}
                        </span>
                      </div>
                      <div className="text-[#9CE3B2] rf-nums leading-snug break-words">
                        {item.statsLabel}
                      </div>
                      <div className="text-[#AEC0C1] leading-snug break-words">
                        Cost: <strong className="text-[#F1EDE2]">{item.costLabel}</strong>
                      </div>
                      {item.disabledReason && (
                        <div className="text-[#FFD08A] font-semibold leading-snug break-words">
                          {item.disabledReason}
                        </div>
                      )}
                    </div>
                    <button
                      type="button"
                      data-testid={`wave48-forge-btn-${item.itemId}`}
                      disabled={!item.canCraft}
                      title={item.disabledReason ?? `Forge ${item.name} (${item.costLabel})`}
                      onClick={() =>
                        handleWave48Action({ kind: 'craft_alien_equipment', itemId: item.itemId })
                      }
                      className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
                    >
                      <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden />
                      <span>Forge {item.name}</span>
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {wave48Vm.androidCradle && (
            <div
              data-testid="wave48-android-cradle-card"
              className="rounded-lg bg-[#0F1F2E]/90 border border-[#38BDF8]/55 px-2.5 py-2 space-y-2 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#BAE6FD] min-w-0">
                  <Zap className="w-3.5 h-3.5 text-[#38BDF8] shrink-0" aria-hidden />
                  <span className="break-words">Xeno-Android Ascension Bay</span>
                </span>
                <span className="font-bold rf-nums text-[#F1EDE2] shrink-0">
                  {wave48Vm.androidCradle.powerDrawW}W · {wave48Vm.androidCradle.ascendedCount}/
                  {wave48Vm.androidCradle.maxAndroids} Androids
                </span>
              </div>

              <div className="rounded-md bg-[#11191C]/80 border border-[#3E5056]/70 px-2 py-1.5 space-y-0.5 text-[#C9D6D9]">
                <div className="break-words">
                  Ascension Cost:{' '}
                  <strong className="text-[#F1EDE2]">{wave48Vm.androidCradle.costLabel}</strong>
                </div>
                <div className="text-[#9CE3B2] leading-snug break-words">
                  Grants zero bleeding, -70°C to +80°C climate immunity, infection immunity &amp; +28% work/combat efficiency.
                </div>
              </div>

              {wave48Vm.androidCradle.ascendedNames.length > 0 && (
                <div
                  data-testid="wave48-android-ascended-roster"
                  className="text-[#98DBEC] font-semibold leading-snug break-words"
                >
                  Ascended Xeno-Androids: {wave48Vm.androidCradle.ascendedNames.join(', ')}
                </div>
              )}

              {wave48Vm.androidCradle.candidates.length === 0 ? (
                <div className="rounded-md bg-[#11191C]/80 border border-[#3E5056]/70 px-2 py-1.5 text-[#AEC0C1]">
                  No eligible adult colonists currently awaiting Xeno-Android ascension.
                </div>
              ) : (
                <div className="space-y-1.5">
                  {wave48Vm.androidCradle.candidates.slice(0, 6).map((cand) => (
                    <div
                      key={cand.colonistId}
                      data-testid={`wave48-android-candidate-${cand.colonistId}`}
                      className="rounded-md bg-[#11191C]/85 border border-[#3E5056]/70 px-2 py-1.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 min-w-0"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-bold text-[#F1EDE2] break-words">
                          {cand.colonistName}
                        </div>
                        <div className="text-[#AEC0C1] leading-snug break-words">
                          {cand.creedReactionLabel}
                        </div>
                        {cand.disabledReason && (
                          <div className="text-[#FFD08A] font-semibold leading-snug break-words">
                            {cand.disabledReason}
                          </div>
                        )}
                      </div>
                      <button
                        type="button"
                        data-testid={`wave48-ascend-btn-${cand.colonistId}`}
                        disabled={!cand.canAscend}
                        title={
                          cand.disabledReason ??
                          `Ascend ${cand.colonistName} (${wave48Vm.androidCradle!.costLabel})`
                        }
                        onClick={() =>
                          handleWave48Action({
                            kind: 'ascend_android',
                            colonistId: cand.colonistId,
                          })
                        }
                        className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5 shrink-0"
                      >
                        <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden />
                        <span>Ascend {cand.colonistName}</span>
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {wave48Vm.synthKitchen && (
            <div
              data-testid="wave48-synth-kitchen-card"
              className="rounded-lg bg-[#0F2422]/90 border border-[#14B8A6]/55 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#99F6E4] min-w-0">
                  <Cog className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0" aria-hidden />
                  <span className="break-words">Molecular Synth-Kitchen</span>
                </span>
                <span className="font-bold rf-nums text-[#F1EDE2] shrink-0">
                  {wave48Vm.synthKitchen.powerDrawW}W · Raw Food: {wave48Vm.synthKitchen.rawFoodAvailable} · Meals:{' '}
                  {wave48Vm.synthKitchen.mealsStock}
                </span>
              </div>
              <p className="text-[#C9D6D9] leading-snug break-words">
                Zero-waste molecular cooking converts {wave48Vm.synthKitchen.rawFoodCost} Raw Food into{' '}
                {wave48Vm.synthKitchen.mealsProduced} high-nutrition Meals.
              </p>
              {wave48Vm.synthKitchen.disabledReason && (
                <div
                  data-testid="wave48-synth-kitchen-reason"
                  className="text-[#FFD08A] font-semibold leading-snug break-words"
                >
                  {wave48Vm.synthKitchen.disabledReason}
                </div>
              )}
              <button
                type="button"
                data-testid="wave48-synth-meals-btn"
                disabled={!wave48Vm.synthKitchen.canRun}
                title={
                  wave48Vm.synthKitchen.disabledReason ?? wave48Vm.synthKitchen.actionLabel
                }
                onClick={() => handleWave48Action({ kind: 'synth_kitchen_batch' })}
                className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Sparkles className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span>{wave48Vm.synthKitchen.actionLabel}</span>
              </button>
            </div>
          )}

          {wave48Vm.zeroPointGen && (
            <div
              data-testid="wave48-zero-point-card"
              className="rounded-lg bg-[#0D212B]/90 border border-[#06B6D4]/60 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#A5F3FC] min-w-0">
                  <Zap className="w-3.5 h-3.5 text-[#22D3EE] shrink-0" aria-hidden />
                  <span className="break-words">{wave48Vm.zeroPointGen.wattageHeadline}</span>
                </span>
                <span className="font-bold rf-nums text-[#F1EDE2] shrink-0">
                  {wave48Vm.zeroPointGen.operationalReactors}/{wave48Vm.zeroPointGen.builtReactors} Online
                </span>
              </div>
              <div className="text-[#9CE3B2] font-semibold leading-snug break-words">
                {wave48Vm.zeroPointGen.fuelRequirementLabel}
              </div>
              <div
                data-testid="wave48-zero-point-grid-summary"
                className="rounded-md bg-[#11191C]/85 border border-[#3E5056]/70 px-2 py-1 text-[#C9D6D9] rf-nums leading-snug break-words"
              >
                {wave48Vm.zeroPointGen.gridSummaryLabel}
              </div>
            </div>
          )}

          {wave48Vm.bioAlloyWall && (
            <div
              data-testid="wave48-bio-alloy-wall-card"
              className="rounded-lg bg-[#0D2322]/90 border border-[#14B8A6]/60 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#99F6E4] min-w-0">
                  <Shield className="w-3.5 h-3.5 text-[#2DD4BF] shrink-0" aria-hidden />
                  <span className="break-words">Self-Healing Bio-Alloy Citadel Wall</span>
                </span>
                <span className="font-bold rf-nums text-[#F1EDE2] shrink-0">
                  {wave48Vm.bioAlloyWall.hp}/{wave48Vm.bioAlloyWall.maxHp} HP ·{' '}
                  {wave48Vm.bioAlloyWall.coverLabel}
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#1D2B30] overflow-hidden">
                <div
                  className="h-full rounded-full bg-[#2DD4BF]"
                  style={{ width: `${wave48Vm.bioAlloyWall.hpPct}%` }}
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span
                  data-testid="wave48-bio-alloy-regen"
                  className={`font-semibold break-words ${
                    wave48Vm.bioAlloyWall.regenPausedByFire ? 'text-[#FFB4AC]' : 'text-[#9CE3B2]'
                  }`}
                >
                  {wave48Vm.bioAlloyWall.regenStatusLabel}
                </span>
                <span className="rf-nums text-[#AEC0C1] shrink-0">
                  Colony Citadel Walls: {wave48Vm.bioAlloyWall.colonyBioAlloyWallCount}
                </span>
              </div>
              <p className="text-[#AEC0C1] leading-snug break-words">
                {wave48Vm.bioAlloyWall.insulationNote}
              </p>
            </div>
          )}

          {wave48Vm.civilizationPerk && (
            <div
              data-testid="wave48-civ-perk-card"
              className="rounded-lg bg-[#17162B]/90 border border-[#818CF8]/60 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#E0E7FF] min-w-0">
                  <Rocket className="w-3.5 h-3.5 text-[#C084FC] shrink-0" aria-hidden />
                  <span className="break-words">{wave48Vm.civilizationPerk.perkTitle}</span>
                </span>
                <span
                  data-testid="wave48-civ-perk-badge"
                  className={`inline-flex items-center self-start sm:self-auto px-1.5 py-0.5 rounded-md border text-[10px] font-bold leading-none shrink-0 ${
                    wave48Vm.operational
                      ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                      : 'bg-[#2B2016] border-[#F1A543]/65 text-[#FFD08A]'
                  }`}
                >
                  {wave48Vm.civilizationPerk.perkStatusBadge}
                </span>
              </div>
              <p className="text-[#C9D6D9] leading-snug break-words">
                {wave48Vm.civilizationPerk.perkSummary}
              </p>
              <div className="flex flex-wrap items-center gap-1.5">
                {wave48Vm.civilizationPerk.perkMetrics.map((metric) => (
                  <span
                    key={metric}
                    className="px-2 py-0.5 rounded-md bg-[#11191C]/85 border border-[#818CF8]/45 text-[#E0E7FF] font-semibold rf-nums"
                  >
                    {metric}
                  </span>
                ))}
              </div>
              <div className="text-[#AEC0C1] rf-nums">
                Active Colony Units: {wave48Vm.civilizationPerk.activeUnits}/
                {wave48Vm.civilizationPerk.builtUnits}
              </div>
            </div>
          )}

          {wave48Vm.schoolhouse && (
            <div
              data-testid="wave48-schoolhouse-card"
              className="rounded-lg bg-[#241D12]/90 border border-[#F59E0B]/60 px-2.5 py-2 space-y-2 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#FDE68A] min-w-0">
                  <BookOpen className="w-3.5 h-3.5 text-[#F59E0B] shrink-0" aria-hidden />
                  <span className="break-words">Indoor Children&apos;s Schoolhouse &amp; Playroom</span>
                </span>
                <span
                  data-testid="wave48-schoolhouse-shelter-badge"
                  className={`inline-flex items-center self-start sm:self-auto gap-1 px-1.5 py-0.5 rounded-md border text-[10px] font-bold leading-none shrink-0 ${
                    wave48Vm.schoolhouse.indoors
                      ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                      : 'bg-[#2B2016] border-[#F1A543]/65 text-[#FFD08A]'
                  }`}
                >
                  <Home className="w-3 h-3 shrink-0" aria-hidden />
                  <span>{wave48Vm.schoolhouse.shelterBadge}</span>
                </span>
              </div>

              <p className="text-[#C9D6D9] leading-snug break-words">
                {wave48Vm.schoolhouse.shelterNote}
              </p>

              {wave48Vm.schoolhouse.children.length === 0 ? (
                <div
                  data-testid="wave48-schoolhouse-empty"
                  className="rounded-md bg-[#11191C]/80 border border-[#3E5056]/70 px-2 py-1.5 text-[#AEC0C1]"
                >
                  No colony children enrolled yet. Children born in the colony will gather here to study and play indoors.
                </div>
              ) : (
                <div data-testid="wave48-schoolhouse-children" className="space-y-1.5">
                  {wave48Vm.schoolhouse.children.map((child) => (
                    <div
                      key={child.id}
                      data-testid={`wave48-school-child-${child.id}`}
                      className="rounded-md bg-[#11191C]/85 border border-[#3E5056]/70 px-2 py-1.5 space-y-1 min-w-0"
                    >
                      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                        <span className="font-bold text-[#F1EDE2] break-words">
                          {child.summaryLabel}
                        </span>
                        <span className="rf-nums font-bold text-[#9CE3B2] shrink-0">
                          {child.schoolingPct}% Schooling
                        </span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#1D2B30] overflow-hidden">
                        <div
                          className="h-full rounded-full bg-[#F59E0B]"
                          style={{ width: `${child.schoolingPct}%` }}
                        />
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-1 text-[#AEC0C1]">
                        <span>{child.activityLabel}</span>
                        <span>Trait: {child.traitLabel}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}

              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[#AEC0C1] min-w-0">
                <span className="rf-nums">
                  Silver in stock:{' '}
                  <strong className="text-[#F1EDE2]">{wave48Vm.schoolhouse.silverAvailable}</strong>
                </span>
                {wave48Vm.schoolhouse.supplySlatesDisabledReason && (
                  <span
                    data-testid="wave48-schoolhouse-slates-reason"
                    className="font-semibold text-[#FFD08A] break-words"
                  >
                    {wave48Vm.schoolhouse.supplySlatesDisabledReason}
                  </span>
                )}
              </div>

              <button
                type="button"
                data-testid="wave48-supply-slates-btn"
                disabled={!wave48Vm.schoolhouse.canSupplySlates}
                title={
                  wave48Vm.schoolhouse.supplySlatesDisabledReason ??
                  wave48Vm.schoolhouse.supplySlatesLabel
                }
                onClick={() => handleWave48Action({ kind: 'supply_study_slates' })}
                className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span>{wave48Vm.schoolhouse.supplySlatesLabel}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Body: Wave 32 Frontier Tile (Layered Defense, Wall Tier-Up, Bed Rest & Riverbank) */}
      {vm.kind === 'frontier' && (
        <div data-testid="tile-context-frontier-details" className="space-y-1.5">
          {vm.frontier.layeredDefense && (
            <div
              data-testid="tile-context-layered-defense"
              className="rounded-lg bg-[#11191C]/85 border border-[#3E5056]/70 px-2.5 py-2 space-y-1.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 font-semibold text-[#F1EDE2]">
                  <Shield className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                  <span>Layered Defense Readout</span>
                </span>
                <span
                  data-testid="tile-context-defense-cover-comparison"
                  className="font-bold rf-nums text-[#98DBEC]"
                >
                  {vm.frontier.layeredDefense.coverComparisonLabel}
                </span>
              </div>
              <p className="text-[#AEC0C1] leading-snug">
                {vm.frontier.layeredDefense.coverDetail}
              </p>
              <div
                data-testid="tile-context-turret-blast-spacing"
                className={`rounded-md border px-2 py-1 leading-snug font-semibold ${
                  vm.frontier.layeredDefense.blastSpacingSafe
                    ? 'bg-[#172821]/80 border-[#71BD88]/45 text-[#9CE3B2]'
                    : 'bg-[#351E19]/90 border-[#E56358]/60 text-[#FFB4AC]'
                }`}
              >
                <span>{vm.frontier.layeredDefense.blastSpacingBadge}: </span>
                <span className="font-normal text-[#F1EDE2]">
                  {vm.frontier.layeredDefense.blastSpacingDetail}
                </span>
              </div>
              <div
                data-testid="tile-context-ied-mortar-readiness"
                className="grid grid-cols-1 sm:grid-cols-2 gap-1.5"
              >
                <div className="min-w-0 rounded-md bg-[#13262E]/75 border border-[#65B5CE]/40 px-2 py-1 text-[#C9D6D9] leading-snug">
                  {vm.frontier.layeredDefense.mortarReadinessLabel}
                </div>
                <div className="min-w-0 rounded-md bg-[#13262E]/75 border border-[#65B5CE]/40 px-2 py-1 text-[#C9D6D9] leading-snug">
                  {vm.frontier.layeredDefense.iedReadinessLabel}
                </div>
              </div>
            </div>
          )}

          {vm.frontier.wallTierUp && (
            <div
              data-testid="tile-context-wall-tier-up"
              className="rounded-lg bg-[#11191C]/85 border border-[#E8AD55]/45 px-2.5 py-2 space-y-1 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 font-semibold text-[#F1EDE2]">
                  <ArrowUpCircle className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                  <span>Architectural Wall Tier-Up</span>
                </span>
                <span className="font-bold rf-nums text-[#E8AD55]">
                  Tier {vm.frontier.wallTierUp.currentTier}/3
                </span>
              </div>
              {vm.frontier.wallTierUp.isMaxTier ? (
                <div className="text-[#9CE3B2] font-semibold leading-snug">
                  Reinforced Steel Citadel active (maximum fortification tier).
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-1.5 text-[#AEC0C1]">
                  <span>
                    Upgrade Cost:{' '}
                    <strong className="text-[#F1EDE2]">{vm.frontier.wallTierUp.costLabel}</strong>
                    {vm.frontier.wallTierUp.hpGain > 0 && (
                      <span className="rf-nums text-[#9CE3B2]">
                        {' '}
                        (+{vm.frontier.wallTierUp.hpGain} HP)
                      </span>
                    )}
                  </span>
                  {vm.frontier.wallTierUp.disabledReason && (
                    <span
                      data-testid="tile-context-wall-tier-up-reason"
                      className="font-semibold text-[#FFD08A]"
                    >
                      {vm.frontier.wallTierUp.disabledReason}
                    </span>
                  )}
                </div>
              )}
            </div>
          )}

          {vm.frontier.medicalBedRest && (
            <div
              data-testid="tile-context-medical-bed-rest"
              className="rounded-lg bg-[#13262E]/85 border border-[#71BD88]/50 px-2.5 py-2 space-y-1.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 font-semibold text-[#9CE3B2]">
                  <HeartPulse className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>Mandatory Bed Rest Recovery</span>
                </span>
                <span
                  data-testid="tile-context-bed-rest-multiplier"
                  className="font-bold rf-nums text-[#F1EDE2]"
                >
                  {vm.frontier.medicalBedRest.bedRestRateLabel}
                </span>
              </div>
              <div className="flex flex-wrap items-center justify-between gap-1.5 text-[#C9D6D9]">
                <span>{vm.frontier.medicalBedRest.linkedDeviceLabel}</span>
                <span className="rf-nums text-[#AEC0C1]">
                  Off-bed penalty: {vm.frontier.medicalBedRest.offBedMultiplier.toFixed(2)}x
                </span>
              </div>
              {vm.frontier.medicalBedRest.vitalsMonitorHint && (
                <p className="text-[#FFD08A] leading-snug">
                  {vm.frontier.medicalBedRest.vitalsMonitorHint}
                </p>
              )}
            </div>
          )}

          {vm.frontier.riverbankFrontier && (
            <div
              data-testid="tile-context-riverbank-frontier"
              className="rounded-lg bg-[#13262E]/85 border border-[#65B5CE]/55 px-2.5 py-2 space-y-1.5 text-[11px]"
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <span className="flex items-center gap-1.5 font-semibold text-[#98DBEC]">
                  <Anchor className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>Riverbank Fishing Pier &amp; Transport</span>
                </span>
                <span className="font-bold rf-nums text-[#F1EDE2]">
                  +{vm.frontier.riverbankFrontier.fishingPierBonusPct}% Pier Catch (
                  {vm.frontier.riverbankFrontier.seasonLabel})
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <div className="min-w-0 rounded-md bg-[#11191C]/80 border border-[#3E5056]/70 px-2 py-1 text-[#C9D6D9] leading-snug">
                  <div className="font-semibold text-[#F1EDE2]">
                    {vm.frontier.riverbankFrontier.pierReadinessLabel}
                  </div>
                  <div className="rf-nums text-[#AEC0C1]">
                    Est. {vm.frontier.riverbankFrontier.baseCatchPerDay.toFixed(1)} →{' '}
                    {vm.frontier.riverbankFrontier.pierCatchPerDay.toFixed(1)} Raw Food/day
                  </div>
                </div>
                <div className="min-w-0 rounded-md bg-[#11191C]/80 border border-[#3E5056]/70 px-2 py-1 text-[#C9D6D9] leading-snug">
                  <div className="font-semibold text-[#F1EDE2]">
                    {vm.frontier.riverbankFrontier.riverSkiffReadinessLabel}
                  </div>
                  <div className="rf-nums text-[#AEC0C1]">
                    Build Cost: {vm.frontier.riverbankFrontier.riverSkiffCostLabel}
                  </div>
                </div>
              </div>
            </div>
          )}

          {machineFeedback && (
            <div
              role="status"
              data-testid="tile-context-frontier-feedback"
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border ${
                machineFeedback.ok
                  ? 'bg-[#172821] border-[#71BD88]/45 text-[#9CE3B2]'
                  : 'bg-[#2A1D1B] border-[#E56358]/45 text-[#FFB4AC]'
              }`}
            >
              {machineFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* Wave 36: Room Comfort, Cold-Chain Freezer & RimWorld Structures/Furniture */}
      {wave36Vm && wave36Vm.hasContext && (
        <div
          data-testid="tile-context-wave36-structures-temp"
          className="space-y-1.5 min-w-0"
        >
          {vm.kind === 'structures_temp' && vm.description && (
            <p className="text-[11px] text-[#C9D6D9] leading-snug break-words">
              {vm.description}
            </p>
          )}

          {wave36Vm.inspectedPlacement?.roofSupportNote && (
            <div
              data-testid="tile-context-wave36-roof-support"
              className="rounded-lg bg-[#11191C]/85 border border-[#E8AD55]/45 px-2.5 py-2 text-[11px] text-[#C9D6D9] leading-snug break-words"
            >
              {wave36Vm.inspectedPlacement.roofSupportNote}
            </div>
          )}

          {wave36Vm.roomComfort && (
            <div
              data-testid="tile-context-wave36-room-comfort"
              className="rounded-lg bg-[#13262E]/85 border border-[#71BD88]/50 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#9CE3B2] min-w-0">
                  <Home className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span className="break-words">
                    Room Comfort · {wave36Vm.roomComfort.roomName}
                  </span>
                </span>
                {wave36Vm.roomComfort.totalComfortPct > 0 && (
                  <span
                    data-testid="tile-context-wave36-comfort-pct"
                    className="font-bold rf-nums text-[#F1EDE2] shrink-0"
                  >
                    {wave36Vm.roomComfort.totalComfortPct}% Comfort
                  </span>
                )}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                <div className="min-w-0 rounded-md bg-[#11191C]/80 border border-[#3E5056]/70 px-2 py-1 text-[#C9D6D9] leading-snug">
                  <div className="font-semibold text-[#F1EDE2]">
                    Dresser Link (Max 1):{' '}
                    <span
                      className={
                        wave36Vm.roomComfort.dresserLinked ? 'text-[#9CE3B2]' : 'text-[#FFD08A]'
                      }
                    >
                      {wave36Vm.roomComfort.dresserLinked
                        ? `Linked (+${wave36Vm.roomComfort.dresserBonusPct}%)`
                        : 'Not Linked'}
                    </span>
                  </div>
                </div>
                <div className="min-w-0 rounded-md bg-[#11191C]/80 border border-[#3E5056]/70 px-2 py-1 text-[#C9D6D9] leading-snug">
                  <div className="font-semibold text-[#F1EDE2]">
                    End Table Link (Max 1):{' '}
                    <span
                      className={
                        wave36Vm.roomComfort.endTableLinked ? 'text-[#9CE3B2]' : 'text-[#FFD08A]'
                      }
                    >
                      {wave36Vm.roomComfort.endTableLinked
                        ? `Linked (+${wave36Vm.roomComfort.endTableBonusPct}%)`
                        : 'Not Linked'}
                    </span>
                  </div>
                </div>
              </div>

              <p className="text-[#AEC0C1] leading-snug break-words">
                {wave36Vm.roomComfort.linkRuleLabel}
                {wave36Vm.roomComfort.spouseMoodBonus > 0
                  ? ` · Spouse +${wave36Vm.roomComfort.spouseMoodBonus} mood`
                  : ''}
                {wave36Vm.roomComfort.noblePrestigeBonus > 0
                  ? ` · Prestige +${wave36Vm.roomComfort.noblePrestigeBonus} · ${wave36Vm.roomComfort.restMultiplier.toFixed(2)}× rest`
                  : ''}
                {wave36Vm.roomComfort.immunityBonusPct > 0
                  ? ` · +${wave36Vm.roomComfort.immunityBonusPct}% immunity · +${wave36Vm.roomComfort.surgeryBonusPct}% surgery`
                  : ''}
              </p>
            </div>
          )}

          {wave36Vm.coldChain && (
            <div
              data-testid="tile-context-wave36-cold-chain"
              className="rounded-lg bg-[#11191C]/85 border border-[#65B5CE]/55 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#98DBEC] min-w-0">
                  <Wind className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span className="break-words">
                    Cold-Chain Freezer · {wave36Vm.coldChain.roomName}
                  </span>
                </span>
                <span
                  data-testid="tile-context-wave36-cold-chain-badge"
                  className={`font-bold rf-nums shrink-0 ${
                    wave36Vm.coldChain.status === 'frozen'
                      ? 'text-[#98DBEC]'
                      : wave36Vm.coldChain.status === 'refrigerated'
                        ? 'text-[#9CE3B2]'
                        : 'text-[#FFD08A]'
                  }`}
                >
                  {wave36Vm.coldChain.tempC}°C · {wave36Vm.coldChain.statusBadge}
                </span>
              </div>
              <div className="font-semibold text-[#F1EDE2] leading-snug break-words">
                {wave36Vm.coldChain.spoilageLabel}
              </div>
              <p className="text-[#AEC0C1] leading-snug break-words">
                {wave36Vm.coldChain.comparisonLabel}
              </p>
            </div>
          )}

          {wave36Vm.autodoor && (
            <div
              data-testid="tile-context-wave36-autodoor"
              className="rounded-lg bg-[#11191C]/85 border border-[#E8AD55]/50 px-2.5 py-2 space-y-1 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#F1EDE2] min-w-0">
                  <Zap className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                  <span className="break-words">Autodoor Motor Drive</span>
                </span>
                <span
                  data-testid="tile-context-wave36-autodoor-speed"
                  className={`font-bold rf-nums shrink-0 ${
                    wave36Vm.autodoor.powered ? 'text-[#9CE3B2]' : 'text-[#FFB4AC]'
                  }`}
                >
                  {wave36Vm.autodoor.openSpeedMultiplier}× · {wave36Vm.autodoor.powerDrawW}W
                </span>
              </div>
              <p className="text-[#C9D6D9] leading-snug break-words">
                {wave36Vm.autodoor.detailLabel}
              </p>
              <p className="text-[#AEC0C1] leading-snug break-words">
                {wave36Vm.autodoor.speedComparisonLabel}
              </p>
            </div>
          )}

          {wave36Vm.passiveCooler && (
            <div
              data-testid="tile-context-wave36-passive-cooler"
              className="rounded-lg bg-[#11191C]/85 border border-[#65B5CE]/50 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#F1EDE2] min-w-0">
                  <Flame className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                  <span className="break-words">Passive Cooler Wood Fuel</span>
                </span>
                <span
                  data-testid="tile-context-wave36-cooler-fuel"
                  className={`font-bold rf-nums shrink-0 ${
                    wave36Vm.passiveCooler.fuelWood > 0 ? 'text-[#9CE3B2]' : 'text-[#FFB4AC]'
                  }`}
                >
                  {wave36Vm.passiveCooler.fuelWood}/{wave36Vm.passiveCooler.maxFuelWood} Wood (
                  {wave36Vm.passiveCooler.fuelPct}%)
                </span>
              </div>
              <div className="h-1.5 rounded-full bg-[#1D2B30] overflow-hidden">
                <div
                  className={`h-full rounded-full ${
                    wave36Vm.passiveCooler.fuelPct > 25 ? 'bg-[#71BD88]' : 'bg-[#F1A543]'
                  }`}
                  style={{ width: `${Math.max(0, Math.min(100, wave36Vm.passiveCooler.fuelPct))}%` }}
                />
              </div>
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[#AEC0C1]">
                <span className="break-words">{wave36Vm.passiveCooler.specLabel}</span>
                <span className="rf-nums shrink-0">
                  ~{wave36Vm.passiveCooler.daysRemaining}d left
                </span>
              </div>
              <button
                type="button"
                data-testid="tile-context-wave36-refuel-cooler-btn"
                disabled={!wave36Vm.passiveCooler.canRefuel}
                title={
                  wave36Vm.passiveCooler.refuelDisabledReason ??
                  wave36Vm.passiveCooler.refuelLabel
                }
                onClick={() => handleWave36RefuelCooler(wave36Vm.passiveCooler!.uid)}
                className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5"
              >
                <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden />
                <span>{wave36Vm.passiveCooler.refuelLabel}</span>
              </button>
            </div>
          )}

          {wave36Vm.recreation && (
            <div
              data-testid="tile-context-wave36-recreation"
              className="rounded-lg bg-[#13262E]/85 border border-[#E8AD55]/50 px-2.5 py-2 space-y-1 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="flex items-center gap-1.5 font-semibold text-[#F1EDE2] min-w-0">
                  <Sparkles className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
                  <span className="break-words">
                    {wave36Vm.recreation.title} · {wave36Vm.recreation.recreationKindLabel}
                  </span>
                </span>
                <span className="font-bold text-[#E8AD55] shrink-0">
                  {wave36Vm.recreation.qualityLabel}
                </span>
              </div>
              <div className="font-semibold text-[#9CE3B2] rf-nums">
                {wave36Vm.recreation.summaryLabel}
              </div>
              <p className="text-[#AEC0C1] leading-snug break-words">
                Trains {wave36Vm.recreation.trainedSkillLabel} skill · {wave36Vm.recreation.clearanceLabel}
              </p>
            </div>
          )}

          {wave36Vm.quickBuildActions.length > 0 && (
            <div
              data-testid="tile-context-wave36-build-actions"
              className="rounded-lg bg-[#11191C]/80 border border-[#3E5056]/70 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
            >
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
                <span className="font-semibold text-[#F1EDE2]">
                  1-Tap RimWorld Build Actions
                </span>
                <span className="text-[#AEC0C1] shrink-0">Paid from colony stock</span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {wave36Vm.quickBuildActions.map((act) => (
                  <button
                    key={act.structureId}
                    type="button"
                    data-testid={`tile-context-wave36-build-${act.structureId}`}
                    disabled={!act.canBuild}
                    title={act.disabledReason ?? `${act.label} (${act.costLabel})`}
                    onClick={() => handleWave36BuildStructure(act)}
                    className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5"
                  >
                    <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden />
                    <span>
                      {act.label} ({act.costLabel})
                    </span>
                  </button>
                ))}
              </div>
            </div>
          )}

          {vm.kind === 'structures_temp' && machineFeedback && (
            <div
              role="status"
              data-testid="tile-context-wave36-feedback"
              className={`rounded-lg px-2.5 py-1.5 text-[11px] font-semibold border ${
                machineFeedback.ok
                  ? 'bg-[#172821] border-[#71BD88]/45 text-[#9CE3B2]'
                  : 'bg-[#2A1D1B] border-[#E56358]/45 text-[#FFB4AC]'
              }`}
            >
              {machineFeedback.text}
            </div>
          )}
        </div>
      )}

      {/* Wave 62: 1-Tap Room Impressiveness (7-Tier) & Masterwork Engraving Card */}
      {renderWave62RoomQualityCard()}

      {/* Wave 69: Citadel Material Era & Thermal Status Strip */}
      {renderWave69TileArchStrip()}

      {/* Wave 42: District Quarter & Siege Fortification Tile Inspector */}
      {wave42Vm && (
        <div
          data-testid="wave42-tile-district-card"
          className="rounded-lg bg-[#11191C]/85 border border-[#E8AD55]/45 px-2.5 py-2 space-y-1.5 text-[11px] min-w-0"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 min-w-0">
            <span className="flex items-center gap-1.5 font-semibold text-[#F1EDE2] min-w-0">
              <Shield className="w-3.5 h-3.5 text-[#E8AD55] shrink-0" aria-hidden />
              <span data-testid="wave42-tile-quarter-name" className="break-words">
                {wave42Vm.quarterName}
              </span>
            </span>
            <span
              data-testid="wave42-tile-siege-badge"
              className={`inline-flex items-center self-start sm:self-auto px-1.5 py-0.5 rounded-md border text-[10px] font-bold leading-none shrink-0 ${
                wave42Vm.defenseCoverageBadge === 'Active Siege Threat'
                  ? 'bg-[#351E19] border-[#E56358]/70 text-[#FFB4AC]'
                  : wave42Vm.defenseCoverageBadge === 'Bastion Covered'
                    ? 'bg-[#172821] border-[#71BD88]/60 text-[#9CE3B2]'
                    : 'bg-[#2B2016] border-[#F1A543]/65 text-[#FFD08A]'
              }`}
            >
              {wave42Vm.defenseCoverageBadge}
            </span>
          </div>

          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1 text-[#AEC0C1] min-w-0">
            <span data-testid="wave42-tile-quarter-tier" className="font-semibold text-[#C9D6D9] break-words">
              {wave42Vm.quarterTierLabel}
              {wave42Vm.quarterTier > 0 ? ` · Score ${wave42Vm.quarterScore}/100` : ''}
            </span>
            <span className="rf-nums shrink-0 text-[#98DBEC]">
              Turrets Covering: {wave42Vm.turretCoverageCount}
            </span>
          </div>

          <p className="text-[#AEC0C1] leading-snug break-words">
            {wave42Vm.tacticalSummary}
          </p>

          {(wave42Vm.sandbagAction.applicable || wave42Vm.wallReinforceAction.applicable) && (
            <div className="flex flex-col sm:flex-row gap-1.5 pt-0.5">
              {wave42Vm.sandbagAction.applicable && (
                <button
                  type="button"
                  data-testid="wave42-tile-fort-sandbag-btn"
                  disabled={!wave42Vm.sandbagAction.canExecute}
                  title={
                    wave42Vm.sandbagAction.disabledReason ??
                    `${wave42Vm.sandbagAction.label} (${wave42Vm.sandbagAction.costLabel})`
                  }
                  onClick={() => handleWave42FortificationAction('sandbag')}
                  className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <Shield className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>
                    {wave42Vm.sandbagAction.label} ({wave42Vm.sandbagAction.costLabel})
                  </span>
                </button>
              )}

              {wave42Vm.wallReinforceAction.applicable && (
                <button
                  type="button"
                  data-testid="wave42-tile-fort-reinforce-btn"
                  disabled={!wave42Vm.wallReinforceAction.canExecute}
                  title={
                    wave42Vm.wallReinforceAction.disabledReason ??
                    `${wave42Vm.wallReinforceAction.label} (${wave42Vm.wallReinforceAction.costLabel})`
                  }
                  onClick={() => handleWave42FortificationAction('wall_reinforce')}
                  className="min-h-[44px] w-full sm:w-auto px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center justify-center gap-1.5"
                >
                  <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden />
                  <span>
                    {wave42Vm.wallReinforceAction.label} ({wave42Vm.wallReinforceAction.costLabel})
                  </span>
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* 1-Tap Action Row (>= 44px tap targets) */}
      <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
        {vm.kind === 'depot' && (
          <button
            type="button"
            data-testid="tile-context-open-depot-btn"
            onClick={onOpenDepotLedger}
            className="min-h-[44px] px-3 rounded-xl rim-btn-brass text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <BookOpen className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>Open Depot Ledger</span>
          </button>
        )}

        {vm.kind === 'starship' && vm.canLaunch && (
          <button
            type="button"
            data-testid="tile-context-launch-btn"
            onClick={onLaunchStarship}
            className="min-h-[44px] px-3.5 rounded-xl rim-btn-brass text-xs font-extrabold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Rocket className="w-4 h-4 shrink-0" aria-hidden />
            <span>Launch Starship</span>
          </button>
        )}

        {vm.kind === 'starship' && vm.launchActive && onOpenLaunchStatus && (
          <button
            type="button"
            data-testid="tile-context-launch-status-btn"
            onClick={onOpenLaunchStatus}
            className="min-h-[44px] px-3 rounded-xl bg-[#65B5CE]/25 border border-[#65B5CE] text-[#F1EDE2] text-xs font-bold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Rocket className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>Launch Status</span>
          </button>
        )}

        {(vm.kind === 'machine' || vm.kind === 'power') && vm.brokenDown && (
          <button
            type="button"
            data-testid="tile-context-repair-machine-btn"
            disabled={!vm.canRepair}
            title={vm.repairDisabledReason ?? vm.repairLabel}
            onClick={handleRepairMachine}
            className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Wrench className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>{vm.repairLabel}</span>
          </button>
        )}

        {vm.kind === 'power' && vm.fuel && (
          <button
            type="button"
            data-testid="tile-context-refuel-generator-btn"
            disabled={!vm.fuel.canRefuel}
            title={
              vm.fuel.refuelDisabledReason ??
              `${vm.fuel.refuelLabel} (${vm.fuel.estimatedCost} ${vm.fuel.fuelResourceLabel})`
            }
            onClick={handleRefuelGenerator}
            className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Flame className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>{vm.fuel.refuelLabel}</span>
          </button>
        )}

        {vm.kind === 'power' && vm.powerSwitch && (
          <button
            type="button"
            data-testid="tile-context-flip-switch-btn"
            disabled={!vm.powerSwitch.canToggle}
            title={vm.powerSwitch.toggleDisabledReason ?? vm.powerSwitch.toggleLabel}
            onClick={handleTogglePowerSwitch}
            className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Power className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>{vm.powerSwitch.toggleLabel}</span>
          </button>
        )}

        {vm.kind === 'machine' && !vm.brokenDown && vm.machineAction && (
          <button
            type="button"
            data-testid={`tile-context-machine-action-${vm.machineAction.kind}`}
            disabled={!vm.machineAction.canRun}
            title={
              vm.machineAction.disabledReason ??
              `${vm.machineAction.label} (${vm.machineAction.costLabel})`
            }
            onClick={handleMachineAction}
            className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <Cog className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>{vm.machineAction.label}</span>
          </button>
        )}

        {vm.kind === 'frontier' && vm.frontier.wallTierUp && !vm.frontier.wallTierUp.isMaxTier && (
          <button
            type="button"
            data-testid="tile-context-wall-tier-up-btn"
            disabled={!vm.frontier.wallTierUp.canUpgrade}
            title={
              vm.frontier.wallTierUp.disabledReason ??
              `${vm.frontier.wallTierUp.actionLabel} (${vm.frontier.wallTierUp.costLabel})`
            }
            onClick={handleWallTierUp}
            className="min-h-[44px] px-3 rounded-xl rim-btn-brass disabled:bg-slate-800/80 disabled:text-slate-400 disabled:border-slate-600/70 disabled:cursor-not-allowed text-xs font-bold flex items-center gap-1.5 shrink-0"
          >
            <ArrowUpCircle className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>
              {vm.frontier.wallTierUp.actionLabel} ({vm.frontier.wallTierUp.costLabel})
            </span>
          </button>
        )}

        {vm.canDeconstruct && (
          <button
            type="button"
            data-testid="tile-context-deconstruct-btn"
            onClick={() => onDeconstruct(vm.tx, vm.ty, vm.title)}
            className="min-h-[44px] px-3 rounded-xl rim-btn-steel border border-[#E56358]/50 text-[#FFB4AC] text-xs font-semibold flex items-center gap-1.5 shrink-0 whitespace-nowrap"
          >
            <Trash2 className="w-3.5 h-3.5 shrink-0" aria-hidden />
            <span>Deconstruct</span>
          </button>
        )}
      </div>
    </section>
  );
}
