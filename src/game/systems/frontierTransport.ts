import type { ExtendedResourceType, Resources, SeasonType } from '../types';

// ============================================================================
// Wave 34: Frontier Fishing Piers, Wild Horses & Mounted Riding,
// River Boats & Colony Transport Fleet (100% Deterministic, Zero Freebies)
// ============================================================================

export type FrontierTransportTechId =
  | 'river_fishing'
  | 'horse_taming'
  | 'sailing_wagons'
  | 'electricity'
  | 'transport_pods';

export type UnlockedTechInput = ReadonlySet<string> | readonly string[];

export type ResourcePool = Partial<Record<ExtendedResourceType, number>>;

// ── Constants ────────────────────────────────────────────────────────────────

export const FISHING_PIER_CATCH_BONUS = 0.4; // +40% catch rate
export const FISHING_PIER_MULTIPLIER = 1 + FISHING_PIER_CATCH_BONUS; // 1.4x
export const BASE_FISH_RAW_FOOD_PER_DAY = 8;
export const PEARL_TRINKET_MIN_SILVER = 4;
export const PEARL_TRINKET_MAX_SILVER = 8;
export const PEARL_TRINKET_SILVER_CAP_PER_DAY = 8;
export const PEARL_TRINKET_MAX_PER_STEP = 3;
export const PEARL_TRINKET_MAX_SILVER_PER_STEP = 24;

export const FISHING_SEASON_MULTIPLIERS: Readonly<Record<SeasonType, number>> = Object.freeze({
  spring: 1.15,
  summer: 1.15,
  autumn: 1.0,
  winter: 0.55,
});

export const FISHING_PIER_BUILD_COST: Readonly<Partial<Record<ExtendedResourceType, number>>> =
  Object.freeze({
    wood: 30,
    steel: 6,
  });

export const MAX_WILD_HERD_SIZE = 6;
export const MAX_HORSE_HERD_CAP = 6;
export const HORSE_TAME_RAW_FOOD_COST = 4;
export const HORSE_MIN_RIDEABLE_HEALTH = 40;
export const MOUNTED_MAP_SPEED_MULTIPLIER = 1.55;
export const MOUNTED_CARAVAN_SPEED_MULTIPLIER = 1.45;

export const MAX_TRANSPORT_FLEET_SIZE = 8;
export const BASE_FOOT_TILES_PER_DAY = 4;
export const MIN_DISPATCH_DURABILITY = 20;

export const HORSE_COATS = [
  'bay',
  'chestnut',
  'dapple_grey',
  'black_stallion',
  'palomino',
] as const;

export type HorseCoat = (typeof HORSE_COATS)[number];

const COAT_TAME_MODIFIER: Readonly<Record<HorseCoat, number>> = Object.freeze({
  bay: 1.0,
  chestnut: 0.96,
  dapple_grey: 1.05,
  black_stallion: 0.88,
  palomino: 1.0,
});

const HORSE_NAME_POOL: readonly string[] = Object.freeze([
  'Briar',
  'Cinder',
  'Dusty',
  'Kestrel',
  'Meadow',
  'Flint',
  'Copper',
  'Willow',
  'Sable',
  'Clover',
  'Thistle',
  'Rowan',
  'Tanner',
  'Bramble',
  'Storm',
  'Juniper',
  'Ash',
  'Ember',
]);

// ── Deterministic PRNG Helpers (Zero non-deterministic RNG) ──────────────────

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function round2(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 100) / 100;
}

function round3(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.round(value * 1000) / 1000;
}

function hashSalt(input: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function mixSeed(seed: number, salt: number | string = 0): number {
  const s = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const k = typeof salt === 'string' ? hashSalt(salt) : (Math.trunc(salt) >>> 0);
  let x = (s ^ Math.imul(k ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d) >>> 0;
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b) >>> 0;
  x ^= x >>> 16;
  return x >>> 0;
}

/** Deterministic PRNG stream (Mulberry32) yielding numbers in [0, 1). */
function createDeterministicRng(seed: number, salt: number | string = 0): () => number {
  let state = mixSeed(seed, salt);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function normalizeTechSet(unlockedTechs: UnlockedTechInput): Set<string> {
  if (unlockedTechs instanceof Set) {
    return new Set<string>(unlockedTechs);
  }
  const set = new Set<string>();
  for (const tech of unlockedTechs) {
    if (typeof tech === 'string' && tech.length > 0) {
      set.add(tech);
    }
  }
  return set;
}

function getResourceAmount(resources: ResourcePool, key: ExtendedResourceType): number {
  const val = resources[key];
  return typeof val === 'number' && Number.isFinite(val) ? val : 0;
}

function checkMissingResources(
  resources: ResourcePool,
  cost: Readonly<Partial<Record<ExtendedResourceType, number>>>
): Partial<Record<ExtendedResourceType, number>> {
  const missing: Partial<Record<ExtendedResourceType, number>> = {};
  for (const [k, rawNeed] of Object.entries(cost) as [ExtendedResourceType, number][]) {
    if (!Number.isFinite(rawNeed) || rawNeed <= 0) continue;
    const have = getResourceAmount(resources, k);
    if (have < rawNeed) {
      missing[k] = round2(rawNeed - have);
    }
  }
  return missing;
}

function debitResourcesAtomic(
  resources: ResourcePool,
  cost: Readonly<Partial<Record<ExtendedResourceType, number>>>
): boolean {
  const missing = checkMissingResources(resources, cost);
  if (Object.keys(missing).length > 0) return false;
  for (const [k, rawNeed] of Object.entries(cost) as [ExtendedResourceType, number][]) {
    if (!Number.isFinite(rawNeed) || rawNeed <= 0) continue;
    const have = getResourceAmount(resources, k);
    resources[k] = round2(have - rawNeed);
  }
  return true;
}

// ============================================================================
// 1. River & Lake Fishing (FishingPier & Angling)
// ============================================================================

export interface FishingPier {
  id: string;
  name: string;
  tileX: number;
  tileY: number;
  built: boolean;
  condition: number; // 0..100
  totalFishCaught: number;
  totalPearlsFound: number;
}

export interface FishingCatchResult {
  rawFood: number;
  freshFishCount: number;
  pearlTrinkets: number;
  pearlSilverBonus: number;
  iceFishing: boolean;
  season: SeasonType;
  seasonMultiplier: number;
  pierMultiplier: number;
  skillMultiplier: number;
  effectiveRatePerDay: number;
  catchLabel: string;
}

export interface BuildFishingPierResult {
  ok: boolean;
  reason?: 'requires_water_access' | 'insufficient_resources';
  pier: FishingPier | null;
  costPaid: Partial<Record<ExtendedResourceType, number>>;
  missingResources?: Partial<Record<ExtendedResourceType, number>>;
  chronicleLine: string;
}

/**
 * Builds a real timber-and-steel Fishing Pier on river or lakeside access.
 * Atomically debits real Wood + Steel (zero freebies).
 */
export function buildFishingPier(
  resources: ResourcePool,
  opts: {
    hasWaterAccess: boolean;
    tileX?: number;
    tileY?: number;
    name?: string;
    id?: string;
  }
): BuildFishingPierResult {
  if (!opts.hasWaterAccess) {
    return {
      ok: false,
      reason: 'requires_water_access',
      pier: null,
      costPaid: {},
      chronicleLine: 'Cannot build Fishing Pier without river or lake shore access.',
    };
  }

  const missing = checkMissingResources(resources, FISHING_PIER_BUILD_COST);
  if (Object.keys(missing).length > 0) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      pier: null,
      costPaid: {},
      missingResources: missing,
      chronicleLine: 'Insufficient Wood or Steel to construct a Fishing Pier.',
    };
  }

  debitResourcesAtomic(resources, FISHING_PIER_BUILD_COST);
  const pier: FishingPier = {
    id: opts.id ?? 'pier_1',
    name: opts.name ?? 'Timber Fishing Pier',
    tileX: Math.trunc(opts.tileX ?? 0),
    tileY: Math.trunc(opts.tileY ?? 0),
    built: true,
    condition: 100,
    totalFishCaught: 0,
    totalPearlsFound: 0,
  };

  return {
    ok: true,
    pier,
    costPaid: { ...FISHING_PIER_BUILD_COST },
    chronicleLine: `Built ${pier.name} (+40% angling catch rate).`,
  };
}

