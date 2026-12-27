import { availableForAssignment, isAtCamp } from '../character/journey';
import { clothStock, warmth } from '../character/wardrobe';
import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { SECONDS_PER_DAY, WEAPONS } from '../constants';
import { getAmbientTemperature } from '../engine';
import {
  cropOf,
  cropPlan,
  cropYield,
  crops,
  ediblePlant,
  fieldGrowth,
  fieldSoil,
  foodYield,
  irrigationBoost,
} from '../fieldCrops';
import { readyToHarvest } from '../harvest';
import { canColonyReach } from '../pathfinding';
import { mealHeld } from '../story/campLife';
import type {
  BiomeType,
  GameState,
  Pawn,
  PawnJob,
  RoleType,
  SeasonType,
  SkillKey,
  Tile,
} from '../types';
import { hasStorage } from '../zones';
import { canWorkHere } from './fieldSense';
import { handsFreeActive } from './living';
import { recovering, urgentPatient } from './rescue';
import { weaponQueue } from './weaponOrders';

export type ColdRiskLevel = 'none' | 'moderate' | 'severe';

export interface CapableWorkerSummary {
  pawnId: string;
  name: string;
  roles: RoleType[];
  bestRole: RoleType | null;
  hpRatio: number;
  rest: number;
  food: number;
  busy: boolean;
  currentJob: PawnJob['type'];
}

export interface ColonyForecast {
  timestamp: number;
  day: number;
  season: SeasonType;
  biome: BiomeType;
  ambientTemp: number;
  population: {
    totalAtCamp: number;
    returningSoon: number;
    downed: number;
    capableWorkers: number;
    roles: Record<RoleType, number>;
  };
  effectiveStock: {
    meal: number;
    raw_food: number;
    wood: number;
    steel: number;
    stone: number;
    medicine: number;
    fiber: number;
    cloth: number;
  };
  reservedStock: {
    meal: number;
    wood: number;
    steel: number;
    medicine: number;
    explanation: string[];
  };
  consumptionRate: {
    mealsPerDay: number;
    rawFoodPerMeal: number;
    daysOfFoodLeft: number;
    woodPerDayEstimate: number;
  };
  harvestForecast: {
    ripeFoodYield: number;
    growingFoodYieldNextDay: number;
    ripeFiberYield: number;
    ripeMedicineYield: number;
    nextHarvestEtaSec: number;
    sowableTiles: number;
  };
  seasonalPressure: {
    season: SeasonType;
    coldRisk: ColdRiskLevel;
    winterFreezeActive: boolean;
    foodUrgency: number;
    fuelUrgency: number;
    shelterUrgency: number;
    medicalUrgency: number;
    threatPressure: number;
  };
  capableWorkers: CapableWorkerSummary[];
  failedTaskSignals: {
    blockedBlueprints: number;
    blockedMines: number;
    blockedChops: number;
    unstoredGroundItems: number;
    exposedBeds: number;
  };
}

export interface OptimizerTask {
  id: string;
  kind: PawnJob['type'];
  role: RoleType;
  label: string;
  x: number;
  y: number;
  urgency: number;
  maxWorkers: number;
  risk: number;
  diminishingFactor: number;
  requiredSkill: SkillKey;
}

export interface WorkerAssignment {
  pawnId: string;
  pawnName: string;
  taskId: string;
  taskKind: PawnJob['type'];
  taskLabel: string;
  score: number;
  travelCost: number;
  skillFit: number;
  riskPenalty: number;
  marginalGain: number;
  backupWorkerId?: string;
  backupWorkerName?: string;
  reason: string;
}

export interface ColonyAssignmentPlan {
  workerCount: number;
  boundedCap: number;
  assignments: WorkerAssignment[];
  unassignedWorkerIds: string[];
  totalScore: number;
  evaluationCount: number;
  durationMs: number;
  forecast: ColonyForecast;
}

export interface OptimizerOptions {
  maxWorkers?: number;
  maxTasks?: number;
  maxSwapIterations?: number;
  checkReachability?: boolean;
  tasks?: OptimizerTask[];
  workers?: Pawn[];
}

const ALL_ROLES: readonly RoleType[] = [
  'builder',
  'miner',
  'grower',
  'cook',
  'doctor',
  'hauler',
  'researcher',
];

const ROLE_TO_SKILL: Record<RoleType, SkillKey> = {
  builder: 'construction',
  miner: 'mining',
  grower: 'growing',
  cook: 'cooking',
  doctor: 'medical',
  hauler: 'construction',
  researcher: 'intellectual',
};

