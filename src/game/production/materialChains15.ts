import { findPath } from '../pathfinding';
import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import type {
  BodyPartSlot,
  GameState,
  Pawn,
  ResourceType,
  RoleType,
  SkillKey,
  Tile,
} from '../types';
import { registerCraftedItem, type ItemQuality } from './itemLineage';

// ============================================================================
// RimFront v1.5.0 Material & Craft Chains
// Covers: RF-196, RF-230, RF-232, RF-233, RF-254, RF-263, RF-264,
//         RF-282, RF-283, RF-284, RF-285, RF-286, RF-287, RF-288, RF-289
// ============================================================================

export type ExtendedMaterialKey =
  | 'clay'
  | 'stone_tool'
  | 'clay_vessel'
  | 'raw_ore'
  | 'charcoal_fuel'
  | 'coal_fuel'
  | 'wrought_iron'
  | 'crucible_steel'
  | 'fresh_meal'
  | 'preserved_store'
  | 'travel_ration'
  | 'meat_cuts'
  | 'leather_deer'
  | 'leather_boar'
  | 'leather_wolf'
  | 'leather_elk';

export type LedgerStockKey = ResourceType | ExtendedMaterialKey;

export type StockMap = Partial<Record<LedgerStockKey, number>>;

const CORE_RESOURCE_KEYS = new Set<ResourceType>([
  'wood',
  'steel',
  'stone',
  'raw_food',
  'meal',
  'medicine',
  'silver',
]);

const EXTENDED_MATERIAL_KEYS: readonly ExtendedMaterialKey[] = [
  'clay',
  'stone_tool',
  'clay_vessel',
  'raw_ore',
  'charcoal_fuel',
  'coal_fuel',
  'wrought_iron',
  'crucible_steel',
  'fresh_meal',
  'preserved_store',
  'travel_ration',
  'meat_cuts',
  'leather_deer',
  'leather_boar',
  'leather_wolf',
  'leather_elk',
] as const;

const EXTENDED_MATERIAL_SET = new Set<string>(EXTENDED_MATERIAL_KEYS);

const BODY_PART_SLOTS: readonly BodyPartSlot[] = [
  'head',
  'torso',
  'left_arm',
  'right_arm',
  'left_leg',
  'right_leg',
] as const;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Math.round(v * 100) / 100;
}

function cleanInt(v: unknown, min = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  if (!Number.isFinite(n)) return min;
  return Math.max(min, Math.floor(n));
}

function cleanNum(v: unknown, fallback = 0): number {
  const n = typeof v === 'number' ? v : Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function deterministicHash(seed: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < seed.length; i++) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return (h >>> 0) / 4294967296;
}

function getCurrentSimHours(state: GameState): number {
  const day = Math.max(1, Math.floor(state.day || 1));
  const hour = Number.isFinite(state.hour) ? state.hour : 0;
  return (day - 1) * 24 + hour;
}

function createEmptyExtendedStocks(): Record<ExtendedMaterialKey, number> {
  return {
    clay: 0,
    stone_tool: 0,
    clay_vessel: 0,
    raw_ore: 0,
    charcoal_fuel: 0,
    coal_fuel: 0,
    wrought_iron: 0,
    crucible_steel: 0,
    fresh_meal: 0,
    preserved_store: 0,
    travel_ration: 0,
    meat_cuts: 0,
    leather_deer: 0,
    leather_boar: 0,
    leather_wolf: 0,
    leather_elk: 0,
  };
}

function isCoreResourceKey(key: string): key is ResourceType {
  return CORE_RESOURCE_KEYS.has(key as ResourceType);
}

function isExtendedMaterialKey(key: string): key is ExtendedMaterialKey {
  return EXTENDED_MATERIAL_SET.has(key);
}

function cleanStockMap(raw: StockMap | undefined): StockMap {
  const out: StockMap = {};
  if (!raw || typeof raw !== 'object') return out;
  for (const [k, v] of Object.entries(raw)) {
    if (!isCoreResourceKey(k) && !isExtendedMaterialKey(k)) continue;
    const amt = cleanInt(v, 0);
    if (amt > 0) out[k as LedgerStockKey] = amt;
  }
  return out;
}

// ============================================================================
// 1. RF-230: Material-Dependent Structures (Wood vs Stone vs Steel)
// ============================================================================

export type ConstructionMaterial = 'wood' | 'stone' | 'steel';
export type MaterialBuildingShape =
  | 'wall'
  | 'door'
  | 'bed'
  | 'table'
  | 'shelf'
  | 'bench'
  | 'pillar';

export interface ConstructionMaterialSpec {
  id: ConstructionMaterial;
  label: string;
  resource: ResourceType;
  hpMult: number;
  workTimeMult: number;
  costMult: number;
  flammability: number; // 0 = fireproof, 1 = highly flammable
  fireDamagePerSec: number;
  ignitionThreshold: number; // 0..1 fire intensity needed to ignite
  beautyDelta: number;
}

export const CONSTRUCTION_MATERIAL_SPECS: Record<
  ConstructionMaterial,
  ConstructionMaterialSpec
> = {
  wood: {
    id: 'wood',
    label: 'Timber',
    resource: 'wood',
    hpMult: 1.0,
    workTimeMult: 1.0,
    costMult: 1.0,
    flammability: 0.85,
    fireDamagePerSec: 12.0,
    ignitionThreshold: 0.2,
    beautyDelta: 1,
  },
  stone: {
    id: 'stone',
    label: 'Cut Stone',
    resource: 'stone',
    hpMult: 2.35,
    workTimeMult: 1.65,
    costMult: 1.25,
    flammability: 0.0,
    fireDamagePerSec: 0.0,
    ignitionThreshold: 1.0,
    beautyDelta: 2,
  },
  steel: {
    id: 'steel',
    label: 'Forged Steel',
    resource: 'steel',
    hpMult: 2.9,
    workTimeMult: 1.45,
    costMult: 1.5,
    flammability: 0.08,
    fireDamagePerSec: 1.2,
    ignitionThreshold: 0.85,
    beautyDelta: 1.5,
  },
};

export interface BuildingShapeBaseSpec {
  shape: MaterialBuildingShape;
  label: string;
  baseHp: number;
  baseWorkSeconds: number;
  baseMaterialUnits: number;
  baseBeauty: number;
}

export const BUILDING_SHAPE_BASE: Record<MaterialBuildingShape, BuildingShapeBaseSpec> = {
  wall: { shape: 'wall', label: 'Wall', baseHp: 140, baseWorkSeconds: 2.0, baseMaterialUnits: 6, baseBeauty: 0 },
  door: { shape: 'door', label: 'Door', baseHp: 110, baseWorkSeconds: 2.2, baseMaterialUnits: 12, baseBeauty: 1 },
  bed: { shape: 'bed', label: 'Bed', baseHp: 90, baseWorkSeconds: 2.8, baseMaterialUnits: 16, baseBeauty: 2 },
  table: { shape: 'table', label: 'Dining Table', baseHp: 85, baseWorkSeconds: 2.2, baseMaterialUnits: 14, baseBeauty: 2 },
  shelf: { shape: 'shelf', label: 'Storage Shelf', baseHp: 80, baseWorkSeconds: 1.8, baseMaterialUnits: 12, baseBeauty: 2 },
  bench: { shape: 'bench', label: 'Work Bench', baseHp: 130, baseWorkSeconds: 3.4, baseMaterialUnits: 18, baseBeauty: 1 },
  pillar: { shape: 'pillar', label: 'Support Pillar', baseHp: 180, baseWorkSeconds: 2.5, baseMaterialUnits: 10, baseBeauty: 1 },
};

export interface MaterialStructureComputedSpec {
  shape: MaterialBuildingShape;
  material: ConstructionMaterial;
  label: string;
  maxHp: number;
  workSeconds: number;
  cost: Partial<Record<ResourceType, number>>;
  flammability: number;
  fireDamagePerSec: number;
  ignitionThreshold: number;
  fireproof: boolean;
  beautyScore: number;
}

export interface BuiltMaterialStructure {
  id: string;
  shape: MaterialBuildingShape;
  material: ConstructionMaterial;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  workSeconds: number;
  costSpent: Partial<Record<ResourceType, number>>;
  flammability: number;
  fireDamagePerSec: number;
  ignitionThreshold: number;
  fireproof: boolean;
  ignited: boolean;
  builtById?: string;
  builtByName?: string;
  builtDay: number;
  quality: ItemQuality;
}

// ============================================================================
// 2. RF-232: Material Reservation Ledger
// ============================================================================

export type ReservationStatus =
  | 'reserved'
  | 'in_transit'
  | 'delivered'
  | 'released'
  | 'consumed';

export interface MaterialReservation {
  id: string;
  orderId: string;
  purpose: string;
  destination: { x: number; y: number };
  items: StockMap;
  status: ReservationStatus;
  carrierId?: string;
  createdDay: number;
  routeBlocked: boolean;
  blockedReason?: string;
  releaseReason?: string;
}

// ============================================================================
// 3. RF-233 & RF-289: Quality Determinants, Batch Production & Individual Wear
// ============================================================================

export type MaterialGrade = 'crude' | 'standard' | 'refined' | 'high_grade';
export type CraftPacing = 'rushed' | 'normal' | 'careful';
export type GearCategory = 'weapon' | 'tool' | 'garment' | 'armor';

export interface QualityEvaluationInput {
  worker: Pawn;
  skillKey: SkillKey;
  pacing: CraftPacing;
  materialGrade: MaterialGrade;
  toolQualityBonus?: number;
  workshopBonus?: number;
}

export interface QualityEvaluationResult {
  score: number; // 0..100
  quality: ItemQuality;
  workTimeMult: number;
  durabilityMult: number;
  effectivenessMult: number;
  valueMult: number;
  breakdown: {
    skillScore: number;
    conditionModifier: number;
    pacingModifier: number;
    materialGradeModifier: number;
    toolBonus: number;
    workshopBonus: number;
  };
}

export interface BatchProductionPlan {
  itemKind: string;
  count: number;
  setupSeconds: number;
  perUnitSeconds: number;
  pacing: CraftPacing;
  totalSeconds: number;
  naiveSeconds: number;
  setupTimeSavedSeconds: number;
  totalCost: StockMap;
}

export interface GearRepairRecord {
  repairOrderId: string;
  day: number;
  repairerId: string;
  repairerName: string;
  conditionBefore: number;
  conditionAfter: number;
  materialsSpent: StockMap;
}

export interface TrackedGearInstance {
  id: string;
  batchId?: string;
  category: GearCategory;
  kind: string;
  name: string;
  makerId: string;
  makerName: string;
  craftedDay: number;
  quality: ItemQuality;
  qualityScore: number;
  materialGrade: MaterialGrade;
  sourceSpecies?: WildlifeSpecies;
  effectivenessMult: number;
  durabilityMult: number;
  condition: number;
  maxCondition: number;
  wearEvents: number;
  toolSpecId?: ToolSpecId;
  apparelSpecId?: ApparelSpecId;
  warmthC?: number;
  armorMitigation?: number;
  weightKg?: number;
  repairHistory: GearRepairRecord[];
  equippedByPawnId?: string;
}

// ============================================================================
// 4. RF-282, RF-283, RF-254, RF-263: Early Craft, Smelting, Workshops, Geology
// ============================================================================

export type SmeltingMethodId = 'bloomery' | 'crucible_blast';

export interface SmeltingMethodSpec {
  id: SmeltingMethodId;
  label: string;
  orePerBatch: number;
  fuelKey: 'charcoal_fuel' | 'coal_fuel';
  fuelPerBatch: number;
  allowCharcoalFallback?: boolean;
  charcoalFallbackCost?: number;
  workSeconds: number;
  outputKey: 'wrought_iron' | 'crucible_steel';
  outputUnits: number;
  steelEquivalentPerBatch: number;
  metalPurity: number; // 0..100
  materialGrade: MaterialGrade;
  slagLossRatio: number;
}

export const SMELTING_METHODS: Record<SmeltingMethodId, SmeltingMethodSpec> = {
  bloomery: {
    id: 'bloomery',
    label: 'Bloomery Furnace',
    orePerBatch: 4,
    fuelKey: 'charcoal_fuel',
    fuelPerBatch: 2,
    workSeconds: 6,
    outputKey: 'wrought_iron',
    outputUnits: 2,
    steelEquivalentPerBatch: 2,
    metalPurity: 62,
    materialGrade: 'standard',
    slagLossRatio: 0.5,
  },
  crucible_blast: {
    id: 'crucible_blast',
    label: 'Crucible Blast Smelter',
    orePerBatch: 5,
    fuelKey: 'coal_fuel',
    fuelPerBatch: 3,
    allowCharcoalFallback: true,
    charcoalFallbackCost: 4,
    workSeconds: 10,
    outputKey: 'crucible_steel',
    outputUnits: 4,
    steelEquivalentPerBatch: 4,
    metalPurity: 92,
    materialGrade: 'high_grade',
    slagLossRatio: 0.2,
  },
};

export type WorkshopKind =
  | 'quarry'
  | 'mill'
  | 'smelter'
  | 'forge'
  | 'tannery'
  | 'kitchen';

export interface WorkshopFacility {
  id: string;
  name: string;
  kind: WorkshopKind;
  maxConcurrentWorkers: number;
  shiftStartHour: number;
  shiftEndHour: number;
  wageSilverPerHour: number;
  equipmentWear: number; // 0..100 (100 = broken)
  activeWorkerIds: string[];
  localOutputBuffer: StockMap;
  totalWagesPaidSilver: number;
  unpaidWageDebtSilver: number;
  totalLaborHours: number;
  runsCompleted: number;
}

export type MiningDepthTier = 'surface' | 'shallow_shaft' | 'deep_seam';

export interface GeologicalSite {
  id: string;
  x: number;
  y: number;
  surveyed: boolean;
  surveyedById?: string;
  surveyedByName?: string;
  surveyAccuracy: number; // 0..1
  richness: 'poor' | 'moderate' | 'rich';
  richnessMult: number;
  rockHardness: number; // 0.8..1.4
  waterTableDepth: number; // 1 = very wet, 3 = dry
  baseCollapseRisk: number;
  shaftFlooded: boolean;
  extractionsCompleted: number;
}

export interface MiningDepthEvaluation {
  siteId: string;
  depth: MiningDepthTier;
  surveyed: boolean;
  expectedStoneYield: number;
  expectedRawOreYield: number;
  expectedCoalYield: number;
  laborHours: number;
  timberCost: number;
  collapseRisk: number;
  waterIngressRisk: number;
  riskNotes: string[];
}

export interface MiningExtractionResult {
  ok: boolean;
  reason?: string;
  siteId: string;
  depth: MiningDepthTier;
  stoneYield: number;
  rawOreYield: number;
  coalYield: number;
  laborHours: number;
  timberSpent: number;
  collapseOccurred: boolean;
  waterIngressOccurred: boolean;
  workerInjuryHp: number;
  shaftFlooded: boolean;
}

// ============================================================================
// 5. RF-196 & RF-284: Hunting Meat/Hide Separation, Spoilage & Leather Tanning
// ============================================================================

export type WildlifeSpecies = 'deer' | 'boar' | 'wolf' | 'elk';

export interface WildlifeSpeciesSpec {
  species: WildlifeSpecies;
  label: string;
  leatherKey: 'leather_deer' | 'leather_boar' | 'leather_wolf' | 'leather_elk';
  defaultPopulation: number;
  populationFloor: number;
  meatPerAnimal: number;
  hidePerAnimal: number;
  hideShelfLifeHours: number;
  tanningHours: number;
  tanninWoodPerHide: number;
  hideTraitLabel: string;
  warmthBonusC: number;
  armorBonus: number;
  durabilityMult: number;
  weightMult: number;
}

export const WILDLIFE_SPECIES_SPECS: Record<WildlifeSpecies, WildlifeSpeciesSpec> = {
  deer: {
    species: 'deer',
    label: 'Frontier Deer',
    leatherKey: 'leather_deer',
    defaultPopulation: 8,
    populationFloor: 3,
    meatPerAnimal: 6,
    hidePerAnimal: 3,
    hideShelfLifeHours: 24,
    tanningHours: 14,
    tanninWoodPerHide: 1,
    hideTraitLabel: 'Supple Deerskin (light & flexible)',
    warmthBonusC: 6,
    armorBonus: 0.1,
    durabilityMult: 1.0,
    weightMult: 0.85,
  },
  boar: {
    species: 'boar',
    label: 'Bristle Boar',
    leatherKey: 'leather_boar',
    defaultPopulation: 6,
    populationFloor: 2,
    meatPerAnimal: 8,
    hidePerAnimal: 4,
    hideShelfLifeHours: 20,
    tanningHours: 18,
    tanninWoodPerHide: 2,
    hideTraitLabel: 'Thick Boarhide (tough abrasion armor)',
    warmthBonusC: 5,
    armorBonus: 0.24,
    durabilityMult: 1.35,
    weightMult: 1.2,
  },
  wolf: {
    species: 'wolf',
    label: 'Timber Wolf',
    leatherKey: 'leather_wolf',
    defaultPopulation: 5,
    populationFloor: 2,
    meatPerAnimal: 4,
    hidePerAnimal: 3,
    hideShelfLifeHours: 22,
    tanningHours: 16,
    tanninWoodPerHide: 2,
    hideTraitLabel: 'Wolf Pelt (high cold insulation)',
    warmthBonusC: 14,
    armorBonus: 0.14,
    durabilityMult: 1.15,
    weightMult: 1.0,
  },
  elk: {
    species: 'elk',
    label: 'Highland Elk',
    leatherKey: 'leather_elk',
    defaultPopulation: 6,
    populationFloor: 3,
    meatPerAnimal: 11,
    hidePerAnimal: 5,
    hideShelfLifeHours: 26,
    tanningHours: 20,
    tanninWoodPerHide: 2,
    hideTraitLabel: 'Rugged Elkhide (heavy duty & warm)',
    warmthBonusC: 11,
    armorBonus: 0.2,
    durabilityMult: 1.4,
    weightMult: 1.15,
  },
};

export interface RawHideLot {
  id: string;
  species: WildlifeSpecies;
  quantity: number;
  harvestedAtHour: number;
  expiresAtHour: number;
  spoiled: boolean;
  hauledSeparatelyFromMeat: boolean;
}

export interface TanningBatch {
  id: string;
  species: WildlifeSpecies;
  quantity: number;
  startedAtHour: number;
  finishesAtHour: number;
  tanninWoodSpent: number;
  status: 'tanning' | 'ready' | 'collected';
}

export type LeatherGarmentKind =
  | 'leather_coat'
  | 'leather_vest'
  | 'leather_boots'
  | 'leather_gloves';

// ============================================================================
// 6. RF-285: Fresh vs Preserved vs Travel Rations
// ============================================================================

