/**
 * RimWorld Structures, Furniture, Temperature & Recreation Depth System
 * (Wave 35 Track 4 Standalone Core Module).
 *
 * Pure, 100% deterministic (zero non-deterministic RNG), zero-arbitrage, save-compact (< 4 KB)
 * simulation engine covering:
 *  1. Structures: Autodoor (4x powered 50W / 0.45x blackout manual fallback),
 *     Bridge (river crossing), Roof Column (radius-6 roof support & cave-in prevention),
 *     Fence (livestock pen containment).
 *  2. Furniture & Comfort Links: Double Bed (spouse +6 mood), Royal Bed (noble/mayor
 *     prestige + 1.08x rest), Hospital Bed (+12% immunity, +10% surgery, vitals_monitor
 *     link), Dresser & End Table (max 1 each within 3 tiles of a bed for +0.10 comfort).
 *  3. Temperature & Cold-Chain: Vent (equalizes adjacent room temps when open),
 *     Passive Cooler (0W wood-fueled evaporative cooling: 50 wood / 5d, -14°C down to
 *     16°C floor), Freezer cold-chain check (<= -4°C stops spoilage 100%, 0..4°C slows 70%).
 *  4. Recreation: Chess Table (cerebral joy + Intellect XP) & Billiards Table
 *     (dexterity joy + Shooting XP, requires 3x2 clearance).
 */

import {
  normalizeUnlockedTechs,
  type DeepTechId,
  type UnlockedTechInput,
} from './deepTechTree';

// ── CONSTANTS ────────────────────────────────────────────────────────────────

export const STRUCTURES_TEMP_SAVE_VERSION = 1;
export const STRUCTURES_TEMP_SAVE_MAX_BYTES = 4096;
export const MAX_RETAINED_CHRONICLE = 12;

export const AUTODOOR_POWER_W = 50;
export const AUTODOOR_POWERED_OPEN_SPEED = 4.0;
export const AUTODOOR_BLACKOUT_OPEN_SPEED = 0.45;

export const ROOF_COLUMN_SUPPORT_RADIUS = 6;

export const SPOUSE_BED_MOOD_BONUS = 6;
export const ROYAL_BED_REST_MULTIPLIER = 1.08;
export const ROYAL_BED_PRESTIGE_BONUS = 12;
export const ROYAL_BED_NOBLE_MOOD_BONUS = 5;

export const HOSPITAL_BED_IMMUNITY_BONUS = 0.12;
export const HOSPITAL_BED_SURGERY_BONUS = 0.10;
export const VITALS_MONITOR_POWER_W = 80;
export const VITALS_MONITOR_LINK_RADIUS = 2;
export const VITALS_MONITOR_IMMUNITY_BONUS = 0.08;
export const VITALS_MONITOR_SURGERY_BONUS = 0.07;

export const COMFORT_LINK_RADIUS = 3;
export const COMFORT_LINK_BONUS = 0.10;

export const PASSIVE_COOLER_FUEL_WOOD = 50;
export const PASSIVE_COOLER_DURATION_DAYS = 5;
export const PASSIVE_COOLER_WOOD_PER_DAY = PASSIVE_COOLER_FUEL_WOOD / PASSIVE_COOLER_DURATION_DAYS;
export const PASSIVE_COOLER_COOLING_DELTA_C = 14;
export const PASSIVE_COOLER_FLOOR_C = 16;

export const FREEZER_FROZEN_MAX_C = -4;
export const FREEZER_REFRIGERATED_MIN_C = 0;
export const FREEZER_REFRIGERATED_MAX_C = 4;
export const FROZEN_SPOILAGE_SLOWDOWN = 1.0;
export const REFRIGERATED_SPOILAGE_SLOWDOWN = 0.70;

export const SALVAGE_RECOVERY_RATIO = 0.50;

// ── TYPES ────────────────────────────────────────────────────────────────────

export type StructureCategory = 'structure' | 'furniture' | 'temperature' | 'recreation';

export type StructureId =
  | 'autodoor'
  | 'bridge'
  | 'roof_column'
  | 'fence'
  | 'double_bed'
  | 'royal_bed'
  | 'hospital_bed'
  | 'vitals_monitor'
  | 'dresser'
  | 'end_table'
  | 'vent'
  | 'passive_cooler'
  | 'chess_table'
  | 'billiards_table';

export type BuildMaterialType = 'wood' | 'stone' | 'steel' | 'cloth' | 'gold' | 'component';

export type BuildCost = Partial<Record<BuildMaterialType, number>>;

export type ResourceStockpile = Partial<Record<BuildMaterialType, number>>;

export type QualityTier =
  | 'awful'
  | 'poor'
  | 'normal'
  | 'good'
  | 'excellent'
  | 'masterwork'
  | 'legendary';

export type RecreationKind = 'cerebral' | 'dexterity';

export type TrainedSkillId = 'intellect' | 'shooting';

export type TerrainKind = 'soil' | 'stone' | 'river' | 'shallow_water' | 'marsh' | 'deep_water' | 'rock';

export type ColdChainStatus = 'frozen' | 'refrigerated' | 'uncooled';

export type ChronicleCategory = 'structure' | 'furniture' | 'temperature' | 'recreation' | 'safety';

export interface QualitySpec {
  readonly id: QualityTier;
  readonly index: number;
  readonly label: string;
  readonly comfortMultiplier: number;
  readonly joyMultiplier: number;
  readonly sellMultiplier: number;
}

export interface StructureSpec {
  readonly id: StructureId;
  readonly name: string;
  readonly category: StructureCategory;
  readonly width: number;
  readonly height: number;
  readonly powerDrawW: number;
  readonly requiredTech: DeepTechId | null;
  readonly buildCost: Readonly<BuildCost>;
  readonly workTicks: number;
  readonly maxHp: number;
  readonly baseSellValue: number;
  readonly blocksMovement: boolean;
  readonly isBed?: boolean;
  readonly bedCapacity?: number;
  readonly baseComfort?: number;
  readonly restMultiplier?: number;
  readonly beauty?: number;
  readonly recreationKind?: RecreationKind;
  readonly baseJoyPerHour?: number;
  readonly trainedSkill?: TrainedSkillId;
  readonly xpPerHour?: number;
  readonly description: string;
}

export interface TileCoord {
  x: number;
  y: number;
}

export interface MapBounds {
  width: number;
  height: number;
}

export interface RoomTempState {
  id: string;
  name: string;
  areaTiles: number;
  currentTempC: number;
  ambientTempC: number;
  /** Optional powered cooler/heater setpoint (°C) when grid is powered. */
  electricTargetTempC: number | null;
  /** Max °C/hour shift provided by powered HVAC in this room. */
  electricCapacityC: number;
  isRoofed: boolean;
  /** 0 = open air, 1 = fully sealed stone/steel walls. */
  insulation: number;
}

export interface PlacedStructure {
  uid: string;
  id: StructureId;
  x: number;
  y: number;
  roomId: string | null;
  /** For vents: the second adjacent room equalized when isOpen is true. */
  linkedRoomId: string | null;
  quality: QualityTier;
  hp: number;
  /** For vents (open/closed) and autodoors (hold-open flag if needed). */
  isOpen: boolean;
  /** For passive_cooler: remaining wood fuel (0..50). */
  fuelWood: number;
}

export interface StructuresChronicleEntry {
  day: number;
  category: ChronicleCategory;
  text: string;
}

export interface StructuresTempState {
  version: number;
  day: number;
  hour: number;
  nextSeq: number;
  rooms: RoomTempState[];
  placements: PlacedStructure[];
  chronicle: StructuresChronicleEntry[];
}

export interface AutodoorStatus {
  uid: string;
  powered: boolean;
  mode: 'powered' | 'manual_blackout' | 'broken';
  openSpeedMultiplier: number;
  powerDrawW: number;
}

export interface RiverCrossingAssessment {
  crossableDry: boolean;
  totalRiverTiles: number;
  bridgedRiverTiles: number;
  unbridgedTiles: TileCoord[];
  moveSpeedMultiplier: number;
  blocked: boolean;
}

export interface RoofSupportResult {
  tile: TileCoord;
  supported: boolean;
  nearestSupportDistance: number;
  caveInRisk: boolean;
  supportingColumnUid: string | null;
}

export interface RoofCollapseReport {
  totalChecked: number;
  supportedCount: number;
  unsupportedTiles: TileCoord[];
  caveInTriggered: boolean;
  estimatedDamagePerTile: number;
}

export interface LivestockPenReport {
  enclosed: boolean;
  interiorTileCount: number;
  perimeterFenceCount: number;
  breachTiles: TileCoord[];
  recommendedAnimalCapacity: number;
  escapeRisk: boolean;
}

