import { getColonyIndex } from '../colonyIndex';
import { DAYS_PER_SEASON, SECONDS_PER_DAY } from '../constants';
import {
  cropKeys,
  cropOf,
  cropPlan,
  crops,
  cropYield,
  fieldSoil,
  irrigationBoost,
  soilFactor,
  type Crop,
} from '../fieldCrops';
import { getAmbientTemperature } from '../engine';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { clothStock, layers, warmth, sunProtection } from '../character/wardrobe';
import { mealHeld } from '../story/campLife';
import type { GameState, Pawn, SeasonType, Tile } from '../types';
import { getBestColonyStorageModifier } from './roomDynamics';

// ============================================================================
// Weather / Soil / Labor-Aware Crop Selection & Rotation (RF-240)
// ============================================================================

export type ColonyCropGoal = 'food' | 'medicine' | 'fiber' | 'balanced';

export interface CropCandidateScore {
  crop: Crop;
  product: 'food' | 'medicine' | 'fiber';
  score: number;
  soilCompatible: boolean;
  compatibleTileRatio: number;
  expectedYieldPerDay: number;
  daysToMature: number;
  harvestBeforeFrost: boolean;
  laborIntensity: number; // harvests per day per tile (higher = more grower labor)
  yieldPerLaborAction: number;
  rotationBonus: number;
  soilHealthScore: number; // 0..100
  reason: string;
}

export interface ColonyCropNeeds {
  colonistCount: number;
  growerCount: number;
  totalGrowTiles: number;
  tilesPerGrower: number;
  foodDaysInStock: number;
  medicinePerColonist: number;
  clothAvailable: number;
  clothNeededForSeason: number;
  urgentGoal: 'food' | 'medicine' | 'fiber';
  targetShares: { food: number; medicine: number; fiber: number };
  currentShares: { food: number; medicine: number; fiber: number };
  laborConstrained: boolean;
  daysUntilWinter: number;
  ambientTemp: number;
  summary: string;
}

export interface PlotCropAssignment {
  plotId: string;
  tiles: Array<{ x: number; y: number }>;
  goal: 'food' | 'medicine' | 'fiber';
  recommendedCrop: Crop;
  previousCrop?: Crop;
  candidate: CropCandidateScore;
}

export interface ColonyCropRotationPlan {
  needs: ColonyCropNeeds;
  assignments: PlotCropAssignment[];
  expectedDailyFood: number;
  expectedDailyMedicine: number;
  expectedDailyFiber: number;
  summary: string;
}

export interface CropSelectionOptions {
  goal?: ColonyCropGoal;
  previousCrop?: Crop;
  laborConstrained?: boolean;
  urgentFood?: boolean;
}

// Per-colony tile crop history (non-persistent runtime memory; pure helpers also accept previousCrop).
const plotHistory = new WeakMap<GameState, Map<number, Crop[]>>();

export function recordPlotHarvest(state: GameState, tile: Pick<Tile, 'x' | 'y'>, harvestedCrop: Crop): void {
  let map = plotHistory.get(state);
  if (!map) {
    map = new Map();
    plotHistory.set(state, map);
  }
  const key = tile.y * state.width + tile.x;
  const hist = map.get(key) ?? [];
  hist.push(harvestedCrop);
  if (hist.length > 4) hist.shift();
  map.set(key, hist);
}

export function getPlotHistory(state: GameState, tile: Pick<Tile, 'x' | 'y'>): Crop[] {
  return plotHistory.get(state)?.get(tile.y * state.width + tile.x)?.slice() ?? [];
}

type CropFamily = 'grain' | 'legume' | 'root' | 'fruit' | 'fiber' | 'herb';

const CROP_FAMILY: Record<Crop, CropFamily> = {
  rice: 'grain',
  wheat: 'grain',
  barley: 'grain',
  maize: 'grain',
  beans: 'legume',
  potato: 'root',
  sweetpotato: 'root',
  berries: 'fruit',
  tomato: 'fruit',
  squash: 'fruit',
  cotton: 'fiber',
  flax: 'fiber',
  yarrow: 'herb',
  aloe: 'herb',
};

const SEASON_ORDER: readonly SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];

/** Computes days remaining until winter begins (0 if already winter). */
export function estimateDaysUntilWinter(state: Pick<GameState, 'day' | 'season' | 'biome'>): number {
  const season = state.season ?? 'spring';
  if (season === 'winter') return 0;
  const dayInSeason = ((Math.max(1, state.day) - 1) % DAYS_PER_SEASON);
  const remainingThisSeason = Math.max(0.5, DAYS_PER_SEASON - dayInSeason);
  const seasonIdx = SEASON_ORDER.indexOf(season);
  const fullSeasonsBeforeWinter = Math.max(0, 3 - seasonIdx - 1);
  return Number((remainingThisSeason + fullSeasonsBeforeWinter * DAYS_PER_SEASON).toFixed(2));
}

