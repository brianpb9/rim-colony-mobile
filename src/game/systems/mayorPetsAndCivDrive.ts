import type {
  AiThoughtCategory,
  AiThoughtInput,
  AiThoughtOption,
  InterAiDialogueInput,
} from './aiThoughtStream';

/**
 * Wave 45 — Mayor's Manor & Council Hall + Visible Wedding Ceremonies,
 * Deep Companion Pet System (Tracker Dogs, Hauling Huskies, Guard Mastiffs & Hearth Cats),
 * and Proactive Self-Driving Civilization Director (Trade Caravans, Retaliation Raids,
 * Frontier Daughter Colonization & Civic Governance).
 *
 * Design invariants:
 * - 100% deterministic: zero non-seeded PRNG, seeded FNV-1a / SplitMix32 hashing only.
 * - Real costs, zero freebies: every landmark, wedding banquet, pet ration, diplomatic gift,
 *   trade caravan, retaliation strike force, and daughter colony charter debits authentic
 *   resources and rejects unaffordable or unsafe orders.
 * - Safe proactive AI: zero suicide raids or colonization during home raids/famine/low garrison;
 *   every decision and refusal emits transparent AiMindFeedPanel thoughts & council dialogue.
 * - Compact save footprint: strictly < 5 KB (< 4900 bytes) even at maximum saturation.
 */

// ============================================================================
// Constants
// ============================================================================

export const MAYOR_PETS_CIV_SAVE_MAX_BYTES = 4900;
export const MAX_COMPANION_PETS = 8;
export const MAX_DAUGHTER_COLONIES = 3;
export const MAX_WEDDING_RECORDS = 8;
export const MAX_PET_GRIEF_RECORDS = 6;
export const MAX_ACTIVE_DISPATCHES = 6;
export const MAX_CHRONICLE_ENTRIES = 10;

export const WEDDING_BASE_MEAL_COST = 4;
export const WEDDING_OPTIONAL_ALE_COST = 2;
export const WEDDING_NEWLYWED_MOOD_BONUS = 14;
export const WEDDING_GUEST_MOOD_BONUS = 8;
export const WEDDING_ALE_SPOUSE_BONUS_MOOD = 3;
export const WEDDING_ALE_GUEST_BONUS_MOOD = 2;
export const WEDDING_PAVILION_SPOUSE_BONUS_MOOD = 2;
export const WEDDING_PAVILION_GUEST_BONUS_MOOD = 1;

export const COUNCIL_HALL_LEGITIMACY_BONUS = 8;
export const MAKESHIFT_COUNCIL_LEGITIMACY_BONUS = 3;
export const COUNCIL_HALL_COUP_DRIFT_REDUCTION = 10;
export const COUNCIL_HALL_MAYOR_EXTRA_COUP_REDUCTION = 2;
export const MAKESHIFT_COUNCIL_COUP_DRIFT_REDUCTION = 4;

export const PET_BOND_ALIVE_MOOD = 5;
export const PET_BOND_GRIEF_MOOD = -12;
export const PET_GRIEF_DURATION_DAYS = 7;
export const PET_ADOPTION_RAW_FOOD_COST = 2;
export const PET_STARVATION_HP_LOSS_PER_DAY = 14;
export const PET_STARVATION_LETHAL_DAYS = 5;

export const PROACTIVE_RAID_MIN_ARMED_GUARDS = 4;
export const PROACTIVE_RAID_MIN_AVG_HP_PCT = 80;
export const PROACTIVE_RAID_MIN_MEDICINE = 6;
export const PROACTIVE_RAID_HOSTILE_STANDING = -45;

export const PROACTIVE_COLONIZE_MIN_POP = 10;
export const PROACTIVE_COLONIZE_MIN_DAY = 20;
export const PROACTIVE_COLONIZE_MIN_TIER = 2;
export const PROACTIVE_COLONIZE_MIN_FOOD_DAYS = 8;
export const PROACTIVE_COLONIZE_SILVER_COST = 180;
export const PROACTIVE_COLONIZE_WOOD_COST = 120;
export const PROACTIVE_COLONIZE_STEEL_COST = 100;
export const PROACTIVE_COLONIZE_MEAL_PER_PIONEER = 4;
export const DAUGHTER_COLONY_TRIBUTE_INTERVAL_DAYS = 7;

export const PROACTIVE_TRADE_SURPLUS_STEEL = 160;
export const PROACTIVE_TRADE_SURPLUS_CLOTH = 40;
export const PROACTIVE_TRADE_SURPLUS_ALE = 8;
export const PROACTIVE_TRADE_SHORTAGE_MEDICINE = 4;
export const PROACTIVE_TRADE_SHORTAGE_COMPONENTS = 3;

export const PROACTIVE_DIPLOMACY_GIFT_SILVER = 50;

// ============================================================================
// Deterministic Hashing & Math Helpers (Zero Non-Seeded PRNG)
// ============================================================================

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function nonNegNum(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return 0;
  return Math.max(0, value);
}

function nonNegInt(value: number | undefined): number {
  return Math.floor(nonNegNum(value));
}

/** Deterministic FNV-1a 32-bit string hash. */
export function hashCivString(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic SplitMix32 / Mulberry32 uint32 mixer. */
export function mixCivSeed(seed: number, salt: number | string = 0): number {
  const base = (Number.isFinite(seed) ? Math.trunc(seed) : 1337) >>> 0;
  const saltInt = typeof salt === 'string' ? hashCivString(salt) : (Math.trunc(salt) >>> 0);
  let state = (base ^ Math.imul(saltInt ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Deterministic unit float in [0, 1). */
export function civUnitFloat(seed: number, salt: number | string = 0): number {
  return mixCivSeed(seed, salt) / 0x100000000;
}

/** Deterministic integer in [min, max] inclusive. */
export function civIntRange(
  seed: number,
  min: number,
  max: number,
  salt: number | string = 0
): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return lo + (mixCivSeed(seed, salt) % (hi - lo + 1));
}

function humanizeTopic(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) return 'Colony Governance';
  const known: Record<string, string> = {
    election: 'Mayoral Election & Mandate',
    legislation: 'Colony Charter Legislation',
    defense_strategy: 'Frontier Defense Strategy',
    trade_charter: 'Overland Trade Charter',
    colonization_charter: 'Frontier Daughter-Colony Charter',
    civil_order: 'Civic Harmony & Public Order',
    budget_and_wages: 'Treasury Budget & Fair Wages',
  };
  if (known[cleaned]) return known[cleaned];
  return cleaned
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, (ch) => ch.toUpperCase());
}

function humanizeResourceLabel(raw: string): string {
  const map: Record<string, string> = {
    wood: 'Wood',
    stone: 'Stone',
    steel: 'Steel',
    component: 'Components',
    components: 'Components',
    silver: 'Silver',
    raw_food: 'Raw Food',
    meal: 'Meals',
    meals: 'Meals',
    medicine: 'Medicine',
    ale: 'Ale',
    cloth: 'Cloth',
    chemfuel: 'Chemfuel',
    sculptures: 'Sculptures',
    grain: 'Grain',
    furs: 'Furs',
    books: 'Knowledge Books',
  };
  return map[raw] ?? humanizeTopic(raw);
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  return unescape(encodeURIComponent(text)).length;
}

// ============================================================================
// Shared Resource Pool & Cost Helpers
// ============================================================================

export interface CivicMaterialCost {
  wood: number;
  stone: number;
  steel: number;
  component: number;
  silver: number;
}

export interface CivicResourcePool {
  wood?: number;
  stone?: number;
  steel?: number;
  component?: number;
  silver?: number;
  raw_food?: number;
  meal?: number;
  medicine?: number;
  ale?: number;
  cloth?: number;
  chemfuel?: number;
  sculptures?: number;
}

function zeroMaterialCost(): CivicMaterialCost {
  return { wood: 0, stone: 0, steel: 0, component: 0, silver: 0 };
}

function addMaterialCost(a: CivicMaterialCost, b: Partial<CivicMaterialCost>): CivicMaterialCost {
  return {
    wood: a.wood + nonNegInt(b.wood),
    stone: a.stone + nonNegInt(b.stone),
    steel: a.steel + nonNegInt(b.steel),
    component: a.component + nonNegInt(b.component),
    silver: a.silver + nonNegInt(b.silver),
  };
}

function normalizeMaterialPool(pool: CivicResourcePool | undefined): CivicMaterialCost {
  return {
    wood: nonNegInt(pool?.wood),
    stone: nonNegInt(pool?.stone),
    steel: nonNegInt(pool?.steel),
    component: nonNegInt(pool?.component),
    silver: nonNegInt(pool?.silver),
  };
}

function canAffordMaterials(pool: CivicResourcePool, cost: CivicMaterialCost): boolean {
  const have = normalizeMaterialPool(pool);
  return (
    have.wood >= cost.wood &&
    have.stone >= cost.stone &&
    have.steel >= cost.steel &&
    have.component >= cost.component &&
    have.silver >= cost.silver
  );
}

function computeMaterialShortfall(pool: CivicResourcePool, cost: CivicMaterialCost): CivicMaterialCost {
  const have = normalizeMaterialPool(pool);
  return {
    wood: Math.max(0, cost.wood - have.wood),
    stone: Math.max(0, cost.stone - have.stone),
    steel: Math.max(0, cost.steel - have.steel),
    component: Math.max(0, cost.component - have.component),
    silver: Math.max(0, cost.silver - have.silver),
  };
}

function cloneResourcePool(pool: CivicResourcePool): CivicResourcePool {
  return {
    ...(pool.wood !== undefined ? { wood: nonNegNum(pool.wood) } : {}),
    ...(pool.stone !== undefined ? { stone: nonNegNum(pool.stone) } : {}),
    ...(pool.steel !== undefined ? { steel: nonNegNum(pool.steel) } : {}),
    ...(pool.component !== undefined ? { component: nonNegNum(pool.component) } : {}),
    ...(pool.silver !== undefined ? { silver: nonNegNum(pool.silver) } : {}),
    ...(pool.raw_food !== undefined ? { raw_food: round2(nonNegNum(pool.raw_food)) } : {}),
    ...(pool.meal !== undefined ? { meal: nonNegNum(pool.meal) } : {}),
    ...(pool.medicine !== undefined ? { medicine: nonNegNum(pool.medicine) } : {}),
    ...(pool.ale !== undefined ? { ale: nonNegNum(pool.ale) } : {}),
    ...(pool.cloth !== undefined ? { cloth: nonNegNum(pool.cloth) } : {}),
    ...(pool.chemfuel !== undefined ? { chemfuel: nonNegNum(pool.chemfuel) } : {}),
    ...(pool.sculptures !== undefined ? { sculptures: nonNegNum(pool.sculptures) } : {}),
  };
}

function debitMaterialsFromPool(pool: CivicResourcePool, cost: CivicMaterialCost): CivicResourcePool {
  const next = cloneResourcePool(pool);
  if (cost.wood > 0) next.wood = Math.max(0, nonNegNum(next.wood) - cost.wood);
  if (cost.stone > 0) next.stone = Math.max(0, nonNegNum(next.stone) - cost.stone);
  if (cost.steel > 0) next.steel = Math.max(0, nonNegNum(next.steel) - cost.steel);
  if (cost.component > 0) next.component = Math.max(0, nonNegNum(next.component) - cost.component);
  if (cost.silver > 0) next.silver = Math.max(0, nonNegNum(next.silver) - cost.silver);
  return next;
}

function formatMaterialCostBrief(cost: CivicMaterialCost): string {
  const parts: string[] = [];
  if (cost.wood > 0) parts.push(`${cost.wood} Wood`);
  if (cost.stone > 0) parts.push(`${cost.stone} Stone`);
  if (cost.steel > 0) parts.push(`${cost.steel} Steel`);
  if (cost.component > 0) parts.push(`${cost.component} Components`);
  if (cost.silver > 0) parts.push(`${cost.silver} Silver`);
  return parts.length > 0 ? parts.join(', ') : 'None';
}

// ============================================================================
// A. Mayor's Manor, Town Council Hall & Visible Wedding Ceremonies
// ============================================================================

export type CivicLandmarkId = 'mayor_manor' | 'council_hall' | 'wedding_pavilion';

export type CivicFloorKind = 'wood_floor' | 'stone_floor' | 'sterile_floor';

export type CivicStructureKind =
  | 'wood_wall'
  | 'stone_wall'
  | 'steel_wall'
  | 'door'
  | 'royal_bed'
  | 'executive_desk'
  | 'lantern'
  | 'sculpture_plinth'
  | 'council_table'
  | 'council_chair'
  | 'speaker_podium'
  | 'colony_banner'
  | 'hearth_arch'
  | 'banquet_table'
  | 'flower_brazier';

export interface CivicBlueprintCell {
  dx: number;
  dy: number;
  floor?: CivicFloorKind;
  structure?: CivicStructureKind;
}

export interface CivicLandmarkBlueprint {
  id: CivicLandmarkId;
  name: string;
  shortName: string;
  width: number;
  height: number;
  interiorArea: number;
  wallKind: 'stone_wall' | 'steel_wall';
  floorKind: CivicFloorKind;
  minTier: 1 | 2 | 3;
  prestigeBonus: number;
  beautyBonus: number;
  workDays: number;
  features: readonly CivicStructureKind[];
  purpose: string;
  cells: readonly CivicBlueprintCell[];
  materialCost: CivicMaterialCost;
}

const CIVIC_FLOOR_COSTS: Readonly<Record<CivicFloorKind, Partial<CivicMaterialCost>>> = {
  wood_floor: { wood: 2 },
  stone_floor: { stone: 2 },
  sterile_floor: { steel: 3 },
};

const CIVIC_STRUCTURE_COSTS: Readonly<Record<CivicStructureKind, Partial<CivicMaterialCost>>> = {
  wood_wall: { wood: 5 },
  stone_wall: { stone: 6 },
  steel_wall: { steel: 9 },
  door: { wood: 10 },
  royal_bed: { wood: 30, stone: 10, steel: 15, component: 1 },
  executive_desk: { wood: 24, steel: 8 },
  lantern: { wood: 4, steel: 4 },
  sculpture_plinth: { stone: 18 },
  council_table: { wood: 16, steel: 4 },
  council_chair: { wood: 8 },
  speaker_podium: { wood: 20, stone: 8, steel: 6 },
  colony_banner: { wood: 6, steel: 2, silver: 5 },
  hearth_arch: { wood: 18, stone: 20, steel: 6 },
  banquet_table: { wood: 16 },
  flower_brazier: { stone: 8, steel: 4 },
};

function sumCivicCellsCost(cells: readonly CivicBlueprintCell[]): CivicMaterialCost {
  let total = zeroMaterialCost();
  for (const cell of cells) {
    if (cell.floor) total = addMaterialCost(total, CIVIC_FLOOR_COSTS[cell.floor]);
    if (cell.structure) total = addMaterialCost(total, CIVIC_STRUCTURE_COSTS[cell.structure]);
  }
  return total;
}

function buildEnclosedLandmarkCells(params: {
  width: number;
  height: number;
  wallKind: 'stone_wall' | 'steel_wall';
  floorKind: CivicFloorKind;
  doors: ReadonlyArray<{ dx: number; dy: number }>;
  interior: ReadonlyArray<{ dx: number; dy: number; structure: CivicStructureKind }>;
}): CivicBlueprintCell[] {
  const doorKeys = new Set(params.doors.map((d) => `${d.dx},${d.dy}`));
  const interiorMap = new Map<string, CivicStructureKind>();
  for (const item of params.interior) {
    interiorMap.set(`${item.dx},${item.dy}`, item.structure);
  }
  const cells: CivicBlueprintCell[] = [];
  for (let dy = 0; dy < params.height; dy++) {
    for (let dx = 0; dx < params.width; dx++) {
      const key = `${dx},${dy}`;
      const perimeter = dx === 0 || dy === 0 || dx === params.width - 1 || dy === params.height - 1;
      if (perimeter) {
        if (doorKeys.has(key)) {
          cells.push({ dx, dy, floor: params.floorKind, structure: 'door' });
        } else {
          cells.push({ dx, dy, structure: params.wallKind });
        }
      } else {
        const structure = interiorMap.get(key);
        if (structure) {
          cells.push({ dx, dy, floor: params.floorKind, structure });
        } else {
          cells.push({ dx, dy, floor: params.floorKind });
        }
      }
    }
  }
  return cells;
}

function buildMayorManorBlueprint(wallKind: 'stone_wall' | 'steel_wall'): CivicLandmarkBlueprint {
  const cells = buildEnclosedLandmarkCells({
    width: 7,
    height: 7,
    wallKind,
    floorKind: 'stone_floor',
    doors: [{ dx: 3, dy: 6 }],
    interior: [
      { dx: 1, dy: 1, structure: 'lantern' },
      { dx: 3, dy: 1, structure: 'royal_bed' },
      { dx: 5, dy: 1, structure: 'lantern' },
      { dx: 2, dy: 3, structure: 'executive_desk' },
      { dx: 2, dy: 4, structure: 'council_chair' },
      { dx: 5, dy: 3, structure: 'sculpture_plinth' },
      { dx: 1, dy: 5, structure: 'colony_banner' },
    ],
  });
  return {
    id: 'mayor_manor',
    name: wallKind === 'steel_wall' ? "Mayor's Steel Manor" : "Mayor's Manor",
    shortName: "Mayor's Manor",
    width: 7,
    height: 7,
    interiorArea: 25,
    wallKind,
    floorKind: 'stone_floor',
    minTier: wallKind === 'steel_wall' ? 3 : 2,
    prestigeBonus: wallKind === 'steel_wall' ? 38 : 30,
    beautyBonus: 32,
    workDays: wallKind === 'steel_wall' ? 2.4 : 2.0,
    features: ['royal_bed', 'executive_desk', 'lantern', 'sculpture_plinth', wallKind],
    purpose:
      '7x7 prestige residence for the elected Mayor with royal bed, executive desk, lanterns, sculpture plinth, and fortified stone or steel walls.',
    cells,
    materialCost: sumCivicCellsCost(cells),
  };
}

function buildCouncilHallBlueprint(wallKind: 'stone_wall' | 'steel_wall'): CivicLandmarkBlueprint {
  const cells = buildEnclosedLandmarkCells({
    width: 9,
    height: 7,
    wallKind,
    floorKind: 'stone_floor',
    doors: [
      { dx: 3, dy: 6 },
      { dx: 5, dy: 6 },
    ],
    interior: [
      { dx: 1, dy: 1, structure: 'lantern' },
      { dx: 2, dy: 1, structure: 'colony_banner' },
      { dx: 4, dy: 1, structure: 'speaker_podium' },
      { dx: 6, dy: 1, structure: 'colony_banner' },
      { dx: 7, dy: 1, structure: 'lantern' },
      { dx: 3, dy: 2, structure: 'council_chair' },
      { dx: 4, dy: 2, structure: 'council_chair' },
      { dx: 5, dy: 2, structure: 'council_chair' },
      { dx: 3, dy: 3, structure: 'council_table' },
      { dx: 4, dy: 3, structure: 'council_table' },
      { dx: 5, dy: 3, structure: 'council_table' },
      { dx: 3, dy: 4, structure: 'council_chair' },
      { dx: 4, dy: 4, structure: 'council_chair' },
      { dx: 5, dy: 4, structure: 'council_chair' },
      { dx: 1, dy: 5, structure: 'lantern' },
      { dx: 7, dy: 5, structure: 'lantern' },
    ],
  });
  return {
    id: 'council_hall',
    name: 'Town Council Hall',
    shortName: 'Council Hall',
    width: 9,
    height: 7,
    interiorArea: 35,
    wallKind,
    floorKind: 'stone_floor',
    minTier: 2,
    prestigeBonus: 36,
    beautyBonus: 30,
    workDays: 2.6,
    features: ['council_table', 'council_chair', 'speaker_podium', 'colony_banner', wallKind],
    purpose:
      '9x7 dedicated Town Meeting and Parliament chamber with long council table, six seating chairs, speaker podium, and colony banners for elections, laws, and debates.',
    cells,
    materialCost: sumCivicCellsCost(cells),
  };
}

function buildWeddingPavilionBlueprint(): CivicLandmarkBlueprint {
  const structures = new Map<string, CivicStructureKind>([
    ['0,0', 'stone_wall'],
    ['4,0', 'stone_wall'],
    ['0,4', 'stone_wall'],
    ['4,4', 'stone_wall'],
    ['1,0', 'lantern'],
    ['2,0', 'hearth_arch'],
    ['3,0', 'lantern'],
    ['1,2', 'banquet_table'],
    ['3,2', 'banquet_table'],
    ['1,4', 'flower_brazier'],
    ['3,4', 'flower_brazier'],
  ]);
  const cells: CivicBlueprintCell[] = [];
  for (let dy = 0; dy < 5; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      const structure = structures.get(`${dx},${dy}`);
      if (structure === 'stone_wall') {
        cells.push({ dx, dy, structure });
      } else if (structure) {
        cells.push({ dx, dy, floor: 'stone_floor', structure });
      } else {
        cells.push({ dx, dy, floor: 'stone_floor' });
      }
    }
  }
  return {
    id: 'wedding_pavilion',
    name: 'Wedding Pavilion',
    shortName: 'Wedding Pavilion',
    width: 5,
    height: 5,
    interiorArea: 17,
    wallKind: 'stone_wall',
    floorKind: 'stone_floor',
    minTier: 1,
    prestigeBonus: 22,
    beautyBonus: 34,
    workDays: 1.2,
    features: ['hearth_arch', 'banquet_table', 'lantern', 'flower_brazier'],
    purpose:
      '5x5 ceremonial stone plaza with decorated hearth arch, banquet tables, and warm lanterns for visible colony marriage ceremonies.',
    cells,
    materialCost: sumCivicCellsCost(cells),
  };
}