export type FoodProvisionTier = 'fresh_meal' | 'preserved_store' | 'travel_ration';

export interface ProvisionTierSpec {
  tier: FoodProvisionTier;
  label: string;
  inputsPerBatch: StockMap;
  requiresVessel: boolean;
  yieldPortions: number;
  shelfLifeHours: number;
  storageRequirement: 'cool_kitchen' | 'dry_pantry' | 'pack_stable';
  bulkPerPortion: number;
  weightPerPortionKg: number;
  moodDelta: number;
  expeditionSafe: boolean;
}

export const PROVISION_TIER_SPECS: Record<FoodProvisionTier, ProvisionTierSpec> = {
  fresh_meal: {
    tier: 'fresh_meal',
    label: 'Fresh Cooked Meal',
    inputsPerBatch: { raw_food: 2, wood: 1 },
    requiresVessel: false,
    yieldPortions: 2,
    shelfLifeHours: 24,
    storageRequirement: 'cool_kitchen',
    bulkPerPortion: 1.2,
    weightPerPortionKg: 0.75,
    moodDelta: 4,
    expeditionSafe: false,
  },
  preserved_store: {
    tier: 'preserved_store',
    label: 'Preserved Pantry Jar',
    inputsPerBatch: { raw_food: 3, wood: 2 },
    requiresVessel: true,
    yieldPortions: 3,
    shelfLifeHours: 168, // 7 days
    storageRequirement: 'dry_pantry',
    bulkPerPortion: 0.9,
    weightPerPortionKg: 0.6,
    moodDelta: 1,
    expeditionSafe: false,
  },
  travel_ration: {
    tier: 'travel_ration',
    label: 'Hardtack & Jerky Rations',
    inputsPerBatch: { raw_food: 4, wood: 2 },
    requiresVessel: false,
    yieldPortions: 4,
    shelfLifeHours: 360, // 15 days
    storageRequirement: 'pack_stable',
    bulkPerPortion: 0.45,
    weightPerPortionKg: 0.35,
    moodDelta: 0,
    expeditionSafe: true,
  },
};

export interface ProvisionLot {
  id: string;
  tier: FoodProvisionTier;
  portions: number;
  createdAtHour: number;
  expiresAtHour: number;
  spoiled: boolean;
}

// ============================================================================
// 7. RF-286: Multi-Tool Qualification
// ============================================================================

export type ToolCapability = 'chop' | 'mine' | 'build' | 'craft' | 'skin' | 'dig';

export type ToolSpecId =
  | 'stone_hand_axe'
  | 'iron_hatchet'
  | 'steel_carpenter_kit'
  | 'stone_pick'
  | 'tempered_pickaxe'
  | 'hunting_knife';

export interface ToolSpec {
  id: ToolSpecId;
  name: string;
  tier: 1 | 2 | 3;
  capabilities: readonly ToolCapability[];
  speedMult: number;
  qualityBonus: number;
  wearPerUse: number;
  maxCondition: number;
  materialCost: StockMap;
}

export const TOOL_SPECS: Record<ToolSpecId, ToolSpec> = {
  stone_hand_axe: {
    id: 'stone_hand_axe',
    name: 'Knapped Stone Hand Axe',
    tier: 1,
    capabilities: ['chop', 'build', 'skin'],
    speedMult: 0.9,
    qualityBonus: -4,
    wearPerUse: 7,
    maxCondition: 60,
    materialCost: { stone: 3, wood: 1 },
  },
  iron_hatchet: {
    id: 'iron_hatchet',
    name: 'Wrought Iron Hatchet',
    tier: 2,
    capabilities: ['chop', 'build'],
    speedMult: 1.18,
    qualityBonus: 4,
    wearPerUse: 3.5,
    maxCondition: 110,
    materialCost: { steel: 3, wood: 2 },
  },
  steel_carpenter_kit: {
    id: 'steel_carpenter_kit',
    name: 'Steel Carpenter Kit',
    tier: 3,
    capabilities: ['build', 'craft'],
    speedMult: 1.4,
    qualityBonus: 11,
    wearPerUse: 2.0,
    maxCondition: 150,
    materialCost: { steel: 6, wood: 2 },
  },
  stone_pick: {
    id: 'stone_pick',
    name: 'Flint-Tipped Pick',
    tier: 1,
    capabilities: ['mine', 'dig'],
    speedMult: 0.92,
    qualityBonus: -3,
    wearPerUse: 7.5,
    maxCondition: 55,
    materialCost: { stone: 4, wood: 2 },
  },
  tempered_pickaxe: {
    id: 'tempered_pickaxe',
    name: 'Tempered Steel Pickaxe',
    tier: 3,
    capabilities: ['mine', 'dig'],
    speedMult: 1.45,
    qualityBonus: 8,
    wearPerUse: 2.2,
    maxCondition: 145,
    materialCost: { steel: 6, wood: 2 },
  },
  hunting_knife: {
    id: 'hunting_knife',
    name: 'Skinning & Craft Knife',
    tier: 2,
    capabilities: ['skin', 'craft'],
    speedMult: 1.25,
    qualityBonus: 7,
    wearPerUse: 2.5,
    maxCondition: 105,
    materialCost: { steel: 2, wood: 1 },
  },
};

// ============================================================================
// 8. RF-287: Body-Part Armor Coverage, Slot Conflicts & Action Penalties
// ============================================================================

export type ApparelSlot =
  | 'headgear'
  | 'inner_torso'
  | 'outer_torso'
  | 'armor_vest'
  | 'gloves'
  | 'boots';

export type ApparelSpecId =
  | 'leather_cap'
  | 'steel_helmet'
  | 'linen_tunic'
  | 'leather_vest'
  | 'steel_breastplate'
  | 'quilted_parka'
  | 'leather_gloves'
  | 'iron_greaves';

export interface ApparelSpec {
  id: ApparelSpecId;
  name: string;
  slot: ApparelSlot;
  exclusiveWith: readonly ApparelSlot[];
  coverage: Partial<Record<BodyPartSlot, number>>; // 0..0.9 damage mitigation
  moveSpeedDelta: number; // e.g. -0.12
  workSpeedDelta: number; // e.g. -0.08
  warmthC: number;
  bulkScore: number;
  maxCondition: number;
  weightKg: number;
}

export const APPAREL_SPECS: Record<ApparelSpecId, ApparelSpec> = {
  leather_cap: {
    id: 'leather_cap',
    name: 'Tanned Leather Cap',
    slot: 'headgear',
    exclusiveWith: [],
    coverage: { head: 0.22 },
    moveSpeedDelta: 0,
    workSpeedDelta: 0,
    warmthC: 3,
    bulkScore: 1,
    maxCondition: 90,
    weightKg: 0.5,
  },
  steel_helmet: {
    id: 'steel_helmet',
    name: 'Riveted Steel Helmet',
    slot: 'headgear',
    exclusiveWith: [],
    coverage: { head: 0.58 },
    moveSpeedDelta: -0.02,
    workSpeedDelta: -0.05,
    warmthC: 1,
    bulkScore: 2,
    maxCondition: 150,
    weightKg: 2.1,
  },
  linen_tunic: {
    id: 'linen_tunic',
    name: 'Woven Linen Tunic',
    slot: 'inner_torso',
    exclusiveWith: [],
    coverage: { torso: 0.08, left_arm: 0.05, right_arm: 0.05 },
    moveSpeedDelta: 0,
    workSpeedDelta: 0,
    warmthC: 3,
    bulkScore: 1,
    maxCondition: 85,
    weightKg: 0.6,
  },
  leather_vest: {
    id: 'leather_vest',
    name: 'Hardened Leather Vest',
    slot: 'armor_vest',
    exclusiveWith: [],
    coverage: { torso: 0.34 },
    moveSpeedDelta: -0.03,
    workSpeedDelta: -0.02,
    warmthC: 4,
    bulkScore: 2,
    maxCondition: 120,
    weightKg: 2.4,
  },
  steel_breastplate: {
    id: 'steel_breastplate',
    name: 'Steel Breastplate',
    slot: 'armor_vest',
    exclusiveWith: ['outer_torso'],
    coverage: { torso: 0.66, left_arm: 0.24, right_arm: 0.24 },
    moveSpeedDelta: -0.14,
    workSpeedDelta: -0.12,
    warmthC: 1,
    bulkScore: 5,
    maxCondition: 180,
    weightKg: 8.5,
  },
  quilted_parka: {
    id: 'quilted_parka',
    name: 'Quilted Heavy Parka',
    slot: 'outer_torso',
    exclusiveWith: [],
    coverage: { torso: 0.18, left_arm: 0.14, right_arm: 0.14 },
    moveSpeedDelta: -0.06,
    workSpeedDelta: -0.05,
    warmthC: 14,
    bulkScore: 4,
    maxCondition: 110,
    weightKg: 3.2,
  },
  leather_gloves: {
    id: 'leather_gloves',
    name: 'Reinforced Work Gloves',
    slot: 'gloves',
    exclusiveWith: [],
    coverage: { left_arm: 0.18, right_arm: 0.18 },
    moveSpeedDelta: 0,
    workSpeedDelta: 0.04,
    warmthC: 3,
    bulkScore: 1,
    maxCondition: 95,
    weightKg: 0.4,
  },
  iron_greaves: {
    id: 'iron_greaves',
    name: 'Iron Shin Greaves',
    slot: 'boots',
    exclusiveWith: [],
    coverage: { left_leg: 0.48, right_leg: 0.48 },
    moveSpeedDelta: -0.08,
    workSpeedDelta: -0.02,
    warmthC: 2,
    bulkScore: 3,
    maxCondition: 145,
    weightKg: 4.2,
  },
};

export interface PawnApparelLoadout {
  pawnId: string;
  slots: Partial<Record<ApparelSlot, string>>; // slot -> TrackedGearInstance.id
}

export interface PawnProtectionProfile {
  pawnId: string;
  coverage: Record<BodyPartSlot, number>;
  equippedSlots: Partial<Record<ApparelSlot, string>>;
  moveSpeedMult: number;
  workSpeedMult: number;
  warmthC: number;
  totalBulk: number;
  overLayerPenalty: number;
}

// ============================================================================
// 9. RF-288: Physical Carry Capacity (Weight, Volume/Bulk, Shape & Removal)
// ============================================================================

export type ItemPhysicalShape = 'compact' | 'bulky' | 'long' | 'liquid';
export type CarryContainerKind =
  | 'hands_pockets'
  | 'belt_pouch'
  | 'canvas_pack'
  | 'frame_backpack';

export interface CarryContainerSpec {
  kind: CarryContainerKind;
  label: string;
  maxWeightKg: number;
  maxVolumeL: number;
  allowedShapes: readonly ItemPhysicalShape[];
  removable: boolean;
}

export const CARRY_CONTAINER_SPECS: Record<CarryContainerKind, CarryContainerSpec> = {
  hands_pockets: {
    kind: 'hands_pockets',
    label: 'Hands & Pockets',
    maxWeightKg: 8,
    maxVolumeL: 10,
    allowedShapes: ['compact', 'bulky', 'long'],
    removable: false,
  },
  belt_pouch: {
    kind: 'belt_pouch',
    label: 'Leather Belt Pouch',
    maxWeightKg: 6,
    maxVolumeL: 8,
    allowedShapes: ['compact'],
    removable: true,
  },
  canvas_pack: {
    kind: 'canvas_pack',
    label: 'Canvas Daypack',
    maxWeightKg: 24,
    maxVolumeL: 32,
    allowedShapes: ['compact', 'bulky'],
    removable: true,
  },
  frame_backpack: {
    kind: 'frame_backpack',
    label: 'Expedition Frame Pack',
    maxWeightKg: 42,
    maxVolumeL: 55,
    allowedShapes: ['compact', 'bulky', 'long', 'liquid'],
    removable: true,
  },
};

export interface CarriedItemEntry {
  id: string;
  itemKey: string;
  label: string;
  quantity: number;
  unitWeightKg: number;
  unitVolumeL: number;
  shape: ItemPhysicalShape;
}

export interface CarryContainerInstance {
  id: string;
  kind: CarryContainerKind;
  contents: CarriedItemEntry[];
}

export interface DroppedGroundCargo {
  id: string;
  pawnId: string;
  x: number;
  y: number;
  item: CarriedItemEntry;
  day: number;
}

export interface PawnCarryState {
  pawnId: string;
  containers: CarryContainerInstance[];
}

// ============================================================================
// 10. RF-264: Conditional Waiting & Repeating Bills
// ============================================================================

export type ConditionalBillMode =
  | 'make_count'
  | 'maintain_stock_target'
  | 'until_paused';

export type ConditionalBillStatus =
  | 'active'
  | 'waiting_materials'
  | 'target_met'
  | 'paused'
  | 'completed';

export interface ConditionalBill {
  id: string;
  name: string;
  workshopKind: WorkshopKind;
  role: RoleType;
  skillKey: SkillKey;
  mode: ConditionalBillMode;
  outputKey: LedgerStockKey;
  outputPerRun: number;
  inputs: StockMap;
  targetStock?: number;
  resumeAtStock?: number;
  remainingRuns?: number;
  minIngredientReserve?: StockMap;
  status: ConditionalBillStatus;
  completedRuns: number;
  lastAssignedWorkerId?: string;
  lastReason: string;
}

// ============================================================================
// Unified Ledger State & WeakMap Storage
// ============================================================================

export interface MaterialChains15Ledger {
  version: 1;
  serial: number;
  simHoursElapsed: number;
  extendedStocks: Record<ExtendedMaterialKey, number>;
  builtStructures: BuiltMaterialStructure[];
  reservations: MaterialReservation[];
  deliveredSiteStocks: Record<string, StockMap>; // reservationId -> staged items at site
  gear: TrackedGearInstance[];
  completedRepairOrderIds: string[];
  workshops: WorkshopFacility[];
  geologySites: GeologicalSite[];
  wildlifePopulations: Record<WildlifeSpecies, number>;
  rawHideLots: RawHideLot[];
  tanningBatches: TanningBatch[];
  provisionLots: ProvisionLot[];
  pawnLoadouts: Record<string, PawnApparelLoadout>;
  pawnCarry: Record<string, PawnCarryState>;
  droppedCargo: DroppedGroundCargo[];
  conditionalBills: ConditionalBill[];
}

const stateLedgers = new WeakMap<GameState, MaterialChains15Ledger>();

export function createMaterialChains15Ledger(): MaterialChains15Ledger {
  return {
    version: 1,
    serial: 0,
    simHoursElapsed: 0,
    extendedStocks: createEmptyExtendedStocks(),
    builtStructures: [],
    reservations: [],
    deliveredSiteStocks: {},
    gear: [],
    completedRepairOrderIds: [],
    workshops: [],
    geologySites: [],
    wildlifePopulations: {
      deer: WILDLIFE_SPECIES_SPECS.deer.defaultPopulation,
      boar: WILDLIFE_SPECIES_SPECS.boar.defaultPopulation,
      wolf: WILDLIFE_SPECIES_SPECS.wolf.defaultPopulation,
      elk: WILDLIFE_SPECIES_SPECS.elk.defaultPopulation,
    },
    rawHideLots: [],
    tanningBatches: [],
    provisionLots: [],
    pawnLoadouts: {},
    pawnCarry: {},
    droppedCargo: [],
    conditionalBills: [],
  };
}

export function getMaterialChains15Ledger(state: GameState): MaterialChains15Ledger {
  let ledger = stateLedgers.get(state);
  if (!ledger) {
    ledger = createMaterialChains15Ledger();
    stateLedgers.set(state, ledger);
  }
  return ledger;
}

function nextId(ledger: MaterialChains15Ledger, prefix: string): string {
  ledger.serial += 1;
  return `${prefix}-${ledger.serial}`;
}

// ============================================================================
// Stock Accounting Helpers (Zero Phantom Stock)
// ============================================================================

export function getTotalStock(state: GameState, key: LedgerStockKey): number {
  const ledger = getMaterialChains15Ledger(state);
  if (isCoreResourceKey(key)) {
    return cleanInt(state.resources[key] ?? 0, 0);
  }
  return cleanInt(ledger.extendedStocks[key] ?? 0, 0);
}

export function addStock(state: GameState, key: LedgerStockKey, amount: number): number {
  const delta = cleanInt(amount, 0);
  if (delta <= 0) return getTotalStock(state, key);
  const ledger = getMaterialChains15Ledger(state);
  if (isCoreResourceKey(key)) {
    state.resources[key] = cleanInt(state.resources[key] ?? 0, 0) + delta;
    return state.resources[key];
  }
  ledger.extendedStocks[key] = cleanInt(ledger.extendedStocks[key] ?? 0, 0) + delta;
  return ledger.extendedStocks[key];
}

export function getReservedStock(state: GameState, key: LedgerStockKey): number {
  const ledger = getMaterialChains15Ledger(state);
  let total = 0;
  for (const res of ledger.reservations) {
    if (res.status === 'reserved' || res.status === 'in_transit') {
      total += cleanInt(res.items[key] ?? 0, 0);
    }
  }
  return total;
}

export function getAvailableStock(state: GameState, key: LedgerStockKey): number {
  return Math.max(0, getTotalStock(state, key) - getReservedStock(state, key));
}

export function hasAvailableStockMap(
  state: GameState,
  cost: StockMap,
  reserveFloor?: StockMap
): { ok: boolean; missing: StockMap } {
  const missing: StockMap = {};
  let ok = true;
  for (const [k, rawAmt] of Object.entries(cost)) {
    const amt = cleanInt(rawAmt, 0);
    if (amt <= 0) continue;
    const key = k as LedgerStockKey;
    const floor = cleanInt(reserveFloor?.[key] ?? 0, 0);
    const avail = getAvailableStock(state, key);
    if (avail - amt < floor) {
      ok = false;
      missing[key] = floor + amt - avail;
    }
  }
  return { ok, missing };
}

function debitStockMapAtomic(
  state: GameState,
  cost: StockMap,
  respectReservations = true
): boolean {
  const clean = cleanStockMap(cost);
  for (const [k, amt] of Object.entries(clean)) {
    const key = k as LedgerStockKey;
    const avail = respectReservations ? getAvailableStock(state, key) : getTotalStock(state, key);
    if (avail < (amt ?? 0)) return false;
  }
  const ledger = getMaterialChains15Ledger(state);
  for (const [k, amt] of Object.entries(clean)) {
    const key = k as LedgerStockKey;
    const n = amt ?? 0;
    if (isCoreResourceKey(key)) {
      state.resources[key] = Math.max(0, cleanInt(state.resources[key] ?? 0, 0) - n);
    } else {
      ledger.extendedStocks[key] = Math.max(0, cleanInt(ledger.extendedStocks[key] ?? 0, 0) - n);
    }
  }
  return true;
}