export interface BedEvaluationOptions {
  hasSpouseSharing?: boolean;
  occupantIsNobleOrMayor?: boolean;
  gridPowered?: boolean;
}

export interface BedComfortLinkReport {
  bedUid: string;
  bedId: 'double_bed' | 'royal_bed' | 'hospital_bed';
  quality: QualityTier;
  baseComfort: number;
  dresserBonus: number;
  endTableBonus: number;
  totalComfort: number;
  restMultiplier: number;
  spouseMoodBonus: number;
  noblePrestigeBonus: number;
  nobleMoodBonus: number;
  immunityGainBonus: number;
  surgerySuccessBonus: number;
  linkedDresserUid: string | null;
  linkedEndTableUid: string | null;
  linkedVitalsMonitorUid: string | null;
  vitalsMonitorPowered: boolean;
}

export interface RoomComfortReport {
  roomId: string;
  roomName: string;
  bedCount: number;
  beds: BedComfortLinkReport[];
  averageComfort: number;
  maxComfort: number;
  totalPrestige: number;
  totalBeauty: number;
  recreationTypes: RecreationKind[];
}

export interface ColdChainReport {
  tempC: number;
  status: ColdChainStatus;
  spoilageMultiplier: number;
  spoilageReductionPct: number;
  stopsSpoilageCompletely: boolean;
  label: string;
}

export interface PassiveCoolerTickResult {
  uid: string;
  roomId: string | null;
  active: boolean;
  coolingAppliedC: number;
  fuelBefore: number;
  fuelAfter: number;
  ranOutOfFuel: boolean;
}

export interface TemperatureTickReport {
  hoursElapsed: number;
  gridPowered: boolean;
  totalPowerDrawW: number;
  coolerResults: PassiveCoolerTickResult[];
  ventsEqualized: number;
  roomColdChains: Record<string, ColdChainReport>;
}

export interface ClearanceCheckResult {
  ok: boolean;
  reason: string | null;
  occupiedTiles: TileCoord[];
  blockedBy: TileCoord[];
}

export interface RecreationSessionResult {
  ok: boolean;
  reason: string | null;
  structureUid: string;
  structureId: 'chess_table' | 'billiards_table';
  colonistId: string;
  recreationKind: RecreationKind;
  joyGained: number;
  skillTrained: TrainedSkillId;
  xpGained: number;
  durationHours: number;
}

export interface ZeroArbitrageAudit {
  valid: boolean;
  violations: string[];
  checkedItems: number;
}

export interface StructuresTempDigest {
  headline: string;
  structuresSummary: string;
  comfortSummary: string;
  temperatureSummary: string;
  recreationSummary: string;
  alerts: string[];
  recentChronicle: string[];
}

// ── CATALOGS ─────────────────────────────────────────────────────────────────

export const MATERIAL_UNIT_SILVER: Readonly<Record<BuildMaterialType, number>> = {
  wood: 1.2,
  stone: 1.5,
  steel: 2.2,
  cloth: 1.8,
  gold: 12.0,
  component: 32.0,
};

export const QUALITY_TIERS: readonly QualityTier[] = [
  'awful',
  'poor',
  'normal',
  'good',
  'excellent',
  'masterwork',
  'legendary',
] as const;

export const QUALITY_SPECS: Readonly<Record<QualityTier, QualitySpec>> = {
  awful: {
    id: 'awful',
    index: 0,
    label: 'Awful',
    comfortMultiplier: 0.72,
    joyMultiplier: 0.80,
    sellMultiplier: 0.60,
  },
  poor: {
    id: 'poor',
    index: 1,
    label: 'Poor',
    comfortMultiplier: 0.86,
    joyMultiplier: 0.90,
    sellMultiplier: 0.80,
  },
  normal: {
    id: 'normal',
    index: 2,
    label: 'Normal',
    comfortMultiplier: 1.0,
    joyMultiplier: 1.0,
    sellMultiplier: 1.0,
  },
  good: {
    id: 'good',
    index: 3,
    label: 'Good',
    comfortMultiplier: 1.08,
    joyMultiplier: 1.12,
    sellMultiplier: 1.12,
  },
  excellent: {
    id: 'excellent',
    index: 4,
    label: 'Excellent',
    comfortMultiplier: 1.16,
    joyMultiplier: 1.24,
    sellMultiplier: 1.24,
  },
  masterwork: {
    id: 'masterwork',
    index: 5,
    label: 'Masterwork',
    comfortMultiplier: 1.24,
    joyMultiplier: 1.36,
    sellMultiplier: 1.35,
  },
  legendary: {
    id: 'legendary',
    index: 6,
    label: 'Legendary',
    comfortMultiplier: 1.32,
    joyMultiplier: 1.50,
    sellMultiplier: 1.45,
  },
};

export const STRUCTURE_IDS: readonly StructureId[] = [
  'autodoor',
  'bridge',
  'roof_column',
  'fence',
  'double_bed',
  'royal_bed',
  'hospital_bed',
  'vitals_monitor',
  'dresser',
  'end_table',
  'vent',
  'passive_cooler',
  'chess_table',
  'billiards_table',
] as const;

