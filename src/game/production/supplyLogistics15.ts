import {
  BASE_UNIT_PRICES,
  DEFAULT_TRADER_STOCK,
  SECONDS_PER_DAY,
  STRUCTURES,
  TECH_TREE,
  TRADE_OFFERS,
} from '../constants';
import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { getAmbientTemperature } from '../engine';
import {
  cropOf,
  crops,
  ediblePlant,
  fieldGrowth,
  foodYield,
  irrigationBoost,
} from '../fieldCrops';
import { readyToHarvest } from '../harvest';
import { isTileWalkable } from '../pathfinding';
import {
  comfortNeed,
  ingredients,
  pantry,
  recipes,
  settleKitchen,
  type Ingredient,
} from '../recipes';
import { storageTiles } from '../ai/stockDelivery';
import { clothStock, coatType, layers } from '../character/wardrobe';
import type {
  GameState,
  Pawn,
  ResourceType,
  SkillKey,
  StructureType,
  TechId,
  Thought,
  Tile,
} from '../types';
import { listTrackedItems } from './itemLineage';
import { DYE_PIGMENTS, type DyePigment } from './modularCraft';
import {
  getArtisanContractInventoryCount,
  getCommodityEffectiveQuotes,
  getOpenArtisanContracts,
  getRegionalMarketModifiers,
  REGIONAL_MARKET_COMMODITIES,
  type ArtisanContractItemKey,
  type RegionalMarketCommodity,
  type RegionalMarketModifiersView,
} from '../world/livingWorld';

// ============================================================================
// RimFront v1.5.0 Supply, Trade, Food & Logistics Module
// Covers: RF-088, RF-131, RF-174, RF-185, RF-197, RF-255, RF-291
// ============================================================================

const SECONDS_PER_HOUR = SECONDS_PER_DAY / 24; // 5s at 1x speed
const COLONIST_WALK_TILES_PER_SEC = 3.2;
const COLONIST_WALK_TILES_PER_HOUR = COLONIST_WALK_TILES_PER_SEC * SECONDS_PER_HOUR; // 16 tiles/hr
const DAYLIGHT_START_HOUR = 6;
const DAYLIGHT_END_HOUR = 20;

const VALID_SKILLS: readonly SkillKey[] = [
  'shooting',
  'melee',
  'construction',
  'mining',
  'growing',
  'cooking',
  'medical',
  'intellectual',
] as const;

const SKILL_LABELS: Record<SkillKey, string> = {
  shooting: 'Marksmanship',
  melee: 'Close Combat',
  construction: 'Carpentry & Masonry',
  mining: 'Mining & Prospecting',
  growing: 'Agronomy',
  cooking: 'Culinary Arts',
  medical: 'Field Medicine',
  intellectual: 'Engineering & Research',
};

const WORKSHOP_STRUCTURES: ReadonlySet<StructureType> = new Set([
  'stove',
  'campfire',
  'loom',
  'sewing_table',
  'mill',
  'forge',
  'herb_bench',
  'research_bench',
]);

const RANGED_WEAPONS: ReadonlySet<Pawn['weapon']> = new Set([
  'bow',
  'pistol',
  'rifle',
  'smg',
  'charge_rifle',
]);

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round2(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 100) / 100 : v;
}

function stockInt(n: number): number {
  return Number.isFinite(n) ? Math.max(0, Math.floor(n)) : 0;
}

function hashString(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function upsertThought(
  pawn: Pawn,
  id: string,
  label: string,
  moodDelta: number,
  durationSec: number,
  nowSec: number
): void {
  const entry: Thought = {
    id,
    label,
    moodDelta,
    expiresAt: nowSec + durationSec,
  };
  const idx = pawn.thoughts.findIndex((t) => t.id === id);
  if (idx >= 0) {
    pawn.thoughts[idx] = entry;
  } else {
    pawn.thoughts.push(entry);
  }
}

function isCapableAtCamp(pawn: Pawn): boolean {
  return (
    pawn.faction === 'colony' &&
    !pawn.dead &&
    !pawn.downed &&
    !pawn.awayOnExpeditionId
  );
}

function activeColonistsAtCamp(state: GameState): Pawn[] {
  return state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
  );
}

function hasActiveRaidThreat(state: GameState): boolean {
  if (state.defense || state.pendingRaidNegotiation) return true;
  return state.pawns.some(
    (p) =>
      !p.dead &&
      !p.downed &&
      !p.fleeing &&
      !p.awayOnExpeditionId &&
      (p.faction === 'raider' || p.faction === 'animal')
  );
}

function nearestHostileDistance(state: GameState, x: number, y: number): number {
  let best = Infinity;
  for (const p of state.pawns) {
    if (
      p.dead ||
      p.downed ||
      p.fleeing ||
      p.awayOnExpeditionId ||
      (p.faction !== 'raider' && p.faction !== 'animal')
    ) {
      continue;
    }
    const d = Math.hypot(p.x - x, p.y - y);
    if (d < best) best = d;
  }
  return best;
}

// ============================================================================
// 1. RF-131 & RF-174: Ripening Harvest vs Live Trade, Shortage Forecast &
//    Time-to-Food Planner
// ============================================================================

export type FoodPathKind =
  | 'cook_raw'
  | 'live_trade'
  | 'wild_forage'
  | 'ripening_crop'
  | 'safe_hunt';

export type FoodShortageSeverity = 'none' | 'watch' | 'urgent' | 'critical';

export type TradeVsHarvestVerdict =
  | 'cook_existing'
  | 'buy_now'
  | 'wait_for_harvest'
  | 'forage_now'
  | 'hunt_now'
  | 'emergency_ration';

export interface FoodPathEstimate {
  kind: FoodPathKind;
  label: string;
  available: boolean;
  safe: boolean;
  riskScore: number; // 0..1
  hoursToEdibleMeal: number; // Infinity if unavailable
  breakdown: {
    waitHours: number;
    travelHours: number;
    workHours: number;
    cookHours: number;
  };
  yieldMeals: number;
  rawFoodYield: number;
  silverCost: number;
  reason: string;
}

export interface FoodShortageForecast {
  day: number;
  hour: number;
  mouths: number;
  storedMeals: number;
  rawFood: number;
  dailyMealBurn: number;
  hoursOfMealStock: number;
  lowestPawnFood: number;
  hoursUntilStarvation: number;
  ripeningHarvestHours: number;
  ripeningYieldMeals: number;
  gapHoursBeforeHarvest: number;
  shortageProjected: boolean;
  severity: FoodShortageSeverity;
  traderAvailable: boolean;
  traderLeavesInHours: number;
  traderMealPrice: number;
  traderAffordableMeals: number;
  shouldBuyFromTrader: boolean;
  shouldWaitForHarvest: boolean;
  recommendation: string;
}

export interface TimeToFoodPlan {
  day: number;
  hour: number;
  paths: FoodPathEstimate[];
  fastestSafePath: FoodPathEstimate | null;
  fastestOverallPath: FoodPathEstimate | null;
  verdict: TradeVsHarvestVerdict;
  shortageForecast: FoodShortageForecast;
}

export interface LiveFoodTradeOption {
  mealPrice?: number;
  mealStock?: number;
  rawFoodPrice?: number;
  rawFoodStock?: number;
}

export interface TimeToFoodOptions {
  /** Override reserved meal count (e.g. story meals held back). */
  reservedMeals?: number;
  /** Optional custom live trader offer overrides. */
  traderOverride?: LiveFoodTradeOption;
  /** Safety buffer in hours before starvation when deciding trade vs harvest. */
  safetyBufferHours?: number;
  /** Whether to record this forecast into the persistent ledger log. */
  recordForecast?: boolean;
}

export interface EmergencyTradeRecord {
  id: string;
  day: number;
  hour: number;
  mealsBought: number;
  silverSpent: number;
  traderName: string;
  reason: string;
}

/**
 * Exact deterministic conversion from crop growth seconds (which accrue only
 * during daylight hours [6, 20)) to wall-clock in-game hours.
 */
export function computeDaylightWaitHours(
  currentHour: number,
  growthSecondsNeeded: number
): number {
  if (!Number.isFinite(growthSecondsNeeded) || growthSecondsNeeded <= 0) {
    return 0;
  }
  let remainingSec = growthSecondsNeeded;
  let clockHour = ((currentHour % 24) + 24) % 24;
  let waitedHours = 0;

  // Bounded loop: at most 45 days (1080h)
  for (let iter = 0; iter < 45 && remainingSec > 1e-6; iter++) {
    if (clockHour < DAYLIGHT_START_HOUR) {
      const toDawn = DAYLIGHT_START_HOUR - clockHour;
      waitedHours += toDawn;
      clockHour = DAYLIGHT_START_HOUR;
    } else if (clockHour >= DAYLIGHT_END_HOUR) {
      const toDawn = 24 - clockHour + DAYLIGHT_START_HOUR;
      waitedHours += toDawn;
      clockHour = DAYLIGHT_START_HOUR;
    }

    const daylightLeftHours = DAYLIGHT_END_HOUR - clockHour;
    const daylightLeftSec = daylightLeftHours * SECONDS_PER_HOUR;

    if (remainingSec <= daylightLeftSec) {
      waitedHours += remainingSec / SECONDS_PER_HOUR;
      remainingSec = 0;
      break;
    }

    remainingSec -= daylightLeftSec;
    waitedHours += daylightLeftHours + (24 - DAYLIGHT_END_HOUR + DAYLIGHT_START_HOUR);
    clockHour = DAYLIGHT_START_HOUR;
  }

  return remainingSec > 1e-6 ? Infinity : round2(waitedHours);
}

function findActiveKitchens(state: GameState): Tile[] {
  const idx = getColonyIndex(state);
  const stoves = (idx.structureTiles.stove ?? []).filter(
    (t) =>
      (t.structure?.hp ?? 0) > 0 &&
      !t.fire &&
      t.designation !== 'deconstruct'
  );
  const fires = (idx.structureTiles.campfire ?? []).filter(
    (t) =>
      (t.structure?.hp ?? 0) > 0 &&
      !t.fire &&
      t.designation !== 'deconstruct'
  );
  return [...stoves, ...fires];
}

function getBestCook(state: GameState): Pawn | null {
  const capable = state.pawns.filter(
    (p) =>
      isCapableAtCamp(p) &&
      !p.drafted &&
      p.bleeding <= 0 &&
      p.mentalBreakUntil <= state.gameTime
  );
  if (!capable.length) return null;
  const cooks = capable.filter((p) => p.roles.cook && p.priorities?.cook !== 0);
  const pool = cooks.length ? cooks : capable;
  return [...pool].sort(
    (a, b) => b.skills.cooking - a.skills.cooking || a.id.localeCompare(b.id)
  )[0];
}

function getBestGrower(state: GameState): Pawn | null {
  const capable = state.pawns.filter(
    (p) =>
      isCapableAtCamp(p) &&
      !p.drafted &&
      p.bleeding <= 0 &&
      p.mentalBreakUntil <= state.gameTime
  );
  if (!capable.length) return null;
  const growers = capable.filter(
    (p) => p.roles.grower && p.priorities?.grower !== 0
  );
  const pool = growers.length ? growers : capable;
  return [...pool].sort(
    (a, b) => b.skills.growing - a.skills.growing || a.id.localeCompare(b.id)
  )[0];
}

function getBestHunter(state: GameState): Pawn | null {
  const capable = state.pawns.filter(
    (p) =>
      isCapableAtCamp(p) &&
      !p.drafted &&
      p.bleeding <= 0 &&
      p.mentalBreakUntil <= state.gameTime
  );
  if (!capable.length) return null;
  return [...capable].sort((a, b) => {
    const aRanged = RANGED_WEAPONS.has(a.weapon) ? 1 : 0;
    const bRanged = RANGED_WEAPONS.has(b.weapon) ? 1 : 0;
    if (bRanged !== aRanged) return bRanged - aRanged;
    const aScore = a.skills.shooting * 1.4 + a.skills.melee * 0.6;
    const bScore = b.skills.shooting * 1.4 + b.skills.melee * 0.6;
    return bScore - aScore || a.id.localeCompare(b.id);
  })[0];
}

function estimateCookHours(cook: Pawn | null, kitchen: Tile | null): number {
  if (!cook || !kitchen) return Infinity;
  const stoveSpeed = kitchen.structure?.type === 'stove' ? 1.25 : 1.0;
  const skillSpeed = 1 + cook.skills.cooking * 0.08;
  const workSec = recipes.standard.work / (stoveSpeed * skillSpeed);
  return round2(workSec / SECONDS_PER_HOUR);
}

function estimateTraderMealPrice(state: GameState, override?: LiveFoodTradeOption): number {
  if (override?.mealPrice !== undefined && Number.isFinite(override.mealPrice) && override.mealPrice > 0) {
    return Math.ceil(override.mealPrice);
  }
  const offer = TRADE_OFFERS.find((o) => o.id === 'buy_meals');
  const basePerMeal = offer ? offer.give.amount / offer.quantity : Math.ceil(BASE_UNIT_PRICES.meal * 1.36);
  const mult = state.marketMultipliers?.meal ?? 1;
  return Math.max(10, Math.ceil(basePerMeal * clamp(mult, 0.75, 2.0)));
}