/** Estimates effective outdoor growth temperature multiplier (0 when freezing, peak around 18-28°C). */
function climateGrowthFactor(state: GameState, crop: Crop): number {
  const temp = getAmbientTemperature(state);
  if (state.season === 'winter' || temp <= 0) return 0;
  if (state.weather.type === 'cold_snap') return 0.25;
  if (state.weather.type === 'heatwave') {
    // Heat-tolerant sand/summer crops hold up better during heatwaves.
    return crop === 'aloe' || crop === 'sweetpotato' || crop === 'cotton' || crop === 'maize' ? 0.85 : 0.55;
  }
  let factor = 1;
  if (temp <= 12 || state.biome === 'tundra') {
    // Cold-hardy crops tolerate tundra/autumn chill much better than warm-season crops.
    const coldHardy =
      crop === 'potato' ||
      crop === 'barley' ||
      crop === 'beans' ||
      crop === 'flax' ||
      crop === 'yarrow' ||
      crop === 'wheat';
    factor = coldHardy ? 0.88 : 0.55;
  } else if (temp > 34) {
    const heatHardy = crop === 'sweetpotato' || crop === 'aloe' || crop === 'potato' || crop === 'cotton' || crop === 'squash';
    factor = heatHardy ? 0.95 : 0.72;
  }
  if (state.weather.type === 'rain') factor *= 1.15;
  return Number(factor.toFixed(2));
}

function activeResidents(state: GameState): Pawn[] {
  return state.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
}

function ableGrowers(state: GameState): Pawn[] {
  return activeResidents(state).filter(
    (p) =>
      availableForAssignment(state, p) &&
      !p.drafted &&
      p.hp >= 35 &&
      p.bleeding <= 0.35 &&
      p.mentalBreakUntil <= state.gameTime &&
      p.roles.grower &&
      p.priorities?.grower !== 0
  );
}

export function assessColonyCropNeeds(state: GameState): ColonyCropNeeds {
  const idx = getColonyIndex(state);
  const residents = activeResidents(state);
  const colonistCount = Math.max(1, residents.length);
  const growers = ableGrowers(state);
  const growerCount = growers.length;
  const totalGrowTiles = idx.growTiles.length;
  const tilesPerGrower = growerCount > 0 ? Number((totalGrowTiles / growerCount).toFixed(1)) : totalGrowTiles;

  const usableMeals = Math.max(0, state.resources.meal - mealHeld(state)) + Math.floor(state.resources.raw_food / 2);
  const dailyMealsNeeded = colonistCount * 2;
  const foodDaysInStock = Number((usableMeals / Math.max(1, dailyMealsNeeded)).toFixed(2));

  const medicinePerColonist = Number((state.resources.medicine / colonistCount).toFixed(2));
  const wardrobe = clothStock(state);
  const clothAvailable = wardrobe.cloth + Math.floor(wardrobe.fiber / 2);

  const daysUntilWinter = estimateDaysUntilWinter(state);
  const ambientTemp = getAmbientTemperature(state);
  const coldClimate = state.biome === 'tundra' || daysUntilWinter <= 4 || ambientTemp <= 8;
  const hotClimate = state.biome === 'desert' || state.weather.type === 'heatwave' || ambientTemp >= 34;

  // Estimate seasonal clothing cloth demand.
  let clothNeededForSeason = 0;
  for (const p of residents) {
    if (coldClimate) {
      const targetWarmth = state.biome === 'tundra' ? layers.parka.warmth : layers.coat.warmth;
      if (warmth(p) < targetWarmth) {
        clothNeededForSeason += state.biome === 'tundra' ? layers.parka.cloth : layers.coat.cloth;
      }
    } else if (hotClimate) {
      if (sunProtection(p) <= 0) clothNeededForSeason += layers.wrap.cloth;
    }
  }

  const woundedOrIll = residents.filter(
    (p) => p.hp < p.maxHp * 0.85 || !!p.illness || p.bleeding > 0
  ).length;
  const dependents = residents.filter((p) => p.isYouth || p.downed || p.hp < p.maxHp * 0.65).length;
  const laborConstrained = growerCount === 0 || tilesPerGrower >= 10 || dependents / colonistCount >= 0.35;

  // Compute current product shares across existing grow tiles.
  let curFood = 0;
  let curMed = 0;
  let curFiber = 0;
  for (const t of idx.growTiles) {
    const prod = crops[cropPlan(t)].product;
    if (prod === 'food') curFood++;
    else if (prod === 'medicine') curMed++;
    else curFiber++;
  }
  const denom = Math.max(1, totalGrowTiles);
  const currentShares = {
    food: Number((curFood / denom).toFixed(2)),
    medicine: Number((curMed / denom).toFixed(2)),
    fiber: Number((curFiber / denom).toFixed(2)),
  };

  // Compute target product shares based on colony inventory, biome/season, and injuries.
  let medShare = 0.08;
  if (medicinePerColonist < 1.5 || woundedOrIll > 0) medShare = 0.20;
  if (medicinePerColonist < 0.75) medShare = 0.26;

  let fiberShare = 0.10;
  if (clothNeededForSeason > clothAvailable) {
    fiberShare = coldClimate ? 0.24 : 0.18;
  }

  if (foodDaysInStock < 1.5) {
    // Pantry emergency: food takes overwhelming priority.
    medShare = Math.min(medShare, 0.1);
    fiberShare = Math.min(fiberShare, 0.05);
  }
  const foodShare = Number(Math.max(0.55, 1 - medShare - fiberShare).toFixed(2));
  const targetShares = {
    food: foodShare,
    medicine: Number(medShare.toFixed(2)),
    fiber: Number(fiberShare.toFixed(2)),
  };

  let urgentGoal: 'food' | 'medicine' | 'fiber' = 'food';
  if (foodDaysInStock >= 2.2) {
    if (medicinePerColonist < 1.2 && currentShares.medicine < targetShares.medicine) {
      urgentGoal = 'medicine';
    } else if (clothNeededForSeason > clothAvailable && currentShares.fiber < targetShares.fiber) {
      urgentGoal = 'fiber';
    }
  }

  const summary =
    `${colonistCount} colonists · ${foodDaysInStock}d food · ${state.resources.medicine} med · ` +
    `${clothAvailable}/${clothNeededForSeason} cloth · priority: ${urgentGoal}` +
    (laborConstrained ? ' (labor-tight)' : '');

  return {
    colonistCount,
    growerCount,
    totalGrowTiles,
    tilesPerGrower,
    foodDaysInStock,
    medicinePerColonist,
    clothAvailable,
    clothNeededForSeason,
    urgentGoal,
    targetShares,
    currentShares,
    laborConstrained,
    daysUntilWinter,
    ambientTemp,
    summary,
  };
}