export const STRUCTURE_CATALOG: Readonly<Record<StructureId, StructureSpec>> = {
  autodoor: {
    id: 'autodoor',
    name: 'Autodoor',
    category: 'structure',
    width: 1,
    height: 1,
    powerDrawW: AUTODOOR_POWER_W,
    requiredTech: 'electricity',
    buildCost: { steel: 40, component: 2 }, // 152 silver -> baseSell 85 (legendary 123.25 < 152)
    workTicks: 240,
    maxHp: 220,
    baseSellValue: 85,
    blocksMovement: false,
    beauty: 1,
    description: 'Powered motorized door: 4x open speed at 50W, 0.45x manual fallback during blackout.',
  },
  bridge: {
    id: 'bridge',
    name: 'Timber Bridge',
    category: 'structure',
    width: 1,
    height: 1,
    powerDrawW: 0,
    requiredTech: null,
    buildCost: { wood: 12 }, // 14.4 silver -> baseSell 8 (legendary 11.6 < 14.4)
    workTicks: 90,
    maxHp: 120,
    baseSellValue: 8,
    blocksMovement: false,
    beauty: 0,
    description: 'Reinforced timber span enabling dry river and shallow-water crossing.',
  },
  roof_column: {
    id: 'roof_column',
    name: 'Roof Column',
    category: 'structure',
    width: 1,
    height: 1,
    powerDrawW: 0,
    requiredTech: null,
    buildCost: { stone: 25 }, // 37.5 silver -> baseSell 20 (legendary 29 < 37.5)
    workTicks: 160,
    maxHp: 300,
    baseSellValue: 20,
    blocksMovement: true,
    beauty: 4,
    description: 'Load-bearing pillar supporting overhead roofs up to radius 6 tiles to prevent cave-ins.',
  },
  fence: {
    id: 'fence',
    name: 'Pen Fence',
    category: 'structure',
    width: 1,
    height: 1,
    powerDrawW: 0,
    requiredTech: null,
    buildCost: { wood: 4 }, // 4.8 silver -> baseSell 2 (legendary 2.9 < 4.8)
    workTicks: 40,
    maxHp: 60,
    baseSellValue: 2,
    blocksMovement: false,
    beauty: 0,
    description: 'Low timber railing that contains roaming livestock inside enclosed pasture pens.',
  },
  double_bed: {
    id: 'double_bed',
    name: 'Double Bed',
    category: 'furniture',
    width: 2,
    height: 2,
    powerDrawW: 0,
    requiredTech: null,
    buildCost: { wood: 85 }, // 102 silver -> baseSell 56 (legendary 81.2 < 102)
    workTicks: 320,
    maxHp: 180,
    baseSellValue: 56,
    blocksMovement: false,
    isBed: true,
    bedCapacity: 2,
    baseComfort: 0.75,
    restMultiplier: 1.0,
    beauty: 4,
    description: 'Spacious shared bed granting +6 spouse mood when shared by partners.',
  },
  royal_bed: {
    id: 'royal_bed',
    name: 'Royal Bed',
    category: 'furniture',
    width: 2,
    height: 2,
    powerDrawW: 0,
    requiredTech: 'grand_architecture',
    buildCost: { wood: 100, cloth: 40, gold: 50 }, // 120 + 72 + 600 = 792 -> baseSell 450 (legendary 652.5 < 792)
    workTicks: 760,
    maxHp: 220,
    baseSellValue: 450,
    blocksMovement: false,
    isBed: true,
    bedCapacity: 2,
    baseComfort: 0.90,
    restMultiplier: ROYAL_BED_REST_MULTIPLIER,
    beauty: 45,
    description: 'Gilded canopy bed granting noble/mayor prestige and 1.08x rest effectiveness.',
  },
  hospital_bed: {
    id: 'hospital_bed',
    name: 'Hospital Bed',
    category: 'furniture',
    width: 1,
    height: 2,
    powerDrawW: 0,
    requiredTech: 'medicine_craft',
    buildCost: { steel: 80, cloth: 20, component: 1 }, // 176 + 36 + 32 = 244 -> baseSell 135 (legendary 195.75 < 244)
    workTicks: 440,
    maxHp: 200,
    baseSellValue: 135,
    blocksMovement: false,
    isBed: true,
    bedCapacity: 1,
    baseComfort: 0.80,
    restMultiplier: 1.0,
    beauty: 2,
    description: 'Medical recovery bed: +12% immunity gain, +10% surgery success, links with Vitals Monitor.',
  },
  vitals_monitor: {
    id: 'vitals_monitor',
    name: 'Vitals Monitor',
    category: 'furniture',
    width: 1,
    height: 1,
    powerDrawW: VITALS_MONITOR_POWER_W,
    requiredTech: 'medicine_craft',
    buildCost: { steel: 50, component: 3 }, // 110 + 96 = 206 -> baseSell 115 (legendary 166.75 < 206)
    workTicks: 360,
    maxHp: 120,
    baseSellValue: 115,
    blocksMovement: true,
    beauty: 1,
    description: 'Powered telemetry unit (80W) linking to Hospital Beds within 2 tiles for extra immunity and surgery bonuses.',
  },
  dresser: {
    id: 'dresser',
    name: 'Dresser',
    category: 'furniture',
    width: 2,
    height: 1,
    powerDrawW: 0,
    requiredTech: null,
    buildCost: { wood: 50 }, // 60 silver -> baseSell 34 (legendary 49.3 < 60)
    workTicks: 180,
    maxHp: 120,
    baseSellValue: 34,
    blocksMovement: true,
    beauty: 5,
    description: 'Bedroom storage chest: max 1 within 3 tiles of a bed grants +0.10 comfort.',
  },
  end_table: {
    id: 'end_table',
    name: 'End Table',
    category: 'furniture',
    width: 1,
    height: 1,
    powerDrawW: 0,
    requiredTech: null,
    buildCost: { wood: 30 }, // 36 silver -> baseSell 20 (legendary 29 < 36)
    workTicks: 110,
    maxHp: 90,
    baseSellValue: 20,
    blocksMovement: true,
    beauty: 3,
    description: 'Bedside nightstand: max 1 within 3 tiles of a bed grants +0.10 comfort.',
  },
  vent: {
    id: 'vent',
    name: 'Thermal Vent',
    category: 'temperature',
    width: 1,
    height: 1,
    powerDrawW: 0,
    requiredTech: null,
    buildCost: { steel: 30 }, // 66 silver -> baseSell 36 (legendary 52.2 < 66)
    workTicks: 120,
    maxHp: 110,
    baseSellValue: 36,
    blocksMovement: true,
    beauty: -1,
    description: 'Wall louver that equalizes temperatures between adjacent rooms when open.',
  },
  passive_cooler: {
    id: 'passive_cooler',
    name: 'Passive Cooler',
    category: 'temperature',
    width: 1,
    height: 1,
    powerDrawW: 0,
    requiredTech: null,
    buildCost: { wood: PASSIVE_COOLER_FUEL_WOOD }, // 60 silver -> baseSell 32 (legendary 46.4 < 60)
    workTicks: 100,
    maxHp: 80,
    baseSellValue: 32,
    blocksMovement: true,
    beauty: 0,
    description: '0W wood-fueled evaporative cooler (50 wood / 5d): lowers room temp by 14°C down to 16°C floor.',
  },
  chess_table: {
    id: 'chess_table',
    name: 'Chess Table',
    category: 'recreation',
    width: 1,
    height: 1,
    powerDrawW: 0,
    requiredTech: null,
    buildCost: { wood: 45, stone: 15 }, // 54 + 22.5 = 76.5 -> baseSell 44 (legendary 63.8 < 76.5)
    workTicks: 220,
    maxHp: 110,
    baseSellValue: 44,
    blocksMovement: true,
    beauty: 6,
    recreationKind: 'cerebral',
    baseJoyPerHour: 0.14,
    trainedSkill: 'intellect',
    xpPerHour: 36,
    description: 'Strategy board providing cerebral recreation joy and Intellect XP.',
  },
  billiards_table: {
    id: 'billiards_table',
    name: 'Billiards Table',
    category: 'recreation',
    width: 3,
    height: 2,
    powerDrawW: 0,
    requiredTech: 'stonecutting',
    buildCost: { wood: 80, cloth: 40 }, // 96 + 72 = 168 -> baseSell 95 (legendary 137.75 < 168)
    workTicks: 380,
    maxHp: 160,
    baseSellValue: 95,
    blocksMovement: true,
    beauty: 10,
    recreationKind: 'dexterity',
    baseJoyPerHour: 0.20,
    trainedSkill: 'shooting',
    xpPerHour: 48,
    description: 'Full-size pool table requiring 3x2 clearance; provides dexterity joy and Shooting XP.',
  },
};

const STRUCTURE_ID_TO_INDEX: Readonly<Record<StructureId, number>> = STRUCTURE_IDS.reduce(
  (acc, id, idx) => {
    acc[id] = idx;
    return acc;
  },
  {} as Record<StructureId, number>
);

const CHRONICLE_CATEGORIES: readonly ChronicleCategory[] = [
  'structure',
  'furniture',
  'temperature',
  'recreation',
  'safety',
] as const;

const CHRONICLE_CAT_TO_INDEX: Readonly<Record<ChronicleCategory, number>> = {
  structure: 0,
  furniture: 1,
  temperature: 2,
  recreation: 3,
  safety: 4,
};

// ── UTILITY HELPERS ──────────────────────────────────────────────────────────

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function euclideanDistance(ax: number, ay: number, bx: number, by: number): number {
  const dx = ax - bx;
  const dy = ay - by;
  return Math.hypot(dx, dy);
}

function getFootprintTiles(x: number, y: number, width: number, height: number): TileCoord[] {
  const tiles: TileCoord[] = [];
  for (let dy = 0; dy < height; dy++) {
    for (let dx = 0; dx < width; dx++) {
      tiles.push({ x: x + dx, y: y + dy });
    }
  }
  return tiles;
}

/** Minimum Euclidean distance between any tile in placement A's footprint and placement B's footprint. */
function footprintDistance(a: PlacedStructure, b: PlacedStructure): number {
  const specA = STRUCTURE_CATALOG[a.id];
  const specB = STRUCTURE_CATALOG[b.id];
  const tilesA = getFootprintTiles(a.x, a.y, specA.width, specA.height);
  const tilesB = getFootprintTiles(b.x, b.y, specB.width, specB.height);
  let best = Number.POSITIVE_INFINITY;
  for (const ta of tilesA) {
    for (const tb of tilesB) {
      const d = euclideanDistance(ta.x, ta.y, tb.x, tb.y);
      if (d < best) best = d;
    }
  }
  return best;
}

function pushChronicle(
  chronicle: StructuresChronicleEntry[],
  day: number,
  category: ChronicleCategory,
  text: string
): StructuresChronicleEntry[] {
  const next = [...chronicle, { day: Math.max(1, Math.floor(day)), category, text }];
  if (next.length > MAX_RETAINED_CHRONICLE) {
    return next.slice(next.length - MAX_RETAINED_CHRONICLE);
  }
  return next;
}

// ── ECONOMICS & ZERO-ARBITRAGE ───────────────────────────────────────────────

export function getBuildCostSilver(id: StructureId): number {
  const cost = STRUCTURE_CATALOG[id].buildCost;
  let total = 0;
  for (const [mat, qty] of Object.entries(cost) as [BuildMaterialType, number | undefined][]) {
    if (typeof qty === 'number' && qty > 0) {
      total += qty * MATERIAL_UNIT_SILVER[mat];
    }
  }
  return round2(total);
}

export function getStructureSellValue(id: StructureId, quality: QualityTier = 'normal'): number {
  const spec = STRUCTURE_CATALOG[id];
  const qSpec = QUALITY_SPECS[quality];
  return round2(spec.baseSellValue * qSpec.sellMultiplier);
}

export function getDeconstructSalvage(id: StructureId): BuildCost {
  const cost = STRUCTURE_CATALOG[id].buildCost;
  const salvage: BuildCost = {};
  for (const [mat, qty] of Object.entries(cost) as [BuildMaterialType, number | undefined][]) {
    if (typeof qty === 'number' && qty > 0) {
      const recovered = Math.floor(qty * SALVAGE_RECOVERY_RATIO);
      if (recovered > 0) {
        salvage[mat] = recovered;
      }
    }
  }
  return salvage;
}