export function planTimeToFood(
  state: GameState,
  options: TimeToFoodOptions = {}
): TimeToFoodPlan {
  const crew = activeColonistsAtCamp(state);
  const mouths = crew.length;
  const reservedMeals = stockInt(options.reservedMeals ?? 0);
  const storedMeals = Math.max(0, stockInt(state.resources.meal) - reservedMeals);
  const rawFood = stockInt(state.resources.raw_food);
  const silver = stockInt(state.resources.silver);
  const dailyMealBurn = Math.max(0.5, mouths * 2);
  const mealsPerHour = dailyMealBurn / 24;
  const hoursOfMealStock = round2(storedMeals / mealsPerHour);
  const lowestPawnFood =
    crew.length > 0 ? Math.min(...crew.map((p) => clamp(p.food, 0, 100))) : 100;
  // Standard hunger drain is ~5 food/hr (~20h from 100 to 0).
  const personalReserveHours = lowestPawnFood / 5;
  const hoursUntilStarvation = round2(hoursOfMealStock + personalReserveHours);
  const safetyBufferHours = Math.max(1, options.safetyBufferHours ?? 4);

  const kitchens = findActiveKitchens(state);
  const primaryKitchen = kitchens[0] ?? null;
  const bestCook = getBestCook(state);
  const bestGrower = getBestGrower(state);
  const bestHunter = getBestHunter(state);
  const activeRaid = hasActiveRaidThreat(state);
  const ambientTemp = getAmbientTemperature(state);

  const paths: FoodPathEstimate[] = [];

  // -------------------------------------------------------------------------
  // Path A: Cook existing raw_food
  // -------------------------------------------------------------------------
  {
    const possibleMeals = Math.floor(rawFood / recipes.standard.raw);
    if (possibleMeals > 0 && primaryKitchen && bestCook) {
      const dist = Math.hypot(
        primaryKitchen.x + 0.5 - bestCook.x,
        primaryKitchen.y + 0.5 - bestCook.y
      );
      const travelHours = round2(dist / COLONIST_WALK_TILES_PER_HOUR);
      const cookHours = estimateCookHours(bestCook, primaryKitchen);
      const total = round2(travelHours + cookHours);
      const hostileNearKitchen = nearestHostileDistance(state, primaryKitchen.x, primaryKitchen.y) < 7;
      const risk = hostileNearKitchen ? 0.65 : activeRaid ? 0.25 : 0.02;
      paths.push({
        kind: 'cook_raw',
        label: 'Cook stored raw food',
        available: true,
        safe: risk < 0.5,
        riskScore: round2(risk),
        hoursToEdibleMeal: total,
        breakdown: {
          waitHours: 0,
          travelHours,
          workHours: 0,
          cookHours,
        },
        yieldMeals: possibleMeals,
        rawFoodYield: rawFood,
        silverCost: 0,
        reason: `${bestCook.name} can cook ${possibleMeals} meal(s) from ${rawFood} raw food in ${total}h.`,
      });
    } else {
      const reason =
        possibleMeals <= 0
          ? `Insufficient raw food (${rawFood}/${recipes.standard.raw} needed).`
          : !primaryKitchen
            ? 'No working campfire or stove available.'
            : 'No capable cook available at camp.';
      paths.push({
        kind: 'cook_raw',
        label: 'Cook stored raw food',
        available: false,
        safe: true,
        riskScore: 0,
        hoursToEdibleMeal: Infinity,
        breakdown: { waitHours: 0, travelHours: 0, workHours: 0, cookHours: 0 },
        yieldMeals: 0,
        rawFoodYield: rawFood,
        silverCost: 0,
        reason,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Path B: Live Trader Offer (RF-131)
  // -------------------------------------------------------------------------
  const traderActive =
    Boolean(state.trader?.available) &&
    (state.trader.leavesAt > state.gameTime || options.traderOverride !== undefined);
  const traderLeavesInHours = traderActive
    ? round2(Math.max(0, (state.trader.leavesAt - state.gameTime) / SECONDS_PER_HOUR))
    : 0;
  const mealPrice = estimateTraderMealPrice(state, options.traderOverride);
  const traderMealStock = traderActive
    ? stockInt(
        options.traderOverride?.mealStock ??
          state.trader.stock?.meal ??
          DEFAULT_TRADER_STOCK.meal ??
          0
      )
    : 0;
  const affordableMeals =
    traderActive && mealPrice > 0
      ? Math.min(traderMealStock, Math.floor(silver / mealPrice))
      : 0;

  {
    if (traderActive && affordableMeals > 0) {
      // Direct caravan handoff is immediate (0.15h) and ready to eat!
      const handoffHours = 0.15;
      const risk = activeRaid ? 0.35 : 0.03;
      const batchMeals = Math.min(affordableMeals, Math.max(1, Math.min(6, affordableMeals)));
      paths.push({
        kind: 'live_trade',
        label: `Buy meals from ${state.trader.name || 'Live Trader'}`,
        available: true,
        safe: risk < 0.5,
        riskScore: round2(risk),
        hoursToEdibleMeal: handoffHours,
        breakdown: {
          waitHours: 0,
          travelHours: handoffHours,
          workHours: 0,
          cookHours: 0,
        },
        yieldMeals: affordableMeals,
        rawFoodYield: 0,
        silverCost: batchMeals * mealPrice,
        reason: `Live trader offers up to ${affordableMeals} ready meal(s) at ${mealPrice} silver/meal (leaves in ${traderLeavesInHours}h).`,
      });
    } else {
      const reason = !traderActive
        ? 'No active trader at camp.'
        : traderMealStock <= 0
          ? 'Active trader has no meals in stock.'
          : `Insufficient silver (${silver} Ag; need at least ${mealPrice} Ag per meal).`;
      paths.push({
        kind: 'live_trade',
        label: 'Buy meals from live trader',
        available: false,
        safe: true,
        riskScore: 0,
        hoursToEdibleMeal: Infinity,
        breakdown: { waitHours: 0, travelHours: 0, workHours: 0, cookHours: 0 },
        yieldMeals: 0,
        rawFoodYield: 0,
        silverCost: mealPrice,
        reason,
      });
    }
  }

  // -------------------------------------------------------------------------
  // Path C: Wild Foraging (berry_bush)
  // -------------------------------------------------------------------------
  {
    const idx = getColonyIndex(state);
    const ripeBerries = idx.berryTiles.filter(
      (t) =>
        t.natural === 'berry_bush' &&
        readyToHarvest(t) &&
        !t.fire &&
        !t.structure &&
        !t.blueprint
    );

    if (ripeBerries.length > 0 && bestGrower) {
      const sortedBerries = [...ripeBerries].sort((a, b) => {
        const da = Math.hypot(a.x + 0.5 - bestGrower.x, a.y + 0.5 - bestGrower.y);
        const db = Math.hypot(b.x + 0.5 - bestGrower.x, b.y + 0.5 - bestGrower.y);
        return da - db || a.y - b.y || a.x - b.x;
      });
      const nearest = sortedBerries[0];
      const totalRaw = sortedBerries.reduce((sum, t) => sum + foodYield(state, t), 0);
      const distOut = Math.hypot(nearest.x + 0.5 - bestGrower.x, nearest.y + 0.5 - bestGrower.y);
      const returnDist = primaryKitchen
        ? Math.hypot(primaryKitchen.x - nearest.x, primaryKitchen.y - nearest.y)
        : distOut;
      const travelHours = round2((distOut + returnDist) / COLONIST_WALK_TILES_PER_HOUR);
      const workHours = round2(2.4 / ((1 + bestGrower.skills.growing * 0.06) * SECONDS_PER_HOUR));
      const cookHours =
        primaryKitchen && bestCook ? estimateCookHours(bestCook, primaryKitchen) : 0;
      const total = round2(travelHours + workHours + cookHours);

      const hostileDist = nearestHostileDistance(state, nearest.x + 0.5, nearest.y + 0.5);
      const risk =
        hostileDist < 9
          ? 0.82
          : activeRaid
            ? 0.6
            : distOut > 24
              ? 0.28
              : 0.08;
      paths.push({
        kind: 'wild_forage',
        label: 'Forage wild berry bushes',
        available: true,
        safe: risk < 0.5,
        riskScore: round2(risk),
        hoursToEdibleMeal: total,
        breakdown: {
          waitHours: 0,
          travelHours,
          workHours,
          cookHours,
        },
        yieldMeals: Math.max(1, Math.floor(totalRaw / recipes.standard.raw)),
        rawFoodYield: totalRaw,
        silverCost: 0,
        reason:
          risk >= 0.5
            ? `Ripe berries (${totalRaw} raw) exist at (${nearest.x},${nearest.y}), but hostiles make foraging unsafe.`
            : `${ripeBerries.length} ripe berry bush(es) (${totalRaw} raw) reachable in ${total}h.`,
      });
    } else {
      paths.push({
        kind: 'wild_forage',
        label: 'Forage wild berry bushes',
        available: false,
        safe: true,
        riskScore: 0,
        hoursToEdibleMeal: Infinity,
        breakdown: { waitHours: 0, travelHours: 0, workHours: 0, cookHours: 0 },
        yieldMeals: 0,
        rawFoodYield: 0,
        silverCost: 0,
        reason:
          ripeBerries.length === 0
            ? 'No ripe wild berry bushes available.'
            : 'No capable forager available.',
      });
    }
  }

  // -------------------------------------------------------------------------
  // Path D: Ripening Crops (RF-131 & RF-174)
  // -------------------------------------------------------------------------
  let nearestCropHours = Infinity;
  let totalCropMeals = 0;
  {
    const idx = getColonyIndex(state);
    const irrigators = idx.structureTiles.irrigator ?? [];
    const foodCropTiles = idx.growTiles.filter(
      (t) => t.natural === 'crop_rice' && ediblePlant(t) && !t.fire && !t.structure
    );

    if (foodCropTiles.length > 0 && bestGrower) {
      let bestTile: Tile | null = null;
      let bestWaitHours = Infinity;
      let totalRawYield = 0;
      let frozenCount = 0;

      for (const tile of foodCropTiles) {
        const yld = foodYield(state, tile);
        totalRawYield += yld;
        const alreadyRipe = readyToHarvest(tile);
        if (alreadyRipe) {
          if (0 < bestWaitHours || (bestWaitHours === 0 && bestTile && tile.y * 1000 + tile.x < bestTile.y * 1000 + bestTile.x)) {
            bestWaitHours = 0;
            bestTile = tile;
          }
          continue;
        }
        const indoors = isTileEnclosed(state, tile.x, tile.y);
        if (ambientTemp < 0 && !indoors) {
          frozenCount++;
          continue;
        }
        const boost = irrigationBoost(state, tile, irrigators);
        const growthPerSec = fieldGrowth(tile, 1, boost);
        if (growthPerSec <= 0) continue;
        const neededSec = Math.max(0, 1 - tile.cropGrowth) / growthPerSec;
        const waitH = computeDaylightWaitHours(state.hour, neededSec);
        if (
          waitH < bestWaitHours ||
          (waitH === bestWaitHours &&
            bestTile &&
            (tile.y < bestTile.y || (tile.y === bestTile.y && tile.x < bestTile.x)))
        ) {
          bestWaitHours = waitH;
          bestTile = tile;
        }
      }

      if (bestTile && Number.isFinite(bestWaitHours)) {
        const distOut = Math.hypot(
          bestTile.x + 0.5 - bestGrower.x,
          bestTile.y + 0.5 - bestGrower.y
        );
        const returnDist = primaryKitchen
          ? Math.hypot(primaryKitchen.x - bestTile.x, primaryKitchen.y - bestTile.y)
          : distOut;
        const travelHours = round2((distOut + returnDist) / COLONIST_WALK_TILES_PER_HOUR);
        const workHours = round2(2.2 / ((1 + bestGrower.skills.growing * 0.07) * SECONDS_PER_HOUR));
        const cookHours =
          primaryKitchen && bestCook
            ? estimateCookHours(bestCook, primaryKitchen)
            : round2(recipes.standard.work / SECONDS_PER_HOUR);
        const total = round2(bestWaitHours + travelHours + workHours + cookHours);
        const hostileDist = nearestHostileDistance(state, bestTile.x + 0.5, bestTile.y + 0.5);
        const risk = hostileDist < 8 ? 0.72 : activeRaid ? 0.45 : 0.05;

        nearestCropHours = total;
        totalCropMeals = Math.floor(totalRawYield / recipes.standard.raw);

        paths.push({
          kind: 'ripening_crop',
          label:
            bestWaitHours === 0
              ? `Harvest ripe ${crops[cropOf(bestTile)].name}`
              : `Wait & harvest ripening ${crops[cropOf(bestTile)].name}`,
          available: true,
          safe: risk < 0.5,
          riskScore: round2(risk),
          hoursToEdibleMeal: total,
          breakdown: {
            waitHours: round2(bestWaitHours),
            travelHours,
            workHours,
            cookHours,
          },
          yieldMeals: totalCropMeals,
          rawFoodYield: totalRawYield,
          silverCost: 0,
          reason:
            bestWaitHours === 0
              ? `${foodCropTiles.length} crop tile(s) ripe now (${totalRawYield} raw -> ${totalCropMeals} meals) in ${total}h.`
              : `Earliest crop (${crops[cropOf(bestTile)].name}) ripens in ${bestWaitHours}h; edible meal in ${total}h (${totalCropMeals} projected meals).`,
        });
      } else {
        paths.push({
          kind: 'ripening_crop',
          label: 'Ripening colony crops',
          available: false,
          safe: true,
          riskScore: 0,
          hoursToEdibleMeal: Infinity,
          breakdown: { waitHours: 0, travelHours: 0, workHours: 0, cookHours: 0 },
          yieldMeals: 0,
          rawFoodYield: totalRawYield,
          silverCost: 0,
          reason:
            frozenCount > 0
              ? `Outdoor crops (${frozenCount} tiles) are frozen at ${Math.round(ambientTemp)}°C.`
              : 'No viable ripening food crops found.',
        });
      }
    } else {
      paths.push({
        kind: 'ripening_crop',
        label: 'Ripening colony crops',
        available: false,
        safe: true,
        riskScore: 0,
        hoursToEdibleMeal: Infinity,
        breakdown: { waitHours: 0, travelHours: 0, workHours: 0, cookHours: 0 },
        yieldMeals: 0,
        rawFoodYield: 0,
        silverCost: 0,
        reason:
          foodCropTiles.length === 0
            ? 'No planted food crops in grow zones.'
            : 'No capable grower available.',
      });
    }
  }

  // -------------------------------------------------------------------------
  // Path E: Safe Hunting (wildlife)
  // -------------------------------------------------------------------------
  {
    const wildlife = state.pawns.filter(
      (p) => p.faction === 'wildlife' && !p.dead && !p.awayOnExpeditionId
    );
    if (wildlife.length > 0 && bestHunter) {
      const sortedGame = [...wildlife].sort((a, b) => {
        const da = Math.hypot(a.x - bestHunter.x, a.y - bestHunter.y);
        const db = Math.hypot(b.x - bestHunter.x, b.y - bestHunter.y);
        return da - db || a.id.localeCompare(b.id);
      });
      const prey = sortedGame[0];
      const distOut = Math.hypot(prey.x - bestHunter.x, prey.y - bestHunter.y);
      const returnDist = primaryKitchen
        ? Math.hypot(primaryKitchen.x - prey.x, primaryKitchen.y - prey.y)
        : distOut;
      const travelHours = round2((distOut + returnDist) / COLONIST_WALK_TILES_PER_HOUR);
      const hasRanged = RANGED_WEAPONS.has(bestHunter.weapon);
      const huntSkill = hasRanged ? bestHunter.skills.shooting : bestHunter.skills.melee;
      const workHours = round2((4.8 / (1 + huntSkill * 0.08)) / SECONDS_PER_HOUR);
      const cookHours =
        primaryKitchen && bestCook
          ? estimateCookHours(bestCook, primaryKitchen)
          : round2(recipes.standard.work / SECONDS_PER_HOUR);
      const total = round2(travelHours + workHours + cookHours);

      const hostileNearPrey = nearestHostileDistance(state, prey.x, prey.y) < 10;
      const hpRatio = bestHunter.maxHp > 0 ? bestHunter.hp / bestHunter.maxHp : 0;
      let risk = 0.14;
      if (!hasRanged) risk += 0.32;
      if (hpRatio < 0.65) risk += 0.35;
      if (hostileNearPrey) risk += 0.55;
      if (activeRaid) risk += 0.45;
      risk = clamp(risk, 0, 1);

      const rawPerAnimal = 12;
      const totalRaw = sortedGame.length * rawPerAnimal;
      paths.push({
        kind: 'safe_hunt',
        label: `Hunt ${prey.name}`,
        available: true,
        safe: risk < 0.5,
        riskScore: round2(risk),
        hoursToEdibleMeal: total,
        breakdown: {
          waitHours: 0,
          travelHours,
          workHours,
          cookHours,
        },
        yieldMeals: Math.floor(totalRaw / recipes.standard.raw),
        rawFoodYield: totalRaw,
        silverCost: 0,
        reason:
          risk >= 0.5
            ? `Hunting ${prey.name} is unsafe (risk ${Math.round(risk * 100)}%: ${!hasRanged ? 'no ranged weapon' : hostileNearPrey || activeRaid ? 'hostiles nearby' : 'hunter injured'}).`
            : `${bestHunter.name} (${bestHunter.weapon}) can safely hunt ${prey.name} for ~${rawPerAnimal} raw meat in ${total}h.`,
      });
    } else {
      paths.push({
        kind: 'safe_hunt',
        label: 'Hunt wild game',
        available: false,
        safe: true,
        riskScore: 0,
        hoursToEdibleMeal: Infinity,
        breakdown: { waitHours: 0, travelHours: 0, workHours: 0, cookHours: 0 },
        yieldMeals: 0,
        rawFoodYield: 0,
        silverCost: 0,
        reason: wildlife.length === 0 ? 'No wildlife on map.' : 'No capable hunter available.',
      });
    }
  }

  // Deterministic ranking: fastest hoursToEdibleMeal, then lower silverCost, then higher yield
  const pathOrder: Record<FoodPathKind, number> = {
    cook_raw: 0,
    wild_forage: 1,
    ripening_crop: 2,
    safe_hunt: 3,
    live_trade: 4,
  };

  const comparePaths = (a: FoodPathEstimate, b: FoodPathEstimate): number => {
    if (a.hoursToEdibleMeal !== b.hoursToEdibleMeal) {
      return a.hoursToEdibleMeal - b.hoursToEdibleMeal;
    }
    if (a.silverCost !== b.silverCost) return a.silverCost - b.silverCost;
    if (b.yieldMeals !== a.yieldMeals) return b.yieldMeals - a.yieldMeals;
    return pathOrder[a.kind] - pathOrder[b.kind];
  };

  const availablePaths = paths.filter((p) => p.available);
  const safePaths = availablePaths.filter((p) => p.safe).sort(comparePaths);
  const allSorted = [...availablePaths].sort(comparePaths);

  const fastestSafePath = safePaths[0] ?? null;
  const fastestOverallPath = allSorted[0] ?? null;

  // -------------------------------------------------------------------------
  // Shortage & Ripening Harvest vs Live Trade Verdict (RF-131)
  // -------------------------------------------------------------------------
  const nonTradeSafePaths = safePaths.filter((p) => p.kind !== 'live_trade');
  const fastestLocalSafe = nonTradeSafePaths[0] ?? null;
  const localCoversStarvation =
    fastestLocalSafe !== null &&
    fastestLocalSafe.hoursToEdibleMeal + safetyBufferHours <= hoursUntilStarvation;

  const gapHoursBeforeHarvest = Number.isFinite(nearestCropHours)
    ? round2(Math.max(0, nearestCropHours - hoursOfMealStock))
    : Infinity;

  const cropCoversGap =
    Number.isFinite(nearestCropHours) &&
    totalCropMeals > 0 &&
    nearestCropHours + safetyBufferHours <= hoursUntilStarvation;

  const shortageProjected =
    hoursOfMealStock < 18 ||
    (Number.isFinite(nearestCropHours) ? nearestCropHours > hoursOfMealStock : storedMeals < mouths * 2);

  let severity: FoodShortageSeverity = 'none';
  if (storedMeals === 0 && lowestPawnFood <= 25) {
    severity = 'critical';
  } else if (hoursUntilStarvation <= 12 || (storedMeals === 0 && rawFood < 2)) {
    severity = 'urgent';
  } else if (shortageProjected) {
    severity = 'watch';
  }

  const tradePath = paths.find((p) => p.kind === 'live_trade')!;
  const shouldBuyFromTrader =
    tradePath.available &&
    tradePath.safe &&
    !localCoversStarvation &&
    (severity === 'critical' ||
      severity === 'urgent' ||
      (!cropCoversGap &&
        (traderLeavesInHours <= Math.max(4, hoursOfMealStock) ||
          nearestCropHours > hoursUntilStarvation - safetyBufferHours)));

  const shouldWaitForHarvest =
    !shouldBuyFromTrader &&
    cropCoversGap &&
    (fastestLocalSafe?.kind === 'ripening_crop' ||
      (storedMeals >= mouths && Number.isFinite(nearestCropHours)));

  let verdict: TradeVsHarvestVerdict = 'emergency_ration';
  if (shouldBuyFromTrader) {
    verdict = 'buy_now';
  } else if (fastestLocalSafe) {
    if (fastestLocalSafe.kind === 'cook_raw') verdict = 'cook_existing';
    else if (fastestLocalSafe.kind === 'wild_forage') verdict = 'forage_now';
    else if (fastestLocalSafe.kind === 'ripening_crop') verdict = 'wait_for_harvest';
    else if (fastestLocalSafe.kind === 'safe_hunt') verdict = 'hunt_now';
  } else if (tradePath.available && tradePath.safe) {
    verdict = 'buy_now';
  }

  let recommendation: string;
  if (verdict === 'buy_now') {
    recommendation = `Buy meals from ${state.trader.name || 'live trader'} now (${tradePath.hoursToEdibleMeal}h) — ripening crops (${Number.isFinite(nearestCropHours) ? `${nearestCropHours}h` : 'none'}) will not beat the ${hoursUntilStarvation}h starvation window.`;
  } else if (verdict === 'wait_for_harvest') {
    recommendation = `Hold silver and harvest ripening crops in ${nearestCropHours}h (${totalCropMeals} meals) — stock covers ${hoursOfMealStock}h and starvation window is ${hoursUntilStarvation}h.`;
  } else if (verdict === 'cook_existing') {
    recommendation = `Cook existing raw food (${rawFood} units) immediately — edible meal ready in ${fastestLocalSafe!.hoursToEdibleMeal}h.`;
  } else if (verdict === 'forage_now') {
    recommendation = `Send a grower to forage ripe wild berries — fastest safe meal path at ${fastestLocalSafe!.hoursToEdibleMeal}h.`;
  } else if (verdict === 'hunt_now') {
    recommendation = `Dispatch armed hunter for safe wild game — edible meal ready in ${fastestLocalSafe!.hoursToEdibleMeal}h.`;
  } else {
    recommendation = 'No safe food path available — conserve rations, clear threats, and request emergency aid.';
  }

  const shortageForecast: FoodShortageForecast = {
    day: state.day,
    hour: state.hour,
    mouths,
    storedMeals,
    rawFood,
    dailyMealBurn: round2(dailyMealBurn),
    hoursOfMealStock,
    lowestPawnFood: round2(lowestPawnFood),
    hoursUntilStarvation,
    ripeningHarvestHours: nearestCropHours,
    ripeningYieldMeals: totalCropMeals,
    gapHoursBeforeHarvest,
    shortageProjected,
    severity,
    traderAvailable: traderActive,
    traderLeavesInHours,
    traderMealPrice: mealPrice,
    traderAffordableMeals: affordableMeals,
    shouldBuyFromTrader,
    shouldWaitForHarvest,
    recommendation,
  };

  if (options.recordForecast !== false) {
    const ledger = getSupplyLogistics15Ledger(state);
    ledger.lastFoodForecast = {
      day: state.day,
      hour: state.hour,
      verdict,
      severity,
      fastestSafeKind: fastestSafePath?.kind ?? null,
      fastestSafeHours: fastestSafePath?.hoursToEdibleMeal ?? null,
      shouldBuyFromTrader,
    };
  }

  return {
    day: state.day,
    hour: state.hour,
    paths,
    fastestSafePath,
    fastestOverallPath,
    verdict,
    shortageForecast,
  };
}

/**
 * Alias matching RF-131 naming for readability in colony advisers and tests.
 */
export const forecastFoodSupplyAndTrade = planTimeToFood;

/**
 * Execute a real live-trader emergency food purchase with strict conservation
 * and optional idempotency guard (`tradeId`).
 */
export function executeEmergencyFoodTrade(
  state: GameState,
  mealsRequested: number,
  options: { tradeId?: string; mealPriceOverride?: number; reason?: string } = {}
): { ok: boolean; mealsBought: number; silverSpent: number; record?: EmergencyTradeRecord; reason: string } {
  if (!Number.isSafeInteger(mealsRequested) || mealsRequested <= 0) {
    return { ok: false, mealsBought: 0, silverSpent: 0, reason: 'Invalid meal quantity.' };
  }
  const ledger = getSupplyLogistics15Ledger(state);
  if (options.tradeId && ledger.completedTradeIds.includes(options.tradeId)) {
    return {
      ok: false,
      mealsBought: 0,
      silverSpent: 0,
      reason: `Trade ${options.tradeId} was already executed.`,
    };
  }
  if (!state.trader?.available || state.trader.leavesAt <= state.gameTime) {
    return { ok: false, mealsBought: 0, silverSpent: 0, reason: 'No active trader available.' };
  }
  const traderStock = stockInt(state.trader.stock?.meal ?? 0);
  if (traderStock < mealsRequested) {
    return {
      ok: false,
      mealsBought: 0,
      silverSpent: 0,
      reason: `Trader only has ${traderStock} meal(s) in stock.`,
    };
  }
  const unitPrice = estimateTraderMealPrice(
    state,
    options.mealPriceOverride ? { mealPrice: options.mealPriceOverride } : undefined
  );
  const totalCost = mealsRequested * unitPrice;
  const silver = stockInt(state.resources.silver);
  if (silver < totalCost) {
    return {
      ok: false,
      mealsBought: 0,
      silverSpent: 0,
      reason: `Insufficient silver (${silver} Ag available; need ${totalCost} Ag).`,
    };
  }

  // Atomic commit: debit silver + trader meal stock, credit colony meals + trader silver
  state.resources.silver = silver - totalCost;
  state.resources.meal = stockInt(state.resources.meal) + mealsRequested;
  state.trader.stock = { ...(state.trader.stock ?? {}), meal: traderStock - mealsRequested };
  state.trader.traderSilver = stockInt(state.trader.traderSilver ?? 0) + totalCost;
  settleKitchen(state);

  ledger.serial++;
  const id = options.tradeId ?? `food-trade-${String(ledger.serial).padStart(3, '0')}`;
  if (options.tradeId) {
    ledger.completedTradeIds.push(options.tradeId);
    if (ledger.completedTradeIds.length > 64) {
      ledger.completedTradeIds = ledger.completedTradeIds.slice(-64);
    }
  }
  const record: EmergencyTradeRecord = {
    id,
    day: state.day,
    hour: state.hour,
    mealsBought: mealsRequested,
    silverSpent: totalCost,
    traderName: state.trader.name || 'Caravan Trader',
    reason: options.reason ?? 'Emergency food shortage purchase',
  };
  ledger.tradeHistory.push(record);
  if (ledger.tradeHistory.length > 32) {
    ledger.tradeHistory = ledger.tradeHistory.slice(-32);
  }

  return {
    ok: true,
    mealsBought: mealsRequested,
    silverSpent: totalCost,
    record,
    reason: `Purchased ${mealsRequested} meal(s) for ${totalCost} silver from ${record.traderName}.`,
  };
}

// ============================================================================
// 2. RF-185: Long-Haul Warehouse Distance Optimizer
// ============================================================================

export type HaulSourceCategory = 'farm' | 'mine' | 'workshop';

export interface HaulSourceNode {
  category: HaulSourceCategory;
  x: number;
  y: number;
  weight: number; // relative trip frequency per day
  label: string;
}

export interface RecordedHaulTrip {
  day: number;
  category: HaulSourceCategory;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  oneWayDistance: number;
}

export interface WarehouseProposal {
  id: string;
  x: number;
  y: number;
  footprintWidth: number;
  footprintHeight: number;
  beforeAvgOneWay: number;
  afterAvgOneWay: number;
  beforeAvgRoundTrip: number;
  afterAvgRoundTrip: number;
  roundTripSavingsTiles: number;
  roundTripSavingsPct: number;
  dailyTilesSaved: number;
  hoursSavedPerDay: number;
  servedSourcesCount: number;
  estimatedBuildCost: { wood: number; stone: number };
  status: 'proposed' | 'built' | 'dismissed';
  proposedDay: number;
  reason: string;
}

export interface HaulDistanceCategoryStats {
  count: number;
  avgOneWay: number;
  avgRoundTrip: number;
  maxOneWay: number;
}

export interface HaulLogisticsAudit {
  day: number;
  storageTileCount: number;
  sourceCount: number;
  thresholdOneWay: number;
  avgOneWayDistance: number;
  avgRoundTripDistance: number;
  estimatedDailyHaulTiles: number;
  longHaulSourceCount: number;
  exceedsThreshold: boolean;
  byCategory: Record<HaulSourceCategory, HaulDistanceCategoryStats>;
  proposal: WarehouseProposal | null;
}

export interface HaulOptimizerOptions {
  /** One-way average tile distance threshold above which a depot is proposed (default 12). */
  distanceThreshold?: number;
  /** Optional explicit sources to evaluate alongside or instead of map scan. */
  extraSources?: HaulSourceNode[];
  /** Persist proposed warehouse in ledger (default true). */
  persistProposal?: boolean;
}

export function recordHaulTrip(
  state: GameState,
  category: HaulSourceCategory,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): RecordedHaulTrip {
  const dist = round2(Math.hypot(toX - fromX, toY - fromY));
  const trip: RecordedHaulTrip = {
    day: state.day,
    category,
    fromX: Math.floor(fromX),
    fromY: Math.floor(fromY),
    toX: Math.floor(toX),
    toY: Math.floor(toY),
    oneWayDistance: dist,
  };
  const ledger = getSupplyLogistics15Ledger(state);
  ledger.haulTrips.push(trip);
  if (ledger.haulTrips.length > 64) {
    ledger.haulTrips = ledger.haulTrips.slice(-64);
  }
  return trip;
}

function collectHaulSources(
  state: GameState,
  extraSources?: HaulSourceNode[]
): HaulSourceNode[] {
  const idx = getColonyIndex(state);
  const sources: HaulSourceNode[] = [];

  // Farms: sample grow tiles (cluster by 2x2 grid buckets so big fields don't explode runtime)
  const farmBuckets = new Map<string, { sumX: number; sumY: number; count: number }>();
  for (const t of idx.growTiles) {
    if (t.fire || t.structure) continue;
    const key = `${Math.floor(t.x / 2)},${Math.floor(t.y / 2)}`;
    const b = farmBuckets.get(key) ?? { sumX: 0, sumY: 0, count: 0 };
    b.sumX += t.x;
    b.sumY += t.y;
    b.count += 1;
    farmBuckets.set(key, b);
  }
  for (const [, b] of [...farmBuckets.entries()].sort((a, c) => a[0].localeCompare(c[0]))) {
    sources.push({
      category: 'farm',
      x: Math.round(b.sumX / b.count),
      y: Math.round(b.sumY / b.count),
      weight: Math.min(4, Math.max(1, b.count * 0.6)),
      label: `Farm plot (${Math.round(b.sumX / b.count)},${Math.round(b.sumY / b.count)})`,
    });
  }

  // Mines: active mine designations
  for (const t of idx.designations.mine) {
    sources.push({
      category: 'mine',
      x: t.x,
      y: t.y,
      weight: 2.0,
      label: `Mine site (${t.x},${t.y})`,
    });
  }

  // Workshops: active production benches
  for (const stType of WORKSHOP_STRUCTURES) {
    const tiles = idx.structureTiles[stType] ?? [];
    for (const t of tiles) {
      if ((t.structure?.hp ?? 0) <= 0 || t.fire || t.designation === 'deconstruct') continue;
      sources.push({
        category: 'workshop',
        x: t.x,
        y: t.y,
        weight: 1.5,
        label: `${STRUCTURES[stType].shortName} (${t.x},${t.y})`,
      });
    }
  }

  // Include recent recorded haul trip origins if map scan has few sources of that category
  const ledger = getSupplyLogistics15Ledger(state);
  const seenKeys = new Set(sources.map((s) => `${s.category}:${s.x},${s.y}`));
  for (const trip of ledger.haulTrips.slice(-24)) {
    const key = `${trip.category}:${trip.fromX},${trip.fromY}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    sources.push({
      category: trip.category,
      x: trip.fromX,
      y: trip.fromY,
      weight: 1.2,
      label: `Recorded ${trip.category} haul (${trip.fromX},${trip.fromY})`,
    });
  }

  if (extraSources?.length) {
    for (const s of extraSources) {
      sources.push({
        category: s.category,
        x: Math.floor(s.x),
        y: Math.floor(s.y),
        weight: Math.max(0.25, s.weight),
        label: s.label,
      });
    }
  }

  return sources;
}

function isGoodWarehouseTile(state: GameState, x: number, y: number): boolean {
  if (x < 1 || y < 1 || x >= state.width - 1 || y >= state.height - 1) return false;
  const t = state.tiles[y]?.[x];
  if (!t) return false;
  if (t.terrain === 'water' || t.fire || t.structure || t.blueprint) return false;
  if (t.zone === 'grow' || t.zone === 'stockpile') return false;
  if (t.natural !== 'none' && t.natural !== 'tree') return false;
  return isTileWalkable(t);
}

function nearestStorageDistance(
  x: number,
  y: number,
  sinks: Array<{ x: number; y: number }>
): number {
  if (!sinks.length) return 0;
  let best = Infinity;
  for (const s of sinks) {
    const d = Math.hypot(x - s.x, y - s.y);
    if (d < best) best = d;
  }
  return best;
}

export function auditLongHaulLogistics(
  state: GameState,
  options: HaulOptimizerOptions = {}
): HaulLogisticsAudit {
  const threshold = Math.max(3, options.distanceThreshold ?? 12);
  const sinks = storageTiles(state).map((t) => ({ x: t.x, y: t.y }));
  const sources = collectHaulSources(state, options.extraSources);

  const emptyCat = (): HaulDistanceCategoryStats => ({
    count: 0,
    avgOneWay: 0,
    avgRoundTrip: 0,
    maxOneWay: 0,
  });

  const byCategory: Record<HaulSourceCategory, HaulDistanceCategoryStats> = {
    farm: emptyCat(),
    mine: emptyCat(),
    workshop: emptyCat(),
  };

  if (sources.length === 0 || sinks.length === 0) {
    return {
      day: state.day,
      storageTileCount: sinks.length,
      sourceCount: sources.length,
      thresholdOneWay: threshold,
      avgOneWayDistance: 0,
      avgRoundTripDistance: 0,
      estimatedDailyHaulTiles: 0,
      longHaulSourceCount: 0,
      exceedsThreshold: false,
      byCategory,
      proposal: null,
    };
  }

  let totalWeight = 0;
  let weightedDistSum = 0;
  let dailyTiles = 0;
  const longHaulSources: Array<HaulSourceNode & { currentDist: number }> = [];
  const sourceDists: Array<{ node: HaulSourceNode; dist: number }> = [];

  const catSums: Record<HaulSourceCategory, { sum: number; count: number; max: number }> = {
    farm: { sum: 0, count: 0, max: 0 },
    mine: { sum: 0, count: 0, max: 0 },
    workshop: { sum: 0, count: 0, max: 0 },
  };

  for (const node of sources) {
    const d = nearestStorageDistance(node.x, node.y, sinks);
    sourceDists.push({ node, dist: d });
    totalWeight += node.weight;
    weightedDistSum += node.weight * d;
    dailyTiles += node.weight * 2 * d * 2; // ~2 round trips per weight unit per day

    const cs = catSums[node.category];
    cs.sum += d;
    cs.count += 1;
    if (d > cs.max) cs.max = d;

    if (d > threshold) {
      longHaulSources.push({ ...node, currentDist: d });
    }
  }

  for (const cat of ['farm', 'mine', 'workshop'] as const) {
    const cs = catSums[cat];
    if (cs.count > 0) {
      const avg = round2(cs.sum / cs.count);
      byCategory[cat] = {
        count: cs.count,
        avgOneWay: avg,
        avgRoundTrip: round2(avg * 2),
        maxOneWay: round2(cs.max),
      };
    }
  }

  const avgOneWay = totalWeight > 0 ? round2(weightedDistSum / totalWeight) : 0;
  const avgRoundTrip = round2(avgOneWay * 2);
  const exceedsThreshold =
    avgOneWay > threshold ||
    (longHaulSources.length > 0 &&
      Math.max(byCategory.farm.maxOneWay, byCategory.mine.maxOneWay, byCategory.workshop.maxOneWay) >
        threshold * 1.25);

  let proposal: WarehouseProposal | null = null;

  if (exceedsThreshold && longHaulSources.length > 0) {
    // Weighted centroid of long-haul sources
    let lhWeight = 0;
    let cx = 0;
    let cy = 0;
    for (const s of longHaulSources) {
      lhWeight += s.weight;
      cx += s.x * s.weight;
      cy += s.y * s.weight;
    }
    const centroidX = Math.round(cx / lhWeight);
    const centroidY = Math.round(cy / lhWeight);

    // Also compute storage centroid to evaluate intermediate midpoint along haul corridor
    const sinkX = Math.round(sinks.reduce((sum, s) => sum + s.x, 0) / sinks.length);
    const sinkY = Math.round(sinks.reduce((sum, s) => sum + s.y, 0) / sinks.length);
    const midX = Math.round(centroidX * 0.72 + sinkX * 0.28);
    const midY = Math.round(centroidY * 0.72 + sinkY * 0.28);

    // Build deterministic candidate coordinates around both centroid and intermediate corridor
    const candidateCoords: Array<{ x: number; y: number }> = [];
    const seenCoord = new Set<string>();
    const addSeedArea = (sx: number, sy: number, radius: number) => {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const tx = sx + dx;
          const ty = sy + dy;
          const k = `${tx},${ty}`;
          if (seenCoord.has(k)) continue;
          seenCoord.add(k);
          if (isGoodWarehouseTile(state, tx, ty)) {
            candidateCoords.push({ x: tx, y: ty });
          }
        }
      }
    };

    addSeedArea(centroidX, centroidY, 4);
    addSeedArea(midX, midY, 4);

    // Fallback scan if immediate areas are blocked
    if (candidateCoords.length === 0) {
      addSeedArea(centroidX, centroidY, 9);
    }

    let bestSite: {
      x: number;
      y: number;
      afterOneWay: number;
      savingsRoundTrip: number;
      served: number;
      dailySaved: number;
    } | null = null;

    for (const cand of candidateCoords) {
      let afterWeightedSum = 0;
      let afterDailyTiles = 0;
      let served = 0;

      for (const { node, dist } of sourceDists) {
        const dNew = Math.hypot(node.x - cand.x, node.y - cand.y);
        const eff = Math.min(dist, dNew);
        if (dNew + 0.5 < dist) served++;
        afterWeightedSum += node.weight * eff;
        afterDailyTiles += node.weight * 2 * eff * 2;
      }

      const afterOneWay = afterWeightedSum / totalWeight;
      const savingsRoundTrip = (avgOneWay - afterOneWay) * 2;
      const dailySaved = Math.max(0, dailyTiles - afterDailyTiles);

      if (savingsRoundTrip <= 1.0) continue;

      if (
        !bestSite ||
        savingsRoundTrip > bestSite.savingsRoundTrip + 0.01 ||
        (Math.abs(savingsRoundTrip - bestSite.savingsRoundTrip) <= 0.01 &&
          (cand.y < bestSite.y || (cand.y === bestSite.y && cand.x < bestSite.x)))
      ) {
        bestSite = {
          x: cand.x,
          y: cand.y,
          afterOneWay,
          savingsRoundTrip,
          served,
          dailySaved,
        };
      }
    }

    if (bestSite) {
      const ledger = getSupplyLogistics15Ledger(state);
      const afterAvgOneWay = round2(bestSite.afterOneWay);
      const afterAvgRoundTrip = round2(afterAvgOneWay * 2);
      const roundTripSavingsTiles = round2(Math.max(0, avgRoundTrip - afterAvgRoundTrip));
      const roundTripSavingsPct =
        avgRoundTrip > 0 ? round2((roundTripSavingsTiles / avgRoundTrip) * 100) : 0;
      const dailyTilesSaved = round2(bestSite.dailySaved);
      const hoursSavedPerDay = round2(dailyTilesSaved / COLONIST_WALK_TILES_PER_HOUR);

      const existing = ledger.warehouseProposals.find(
        (p) => p.status === 'proposed' && Math.hypot(p.x - bestSite!.x, p.y - bestSite!.y) <= 2
      );

      const propId =
        existing?.id ??
        `depot-${String(++ledger.serial).padStart(3, '0')}`;

      proposal = {
        id: propId,
        x: bestSite.x,
        y: bestSite.y,
        footprintWidth: 3,
        footprintHeight: 3,
        beforeAvgOneWay: avgOneWay,
        afterAvgOneWay,
        beforeAvgRoundTrip: avgRoundTrip,
        afterAvgRoundTrip,
        roundTripSavingsTiles,
        roundTripSavingsPct,
        dailyTilesSaved,
        hoursSavedPerDay,
        servedSourcesCount: bestSite.served,
        estimatedBuildCost: { wood: 36, stone: 12 },
        status: 'proposed',
        proposedDay: state.day,
        reason: `Average haul distance (${avgOneWay} tiles one-way / ${avgRoundTrip} round-trip) exceeds ${threshold}-tile threshold. Building a 3x3 intermediate warehouse at (${bestSite.x},${bestSite.y}) cuts round-trip haul by ${roundTripSavingsTiles} tiles (${roundTripSavingsPct}%), saving ~${dailyTilesSaved} tiles/day (${hoursSavedPerDay}h/day).`,
      };

      if (options.persistProposal !== false) {
        if (existing) {
          Object.assign(existing, proposal);
        } else {
          ledger.warehouseProposals.push(proposal);
          if (ledger.warehouseProposals.length > 16) {
            ledger.warehouseProposals = ledger.warehouseProposals.slice(-16);
          }
        }
      }
    }
  }

  return {
    day: state.day,
    storageTileCount: sinks.length,
    sourceCount: sources.length,
    thresholdOneWay: threshold,
    avgOneWayDistance: avgOneWay,
    avgRoundTripDistance: avgRoundTrip,
    estimatedDailyHaulTiles: round2(dailyTiles),
    longHaulSourceCount: longHaulSources.length,
    exceedsThreshold,
    byCategory,
    proposal,
  };
}

/**
 * Materialize a proposed intermediate warehouse as a real 3x3 stockpile zone
 * centered at `(proposal.x, proposal.y)` and mark the proposal built.
 */
export function applyWarehouseProposal(
  state: GameState,
  proposalId: string,
  options: { paintStockpileZone?: boolean; buildShelves?: boolean } = {}
): { ok: boolean; tilesDesignated: number; proposal?: WarehouseProposal; reason: string } {
  const ledger = getSupplyLogistics15Ledger(state);
  const prop = ledger.warehouseProposals.find((p) => p.id === proposalId);
  if (!prop) {
    return { ok: false, tilesDesignated: 0, reason: `Proposal ${proposalId} not found.` };
  }
  if (prop.status === 'built') {
    return { ok: false, tilesDesignated: 0, proposal: prop, reason: 'Warehouse proposal already built.' };
  }

  const paintZone = options.paintStockpileZone !== false;
  let tilesDesignated = 0;

  if (paintZone) {
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        const tx = prop.x + dx;
        const ty = prop.y + dy;
        const t = state.tiles[ty]?.[tx];
        if (!t) continue;
        if (
          t.terrain === 'water' ||
          t.structure ||
          t.blueprint ||
          t.fire ||
          !isTileWalkable(t)
        ) {
          continue;
        }
        t.zone = 'stockpile';
        delete t.zonePolicy;
        tilesDesignated++;
      }
    }
    if (tilesDesignated === 0) {
      return {
        ok: false,
        tilesDesignated: 0,
        proposal: prop,
        reason: 'No walkable tiles available at proposed warehouse footprint.',
      };
    }
    state.gridVersion = (state.gridVersion ?? 0) + 1;
  }

  prop.status = 'built';
  return {
    ok: true,
    tilesDesignated,
    proposal: prop,
    reason: `Designated ${tilesDesignated} intermediate warehouse stockpile tile(s) at (${prop.x},${prop.y}).`,
  };
}

// ============================================================================
// 3. RF-088: Integrated Maintenance & Economy Balance
// ============================================================================

export type MaintenanceCategory =
  | 'farms'
  | 'livestock_pens'
  | 'warehouses'
  | 'workshop_tools'
  | 'gear_wear';

export type UpkeepResource =
  | 'wood'
  | 'steel'
  | 'stone'
  | 'cloth'
  | 'fiber'
  | 'raw_food'
  | 'silver';

export type MaintenanceStrainLevel = 'low' | 'moderate' | 'high' | 'critical';
export type EconomyBalanceStatus = 'surplus' | 'balanced' | 'strained' | 'deficit';

export interface MaintenanceCategoryAudit {
  category: MaintenanceCategory;
  label: string;
  assetCount: number;
  dailyResourceCost: Partial<Record<UpkeepResource, number>>;
  immediateRepairCost: Partial<Record<UpkeepResource, number>>;
  dailySilverEquivalent: number;
  dailyLaborHours: number;
  strainLevel: MaintenanceStrainLevel;
  notes: string[];
}

export interface MaintenanceBottleneck {
  kind: 'resource' | 'labor' | 'repair_backlog' | 'economy_deficit';
  resource?: UpkeepResource;
  severity: MaintenanceStrainLevel;
  detail: string;
  recommendation: string;
}

export interface IntegratedMaintenanceForecast {
  day: number;
  hour: number;
  colonistCount: number;
  availableLaborHoursPerDay: number;
  categories: Record<MaintenanceCategory, MaintenanceCategoryAudit>;
  totalDailyResourceCost: Partial<Record<UpkeepResource, number>>;
  totalImmediateRepairCost: Partial<Record<UpkeepResource, number>>;
  totalDailySilverCost: number;
  totalDailyLaborHours: number;
  laborUtilizationRatio: number;
  resourceRunwayDays: Partial<Record<UpkeepResource, number>>;
  dailyIncomeSilverEstimate: number;
  netDailySilverBalance: number;
  balanceStatus: EconomyBalanceStatus;
  bottlenecks: MaintenanceBottleneck[];
}

export interface MaintenanceLedgerRecord {
  id: string;
  day: number;
  category: MaintenanceCategory;
  resourcesSpent: Partial<Record<UpkeepResource, number>>;
  silverEquivalent: number;
  note: string;
}

export interface LivestockAuditOverride {
  penCount: number;
  animalCount: number;
  dailyFeedUnits: number;
  dailyMilkOrEggYield?: number;
  dailyWoolYield?: number;
}

const UPKEEP_SILVER_PRICE: Record<UpkeepResource, number> = {
  wood: BASE_UNIT_PRICES.wood,
  steel: BASE_UNIT_PRICES.steel,
  stone: BASE_UNIT_PRICES.stone,
  raw_food: BASE_UNIT_PRICES.raw_food,
  cloth: 6.0,
  fiber: 3.0,
  silver: 1.0,
};

function addResourceMap(
  target: Partial<Record<UpkeepResource, number>>,
  add: Partial<Record<UpkeepResource, number>>
): void {
  for (const [k, v] of Object.entries(add) as Array<[UpkeepResource, number]>) {
    if (!Number.isFinite(v) || v <= 0) continue;
    target[k] = round2((target[k] ?? 0) + v);
  }
}

function resourceMapSilverValue(map: Partial<Record<UpkeepResource, number>>): number {
  let total = 0;
  for (const [k, v] of Object.entries(map) as Array<[UpkeepResource, number]>) {
    if (!Number.isFinite(v) || v <= 0) continue;
    total += v * (UPKEEP_SILVER_PRICE[k] ?? 1);
  }
  return round2(total);
}

function currentUpkeepStock(state: GameState, res: UpkeepResource): number {
  if (res === 'cloth') return stockInt(clothStock(state).cloth);
  if (res === 'fiber') return stockInt(clothStock(state).fiber);
  return stockInt(state.resources[res]);
}

function readLivestockSnapshot(
  state: GameState,
  override?: LivestockAuditOverride
): LivestockAuditOverride {
  if (override) {
    return {
      penCount: Math.max(0, Math.floor(override.penCount)),
      animalCount: Math.max(0, Math.floor(override.animalCount)),
      dailyFeedUnits: Math.max(0, override.dailyFeedUnits),
      dailyMilkOrEggYield: Math.max(0, override.dailyMilkOrEggYield ?? 0),
      dailyWoolYield: Math.max(0, override.dailyWoolYield ?? 0),
    };
  }
  // Safe structural inspection of optional animalHusbandry extension without modifying types.ts
  const ext = (
    state as unknown as {
      animalHusbandry?: {
        pens?: unknown[];
        animals?: Array<{ dead?: boolean; kind?: string; species?: string }>;
      };
    }
  ).animalHusbandry;
  if (ext && Array.isArray(ext.animals)) {
    const alive = ext.animals.filter((a) => a && !a.dead);
    const pens = Array.isArray(ext.pens) ? ext.pens.length : 0;
    let feed = 0;
    let milkOrEgg = 0;
    let wool = 0;
    for (const a of alive) {
      if (a.species === 'muffalo') {
        feed += 2.4;
        milkOrEgg += 1.8;
        wool += 1.3;
      } else if (a.species === 'sheep') {
        feed += 1.5;
        wool += 1.5;
      } else if (a.species === 'goat') {
        feed += 1.4;
        milkOrEgg += 2.0;
      } else if (a.species === 'chicken') {
        feed += 0.65;
        milkOrEgg += 2.0;
      } else {
        feed += 1.0;
      }
    }
    return {
      penCount: pens,
      animalCount: alive.length,
      dailyFeedUnits: round2(feed),
      dailyMilkOrEggYield: round2(milkOrEgg),
      dailyWoolYield: round2(wool),
    };
  }
  // Fall back to any tamed pet pawns on map
  const pets = state.pawns.filter((p) => p.faction === 'pet' && !p.dead);
  return {
    penCount: 0,
    animalCount: pets.length,
    dailyFeedUnits: round2(pets.length * 1.0),
    dailyMilkOrEggYield: 0,
    dailyWoolYield: 0,
  };
}

function classifyStrain(
  dailySilver: number,
  dailyLabor: number,
  immediateRepairSilver: number,
  availLabor: number
): MaintenanceStrainLevel {
  const laborShare = availLabor > 0 ? dailyLabor / availLabor : dailyLabor > 0 ? 1 : 0;
  if (laborShare >= 0.45 || immediateRepairSilver >= 60 || dailySilver >= 45) return 'critical';
  if (laborShare >= 0.28 || immediateRepairSilver >= 25 || dailySilver >= 22) return 'high';
  if (laborShare >= 0.12 || immediateRepairSilver >= 8 || dailySilver >= 8) return 'moderate';
  return 'low';
}

export function auditIntegratedMaintenance(
  state: GameState,
  options: { livestockOverride?: LivestockAuditOverride } = {}
): IntegratedMaintenanceForecast {
  const idx = getColonyIndex(state);
  const crew = activeColonistsAtCamp(state);
  const capableCount = crew.filter((p) => !p.downed).length;
  const availableLaborHoursPerDay = Math.max(1, capableCount * 10);

  // -------------------------------------------------------------------------
  // 1. Farms upkeep
  // -------------------------------------------------------------------------
  const farmTiles = idx.growTiles.filter((t) => !t.structure && !t.fire);
  const irrigators = (idx.structureTiles.irrigator ?? []).filter(
    (t) => (t.structure?.hp ?? 0) > 0 && t.designation !== 'deconstruct'
  );
  const damagedIrrigators = irrigators.filter(
    (t) => t.structure && t.structure.hp < t.structure.maxHp
  );
  const farmDailyCost: Partial<Record<UpkeepResource, number>> = {};
  const farmImmediateCost: Partial<Record<UpkeepResource, number>> = {};
  if (farmTiles.length > 0) {
    // Tool handles, stakes, trellis wood scales mildly with acreage
    farmDailyCost.wood = round2(farmTiles.length * 0.12 + irrigators.length * 0.6);
  }
  if (irrigators.length > 0) {
    farmDailyCost.steel = round2(irrigators.length * 0.45);
  }
  if (damagedIrrigators.length > 0) {
    farmImmediateCost.wood = damagedIrrigators.length * 3;
    farmImmediateCost.steel = damagedIrrigators.length * 2;
  }
  const farmLabor = round2(farmTiles.length * 0.18 + irrigators.length * 0.35);
  const farmSilver = resourceMapSilverValue(farmDailyCost);
  const farmAudit: MaintenanceCategoryAudit = {
    category: 'farms',
    label: 'Farms & Irrigation',
    assetCount: farmTiles.length + irrigators.length,
    dailyResourceCost: farmDailyCost,
    immediateRepairCost: farmImmediateCost,
    dailySilverEquivalent: farmSilver,
    dailyLaborHours: farmLabor,
    strainLevel: classifyStrain(
      farmSilver,
      farmLabor,
      resourceMapSilverValue(farmImmediateCost),
      availableLaborHoursPerDay
    ),
    notes: [
      `${farmTiles.length} farm tile(s), ${irrigators.length} irrigator(s).`,
      ...(damagedIrrigators.length > 0
        ? [`${damagedIrrigators.length} damaged irrigator(s) need immediate repair.`]
        : []),
    ],
  };

  // -------------------------------------------------------------------------
  // 2. Livestock pens upkeep
  // -------------------------------------------------------------------------
  const livestock = readLivestockSnapshot(state, options.livestockOverride);
  const livestockDailyCost: Partial<Record<UpkeepResource, number>> = {};
  const livestockImmediateCost: Partial<Record<UpkeepResource, number>> = {};
  if (livestock.dailyFeedUnits > 0) {
    livestockDailyCost.raw_food = round2(livestock.dailyFeedUnits);
  }
  if (livestock.penCount > 0) {
    livestockDailyCost.wood = round2(livestock.penCount * 1.1);
  }
  const livestockLabor = round2(livestock.animalCount * 0.45 + livestock.penCount * 0.35);
  const livestockSilver = resourceMapSilverValue(livestockDailyCost);
  const livestockAudit: MaintenanceCategoryAudit = {
    category: 'livestock_pens',
    label: 'Livestock & Pens',
    assetCount: livestock.animalCount + livestock.penCount,
    dailyResourceCost: livestockDailyCost,
    immediateRepairCost: livestockImmediateCost,
    dailySilverEquivalent: livestockSilver,
    dailyLaborHours: livestockLabor,
    strainLevel: classifyStrain(
      livestockSilver,
      livestockLabor,
      0,
      availableLaborHoursPerDay
    ),
    notes: [
      `${livestock.animalCount} animal(s) across ${livestock.penCount} pen(s), requiring ${livestock.dailyFeedUnits} feed/day.`,
    ],
  };

  // -------------------------------------------------------------------------
  // 3. Warehouses upkeep
  // -------------------------------------------------------------------------
  const activeStorage = storageTiles(state);
  const shelves = (idx.structureTiles.shelf ?? []).filter(
    (t) => (t.structure?.hp ?? 0) > 0 && t.designation !== 'deconstruct'
  );
  const coolers = (idx.structureTiles.cooler ?? []).filter(
    (t) => (t.structure?.hp ?? 0) > 0 && t.designation !== 'deconstruct'
  );
  const damagedWarehouseStructures = [...shelves, ...coolers].filter(
    (t) => t.structure && t.structure.hp < t.structure.maxHp
  );
  const warehouseDailyCost: Partial<Record<UpkeepResource, number>> = {};
  const warehouseImmediateCost: Partial<Record<UpkeepResource, number>> = {};
  if (shelves.length > 0 || activeStorage.length > 0) {
    warehouseDailyCost.wood = round2(shelves.length * 0.25 + activeStorage.length * 0.04);
  }
  if (coolers.length > 0) {
    warehouseDailyCost.steel = round2(coolers.length * 0.65);
  }
  for (const t of damagedWarehouseStructures) {
    if (t.structure?.type === 'cooler') {
      warehouseImmediateCost.steel = (warehouseImmediateCost.steel ?? 0) + 3;
    } else {
      warehouseImmediateCost.wood = (warehouseImmediateCost.wood ?? 0) + 2;
    }
  }
  const warehouseLabor = round2(
    activeStorage.length * 0.06 + shelves.length * 0.12 + coolers.length * 0.4
  );
  const warehouseSilver = resourceMapSilverValue(warehouseDailyCost);
  const warehouseAudit: MaintenanceCategoryAudit = {
    category: 'warehouses',
    label: 'Warehouses & Cold Storage',
    assetCount: activeStorage.length + coolers.length,
    dailyResourceCost: warehouseDailyCost,
    immediateRepairCost: warehouseImmediateCost,
    dailySilverEquivalent: warehouseSilver,
    dailyLaborHours: warehouseLabor,
    strainLevel: classifyStrain(
      warehouseSilver,
      warehouseLabor,
      resourceMapSilverValue(warehouseImmediateCost),
      availableLaborHoursPerDay
    ),
    notes: [
      `${activeStorage.length} storage tile(s), ${shelves.length} shelf(s), ${coolers.length} cooler(s).`,
      ...(damagedWarehouseStructures.length > 0
        ? [`${damagedWarehouseStructures.length} storage fixture(s) require repair.`]
        : []),
    ],
  };

  // -------------------------------------------------------------------------
  // 4. Workshop tools upkeep
  // -------------------------------------------------------------------------
  const benches: Tile[] = [];
  for (const stType of WORKSHOP_STRUCTURES) {
    for (const t of idx.structureTiles[stType] ?? []) {
      if ((t.structure?.hp ?? 0) > 0 && t.designation !== 'deconstruct') {
        benches.push(t);
      }
    }
  }
  const damagedBenches = benches.filter(
    (t) => t.structure && t.structure.hp < t.structure.maxHp
  );
  const workshopDailyCost: Partial<Record<UpkeepResource, number>> = {};
  const workshopImmediateCost: Partial<Record<UpkeepResource, number>> = {};
  if (benches.length > 0) {
    let woodWear = 0;
    let steelWear = 0;
    for (const b of benches) {
      const type = b.structure!.type;
      if (type === 'forge' || type === 'mill' || type === 'research_bench') {
        steelWear += 0.65;
        woodWear += 0.8;
      } else if (type === 'campfire' || type === 'stove') {
        woodWear += 1.2;
        steelWear += type === 'stove' ? 0.35 : 0;
      } else {
        woodWear += 0.45;
        steelWear += 0.25;
      }
    }
    if (woodWear > 0) workshopDailyCost.wood = round2(woodWear);
    if (steelWear > 0) workshopDailyCost.steel = round2(steelWear);
  }
  for (const b of damagedBenches) {
    const missingRatio = b.structure
      ? clamp(1 - b.structure.hp / Math.max(1, b.structure.maxHp), 0.1, 1)
      : 0.25;
    workshopImmediateCost.wood = round2((workshopImmediateCost.wood ?? 0) + Math.ceil(missingRatio * 6));
    workshopImmediateCost.steel = round2((workshopImmediateCost.steel ?? 0) + Math.ceil(missingRatio * 4));
  }
  const workshopLabor = round2(benches.length * 0.4 + damagedBenches.length * 0.8);
  const workshopSilver = resourceMapSilverValue(workshopDailyCost);
  const workshopAudit: MaintenanceCategoryAudit = {
    category: 'workshop_tools',
    label: 'Workshops & Tooling',
    assetCount: benches.length,
    dailyResourceCost: workshopDailyCost,
    immediateRepairCost: workshopImmediateCost,
    dailySilverEquivalent: workshopSilver,
    dailyLaborHours: workshopLabor,
    strainLevel: classifyStrain(
      workshopSilver,
      workshopLabor,
      resourceMapSilverValue(workshopImmediateCost),
      availableLaborHoursPerDay
    ),
    notes: [
      `${benches.length} active workshop bench(es), ${damagedBenches.length} damaged.`,
    ],
  };

  // -------------------------------------------------------------------------
  // 5. Gear wear upkeep (coats, work gear, armor, weapons, tracked lineage items)
  // -------------------------------------------------------------------------
  const trackedItems = listTrackedItems(state).filter(
    (it) => it.custody.location === 'equipped' || it.custody.location === 'colony_storage'
  );
  let wornCoats = 0;
  let damagedCoats = 0;
  let workGears = 0;
  let armoredColonists = 0;
  let weaponedColonists = 0;
  for (const p of crew) {
    if (p.worn) {
      wornCoats++;
      if (p.worn.condition < 75) damagedCoats++;
    }
    if (p.workGear) workGears++;
    if (p.hasArmor) armoredColonists++;
    if (p.weapon && p.weapon !== 'fists') weaponedColonists++;
  }
  const damagedTracked = trackedItems.filter((it) => it.condition < it.maxCondition * 0.75);

  const gearDailyCost: Partial<Record<UpkeepResource, number>> = {};
  const gearImmediateCost: Partial<Record<UpkeepResource, number>> = {};

  const dailyClothWear = round2(
    wornCoats * 0.28 +
      workGears * 0.16 +
      trackedItems.filter((it) => it.category === 'garment').length * 0.2
  );
  const dailySteelWear = round2(
    armoredColonists * 0.45 +
      weaponedColonists * 0.22 +
      trackedItems.filter((it) => it.category === 'weapon' || it.category === 'armor' || it.category === 'tool').length * 0.25
  );
  if (dailyClothWear > 0) gearDailyCost.cloth = dailyClothWear;
  if (dailySteelWear > 0) gearDailyCost.steel = dailySteelWear;

  if (damagedCoats > 0) {
    gearImmediateCost.cloth = (gearImmediateCost.cloth ?? 0) + damagedCoats;
  }
  for (const it of damagedTracked) {
    if (it.category === 'garment') {
      gearImmediateCost.cloth = (gearImmediateCost.cloth ?? 0) + 1;
    } else {
      gearImmediateCost.steel = (gearImmediateCost.steel ?? 0) + 2;
    }
  }

  const gearAssets = wornCoats + workGears + armoredColonists + weaponedColonists + trackedItems.length;
  const gearLabor = round2(
    wornCoats * 0.15 +
      armoredColonists * 0.2 +
      damagedCoats * 0.5 +
      damagedTracked.length * 0.45
  );
  const gearSilver = resourceMapSilverValue(gearDailyCost);
  const gearAudit: MaintenanceCategoryAudit = {
    category: 'gear_wear',
    label: 'Apparel, Armor & Gear Wear',
    assetCount: gearAssets,
    dailyResourceCost: gearDailyCost,
    immediateRepairCost: gearImmediateCost,
    dailySilverEquivalent: gearSilver,
    dailyLaborHours: gearLabor,
    strainLevel: classifyStrain(
      gearSilver,
      gearLabor,
      resourceMapSilverValue(gearImmediateCost),
      availableLaborHoursPerDay
    ),
    notes: [
      `${wornCoats} coat(s) (${damagedCoats} worn <75%), ${workGears} work kit(s), ${armoredColonists} armor vest(s), ${trackedItems.length} tracked item(s) (${damagedTracked.length} damaged).`,
    ],
  };

  // -------------------------------------------------------------------------
  // Aggregate across all 5 categories
  // -------------------------------------------------------------------------
  const categories: Record<MaintenanceCategory, MaintenanceCategoryAudit> = {
    farms: farmAudit,
    livestock_pens: livestockAudit,
    warehouses: warehouseAudit,
    workshop_tools: workshopAudit,
    gear_wear: gearAudit,
  };

  const totalDailyResourceCost: Partial<Record<UpkeepResource, number>> = {};
  const totalImmediateRepairCost: Partial<Record<UpkeepResource, number>> = {};
  let totalDailyLaborHours = 0;

  for (const audit of Object.values(categories)) {
    addResourceMap(totalDailyResourceCost, audit.dailyResourceCost);
    addResourceMap(totalImmediateRepairCost, audit.immediateRepairCost);
    totalDailyLaborHours += audit.dailyLaborHours;
  }
  totalDailyLaborHours = round2(totalDailyLaborHours);

  const totalDailySilverCost = resourceMapSilverValue(totalDailyResourceCost);
  const laborUtilizationRatio = round2(totalDailyLaborHours / availableLaborHoursPerDay);

  // Resource runway days
  const resourceRunwayDays: Partial<Record<UpkeepResource, number>> = {};
  const bottlenecks: MaintenanceBottleneck[] = [];

  for (const [res, dailyAmt] of Object.entries(totalDailyResourceCost) as Array<
    [UpkeepResource, number]
  >) {
    if (!Number.isFinite(dailyAmt) || dailyAmt <= 0) continue;
    const stock = currentUpkeepStock(state, res);
    const runway = round2(stock / dailyAmt);
    resourceRunwayDays[res] = runway;

    if (runway < 2) {
      bottlenecks.push({
        kind: 'resource',
        resource: res,
        severity: runway < 1 ? 'critical' : 'high',
        detail: `${res} runway is only ${runway} day(s) (${stock} in stock vs ${dailyAmt}/day upkeep).`,
        recommendation: `Replenish ${res} immediately via gathering, production, or trade.`,
      });
    } else if (runway < 5) {
      bottlenecks.push({
        kind: 'resource',
        resource: res,
        severity: 'moderate',
        detail: `${res} covers ${runway} days of combined colony upkeep.`,
        recommendation: `Schedule steady ${res} restocking before buffer drops below 2 days.`,
      });
    }
  }

  // Immediate repair backlog check
  const immediateRepairSilver = resourceMapSilverValue(totalImmediateRepairCost);
  if (immediateRepairSilver >= 10) {
    bottlenecks.push({
      kind: 'repair_backlog',
      severity: immediateRepairSilver >= 45 ? 'critical' : immediateRepairSilver >= 20 ? 'high' : 'moderate',
      detail: `Immediate repair backlog totals ~${immediateRepairSilver} silver equivalent across damaged assets.`,
      recommendation: 'Prioritize mending worn coats and repairing damaged benches/coolers before wear compounds.',
    });
  }

  // Labor utilization check
  if (laborUtilizationRatio > 0.45) {
    bottlenecks.push({
      kind: 'labor',
      severity: laborUtilizationRatio >= 0.75 ? 'critical' : 'high',
      detail: `Maintenance consumes ${Math.round(laborUtilizationRatio * 100)}% of daily colony labor (${totalDailyLaborHours}h / ${availableLaborHoursPerDay}h).`,
      recommendation: 'Consolidate distant depots, retire redundant benches, or recruit additional hands.',
    });
  }

  // Estimate daily gross production income (farms + livestock + workshops)
  const farmDailyOutputSilver = farmTiles.length * 1.45;
  const livestockDailyOutputSilver =
    (livestock.dailyMilkOrEggYield ?? 0) * BASE_UNIT_PRICES.raw_food +
    (livestock.dailyWoolYield ?? 0) * 3.5;
  const workshopDailyOutputSilver = benches.length * 4.5;
  const dailyIncomeSilverEstimate = round2(
    farmDailyOutputSilver + livestockDailyOutputSilver + workshopDailyOutputSilver
  );
  const netDailySilverBalance = round2(dailyIncomeSilverEstimate - totalDailySilverCost);

  let balanceStatus: EconomyBalanceStatus = 'balanced';
  if (
    netDailySilverBalance < -5 ||
    laborUtilizationRatio >= 0.75 ||
    bottlenecks.some((b) => b.severity === 'critical')
  ) {
    balanceStatus = 'deficit';
  } else if (
    netDailySilverBalance < 5 ||
    laborUtilizationRatio >= 0.45 ||
    bottlenecks.some((b) => b.severity === 'high')
  ) {
    balanceStatus = 'strained';
  } else if (netDailySilverBalance >= 15 && bottlenecks.length === 0) {
    balanceStatus = 'surplus';
  }

  if (netDailySilverBalance < 0) {
    bottlenecks.push({
      kind: 'economy_deficit',
      severity: netDailySilverBalance < -15 ? 'critical' : 'high',
      detail: `Upkeep (${totalDailySilverCost} Ag/day) exceeds estimated production (${dailyIncomeSilverEstimate} Ag/day) by ${round2(-netDailySilverBalance)} Ag/day.`,
      recommendation: 'Trim excess infrastructure upkeep or expand high-yield farm/workshop output.',
    });
  }

  const sevOrder: Record<MaintenanceStrainLevel, number> = {
    critical: 0,
    high: 1,
    moderate: 2,
    low: 3,
  };
  bottlenecks.sort(
    (a, b) => sevOrder[a.severity] - sevOrder[b.severity] || a.kind.localeCompare(b.kind)
  );

  return {
    day: state.day,
    hour: state.hour,
    colonistCount: crew.length,
    availableLaborHoursPerDay,
    categories,
    totalDailyResourceCost,
    totalImmediateRepairCost,
    totalDailySilverCost,
    totalDailyLaborHours,
    laborUtilizationRatio,
    resourceRunwayDays,
    dailyIncomeSilverEstimate,
    netDailySilverBalance,
    balanceStatus,
    bottlenecks,
  };
}

/**
 * Execute a real maintenance expenditure with strict atomic conservation.
 * Rejects cleanly with zero mutation if any required resource is short.
 */
export function executeMaintenanceUpkeep(
  state: GameState,
  category: MaintenanceCategory,
  cost: Partial<Record<UpkeepResource, number>>,
  options: { note?: string; repairDamagedCoats?: boolean } = {}
): { ok: boolean; record?: MaintenanceLedgerRecord; reason: string } {
  const normalized: Partial<Record<UpkeepResource, number>> = {};
  for (const [k, v] of Object.entries(cost) as Array<[UpkeepResource, number]>) {
    if (!Number.isFinite(v) || v <= 0) continue;
    const amt = Math.ceil(v);
    normalized[k] = amt;
    if (currentUpkeepStock(state, k) < amt) {
      return {
        ok: false,
        reason: `Insufficient ${k} for ${category} maintenance (have ${currentUpkeepStock(state, k)}, need ${amt}).`,
      };
    }
  }

  // Atomic debit
  for (const [k, amt] of Object.entries(normalized) as Array<[UpkeepResource, number]>) {
    if (k === 'cloth') {
      state.wardrobe ??= { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] };
      state.wardrobe.cloth = Math.max(0, stockInt(state.wardrobe.cloth) - amt);
    } else if (k === 'fiber') {
      state.wardrobe ??= { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] };
      state.wardrobe.fiber = Math.max(0, stockInt(state.wardrobe.fiber) - amt);
    } else {
      state.resources[k] = Math.max(0, stockInt(state.resources[k]) - amt);
    }
  }

  if (options.repairDamagedCoats && category === 'gear_wear') {
    for (const p of activeColonistsAtCamp(state)) {
      if (p.worn && p.worn.condition < 100) {
        p.worn.condition = 100;
      }
    }
  }

  const ledger = getSupplyLogistics15Ledger(state);
  ledger.serial++;
  const record: MaintenanceLedgerRecord = {
    id: `maint-${String(ledger.serial).padStart(3, '0')}`,
    day: state.day,
    category,
    resourcesSpent: normalized,
    silverEquivalent: resourceMapSilverValue(normalized),
    note: options.note ?? `Completed ${category} upkeep`,
  };
  ledger.maintenanceLog.push(record);
  if (ledger.maintenanceLog.length > 48) {
    ledger.maintenanceLog = ledger.maintenanceLog.slice(-48);
  }

  return {
    ok: true,
    record,
    reason: `Executed ${category} upkeep (${record.silverEquivalent} Ag equivalent).`,
  };
}

// ============================================================================
// 4. RF-255: Expert Knowledge Manuals
// ============================================================================

export const EXPERT_MANUAL_MIN_SKILL = 8;
export const EXPERT_MANUAL_WOOD_COST = 2;

export type ManualAuthorStatus = 'active' | 'deceased' | 'retired';

export interface ManualStudyEntry {
  pawnId: string;
  pawnName: string;
  day: number;
  levelBefore: number;
  levelAfter: number;
  techProgressAdded: number;
}

export interface ExpertManual {
  id: string;
  title: string;
  skill: SkillKey;
  techId?: TechId;
  authorId: string;
  authorName: string;
  authorSkillLevel: number;
  authorStatus: ManualAuthorStatus;
  writtenDay: number;
  quality: 'standard' | 'masterwork';
  targetSkillCap: number;
  durability: number; // 0..100
  maxDurability: number;
  studyCount: number;
  preservedAfterAuthorLoss: boolean;
  studyLog: ManualStudyEntry[];
  /** Tracks last day each student studied this manual to prevent same-day spam. */
  lastStudiedByDay: Record<string, number>;
}

export interface WriteManualOptions {
  title?: string;
  techId?: TechId;
  woodCost?: number;
  forceNew?: boolean;
}

export interface WriteManualResult {
  ok: boolean;
  manual?: ExpertManual;
  reason: string;
}

export interface StudyManualResult {
  ok: boolean;
  manual?: ExpertManual;
  levelBefore: number;
  levelAfter: number;
  skillGained: number;
  techProgressAdded: number;
  techUnlocked: boolean;
  authorWasLost: boolean;
  reason: string;
}

export interface SuccessionRiskEntry {
  skill: SkillKey;
  specialistId: string;
  specialistName: string;
  specialistLevel: number;
  hasManual: boolean;
  recommendedAction: string;
}

function resolveAuthorStatus(state: GameState, authorId: string): ManualAuthorStatus {
  const pawn = state.pawns.find((p) => p.id === authorId);
  if (!pawn) return 'retired';
  if (pawn.dead) return 'deceased';
  if (pawn.faction !== 'colony') return 'retired';
  return 'active';
}

export function syncExpertManualAuthorStatus(state: GameState): ExpertManual[] {
  const ledger = getSupplyLogistics15Ledger(state);
  for (const m of ledger.manuals) {
    const status = resolveAuthorStatus(state, m.authorId);
    m.authorStatus = status;
    if (status !== 'active') {
      m.preservedAfterAuthorLoss = true;
    }
  }
  return ledger.manuals;
}

export function listExpertManuals(
  state: GameState,
  filter?: { skill?: SkillKey; authorId?: string; onlyUsable?: boolean }
): ExpertManual[] {
  const manuals = syncExpertManualAuthorStatus(state);
  return manuals.filter((m) => {
    if (filter?.skill && m.skill !== filter.skill) return false;
    if (filter?.authorId && m.authorId !== filter.authorId) return false;
    if (filter?.onlyUsable && m.durability <= 0) return false;
    return true;
  });
}

export function getExpertManual(state: GameState, manualId: string): ExpertManual | undefined {
  syncExpertManualAuthorStatus(state);
  return getSupplyLogistics15Ledger(state).manuals.find((m) => m.id === manualId);
}

/**
 * RF-255: High-skill specialist (>= 8) authors a durable technical manual
 * that persists permanently across their death, retirement, or save/reload.
 */
export function writeExpertManual(
  state: GameState,
  author: Pawn,
  skill: SkillKey,
  options: WriteManualOptions = {}
): WriteManualResult {
  if (!isCapableAtCamp(author) || !state.pawns.includes(author)) {
    return { ok: false, reason: 'Author must be a living, conscious colonist at camp.' };
  }
  if (!VALID_SKILLS.includes(skill)) {
    return { ok: false, reason: `Unknown skill: ${skill}.` };
  }
  const level = Math.floor(author.skills[skill] ?? 0);
  if (level < EXPERT_MANUAL_MIN_SKILL) {
    return {
      ok: false,
      reason: `${author.name} needs ${SKILL_LABELS[skill]} >= ${EXPERT_MANUAL_MIN_SKILL} to author an expert manual (currently ${level}).`,
    };
  }

  const woodCost =
    options.woodCost !== undefined
      ? Math.max(0, Math.floor(options.woodCost))
      : EXPERT_MANUAL_WOOD_COST;
  const availableWood = stockInt(state.resources.wood);
  if (availableWood < woodCost) {
    return {
      ok: false,
      reason: `Need ${woodCost} wood for paper/binding to write manual (have ${availableWood}).`,
    };
  }

  const ledger = getSupplyLogistics15Ledger(state);
  if (!options.forceNew) {
    const existing = ledger.manuals.find(
      (m) => m.authorId === author.id && m.skill === skill && level - m.authorSkillLevel < 2
    );
    if (existing) {
      return {
        ok: false,
        manual: existing,
        reason: `${author.name} already wrote a ${SKILL_LABELS[skill]} manual at level ${existing.authorSkillLevel}.`,
      };
    }
  }

  // Validate optional attached techId
  let attachedTech: TechId | undefined;
  if (options.techId) {
    const techDef = TECH_TREE.find((t) => t.id === options.techId);
    if (!techDef) {
      return { ok: false, reason: `Unknown techId: ${options.techId}.` };
    }
    attachedTech = options.techId;
  }

  // Atomic wood debit
  state.resources.wood = availableWood - woodCost;

  ledger.serial++;
  const quality: 'standard' | 'masterwork' = level >= 12 ? 'masterwork' : 'standard';
  const targetSkillCap = clamp(
    Math.min(level - 1, Math.max(6, Math.floor(level * 0.85))),
    6,
    18
  );
  const title =
    options.title?.trim() ||
    `${quality === 'masterwork' ? 'Master' : 'Field'} ${SKILL_LABELS[skill]} Manual by ${author.name}`;

  const manual: ExpertManual = {
    id: `manual-${String(ledger.serial).padStart(3, '0')}`,
    title,
    skill,
    ...(attachedTech ? { techId: attachedTech } : {}),
    authorId: author.id,
    authorName: author.name,
    authorSkillLevel: level,
    authorStatus: 'active',
    writtenDay: state.day,
    quality,
    targetSkillCap,
    durability: 100,
    maxDurability: 100,
    studyCount: 0,
    preservedAfterAuthorLoss: false,
    studyLog: [],
    lastStudiedByDay: {},
  };

  ledger.manuals.push(manual);
  syncExpertManualsToState(state, ledger);
  upsertThought(
    author,
    'authored_manual',
    `Preserved ${SKILL_LABELS[skill]} knowledge`,
    3,
    SECONDS_PER_DAY * 1.5,
    state.gameTime
  );

  return {
    ok: true,
    manual,
    reason: `${author.name} wrote "${title}" (cap lvl ${targetSkillCap}, ${quality}).`,
  };
}

/**
 * RF-255: Junior colonist studies an archived expert manual to recover lost
 * craft/tech capability even after the original specialist dies or retires.
 */
export function studyExpertManual(
  state: GameState,
  student: Pawn,
  manualId: string,
  options: { ignoreDailyCooldown?: boolean } = {}
): StudyManualResult {
  if (!isCapableAtCamp(student) || !state.pawns.includes(student)) {
    return {
      ok: false,
      levelBefore: 0,
      levelAfter: 0,
      skillGained: 0,
      techProgressAdded: 0,
      techUnlocked: false,
      authorWasLost: false,
      reason: 'Student must be a living, conscious colonist at camp.',
    };
  }

  const manual = getExpertManual(state, manualId);
  if (!manual) {
    return {
      ok: false,
      levelBefore: 0,
      levelAfter: 0,
      skillGained: 0,
      techProgressAdded: 0,
      techUnlocked: false,
      authorWasLost: false,
      reason: `Manual ${manualId} not found.`,
    };
  }

  const authorWasLost = manual.authorStatus !== 'active';
  const levelBefore = Math.floor(student.skills[manual.skill] ?? 0);

  if (student.id === manual.authorId) {
    return {
      ok: false,
      manual,
      levelBefore,
      levelAfter: levelBefore,
      skillGained: 0,
      techProgressAdded: 0,
      techUnlocked: false,
      authorWasLost,
      reason: `${student.name} authored this manual and cannot gain new skill from studying it.`,
    };
  }

  if (manual.durability <= 0) {
    return {
      ok: false,
      manual,
      levelBefore,
      levelAfter: levelBefore,
      skillGained: 0,
      techProgressAdded: 0,
      techUnlocked: false,
      authorWasLost,
      reason: `"${manual.title}" is too worn to read (0 durability); repair it with wood first.`,
    };
  }

  if (!options.ignoreDailyCooldown && manual.lastStudiedByDay[student.id] === state.day) {
    return {
      ok: false,
      manual,
      levelBefore,
      levelAfter: levelBefore,
      skillGained: 0,
      techProgressAdded: 0,
      techUnlocked: false,
      authorWasLost,
      reason: `${student.name} already studied "${manual.title}" today (Day ${state.day}).`,
    };
  }

  const canGainSkill = levelBefore < manual.targetSkillCap;
  const canRecoverTech =
    Boolean(manual.techId) && !state.research.unlocked[manual.techId!];

  if (!canGainSkill && !canRecoverTech) {
    return {
      ok: false,
      manual,
      levelBefore,
      levelAfter: levelBefore,
      skillGained: 0,
      techProgressAdded: 0,
      techUnlocked: false,
      authorWasLost,
      reason: `${student.name} (${SKILL_LABELS[manual.skill]} ${levelBefore}) already meets or exceeds this manual's cap (${manual.targetSkillCap}).`,
    };
  }

  let levelAfter = levelBefore;
  if (canGainSkill) {
    const passion = student.passions?.[manual.skill] ?? 0;
    const gap = manual.targetSkillCap - levelBefore;
    const gain = manual.quality === 'masterwork' && passion >= 1 && gap >= 3 ? 2 : 1;
    levelAfter = Math.min(manual.targetSkillCap, Math.min(20, levelBefore + gain));
    student.skills[manual.skill] = levelAfter;
  }

  let techProgressAdded = 0;
  let techUnlocked = false;
  if (canRecoverTech && manual.techId) {
    const techDef = TECH_TREE.find((t) => t.id === manual.techId);
    if (techDef) {
      techProgressAdded = manual.quality === 'masterwork' ? 35 : 25;
      const prev = Number(state.research.progress[manual.techId] ?? 0);
      const next = Math.min(techDef.cost, prev + techProgressAdded);
      state.research.progress[manual.techId] = next;
      if (next >= techDef.cost) {
        state.research.unlocked[manual.techId] = true;
        techUnlocked = true;
      }
    }
  }

  manual.durability = Math.max(0, manual.durability - 4);
  manual.studyCount += 1;
  manual.lastStudiedByDay[student.id] = state.day;
  manual.studyLog.push({
    pawnId: student.id,
    pawnName: student.name,
    day: state.day,
    levelBefore,
    levelAfter,
    techProgressAdded,
  });
  if (manual.studyLog.length > 32) {
    manual.studyLog = manual.studyLog.slice(-32);
  }

  upsertThought(
    student,
    'studied_manual',
    authorWasLost
      ? `Studied ${manual.authorName}'s preserved manual`
      : `Studied ${SKILL_LABELS[manual.skill]} manual`,
    3,
    SECONDS_PER_DAY * 0.75,
    state.gameTime
  );

  const skillGained = levelAfter - levelBefore;
  syncExpertManualsToState(state, getSupplyLogistics15Ledger(state));
  return {
    ok: true,
    manual,
    levelBefore,
    levelAfter,
    skillGained,
    techProgressAdded,
    techUnlocked,
    authorWasLost,
    reason: `${student.name} studied "${manual.title}": ${SKILL_LABELS[manual.skill]} ${levelBefore} -> ${levelAfter}${techProgressAdded > 0 ? ` (+${techProgressAdded} ${manual.techId} research${techUnlocked ? ', UNLOCKED' : ''})` : ''}.`,
  };
}

/**
 * Repair a worn archival manual with 1 wood (strict conservation).
 */
export function repairExpertManual(
  state: GameState,
  manualId: string
): { ok: boolean; manual?: ExpertManual; reason: string } {
  const manual = getExpertManual(state, manualId);
  if (!manual) return { ok: false, reason: `Manual ${manualId} not found.` };
  if (manual.durability >= manual.maxDurability) {
    return { ok: false, manual, reason: 'Manual is already at full durability.' };
  }
  const wood = stockInt(state.resources.wood);
  if (wood < 1) {
    return { ok: false, manual, reason: 'Need 1 wood to rebind manual.' };
  }
  state.resources.wood = wood - 1;
  manual.durability = manual.maxDurability;
  syncExpertManualsToState(state, getSupplyLogistics15Ledger(state));
  return { ok: true, manual, reason: `Rebound "${manual.title}" to 100% durability.` };
}

/**
 * Identify single-point-of-failure skills where only one high-skill specialist
 * exists and no manual has been authored yet.
 */
export function assessKnowledgeSuccessionRisk(state: GameState): SuccessionRiskEntry[] {
  const crew = activeColonistsAtCamp(state);
  const manuals = syncExpertManualAuthorStatus(state);
  const risks: SuccessionRiskEntry[] = [];

  for (const skill of VALID_SKILLS) {
    const experts = crew.filter((p) => (p.skills[skill] ?? 0) >= EXPERT_MANUAL_MIN_SKILL);
    if (experts.length !== 1) continue;
    const specialist = experts[0];
    const hasManual = manuals.some(
      (m) => m.skill === skill && m.durability > 0 && m.targetSkillCap >= 6
    );
    risks.push({
      skill,
      specialistId: specialist.id,
      specialistName: specialist.name,
      specialistLevel: specialist.skills[skill],
      hasManual,
      recommendedAction: hasManual
        ? `Manual preserved; schedule junior study sessions in ${SKILL_LABELS[skill]}.`
        : `Have ${specialist.name} write a ${SKILL_LABELS[skill]} manual before capability is lost.`,
    });
  }

  return risks;
}

export interface ColonyManualCraftBonus {
  hasManual: boolean;
  qualityFloorBonus: number;
  learningMult: number;
  lostMasteryPenalty: number;
  manual?: ExpertManual;
}

/**
 * Inspect whether the colony preserves craft mastery for a given skill via a physical
 * Expert Manual (granting +35% apprentice learning & +1 quality floor for Master Manuals),
 * or suffers a -20% Lost Craft Mastery penalty after an undocumented specialist dies.
 */
export function getColonyManualCraftBonus(
  state: GameState,
  skill: SkillKey
): ColonyManualCraftBonus {
  const manuals = listExpertManuals(state, { skill, onlyUsable: true });
  if (manuals.length > 0) {
    const best = manuals.sort((a, b) => b.authorSkillLevel - a.authorSkillLevel)[0];
    return {
      hasManual: true,
      qualityFloorBonus: best.quality === 'masterwork' || best.authorSkillLevel >= 10 ? 1 : 0,
      learningMult: 1.35,
      lostMasteryPenalty: 0,
      manual: best,
    };
  }
  const hasLivingExpert = activeColonistsAtCamp(state).some(
    (p) => (p.skills[skill] ?? 0) >= EXPERT_MANUAL_MIN_SKILL
  );
  const lostUndocumentedExpert =
    !hasLivingExpert &&
    state.pawns.some(
      (p) => p.faction === 'colony' && p.dead && (p.skills[skill] ?? 0) >= EXPERT_MANUAL_MIN_SKILL
    );
  return {
    hasManual: false,
    qualityFloorBonus: 0,
    learningMult: 1.0,
    lostMasteryPenalty: lostUndocumentedExpert ? 0.2 : 0,
  };
}

/**
 * Autonomous physical manual authoring: when surplus wood/paper exists and a working
 * desk/table/bench is available, specialists with skill >= 8 preserve their craft mastery
 * into a durable physical manual so colony capability survives specialist death.
 */
export function autoAuthorExpertManuals(
  state: GameState,
  options?: { minWoodReserve?: number; maxPerCall?: number }
): ExpertManual[] {
  const minWoodReserve = Math.max(0, Math.floor(options?.minWoodReserve ?? 45));
  const maxPerCall = Math.max(1, Math.floor(options?.maxPerCall ?? 1));
  const hasStation = state.tiles.some((row) =>
    row.some(
      (t) =>
        t.structure &&
        t.structure.hp > 0 &&
        !t.fire &&
        (t.structure.type === 'research_bench' ||
          t.structure.type === 'table' ||
          t.structure.type === 'forge')
    )
  );
  if (!hasStation) return [];

  const authored: ExpertManual[] = [];
  const crew = activeColonistsAtCamp(state).filter(
    (p) => !p.drafted && p.bleeding <= 0 && p.food >= 30 && p.rest >= 30
  );
  const craftPrioritySkills: SkillKey[] = [
    'construction',
    'cooking',
    'medical',
    'intellectual',
    'mining',
    'growing',
  ];

  for (const specialist of crew) {
    if (authored.length >= maxPerCall) break;
    if (stockInt(state.resources.wood) < minWoodReserve + EXPERT_MANUAL_WOOD_COST) break;
    for (const skill of craftPrioritySkills) {
      if (authored.length >= maxPerCall) break;
      if (stockInt(state.resources.wood) < minWoodReserve + EXPERT_MANUAL_WOOD_COST) break;
      if ((specialist.skills[skill] ?? 0) < EXPERT_MANUAL_MIN_SKILL) continue;
      const alreadyCovered = listExpertManuals(state, { skill, onlyUsable: true }).some(
        (m) => m.authorSkillLevel >= Math.floor(specialist.skills[skill]) - 1
      );
      if (alreadyCovered) continue;
      const res = writeExpertManual(state, specialist, skill);
      if (res.ok && res.manual) {
        authored.push(res.manual);
      }
    }
  }
  return authored;
}

// ============================================================================
// 5A. RF-197: Social / Status / Taste Garment Styling
// ============================================================================

export type GarmentMotif =
  | 'frontier_plain'
  | 'hearth_woven'
  | 'civic_emblem'
  | 'guild_trim'
  | 'festival_brocade'
  | 'scout_camo';

export const GARMENT_MOTIFS: readonly GarmentMotif[] = [
  'frontier_plain',
  'hearth_woven',
  'civic_emblem',
  'guild_trim',
  'festival_brocade',
  'scout_camo',
] as const;

export type GarmentStatusTier = 'workwear' | 'tailored' | 'artisan' | 'ceremonial';

export const GARMENT_STATUS_TIERS: readonly GarmentStatusTier[] = [
  'workwear',
  'tailored',
  'artisan',
  'ceremonial',
] as const;

export type SocialOccasion = 'everyday' | 'work_shift' | 'council' | 'festival';

export interface StyledGarmentRecord {
  garmentId: string;
  label: string;
  motif: GarmentMotif;
  statusTier: GarmentStatusTier;
  palette: DyePigment;
  makerId?: string;
  styledDay: number;
}

export interface ColonistStyleTaste {
  pawnId: string;
  preferredMotifs: GarmentMotif[];
  dislikedMotifs: GarmentMotif[];
  preferredStatus: GarmentStatusTier;
  preferredPalette: DyePigment[];
  /** 0 = ceremonial/expressive, 1 = strict utilitarian pragmatist */
  practicalityBias: number;
}

export interface GarmentStyleEvaluation {
  garmentId: string;
  pawnId: string;
  occasion: SocialOccasion;
  motif: GarmentMotif;
  statusTier: GarmentStatusTier;
  palette: DyePigment;
  /** Personal aesthetic alignment: -3..+4 */
  tasteAlignment: number;
  /** Social role & occasion status alignment: -2..+3 */
  statusAlignment: number;
  /** Peer / community social impression: -2..+3 */
  socialImpression: number;
  /** Strictly bounded mood delta: -4..+6 */
  boundedMoodDelta: number;
  /** Strictly bounded peer opinion delta: -3..+5 */
  boundedOpinionDelta: number;
  summary: string;
}

export const GARMENT_STYLE_MOOD_MIN = -4;
export const GARMENT_STYLE_MOOD_MAX = 6;
export const GARMENT_STYLE_OPINION_MIN = -3;
export const GARMENT_STYLE_OPINION_MAX = 5;

const STATUS_TIER_RANK: Record<GarmentStatusTier, number> = {
  workwear: 0,
  tailored: 1,
  artisan: 2,
  ceremonial: 3,
};

export function deriveColonistStyleTaste(pawn: Pawn): ColonistStyleTaste {
  const seed = hashString(`${pawn.id}:${pawn.trait}:${pawn.appearanceSeed ?? 0}`);
  const traitLower = (pawn.trait ?? '').toLowerCase();
  const isLeader = Boolean(pawn.isMayor);
  const maxSkill = Math.max(...VALID_SKILLS.map((k) => pawn.skills[k] ?? 0));
  const isArtisan =
    maxSkill >= 8 &&
    (pawn.skills.construction >= 8 ||
      pawn.skills.cooking >= 8 ||
      pawn.skills.intellectual >= 8 ||
      pawn.skills.medical >= 8);
  const isScoutOrFighter =
    (pawn.skills.shooting ?? 0) >= 7 || (pawn.skills.melee ?? 0) >= 7;

  let preferredStatus: GarmentStatusTier = 'tailored';
  let practicalityBias = 0.5;
  const preferredMotifs: GarmentMotif[] = [];
  const dislikedMotifs: GarmentMotif[] = [];

  if (isLeader) {
    preferredStatus = 'ceremonial';
    practicalityBias = 0.25;
    preferredMotifs.push('civic_emblem', 'festival_brocade');
    dislikedMotifs.push('frontier_plain');
  } else if (
    traitLower.includes('stoic') ||
    traitLower.includes('iron') ||
    traitLower.includes('ascetic') ||
    traitLower.includes('grit')
  ) {
    preferredStatus = 'workwear';
    practicalityBias = 0.85;
    preferredMotifs.push('frontier_plain', 'scout_camo');
    dislikedMotifs.push('festival_brocade');
  } else if (isArtisan) {
    preferredStatus = 'artisan';
    practicalityBias = 0.4;
    preferredMotifs.push('guild_trim', 'hearth_woven');
    dislikedMotifs.push('scout_camo');
  } else if (isScoutOrFighter) {
    preferredStatus = 'workwear';
    practicalityBias = 0.72;
    preferredMotifs.push('scout_camo', 'frontier_plain');
    dislikedMotifs.push('festival_brocade');
  } else {
    preferredStatus = seed % 3 === 0 ? 'artisan' : 'tailored';
    practicalityBias = 0.48;
    preferredMotifs.push('hearth_woven', GARMENT_MOTIFS[seed % GARMENT_MOTIFS.length]);
    const disliked = GARMENT_MOTIFS[(seed + 3) % GARMENT_MOTIFS.length];
    if (!preferredMotifs.includes(disliked)) {
      dislikedMotifs.push(disliked);
    }
  }

  const dedupPref = [...new Set(preferredMotifs)];
  const dedupDislike = [...new Set(dislikedMotifs.filter((m) => !dedupPref.includes(m)))];

  const palA = DYE_PIGMENTS[(seed % (DYE_PIGMENTS.length - 1)) + 1];
  const palB = DYE_PIGMENTS[((seed + 2) % (DYE_PIGMENTS.length - 1)) + 1];
  const preferredPalette: DyePigment[] =
    practicalityBias >= 0.75 ? ['charcoal', 'sage', 'undyed'] : [...new Set([palA, palB])];

  return {
    pawnId: pawn.id,
    preferredMotifs: dedupPref,
    dislikedMotifs: dedupDislike,
    preferredStatus,
    preferredPalette,
    practicalityBias,
  };
}

export function getColonistStyleTaste(state: GameState, pawn: Pawn): ColonistStyleTaste {
  const ledger = getSupplyLogistics15Ledger(state);
  const custom = ledger.colonistTastes[pawn.id];
  if (custom) return custom;
  return deriveColonistStyleTaste(pawn);
}

export function setColonistStyleTaste(
  state: GameState,
  pawnId: string,
  taste: Omit<ColonistStyleTaste, 'pawnId'>
): ColonistStyleTaste {
  const clean: ColonistStyleTaste = {
    pawnId,
    preferredMotifs: taste.preferredMotifs.filter((m) => GARMENT_MOTIFS.includes(m)),
    dislikedMotifs: taste.dislikedMotifs.filter(
      (m) => GARMENT_MOTIFS.includes(m) && !taste.preferredMotifs.includes(m)
    ),
    preferredStatus: GARMENT_STATUS_TIERS.includes(taste.preferredStatus)
      ? taste.preferredStatus
      : 'tailored',
    preferredPalette: taste.preferredPalette.filter((p) => DYE_PIGMENTS.includes(p)),
    practicalityBias: clamp(Number(taste.practicalityBias), 0, 1),
  };
  getSupplyLogistics15Ledger(state).colonistTastes[pawnId] = clean;
  return clean;
}

export function registerStyledGarment(
  state: GameState,
  input: {
    garmentId: string;
    label?: string;
    motif: GarmentMotif;
    statusTier: GarmentStatusTier;
    palette?: DyePigment;
    makerId?: string;
    clothUpgradeCost?: number;
  }
): { ok: boolean; record?: StyledGarmentRecord; reason: string } {
  if (!input.garmentId) return { ok: false, reason: 'garmentId is required.' };
  if (!GARMENT_MOTIFS.includes(input.motif)) {
    return { ok: false, reason: `Unknown garment motif: ${input.motif}.` };
  }
  if (!GARMENT_STATUS_TIERS.includes(input.statusTier)) {
    return { ok: false, reason: `Unknown garment status tier: ${input.statusTier}.` };
  }
  const palette: DyePigment =
    input.palette && DYE_PIGMENTS.includes(input.palette) ? input.palette : 'undyed';

  const clothCost = Math.max(0, Math.floor(input.clothUpgradeCost ?? 0));
  if (clothCost > 0) {
    const availCloth = stockInt(clothStock(state).cloth);
    if (availCloth < clothCost) {
      return {
        ok: false,
        reason: `Insufficient cloth to restyle garment (have ${availCloth}, need ${clothCost}).`,
      };
    }
    state.wardrobe ??= { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] };
    state.wardrobe.cloth = availCloth - clothCost;
  }

  const record: StyledGarmentRecord = {
    garmentId: input.garmentId,
    label: input.label?.trim() || `${input.statusTier} ${input.motif.replace('_', ' ')}`,
    motif: input.motif,
    statusTier: input.statusTier,
    palette,
    ...(input.makerId ? { makerId: input.makerId } : {}),
    styledDay: state.day,
  };
  getSupplyLogistics15Ledger(state).styledGarments[input.garmentId] = record;
  return {
    ok: true,
    record,
    reason: `Styled garment ${input.garmentId} (${input.statusTier}, ${input.motif}, ${palette}).`,
  };
}

export function getStyledGarment(
  state: GameState,
  garmentId: string
): StyledGarmentRecord | undefined {
  return getSupplyLogistics15Ledger(state).styledGarments[garmentId];
}

/**
 * RF-197: Evaluate personal taste, status alignment, and social impression
 * of a garment with strictly bounded mood [-4..+6] and opinion [-3..+5].
 */
export function evaluateGarmentStyleFit(
  state: GameState,
  pawn: Pawn,
  garment: Pick<StyledGarmentRecord, 'garmentId' | 'motif' | 'statusTier' | 'palette'>,
  occasion: SocialOccasion = 'everyday'
): GarmentStyleEvaluation {
  const taste = getColonistStyleTaste(state, pawn);

  // 1. Personal taste alignment (-3..+4)
  let tasteScore = 0;
  if (taste.preferredMotifs.includes(garment.motif)) {
    tasteScore += 3;
  } else if (taste.dislikedMotifs.includes(garment.motif)) {
    tasteScore -= 2;
  }
  if (taste.preferredPalette.includes(garment.palette)) {
    tasteScore += 1;
  } else if (garment.palette === 'undyed' && taste.practicalityBias < 0.35) {
    tasteScore -= 1;
  }
  tasteScore = clamp(tasteScore, -3, 4);

  // 2. Status alignment (-2..+3)
  const desiredRank = STATUS_TIER_RANK[taste.preferredStatus];
  const actualRank = STATUS_TIER_RANK[garment.statusTier];
  const rankDiff = actualRank - desiredRank;

  let statusScore = 0;
  if (occasion === 'council' || occasion === 'festival') {
    if (garment.statusTier === 'ceremonial' || garment.statusTier === 'artisan') {
      statusScore += pawn.isMayor ? 3 : 2;
    } else if (garment.statusTier === 'workwear') {
      statusScore -= pawn.isMayor ? 2 : 1;
    } else {
      statusScore += 1;
    }
  } else if (occasion === 'work_shift') {
    if (garment.statusTier === 'workwear' || garment.statusTier === 'tailored') {
      statusScore += 2;
    } else if (garment.statusTier === 'ceremonial') {
      statusScore -= taste.practicalityBias >= 0.6 ? 2 : 1;
    }
  } else {
    // everyday
    if (rankDiff === 0) statusScore += 2;
    else if (Math.abs(rankDiff) === 1) statusScore += 1;
    else if (rankDiff > 1 && taste.practicalityBias >= 0.7) statusScore -= 2;
    else if (rankDiff < -1 && pawn.isMayor) statusScore -= 2;
  }
  statusScore = clamp(statusScore, -2, 3);

  // 3. Peer / social impression (-2..+3)
  let socialScore = 0;
  if (occasion === 'festival') {
    if (garment.motif === 'festival_brocade' || garment.motif === 'hearth_woven') {
      socialScore += 3;
    } else if (garment.statusTier === 'ceremonial' || garment.statusTier === 'artisan') {
      socialScore += 2;
    } else if (garment.motif === 'frontier_plain' && garment.statusTier === 'workwear') {
      socialScore -= 1;
    }
  } else if (occasion === 'council') {
    if (garment.motif === 'civic_emblem' || garment.statusTier === 'ceremonial') {
      socialScore += 3;
    } else if (garment.statusTier === 'artisan' || garment.motif === 'guild_trim') {
      socialScore += 2;
    } else if (garment.statusTier === 'workwear') {
      socialScore -= 1;
    }
  } else if (occasion === 'work_shift') {
    if (garment.motif === 'guild_trim' || garment.motif === 'scout_camo' || garment.motif === 'frontier_plain') {
      socialScore += 1;
    } else if (garment.motif === 'festival_brocade') {
      socialScore -= 1;
    }
  } else {
    if (garment.statusTier === 'artisan' || garment.statusTier === 'ceremonial') {
      socialScore += 1;
    }
    if (garment.palette !== 'undyed') {
      socialScore += 1;
    }
  }
  socialScore = clamp(socialScore, -2, 3);

  // Strictly bounded totals
  const rawMood = Math.round(tasteScore * 0.9 + statusScore * 0.75 + socialScore * 0.45);
  const boundedMoodDelta = clamp(rawMood, GARMENT_STYLE_MOOD_MIN, GARMENT_STYLE_MOOD_MAX);
  const boundedOpinionDelta = clamp(
    Math.round(socialScore + statusScore * 0.6),
    GARMENT_STYLE_OPINION_MIN,
    GARMENT_STYLE_OPINION_MAX
  );

  const summary = `${pawn.name} wearing ${garment.statusTier} ${garment.motif} (${garment.palette}) for ${occasion}: taste ${tasteScore >= 0 ? '+' : ''}${tasteScore}, status ${statusScore >= 0 ? '+' : ''}${statusScore}, social ${socialScore >= 0 ? '+' : ''}${socialScore} -> mood ${boundedMoodDelta >= 0 ? '+' : ''}${boundedMoodDelta}, opinion ${boundedOpinionDelta >= 0 ? '+' : ''}${boundedOpinionDelta}.`;

  return {
    garmentId: garment.garmentId,
    pawnId: pawn.id,
    occasion,
    motif: garment.motif,
    statusTier: garment.statusTier,
    palette: garment.palette,
    tasteAlignment: tasteScore,
    statusAlignment: statusScore,
    socialImpression: socialScore,
    boundedMoodDelta,
    boundedOpinionDelta,
    summary,
  };
}

/**
 * Apply the bounded garment style evaluation as a single non-stacking thought.
 */
export function applyGarmentStyleMood(
  state: GameState,
  pawn: Pawn,
  garmentId: string,
  occasion: SocialOccasion = 'everyday'
): { ok: boolean; evaluation?: GarmentStyleEvaluation; reason: string } {
  const record = getStyledGarment(state, garmentId);
  if (!record) {
    return { ok: false, reason: `No styled garment registered for id ${garmentId}.` };
  }
  const evaluation = evaluateGarmentStyleFit(state, pawn, record, occasion);
  const label =
    evaluation.boundedMoodDelta >= 3
      ? `Proud of ${record.label}`
      : evaluation.boundedMoodDelta >= 1
        ? `Comfortable in ${record.label}`
        : evaluation.boundedMoodDelta === 0
          ? `Neutral outfit (${record.label})`
          : `Uncomfortable style (${record.label})`;
  upsertThought(
    pawn,
    'garment_style_fit',
    label,
    evaluation.boundedMoodDelta,
    SECONDS_PER_DAY * 0.85,
    state.gameTime
  );
  return { ok: true, evaluation, reason: evaluation.summary };
}

// ============================================================================
// 5B. RF-291: Festive & Medical Menu Diversity
// ============================================================================

export type SpecialtyDishCategory = 'festive' | 'medical';

export type SpecialtyDishId =
  | 'harvest_banquet_platter'
  | 'spiced_berry_tart'
  | 'hearth_honey_roast'
  | 'yarrow_restorative_broth'
  | 'bone_marrow_congee'
  | 'soothing_ember_tisane';

export type MealOccasion =
  | 'everyday'
  | 'festival'
  | 'wedding'
  | 'homecoming'
  | 'convalescence';

export interface SpecialtyDishDef {
  id: SpecialtyDishId;
  name: string;
  category: SpecialtyDishCategory;
  rawCost: number;
  ingredients: Partial<Record<Ingredient, number>>;
  medicineCost: number;
  baseMood: number;
  occasionBonusMood: number;
  comfortBonus: number;
  socialBonus: number;
  /** Additional wound healing speed fraction (e.g. 0.25 => 1.25x heal rate). */
  healBonus: number;
  /** Additional illness immunity speed fraction (e.g. 0.20 => 1.20x immunity rate). */
  immunityBonus: number;
  recoveryHours: number;
  description: string;
}

export const SPECIALTY_MENU_MOOD_CAP = 6;
export const SPECIALTY_HEAL_MULT_CAP = 1.35;
export const SPECIALTY_IMMUNITY_MULT_CAP = 1.3;
export const SPECIALTY_RECOVERY_HOURS_CAP = 18;

export const SPECIALTY_MENU_CATALOG: Readonly<Record<SpecialtyDishId, SpecialtyDishDef>> = {
  harvest_banquet_platter: {
    id: 'harvest_banquet_platter',
    name: 'Harvest Banquet Platter',
    category: 'festive',
    rawCost: 4,
    ingredients: { wheat: 1, meat: 1, squash: 1, tomato: 1 },
    medicineCost: 0,
    baseMood: 4,
    occasionBonusMood: 2,
    comfortBonus: 6,
    socialBonus: 4,
    healBonus: 0.05,
    immunityBonus: 0.04,
    recoveryHours: 6,
    description: 'Celebratory multi-course platter crafted for colony feasts, weddings, and harvests.',
  },
  spiced_berry_tart: {
    id: 'spiced_berry_tart',
    name: 'Spiced Berry Tart',
    category: 'festive',
    rawCost: 3,
    ingredients: { wheat: 1, berries: 2 },
    medicineCost: 0,
    baseMood: 3,
    occasionBonusMood: 2,
    comfortBonus: 5,
    socialBonus: 3,
    healBonus: 0.04,
    immunityBonus: 0.04,
    recoveryHours: 5,
    description: 'Sweet hearth-baked tart lifting colony spirits at gatherings and homecomings.',
  },
  hearth_honey_roast: {
    id: 'hearth_honey_roast',
    name: 'Hearth Honeyroot Roast',
    category: 'festive',
    rawCost: 3,
    ingredients: { meat: 2, sweetpotato: 1 },
    medicineCost: 0,
    baseMood: 4,
    occasionBonusMood: 2,
    comfortBonus: 6,
    socialBonus: 3,
    healBonus: 0.08,
    immunityBonus: 0.05,
    recoveryHours: 6,
    description: 'Glazed frontier roast prized during winter festivals and reunion suppers.',
  },
  yarrow_restorative_broth: {
    id: 'yarrow_restorative_broth',
    name: 'Yarrow Restorative Broth',
    category: 'medical',
    rawCost: 2,
    ingredients: { barley: 1, berries: 1 },
    medicineCost: 1,
    baseMood: 2,
    occasionBonusMood: 2,
    comfortBonus: 8,
    socialBonus: 0,
    healBonus: 0.28,
    immunityBonus: 0.22,
    recoveryHours: 12,
    description: 'Herbal convalescent broth accelerating tissue healing and illness immunity.',
  },
  bone_marrow_congee: {
    id: 'bone_marrow_congee',
    name: 'Bone-Marrow Congee',
    category: 'medical',
    rawCost: 3,
    ingredients: { rice: 2, meat: 1 },
    medicineCost: 0,
    baseMood: 2,
    occasionBonusMood: 2,
    comfortBonus: 7,
    socialBonus: 0,
    healBonus: 0.22,
    immunityBonus: 0.14,
    recoveryHours: 10,
    description: 'Gentle iron-rich congee rebuilding strength after blood loss or wounds.',
  },
  soothing_ember_tisane: {
    id: 'soothing_ember_tisane',
    name: 'Soothing Ember Tisane & Porridge',
    category: 'medical',
    rawCost: 2,
    ingredients: { rice: 1, berries: 1 },
    medicineCost: 1,
    baseMood: 3,
    occasionBonusMood: 2,
    comfortBonus: 9,
    socialBonus: 1,
    healBonus: 0.18,
    immunityBonus: 0.26,
    recoveryHours: 12,
    description: 'Warm medicinal porridge easing fever, shock, and grief during recovery.',
  },
};

export const SPECIALTY_DISH_IDS: readonly SpecialtyDishId[] = Object.keys(
  SPECIALTY_MENU_CATALOG
) as SpecialtyDishId[];

export interface PreparedSpecialtyMeal {
  id: string;
  dishId: SpecialtyDishId;
  cookId: string;
  cookName: string;
  cookedDay: number;
}

export interface ActiveDietaryRecovery {
  pawnId: string;
  dishId: SpecialtyDishId;
  healRateMult: number; // strictly <= 1.35
  immunityRateMult: number; // strictly <= 1.30
  remainingHours: number; // strictly <= 18
  appliedDay: number;
}

export interface SpecialtyDishFeasibility {
  dishId: SpecialtyDishId;
  feasible: boolean;
  missingIngredients: string[];
  rawCost: number;
  medicineCost: number;
}

export interface PrepareSpecialtyResult {
  ok: boolean;
  ticket?: PreparedSpecialtyMeal;
  reason: string;
}

export interface ServeSpecialtyResult {
  ok: boolean;
  dishId: SpecialtyDishId;
  category: SpecialtyDishCategory;
  occasion: MealOccasion;
  boundedMoodDelta: number;
  comfortGained: number;
  socialOpinionBonus: number;
  healRateMult: number;
  immunityRateMult: number;
  recoveryHours: number;
  repeatedPenaltyApplied: boolean;
  reason: string;
}

function isValidSpecialtyDish(v: unknown): v is SpecialtyDishId {
  return typeof v === 'string' && Object.hasOwn(SPECIALTY_MENU_CATALOG, v);
}

export function checkSpecialtyDishFeasibility(
  state: GameState,
  dishId: SpecialtyDishId
): SpecialtyDishFeasibility {
  const def = SPECIALTY_MENU_CATALOG[dishId];
  const goods = pantry(state);
  const raw = stockInt(state.resources.raw_food);
  const med = stockInt(state.resources.medicine);
  const missing: string[] = [];

  if (raw < def.rawCost) {
    missing.push(`raw_food (${raw}/${def.rawCost})`);
  }
  if (med < def.medicineCost) {
    missing.push(`medicine (${med}/${def.medicineCost})`);
  }
  for (const [ing, need] of Object.entries(def.ingredients) as Array<[Ingredient, number]>) {
    const have = goods[ing] ?? 0;
    if (have < need) {
      missing.push(`${ing} (${have}/${need})`);
    }
  }

  return {
    dishId,
    feasible: missing.length === 0,
    missingIngredients: missing,
    rawCost: def.rawCost,
    medicineCost: def.medicineCost,
  };
}

/**
 * Prepare a festive or medical specialty dish with strict atomic ingredient,
 * raw_food, and medicine conservation. Anonymous raw_food cannot satisfy named
 * specialty ingredients.
 */
export function prepareSpecialtyDish(
  state: GameState,
  cook: Pawn,
  dishId: SpecialtyDishId,
  options: { orderId?: string } = {}
): PrepareSpecialtyResult {
  if (!isValidSpecialtyDish(dishId)) {
    return { ok: false, reason: `Unknown specialty dish: ${String(dishId)}.` };
  }
  if (!isCapableAtCamp(cook) || !state.pawns.includes(cook)) {
    return { ok: false, reason: 'Cook must be a living, conscious colonist at camp.' };
  }
  const ledger = getSupplyLogistics15Ledger(state);
  if (options.orderId && ledger.completedDishOrderIds.includes(options.orderId)) {
    return { ok: false, reason: `Dish order ${options.orderId} already completed.` };
  }

  const check = checkSpecialtyDishFeasibility(state, dishId);
  if (!check.feasible) {
    return {
      ok: false,
      reason: `Cannot prepare ${SPECIALTY_MENU_CATALOG[dishId].name}: missing ${check.missingIngredients.join(', ')}.`,
    };
  }

  const def = SPECIALTY_MENU_CATALOG[dishId];
  settleKitchen(state);

  // Atomic debit
  state.resources.raw_food = stockInt(state.resources.raw_food) - def.rawCost;
  if (def.medicineCost > 0) {
    state.resources.medicine = stockInt(state.resources.medicine) - def.medicineCost;
  }
  if (state.kitchen?.version === 1) {
    for (const [ing, need] of Object.entries(def.ingredients) as Array<[Ingredient, number]>) {
      state.kitchen.goods[ing] = Math.max(0, stockInt(state.kitchen.goods[ing]) - need);
    }
    state.kitchen.raw = stockInt(state.resources.raw_food);
  }
  state.resources.meal = stockInt(state.resources.meal) + 1;
  if (state.kitchen?.version === 1) {
    state.kitchen.meals = stockInt(state.resources.meal);
  }

  ledger.serial++;
  const ticket: PreparedSpecialtyMeal = {
    id: options.orderId ?? `dish-${String(ledger.serial).padStart(3, '0')}`,
    dishId,
    cookId: cook.id,
    cookName: cook.name,
    cookedDay: state.day,
  };
  ledger.preparedSpecialtyMeals.push(ticket);
  if (ledger.preparedSpecialtyMeals.length > 48) {
    ledger.preparedSpecialtyMeals = ledger.preparedSpecialtyMeals.slice(-48);
  }
  if (options.orderId) {
    ledger.completedDishOrderIds.push(options.orderId);
    if (ledger.completedDishOrderIds.length > 64) {
      ledger.completedDishOrderIds = ledger.completedDishOrderIds.slice(-64);
    }
  }

  return {
    ok: true,
    ticket,
    reason: `${cook.name} prepared ${def.name} (${def.category}).`,
  };
}

function isPawnConvalescing(state: GameState, pawn: Pawn): boolean {
  const need = comfortNeed(state, pawn);
  if (need === 'injury' || need === 'grief') return true;
  if (pawn.illness && pawn.illness.severity > 0) return true;
  if (pawn.bleeding > 0 || pawn.hp < pawn.maxHp * 0.85) return true;
  return false;
}

/**
 * Serve a prepared festive or medical specialty dish to a colonist with
 * strictly bounded mood (0..+6) and recovery effects (heal <= 1.35x, immunity <= 1.30x).
 */
export function serveSpecialtyDish(
  state: GameState,
  diner: Pawn,
  dishId: SpecialtyDishId,
  options: { occasion?: MealOccasion; debitMealStock?: boolean } = {}
): ServeSpecialtyResult {
  const def = SPECIALTY_MENU_CATALOG[dishId];
  const occasion: MealOccasion = options.occasion ?? 'everyday';

  if (!diner || diner.dead || diner.faction !== 'colony') {
    return {
      ok: false,
      dishId,
      category: def.category,
      occasion,
      boundedMoodDelta: 0,
      comfortGained: 0,
      socialOpinionBonus: 0,
      healRateMult: 1,
      immunityRateMult: 1,
      recoveryHours: 0,
      repeatedPenaltyApplied: false,
      reason: 'Diner must be a living colonist.',
    };
  }

  const ledger = getSupplyLogistics15Ledger(state);
  const ticketIdx = ledger.preparedSpecialtyMeals.findIndex((m) => m.dishId === dishId);
  if (ticketIdx < 0) {
    return {
      ok: false,
      dishId,
      category: def.category,
      occasion,
      boundedMoodDelta: 0,
      comfortGained: 0,
      socialOpinionBonus: 0,
      healRateMult: 1,
      immunityRateMult: 1,
      recoveryHours: 0,
      repeatedPenaltyApplied: false,
      reason: `No prepared ${def.name} available to serve.`,
    };
  }

  const shouldDebitMeal = options.debitMealStock !== false;
  if (shouldDebitMeal && stockInt(state.resources.meal) < 1) {
    return {
      ok: false,
      dishId,
      category: def.category,
      occasion,
      boundedMoodDelta: 0,
      comfortGained: 0,
      socialOpinionBonus: 0,
      healRateMult: 1,
      immunityRateMult: 1,
      recoveryHours: 0,
      repeatedPenaltyApplied: false,
      reason: 'Colony meal stockpile is empty.',
    };
  }

  // Consume ticket & meal atomically
  ledger.preparedSpecialtyMeals.splice(ticketIdx, 1);
  if (shouldDebitMeal) {
    state.resources.meal = Math.max(0, stockInt(state.resources.meal) - 1);
    settleKitchen(state, 0, 1);
  }

  const convalescing = isPawnConvalescing(state, diner) || occasion === 'convalescence';
  const festiveOccasion =
    occasion === 'festival' || occasion === 'wedding' || occasion === 'homecoming';

  // Track recent servings per pawn for bounded diminishing returns on repetition
  const recent = (ledger.recentSpecialtyServings[diner.id] ?? []).filter(
    (r) => state.day - r.day <= 2
  );
  const sameRecentCount = recent.filter((r) => r.dishId === dishId).length;
  const repeatedPenaltyApplied = sameRecentCount >= 1;
  const repeatPenalty = Math.min(2, sameRecentCount);

  let rawMood = def.baseMood;
  if (def.category === 'festive' && festiveOccasion) {
    rawMood += def.occasionBonusMood;
  } else if (def.category === 'medical' && convalescing) {
    rawMood += def.occasionBonusMood;
  }
  rawMood -= repeatPenalty;
  const boundedMoodDelta = clamp(rawMood, 0, SPECIALTY_MENU_MOOD_CAP);

  const comfortGained = clamp(
    def.category === 'medical' && !convalescing
      ? Math.ceil(def.comfortBonus * 0.5)
      : def.comfortBonus,
    0,
    10
  );
  diner.comfort = clamp((diner.comfort ?? 70) + comfortGained, 0, 100);
  diner.food = clamp(diner.food + 35, 0, 100);

  const socialOpinionBonus =
    def.category === 'festive' && festiveOccasion
      ? clamp(def.socialBonus, 0, 5)
      : def.category === 'festive'
        ? clamp(Math.floor(def.socialBonus * 0.5), 0, 3)
        : clamp(def.socialBonus, 0, 2);

  // Bounded recovery multipliers (medical dishes shine for convalescing diners)
  const recoveryScale = def.category === 'medical' ? (convalescing ? 1.0 : 0.4) : 0.5;
  const healRateMult = round2(
    clamp(1 + def.healBonus * recoveryScale, 1, SPECIALTY_HEAL_MULT_CAP)
  );
  const immunityRateMult = round2(
    clamp(1 + def.immunityBonus * recoveryScale, 1, SPECIALTY_IMMUNITY_MULT_CAP)
  );
  const recoveryHours = clamp(
    Math.round(def.recoveryHours * recoveryScale),
    0,
    SPECIALTY_RECOVERY_HOURS_CAP
  );

  // Gentle direct convalescent support (strictly bounded)
  if (def.category === 'medical' && convalescing && diner.illness) {
    diner.illness.immunity = clamp(
      diner.illness.immunity + round2(def.immunityBonus * 0.25),
      0,
      1
    );
  }

  if (recoveryHours > 0) {
    const existing = ledger.activeRecoveryEffects[diner.id];
    ledger.activeRecoveryEffects[diner.id] = {
      pawnId: diner.id,
      dishId,
      healRateMult: Math.min(
        SPECIALTY_HEAL_MULT_CAP,
        Math.max(existing?.healRateMult ?? 1, healRateMult)
      ),
      immunityRateMult: Math.min(
        SPECIALTY_IMMUNITY_MULT_CAP,
        Math.max(existing?.immunityRateMult ?? 1, immunityRateMult)
      ),
      remainingHours: Math.min(
        SPECIALTY_RECOVERY_HOURS_CAP,
        Math.max(existing?.remainingHours ?? 0, recoveryHours)
      ),
      appliedDay: state.day,
    };
  }

  recent.push({ dishId, day: state.day });
  ledger.recentSpecialtyServings[diner.id] = recent.slice(-8);

  // Single non-stacking thought so serving multiple dishes cannot stack unbounded mood
  upsertThought(
    diner,
    'specialty_menu_meal',
    def.category === 'festive'
      ? `Enjoyed ${def.name}`
      : `Restored by ${def.name}`,
    boundedMoodDelta,
    SECONDS_PER_DAY * 0.8,
    state.gameTime
  );

  return {
    ok: true,
    dishId,
    category: def.category,
    occasion,
    boundedMoodDelta,
    comfortGained,
    socialOpinionBonus,
    healRateMult,
    immunityRateMult,
    recoveryHours,
    repeatedPenaltyApplied,
    reason: `Served ${def.name} to ${diner.name} (${occasion}): mood +${boundedMoodDelta}, heal ${healRateMult}x, immunity ${immunityRateMult}x for ${recoveryHours}h.`,
  };
}

export function getActiveDietaryRecoveryEffect(
  state: GameState,
  pawnId: string
): ActiveDietaryRecovery | null {
  const rec = getSupplyLogistics15Ledger(state).activeRecoveryEffects[pawnId];
  if (!rec || rec.remainingHours <= 0) return null;
  return rec;
}

export function advanceSpecialtyRecoveryEffects(state: GameState, elapsedHours: number): void {
  if (!Number.isFinite(elapsedHours) || elapsedHours <= 0) return;
  const ledger = getSupplyLogistics15Ledger(state);
  for (const [id, rec] of Object.entries(ledger.activeRecoveryEffects)) {
    rec.remainingHours = round2(Math.max(0, rec.remainingHours - elapsedHours));
    if (rec.remainingHours <= 0) {
      delete ledger.activeRecoveryEffects[id];
    }
  }
}

export function recommendSpecialtyMenu(
  state: GameState,
  options: { occasion?: MealOccasion } = {}
): {
  dishId: SpecialtyDishId | null;
  category: SpecialtyDishCategory | null;
  convalescingCount: number;
  reason: string;
} {
  const crew = activeColonistsAtCamp(state);
  const convalescingCount = crew.filter((p) => isPawnConvalescing(state, p)).length;
  const occasion = options.occasion ?? 'everyday';
  const wantMedical =
    occasion === 'convalescence' || (convalescingCount > 0 && occasion === 'everyday');

  const preferredOrder: SpecialtyDishId[] = wantMedical
    ? [
        'yarrow_restorative_broth',
        'soothing_ember_tisane',
        'bone_marrow_congee',
        'hearth_honey_roast',
        'harvest_banquet_platter',
        'spiced_berry_tart',
      ]
    : [
        'harvest_banquet_platter',
        'hearth_honey_roast',
        'spiced_berry_tart',
        'bone_marrow_congee',
        'yarrow_restorative_broth',
        'soothing_ember_tisane',
      ];

  for (const id of preferredOrder) {
    if (checkSpecialtyDishFeasibility(state, id).feasible) {
      const def = SPECIALTY_MENU_CATALOG[id];
      return {
        dishId: id,
        category: def.category,
        convalescingCount,
        reason: `Recommended ${def.name} (${def.category}) for ${wantMedical ? `${convalescingCount} convalescing colonist(s)` : `${occasion} gathering`}.`,
      };
    }
  }

  return {
    dishId: null,
    category: null,
    convalescingCount,
    reason: 'No specialty festive or medical dish is currently feasible with available pantry/medicine stock.',
  };
}

// ============================================================================
// Persistent Ledger & Save/Reload Serialization
// ============================================================================

export interface SupplyLogistics15Ledger {
  version: 1;
  serial: number;
  lastFoodForecast?: {
    day: number;
    hour: number;
    verdict: TradeVsHarvestVerdict;
    severity: FoodShortageSeverity;
    fastestSafeKind: FoodPathKind | null;
    fastestSafeHours: number | null;
    shouldBuyFromTrader: boolean;
  };
  tradeHistory: EmergencyTradeRecord[];
  completedTradeIds: string[];
  haulTrips: RecordedHaulTrip[];
  warehouseProposals: WarehouseProposal[];
  maintenanceLog: MaintenanceLedgerRecord[];
  manuals: ExpertManual[];
  styledGarments: Record<string, StyledGarmentRecord>;
  colonistTastes: Record<string, ColonistStyleTaste>;
  preparedSpecialtyMeals: PreparedSpecialtyMeal[];
  completedDishOrderIds: string[];
  activeRecoveryEffects: Record<string, ActiveDietaryRecovery>;
  recentSpecialtyServings: Record<string, Array<{ dishId: SpecialtyDishId; day: number }>>;
}

const stateLedgers = new WeakMap<GameState, SupplyLogistics15Ledger>();

export function createSupplyLogistics15Ledger(): SupplyLogistics15Ledger {
  return {
    version: 1,
    serial: 0,
    tradeHistory: [],
    completedTradeIds: [],
    haulTrips: [],
    warehouseProposals: [],
    maintenanceLog: [],
    manuals: [],
    styledGarments: {},
    colonistTastes: {},
    preparedSpecialtyMeals: [],
    completedDishOrderIds: [],
    activeRecoveryEffects: {},
    recentSpecialtyServings: {},
  };
}

export interface CompactExpertManualsSnapshot {
  v: 1;
  s: number;
  m: ExpertManual[];
}

declare module '../types' {
  interface GameState {
    expertManuals?: CompactExpertManualsSnapshot;
  }
}

function syncExpertManualsToState(state: GameState, ledger: SupplyLogistics15Ledger): void {
  if (ledger.manuals.length === 0) {
    if (state.expertManuals) delete state.expertManuals;
    return;
  }
  state.expertManuals = {
    v: 1,
    s: ledger.serial,
    m: ledger.manuals.slice(-16).map((m) => ({
      ...m,
      studyLog: m.studyLog.slice(-8),
      lastStudiedByDay: { ...m.lastStudiedByDay },
    })),
  };
}

export function getSupplyLogistics15Ledger(state: GameState): SupplyLogistics15Ledger {
  let ledger = stateLedgers.get(state);
  if (!ledger) {
    ledger = createSupplyLogistics15Ledger();
    if (state.expertManuals?.v === 1 && Array.isArray(state.expertManuals.m)) {
      const hydrated = deserializeSupplyLogistics15({
        version: 1,
        serial: state.expertManuals.s,
        manuals: state.expertManuals.m,
      });
      ledger.serial = Math.max(ledger.serial, hydrated.serial);
      ledger.manuals = hydrated.manuals;
    }
    stateLedgers.set(state, ledger);
  }
  return ledger;
}

export function serializeSupplyLogistics15(state: GameState): string {
  const ledger = getSupplyLogistics15Ledger(state);
  syncExpertManualAuthorStatus(state);
  return JSON.stringify({
    version: 1,
    serial: ledger.serial,
    ...(ledger.lastFoodForecast ? { lastFoodForecast: ledger.lastFoodForecast } : {}),
    tradeHistory: ledger.tradeHistory.slice(-32),
    completedTradeIds: ledger.completedTradeIds.slice(-64),
    haulTrips: ledger.haulTrips.slice(-64),
    warehouseProposals: ledger.warehouseProposals.slice(-16),
    maintenanceLog: ledger.maintenanceLog.slice(-48),
    manuals: ledger.manuals,
    styledGarments: ledger.styledGarments,
    colonistTastes: ledger.colonistTastes,
    preparedSpecialtyMeals: ledger.preparedSpecialtyMeals.slice(-48),
    completedDishOrderIds: ledger.completedDishOrderIds.slice(-64),
    activeRecoveryEffects: ledger.activeRecoveryEffects,
    recentSpecialtyServings: ledger.recentSpecialtyServings,
  });
}

const VALID_VERDICTS: ReadonlySet<string> = new Set([
  'cook_existing',
  'buy_now',
  'wait_for_harvest',
  'forage_now',
  'hunt_now',
  'emergency_ration',
]);

const VALID_SEVERITIES: ReadonlySet<string> = new Set([
  'none',
  'watch',
  'urgent',
  'critical',
]);

const VALID_FOOD_PATHS: ReadonlySet<string> = new Set([
  'cook_raw',
  'live_trade',
  'wild_forage',
  'ripening_crop',
  'safe_hunt',
]);

const VALID_HAUL_CATS: ReadonlySet<string> = new Set(['farm', 'mine', 'workshop']);
const VALID_MAINT_CATS: ReadonlySet<string> = new Set([
  'farms',
  'livestock_pens',
  'warehouses',
  'workshop_tools',
  'gear_wear',
]);
const VALID_UPKEEP_RES: ReadonlySet<string> = new Set([
  'wood',
  'steel',
  'stone',
  'cloth',
  'fiber',
  'raw_food',
  'silver',
]);

export function deserializeSupplyLogistics15(raw: unknown): SupplyLogistics15Ledger {
  const empty = createSupplyLogistics15Ledger();
  if (typeof raw === 'string') {
    try {
      return deserializeSupplyLogistics15(JSON.parse(raw));
    } catch {
      return empty;
    }
  }
  if (!raw || typeof raw !== 'object') return empty;
  const obj = raw as Partial<SupplyLogistics15Ledger>;
  if (obj.version !== 1) return empty;

  const out = createSupplyLogistics15Ledger();
  out.serial =
    typeof obj.serial === 'number' && Number.isSafeInteger(obj.serial) && obj.serial >= 0
      ? obj.serial
      : 0;

  if (obj.lastFoodForecast && typeof obj.lastFoodForecast === 'object') {
    const lf = obj.lastFoodForecast;
    if (VALID_VERDICTS.has(lf.verdict) && VALID_SEVERITIES.has(lf.severity)) {
      out.lastFoodForecast = {
        day: Math.max(1, Math.floor(Number(lf.day ?? 1))),
        hour: clamp(Math.floor(Number(lf.hour ?? 0)), 0, 23),
        verdict: lf.verdict,
        severity: lf.severity,
        fastestSafeKind:
          lf.fastestSafeKind && VALID_FOOD_PATHS.has(lf.fastestSafeKind)
            ? lf.fastestSafeKind
            : null,
        fastestSafeHours:
          typeof lf.fastestSafeHours === 'number' && Number.isFinite(lf.fastestSafeHours)
            ? Math.max(0, lf.fastestSafeHours)
            : null,
        shouldBuyFromTrader: Boolean(lf.shouldBuyFromTrader),
      };
    }
  }

  if (Array.isArray(obj.tradeHistory)) {
    out.tradeHistory = obj.tradeHistory
      .filter((t): t is EmergencyTradeRecord => Boolean(t && typeof t.id === 'string'))
      .slice(-32)
      .map((t) => ({
        id: t.id,
        day: Math.max(1, Math.floor(Number(t.day ?? 1))),
        hour: clamp(Math.floor(Number(t.hour ?? 0)), 0, 23),
        mealsBought: stockInt(Number(t.mealsBought ?? 0)),
        silverSpent: stockInt(Number(t.silverSpent ?? 0)),
        traderName: String(t.traderName ?? 'Caravan Trader'),
        reason: String(t.reason ?? ''),
      }));
  }

  if (Array.isArray(obj.completedTradeIds)) {
    out.completedTradeIds = obj.completedTradeIds
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .slice(-64);
  }

  if (Array.isArray(obj.haulTrips)) {
    out.haulTrips = obj.haulTrips
      .filter(
        (t): t is RecordedHaulTrip =>
          Boolean(t && VALID_HAUL_CATS.has(t.category) && Number.isFinite(t.fromX) && Number.isFinite(t.fromY))
      )
      .slice(-64)
      .map((t) => ({
        day: Math.max(1, Math.floor(Number(t.day ?? 1))),
        category: t.category,
        fromX: Math.floor(t.fromX),
        fromY: Math.floor(t.fromY),
        toX: Math.floor(Number(t.toX ?? 0)),
        toY: Math.floor(Number(t.toY ?? 0)),
        oneWayDistance: Math.max(0, round2(Number(t.oneWayDistance ?? 0))),
      }));
  }

  if (Array.isArray(obj.warehouseProposals)) {
    out.warehouseProposals = obj.warehouseProposals
      .filter((p): p is WarehouseProposal => Boolean(p && typeof p.id === 'string' && Number.isFinite(p.x) && Number.isFinite(p.y)))
      .slice(-16)
      .map((p) => ({
        id: p.id,
        x: Math.floor(p.x),
        y: Math.floor(p.y),
        footprintWidth: Math.max(1, Math.floor(Number(p.footprintWidth ?? 3))),
        footprintHeight: Math.max(1, Math.floor(Number(p.footprintHeight ?? 3))),
        beforeAvgOneWay: Math.max(0, round2(Number(p.beforeAvgOneWay ?? 0))),
        afterAvgOneWay: Math.max(0, round2(Number(p.afterAvgOneWay ?? 0))),
        beforeAvgRoundTrip: Math.max(0, round2(Number(p.beforeAvgRoundTrip ?? 0))),
        afterAvgRoundTrip: Math.max(0, round2(Number(p.afterAvgRoundTrip ?? 0))),
        roundTripSavingsTiles: Math.max(0, round2(Number(p.roundTripSavingsTiles ?? 0))),
        roundTripSavingsPct: clamp(round2(Number(p.roundTripSavingsPct ?? 0)), 0, 100),
        dailyTilesSaved: Math.max(0, round2(Number(p.dailyTilesSaved ?? 0))),
        hoursSavedPerDay: Math.max(0, round2(Number(p.hoursSavedPerDay ?? 0))),
        servedSourcesCount: stockInt(Number(p.servedSourcesCount ?? 0)),
        estimatedBuildCost: {
          wood: stockInt(Number(p.estimatedBuildCost?.wood ?? 36)),
          stone: stockInt(Number(p.estimatedBuildCost?.stone ?? 12)),
        },
        status:
          p.status === 'built' || p.status === 'dismissed' ? p.status : 'proposed',
        proposedDay: Math.max(1, Math.floor(Number(p.proposedDay ?? 1))),
        reason: String(p.reason ?? ''),
      }));
  }

  if (Array.isArray(obj.maintenanceLog)) {
    out.maintenanceLog = obj.maintenanceLog
      .filter((m): m is MaintenanceLedgerRecord => Boolean(m && typeof m.id === 'string' && VALID_MAINT_CATS.has(m.category)))
      .slice(-48)
      .map((m) => {
        const spent: Partial<Record<UpkeepResource, number>> = {};
        if (m.resourcesSpent && typeof m.resourcesSpent === 'object') {
          for (const [k, v] of Object.entries(m.resourcesSpent)) {
            if (VALID_UPKEEP_RES.has(k) && typeof v === 'number' && Number.isFinite(v) && v > 0) {
              spent[k as UpkeepResource] = round2(v);
            }
          }
        }
        return {
          id: m.id,
          day: Math.max(1, Math.floor(Number(m.day ?? 1))),
          category: m.category,
          resourcesSpent: spent,
          silverEquivalent: Math.max(0, round2(Number(m.silverEquivalent ?? 0))),
          note: String(m.note ?? ''),
        };
      });
  }

  if (Array.isArray(obj.manuals)) {
    const validTechIds = new Set(TECH_TREE.map((t) => t.id));
    out.manuals = obj.manuals
      .filter((m): m is ExpertManual => Boolean(m && typeof m.id === 'string' && VALID_SKILLS.includes(m.skill)))
      .map((m) => {
        const maxDur = Math.max(1, Math.floor(Number(m.maxDurability ?? 100)));
        const cleanLastDay: Record<string, number> = {};
        if (m.lastStudiedByDay && typeof m.lastStudiedByDay === 'object') {
          for (const [pid, d] of Object.entries(m.lastStudiedByDay)) {
            if (pid && typeof d === 'number' && Number.isFinite(d) && d >= 1) {
              cleanLastDay[pid] = Math.floor(d);
            }
          }
        }
        return {
          id: m.id,
          title: String(m.title ?? 'Technical Manual'),
          skill: m.skill,
          ...(m.techId && validTechIds.has(m.techId) ? { techId: m.techId } : {}),
          authorId: String(m.authorId ?? ''),
          authorName: String(m.authorName ?? 'Former Specialist'),
          authorSkillLevel: clamp(Math.floor(Number(m.authorSkillLevel ?? EXPERT_MANUAL_MIN_SKILL)), EXPERT_MANUAL_MIN_SKILL, 20),
          authorStatus:
            m.authorStatus === 'deceased' || m.authorStatus === 'retired'
              ? m.authorStatus
              : 'active',
          writtenDay: Math.max(1, Math.floor(Number(m.writtenDay ?? 1))),
          quality: m.quality === 'masterwork' ? 'masterwork' : 'standard',
          targetSkillCap: clamp(Math.floor(Number(m.targetSkillCap ?? 6)), 6, 18),
          durability: clamp(Math.floor(Number(m.durability ?? maxDur)), 0, maxDur),
          maxDurability: maxDur,
          studyCount: stockInt(Number(m.studyCount ?? 0)),
          preservedAfterAuthorLoss: Boolean(m.preservedAfterAuthorLoss),
          studyLog: Array.isArray(m.studyLog)
            ? m.studyLog
                .filter((s) => s && typeof s.pawnId === 'string')
                .slice(-32)
                .map((s) => ({
                  pawnId: s.pawnId,
                  pawnName: String(s.pawnName ?? 'Colonist'),
                  day: Math.max(1, Math.floor(Number(s.day ?? 1))),
                  levelBefore: clamp(Math.floor(Number(s.levelBefore ?? 0)), 0, 20),
                  levelAfter: clamp(Math.floor(Number(s.levelAfter ?? 0)), 0, 20),
                  techProgressAdded: Math.max(0, Number(s.techProgressAdded ?? 0)),
                }))
            : [],
          lastStudiedByDay: cleanLastDay,
        };
      });
  }

  if (obj.styledGarments && typeof obj.styledGarments === 'object') {
    for (const [gid, g] of Object.entries(obj.styledGarments)) {
      if (
        !gid ||
        !g ||
        !GARMENT_MOTIFS.includes(g.motif) ||
        !GARMENT_STATUS_TIERS.includes(g.statusTier)
      ) {
        continue;
      }
      out.styledGarments[gid] = {
        garmentId: gid,
        label: String(g.label ?? gid),
        motif: g.motif,
        statusTier: g.statusTier,
        palette: DYE_PIGMENTS.includes(g.palette) ? g.palette : 'undyed',
        ...(typeof g.makerId === 'string' && g.makerId ? { makerId: g.makerId } : {}),
        styledDay: Math.max(1, Math.floor(Number(g.styledDay ?? 1))),
      };
    }
  }

  if (obj.colonistTastes && typeof obj.colonistTastes === 'object') {
    for (const [pid, t] of Object.entries(obj.colonistTastes)) {
      if (!pid || !t || typeof t !== 'object') continue;
      const prefMotifs = Array.isArray(t.preferredMotifs)
        ? t.preferredMotifs.filter((m) => GARMENT_MOTIFS.includes(m))
        : [];
      const disMotifs = Array.isArray(t.dislikedMotifs)
        ? t.dislikedMotifs.filter((m) => GARMENT_MOTIFS.includes(m) && !prefMotifs.includes(m))
        : [];
      const prefPal = Array.isArray(t.preferredPalette)
        ? t.preferredPalette.filter((p) => DYE_PIGMENTS.includes(p))
        : [];
      out.colonistTastes[pid] = {
        pawnId: pid,
        preferredMotifs: prefMotifs,
        dislikedMotifs: disMotifs,
        preferredStatus: GARMENT_STATUS_TIERS.includes(t.preferredStatus)
          ? t.preferredStatus
          : 'tailored',
        preferredPalette: prefPal,
        practicalityBias: clamp(Number(t.practicalityBias ?? 0.5), 0, 1),
      };
    }
  }

  if (Array.isArray(obj.preparedSpecialtyMeals)) {
    out.preparedSpecialtyMeals = obj.preparedSpecialtyMeals
      .filter((m): m is PreparedSpecialtyMeal => Boolean(m && typeof m.id === 'string' && isValidSpecialtyDish(m.dishId)))
      .slice(-48)
      .map((m) => ({
        id: m.id,
        dishId: m.dishId,
        cookId: String(m.cookId ?? ''),
        cookName: String(m.cookName ?? 'Cook'),
        cookedDay: Math.max(1, Math.floor(Number(m.cookedDay ?? 1))),
      }));
  }

  if (Array.isArray(obj.completedDishOrderIds)) {
    out.completedDishOrderIds = obj.completedDishOrderIds
      .filter((id): id is string => typeof id === 'string' && id.length > 0)
      .slice(-64);
  }

  if (obj.activeRecoveryEffects && typeof obj.activeRecoveryEffects === 'object') {
    for (const [pid, r] of Object.entries(obj.activeRecoveryEffects)) {
      if (!pid || !r || !isValidSpecialtyDish(r.dishId)) continue;
      const hrs = clamp(round2(Number(r.remainingHours ?? 0)), 0, SPECIALTY_RECOVERY_HOURS_CAP);
      if (hrs <= 0) continue;
      out.activeRecoveryEffects[pid] = {
        pawnId: pid,
        dishId: r.dishId,
        healRateMult: clamp(round2(Number(r.healRateMult ?? 1)), 1, SPECIALTY_HEAL_MULT_CAP),
        immunityRateMult: clamp(round2(Number(r.immunityRateMult ?? 1)), 1, SPECIALTY_IMMUNITY_MULT_CAP),
        remainingHours: hrs,
        appliedDay: Math.max(1, Math.floor(Number(r.appliedDay ?? 1))),
      };
    }
  }

  if (obj.recentSpecialtyServings && typeof obj.recentSpecialtyServings === 'object') {
    for (const [pid, list] of Object.entries(obj.recentSpecialtyServings)) {
      if (!pid || !Array.isArray(list)) continue;
      out.recentSpecialtyServings[pid] = list
        .filter((e) => e && isValidSpecialtyDish(e.dishId) && Number.isFinite(e.day))
        .slice(-8)
        .map((e) => ({
          dishId: e.dishId,
          day: Math.max(1, Math.floor(e.day)),
        }));
    }
  }

  return out;
}

export function restoreSupplyLogistics15(
  state: GameState,
  raw: unknown
): SupplyLogistics15Ledger {
  const restored = deserializeSupplyLogistics15(raw);
  stateLedgers.set(state, restored);
  syncExpertManualAuthorStatus(state);
  syncExpertManualsToState(state, restored);
  return restored;
}

// ============================================================================
// Wave 17 Track 3: Pure Regional Market & Artisan Guild Opportunity Summary
// ============================================================================

export type MarketCommoditySignal = 'sell_surplus' | 'craft_inputs' | 'hold' | 'scarce';

export interface CommoditySurplusOpportunity {
  resource: RegionalMarketCommodity;
  label: string;
  stock: number;
  reserveThreshold: number;
  surplus: number;
  multiplier: number;
  deltaPct: number;
  effectiveSellUnitPrice: number;
  effectiveBuyUnitPrice: number;
  spreadPct: number;
  estimatedSurplusSilver: number;
  signal: MarketCommoditySignal;
  reason: string;
}

export interface ArtisanContractOpportunity {
  contractId: string;
  factionId: string;
  factionName: string;
  title: string;
  itemKey: ArtisanContractItemKey;
  itemLabel: string;
  required: number;
  inStock: number;
  shortfall: number;
  readyToFulfill: boolean;
  canCraftNow: boolean;
  silverPayout: number;
  trustGain: number;
  daysRemaining: number;
  recommendation: string;
}

export interface MarketOpportunitySummary {
  day: number;
  season: string;
  marketHeadline: string;
  marketEventName: string;
  daysUntilMarketShift: number;
  regionalModifiers: RegionalMarketModifiersView;
  commodities: CommoditySurplusOpportunity[];
  sellableSurpluses: CommoditySurplusOpportunity[];
  openContracts: ArtisanContractOpportunity[];
  readyContracts: ArtisanContractOpportunity[];
  craftableContracts: ArtisanContractOpportunity[];
  topAction: string;
  summaryLine: string;
}

const COMMODITY_DISPLAY_LABELS: Record<RegionalMarketCommodity, string> = {
  wood: 'Wood',
  stone: 'Stone',
  steel: 'Steel',
  raw_food: 'Raw Food',
  meal: 'Meals',
  medicine: 'Medicine',
};

const COMMODITY_QUOTE_BUNDLES: Record<RegionalMarketCommodity, number> = {
  wood: 40,
  stone: 30,
  steel: 35,
  raw_food: 10,
  meal: 5,
  medicine: 4,
};

function computeReserveThreshold(
  resource: RegionalMarketCommodity,
  mouths: number
): number {
  const m = Math.max(1, mouths);
  switch (resource) {
    case 'wood':
      return Math.max(30, m * 12);
    case 'stone':
      return Math.max(25, m * 8);
    case 'steel':
      return Math.max(20, m * 6);
    case 'raw_food':
      return Math.max(12, m * 4);
    case 'meal':
      return Math.max(10, m * 4);
    case 'medicine':
      return Math.max(4, m * 2);
  }
}

function canCraftArtisanShortfall(
  state: GameState,
  itemKey: ArtisanContractItemKey,
  shortfall: number
): boolean {
  if (shortfall <= 0) return false;
  const wood = stockInt(state.resources?.wood ?? 0);
  const steel = stockInt(state.resources?.steel ?? 0);
  const rawFood = stockInt(state.resources?.raw_food ?? 0);
  if (itemKey === 'tools') {
    // 1 Forge batch (4 steel + 2 wood) produces 10 tools
    const batches = Math.ceil(shortfall / 10);
    return steel >= batches * 4 && wood >= batches * 2;
  }
  if (itemKey === 'bow') {
    // 1 Recurve Bow costs 22 wood
    return wood >= shortfall * 22;
  }
  if (itemKey === 'meal') {
    // Standard meal recipe costs 3 raw food
    return rawFood >= shortfall * 3;
  }
  return false;
}

/**
 * Pure, zero-mutation market intelligence helper combining active regional
 * supply/demand modifiers, colony surplus stock, and open Artisan Guild contracts
 * so AI directors and UI dashboards can immediately identify profitable sales
 * or crafting targets (100% English).
 */
export function evaluateMarketOpportunitySummary(
  state: GameState
): MarketOpportunitySummary {
  const day = Math.max(1, Math.floor(state.day ?? 1));
  const regionalModifiers = getRegionalMarketModifiers(state);
  const mouths = Math.max(1, activeColonistsAtCamp(state).length);

  const commodities: CommoditySurplusOpportunity[] = REGIONAL_MARKET_COMMODITIES.map((resource) => {
    const label = COMMODITY_DISPLAY_LABELS[resource];
    const stock = stockInt(state.resources?.[resource] ?? 0);
    const reserveThreshold = computeReserveThreshold(resource, mouths);
    const surplus = Math.max(0, stock - reserveThreshold);
    const quote = getCommodityEffectiveQuotes(
      state,
      resource,
      COMMODITY_QUOTE_BUNDLES[resource],
      regionalModifiers.effectiveMultipliers
    );
    const multiplier = quote.multiplier;
    const deltaPct = Math.round((multiplier - 1) * 100);
    const estimatedSurplusSilver =
      surplus > 0 ? Math.floor(surplus * quote.sellUnitPrice) : 0;

    let signal: MarketCommoditySignal;
    let reason: string;
    if (stock < Math.ceil(reserveThreshold * 0.5)) {
      signal = 'scarce';
      reason = `${label} is below safe reserve (${stock}/${reserveThreshold}); conserve stock.`;
    } else if (surplus > 0 && multiplier >= 1.05) {
      signal = 'sell_surplus';
      reason = `Strong demand (${deltaPct >= 0 ? '+' : ''}${deltaPct}%) with ${surplus} surplus ${label} (~${estimatedSurplusSilver} Silver).`;
    } else if (surplus >= Math.max(10, Math.round(reserveThreshold * 0.6))) {
      signal = 'sell_surplus';
      reason = `Large ${label} surplus (${surplus} above reserve, ~${estimatedSurplusSilver} Silver at ${quote.sellUnitPrice} Ag/unit).`;
    } else if (surplus > 0) {
      signal = 'craft_inputs';
      reason = `Modest ${label} surplus (${surplus}); refine into crafted goods or hold for stronger prices.`;
    } else {
      signal = 'hold';
      reason = `${label} is near colony reserve (${stock}/${reserveThreshold}); hold stock.`;
    }

    return {
      resource,
      label,
      stock,
      reserveThreshold,
      surplus,
      multiplier,
      deltaPct,
      effectiveSellUnitPrice: quote.sellUnitPrice,
      effectiveBuyUnitPrice: quote.buyUnitPrice,
      spreadPct: quote.spreadPct,
      estimatedSurplusSilver,
      signal,
      reason,
    };
  });

  const sellableSurpluses = commodities
    .filter((c) => c.signal === 'sell_surplus' && c.surplus > 0)
    .sort(
      (a, b) =>
        b.multiplier - a.multiplier ||
        b.estimatedSurplusSilver - a.estimatedSurplusSilver ||
        a.resource.localeCompare(b.resource)
    );

  const openRaw = getOpenArtisanContracts(state);
  const openContracts: ArtisanContractOpportunity[] = openRaw
    .map((contract) => {
      const inStock = getArtisanContractInventoryCount(state, contract);
      const shortfall = Math.max(0, contract.quantityRequired - inStock);
      const readyToFulfill = shortfall === 0;
      const canCraftNow = !readyToFulfill && canCraftArtisanShortfall(state, contract.itemKey, shortfall);
      const daysRemaining = Math.max(0, contract.expiresDay - day);

      const recommendation = readyToFulfill
        ? `Deliver ${contract.quantityRequired} ${contract.itemLabel} to ${contract.factionName} for ${contract.silverPayout} Silver (+${contract.trustGain} Trust).`
        : canCraftNow
          ? `Craft ${shortfall} more ${contract.itemLabel} (${inStock}/${contract.quantityRequired}) to fulfill ${contract.factionName} contract for ${contract.silverPayout} Silver (+${contract.trustGain} Trust).`
          : `Gather ${shortfall} more ${contract.itemLabel} (${inStock}/${contract.quantityRequired}) for ${contract.factionName} contract (${contract.silverPayout} Silver, +${contract.trustGain} Trust).`;

      return {
        contractId: contract.id,
        factionId: contract.factionId,
        factionName: contract.factionName,
        title: contract.title,
        itemKey: contract.itemKey,
        itemLabel: contract.itemLabel,
        required: contract.quantityRequired,
        inStock,
        shortfall,
        readyToFulfill,
        canCraftNow,
        silverPayout: contract.silverPayout,
        trustGain: contract.trustGain,
        daysRemaining,
        recommendation,
      };
    })
    .sort(
      (a, b) =>
        Number(b.readyToFulfill) - Number(a.readyToFulfill) ||
        Number(b.canCraftNow) - Number(a.canCraftNow) ||
        b.silverPayout - a.silverPayout ||
        a.contractId.localeCompare(b.contractId)
    );

  const readyContracts = openContracts.filter((c) => c.readyToFulfill);
  const craftableContracts = openContracts.filter((c) => c.canCraftNow);

  let topAction: string;
  if (readyContracts.length > 0) {
    topAction = readyContracts[0].recommendation;
  } else if (sellableSurpluses.length > 0) {
    const best = sellableSurpluses[0];
    topAction = `Sell ${best.surplus} surplus ${best.label} during ${regionalModifiers.name} (~${best.estimatedSurplusSilver} Silver).`;
  } else if (craftableContracts.length > 0) {
    topAction = craftableContracts[0].recommendation;
  } else {
    topAction = 'Hold colony reserves and build surplus before trading.';
  }

  const summaryLine =
    `${regionalModifiers.headline} | ` +
    `${sellableSurpluses.length} sellable surplus(es), ` +
    `${readyContracts.length}/${openContracts.length} Artisan contract(s) ready.`;

  return {
    day,
    season: regionalModifiers.season,
    marketHeadline: regionalModifiers.headline,
    marketEventName: regionalModifiers.name,
    daysUntilMarketShift: regionalModifiers.daysRemaining,
    regionalModifiers,
    commodities,
    sellableSurpluses,
    openContracts,
    readyContracts,
    craftableContracts,
    topAction,
    summaryLine,
  };
}