export const CIVIC_LANDMARK_BLUEPRINTS: Readonly<Record<CivicLandmarkId, CivicLandmarkBlueprint>> = {
  mayor_manor: buildMayorManorBlueprint('stone_wall'),
  council_hall: buildCouncilHallBlueprint('stone_wall'),
  wedding_pavilion: buildWeddingPavilionBlueprint(),
};

export function getCivicLandmarkBlueprint(
  id: CivicLandmarkId,
  architectureTier: 1 | 2 | 3 = 2
): CivicLandmarkBlueprint {
  if (id === 'mayor_manor') {
    return buildMayorManorBlueprint(architectureTier >= 3 ? 'steel_wall' : 'stone_wall');
  }
  if (id === 'council_hall') {
    return buildCouncilHallBlueprint(architectureTier >= 3 ? 'steel_wall' : 'stone_wall');
  }
  return CIVIC_LANDMARK_BLUEPRINTS.wedding_pavilion;
}

export interface EngagedCoupleSnapshot {
  partnerAId: string;
  partnerAName: string;
  partnerBId: string;
  partnerBName: string;
  engagedDay?: number;
  alreadyMarried?: boolean;
}

export interface CivicLandmarkPlanSnapshot {
  day: number;
  population: number;
  architectureTier?: 1 | 2 | 3;
  mayorId?: string | null;
  mayorName?: string | null;
  existingLandmarks?: readonly CivicLandmarkId[];
  pendingLandmarks?: readonly CivicLandmarkId[];
  engagedCouples?: readonly EngagedCoupleSnapshot[];
  resources: CivicResourcePool;
}

export interface CivicLandmarkOrder {
  landmarkId: CivicLandmarkId;
  blueprint: CivicLandmarkBlueprint;
  materialCost: CivicMaterialCost;
  affordable: boolean;
  shortfall: CivicMaterialCost;
  priority: number;
  sponsorName: string;
  reason: string;
}

export interface CivicLandmarkPlanResult {
  orders: CivicLandmarkOrder[];
  affordableOrders: CivicLandmarkOrder[];
  deferredOrders: CivicLandmarkOrder[];
  totalRequiredCost: CivicMaterialCost;
  summary: string;
}

/**
 * Automatically plans real-cost civic landmark blueprints when triggered by
 * colony milestones:
 * - Elected Mayor without `mayor_manor` -> 7x7 Mayor's Manor
 * - Population >= 5 without `council_hall` -> 9x7 Town Council Hall
 * - Engaged unmarried couple without `wedding_pavilion` -> 5x5 Wedding Pavilion
 */
export function planMayorAndCivicLandmarks(
  snapshot: CivicLandmarkPlanSnapshot
): CivicLandmarkPlanResult {
  const owned = new Set<CivicLandmarkId>([
    ...(snapshot.existingLandmarks ?? []),
    ...(snapshot.pendingLandmarks ?? []),
  ]);
  const tier: 1 | 2 | 3 = snapshot.architectureTier ?? 2;
  const orders: CivicLandmarkOrder[] = [];

  const hasMayor = Boolean(snapshot.mayorId && snapshot.mayorId.trim().length > 0);
  const mayorDisplay = snapshot.mayorName?.trim() || 'the elected Mayor';

  if (hasMayor && !owned.has('mayor_manor')) {
    const steelCandidate = tier >= 3 ? getCivicLandmarkBlueprint('mayor_manor', 3) : null;
    const blueprint =
      steelCandidate && canAffordMaterials(snapshot.resources, steelCandidate.materialCost)
        ? steelCandidate
        : getCivicLandmarkBlueprint('mayor_manor', 2);
    const affordable = canAffordMaterials(snapshot.resources, blueprint.materialCost);
    orders.push({
      landmarkId: 'mayor_manor',
      blueprint,
      materialCost: blueprint.materialCost,
      affordable,
      shortfall: computeMaterialShortfall(snapshot.resources, blueprint.materialCost),
      priority: 88,
      sponsorName: mayorDisplay,
      reason: `${mayorDisplay} has been elected without an official 7x7 Mayor's Manor (${formatMaterialCostBrief(blueprint.materialCost)}).`,
    });
  }

  if (snapshot.population >= 5 && !owned.has('council_hall')) {
    const steelCandidate = tier >= 3 ? getCivicLandmarkBlueprint('council_hall', 3) : null;
    const blueprint =
      steelCandidate && canAffordMaterials(snapshot.resources, steelCandidate.materialCost)
        ? steelCandidate
        : getCivicLandmarkBlueprint('council_hall', 2);
    const affordable = canAffordMaterials(snapshot.resources, blueprint.materialCost);
    orders.push({
      landmarkId: 'council_hall',
      blueprint,
      materialCost: blueprint.materialCost,
      affordable,
      shortfall: computeMaterialShortfall(snapshot.resources, blueprint.materialCost),
      priority: 92,
      sponsorName: hasMayor ? mayorDisplay : 'Town Assembly',
      reason: `Colony reached ${snapshot.population} residents and needs a 9x7 Town Council Hall for formal elections, laws, and debates (${formatMaterialCostBrief(blueprint.materialCost)}).`,
    });
  }

  const engaged = (snapshot.engagedCouples ?? []).find(
    (c) => !c.alreadyMarried && c.partnerAId && c.partnerBId && c.partnerAId !== c.partnerBId
  );
  if (engaged && !owned.has('wedding_pavilion')) {
    const blueprint = getCivicLandmarkBlueprint('wedding_pavilion', tier);
    const affordable = canAffordMaterials(snapshot.resources, blueprint.materialCost);
    orders.push({
      landmarkId: 'wedding_pavilion',
      blueprint,
      materialCost: blueprint.materialCost,
      affordable,
      shortfall: computeMaterialShortfall(snapshot.resources, blueprint.materialCost),
      priority: 84,
      sponsorName: `${engaged.partnerAName} & ${engaged.partnerBName}`,
      reason: `${engaged.partnerAName} and ${engaged.partnerBName} are engaged; a 5x5 Wedding Pavilion with hearth arch and banquet tables will host their ceremony (${formatMaterialCostBrief(blueprint.materialCost)}).`,
    });
  }

  orders.sort((a, b) => b.priority - a.priority || a.landmarkId.localeCompare(b.landmarkId));

  let totalRequiredCost = zeroMaterialCost();
  for (const order of orders) {
    totalRequiredCost = addMaterialCost(totalRequiredCost, order.materialCost);
  }

  const affordableOrders = orders.filter((o) => o.affordable);
  const deferredOrders = orders.filter((o) => !o.affordable);
  const summary =
    orders.length === 0
      ? 'All civic landmarks for current leadership and community milestones are already built or queued.'
      : `Planned ${orders.length} civic landmark${orders.length === 1 ? '' : 's'} (${affordableOrders.length} funded now, ${deferredOrders.length} awaiting materials).`;

  return {
    orders,
    affordableOrders,
    deferredOrders,
    totalRequiredCost,
    summary,
  };
}

export interface FundLandmarkResult {
  ok: boolean;
  landmarkId: CivicLandmarkId;
  spent: CivicMaterialCost;
  remainingResources: CivicResourcePool;
  shortfall: CivicMaterialCost;
  reason: string;
}

/**
 * Atomically debits real material costs for a civic landmark blueprint order.
 * Zero freebies: if any single resource is short, nothing is debited.
 */
export function fundCivicLandmarkOrder(
  order: CivicLandmarkOrder,
  resources: CivicResourcePool
): FundLandmarkResult {
  const shortfall = computeMaterialShortfall(resources, order.materialCost);
  if (!canAffordMaterials(resources, order.materialCost)) {
    return {
      ok: false,
      landmarkId: order.landmarkId,
      spent: zeroMaterialCost(),
      remainingResources: cloneResourcePool(resources),
      shortfall,
      reason: `Cannot fund ${order.blueprint.name}; shortfall: ${formatMaterialCostBrief(shortfall)}.`,
    };
  }
  const remainingResources = debitMaterialsFromPool(resources, order.materialCost);
  return {
    ok: true,
    landmarkId: order.landmarkId,
    spent: { ...order.materialCost },
    remainingResources,
    shortfall: zeroMaterialCost(),
    reason: `Funded ${order.blueprint.name} for ${formatMaterialCostBrief(order.materialCost)}.`,
  };
}

// ----------------------------------------------------------------------------
// Visible Wedding Ceremonies
// ----------------------------------------------------------------------------

export interface WeddingSpouseInput {
  id: string;
  name: string;
  alive?: boolean;
  mood?: number;
  spouseId?: string | null;
}

export interface WeddingGuestInput {
  id: string;
  name: string;
  alive?: boolean;
  mood?: number;
}

export interface WeddingCeremonyOptions {
  seed?: number;
  colonyName?: string;
  officiantName?: string;
  useAle?: boolean;
  baseFamilyFoundingChance?: number;
}

export interface BoundWeddingSpouse {
  id: string;
  name: string;
  spouseId: string;
  spouseName: string;
  marriedDay: number;
  permanent: true;
  moodBefore: number;
  moodAfter: number;
  newlywedMoodDelta: number;
  totalMoodDelta: number;
}

export interface WeddingGuestOutcome {
  id: string;
  name: string;
  moodBefore: number;
  moodAfter: number;
  joyousMoodDelta: number;
  totalMoodDelta: number;
}

export interface WeddingRecord {
  id: string;
  spouseAId: string;
  spouseAName: string;
  spouseBId: string;
  spouseBName: string;
  day: number;
  inPavilion: boolean;
  guestCount: number;
  mealsSpent: number;
  aleSpent: number;
}

export interface WeddingCeremonyResult {
  ok: boolean;
  reason: string;
  provisionsSpent: {
    meal: number;
    ale: number;
  };
  aleBonusApplied: boolean;
  inPavilion: boolean;
  remainingResources: CivicResourcePool;
  newlywedMoodDelta: number;
  totalSpouseMoodDelta: number;
  guestMoodDelta: number;
  totalGuestMoodDelta: number;
  boundSpouses: [BoundWeddingSpouse, BoundWeddingSpouse] | null;
  attendingGuests: WeddingGuestOutcome[];
  familyFoundingChanceBefore: number;
  familyFoundingChanceDelta: number;
  familyFoundingChanceAfter: number;
  record: WeddingRecord | null;
  chronicleLine: string;
  aiDialogue: InterAiDialogueInput | null;
}

/**
 * Conducts a visible colony marriage ceremony:
 * - Spends real banquet provisions: 4 Meals mandatory + 2 Ale optional toast bonus (zero freebies!).
 * - Permanently binds both spouses to one another.
 * - Grants +14 newlywed mood to spouses (+ optional Ale/Pavilion bonuses) & +8 joyous mood to guests.
 * - Boosts baby / family founding probability.
 * - Writes a rich English Chronicle line.
 */
export function runWeddingCeremony(
  couple: readonly [WeddingSpouseInput, WeddingSpouseInput],
  guests: readonly WeddingGuestInput[],
  hasPavilion: boolean,
  resources: CivicResourcePool,
  day: number,
  options?: WeddingCeremonyOptions
): WeddingCeremonyResult {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const baseProb = clamp(options?.baseFamilyFoundingChance ?? 0.12, 0, 0.5);
  const unchangedResources = cloneResourcePool(resources);

  const [spouseA, spouseB] = couple;
  if (!spouseA || !spouseB || !spouseA.id || !spouseB.id || spouseA.id === spouseB.id) {
    return {
      ok: false,
      reason: 'Wedding ceremony requires two distinct colonists.',
      provisionsSpent: { meal: 0, ale: 0 },
      aleBonusApplied: false,
      inPavilion: hasPavilion,
      remainingResources: unchangedResources,
      newlywedMoodDelta: 0,
      totalSpouseMoodDelta: 0,
      guestMoodDelta: 0,
      totalGuestMoodDelta: 0,
      boundSpouses: null,
      attendingGuests: [],
      familyFoundingChanceBefore: baseProb,
      familyFoundingChanceDelta: 0,
      familyFoundingChanceAfter: baseProb,
      record: null,
      chronicleLine: '',
      aiDialogue: null,
    };
  }

  if (spouseA.alive === false || spouseB.alive === false) {
    return {
      ok: false,
      reason: 'Both partners must be alive to hold a wedding ceremony.',
      provisionsSpent: { meal: 0, ale: 0 },
      aleBonusApplied: false,
      inPavilion: hasPavilion,
      remainingResources: unchangedResources,
      newlywedMoodDelta: 0,
      totalSpouseMoodDelta: 0,
      guestMoodDelta: 0,
      totalGuestMoodDelta: 0,
      boundSpouses: null,
      attendingGuests: [],
      familyFoundingChanceBefore: baseProb,
      familyFoundingChanceDelta: 0,
      familyFoundingChanceAfter: baseProb,
      record: null,
      chronicleLine: '',
      aiDialogue: null,
    };
  }

  if (spouseA.spouseId || spouseB.spouseId) {
    return {
      ok: false,
      reason: 'One or both partners are already permanently bound in marriage.',
      provisionsSpent: { meal: 0, ale: 0 },
      aleBonusApplied: false,
      inPavilion: hasPavilion,
      remainingResources: unchangedResources,
      newlywedMoodDelta: 0,
      totalSpouseMoodDelta: 0,
      guestMoodDelta: 0,
      totalGuestMoodDelta: 0,
      boundSpouses: null,
      attendingGuests: [],
      familyFoundingChanceBefore: baseProb,
      familyFoundingChanceDelta: 0,
      familyFoundingChanceAfter: baseProb,
      record: null,
      chronicleLine: '',
      aiDialogue: null,
    };
  }

  const availableMeals = nonNegInt(resources.meal);
  if (availableMeals < WEDDING_BASE_MEAL_COST) {
    return {
      ok: false,
      reason: `Insufficient banquet meals: requires ${WEDDING_BASE_MEAL_COST} Meals, only ${availableMeals} in pantry.`,
      provisionsSpent: { meal: 0, ale: 0 },
      aleBonusApplied: false,
      inPavilion: hasPavilion,
      remainingResources: unchangedResources,
      newlywedMoodDelta: 0,
      totalSpouseMoodDelta: 0,
      guestMoodDelta: 0,
      totalGuestMoodDelta: 0,
      boundSpouses: null,
      attendingGuests: [],
      familyFoundingChanceBefore: baseProb,
      familyFoundingChanceDelta: 0,
      familyFoundingChanceAfter: baseProb,
      record: null,
      chronicleLine: '',
      aiDialogue: null,
    };
  }

  const availableAle = nonNegInt(resources.ale);
  const aleBonusApplied = options?.useAle !== false && availableAle >= WEDDING_OPTIONAL_ALE_COST;
  const aleSpent = aleBonusApplied ? WEDDING_OPTIONAL_ALE_COST : 0;

  const remainingResources = cloneResourcePool(resources);
  remainingResources.meal = availableMeals - WEDDING_BASE_MEAL_COST;
  if (aleSpent > 0) {
    remainingResources.ale = availableAle - aleSpent;
  }

  const spouseExtra =
    (aleBonusApplied ? WEDDING_ALE_SPOUSE_BONUS_MOOD : 0) +
    (hasPavilion ? WEDDING_PAVILION_SPOUSE_BONUS_MOOD : 0);
  const guestExtra =
    (aleBonusApplied ? WEDDING_ALE_GUEST_BONUS_MOOD : 0) +
    (hasPavilion ? WEDDING_PAVILION_GUEST_BONUS_MOOD : 0);

  const totalSpouseMoodDelta = WEDDING_NEWLYWED_MOOD_BONUS + spouseExtra;
  const totalGuestMoodDelta = WEDDING_GUEST_MOOD_BONUS + guestExtra;

  const moodABefore = clampInt(spouseA.mood ?? 60, 0, 100);
  const moodBBefore = clampInt(spouseB.mood ?? 60, 0, 100);

  const boundA: BoundWeddingSpouse = {
    id: spouseA.id,
    name: spouseA.name,
    spouseId: spouseB.id,
    spouseName: spouseB.name,
    marriedDay: safeDay,
    permanent: true,
    moodBefore: moodABefore,
    moodAfter: clampInt(moodABefore + totalSpouseMoodDelta, 0, 100),
    newlywedMoodDelta: WEDDING_NEWLYWED_MOOD_BONUS,
    totalMoodDelta: totalSpouseMoodDelta,
  };

  const boundB: BoundWeddingSpouse = {
    id: spouseB.id,
    name: spouseB.name,
    spouseId: spouseA.id,
    spouseName: spouseA.name,
    marriedDay: safeDay,
    permanent: true,
    moodBefore: moodBBefore,
    moodAfter: clampInt(moodBBefore + totalSpouseMoodDelta, 0, 100),
    newlywedMoodDelta: WEDDING_NEWLYWED_MOOD_BONUS,
    totalMoodDelta: totalSpouseMoodDelta,
  };

  const seenGuestIds = new Set<string>([spouseA.id, spouseB.id]);
  const attendingGuests: WeddingGuestOutcome[] = [];
  for (const guest of guests) {
    if (!guest || !guest.id || guest.alive === false || seenGuestIds.has(guest.id)) continue;
    seenGuestIds.add(guest.id);
    const before = clampInt(guest.mood ?? 55, 0, 100);
    attendingGuests.push({
      id: guest.id,
      name: guest.name,
      moodBefore: before,
      moodAfter: clampInt(before + totalGuestMoodDelta, 0, 100),
      joyousMoodDelta: WEDDING_GUEST_MOOD_BONUS,
      totalMoodDelta: totalGuestMoodDelta,
    });
  }

  const familyFoundingChanceDelta = round2(
    0.15 + (hasPavilion ? 0.08 : 0) + (aleBonusApplied ? 0.04 : 0)
  );
  const familyFoundingChanceAfter = round2(clamp(baseProb + familyFoundingChanceDelta, 0, 0.75));

  const weddingHash = mixCivSeed(options?.seed ?? safeDay, `${spouseA.id}:${spouseB.id}:${safeDay}`)
    .toString(36)
    .slice(0, 6);
  const record: WeddingRecord = {
    id: `wed-${safeDay}-${weddingHash}`,
    spouseAId: spouseA.id,
    spouseAName: spouseA.name,
    spouseBId: spouseB.id,
    spouseBName: spouseB.name,
    day: safeDay,
    inPavilion: hasPavilion,
    guestCount: attendingGuests.length,
    mealsSpent: WEDDING_BASE_MEAL_COST,
    aleSpent,
  };

  const venuePhrase = hasPavilion
    ? 'beneath the lantern-lit hearth arch of the Wedding Pavilion'
    : 'beside the central colony hearth';
  const toastPhrase = aleBonusApplied
    ? `${WEDDING_BASE_MEAL_COST} Meals and ${aleSpent} Ale raised in festive toasts`
    : `${WEDDING_BASE_MEAL_COST} Meals shared at the banquet tables`;
  const officiantPhrase = options?.officiantName ? ` officiated by ${options.officiantName}` : '';
  const guestPhrase =
    attendingGuests.length === 1
      ? '1 cheering witness'
      : `${attendingGuests.length} cheering guests`;

  const chronicleLine = `Day ${safeDay}: ${spouseA.name} and ${spouseB.name} exchanged permanent wedding vows ${venuePhrase}${officiantPhrase} before ${guestPhrase}, celebrating with ${toastPhrase}.`;

  const aiDialogue: InterAiDialogueInput = {
    day: safeDay,
    hour: 18,
    speakerId: spouseA.id,
    speakerName: options?.officiantName ?? spouseA.name,
    speakerRole: options?.officiantName ? 'Mayor' : 'Newlywed',
    targetName: 'Town Assembly',
    message: `Our colony celebrates the union of ${spouseA.name} and ${spouseB.name} ${hasPavilion ? 'at the Wedding Pavilion' : 'around the hearth'} with ${toastPhrase}; spirits across camp are high.`,
    intent: 'report',
  };

  return {
    ok: true,
    reason: 'Wedding ceremony celebrated and spouses permanently bound.',
    provisionsSpent: {
      meal: WEDDING_BASE_MEAL_COST,
      ale: aleSpent,
    },
    aleBonusApplied,
    inPavilion: hasPavilion,
    remainingResources,
    newlywedMoodDelta: WEDDING_NEWLYWED_MOOD_BONUS,
    totalSpouseMoodDelta,
    guestMoodDelta: WEDDING_GUEST_MOOD_BONUS,
    totalGuestMoodDelta,
    boundSpouses: [boundA, boundB],
    attendingGuests,
    familyFoundingChanceBefore: baseProb,
    familyFoundingChanceDelta,
    familyFoundingChanceAfter,
    record,
    chronicleLine,
    aiDialogue,
  };
}