export function getDeconstructSalvageSilver(id: StructureId): number {
  const salvage = getDeconstructSalvage(id);
  let total = 0;
  for (const [mat, qty] of Object.entries(salvage) as [BuildMaterialType, number | undefined][]) {
    if (typeof qty === 'number' && qty > 0) {
      total += qty * MATERIAL_UNIT_SILVER[mat];
    }
  }
  return round2(total);
}

export function verifyZeroArbitrageCatalog(): ZeroArbitrageAudit {
  const violations: string[] = [];
  for (const id of STRUCTURE_IDS) {
    const buildSilver = getBuildCostSilver(id);
    if (buildSilver <= 0) {
      violations.push(`${id}: non-positive build cost (${buildSilver})`);
    }
    const salvageSilver = getDeconstructSalvageSilver(id);
    if (salvageSilver >= buildSilver) {
      violations.push(`${id}: salvage silver ${salvageSilver} >= build silver ${buildSilver}`);
    }
    for (const q of QUALITY_TIERS) {
      const sellSilver = getStructureSellValue(id, q);
      if (sellSilver >= buildSilver) {
        violations.push(`${id} (${q}): sell silver ${sellSilver} >= build silver ${buildSilver}`);
      }
    }
  }
  return {
    valid: violations.length === 0,
    violations,
    checkedItems: STRUCTURE_IDS.length,
  };
}

// ── STATE INITIALIZATION & CONSTRUCTION ──────────────────────────────────────

export function createInitialStructuresTempState(day = 1, hour = 8): StructuresTempState {
  return {
    version: STRUCTURES_TEMP_SAVE_VERSION,
    day: Math.max(1, Math.floor(day)),
    hour: clamp(Math.floor(hour), 0, 23),
    nextSeq: 1,
    rooms: [],
    placements: [],
    chronicle: [],
  };
}

export function registerRoom(
  state: StructuresTempState,
  room: Omit<RoomTempState, 'electricTargetTempC' | 'electricCapacityC'> & {
    electricTargetTempC?: number | null;
    electricCapacityC?: number;
  }
): StructuresTempState {
  const normalized: RoomTempState = {
    id: room.id,
    name: room.name,
    areaTiles: Math.max(1, Math.floor(room.areaTiles)),
    currentTempC: round2(room.currentTempC),
    ambientTempC: round2(room.ambientTempC),
    electricTargetTempC:
      typeof room.electricTargetTempC === 'number' ? round2(room.electricTargetTempC) : null,
    electricCapacityC:
      typeof room.electricCapacityC === 'number' ? Math.max(0, round2(room.electricCapacityC)) : 0,
    isRoofed: Boolean(room.isRoofed),
    insulation: clamp(room.insulation, 0, 1),
  };

  const existsIdx = state.rooms.findIndex((r) => r.id === normalized.id);
  const rooms =
    existsIdx >= 0
      ? state.rooms.map((r, i) => (i === existsIdx ? normalized : r))
      : [...state.rooms, normalized];

  return {
    ...state,
    rooms,
  };
}

export function checkPlacementClearance(
  id: StructureId,
  x: number,
  y: number,
  state: StructuresTempState,
  mapBounds?: MapBounds,
  blockedTiles?: readonly TileCoord[]
): ClearanceCheckResult {
  const spec = STRUCTURE_CATALOG[id];
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const occupiedTiles = getFootprintTiles(ix, iy, spec.width, spec.height);
  const blockedBy: TileCoord[] = [];

  if (mapBounds) {
    for (const t of occupiedTiles) {
      if (t.x < 0 || t.y < 0 || t.x >= mapBounds.width || t.y >= mapBounds.height) {
        blockedBy.push(t);
      }
    }
    if (blockedBy.length > 0) {
      return {
        ok: false,
        reason: `${spec.name} requires ${spec.width}x${spec.height} clearance within map bounds.`,
        occupiedTiles,
        blockedBy,
      };
    }
  }

  const blockedSet = new Set<string>();
  if (blockedTiles) {
    for (const bt of blockedTiles) {
      blockedSet.add(`${Math.floor(bt.x)},${Math.floor(bt.y)}`);
    }
  }

  for (const existing of state.placements) {
    // Bridges can sit beneath other structures on river tiles; everything else occupies its footprint.
    if (existing.id === 'bridge' && id !== 'bridge') continue;
    const exSpec = STRUCTURE_CATALOG[existing.id];
    for (const et of getFootprintTiles(existing.x, existing.y, exSpec.width, exSpec.height)) {
      blockedSet.add(`${et.x},${et.y}`);
    }
  }

  for (const t of occupiedTiles) {
    if (blockedSet.has(`${t.x},${t.y}`)) {
      blockedBy.push(t);
    }
  }

  if (blockedBy.length > 0) {
    return {
      ok: false,
      reason: `${spec.name} requires unobstructed ${spec.width}x${spec.height} clearance (${blockedBy.length} blocked tile(s)).`,
      occupiedTiles,
      blockedBy,
    };
  }

  return {
    ok: true,
    reason: null,
    occupiedTiles,
    blockedBy: [],
  };
}

export function canBuildStructure(
  id: StructureId,
  resources: ResourceStockpile,
  unlockedTechs?: UnlockedTechInput
): { ok: boolean; reason: string | null } {
  const spec = STRUCTURE_CATALOG[id];
  if (spec.requiredTech) {
    const unlocked = normalizeUnlockedTechs(unlockedTechs ?? []);
    if (!unlocked.has(spec.requiredTech)) {
      return {
        ok: false,
        reason: `Requires technology '${spec.requiredTech}' to construct ${spec.name}.`,
      };
    }
  }

  for (const [mat, needed] of Object.entries(spec.buildCost) as [BuildMaterialType, number | undefined][]) {
    if (typeof needed === 'number' && needed > 0) {
      const have = resources[mat] ?? 0;
      if (have < needed) {
        return {
          ok: false,
          reason: `Insufficient ${mat} for ${spec.name} (need ${needed}, have ${have}).`,
        };
      }
    }
  }

  return { ok: true, reason: null };
}

export function buildStructure(
  state: StructuresTempState,
  resources: ResourceStockpile,
  params: {
    id: StructureId;
    x: number;
    y: number;
    roomId?: string | null;
    linkedRoomId?: string | null;
    quality?: QualityTier;
    isOpen?: boolean;
    unlockedTechs?: UnlockedTechInput;
    mapBounds?: MapBounds;
    blockedTiles?: readonly TileCoord[];
    terrain?: TerrainKind;
  }
): {
  ok: boolean;
  reason: string | null;
  state: StructuresTempState;
  resources: ResourceStockpile;
  placed: PlacedStructure | null;
} {
  const spec = STRUCTURE_CATALOG[params.id];

  if (params.id === 'bridge' && params.terrain && !canPlaceBridgeOnTerrain(params.terrain)) {
    return {
      ok: false,
      reason: `Cannot build Timber Bridge on '${params.terrain}' terrain.`,
      state,
      resources,
      placed: null,
    };
  }

  const afford = canBuildStructure(params.id, resources, params.unlockedTechs);
  if (!afford.ok) {
    return { ok: false, reason: afford.reason, state, resources, placed: null };
  }

  const clearance = checkPlacementClearance(
    params.id,
    params.x,
    params.y,
    state,
    params.mapBounds,
    params.blockedTiles
  );
  if (!clearance.ok) {
    return { ok: false, reason: clearance.reason, state, resources, placed: null };
  }

  const nextResources: ResourceStockpile = { ...resources };
  for (const [mat, needed] of Object.entries(spec.buildCost) as [BuildMaterialType, number | undefined][]) {
    if (typeof needed === 'number' && needed > 0) {
      nextResources[mat] = (nextResources[mat] ?? 0) - needed;
    }
  }

  const uid = `st_${state.nextSeq}`;
  const placed: PlacedStructure = {
    uid,
    id: params.id,
    x: Math.floor(params.x),
    y: Math.floor(params.y),
    roomId: params.roomId ?? null,
    linkedRoomId: params.linkedRoomId ?? null,
    quality: params.quality ?? 'normal',
    hp: spec.maxHp,
    isOpen: params.isOpen ?? (params.id === 'vent'),
    fuelWood: params.id === 'passive_cooler' ? PASSIVE_COOLER_FUEL_WOOD : 0,
  };

  const roomLabel = params.roomId
    ? state.rooms.find((r) => r.id === params.roomId)?.name ?? params.roomId
    : `(${placed.x},${placed.y})`;

  const nextChronicle = pushChronicle(
    state.chronicle,
    state.day,
    spec.category,
    `Constructed ${QUALITY_SPECS[placed.quality].label} ${spec.name} at ${roomLabel}.`
  );

  return {
    ok: true,
    reason: null,
    state: {
      ...state,
      nextSeq: state.nextSeq + 1,
      placements: [...state.placements, placed],
      chronicle: nextChronicle,
    },
    resources: nextResources,
    placed,
  };
}