interface ForecastCacheEntry {
  gridVersion: number;
  bucket: number;
  day: number;
  season: SeasonType;
  pawnSig: string;
  resourceSig: string;
  forecast: ColonyForecast;
}

const forecastCache = new WeakMap<GameState, ForecastCacheEntry>();

function rolePriorityOf(p: Pawn, role: RoleType): number {
  if (!p.roles[role]) return 0;
  const prio = p.priorities?.[role];
  return prio === undefined ? 2 : prio;
}

function isCapableWorker(s: GameState, p: Pawn): boolean {
  return (
    availableForAssignment(s, p) &&
    !p.drafted &&
    p.mentalBreakUntil <= s.gameTime &&
    p.bleeding <= 0.05 &&
    p.hp >= p.maxHp * 0.45 &&
    !recovering(s, p)
  );
}

function isThreatHostile(p: Pawn): boolean {
  return (
    (p.faction === 'raider' || p.faction === 'animal') &&
    !p.dead &&
    !p.downed &&
    !p.fleeing &&
    isAtCamp(p)
  );
}

function daylightSecondsRemaining(hour: number): number {
  const dayStart = 6;
  const dayEnd = 20;
  const clampedStart = Math.max(dayStart, Math.min(dayEnd, hour));
  const remHoursToday = Math.max(0, dayEnd - clampedStart);
  const fullDaylightHours = dayEnd - dayStart;
  return ((remHoursToday + fullDaylightHours * 0.5) * SECONDS_PER_DAY) / 24;
}

function tileReachableFromAny(s: GameState, workers: Pawn[], t: Tile): boolean {
  if (!workers.length) return false;
  for (let i = 0; i < Math.min(3, workers.length); i++) {
    if (canWorkHere(s, workers[i], t)) return true;
  }
  return false;
}

/**
 * RF-166: Unified Colony Forecast.
 * Reuses getColonyIndex(state) — zero full-map scans per frame — and computes
 * effective stock, reserved stock, consumption rate, harvest forecast, seasonal
 * pressure, capable workers, and blocked-task signals in a pure, read-only pass.
 */
