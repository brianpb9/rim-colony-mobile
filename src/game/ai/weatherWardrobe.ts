import { getColonyIndex, getRoomAt } from '../colonyIndex';
import { getAmbientTemperature } from '../engine';
import { isAtCamp } from '../character/journey';
import { coatType, warmth } from '../character/wardrobe';
import { canColonyReach } from '../pathfinding';
import type { GameState, Pawn, PawnJob, Tile } from '../types';
import type { Point } from './planTypes';

// ============================================================================
// Weather Wardrobe: Wet/Dry Clothing, Wind Chill & Drying Timers (RF-290)
// ============================================================================

export type ClothingWetnessState = 'dry' | 'damp' | 'wet' | 'soaked';

export type DryingSource = 'none' | 'ambient_sun' | 'indoors' | 'campfire' | 'heater' | 'stove';

export type HypothermiaStage =
  | 'none'
  | 'chilly'
  | 'shivering'
  | 'hypothermia_risk'
  | 'severe_hypothermia';

export interface PawnWeatherClothingState {
  pawnId: string;
  /** 0 (bone dry) .. 100 (soaked through) */
  wetness: number;
  clothingState: ClothingWetnessState;
  /** Seconds remaining until wetness drops below 5 at current drying rate (0 when dry, Infinity if currently getting wetter). */
  dryingTimerSeconds: number;
  dryingRatePerSec: number;
  dryingSource: DryingSource;
  /** True when inside an enclosed room (blocks precipitation & wind chill). */
  isIndoors: boolean;
  /** Negative temperature offset in °C from outdoor wind chill (0 indoors). */
  windChillC: number;
  /** >= 1.0 multiplier applied to cold exposure / hypothermia gain outdoors in wind/precipitation. */
  windChillMultiplier: number;
  /** Garment warmth remaining after wetness insulation loss (°C). */
  effectiveWarmthC: number;
  /** Perceived body-level temperature (°C) after wind chill, wetness penalty, and garment warmth. */
  perceivedTempC: number;
  /** 0 (safe) .. 100 (critical hypothermia) */
  hypothermiaRisk: number;
  hypothermiaStage: HypothermiaStage;
  lastUpdatedAt: number;
}

export interface WeatherWardrobeState {
  version: 1;
  pawns: Record<string, PawnWeatherClothingState>;
  /** Optional explicit wind speed override in km/h for deterministic weather fronts. */
  windSpeedKmhOverride?: number | null;
}

declare module '../types' {
  interface GameState {
    weatherWardrobe?: WeatherWardrobeState;
  }
}

export interface OutdoorTaskSafetyDecision {
  pawnId: string;
  jobType: PawnJob['type'];
  isOutdoorJob: boolean;
  allowed: boolean;
  /** 0..1 multiplier for AI task utility scoring (1 = full normal priority, 0 = blocked/defer). */
  scoreMultiplier: number;
  shouldSeekDrying: boolean;
  recommendedAction: 'proceed' | 'shorten_shift' | 'seek_fire_or_indoors' | 'emergency_warmup';
  recommendedSpot: DryingSpot | null;
  clothingState: ClothingWetnessState;
  hypothermiaRisk: number;
  windChillMultiplier: number;
  reason: string;
}

export interface DryingSpot {
  x: number;
  y: number;
  kind: 'campfire' | 'heater' | 'stove' | 'indoors';
  distance: number;
  dryingRatePerSec: number;
}

export interface WeatherWardrobeColonySummary {
  ambientTempC: number;
  windSpeedKmh: number;
  isPrecipitating: boolean;
  precipitationKind: 'none' | 'rain' | 'snow';
  wetCount: number;
  soakedCount: number;
  hypothermiaRiskCount: number;
  dryingCount: number;
  highestHypothermiaPawnId: string | null;
  highestHypothermiaRisk: number;
}

const OUTDOOR_JOB_TYPES = new Set<PawnJob['type']>([
  'chop',
  'mine',
  'harvest',
  'hunt',
  'sow',
  'build',
  'repair',
  'deconstruct',
  'haul',
  'bury',
  'recreation',
]);