export function deconstructStructure(
  state: StructuresTempState,
  resources: ResourceStockpile,
  uid: string
): {
  ok: boolean;
  state: StructuresTempState;
  resources: ResourceStockpile;
  salvage: BuildCost;
} {
  const target = state.placements.find((p) => p.uid === uid);
  if (!target) {
    return { ok: false, state, resources, salvage: {} };
  }

  const salvage = getDeconstructSalvage(target.id);
  const nextResources: ResourceStockpile = { ...resources };
  for (const [mat, qty] of Object.entries(salvage) as [BuildMaterialType, number | undefined][]) {
    if (typeof qty === 'number' && qty > 0) {
      nextResources[mat] = (nextResources[mat] ?? 0) + qty;
    }
  }

  const spec = STRUCTURE_CATALOG[target.id];
  return {
    ok: true,
    state: {
      ...state,
      placements: state.placements.filter((p) => p.uid !== uid),
      chronicle: pushChronicle(
        state.chronicle,
        state.day,
        'structure',
        `Deconstructed ${spec.name} (${uid}) for salvage.`
      ),
    },
    resources: nextResources,
    salvage,
  };
}

// ── 1. STRUCTURES: AUTODOOR, BRIDGE, ROOF COLUMN, FENCE ──────────────────────

export function evaluateAutodoor(
  placement: PlacedStructure,
  gridPowered: boolean
): AutodoorStatus {
  if (placement.id !== 'autodoor' || placement.hp <= 0) {
    return {
      uid: placement.uid,
      powered: false,
      mode: 'broken',
      openSpeedMultiplier: 0,
      powerDrawW: 0,
    };
  }
  if (gridPowered) {
    return {
      uid: placement.uid,
      powered: true,
      mode: 'powered',
      openSpeedMultiplier: AUTODOOR_POWERED_OPEN_SPEED,
      powerDrawW: AUTODOOR_POWER_W,
    };
  }
  return {
    uid: placement.uid,
    powered: false,
    mode: 'manual_blackout',
    openSpeedMultiplier: AUTODOOR_BLACKOUT_OPEN_SPEED,
    powerDrawW: 0,
  };
}

export function canPlaceBridgeOnTerrain(terrain: TerrainKind): boolean {
  return terrain === 'river' || terrain === 'shallow_water' || terrain === 'marsh';
}

export function evaluateRiverCrossing(
  riverPathTiles: readonly TileCoord[],
  state: StructuresTempState
): RiverCrossingAssessment {
  const bridgeSet = new Set<string>();
  for (const p of state.placements) {
    if (p.id === 'bridge' && p.hp > 0) {
      bridgeSet.add(`${p.x},${p.y}`);
    }
  }

  const unbridgedTiles: TileCoord[] = [];
  let bridgedRiverTiles = 0;
  for (const t of riverPathTiles) {
    const key = `${Math.floor(t.x)},${Math.floor(t.y)}`;
    if (bridgeSet.has(key)) {
      bridgedRiverTiles += 1;
    } else {
      unbridgedTiles.push({ x: Math.floor(t.x), y: Math.floor(t.y) });
    }
  }

  const totalRiverTiles = riverPathTiles.length;
  const crossableDry = totalRiverTiles > 0 && unbridgedTiles.length === 0;
  const moveSpeedMultiplier =
    totalRiverTiles === 0
      ? 1.0
      : crossableDry
        ? 1.0
        : round2(0.42 + 0.58 * (bridgedRiverTiles / totalRiverTiles));

  return {
    crossableDry,
    totalRiverTiles,
    bridgedRiverTiles,
    unbridgedTiles,
    moveSpeedMultiplier,
    blocked: totalRiverTiles > 0 && bridgedRiverTiles === 0,
  };
}

export function evaluateRoofSupport(
  tile: TileCoord,
  state: StructuresTempState,
  wallTiles: readonly TileCoord[] = []
): RoofSupportResult {
  const tx = Math.floor(tile.x);
  const ty = Math.floor(tile.y);
  let nearest = Number.POSITIVE_INFINITY;
  let supportingColumnUid: string | null = null;

  for (const p of state.placements) {
    if (p.id === 'roof_column' && p.hp > 0) {
      const d = euclideanDistance(tx, ty, p.x, p.y);
      if (d < nearest) {
        nearest = d;
        supportingColumnUid = p.uid;
      }
    }
  }

  for (const w of wallTiles) {
    const d = euclideanDistance(tx, ty, Math.floor(w.x), Math.floor(w.y));
    if (d < nearest) {
      nearest = d;
      supportingColumnUid = null;
    }
  }

  const supported = nearest <= ROOF_COLUMN_SUPPORT_RADIUS;
  return {
    tile: { x: tx, y: ty },
    supported,
    nearestSupportDistance: Number.isFinite(nearest) ? round2(nearest) : Number.POSITIVE_INFINITY,
    caveInRisk: !supported,
    supportingColumnUid: supported ? supportingColumnUid : null,
  };
}

export function checkRoofCollapse(
  roofedTiles: readonly TileCoord[],
  state: StructuresTempState,
  wallTiles: readonly TileCoord[] = []
): RoofCollapseReport {
  const unsupportedTiles: TileCoord[] = [];
  let supportedCount = 0;

  for (const tile of roofedTiles) {
    const res = evaluateRoofSupport(tile, state, wallTiles);
    if (res.supported) {
      supportedCount += 1;
    } else {
      unsupportedTiles.push(res.tile);
    }
  }

  return {
    totalChecked: roofedTiles.length,
    supportedCount,
    unsupportedTiles,
    caveInTriggered: unsupportedTiles.length > 0,
    estimatedDamagePerTile: unsupportedTiles.length > 0 ? 45 : 0,
  };
}

/**
 * Evaluates whether an interior livestock pasture region is fully contained by
 * intact fences, walls, or doors on every orthogonal perimeter neighbor.
 */
export function evaluateLivestockPen(
  interiorTiles: readonly TileCoord[],
  state: StructuresTempState,
  solidBarrierTiles: readonly TileCoord[] = []
): LivestockPenReport {
  const interiorSet = new Set<string>();
  for (const t of interiorTiles) {
    interiorSet.add(`${Math.floor(t.x)},${Math.floor(t.y)}`);
  }

  const barrierSet = new Set<string>();
  const fenceSet = new Set<string>();
  for (const b of solidBarrierTiles) {
    barrierSet.add(`${Math.floor(b.x)},${Math.floor(b.y)}`);
  }
  for (const p of state.placements) {
    if (p.hp <= 0) continue;
    if (p.id === 'fence') {
      const k = `${p.x},${p.y}`;
      barrierSet.add(k);
      fenceSet.add(k);
    } else if (p.id === 'autodoor' || p.id === 'roof_column') {
      barrierSet.add(`${p.x},${p.y}`);
    }
  }

  const breachSet = new Set<string>();
  const breachTiles: TileCoord[] = [];
  const usedFences = new Set<string>();
  const dirs: readonly [number, number][] = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];

  for (const t of interiorTiles) {
    const ix = Math.floor(t.x);
    const iy = Math.floor(t.y);
    for (const [dx, dy] of dirs) {
      const nx = ix + dx;
      const ny = iy + dy;
      const nk = `${nx},${ny}`;
      if (interiorSet.has(nk)) continue;
      if (barrierSet.has(nk)) {
        if (fenceSet.has(nk)) usedFences.add(nk);
      } else if (!breachSet.has(nk)) {
        breachSet.add(nk);
        breachTiles.push({ x: nx, y: ny });
      }
    }
  }

  const enclosed = interiorTiles.length > 0 && breachTiles.length === 0;
  return {
    enclosed,
    interiorTileCount: interiorTiles.length,
    perimeterFenceCount: usedFences.size,
    breachTiles,
    recommendedAnimalCapacity: enclosed ? Math.max(1, Math.floor(interiorTiles.length / 4)) : 0,
    escapeRisk: !enclosed,
  };
}

// ── 2. FURNITURE & COMFORT LINKS ─────────────────────────────────────────────