export function computeColonyForecast(state: GameState): ColonyForecast {
  const idx = getColonyIndex(state);
  const season: SeasonType = state.season ?? 'spring';
  const bucket = Math.floor(state.gameTime * 2);
  const cached = forecastCache.get(state);
  const resourceSig = [
    Math.floor(state.resources.meal),
    Math.floor(state.resources.raw_food),
    Math.floor(state.resources.wood),
    Math.floor(state.resources.steel),
    Math.floor(state.resources.stone),
    Math.floor(state.resources.medicine),
    state.wardrobe?.fiber ?? 0,
    state.wardrobe?.cloth ?? 0,
    state.weaponOrders?.items?.length ?? 0,
    state.groundItems.length,
  ].join(',');
  const pawnSig = state.pawns
    .map((p) => `${p.id}:${p.dead ? 1 : 0}${p.downed ? 1 : 0}${p.drafted ? 1 : 0}${p.job.type}`)
    .join('|');

  if (
    cached &&
    cached.gridVersion === idx.gridVersion &&
    cached.bucket === bucket &&
    cached.day === state.day &&
    cached.season === season &&
    cached.resourceSig === resourceSig &&
    cached.pawnSig === pawnSig
  ) {
    return cached.forecast;
  }

  const ambientTemp = getAmbientTemperature(state);
  const campColonists = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && isAtCamp(p)
  );
  const downedCount = campColonists.filter((p) => p.downed).length;
  const returningIds = new Set<string>();
  for (const trip of state.activeExpeditions ?? []) {
    if (trip.status !== 'returning') continue;
    if (trip.returnsAt - state.gameTime <= SECONDS_PER_DAY * 0.5) {
      for (const id of trip.pawnIds) {
        if (state.pawns.some((p) => p.id === id && !p.dead && p.faction === 'colony')) {
          returningIds.add(id);
        }
      }
    }
  }

  const roleCounts: Record<RoleType, number> = {
    builder: 0,
    miner: 0,
    grower: 0,
    cook: 0,
    doctor: 0,
    hauler: 0,
    researcher: 0,
  };

  const capableWorkers: CapableWorkerSummary[] = [];
  const sampleWorkers: Pawn[] = [];

  for (const p of campColonists) {
    if (!isCapableWorker(state, p)) continue;
    sampleWorkers.push(p);
    const enabledRoles: RoleType[] = [];
    let bestRole: RoleType | null = null;
    let bestScore = -Infinity;
    for (const r of ALL_ROLES) {
      const prio = rolePriorityOf(p, r);
      if (prio > 0) {
        roleCounts[r]++;
        enabledRoles.push(r);
        const fit = (5 - prio) * 10 + p.skills[ROLE_TO_SKILL[r]];
        if (fit > bestScore) {
          bestScore = fit;
          bestRole = r;
        }
      }
    }
    capableWorkers.push({
      pawnId: p.id,
      name: p.name,
      roles: enabledRoles,
      bestRole,
      hpRatio: Number((p.hp / Math.max(1, p.maxHp)).toFixed(2)),
      rest: Math.round(p.rest),
      food: Math.round(p.food),
      busy: p.job.type !== 'idle',
      currentJob: p.job.type,
    });
  }

  // Reserved stock calculation (orders, supper holds, emergency medicine, policy wood reserve)
  const reservedMeal = mealHeld(state);
  const policyWoodReserve = Math.max(0, state.autonomy?.policy.reserve ?? 0);
  let orderWood = 0;
  let orderSteel = 0;
  for (const order of weaponQueue(state)) {
    const cost = WEAPONS[order.weapon].craftCost;
    if (cost?.wood) orderWood += cost.wood;
    if (cost?.steel) orderSteel += cost.steel;
  }
  const reservedWood = policyWoodReserve + orderWood;
  const reservedSteel = orderSteel;
  const reservedMedicine = Math.min(
    Math.floor(state.resources.medicine),
    state.defense ? Math.max(1, state.defense.limit - state.defense.spent) : 1
  );

  const reserveNotes: string[] = [];
  if (reservedMeal > 0) reserveNotes.push(`${reservedMeal} meal held for camp supper`);
  if (policyWoodReserve > 0) reserveNotes.push(`${policyWoodReserve} wood policy floor`);
  if (orderWood > 0 || orderSteel > 0) {
    reserveNotes.push(`weapon queue reserves ${orderWood} wood / ${orderSteel} steel`);
  }
  if (reservedMedicine > 0) reserveNotes.push(`${reservedMedicine} medicine emergency reserve`);

  const cloth = clothStock(state);
  const effectiveStock = {
    meal: Math.max(0, Math.floor(state.resources.meal) - reservedMeal),
    raw_food: Math.max(0, Math.floor(state.resources.raw_food)),
    wood: Math.max(0, Math.floor(state.resources.wood) - reservedWood),
    steel: Math.max(0, Math.floor(state.resources.steel) - reservedSteel),
    stone: Math.max(0, Math.floor(state.resources.stone)),
    medicine: Math.max(0, Math.floor(state.resources.medicine) - reservedMedicine),
    fiber: cloth.fiber,
    cloth: cloth.cloth,
  };

  // Consumption estimates
  const mouths = Math.max(1, campColonists.length + returningIds.size * 0.5);
  const extraPantry = state.pantry?.extra ?? 0;
  const mealsPerDay = Number((mouths * 2 + extraPantry * 0.5).toFixed(2));
  const rawFoodPerMeal = handsFreeActive(state) ? 2 : 3;
  const totalMealEquiv = effectiveStock.meal + effectiveStock.raw_food / rawFoodPerMeal;
  const daysOfFoodLeft = Number((totalMealEquiv / Math.max(0.5, mealsPerDay)).toFixed(2));

  const firesAndTorches =
    (idx.structureCounts.campfire ?? 0) + (idx.structureCounts.torch ?? 0);
  const winterWoodMult = state.season === 'winter' ? 1.8 : ambientTemp < 8 ? 1.35 : 1;
  const woodPerDayEstimate = Number(
    (Math.max(4, firesAndTorches * 5 + campColonists.length * 2) * winterWoodMult).toFixed(1)
  );

  // Harvest forecast strictly from ColonyIndex lists (zero full-map scan)
  let ripeFoodYield = 0;
  let growingFoodYieldNextDay = 0;
  let ripeFiberYield = 0;
  let ripeMedicineYield = 0;
  let nextHarvestEtaSec = Infinity;
  const winterFreezeActive = state.season === 'winter' || ambientTemp <= 0;
  const daylightWindow = winterFreezeActive ? 0 : daylightSecondsRemaining(state.hour);
  const seenTileKeys = new Set<number>();

  const inspectCropTile = (t: Tile) => {
    const key = t.y * idx.width + t.x;
    if (seenTileKeys.has(key) || t.fire) return;
    seenTileKeys.add(key);

    if (t.natural === 'crop_rice') {
      const variety = cropOf(t);
      const spec = crops[variety];
      if (t.cropGrowth >= 1) {
        nextHarvestEtaSec = 0;
        if (spec.product === 'food') {
          ripeFoodYield += foodYield(state, t);
          if (spec.straw) ripeFiberYield += spec.straw;
        } else if (spec.product === 'fiber') {
          ripeFiberYield += cropYield(state, variety);
        } else if (spec.product === 'medicine') {
          ripeMedicineYield += cropYield(state, variety);
        }
      } else if (!winterFreezeActive && daylightWindow > 0) {
        const boost = irrigationBoost(state, t, idx.structureTiles.irrigator);
        const rate = fieldGrowth(t, 1, boost);
        if (rate > 0) {
          const eta = Math.max(0, 1 - t.cropGrowth) / rate;
          if (eta < nextHarvestEtaSec) nextHarvestEtaSec = eta;
          if (eta <= daylightWindow && ediblePlant(t)) {
            growingFoodYieldNextDay += foodYield(state, t);
          }
        }
      }
    } else if (t.natural === 'berry_bush' && readyToHarvest(t)) {
      nextHarvestEtaSec = 0;
      ripeFoodYield += foodYield(state, t);
    }
  };

  for (const t of idx.harvestTiles) inspectCropTile(t);
  for (const t of idx.designations.harvest) inspectCropTile(t);
  // Count up to 16 nearby berry bushes as wild forage potential without scanning map
  for (let i = 0; i < Math.min(16, idx.berryTiles.length); i++) {
    inspectCropTile(idx.berryTiles[i]);
  }

  let sowableTiles = 0;
  if (!winterFreezeActive) {
    for (const t of idx.growTiles) {
      if (
        t.natural === 'none' &&
        !t.structure &&
        !t.blueprint &&
        fieldSoil(t.terrain, cropPlan(t))
      ) {
        sowableTiles++;
      }
    }
  }

  // Seasonal & operational pressures (0..100)
  const coldRisk: ColdRiskLevel =
    ambientTemp <= 2 || (state.season === 'winter' && idx.heatTiles.length === 0)
      ? 'severe'
      : ambientTemp <= 9 || state.season === 'autumn' || state.biome === 'tundra'
        ? 'moderate'
        : 'none';

  const foodUrgency = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        daysOfFoodLeft < 0.5
          ? 98
          : daysOfFoodLeft < 1.2
            ? 82
            : daysOfFoodLeft < 2.2
              ? 55
              : daysOfFoodLeft < 3.5
                ? 28
                : 8
      ) + (winterFreezeActive && daysOfFoodLeft < 2.5 ? 12 : 0)
    )
  );

  const fuelUrgency = Math.min(
    100,
    Math.max(
      0,
      Math.round(
        (effectiveStock.wood < woodPerDayEstimate * 0.5
          ? 85
          : effectiveStock.wood < woodPerDayEstimate * 1.5
            ? 50
            : 15) + (coldRisk === 'severe' ? 15 : coldRisk === 'moderate' ? 8 : 0)
      )
    )
  );

  const bedGap = Math.max(0, campColonists.length - idx.shelteredBeds);
  const shelterUrgency = Math.min(
    100,
    Math.round(
      bedGap * 28 +
        idx.exposedBedCoords.length * 14 +
        (coldRisk === 'severe' && bedGap > 0 ? 22 : 0)
    )
  );

  const urgentPatients = campColonists.filter(urgentPatient).length;
  const bleedingCount = campColonists.filter((p) => p.bleeding > 0.05).length;
  const medicalUrgency = Math.min(
    100,
    urgentPatients * 55 + bleedingCount * 25 + downedCount * 35
  );

  const hostiles = state.pawns.filter(isThreatHostile).length;
  const threatPressure = Math.min(
    100,
    hostiles * 35 + idx.fireTiles.length * 25 + (state.defense ? 20 : 0)
  );

  // Blocked / failed task signals (bounded checks on indexed tiles only)
  const blockedBlueprints = idx.blueprints.filter(
    (t) => !tileReachableFromAny(state, sampleWorkers, t)
  ).length;
  const blockedMines = idx.designations.mine.filter(
    (t) => !tileReachableFromAny(state, sampleWorkers, t)
  ).length;
  const blockedChops = idx.designations.chop.filter(
    (t) => !tileReachableFromAny(state, sampleWorkers, t)
  ).length;
  const unstoredGroundItems = state.groundItems.filter((gi) => {
    const tile = state.tiles[Math.floor(gi.y)]?.[Math.floor(gi.x)];
    return Boolean(tile && tile.zone !== 'stockpile' && hasStorage(state, gi));
  }).length;

  const forecast: ColonyForecast = {
    timestamp: state.gameTime,
    day: state.day,
    season,
    biome: state.biome,
    ambientTemp: Number(ambientTemp.toFixed(1)),
    population: {
      totalAtCamp: campColonists.length,
      returningSoon: returningIds.size,
      downed: downedCount,
      capableWorkers: capableWorkers.length,
      roles: roleCounts,
    },
    effectiveStock,
    reservedStock: {
      meal: reservedMeal,
      wood: reservedWood,
      steel: reservedSteel,
      medicine: reservedMedicine,
      explanation: reserveNotes,
    },
    consumptionRate: {
      mealsPerDay,
      rawFoodPerMeal,
      daysOfFoodLeft,
      woodPerDayEstimate,
    },
    harvestForecast: {
      ripeFoodYield,
      growingFoodYieldNextDay,
      ripeFiberYield,
      ripeMedicineYield,
      nextHarvestEtaSec: Number.isFinite(nextHarvestEtaSec)
        ? Number(nextHarvestEtaSec.toFixed(1))
        : Infinity,
      sowableTiles,
    },
    seasonalPressure: {
      season,
      coldRisk,
      winterFreezeActive,
      foodUrgency,
      fuelUrgency,
      shelterUrgency,
      medicalUrgency,
      threatPressure,
    },
    capableWorkers,
    failedTaskSignals: {
      blockedBlueprints,
      blockedMines,
      blockedChops,
      unstoredGroundItems,
      exposedBeds: idx.exposedBedCoords.length,
    },
  };

  forecastCache.set(state, {
    gridVersion: idx.gridVersion,
    bucket,
    day: state.day,
    season,
    pawnSig,
    resourceSig,
    forecast,
  });

  return forecast;
}