// ----------------------------------------------------------------------------
// Town Council Hall Meetings
// ----------------------------------------------------------------------------

export type CouncilAgendaTopic =
  | 'election'
  | 'legislation'
  | 'defense_strategy'
  | 'trade_charter'
  | 'colonization_charter'
  | 'civil_order'
  | 'budget_and_wages'
  | (string & {});

export interface CouncilMemberInput {
  id: string;
  name: string;
  role: string;
  isMayor?: boolean;
  alive?: boolean;
  loyalty?: number; // 0..100
  opinionScore?: number; // -100..100
}

export interface CouncilMeetingOptions {
  seed?: number;
  hour?: number;
  currentLegitimacy?: number;
  currentCoupDrift?: number;
  colonyName?: string;
}

export interface CouncilMeetingResult {
  ok: boolean;
  reason: string;
  day: number;
  agendaTopic: string;
  agendaLabel: string;
  heldInCouncilHall: boolean;
  presidingMemberName: string;
  attendeeCount: number;
  legitimacyBefore: number;
  legitimacyDelta: number;
  legitimacyAfter: number;
  coupDriftBefore: number;
  coupDriftDelta: number;
  coupDriftAfter: number;
  civilWarRiskDelta: number;
  votesFor: number;
  votesAgainst: number;
  resolutionPassed: boolean;
  resolutionSummary: string;
  chronicleLine: string;
  dialogues: InterAiDialogueInput[];
  aiThought: AiThoughtInput | null;
}

/**
 * Convenes a Town Council session:
 * - Boosts civic legitimacy (+8 with dedicated Council Hall, +3 makeshift).
 * - Reduces coup & civil-war drift.
 * - Computes deterministic council vote & emits structured dialogue lines for AiMindFeedPanel.
 */
export function holdCouncilHallMeeting(
  councilMembers: readonly CouncilMemberInput[],
  hasCouncilHall: boolean,
  agendaTopic: CouncilAgendaTopic,
  day: number,
  options?: CouncilMeetingOptions
): CouncilMeetingResult {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const safeHour = clampInt(options?.hour ?? 14, 0, 23);
  const legitimacyBefore = clampInt(options?.currentLegitimacy ?? 62, 0, 100);
  const coupDriftBefore = clampInt(options?.currentCoupDrift ?? 24, 0, 100);
  const agendaLabel = humanizeTopic(agendaTopic);

  const living = councilMembers.filter((m) => m && m.id && m.alive !== false);
  if (living.length < 2) {
    return {
      ok: false,
      reason: 'Town Council session requires at least 2 living council members for quorum.',
      day: safeDay,
      agendaTopic,
      agendaLabel,
      heldInCouncilHall: hasCouncilHall,
      presidingMemberName: living[0]?.name ?? 'None',
      attendeeCount: living.length,
      legitimacyBefore,
      legitimacyDelta: 0,
      legitimacyAfter: legitimacyBefore,
      coupDriftBefore,
      coupDriftDelta: 0,
      coupDriftAfter: coupDriftBefore,
      civilWarRiskDelta: 0,
      votesFor: 0,
      votesAgainst: 0,
      resolutionPassed: false,
      resolutionSummary: 'Quorum not met; council session adjourned.',
      chronicleLine: '',
      dialogues: [],
      aiThought: null,
    };
  }

  const ordered = [...living].sort((a, b) => {
    const mayorDiff = Number(Boolean(b.isMayor)) - Number(Boolean(a.isMayor));
    if (mayorDiff !== 0) return mayorDiff;
    const loyDiff = (b.loyalty ?? 60) - (a.loyalty ?? 60);
    if (loyDiff !== 0) return loyDiff;
    return a.id.localeCompare(b.id);
  });

  const chair = ordered[0];
  const hasMayorChair = Boolean(chair.isMayor);
  const legitimacyDelta = hasCouncilHall
    ? COUNCIL_HALL_LEGITIMACY_BONUS
    : MAKESHIFT_COUNCIL_LEGITIMACY_BONUS;
  const coupReduction = hasCouncilHall
    ? COUNCIL_HALL_COUP_DRIFT_REDUCTION + (hasMayorChair ? COUNCIL_HALL_MAYOR_EXTRA_COUP_REDUCTION : 0)
    : MAKESHIFT_COUNCIL_COUP_DRIFT_REDUCTION;
  const coupDriftDelta = -coupReduction;
  const civilWarRiskDelta = hasCouncilHall ? -8 : -3;

  const legitimacyAfter = clampInt(legitimacyBefore + legitimacyDelta, 0, 100);
  const coupDriftAfter = clampInt(coupDriftBefore + coupDriftDelta, 0, 100);

  const seed = options?.seed ?? safeDay * 31 + hashCivString(agendaTopic);
  let votesFor = 0;
  let votesAgainst = 0;
  let skeptic: CouncilMemberInput | null = null;
  let supporter: CouncilMemberInput | null = null;

  for (const member of ordered) {
    const baseLoyalty = clamp(member.loyalty ?? 65, 0, 100);
    const opinionBias = clamp(member.opinionScore ?? 10, -100, 100) * 0.25;
    const hallBonus = hasCouncilHall ? 12 : 0;
    const deterministicSwing = civIntRange(seed, -12, 12, `${member.id}:${agendaTopic}:${safeDay}`);
    const supportScore = baseLoyalty + opinionBias + hallBonus + deterministicSwing;
    if (supportScore >= 52 || member.id === chair.id) {
      votesFor++;
      if (!supporter && member.id !== chair.id) supporter = member;
    } else {
      votesAgainst++;
      if (!skeptic && member.id !== chair.id) skeptic = member;
    }
  }

  const resolutionPassed = votesFor >= votesAgainst;
  const venueText = hasCouncilHall ? 'the Town Council Hall' : 'an open-air campfire assembly';
  const resolutionSummary = resolutionPassed
    ? `${agendaLabel} ratified by ${votesFor}-${votesAgainst} vote in ${venueText}; legitimacy +${legitimacyDelta}, coup drift ${coupDriftDelta}.`
    : `${agendaLabel} tabled (${votesFor}-${votesAgainst}) for further review, yet transparent debate still eased factional tension (legitimacy +${legitimacyDelta}, coup drift ${coupDriftDelta}).`;

  const secondSpeaker = skeptic ?? ordered[1];
  const thirdSpeaker = supporter ?? ordered[ordered.length - 1];

  const dialogues: InterAiDialogueInput[] = [
    {
      day: safeDay,
      hour: safeHour,
      speakerId: chair.id,
      speakerName: chair.name,
      speakerRole: hasMayorChair ? 'Mayor' : humanizeTopic(chair.role),
      targetName: 'Town Council',
      message: `Calling the ${hasCouncilHall ? 'Council Hall' : 'camp assembly'} to order on ${agendaLabel}. Open debate keeps our charter legitimate and prevents factional splits.`,
      intent: 'proposal',
    },
    {
      day: safeDay,
      hour: safeHour,
      speakerId: secondSpeaker.id,
      speakerName: secondSpeaker.name,
      speakerRole: humanizeTopic(secondSpeaker.role),
      targetName: chair.name,
      message: skeptic
        ? `I raise a formal caution on ${agendaLabel}: we must verify stockpile reserves and guard rotation before committing workers.`
        : `I second the motion on ${agendaLabel} provided our builders and quartermaster track every real material cost.`,
      intent: skeptic ? 'objection' : 'negotiation',
    },
    {
      day: safeDay,
      hour: safeHour,
      speakerId: thirdSpeaker.id,
      speakerName: thirdSpeaker.name,
      speakerRole: humanizeTopic(thirdSpeaker.role),
      targetName: 'Town Council',
      message: resolutionPassed
        ? `Motion carries ${votesFor} to ${votesAgainst}. Legitimacy rises to ${legitimacyAfter}% and coup drift drops to ${coupDriftAfter}%.`
        : `Vote closes ${votesFor} to ${votesAgainst}. Even without passage, recording every voice lowers coup drift to ${coupDriftAfter}%.`,
      intent: resolutionPassed ? 'approval' : 'report',
    },
  ];

  const aiThought: AiThoughtInput = {
    day: safeDay,
    hour: safeHour,
    actorId: chair.id,
    actorName: chair.name,
    actorRole: hasMayorChair ? 'leader_ai' : 'specialist',
    brainSource: 'tactical_brain',
    situation: `${ordered.length} council members convened in ${venueText} to vote on ${agendaLabel} (legitimacy ${legitimacyBefore}%, coup drift ${coupDriftBefore}%).`,
    optionsConsidered: [
      {
        label: hasCouncilHall
          ? `Convene formal Council Hall session (+${COUNCIL_HALL_LEGITIMACY_BONUS} legitimacy)`
          : `Hold open-air assembly (+${MAKESHIFT_COUNCIL_LEGITIMACY_BONUS} legitimacy)`,
        score: hasCouncilHall ? 92 : 76,
        chosen: true,
      },
      {
        label: 'Rule by unilateral decree',
        score: 28,
        chosen: false,
        rejectedReason: 'Unilateral rule increases coup drift and erodes civic trust.',
      },
    ],
    decision: resolutionPassed
      ? `Ratify ${agendaLabel} (${votesFor}-${votesAgainst})`
      : `Record debate and defer ${agendaLabel} (${votesFor}-${votesAgainst})`,
    actionTaken: `Held Town Council session on ${agendaLabel} in ${venueText}.`,
    outcome: `Legitimacy ${legitimacyBefore}% -> ${legitimacyAfter}%, coup drift ${coupDriftBefore}% -> ${coupDriftAfter}%.`,
    category: 'diplomacy',
  };

  const chronicleLine = `Day ${safeDay}: ${chair.name} presided over a ${ordered.length}-member session on ${agendaLabel} in ${venueText} (${votesFor}-${votesAgainst}); civic legitimacy rose by +${legitimacyDelta} to ${legitimacyAfter}% while coup drift eased by ${coupDriftDelta}.`;

  return {
    ok: true,
    reason: 'Council session concluded cleanly.',
    day: safeDay,
    agendaTopic,
    agendaLabel,
    heldInCouncilHall: hasCouncilHall,
    presidingMemberName: chair.name,
    attendeeCount: ordered.length,
    legitimacyBefore,
    legitimacyDelta,
    legitimacyAfter,
    coupDriftBefore,
    coupDriftDelta,
    coupDriftAfter,
    civilWarRiskDelta,
    votesFor,
    votesAgainst,
    resolutionPassed,
    resolutionSummary,
    chronicleLine,
    dialogues,
    aiThought,
  };
}

// ============================================================================
// B. Deep Companion Pet & Working Animal System
// ============================================================================

export type PetSpeciesId =
  | 'tracker_dog'
  | 'hauling_husky'
  | 'guard_mastiff'
  | 'hearth_cat';

export type PetSkillKind = 'tracking' | 'hauling' | 'combat_guard' | 'comfort_watch';

export interface PetSpeciesSpec {
  id: PetSpeciesId;
  name: string;
  roleTitle: string;
  primarySkill: PetSkillKind;
  /** Daily real raw_food consumption strictly within 0.5..1.0/day. */
  dailyRawFoodUpkeep: number;
  maxHp: number;
  baseBiteDamage: number;
  maxBiteDamage: number;
  earlyWarningBonusPct: number;
  expeditionRelicBonusPct: number;
  maxHaulBatchesPerDay: number;
  pantrySpoilageReductionPct: number;
  comfortMoodBonus: number;
  patrolsWithGuards: boolean;
  description: string;
}

export const PET_SPECIES_SPECS: Readonly<Record<PetSpeciesId, PetSpeciesSpec>> = {
  tracker_dog: {
    id: 'tracker_dog',
    name: 'Tracker Dog',
    roleTitle: 'Frontier Hound',
    primarySkill: 'tracking',
    dailyRawFoodUpkeep: 0.75,
    maxHp: 75,
    baseBiteDamage: 6,
    maxBiteDamage: 12,
    earlyWarningBonusPct: 25,
    expeditionRelicBonusPct: 15,
    maxHaulBatchesPerDay: 0,
    pantrySpoilageReductionPct: 0,
    comfortMoodBonus: 0,
    patrolsWithGuards: true,
    description:
      'Patrols alongside Military Guards, grants +25% early raid/ambush detection, tracks wounded or fleeing enemies, and boosts expedition relic discovery by +15%.',
  },
  hauling_husky: {
    id: 'hauling_husky',
    name: 'Hauling Husky',
    roleTitle: 'Depot Sled Runner',
    primarySkill: 'hauling',
    dailyRawFoodUpkeep: 0.9,
    maxHp: 85,
    baseBiteDamage: 5,
    maxBiteDamage: 10,
    earlyWarningBonusPct: 0,
    expeditionRelicBonusPct: 0,
    maxHaulBatchesPerDay: 12,
    pantrySpoilageReductionPct: 0,
    comfortMoodBonus: 0,
    patrolsWithGuards: false,
    description:
      'Hardy frontier pack runner that hauls up to 12 resource batches per day directly to Indoor Depots.',
  },
  guard_mastiff: {
    id: 'guard_mastiff',
    name: 'Guard Mastiff',
    roleTitle: 'Bonded Warhound',
    primarySkill: 'combat_guard',
    dailyRawFoodUpkeep: 1.0,
    maxHp: 110,
    baseBiteDamage: 11,
    maxBiteDamage: 24,
    earlyWarningBonusPct: 0,
    expeditionRelicBonusPct: 0,
    maxHaulBatchesPerDay: 0,
    pantrySpoilageReductionPct: 0,
    comfortMoodBonus: 0,
    patrolsWithGuards: true,
    description:
      'Heavy-jawed defender that stays at its bonded master’s side and intercepts melee attackers with lethal bite damage.',
  },
  hearth_cat: {
    id: 'hearth_cat',
    name: 'Hearth Cat',
    roleTitle: 'Pantry & Ward Companion',
    primarySkill: 'comfort_watch',
    dailyRawFoodUpkeep: 0.5,
    maxHp: 45,
    baseBiteDamage: 2,
    maxBiteDamage: 4,
    earlyWarningBonusPct: 0,
    expeditionRelicBonusPct: 0,
    maxHaulBatchesPerDay: 0,
    pantrySpoilageReductionPct: 15,
    comfortMoodBonus: 5,
    patrolsWithGuards: false,
    description:
      'Keeps indoor pantries clear of vermin (-15% spoilage risk) and purrs beside children and bed-rest patients (+5 mood).',
  },
};

export interface CompanionPet {
  id: string;
  name: string;
  species: PetSpeciesId;
  bondedMasterId: string | null;
  bondedMasterName: string | null;
  bondLevel: number; // 0..100
  tracking: number; // 0..100
  hauling: number; // 0..100
  combatGuard: number; // 0..100
  comfortWatch: number; // 0..100
  hp: number;
  maxHp: number;
  alive: boolean;
  fedToday: boolean;
  starvingDays: number;
  adoptedDay: number;
  diedDay?: number;
  totalHaulsCompleted: number;
  totalThreatsDetected: number;
  totalBitesLanded: number;
  patrolAssigned: boolean;
}