export function evaluateBedComfortAndLinks(
  bedUid: string,
  state: StructuresTempState,
  options: BedEvaluationOptions = {}
): BedComfortLinkReport | null {
  const bed = state.placements.find((p) => p.uid === bedUid && p.hp > 0);
  if (!bed) return null;
  if (bed.id !== 'double_bed' && bed.id !== 'royal_bed' && bed.id !== 'hospital_bed') {
    return null;
  }

  const spec = STRUCTURE_CATALOG[bed.id];
  const qSpec = QUALITY_SPECS[bed.quality];
  const gridPowered = options.gridPowered ?? true;

  // Find nearest dresser within COMFORT_LINK_RADIUS (max 1)
  let linkedDresserUid: string | null = null;
  let bestDresserDist = Number.POSITIVE_INFINITY;
  // Find nearest end_table within COMFORT_LINK_RADIUS (max 1)
  let linkedEndTableUid: string | null = null;
  let bestEndTableDist = Number.POSITIVE_INFINITY;
  // Find nearest vitals_monitor within VITALS_MONITOR_LINK_RADIUS (max 1, hospital_bed only)
  let linkedVitalsMonitorUid: string | null = null;
  let bestMonitorDist = Number.POSITIVE_INFINITY;

  for (const p of state.placements) {
    if (p.uid === bed.uid || p.hp <= 0) continue;
    // Facilities must be in the same room (or both unroomed)
    if (bed.roomId !== null && p.roomId !== null && p.roomId !== bed.roomId) continue;

    if (p.id === 'dresser') {
      const d = footprintDistance(bed, p);
      if (d <= COMFORT_LINK_RADIUS && d < bestDresserDist) {
        bestDresserDist = d;
        linkedDresserUid = p.uid;
      }
    } else if (p.id === 'end_table') {
      const d = footprintDistance(bed, p);
      if (d <= COMFORT_LINK_RADIUS && d < bestEndTableDist) {
        bestEndTableDist = d;
        linkedEndTableUid = p.uid;
      }
    } else if (p.id === 'vitals_monitor' && bed.id === 'hospital_bed') {
      const d = footprintDistance(bed, p);
      if (d <= VITALS_MONITOR_LINK_RADIUS && d < bestMonitorDist) {
        bestMonitorDist = d;
        linkedVitalsMonitorUid = p.uid;
      }
    }
  }

  const baseComfort = round2((spec.baseComfort ?? 0.75) * qSpec.comfortMultiplier);
  const dresserBonus = linkedDresserUid ? COMFORT_LINK_BONUS : 0;
  const endTableBonus = linkedEndTableUid ? COMFORT_LINK_BONUS : 0;
  const totalComfort = round2(clamp(baseComfort + dresserBonus + endTableBonus, 0, 1.0));

  const restMultiplier = spec.restMultiplier ?? 1.0;

  const isDoubleCapable = bed.id === 'double_bed' || bed.id === 'royal_bed';
  const spouseMoodBonus = isDoubleCapable && options.hasSpouseSharing ? SPOUSE_BED_MOOD_BONUS : 0;

  const noblePrestigeBonus = bed.id === 'royal_bed' ? ROYAL_BED_PRESTIGE_BONUS : 0;
  const nobleMoodBonus =
    bed.id === 'royal_bed' && options.occupantIsNobleOrMayor ? ROYAL_BED_NOBLE_MOOD_BONUS : 0;

  const vitalsMonitorPowered = Boolean(linkedVitalsMonitorUid && gridPowered);
  let immunityGainBonus = 0;
  let surgerySuccessBonus = 0;
  if (bed.id === 'hospital_bed') {
    immunityGainBonus = HOSPITAL_BED_IMMUNITY_BONUS + (vitalsMonitorPowered ? VITALS_MONITOR_IMMUNITY_BONUS : 0);
    surgerySuccessBonus = HOSPITAL_BED_SURGERY_BONUS + (vitalsMonitorPowered ? VITALS_MONITOR_SURGERY_BONUS : 0);
  }

  return {
    bedUid: bed.uid,
    bedId: bed.id,
    quality: bed.quality,
    baseComfort,
    dresserBonus,
    endTableBonus,
    totalComfort,
    restMultiplier,
    spouseMoodBonus,
    noblePrestigeBonus,
    nobleMoodBonus,
    immunityGainBonus: round2(immunityGainBonus),
    surgerySuccessBonus: round2(surgerySuccessBonus),
    linkedDresserUid,
    linkedEndTableUid,
    linkedVitalsMonitorUid,
    vitalsMonitorPowered,
  };
}

export function evaluateRoomComfort(
  roomId: string,
  state: StructuresTempState,
  options: BedEvaluationOptions = {}
): RoomComfortReport {
  const room = state.rooms.find((r) => r.id === roomId);
  const roomPlacements = state.placements.filter((p) => p.roomId === roomId && p.hp > 0);
  const beds: BedComfortLinkReport[] = [];
  let totalPrestige = 0;
  let totalBeauty = 0;
  const recSet = new Set<RecreationKind>();

  for (const p of roomPlacements) {
    const spec = STRUCTURE_CATALOG[p.id];
    totalBeauty += spec.beauty ?? 0;
    if (spec.recreationKind) {
      recSet.add(spec.recreationKind);
    }
    if (spec.isBed) {
      const report = evaluateBedComfortAndLinks(p.uid, state, options);
      if (report) {
        beds.push(report);
        totalPrestige += report.noblePrestigeBonus;
      }
    }
  }

  const averageComfort =
    beds.length > 0
      ? round2(beds.reduce((sum, b) => sum + b.totalComfort, 0) / beds.length)
      : 0;
  const maxComfort = beds.length > 0 ? Math.max(...beds.map((b) => b.totalComfort)) : 0;

  return {
    roomId,
    roomName: room?.name ?? roomId,
    bedCount: beds.length,
    beds,
    averageComfort,
    maxComfort,
    totalPrestige,
    totalBeauty,
    recreationTypes: Array.from(recSet),
  };
}

// ── 3. TEMPERATURE & COLD-CHAIN ──────────────────────────────────────────────

export function evaluateFreezerColdChain(tempC: number): ColdChainReport {
  const t = round2(tempC);
  if (t <= FREEZER_FROZEN_MAX_C) {
    return {
      tempC: t,
      status: 'frozen',
      spoilageMultiplier: 0,
      spoilageReductionPct: 100,
      stopsSpoilageCompletely: true,
      label: `Frozen (${t}°C): spoilage stopped 100%`,
    };
  }
  if (t <= FREEZER_REFRIGERATED_MAX_C) {
    return {
      tempC: t,
      status: 'refrigerated',
      spoilageMultiplier: round2(1 - REFRIGERATED_SPOILAGE_SLOWDOWN),
      spoilageReductionPct: Math.round(REFRIGERATED_SPOILAGE_SLOWDOWN * 100),
      stopsSpoilageCompletely: false,
      label: `Refrigerated (${t}°C): spoilage slowed 70%`,
    };
  }
  return {
    tempC: t,
    status: 'uncooled',
    spoilageMultiplier: 1.0,
    spoilageReductionPct: 0,
    stopsSpoilageCompletely: false,
    label: `Uncooled (${t}°C): normal spoilage`,
  };
}

export function applyColdChainSpoilage(baseSpoilageRate: number, tempC: number): number {
  const report = evaluateFreezerColdChain(tempC);
  return round2(Math.max(0, baseSpoilageRate) * report.spoilageMultiplier);
}

export function setVentOpen(
  state: StructuresTempState,
  ventUid: string,
  isOpen: boolean
): StructuresTempState {
  return {
    ...state,
    placements: state.placements.map((p) =>
      p.uid === ventUid && p.id === 'vent' ? { ...p, isOpen } : p
    ),
  };
}

export function refuelPassiveCooler(
  state: StructuresTempState,
  coolerUid: string,
  resources: ResourceStockpile
): {
  ok: boolean;
  woodUsed: number;
  state: StructuresTempState;
  resources: ResourceStockpile;
} {
  const target = state.placements.find((p) => p.uid === coolerUid && p.id === 'passive_cooler' && p.hp > 0);
  if (!target) {
    return { ok: false, woodUsed: 0, state, resources };
  }
  const missing = Math.max(0, round2(PASSIVE_COOLER_FUEL_WOOD - target.fuelWood));
  const neededWood = Math.ceil(missing);
  const availableWood = Math.floor(resources.wood ?? 0);
  if (neededWood <= 0 || availableWood <= 0) {
    return { ok: false, woodUsed: 0, state, resources };
  }

  const woodUsed = Math.min(neededWood, availableWood);
  const nextFuel = Math.min(PASSIVE_COOLER_FUEL_WOOD, round2(target.fuelWood + woodUsed));
  const nextResources: ResourceStockpile = {
    ...resources,
    wood: availableWood - woodUsed,
  };

  return {
    ok: true,
    woodUsed,
    state: {
      ...state,
      placements: state.placements.map((p) =>
        p.uid === coolerUid ? { ...p, fuelWood: nextFuel } : p
      ),
      chronicle: pushChronicle(
        state.chronicle,
        state.day,
        'temperature',
        `Refueled Passive Cooler (${coolerUid}) with ${woodUsed} wood.`
      ),
    },
    resources: nextResources,
  };
}