export const buildColonyForecast = computeColonyForecast;

function buildDefaultTasks(state: GameState, forecast: ColonyForecast): OptimizerTask[] {
  const idx = getColonyIndex(state);
  const tasks: OptimizerTask[] = [];
  const hostiles = state.pawns.filter(isThreatHostile);

  const siteRisk = (x: number, y: number): number => {
    let risk = 0;
    const t = state.tiles[Math.floor(y)]?.[Math.floor(x)];
    if (t?.fire) risk += 18;
    for (const h of hostiles) {
      const d = Math.hypot(h.x - x, h.y - y);
      const w = WEAPONS[h.weapon];
      const reach = w.melee ? 3.5 : w.range + 1.5;
      if (d <= reach) risk += 35;
      else if (d <= reach + 4) risk += 12;
    }
    return risk;
  };

  if (idx.fireTiles.length > 0) {
    const f = idx.fireTiles[0];
    tasks.push({
      id: `fire-${f.x}-${f.y}`,
      kind: 'firefight',
      role: 'builder',
      label: 'Extinguish fire',
      x: f.x + 0.5,
      y: f.y + 0.5,
      urgency: 112,
      maxWorkers: Math.min(4, idx.fireTiles.length),
      risk: 8,
      diminishingFactor: 0.85,
      requiredSkill: 'construction',
    });
  }

  const patients = state.pawns.filter(
    (p) =>
      p.faction === 'colony' &&
      !p.dead &&
      isAtCamp(p) &&
      !recovering(state, p) &&
      (p.downed || p.bleeding > 0.05 || (p.illness && p.illness.severity > 0.15))
  );
  for (const pt of patients.slice(0, 4)) {
    tasks.push({
      id: `care-${pt.id}`,
      kind: pt.downed ? 'rescue' : 'tend',
      role: 'doctor',
      label: pt.downed ? `Rescue ${pt.name}` : `Tend ${pt.name}`,
      x: pt.x,
      y: pt.y,
      urgency: urgentPatient(pt) ? 120 : 84,
      maxWorkers: 1,
      risk: siteRisk(pt.x, pt.y),
      diminishingFactor: 0,
      requiredSkill: 'medical',
    });
  }

  const kitchens = [...(idx.structureTiles.stove ?? []), ...(idx.structureTiles.campfire ?? [])].filter(
    (t) => !t.fire && t.designation !== 'deconstruct'
  );
  if (
    kitchens.length > 0 &&
    forecast.effectiveStock.raw_food >= forecast.consumptionRate.rawFoodPerMeal &&
    forecast.effectiveStock.meal < Math.max(8, forecast.population.totalAtCamp * 5)
  ) {
    const k = kitchens[0];
    tasks.push({
      id: `cook-${k.x}-${k.y}`,
      kind: 'cook',
      role: 'cook',
      label: 'Cook meals',
      x: k.x + 0.5,
      y: k.y + 0.5,
      urgency: 56 + Math.round(forecast.seasonalPressure.foodUrgency * 0.4),
      maxWorkers: Math.min(2, kitchens.length),
      risk: siteRisk(k.x + 0.5, k.y + 0.5),
      diminishingFactor: 0.72,
      requiredSkill: 'cooking',
    });
  }

  const ripe = [
    ...idx.designations.harvest.filter(readyToHarvest),
    ...idx.harvestTiles.filter((t) => t.natural === 'crop_rice' && t.cropGrowth >= 1),
  ];
  if (ripe.length > 0) {
    const r = ripe[0];
    tasks.push({
      id: `harvest-${r.x}-${r.y}`,
      kind: 'harvest',
      role: 'grower',
      label: 'Harvest crops',
      x: r.x + 0.5,
      y: r.y + 0.5,
      urgency: 54 + Math.round(forecast.seasonalPressure.foodUrgency * 0.38),
      maxWorkers: Math.min(4, Math.max(1, Math.ceil(ripe.length / 3))),
      risk: siteRisk(r.x + 0.5, r.y + 0.5),
      diminishingFactor: 0.78,
      requiredSkill: 'growing',
    });
  }

  if (idx.blueprints.length > 0) {
    const bp = idx.blueprints[0];
    tasks.push({
      id: `build-${bp.x}-${bp.y}`,
      kind: 'build',
      role: 'builder',
      label: 'Construct blueprints',
      x: bp.x + 0.5,
      y: bp.y + 0.5,
      urgency: 58 + Math.round(forecast.seasonalPressure.shelterUrgency * 0.25),
      maxWorkers: Math.min(4, idx.blueprints.length),
      risk: siteRisk(bp.x + 0.5, bp.y + 0.5),
      diminishingFactor: 0.76,
      requiredSkill: 'construction',
    });
  }

  if (idx.designations.chop.length > 0) {
    const c = idx.designations.chop[0];
    tasks.push({
      id: `chop-${c.x}-${c.y}`,
      kind: 'chop',
      role: 'grower',
      label: 'Chop timber',
      x: c.x + 0.5,
      y: c.y + 0.5,
      urgency: 48 + Math.round(forecast.seasonalPressure.fuelUrgency * 0.3),
      maxWorkers: Math.min(3, idx.designations.chop.length),
      risk: siteRisk(c.x + 0.5, c.y + 0.5),
      diminishingFactor: 0.75,
      requiredSkill: 'growing',
    });
  }

  if (idx.designations.mine.length > 0) {
    const m = idx.designations.mine[0];
    tasks.push({
      id: `mine-${m.x}-${m.y}`,
      kind: 'mine',
      role: 'miner',
      label: 'Mine ore & stone',
      x: m.x + 0.5,
      y: m.y + 0.5,
      urgency: 50,
      maxWorkers: Math.min(3, idx.designations.mine.length),
      risk: siteRisk(m.x + 0.5, m.y + 0.5),
      diminishingFactor: 0.75,
      requiredSkill: 'mining',
    });
  }

  if (forecast.harvestForecast.sowableTiles > 0 && !forecast.seasonalPressure.winterFreezeActive) {
    const sTile = idx.growTiles.find(
      (t) => t.natural === 'none' && !t.structure && !t.blueprint
    );
    if (sTile) {
      tasks.push({
        id: `sow-${sTile.x}-${sTile.y}`,
        kind: 'sow',
        role: 'grower',
        label: 'Sow fields',
        x: sTile.x + 0.5,
        y: sTile.y + 0.5,
        urgency: 46 + Math.round(forecast.seasonalPressure.foodUrgency * 0.2),
        maxWorkers: Math.min(3, Math.ceil(forecast.harvestForecast.sowableTiles / 4)),
        risk: siteRisk(sTile.x + 0.5, sTile.y + 0.5),
        diminishingFactor: 0.74,
        requiredSkill: 'growing',
      });
    }
  }

  const desks = (idx.structureTiles.research_bench ?? []).filter(
    (t) => !t.fire && t.designation !== 'deconstruct'
  );
  if (
    desks.length > 0 &&
    state.research.activeTech &&
    !state.research.unlocked[state.research.activeTech]
  ) {
    const d = desks[0];
    tasks.push({
      id: `research-${d.x}-${d.y}`,
      kind: 'research',
      role: 'researcher',
      label: 'Research technology',
      x: d.x + 0.5,
      y: d.y + 0.5,
      urgency: 48,
      maxWorkers: desks.length,
      risk: siteRisk(d.x + 0.5, d.y + 0.5),
      diminishingFactor: 0.82,
      requiredSkill: 'intellectual',
    });
  }

  if (forecast.failedTaskSignals.unstoredGroundItems > 0 && idx.stockpileTiles.length > 0) {
    const gi = state.groundItems[0];
    tasks.push({
      id: `haul-${gi.id}`,
      kind: 'haul',
      role: 'hauler',
      label: 'Haul loose stock',
      x: gi.x,
      y: gi.y,
      urgency: 44,
      maxWorkers: Math.min(3, forecast.failedTaskSignals.unstoredGroundItems),
      risk: siteRisk(gi.x, gi.y),
      diminishingFactor: 0.7,
      requiredSkill: 'construction',
    });
  }

  return tasks;
}