/**
 * Deterministic river/lake angling yield step.
 * - Scales by angler skill (1..20), season (spring/summer 1.15x, autumn 1.0x, winter 0.55x ice-fishing),
 *   and built Fishing Pier (+40% catch rate).
 * - Produces Fresh Fish (`raw_food`) plus a rare, capped, non-arbitrage `pearl_trinket` Silver bonus.
 */
export function stepFishingCatch(
  anglerSkill: number,
  season: SeasonType,
  pierBuilt: boolean,
  seed: number,
  dtDays: number
): FishingCatchResult {
  const safeSeason: SeasonType = season in FISHING_SEASON_MULTIPLIERS ? season : 'autumn';
  const clampedSkill = clamp(anglerSkill, 1, 20);
  const clampedDtDays = clamp(dtDays, 0, 30);
  const iceFishing = safeSeason === 'winter';

  const skillMultiplier = round3(0.525 + clampedSkill * 0.075);
  const seasonMultiplier = FISHING_SEASON_MULTIPLIERS[safeSeason];
  const pierMultiplier = pierBuilt ? FISHING_PIER_MULTIPLIER : 1.0;
  const effectiveRatePerDay = round3(
    BASE_FISH_RAW_FOOD_PER_DAY * skillMultiplier * seasonMultiplier * pierMultiplier
  );

  if (clampedDtDays <= 0) {
    return {
      rawFood: 0,
      freshFishCount: 0,
      pearlTrinkets: 0,
      pearlSilverBonus: 0,
      iceFishing,
      season: safeSeason,
      seasonMultiplier,
      pierMultiplier,
      skillMultiplier,
      effectiveRatePerDay,
      catchLabel: 'No fishing time elapsed.',
    };
  }

  // Deterministic draws shared cleanly across conditions so higher skill/season/pier
  // is strictly monotonic for the same seed.
  const rng = createDeterministicRng(seed, 'fishing_catch_v1');
  const varianceRoll = rng();
  const fractionalFishRoll = rng();

  const dailyVariance = 0.9 + varianceRoll * 0.2; // 0.90 .. 1.10
  const expectedFish = effectiveRatePerDay * clampedDtDays * dailyVariance;
  const wholeFish = Math.floor(expectedFish);
  const fracFish = expectedFish - wholeFish;
  const freshFishCount = Math.max(0, wholeFish + (fractionalFishRoll < fracFish ? 1 : 0));

  // Rare pearl_trinket bonus: Poisson-scaled to dtDays (micro-step safe, non-arbitrage)
  // and strictly capped per day and per step.
  const pearlRatePerDay =
    (0.08 + clampedSkill * 0.008) * seasonMultiplier * (pierBuilt ? FISHING_PIER_MULTIPLIER : 1.0);
  const daySlices = Math.min(PEARL_TRINKET_MAX_PER_STEP, Math.max(1, Math.ceil(clampedDtDays)));
  const maxAllowedSilver = Math.min(
    PEARL_TRINKET_MAX_SILVER_PER_STEP,
    Math.max(
      PEARL_TRINKET_SILVER_CAP_PER_DAY,
      Math.ceil(clampedDtDays) * PEARL_TRINKET_SILVER_CAP_PER_DAY
    )
  );

  let remainingDays = clampedDtDays;
  let pearlTrinkets = 0;
  let pearlSilverBonus = 0;

  for (let slice = 0; slice < daySlices && remainingDays > 0; slice++) {
    const sliceDays = Math.min(1, remainingDays);
    remainingDays = Math.max(0, remainingDays - sliceDays);
    const sliceProb = clamp(1 - Math.exp(-pearlRatePerDay * sliceDays), 0, 0.55);
    const pearlRoll = rng();
    const silverRoll = rng();
    if (pearlRoll < sliceProb && pearlTrinkets < PEARL_TRINKET_MAX_PER_STEP) {
      const valueSpan = PEARL_TRINKET_MAX_SILVER - PEARL_TRINKET_MIN_SILVER + 1;
      const singlePearlSilver = PEARL_TRINKET_MIN_SILVER + Math.floor(silverRoll * valueSpan);
      const boundedSilver = Math.min(
        PEARL_TRINKET_SILVER_CAP_PER_DAY,
        Math.max(0, maxAllowedSilver - pearlSilverBonus),
        singlePearlSilver
      );
      if (boundedSilver > 0) {
        pearlTrinkets += 1;
        pearlSilverBonus += boundedSilver;
      }
    }
  }

  const modeLabel = iceFishing ? 'Ice-fishing haul' : pierBuilt ? 'Pier catch' : 'Riverbank catch';
  const pearlSuffix =
    pearlTrinkets > 0
      ? ` + ${pearlTrinkets} Pearl Trinket${pearlTrinkets > 1 ? 's' : ''} (+${pearlSilverBonus} Silver)`
      : '';
  const catchLabel = `${modeLabel}: ${freshFishCount} Fresh Fish${pearlSuffix}`;

  return {
    rawFood: freshFishCount,
    freshFishCount,
    pearlTrinkets,
    pearlSilverBonus,
    iceFishing,
    season: safeSeason,
    seasonMultiplier,
    pierMultiplier,
    skillMultiplier,
    effectiveRatePerDay,
    catchLabel,
  };
}

// ============================================================================
// 2. Wild Horses, Taming & Mounted Riding
// ============================================================================

export interface HorseRecord {
  id: string;
  name: string;
  coat: HorseCoat;
  tamed: boolean;
  tameProgress: number; // 0..100
  riderPawnId: string | null;
  health: number; // 0..100
  stabled: boolean;
  ageDays: number;
}

export interface AttemptTameHorseResult {
  ok: boolean;
  reason?: 'already_tamed' | 'insufficient_raw_food' | 'horse_incapacitated';
  horse: HorseRecord;
  rawFoodSpent: number;
  remainingRawFood: number;
  progressGained: number;
  tameProgress: number;
  newlyTamed: boolean;
  tamed: boolean;
  chronicleLine: string;
}

export interface AssignHorseMountResult {
  ok: boolean;
  reason?:
    | 'invalid_pawn'
    | 'horse_not_found'
    | 'horse_not_tamed'
    | 'horse_unhealthy'
    | 'horse_already_assigned';
  horse: HorseRecord | null;
  pawnId: string;
  previousHorseId: string | null;
  alreadyAssigned: boolean;
  mapSpeedMultiplier: number;
  caravanSpeedMultiplier: number;
  chronicleLine: string;
}

export interface DismountHorseResult {
  ok: boolean;
  reason?: 'not_mounted';
  dismountedHorseId: string | null;
  dismountedCount: number;
  chronicleLine: string;
}

export interface MountedSpeedMultiplier {
  mounted: boolean;
  horseId: string | null;
  horseName: string | null;
  mapSpeedMultiplier: number; // 1.55 when mounted on healthy tamed horse, else 1.0
  caravanSpeedMultiplier: number; // 1.45 when mounted on healthy tamed horse, else 1.0
}

/**
 * Spawns a deterministic wild frontier horse herd up to the cap of 6 horses.
 */
export function spawnWildHorses(seed: number, count: number): HorseRecord[] {
  const safeCount = Math.trunc(clamp(count, 0, MAX_WILD_HERD_SIZE));
  if (safeCount <= 0) return [];

  const rng = createDeterministicRng(seed, 'wild_horses_v1');
  const seedTag = (mixSeed(seed, 'herd_id') & 0xffff).toString(36);
  const availableNames = [...HORSE_NAME_POOL];
  const herd: HorseRecord[] = [];

  for (let i = 0; i < safeCount; i++) {
    const nameIdx = Math.floor(rng() * availableNames.length);
    const [pickedName] = availableNames.splice(nameIdx, 1);
    const coat = HORSE_COATS[Math.floor(rng() * HORSE_COATS.length)];
    const health = 85 + Math.floor(rng() * 16); // 85..100
    const ageDays = 18 + Math.floor(rng() * 73); // 18..90

    herd.push({
      id: `horse_${seedTag}_${i + 1}`,
      name: pickedName ?? `Mustang ${i + 1}`,
      coat,
      tamed: false,
      tameProgress: 0,
      riderPawnId: null,
      health,
      stabled: false,
      ageDays,
    });
  }

  return herd;
}