const INDOOR_SAFE_JOB_TYPES = new Set<PawnJob['type']>([
  'warm_up',
  'shelter',
  'sleep',
  'eat',
  'cook',
  'research',
  'tailor',
  'workshop',
  'craft_weapon',
  'tend',
  'hearth',
  'clean',
]);

export function classifyWetness(wetness: number): ClothingWetnessState {
  if (wetness >= 75) return 'soaked';
  if (wetness >= 45) return 'wet';
  if (wetness >= 15) return 'damp';
  return 'dry';
}

export function classifyHypothermia(risk: number): HypothermiaStage {
  if (risk >= 80) return 'severe_hypothermia';
  if (risk >= 55) return 'hypothermia_risk';
  if (risk >= 30) return 'shivering';
  if (risk >= 12) return 'chilly';
  return 'none';
}

export function createWeatherWardrobeState(): WeatherWardrobeState {
  return {
    version: 1,
    pawns: {},
    windSpeedKmhOverride: null,
  };
}

export function getWeatherWardrobeState(state: GameState): WeatherWardrobeState {
  if (!state.weatherWardrobe || state.weatherWardrobe.version !== 1 || !state.weatherWardrobe.pawns) {
    state.weatherWardrobe = createWeatherWardrobeState();
  }
  return state.weatherWardrobe;
}

export function setWindSpeedOverride(state: GameState, windSpeedKmh: number | null): void {
  const ww = getWeatherWardrobeState(state);
  ww.windSpeedKmhOverride =
    windSpeedKmh == null || !Number.isFinite(windSpeedKmh)
      ? null
      : Math.max(0, Math.min(120, windSpeedKmh));
}

export function getWeatherWindSpeedKmh(state: GameState): number {
  const override = state.weatherWardrobe?.windSpeedKmhOverride;
  if (typeof override === 'number' && Number.isFinite(override)) {
    return Math.max(0, Math.min(120, override));
  }
  let wind = state.biome === 'tundra' ? 24 : state.biome === 'desert' ? 16 : 11;
  if (state.season === 'winter') wind += 10;
  else if (state.season === 'autumn') wind += 5;
  if (state.weather.type === 'cold_snap') wind += 18;
  else if (state.weather.type === 'rain') wind += 14;
  else if (state.weather.type === 'eclipse') wind += 4;
  return Math.max(0, Math.min(90, wind));
}

export function getPrecipitationInfo(state: GameState): {
  isPrecipitating: boolean;
  kind: 'none' | 'rain' | 'snow';
  intensity: number;
} {
  const ambient = getAmbientTemperature(state);
  if (state.weather.type === 'rain') {
    if (ambient <= 1 || state.biome === 'tundra' || state.season === 'winter') {
      return { isPrecipitating: true, kind: 'snow', intensity: 1.0 };
    }
    return { isPrecipitating: true, kind: 'rain', intensity: 1.0 };
  }
  if (state.weather.type === 'cold_snap' && (state.biome === 'tundra' || state.season === 'winter')) {
    return { isPrecipitating: true, kind: 'snow', intensity: 0.72 };
  }
  return { isPrecipitating: false, kind: 'none', intensity: 0 };
}

/**
 * Computes outdoor wind chill offset (°C) and exposure multiplier (>= 1.0).
 * Indoors always receives 0 wind chill and a 1.0 multiplier.
 */