export function rankCropsForPlot(
  state: GameState,
  tiles: Tile[],
  options?: CropSelectionOptions
): CropCandidateScore[] {
  const idx = getColonyIndex(state);
  const needs = assessColonyCropNeeds(state);
  const irrigators = idx.structureTiles.irrigator;
  const effectiveGoal: 'food' | 'medicine' | 'fiber' =
    !options?.goal || options.goal === 'balanced' ? needs.urgentGoal : options.goal;
  const laborConstrained = options?.laborConstrained ?? needs.laborConstrained;
  const urgentFood = options?.urgentFood ?? needs.foodDaysInStock < 1.8;
  const daysUntilWinter = needs.daysUntilWinter;
  const daylightSecondsPerDay = (SECONDS_PER_DAY * 14) / 24;

  // Determine previous crop on this plot (explicit override, runtime history, or standing crop).
  let prevCrop = options?.previousCrop;
  if (!prevCrop && tiles.length > 0) {
    const hist = getPlotHistory(state, tiles[0]);
    if (hist.length > 0) prevCrop = hist[hist.length - 1];
    else if (tiles[0].natural === 'crop_rice') prevCrop = cropOf(tiles[0]);
  }
  const prevFamily = prevCrop ? CROP_FAMILY[prevCrop] : undefined;

  const candidates: CropCandidateScore[] = [];

  for (const crop of cropKeys) {
    const info = crops[crop];
    const compatTiles = tiles.filter((t) => fieldSoil(t.terrain, crop));
    const compatibleTileRatio = tiles.length > 0 ? compatTiles.length / tiles.length : 1;
    const soilCompatible = compatibleTileRatio > 0;

    if (!soilCompatible) {
      candidates.push({
        crop,
        product: info.product,
        score: -100,
        soilCompatible: false,
        compatibleTileRatio: 0,
        expectedYieldPerDay: 0,
        daysToMature: Infinity,
        harvestBeforeFrost: false,
        laborIntensity: 0,
        yieldPerLaborAction: 0,
        rotationBonus: 0,
        soilHealthScore: 0,
        reason: `${info.name} cannot grow on this soil (${tiles[0]?.terrain ?? 'unknown'}).`,
      });
      continue;
    }

    // Average soil & irrigation growth speed across compatible tiles.
    let speedSum = 0;
    for (const t of compatTiles) {
      const irr = irrigationBoost(state, t, irrigators);
      speedSum += soilFactor(t, crop) * irr;
    }
    const avgSoilMult = compatTiles.length > 0 ? speedSum / compatTiles.length : 1;
    const climateMult = Math.max(0.15, climateGrowthFactor(state, crop));
    const dailyGrowth = info.rate * avgSoilMult * climateMult * daylightSecondsPerDay;
    const daysToMature = dailyGrowth > 0 ? Number((1 / dailyGrowth).toFixed(2)) : Infinity;

    const unitYield = cropYield(state, crop);
    const expectedYieldPerDay = Number(((unitYield / Math.max(0.25, daysToMature)) * compatibleTileRatio).toFixed(2));
    const laborIntensity = Number((1 / Math.max(0.25, daysToMature)).toFixed(2));
    const yieldPerLaborAction = unitYield;

    // Frost check: if winter is approaching (or tundra cold season), check if crop finishes in time.
    const frostWindow =
      state.season === 'winter'
        ? 0
        : state.biome === 'tundra'
          ? Math.min(daysUntilWinter, 1.6)
          : daysUntilWinter;
    const harvestBeforeFrost = state.season === 'winter' ? false : daysToMature <= frostWindow;

    // Rotation & soil health: legumes restore soil; repeating exact same crop causes monoculture fatigue.
    let rotationBonus = 0;
    let soilHealthScore = 80;
    if (prevCrop) {
      if (crop === prevCrop) {
        rotationBonus = -0.18;
        soilHealthScore = 62;
      } else if (CROP_FAMILY[crop] === 'legume' && prevFamily !== 'legume') {
        rotationBonus = 0.22;
        soilHealthScore = 96;
      } else if (CROP_FAMILY[crop] !== prevFamily) {
        rotationBonus = 0.14;
        soilHealthScore = 90;
      } else {
        rotationBonus = -0.05;
        soilHealthScore = 74;
      }
    }

    // Scoring by goal, biome/season, soil compatibility, labor, and urgency.
    let score = 0;
    const goalMatch = info.product === effectiveGoal;
    if (goalMatch) score += 50;
    else if (effectiveGoal === 'fiber' && (info.straw ?? 0) > 0) score += 18; // Dual-purpose straw grains
    else score -= 30;

    // Productivity value normalized per product type.
    if (info.product === 'food') {
      score += expectedYieldPerDay * 3.8;
    } else if (info.product === 'medicine') {
      score += expectedYieldPerDay * 26;
    } else {
      score += expectedYieldPerDay * 9.5;
    }

    // Soil affinity bonus (e.g. rich_soil, aloe/sweetpotato on sand).
    score += (avgSoilMult - 1) * 18;
    score += compatibleTileRatio * 12;

    // Frost window / short-season safety (tundra / autumn).
    if (state.season !== 'winter') {
      if (daysUntilWinter <= 3.5 || state.biome === 'tundra') {
        if (harvestBeforeFrost) score += 22;
        else score -= Math.min(38, (daysToMature - frostWindow) * 14);
      }
    }

    // Urgent food shortage rewards quick-turnaround crops.
    if (urgentFood && info.product === 'food') {
      score += Math.max(0, (2.2 - daysToMature) * 14);
    }

    // Labor efficiency: when growers are stretched thin, penalize frequent replanting.
    if (laborConstrained) {
      score -= laborIntensity * 14;
      score += Math.min(14, yieldPerLaborAction * 1.1);
    } else {
      score -= laborIntensity * 3;
    }

    // Dual-purpose straw bonus when fiber/cloth is also needed.
    if (needs.clothNeededForSeason > needs.clothAvailable && (info.straw ?? 0) > 0) {
      score += (info.straw ?? 0) * 4;
    }

    // Crop rotation bonus/penalty.
    score += rotationBonus * 45;

    const reasons: string[] = [];
    if (avgSoilMult > 1.2) reasons.push(`thrives on soil (${avgSoilMult.toFixed(2)}x)`);
    else if (tiles.some((t) => t.terrain === 'sand')) reasons.push('sand-hardy');
    if (state.biome === 'tundra' || daysUntilWinter <= 3.5) {
      reasons.push(harvestBeforeFrost ? `finishes before frost (${daysToMature}d)` : `frost risk (${daysToMature}d)`);
    }
    if (urgentFood && info.product === 'food' && daysToMature <= 1.2) reasons.push('fast emergency food');
    if (laborConstrained && yieldPerLaborAction >= 6) reasons.push('low labor per yield');
    if (rotationBonus > 0.1) reasons.push(`rotates cleanly after ${prevCrop}`);
    else if (rotationBonus < -0.1) reasons.push(`monoculture penalty after ${prevCrop}`);
    if (!reasons.length) reasons.push(`${expectedYieldPerDay}/day expected yield`);

    candidates.push({
      crop,
      product: info.product,
      score: Number(score.toFixed(2)),
      soilCompatible: true,
      compatibleTileRatio: Number(compatibleTileRatio.toFixed(2)),
      expectedYieldPerDay,
      daysToMature,
      harvestBeforeFrost,
      laborIntensity,
      yieldPerLaborAction,
      rotationBonus: Number(rotationBonus.toFixed(2)),
      soilHealthScore,
      reason: `${info.name}: ${reasons.join('; ')}.`,
    });
  }

  return candidates.sort((a, b) => b.score - a.score || a.crop.localeCompare(b.crop));
}