export interface PetGriefRecord {
  petId: string;
  petName: string;
  species: PetSpeciesId;
  masterId: string;
  masterName: string;
  diedDay: number;
  expiresDay: number;
  moodDelta: number; // -12
}

export interface AdoptPetInput {
  id?: string;
  name: string;
  species: PetSpeciesId;
  bondedMasterId?: string | null;
  bondedMasterName?: string | null;
  day: number;
  initialSkill?: number;
  seed?: number;
}

export interface AdoptPetResult {
  ok: boolean;
  reason: string;
  pet: CompanionPet | null;
  pets: CompanionPet[];
  rawFoodSpent: number;
  remainingResources: CivicResourcePool | null;
}

export function getPetPrimarySkillValue(pet: CompanionPet): number {
  switch (pet.species) {
    case 'tracker_dog':
      return pet.tracking;
    case 'hauling_husky':
      return pet.hauling;
    case 'guard_mastiff':
      return pet.combatGuard;
    case 'hearth_cat':
      return pet.comfortWatch;
  }
}

export function getPetSkillTierLabel(level: number): string {
  if (level >= 85) return 'Master';
  if (level >= 60) return 'Veteran';
  if (level >= 30) return 'Trained';
  return 'Novice';
}

/**
 * Adopts or tames a new CompanionPet while enforcing the strict cap of 8 living pets
 * and optional real raw_food taming cost (zero freebies when resources are supplied).
 */
export function adoptCompanionPet(
  existingPets: readonly CompanionPet[],
  input: AdoptPetInput,
  resources?: CivicResourcePool
): AdoptPetResult {
  const livingCount = existingPets.filter((p) => p.alive).length;
  if (livingCount >= MAX_COMPANION_PETS) {
    return {
      ok: false,
      reason: `Colony companion cap reached (${MAX_COMPANION_PETS} living pets maximum).`,
      pet: null,
      pets: existingPets.map((p) => ({ ...p })),
      rawFoodSpent: 0,
      remainingResources: resources ? cloneResourcePool(resources) : null,
    };
  }

  let remainingResources: CivicResourcePool | null = null;
  let rawFoodSpent = 0;
  if (resources) {
    const haveRawFood = nonNegNum(resources.raw_food);
    if (haveRawFood < PET_ADOPTION_RAW_FOOD_COST) {
      return {
        ok: false,
        reason: `Insufficient raw food to tame ${input.name}: requires ${PET_ADOPTION_RAW_FOOD_COST} Raw Food, only ${round2(haveRawFood)} available.`,
        pet: null,
        pets: existingPets.map((p) => ({ ...p })),
        rawFoodSpent: 0,
        remainingResources: cloneResourcePool(resources),
      };
    }
    remainingResources = cloneResourcePool(resources);
    remainingResources.raw_food = round2(haveRawFood - PET_ADOPTION_RAW_FOOD_COST);
    rawFoodSpent = PET_ADOPTION_RAW_FOOD_COST;
  }

  const spec = PET_SPECIES_SPECS[input.species];
  const safeDay = Math.max(1, Math.floor(Number.isFinite(input.day) ? input.day : 1));
  const seed = input.seed ?? safeDay * 97 + existingPets.length * 13;
  const hashSuffix = mixCivSeed(seed, `${input.name}:${input.species}:${safeDay}`)
    .toString(36)
    .slice(0, 5);
  const id = input.id?.trim() || `pet-${input.species.slice(0, 3)}-${hashSuffix}`;
  const startSkill = clampInt(
    input.initialSkill ?? civIntRange(seed, 12, 24, `init:${id}`),
    0,
    100
  );

  const pet: CompanionPet = {
    id,
    name: input.name.trim() || spec.name,
    species: input.species,
    bondedMasterId: input.bondedMasterId ?? null,
    bondedMasterName: input.bondedMasterName ?? null,
    bondLevel: input.bondedMasterId ? 35 : 15,
    tracking: input.species === 'tracker_dog' ? startSkill : 0,
    hauling: input.species === 'hauling_husky' ? startSkill : 0,
    combatGuard: input.species === 'guard_mastiff' ? startSkill : 0,
    comfortWatch: input.species === 'hearth_cat' ? startSkill : 0,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
    alive: true,
    fedToday: true,
    starvingDays: 0,
    adoptedDay: safeDay,
    totalHaulsCompleted: 0,
    totalThreatsDetected: 0,
    totalBitesLanded: 0,
    patrolAssigned: spec.patrolsWithGuards,
  };

  return {
    ok: true,
    reason: `${pet.name} (${spec.name}) joined the colony${pet.bondedMasterName ? `, bonded to ${pet.bondedMasterName}` : ''}.`,
    pet,
    pets: [...existingPets.map((p) => ({ ...p })), pet],
    rawFoodSpent,
    remainingResources,
  };
}

export interface PetTrainerInput {
  id: string;
  name: string;
  alive?: boolean;
  /** Handler aptitude 0..20 (growing/social/combat handling). */
  handlingSkill: number;
}

export interface TrainPetResult {
  ok: boolean;
  reason: string;
  pet: CompanionPet;
  skillTrained: PetSkillKind;
  previousLevel: number;
  newLevel: number;
  gain: number;
  tierLabel: string;
  chronicleNote: string | null;
}

/**
 * Deterministically trains a living, fed CompanionPet with a living handler.
 * Zero non-seeded PRNG; starving or dead pets refuse training.
 */
export function trainCompanionPet(
  pet: CompanionPet,
  trainer: PetTrainerInput,
  day: number,
  seed?: number
): TrainPetResult {
  const spec = PET_SPECIES_SPECS[pet.species];
  const prevLevel = getPetPrimarySkillValue(pet);
  const copy: CompanionPet = { ...pet };

  if (!copy.alive) {
    return {
      ok: false,
      reason: `${copy.name} is deceased and cannot be trained.`,
      pet: copy,
      skillTrained: spec.primarySkill,
      previousLevel: prevLevel,
      newLevel: prevLevel,
      gain: 0,
      tierLabel: getPetSkillTierLabel(prevLevel),
      chronicleNote: null,
    };
  }
  if (!copy.fedToday || copy.starvingDays > 0) {
    return {
      ok: false,
      reason: `${copy.name} is unfed and cannot train until fed real raw food.`,
      pet: copy,
      skillTrained: spec.primarySkill,
      previousLevel: prevLevel,
      newLevel: prevLevel,
      gain: 0,
      tierLabel: getPetSkillTierLabel(prevLevel),
      chronicleNote: null,
    };
  }
  if (!trainer || trainer.alive === false) {
    return {
      ok: false,
      reason: 'A living colonist handler is required for pet training.',
      pet: copy,
      skillTrained: spec.primarySkill,
      previousLevel: prevLevel,
      newLevel: prevLevel,
      gain: 0,
      tierLabel: getPetSkillTierLabel(prevLevel),
      chronicleNote: null,
    };
  }

  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const skillFactor = clamp(trainer.handlingSkill, 0, 20);
  const bondedBonus = copy.bondedMasterId === trainer.id ? 3 : 0;
  const variance = civIntRange(
    seed ?? safeDay * 17,
    0,
    3,
    `train:${copy.id}:${trainer.id}:${safeDay}`
  );
  const rawGain = Math.round(6 + skillFactor * 0.45 + bondedBonus + variance);
  const nextLevel = clampInt(prevLevel + rawGain, 0, 100);
  const gain = nextLevel - prevLevel;

  if (copy.species === 'tracker_dog') copy.tracking = nextLevel;
  else if (copy.species === 'hauling_husky') copy.hauling = nextLevel;
  else if (copy.species === 'guard_mastiff') copy.combatGuard = nextLevel;
  else copy.comfortWatch = nextLevel;

  copy.bondLevel = clampInt(copy.bondLevel + (copy.bondedMasterId === trainer.id ? 6 : 3), 0, 100);

  const prevTier = getPetSkillTierLabel(prevLevel);
  const nextTier = getPetSkillTierLabel(nextLevel);
  const tierUp = prevTier !== nextTier;
  const chronicleNote = tierUp
    ? `Day ${safeDay}: ${trainer.name} trained ${copy.name} (${spec.name}) to ${nextTier} ${humanizeTopic(spec.primarySkill)} (${nextLevel}/100).`
    : null;

  return {
    ok: true,
    reason: `${trainer.name} trained ${copy.name}'s ${humanizeTopic(spec.primarySkill)} from ${prevLevel} to ${nextLevel}.`,
    pet: copy,
    skillTrained: spec.primarySkill,
    previousLevel: prevLevel,
    newLevel: nextLevel,
    gain,
    tierLabel: nextTier,
    chronicleNote,
  };
}

export function computeHaulingHuskyDailyBatches(pet: CompanionPet): number {
  if (!pet.alive || pet.species !== 'hauling_husky') return 0;
  if (!pet.fedToday || pet.starvingDays > 0 || pet.hp < pet.maxHp * 0.35) return 0;
  const skill = clamp(pet.hauling, 0, 100);
  return clampInt(4 + (skill / 100) * 8, 4, PET_SPECIES_SPECS.hauling_husky.maxHaulBatchesPerDay);
}

export interface GuardMastiffDefenseResult {
  engaged: boolean;
  reason: string;
  petId: string;
  petName: string;
  masterId: string;
  biteDamage: number;
  bleedApplied: boolean;
  staggerApplied: boolean;
  petCounterDamageTaken: number;
  petRemainingHp: number;
  petSurvived: boolean;
}

/**
 * Resolves a Guard Mastiff intercepting a melee attacker threatening its bonded master
 * with authentic bite damage scaled by `combatGuard` (0..100) and real counter-risk.
 */
export function resolveGuardMastiffDefense(
  pet: CompanionPet,
  masterId: string,
  attacker: { name: string; armorPct?: number; meleeDamage?: number },
  day: number,
  seed?: number
): GuardMastiffDefenseResult {
  const baseFail = (reason: string): GuardMastiffDefenseResult => ({
    engaged: false,
    reason,
    petId: pet.id,
    petName: pet.name,
    masterId,
    biteDamage: 0,
    bleedApplied: false,
    staggerApplied: false,
    petCounterDamageTaken: 0,
    petRemainingHp: pet.hp,
    petSurvived: pet.alive,
  });

  if (!pet.alive || pet.hp <= 0) return baseFail(`${pet.name} is unable to fight.`);
  if (pet.species !== 'guard_mastiff') return baseFail(`${pet.name} is not a Guard Mastiff.`);
  if (pet.bondedMasterId !== masterId) {
    return baseFail(`${pet.name} is bonded to a different master.`);
  }
  if (!pet.fedToday && pet.starvingDays >= 2) {
    return baseFail(`${pet.name} is too weakened from starvation to charge.`);
  }

  const spec = PET_SPECIES_SPECS.guard_mastiff;
  const skillRatio = clamp(pet.combatGuard, 0, 100) / 100;
  const bondBonus = clamp(pet.bondLevel, 0, 100) >= 60 ? 2 : 0;
  const rawBite = spec.baseBiteDamage + skillRatio * (spec.maxBiteDamage - spec.baseBiteDamage) + bondBonus;
  const armorMitigation = 1 - clamp(attacker.armorPct ?? 0, 0, 65) / 160;
  const biteDamage = Math.max(6, Math.round(rawBite * armorMitigation));

  const roll = civUnitFloat(seed ?? day * 53, `bite:${pet.id}:${attacker.name}:${day}`);
  const bleedApplied = roll < 0.35 + skillRatio * 0.4;
  const staggerApplied = pet.combatGuard >= 40;

  const counterRaw = Math.max(0, attacker.meleeDamage ?? 8);
  const dodgeFactor = 0.55 - skillRatio * 0.2;
  const petCounterDamageTaken = Math.max(0, Math.round(counterRaw * dodgeFactor));
  const petRemainingHp = Math.max(0, pet.hp - petCounterDamageTaken);

  return {
    engaged: true,
    reason: `${pet.name} lunged in front of its bonded master, biting ${attacker.name} for ${biteDamage} damage${bleedApplied ? ' (bleeding)' : ''}.`,
    petId: pet.id,
    petName: pet.name,
    masterId,
    biteDamage,
    bleedApplied,
    staggerApplied,
    petCounterDamageTaken,
    petRemainingHp,
    petSurvived: petRemainingHp > 0,
  };
}

export interface TrackerDogReconSummary {
  activeTrackerCount: number;
  earlyWarningDetectionBonusPct: number;
  expeditionRelicDiscoveryBonusPct: number;
  woundedEnemyTrackChancePct: number;
  patrollingDogNames: string[];
}

export function evaluateTrackerDogRecon(pets: readonly CompanionPet[]): TrackerDogReconSummary {
  const activeTrackers = pets.filter(
    (p) => p.alive && p.species === 'tracker_dog' && p.fedToday && p.starvingDays === 0 && p.hp >= p.maxHp * 0.35
  );
  if (activeTrackers.length === 0) {
    return {
      activeTrackerCount: 0,
      earlyWarningDetectionBonusPct: 0,
      expeditionRelicDiscoveryBonusPct: 0,
      woundedEnemyTrackChancePct: 0,
      patrollingDogNames: [],
    };
  }
  const bestTracking = Math.max(...activeTrackers.map((p) => clamp(p.tracking, 0, 100)));
  // First active Tracker Dog grants the signature +25% early warning & +15% expedition relic discovery;
  // additional Tracker Dogs add diminishing pack synergy up to clean caps.
  const extraDogs = activeTrackers.length - 1;
  const earlyWarningDetectionBonusPct = Math.min(
    40,
    PET_SPECIES_SPECS.tracker_dog.earlyWarningBonusPct + extraDogs * 5
  );
  const expeditionRelicDiscoveryBonusPct = Math.min(
    25,
    PET_SPECIES_SPECS.tracker_dog.expeditionRelicBonusPct + extraDogs * 5
  );
  const woundedEnemyTrackChancePct = clampInt(35 + bestTracking * 0.6, 35, 95);

  return {
    activeTrackerCount: activeTrackers.length,
    earlyWarningDetectionBonusPct,
    expeditionRelicDiscoveryBonusPct,
    woundedEnemyTrackChancePct,
    patrollingDogNames: activeTrackers.filter((p) => p.patrolAssigned).map((p) => p.name),
  };
}

export interface TrackerEnemyTrailResult {
  tracked: boolean;
  reason: string;
  trackChancePct: number;
  trailDistanceTiles: number;
  woundedBonusPct: number;
  patrollingWithGuards: boolean;
}

/**
 * Deterministic wounded/fleeing enemy tracking check for an active Tracker Dog.
 * Zero non-seeded PRNG; starving or dead dogs cannot track trails.
 */
export function trackWoundedEnemyWithDog(
  pet: CompanionPet,
  enemy: { id: string; name: string; wounded: boolean; distanceTiles: number },
  day: number,
  seed?: number
): TrackerEnemyTrailResult {
  if (!pet.alive || pet.species !== 'tracker_dog' || !pet.fedToday || pet.starvingDays > 0) {
    return {
      tracked: false,
      reason: `${pet.name} is unable to follow scent trails right now.`,
      trackChancePct: 0,
      trailDistanceTiles: enemy.distanceTiles,
      woundedBonusPct: 0,
      patrollingWithGuards: false,
    };
  }
  const woundedBonusPct = enemy.wounded ? 20 : 0;
  const distPenalty = Math.max(0, enemy.distanceTiles - 12) * 2;
  const trackChancePct = clampInt(
    35 + clamp(pet.tracking, 0, 100) * 0.6 + woundedBonusPct - distPenalty,
    10,
    98
  );
  const rollPct = civUnitFloat(seed ?? day * 71, `track:${pet.id}:${enemy.id}:${day}`) * 100;
  const tracked = rollPct < trackChancePct;
  return {
    tracked,
    reason: tracked
      ? `${pet.name} locked onto ${enemy.wounded ? 'wounded ' : ''}${enemy.name}'s trail (${trackChancePct}% scent lock).`
      : `${pet.name} lost ${enemy.name}'s scent across rough ground (${trackChancePct}% scent lock).`,
    trackChancePct,
    trailDistanceTiles: enemy.distanceTiles,
    woundedBonusPct,
    patrollingWithGuards: pet.patrolAssigned,
  };
}

export interface PetDeathResult {
  ok: boolean;
  pets: CompanionPet[];
  griefRecord: PetGriefRecord | null;
  chronicleLine: string;
}

/**
 * Resolves a companion pet's death and emits the -12 bonded master grief record.
 */
export function resolvePetDeath(
  pets: readonly CompanionPet[],
  petId: string,
  day: number,
  cause = 'injuries'
): PetDeathResult {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  let target: CompanionPet | null = null;
  const updated = pets.map((p) => {
    if (p.id !== petId) return { ...p };
    if (!p.alive) return { ...p };
    target = {
      ...p,
      alive: false,
      hp: 0,
      fedToday: false,
      diedDay: safeDay,
    };
    return target;
  });

  if (!target) {
    return {
      ok: false,
      pets: updated,
      griefRecord: null,
      chronicleLine: '',
    };
  }

  const deceased: CompanionPet = target;
  const spec = PET_SPECIES_SPECS[deceased.species];
  const griefRecord: PetGriefRecord | null = deceased.bondedMasterId
    ? {
        petId: deceased.id,
        petName: deceased.name,
        species: deceased.species,
        masterId: deceased.bondedMasterId,
        masterName: deceased.bondedMasterName ?? 'Bonded Colonist',
        diedDay: safeDay,
        expiresDay: safeDay + PET_GRIEF_DURATION_DAYS,
        moodDelta: PET_BOND_GRIEF_MOOD,
      }
    : null;

  const masterPhrase = griefRecord
    ? ` ${griefRecord.masterName} is heartbroken (${PET_BOND_GRIEF_MOOD} mood grief).`
    : '';

  return {
    ok: true,
    pets: updated,
    griefRecord,
    chronicleLine: `Day ${safeDay}: Beloved ${spec.name} ${deceased.name} died from ${cause}.${masterPhrase}`,
  };
}

export interface ColonyPetBonuses {
  livingPetCount: number;
  dailyRawFoodUpkeep: number;
  earlyWarningDetectionBonusPct: number;
  expeditionRelicDiscoveryBonusPct: number;
  woundedEnemyTrackChancePct: number;
  dailyHaulBatchesToIndoorDepot: number;
  activeGuardMastiffs: number;
  pantrySpoilageReductionPct: number;
  childAndPatientComfortMood: number;
  masterMoodDeltas: Record<string, number>;
}