export function computeWindChill(
  ambientTempC: number,
  windSpeedKmh: number,
  isIndoors: boolean
): { windChillC: number; windChillMultiplier: number } {
  if (isIndoors || windSpeedKmh < 5) {
    return { windChillC: 0, windChillMultiplier: 1 };
  }
  // Above 16°C wind cools lightly without hypothermia wind-chill risk
  if (ambientTempC >= 16) {
    const breeze = -Math.min(3, (windSpeedKmh - 5) * 0.05);
    return {
      windChillC: Number(breeze.toFixed(1)),
      windChillMultiplier: 1,
    };
  }
  // Simplified Steadman/Osczevski wind chill drop & cold-stress multiplier
  const chillDrop = Math.min(
    22,
    ((16 - ambientTempC) * 0.16 + 1.6) * Math.pow(windSpeedKmh / 10, 0.55)
  );
  const multiplier = Number(
    Math.min(2.75, 1 + (windSpeedKmh / 35) * (0.45 + Math.max(0, 12 - ambientTempC) / 30)).toFixed(2)
  );
  return {
    windChillC: Number((-chillDrop).toFixed(1)),
    windChillMultiplier: multiplier,
  };
}

function detectNearbyHeatSource(
  state: GameState,
  x: number,
  y: number
): { source: Exclude<DryingSource, 'none' | 'ambient_sun' | 'indoors'> | null; bonusTempC: number } {
  const idx = getColonyIndex(state);
  let bestSource: Exclude<DryingSource, 'none' | 'ambient_sun' | 'indoors'> | null = null;
  let bestTemp = 0;

  for (const h of idx.heatTiles) {
    const dist = Math.hypot(h.x + 0.5 - x, h.y + 0.5 - y);
    if (dist > h.radius) continue;
    const tile = state.tiles[h.y]?.[h.x];
    const st = tile?.structure?.type;
    if (!st) continue;
    const falloff = Math.max(0.25, 1 - dist / Math.max(1, h.radius));
    if (st === 'campfire') {
      const gain = 18 * falloff;
      if (gain > bestTemp) {
        bestTemp = gain;
        bestSource = 'campfire';
      }
    } else if (st === 'heater') {
      const gain = 16 * falloff;
      if (gain > bestTemp) {
        bestTemp = gain;
        bestSource = 'heater';
      }
    } else if (st === 'stove') {
      const gain = 13 * falloff;
      if (gain > bestTemp) {
        bestTemp = gain;
        bestSource = 'stove';
      }
    }
  }
  return { source: bestSource, bonusTempC: Number(bestTemp.toFixed(1)) };
}

function getGarmentWaterResistance(pawn: Pawn): number {
  if (!pawn.worn || pawn.worn.condition <= 0) return 0;
  const kind = coatType(pawn.worn);
  if (kind === 'parka') return 0.35; // Quilted parka sheds moisture better
  if (kind === 'coat') return 0.18;
  return 0.08; // Sun wrap offers minimal rain protection
}

function createInitialPawnWeatherState(
  state: GameState,
  pawn: Pawn
): PawnWeatherClothingState {
  const ambient = getAmbientTemperature(state);
  const indoors = getRoomAt(state, pawn.x, pawn.y) !== null;
  const wind = getWeatherWindSpeedKmh(state);
  const { windChillC, windChillMultiplier } = computeWindChill(ambient, wind, indoors);
  const baseWarmth = warmth(pawn);
  return {
    pawnId: pawn.id,
    wetness: 0,
    clothingState: 'dry',
    dryingTimerSeconds: 0,
    dryingRatePerSec: 0,
    dryingSource: indoors ? 'indoors' : 'none',
    isIndoors: indoors,
    windChillC,
    windChillMultiplier,
    effectiveWarmthC: baseWarmth,
    perceivedTempC: Number((ambient + windChillC + baseWarmth).toFixed(1)),
    hypothermiaRisk: 0,
    hypothermiaStage: 'none',
    lastUpdatedAt: state.gameTime,
  };
}

export function getPawnWeatherState(state: GameState, pawnId: string): PawnWeatherClothingState | null {
  const ww = getWeatherWardrobeState(state);
  if (ww.pawns[pawnId]) return ww.pawns[pawnId];
  const pawn = state.pawns.find((p) => p.id === pawnId);
  if (!pawn) return null;
  const initial = createInitialPawnWeatherState(state, pawn);
  ww.pawns[pawnId] = initial;
  return initial;
}