/**
 * Conducts a paid horse taming session:
 * - Requires and spends 4 Raw Food per session (zero freebies).
 * - Advances `tameProgress` deterministically based on handler Animals/Social skill (1..20).
 * - When `tameProgress >= 100`, the horse becomes tamed and joins the colony herd.
 */
export function attemptTameHorse(
  horse: HorseRecord,
  handlerSkill: number,
  rawFoodAvailable: number,
  seed: number
): AttemptTameHorseResult {
  const safeAvailable = Number.isFinite(rawFoodAvailable) ? Math.max(0, rawFoodAvailable) : 0;

  if (horse.tamed) {
    return {
      ok: false,
      reason: 'already_tamed',
      horse,
      rawFoodSpent: 0,
      remainingRawFood: safeAvailable,
      progressGained: 0,
      tameProgress: horse.tameProgress,
      newlyTamed: false,
      tamed: true,
      chronicleLine: `${horse.name} is already tamed in the colony herd.`,
    };
  }

  if (horse.health <= 0) {
    return {
      ok: false,
      reason: 'horse_incapacitated',
      horse,
      rawFoodSpent: 0,
      remainingRawFood: safeAvailable,
      progressGained: 0,
      tameProgress: horse.tameProgress,
      newlyTamed: false,
      tamed: false,
      chronicleLine: `${horse.name} is too injured to participate in taming.`,
    };
  }

  if (safeAvailable < HORSE_TAME_RAW_FOOD_COST) {
    return {
      ok: false,
      reason: 'insufficient_raw_food',
      horse,
      rawFoodSpent: 0,
      remainingRawFood: safeAvailable,
      progressGained: 0,
      tameProgress: horse.tameProgress,
      newlyTamed: false,
      tamed: false,
      chronicleLine: `Need ${HORSE_TAME_RAW_FOOD_COST} Raw Food to tame ${horse.name} (only ${Math.floor(safeAvailable)} available).`,
    };
  }

  const clampedSkill = clamp(handlerSkill, 1, 20);
  const rng = createDeterministicRng(seed, `tame_${horse.id}_${Math.round(horse.tameProgress)}`);
  const jitter = 0.88 + rng() * 0.24; // 0.88 .. 1.12
  const coatMod = COAT_TAME_MODIFIER[horse.coat] ?? 1.0;
  const baseGain = 14 + clampedSkill * 2.1;
  const progressGained = Math.max(8, Math.round(baseGain * coatMod * jitter));

  const nextProgress = clamp(Math.round(horse.tameProgress + progressGained), 0, 100);
  const remainingRawFood = round2(safeAvailable - HORSE_TAME_RAW_FOOD_COST);

  horse.tameProgress = nextProgress;
  let newlyTamed = false;
  if (horse.tameProgress >= 100) {
    horse.tameProgress = 100;
    horse.tamed = true;
    newlyTamed = true;
  }

  const chronicleLine = newlyTamed
    ? `${horse.name} (${horse.coat.replace('_', ' ')}) was tamed for ${HORSE_TAME_RAW_FOOD_COST} Raw Food and joined the colony herd!`
    : `Fed ${horse.name} ${HORSE_TAME_RAW_FOOD_COST} Raw Food (+${progressGained}% taming, now ${horse.tameProgress}%).`;

  return {
    ok: true,
    horse,
    rawFoodSpent: HORSE_TAME_RAW_FOOD_COST,
    remainingRawFood,
    progressGained,
    tameProgress: horse.tameProgress,
    newlyTamed,
    tamed: horse.tamed,
    chronicleLine,
  };
}

/**
 * Convenience helper that executes `attemptTameHorse` and atomically debits `resources.raw_food`.
 */
export function attemptTameHorseFromResources(
  horse: HorseRecord,
  handlerSkill: number,
  resources: ResourcePool,
  seed: number
): AttemptTameHorseResult {
  const available = getResourceAmount(resources, 'raw_food');
  const result = attemptTameHorse(horse, handlerSkill, available, seed);
  if (result.ok && result.rawFoodSpent > 0) {
    resources.raw_food = round2(available - result.rawFoodSpent);
  }
  return result;
}

/**
 * Assigns a healthy tamed horse to a rider with strict 1-to-1 custody:
 * - A horse can have at most one rider (refuses to steal another rider's horse).
 * - A rider can ride at most one horse (if already riding another horse, cleanly dismounts the previous one).
 */
export function assignHorseMount(
  horses: HorseRecord[],
  horseId: string,
  pawnId: string
): AssignHorseMountResult {
  if (typeof pawnId !== 'string' || pawnId.trim().length === 0) {
    return {
      ok: false,
      reason: 'invalid_pawn',
      horse: null,
      pawnId,
      previousHorseId: null,
      alreadyAssigned: false,
      mapSpeedMultiplier: 1.0,
      caravanSpeedMultiplier: 1.0,
      chronicleLine: 'Cannot assign horse mount to an invalid colonist ID.',
    };
  }

  const target = horses.find((h) => h.id === horseId);
  if (!target) {
    return {
      ok: false,
      reason: 'horse_not_found',
      horse: null,
      pawnId,
      previousHorseId: null,
      alreadyAssigned: false,
      mapSpeedMultiplier: 1.0,
      caravanSpeedMultiplier: 1.0,
      chronicleLine: `Horse ${horseId} was not found in the herd.`,
    };
  }

  if (!target.tamed) {
    return {
      ok: false,
      reason: 'horse_not_tamed',
      horse: target,
      pawnId,
      previousHorseId: null,
      alreadyAssigned: false,
      mapSpeedMultiplier: 1.0,
      caravanSpeedMultiplier: 1.0,
      chronicleLine: `${target.name} is still wild and must be tamed before riding.`,
    };
  }

  if (target.health < HORSE_MIN_RIDEABLE_HEALTH) {
    return {
      ok: false,
      reason: 'horse_unhealthy',
      horse: target,
      pawnId,
      previousHorseId: null,
      alreadyAssigned: false,
      mapSpeedMultiplier: 1.0,
      caravanSpeedMultiplier: 1.0,
      chronicleLine: `${target.name} is injured (${target.health}% health) and needs rest before riding.`,
    };
  }

  if (target.riderPawnId !== null && target.riderPawnId !== pawnId) {
    return {
      ok: false,
      reason: 'horse_already_assigned',
      horse: target,
      pawnId,
      previousHorseId: null,
      alreadyAssigned: false,
      mapSpeedMultiplier: 1.0,
      caravanSpeedMultiplier: 1.0,
      chronicleLine: `${target.name} is already mounted by ${target.riderPawnId}.`,
    };
  }

  const alreadyAssigned = target.riderPawnId === pawnId;
  let previousHorseId: string | null = null;

  // Enforce strict 1-to-1 custody: dismount pawn from any other horse first.
  for (const h of horses) {
    if (h.id !== target.id && h.riderPawnId === pawnId) {
      if (previousHorseId === null) previousHorseId = h.id;
      h.riderPawnId = null;
    }
  }

  target.riderPawnId = pawnId;
  target.stabled = false;

  return {
    ok: true,
    horse: target,
    pawnId,
    previousHorseId,
    alreadyAssigned,
    mapSpeedMultiplier: MOUNTED_MAP_SPEED_MULTIPLIER,
    caravanSpeedMultiplier: MOUNTED_CARAVAN_SPEED_MULTIPLIER,
    chronicleLine: alreadyAssigned
      ? `${pawnId} remains mounted on ${target.name}.`
      : previousHorseId
        ? `${pawnId} switched mounts from ${previousHorseId} to ${target.name} (1.55x move / 1.45x caravan).`
        : `${pawnId} mounted ${target.name} (1.55x move / 1.45x caravan).`,
  };
}

/**
 * Dismounts a rider from any horse they are currently riding.
 */