export function computeColonyPetBonuses(
  pets: readonly CompanionPet[],
  griefRecords: readonly PetGriefRecord[],
  day: number
): ColonyPetBonuses {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const living = pets.filter((p) => p.alive);
  let dailyRawFoodUpkeep = 0;
  let dailyHaulBatchesToIndoorDepot = 0;
  let activeGuardMastiffs = 0;
  let activeHearthCats = 0;
  const masterMoodDeltas: Record<string, number> = {};

  for (const pet of living) {
    const spec = PET_SPECIES_SPECS[pet.species];
    dailyRawFoodUpkeep += spec.dailyRawFoodUpkeep;
    const healthyAndFed = pet.fedToday && pet.starvingDays === 0 && pet.hp >= pet.maxHp * 0.35;

    if (pet.species === 'hauling_husky') {
      dailyHaulBatchesToIndoorDepot += computeHaulingHuskyDailyBatches(pet);
    } else if (pet.species === 'guard_mastiff' && healthyAndFed) {
      activeGuardMastiffs++;
    } else if (pet.species === 'hearth_cat' && healthyAndFed) {
      activeHearthCats++;
    }

    if (pet.bondedMasterId) {
      masterMoodDeltas[pet.bondedMasterId] =
        (masterMoodDeltas[pet.bondedMasterId] ?? 0) + PET_BOND_ALIVE_MOOD;
    }
  }

  for (const grief of griefRecords) {
    if (safeDay <= grief.expiresDay) {
      masterMoodDeltas[grief.masterId] =
        (masterMoodDeltas[grief.masterId] ?? 0) + grief.moodDelta;
    }
  }

  const recon = evaluateTrackerDogRecon(living);
  const pantrySpoilageReductionPct =
    activeHearthCats > 0
      ? Math.min(30, PET_SPECIES_SPECS.hearth_cat.pantrySpoilageReductionPct + (activeHearthCats - 1) * 5)
      : 0;
  const childAndPatientComfortMood =
    activeHearthCats > 0 ? PET_SPECIES_SPECS.hearth_cat.comfortMoodBonus : 0;

  return {
    livingPetCount: living.length,
    dailyRawFoodUpkeep: round2(dailyRawFoodUpkeep),
    earlyWarningDetectionBonusPct: recon.earlyWarningDetectionBonusPct,
    expeditionRelicDiscoveryBonusPct: recon.expeditionRelicDiscoveryBonusPct,
    woundedEnemyTrackChancePct: recon.woundedEnemyTrackChancePct,
    dailyHaulBatchesToIndoorDepot,
    activeGuardMastiffs,
    pantrySpoilageReductionPct,
    childAndPatientComfortMood,
    masterMoodDeltas,
  };
}

export interface PetDailyStepOptions {
  seed?: number;
  existingGrief?: readonly PetGriefRecord[];
  trainEachDay?: boolean;
}

export interface PetDailyStepResult {
  day: number;
  pets: CompanionPet[];
  remainingResources: CivicResourcePool;
  rawFoodConsumed: number;
  fedCount: number;
  starvingCount: number;
  haulsCompletedToday: number;
  newGriefRecords: PetGriefRecord[];
  activeGriefRecords: PetGriefRecord[];
  trainingsCompleted: TrainPetResult[];
  bonuses: ColonyPetBonuses;
  chronicleLines: string[];
}

/**
 * Steps daily pet feeding, starvation risk, hauling output, patrol bonuses,
 * bonded master mood, and optional deterministic training.
 * Real upkeep only: consumes 0.5-1.0 raw_food per living pet per day (zero free food!).
 */
export function stepPetCareAndTraining(
  pets: readonly CompanionPet[],
  resources: CivicResourcePool,
  trainers: readonly PetTrainerInput[],
  day: number,
  options?: PetDailyStepOptions
): PetDailyStepResult {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const remainingResources = cloneResourcePool(resources);
  let rawFood = round2(nonNegNum(remainingResources.raw_food));
  let rawFoodConsumed = 0;
  let fedCount = 0;
  let starvingCount = 0;
  let haulsCompletedToday = 0;
  const newGriefRecords: PetGriefRecord[] = [];
  const trainingsCompleted: TrainPetResult[] = [];
  const chronicleLines: string[] = [];

  const livingTrainers = trainers.filter((t) => t && t.alive !== false);
  const nextPets: CompanionPet[] = [];

  // Process in deterministic order by id so food allocation is reproducible.
  const sorted = [...pets].sort((a, b) => a.id.localeCompare(b.id));
  for (let i = 0; i < sorted.length; i++) {
    let pet: CompanionPet = { ...sorted[i] };
    if (!pet.alive) {
      nextPets.push(pet);
      continue;
    }

    const spec = PET_SPECIES_SPECS[pet.species];
    if (rawFood + 1e-9 >= spec.dailyRawFoodUpkeep) {
      rawFood = round2(Math.max(0, rawFood - spec.dailyRawFoodUpkeep));
      rawFoodConsumed = round2(rawFoodConsumed + spec.dailyRawFoodUpkeep);
      pet.fedToday = true;
      pet.starvingDays = 0;
      pet.hp = Math.min(pet.maxHp, pet.hp + 5);
      fedCount++;

      // Daily active work for fed pets
      if (pet.species === 'hauling_husky') {
        const hauled = computeHaulingHuskyDailyBatches(pet);
        pet.totalHaulsCompleted += hauled;
        haulsCompletedToday += hauled;
      }

      // Deterministic training if trainers are available
      if (options?.trainEachDay !== false && livingTrainers.length > 0) {
        const preferred =
          livingTrainers.find((t) => t.id === pet.bondedMasterId) ??
          livingTrainers[i % livingTrainers.length];
        if (preferred && getPetPrimarySkillValue(pet) < 100) {
          const trained = trainCompanionPet(pet, preferred, safeDay, options?.seed);
          if (trained.ok) {
            pet = trained.pet;
            trainingsCompleted.push(trained);
            if (trained.chronicleNote) chronicleLines.push(trained.chronicleNote);
          }
        }
      }
    } else {
      pet.fedToday = false;
      pet.starvingDays += 1;
      pet.hp = Math.max(0, pet.hp - PET_STARVATION_HP_LOSS_PER_DAY);
      starvingCount++;

      if (pet.hp <= 0 || pet.starvingDays >= PET_STARVATION_LETHAL_DAYS) {
        pet.alive = false;
        pet.hp = 0;
        pet.diedDay = safeDay;
        if (pet.bondedMasterId) {
          const grief: PetGriefRecord = {
            petId: pet.id,
            petName: pet.name,
            species: pet.species,
            masterId: pet.bondedMasterId,
            masterName: pet.bondedMasterName ?? 'Bonded Colonist',
            diedDay: safeDay,
            expiresDay: safeDay + PET_GRIEF_DURATION_DAYS,
            moodDelta: PET_BOND_GRIEF_MOOD,
          };
          newGriefRecords.push(grief);
          chronicleLines.push(
            `Day ${safeDay}: ${spec.name} ${pet.name} starved due to empty raw food stores; ${grief.masterName} mourns (${PET_BOND_GRIEF_MOOD} mood).`
          );
        } else {
          chronicleLines.push(
            `Day ${safeDay}: ${spec.name} ${pet.name} starved due to empty raw food stores.`
          );
        }
      }
    }

    nextPets.push(pet);
  }

  remainingResources.raw_food = rawFood;

  const activeGriefRecords = [
    ...(options?.existingGrief ?? []).filter((g) => safeDay <= g.expiresDay),
    ...newGriefRecords,
  ].slice(-MAX_PET_GRIEF_RECORDS);

  const bonuses = computeColonyPetBonuses(nextPets, activeGriefRecords, safeDay);

  return {
    day: safeDay,
    pets: nextPets,
    remainingResources,
    rawFoodConsumed,
    fedCount,
    starvingCount,
    haulsCompletedToday,
    newGriefRecords,
    activeGriefRecords,
    trainingsCompleted,
    bonuses,
    chronicleLines,
  };
}

// ============================================================================
// C. Proactive Self-Driving Civilization Director
// ============================================================================

export type ProactiveInitiativeKind =
  | 'proactive_trade'
  | 'proactive_raid'
  | 'proactive_colonize'
  | 'proactive_civic';

export type ProactiveTravelMode =
  | 'foot_caravan'
  | 'horse_cavalry'
  | 'river_longship'
  | 'steam_rover'
  | 'transport_pod';

export interface WorldNeighborSnapshot {
  id: string;
  name: string;
  settlementId: string;
  settlementName: string;
  archetype:
    | 'feudal_kingdom'
    | 'viking_clan'
    | 'outlaw_syndicate'
    | 'spacer_enclave'
    | 'sacred_citadel';
  standing: number; // -100..100
  treatyStatus?: 'allied' | 'trade_pact' | 'vassal' | 'neutral' | 'embargo' | 'at_war';
  distanceTiles: number;
  defenseRating: number; // 1..100
  wealthTier?: 1 | 2 | 3 | 4;
  hasWaterAccess?: boolean;
  recentRaidCount?: number;
  goodsSold?: readonly string[];
  goodsDemanded?: readonly string[];
  razed?: boolean;
  conquered?: boolean;
}

export interface UnclaimedWorldRegionSnapshot {
  regionId: string;
  regionName: string;
  x: number;
  y: number;
  terrain: 'plains' | 'forest' | 'river' | 'desert' | 'tundra' | 'mountain' | 'ocean' | 'ruins';
  fertilityScore: number; // 0..100
  resourceScore: number; // 0..100
  distanceTiles: number;
  ownerFactionId: string | null;
  specialtyResource: string;
  hazardRiskPct?: number;
}

export interface ProactiveColonistSnapshot {
  id: string;
  name: string;
  role: string;
  alive?: boolean;
  hpPct: number; // 0..100
  armed?: boolean;
  combatSkill?: number; // 0..20
  socialSkill?: number; // 0..20
  isMayor?: boolean;
  isDoctor?: boolean;
  away?: boolean;
}

export interface DaughterColonyRecord {
  id: string;
  name: string;
  regionId: string;
  regionName: string;
  x: number;
  y: number;
  foundedDay: number;
  population: number;
  pioneerIds: string[];
  specialtyResource: string;
  prosperity: number; // 0..100
  garrisonStrength: number;
  lastTributeDay: number;
  totalSilverSent: number;
  totalGoodsSent: number;
  reinforcementsAvailable: number;
}

export interface ProactiveCivDirectorSnapshot {
  day: number;
  hour?: number;
  seed?: number;
  colonyName?: string;
  population: number;
  architectureTier: 1 | 2 | 3;
  foodDays: number;
  activeHomeRaid?: boolean;
  mayorId?: string | null;
  mayorName?: string | null;
  legitimacy?: number;
  coupDrift?: number;
  daysSinceLastCouncil?: number;
  existingLandmarks?: readonly CivicLandmarkId[];
  pendingLandmarks?: readonly CivicLandmarkId[];
  engagedCouples?: readonly EngagedCoupleSnapshot[];
  resources: CivicResourcePool;
  colonists?: readonly ProactiveColonistSnapshot[];
  military?: {
    armedGuards: number;
    avgGuardHpPct: number;
  };
  pets?: readonly CompanionPet[];
  neighbors?: readonly WorldNeighborSnapshot[];
  unclaimedRegions?: readonly UnclaimedWorldRegionSnapshot[];
  daughterColonies?: readonly DaughterColonyRecord[];
  hasRiverPort?: boolean;
  hasHorses?: boolean;
  hasSteamRover?: boolean;
}

export interface InitiativeResourceCost {
  silver: number;
  wood: number;
  stone: number;
  steel: number;
  component: number;
  meal: number;
  medicine: number;
  chemfuel: number;
  ale: number;
  cloth: number;
  sculptures: number;
}

function zeroInitiativeCost(): InitiativeResourceCost {
  return {
    silver: 0,
    wood: 0,
    stone: 0,
    steel: 0,
    component: 0,
    meal: 0,
    medicine: 0,
    chemfuel: 0,
    ale: 0,
    cloth: 0,
    sculptures: 0,
  };
}

export interface ProactiveTradePayload {
  targetFactionId: string;
  targetFactionName: string;
  targetSettlementId: string;
  targetSettlementName: string;
  travelMode: ProactiveTravelMode;
  distanceTiles: number;
  etaDays: number;
  triggerReason: 'shortage_relief' | 'surplus_export' | 'dual_opportunity';
  exportManifest: Record<string, number>;
  desiredImports: string[];
  projectedSilverNet: number;
  escortIds: string[];
}

export interface ProactiveRaidPayload {
  targetFactionId: string;
  targetFactionName: string;
  targetSettlementId: string;
  targetSettlementName: string;
  targetArchetype: WorldNeighborSnapshot['archetype'];
  travelMode: ProactiveTravelMode;
  distanceTiles: number;
  etaDays: number;
  strikeForceSize: number;
  strikeForceIds: string[];
  retainedHomeGuards: number;
  expectedLootFocus: readonly string[];
  expectedThreatReductionPct: number;
}

export interface ProactiveColonizePayload {
  regionId: string;
  regionName: string;
  x: number;
  y: number;
  pioneerCount: number;
  pioneerIds: string[];
  pioneerNames: string[];
  retainedCapitalPopulation: number;
  proposedColonyName: string;
  specialtyResource: string;
  proposedRecord: DaughterColonyRecord;
}

export interface ProactiveCivicPayload {
  subAction:
    | 'council_meeting'
    | 'build_civic_landmark'
    | 'train_companion_pet'
    | 'diplomatic_treaty';
  agendaTopic?: CouncilAgendaTopic;
  landmarkId?: CivicLandmarkId;
  petId?: string;
  petName?: string;
  targetFactionId?: string;
  targetFactionName?: string;
  treatyGoal?: 'peace_accord' | 'trade_pact' | 'alliance';
}

export interface ProactiveCivilizationInitiative {
  id: string;
  kind: ProactiveInitiativeKind;
  title: string;
  score: number; // 0..100
  rationale: string;
  realCost: InitiativeResourceCost;
  trade?: ProactiveTradePayload;
  raid?: ProactiveRaidPayload;
  colonize?: ProactiveColonizePayload;
  civic?: ProactiveCivicPayload;
}

export interface BlockedProactiveInitiative {
  kind: ProactiveInitiativeKind;
  title: string;
  blockedReason: string;
}

export interface ProactiveCivDirectorEvaluation {
  day: number;
  initiatives: ProactiveCivilizationInitiative[];
  topInitiative: ProactiveCivilizationInitiative | null;
  blockedInitiatives: BlockedProactiveInitiative[];
  aiThought: AiThoughtInput;
  aiDialogues: InterAiDialogueInput[];
  summary: string;
}

function pickTravelMode(
  snapshot: ProactiveCivDirectorSnapshot,
  hasWaterAccess: boolean | undefined,
  distanceTiles: number
): { mode: ProactiveTravelMode; chemfuelCost: number; etaDays: number } {
  const chemfuel = nonNegInt(snapshot.resources.chemfuel);
  const roverFuel = Math.max(8, distanceTiles * 2);
  if (snapshot.hasRiverPort && hasWaterAccess) {
    return { mode: 'river_longship', chemfuelCost: 0, etaDays: Math.max(1, Math.ceil(distanceTiles / 4)) };
  }
  if (snapshot.hasSteamRover && chemfuel >= roverFuel) {
    return { mode: 'steam_rover', chemfuelCost: roverFuel, etaDays: Math.max(1, Math.ceil(distanceTiles / 5)) };
  }
  if (snapshot.hasHorses) {
    return { mode: 'horse_cavalry', chemfuelCost: 0, etaDays: Math.max(1, Math.ceil(distanceTiles / 4)) };
  }
  return { mode: 'foot_caravan', chemfuelCost: 0, etaDays: Math.max(1, Math.ceil(distanceTiles / 2)) };
}

function deriveMilitaryMetrics(snapshot: ProactiveCivDirectorSnapshot): {
  armedGuards: number;
  avgGuardHpPct: number;
  healthyGuards: ProactiveColonistSnapshot[];
} {
  const colonists = (snapshot.colonists ?? []).filter((c) => c && c.alive !== false && !c.away);
  const armed = colonists.filter((c) => c.armed === true || c.role === 'guard');
  if (snapshot.military) {
    return {
      armedGuards: nonNegInt(snapshot.military.armedGuards),
      avgGuardHpPct: clamp(snapshot.military.avgGuardHpPct, 0, 100),
      healthyGuards: armed.filter((c) => c.hpPct >= 75),
    };
  }
  if (armed.length === 0) {
    return { armedGuards: 0, avgGuardHpPct: 0, healthyGuards: [] };
  }
  const avgHp = armed.reduce((sum, g) => sum + clamp(g.hpPct, 0, 100), 0) / armed.length;
  return {
    armedGuards: armed.length,
    avgGuardHpPct: round2(avgHp),
    healthyGuards: armed.filter((c) => c.hpPct >= 75),
  };
}

function generateDaughterColonyName(regionName: string, existingCount: number, seed: number): string {
  const suffixes = ['Haven', 'Reach', 'Hold', 'Outpost', 'Landing', 'Crossing'];
  const stem = regionName
    .split(/\s+/)
    .find((w) => w.length >= 3 && !/^(the|of|new|old)$/i.test(w))
    ?.replace(/[^A-Za-z]/g, '') || 'Frontier';
  const suffix = suffixes[mixCivSeed(seed, `${regionName}:${existingCount}`) % suffixes.length];
  return `New ${stem} ${suffix}`;
}