// ============================================================================
// 1. RF-230 Implementation: Material-Dependent Structures
// ============================================================================

const GRADE_HP_MULT: Record<MaterialGrade, number> = {
  crude: 0.88,
  standard: 1.0,
  refined: 1.12,
  high_grade: 1.24,
};

export function computeMaterialStructureSpec(
  shape: MaterialBuildingShape,
  material: ConstructionMaterial,
  grade: MaterialGrade = 'standard'
): MaterialStructureComputedSpec {
  const base = BUILDING_SHAPE_BASE[shape];
  const mat = CONSTRUCTION_MATERIAL_SPECS[material];
  const gradeMult = GRADE_HP_MULT[grade] ?? 1.0;

  const maxHp = Math.round(base.baseHp * mat.hpMult * gradeMult);
  const workSeconds = round2(base.baseWorkSeconds * mat.workTimeMult);
  const materialUnits = Math.max(1, Math.round(base.baseMaterialUnits * mat.costMult));
  const cost: Partial<Record<ResourceType, number>> = {
    [mat.resource]: materialUnits,
  };

  return {
    shape,
    material,
    label: `${mat.label} ${base.label}`,
    maxHp,
    workSeconds,
    cost,
    flammability: mat.flammability,
    fireDamagePerSec: mat.fireDamagePerSec,
    ignitionThreshold: mat.ignitionThreshold,
    fireproof: mat.flammability === 0,
    beautyScore: round2(base.baseBeauty + mat.beautyDelta),
  };
}

export function constructMaterialStructure(
  state: GameState,
  shape: MaterialBuildingShape,
  material: ConstructionMaterial,
  x: number,
  y: number,
  builder?: Pawn,
  options?: { materialGrade?: MaterialGrade; pacing?: CraftPacing }
):
  | { ok: true; structure: BuiltMaterialStructure }
  | { ok: false; reason: string } {
  const grade = options?.materialGrade ?? 'standard';
  const spec = computeMaterialStructureSpec(shape, material, grade);

  if (!debitStockMapAtomic(state, spec.cost, true)) {
    return {
      ok: false,
      reason: `Insufficient unreserved ${material} to construct ${spec.label}`,
    };
  }

  let quality: ItemQuality = 'standard';
  let hpBonusMult = 1.0;
  let workSeconds = spec.workSeconds;
  if (builder) {
    const q = evaluateWorkQuality({
      worker: builder,
      skillKey: 'construction',
      pacing: options?.pacing ?? 'normal',
      materialGrade: grade,
    });
    quality = q.quality;
    hpBonusMult = q.durabilityMult;
    workSeconds = round2(spec.workSeconds * q.workTimeMult);
  }

  const finalMaxHp = Math.max(10, Math.round(spec.maxHp * hpBonusMult));
  const ledger = getMaterialChains15Ledger(state);
  const built: BuiltMaterialStructure = {
    id: nextId(ledger, 'mstr'),
    shape,
    material,
    x: Math.floor(x),
    y: Math.floor(y),
    hp: finalMaxHp,
    maxHp: finalMaxHp,
    workSeconds,
    costSpent: { ...spec.cost },
    flammability: spec.flammability,
    fireDamagePerSec: spec.fireDamagePerSec,
    ignitionThreshold: spec.ignitionThreshold,
    fireproof: spec.fireproof,
    ignited: false,
    ...(builder ? { builtById: builder.id, builtByName: builder.name } : {}),
    builtDay: Math.max(1, Math.floor(state.day || 1)),
    quality,
  };

  ledger.builtStructures.push(built);
  return { ok: true, structure: built };
}

export function applyFireToMaterialStructure(
  state: GameState,
  structureId: string,
  fireIntensity: number,
  seconds: number
): { ok: boolean; damageDealt: number; ignited: boolean; remainingHp: number; destroyed: boolean } {
  const ledger = getMaterialChains15Ledger(state);
  const str = ledger.builtStructures.find((s) => s.id === structureId);
  if (!str) {
    return { ok: false, damageDealt: 0, ignited: false, remainingHp: 0, destroyed: false };
  }
  const intensity = clamp(fireIntensity, 0, 1);
  const dt = Math.max(0, seconds);
  if (str.fireproof || intensity <= 0 || dt <= 0) {
    return {
      ok: true,
      damageDealt: 0,
      ignited: false,
      remainingHp: str.hp,
      destroyed: str.hp <= 0,
    };
  }

  if (intensity >= str.ignitionThreshold) {
    str.ignited = true;
  }
  const effectiveIntensity = str.ignited ? Math.max(intensity, 0.5) : intensity * 0.35;
  const damage = round2(str.fireDamagePerSec * effectiveIntensity * dt);
  str.hp = Math.max(0, round2(str.hp - damage));
  return {
    ok: true,
    damageDealt: damage,
    ignited: str.ignited,
    remainingHp: str.hp,
    destroyed: str.hp <= 0,
  };
}

// ============================================================================
// 2. RF-232 Implementation: Material Reservation Ledger
// ============================================================================

export function reserveMaterialsForOrder(
  state: GameState,
  input: {
    orderId: string;
    purpose: string;
    destination: { x: number; y: number };
    items: StockMap;
    carrierId?: string;
  }
):
  | { ok: true; reservation: MaterialReservation }
  | { ok: false; reason: string; missing?: StockMap } {
  const cleanItems = cleanStockMap(input.items);
  if (Object.keys(cleanItems).length === 0) {
    return { ok: false, reason: 'Reservation must request at least one material unit' };
  }

  const check = hasAvailableStockMap(state, cleanItems);
  if (!check.ok) {
    return {
      ok: false,
      reason: 'Insufficient unreserved stock for reservation',
      missing: check.missing,
    };
  }

  const ledger = getMaterialChains15Ledger(state);
  const reservation: MaterialReservation = {
    id: nextId(ledger, 'res'),
    orderId: input.orderId,
    purpose: input.purpose,
    destination: { x: Math.floor(input.destination.x), y: Math.floor(input.destination.y) },
    items: cleanItems,
    status: 'reserved',
    ...(input.carrierId ? { carrierId: input.carrierId } : {}),
    createdDay: Math.max(1, Math.floor(state.day || 1)),
    routeBlocked: false,
  };
  ledger.reservations.push(reservation);
  return { ok: true, reservation };
}

export function dispatchReservedMaterials(
  state: GameState,
  reservationId: string,
  carrierId: string,
  options?: { checkPathFrom?: { x: number; y: number }; forceRouteBroken?: boolean; releaseOnRouteBreak?: boolean }
): { ok: boolean; status?: ReservationStatus; routeBlocked: boolean; reason?: string } {
  const ledger = getMaterialChains15Ledger(state);
  const res = ledger.reservations.find((r) => r.id === reservationId);
  if (!res) {
    return { ok: false, routeBlocked: false, reason: 'Reservation not found' };
  }
  if (res.status !== 'reserved') {
    return {
      ok: false,
      status: res.status,
      routeBlocked: res.routeBlocked,
      reason: `Cannot dispatch reservation in status '${res.status}'`,
    };
  }

  let blocked = Boolean(options?.forceRouteBroken);
  if (!blocked && options?.checkPathFrom) {
    const start = options.checkPathFrom;
    const sameTile =
      Math.floor(start.x) === res.destination.x && Math.floor(start.y) === res.destination.y;
    if (!sameTile) {
      const path = findPath(state, start.x, start.y, res.destination.x, res.destination.y, {
        adjacentOk: true,
        faction: 'colony',
      });
      if (path.length === 0) blocked = true;
    }
  }

  if (blocked) {
    res.routeBlocked = true;
    res.blockedReason = 'Route to destination is blocked or unreachable';
    if (options?.releaseOnRouteBreak) {
      res.status = 'released';
      res.releaseReason = res.blockedReason;
    }
    return {
      ok: false,
      status: res.status,
      routeBlocked: true,
      reason: res.blockedReason,
    };
  }

  res.carrierId = carrierId;
  res.routeBlocked = false;
  res.blockedReason = undefined;
  res.status = 'in_transit';
  return { ok: true, status: res.status, routeBlocked: false };
}

export function deliverReservedMaterials(
  state: GameState,
  reservationId: string
): { ok: boolean; delivered?: StockMap; reason?: string } {
  const ledger = getMaterialChains15Ledger(state);
  const res = ledger.reservations.find((r) => r.id === reservationId);
  if (!res) return { ok: false, reason: 'Reservation not found' };
  if (res.status !== 'reserved' && res.status !== 'in_transit') {
    return { ok: false, reason: `Cannot deliver reservation in status '${res.status}'` };
  }

  // Physically transfer from colony stock to destination staging (no reservation double-counting)
  if (!debitStockMapAtomic(state, res.items, false)) {
    return { ok: false, reason: 'Underlying colony stock missing during delivery' };
  }
  res.status = 'delivered';
  ledger.deliveredSiteStocks[res.id] = { ...res.items };
  return { ok: true, delivered: { ...res.items } };
}

export function consumeDeliveredMaterials(
  state: GameState,
  reservationId: string
): { ok: boolean; consumed?: StockMap; reason?: string } {
  const ledger = getMaterialChains15Ledger(state);
  const res = ledger.reservations.find((r) => r.id === reservationId);
  if (!res) return { ok: false, reason: 'Reservation not found' };
  if (res.status !== 'delivered') {
    return { ok: false, reason: `Reservation must be delivered before consumption (is '${res.status}')` };
  }
  const staged = ledger.deliveredSiteStocks[res.id] ?? {};
  delete ledger.deliveredSiteStocks[res.id];
  res.status = 'consumed';
  return { ok: true, consumed: { ...staged } };
}

export function cancelMaterialReservation(
  state: GameState,
  reservationId: string,
  reason = 'Order cancelled'
): { ok: boolean; releasedItems: StockMap; returnedFromSite: boolean; reason?: string } {
  const ledger = getMaterialChains15Ledger(state);
  const res = ledger.reservations.find((r) => r.id === reservationId);
  if (!res) {
    return { ok: false, releasedItems: {}, returnedFromSite: false, reason: 'Reservation not found' };
  }
  if (res.status === 'released' || res.status === 'consumed') {
    return {
      ok: false,
      releasedItems: {},
      returnedFromSite: false,
      reason: `Reservation already '${res.status}'`,
    };
  }

  let returnedFromSite = false;
  if (res.status === 'delivered') {
    const staged = ledger.deliveredSiteStocks[res.id] ?? {};
    for (const [k, amt] of Object.entries(staged)) {
      if ((amt ?? 0) > 0) {
        addStock(state, k as LedgerStockKey, amt ?? 0);
      }
    }
    delete ledger.deliveredSiteStocks[res.id];
    returnedFromSite = true;
  }

  res.status = 'released';
  res.releaseReason = reason;
  return {
    ok: true,
    releasedItems: { ...res.items },
    returnedFromSite,
  };
}

// ============================================================================
// 3. RF-233 & RF-289 Implementation: Quality Determinants, Batch & Gear Wear
// ============================================================================

const PACING_CONFIG: Record<CraftPacing, { qualityDelta: number; timeMult: number }> = {
  rushed: { qualityDelta: -14, timeMult: 0.72 },
  normal: { qualityDelta: 0, timeMult: 1.0 },
  careful: { qualityDelta: 12, timeMult: 1.38 },
};

const MATERIAL_GRADE_QUALITY_DELTA: Record<MaterialGrade, number> = {
  crude: -12,
  standard: 0,
  refined: 9,
  high_grade: 18,
};

const QUALITY_BENEFITS: Record<
  ItemQuality,
  { durabilityMult: number; effectivenessMult: number; valueMult: number }
> = {
  rough: { durabilityMult: 0.8, effectivenessMult: 0.85, valueMult: 0.7 },
  standard: { durabilityMult: 1.0, effectivenessMult: 1.0, valueMult: 1.0 },
  fine: { durabilityMult: 1.15, effectivenessMult: 1.12, valueMult: 1.25 },
  superior: { durabilityMult: 1.32, effectivenessMult: 1.25, valueMult: 1.55 },
  masterwork: { durabilityMult: 1.55, effectivenessMult: 1.4, valueMult: 2.1 },
};

export function evaluateWorkQuality(input: QualityEvaluationInput): QualityEvaluationResult {
  const { worker, skillKey, pacing, materialGrade } = input;
  const skill = clamp(cleanNum(worker.skills?.[skillKey], 0), 0, 20);
  // Skill contributes 10..62 points linearly
  const skillScore = round2(10 + skill * 2.6);

  // Worker physical & mood condition: healthy/rested/happy -> +10; injured/bleeding/exhausted/miserable -> down to -28
  const hpRatio = worker.maxHp > 0 ? clamp(worker.hp / worker.maxHp, 0, 1) : 1;
  const moodNorm = clamp(cleanNum(worker.mood, 60), 0, 100);
  const restNorm = clamp(cleanNum(worker.rest, 70), 0, 100);
  const foodNorm = clamp(cleanNum(worker.food, 70), 0, 100);

  let conditionModifier = 0;
  conditionModifier += (hpRatio - 0.85) * 26; // full HP +3.9, half HP -9.1
  if (cleanNum(worker.bleeding, 0) > 0) conditionModifier -= 8;
  if (worker.illness && worker.illness.severity > 0.1) conditionModifier -= 8 * clamp(worker.illness.severity, 0, 1);
  conditionModifier += (moodNorm - 55) * 0.18; // mood 90 -> +6.3, mood 20 -> -6.3
  if (restNorm < 30) conditionModifier -= (30 - restNorm) * 0.25;
  if (foodNorm < 25) conditionModifier -= (25 - foodNorm) * 0.25;
  conditionModifier = round2(clamp(conditionModifier, -30, 12));

  const pacingCfg = PACING_CONFIG[pacing];
  const materialGradeModifier = MATERIAL_GRADE_QUALITY_DELTA[materialGrade];
  const toolBonus = round2(cleanNum(input.toolQualityBonus, 0));
  const workshopBonus = round2(cleanNum(input.workshopBonus, 0));

  const rawScore =
    skillScore +
    conditionModifier +
    pacingCfg.qualityDelta +
    materialGradeModifier +
    toolBonus +
    workshopBonus;
  const score = round2(clamp(rawScore, 0, 100));

  const quality: ItemQuality =
    score >= 86
      ? 'masterwork'
      : score >= 70
      ? 'superior'
      : score >= 54
      ? 'fine'
      : score >= 35
      ? 'standard'
      : 'rough';

  const benefits = QUALITY_BENEFITS[quality];
  return {
    score,
    quality,
    workTimeMult: pacingCfg.timeMult,
    durabilityMult: benefits.durabilityMult,
    effectivenessMult: benefits.effectivenessMult,
    valueMult: benefits.valueMult,
    breakdown: {
      skillScore,
      conditionModifier,
      pacingModifier: pacingCfg.qualityDelta,
      materialGradeModifier,
      toolBonus,
      workshopBonus,
    },
  };
}

export function planBatchProduction(spec: {
  itemKind: string;
  count: number;
  setupSeconds: number;
  perUnitSeconds: number;
  unitCost: StockMap;
  pacing?: CraftPacing;
}): BatchProductionPlan {
  const count = Math.max(1, cleanInt(spec.count, 1));
  const pacing = spec.pacing ?? 'normal';
  const timeMult = PACING_CONFIG[pacing].timeMult;
  const setupSeconds = Math.max(0, cleanNum(spec.setupSeconds, 0));
  const perUnitSeconds = Math.max(0.1, cleanNum(spec.perUnitSeconds, 1));

  const effectiveUnitSeconds = perUnitSeconds * timeMult;
  const totalSeconds = round2(setupSeconds + count * effectiveUnitSeconds);
  const naiveSeconds = round2(count * (setupSeconds + effectiveUnitSeconds));
  const setupTimeSavedSeconds = round2(Math.max(0, naiveSeconds - totalSeconds));

  const totalCost: StockMap = {};
  for (const [k, amt] of Object.entries(cleanStockMap(spec.unitCost))) {
    totalCost[k as LedgerStockKey] = (amt ?? 0) * count;
  }

  return {
    itemKind: spec.itemKind,
    count,
    setupSeconds,
    perUnitSeconds,
    pacing,
    totalSeconds,
    naiveSeconds,
    setupTimeSavedSeconds,
    totalCost,
  };
}

export function executeBatchCraft(
  state: GameState,
  input: {
    worker: Pawn;
    category: GearCategory;
    itemKind: string;
    name: string;
    skillKey: SkillKey;
    count: number;
    setupSeconds: number;
    perUnitSeconds: number;
    unitCost: StockMap;
    baseMaxCondition: number;
    pacing?: CraftPacing;
    materialGrade?: MaterialGrade;
    toolQualityBonus?: number;
    toolSpecId?: ToolSpecId;
    apparelSpecId?: ApparelSpecId;
    registerInLineage?: boolean;
  }
):
  | { ok: true; batchId: string; plan: BatchProductionPlan; items: TrackedGearInstance[]; qualityEval: QualityEvaluationResult }
  | { ok: false; reason: string; plan: BatchProductionPlan } {
  const plan = planBatchProduction({
    itemKind: input.itemKind,
    count: input.count,
    setupSeconds: input.setupSeconds,
    perUnitSeconds: input.perUnitSeconds,
    unitCost: input.unitCost,
    pacing: input.pacing,
  });

  if (!debitStockMapAtomic(state, plan.totalCost, true)) {
    return {
      ok: false,
      reason: `Insufficient unreserved materials for batch of ${plan.count}x ${input.name}`,
      plan,
    };
  }

  const materialGrade = input.materialGrade ?? 'standard';
  const qualityEval = evaluateWorkQuality({
    worker: input.worker,
    skillKey: input.skillKey,
    pacing: plan.pacing,
    materialGrade,
    toolQualityBonus: input.toolQualityBonus,
  });

  const ledger = getMaterialChains15Ledger(state);
  const batchId = nextId(ledger, 'batch');
  const maxCondition = Math.max(10, Math.round(input.baseMaxCondition * qualityEval.durabilityMult));
  const items: TrackedGearInstance[] = [];

  for (let i = 0; i < plan.count; i++) {
    const gear: TrackedGearInstance = {
      id: nextId(ledger, 'gear'),
      batchId,
      category: input.category,
      kind: input.itemKind,
      name: input.name,
      makerId: input.worker.id,
      makerName: input.worker.name,
      craftedDay: Math.max(1, Math.floor(state.day || 1)),
      quality: qualityEval.quality,
      qualityScore: qualityEval.score,
      materialGrade,
      effectivenessMult: qualityEval.effectivenessMult,
      durabilityMult: qualityEval.durabilityMult,
      condition: maxCondition,
      maxCondition,
      wearEvents: 0,
      ...(input.toolSpecId ? { toolSpecId: input.toolSpecId } : {}),
      ...(input.apparelSpecId ? { apparelSpecId: input.apparelSpecId } : {}),
      repairHistory: [],
    };
    ledger.gear.push(gear);
    items.push(gear);

    if (input.registerInLineage) {
      const matUsed: Record<string, number> = {};
      for (const [k, v] of Object.entries(cleanStockMap(input.unitCost))) {
        if ((v ?? 0) > 0) matUsed[k] = v ?? 0;
      }
      registerCraftedItem(state, {
        id: gear.id,
        category: input.category,
        baseKind: input.itemKind,
        name: input.name,
        makerId: input.worker.id,
        makerName: input.worker.name,
        quality: qualityEval.quality,
        materialsUsed: matUsed,
        maxCondition,
      });
    }
  }

  return { ok: true, batchId, plan, items, qualityEval };
}