export function dismountHorse(
  horses: HorseRecord[],
  pawnId: string,
  moveToStable = false
): DismountHorseResult {
  let dismountedHorseId: string | null = null;
  let dismountedCount = 0;

  for (const h of horses) {
    if (h.riderPawnId === pawnId) {
      if (dismountedHorseId === null) dismountedHorseId = h.id;
      h.riderPawnId = null;
      if (moveToStable) h.stabled = true;
      dismountedCount += 1;
    }
  }

  if (dismountedCount === 0) {
    return {
      ok: false,
      reason: 'not_mounted',
      dismountedHorseId: null,
      dismountedCount: 0,
      chronicleLine: `${pawnId} is not mounted on any horse.`,
    };
  }

  return {
    ok: true,
    dismountedHorseId,
    dismountedCount,
    chronicleLine: `${pawnId} dismounted ${dismountedHorseId}${moveToStable ? ' and stabled the horse' : ''}.`,
  };
}

/**
 * Returns mounted movement & world caravan speed multipliers for `pawnId`:
 * - 1.55x map movement & 1.45x world caravan speed when mounted on a healthy tamed horse.
 * - 1.0x / 1.0x otherwise.
 */
export function getMountedSpeedMultiplier(
  horses: readonly HorseRecord[],
  pawnId: string
): MountedSpeedMultiplier {
  if (typeof pawnId !== 'string' || pawnId.length === 0) {
    return {
      mounted: false,
      horseId: null,
      horseName: null,
      mapSpeedMultiplier: 1.0,
      caravanSpeedMultiplier: 1.0,
    };
  }

  const mount = horses.find(
    (h) => h.riderPawnId === pawnId && h.tamed && h.health >= HORSE_MIN_RIDEABLE_HEALTH
  );

  if (!mount) {
    return {
      mounted: false,
      horseId: null,
      horseName: null,
      mapSpeedMultiplier: 1.0,
      caravanSpeedMultiplier: 1.0,
    };
  }

  return {
    mounted: true,
    horseId: mount.id,
    horseName: mount.name,
    mapSpeedMultiplier: MOUNTED_MAP_SPEED_MULTIPLIER,
    caravanSpeedMultiplier: MOUNTED_CARAVAN_SPEED_MULTIPLIER,
  };
}

/** Counts healthy tamed horses ready to support riding or hitching to overland wagons. */
export function countTamedHorses(horses: readonly HorseRecord[]): number {
  let total = 0;
  for (const h of horses) {
    if (h.tamed && h.health >= HORSE_MIN_RIDEABLE_HEALTH) {
      total += 1;
    }
  }
  return total;
}

/** Advances horse ages and gently heals resting/stabled horses over `dtDays`. */
export function stepHorseHerd(horses: HorseRecord[], dtDays: number): void {
  const safeDt = clamp(dtDays, 0, 30);
  if (safeDt <= 0) return;

  for (const h of horses) {
    h.ageDays = round2(h.ageDays + safeDt);
    if (h.health > 0 && h.health < 100) {
      const healRate = h.stabled ? 14 : h.riderPawnId === null ? 6 : 2;
      h.health = clamp(Math.round(h.health + healRate * safeDt), 0, 100);
    }
    // Safety guard: dismount injured horse automatically if health fell below rideable threshold
    if (h.riderPawnId !== null && (!h.tamed || h.health < HORSE_MIN_RIDEABLE_HEALTH)) {
      h.riderPawnId = null;
    }
  }
}

// ============================================================================
// 3. Colony Transport Fleet (Boats, Overland Wagons, Steam Rovers & Pods)
// ============================================================================

export type TransportModeId =
  | 'river_skiff'
  | 'trade_barge'
  | 'horse_wagon'
  | 'steam_rover'
  | 'transport_pod';

export type TransportTerrainAffinity = 'river' | 'overland' | 'air';

export type TransportFuelType = 'none' | 'chemfuel';

export interface TransportCatalogEntry {
  id: TransportModeId;
  name: string;
  shortName: string;
  description: string;
  requiredTech: 'sailing_wagons' | 'electricity' | 'transport_pods';
  buildCost: Readonly<Partial<Record<ExtendedResourceType, number>>>;
  cargoCapacityKg: number;
  speedMultiplier: number; // 1.3x .. 6.0x
  terrainAffinity: TransportTerrainAffinity;
  fuelType: TransportFuelType;
  chemfuelPerTile: number;
  launchBaseChemfuel: number;
  requiresRiverAccess: boolean;
  requiredTamedHorses: number;
  minTransitDays: number;
}

export const TRANSPORT_MODE_IDS: readonly TransportModeId[] = Object.freeze([
  'river_skiff',
  'trade_barge',
  'horse_wagon',
  'steam_rover',
  'transport_pod',
]);

export const TRANSPORT_CATALOG: Readonly<Record<TransportModeId, TransportCatalogEntry>> =
  Object.freeze({
    river_skiff: Object.freeze({
      id: 'river_skiff',
      name: 'River Skiff',
      shortName: 'Skiff',
      description: 'Light timber-and-sail river skiff for fast zero-fuel waterway scouting and light cargo.',
      requiredTech: 'sailing_wagons',
      buildCost: Object.freeze({ wood: 45, steel: 8 }),
      cargoCapacityKg: 160,
      speedMultiplier: 1.5,
      terrainAffinity: 'river',
      fuelType: 'none',
      chemfuelPerTile: 0,
      launchBaseChemfuel: 0,
      requiresRiverAccess: true,
      requiredTamedHorses: 0,
      minTransitDays: 0.5,
    }),
    trade_barge: Object.freeze({
      id: 'trade_barge',
      name: 'River Trade Barge',
      shortName: 'Barge',
      description: 'Wide-beamed river freight barge hauling bulk timber, grain, and trade goods with zero fuel cost.',
      requiredTech: 'sailing_wagons',
      buildCost: Object.freeze({ wood: 95, steel: 28, silver: 30 }),
      cargoCapacityKg: 520,
      speedMultiplier: 1.3,
      terrainAffinity: 'river',
      fuelType: 'none',
      chemfuelPerTile: 0,
      launchBaseChemfuel: 0,
      requiresRiverAccess: true,
      requiredTamedHorses: 0,
      minTransitDays: 0.5,
    }),
    horse_wagon: Object.freeze({
      id: 'horse_wagon',
      name: 'Overland Horse Wagon',
      shortName: 'Wagon',
      description: 'Iron-rimmed frontier caravan wagon pulled by tamed colony horses across overland roads.',
      requiredTech: 'sailing_wagons',
      buildCost: Object.freeze({ wood: 65, steel: 18 }),
      cargoCapacityKg: 340,
      speedMultiplier: 1.65,
      terrainAffinity: 'overland',
      fuelType: 'none',
      chemfuelPerTile: 0,
      launchBaseChemfuel: 0,
      requiresRiverAccess: false,
      requiredTamedHorses: 1,
      minTransitDays: 0.5,
    }),
    steam_rover: Object.freeze({
      id: 'steam_rover',
      name: 'Frontier Steam Rover',
      shortName: 'Rover',
      description: 'Motorized armored expedition rover burning Chemfuel for rapid heavy overland runs.',
      requiredTech: 'electricity',
      buildCost: Object.freeze({ steel: 85, component: 3, wood: 20 }),
      cargoCapacityKg: 480,
      speedMultiplier: 2.8,
      terrainAffinity: 'overland',
      fuelType: 'chemfuel',
      chemfuelPerTile: 1.5,
      launchBaseChemfuel: 2,
      requiresRiverAccess: false,
      requiredTamedHorses: 0,
      minTransitDays: 0.4,
    }),
    transport_pod: Object.freeze({
      id: 'transport_pod',
      name: 'Orbital Transport Pod',
      shortName: 'Pod',
      description: 'Sub-orbital chem-boosted ballistic pod delivering cargo and crews across the map at 6x speed.',
      requiredTech: 'transport_pods',
      buildCost: Object.freeze({ steel: 110, component: 5 }),
      cargoCapacityKg: 300,
      speedMultiplier: 6.0,
      terrainAffinity: 'air',
      fuelType: 'chemfuel',
      chemfuelPerTile: 2.5,
      launchBaseChemfuel: 15,
      requiresRiverAccess: false,
      requiredTamedHorses: 0,
      minTransitDays: 0.25,
    }),
  });