export function stepPawnWeatherWardrobe(
  state: GameState,
  pawn: Pawn,
  dt: number
): PawnWeatherClothingState {
  const ww = getWeatherWardrobeState(state);
  const prev = ww.pawns[pawn.id] ?? createInitialPawnWeatherState(state, pawn);
  const stepDt = Math.max(0, Number.isFinite(dt) ? dt : 0);

  const tx = Math.max(0, Math.min(state.width - 1, Math.floor(pawn.x)));
  const ty = Math.max(0, Math.min(state.height - 1, Math.floor(pawn.y)));
  const tile: Tile | undefined = state.tiles[ty]?.[tx];
  const room = getRoomAt(state, tx, ty);
  const isIndoors = room !== null;

  const ambientTempC = getAmbientTemperature(state);
  const windSpeedKmh = getWeatherWindSpeedKmh(state);
  const precip = getPrecipitationInfo(state);
  const heat = detectNearbyHeatSource(state, pawn.x, pawn.y);
  const { windChillC, windChillMultiplier } = computeWindChill(ambientTempC, windSpeedKmh, isIndoors);

  const waterResist = getGarmentWaterResistance(pawn);
  let wetness = prev.wetness;
  let dryingRatePerSec = 0;
  let dryingSource: DryingSource = 'none';

  // Determine moisture gain vs drying rate
  const wadingWater = tile?.terrain === 'water';
  const snowyGroundOutdoors = !isIndoors && tile?.terrain === 'snow';

  let soakRatePerSec = 0;
  if (wadingWater) {
    soakRatePerSec = 8.5 * (1 - waterResist * 0.4);
  } else if (!isIndoors && precip.isPrecipitating) {
    const baseSoak = precip.kind === 'rain' ? 3.8 : 2.2; // Rain soaks faster than dry snow
    soakRatePerSec = baseSoak * precip.intensity * (1 - waterResist);
  } else if (snowyGroundOutdoors && ambientTempC <= 2) {
    soakRatePerSec = 0.35 * (1 - waterResist);
  }

  if (heat.source) {
    dryingSource = heat.source;
    // Campfire / heater / stove dries rapidly, especially indoors
    const baseDry = heat.source === 'campfire' ? 4.8 : heat.source === 'heater' ? 3.9 : 3.2;
    dryingRatePerSec = isIndoors ? baseDry : baseDry * 0.72;
  } else if (isIndoors) {
    dryingSource = 'indoors';
    const indoorTemp = Math.max(ambientTempC + 6, room?.hasHeat ? 20 : 12);
    dryingRatePerSec = indoorTemp >= 18 ? 1.8 : 1.15;
  } else if (!precip.isPrecipitating && !wadingWater && ambientTempC >= 12) {
    dryingSource = 'ambient_sun';
    const sunBoost = state.weather.type === 'heatwave' ? 2.4 : state.hour >= 8 && state.hour <= 17 ? 1.1 : 0.45;
    dryingRatePerSec = sunBoost * Math.max(0.4, (ambientTempC - 8) / 14);
  }

  const netDryPerSec = dryingRatePerSec - soakRatePerSec;
  if (stepDt > 0) {
    wetness = Math.max(0, Math.min(100, wetness - netDryPerSec * stepDt));
  }

  const clothingState = classifyWetness(wetness);
  let dryingTimerSeconds = 0;
  if (wetness > 5) {
    if (netDryPerSec > 0.05) {
      dryingTimerSeconds = Number(((wetness - 5) / netDryPerSec).toFixed(1));
    } else {
      dryingTimerSeconds = Infinity;
    }
  }

  // Wet clothes dramatically reduce insulation effectiveness
  const baseWarmthC = warmth(pawn);
  const insulationLossRatio = (wetness / 100) * (0.72 - waterResist * 0.35);
  const effectiveWarmthC = Number((baseWarmthC * Math.max(0.25, 1 - insulationLossRatio)).toFixed(1));

  // Wet evaporation chill penalty
  const wetEvapPenaltyC = (wetness / 100) * (isIndoors ? 3.5 : 8.5 * Math.min(1.5, windChillMultiplier));
  const localAirTempC = isIndoors
    ? Math.max(ambientTempC + 5, room?.hasHeat ? 20 : ambientTempC + 7) + heat.bonusTempC
    : ambientTempC + heat.bonusTempC;
  const perceivedTempC = Number(
    (localAirTempC + windChillC - wetEvapPenaltyC + effectiveWarmthC).toFixed(1)
  );

  // Hypothermia risk updates from perceived temp + windChillMultiplier + wetness
  let hypothermiaRisk = prev.hypothermiaRisk;
  if (stepDt > 0) {
    if (perceivedTempC < 6) {
      const coldDeficit = 6 - perceivedTempC;
      const wetFactor = 1 + (wetness / 100) * 0.9;
      const gainPerSec = coldDeficit * 0.011 * windChillMultiplier * wetFactor;
      hypothermiaRisk = Math.min(100, hypothermiaRisk + gainPerSec * stepDt);
    } else {
      // Recover warmth when perceived temp is comfortable or near fire/indoors
      const warmSurplus = Math.max(1, perceivedTempC - 6);
      const fireBonus = heat.source ? 2.1 : isIndoors ? 1.35 : 0.8;
      const recoveryPerSec = (0.35 + warmSurplus * 0.12) * fireBonus;
      hypothermiaRisk = Math.max(0, hypothermiaRisk - recoveryPerSec * stepDt);
    }
  }

  const next: PawnWeatherClothingState = {
    pawnId: pawn.id,
    wetness: Number(wetness.toFixed(1)),
    clothingState,
    dryingTimerSeconds,
    dryingRatePerSec: Number(Math.max(0, netDryPerSec).toFixed(2)),
    dryingSource,
    isIndoors,
    windChillC,
    windChillMultiplier,
    effectiveWarmthC,
    perceivedTempC,
    hypothermiaRisk: Number(hypothermiaRisk.toFixed(1)),
    hypothermiaStage: classifyHypothermia(hypothermiaRisk),
    lastUpdatedAt: state.gameTime,
  };
  ww.pawns[pawn.id] = next;
  return next;
}