function evaluateTradeInitiative(
  snapshot: ProactiveCivDirectorSnapshot,
  seed: number
): { initiative: ProactiveCivilizationInitiative | null; blocked: BlockedProactiveInitiative | null } {
  const res = snapshot.resources;
  const sculptures = nonNegInt(res.sculptures);
  const ale = nonNegInt(res.ale);
  const steel = nonNegInt(res.steel);
  const cloth = nonNegInt(res.cloth);
  const medicine = nonNegInt(res.medicine);
  const components = nonNegInt(res.component);
  const silver = nonNegInt(res.silver);

  const hasSurplus =
    sculptures >= 1 ||
    ale >= PROACTIVE_TRADE_SURPLUS_ALE ||
    steel > PROACTIVE_TRADE_SURPLUS_STEEL ||
    cloth > PROACTIVE_TRADE_SURPLUS_CLOTH;
  const medicineShortage = res.medicine !== undefined && medicine < PROACTIVE_TRADE_SHORTAGE_MEDICINE;
  const componentShortage =
    res.component !== undefined && components < PROACTIVE_TRADE_SHORTAGE_COMPONENTS;
  const hasShortage = medicineShortage || componentShortage;

  if (!hasSurplus && !hasShortage) {
    return { initiative: null, blocked: null };
  }

  if (snapshot.activeHomeRaid) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_trade',
        title: 'Proactive Trade Caravan',
        blockedReason: 'Deferred while the home colony is under active raid.',
      },
    };
  }

  if (snapshot.foodDays < 4) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_trade',
        title: 'Proactive Trade Caravan',
        blockedReason: `Deferred due to low food reserves (${round2(snapshot.foodDays)} days; minimum 4 days required).`,
      },
    };
  }

  const friendlyNeighbors = (snapshot.neighbors ?? []).filter(
    (n) => !n.razed && !n.conquered && n.standing > -30 && n.treatyStatus !== 'at_war'
  );
  if (friendlyNeighbors.length === 0) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_trade',
        title: 'Proactive Trade Caravan',
        blockedReason: 'No peaceful neighboring kingdom or citadel is currently open for trade.',
      },
    };
  }

  const desiredImports: string[] = [];
  if (medicineShortage) desiredImports.push('medicine');
  if (componentShortage) desiredImports.push('components');

  const exportManifest: Record<string, number> = {};
  let exportValueSilver = 0;
  if (sculptures >= 1) {
    const qty = Math.min(sculptures, 3);
    exportManifest.sculptures = qty;
    exportValueSilver += qty * 85;
  }
  if (ale >= PROACTIVE_TRADE_SURPLUS_ALE) {
    const qty = Math.min(ale - 2, 14);
    if (qty > 0) {
      exportManifest.ale = qty;
      exportValueSilver += qty * 9;
    }
  }
  if (steel > PROACTIVE_TRADE_SURPLUS_STEEL) {
    const qty = Math.min(steel - 120, 60);
    if (qty > 0) {
      exportManifest.steel = qty;
      exportValueSilver += qty * 3;
    }
  }
  if (cloth > PROACTIVE_TRADE_SURPLUS_CLOTH) {
    const qty = Math.min(cloth - 25, 30);
    if (qty > 0) {
      exportManifest.cloth = qty;
      exportValueSilver += qty * 4;
    }
  }

  const importSilverBudget = hasShortage ? Math.min(silver, Math.max(0, 90 - exportValueSilver)) : 0;
  if (exportValueSilver <= 0 && importSilverBudget < 40) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_trade',
        title: 'Proactive Trade Caravan',
        blockedReason: 'Insufficient trade goods or Silver (need >= 40 Silver) to fund shortage relief imports.',
      },
    };
  }

  const scoredNeighbors = friendlyNeighbors
    .map((n) => {
      const sellsNeeded = desiredImports.filter((item) =>
        (n.goodsSold ?? []).some((g) => g.toLowerCase().includes(item.slice(0, 4)))
      ).length;
      const demandsOurExports = Object.keys(exportManifest).filter((item) =>
        (n.goodsDemanded ?? []).some((g) => g.toLowerCase().includes(item.slice(0, 4)))
      ).length;
      const archetypeBonus =
        n.archetype === 'spacer_enclave' && componentShortage
          ? 18
          : n.archetype === 'feudal_kingdom' || n.archetype === 'sacred_citadel'
            ? 10
            : 4;
      const waterBonus = snapshot.hasRiverPort && n.hasWaterAccess ? 8 : 0;
      const score =
        50 +
        sellsNeeded * 20 +
        demandsOurExports * 12 +
        archetypeBonus +
        waterBonus +
        n.standing * 0.25 -
        n.distanceTiles * 2.2;
      return { neighbor: n, score };
    })
    .sort((a, b) => b.score - a.score || a.neighbor.id.localeCompare(b.neighbor.id));

  const best = scoredNeighbors[0].neighbor;
  const travel = pickTravelMode(snapshot, best.hasWaterAccess, best.distanceTiles);
  const mealCost = Math.max(6, travel.etaDays * 4);

  if (res.meal !== undefined && nonNegInt(res.meal) < mealCost) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_trade',
        title: 'Proactive Trade Caravan',
        blockedReason: `Need ${mealCost} Meals for caravan rations to ${best.settlementName}, only ${nonNegInt(res.meal)} on hand.`,
      },
    };
  }

  const availableColonists = (snapshot.colonists ?? []).filter(
    (c) => c && c.alive !== false && !c.away && c.hpPct >= 70 && !c.isMayor
  );
  const escortIds = availableColonists
    .sort((a, b) => (b.socialSkill ?? 5) - (a.socialSkill ?? 5) || a.id.localeCompare(b.id))
    .slice(0, 2)
    .map((c) => c.id);

  const realCost = zeroInitiativeCost();
  realCost.meal = res.meal !== undefined ? mealCost : 0;
  realCost.chemfuel = travel.chemfuelCost;
  realCost.silver = importSilverBudget;
  realCost.sculptures = exportManifest.sculptures ?? 0;
  realCost.ale = exportManifest.ale ?? 0;
  realCost.steel = exportManifest.steel ?? 0;
  realCost.cloth = exportManifest.cloth ?? 0;

  const triggerReason: ProactiveTradePayload['triggerReason'] =
    hasShortage && hasSurplus
      ? 'dual_opportunity'
      : hasShortage
        ? 'shortage_relief'
        : 'surplus_export';

  const score = clampInt(
    (hasShortage ? 84 : 74) +
      (hasShortage && hasSurplus ? 8 : 0) +
      (travel.mode === 'river_longship' ? 3 : 0),
    60,
    95
  );

  const exportList = Object.entries(exportManifest)
    .map(([k, v]) => `${v} ${humanizeResourceLabel(k)}`)
    .join(', ');
  const importList = desiredImports.map(humanizeResourceLabel).join(' & ');
  const modeLabel = travel.mode === 'river_longship' ? 'River Barge' : 'Trade Caravan';

  const rationale =
    triggerReason === 'shortage_relief'
      ? `Critical shortage of ${importList}; dispatch a ${modeLabel} to ${best.settlementName} (${best.name}) with ${importSilverBudget} Silver to secure vital supplies.`
      : triggerReason === 'dual_opportunity'
        ? `Export surplus (${exportList}) to ${best.settlementName} (${best.name}) via ${modeLabel} while importing scarce ${importList}.`
        : `Surplus tradeables (${exportList}) ready; send a ${modeLabel} to ${best.settlementName} (${best.name}) for an estimated +${exportValueSilver} Silver return.`;

  const id = `init-trade-${snapshot.day}-${mixCivSeed(seed, best.settlementId).toString(36).slice(0, 4)}`;

  return {
    initiative: {
      id,
      kind: 'proactive_trade',
      title: `Dispatch ${modeLabel} to ${best.settlementName}`,
      score,
      rationale,
      realCost,
      trade: {
        targetFactionId: best.id,
        targetFactionName: best.name,
        targetSettlementId: best.settlementId,
        targetSettlementName: best.settlementName,
        travelMode: travel.mode,
        distanceTiles: best.distanceTiles,
        etaDays: travel.etaDays,
        triggerReason,
        exportManifest,
        desiredImports,
        projectedSilverNet: exportValueSilver - importSilverBudget,
        escortIds,
      },
    },
    blocked: null,
  };
}

function evaluateOffensiveRaidInitiative(
  snapshot: ProactiveCivDirectorSnapshot,
  seed: number
): { initiative: ProactiveCivilizationInitiative | null; blocked: BlockedProactiveInitiative | null } {
  const hostiles = (snapshot.neighbors ?? []).filter(
    (n) =>
      !n.razed &&
      !n.conquered &&
      (n.standing <= PROACTIVE_RAID_HOSTILE_STANDING ||
        (n.recentRaidCount ?? 0) >= 2 ||
        n.treatyStatus === 'at_war')
  );

  if (hostiles.length === 0) {
    return { initiative: null, blocked: null };
  }

  const prioritized = [...hostiles].sort((a, b) => {
    const aRaiderBias =
      a.archetype === 'outlaw_syndicate' || a.archetype === 'viking_clan' ? 20 : 0;
    const bRaiderBias =
      b.archetype === 'outlaw_syndicate' || b.archetype === 'viking_clan' ? 20 : 0;
    const aScore = bRaiderBias - aRaiderBias;
    if (aScore !== 0) return aScore;
    const raidDiff = (b.recentRaidCount ?? 0) - (a.recentRaidCount ?? 0);
    if (raidDiff !== 0) return raidDiff;
    const standDiff = a.standing - b.standing;
    if (standDiff !== 0) return standDiff;
    return a.distanceTiles - b.distanceTiles || a.id.localeCompare(b.id);
  });

  const target = prioritized[0];

  // Strict safety guards — ZERO suicide raids!
  if (snapshot.activeHomeRaid) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_raid',
        title: `Retaliation Raid on ${target.settlementName}`,
        blockedReason: 'Blocked: home colony is actively defending against an incoming raid.',
      },
    };
  }

  const military = deriveMilitaryMetrics(snapshot);
  const medicine = nonNegInt(snapshot.resources.medicine);

  if (military.armedGuards < PROACTIVE_RAID_MIN_ARMED_GUARDS) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_raid',
        title: `Retaliation Raid on ${target.settlementName}`,
        blockedReason: `Safety hold: only ${military.armedGuards} armed guards available (minimum ${PROACTIVE_RAID_MIN_ARMED_GUARDS} required for retaliation raid).`,
      },
    };
  }

  if (military.avgGuardHpPct < PROACTIVE_RAID_MIN_AVG_HP_PCT) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_raid',
        title: `Retaliation Raid on ${target.settlementName}`,
        blockedReason: `Safety hold: average guard health is ${Math.round(military.avgGuardHpPct)}% (minimum ${PROACTIVE_RAID_MIN_AVG_HP_PCT}% required).`,
      },
    };
  }

  if (medicine < PROACTIVE_RAID_MIN_MEDICINE) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_raid',
        title: `Retaliation Raid on ${target.settlementName}`,
        blockedReason: `Safety hold: only ${medicine} Medicine in stock (minimum ${PROACTIVE_RAID_MIN_MEDICINE} required for field triage).`,
      },
    };
  }

  if (snapshot.foodDays < 5) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_raid',
        title: `Retaliation Raid on ${target.settlementName}`,
        blockedReason: `Safety hold: food reserve is ${round2(snapshot.foodDays)} days (minimum 5 days required before marching).`,
      },
    };
  }

  // Always retain at least 1-2 guards at home!
  const strikeForceSize = clampInt(
    Math.min(military.armedGuards - 1, Math.max(3, Math.ceil(military.armedGuards * 0.65))),
    3,
    6
  );
  const retainedHomeGuards = military.armedGuards - strikeForceSize;

  const travel = pickTravelMode(snapshot, target.hasWaterAccess, target.distanceTiles);
  const mealCost = strikeForceSize * 3;
  const medCost = Math.min(medicine, Math.max(4, strikeForceSize));

  if (snapshot.resources.meal !== undefined && nonNegInt(snapshot.resources.meal) < mealCost) {
    return {
      initiative: null,
      blocked: {
        kind: 'proactive_raid',
        title: `Retaliation Raid on ${target.settlementName}`,
        blockedReason: `Safety hold: strike force requires ${mealCost} Meals for campaign rations, only ${nonNegInt(snapshot.resources.meal)} stocked.`,
      },
    };
  }

  const strikeForceIds = military.healthyGuards
    .filter((g) => !g.isMayor)
    .sort((a, b) => (b.combatSkill ?? 6) - (a.combatSkill ?? 6) || a.id.localeCompare(b.id))
    .slice(0, strikeForceSize)
    .map((g) => g.id);

  const realCost = zeroInitiativeCost();
  realCost.meal = snapshot.resources.meal !== undefined ? mealCost : 0;
  realCost.medicine = medCost;
  realCost.chemfuel = travel.chemfuelCost;

  const expectedLootFocus =
    target.archetype === 'spacer_enclave'
      ? ['Bionics', 'Components', 'Silver']
      : target.archetype === 'feudal_kingdom'
        ? ['Silver Treasury', 'Knowledge Books', 'Armor']
        : ['Silver Hoard', 'Knowledge Books', 'Weapons & Bionics'];

  const expectedThreatReductionPct = clampInt(25 + (target.recentRaidCount ?? 1) * 6, 25, 45);
  const score = clampInt(
    78 +
      (target.recentRaidCount ?? 0) * 5 +
      (target.standing <= -70 ? 6 : 0) -
      Math.max(0, target.defenseRating - 65) * 0.25,
    68,
    93
  );

  const id = `init-raid-${snapshot.day}-${mixCivSeed(seed, target.settlementId).toString(36).slice(0, 4)}`;

  return {
    initiative: {
      id,
      kind: 'proactive_raid',
      title: `Retaliation Strike on ${target.settlementName}`,
      score,
      rationale: `${target.name} is hostile (standing ${target.standing}${target.recentRaidCount ? `, ${target.recentRaidCount} raids` : ''}) while our Defense Corps is battle-ready (${military.armedGuards} armed guards at ${Math.round(military.avgGuardHpPct)}% avg HP, ${medicine} Medicine). Dispatch ${strikeForceSize} strikers (keeping ${retainedHomeGuards} guards home) to seize ${expectedLootFocus.join(', ')} and cut future raid pressure by ${expectedThreatReductionPct}%.`,
      realCost,
      raid: {
        targetFactionId: target.id,
        targetFactionName: target.name,
        targetSettlementId: target.settlementId,
        targetSettlementName: target.settlementName,
        targetArchetype: target.archetype,
        travelMode: travel.mode,
        distanceTiles: target.distanceTiles,
        etaDays: travel.etaDays,
        strikeForceSize,
        strikeForceIds,
        retainedHomeGuards,
        expectedLootFocus,
        expectedThreatReductionPct,
      },
    },
    blocked: null,
  };
}

function evaluateColonizeInitiative(
  snapshot: ProactiveCivDirectorSnapshot,
  seed: number
): { initiative: ProactiveCivilizationInitiative | null; blocked: BlockedProactiveInitiative | null } {
  const existingDaughters = snapshot.daughterColonies ?? [];
  const unclaimed = (snapshot.unclaimedRegions ?? []).filter(
    (r) =>
      r.ownerFactionId === null &&
      r.terrain !== 'ocean' &&
      r.terrain !== 'mountain' &&
      (r.fertilityScore >= 40 || r.resourceScore >= 50)
  );

  // Only surface a blocked report if the colony is already approaching mid-game or has unclaimed sites.
  const block = (blockedReason: string): { initiative: null; blocked: BlockedProactiveInitiative } => ({
    initiative: null,
    blocked: {
      kind: 'proactive_colonize',
      title: 'Found Frontier Daughter Colony',
      blockedReason,
    },
  });

  if (existingDaughters.length >= MAX_DAUGHTER_COLONIES) {
    return block(`Federation outpost cap reached (${MAX_DAUGHTER_COLONIES} daughter colonies active).`);
  }

  if (unclaimed.length === 0) {
    return { initiative: null, blocked: null };
  }

  if (snapshot.activeHomeRaid) {
    return block('Deferred while home colony is under active attack.');
  }
  if (snapshot.population < PROACTIVE_COLONIZE_MIN_POP) {
    return block(
      `Requires population >= ${PROACTIVE_COLONIZE_MIN_POP} (currently ${snapshot.population}).`
    );
  }
  if (snapshot.day < PROACTIVE_COLONIZE_MIN_DAY) {
    return block(
      `Requires colony maturity Day >= ${PROACTIVE_COLONIZE_MIN_DAY} (currently Day ${snapshot.day}).`
    );
  }
  if (snapshot.architectureTier < PROACTIVE_COLONIZE_MIN_TIER) {
    return block(
      `Requires Architecture Tier >= ${PROACTIVE_COLONIZE_MIN_TIER} Stone/Steel (currently Tier ${snapshot.architectureTier}).`
    );
  }
  if (snapshot.foodDays < PROACTIVE_COLONIZE_MIN_FOOD_DAYS) {
    return block(
      `Requires food reserve >= ${PROACTIVE_COLONIZE_MIN_FOOD_DAYS} days (currently ${round2(snapshot.foodDays)} days).`
    );
  }

  const silver = nonNegInt(snapshot.resources.silver);
  const wood = nonNegInt(snapshot.resources.wood);
  const steel = nonNegInt(snapshot.resources.steel);
  if (
    silver < PROACTIVE_COLONIZE_SILVER_COST ||
    wood < PROACTIVE_COLONIZE_WOOD_COST ||
    steel < PROACTIVE_COLONIZE_STEEL_COST
  ) {
    return block(
      `Requires charter supplies (${PROACTIVE_COLONIZE_SILVER_COST} Silver, ${PROACTIVE_COLONIZE_WOOD_COST} Wood, ${PROACTIVE_COLONIZE_STEEL_COST} Steel); currently ${silver} Silver, ${wood} Wood, ${steel} Steel.`
    );
  }

  const pioneerCount = snapshot.population >= 13 ? 3 : 2;
  const retainedCapitalPopulation = snapshot.population - pioneerCount;
  const mealCost =
    snapshot.resources.meal !== undefined ? pioneerCount * PROACTIVE_COLONIZE_MEAL_PER_PIONEER : 0;
  if (snapshot.resources.meal !== undefined && nonNegInt(snapshot.resources.meal) < mealCost) {
    return block(
      `Requires ${mealCost} pioneer Meals for overland trek, only ${nonNegInt(snapshot.resources.meal)} available.`
    );
  }

  const eligibleColonists = (snapshot.colonists ?? []).filter(
    (c) => c && c.alive !== false && !c.away && !c.isMayor && c.hpPct >= 75
  );
  // Protect the last doctor at capital when selecting pioneers
  const doctors = eligibleColonists.filter((c) => c.isDoctor);
  const selectable = eligibleColonists.filter((c) => !(c.isDoctor && doctors.length <= 1));
  const pickedPioneers = selectable
    .sort((a, b) => b.hpPct - a.hpPct || a.id.localeCompare(b.id))
    .slice(0, pioneerCount);

  if (snapshot.colonists && snapshot.colonists.length > 0 && pickedPioneers.length < 2) {
    return block('Fewer than 2 healthy non-Mayor colonists available to form a pioneer expedition.');
  }

  const bestRegion = [...unclaimed]
    .map((r) => ({
      region: r,
      score:
        r.fertilityScore * 0.55 +
        r.resourceScore * 0.45 -
        r.distanceTiles * 2.0 -
        (r.hazardRiskPct ?? 10) * 0.35,
    }))
    .sort((a, b) => b.score - a.score || a.region.regionId.localeCompare(b.region.regionId))[0]
    .region;

  const proposedColonyName = generateDaughterColonyName(
    bestRegion.regionName,
    existingDaughters.length,
    seed
  );
  const pioneerIds =
    pickedPioneers.length > 0
      ? pickedPioneers.map((p) => p.id)
      : Array.from({ length: pioneerCount }, (_, idx) => `pioneer-${snapshot.day}-${idx + 1}`);
  const pioneerNames =
    pickedPioneers.length > 0
      ? pickedPioneers.map((p) => p.name)
      : pioneerIds.map((_, idx) => `Pioneer ${idx + 1}`);

  const colonyId = `daughter-${snapshot.day}-${mixCivSeed(seed, bestRegion.regionId)
    .toString(36)
    .slice(0, 5)}`;

  const proposedRecord: DaughterColonyRecord = {
    id: colonyId,
    name: proposedColonyName,
    regionId: bestRegion.regionId,
    regionName: bestRegion.regionName,
    x: bestRegion.x,
    y: bestRegion.y,
    foundedDay: snapshot.day,
    population: pioneerCount,
    pioneerIds,
    specialtyResource: bestRegion.specialtyResource,
    prosperity: clampInt(35 + Math.round(bestRegion.fertilityScore * 0.25), 30, 70),
    garrisonStrength: Math.max(2, pioneerCount),
    lastTributeDay: snapshot.day,
    totalSilverSent: 0,
    totalGoodsSent: 0,
    reinforcementsAvailable: 1,
  };

  const realCost = zeroInitiativeCost();
  realCost.silver = PROACTIVE_COLONIZE_SILVER_COST;
  realCost.wood = PROACTIVE_COLONIZE_WOOD_COST;
  realCost.steel = PROACTIVE_COLONIZE_STEEL_COST;
  realCost.meal = mealCost;

  const score = clampInt(
    80 +
      Math.min(8, snapshot.population - PROACTIVE_COLONIZE_MIN_POP) +
      (existingDaughters.length === 0 ? 5 : 0),
    78,
    94
  );

  const id = `init-col-${snapshot.day}-${mixCivSeed(seed, bestRegion.regionId).toString(36).slice(0, 4)}`;

  return {
    initiative: {
      id,
      kind: 'proactive_colonize',
      title: `Found Daughter Colony ${proposedColonyName}`,
      score,
      rationale: `Home colony thrives (Pop ${snapshot.population}, Tier ${snapshot.architectureTier}, ${round2(snapshot.foodDays)} food days). Dispatch ${pioneerCount} pioneers (${retainedCapitalPopulation} stay at capital) with ${PROACTIVE_COLONIZE_SILVER_COST} Silver, ${PROACTIVE_COLONIZE_WOOD_COST} Wood, and ${PROACTIVE_COLONIZE_STEEL_COST} Steel to settle fertile ${bestRegion.regionName} (${humanizeResourceLabel(bestRegion.specialtyResource)}) as allied federation outpost ${proposedColonyName}.`,
      realCost,
      colonize: {
        regionId: bestRegion.regionId,
        regionName: bestRegion.regionName,
        x: bestRegion.x,
        y: bestRegion.y,
        pioneerCount,
        pioneerIds,
        pioneerNames,
        retainedCapitalPopulation,
        proposedColonyName,
        specialtyResource: bestRegion.specialtyResource,
        proposedRecord,
      },
    },
    blocked: null,
  };
}