export interface TransportTransitRecord {
  distanceTiles: number;
  cargoWeightKg: number;
  departDay: number;
  travelDays: number;
  returnDay: number;
  chemfuelBurned: number;
  destinationLabel?: string;
}

export interface TransportVehicle {
  id: string;
  modeId: TransportModeId;
  name: string;
  durability: number; // 0..100
  inTransit: boolean;
  transit: TransportTransitRecord | null;
  completedTrips: number;
  builtDay: number;
}

export interface TransportFleetState {
  vehicles: TransportVehicle[];
  nextSeq: number;
  currentDay: number;
  totalTripsCompleted: number;
  totalChemfuelBurned: number;
  totalCargoMovedKg: number;
}

export interface BuildTransportVehicleOptions {
  hasRiverAccess: boolean;
  tamedHorsesCount: number;
  currentDay?: number;
  customName?: string;
}

export interface BuildTransportVehicleResult {
  ok: boolean;
  reason?:
    | 'invalid_mode'
    | 'fleet_cap_reached'
    | 'tech_locked'
    | 'requires_river_access'
    | 'requires_tamed_horse'
    | 'insufficient_resources';
  vehicle: TransportVehicle | null;
  requiredTech?: string;
  costPaid: Partial<Record<ExtendedResourceType, number>>;
  missingResources?: Partial<Record<ExtendedResourceType, number>>;
  fleetCount: number;
  chronicleLine: string;
}

export interface DispatchTransportResult {
  ok: boolean;
  reason?:
    | 'vehicle_not_found'
    | 'vehicle_in_transit'
    | 'vehicle_damaged'
    | 'invalid_distance'
    | 'invalid_cargo'
    | 'cargo_over_capacity'
    | 'insufficient_chemfuel';
  vehicle: TransportVehicle | null;
  chemfuelRequired: number;
  chemfuelSpent: number;
  remainingChemfuel: number;
  departDay: number;
  travelDays: number;
  returnDay: number;
  cargoWeightKg: number;
  maxCargoKg: number;
  chronicleLine: string;
}

export interface CompletedTransportExpedition {
  vehicleId: string;
  modeId: TransportModeId;
  vehicleName: string;
  distanceTiles: number;
  cargoWeightKg: number;
  chemfuelBurned: number;
  departDay: number;
  returnDay: number;
  completedOnDay: number;
  destinationLabel?: string;
}

export interface StepTransportFleetResult {
  currentDay: number;
  completedExpeditions: CompletedTransportExpedition[];
  activeTransitCount: number;
  availableCount: number;
}

export function isTransportModeId(value: string): value is TransportModeId {
  return Object.prototype.hasOwnProperty.call(TRANSPORT_CATALOG, value);
}

export function createInitialTransportFleet(startDay = 1): TransportFleetState {
  return {
    vehicles: [],
    nextSeq: 1,
    currentDay: Math.max(1, round2(startDay)),
    totalTripsCompleted: 0,
    totalChemfuelBurned: 0,
    totalCargoMovedKg: 0,
  };
}

/**
 * Computes real Chemfuel required for a transport expedition of `distanceTiles`.
 * Returns 0 for non-motorized modes (River Skiff, Trade Barge, Horse Wagon).
 */
export function calculateTransportFuelCost(
  modeId: TransportModeId,
  distanceTiles: number
): number {
  const spec = TRANSPORT_CATALOG[modeId];
  if (!spec || spec.fuelType === 'none' || (spec.chemfuelPerTile <= 0 && spec.launchBaseChemfuel <= 0)) {
    return 0;
  }
  const safeDist = Number.isFinite(distanceTiles) ? Math.max(0, distanceTiles) : 0;
  if (safeDist <= 0) return 0;
  return Math.ceil(spec.launchBaseChemfuel + safeDist * spec.chemfuelPerTile);
}

/**
 * Computes realistic round-trip expedition travel time in game days based on
 * mode speed multiplier (1.3x..6.0x) and cargo load ratio.
 */
export function calculateTransportTravelDays(
  modeId: TransportModeId,
  distanceTiles: number,
  cargoWeightKg = 0
): number {
  const spec = TRANSPORT_CATALOG[modeId];
  if (!spec) return 1;
  const safeDist = Number.isFinite(distanceTiles) ? Math.max(0, distanceTiles) : 0;
  if (safeDist <= 0) return 0;

  const loadRatio =
    spec.cargoCapacityKg > 0 ? clamp(cargoWeightKg / spec.cargoCapacityKg, 0, 1) : 0;
  const loadFactor = 1 + loadRatio * 0.15;
  const roundTripTiles = safeDist * 2;
  const rawDays = (roundTripTiles / (BASE_FOOT_TILES_PER_DAY * spec.speedMultiplier)) * loadFactor;
  return round2(Math.max(spec.minTransitDays, rawDays));
}

/**
 * Constructs a new colony transport vehicle with atomic real resource debit (zero freebies):
 * - Enforces total fleet cap (8 vehicles).
 * - Enforces required tech (`sailing_wagons`, `electricity`, `transport_pods`).
 * - Enforces river access for river boats (`river_skiff`, `trade_barge`).
 * - Enforces tamed horse availability for `horse_wagon` (1 tamed horse per wagon).
 */
export function buildTransportVehicle(
  fleet: TransportFleetState,
  resources: ResourcePool,
  unlockedTechs: UnlockedTechInput,
  modeId: TransportModeId,
  opts: BuildTransportVehicleOptions
): BuildTransportVehicleResult {
  if (!isTransportModeId(modeId)) {
    return {
      ok: false,
      reason: 'invalid_mode',
      vehicle: null,
      costPaid: {},
      fleetCount: fleet.vehicles.length,
      chronicleLine: `Unknown transport mode: ${String(modeId)}.`,
    };
  }

  const spec = TRANSPORT_CATALOG[modeId];

  if (fleet.vehicles.length >= MAX_TRANSPORT_FLEET_SIZE) {
    return {
      ok: false,
      reason: 'fleet_cap_reached',
      vehicle: null,
      costPaid: {},
      fleetCount: fleet.vehicles.length,
      chronicleLine: `Transport fleet is at maximum capacity (${MAX_TRANSPORT_FLEET_SIZE} vehicles).`,
    };
  }

  const techSet = normalizeTechSet(unlockedTechs);
  if (!techSet.has(spec.requiredTech)) {
    return {
      ok: false,
      reason: 'tech_locked',
      vehicle: null,
      requiredTech: spec.requiredTech,
      costPaid: {},
      fleetCount: fleet.vehicles.length,
      chronicleLine: `${spec.name} requires researching ${spec.requiredTech} first.`,
    };
  }

  if (spec.requiresRiverAccess && !opts.hasRiverAccess) {
    return {
      ok: false,
      reason: 'requires_river_access',
      vehicle: null,
      costPaid: {},
      fleetCount: fleet.vehicles.length,
      chronicleLine: `${spec.name} requires river or navigable waterway access.`,
    };
  }

  if (spec.requiredTamedHorses > 0) {
    const horsesCommitted = fleet.vehicles.reduce(
      (sum, v) => sum + (TRANSPORT_CATALOG[v.modeId]?.requiredTamedHorses ?? 0),
      0
    );
    const availableTamedHorses = Math.max(0, Math.floor(opts.tamedHorsesCount || 0));
    if (availableTamedHorses < horsesCommitted + spec.requiredTamedHorses) {
      return {
        ok: false,
        reason: 'requires_tamed_horse',
        vehicle: null,
        costPaid: {},
        fleetCount: fleet.vehicles.length,
        chronicleLine: `${spec.name} requires at least ${horsesCommitted + spec.requiredTamedHorses} tamed horse(s) (have ${availableTamedHorses}).`,
      };
    }
  }

  const missing = checkMissingResources(resources, spec.buildCost);
  if (Object.keys(missing).length > 0) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      vehicle: null,
      costPaid: {},
      missingResources: missing,
      fleetCount: fleet.vehicles.length,
      chronicleLine: `Insufficient materials to build ${spec.name}.`,
    };
  }

  // Atomic commit: deduct all resources, then register vehicle.
  debitResourcesAtomic(resources, spec.buildCost);
  const seq = Math.max(1, Math.floor(fleet.nextSeq));
  fleet.nextSeq = seq + 1;
  const builtDay =
    opts.currentDay !== undefined && Number.isFinite(opts.currentDay)
      ? round2(opts.currentDay)
      : fleet.currentDay;

  const vehicle: TransportVehicle = {
    id: `veh_${seq}`,
    modeId,
    name: opts.customName?.trim() ? opts.customName.trim().slice(0, 32) : `${spec.name} #${seq}`,
    durability: 100,
    inTransit: false,
    transit: null,
    completedTrips: 0,
    builtDay,
  };

  fleet.vehicles.push(vehicle);

  return {
    ok: true,
    vehicle,
    costPaid: { ...spec.buildCost },
    fleetCount: fleet.vehicles.length,
    chronicleLine: `Constructed ${vehicle.name} (${spec.cargoCapacityKg} kg capacity, ${spec.speedMultiplier}x speed).`,
  };
}