export function stepWeatherWardrobe(
  state: GameState,
  dt: number
): WeatherWardrobeColonySummary {
  const ww = getWeatherWardrobeState(state);
  const aliveColony = state.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  const activeIds = new Set<string>();

  let wetCount = 0;
  let soakedCount = 0;
  let hypothermiaRiskCount = 0;
  let dryingCount = 0;
  let highestHypothermiaPawnId: string | null = null;
  let highestHypothermiaRisk = 0;

  for (const pawn of aliveColony) {
    activeIds.add(pawn.id);
    const st = stepPawnWeatherWardrobe(state, pawn, dt);
    if (st.clothingState === 'wet' || st.clothingState === 'soaked') wetCount++;
    if (st.clothingState === 'soaked') soakedCount++;
    if (st.hypothermiaRisk >= 30) hypothermiaRiskCount++;
    if (st.wetness > 5 && Number.isFinite(st.dryingTimerSeconds) && st.dryingRatePerSec > 0) {
      dryingCount++;
    }
    if (st.hypothermiaRisk > highestHypothermiaRisk) {
      highestHypothermiaRisk = st.hypothermiaRisk;
      highestHypothermiaPawnId = pawn.id;
    }
  }

  // Prune dead/removed pawn records
  for (const id of Object.keys(ww.pawns)) {
    if (!activeIds.has(id) && !state.pawns.some((p) => p.id === id && !p.dead)) {
      delete ww.pawns[id];
    }
  }

  const precip = getPrecipitationInfo(state);
  return {
    ambientTempC: getAmbientTemperature(state),
    windSpeedKmh: getWeatherWindSpeedKmh(state),
    isPrecipitating: precip.isPrecipitating,
    precipitationKind: precip.kind,
    wetCount,
    soakedCount,
    hypothermiaRiskCount,
    dryingCount,
    highestHypothermiaPawnId,
    highestHypothermiaRisk: Number(highestHypothermiaRisk.toFixed(1)),
  };
}