export function applyGearWear(
  state: GameState,
  gearId: string,
  wearPoints: number
): { ok: boolean; condition: number; maxCondition: number; broken: boolean } {
  const ledger = getMaterialChains15Ledger(state);
  const item = ledger.gear.find((g) => g.id === gearId);
  if (!item) return { ok: false, condition: 0, maxCondition: 0, broken: false };
  const loss = Math.max(0, cleanNum(wearPoints, 0));
  item.condition = Math.max(0, round2(item.condition - loss));
  if (loss > 0) item.wearEvents += 1;
  return {
    ok: true,
    condition: item.condition,
    maxCondition: item.maxCondition,
    broken: item.condition <= 0,
  };
}

export function repairGearInstance(
  state: GameState,
  gearId: string,
  repairer: Pawn,
  options: {
    repairOrderId?: string;
    materialKey?: LedgerStockKey;
    restorePoints?: number;
  } = {}
): {
  ok: boolean;
  alreadyApplied?: boolean;
  reason?: string;
  conditionBefore?: number;
  conditionAfter?: number;
  materialsSpent?: StockMap;
} {
  const ledger = getMaterialChains15Ledger(state);
  if (options.repairOrderId && ledger.completedRepairOrderIds.includes(options.repairOrderId)) {
    const existing = ledger.gear.find((g) => g.id === gearId);
    return {
      ok: true,
      alreadyApplied: true,
      conditionBefore: existing?.condition,
      conditionAfter: existing?.condition,
      materialsSpent: {},
    };
  }

  const item = ledger.gear.find((g) => g.id === gearId);
  if (!item) return { ok: false, reason: 'Gear item not found' };
  const missing = Math.max(0, round2(item.maxCondition - item.condition));
  if (missing <= 0) return { ok: false, reason: 'Item is already at full condition' };

  const restore = Math.min(missing, options.restorePoints ? Math.max(1, options.restorePoints) : missing);
  const matKey: LedgerStockKey =
    options.materialKey ??
    (item.sourceSpecies
      ? WILDLIFE_SPECIES_SPECS[item.sourceSpecies].leatherKey
      : item.category === 'garment'
      ? 'wood'
      : 'steel');
  const unitsNeeded = Math.max(1, Math.ceil((restore / Math.max(1, item.maxCondition)) * 3));
  const cost: StockMap = { [matKey]: unitsNeeded };

  if (!debitStockMapAtomic(state, cost, true)) {
    return { ok: false, reason: `Insufficient ${matKey} to repair ${item.name} (need ${unitsNeeded})` };
  }

  const conditionBefore = item.condition;
  item.condition = Math.min(item.maxCondition, round2(item.condition + restore));
  const orderId = options.repairOrderId ?? nextId(ledger, 'rep');
  ledger.completedRepairOrderIds.push(orderId);
  if (ledger.completedRepairOrderIds.length > 120) {
    ledger.completedRepairOrderIds.shift();
  }
  item.repairHistory.push({
    repairOrderId: orderId,
    day: Math.max(1, Math.floor(state.day || 1)),
    repairerId: repairer.id,
    repairerName: repairer.name,
    conditionBefore,
    conditionAfter: item.condition,
    materialsSpent: { ...cost },
  });

  return {
    ok: true,
    conditionBefore,
    conditionAfter: item.condition,
    materialsSpent: cost,
  };
}

// ============================================================================
// 4. RF-282, RF-283, RF-254, RF-263 Implementation
// ============================================================================

// --- RF-282: Early Stone & Clay Craft ---

export function gatherClay(
  state: GameState,
  worker: Pawn,
  amount = 4
): { ok: boolean; gathered: number; totalClay: number } {
  const skillBonus = Math.floor(clamp(worker.skills?.mining ?? 0, 0, 20) / 6);
  const gathered = Math.max(1, cleanInt(amount, 1) + skillBonus);
  const totalClay = addStock(state, 'clay', gathered);
  return { ok: true, gathered, totalClay };
}

export function knapStoneTool(
  state: GameState,
  worker: Pawn,
  toolKind: 'stone_hand_axe' | 'stone_pick' = 'stone_hand_axe',
  count = 1
):
  | { ok: true; tools: TrackedGearInstance[]; totalStoneTools: number }
  | { ok: false; reason: string } {
  const spec = TOOL_SPECS[toolKind];
  const res = executeBatchCraft(state, {
    worker,
    category: 'tool',
    itemKind: spec.id,
    name: spec.name,
    skillKey: 'construction',
    count,
    setupSeconds: 1.5,
    perUnitSeconds: 2.5,
    unitCost: spec.materialCost,
    baseMaxCondition: spec.maxCondition,
    materialGrade: 'crude',
    toolSpecId: spec.id,
  });
  if (!res.ok) return { ok: false, reason: res.reason };
  const totalStoneTools = addStock(state, 'stone_tool', res.items.length);
  return { ok: true, tools: res.items, totalStoneTools };
}

export function fireClayVessel(
  state: GameState,
  worker: Pawn,
  count = 1
):
  | { ok: true; vesselsFired: number; totalClayVessels: number; quality: ItemQuality }
  | { ok: false; reason: string } {
  const n = Math.max(1, cleanInt(count, 1));
  const cost: StockMap = { clay: 3 * n, wood: 2 * n };
  if (!debitStockMapAtomic(state, cost, true)) {
    return { ok: false, reason: `Need ${3 * n} clay and ${2 * n} wood fuel to fire clay vessels` };
  }
  const q = evaluateWorkQuality({
    worker,
    skillKey: 'construction',
    pacing: 'normal',
    materialGrade: 'standard',
  });
  const totalClayVessels = addStock(state, 'clay_vessel', n);
  return { ok: true, vesselsFired: n, totalClayVessels, quality: q.quality };
}

export function checkVesselRequirementForRecipe(
  state: GameState,
  recipeKind: 'boiled_stew' | 'preserve_jar' | 'dry_grain_store'
): { allowed: boolean; vesselsAvailable: number; reason?: string } {
  const vesselsAvailable = getTotalStock(state, 'clay_vessel');
  if (vesselsAvailable <= 0) {
    return {
      allowed: false,
      vesselsAvailable: 0,
      reason: `Recipe '${recipeKind}' requires at least 1 fired clay vessel`,
    };
  }
  return { allowed: true, vesselsAvailable };
}

// --- RF-283: Distinct Ore, Fuel & Metal Smelting Pipeline ---

export function burnWoodToCharcoal(
  state: GameState,
  _worker: Pawn,
  batches = 1
): { ok: boolean; charcoalProduced: number; woodSpent: number; reason?: string } {
  const n = Math.max(1, cleanInt(batches, 1));
  const woodCost = 3 * n;
  if (!debitStockMapAtomic(state, { wood: woodCost }, true)) {
    return { ok: false, charcoalProduced: 0, woodSpent: 0, reason: `Need ${woodCost} wood to make charcoal` };
  }
  const charcoalProduced = 2 * n;
  addStock(state, 'charcoal_fuel', charcoalProduced);
  return { ok: true, charcoalProduced, woodSpent: woodCost };
}

export interface SmeltingComparisonRow {
  method: SmeltingMethodId;
  label: string;
  orePerIngot: number;
  fuelPerIngot: number;
  workSecondsPerIngot: number;
  yieldPerBatch: number;
  metalPurity: number;
  materialGrade: MaterialGrade;
  slagLossRatio: number;
}

export function compareSmeltingMethods(): {
  bloomery: SmeltingComparisonRow;
  crucible_blast: SmeltingComparisonRow;
  summary: string;
} {
  const toRow = (m: SmeltingMethodSpec): SmeltingComparisonRow => ({
    method: m.id,
    label: m.label,
    orePerIngot: round2(m.orePerBatch / m.outputUnits),
    fuelPerIngot: round2(m.fuelPerBatch / m.outputUnits),
    workSecondsPerIngot: round2(m.workSeconds / m.outputUnits),
    yieldPerBatch: m.outputUnits,
    metalPurity: m.metalPurity,
    materialGrade: m.materialGrade,
    slagLossRatio: m.slagLossRatio,
  });
  const bloomery = toRow(SMELTING_METHODS.bloomery);
  const crucible_blast = toRow(SMELTING_METHODS.crucible_blast);
  return {
    bloomery,
    crucible_blast,
    summary: `Crucible blast yields ${crucible_blast.yieldPerBatch} ingots at ${crucible_blast.metalPurity}% purity (${crucible_blast.orePerIngot} ore/ingot) vs bloomery's ${bloomery.yieldPerBatch} ingots at ${bloomery.metalPurity}% purity (${bloomery.orePerIngot} ore/ingot), at higher fuel & labor cost.`,
  };
}

export function smeltOreBatch(
  state: GameState,
  worker: Pawn,
  methodId: SmeltingMethodId,
  batches = 1,
  options?: { syncToColonySteel?: boolean; workshopId?: string }
):
  | {
      ok: true;
      method: SmeltingMethodId;
      oreSpent: number;
      fuelKeyUsed: 'charcoal_fuel' | 'coal_fuel';
      fuelSpent: number;
      metalProduced: number;
      outputKey: 'wrought_iron' | 'crucible_steel';
      metalPurity: number;
      materialGrade: MaterialGrade;
      steelAdded: number;
    }
  | { ok: false; reason: string } {
  const spec = SMELTING_METHODS[methodId];
  const n = Math.max(1, cleanInt(batches, 1));
  const oreNeeded = spec.orePerBatch * n;

  // Choose primary fuel or allowed charcoal fallback
  let fuelKeyUsed: 'charcoal_fuel' | 'coal_fuel' = spec.fuelKey;
  let fuelNeeded = spec.fuelPerBatch * n;
  if (getAvailableStock(state, fuelKeyUsed) < fuelNeeded) {
    if (spec.allowCharcoalFallback && spec.charcoalFallbackCost) {
      const fallbackNeeded = spec.charcoalFallbackCost * n;
      if (getAvailableStock(state, 'charcoal_fuel') >= fallbackNeeded) {
        fuelKeyUsed = 'charcoal_fuel';
        fuelNeeded = fallbackNeeded;
      }
    }
  }

  const cost: StockMap = {
    raw_ore: oreNeeded,
    [fuelKeyUsed]: fuelNeeded,
  };
  if (!debitStockMapAtomic(state, cost, true)) {
    return {
      ok: false,
      reason: `Smelting via ${spec.label} requires ${oreNeeded} raw_ore and ${fuelNeeded} ${fuelKeyUsed}`,
    };
  }

  const metalProduced = spec.outputUnits * n;
  const purityBonus = Math.min(6, Math.floor(clamp(worker.skills?.construction ?? 0, 0, 20) / 3));
  const metalPurity = Math.min(100, spec.metalPurity + purityBonus);

  // If workshopId is provided, buffer inside workshop until dispatched; otherwise add directly
  const ledger = getMaterialChains15Ledger(state);
  const ws = options?.workshopId
    ? ledger.workshops.find((w) => w.id === options.workshopId)
    : undefined;

  let steelAdded = 0;
  if (ws) {
    ws.localOutputBuffer[spec.outputKey] =
      cleanInt(ws.localOutputBuffer[spec.outputKey] ?? 0, 0) + metalProduced;
    ws.equipmentWear = Math.min(100, round2(ws.equipmentWear + 4 * n));
    ws.runsCompleted += n;
  } else {
    addStock(state, spec.outputKey, metalProduced);
    if (options?.syncToColonySteel !== false) {
      steelAdded = spec.steelEquivalentPerBatch * n;
      addStock(state, 'steel', steelAdded);
    }
  }

  return {
    ok: true,
    method: methodId,
    oreSpent: oreNeeded,
    fuelKeyUsed,
    fuelSpent: fuelNeeded,
    metalProduced,
    outputKey: spec.outputKey,
    metalPurity,
    materialGrade: spec.materialGrade,
    steelAdded,
  };
}

// --- RF-254: Workshop Capacity, Schedule, Wages, Wear & Buffer Dispatch ---

export function registerWorkshopFacility(
  state: GameState,
  input: {
    id?: string;
    name: string;
    kind: WorkshopKind;
    maxConcurrentWorkers?: number;
    shiftStartHour?: number;
    shiftEndHour?: number;
    wageSilverPerHour?: number;
  }
): WorkshopFacility {
  const ledger = getMaterialChains15Ledger(state);
  const ws: WorkshopFacility = {
    id: input.id ?? nextId(ledger, 'ws'),
    name: input.name,
    kind: input.kind,
    maxConcurrentWorkers: Math.max(1, cleanInt(input.maxConcurrentWorkers ?? 2, 1)),
    shiftStartHour: clamp(cleanInt(input.shiftStartHour ?? 6, 0), 0, 23),
    shiftEndHour: clamp(cleanInt(input.shiftEndHour ?? 20, 1), 1, 24),
    wageSilverPerHour: Math.max(0, cleanNum(input.wageSilverPerHour ?? 2, 0)),
    equipmentWear: 0,
    activeWorkerIds: [],
    localOutputBuffer: {},
    totalWagesPaidSilver: 0,
    unpaidWageDebtSilver: 0,
    totalLaborHours: 0,
    runsCompleted: 0,
  };
  ledger.workshops.push(ws);
  return ws;
}

export function runWorkshopShift(
  state: GameState,
  workshopId: string,
  worker: Pawn,
  job: {
    laborHours: number;
    inputs: StockMap;
    outputs: StockMap;
    overtimeAllowed?: boolean;
    keepWorkerOccupied?: boolean;
  }
): {
  ok: boolean;
  reason?: string;
  effectiveHours: number;
  wagePaidSilver: number;
  wageDebtAdded: number;
  wearAdded: number;
  bufferedOutputs: StockMap;
} {
  const ledger = getMaterialChains15Ledger(state);
  const ws = ledger.workshops.find((w) => w.id === workshopId);
  if (!ws) {
    return {
      ok: false,
      reason: 'Workshop not found',
      effectiveHours: 0,
      wagePaidSilver: 0,
      wageDebtAdded: 0,
      wearAdded: 0,
      bufferedOutputs: {},
    };
  }
  if (ws.equipmentWear >= 95) {
    return {
      ok: false,
      reason: 'Workshop equipment worn out; maintenance required',
      effectiveHours: 0,
      wagePaidSilver: 0,
      wageDebtAdded: 0,
      wearAdded: 0,
      bufferedOutputs: {},
    };
  }

  const currentHour = Number.isFinite(state.hour) ? state.hour : 12;
  const inShift = currentHour >= ws.shiftStartHour && currentHour < ws.shiftEndHour;
  if (!inShift && !job.overtimeAllowed) {
    return {
      ok: false,
      reason: `Outside workshop shift hours (${ws.shiftStartHour}:00-${ws.shiftEndHour}:00)`,
      effectiveHours: 0,
      wagePaidSilver: 0,
      wageDebtAdded: 0,
      wearAdded: 0,
      bufferedOutputs: {},
    };
  }

  const alreadyAssigned = ws.activeWorkerIds.includes(worker.id);
  if (!alreadyAssigned && ws.activeWorkerIds.length >= ws.maxConcurrentWorkers) {
    return {
      ok: false,
      reason: `Workshop at capacity (${ws.activeWorkerIds.length}/${ws.maxConcurrentWorkers} workers)`,
      effectiveHours: 0,
      wagePaidSilver: 0,
      wageDebtAdded: 0,
      wearAdded: 0,
      bufferedOutputs: {},
    };
  }

  const inputs = cleanStockMap(job.inputs);
  if (!debitStockMapAtomic(state, inputs, true)) {
    return {
      ok: false,
      reason: 'Insufficient unreserved inputs for workshop shift',
      effectiveHours: 0,
      wagePaidSilver: 0,
      wageDebtAdded: 0,
      wearAdded: 0,
      bufferedOutputs: {},
    };
  }

  if (!alreadyAssigned) ws.activeWorkerIds.push(worker.id);

  // Wear degrades efficiency smoothly (0% wear -> 1.0x time, 80% wear -> 1.4x time)
  const wearPenaltyMult = 1 + (ws.equipmentWear / 100) * 0.5;
  const effectiveHours = round2(Math.max(0.25, job.laborHours) * wearPenaltyMult);
  const overtimeWageMult = inShift ? 1.0 : 1.5;
  const wageDue = Math.ceil(effectiveHours * ws.wageSilverPerHour * overtimeWageMult);

  const availSilver = getAvailableStock(state, 'silver');
  const wagePaidSilver = Math.min(availSilver, wageDue);
  if (wagePaidSilver > 0) {
    debitStockMapAtomic(state, { silver: wagePaidSilver }, true);
  }
  const wageDebtAdded = wageDue - wagePaidSilver;
  ws.totalWagesPaidSilver += wagePaidSilver;
  ws.unpaidWageDebtSilver += wageDebtAdded;
  ws.totalLaborHours = round2(ws.totalLaborHours + effectiveHours);

  const wearAdded = round2(effectiveHours * 3.2);
  ws.equipmentWear = Math.min(100, round2(ws.equipmentWear + wearAdded));
  ws.runsCompleted += 1;

  const outputs = cleanStockMap(job.outputs);
  for (const [k, amt] of Object.entries(outputs)) {
    const key = k as LedgerStockKey;
    ws.localOutputBuffer[key] = cleanInt(ws.localOutputBuffer[key] ?? 0, 0) + (amt ?? 0);
  }

  if (!job.keepWorkerOccupied) {
    ws.activeWorkerIds = ws.activeWorkerIds.filter((id) => id !== worker.id);
  }

  return {
    ok: true,
    effectiveHours,
    wagePaidSilver,
    wageDebtAdded,
    wearAdded,
    bufferedOutputs: { ...outputs },
  };
}