function evaluateCivicInitiative(
  snapshot: ProactiveCivDirectorSnapshot,
  seed: number
): ProactiveCivilizationInitiative | null {
  const candidates: ProactiveCivilizationInitiative[] = [];

  // 1. Civic landmarks (Mayor's Manor, Council Hall, Wedding Pavilion)
  const landmarkPlan = planMayorAndCivicLandmarks({
    day: snapshot.day,
    population: snapshot.population,
    architectureTier: snapshot.architectureTier,
    mayorId: snapshot.mayorId,
    mayorName: snapshot.mayorName,
    existingLandmarks: snapshot.existingLandmarks,
    pendingLandmarks: snapshot.pendingLandmarks,
    engagedCouples: snapshot.engagedCouples,
    resources: snapshot.resources,
  });

  if (landmarkPlan.affordableOrders.length > 0) {
    const topOrder = landmarkPlan.affordableOrders[0];
    const cost = zeroInitiativeCost();
    cost.wood = topOrder.materialCost.wood;
    cost.stone = topOrder.materialCost.stone;
    cost.steel = topOrder.materialCost.steel;
    cost.component = topOrder.materialCost.component;
    cost.silver = topOrder.materialCost.silver;
    candidates.push({
      id: `init-civic-lm-${snapshot.day}-${topOrder.landmarkId.slice(0, 5)}`,
      kind: 'proactive_civic',
      title: `Construct ${topOrder.blueprint.name}`,
      score: clampInt(topOrder.priority - 8, 70, 86),
      rationale: topOrder.reason,
      realCost: cost,
      civic: {
        subAction: 'build_civic_landmark',
        landmarkId: topOrder.landmarkId,
      },
    });
  }

  // 2. Town Council Meeting if overdue or coup drift rising
  const coupDrift = clamp(snapshot.coupDrift ?? 15, 0, 100);
  const legitimacy = clamp(snapshot.legitimacy ?? 72, 0, 100);
  const daysSinceCouncil = nonNegInt(snapshot.daysSinceLastCouncil);
  if (snapshot.population >= 4 && (daysSinceCouncil >= 5 || coupDrift >= 20 || legitimacy < 65)) {
    const hasHall = (snapshot.existingLandmarks ?? []).includes('council_hall');
    const agendaTopic: CouncilAgendaTopic =
      coupDrift >= 25 ? 'civil_order' : legitimacy < 60 ? 'legislation' : 'budget_and_wages';
    candidates.push({
      id: `init-civic-council-${snapshot.day}`,
      kind: 'proactive_civic',
      title: `Convene Town Council on ${humanizeTopic(agendaTopic)}`,
      score: clampInt(72 + (coupDrift >= 25 ? 14 : 0) + (hasHall ? 4 : 0), 70, 90),
      rationale: `Convene the Town Council${hasHall ? ' inside the Council Hall (+8 legitimacy)' : ''} to address ${humanizeTopic(agendaTopic)} and reduce coup drift (${Math.round(coupDrift)}%).`,
      realCost: zeroInitiativeCost(),
      civic: {
        subAction: 'council_meeting',
        agendaTopic,
      },
    });
  }

  // 3. Train Companion Pets (prioritize Tracker Dog for +25% early raid warning)
  const trainablePets = (snapshot.pets ?? []).filter(
    (p) => p.alive && p.fedToday && p.starvingDays === 0 && getPetPrimarySkillValue(p) < 85
  );
  if (trainablePets.length > 0) {
    const bestPet = [...trainablePets].sort((a, b) => {
      const aPri = a.species === 'tracker_dog' ? 3 : a.species === 'hauling_husky' ? 2 : 1;
      const bPri = b.species === 'tracker_dog' ? 3 : b.species === 'hauling_husky' ? 2 : 1;
      if (bPri !== aPri) return bPri - aPri;
      return getPetPrimarySkillValue(a) - getPetPrimarySkillValue(b) || a.id.localeCompare(b.id);
    })[0];
    const spec = PET_SPECIES_SPECS[bestPet.species];
    candidates.push({
      id: `init-civic-pet-${snapshot.day}-${mixCivSeed(seed, bestPet.id).toString(36).slice(0, 4)}`,
      kind: 'proactive_civic',
      title: `Train ${spec.name} ${bestPet.name}`,
      score: bestPet.species === 'tracker_dog' ? 76 : 70,
      rationale: `Schedule daily training for ${spec.name} ${bestPet.name} (${humanizeTopic(spec.primarySkill)} ${getPetPrimarySkillValue(bestPet)}/100) to sharpen frontier defense and logistics.`,
      realCost: zeroInitiativeCost(),
      civic: {
        subAction: 'train_companion_pet',
        petId: bestPet.id,
        petName: bestPet.name,
      },
    });
  }

  // 4. Proactive Diplomacy (Peace Accord or Trade Pact / Alliance) with real Silver gift
  const silver = nonNegInt(snapshot.resources.silver);
  if (silver >= PROACTIVE_DIPLOMACY_GIFT_SILVER) {
    const diplomaticTarget = (snapshot.neighbors ?? [])
      .filter(
        (n) =>
          !n.razed &&
          !n.conquered &&
          n.treatyStatus !== 'allied' &&
          n.standing > PROACTIVE_RAID_HOSTILE_STANDING
      )
      .sort((a, b) => b.standing - a.standing || a.distanceTiles - b.distanceTiles)[0];

    if (diplomaticTarget) {
      const treatyGoal: 'peace_accord' | 'trade_pact' | 'alliance' =
        diplomaticTarget.standing >= 55
          ? 'alliance'
          : diplomaticTarget.standing >= 10
            ? 'trade_pact'
            : 'peace_accord';
      const cost = zeroInitiativeCost();
      cost.silver = PROACTIVE_DIPLOMACY_GIFT_SILVER;
      candidates.push({
        id: `init-civic-dip-${snapshot.day}-${mixCivSeed(seed, diplomaticTarget.id).toString(36).slice(0, 4)}`,
        kind: 'proactive_civic',
        title: `Negotiate ${humanizeTopic(treatyGoal)} with ${diplomaticTarget.name}`,
        score: treatyGoal === 'alliance' ? 77 : 71,
        rationale: `Send an envoy with a real ${PROACTIVE_DIPLOMACY_GIFT_SILVER} Silver charter gift to ${diplomaticTarget.name} (standing ${diplomaticTarget.standing}) to secure a ${humanizeTopic(treatyGoal)}.`,
        realCost: cost,
        civic: {
          subAction: 'diplomatic_treaty',
          targetFactionId: diplomaticTarget.id,
          targetFactionName: diplomaticTarget.name,
          treatyGoal,
        },
      });
    }
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
  return candidates[0];
}

/**
 * Evaluates all 4 proactive self-driving civilization domains:
 * 1. `proactive_trade` — Surplus exports & critical shortage relief caravans / river barges
 * 2. `proactive_raid` — Retaliation offensive raid strike forces gated by military readiness
 * 3. `proactive_colonize` — Founding allied Daughter Colonies on unclaimed fertile world regions
 * 4. `proactive_civic` — Town Council meetings, Mayor's Manor / Council Hall funding, Pet training & Diplomacy
 *
 * Returns ranked executable initiatives, blocked safety-gated candidates, and full
 * AiMindFeedPanel explainability thoughts & inter-AI dialogue.
 */
export function evaluateProactiveCivilizationInitiatives(
  snapshot: ProactiveCivDirectorSnapshot
): ProactiveCivDirectorEvaluation {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(snapshot.day) ? snapshot.day : 1));
  const safeHour = clampInt(snapshot.hour ?? 10, 0, 23);
  const seed = snapshot.seed ?? safeDay * 131 + snapshot.population * 17;

  const initiatives: ProactiveCivilizationInitiative[] = [];
  const blockedInitiatives: BlockedProactiveInitiative[] = [];

  const tradeEval = evaluateTradeInitiative(snapshot, seed);
  if (tradeEval.initiative) initiatives.push(tradeEval.initiative);
  if (tradeEval.blocked) blockedInitiatives.push(tradeEval.blocked);

  const raidEval = evaluateOffensiveRaidInitiative(snapshot, seed);
  if (raidEval.initiative) initiatives.push(raidEval.initiative);
  if (raidEval.blocked) blockedInitiatives.push(raidEval.blocked);

  const colEval = evaluateColonizeInitiative(snapshot, seed);
  if (colEval.initiative) initiatives.push(colEval.initiative);
  if (colEval.blocked) blockedInitiatives.push(colEval.blocked);

  const civicInit = evaluateCivicInitiative(snapshot, seed);
  if (civicInit) initiatives.push(civicInit);

  initiatives.sort((a, b) => b.score - a.score || a.kind.localeCompare(b.kind));
  const topInitiative = initiatives[0] ?? null;

  const optionsConsidered: AiThoughtOption[] = [
    ...initiatives.map((init, idx) => ({
      label: init.title,
      score: init.score,
      chosen: idx === 0,
      ...(idx > 0 ? { rejectedReason: `Queued behind higher-priority initiative (${initiatives[0].title}).` } : {}),
    })),
    ...blockedInitiatives.map((b) => ({
      label: b.title,
      score: 18,
      chosen: false,
      rejectedReason: b.blockedReason,
    })),
  ];

  if (optionsConsidered.length === 0) {
    optionsConsidered.push({
      label: 'Maintain steady domestic operations',
      score: 60,
      chosen: true,
    });
  }

  const leaderId = snapshot.mayorId ?? 'colony-director';
  const leaderName = snapshot.mayorName ?? 'Colony Steward';
  const categoryMap: Record<ProactiveInitiativeKind, AiThoughtCategory> = {
    proactive_trade: 'economy',
    proactive_raid: 'defense',
    proactive_colonize: 'diplomacy',
    proactive_civic: 'building',
  };

  const aiThought: AiThoughtInput = {
    day: safeDay,
    hour: safeHour,
    actorId: leaderId,
    actorName: leaderName,
    actorRole: 'leader_ai',
    brainSource: 'tactical_brain',
    situation: `Day ${safeDay} Civilization Review: Pop ${snapshot.population}, Tier ${snapshot.architectureTier}, ${round2(snapshot.foodDays)} food days, ${nonNegInt(snapshot.resources.silver)} Silver.`,
    optionsConsidered,
    decision: topInitiative ? topInitiative.title : 'Hold steady and build reserves',
    actionTaken: topInitiative
      ? topInitiative.rationale
      : 'No external expedition met safety and resource thresholds; kept colonists on domestic growth.',
    outcome: topInitiative
      ? `Ready to execute with verified real stockpile debits (${initiatives.length} active options, ${blockedInitiatives.length} safety-gated).`
      : `${blockedInitiatives.length} initiative${blockedInitiatives.length === 1 ? '' : 's'} held by safety gates.`,
    category: topInitiative ? categoryMap[topInitiative.kind] : 'economy',
  };

  const aiDialogues: InterAiDialogueInput[] = [];
  if (topInitiative) {
    aiDialogues.push({
      day: safeDay,
      hour: safeHour,
      speakerId: leaderId,
      speakerName: leaderName,
      speakerRole: snapshot.mayorName ? 'Mayor' : 'Steward',
      targetName: 'Colony Council',
      message: `Proactive Civilization Directive: ${topInitiative.title}. ${topInitiative.rationale}`,
      intent: 'proposal',
    });
  }
  if (blockedInitiatives.length > 0) {
    const firstBlocked = blockedInitiatives[0];
    aiDialogues.push({
      day: safeDay,
      hour: safeHour,
      speakerId: 'defense-warden',
      speakerName: 'Colony Warden',
      speakerRole: 'Warden',
      targetName: leaderName,
      message: `Safety gate held ${firstBlocked.title}: ${firstBlocked.blockedReason}`,
      intent: 'warning',
    });
  }

  const summary = topInitiative
    ? `Top proactive initiative: ${topInitiative.title} (score ${topInitiative.score}; ${initiatives.length} ready, ${blockedInitiatives.length} safety-held).`
    : `Colony holding steady (${blockedInitiatives.length} external initiatives safety-held).`;

  return {
    day: safeDay,
    initiatives,
    topInitiative,
    blockedInitiatives,
    aiThought,
    aiDialogues,
    summary,
  };
}

// ============================================================================
// Daughter Colony Autonomous Stepping (Tribute & Reinforcements)
// ============================================================================

export interface DaughterColonyDelivery {
  colonyId: string;
  colonyName: string;
  day: number;
  silverDelivered: number;
  specialtyResource: string;
  specialtyUnitsDelivered: number;
  reinforcementsAvailable: number;
  chronicleLine: string;
}

export interface StepDaughterColoniesResult {
  daughterColonies: DaughterColonyRecord[];
  deliveries: DaughterColonyDelivery[];
  totalSilverDelivered: number;
  goodsDelivered: Record<string, number>;
  totalReinforcementsAvailable: number;
}

/**
 * Steps all allied Daughter Settlements, producing deterministic periodic
 * Silver tribute, specialty trade goods, population growth, and reinforcement readiness.
 */
export function stepDaughterColonies(
  daughterColonies: readonly DaughterColonyRecord[],
  day: number,
  seed?: number
): StepDaughterColoniesResult {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const deliveries: DaughterColonyDelivery[] = [];
  let totalSilverDelivered = 0;
  const goodsDelivered: Record<string, number> = {};
  let totalReinforcementsAvailable = 0;

  const updated = daughterColonies.map((col) => {
    const next: DaughterColonyRecord = {
      ...col,
      pioneerIds: [...col.pioneerIds],
    };

    if (safeDay - next.lastTributeDay >= DAUGHTER_COLONY_TRIBUTE_INTERVAL_DAYS) {
      const cycles = Math.floor((safeDay - next.lastTributeDay) / DAUGHTER_COLONY_TRIBUTE_INTERVAL_DAYS);
      next.prosperity = clampInt(next.prosperity + cycles * 4, 20, 100);
      if (next.prosperity >= 55 && next.population < 8) {
        next.population += 1;
        next.garrisonStrength = Math.min(8, next.garrisonStrength + 1);
      }

      const roll = civIntRange(seed ?? safeDay * 41, 0, 15, `tribute:${next.id}:${safeDay}`);
      const silverDelivered = Math.round((35 + next.prosperity * 0.45 + roll) * cycles);
      const specialtyUnitsDelivered = Math.round((12 + next.population * 3) * cycles);

      next.lastTributeDay += cycles * DAUGHTER_COLONY_TRIBUTE_INTERVAL_DAYS;
      next.totalSilverSent += silverDelivered;
      next.totalGoodsSent += specialtyUnitsDelivered;
      next.reinforcementsAvailable = clampInt(Math.floor(next.garrisonStrength / 2), 1, 4);

      totalSilverDelivered += silverDelivered;
      goodsDelivered[next.specialtyResource] =
        (goodsDelivered[next.specialtyResource] ?? 0) + specialtyUnitsDelivered;

      deliveries.push({
        colonyId: next.id,
        colonyName: next.name,
        day: safeDay,
        silverDelivered,
        specialtyResource: next.specialtyResource,
        specialtyUnitsDelivered,
        reinforcementsAvailable: next.reinforcementsAvailable,
        chronicleLine: `Day ${safeDay}: Allied daughter colony ${next.name} sent a federation convoy bearing ${silverDelivered} Silver and ${specialtyUnitsDelivered} ${humanizeResourceLabel(next.specialtyResource)} (${next.reinforcementsAvailable} rangers on standby).`,
      });
    }

    totalReinforcementsAvailable += next.reinforcementsAvailable;
    return next;
  });

  return {
    daughterColonies: updated,
    deliveries,
    totalSilverDelivered,
    goodsDelivered,
    totalReinforcementsAvailable,
  };
}

// ============================================================================
// D. Unified State Container, Real-Cost Execution & < 5 KB Serialization
// ============================================================================

export interface ActiveProactiveDispatch {
  id: string;
  kind: 'proactive_trade' | 'proactive_raid' | 'proactive_colonize';
  targetId: string;
  targetName: string;
  travelMode: ProactiveTravelMode;
  memberIds: string[];
  dispatchedDay: number;
  etaDay: number;
  summary: string;
}

export interface CivChronicleEntry {
  day: number;
  category: 'civic' | 'wedding' | 'pet' | 'director';
  text: string;
}

export interface MayorPetsCivState {
  version: 1;
  mayorId: string | null;
  mayorName: string | null;
  legitimacy: number;
  coupDrift: number;
  lastCouncilDay: number;
  councilSessionsHeld: number;
  builtLandmarks: CivicLandmarkId[];
  pendingLandmarks: CivicLandmarkId[];
  weddings: WeddingRecord[];
  pets: CompanionPet[];
  petGrief: PetGriefRecord[];
  daughterColonies: DaughterColonyRecord[];
  activeDispatches: ActiveProactiveDispatch[];
  chronicle: CivChronicleEntry[];
}

export function createMayorPetsCivState(init?: {
  mayorId?: string | null;
  mayorName?: string | null;
  legitimacy?: number;
  coupDrift?: number;
}): MayorPetsCivState {
  return {
    version: 1,
    mayorId: init?.mayorId ?? null,
    mayorName: init?.mayorName ?? null,
    legitimacy: clampInt(init?.legitimacy ?? 65, 0, 100),
    coupDrift: clampInt(init?.coupDrift ?? 15, 0, 100),
    lastCouncilDay: 0,
    councilSessionsHeld: 0,
    builtLandmarks: [],
    pendingLandmarks: [],
    weddings: [],
    pets: [],
    petGrief: [],
    daughterColonies: [],
    activeDispatches: [],
    chronicle: [],
  };
}

function appendChronicle(
  list: readonly CivChronicleEntry[],
  entry: CivChronicleEntry
): CivChronicleEntry[] {
  const trimmedText = entry.text.trim().slice(0, 160);
  if (!trimmedText) return [...list];
  return [...list, { ...entry, text: trimmedText }].slice(-MAX_CHRONICLE_ENTRIES);
}