export function findNearestDryingSpot(state: GameState, pawn: Pawn): DryingSpot | null {
  const idx = getColonyIndex(state);
  const candidates: DryingSpot[] = [];

  const addStructures = (
    stType: 'campfire' | 'heater' | 'stove',
    rate: number
  ) => {
    const tiles = idx.structureTiles[stType];
    if (!tiles?.length) return;
    for (const t of tiles) {
      if (!t.structure || t.structure.hp <= 0 || t.fire) continue;
      if (!canColonyReach(state, pawn.x, pawn.y, t.x, t.y, true)) continue;
      const indoors = getRoomAt(state, t.x, t.y) !== null;
      const dist = Math.hypot(t.x + 0.5 - pawn.x, t.y + 0.5 - pawn.y);
      candidates.push({
        x: t.x,
        y: t.y,
        kind: stType,
        distance: Number(dist.toFixed(1)),
        dryingRatePerSec: indoors ? rate : Number((rate * 0.72).toFixed(2)),
      });
    }
  };

  addStructures('campfire', 4.8);
  addStructures('heater', 3.9);
  addStructures('stove', 3.2);

  // Also consider any reachable enclosed room interior tile if no heat source exists
  if (candidates.length === 0) {
    const w = idx.width;
    const h = idx.height;
    let bestIndoor: DryingSpot | null = null;
    for (let y = 1; y < h - 1; y++) {
      for (let x = 1; x < w - 1; x++) {
        if (idx.roomGrid[y * w + x] <= 0) continue;
        const tile = state.tiles[y][x];
        if (tile.fire) continue;
        const dist = Math.hypot(x + 0.5 - pawn.x, y + 0.5 - pawn.y);
        if (bestIndoor && dist >= bestIndoor.distance) continue;
        if (!canColonyReach(state, pawn.x, pawn.y, x, y, false)) continue;
        bestIndoor = {
          x,
          y,
          kind: 'indoors',
          distance: Number(dist.toFixed(1)),
          dryingRatePerSec: 1.5,
        };
      }
    }
    if (bestIndoor) candidates.push(bestIndoor);
  }

  if (candidates.length === 0) return null;
  candidates.sort(
    (a, b) => b.dryingRatePerSec - a.dryingRatePerSec * 0.9 - (a.distance - b.distance) * 0.08
  );
  // Prefer highest drying rate with reasonable proximity
  candidates.sort((a, b) => {
    const scoreA = a.dryingRatePerSec * 4 - a.distance * 0.35;
    const scoreB = b.dryingRatePerSec * 4 - b.distance * 0.35;
    return scoreB - scoreA;
  });
  return candidates[0];
}