export function releaseWorkshopWorker(
  state: GameState,
  workshopId: string,
  workerId: string
): boolean {
  const ws = getMaterialChains15Ledger(state).workshops.find((w) => w.id === workshopId);
  if (!ws) return false;
  const prevLen = ws.activeWorkerIds.length;
  ws.activeWorkerIds = ws.activeWorkerIds.filter((id) => id !== workerId);
  return ws.activeWorkerIds.length < prevLen;
}

export function dispatchWorkshopBuffer(
  state: GameState,
  workshopId: string
): { ok: boolean; dispatched: StockMap } {
  const ws = getMaterialChains15Ledger(state).workshops.find((w) => w.id === workshopId);
  if (!ws) return { ok: false, dispatched: {} };
  const dispatched: StockMap = { ...ws.localOutputBuffer };
  for (const [k, amt] of Object.entries(dispatched)) {
    if ((amt ?? 0) > 0) {
      addStock(state, k as LedgerStockKey, amt ?? 0);
    }
  }
  ws.localOutputBuffer = {};
  return { ok: true, dispatched };
}

export function maintainWorkshopFacility(
  state: GameState,
  workshopId: string,
  _worker: Pawn
): { ok: boolean; wearBefore: number; wearAfter: number; costSpent: StockMap; reason?: string } {
  const ws = getMaterialChains15Ledger(state).workshops.find((w) => w.id === workshopId);
  if (!ws) {
    return { ok: false, wearBefore: 0, wearAfter: 0, costSpent: {}, reason: 'Workshop not found' };
  }
  if (ws.equipmentWear <= 0) {
    return { ok: false, wearBefore: 0, wearAfter: 0, costSpent: {}, reason: 'No wear to repair' };
  }
  const cost: StockMap = { wood: 2, steel: 1 };
  if (!debitStockMapAtomic(state, cost, true)) {
    return {
      ok: false,
      wearBefore: ws.equipmentWear,
      wearAfter: ws.equipmentWear,
      costSpent: {},
      reason: 'Need 2 wood and 1 steel for workshop maintenance',
    };
  }
  const wearBefore = ws.equipmentWear;
  ws.equipmentWear = Math.max(0, round2(ws.equipmentWear - 55));
  return { ok: true, wearBefore, wearAfter: ws.equipmentWear, costSpent: cost };
}

// --- RF-263: Geological Survey & Mining Depth Trade-offs ---

function ensureGeologicalSite(
  state: GameState,
  siteId: string,
  x: number,
  y: number
): GeologicalSite {
  const ledger = getMaterialChains15Ledger(state);
  const existing = ledger.geologySites.find((s) => s.id === siteId);
  if (existing) return existing;

  const seedBase = `${state.mapSeed ?? 15000}:${siteId}:${Math.floor(x)},${Math.floor(y)}`;
  const hRich = deterministicHash(`${seedBase}:rich`);
  const hHard = deterministicHash(`${seedBase}:hard`);
  const hWater = deterministicHash(`${seedBase}:water`);
  const hCol = deterministicHash(`${seedBase}:col`);

  const richness: 'poor' | 'moderate' | 'rich' =
    hRich > 0.68 ? 'rich' : hRich > 0.32 ? 'moderate' : 'poor';
  const richnessMult = richness === 'rich' ? 1.45 : richness === 'moderate' ? 1.0 : 0.7;

  const site: GeologicalSite = {
    id: siteId,
    x: Math.floor(x),
    y: Math.floor(y),
    surveyed: false,
    surveyAccuracy: 0,
    richness,
    richnessMult,
    rockHardness: round2(0.85 + hHard * 0.5),
    waterTableDepth: hWater < 0.35 ? 1 : hWater < 0.72 ? 2 : 3,
    baseCollapseRisk: round2(0.06 + hCol * 0.14),
    shaftFlooded: false,
    extractionsCompleted: 0,
  };
  ledger.geologySites.push(site);
  return site;
}

export function conductGeologicalSurvey(
  state: GameState,
  worker: Pawn,
  siteId: string,
  x: number,
  y: number
): GeologicalSite {
  const site = ensureGeologicalSite(state, siteId, x, y);
  const skill = clamp(
    (cleanNum(worker.skills?.mining, 0) + cleanNum(worker.skills?.intellectual, 0)) / 2,
    0,
    20
  );
  site.surveyed = true;
  site.surveyedById = worker.id;
  site.surveyedByName = worker.name;
  site.surveyAccuracy = round2(clamp(0.6 + skill * 0.02, 0.6, 0.98));
  return site;
}

export function evaluateMiningDepthPlan(
  state: GameState,
  siteId: string,
  depth: MiningDepthTier,
  options?: {
    x?: number;
    y?: number;
    hasTimberBracing?: boolean;
    hasPumpDrain?: boolean;
  }
): MiningDepthEvaluation {
  const site = ensureGeologicalSite(state, siteId, options?.x ?? 10, options?.y ?? 10);
  const bracing = Boolean(options?.hasTimberBracing);
  const pump = Boolean(options?.hasPumpDrain);

  const depthCfg =
    depth === 'surface'
      ? { stone: 6, ore: 2, coal: 0, labor: 2.0, timber: 0, colMult: 0.25, waterBase: 0.0 }
      : depth === 'shallow_shaft'
      ? { stone: 5, ore: 5, coal: 2, labor: 4.5, timber: 4, colMult: 1.0, waterBase: 0.12 }
      : { stone: 4, ore: 10, coal: 5, labor: 8.5, timber: 10, colMult: 1.9, waterBase: 0.34 };

  const expectedStoneYield = Math.max(1, Math.round(depthCfg.stone * site.rockHardness));
  const expectedRawOreYield = Math.max(1, Math.round(depthCfg.ore * site.richnessMult));
  const expectedCoalYield = Math.round(depthCfg.coal * site.richnessMult);
  const laborHours = round2(depthCfg.labor * site.rockHardness);
  const timberCost = depthCfg.timber;

  let collapseRisk = site.baseCollapseRisk * depthCfg.colMult;
  let waterIngressRisk =
    depthCfg.waterBase * (site.waterTableDepth === 1 ? 1.45 : site.waterTableDepth === 2 ? 1.0 : 0.6);

  const riskNotes: string[] = [];
  if (!site.surveyed && depth !== 'surface') {
    collapseRisk += 0.18;
    waterIngressRisk += 0.16;
    riskNotes.push('Unsurveyed strata increases collapse and water-ingress hazards');
  } else if (site.surveyed) {
    collapseRisk *= 1 - site.surveyAccuracy * 0.25;
    waterIngressRisk *= 1 - site.surveyAccuracy * 0.2;
    riskNotes.push(`Surveyed (${site.richness} seam, water table tier ${site.waterTableDepth})`);
  }

  if (bracing && depth !== 'surface') {
    collapseRisk *= 0.42;
    riskNotes.push('Timber bracing cuts collapse risk');
  }
  if (pump && depth !== 'surface') {
    waterIngressRisk *= 0.35;
    riskNotes.push('Drainage pump mitigates water ingress');
  }

  return {
    siteId: site.id,
    depth,
    surveyed: site.surveyed,
    expectedStoneYield,
    expectedRawOreYield,
    expectedCoalYield,
    laborHours,
    timberCost,
    collapseRisk: round2(clamp(collapseRisk, 0, 0.95)),
    waterIngressRisk: round2(clamp(waterIngressRisk, 0, 0.95)),
    riskNotes,
  };
}

export function executeMiningExtraction(
  state: GameState,
  worker: Pawn,
  siteId: string,
  depth: MiningDepthTier,
  options?: {
    x?: number;
    y?: number;
    hasTimberBracing?: boolean;
    hasPumpDrain?: boolean;
    /** Deterministic 0..1 hazard roll override for reproducible testing. */
    hazardRollOverride?: number;
  }
): MiningExtractionResult {
  const site = ensureGeologicalSite(state, siteId, options?.x ?? 10, options?.y ?? 10);
  if (site.shaftFlooded && depth !== 'surface') {
    return {
      ok: false,
      reason: 'Mine shaft is flooded; drain water before resuming underground extraction',
      siteId: site.id,
      depth,
      stoneYield: 0,
      rawOreYield: 0,
      coalYield: 0,
      laborHours: 0,
      timberSpent: 0,
      collapseOccurred: false,
      waterIngressOccurred: false,
      workerInjuryHp: 0,
      shaftFlooded: true,
    };
  }

  const plan = evaluateMiningDepthPlan(state, site.id, depth, options);
  const timberNeeded = options?.hasTimberBracing ? plan.timberCost : 0;
  if (timberNeeded > 0 && !debitStockMapAtomic(state, { wood: timberNeeded }, true)) {
    return {
      ok: false,
      reason: `Need ${timberNeeded} wood for ${depth} timber bracing`,
      siteId: site.id,
      depth,
      stoneYield: 0,
      rawOreYield: 0,
      coalYield: 0,
      laborHours: 0,
      timberSpent: 0,
      collapseOccurred: false,
      waterIngressOccurred: false,
      workerInjuryHp: 0,
      shaftFlooded: site.shaftFlooded,
    };
  }

  const rollCollapse =
    options?.hazardRollOverride !== undefined
      ? clamp(options.hazardRollOverride, 0, 1)
      : deterministicHash(`${site.id}:${depth}:col:${site.extractionsCompleted}:${state.day}`);
  const rollWater =
    options?.hazardRollOverride !== undefined
      ? clamp(options.hazardRollOverride, 0, 1)
      : deterministicHash(`${site.id}:${depth}:wat:${site.extractionsCompleted}:${state.day}`);

  const collapseOccurred = rollCollapse < plan.collapseRisk;
  const waterIngressOccurred = rollWater < plan.waterIngressRisk;

  let workerInjuryHp = 0;
  if (collapseOccurred) {
    workerInjuryHp = depth === 'deep_seam' ? 24 : 12;
    worker.hp = Math.max(1, worker.hp - workerInjuryHp);
  }
  if (waterIngressOccurred) {
    site.shaftFlooded = true;
  }

  // Collapse cuts yield in half for that run
  const yieldMult = collapseOccurred ? 0.5 : 1.0;
  const stoneYield = Math.max(1, Math.round(plan.expectedStoneYield * yieldMult));
  const rawOreYield = Math.max(0, Math.round(plan.expectedRawOreYield * yieldMult));
  const coalYield = Math.max(0, Math.round(plan.expectedCoalYield * yieldMult));

  addStock(state, 'stone', stoneYield);
  addStock(state, 'raw_ore', rawOreYield);
  addStock(state, 'coal_fuel', coalYield);
  site.extractionsCompleted += 1;

  return {
    ok: true,
    siteId: site.id,
    depth,
    stoneYield,
    rawOreYield,
    coalYield,
    laborHours: plan.laborHours,
    timberSpent: timberNeeded,
    collapseOccurred,
    waterIngressOccurred,
    workerInjuryHp,
    shaftFlooded: site.shaftFlooded,
  };
}

export function drainMiningShaft(
  state: GameState,
  siteId: string,
  woodForPump = 2
): { ok: boolean; reason?: string } {
  const ledger = getMaterialChains15Ledger(state);
  const site = ledger.geologySites.find((s) => s.id === siteId);
  if (!site) return { ok: false, reason: 'Geological site not found' };
  if (!site.shaftFlooded) return { ok: false, reason: 'Shaft is not flooded' };
  if (woodForPump > 0 && !debitStockMapAtomic(state, { wood: woodForPump }, true)) {
    return { ok: false, reason: `Need ${woodForPump} wood to run drainage pump` };
  }
  site.shaftFlooded = false;
  return { ok: true };
}

// ============================================================================
// 5. RF-196 & RF-284 Implementation: Safe Hunting, Hide Spoilage & Tanning
// ============================================================================

export function setWildlifePopulation(
  state: GameState,
  species: WildlifeSpecies,
  count: number
): number {
  const ledger = getMaterialChains15Ledger(state);
  ledger.wildlifePopulations[species] = cleanInt(count, 0);
  return ledger.wildlifePopulations[species];
}

export function checkSafeHuntEligibility(
  state: GameState,
  species: WildlifeSpecies
): {
  allowed: boolean;
  species: WildlifeSpecies;
  currentPopulation: number;
  populationFloor: number;
  reason?: string;
} {
  const ledger = getMaterialChains15Ledger(state);
  const spec = WILDLIFE_SPECIES_SPECS[species];
  const currentPopulation = cleanInt(ledger.wildlifePopulations[species], 0);
  if (currentPopulation <= spec.populationFloor) {
    return {
      allowed: false,
      species,
      currentPopulation,
      populationFloor: spec.populationFloor,
      reason: `${spec.label} population (${currentPopulation}) is at/below safe ecological floor (${spec.populationFloor})`,
    };
  }
  return {
    allowed: true,
    species,
    currentPopulation,
    populationFloor: spec.populationFloor,
  };
}

export function executeSafeHunt(
  state: GameState,
  _hunter: Pawn,
  species: WildlifeSpecies
):
  | {
      ok: true;
      species: WildlifeSpecies;
      meatAdded: number;
      rawHideLot: RawHideLot;
      remainingPopulation: number;
    }
  | { ok: false; reason: string; remainingPopulation: number } {
  const check = checkSafeHuntEligibility(state, species);
  if (!check.allowed) {
    return {
      ok: false,
      reason: check.reason ?? 'Hunt disallowed',
      remainingPopulation: check.currentPopulation,
    };
  }
  const ledger = getMaterialChains15Ledger(state);
  const spec = WILDLIFE_SPECIES_SPECS[species];
  ledger.wildlifePopulations[species] = Math.max(0, check.currentPopulation - 1);

  // Separate meat and raw hide accounting!
  addStock(state, 'raw_food', spec.meatPerAnimal);
  addStock(state, 'meat_cuts', spec.meatPerAnimal);

  const nowHour = getCurrentSimHours(state) + ledger.simHoursElapsed;
  const lot: RawHideLot = {
    id: nextId(ledger, 'hide'),
    species,
    quantity: spec.hidePerAnimal,
    harvestedAtHour: nowHour,
    expiresAtHour: nowHour + spec.hideShelfLifeHours,
    spoiled: false,
    hauledSeparatelyFromMeat: true,
  };
  ledger.rawHideLots.push(lot);

  return {
    ok: true,
    species,
    meatAdded: spec.meatPerAnimal,
    rawHideLot: lot,
    remainingPopulation: ledger.wildlifePopulations[species],
  };
}

export function advanceMaterialSpoilage(
  state: GameState,
  elapsedHours: number
): { spoiledHideLotIds: string[]; spoiledProvisionLotIds: string[] } {
  const ledger = getMaterialChains15Ledger(state);
  const dt = Math.max(0, cleanNum(elapsedHours, 0));
  ledger.simHoursElapsed = round2(ledger.simHoursElapsed + dt);
  const nowHour = getCurrentSimHours(state) + ledger.simHoursElapsed;

  const spoiledHideLotIds: string[] = [];
  for (const lot of ledger.rawHideLots) {
    if (!lot.spoiled && lot.quantity > 0 && nowHour >= lot.expiresAtHour) {
      lot.spoiled = true;
      spoiledHideLotIds.push(lot.id);
    }
  }

  const spoiledProvisionLotIds: string[] = [];
  for (const plot of ledger.provisionLots) {
    if (!plot.spoiled && plot.portions > 0 && nowHour >= plot.expiresAtHour) {
      plot.spoiled = true;
      spoiledProvisionLotIds.push(plot.id);
      // Deduct spoiled portions from extended stock count so stock stays honest
      const prev = cleanInt(ledger.extendedStocks[plot.tier] ?? 0, 0);
      ledger.extendedStocks[plot.tier] = Math.max(0, prev - plot.portions);
    }
  }

  return { spoiledHideLotIds, spoiledProvisionLotIds };
}

export function startLeatherTanning(
  state: GameState,
  _worker: Pawn,
  hideLotId: string,
  quantity?: number
): { ok: true; batch: TanningBatch } | { ok: false; reason: string } {
  const ledger = getMaterialChains15Ledger(state);
  const lot = ledger.rawHideLots.find((h) => h.id === hideLotId);
  if (!lot) return { ok: false, reason: 'Raw hide lot not found' };

  const nowHour = getCurrentSimHours(state) + ledger.simHoursElapsed;
  if (lot.spoiled || nowHour >= lot.expiresAtHour) {
    lot.spoiled = true;
    return { ok: false, reason: 'Raw hide spoiled before tanning could begin' };
  }
  if (lot.quantity <= 0) {
    return { ok: false, reason: 'No untanned hides remaining in lot' };
  }

  const qty = quantity !== undefined ? Math.min(lot.quantity, Math.max(1, cleanInt(quantity, 1))) : lot.quantity;
  const spec = WILDLIFE_SPECIES_SPECS[lot.species];
  const tanninCost = spec.tanninWoodPerHide * qty;

  if (!debitStockMapAtomic(state, { wood: tanninCost }, true)) {
    return {
      ok: false,
      reason: `Need ${tanninCost} wood bark/tannin to tan ${qty} ${spec.label} hide(s)`,
    };
  }

  lot.quantity -= qty;
  const batch: TanningBatch = {
    id: nextId(ledger, 'tan'),
    species: lot.species,
    quantity: qty,
    startedAtHour: nowHour,
    finishesAtHour: nowHour + spec.tanningHours,
    tanninWoodSpent: tanninCost,
    status: 'tanning',
  };
  ledger.tanningBatches.push(batch);
  return { ok: true, batch };
}

export function completeLeatherTanning(
  state: GameState,
  batchId: string
): {
  ok: boolean;
  reason?: string;
  leatherKey?: 'leather_deer' | 'leather_boar' | 'leather_wolf' | 'leather_elk';
  leatherAdded: number;
} {
  const ledger = getMaterialChains15Ledger(state);
  const batch = ledger.tanningBatches.find((b) => b.id === batchId);
  if (!batch) return { ok: false, reason: 'Tanning batch not found', leatherAdded: 0 };
  if (batch.status === 'collected') {
    return { ok: false, reason: 'Tanning batch already collected', leatherAdded: 0 };
  }

  const nowHour = getCurrentSimHours(state) + ledger.simHoursElapsed;
  if (nowHour < batch.finishesAtHour) {
    return {
      ok: false,
      reason: `Tanning still in progress (${round2(batch.finishesAtHour - nowHour)}h remaining)`,
      leatherAdded: 0,
    };
  }

  const spec = WILDLIFE_SPECIES_SPECS[batch.species];
  addStock(state, spec.leatherKey, batch.quantity);
  batch.status = 'collected';
  return {
    ok: true,
    leatherKey: spec.leatherKey,
    leatherAdded: batch.quantity,
  };
}