/**
 * Dispatches a ready fleet vehicle on a distance expedition:
 * - Validates vehicle availability, durability, distance, cargo capacity, and Chemfuel stock.
 * - Deducts real Chemfuel for motorized/orbital modes (`steam_rover`, `transport_pod`).
 * - Computes realistic travel time & return day and marks vehicle `inTransit`.
 */
export function dispatchTransportExpedition(
  fleet: TransportFleetState,
  vehicleId: string,
  distanceTiles: number,
  chemfuelStock: number,
  cargoWeight: number,
  opts?: { departDay?: number; destinationLabel?: string }
): DispatchTransportResult {
  const safeFuelStock = Number.isFinite(chemfuelStock) ? Math.max(0, chemfuelStock) : 0;
  const vehicle = fleet.vehicles.find((v) => v.id === vehicleId) ?? null;

  if (!vehicle) {
    return {
      ok: false,
      reason: 'vehicle_not_found',
      vehicle: null,
      chemfuelRequired: 0,
      chemfuelSpent: 0,
      remainingChemfuel: safeFuelStock,
      departDay: fleet.currentDay,
      travelDays: 0,
      returnDay: fleet.currentDay,
      cargoWeightKg: 0,
      maxCargoKg: 0,
      chronicleLine: `Vehicle ${vehicleId} was not found in the transport fleet.`,
    };
  }

  const spec = TRANSPORT_CATALOG[vehicle.modeId];

  if (vehicle.inTransit) {
    return {
      ok: false,
      reason: 'vehicle_in_transit',
      vehicle,
      chemfuelRequired: 0,
      chemfuelSpent: 0,
      remainingChemfuel: safeFuelStock,
      departDay: vehicle.transit?.departDay ?? fleet.currentDay,
      travelDays: vehicle.transit?.travelDays ?? 0,
      returnDay: vehicle.transit?.returnDay ?? fleet.currentDay,
      cargoWeightKg: vehicle.transit?.cargoWeightKg ?? 0,
      maxCargoKg: spec.cargoCapacityKg,
      chronicleLine: `${vehicle.name} is already in transit until Day ${vehicle.transit?.returnDay ?? fleet.currentDay}.`,
    };
  }

  if (vehicle.durability < MIN_DISPATCH_DURABILITY) {
    return {
      ok: false,
      reason: 'vehicle_damaged',
      vehicle,
      chemfuelRequired: 0,
      chemfuelSpent: 0,
      remainingChemfuel: safeFuelStock,
      departDay: fleet.currentDay,
      travelDays: 0,
      returnDay: fleet.currentDay,
      cargoWeightKg: 0,
      maxCargoKg: spec.cargoCapacityKg,
      chronicleLine: `${vehicle.name} needs repairs before departing (${vehicle.durability}% durability).`,
    };
  }

  if (!Number.isFinite(distanceTiles) || distanceTiles <= 0) {
    return {
      ok: false,
      reason: 'invalid_distance',
      vehicle,
      chemfuelRequired: 0,
      chemfuelSpent: 0,
      remainingChemfuel: safeFuelStock,
      departDay: fleet.currentDay,
      travelDays: 0,
      returnDay: fleet.currentDay,
      cargoWeightKg: 0,
      maxCargoKg: spec.cargoCapacityKg,
      chronicleLine: 'Expedition distance must be greater than zero tiles.',
    };
  }

  if (!Number.isFinite(cargoWeight) || cargoWeight < 0) {
    return {
      ok: false,
      reason: 'invalid_cargo',
      vehicle,
      chemfuelRequired: 0,
      chemfuelSpent: 0,
      remainingChemfuel: safeFuelStock,
      departDay: fleet.currentDay,
      travelDays: 0,
      returnDay: fleet.currentDay,
      cargoWeightKg: 0,
      maxCargoKg: spec.cargoCapacityKg,
      chronicleLine: 'Cargo weight cannot be negative.',
    };
  }

  if (cargoWeight > spec.cargoCapacityKg) {
    return {
      ok: false,
      reason: 'cargo_over_capacity',
      vehicle,
      chemfuelRequired: 0,
      chemfuelSpent: 0,
      remainingChemfuel: safeFuelStock,
      departDay: fleet.currentDay,
      travelDays: 0,
      returnDay: fleet.currentDay,
      cargoWeightKg: round2(cargoWeight),
      maxCargoKg: spec.cargoCapacityKg,
      chronicleLine: `${vehicle.name} cannot haul ${round2(cargoWeight)} kg (capacity ${spec.cargoCapacityKg} kg).`,
    };
  }

  const chemfuelRequired = calculateTransportFuelCost(vehicle.modeId, distanceTiles);
  if (chemfuelRequired > 0 && safeFuelStock < chemfuelRequired) {
    return {
      ok: false,
      reason: 'insufficient_chemfuel',
      vehicle,
      chemfuelRequired,
      chemfuelSpent: 0,
      remainingChemfuel: safeFuelStock,
      departDay: fleet.currentDay,
      travelDays: 0,
      returnDay: fleet.currentDay,
      cargoWeightKg: round2(cargoWeight),
      maxCargoKg: spec.cargoCapacityKg,
      chronicleLine: `${vehicle.name} requires ${chemfuelRequired} Chemfuel for a ${round2(distanceTiles)}-tile expedition (only ${Math.floor(safeFuelStock)} in stock).`,
    };
  }

  const departDay =
    opts?.departDay !== undefined && Number.isFinite(opts.departDay)
      ? round2(Math.max(fleet.currentDay, opts.departDay))
      : fleet.currentDay;
  const travelDays = calculateTransportTravelDays(vehicle.modeId, distanceTiles, cargoWeight);
  const returnDay = round2(departDay + travelDays);
  const remainingChemfuel = round2(safeFuelStock - chemfuelRequired);
  const cleanLabel = opts?.destinationLabel?.trim().slice(0, 32);

  vehicle.inTransit = true;
  vehicle.transit = {
    distanceTiles: round2(distanceTiles),
    cargoWeightKg: round2(cargoWeight),
    departDay,
    travelDays,
    returnDay,
    chemfuelBurned: chemfuelRequired,
    ...(cleanLabel ? { destinationLabel: cleanLabel } : {}),
  };

  fleet.totalChemfuelBurned = round2(fleet.totalChemfuelBurned + chemfuelRequired);

  const fuelNote = chemfuelRequired > 0 ? `, burned ${chemfuelRequired} Chemfuel` : ', 0 fuel burn';
  return {
    ok: true,
    vehicle,
    chemfuelRequired,
    chemfuelSpent: chemfuelRequired,
    remainingChemfuel,
    departDay,
    travelDays,
    returnDay,
    cargoWeightKg: round2(cargoWeight),
    maxCargoKg: spec.cargoCapacityKg,
    chronicleLine: `Dispatched ${vehicle.name} (${round2(distanceTiles)} tiles, ${round2(cargoWeight)} kg${fuelNote}; returns Day ${returnDay}).`,
  };
}

/**
 * Convenience helper that executes `dispatchTransportExpedition` and atomically debits `resources.chemfuel`.
 */