export function getTotalPowerDrawW(state: StructuresTempState, gridPowered: boolean): number {
  if (!gridPowered) return 0;
  let watts = 0;
  for (const p of state.placements) {
    if (p.hp <= 0) continue;
    watts += STRUCTURE_CATALOG[p.id].powerDrawW;
  }
  return watts;
}

/**
 * Advances room temperatures, wood-fueled passive coolers, electric HVAC, and open vents
 * deterministically by `hours` (default 1 hour).
 */
export function tickTemperatureSystem(
  state: StructuresTempState,
  params: {
    hours?: number;
    gridPowered?: boolean;
    ambientTempC?: number;
  } = {}
): { state: StructuresTempState; report: TemperatureTickReport } {
  const hours = Math.max(1, Math.floor(params.hours ?? 1));
  const gridPowered = params.gridPowered ?? true;
  const fuelBurnPerHour = PASSIVE_COOLER_WOOD_PER_DAY / 24;

  // Clone mutable working copies
  const rooms: RoomTempState[] = state.rooms.map((r) => ({
    ...r,
    ambientTempC:
      typeof params.ambientTempC === 'number' ? round2(params.ambientTempC) : r.ambientTempC,
  }));
  const roomById = new Map<string, RoomTempState>();
  for (const r of rooms) roomById.set(r.id, r);

  const placements: PlacedStructure[] = state.placements.map((p) => ({ ...p }));
  let chronicle = state.chronicle;
  let day = state.day;
  let hour = state.hour;

  const coolerTracking = new Map<string, PassiveCoolerTickResult>();
  for (const p of placements) {
    if (p.id === 'passive_cooler' && p.hp > 0) {
      coolerTracking.set(p.uid, {
        uid: p.uid,
        roomId: p.roomId,
        active: false,
        coolingAppliedC: 0,
        fuelBefore: p.fuelWood,
        fuelAfter: p.fuelWood,
        ranOutOfFuel: false,
      });
    }
  }

  let ventsEqualized = 0;

  for (let step = 0; step < hours; step++) {
    hour += 1;
    if (hour >= 24) {
      hour = 0;
      day += 1;
    }

    // 1) Ambient drift based on roof & insulation
    for (const r of rooms) {
      const driftRate = r.isRoofed ? 0.08 + (1 - r.insulation) * 0.25 : 0.85;
      r.currentTempC = round2(r.currentTempC + (r.ambientTempC - r.currentTempC) * driftRate);
    }

    // 2) Electric HVAC (if grid powered)
    if (gridPowered) {
      for (const r of rooms) {
        if (r.electricTargetTempC !== null && r.electricCapacityC > 0) {
          const diff = r.electricTargetTempC - r.currentTempC;
          const delta = clamp(diff, -r.electricCapacityC, r.electricCapacityC);
          r.currentTempC = round2(r.currentTempC + delta);
        }
      }
    }

    // 3) Passive coolers (0W, 50 wood / 5d, lowers room by up to 14°C down to 16°C floor)
    const passiveCoolerActiveRooms = new Set<string>();
    for (const p of placements) {
      if (p.id !== 'passive_cooler' || p.hp <= 0) continue;
      const track = coolerTracking.get(p.uid)!;
      if (p.fuelWood <= 0) {
        track.fuelAfter = 0;
        continue;
      }

      const prevFuel = p.fuelWood;
      p.fuelWood = Math.max(0, round2(p.fuelWood - fuelBurnPerHour));
      track.fuelAfter = p.fuelWood;
      track.active = true;

      if (prevFuel > 0 && p.fuelWood <= 0) {
        track.ranOutOfFuel = true;
        const rName = p.roomId ? roomById.get(p.roomId)?.name ?? p.roomId : p.uid;
        chronicle = pushChronicle(
          chronicle,
          day,
          'temperature',
          `Passive Cooler in ${rName} exhausted its wood fuel.`
        );
      }

      if (p.roomId) {
        const room = roomById.get(p.roomId);
        if (room && room.isRoofed && !passiveCoolerActiveRooms.has(room.id)) {
          passiveCoolerActiveRooms.add(room.id);
          // Target is ambient - 14°C, clamped at 16°C floor (never cools below 16°C, never heats)
          const targetWithCooler = Math.max(
            PASSIVE_COOLER_FLOOR_C,
            round2(room.ambientTempC - PASSIVE_COOLER_COOLING_DELTA_C)
          );
          if (room.currentTempC > targetWithCooler) {
            const drop = Math.min(room.currentTempC - targetWithCooler, 4.0);
            room.currentTempC = round2(room.currentTempC - drop);
            track.coolingAppliedC = round2(track.coolingAppliedC + drop);
          }
        }
      }
    }

    // 4) Open vents equalize adjacent room temperatures toward area-weighted average
    for (const p of placements) {
      if (p.id !== 'vent' || p.hp <= 0 || !p.isOpen) continue;
      if (!p.roomId || !p.linkedRoomId || p.roomId === p.linkedRoomId) continue;
      const roomA = roomById.get(p.roomId);
      const roomB = roomById.get(p.linkedRoomId);
      if (!roomA || !roomB) continue;

      const totalArea = roomA.areaTiles + roomB.areaTiles;
      const weightedMean =
        (roomA.currentTempC * roomA.areaTiles + roomB.currentTempC * roomB.areaTiles) / totalArea;
      const exchangeFactor = 0.80;
      roomA.currentTempC = round2(roomA.currentTempC + (weightedMean - roomA.currentTempC) * exchangeFactor);
      roomB.currentTempC = round2(roomB.currentTempC + (weightedMean - roomB.currentTempC) * exchangeFactor);
      ventsEqualized += 1;
    }
  }

  const roomColdChains: Record<string, ColdChainReport> = {};
  for (const r of rooms) {
    roomColdChains[r.id] = evaluateFreezerColdChain(r.currentTempC);
  }

  const nextState: StructuresTempState = {
    ...state,
    day,
    hour,
    rooms,
    placements,
    chronicle,
  };

  return {
    state: nextState,
    report: {
      hoursElapsed: hours,
      gridPowered,
      totalPowerDrawW: getTotalPowerDrawW(nextState, gridPowered),
      coolerResults: Array.from(coolerTracking.values()),
      ventsEqualized,
      roomColdChains,
    },
  };
}

// ── 4. RECREATION: CHESS TABLE & BILLIARDS TABLE ─────────────────────────────

export function runRecreationSession(
  state: StructuresTempState,
  params: {
    structureUid: string;
    colonistId: string;
    durationHours: number;
    recordChronicle?: boolean;
  }
): { state: StructuresTempState; result: RecreationSessionResult } {
  const durationHours = clamp(round2(params.durationHours), 0.25, 8);
  const placed = state.placements.find((p) => p.uid === params.structureUid && p.hp > 0);
  if (!placed || (placed.id !== 'chess_table' && placed.id !== 'billiards_table')) {
    return {
      state,
      result: {
        ok: false,
        reason: `No intact recreation table found for uid '${params.structureUid}'.`,
        structureUid: params.structureUid,
        structureId: 'chess_table',
        colonistId: params.colonistId,
        recreationKind: 'cerebral',
        joyGained: 0,
        skillTrained: 'intellect',
        xpGained: 0,
        durationHours,
      },
    };
  }

  const spec = STRUCTURE_CATALOG[placed.id];
  const qSpec = QUALITY_SPECS[placed.quality];
  const recreationKind = spec.recreationKind!;
  const skillTrained = spec.trainedSkill!;
  const joyGained = round2((spec.baseJoyPerHour ?? 0.14) * qSpec.joyMultiplier * durationHours);
  const xpGained = Math.round((spec.xpPerHour ?? 36) * durationHours);

  const nextChronicle = params.recordChronicle
    ? pushChronicle(
        state.chronicle,
        state.day,
        'recreation',
        `${params.colonistId} played at ${spec.name} (+${Math.round(joyGained * 100)}% joy, +${xpGained} ${skillTrained} XP).`
      )
    : state.chronicle;

  return {
    state: nextChronicle === state.chronicle ? state : { ...state, chronicle: nextChronicle },
    result: {
      ok: true,
      reason: null,
      structureUid: placed.uid,
      structureId: placed.id,
      colonistId: params.colonistId,
      recreationKind,
      joyGained,
      skillTrained,
      xpGained,
      durationHours,
    },
  };
}

// ── 5. COMPACT LOSSLESS SERIALIZATION (< 4 KB) ───────────────────────────────

type CompactRoomTuple = [
  id: string,
  name: string,
  areaTiles: number,
  currentTempC: number,
  ambientTempC: number,
  electricTargetTempC: number | null,
  electricCapacityC: number,
  isRoofed: 0 | 1,
  insulation: number,
];