export function selectCropForPlot(
  state: GameState,
  tiles: Tile[],
  options?: CropSelectionOptions
): CropCandidateScore {
  const ranked = rankCropsForPlot(state, tiles, options);
  return ranked[0];
}

function groupContiguousPlots(tiles: Tile[]): Tile[][] {
  const visited = new Set<Tile>();
  const plots: Tile[][] = [];
  const byCoord = new Map<string, Tile>();
  for (const t of tiles) byCoord.set(`${t.x},${t.y}`, t);

  for (const seed of tiles) {
    if (visited.has(seed)) continue;
    const group: Tile[] = [seed];
    visited.add(seed);
    for (let i = 0; i < group.length; i++) {
      const cur = group[i];
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nb = byCoord.get(`${cur.x + dx},${cur.y + dy}`);
        if (nb && !visited.has(nb)) {
          visited.add(nb);
          group.push(nb);
        }
      }
    }
    plots.push(group);
  }
  return plots.sort((a, b) => b.length - a.length);
}

/** Plans crop rotation across all active colony grow blocks to satisfy food, medicine, and fiber goals. */
export function planColonyCropRotation(
  state: GameState,
  options?: { respectStandingVariety?: boolean }
): ColonyCropRotationPlan {
  const idx = getColonyIndex(state);
  const needs = assessColonyCropNeeds(state);
  const plots = groupContiguousPlots(idx.growTiles);
  const totalTiles = idx.growTiles.length;

  let assignedFood = 0;
  let assignedMed = 0;
  let assignedFiber = 0;
  const assignments: PlotCropAssignment[] = [];
  let expectedDailyFood = 0;
  let expectedDailyMedicine = 0;
  let expectedDailyFiber = 0;

  for (let i = 0; i < plots.length; i++) {
    const plotTiles = plots[i];
    // Decide which colony goal this plot should serve to hit targetShares.
    let goal: 'food' | 'medicine' | 'fiber' = 'food';
    const curFoodRatio = totalTiles > 0 ? assignedFood / totalTiles : 0;
    const curMedRatio = totalTiles > 0 ? assignedMed / totalTiles : 0;
    const curFiberRatio = totalTiles > 0 ? assignedFiber / totalTiles : 0;

    if (i > 0 || plots.length === 1) {
      if (
        plots.length >= 2 &&
        curFoodRatio >= needs.targetShares.food * 0.55 &&
        curMedRatio < needs.targetShares.medicine
      ) {
        goal = 'medicine';
      } else if (
        plots.length >= 3 &&
        curFoodRatio >= needs.targetShares.food * 0.55 &&
        curFiberRatio < needs.targetShares.fiber
      ) {
        goal = 'fiber';
      }
    }
    if (needs.foodDaysInStock < 1.2 && curFoodRatio < 0.75) {
      goal = 'food';
    }

    const hist = getPlotHistory(state, plotTiles[0]);
    const previousCrop =
      hist[hist.length - 1] ?? (plotTiles[0].natural === 'crop_rice' ? cropOf(plotTiles[0]) : undefined);
    const candidate = selectCropForPlot(state, plotTiles, {
      goal,
      previousCrop: options?.respectStandingVariety ? undefined : previousCrop,
      laborConstrained: needs.laborConstrained,
    });

    if (candidate.product === 'food') {
      assignedFood += plotTiles.length;
      expectedDailyFood += candidate.expectedYieldPerDay * plotTiles.length;
      const straw = crops[candidate.crop].straw ?? 0;
      if (straw > 0 && Number.isFinite(candidate.daysToMature) && candidate.daysToMature > 0) {
        expectedDailyFiber += (straw / candidate.daysToMature) * plotTiles.length;
      }
    } else if (candidate.product === 'medicine') {
      assignedMed += plotTiles.length;
      expectedDailyMedicine += candidate.expectedYieldPerDay * plotTiles.length;
    } else {
      assignedFiber += plotTiles.length;
      expectedDailyFiber += candidate.expectedYieldPerDay * plotTiles.length;
    }

    assignments.push({
      plotId: `plot-${i + 1}`,
      tiles: plotTiles.map((t) => ({ x: t.x, y: t.y })),
      goal,
      recommendedCrop: candidate.crop,
      previousCrop,
      candidate,
    });
  }

  const summary =
    assignments.length === 0
      ? 'No active grow zones to plan.'
      : `Planned ${assignments.length} plot(s): ` +
        assignments.map((a) => `${a.recommendedCrop} (${a.tiles.length}t, ${a.goal})`).join(', ');

  return {
    needs,
    assignments,
    expectedDailyFood: Number(expectedDailyFood.toFixed(1)),
    expectedDailyMedicine: Number(expectedDailyMedicine.toFixed(1)),
    expectedDailyFiber: Number(expectedDailyFiber.toFixed(1)),
    summary,
  };
}