/**
 * RF-167: Bounded Multi-Worker Assignment Optimizer (8–20 colonists cap).
 * Balances task urgency, worker skill & role priority, environmental/combat risk,
 * travel distance, and diminishing returns when stacking multiple workers on one task.
 * Pure, deterministic, and bounded by maxWorkers (default 20) and maxSwapIterations.
 */
export function optimizeColonyAssignments(
  state: GameState,
  options: OptimizerOptions = {}
): ColonyAssignmentPlan {
  const startMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const boundedCap = Math.max(1, Math.min(20, Math.floor(options.maxWorkers ?? 20)));
  const maxTasks = Math.max(1, Math.min(32, Math.floor(options.maxTasks ?? 24)));
  const maxSwaps = Math.max(0, Math.min(60, Math.floor(options.maxSwapIterations ?? 40)));
  const checkReach = options.checkReachability ?? true;

  const forecast = computeColonyForecast(state);
  const rawWorkers = (
    options.workers ??
    state.pawns.filter((p) => isCapableWorker(state, p))
  )
    .slice()
    .sort((a, b) => a.id.localeCompare(b.id))
    .slice(0, boundedCap);

  const tasks = (options.tasks ?? buildDefaultTasks(state, forecast))
    .slice(0, maxTasks);

  let evaluationCount = 0;

  const pairScore = (
    p: Pawn,
    task: OptimizerTask,
    existingOnTask: number
  ): {
    eligible: boolean;
    score: number;
    travelCost: number;
    skillFit: number;
    riskPenalty: number;
    marginalGain: number;
  } => {
    evaluationCount++;
    const prio = task.kind === 'firefight' ? 1 : rolePriorityOf(p, task.role);
    if (prio <= 0 || existingOnTask >= task.maxWorkers) {
      return {
        eligible: false,
        score: -Infinity,
        travelCost: 0,
        skillFit: 0,
        riskPenalty: 0,
        marginalGain: 0,
      };
    }

    if (
      checkReach &&
      !canColonyReach(state, p.x, p.y, Math.floor(task.x), Math.floor(task.y), true)
    ) {
      return {
        eligible: false,
        score: -Infinity,
        travelCost: Infinity,
        skillFit: 0,
        riskPenalty: 0,
        marginalGain: 0,
      };
    }

    const d = Math.hypot(p.x - task.x, p.y - task.y);
    const travelCost = Number((d * 0.45).toFixed(2));
    const skillLevel = p.skills[task.requiredSkill] ?? 0;
    const prioBonus = (5 - prio) * 8;
    const skillFit = Number((skillLevel * 2.1 + prioBonus).toFixed(2));

    const hpPenalty = p.hp < p.maxHp * 0.75 ? (1 - p.hp / p.maxHp) * 24 : 0;
    const fatiguePenalty = p.rest < 45 ? (45 - p.rest) * 0.45 : 0;
    const coldExposure =
      forecast.ambientTemp + warmth(p) <= 3 && !isTileEnclosed(state, task.x, task.y) ? 10 : 0;
    const riskPenalty = Number((task.risk + hpPenalty + fatiguePenalty + coldExposure).toFixed(2));

    const dimFactor =
      existingOnTask === 0
        ? 1
        : Math.pow(Math.max(0.1, Math.min(1, task.diminishingFactor)), existingOnTask);
    const marginalGain = Number((task.urgency * dimFactor).toFixed(2));
    const score = Number((marginalGain + skillFit - travelCost - riskPenalty).toFixed(2));

    return { eligible: true, score, travelCost, skillFit, riskPenalty, marginalGain };
  };

  // Phase 1: Greedy maximum-marginal-gain matching with dynamic diminishing returns
  const taskCounts = new Map<string, number>();
  const workerToTask = new Map<string, OptimizerTask>();
  const remainingWorkers = new Set(rawWorkers.map((w) => w.id));

  for (let step = 0; step < rawWorkers.length; step++) {
    let bestWorker: Pawn | null = null;
    let bestTask: OptimizerTask | null = null;
    let bestScore = -Infinity;

    for (const w of rawWorkers) {
      if (!remainingWorkers.has(w.id)) continue;
      for (const t of tasks) {
        const count = taskCounts.get(t.id) ?? 0;
        const evalRes = pairScore(w, t, count);
        if (!evalRes.eligible) continue;
        if (
          evalRes.score > bestScore ||
          (evalRes.score === bestScore &&
            bestWorker &&
            (w.id < bestWorker.id || (w.id === bestWorker.id && t.id < bestTask!.id)))
        ) {
          bestScore = evalRes.score;
          bestWorker = w;
          bestTask = t;
        }
      }
    }

    if (!bestWorker || !bestTask || bestScore <= -50) break;
    remainingWorkers.delete(bestWorker.id);
    workerToTask.set(bestWorker.id, bestTask);
    taskCounts.set(bestTask.id, (taskCounts.get(bestTask.id) ?? 0) + 1);
  }

  // Phase 2: Bounded 2-opt swap refinement (improves global skill + travel matching)
  const assignedIds = Array.from(workerToTask.keys());
  const workerById = new Map(rawWorkers.map((w) => [w.id, w]));
  let swapsDone = 0;

  for (let iter = 0; iter < maxSwaps && assignedIds.length >= 2; iter++) {
    let improved = false;
    for (let i = 0; i < assignedIds.length && swapsDone < maxSwaps; i++) {
      for (let j = i + 1; j < assignedIds.length && swapsDone < maxSwaps; j++) {
        const wA = workerById.get(assignedIds[i])!;
        const wB = workerById.get(assignedIds[j])!;
        const tA = workerToTask.get(wA.id)!;
        const tB = workerToTask.get(wB.id)!;
        if (tA.id === tB.id) continue;

        const cA = Math.max(0, (taskCounts.get(tA.id) ?? 1) - 1);
        const cB = Math.max(0, (taskCounts.get(tB.id) ?? 1) - 1);
        const curA = pairScore(wA, tA, cA);
        const curB = pairScore(wB, tB, cB);
        const altA = pairScore(wA, tB, cB);
        const altB = pairScore(wB, tA, cA);
        if (altA.eligible && altB.eligible && altA.score + altB.score > curA.score + curB.score + 0.05) {
          workerToTask.set(wA.id, tB);
          workerToTask.set(wB.id, tA);
          swapsDone++;
          improved = true;
        }
      }
    }
    if (!improved) break;
  }

  // Build final assignments with slot indices and valid backups
  const slotCounter = new Map<string, number>();
  const assignments: WorkerAssignment[] = [];
  let totalScore = 0;

  for (const w of rawWorkers) {
    const task = workerToTask.get(w.id);
    if (!task) continue;
    const slot = slotCounter.get(task.id) ?? 0;
    slotCounter.set(task.id, slot + 1);
    const res = pairScore(w, task, slot);
    totalScore += res.score;

    // Pick best backup worker for this task (preferring unassigned capable workers, then other eligible workers)
    let backup: { pawn: Pawn; score: number } | undefined;
    for (const other of rawWorkers) {
      if (other.id === w.id) continue;
      const bEval = pairScore(other, task, 0);
      if (!bEval.eligible) continue;
      const bonus = remainingWorkers.has(other.id) ? 8 : 0;
      if (!backup || bEval.score + bonus > backup.score) {
        backup = { pawn: other, score: bEval.score + bonus };
      }
    }

    assignments.push({
      pawnId: w.id,
      pawnName: w.name,
      taskId: task.id,
      taskKind: task.kind,
      taskLabel: task.label,
      score: res.score,
      travelCost: res.travelCost,
      skillFit: res.skillFit,
      riskPenalty: res.riskPenalty,
      marginalGain: res.marginalGain,
      backupWorkerId: backup?.pawn.id,
      backupWorkerName: backup?.pawn.name,
      reason: `Urgency ${res.marginalGain} + skill ${res.skillFit} - travel ${res.travelCost} - risk ${res.riskPenalty}`,
    });
  }

  assignments.sort((a, b) => b.score - a.score || a.pawnId.localeCompare(b.pawnId));

  const endMs = typeof performance !== 'undefined' ? performance.now() : Date.now();
  return {
    workerCount: rawWorkers.length,
    boundedCap,
    assignments,
    unassignedWorkerIds: Array.from(remainingWorkers),
    totalScore: Number(totalScore.toFixed(2)),
    evaluationCount,
    durationMs: Number(Math.max(0, endMs - startMs).toFixed(3)),
    forecast,
  };
}