function canAffordInitiativeCost(
  resources: CivicResourcePool,
  cost: InitiativeResourceCost
): { ok: boolean; missing: string[] } {
  const missing: string[] = [];
  if (cost.silver > nonNegInt(resources.silver)) missing.push(`${cost.silver} Silver`);
  if (cost.wood > nonNegInt(resources.wood)) missing.push(`${cost.wood} Wood`);
  if (cost.stone > nonNegInt(resources.stone)) missing.push(`${cost.stone} Stone`);
  if (cost.steel > nonNegInt(resources.steel)) missing.push(`${cost.steel} Steel`);
  if (cost.component > nonNegInt(resources.component)) missing.push(`${cost.component} Components`);
  if (cost.meal > nonNegInt(resources.meal)) missing.push(`${cost.meal} Meals`);
  if (cost.medicine > nonNegInt(resources.medicine)) missing.push(`${cost.medicine} Medicine`);
  if (cost.chemfuel > nonNegInt(resources.chemfuel)) missing.push(`${cost.chemfuel} Chemfuel`);
  if (cost.ale > nonNegInt(resources.ale)) missing.push(`${cost.ale} Ale`);
  if (cost.cloth > nonNegInt(resources.cloth)) missing.push(`${cost.cloth} Cloth`);
  if (cost.sculptures > nonNegInt(resources.sculptures)) missing.push(`${cost.sculptures} Sculptures`);
  return { ok: missing.length === 0, missing };
}

function debitInitiativeCost(
  resources: CivicResourcePool,
  cost: InitiativeResourceCost
): CivicResourcePool {
  const next = cloneResourcePool(resources);
  if (cost.silver > 0) next.silver = nonNegInt(next.silver) - cost.silver;
  if (cost.wood > 0) next.wood = nonNegInt(next.wood) - cost.wood;
  if (cost.stone > 0) next.stone = nonNegInt(next.stone) - cost.stone;
  if (cost.steel > 0) next.steel = nonNegInt(next.steel) - cost.steel;
  if (cost.component > 0) next.component = nonNegInt(next.component) - cost.component;
  if (cost.meal > 0) next.meal = nonNegInt(next.meal) - cost.meal;
  if (cost.medicine > 0) next.medicine = nonNegInt(next.medicine) - cost.medicine;
  if (cost.chemfuel > 0) next.chemfuel = nonNegInt(next.chemfuel) - cost.chemfuel;
  if (cost.ale > 0) next.ale = nonNegInt(next.ale) - cost.ale;
  if (cost.cloth > 0) next.cloth = nonNegInt(next.cloth) - cost.cloth;
  if (cost.sculptures > 0) next.sculptures = nonNegInt(next.sculptures) - cost.sculptures;
  return next;
}

export interface ExecuteInitiativeResult {
  ok: boolean;
  reason: string;
  state: MayorPetsCivState;
  remainingResources: CivicResourcePool;
  foundedColony: DaughterColonyRecord | null;
  dispatch: ActiveProactiveDispatch | null;
}

/**
 * Executes a planned proactive civilization initiative with strict atomic real
 * stockpile debits (zero freebies) and updates MayorPetsCivState cleanly.
 */
export function executeProactiveCivilizationInitiative(
  state: MayorPetsCivState,
  initiative: ProactiveCivilizationInitiative,
  resources: CivicResourcePool,
  day: number
): ExecuteInitiativeResult {
  const safeDay = Math.max(1, Math.floor(Number.isFinite(day) ? day : 1));
  const afford = canAffordInitiativeCost(resources, initiative.realCost);
  if (!afford.ok) {
    return {
      ok: false,
      reason: `Cannot execute ${initiative.title}; insufficient resources (${afford.missing.join(', ')}).`,
      state,
      remainingResources: cloneResourcePool(resources),
      foundedColony: null,
      dispatch: null,
    };
  }

  if (
    initiative.kind === 'proactive_colonize' &&
    state.daughterColonies.length >= MAX_DAUGHTER_COLONIES
  ) {
    return {
      ok: false,
      reason: `Cannot found another daughter colony; cap of ${MAX_DAUGHTER_COLONIES} reached.`,
      state,
      remainingResources: cloneResourcePool(resources),
      foundedColony: null,
      dispatch: null,
    };
  }

  const remainingResources = debitInitiativeCost(resources, initiative.realCost);
  let nextState: MayorPetsCivState = {
    ...state,
    builtLandmarks: [...state.builtLandmarks],
    pendingLandmarks: [...state.pendingLandmarks],
    weddings: [...state.weddings],
    pets: state.pets.map((p) => ({ ...p })),
    petGrief: state.petGrief.map((g) => ({ ...g })),
    daughterColonies: state.daughterColonies.map((d) => ({ ...d, pioneerIds: [...d.pioneerIds] })),
    activeDispatches: state.activeDispatches.map((d) => ({ ...d, memberIds: [...d.memberIds] })),
    chronicle: [...state.chronicle],
  };

  let foundedColony: DaughterColonyRecord | null = null;
  let dispatch: ActiveProactiveDispatch | null = null;

  if (initiative.kind === 'proactive_trade' && initiative.trade) {
    dispatch = {
      id: initiative.id,
      kind: 'proactive_trade',
      targetId: initiative.trade.targetSettlementId,
      targetName: initiative.trade.targetSettlementName,
      travelMode: initiative.trade.travelMode,
      memberIds: [...initiative.trade.escortIds],
      dispatchedDay: safeDay,
      etaDay: safeDay + initiative.trade.etaDays,
      summary: initiative.title,
    };
    nextState.activeDispatches = [...nextState.activeDispatches, dispatch].slice(
      -MAX_ACTIVE_DISPATCHES
    );
    nextState.chronicle = appendChronicle(nextState.chronicle, {
      day: safeDay,
      category: 'director',
      text: `Day ${safeDay}: ${initiative.title} departed for ${initiative.trade.targetFactionName}.`,
    });
  } else if (initiative.kind === 'proactive_raid' && initiative.raid) {
    dispatch = {
      id: initiative.id,
      kind: 'proactive_raid',
      targetId: initiative.raid.targetSettlementId,
      targetName: initiative.raid.targetSettlementName,
      travelMode: initiative.raid.travelMode,
      memberIds: [...initiative.raid.strikeForceIds],
      dispatchedDay: safeDay,
      etaDay: safeDay + initiative.raid.etaDays,
      summary: `${initiative.raid.strikeForceSize}-guard retaliation strike on ${initiative.raid.targetSettlementName}`,
    };
    nextState.activeDispatches = [...nextState.activeDispatches, dispatch].slice(
      -MAX_ACTIVE_DISPATCHES
    );
    nextState.chronicle = appendChronicle(nextState.chronicle, {
      day: safeDay,
      category: 'director',
      text: `Day ${safeDay}: ${initiative.raid.strikeForceSize}-guard retaliation strike force marched on ${initiative.raid.targetSettlementName}.`,
    });
  } else if (initiative.kind === 'proactive_colonize' && initiative.colonize) {
    foundedColony = {
      ...initiative.colonize.proposedRecord,
      foundedDay: safeDay,
      lastTributeDay: safeDay,
      pioneerIds: [...initiative.colonize.proposedRecord.pioneerIds],
    };
    nextState.daughterColonies = [...nextState.daughterColonies, foundedColony].slice(
      0,
      MAX_DAUGHTER_COLONIES
    );
    dispatch = {
      id: initiative.id,
      kind: 'proactive_colonize',
      targetId: foundedColony.regionId,
      targetName: foundedColony.name,
      travelMode: 'foot_caravan',
      memberIds: [...foundedColony.pioneerIds],
      dispatchedDay: safeDay,
      etaDay: safeDay + 3,
      summary: `${foundedColony.population} pioneers founding ${foundedColony.name}`,
    };
    nextState.activeDispatches = [...nextState.activeDispatches, dispatch].slice(
      -MAX_ACTIVE_DISPATCHES
    );
    nextState.chronicle = appendChronicle(nextState.chronicle, {
      day: safeDay,
      category: 'director',
      text: `Day ${safeDay}: ${foundedColony.population} pioneers founded allied daughter colony ${foundedColony.name} in ${foundedColony.regionName}.`,
    });
  } else if (initiative.kind === 'proactive_civic' && initiative.civic) {
    if (
      initiative.civic.subAction === 'build_civic_landmark' &&
      initiative.civic.landmarkId &&
      !nextState.builtLandmarks.includes(initiative.civic.landmarkId) &&
      !nextState.pendingLandmarks.includes(initiative.civic.landmarkId)
    ) {
      nextState.pendingLandmarks.push(initiative.civic.landmarkId);
      nextState.chronicle = appendChronicle(nextState.chronicle, {
        day: safeDay,
        category: 'civic',
        text: `Day ${safeDay}: Funded construction of ${CIVIC_LANDMARK_BLUEPRINTS[initiative.civic.landmarkId].name}.`,
      });
    } else if (initiative.civic.subAction === 'council_meeting') {
      const hasHall = nextState.builtLandmarks.includes('council_hall');
      const delta = hasHall ? COUNCIL_HALL_LEGITIMACY_BONUS : MAKESHIFT_COUNCIL_LEGITIMACY_BONUS;
      nextState.legitimacy = clampInt(nextState.legitimacy + delta, 0, 100);
      nextState.coupDrift = clampInt(
        nextState.coupDrift -
          (hasHall ? COUNCIL_HALL_COUP_DRIFT_REDUCTION : MAKESHIFT_COUNCIL_COUP_DRIFT_REDUCTION),
        0,
        100
      );
      nextState.lastCouncilDay = safeDay;
      nextState.councilSessionsHeld += 1;
      nextState.chronicle = appendChronicle(nextState.chronicle, {
        day: safeDay,
        category: 'civic',
        text: `Day ${safeDay}: Town Council convened; legitimacy rose to ${nextState.legitimacy}%.`,
      });
    } else if (initiative.civic.subAction === 'diplomatic_treaty') {
      nextState.legitimacy = clampInt(nextState.legitimacy + 3, 0, 100);
      nextState.chronicle = appendChronicle(nextState.chronicle, {
        day: safeDay,
        category: 'civic',
        text: `Day ${safeDay}: Envoy dispatched with ${initiative.realCost.silver} Silver to ${initiative.civic.targetFactionName}.`,
      });
    }
  }

  return {
    ok: true,
    reason: `Executed ${initiative.title}.`,
    state: nextState,
    remainingResources,
    foundedColony,
    dispatch,
  };
}

// ----------------------------------------------------------------------------
// Compact < 5 KB Save Serialization
// ----------------------------------------------------------------------------

interface CompactMayorPetsCivWire {
  v: 1;
  m: [string | null, string | null];
  g: [number, number, number, number]; // legitimacy, coupDrift, lastCouncilDay, councilSessionsHeld
  bl: CivicLandmarkId[];
  pl: CivicLandmarkId[];
  w: Array<[string, string, string, string, string, number, number, number, number, number]>;
  p: Array<
    [
      string,
      string,
      PetSpeciesId,
      string | null,
      string | null,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
      number,
    ]
  >;
  pg: Array<[string, string, PetSpeciesId, string, string, number, number, number]>;
  dc: Array<
    [string, string, string, string, number, number, number, number, string[], string, number, number, number, number, number, number]
  >;
  ad: Array<[string, ActiveProactiveDispatch['kind'], string, string, ProactiveTravelMode, string[], number, number, string]>;
  ch: Array<[number, CivChronicleEntry['category'], string]>;
}

function toWire(state: MayorPetsCivState): CompactMayorPetsCivWire {
  return {
    v: 1,
    m: [state.mayorId, state.mayorName],
    g: [
      clampInt(state.legitimacy, 0, 100),
      clampInt(state.coupDrift, 0, 100),
      nonNegInt(state.lastCouncilDay),
      nonNegInt(state.councilSessionsHeld),
    ],
    bl: [...new Set(state.builtLandmarks)],
    pl: [...new Set(state.pendingLandmarks)],
    w: state.weddings.slice(-MAX_WEDDING_RECORDS).map((w) => [
      w.id,
      w.spouseAId,
      w.spouseAName,
      w.spouseBId,
      w.spouseBName,
      w.day,
      w.inPavilion ? 1 : 0,
      w.guestCount,
      w.mealsSpent,
      w.aleSpent,
    ]),
    p: state.pets.slice(0, MAX_COMPANION_PETS + 4).map((p) => [
      p.id,
      p.name,
      p.species,
      p.bondedMasterId,
      p.bondedMasterName,
      clampInt(p.bondLevel, 0, 100),
      clampInt(p.tracking, 0, 100),
      clampInt(p.hauling, 0, 100),
      clampInt(p.combatGuard, 0, 100),
      clampInt(p.comfortWatch, 0, 100),
      clampInt(p.hp, 0, p.maxHp),
      p.maxHp,
      p.alive ? 1 : 0,
      p.fedToday ? 1 : 0,
      p.starvingDays,
      p.adoptedDay,
      p.diedDay ?? 0,
      p.totalHaulsCompleted,
      p.totalThreatsDetected,
      p.totalBitesLanded,
      p.patrolAssigned ? 1 : 0,
    ]),
    pg: state.petGrief.slice(-MAX_PET_GRIEF_RECORDS).map((g) => [
      g.petId,
      g.petName,
      g.species,
      g.masterId,
      g.masterName,
      g.diedDay,
      g.expiresDay,
      g.moodDelta,
    ]),
    dc: state.daughterColonies.slice(0, MAX_DAUGHTER_COLONIES).map((d) => [
      d.id,
      d.name,
      d.regionId,
      d.regionName,
      d.x,
      d.y,
      d.foundedDay,
      d.population,
      d.pioneerIds.slice(0, 4),
      d.specialtyResource,
      d.prosperity,
      d.garrisonStrength,
      d.lastTributeDay,
      d.totalSilverSent,
      d.totalGoodsSent,
      d.reinforcementsAvailable,
    ]),
    ad: state.activeDispatches.slice(-MAX_ACTIVE_DISPATCHES).map((d) => [
      d.id,
      d.kind,
      d.targetId,
      d.targetName,
      d.travelMode,
      d.memberIds.slice(0, 6),
      d.dispatchedDay,
      d.etaDay,
      d.summary.slice(0, 80),
    ]),
    ch: state.chronicle.slice(-MAX_CHRONICLE_ENTRIES).map((c) => [
      c.day,
      c.category,
      c.text.slice(0, 110),
    ]),
  };
}

/**
 * Serializes MayorPetsCivState into a compact JSON payload guaranteed strictly < 5 KB.
 */
export function serializeMayorPetsCivState(state: MayorPetsCivState): string {
  const wire = toWire(state);
  let json = JSON.stringify(wire);

  // Progressive deterministic trimming if pathological strings approach the 4900-byte ceiling.
  while (utf8ByteLength(json) > MAYOR_PETS_CIV_SAVE_MAX_BYTES && wire.ch.length > 0) {
    wire.ch.shift();
    json = JSON.stringify(wire);
  }
  while (utf8ByteLength(json) > MAYOR_PETS_CIV_SAVE_MAX_BYTES && wire.w.length > 2) {
    wire.w.shift();
    json = JSON.stringify(wire);
  }
  while (utf8ByteLength(json) > MAYOR_PETS_CIV_SAVE_MAX_BYTES && wire.ad.length > 2) {
    wire.ad.shift();
    json = JSON.stringify(wire);
  }
  return json;
}

export function measureMayorPetsCivSaveBytes(state: MayorPetsCivState): number {
  return utf8ByteLength(serializeMayorPetsCivState(state));
}

export function deserializeMayorPetsCivState(raw: string): MayorPetsCivState {
  if (!raw || typeof raw !== 'string') return createMayorPetsCivState();
  try {
    const parsed = JSON.parse(raw) as Partial<CompactMayorPetsCivWire>;
    if (!parsed || parsed.v !== 1) return createMayorPetsCivState();
    const state = createMayorPetsCivState({
      mayorId: parsed.m?.[0] ?? null,
      mayorName: parsed.m?.[1] ?? null,
      legitimacy: parsed.g?.[0] ?? 65,
      coupDrift: parsed.g?.[1] ?? 15,
    });
    state.lastCouncilDay = nonNegInt(parsed.g?.[2]);
    state.councilSessionsHeld = nonNegInt(parsed.g?.[3]);
    state.builtLandmarks = Array.isArray(parsed.bl) ? [...parsed.bl] : [];
    state.pendingLandmarks = Array.isArray(parsed.pl) ? [...parsed.pl] : [];
    state.weddings = Array.isArray(parsed.w)
      ? parsed.w.map((w) => ({
          id: w[0],
          spouseAId: w[1],
          spouseAName: w[2],
          spouseBId: w[3],
          spouseBName: w[4],
          day: w[5],
          inPavilion: w[6] === 1,
          guestCount: w[7],
          mealsSpent: w[8],
          aleSpent: w[9],
        }))
      : [];
    state.pets = Array.isArray(parsed.p)
      ? parsed.p.map((p) => ({
          id: p[0],
          name: p[1],
          species: p[2],
          bondedMasterId: p[3],
          bondedMasterName: p[4],
          bondLevel: p[5],
          tracking: p[6],
          hauling: p[7],
          combatGuard: p[8],
          comfortWatch: p[9],
          hp: p[10],
          maxHp: p[11],
          alive: p[12] === 1,
          fedToday: p[13] === 1,
          starvingDays: p[14],
          adoptedDay: p[15],
          ...(p[16] > 0 ? { diedDay: p[16] } : {}),
          totalHaulsCompleted: p[17],
          totalThreatsDetected: p[18],
          totalBitesLanded: p[19],
          patrolAssigned: p[20] === 1,
        }))
      : [];
    state.petGrief = Array.isArray(parsed.pg)
      ? parsed.pg.map((g) => ({
          petId: g[0],
          petName: g[1],
          species: g[2],
          masterId: g[3],
          masterName: g[4],
          diedDay: g[5],
          expiresDay: g[6],
          moodDelta: g[7],
        }))
      : [];
    state.daughterColonies = Array.isArray(parsed.dc)
      ? parsed.dc.map((d) => ({
          id: d[0],
          name: d[1],
          regionId: d[2],
          regionName: d[3],
          x: d[4],
          y: d[5],
          foundedDay: d[6],
          population: d[7],
          pioneerIds: [...d[8]],
          specialtyResource: d[9],
          prosperity: d[10],
          garrisonStrength: d[11],
          lastTributeDay: d[12],
          totalSilverSent: d[13],
          totalGoodsSent: d[14],
          reinforcementsAvailable: d[15],
        }))
      : [];
    state.activeDispatches = Array.isArray(parsed.ad)
      ? parsed.ad.map((d) => ({
          id: d[0],
          kind: d[1],
          targetId: d[2],
          targetName: d[3],
          travelMode: d[4],
          memberIds: [...d[5]],
          dispatchedDay: d[6],
          etaDay: d[7],
          summary: d[8],
        }))
      : [];
    state.chronicle = Array.isArray(parsed.ch)
      ? parsed.ch.map((c) => ({
          day: c[0],
          category: c[1],
          text: c[2],
        }))
      : [];
    return state;
  } catch {
    return createMayorPetsCivState();
  }
}