export function evaluateOutdoorTaskSafety(
  state: GameState,
  pawn: Pawn,
  jobType: PawnJob['type'],
  targetPoint?: Point
): OutdoorTaskSafetyDecision {
  const weatherState = stepPawnWeatherWardrobe(state, pawn, 0);
  const targetIndoors = targetPoint
    ? getRoomAt(state, targetPoint.x, targetPoint.y) !== null
    : INDOOR_SAFE_JOB_TYPES.has(jobType);
  const isOutdoorJob = !targetIndoors && (OUTDOOR_JOB_TYPES.has(jobType) || !INDOOR_SAFE_JOB_TYPES.has(jobType));

  if (!isOutdoorJob) {
    return {
      pawnId: pawn.id,
      jobType,
      isOutdoorJob: false,
      allowed: true,
      scoreMultiplier: weatherState.wetness >= 45 || weatherState.hypothermiaRisk >= 30 ? 1.25 : 1.0,
      shouldSeekDrying: weatherState.hypothermiaRisk >= 75,
      recommendedAction: weatherState.hypothermiaRisk >= 75 ? 'emergency_warmup' : 'proceed',
      recommendedSpot: weatherState.hypothermiaRisk >= 75 ? findNearestDryingSpot(state, pawn) : null,
      clothingState: weatherState.clothingState,
      hypothermiaRisk: weatherState.hypothermiaRisk,
      windChillMultiplier: weatherState.windChillMultiplier,
      reason: 'Indoor task shields colonist from rain/snow and wind chill.',
    };
  }

  const precip = getPrecipitationInfo(state);
  const ambient = getAmbientTemperature(state);
  const severeCold = ambient <= 2 || weatherState.perceivedTempC <= 0;

  // Emergency hypothermia block
  if (weatherState.hypothermiaRisk >= 55) {
    const spot = findNearestDryingSpot(state, pawn);
    return {
      pawnId: pawn.id,
      jobType,
      isOutdoorJob: true,
      allowed: false,
      scoreMultiplier: 0,
      shouldSeekDrying: true,
      recommendedAction: 'emergency_warmup',
      recommendedSpot: spot,
      clothingState: weatherState.clothingState,
      hypothermiaRisk: weatherState.hypothermiaRisk,
      windChillMultiplier: weatherState.windChillMultiplier,
      reason: `${pawn.name} faces ${weatherState.hypothermiaStage} (${Math.round(weatherState.hypothermiaRisk)}%) in ${weatherState.clothingState} clothes — must warm up and dry off first.`,
    };
  }

  // Soaked in rain/cold or wet + freezing wind chill -> defer outdoor task to dry by fire/indoors
  if (
    (weatherState.clothingState === 'soaked' && (severeCold || precip.isPrecipitating)) ||
    (weatherState.clothingState === 'wet' && weatherState.hypothermiaRisk >= 30)
  ) {
    const spot = findNearestDryingSpot(state, pawn);
    return {
      pawnId: pawn.id,
      jobType,
      isOutdoorJob: true,
      allowed: false,
      scoreMultiplier: 0.1,
      shouldSeekDrying: true,
      recommendedAction: 'seek_fire_or_indoors',
      recommendedSpot: spot,
      clothingState: weatherState.clothingState,
      hypothermiaRisk: weatherState.hypothermiaRisk,
      windChillMultiplier: weatherState.windChillMultiplier,
      reason: `${pawn.name}'s clothes are ${weatherState.clothingState} (wind chill ×${weatherState.windChillMultiplier}) — seek ${spot?.kind ?? 'shelter'} to dry before outdoor ${jobType}.`,
    };
  }

  // Damp or shivering -> allow short shift with reduced priority score
  if (weatherState.clothingState === 'wet' || weatherState.clothingState === 'damp' || weatherState.hypothermiaRisk >= 15) {
    const penalty =
      (weatherState.wetness / 100) * 0.45 +
      (weatherState.hypothermiaRisk / 100) * 0.55 +
      (precip.isPrecipitating ? 0.15 : 0);
    const mult = Number(Math.max(0.25, Math.min(0.95, 1 - penalty)).toFixed(2));
    return {
      pawnId: pawn.id,
      jobType,
      isOutdoorJob: true,
      allowed: true,
      scoreMultiplier: mult,
      shouldSeekDrying: weatherState.clothingState === 'wet',
      recommendedAction: 'shorten_shift',
      recommendedSpot: weatherState.clothingState === 'wet' ? findNearestDryingSpot(state, pawn) : null,
      clothingState: weatherState.clothingState,
      hypothermiaRisk: weatherState.hypothermiaRisk,
      windChillMultiplier: weatherState.windChillMultiplier,
      reason: `${pawn.name} is ${weatherState.clothingState} (perceived ${weatherState.perceivedTempC}°C, wind chill ×${weatherState.windChillMultiplier}) — outdoor shift shortened.`,
    };
  }

  return {
    pawnId: pawn.id,
    jobType,
    isOutdoorJob: true,
    allowed: true,
    scoreMultiplier: precip.isPrecipitating ? 0.85 : 1.0,
    shouldSeekDrying: false,
    recommendedAction: 'proceed',
    recommendedSpot: null,
    clothingState: weatherState.clothingState,
    hypothermiaRisk: weatherState.hypothermiaRisk,
    windChillMultiplier: weatherState.windChillMultiplier,
    reason: 'Clothing is dry and thermal conditions are safe for outdoor work.',
  };
}