export function craftLeatherGear(
  state: GameState,
  worker: Pawn,
  input: {
    species: WildlifeSpecies;
    garmentKind: LeatherGarmentKind;
    reserveBuffer?: number;
    pacing?: CraftPacing;
  }
): { ok: true; item: TrackedGearInstance } | { ok: false; reason: string } {
  const spec = WILDLIFE_SPECIES_SPECS[input.species];
  const leatherCost =
    input.garmentKind === 'leather_coat'
      ? 4
      : input.garmentKind === 'leather_vest'
      ? 3
      : 2;
  const reserveFloor = cleanInt(input.reserveBuffer ?? 0, 0);
  const avail = getAvailableStock(state, spec.leatherKey);
  if (avail - leatherCost < reserveFloor) {
    return {
      ok: false,
      reason: `Cannot craft ${input.garmentKind}: requires ${leatherCost} ${spec.leatherKey} while keeping ${reserveFloor} reserved buffer (available: ${avail})`,
    };
  }

  if (!debitStockMapAtomic(state, { [spec.leatherKey]: leatherCost }, true)) {
    return { ok: false, reason: `Insufficient ${spec.leatherKey}` };
  }

  const qualityEval = evaluateWorkQuality({
    worker,
    skillKey: 'construction',
    pacing: input.pacing ?? 'normal',
    materialGrade: input.species === 'elk' || input.species === 'boar' ? 'refined' : 'standard',
  });

  const baseCond =
    input.garmentKind === 'leather_coat'
      ? 110
      : input.garmentKind === 'leather_vest'
      ? 120
      : 95;
  const maxCondition = Math.round(baseCond * spec.durabilityMult * qualityEval.durabilityMult);
  const ledger = getMaterialChains15Ledger(state);
  const apparelSpecId: ApparelSpecId | undefined =
    input.garmentKind === 'leather_vest'
      ? 'leather_vest'
      : input.garmentKind === 'leather_gloves'
      ? 'leather_gloves'
      : undefined;

  const item: TrackedGearInstance = {
    id: nextId(ledger, 'lgear'),
    category: input.garmentKind === 'leather_vest' ? 'armor' : 'garment',
    kind: input.garmentKind,
    name: `${spec.label} ${input.garmentKind.replace('leather_', '').replace(/^./, (c) => c.toUpperCase())}`,
    makerId: worker.id,
    makerName: worker.name,
    craftedDay: Math.max(1, Math.floor(state.day || 1)),
    quality: qualityEval.quality,
    qualityScore: qualityEval.score,
    materialGrade: input.species === 'elk' || input.species === 'boar' ? 'refined' : 'standard',
    sourceSpecies: input.species,
    effectivenessMult: qualityEval.effectivenessMult,
    durabilityMult: round2(spec.durabilityMult * qualityEval.durabilityMult),
    condition: maxCondition,
    maxCondition,
    wearEvents: 0,
    ...(apparelSpecId ? { apparelSpecId } : {}),
    warmthC: round2(spec.warmthBonusC * (input.garmentKind === 'leather_coat' ? 1.25 : 0.85)),
    armorMitigation: round2(spec.armorBonus * qualityEval.effectivenessMult),
    weightKg: round2(2.0 * spec.weightMult),
    repairHistory: [],
  };
  ledger.gear.push(item);
  return { ok: true, item };
}

// ============================================================================
// 6. RF-285 Implementation: Fresh vs Preserved vs Travel Rations
// ============================================================================

export function compareProvisionTiers(): Record<
  FoodProvisionTier,
  ProvisionTierSpec & { rawFoodPerPortion: number; woodPerPortion: number }
> {
  const mk = (t: FoodProvisionTier) => {
    const s = PROVISION_TIER_SPECS[t];
    return {
      ...s,
      rawFoodPerPortion: round2((s.inputsPerBatch.raw_food ?? 0) / s.yieldPortions),
      woodPerPortion: round2((s.inputsPerBatch.wood ?? 0) / s.yieldPortions),
    };
  };
  return {
    fresh_meal: mk('fresh_meal'),
    preserved_store: mk('preserved_store'),
    travel_ration: mk('travel_ration'),
  };
}

export function prepareProvisionLot(
  state: GameState,
  _cook: Pawn,
  tier: FoodProvisionTier,
  batches = 1
): { ok: true; lot: ProvisionLot } | { ok: false; reason: string } {
  const spec = PROVISION_TIER_SPECS[tier];
  const n = Math.max(1, cleanInt(batches, 1));
  if (spec.requiresVessel) {
    const vesselCheck = checkVesselRequirementForRecipe(state, 'preserve_jar');
    if (!vesselCheck.allowed) {
      return { ok: false, reason: vesselCheck.reason ?? 'Requires clay vessel' };
    }
  }

  const totalCost: StockMap = {};
  for (const [k, amt] of Object.entries(spec.inputsPerBatch)) {
    totalCost[k as LedgerStockKey] = (amt ?? 0) * n;
  }
  if (!debitStockMapAtomic(state, totalCost, true)) {
    return { ok: false, reason: `Insufficient ingredients to prepare ${spec.label}` };
  }

  const ledger = getMaterialChains15Ledger(state);
  const nowHour = getCurrentSimHours(state) + ledger.simHoursElapsed;
  const portions = spec.yieldPortions * n;
  const lot: ProvisionLot = {
    id: nextId(ledger, 'prov'),
    tier,
    portions,
    createdAtHour: nowHour,
    expiresAtHour: nowHour + spec.shelfLifeHours,
    spoiled: false,
  };
  ledger.provisionLots.push(lot);
  addStock(state, tier, portions);
  return { ok: true, lot };
}

export function consumeTravelRationsForJourney(
  state: GameState,
  travelerCount: number,
  journeyDays: number
): {
  ok: boolean;
  portionsRequired: number;
  portionsConsumed: number;
  shortfall: number;
  reason?: string;
} {
  const needed = Math.max(1, cleanInt(travelerCount, 1)) * Math.max(1, cleanInt(journeyDays, 1)) * 2;
  const ledger = getMaterialChains15Ledger(state);
  const nowHour = getCurrentSimHours(state) + ledger.simHoursElapsed;

  // Use oldest unspoiled travel_ration lots first (FIFO)
  const validLots = ledger.provisionLots
    .filter((l) => l.tier === 'travel_ration' && !l.spoiled && l.portions > 0 && nowHour < l.expiresAtHour)
    .sort((a, b) => a.expiresAtHour - b.expiresAtHour);

  const available = validLots.reduce((sum, l) => sum + l.portions, 0);
  if (available < needed) {
    return {
      ok: false,
      portionsRequired: needed,
      portionsConsumed: 0,
      shortfall: needed - available,
      reason: `Need ${needed} unspoiled travel rations for journey, only ${available} available`,
    };
  }

  let remaining = needed;
  for (const lot of validLots) {
    if (remaining <= 0) break;
    const take = Math.min(lot.portions, remaining);
    lot.portions -= take;
    remaining -= take;
  }
  ledger.extendedStocks.travel_ration = Math.max(0, ledger.extendedStocks.travel_ration - needed);

  return {
    ok: true,
    portionsRequired: needed,
    portionsConsumed: needed,
    shortfall: 0,
  };
}

// ============================================================================
// 7. RF-286 Implementation: Multi-Tool Qualification
// ============================================================================

export function registerToolInstance(
  state: GameState,
  specId: ToolSpecId,
  worker: Pawn,
  options?: { materialGrade?: MaterialGrade; debitMaterials?: boolean }
): { ok: true; tool: TrackedGearInstance } | { ok: false; reason: string } {
  const spec = TOOL_SPECS[specId];
  if (options?.debitMaterials) {
    if (!debitStockMapAtomic(state, spec.materialCost, true)) {
      return { ok: false, reason: `Insufficient materials to craft ${spec.name}` };
    }
  }
  const q = evaluateWorkQuality({
    worker,
    skillKey: 'construction',
    pacing: 'normal',
    materialGrade: options?.materialGrade ?? (spec.tier === 3 ? 'high_grade' : spec.tier === 2 ? 'refined' : 'crude'),
  });
  const ledger = getMaterialChains15Ledger(state);
  const maxCond = Math.round(spec.maxCondition * q.durabilityMult);
  const tool: TrackedGearInstance = {
    id: nextId(ledger, 'tool'),
    category: 'tool',
    kind: spec.id,
    name: spec.name,
    makerId: worker.id,
    makerName: worker.name,
    craftedDay: Math.max(1, Math.floor(state.day || 1)),
    quality: q.quality,
    qualityScore: q.score,
    materialGrade: options?.materialGrade ?? 'standard',
    effectivenessMult: q.effectivenessMult,
    durabilityMult: q.durabilityMult,
    condition: maxCond,
    maxCondition: maxCond,
    wearEvents: 0,
    toolSpecId: spec.id,
    repairHistory: [],
  };
  ledger.gear.push(tool);
  return { ok: true, tool };
}

export interface QualifiedToolCandidate {
  gear: TrackedGearInstance;
  spec: ToolSpec;
  effectiveSpeedMult: number;
  effectiveQualityBonus: number;
  effectiveWearPerUse: number;
  score: number;
}

export function listQualifyingTools(
  state: GameState,
  capability: ToolCapability
): QualifiedToolCandidate[] {
  const ledger = getMaterialChains15Ledger(state);
  const out: QualifiedToolCandidate[] = [];
  for (const g of ledger.gear) {
    if (g.category !== 'tool' || !g.toolSpecId || g.condition <= 0) continue;
    const spec = TOOL_SPECS[g.toolSpecId];
    if (!spec || !spec.capabilities.includes(capability)) continue;
    const condRatio = clamp(g.condition / Math.max(1, g.maxCondition), 0.25, 1);
    const effectiveSpeedMult = round2(spec.speedMult * (0.75 + 0.25 * condRatio));
    const effectiveQualityBonus = round2(spec.qualityBonus * condRatio);
    const effectiveWearPerUse = round2(spec.wearPerUse / Math.max(0.75, g.durabilityMult));
    const score = round2(effectiveSpeedMult * 50 + effectiveQualityBonus * 2 - effectiveWearPerUse);
    out.push({
      gear: g,
      spec,
      effectiveSpeedMult,
      effectiveQualityBonus,
      effectiveWearPerUse,
      score,
    });
  }
  return out.sort((a, b) => b.score - a.score);
}

export function performTaskWithTool(
  state: GameState,
  capability: ToolCapability,
  baseWorkSeconds: number,
  preferredToolId?: string
): {
  ok: boolean;
  reason?: string;
  toolId?: string;
  toolName?: string;
  actualWorkSeconds: number;
  qualityBonus: number;
  wearApplied: number;
  remainingCondition: number;
} {
  const candidates = listQualifyingTools(state, capability);
  let chosen: QualifiedToolCandidate | undefined;

  if (preferredToolId) {
    chosen = candidates.find((c) => c.gear.id === preferredToolId);
    if (!chosen) {
      return {
        ok: false,
        reason: `Tool '${preferredToolId}' does not qualify for capability '${capability}' or is broken`,
        actualWorkSeconds: baseWorkSeconds,
        qualityBonus: 0,
        wearApplied: 0,
        remainingCondition: 0,
      };
    }
  } else {
    chosen = candidates[0];
  }

  if (!chosen) {
    // Bare-hands fallback: slow, poor quality, no tool wear
    return {
      ok: true,
      actualWorkSeconds: round2(baseWorkSeconds * 1.45),
      qualityBonus: -8,
      wearApplied: 0,
      remainingCondition: 0,
    };
  }

  const wearRes = applyGearWear(state, chosen.gear.id, chosen.effectiveWearPerUse);
  return {
    ok: true,
    toolId: chosen.gear.id,
    toolName: chosen.gear.name,
    actualWorkSeconds: round2(baseWorkSeconds / chosen.effectiveSpeedMult),
    qualityBonus: chosen.effectiveQualityBonus,
    wearApplied: chosen.effectiveWearPerUse,
    remainingCondition: wearRes.condition,
  };
}

// ============================================================================
// 8. RF-287 Implementation: Body-Part Armor Coverage & Slot Conflicts
// ============================================================================

export function registerApparelInstance(
  state: GameState,
  specId: ApparelSpecId,
  maker: Pawn,
  options?: { materialGrade?: MaterialGrade }
): TrackedGearInstance {
  const spec = APPAREL_SPECS[specId];
  const q = evaluateWorkQuality({
    worker: maker,
    skillKey: 'construction',
    pacing: 'normal',
    materialGrade: options?.materialGrade ?? 'standard',
  });
  const ledger = getMaterialChains15Ledger(state);
  const maxCond = Math.round(spec.maxCondition * q.durabilityMult);
  const item: TrackedGearInstance = {
    id: nextId(ledger, 'apr'),
    category: spec.slot === 'armor_vest' || spec.slot === 'headgear' || spec.slot === 'boots' ? 'armor' : 'garment',
    kind: spec.id,
    name: spec.name,
    makerId: maker.id,
    makerName: maker.name,
    craftedDay: Math.max(1, Math.floor(state.day || 1)),
    quality: q.quality,
    qualityScore: q.score,
    materialGrade: options?.materialGrade ?? 'standard',
    effectivenessMult: q.effectivenessMult,
    durabilityMult: q.durabilityMult,
    condition: maxCond,
    maxCondition: maxCond,
    wearEvents: 0,
    apparelSpecId: spec.id,
    warmthC: spec.warmthC,
    weightKg: spec.weightKg,
    repairHistory: [],
  };
  ledger.gear.push(item);
  return item;
}

function getOrCreateLoadout(ledger: MaterialChains15Ledger, pawnId: string): PawnApparelLoadout {
  let loadout = ledger.pawnLoadouts[pawnId];
  if (!loadout) {
    loadout = { pawnId, slots: {} };
    ledger.pawnLoadouts[pawnId] = loadout;
  }
  return loadout;
}

export function equipPawnApparel(
  state: GameState,
  pawnId: string,
  gearId: string
): {
  ok: boolean;
  conflict?: 'slot_occupied' | 'incompatible_layer' | 'already_equipped_elsewhere' | 'not_apparel';
  conflictingGearId?: string;
  reason?: string;
  profile: PawnProtectionProfile;
} {
  const ledger = getMaterialChains15Ledger(state);
  const item = ledger.gear.find((g) => g.id === gearId);
  if (!item || !item.apparelSpecId) {
    return {
      ok: false,
      conflict: 'not_apparel',
      reason: 'Item is not equippable apparel/armor',
      profile: getPawnProtectionProfile(state, pawnId),
    };
  }
  if (item.equippedByPawnId && item.equippedByPawnId !== pawnId) {
    return {
      ok: false,
      conflict: 'already_equipped_elsewhere',
      reason: `Item is already equipped by ${item.equippedByPawnId}`,
      profile: getPawnProtectionProfile(state, pawnId),
    };
  }

  const spec = APPAREL_SPECS[item.apparelSpecId];
  const loadout = getOrCreateLoadout(ledger, pawnId);

  // Check direct slot collision
  const existingInSlot = loadout.slots[spec.slot];
  if (existingInSlot && existingInSlot !== item.id) {
    return {
      ok: false,
      conflict: 'slot_occupied',
      conflictingGearId: existingInSlot,
      reason: `Slot '${spec.slot}' is already occupied by ${existingInSlot}`,
      profile: getPawnProtectionProfile(state, pawnId),
    };
  }

  // Check symmetric layer exclusivity (both incoming -> equipped and equipped -> incoming)
  for (const [eqSlot, eqGearId] of Object.entries(loadout.slots)) {
    if (!eqGearId || eqGearId === item.id) continue;
    const eqGear = ledger.gear.find((g) => g.id === eqGearId);
    const eqSpec = eqGear?.apparelSpecId ? APPAREL_SPECS[eqGear.apparelSpecId] : undefined;
    const incomingBlocksEq = spec.exclusiveWith.includes(eqSlot as ApparelSlot);
    const eqBlocksIncoming = Boolean(eqSpec?.exclusiveWith.includes(spec.slot));
    if (incomingBlocksEq || eqBlocksIncoming) {
      return {
        ok: false,
        conflict: 'incompatible_layer',
        conflictingGearId: eqGearId,
        reason: `${spec.name} (${spec.slot}) conflicts with equipped ${eqSpec?.name ?? eqGearId} (${eqSlot})`,
        profile: getPawnProtectionProfile(state, pawnId),
      };
    }
  }

  loadout.slots[spec.slot] = item.id;
  item.equippedByPawnId = pawnId;
  return { ok: true, profile: getPawnProtectionProfile(state, pawnId) };
}

export function unequipPawnApparel(
  state: GameState,
  pawnId: string,
  gearId: string
): { ok: boolean; reason?: string; profile: PawnProtectionProfile } {
  const ledger = getMaterialChains15Ledger(state);
  const loadout = ledger.pawnLoadouts[pawnId];
  if (!loadout) {
    return { ok: false, reason: 'Pawn has no equipped apparel', profile: getPawnProtectionProfile(state, pawnId) };
  }

  let removed = false;
  for (const slot of Object.keys(loadout.slots) as ApparelSlot[]) {
    if (loadout.slots[slot] === gearId) {
      delete loadout.slots[slot];
      removed = true;
    }
  }
  const item = ledger.gear.find((g) => g.id === gearId);
  if (item && item.equippedByPawnId === pawnId) {
    item.equippedByPawnId = undefined;
  }

  if (!removed) {
    return { ok: false, reason: 'Gear not equipped on this pawn', profile: getPawnProtectionProfile(state, pawnId) };
  }
  return { ok: true, profile: getPawnProtectionProfile(state, pawnId) };
}

export function getPawnProtectionProfile(state: GameState, pawnId: string): PawnProtectionProfile {
  const ledger = getMaterialChains15Ledger(state);
  const loadout = ledger.pawnLoadouts[pawnId];
  const coverage: Record<BodyPartSlot, number> = {
    head: 0,
    torso: 0,
    left_arm: 0,
    right_arm: 0,
    left_leg: 0,
    right_leg: 0,
  };
  let moveDelta = 0;
  let workDelta = 0;
  let warmthC = 0;
  let totalBulk = 0;

  const equippedSlots: Partial<Record<ApparelSlot, string>> = {};
  if (loadout) {
    for (const [slot, gearId] of Object.entries(loadout.slots)) {
      if (!gearId) continue;
      const item = ledger.gear.find((g) => g.id === gearId);
      if (!item || !item.apparelSpecId || item.condition <= 0) continue;
      const spec = APPAREL_SPECS[item.apparelSpecId];
      equippedSlots[slot as ApparelSlot] = gearId;
      const condFactor = clamp(item.condition / Math.max(1, item.maxCondition), 0.35, 1);

      for (const part of BODY_PART_SLOTS) {
        const partArmor = spec.coverage[part] ?? 0;
        if (partArmor > 0) {
          // Diminishing combination across valid non-conflicting layers (capped at 0.85)
          const effective = partArmor * condFactor * Math.min(1.25, item.effectivenessMult);
          coverage[part] = round2(clamp(1 - (1 - coverage[part]) * (1 - effective), 0, 0.85));
        }
      }
      moveDelta += spec.moveSpeedDelta;
      workDelta += spec.workSpeedDelta;
      warmthC += item.warmthC ?? spec.warmthC;
      totalBulk += spec.bulkScore;
    }
  }

  // Over-layer bulk penalty beyond threshold 7
  const overLayerPenalty = totalBulk > 7 ? round2((totalBulk - 7) * 0.03) : 0;
  const moveSpeedMult = round2(clamp(1 + moveDelta - overLayerPenalty, 0.45, 1.25));
  const workSpeedMult = round2(clamp(1 + workDelta - overLayerPenalty * 0.8, 0.5, 1.3));

  return {
    pawnId,
    coverage,
    equippedSlots,
    moveSpeedMult,
    workSpeedMult,
    warmthC: round2(warmthC),
    totalBulk,
    overLayerPenalty,
  };
}