/** Applies the recommended crop plan onto compatible grow tiles (never modifying paused/cleared player policies). */
export function applyRecommendedCropPlan(
  state: GameState,
  tiles: Tile[],
  options?: CropSelectionOptions
): { crop: Crop; updated: number; candidate: CropCandidateScore } {
  const candidate = selectCropForPlot(state, tiles, options);
  let updated = 0;
  for (const t of tiles) {
    if (t.zone !== 'grow' || t.zonePolicy || !fieldSoil(t.terrain, candidate.crop)) continue;
    t.cropPlan = candidate.crop === 'rice' ? undefined : candidate.crop;
    updated++;
  }
  return { crop: candidate.crop, updated, candidate };
}

// ============================================================================
// Household Seasonal Fuel / Clothing / Food / Caregiver Reserve Budget (RF-265)
// ============================================================================

export interface SeasonalReserveBudget {
  biome: GameState['biome'];
  season: SeasonType;
  daysUntilWinter: number;
  ambientTemp: number;
  harshSeasonType: 'cold' | 'heat' | 'mild';
  householdSize: number;
  foodBudget: {
    targetMeals: number;
    currentMealEquivalent: number;
    deficitMeals: number;
    daysCovered: number;
    storageSpoilageRate: number;
    recommendedAction: string;
  };
  fuelBudget: {
    targetWood: number;
    currentWood: number;
    deficitWood: number;
    heatingDaysCovered: number;
    hasElectricHeatingBackup: boolean;
    recommendedAction: string;
  };
  clothingBudget: {
    neededLayer: 'parka' | 'coat' | 'wrap' | 'none';
    coveredCount: number;
    uncoveredPawnIds: string[];
    clothNeeded: number;
    clothAvailable: number;
    deficitCloth: number;
    recommendedAction: string;
  };
  medicineBudget: {
    targetMedicine: number;
    currentMedicine: number;
    deficitMedicine: number;
    recommendedAction: string;
  };
  caregiverBudget: {
    dependentsCount: number;
    youthCount: number;
    woundedCount: number;
    ableWorkersCount: number;
    dependencyRatio: number;
    workforceAdjustment: 'normal' | 'reduce_discretionary' | 'survival_only';
    recommendedAction: string;
  };
  readinessScore: number; // 0..100
  readinessLevel: 'critical' | 'thin' | 'prepared' | 'abundant';
  warnings: string[];
  nextActions: string[];
}