type CompactPlacementTuple = [
  uid: string,
  specIdx: number,
  x: number,
  y: number,
  roomId: string | null,
  linkedRoomId: string | null,
  qualityIdx: number,
  hp: number,
  isOpen: 0 | 1,
  fuelWood: number,
];

type CompactChronicleTuple = [day: number, catIdx: number, text: string];

export interface CompactStructuresTempSave {
  v: number;
  d: number;
  h: number;
  n: number;
  r: CompactRoomTuple[];
  p: CompactPlacementTuple[];
  c: CompactChronicleTuple[];
}

export function serializeStructuresTempState(
  state: StructuresTempState
): CompactStructuresTempSave {
  const rooms: CompactRoomTuple[] = state.rooms.map((r) => [
    r.id,
    r.name,
    r.areaTiles,
    round2(r.currentTempC),
    round2(r.ambientTempC),
    r.electricTargetTempC === null ? null : round2(r.electricTargetTempC),
    round2(r.electricCapacityC),
    r.isRoofed ? 1 : 0,
    round2(r.insulation),
  ]);

  const placements: CompactPlacementTuple[] = state.placements.map((p) => [
    p.uid,
    STRUCTURE_ID_TO_INDEX[p.id],
    p.x,
    p.y,
    p.roomId,
    p.linkedRoomId,
    QUALITY_SPECS[p.quality].index,
    p.hp,
    p.isOpen ? 1 : 0,
    round2(p.fuelWood),
  ]);

  const chronicle: CompactChronicleTuple[] = state.chronicle
    .slice(-MAX_RETAINED_CHRONICLE)
    .map((ch) => [ch.day, CHRONICLE_CAT_TO_INDEX[ch.category], ch.text]);

  return {
    v: state.version,
    d: state.day,
    h: state.hour,
    n: state.nextSeq,
    r: rooms,
    p: placements,
    c: chronicle,
  };
}

export function deserializeStructuresTempState(raw: unknown): StructuresTempState {
  if (!raw || typeof raw !== 'object') {
    return createInitialStructuresTempState();
  }
  const obj = raw as Partial<CompactStructuresTempSave>;
  const version = typeof obj.v === 'number' ? obj.v : STRUCTURES_TEMP_SAVE_VERSION;
  const day = typeof obj.d === 'number' && obj.d >= 1 ? Math.floor(obj.d) : 1;
  const hour = typeof obj.h === 'number' ? clamp(Math.floor(obj.h), 0, 23) : 8;
  const nextSeq = typeof obj.n === 'number' && obj.n >= 1 ? Math.floor(obj.n) : 1;

  const rooms: RoomTempState[] = [];
  if (Array.isArray(obj.r)) {
    for (const row of obj.r) {
      if (!Array.isArray(row) || row.length < 9) continue;
      rooms.push({
        id: String(row[0]),
        name: String(row[1]),
        areaTiles: Math.max(1, Math.floor(Number(row[2]) || 1)),
        currentTempC: round2(Number(row[3]) || 20),
        ambientTempC: round2(Number(row[4]) || 20),
        electricTargetTempC: row[5] === null || row[5] === undefined ? null : round2(Number(row[5])),
        electricCapacityC: Math.max(0, round2(Number(row[6]) || 0)),
        isRoofed: Boolean(row[7]),
        insulation: clamp(round2(Number(row[8]) || 0), 0, 1),
      });
    }
  }

  const placements: PlacedStructure[] = [];
  if (Array.isArray(obj.p)) {
    for (const row of obj.p) {
      if (!Array.isArray(row) || row.length < 10) continue;
      const specId = STRUCTURE_IDS[Number(row[1])];
      if (!specId) continue;
      const quality = QUALITY_TIERS[Number(row[6])] ?? 'normal';
      placements.push({
        uid: String(row[0]),
        id: specId,
        x: Math.floor(Number(row[2]) || 0),
        y: Math.floor(Number(row[3]) || 0),
        roomId: row[4] === null || row[4] === undefined ? null : String(row[4]),
        linkedRoomId: row[5] === null || row[5] === undefined ? null : String(row[5]),
        quality,
        hp: Math.max(0, Math.floor(Number(row[7]) || 0)),
        isOpen: Boolean(row[8]),
        fuelWood: Math.max(0, round2(Number(row[9]) || 0)),
      });
    }
  }

  const chronicle: StructuresChronicleEntry[] = [];
  if (Array.isArray(obj.c)) {
    for (const row of obj.c) {
      if (!Array.isArray(row) || row.length < 3) continue;
      const category = CHRONICLE_CATEGORIES[Number(row[1])] ?? 'structure';
      chronicle.push({
        day: Math.max(1, Math.floor(Number(row[0]) || 1)),
        category,
        text: String(row[2]),
      });
    }
  }

  return {
    version,
    day,
    hour,
    nextSeq,
    rooms,
    placements,
    chronicle: chronicle.slice(-MAX_RETAINED_CHRONICLE),
  };
}

export function measureStructuresTempSaveBytes(state: StructuresTempState): number {
  const json = JSON.stringify(serializeStructuresTempState(state));
  return new TextEncoder().encode(json).length;
}

// ── 6. PLAIN-ENGLISH CHRONICLE DIGESTS ───────────────────────────────────────

export function formatStructuresTempChronicleDigest(
  state: StructuresTempState,
  maxEntries = 6
): string[] {
  const limit = Math.max(1, Math.floor(maxEntries));
  return state.chronicle.slice(-limit).map((e) => `Day ${e.day}: ${e.text}`);
}

export function buildStructuresTempDigest(
  state: StructuresTempState,
  gridPowered = true
): StructuresTempDigest {
  const intact = state.placements.filter((p) => p.hp > 0);
  const autodoors = intact.filter((p) => p.id === 'autodoor');
  const bridges = intact.filter((p) => p.id === 'bridge');
  const columns = intact.filter((p) => p.id === 'roof_column');
  const fences = intact.filter((p) => p.id === 'fence');
  const beds = intact.filter((p) => STRUCTURE_CATALOG[p.id].isBed);
  const coolers = intact.filter((p) => p.id === 'passive_cooler');
  const vents = intact.filter((p) => p.id === 'vent');
  const recTables = intact.filter((p) => p.id === 'chess_table' || p.id === 'billiards_table');

  const alerts: string[] = [];
  if (!gridPowered && autodoors.length > 0) {
    alerts.push(
      `Power blackout: ${autodoors.length} autodoor(s) operating at 0.45x manual fallback speed.`
    );
  }
  const dryCoolers = coolers.filter((c) => c.fuelWood <= 0);
  if (dryCoolers.length > 0) {
    alerts.push(`${dryCoolers.length} passive cooler(s) are out of wood fuel and need refueling.`);
  }

  const frozenRooms = state.rooms.filter((r) => evaluateFreezerColdChain(r.currentTempC).status === 'frozen');
  const chilledRooms = state.rooms.filter(
    (r) => evaluateFreezerColdChain(r.currentTempC).status === 'refrigerated'
  );

  const bedReports = beds
    .map((b) => evaluateBedComfortAndLinks(b.uid, state, { gridPowered }))
    .filter((r): r is BedComfortLinkReport => r !== null);
  const avgComfortPct =
    bedReports.length > 0
      ? Math.round((bedReports.reduce((s, b) => s + b.totalComfort, 0) / bedReports.length) * 100)
      : 0;

  const powerDrawW = getTotalPowerDrawW(state, gridPowered);
  const headline = `Colony Infrastructure (Day ${state.day}, ${String(state.hour).padStart(2, '0')}:00): ${intact.length} structures across ${state.rooms.length} room(s), ${powerDrawW}W draw.`;
  const structuresSummary = `${autodoors.length} autodoor(s) (${gridPowered ? '4x powered' : '0.45x blackout'}), ${bridges.length} bridge tile(s), ${columns.length} roof column(s), ${fences.length} pen fence(s).`;
  const comfortSummary = `${beds.length} bed(s) averaging ${avgComfortPct}% comfort with dresser/end-table/vitals links.`;
  const temperatureSummary = `${frozenRooms.length} frozen room(s) (<= -4°C, 100% spoilage stop), ${chilledRooms.length} refrigerated room(s) (0-4°C, 70% slowdown), ${coolers.length} passive cooler(s), ${vents.filter((v) => v.isOpen).length}/${vents.length} open vent(s).`;
  const recreationSummary = `${recTables.length} recreation table(s) (${intact.filter((p) => p.id === 'chess_table').length} chess, ${intact.filter((p) => p.id === 'billiards_table').length} billiards).`;

  return {
    headline,
    structuresSummary,
    comfortSummary,
    temperatureSummary,
    recreationSummary,
    alerts,
    recentChronicle: formatStructuresTempChronicleDigest(state, 6),
  };
}