export function resolveBodyPartHit(
  state: GameState,
  pawnId: string,
  hitPart: BodyPartSlot,
  rawDamage: number
): {
  hitPart: BodyPartSlot;
  rawDamage: number;
  mitigation: number;
  finalDamage: number;
  protected: boolean;
} {
  const profile = getPawnProtectionProfile(state, pawnId);
  const mitigation = profile.coverage[hitPart] ?? 0;
  const dmg = Math.max(0, rawDamage);
  const finalDamage = round2(dmg * (1 - mitigation));
  return {
    hitPart,
    rawDamage: dmg,
    mitigation,
    finalDamage,
    protected: mitigation > 0,
  };
}

// ============================================================================
// 9. RF-288 Implementation: Physical Carry Capacity & Container Removal
// ============================================================================

function ensurePawnCarryState(ledger: MaterialChains15Ledger, pawnId: string): PawnCarryState {
  let carry = ledger.pawnCarry[pawnId];
  if (!carry) {
    carry = {
      pawnId,
      containers: [
        {
          id: `hands-${pawnId}`,
          kind: 'hands_pockets',
          contents: [],
        },
      ],
    };
    ledger.pawnCarry[pawnId] = carry;
  }
  return carry;
}

function getContainerLoad(container: CarryContainerInstance): { weightKg: number; volumeL: number } {
  let weightKg = 0;
  let volumeL = 0;
  for (const item of container.contents) {
    weightKg += item.unitWeightKg * item.quantity;
    volumeL += item.unitVolumeL * item.quantity;
  }
  return { weightKg: round2(weightKg), volumeL: round2(volumeL) };
}

export function equipCarryContainer(
  state: GameState,
  pawnId: string,
  kind: Exclude<CarryContainerKind, 'hands_pockets'>
): CarryContainerInstance {
  const ledger = getMaterialChains15Ledger(state);
  const carry = ensurePawnCarryState(ledger, pawnId);
  const container: CarryContainerInstance = {
    id: nextId(ledger, 'bag'),
    kind,
    contents: [],
  };
  carry.containers.push(container);
  return container;
}

export function addItemToContainer(
  state: GameState,
  pawnId: string,
  containerId: string,
  item: Omit<CarriedItemEntry, 'id'>
): {
  ok: boolean;
  reason?: 'container_not_found' | 'shape_rejected' | 'weight_exceeded' | 'volume_exceeded';
  detail?: string;
  entry?: CarriedItemEntry;
} {
  const ledger = getMaterialChains15Ledger(state);
  const carry = ensurePawnCarryState(ledger, pawnId);
  const container = carry.containers.find((c) => c.id === containerId);
  if (!container) {
    return { ok: false, reason: 'container_not_found', detail: 'Container not found on pawn' };
  }
  const spec = CARRY_CONTAINER_SPECS[container.kind];
  if (!spec.allowedShapes.includes(item.shape)) {
    return {
      ok: false,
      reason: 'shape_rejected',
      detail: `${spec.label} cannot hold '${item.shape}' items (${item.label})`,
    };
  }

  const qty = Math.max(1, cleanInt(item.quantity, 1));
  const addWeight = round2(Math.max(0.01, item.unitWeightKg) * qty);
  const addVolume = round2(Math.max(0.01, item.unitVolumeL) * qty);
  const cur = getContainerLoad(container);

  if (round2(cur.weightKg + addWeight) > spec.maxWeightKg) {
    return {
      ok: false,
      reason: 'weight_exceeded',
      detail: `${spec.label} weight limit ${spec.maxWeightKg}kg exceeded (${round2(cur.weightKg + addWeight)}kg)`,
    };
  }
  if (round2(cur.volumeL + addVolume) > spec.maxVolumeL) {
    return {
      ok: false,
      reason: 'volume_exceeded',
      detail: `${spec.label} volume/bulk limit ${spec.maxVolumeL}L exceeded (${round2(cur.volumeL + addVolume)}L)`,
    };
  }

  const entry: CarriedItemEntry = {
    id: nextId(ledger, 'citem'),
    itemKey: item.itemKey,
    label: item.label,
    quantity: qty,
    unitWeightKg: round2(Math.max(0.01, item.unitWeightKg)),
    unitVolumeL: round2(Math.max(0.01, item.unitVolumeL)),
    shape: item.shape,
  };
  container.contents.push(entry);
  return { ok: true, entry };
}

export function getPawnCarrySummary(
  state: GameState,
  pawnId: string
): {
  pawnId: string;
  totalWeightKg: number;
  maxWeightKg: number;
  totalVolumeL: number;
  maxVolumeL: number;
  encumbranceMoveMult: number;
  containerCount: number;
  itemCount: number;
} {
  const ledger = getMaterialChains15Ledger(state);
  const carry = ensurePawnCarryState(ledger, pawnId);
  let totalWeightKg = 0;
  let maxWeightKg = 0;
  let totalVolumeL = 0;
  let maxVolumeL = 0;
  let itemCount = 0;
  for (const c of carry.containers) {
    const spec = CARRY_CONTAINER_SPECS[c.kind];
    const load = getContainerLoad(c);
    totalWeightKg += load.weightKg;
    maxWeightKg += spec.maxWeightKg;
    totalVolumeL += load.volumeL;
    maxVolumeL += spec.maxVolumeL;
    itemCount += c.contents.length;
  }
  const loadRatio = maxWeightKg > 0 ? totalWeightKg / maxWeightKg : 0;
  const encumbranceMoveMult =
    loadRatio > 0.75 ? round2(clamp(1 - (loadRatio - 0.75) * 0.6, 0.65, 1)) : 1;

  return {
    pawnId,
    totalWeightKg: round2(totalWeightKg),
    maxWeightKg: round2(maxWeightKg),
    totalVolumeL: round2(totalVolumeL),
    maxVolumeL: round2(maxVolumeL),
    encumbranceMoveMult,
    containerCount: carry.containers.length,
    itemCount,
  };
}

export function unequipCarryContainer(
  state: GameState,
  pawnId: string,
  containerId: string,
  mode: 'transfer_to_pawn' | 'drop_ground' | 'colony_storage' = 'transfer_to_pawn'
): {
  ok: boolean;
  reason?: string;
  transferredToPawn: CarriedItemEntry[];
  droppedToGround: DroppedGroundCargo[];
  storedInColony: CarriedItemEntry[];
} {
  const ledger = getMaterialChains15Ledger(state);
  const carry = ensurePawnCarryState(ledger, pawnId);
  const idx = carry.containers.findIndex((c) => c.id === containerId);
  if (idx < 0) {
    return {
      ok: false,
      reason: 'Container not found',
      transferredToPawn: [],
      droppedToGround: [],
      storedInColony: [],
    };
  }
  const container = carry.containers[idx];
  const spec = CARRY_CONTAINER_SPECS[container.kind];
  if (!spec.removable) {
    return {
      ok: false,
      reason: `${spec.label} cannot be unequipped`,
      transferredToPawn: [],
      droppedToGround: [],
      storedInColony: [],
    };
  }

  // Remove the container first so remaining containers can receive transferred items
  carry.containers.splice(idx, 1);
  const pawn = state.pawns.find((p) => p.id === pawnId);
  const dropX = Math.floor(pawn?.x ?? 0);
  const dropY = Math.floor(pawn?.y ?? 0);

  const transferredToPawn: CarriedItemEntry[] = [];
  const droppedToGround: DroppedGroundCargo[] = [];
  const storedInColony: CarriedItemEntry[] = [];

  for (const entry of container.contents) {
    if (mode === 'colony_storage') {
      if (isCoreResourceKey(entry.itemKey) || isExtendedMaterialKey(entry.itemKey)) {
        addStock(state, entry.itemKey as LedgerStockKey, entry.quantity);
      }
      storedInColony.push(entry);
      continue;
    }

    let placed = false;
    if (mode === 'transfer_to_pawn') {
      for (const target of carry.containers) {
        const res = addItemToContainer(state, pawnId, target.id, {
          itemKey: entry.itemKey,
          label: entry.label,
          quantity: entry.quantity,
          unitWeightKg: entry.unitWeightKg,
          unitVolumeL: entry.unitVolumeL,
          shape: entry.shape,
        });
        if (res.ok && res.entry) {
          transferredToPawn.push(res.entry);
          placed = true;
          break;
        }
      }
    }

    if (!placed) {
      const drop: DroppedGroundCargo = {
        id: nextId(ledger, 'drop'),
        pawnId,
        x: dropX,
        y: dropY,
        item: entry,
        day: Math.max(1, Math.floor(state.day || 1)),
      };
      ledger.droppedCargo.push(drop);
      droppedToGround.push(drop);
    }
  }

  return {
    ok: true,
    transferredToPawn,
    droppedToGround,
    storedInColony,
  };
}

// ============================================================================
// 10. RF-264 Implementation: Conditional Waiting & Repeating Bills
// ============================================================================

const VITAL_JOB_TYPES = new Set<Pawn['job']['type']>([
  'tend',
  'rescue',
  'firefight',
  'attack',
  'eat',
  'sleep',
  'warm_up',
  'shelter',
]);

export function isPawnBusyWithVitalWork(state: GameState, pawn: Pawn): {
  vital: boolean;
  reason?: string;
} {
  if (pawn.dead || pawn.downed || pawn.awayOnExpeditionId) {
    return { vital: true, reason: 'Colonist unavailable' };
  }
  if (pawn.drafted) return { vital: true, reason: 'Colonist is drafted for defense' };
  if (cleanNum(pawn.bleeding, 0) > 0) return { vital: true, reason: 'Colonist is bleeding' };
  if (pawn.mentalBreakUntil > state.gameTime) return { vital: true, reason: 'Colonist in mental break' };
  if (VITAL_JOB_TYPES.has(pawn.job.type)) {
    return { vital: true, reason: `Colonist busy on vital task '${pawn.job.type}'` };
  }
  if (cleanNum(pawn.food, 50) < 20) return { vital: true, reason: 'Colonist critically hungry' };
  if (cleanNum(pawn.rest, 50) < 18) return { vital: true, reason: 'Colonist exhausted' };
  return { vital: false };
}

export function createConditionalBill(
  state: GameState,
  input: {
    name: string;
    workshopKind: WorkshopKind;
    role: RoleType;
    skillKey: SkillKey;
    mode: ConditionalBillMode;
    outputKey: LedgerStockKey;
    outputPerRun: number;
    inputs: StockMap;
    targetStock?: number;
    resumeAtStock?: number;
    remainingRuns?: number;
    minIngredientReserve?: StockMap;
  }
): ConditionalBill {
  const ledger = getMaterialChains15Ledger(state);
  const bill: ConditionalBill = {
    id: nextId(ledger, 'bill'),
    name: input.name,
    workshopKind: input.workshopKind,
    role: input.role,
    skillKey: input.skillKey,
    mode: input.mode,
    outputKey: input.outputKey,
    outputPerRun: Math.max(1, cleanInt(input.outputPerRun, 1)),
    inputs: cleanStockMap(input.inputs),
    ...(input.targetStock !== undefined ? { targetStock: Math.max(1, cleanInt(input.targetStock, 1)) } : {}),
    ...(input.resumeAtStock !== undefined ? { resumeAtStock: cleanInt(input.resumeAtStock, 0) } : {}),
    ...(input.remainingRuns !== undefined ? { remainingRuns: cleanInt(input.remainingRuns, 0) } : {}),
    ...(input.minIngredientReserve ? { minIngredientReserve: cleanStockMap(input.minIngredientReserve) } : {}),
    status: 'active',
    completedRuns: 0,
    lastReason: 'Created',
  };
  ledger.conditionalBills.push(bill);
  evaluateSingleBill(state, bill);
  return bill;
}

function evaluateSingleBill(state: GameState, bill: ConditionalBill): ConditionalBillStatus {
  if (bill.status === 'paused' || bill.status === 'completed') return bill.status;

  if (bill.mode === 'make_count' && (bill.remainingRuns ?? 0) <= 0) {
    bill.status = 'completed';
    bill.lastReason = 'Requested run count completed';
    return bill.status;
  }

  if (bill.mode === 'maintain_stock_target' && bill.targetStock !== undefined) {
    const current = getTotalStock(state, bill.outputKey);
    const resumeAt = bill.resumeAtStock ?? bill.targetStock;
    if (current >= bill.targetStock) {
      bill.status = 'target_met';
      bill.lastReason = `Target stock met (${current}/${bill.targetStock} ${bill.outputKey})`;
      return bill.status;
    }
    if (bill.status === 'target_met' && current > resumeAt) {
      bill.lastReason = `Waiting for stock (${current}) to dip to resume threshold (${resumeAt})`;
      return bill.status;
    }
  }

  const matCheck = hasAvailableStockMap(state, bill.inputs, bill.minIngredientReserve);
  if (!matCheck.ok) {
    bill.status = 'waiting_materials';
    bill.lastReason = `Waiting for materials/reserve: ${Object.entries(matCheck.missing)
      .map(([k, v]) => `${v} ${k}`)
      .join(', ')}`;
    return bill.status;
  }

  bill.status = 'active';
  bill.lastReason = 'Ready for worker assignment';
  return bill.status;
}

export function evaluateConditionalBills(state: GameState): ConditionalBill[] {
  const ledger = getMaterialChains15Ledger(state);
  for (const bill of ledger.conditionalBills) {
    evaluateSingleBill(state, bill);
  }
  return ledger.conditionalBills;
}

export function assignWorkerToConditionalBill(
  state: GameState,
  billId: string
): { assigned: boolean; workerId?: string; workerName?: string; reason: string } {
  const ledger = getMaterialChains15Ledger(state);
  const bill = ledger.conditionalBills.find((b) => b.id === billId);
  if (!bill) return { assigned: false, reason: 'Bill not found' };

  evaluateSingleBill(state, bill);
  if (bill.status !== 'active') {
    return { assigned: false, reason: `Bill is '${bill.status}': ${bill.lastReason}` };
  }

  const eligible = state.pawns
    .filter((p) => {
      if (p.faction !== 'colony') return false;
      if (!p.roles?.[bill.role] || p.priorities?.[bill.role] === 0) return false;
      return !isPawnBusyWithVitalWork(state, p).vital;
    })
    .sort((a, b) => {
      const skillDiff = cleanNum(b.skills?.[bill.skillKey], 0) - cleanNum(a.skills?.[bill.skillKey], 0);
      if (skillDiff !== 0) return skillDiff;
      return a.id.localeCompare(b.id);
    });

  if (eligible.length === 0) {
    bill.lastReason = 'No non-vital colonist available for bill';
    return { assigned: false, reason: bill.lastReason };
  }

  const chosen = eligible[0];
  bill.lastAssignedWorkerId = chosen.id;
  bill.lastReason = `Assigned to ${chosen.name} (${bill.skillKey} ${chosen.skills[bill.skillKey]})`;
  return {
    assigned: true,
    workerId: chosen.id,
    workerName: chosen.name,
    reason: bill.lastReason,
  };
}

export function executeConditionalBillRun(
  state: GameState,
  billId: string,
  workerId?: string
): {
  ok: boolean;
  reason?: string;
  workerId?: string;
  produced: number;
  nextStatus: ConditionalBillStatus;
} {
  const ledger = getMaterialChains15Ledger(state);
  const bill = ledger.conditionalBills.find((b) => b.id === billId);
  if (!bill) {
    return { ok: false, reason: 'Bill not found', produced: 0, nextStatus: 'paused' };
  }

  evaluateSingleBill(state, bill);
  if (bill.status !== 'active') {
    return { ok: false, reason: bill.lastReason, produced: 0, nextStatus: bill.status };
  }

  let resolvedWorkerId = workerId;
  if (resolvedWorkerId) {
    const p = state.pawns.find((x) => x.id === resolvedWorkerId);
    if (!p) {
      return { ok: false, reason: 'Worker not found', produced: 0, nextStatus: bill.status };
    }
    const vital = isPawnBusyWithVitalWork(state, p);
    if (vital.vital) {
      return { ok: false, reason: vital.reason, produced: 0, nextStatus: bill.status };
    }
  } else {
    const assign = assignWorkerToConditionalBill(state, bill.id);
    if (!assign.assigned || !assign.workerId) {
      return { ok: false, reason: assign.reason, produced: 0, nextStatus: bill.status };
    }
    resolvedWorkerId = assign.workerId;
  }

  const matCheck = hasAvailableStockMap(state, bill.inputs, bill.minIngredientReserve);
  if (!matCheck.ok || !debitStockMapAtomic(state, bill.inputs, true)) {
    evaluateSingleBill(state, bill);
    return { ok: false, reason: 'Materials became unavailable', produced: 0, nextStatus: bill.status };
  }

  addStock(state, bill.outputKey, bill.outputPerRun);
  bill.completedRuns += 1;
  if (bill.mode === 'make_count' && bill.remainingRuns !== undefined) {
    bill.remainingRuns = Math.max(0, bill.remainingRuns - 1);
  }
  const nextStatus = evaluateSingleBill(state, bill);
  return {
    ok: true,
    workerId: resolvedWorkerId,
    produced: bill.outputPerRun,
    nextStatus,
  };
}

// ============================================================================
// Save / Reload Serialization
// ============================================================================

export function serializeMaterialChains15(state: GameState): string {
  const ledger = getMaterialChains15Ledger(state);
  return JSON.stringify(ledger);
}