export function dispatchTransportExpeditionFromResources(
  fleet: TransportFleetState,
  vehicleId: string,
  distanceTiles: number,
  resources: ResourcePool,
  cargoWeight: number,
  opts?: { departDay?: number; destinationLabel?: string }
): DispatchTransportResult {
  const stock = getResourceAmount(resources, 'chemfuel');
  const result = dispatchTransportExpedition(fleet, vehicleId, distanceTiles, stock, cargoWeight, opts);
  if (result.ok && result.chemfuelSpent > 0) {
    resources.chemfuel = round2(stock - result.chemfuelSpent);
  }
  return result;
}

/**
 * Advances fleet simulation to `currentDay`, completing any expeditions whose `returnDay <= currentDay`.
 */
export function stepTransportFleet(
  fleet: TransportFleetState,
  currentDay: number
): StepTransportFleetResult {
  const safeDay = Number.isFinite(currentDay) ? round2(Math.max(fleet.currentDay, currentDay)) : fleet.currentDay;
  fleet.currentDay = safeDay;

  const completedExpeditions: CompletedTransportExpedition[] = [];
  let activeTransitCount = 0;
  let availableCount = 0;

  for (const vehicle of fleet.vehicles) {
    if (vehicle.inTransit && vehicle.transit) {
      if (safeDay >= vehicle.transit.returnDay) {
        const trip = vehicle.transit;
        vehicle.inTransit = false;
        vehicle.transit = null;
        vehicle.completedTrips += 1;

        const wear = Math.min(8, Math.max(2, Math.ceil(trip.distanceTiles / 8)));
        vehicle.durability = clamp(vehicle.durability - wear, MIN_DISPATCH_DURABILITY, 100);

        fleet.totalTripsCompleted += 1;
        fleet.totalCargoMovedKg = round2(fleet.totalCargoMovedKg + trip.cargoWeightKg);

        completedExpeditions.push({
          vehicleId: vehicle.id,
          modeId: vehicle.modeId,
          vehicleName: vehicle.name,
          distanceTiles: trip.distanceTiles,
          cargoWeightKg: trip.cargoWeightKg,
          chemfuelBurned: trip.chemfuelBurned,
          departDay: trip.departDay,
          returnDay: trip.returnDay,
          completedOnDay: safeDay,
          ...(trip.destinationLabel ? { destinationLabel: trip.destinationLabel } : {}),
        });
        availableCount += 1;
      } else {
        activeTransitCount += 1;
      }
    } else {
      availableCount += 1;
    }
  }

  return {
    currentDay: fleet.currentDay,
    completedExpeditions,
    activeTransitCount,
    availableCount,
  };
}

/**
 * Repairs a parked transport vehicle back to 100% durability for real Steel/Wood cost (zero freebies).
 */
export function repairTransportVehicle(
  fleet: TransportFleetState,
  vehicleId: string,
  resources: ResourcePool
): {
  ok: boolean;
  reason?: 'vehicle_not_found' | 'vehicle_in_transit' | 'already_full_durability' | 'insufficient_resources';
  costPaid: Partial<Record<ExtendedResourceType, number>>;
  durability: number;
} {
  const vehicle = fleet.vehicles.find((v) => v.id === vehicleId);
  if (!vehicle) {
    return { ok: false, reason: 'vehicle_not_found', costPaid: {}, durability: 0 };
  }
  if (vehicle.inTransit) {
    return { ok: false, reason: 'vehicle_in_transit', costPaid: {}, durability: vehicle.durability };
  }
  if (vehicle.durability >= 100) {
    return { ok: false, reason: 'already_full_durability', costPaid: {}, durability: 100 };
  }

  const missingDurability = 100 - vehicle.durability;
  const spec = TRANSPORT_CATALOG[vehicle.modeId];
  const cost: Partial<Record<ExtendedResourceType, number>> =
    spec.fuelType === 'chemfuel'
      ? { steel: Math.max(4, Math.ceil(missingDurability * 0.25)) }
      : { wood: Math.max(4, Math.ceil(missingDurability * 0.25)), steel: Math.max(2, Math.ceil(missingDurability * 0.1)) };

  if (!debitResourcesAtomic(resources, cost)) {
    return { ok: false, reason: 'insufficient_resources', costPaid: {}, durability: vehicle.durability };
  }

  vehicle.durability = 100;
  return { ok: true, costPaid: cost, durability: 100 };
}

// ============================================================================
// 4. Unified State & Compact Serialization (< 4 KB guaranteed at max cap)
// ============================================================================

export interface FrontierFishingStats {
  totalFreshFish: number;
  totalPearlTrinkets: number;
  totalPearlSilver: number;
}

export interface FrontierTransportState {
  fishingPier: FishingPier | null;
  fishingStats: FrontierFishingStats;
  horses: HorseRecord[];
  fleet: TransportFleetState;
}

export function createInitialFrontierTransportState(startDay = 1): FrontierTransportState {
  return {
    fishingPier: null,
    fishingStats: {
      totalFreshFish: 0,
      totalPearlTrinkets: 0,
      totalPearlSilver: 0,
    },
    horses: [],
    fleet: createInitialTransportFleet(startDay),
  };
}

interface CompactFishingPier {
  i: string;
  n: string;
  x: number;
  y: number;
  b: 0 | 1;
  c: number;
  f: number;
  p: number;
}

interface CompactHorse {
  i: string;
  n: string;
  c: number; // index into HORSE_COATS
  t: 0 | 1;
  p: number;
  r?: string;
  h: number;
  s?: 1;
  a: number;
}

interface CompactTransit {
  d: number;
  w: number;
  s: number;
  t: number;
  r: number;
  f: number;
  l?: string;
}

interface CompactVehicle {
  i: string;
  m: number; // index into TRANSPORT_MODE_IDS
  n: string;
  u: number;
  c: number;
  b: number;
  tr?: CompactTransit;
}

interface CompactFrontierTransportSave {
  v: 1;
  fp?: CompactFishingPier;
  fs: [number, number, number];
  h: CompactHorse[];
  fl: {
    s: number;
    d: number;
    tc: number;
    cf: number;
    cg: number;
    v: CompactVehicle[];
  };
}

/**
 * Serializes the full Frontier Transport state (pier, fishing stats, up to 6 horses,
 * up to 8 transport vehicles including active transit records) into compact JSON strictly < 4 KB.
 */
export function serializeFrontierTransportState(state: FrontierTransportState): string {
  const horsesCapped = state.horses.slice(0, MAX_HORSE_HERD_CAP);
  const vehiclesCapped = state.fleet.vehicles.slice(0, MAX_TRANSPORT_FLEET_SIZE);

  const compact: CompactFrontierTransportSave = {
    v: 1,
    ...(state.fishingPier
      ? {
          fp: {
            i: state.fishingPier.id.slice(0, 20),
            n: state.fishingPier.name.slice(0, 28),
            x: Math.trunc(state.fishingPier.tileX),
            y: Math.trunc(state.fishingPier.tileY),
            b: state.fishingPier.built ? 1 : 0,
            c: Math.round(clamp(state.fishingPier.condition, 0, 100)),
            f: Math.max(0, Math.round(state.fishingPier.totalFishCaught)),
            p: Math.max(0, Math.round(state.fishingPier.totalPearlsFound)),
          },
        }
      : {}),
    fs: [
      Math.max(0, Math.round(state.fishingStats.totalFreshFish)),
      Math.max(0, Math.round(state.fishingStats.totalPearlTrinkets)),
      Math.max(0, Math.round(state.fishingStats.totalPearlSilver)),
    ],
    h: horsesCapped.map((horse) => {
      const coatIdx = Math.max(0, HORSE_COATS.indexOf(horse.coat));
      const row: CompactHorse = {
        i: horse.id.slice(0, 24),
        n: horse.name.slice(0, 20),
        c: coatIdx,
        t: horse.tamed ? 1 : 0,
        p: Math.round(clamp(horse.tameProgress, 0, 100)),
        h: Math.round(clamp(horse.health, 0, 100)),
        a: round2(Math.max(0, horse.ageDays)),
      };
      if (horse.riderPawnId) row.r = horse.riderPawnId.slice(0, 24);
      if (horse.stabled) row.s = 1;
      return row;
    }),
    fl: {
      s: Math.max(1, Math.floor(state.fleet.nextSeq)),
      d: round2(Math.max(1, state.fleet.currentDay)),
      tc: Math.max(0, Math.floor(state.fleet.totalTripsCompleted)),
      cf: round2(Math.max(0, state.fleet.totalChemfuelBurned)),
      cg: round2(Math.max(0, state.fleet.totalCargoMovedKg)),
      v: vehiclesCapped.map((veh) => {
        const modeIdx = Math.max(0, TRANSPORT_MODE_IDS.indexOf(veh.modeId));
        const row: CompactVehicle = {
          i: veh.id.slice(0, 20),
          m: modeIdx,
          n: veh.name.slice(0, 28),
          u: Math.round(clamp(veh.durability, 0, 100)),
          c: Math.max(0, Math.floor(veh.completedTrips)),
          b: round2(Math.max(1, veh.builtDay)),
        };
        if (veh.inTransit && veh.transit) {
          row.tr = {
            d: round2(Math.max(0, veh.transit.distanceTiles)),
            w: round2(Math.max(0, veh.transit.cargoWeightKg)),
            s: round2(Math.max(0, veh.transit.departDay)),
            t: round2(Math.max(0, veh.transit.travelDays)),
            r: round2(Math.max(0, veh.transit.returnDay)),
            f: round2(Math.max(0, veh.transit.chemfuelBurned)),
            ...(veh.transit.destinationLabel
              ? { l: veh.transit.destinationLabel.slice(0, 24) }
              : {}),
          };
        }
        return row;
      }),
    },
  };

  return JSON.stringify(compact);
}