export function calculateSeasonalReserveBudget(state: GameState): SeasonalReserveBudget {
  const idx = getColonyIndex(state);
  const residents = activeResidents(state);
  const householdSize = Math.max(1, residents.length);
  const season: SeasonType = state.season ?? 'spring';
  const daysUntilWinter = estimateDaysUntilWinter(state);
  const ambientTemp = getAmbientTemperature(state);

  const isColdThreat =
    state.biome === 'tundra' ||
    season === 'winter' ||
    season === 'autumn' ||
    state.weather.type === 'cold_snap' ||
    ambientTemp <= 6;
  const isHeatThreat =
    !isColdThreat &&
    (state.biome === 'desert' ||
      (season === 'summer' && ambientTemp >= 28) ||
      state.weather.type === 'heatwave');
  const harshSeasonType: SeasonalReserveBudget['harshSeasonType'] = isColdThreat
    ? 'cold'
    : isHeatThreat
      ? 'heat'
      : 'mild';

  // 1. Caregiver & dependent accounting (youths, downed, seriously injured/ill colonists).
  const youthCount = residents.filter((p) => !!p.isYouth).length;
  const woundedCount = residents.filter(
    (p) => p.downed || p.hp < p.maxHp * 0.7 || p.bleeding > 0 || !!p.illness
  ).length;
  const dependentsSet = new Set<string>();
  for (const p of residents) {
    if (p.isYouth || p.downed || p.hp < p.maxHp * 0.7 || p.bleeding > 0 || !!p.illness) {
      dependentsSet.add(p.id);
    }
  }
  const dependentsCount = dependentsSet.size;
  const ableWorkersCount = Math.max(0, residents.length - dependentsCount);
  const dependencyRatio = Number((dependentsCount / householdSize).toFixed(2));
  const workforceAdjustment: SeasonalReserveBudget['caregiverBudget']['workforceAdjustment'] =
    dependencyRatio >= 0.5 || ableWorkersCount === 0
      ? 'survival_only'
      : dependencyRatio >= 0.25
        ? 'reduce_discretionary'
        : 'normal';

  // 2. Food & preservation budget (accounting for passive/active storage spoilage!).
  const storage = getBestColonyStorageModifier(state);
  const spoilageSafetyFactor = storage.spoilageRateMultiplier > 1 ? 1.25 : storage.spoilageRateMultiplier < 0.8 ? 0.92 : 1;
  // Winter requires storing at least 4.5 days of meals (3 days winter + spring regrowth buffer); tundra 5.5 days; desert 3.5 days; temperate 3 days.
  const targetFoodDays =
    state.biome === 'tundra'
      ? 5.5
      : isColdThreat
        ? 4.5
        : isHeatThreat
          ? 3.5
          : 3.0;
  const dailyMealRate = householdSize * 2 + dependentsCount * 0.25; // recovering/growing dependents eat slightly more
  const targetMeals = Math.ceil(dailyMealRate * targetFoodDays * spoilageSafetyFactor);
  const currentMealEquivalent = Math.max(0, Math.floor(state.resources.meal - mealHeld(state))) + Math.floor(state.resources.raw_food / 2);
  const deficitMeals = Math.max(0, targetMeals - currentMealEquivalent);
  const daysCovered = Number((currentMealEquivalent / Math.max(1, dailyMealRate)).toFixed(2));

  // 3. Fuel & heating wood budget.
  const hasElectricHeatingBackup =
    !!state.research.unlocked.electricity &&
    (idx.structureCounts.solar_panel ?? 0) > 0 &&
    (idx.structureCounts.battery ?? 0) > 0 &&
    (idx.structureCounts.heater ?? 0) > 0;
  const baseWoodPerColonist =
    state.biome === 'tundra'
      ? 35
      : isColdThreat
        ? 25
        : isHeatThreat
          ? 14
          : 18;
  const electricDiscount = hasElectricHeatingBackup ? 0.65 : 1;
  const policyReserve = state.autonomy?.policy.reserve ?? 10;
  const targetWood = Math.max(
    policyReserve + 20,
    Math.ceil((householdSize * baseWoodPerColonist + (idx.structureCounts.campfire ?? 1) * 18) * electricDiscount)
  );
  const currentWood = Math.floor(state.resources.wood);
  const deficitWood = Math.max(0, targetWood - currentWood);
  const dailyWoodBurn = Math.max(6, householdSize * (isColdThreat ? 6 : 3) * electricDiscount);
  const heatingDaysCovered = Number((currentWood / dailyWoodBurn).toFixed(2));

  // 4. Seasonal clothing budget.
  const neededLayer: SeasonalReserveBudget['clothingBudget']['neededLayer'] =
    state.biome === 'tundra'
      ? 'parka'
      : isColdThreat
        ? 'coat'
        : isHeatThreat
          ? 'wrap'
          : 'none';
  const uncoveredPawnIds: string[] = [];
  for (const p of residents) {
    if (neededLayer === 'parka' && warmth(p) < layers.parka.warmth) {
      uncoveredPawnIds.push(p.id);
    } else if (neededLayer === 'coat' && warmth(p) < layers.coat.warmth) {
      uncoveredPawnIds.push(p.id);
    } else if (neededLayer === 'wrap' && sunProtection(p) <= 0) {
      uncoveredPawnIds.push(p.id);
    }
  }
  const coveredCount = residents.length - uncoveredPawnIds.length;
  const clothPerGarment = neededLayer === 'none' ? 0 : layers[neededLayer].cloth;
  const clothNeeded = uncoveredPawnIds.length * clothPerGarment;
  const wardrobe = clothStock(state);
  const clothAvailable = wardrobe.cloth + Math.floor(wardrobe.fiber / 2);
  const deficitCloth = Math.max(0, clothNeeded - clothAvailable);

  // 5. Medicine reserve budget.
  const targetMedicine = Math.ceil(householdSize * 1.5 + dependentsCount * 1.5);
  const currentMedicine = Math.floor(state.resources.medicine);
  const deficitMedicine = Math.max(0, targetMedicine - currentMedicine);

  // Compute overall readiness score (0..100).
  const foodRatio = Math.min(1, currentMealEquivalent / Math.max(1, targetMeals));
  const fuelRatio = Math.min(1, currentWood / Math.max(1, targetWood));
  const clothingRatio = neededLayer === 'none' ? 1 : coveredCount / Math.max(1, residents.length);
  const medRatio = Math.min(1, currentMedicine / Math.max(1, targetMedicine));
  const caregiverPenalty = workforceAdjustment === 'survival_only' ? 12 : workforceAdjustment === 'reduce_discretionary' ? 5 : 0;

  const readinessScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(foodRatio * 38 + fuelRatio * 24 + clothingRatio * 24 + medRatio * 14 - caregiverPenalty)
    )
  );
  const readinessLevel: SeasonalReserveBudget['readinessLevel'] =
    readinessScore >= 85
      ? 'abundant'
      : readinessScore >= 65
        ? 'prepared'
        : readinessScore >= 40
          ? 'thin'
          : 'critical';

  const warnings: string[] = [];
  const nextActions: string[] = [];

  if (deficitMeals > 0) {
    warnings.push(`Food reserve short by ${deficitMeals} meal-equivalents (${daysCovered}d covered).`);
    nextActions.push(`Cook/harvest ${deficitMeals} more servings and store in ${storage.kind === 'outdoor_stockpile' ? 'an enclosed cellar' : 'pantry'}.`);
  }
  if (deficitWood > 0) {
    warnings.push(`Fuel reserve short by ${deficitWood} wood for ${harshSeasonType} weather.`);
    nextActions.push(`Stockpile ${deficitWood} additional wood before harsh weather.`);
  }
  if (uncoveredPawnIds.length > 0 && neededLayer !== 'none') {
    warnings.push(`${uncoveredPawnIds.length} resident(s) lack ${layers[neededLayer].name} (${deficitCloth} cloth short).`);
    nextActions.push(
      deficitCloth > 0
        ? `Grow flax/cotton for ${deficitCloth} cloth, then sew ${uncoveredPawnIds.length} ${neededLayer}(s).`
        : `Sew ${uncoveredPawnIds.length} ${layers[neededLayer].name}(s) from available cloth.`
    );
  }
  if (deficitMedicine > 0) {
    warnings.push(`Medicine reserve short by ${deficitMedicine} units.`);
    nextActions.push(`Grow ${state.biome === 'desert' ? 'aloe' : 'yarrow'} or craft bandages for +${deficitMedicine} medicine.`);
  }
  if (workforceAdjustment !== 'normal') {
    warnings.push(`High care load (${dependentsCount}/${householdSize} dependents/wounded); pause discretionary expansion.`);
    nextActions.push('Shift able workers to low-labor crops, cooking, fuel, and medical care.');
  }

  return {
    biome: state.biome,
    season,
    daysUntilWinter,
    ambientTemp,
    harshSeasonType,
    householdSize,
    foodBudget: {
      targetMeals,
      currentMealEquivalent,
      deficitMeals,
      daysCovered,
      storageSpoilageRate: storage.spoilageRateMultiplier,
      recommendedAction:
        deficitMeals > 0
          ? `Store +${deficitMeals} meal-equivalents before ${harshSeasonType} peak.`
          : 'Food reserve meets seasonal budget.',
    },
    fuelBudget: {
      targetWood,
      currentWood,
      deficitWood,
      heatingDaysCovered,
      hasElectricHeatingBackup,
      recommendedAction:
        deficitWood > 0
          ? `Gather +${deficitWood} wood for heating & cooking backup.`
          : 'Fuel reserve meets seasonal budget.',
    },
    clothingBudget: {
      neededLayer,
      coveredCount,
      uncoveredPawnIds,
      clothNeeded,
      clothAvailable,
      deficitCloth,
      recommendedAction:
        uncoveredPawnIds.length === 0 || neededLayer === 'none'
          ? 'Household clothing matches seasonal climate.'
          : deficitCloth > 0
            ? `Source +${deficitCloth} cloth and sew ${uncoveredPawnIds.length} ${layers[neededLayer].name}(s).`
            : `Sew ${uncoveredPawnIds.length} ${layers[neededLayer].name}(s).`,
    },
    medicineBudget: {
      targetMedicine,
      currentMedicine,
      deficitMedicine,
      recommendedAction:
        deficitMedicine > 0
          ? `Stock +${deficitMedicine} medicine for seasonal care.`
          : 'Medical reserve meets seasonal budget.',
    },
    caregiverBudget: {
      dependentsCount,
      youthCount,
      woundedCount,
      ableWorkersCount,
      dependencyRatio,
      workforceAdjustment,
      recommendedAction:
        workforceAdjustment === 'normal'
          ? 'Full workforce available for growth and harvests.'
          : workforceAdjustment === 'reduce_discretionary'
            ? 'Defer luxury/cosmetic rooms; favor low-labor crops.'
            : 'Survival mode: focus strictly on food, warmth, and medical care.',
    },
    readinessScore,
    readinessLevel,
    warnings,
    nextActions,
  };
}