export function deserializeMaterialChains15(raw: unknown): MaterialChains15Ledger {
  const fallback = createMaterialChains15Ledger();
  if (typeof raw === 'string') {
    try {
      return deserializeMaterialChains15(JSON.parse(raw));
    } catch {
      return fallback;
    }
  }
  if (!raw || typeof raw !== 'object') return fallback;
  const obj = raw as Partial<MaterialChains15Ledger>;
  if (obj.version !== 1) return fallback;

  const extendedStocks = createEmptyExtendedStocks();
  if (obj.extendedStocks && typeof obj.extendedStocks === 'object') {
    for (const k of EXTENDED_MATERIAL_KEYS) {
      extendedStocks[k] = cleanInt((obj.extendedStocks as Record<string, unknown>)[k], 0);
    }
  }

  const wildlifePopulations: Record<WildlifeSpecies, number> = {
    deer: cleanInt(obj.wildlifePopulations?.deer, WILDLIFE_SPECIES_SPECS.deer.defaultPopulation),
    boar: cleanInt(obj.wildlifePopulations?.boar, WILDLIFE_SPECIES_SPECS.boar.defaultPopulation),
    wolf: cleanInt(obj.wildlifePopulations?.wolf, WILDLIFE_SPECIES_SPECS.wolf.defaultPopulation),
    elk: cleanInt(obj.wildlifePopulations?.elk, WILDLIFE_SPECIES_SPECS.elk.defaultPopulation),
  };

  const clone = <T>(val: T): T => JSON.parse(JSON.stringify(val)) as T;

  return {
    version: 1,
    serial: cleanInt(obj.serial, 0),
    simHoursElapsed: Math.max(0, cleanNum(obj.simHoursElapsed, 0)),
    extendedStocks,
    builtStructures: Array.isArray(obj.builtStructures) ? clone(obj.builtStructures) : [],
    reservations: Array.isArray(obj.reservations) ? clone(obj.reservations) : [],
    deliveredSiteStocks:
      obj.deliveredSiteStocks && typeof obj.deliveredSiteStocks === 'object'
        ? clone(obj.deliveredSiteStocks)
        : {},
    gear: Array.isArray(obj.gear) ? clone(obj.gear) : [],
    completedRepairOrderIds: Array.isArray(obj.completedRepairOrderIds)
      ? obj.completedRepairOrderIds.filter((x): x is string => typeof x === 'string')
      : [],
    workshops: Array.isArray(obj.workshops) ? clone(obj.workshops) : [],
    geologySites: Array.isArray(obj.geologySites) ? clone(obj.geologySites) : [],
    wildlifePopulations,
    rawHideLots: Array.isArray(obj.rawHideLots) ? clone(obj.rawHideLots) : [],
    tanningBatches: Array.isArray(obj.tanningBatches) ? clone(obj.tanningBatches) : [],
    provisionLots: Array.isArray(obj.provisionLots) ? clone(obj.provisionLots) : [],
    pawnLoadouts:
      obj.pawnLoadouts && typeof obj.pawnLoadouts === 'object' ? clone(obj.pawnLoadouts) : {},
    pawnCarry: obj.pawnCarry && typeof obj.pawnCarry === 'object' ? clone(obj.pawnCarry) : {},
    droppedCargo: Array.isArray(obj.droppedCargo) ? clone(obj.droppedCargo) : [],
    conditionalBills: Array.isArray(obj.conditionalBills) ? clone(obj.conditionalBills) : [],
  };
}

export function restoreMaterialChains15(
  state: GameState,
  raw: unknown
): MaterialChains15Ledger {
  const restored = deserializeMaterialChains15(raw);
  stateLedgers.set(state, restored);
  return restored;
}

// ============================================================================
// Wave 8: CDDA Tool Qualities (HAMMER/CUT/SEW/FORGE/MEDICAL 1-3),
// Kenshi/ONI Workshop Environment Modifiers & Passive Time-Based Stations
// ============================================================================

export type CddaToolQuality = 'HAMMER' | 'CUT' | 'SEW' | 'FORGE' | 'MEDICAL';
export type ToolQualityTier = 0 | 1 | 2 | 3;

export interface ColonyToolQualityEval {
  quality: CddaToolQuality;
  tier: ToolQualityTier;
  source: string;
  /** Baseline tier 1 = 1.0, tier 2 = 1.15, tier 3 = 1.30 (+15% per extra tier). */
  speedMult: number;
  /** Extra quality score bonus: tier 1 = 0, tier 2 = +6, tier 3 = +12. */
  qualityBonus: number;
}

const TOOL_SPEC_CDDA_MAP: Record<ToolSpecId, Partial<Record<CddaToolQuality, ToolQualityTier>>> = {
  stone_hand_axe: { CUT: 1, HAMMER: 1 },
  iron_hatchet: { CUT: 2, HAMMER: 2 },
  steel_carpenter_kit: { HAMMER: 3, CUT: 2, FORGE: 2 },
  stone_pick: { HAMMER: 1 },
  tempered_pickaxe: { HAMMER: 2, FORGE: 2 },
  hunting_knife: { CUT: 2, SEW: 2 },
};

/**
 * Resolve the highest available CDDA tool quality tier (1-3) for a given craft action
 * from live forged colony tools, station equipment, pawn work gear, and tracked tool instances.
 *
 * Baseline (no forged tools / standard bench) returns tier 1 (speedMult=1.0, qualityBonus=0)
 * so existing craft timings stay 100% deterministic when no upgraded tools exist yet.
 */
export function getColonyToolQuality(
  state: GameState,
  quality: CddaToolQuality,
  pawn?: Pawn
): ColonyToolQualityEval {
  let tier: ToolQualityTier = 1;
  let source = 'Improvised bench tools';

  const upgrade = (nextTier: ToolQualityTier, nextSource: string) => {
    if (nextTier > tier) {
      tier = nextTier;
      source = nextSource;
    }
  };

  // 1. Check live forged workshop tools (productionQueue.tools / picks)
  const pq = state.productionQueue;
  if (pq) {
    if ((pq.tools ?? 0) > 0) {
      if (quality === 'HAMMER' || quality === 'FORGE' || quality === 'CUT') {
        const hasMet = Boolean(state.research?.unlocked?.metallurgy);
        upgrade(hasMet ? 3 : 2, hasMet ? 'Tempered steel carpenter kit' : 'Forged carpenter tools');
      }
    }
    if ((pq.picks ?? 0) > 0 && (quality === 'HAMMER' || quality === 'FORGE')) {
      upgrade(2, 'Tempered steel picks');
    }
  }

  // 2. Check pawn's equipped workGear from wardrobe/autoIndustry
  const gearKind = pawn?.workGear?.kind;
  if (gearKind) {
    if (gearKind === 'belt' && (quality === 'HAMMER' || quality === 'FORGE')) {
      upgrade(2, 'Tool belt');
    } else if (gearKind === 'apron' && (quality === 'SEW' || quality === 'CUT')) {
      upgrade(2, 'Tailor apron');
    } else if (gearKind === 'satchel' && quality === 'MEDICAL') {
      upgrade(2, 'Medic satchel');
    } else if (gearKind === 'gloves' && quality === 'CUT') {
      upgrade(2, 'Field gloves');
    }
  }

  // 3. Check colony benches & tech upgrades
  const idx = getColonyIndex(state);
  if (quality === 'FORGE' && (idx.structureCounts.forge ?? 0) > 0 && state.research?.unlocked?.metallurgy && (pq?.tools ?? 0) > 0) {
    upgrade(3, 'Metallurgy smithy forge & tools');
  }
  if (quality === 'SEW' && (idx.structureCounts.sewing_table ?? 0) > 0 && state.research?.unlocked?.weaving && gearKind === 'apron') {
    upgrade(3, 'Weaving table & artisan apron');
  }
  if (quality === 'MEDICAL' && (idx.structureCounts.herb_bench ?? 0) > 0 && state.research?.unlocked?.herbalism) {
    upgrade(gearKind === 'satchel' ? 3 : 2, gearKind === 'satchel' ? 'Herbalist bench & medic satchel' : 'Herbalist apothecary bench');
  }

  // 4. Check physical ToolInstances registered in materialChains15 ledger
  const ledger = stateLedgers.get(state);
  if (ledger && ledger.gear.length > 0) {
    for (const g of ledger.gear) {
      if (g.category !== 'tool' || g.condition <= 0 || !g.toolSpecId) continue;
      if (g.equippedByPawnId && pawn && g.equippedByPawnId !== pawn.id) continue;
      const mapped = TOOL_SPEC_CDDA_MAP[g.toolSpecId]?.[quality];
      if (mapped) {
        const spec = TOOL_SPECS[g.toolSpecId];
        upgrade(mapped, spec?.name ?? g.name);
      }
    }
  }

  const extraTiers = Math.max(0, tier - 1);
  return {
    quality,
    tier,
    source,
    speedMult: Number((1 + extraTiers * 0.15).toFixed(3)),
    qualityBonus: extraTiers * 6,
  };
}

export type WorkshopBenchKind = 'forge' | 'mill' | 'herb_bench' | 'table' | 'sewing_table';

export interface WorkshopEnvironmentEval {
  lit: boolean;
  enclosed: boolean;
  clean: boolean;
  forgeHeatC: number;
  heatStrain: boolean;
  speedMult: number;
  roomQualityBonus: number;
  darknessPenalty: number;
  injuryPenalty: number;
  summary: string;
}

const LIGHT_STRUCTURES = new Set(['torch', 'campfire', 'lamp', 'forge', 'stove', 'heater']);

function approximateAmbientTemp(state: GameState): number {
  const biomeBase = state.biome === 'tundra' ? -4 : state.biome === 'desert' ? 30 : 18;
  const seasonDelta =
    state.season === 'winter' ? -12 : state.season === 'summer' ? 8 : state.season === 'autumn' ? -2 : 0;
  const hour = state.hour ?? 12;
  const diurnal = Math.sin(((hour - 6) / 24) * Math.PI * 2) * 5;
  return biomeBase + seasonDelta + diurnal;
}

/**
 * Evaluate Kenshi/ONI workshop lighting, forge heat radiation, room cleanliness/synergy,
 * and crafter limb/HP impairment for real crafting speed and output quality.
 */
export function evaluateWorkshopEnvironment(
  state: GameState,
  tile: Tile | undefined,
  pawn?: Pawn,
  benchKind?: WorkshopBenchKind
): WorkshopEnvironmentEval {
  const hour = state.hour ?? 12;
  const isDaylight = hour >= 6 && hour < 20;
  const enclosed = tile ? isTileEnclosed(state, tile.x, tile.y) : false;

  // Check nearby light sources (radius 6 tiles) and coolers (radius 6 tiles)
  let hasLightSource = benchKind === 'forge'; // active forge hearth glows
  let hasCooler = false;
  if (tile) {
    const minY = Math.max(0, tile.y - 6);
    const maxY = Math.min(state.height - 1, tile.y + 6);
    const minX = Math.max(0, tile.x - 6);
    const maxX = Math.min(state.width - 1, tile.x + 6);
    for (let y = minY; y <= maxY; y++) {
      const row = state.tiles[y];
      if (!row) continue;
      for (let x = minX; x <= maxX; x++) {
        const st = row[x]?.structure;
        if (!st || st.hp <= 0) continue;
        if (LIGHT_STRUCTURES.has(st.type)) hasLightSource = true;
        if (st.type === 'cooler') hasCooler = true;
      }
    }
  }

  // Daytime outdoors is naturally lit; indoors or night requires a light source.
  const lit = hasLightSource || (!enclosed && isDaylight);
  const filth = tile?.filth ?? 0;
  const clean = filth <= 2;
  const ambientC = approximateAmbientTemp(state);
  const forgeHeatC = benchKind === 'forge' ? 8 : 0;
  const effectiveTempC = ambientC + forgeHeatC;
  const heatStrain = benchKind === 'forge' && effectiveTempC >= 36 && !hasCooler;

  let speedMult = 1.0;
  let roomQualityBonus = 0;
  let darknessPenalty = 0;
  let injuryPenalty = 0;
  const notes: string[] = [];

  if (!lit) {
    speedMult *= 0.75;
    darknessPenalty = 1;
    notes.push('dim light (-25% speed, -1 quality)');
  } else if (enclosed && clean) {
    speedMult *= 1.12;
    roomQualityBonus = 0.6;
    notes.push('lit workshop (+12% speed, +quality)');
  }

  if (heatStrain) {
    speedMult *= 0.9;
    notes.push('unvented forge heat (-10% speed)');
  } else if (benchKind === 'forge' && ambientC <= 8) {
    notes.push('forge hearth warmth (+8°C)');
  }

  if (!clean) {
    roomQualityBonus -= 0.35;
    notes.push('dirty floor');
  }

  // Kenshi limb / arm / sight impairment check
  if (pawn) {
    const bp = pawn.bodyParts;
    if (bp) {
      const leftBad = bp.left_arm && (bp.left_arm.status === 'wounded' || bp.left_arm.status === 'critical' || bp.left_arm.hp <= bp.left_arm.maxHp * 0.5);
      const rightBad = bp.right_arm && (bp.right_arm.status === 'wounded' || bp.right_arm.status === 'critical' || bp.right_arm.hp <= bp.right_arm.maxHp * 0.5);
      if (leftBad) injuryPenalty += 0.55;
      if (rightBad) injuryPenalty += 0.55;
    } else if (pawn.maxHp > 0 && pawn.hp < pawn.maxHp * 0.7) {
      injuryPenalty += 0.6;
    }
    if (injuryPenalty > 0) {
      notes.push('injured crafter (-precision)');
    }
  }

  return {
    lit,
    enclosed,
    clean,
    forgeHeatC,
    heatStrain,
    speedMult: Number(clamp(speedMult, 0.55, 1.35).toFixed(3)),
    roomQualityBonus: Number(roomQualityBonus.toFixed(2)),
    darknessPenalty,
    injuryPenalty: Number(injuryPenalty.toFixed(2)),
    summary: notes.length ? notes.join(' · ') : 'Standard daylight bench',
  };
}

export type PassiveBatchKind =
  | 'charcoal_kiln'
  | 'steel_temper'
  | 'hide_cure'
  | 'flour_ferment'
  | 'salt_cure';

export interface PassiveBatchRecord {
  id: string;
  kind: PassiveBatchKind;
  station: WorkshopBenchKind;
  x: number;
  y: number;
  startedAt: number;
  durationSec: number;
  elapsedSec: number;
  outputResource?: ResourceType;
  outputExtended?: ExtendedMaterialKey;
  outputAmount: number;
}

declare module '../types' {
  interface GameState {
    passiveBatches?: { serial: number; items: PassiveBatchRecord[] };
  }
}

const PASSIVE_BATCH_SPECS: Record<
  PassiveBatchKind,
  {
    station: WorkshopBenchKind;
    durationSec: number;
    cost: Partial<Record<ResourceType, number>>;
    outputResource?: ResourceType;
    outputExtended?: ExtendedMaterialKey;
    outputAmount: number;
  }
> = {
  charcoal_kiln: {
    station: 'forge',
    durationSec: 20,
    cost: { wood: 4 },
    outputExtended: 'charcoal_fuel',
    outputAmount: 4,
  },
  steel_temper: {
    station: 'forge',
    durationSec: 25,
    cost: { steel: 4, wood: 2 },
    outputExtended: 'crucible_steel',
    outputAmount: 2,
  },
  hide_cure: {
    station: 'sewing_table',
    durationSec: 22,
    cost: { wood: 2 },
    outputExtended: 'leather_deer',
    outputAmount: 2,
  },
  flour_ferment: {
    station: 'mill',
    durationSec: 18,
    cost: { raw_food: 3 },
    outputResource: 'meal',
    outputAmount: 2,
  },
  salt_cure: {
    station: 'mill',
    durationSec: 24,
    cost: { raw_food: 4 },
    outputExtended: 'preserved_store',
    outputAmount: 3,
  },
};

export function listPassiveBatches(state: GameState): PassiveBatchRecord[] {
  return Array.isArray(state.passiveBatches?.items) ? [...state.passiveBatches!.items] : [];
}

export function startPassiveBatch(
  state: GameState,
  kind: PassiveBatchKind,
  coords?: { x: number; y: number }
): { ok: boolean; batch?: PassiveBatchRecord; reason?: string } {
  const spec = PASSIVE_BATCH_SPECS[kind];
  const idx = getColonyIndex(state);
  const stationTile =
    (coords && state.tiles[coords.y]?.[coords.x]?.structure?.type === spec.station
      ? state.tiles[coords.y][coords.x]
      : (idx.structureTiles[spec.station] ?? []).find((t) => t.structure && t.structure.hp > 0 && !t.fire));
  if (!stationTile) {
    return { ok: false, reason: `Requires a working ${spec.station}.` };
  }
  const existing = state.passiveBatches?.items ?? [];
  if (existing.length >= 6) {
    return { ok: false, reason: 'Passive station slots full.' };
  }
  if (existing.some((b) => b.x === stationTile.x && b.y === stationTile.y && b.kind === kind)) {
    return { ok: false, reason: 'Batch already curing at this station.' };
  }
  for (const [res, amt] of Object.entries(spec.cost) as [ResourceType, number][]) {
    if (cleanInt(state.resources[res], 0) < amt) {
      return { ok: false, reason: `Need ${amt} ${res}.` };
    }
  }
  for (const [res, amt] of Object.entries(spec.cost) as [ResourceType, number][]) {
    state.resources[res] = cleanInt(state.resources[res], 0) - amt;
  }
  const book = (state.passiveBatches ??= { serial: 0, items: [] });
  const batch: PassiveBatchRecord = {
    id: `pb-${++book.serial}`,
    kind,
    station: spec.station,
    x: stationTile.x,
    y: stationTile.y,
    startedAt: state.gameTime,
    durationSec: spec.durationSec,
    elapsedSec: 0,
    ...(spec.outputResource ? { outputResource: spec.outputResource } : {}),
    ...(spec.outputExtended ? { outputExtended: spec.outputExtended } : {}),
    outputAmount: spec.outputAmount,
  };
  book.items.push(batch);
  return { ok: true, batch };
}

export function stepPassiveBatches(state: GameState, dt: number): PassiveBatchRecord[] {
  const book = state.passiveBatches;
  if (!book || !Array.isArray(book.items) || book.items.length === 0 || !(dt > 0)) return [];
  const completed: PassiveBatchRecord[] = [];
  for (let i = book.items.length - 1; i >= 0; i--) {
    const b = book.items[i];
    const tile = state.tiles[b.y]?.[b.x];
    if (!tile || tile.structure?.type !== b.station || tile.structure.hp <= 0 || tile.fire) {
      continue;
    }
    b.elapsedSec = Number((b.elapsedSec + dt).toFixed(3));
    if (b.elapsedSec >= b.durationSec) {
      if (b.outputResource) {
        state.resources[b.outputResource] = cleanInt(state.resources[b.outputResource], 0) + b.outputAmount;
      }
      if (b.outputExtended) {
        addStock(state, b.outputExtended, b.outputAmount);
      }
      completed.push(b);
      book.items.splice(i, 1);
    }
  }
  if (book.items.length === 0) {
    delete state.passiveBatches;
  }
  return completed;
}