/**
 * Deserializes compact save JSON back into a validated `FrontierTransportState`,
 * enforcing all herd/fleet caps and 1-to-1 rider custody invariants.
 */
export function deserializeFrontierTransportState(raw: string | unknown): FrontierTransportState {
  const fallback = createInitialFrontierTransportState(1);
  let parsed: unknown = raw;

  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  if (!parsed || typeof parsed !== 'object') {
    return fallback;
  }

  const obj = parsed as Partial<CompactFrontierTransportSave>;

  // Fishing pier
  let fishingPier: FishingPier | null = null;
  if (obj.fp && typeof obj.fp === 'object') {
    const fp = obj.fp;
    fishingPier = {
      id: typeof fp.i === 'string' && fp.i ? fp.i : 'pier_1',
      name: typeof fp.n === 'string' && fp.n ? fp.n : 'Timber Fishing Pier',
      tileX: typeof fp.x === 'number' && Number.isFinite(fp.x) ? Math.trunc(fp.x) : 0,
      tileY: typeof fp.y === 'number' && Number.isFinite(fp.y) ? Math.trunc(fp.y) : 0,
      built: fp.b === 1,
      condition: Math.round(clamp(typeof fp.c === 'number' ? fp.c : 100, 0, 100)),
      totalFishCaught: Math.max(0, Math.round(typeof fp.f === 'number' ? fp.f : 0)),
      totalPearlsFound: Math.max(0, Math.round(typeof fp.p === 'number' ? fp.p : 0)),
    };
  }

  // Fishing stats
  const fsArr = Array.isArray(obj.fs) ? obj.fs : [0, 0, 0];
  const fishingStats: FrontierFishingStats = {
    totalFreshFish: Math.max(0, Math.round(Number(fsArr[0]) || 0)),
    totalPearlTrinkets: Math.max(0, Math.round(Number(fsArr[1]) || 0)),
    totalPearlSilver: Math.max(0, Math.round(Number(fsArr[2]) || 0)),
  };

  // Horses (enforce cap 6 and 1-to-1 rider custody)
  const horses: HorseRecord[] = [];
  const claimedRiders = new Set<string>();
  const seenHorseIds = new Set<string>();
  if (Array.isArray(obj.h)) {
    for (const row of obj.h) {
      if (horses.length >= MAX_HORSE_HERD_CAP) break;
      if (!row || typeof row !== 'object') continue;
      const id = typeof row.i === 'string' && row.i ? row.i : `horse_${horses.length + 1}`;
      if (seenHorseIds.has(id)) continue;
      seenHorseIds.add(id);

      const coat = HORSE_COATS[row.c] ?? 'bay';
      const tamed = row.t === 1;
      const health = Math.round(clamp(typeof row.h === 'number' ? row.h : 100, 0, 100));
      const tameProgress = tamed
        ? 100
        : Math.round(clamp(typeof row.p === 'number' ? row.p : 0, 0, 100));

      let riderPawnId: string | null = null;
      if (
        typeof row.r === 'string' &&
        row.r.length > 0 &&
        tamed &&
        health >= HORSE_MIN_RIDEABLE_HEALTH &&
        !claimedRiders.has(row.r)
      ) {
        riderPawnId = row.r;
        claimedRiders.add(row.r);
      }

      horses.push({
        id,
        name: typeof row.n === 'string' && row.n ? row.n : `Horse ${horses.length + 1}`,
        coat,
        tamed,
        tameProgress,
        riderPawnId,
        health,
        stabled: row.s === 1 && riderPawnId === null,
        ageDays: round2(Math.max(0, typeof row.a === 'number' ? row.a : 20)),
      });
    }
  }

  // Transport fleet (enforce cap 8)
  const flObj = obj.fl && typeof obj.fl === 'object' ? obj.fl : undefined;
  const fleet = createInitialTransportFleet(typeof flObj?.d === 'number' ? flObj.d : 1);
  if (flObj) {
    fleet.nextSeq = Math.max(1, Math.floor(typeof flObj.s === 'number' ? flObj.s : 1));
    fleet.totalTripsCompleted = Math.max(0, Math.floor(typeof flObj.tc === 'number' ? flObj.tc : 0));
    fleet.totalChemfuelBurned = round2(Math.max(0, typeof flObj.cf === 'number' ? flObj.cf : 0));
    fleet.totalCargoMovedKg = round2(Math.max(0, typeof flObj.cg === 'number' ? flObj.cg : 0));

    const seenVehIds = new Set<string>();
    if (Array.isArray(flObj.v)) {
      for (const row of flObj.v) {
        if (fleet.vehicles.length >= MAX_TRANSPORT_FLEET_SIZE) break;
        if (!row || typeof row !== 'object') continue;
        const modeId = TRANSPORT_MODE_IDS[row.m];
        if (!modeId) continue;
        const id = typeof row.i === 'string' && row.i ? row.i : `veh_${fleet.vehicles.length + 1}`;
        if (seenVehIds.has(id)) continue;
        seenVehIds.add(id);

        let transit: TransportTransitRecord | null = null;
        if (row.tr && typeof row.tr === 'object') {
          transit = {
            distanceTiles: round2(Math.max(0, Number(row.tr.d) || 0)),
            cargoWeightKg: round2(Math.max(0, Number(row.tr.w) || 0)),
            departDay: round2(Math.max(0, Number(row.tr.s) || fleet.currentDay)),
            travelDays: round2(Math.max(0, Number(row.tr.t) || 0)),
            returnDay: round2(Math.max(0, Number(row.tr.r) || fleet.currentDay)),
            chemfuelBurned: round2(Math.max(0, Number(row.tr.f) || 0)),
            ...(typeof row.tr.l === 'string' && row.tr.l ? { destinationLabel: row.tr.l } : {}),
          };
        }

        fleet.vehicles.push({
          id,
          modeId,
          name:
            typeof row.n === 'string' && row.n ? row.n : `${TRANSPORT_CATALOG[modeId].name}`,
          durability: Math.round(clamp(typeof row.u === 'number' ? row.u : 100, 0, 100)),
          inTransit: transit !== null,
          transit,
          completedTrips: Math.max(0, Math.floor(typeof row.c === 'number' ? row.c : 0)),
          builtDay: round2(Math.max(1, typeof row.b === 'number' ? row.b : 1)),
        });
      }
    }
    fleet.nextSeq = Math.max(fleet.nextSeq, fleet.vehicles.length + 1);
  }

  return {
    fishingPier,
    fishingStats,
    horses,
    fleet,
  };
}

/** Measures the exact UTF-8 byte length of the serialized Frontier Transport save payload. */
export function measureFrontierTransportSaveBytes(state: FrontierTransportState): number {
  return new TextEncoder().encode(serializeFrontierTransportState(state)).length;
}

export type FrontierTransportResources = Resources;