export function serializeWeatherWardrobe(state: GameState): string {
  const ww = getWeatherWardrobeState(state);
  return JSON.stringify({
    version: 1,
    windSpeedKmhOverride: ww.windSpeedKmhOverride ?? null,
    pawns: ww.pawns,
  });
}

export function deserializeWeatherWardrobe(raw: unknown): WeatherWardrobeState {
  if (typeof raw === 'string') {
    try {
      return deserializeWeatherWardrobe(JSON.parse(raw));
    } catch {
      return createWeatherWardrobeState();
    }
  }
  if (!raw || typeof raw !== 'object') return createWeatherWardrobeState();
  const obj = raw as Partial<WeatherWardrobeState>;
  const out = createWeatherWardrobeState();
  if (typeof obj.windSpeedKmhOverride === 'number' && Number.isFinite(obj.windSpeedKmhOverride)) {
    out.windSpeedKmhOverride = Math.max(0, Math.min(120, obj.windSpeedKmhOverride));
  }
  if (obj.pawns && typeof obj.pawns === 'object') {
    for (const [id, rec] of Object.entries(obj.pawns)) {
      if (!rec || typeof rec !== 'object') continue;
      const wetness =
        typeof rec.wetness === 'number' && Number.isFinite(rec.wetness)
          ? Math.max(0, Math.min(100, rec.wetness))
          : 0;
      const risk =
        typeof rec.hypothermiaRisk === 'number' && Number.isFinite(rec.hypothermiaRisk)
          ? Math.max(0, Math.min(100, rec.hypothermiaRisk))
          : 0;
      out.pawns[id] = {
        pawnId: typeof rec.pawnId === 'string' ? rec.pawnId : id,
        wetness,
        clothingState: classifyWetness(wetness),
        dryingTimerSeconds:
          typeof rec.dryingTimerSeconds === 'number' && rec.dryingTimerSeconds >= 0
            ? rec.dryingTimerSeconds
            : wetness > 5
              ? Infinity
              : 0,
        dryingRatePerSec:
          typeof rec.dryingRatePerSec === 'number' && Number.isFinite(rec.dryingRatePerSec)
            ? Math.max(0, rec.dryingRatePerSec)
            : 0,
        dryingSource:
          rec.dryingSource === 'ambient_sun' ||
          rec.dryingSource === 'indoors' ||
          rec.dryingSource === 'campfire' ||
          rec.dryingSource === 'heater' ||
          rec.dryingSource === 'stove'
            ? rec.dryingSource
            : 'none',
        isIndoors: Boolean(rec.isIndoors),
        windChillC: typeof rec.windChillC === 'number' && Number.isFinite(rec.windChillC) ? rec.windChillC : 0,
        windChillMultiplier:
          typeof rec.windChillMultiplier === 'number' && Number.isFinite(rec.windChillMultiplier)
            ? Math.max(1, rec.windChillMultiplier)
            : 1,
        effectiveWarmthC:
          typeof rec.effectiveWarmthC === 'number' && Number.isFinite(rec.effectiveWarmthC)
            ? rec.effectiveWarmthC
            : 0,
        perceivedTempC:
          typeof rec.perceivedTempC === 'number' && Number.isFinite(rec.perceivedTempC)
            ? rec.perceivedTempC
            : 15,
        hypothermiaRisk: risk,
        hypothermiaStage: classifyHypothermia(risk),
        lastUpdatedAt:
          typeof rec.lastUpdatedAt === 'number' && Number.isFinite(rec.lastUpdatedAt)
            ? rec.lastUpdatedAt
            : 0,
      };
    }
  }
  return out;
}

export function restoreWeatherWardrobe(state: GameState, raw: unknown): WeatherWardrobeState {
  const restored = deserializeWeatherWardrobe(raw);
  state.weatherWardrobe = restored;
  return restored;
}
