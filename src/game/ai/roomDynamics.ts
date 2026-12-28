import { getColonyIndex, getRoomAt, type RoomInfo } from '../colonyIndex';
import { STRUCTURES } from '../constants';
import { getAmbientTemperature, getColonyPower } from '../engine';
import { isAtCamp } from '../character/journey';
import { isResting } from '../character/rest';
import { canColonyReach } from '../pathfinding';
import type { GameState, Pawn, StructureType, Tile } from '../types';
import type { Point } from './planTypes';

// ============================================================================
// Configurable Low-Power Load Shedding & Day/Night Grid Budget (RF-231, RF-279)
// ============================================================================

export type PowerPriorityKey =
  | 'ship_reactor'
  | 'hospital'
  | 'turret'
  | 'heater'
  | 'cooler'
  | 'research_bench'
  | 'stove'
  | 'lamp';

export const DEFAULT_POWER_PRIORITY: readonly PowerPriorityKey[] = [
  'ship_reactor',
  'hospital',
  'turret',
  'heater',
  'cooler',
  'research_bench',
  'stove',
  'lamp',
] as const;

export interface LoadSheddingPolicy {
  enabled: boolean;
  /** Shed lowest-priority non-locked loads when battery falls below this % of capacity (default 35). */
  shedBelowPercent: number;
  /** Auto-restore shed loads once battery rises above this % of capacity or solar surplus returns (default 55). */
  restoreAbovePercent: number;
  /** Highest priority first (index 0 is protected longest; last index is shed first). */
  priorityOrder: PowerPriorityKey[];
  /** Categories pinned ON by the player (never shed while any power remains). */
  lockedOn: PowerPriorityKey[];
  /** Currently shed categories tracked for hysteresis stability. */
  shedCategories: PowerPriorityKey[];
}

export interface PowerLoadEntry {
  key: PowerPriorityKey;
  structure: StructureType;
  x: number;
  y: number;
  watts: number;
  roomId: number;
  inHospital: boolean;
  priorityRank: number;
  shed: boolean;
  reason: string;
}

export interface LoadSheddingEvaluation {
  mode: 'disabled' | 'normal' | 'shedding' | 'restoring' | 'blackout' | 'solar_flare';
  batteryPercent: number;
  daySolarW: number;
  nightBatteryWh: number;
  maxBatteryWh: number;
  rawDemandW: number;
  effectiveDemandW: number;
  shedWatts: number;
  dayNetW: number;
  nightHoursCovered: number;
  projectedOvernightShortfallWh: number;
  activeLoads: PowerLoadEntry[];
  shedLoads: PowerLoadEntry[];
  shedCategories: PowerPriorityKey[];
  restoredCategories: PowerPriorityKey[];
  summary: string;
}

export interface GridImpactForecast {
  structure: StructureType;
  addedWatts: number;
  currentDemandW: number;
  projectedDemandW: number;
  dayNetAfterW: number;
  nightHoursBefore: number;
  nightHoursAfter: number;
  needsMoreSolar: boolean;
  needsMoreBattery: boolean;
  wouldTriggerSheddingAtNight: boolean;
  summary: string;
}

const VALID_PRIORITY_KEYS = new Set<PowerPriorityKey>(DEFAULT_POWER_PRIORITY);

function sanitizePriorityOrder(order?: readonly PowerPriorityKey[]): PowerPriorityKey[] {
  const seen = new Set<PowerPriorityKey>();
  const out: PowerPriorityKey[] = [];
  for (const key of order ?? []) {
    if (VALID_PRIORITY_KEYS.has(key) && !seen.has(key)) {
      seen.add(key);
      out.push(key);
    }
  }
  for (const fallback of DEFAULT_POWER_PRIORITY) {
    if (!seen.has(fallback)) {
      seen.add(fallback);
      out.push(fallback);
    }
  }
  return out;
}

export function createLoadSheddingPolicy(overrides?: Partial<LoadSheddingPolicy>): LoadSheddingPolicy {
  const shedBelow = Math.max(5, Math.min(90, Math.round(overrides?.shedBelowPercent ?? 35)));
  const restoreAbove = Math.max(
    shedBelow + 5,
    Math.min(98, Math.round(overrides?.restoreAbovePercent ?? Math.max(55, shedBelow + 20)))
  );
  const lockedOn = Array.from(
    new Set((overrides?.lockedOn ?? []).filter((k): k is PowerPriorityKey => VALID_PRIORITY_KEYS.has(k)))
  );
  const shedCategories = Array.from(
    new Set(
      (overrides?.shedCategories ?? []).filter(
        (k): k is PowerPriorityKey => VALID_PRIORITY_KEYS.has(k) && !lockedOn.includes(k)
      )
    )
  );
  return {
    enabled: overrides?.enabled ?? true,
    shedBelowPercent: shedBelow,
    restoreAbovePercent: restoreAbove,
    priorityOrder: sanitizePriorityOrder(overrides?.priorityOrder),
    lockedOn,
    shedCategories,
  };
}

const statePowerPolicies = new WeakMap<GameState, LoadSheddingPolicy>();

export function getPowerPriorityPolicy(state: GameState): LoadSheddingPolicy {
  let policy = statePowerPolicies.get(state);
  if (!policy) {
    policy = createLoadSheddingPolicy();
    statePowerPolicies.set(state, policy);
  }
  return policy;
}

export function setPowerPriorityPolicy(
  state: GameState,
  patch: Partial<LoadSheddingPolicy>
): LoadSheddingPolicy {
  const current = getPowerPriorityPolicy(state);
  const next = createLoadSheddingPolicy({
    ...current,
    ...patch,
    priorityOrder: patch.priorityOrder ?? current.priorityOrder,
    lockedOn: patch.lockedOn ?? current.lockedOn,
    shedCategories: patch.shedCategories ?? current.shedCategories,
  });
  statePowerPolicies.set(state, next);
  return next;
}

export function serializePowerPriorityPolicy(policy: LoadSheddingPolicy): string {
  return JSON.stringify({
    version: 1,
    enabled: policy.enabled,
    shedBelowPercent: policy.shedBelowPercent,
    restoreAbovePercent: policy.restoreAbovePercent,
    priorityOrder: policy.priorityOrder,
    lockedOn: policy.lockedOn,
    shedCategories: policy.shedCategories,
  });
}

export function deserializePowerPriorityPolicy(raw: unknown): LoadSheddingPolicy {
  if (typeof raw === 'string') {
    try {
      return deserializePowerPriorityPolicy(JSON.parse(raw));
    } catch {
      return createLoadSheddingPolicy();
    }
  }
  if (!raw || typeof raw !== 'object') return createLoadSheddingPolicy();
  const obj = raw as Partial<LoadSheddingPolicy>;
  return createLoadSheddingPolicy({
    enabled: typeof obj.enabled === 'boolean' ? obj.enabled : true,
    shedBelowPercent: typeof obj.shedBelowPercent === 'number' ? obj.shedBelowPercent : undefined,
    restoreAbovePercent: typeof obj.restoreAbovePercent === 'number' ? obj.restoreAbovePercent : undefined,
    priorityOrder: Array.isArray(obj.priorityOrder) ? obj.priorityOrder : undefined,
    lockedOn: Array.isArray(obj.lockedOn) ? obj.lockedOn : undefined,
    shedCategories: Array.isArray(obj.shedCategories) ? obj.shedCategories : undefined,
  });
}

const POWERED_STRUCTURES: readonly StructureType[] = [
  'ship_reactor',
  'turret',
  'heater',
  'cooler',
  'research_bench',
  'stove',
  'lamp',
];

function classifyPowerLoad(state: GameState, tile: Tile): { key: PowerPriorityKey; roomId: number; inHospital: boolean } | null {
  const st = tile.structure?.type;
  if (!st || !STRUCTURES[st]?.powerUse) return null;
  if (st === 'ship_reactor' && !state.shipLaunch?.active) return null;
  const idx = getColonyIndex(state);
  const roomId = idx.roomGrid[tile.y * idx.width + tile.x] ?? 0;
  const room = roomId > 0 ? idx.rooms.get(roomId) : undefined;
  const inHospital = room?.kind === 'hospital';
  // Climate & lighting inside an active hospital/clinic inherit 'hospital' priority!
  if (inHospital && (st === 'heater' || st === 'cooler' || st === 'lamp')) {
    return { key: 'hospital', roomId, inHospital: true };
  }
  if (VALID_PRIORITY_KEYS.has(st as PowerPriorityKey)) {
    return { key: st as PowerPriorityKey, roomId, inHospital };
  }
  return null;
}

function collectPowerLoads(state: GameState, policy: LoadSheddingPolicy): PowerLoadEntry[] {
  const idx = getColonyIndex(state);
  const entries: PowerLoadEntry[] = [];
  for (const st of POWERED_STRUCTURES) {
    const tiles = idx.structureTiles[st];
    if (!tiles?.length) continue;
    const watts = STRUCTURES[st].powerUse ?? 0;
    if (watts <= 0) continue;
    for (const tile of tiles) {
      if (!tile.structure || tile.structure.hp <= 0 || tile.fire || tile.designation === 'deconstruct') continue;
      const cls = classifyPowerLoad(state, tile);
      if (!cls) continue;
      const rank = policy.priorityOrder.indexOf(cls.key);
      entries.push({
        key: cls.key,
        structure: st,
        x: tile.x,
        y: tile.y,
        watts,
        roomId: cls.roomId,
        inHospital: cls.inHospital,
        priorityRank: rank >= 0 ? rank : policy.priorityOrder.length,
        shed: false,
        reason: 'Active',
      });
    }
  }
  entries.sort((a, b) => a.priorityRank - b.priorityRank || a.y - b.y || a.x - b.x);
  return entries;
}

export function evaluateLoadShedding(
  state: GameState,
  policyOverride?: LoadSheddingPolicy
): LoadSheddingEvaluation {
  const policy = policyOverride ?? getPowerPriorityPolicy(state);
  const idx = getColonyIndex(state);
  const c = idx.structureCounts;
  const power = getColonyPower(state);
  const loads = collectPowerLoads(state, policy);
  const rawDemandW = loads.reduce((sum, l) => sum + l.watts, 0);

  const solars = c.solar_panel ?? 0;
  const batteries = c.battery ?? 0;
  const daySolarW = solars * 420;
  const maxBatteryWh = batteries * 600;
  const storedWh = Math.max(0, Math.min(maxBatteryWh, state.batteryCharge ?? power.storedWh));
  const batteryPercent = maxBatteryWh > 0 ? Math.round((storedWh / maxBatteryWh) * 100) : 0;
  const isDay = state.hour >= 6 && state.hour <= 19;
  const currentSolarW = state.weather.type === 'solar_flare' ? 0 : isDay ? daySolarW : 0;
  const batteryDischargeCapW = storedWh > 2 ? batteries * 320 : 0;
  const currentCapacityW = currentSolarW + batteryDischargeCapW;

  const nightHours = 11; // 19:00 -> 06:00
  const hoursUntilSunrise = isDay ? 0 : state.hour < 6 ? 6 - state.hour : 30 - state.hour;
  const dayNetW = daySolarW - rawDemandW;
  const nightHoursCovered =
    rawDemandW > 0 ? Number((storedWh / rawDemandW).toFixed(2)) : maxBatteryWh > 0 ? nightHours : 0;
  const projectedOvernightShortfallWh = Math.max(0, Math.round(rawDemandW * nightHours - maxBatteryWh));

  if (state.weather.type === 'solar_flare') {
    for (const l of loads) {
      l.shed = true;
      l.reason = 'Offline during solar flare';
    }
    return {
      mode: 'solar_flare',
      batteryPercent,
      daySolarW,
      nightBatteryWh: Math.round(storedWh),
      maxBatteryWh,
      rawDemandW,
      effectiveDemandW: 0,
      shedWatts: rawDemandW,
      dayNetW,
      nightHoursCovered: 0,
      projectedOvernightShortfallWh,
      activeLoads: [],
      shedLoads: loads,
      shedCategories: Array.from(new Set(loads.map((l) => l.key))),
      restoredCategories: [],
      summary: 'Solar flare: grid offline until interference passes.',
    };
  }

  if (!policy.enabled) {
    return {
      mode: 'disabled',
      batteryPercent,
      daySolarW,
      nightBatteryWh: Math.round(storedWh),
      maxBatteryWh,
      rawDemandW,
      effectiveDemandW: rawDemandW,
      shedWatts: 0,
      dayNetW,
      nightHoursCovered,
      projectedOvernightShortfallWh,
      activeLoads: loads,
      shedLoads: [],
      shedCategories: [],
      restoredCategories: [],
      summary: `Load shedding disabled (${rawDemandW}W demand, ${batteryPercent}% battery).`,
    };
  }

  if (currentCapacityW <= 0 && rawDemandW > 0) {
    for (const l of loads) {
      l.shed = true;
      l.reason = 'Grid blackout (no solar or battery charge)';
    }
    return {
      mode: 'blackout',
      batteryPercent,
      daySolarW,
      nightBatteryWh: Math.round(storedWh),
      maxBatteryWh,
      rawDemandW,
      effectiveDemandW: 0,
      shedWatts: rawDemandW,
      dayNetW,
      nightHoursCovered: 0,
      projectedOvernightShortfallWh,
      activeLoads: [],
      shedLoads: loads,
      shedCategories: Array.from(new Set(loads.map((l) => l.key))),
      restoredCategories: [],
      summary: 'Blackout: zero solar output and empty batteries.',
    };
  }

  const prevShed = new Set<PowerPriorityKey>(policy.shedCategories);
  const locked = new Set<PowerPriorityKey>(policy.lockedOn);
  const solarCoversAll = currentSolarW >= rawDemandW && rawDemandW > 0;
  const batteryLow = maxBatteryWh > 0 && batteryPercent <= policy.shedBelowPercent;
  const batteryRecovered = maxBatteryWh > 0 && batteryPercent >= policy.restoreAbovePercent;
  const overloaded = rawDemandW > currentCapacityW;

  // Decide safe target demand budget when battery is low or grid is overloaded.
  let safeBudgetW = currentCapacityW;
  if (batteryLow && !solarCoversAll) {
    // At night with low battery, target enough runtime for remaining hours until sunrise
    // (or cap at 65% of raw demand so low-priority loads shed cleanly while protecting essential loads).
    const overnightPaceW = hoursUntilSunrise > 0 ? Math.floor(storedWh / Math.max(1, hoursUntilSunrise)) : currentSolarW;
    safeBudgetW = Math.min(
      currentCapacityW,
      Math.max(currentSolarW, overnightPaceW, Math.floor(rawDemandW * 0.65))
    );
  }

  let mode: LoadSheddingEvaluation['mode'] = 'normal';
  const nextShed = new Set<PowerPriorityKey>();
  const restoredCategories: PowerPriorityKey[] = [];

  if (overloaded || (batteryLow && !solarCoversAll)) {
    mode = 'shedding';
    // Shed lowest-priority non-locked categories until demand <= safeBudgetW.
    let remainingW = rawDemandW;
    const reversedOrder = [...policy.priorityOrder].reverse();
    for (const key of reversedOrder) {
      if (remainingW <= safeBudgetW) break;
      if (locked.has(key)) continue;
      const catLoads = loads.filter((l) => l.key === key);
      if (!catLoads.length) continue;
      nextShed.add(key);
      remainingW -= catLoads.reduce((s, l) => s + l.watts, 0);
    }
    // If battery is below threshold and even after budget check nothing shed yet (e.g. daytime dip
    // or small night load), shed the single lowest-priority non-locked active category to conserve charge.
    if (batteryLow && !solarCoversAll && nextShed.size === 0) {
      for (const key of reversedOrder) {
        if (locked.has(key)) continue;
        if (loads.some((l) => l.key === key)) {
          nextShed.add(key);
          break;
        }
      }
    }
  } else if (prevShed.size > 0) {
    if (solarCoversAll || batteryRecovered) {
      // Auto-restore all previously shed loads in priority order!
      mode = 'restoring';
      for (const key of policy.priorityOrder) {
        if (prevShed.has(key)) restoredCategories.push(key);
      }
    } else {
      // Inside hysteresis band (shedBelowPercent < batteryPercent < restoreAbovePercent): keep shed stable.
      mode = 'shedding';
      for (const key of prevShed) {
        if (!locked.has(key)) nextShed.add(key);
      }
    }
  }

  for (const l of loads) {
    if (nextShed.has(l.key)) {
      l.shed = true;
      l.reason = overloaded
        ? `Shed: demand ${rawDemandW}W exceeds ${currentCapacityW}W capacity`
        : `Shed: battery at ${batteryPercent}% (restore at ${policy.restoreAbovePercent}%)`;
    } else if (restoredCategories.includes(l.key)) {
      l.shed = false;
      l.reason = solarCoversAll
        ? 'Restored: daytime solar surplus'
        : `Restored: battery recovered to ${batteryPercent}%`;
    }
  }

  const activeLoads = loads.filter((l) => !l.shed);
  const shedLoads = loads.filter((l) => l.shed);
  const effectiveDemandW = activeLoads.reduce((sum, l) => sum + l.watts, 0);
  const shedWatts = rawDemandW - effectiveDemandW;
  const shedCategories = policy.priorityOrder.filter((k) => nextShed.has(k));

  const summary =
    mode === 'shedding'
      ? `Shedding ${shedCategories.join(', ')} (-${shedWatts}W) at ${batteryPercent}% battery; keeping ${effectiveDemandW}W on essential loads.`
      : mode === 'restoring'
        ? `Restored ${restoredCategories.join(', ')} (${effectiveDemandW}W active, ${batteryPercent}% battery).`
        : `Grid normal (${effectiveDemandW}W active, ${dayNetW >= 0 ? '+' : ''}${dayNetW}W day net, ${batteryPercent}% battery).`;

  return {
    mode,
    batteryPercent,
    daySolarW,
    nightBatteryWh: Math.round(storedWh),
    maxBatteryWh,
    rawDemandW,
    effectiveDemandW,
    shedWatts,
    dayNetW,
    nightHoursCovered:
      effectiveDemandW > 0 ? Number((storedWh / effectiveDemandW).toFixed(2)) : maxBatteryWh > 0 ? nightHours : 0,
    projectedOvernightShortfallWh: Math.max(0, Math.round(effectiveDemandW * nightHours - maxBatteryWh)),
    activeLoads,
    shedLoads,
    shedCategories,
    restoredCategories,
    summary,
  };
}

/** Evaluates load shedding and persists hysteresis shed state into the colony's active policy. */
export function stepLoadShedding(state: GameState): LoadSheddingEvaluation {
  const policy = getPowerPriorityPolicy(state);
  const result = evaluateLoadShedding(state, policy);
  if (result.mode === 'shedding' || result.mode === 'restoring' || result.mode === 'normal') {
    policy.shedCategories = result.shedCategories.slice();
  }
  return result;
}

/** Pure helper for engine.ts / roomDynamics.ts to check whether a specific appliance tile is shed. */
export function isApplianceShed(
  state: GameState,
  tile: Pick<Tile, 'x' | 'y' | 'structure'>,
  policyOverride?: LoadSheddingPolicy
): boolean {
  if (!tile.structure || !STRUCTURES[tile.structure.type]?.powerUse) return false;
  const evaluation = evaluateLoadShedding(state, policyOverride);
  return evaluation.shedLoads.some((l) => l.x === tile.x && l.y === tile.y);
}

/** RF-231: Pre-build day/night grid impact forecast before committing resources to a new appliance. */
export function simulateGridImpact(
  state: GameState,
  structure: StructureType,
  policyOverride?: LoadSheddingPolicy
): GridImpactForecast {
  const evalNow = evaluateLoadShedding(state, policyOverride);
  const addedWatts = STRUCTURES[structure]?.powerUse ?? 0;
  const currentDemandW = evalNow.rawDemandW;
  const projectedDemandW = currentDemandW + addedWatts;
  const dayNetAfterW = evalNow.daySolarW - projectedDemandW;
  const maxWh = evalNow.maxBatteryWh;
  const nightHoursBefore = currentDemandW > 0 ? Number((maxWh / currentDemandW).toFixed(2)) : 11;
  const nightHoursAfter = projectedDemandW > 0 ? Number((maxWh / projectedDemandW).toFixed(2)) : 11;
  // Need enough daytime surplus (13h daylight) to recharge overnight draw (11h night).
  const needsMoreSolar = evalNow.daySolarW < projectedDemandW || dayNetAfterW * 13 < Math.min(maxWh, projectedDemandW * 11);
  const needsMoreBattery = projectedDemandW * 11 > maxWh || projectedDemandW > (getColonyIndex(state).structureCounts.battery ?? 0) * 320;
  const wouldTriggerSheddingAtNight = needsMoreBattery && (policyOverride ?? getPowerPriorityPolicy(state)).enabled;

  const parts: string[] = [
    `Adding ${STRUCTURES[structure].name} (+${addedWatts}W) raises load to ${projectedDemandW}W.`,
  ];
  if (needsMoreSolar) parts.push(`Day net ${dayNetAfterW}W: add a Solar Panel.`);
  if (needsMoreBattery) parts.push(`Night coverage drops ${nightHoursBefore}h -> ${nightHoursAfter}h: add a Battery.`);
  if (!needsMoreSolar && !needsMoreBattery) {
    parts.push(`Grid handles day (+${dayNetAfterW}W) and full night (${nightHoursAfter}h).`);
  }
  return {
    structure,
    addedWatts,
    currentDemandW,
    projectedDemandW,
    dayNetAfterW,
    nightHoursBefore,
    nightHoursAfter,
    needsMoreSolar,
    needsMoreBattery,
    wouldTriggerSheddingAtNight,
    summary: parts.join(' '),
  };
}

// ============================================================================
// Microclimate & Thermal Exchange Through Doors / Openings (RF-228)
// ============================================================================

export interface ThermalOptions {
  /** Explicitly propped/opened door coordinates (in addition to doors currently crossed by pawns). */
  openDoors?: Point[];
  policy?: LoadSheddingPolicy;
  iterations?: number;
}

export interface RoomThermalState {
  roomId: number;
  ambientTemp: number;
  roomTemp: number;
  insulation: number;
  doorCount: number;
  openDoorCount: number;
  adjacentRoomIds: number[];
  heatGainC: number;
  coolingGainC: number;
  doorExchangeDeltaC: number;
  thermalComfort: 'freezing' | 'chilly' | 'comfortable' | 'warm' | 'hot';
}

interface DoorLink {
  x: number;
  y: number;
  neighborRoomId: number; // 0 = outdoors, >0 = adjacent enclosed room
  open: boolean;
}

interface RoomEnvelope {
  roomId: number;
  area: number;
  insulation: number;
  doors: DoorLink[];
  baseHeatC: number;
  baseCoolingC: number;
  heaterCount: number;
  coolerCount: number;
  isStorage: boolean;
  occupantCount: number;
}

const CARDINAL: readonly [number, number][] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

function classifyThermalComfort(temp: number): RoomThermalState['thermalComfort'] {
  if (temp <= 2) return 'freezing';
  if (temp < 14) return 'chilly';
  if (temp <= 26) return 'comfortable';
  if (temp <= 33) return 'warm';
  return 'hot';
}

function buildRoomEnvelopes(
  state: GameState,
  options: ThermalOptions | undefined,
  shedKeys: Set<string>,
  gridPowered: boolean
): Map<number, RoomEnvelope> {
  const idx = getColonyIndex(state);
  const w = idx.width;
  const h = idx.height;
  const openSet = new Set<number>();
  for (const pt of options?.openDoors ?? []) {
    if (pt.x >= 0 && pt.x < w && pt.y >= 0 && pt.y < h) {
      openSet.add(pt.y * w + pt.x);
    }
  }
  // A living pawn standing in/crossing a doorway opens that door for thermal exchange.
  for (const p of state.pawns) {
    if (p.dead || !isAtCamp(p)) continue;
    const tx = Math.floor(p.x);
    const ty = Math.floor(p.y);
    const t = state.tiles[ty]?.[tx];
    if (t?.structure?.type === 'door') {
      openSet.add(ty * w + tx);
    }
  }

  const acc = new Map<
    number,
    {
      area: number;
      wallScoreSum: number;
      wallCount: number;
      seenBoundary: Set<number>;
      doors: DoorLink[];
      unregulatedHeat: number;
      heaterCount: number;
      coolerCount: number;
      occupantCount: number;
    }
  >();

  for (const [rid] of idx.rooms) {
    acc.set(rid, {
      area: 0,
      wallScoreSum: 0,
      wallCount: 0,
      seenBoundary: new Set(),
      doors: [],
      unregulatedHeat: 0,
      heaterCount: 0,
      coolerCount: 0,
      occupantCount: 0,
    });
  }

  // Count occupants per enclosed room.
  for (const p of state.pawns) {
    if (p.dead || !isAtCamp(p)) continue;
    const tx = Math.max(0, Math.min(w - 1, Math.floor(p.x)));
    const ty = Math.max(0, Math.min(h - 1, Math.floor(p.y)));
    const rid = idx.roomGrid[ty * w + tx];
    if (rid > 0) {
      const rec = acc.get(rid);
      if (rec) rec.occupantCount++;
    }
  }

  for (let y = 1; y < h - 1; y++) {
    const row = state.tiles[y];
    for (let x = 1; x < w - 1; x++) {
      const flat = y * w + x;
      const rid = idx.roomGrid[flat];
      if (rid <= 0) continue;
      const rec = acc.get(rid);
      if (!rec) continue;
      rec.area++;
      const tile = row[x];
      const st = tile.structure?.type;
      const activeStruct = !!tile.structure && tile.structure.hp > 0 && !tile.fire && tile.designation !== 'deconstruct';
      if (activeStruct && st) {
        const keyCoord = `${x},${y}`;
        if (st === 'campfire') rec.unregulatedHeat += 14;
        else if (st === 'hearth_cafe') rec.unregulatedHeat += 8;
        else if (st === 'torch') rec.unregulatedHeat += 3.5;
        else if (st === 'stove' && gridPowered && !shedKeys.has(keyCoord)) rec.unregulatedHeat += 6;
        else if (st === 'heater' && gridPowered && !shedKeys.has(keyCoord)) rec.heaterCount++;
        else if (st === 'cooler' && gridPowered && !shedKeys.has(keyCoord)) rec.coolerCount++;
      }

      // Inspect perimeter walls & doors.
      for (const [dx, dy] of CARDINAL) {
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const nFlat = ny * w + nx;
        if (idx.roomGrid[nFlat] === rid) continue;
        if (rec.seenBoundary.has(nFlat)) continue;
        rec.seenBoundary.add(nFlat);

        const nt = state.tiles[ny][nx];
        const nst = nt.structure?.type;
        if (nst === 'door') {
          // Find what sits on the opposite side of this door.
          const isOpen = openSet.has(nFlat);
          const linkedNeighbors = new Set<number>();
          for (const [ddx, ddy] of CARDINAL) {
            const ox = nx + ddx;
            const oy = ny + ddy;
            if (ox < 0 || oy < 0 || ox >= w || oy >= h) continue;
            const oRid = idx.roomGrid[oy * w + ox];
            if (oRid === rid) continue;
            const ot = state.tiles[oy][ox];
            // Ignore solid walls bordering the door jamb.
            if (
              ot.structure?.type === 'wood_wall' ||
              ot.structure?.type === 'stone_wall' ||
              ot.natural === 'rock' ||
              ot.natural === 'steel_ore'
            ) {
              continue;
            }
            linkedNeighbors.add(oRid > 0 ? oRid : 0);
          }
          if (linkedNeighbors.size === 0) linkedNeighbors.add(0);
          for (const neighborRoomId of linkedNeighbors) {
            rec.doors.push({ x: nx, y: ny, neighborRoomId, open: isOpen });
          }
          rec.wallScoreSum += isOpen ? 0.35 : 0.65;
          rec.wallCount++;
        } else if (nst === 'stone_wall' || nt.natural === 'rock' || nt.natural === 'steel_ore') {
          rec.wallScoreSum += 0.90;
          rec.wallCount++;
        } else if (nst === 'wood_wall') {
          rec.wallScoreSum += 0.70;
          rec.wallCount++;
        } else {
          rec.wallScoreSum += 0.45;
          rec.wallCount++;
        }
      }
    }
  }

  const envelopes = new Map<number, RoomEnvelope>();
  for (const [rid, rec] of acc) {
    const info = idx.rooms.get(rid);
    const insulation = rec.wallCount > 0 ? rec.wallScoreSum / rec.wallCount : 0.7;
    const sizeScale = Math.pow(9 / Math.max(4, rec.area), 0.42);
    const bodyHeat = Math.min(4, rec.occupantCount * 0.65);
    envelopes.set(rid, {
      roomId: rid,
      area: rec.area,
      insulation: Number(insulation.toFixed(3)),
      doors: rec.doors,
      baseHeatC: (rec.unregulatedHeat + bodyHeat) * sizeScale,
      baseCoolingC: rec.coolerCount * 20 * sizeScale,
      heaterCount: rec.heaterCount,
      coolerCount: rec.coolerCount,
      isStorage: info?.kind === 'storage',
      occupantCount: rec.occupantCount,
    });
  }
  return envelopes;
}

function solveRoomTemps(
  envelopes: Map<number, RoomEnvelope>,
  ambientTemp: number,
  forceClosedDoors: boolean,
  iterations: number
): Map<number, { temp: number; heatGainC: number; coolingGainC: number }> {
  const temps = new Map<number, number>();
  const gains = new Map<number, { heat: number; cool: number }>();

  // Initialize each room with its isolated target temperature (walls + roof shade + internal sources).
  for (const [rid, env] of envelopes) {
    // Passive enclosed roof shade + thermal mass (stone cellars resist summer/desert heat peaks!).
    let passiveShift = 0;
    if (ambientTemp > 20) {
      passiveShift = -(ambientTemp - 18) * Math.max(0.08, (env.insulation - 0.52) * 0.78);
      if (ambientTemp >= 28) passiveShift -= 2.5; // solid roof blocks direct sun radiation
    } else if (ambientTemp < 8) {
      // Sheltered envelope buffers windchill slightly.
      passiveShift = Math.min(3.5, (8 - ambientTemp) * Math.max(0.05, (env.insulation - 0.55) * 0.35));
    }

    const baseTemp = ambientTemp + passiveShift;
    const sizeScale = Math.pow(9 / Math.max(4, env.area), 0.42);
    // Thermostat-controlled electric heater warms up toward 21°C without overheating in summer.
    const heaterCapacity = env.heaterCount * 20 * sizeScale;
    const heaterGain = env.heaterCount > 0 ? Math.max(0, Math.min(heaterCapacity, 21 - (baseTemp + env.baseHeatC))) : 0;
    const totalHeat = env.baseHeatC + heaterGain;

    // Thermostat-controlled cooler cools storage to -4°C or living rooms to 16°C.
    const coolTarget = env.isStorage ? -4 : 16;
    const coolerGain =
      env.coolerCount > 0 ? Math.max(0, Math.min(env.baseCoolingC, baseTemp + totalHeat - coolTarget)) : 0;

    temps.set(rid, baseTemp + totalHeat - coolerGain);
    gains.set(rid, { heat: totalHeat, cool: coolerGain });
  }

  // Iterative thermal exchange through walls (ambient leak) and doors (neighbor room or outdoors).
  const initialTargets = new Map(temps);
  const passes = Math.max(2, Math.min(8, iterations));
  for (let iter = 0; iter < passes; iter++) {
    const next = new Map<number, number>();
    for (const [rid, env] of envelopes) {
      const target = initialTargets.get(rid) ?? ambientTemp;
      const selfWeight = 0.88;
      const wallLeakWeight = Math.max(0.04, (1 - env.insulation) * 0.55);
      let weightedSum = target * selfWeight + ambientTemp * wallLeakWeight;
      let totalWeight = selfWeight + wallLeakWeight;

      for (const door of env.doors) {
        const isOpen = !forceClosedDoors && door.open;
        const conductance = isOpen ? 0.58 : 0.14;
        const neighborTemp =
          door.neighborRoomId > 0 ? (temps.get(door.neighborRoomId) ?? ambientTemp) : ambientTemp;
        weightedSum += neighborTemp * conductance;
        totalWeight += conductance;
      }
      next.set(rid, weightedSum / totalWeight);
    }
    for (const [rid, val] of next) temps.set(rid, val);
  }

  const out = new Map<number, { temp: number; heatGainC: number; coolingGainC: number }>();
  for (const [rid, t] of temps) {
    const g = gains.get(rid) ?? { heat: 0, cool: 0 };
    out.set(rid, {
      temp: Number(t.toFixed(1)),
      heatGainC: Number(g.heat.toFixed(1)),
      coolingGainC: Number(g.cool.toFixed(1)),
    });
  }
  return out;
}

export function computeRoomTemperatures(
  state: GameState,
  options?: ThermalOptions
): Map<number, RoomThermalState> {
  const ambientTemp = getAmbientTemperature(state);
  const power = getColonyPower(state);
  const shedEval = evaluateLoadShedding(state, options?.policy);
  const shedKeys = new Set(shedEval.shedLoads.map((l) => `${l.x},${l.y}`));
  const gridPowered =
    state.weather.type !== 'solar_flare' &&
    (power.powered || shedEval.activeLoads.length > 0);

  const envelopes = buildRoomEnvelopes(state, options, shedKeys, gridPowered);
  const iterations = options?.iterations ?? 5;
  const actual = solveRoomTemps(envelopes, ambientTemp, false, iterations);
  const closedBaseline = solveRoomTemps(envelopes, ambientTemp, true, iterations);

  const result = new Map<number, RoomThermalState>();
  for (const [rid, env] of envelopes) {
    const solved = actual.get(rid)!;
    const baseline = closedBaseline.get(rid)!;
    const adjacentRoomIds = Array.from(new Set(env.doors.map((d) => d.neighborRoomId).filter((id) => id > 0)));
    const openDoorCount = env.doors.filter((d) => d.open).length;
    result.set(rid, {
      roomId: rid,
      ambientTemp,
      roomTemp: solved.temp,
      insulation: env.insulation,
      doorCount: env.doors.length,
      openDoorCount,
      adjacentRoomIds,
      heatGainC: solved.heatGainC,
      coolingGainC: solved.coolingGainC,
      doorExchangeDeltaC: Number((solved.temp - baseline.temp).toFixed(1)),
      thermalComfort: classifyThermalComfort(solved.temp),
    });
  }
  return result;
}

export function getRoomTemperature(
  state: GameState,
  target: number | Point,
  options?: ThermalOptions
): RoomThermalState {
  const ambientTemp = getAmbientTemperature(state);
  const roomId = typeof target === 'number' ? target : (getRoomAt(state, target.x, target.y)?.id ?? 0);
  if (roomId <= 0) {
    return {
      roomId: 0,
      ambientTemp,
      roomTemp: ambientTemp,
      insulation: 0,
      doorCount: 0,
      openDoorCount: 0,
      adjacentRoomIds: [],
      heatGainC: 0,
      coolingGainC: 0,
      doorExchangeDeltaC: 0,
      thermalComfort: classifyThermalComfort(ambientTemp),
    };
  }
  const map = computeRoomTemperatures(state, options);
  return (
    map.get(roomId) ?? {
      roomId,
      ambientTemp,
      roomTemp: ambientTemp,
      insulation: 0.7,
      doorCount: 0,
      openDoorCount: 0,
      adjacentRoomIds: [],
      heatGainC: 0,
      coolingGainC: 0,
      doorExchangeDeltaC: 0,
      thermalComfort: classifyThermalComfort(ambientTemp),
    }
  );
}

export function getTileMicroclimate(
  state: GameState,
  x: number,
  y: number,
  options?: ThermalOptions
): RoomThermalState & { enclosed: boolean } {
  const room = getRoomAt(state, x, y);
  const thermal = getRoomTemperature(state, room?.id ?? 0, options);
  return { ...thermal, enclosed: room !== null };
}

// ============================================================================
// Dynamic Room Function, Crowding, Cleanliness, Privacy & Effects (RF-229)
// ============================================================================

export type DynamicRoomFunction =
  | 'private_bedroom'
  | 'couple_bedroom'
  | 'barracks'
  | 'clinic'
  | 'tavern'
  | 'hearth_cafe'
  | 'entertainment_hall'
  | 'production_hall'
  | 'kitchen'
  | 'dining'
  | 'lab'
  | 'workshop'
  | 'cold_storage'
  | 'cellar_storage'
  | 'storage'
  | 'prison'
  | 'recreation'
  | 'outdoors';

const DYNAMIC_ROOM_LABELS: Record<DynamicRoomFunction, string> = {
  private_bedroom: 'Private Bedroom',
  couple_bedroom: 'Couple Bedroom',
  barracks: 'Barracks',
  clinic: 'Infirmary Clinic',
  tavern: 'Frontier Tavern',
  hearth_cafe: 'Hearth Cafe',
  entertainment_hall: 'Entertainment Hall',
  production_hall: 'Production Hall',
  kitchen: 'Kitchen',
  dining: 'Dining Hall',
  lab: 'Research Lab',
  workshop: 'Workshop',
  cold_storage: 'Cold Storage',
  cellar_storage: 'Stone Cellar',
  storage: 'Warehouse',
  prison: 'Prison Cell',
  recreation: 'Recreation Room',
  outdoors: 'Outdoors',
};

export interface RoomDynamicsReport {
  roomId: number;
  baseKind: RoomInfo['kind'];
  dynamicFunction: DynamicRoomFunction;
  roomLabel: string;
  area: number;
  bedCount: number;
  medBedCount: number;
  occupantIds: string[];
  occupantCount: number;
  couplesInside: Array<[string, string]>;
  couplePrivacySatisfied: boolean;
  /** 0 = spacious, 1 = severely overcrowded */
  crowding: number;
  /** 0 = filthy, 1 = spotless */
  cleanliness: number;
  /** 0 = no privacy (shared/public), 1 = fully private */
  privacy: number;
  impressiveness: number;
  comfortScore: number;
  roomTemp: number;
  thermalComfort: RoomThermalState['thermalComfort'];
  sleepQualityMultiplier: number;
  recoveryRateMultiplier: number;
  moodDelta: number;
  hasWorkstations: boolean;
  notes: string[];
}

export function areRomanticPartners(state: GameState, idA: string, idB: string): boolean {
  if (idA === idB) return false;
  const relAB = state.relationships?.[idA]?.[idB]?.status;
  const relBA = state.relationships?.[idB]?.[idA]?.status;
  return relAB === 'lover' || relAB === 'spouse' || relBA === 'lover' || relBA === 'spouse';
}

export function getColonyCouples(state: GameState): Array<[Pawn, Pawn]> {
  const alive = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  const pairs: Array<[Pawn, Pawn]> = [];
  const seen = new Set<string>();
  for (let i = 0; i < alive.length; i++) {
    for (let j = i + 1; j < alive.length; j++) {
      if (areRomanticPartners(state, alive[i].id, alive[j].id)) {
        const key = [alive[i].id, alive[j].id].sort().join(':');
        if (!seen.has(key)) {
          seen.add(key);
          pairs.push([alive[i], alive[j]]);
        }
      }
    }
  }
  return pairs;
}

const WORKSTATION_TYPES = new Set<StructureType>([
  'research_bench',
  'sewing_table',
  'loom',
  'mill',
  'forge',
  'herb_bench',
  'stove',
]);

const PRODUCTION_STATION_TYPES = new Set<StructureType>([
  'forge',
  'mill',
  'loom',
  'sewing_table',
  'herb_bench',
]);

function buildRoomReport(
  state: GameState,
  room: RoomInfo,
  thermal: RoomThermalState
): RoomDynamicsReport {
  const idx = getColonyIndex(state);
  const w = idx.width;
  const h = idx.height;

  let regularBeds = 0;
  let medBeds = 0;
  let prisonBeds = 0;
  let tables = 0;
  let pins = 0;
  let tavernBars = 0;
  let hearthCafes = 0;
  let gameHalls = 0;
  let productionStations = 0;
  let shelves = 0;
  let stockpiles = 0;
  let stoves = 0;
  let campfires = 0;
  let herbBenches = 0;
  let researchBenches = 0;
  let hasWorkstations = false;
  let hasCooler = false;
  const claimedIds = new Set<string>();
  const roomTiles: Tile[] = [];

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      if (idx.roomGrid[y * w + x] !== room.id) continue;
      const t = state.tiles[y][x];
      roomTiles.push(t);
      if (t.zone === 'stockpile') stockpiles++;
      const st = t.structure?.type;
      if (!st) continue;
      if (st === 'bed') {
        regularBeds++;
        if (t.structure?.claimedBy) claimedIds.add(t.structure.claimedBy);
      } else if (st === 'med_bed') {
        medBeds++;
      } else if (st === 'prison_bed') {
        prisonBeds++;
      } else if (st === 'table') {
        tables++;
      } else if (st === 'horseshoe_pin') {
        pins++;
      } else if (st === 'tavern_bar') {
        tavernBars++;
      } else if (st === 'hearth_cafe') {
        hearthCafes++;
      } else if (st === 'game_hall') {
        gameHalls++;
      } else if (st === 'shelf') {
        shelves++;
      } else if (st === 'stove') {
        stoves++;
        hasWorkstations = true;
      } else if (st === 'campfire') {
        campfires++;
      } else if (st === 'herb_bench') {
        herbBenches++;
        productionStations++;
        hasWorkstations = true;
      } else if (st === 'research_bench') {
        researchBenches++;
        hasWorkstations = true;
      } else if (st === 'cooler') {
        hasCooler = true;
      } else if (PRODUCTION_STATION_TYPES.has(st)) {
        productionStations++;
        hasWorkstations = true;
      } else if (WORKSTATION_TYPES.has(st)) {
        hasWorkstations = true;
      }
    }
  }

  // Separate persistent bedroom residents (claimed bed owners + active sleepers)
  // from transient visitors (e.g. a builder finishing a wall or cleaner passing through).
  const residentSet = new Set<string>();
  for (const id of claimedIds) {
    if (state.pawns.some((p) => p.id === id && p.faction === 'colony' && !p.dead)) {
      residentSet.add(id);
    }
  }
  const presentSet = new Set<string>();
  for (const p of state.pawns) {
    if (p.faction !== 'colony' || p.dead || !isAtCamp(p)) continue;
    const tx = Math.max(0, Math.min(w - 1, Math.floor(p.x)));
    const ty = Math.max(0, Math.min(h - 1, Math.floor(p.y)));
    if (idx.roomGrid[ty * w + tx] === room.id) {
      presentSet.add(p.id);
    }
    if (
      p.job.type === 'sleep' &&
      p.job.targetX != null &&
      p.job.targetY != null &&
      idx.roomGrid[p.job.targetY * w + p.job.targetX] === room.id
    ) {
      residentSet.add(p.id);
    }
  }
  const occupantIds = Array.from(
    regularBeds > 0 && residentSet.size > 0
      ? residentSet
      : new Set([...residentSet, ...presentSet])
  );
  const occupantCount = occupantIds.length;

  // Detect romantic couples assigned to or sharing this room.
  const couplesInside: Array<[string, string]> = [];
  for (let i = 0; i < occupantIds.length; i++) {
    for (let j = i + 1; j < occupantIds.length; j++) {
      if (areRomanticPartners(state, occupantIds[i], occupantIds[j])) {
        couplesInside.push([occupantIds[i], occupantIds[j]]);
      }
    }
  }

  const isCoupleOnlyRoom =
    regularBeds === 2 &&
    medBeds === 0 &&
    prisonBeds === 0 &&
    couplesInside.length === 1 &&
    occupantCount <= 2;

  // Dynamic room classification based on BOTH structures AND actual occupants/users.
  let dynamicFunction: DynamicRoomFunction;
  if (prisonBeds > 0) {
    dynamicFunction = 'prison';
  } else if (medBeds > 0 || (herbBenches > 0 && regularBeds > 0)) {
    dynamicFunction = 'clinic';
  } else if (isCoupleOnlyRoom) {
    dynamicFunction = 'couple_bedroom';
  } else if (regularBeds === 1 && occupantCount <= 1) {
    dynamicFunction = 'private_bedroom';
  } else if (regularBeds >= 2 || (regularBeds === 1 && occupantCount > 1)) {
    dynamicFunction = 'barracks';
  } else if (tavernBars > 0) {
    dynamicFunction = 'tavern';
  } else if (hearthCafes > 0) {
    dynamicFunction = 'hearth_cafe';
  } else if (gameHalls > 0) {
    dynamicFunction = 'entertainment_hall';
  } else if (productionStations > 0) {
    dynamicFunction = 'production_hall';
  } else if (hasCooler && (stockpiles > 0 || shelves > 0)) {
    dynamicFunction = 'cold_storage';
  } else if ((stockpiles > 0 || shelves > 0) && thermal.insulation >= 0.8 && thermal.heatGainC <= 1) {
    dynamicFunction = 'cellar_storage';
  } else if (stoves > 0 || (campfires > 0 && tables === 0)) {
    dynamicFunction = 'kitchen';
  } else if (tables > 0 && pins === 0) {
    dynamicFunction = 'dining';
  } else if (pins > 0) {
    dynamicFunction = 'recreation';
  } else if (researchBenches > 0) {
    dynamicFunction = 'lab';
  } else if (stockpiles > 0 || shelves > 0) {
    dynamicFunction = 'storage';
  } else {
    dynamicFunction = 'workshop';
  }

  // Crowding: effective occupancy against floor area (4 tiles per sleeper/user is comfortable).
  const effectiveUsers = Math.max(occupantCount, regularBeds + medBeds, 1);
  // A couple shares intimacy well, needing slightly less floor space than two strangers.
  const spacePerUser = room.tileCount / (isCoupleOnlyRoom ? 1.55 : effectiveUsers);
  const crowding = Number(
    Math.max(0, Math.min(1, 1 - (spacePerUser - 1.2) / 3.8)).toFixed(2)
  );

  const cleanliness = room.cleanliness;

  // Privacy: private bedroom & couple-only bedroom score high; barracks, workstations, and excess doors reduce privacy.
  let privacy = 0.5;
  if (dynamicFunction === 'private_bedroom' || dynamicFunction === 'couple_bedroom') {
    privacy = 0.95;
  } else if (dynamicFunction === 'clinic') {
    privacy = medBeds <= 2 ? 0.82 : Math.max(0.45, 0.85 - (medBeds - 2) * 0.12);
  } else if (dynamicFunction === 'barracks') {
    const sleepers = Math.max(regularBeds, occupantCount);
    privacy = Math.max(0.12, 0.62 - (sleepers - 1) * 0.14);
  } else {
    privacy = 0.45;
  }
  if (hasWorkstations && (dynamicFunction === 'private_bedroom' || dynamicFunction === 'couple_bedroom' || dynamicFunction === 'barracks')) {
    privacy -= 0.22;
  }
  if (thermal.doorCount > 1) {
    privacy -= Math.min(0.2, (thermal.doorCount - 1) * 0.08);
  }
  privacy = Number(Math.max(0.05, Math.min(1, privacy)).toFixed(2));

  // Thermal penalty/bonus
  const thermalPenalty =
    thermal.thermalComfort === 'comfortable'
      ? 0
      : thermal.thermalComfort === 'chilly' || thermal.thermalComfort === 'warm'
        ? 0.12
        : 0.28;

  const isSocialHall =
    dynamicFunction === 'tavern' ||
    dynamicFunction === 'hearth_cafe' ||
    dynamicFunction === 'entertainment_hall';
  const venueComfortBonus =
    dynamicFunction === 'tavern'
      ? 10
      : dynamicFunction === 'hearth_cafe' || dynamicFunction === 'entertainment_hall'
        ? 9
        : dynamicFunction === 'production_hall'
          ? 5
          : 0;
  const venueMoodBonus = isSocialHall ? 3 : dynamicFunction === 'production_hall' ? 1 : 0;

  // Composite comfort score (0..100)
  const comfortScore = Math.max(
    5,
    Math.min(
      100,
      Math.round(
        room.impressiveness * 0.35 +
          cleanliness * 25 +
          privacy * 22 +
          (1 - crowding) * 18 +
          venueComfortBonus -
          thermalPenalty * 35
      )
    )
  );

  // Sleep quality multiplier (connects size/crowding, cleanliness, privacy & temperature to rest rate!)
  const sleepQualityMultiplier = Number(
    Math.max(
      0.68,
      Math.min(
        1.32,
        0.82 +
          privacy * 0.22 +
          cleanliness * 0.14 +
          (1 - crowding) * 0.14 -
          thermalPenalty * 0.45 +
          (room.hasLight ? 0.02 : 0)
      )
    ).toFixed(2)
  );

  // Recovery rate multiplier (connects cleanliness, clinic med_bed, privacy & temperature to healing/immunity!)
  const clinicBonus = dynamicFunction === 'clinic' ? 0.24 : 0;
  const recoveryRateMultiplier = Number(
    Math.max(
      0.7,
      Math.min(
        1.48,
        0.78 +
          clinicBonus +
          cleanliness * 0.22 +
          privacy * 0.12 +
          (1 - crowding) * 0.10 -
          thermalPenalty * 0.35
      )
    ).toFixed(2)
  );

  const moodCap = isSocialHall ? 8 : 6;
  const moodDelta = Math.max(
    -6,
    Math.min(
      moodCap,
      Math.round((comfortScore - 50) / 8) +
        (isCoupleOnlyRoom ? 2 : 0) +
        venueMoodBonus -
        (crowding >= 0.7 ? 2 : 0) -
        (cleanliness < 0.6 ? 2 : 0)
    )
  );

  const notes: string[] = [];
  if (isCoupleOnlyRoom) notes.push('Private couple quarters (+privacy, +mood).');
  if (dynamicFunction === 'tavern') notes.push('Frontier Tavern: warm drinks & stories lift morale (+mood, +joy).');
  if (dynamicFunction === 'hearth_cafe') notes.push('Hearth Cafe: warm brews & hearth baking restore comfort (+mood, +joy).');
  if (dynamicFunction === 'entertainment_hall') notes.push('Entertainment Hall: board games & music relieve stress (+mood, +joy).');
  if (dynamicFunction === 'production_hall') notes.push(`Production Hall: ${productionStations} craft station(s) indoors.`);
  if (dynamicFunction === 'barracks' && couplesInside.length > 0) {
    notes.push('Bonded couple sharing a barracks; propose a couple bedroom.');
  }
  if (crowding >= 0.6) notes.push(`Crowded (${room.tileCount} tiles for ${effectiveUsers} users).`);
  if (cleanliness < 0.75) notes.push(`Dirty floor (${Math.round(cleanliness * 100)}% clean).`);
  if (thermal.openDoorCount > 0 && Math.abs(thermal.doorExchangeDeltaC) >= 1) {
    notes.push(`Open door shifting room temp by ${thermal.doorExchangeDeltaC > 0 ? '+' : ''}${thermal.doorExchangeDeltaC}°C.`);
  }

  return {
    roomId: room.id,
    baseKind: room.kind,
    dynamicFunction,
    roomLabel: DYNAMIC_ROOM_LABELS[dynamicFunction],
    area: room.tileCount,
    bedCount: regularBeds + medBeds,
    medBedCount: medBeds,
    occupantIds,
    occupantCount,
    couplesInside,
    couplePrivacySatisfied: isCoupleOnlyRoom,
    crowding,
    cleanliness,
    privacy,
    impressiveness: room.impressiveness,
    comfortScore,
    roomTemp: thermal.roomTemp,
    thermalComfort: thermal.thermalComfort,
    sleepQualityMultiplier,
    recoveryRateMultiplier,
    moodDelta,
    hasWorkstations,
    notes,
  };
}

export function analyzeAllRooms(
  state: GameState,
  options?: ThermalOptions
): RoomDynamicsReport[] {
  const idx = getColonyIndex(state);
  const thermalMap = computeRoomTemperatures(state, options);
  const reports: RoomDynamicsReport[] = [];
  for (const [rid, room] of idx.rooms) {
    const thermal = thermalMap.get(rid) ?? getRoomTemperature(state, rid, options);
    reports.push(buildRoomReport(state, room, thermal));
  }
  return reports.sort((a, b) => a.roomId - b.roomId);
}

export function analyzeRoomDynamics(
  state: GameState,
  roomId: number,
  options?: ThermalOptions
): RoomDynamicsReport | null {
  const idx = getColonyIndex(state);
  const room = idx.rooms.get(roomId);
  if (!room) return null;
  const thermal = getRoomTemperature(state, roomId, options);
  return buildRoomReport(state, room, thermal);
}

export function getPawnSleepAndRecoveryModifiers(
  state: GameState,
  pawn: Pawn,
  options?: ThermalOptions
): {
  roomId: number;
  dynamicFunction: DynamicRoomFunction;
  sleepQualityMultiplier: number;
  recoveryRateMultiplier: number;
  moodDelta: number;
  privacy: number;
  crowding: number;
  cleanliness: number;
  roomTemp: number;
} {
  const targetX = isResting(pawn) && pawn.job.targetX != null ? pawn.job.targetX : Math.floor(pawn.x);
  const targetY = isResting(pawn) && pawn.job.targetY != null ? pawn.job.targetY : Math.floor(pawn.y);
  const room = getRoomAt(state, targetX, targetY);
  if (!room) {
    const ambient = getAmbientTemperature(state);
    const harsh = ambient <= 2 || ambient >= 36;
    return {
      roomId: 0,
      dynamicFunction: 'outdoors',
      sleepQualityMultiplier: harsh ? 0.65 : 0.78,
      recoveryRateMultiplier: harsh ? 0.68 : 0.80,
      moodDelta: harsh ? -5 : -3,
      privacy: 0.1,
      crowding: 0,
      cleanliness: 0.65,
      roomTemp: ambient,
    };
  }
  const report = analyzeRoomDynamics(state, room.id, options)!;
  return {
    roomId: report.roomId,
    dynamicFunction: report.dynamicFunction,
    sleepQualityMultiplier: report.sleepQualityMultiplier,
    recoveryRateMultiplier: report.recoveryRateMultiplier,
    moodDelta: report.moodDelta,
    privacy: report.privacy,
    crowding: report.crowding,
    cleanliness: report.cleanliness,
    roomTemp: report.roomTemp,
  };
}

// ============================================================================
// Passive Storage Shelf-Life Modifier (RF-269)
// ============================================================================

export interface StorageShelfLifeReport {
  roomId: number;
  kind: 'active_freezer' | 'stone_cellar' | 'sheltered_pantry' | 'warm_room' | 'outdoor_stockpile';
  roomTemp: number;
  ambientTemp: number;
  insulation: number;
  shelfCount: number;
  cleanliness: number;
  openDoorCount: number;
  /** 0 = frozen (no spoilage), <1 = slower spoilage, 1 = ambient baseline, >1 = accelerated spoilage. */
  spoilageRateMultiplier: number;
  /** Effective shelf-life multiplier (Infinity when frozen; >1.0 when passively preserved). */
  shelfLifeMultiplier: number;
  doorHeatPenalty: number;
  hasActiveCooler: boolean;
  coolerShedByPower: boolean;
  recommendation: string;
}

export function evaluatePassiveStorage(
  state: GameState,
  target?: number | Point,
  options?: ThermalOptions
): StorageShelfLifeReport {
  const idx = getColonyIndex(state);
  const ambientTemp = getAmbientTemperature(state);
  const shedEval = evaluateLoadShedding(state, options?.policy);
  const shedKeys = new Set(shedEval.shedLoads.map((l) => `${l.x},${l.y}`));
  const power = getColonyPower(state);
  const gridPowered = state.weather.type !== 'solar_flare' && (power.powered || shedEval.activeLoads.length > 0);

  const roomId =
    typeof target === 'number'
      ? target
      : target
        ? (getRoomAt(state, target.x, target.y)?.id ?? 0)
        : 0;

  const tempSpoilageRate = (t: number) => {
    if (t <= 0) return 0;
    if (t < 10) return 0.42;
    if (t <= 20) return 0.72 + ((t - 10) / 10) * 0.18; // 0.72..0.90
    if (t <= 30) return 0.90 + ((t - 20) / 10) * 0.45; // 0.90..1.35
    return 1.35 + Math.min(1.05, (t - 30) * 0.055);
  };

  if (roomId <= 0 || !idx.rooms.has(roomId)) {
    const rainPenalty = state.weather.type === 'rain' ? 0.25 : 0;
    const exposurePenalty = ambientTemp > 0 ? 0.22 : 0;
    const baseRate = tempSpoilageRate(ambientTemp);
    const rate = baseRate === 0 ? 0 : Number((baseRate + exposurePenalty + rainPenalty).toFixed(2));
    return {
      roomId: 0,
      kind: 'outdoor_stockpile',
      roomTemp: ambientTemp,
      ambientTemp,
      insulation: 0,
      shelfCount: 0,
      cleanliness: 0.6,
      openDoorCount: 0,
      spoilageRateMultiplier: rate,
      shelfLifeMultiplier: rate === 0 ? Infinity : Number((1 / rate).toFixed(2)),
      doorHeatPenalty: 0,
      hasActiveCooler: false,
      coolerShedByPower: false,
      recommendation:
        ambientTemp >= 24
          ? 'Move rations into an enclosed stone cellar with shelves or build a powered cooler.'
          : 'Enclose food storage under a roof with shelves to slow spoilage.',
    };
  }

  const room = idx.rooms.get(roomId)!;
  const thermal = getRoomTemperature(state, roomId, options);
  let shelfCount = 0;
  let coolerTiles = 0;
  let activeCoolers = 0;
  let coolerShed = false;
  let heatSources = 0;

  for (let y = 1; y < idx.height - 1; y++) {
    for (let x = 1; x < idx.width - 1; x++) {
      if (idx.roomGrid[y * idx.width + x] !== roomId) continue;
      const t = state.tiles[y][x];
      const st = t.structure?.type;
      if (!st || !t.structure || t.structure.hp <= 0 || t.fire || t.designation === 'deconstruct') continue;
      if (st === 'shelf') shelfCount++;
      else if (st === 'cooler') {
        coolerTiles++;
        if (gridPowered && !shedKeys.has(`${x},${y}`)) activeCoolers++;
        else if (shedKeys.has(`${x},${y}`)) coolerShed = true;
      } else if (st === 'campfire' || st === 'stove' || st === 'heater') {
        heatSources++;
      }
    }
  }

  const hasActiveCooler = activeCoolers > 0;
  let kind: StorageShelfLifeReport['kind'];
  if (hasActiveCooler && thermal.roomTemp <= 2) {
    kind = 'active_freezer';
  } else if (heatSources > 0 || thermal.heatGainC >= 4) {
    kind = 'warm_room';
  } else if (thermal.insulation >= 0.8) {
    kind = 'stone_cellar';
  } else {
    kind = 'sheltered_pantry';
  }

  // Temperature curve for spoilage rate.
  let rate: number;
  if (thermal.roomTemp <= 0 || (hasActiveCooler && thermal.roomTemp <= 2)) {
    rate = 0;
  } else {
    rate = tempSpoilageRate(thermal.roomTemp);
  }

  if (rate > 0) {
    // Passive preservation modifiers: enclosed roof shade, stone insulation, shelves off damp ground, clean floor.
    const roofShadeBonus = 0.08;
    const insulationBonus = Math.max(0, (thermal.insulation - 0.65) * 0.55); // up to ~0.14 reduction for stone cellar
    const shelfBonus = shelfCount > 0 ? Math.min(0.16, 0.1 + (shelfCount - 1) * 0.03) : 0;
    const dirtPenalty = (1 - room.cleanliness) * 0.35;
    const doorHeatPenalty =
      thermal.openDoorCount > 0 && thermal.doorExchangeDeltaC > 0
        ? Number((thermal.doorExchangeDeltaC * 0.04).toFixed(2))
        : 0;

    rate = Math.max(0.28, rate * (1 - roofShadeBonus - insulationBonus - shelfBonus) + dirtPenalty + doorHeatPenalty);
    rate = Number(rate.toFixed(2));
    const shelfLifeMultiplier = Number((1 / rate).toFixed(2));
    const recommendation =
      coolerShed
        ? 'Cooler shed by low-power policy; stone insulation & shelves are buffering spoilage.'
        : coolerTiles > 0 && !hasActiveCooler
          ? 'Restore grid power to cooler; passive enclosure is slowing decay meanwhile.'
          : kind === 'warm_room'
            ? 'Separate cooking/heating fires from food storage to avoid accelerated spoilage.'
            : kind === 'stone_cellar'
              ? `Stone cellar extends shelf life to ${shelfLifeMultiplier}x with zero power draw.`
              : shelfCount === 0
                ? 'Add a Storage Shelf or upgrade to stone walls for better passive preservation.'
                : `Sheltered pantry extends shelf life to ${shelfLifeMultiplier}x.`;

    return {
      roomId,
      kind,
      roomTemp: thermal.roomTemp,
      ambientTemp,
      insulation: thermal.insulation,
      shelfCount,
      cleanliness: room.cleanliness,
      openDoorCount: thermal.openDoorCount,
      spoilageRateMultiplier: rate,
      shelfLifeMultiplier,
      doorHeatPenalty,
      hasActiveCooler,
      coolerShedByPower: coolerShed,
      recommendation,
    };
  }

  return {
    roomId,
    kind,
    roomTemp: thermal.roomTemp,
    ambientTemp,
    insulation: thermal.insulation,
    shelfCount,
    cleanliness: room.cleanliness,
    openDoorCount: thermal.openDoorCount,
    spoilageRateMultiplier: 0,
    shelfLifeMultiplier: Infinity,
    doorHeatPenalty: 0,
    hasActiveCooler,
    coolerShedByPower: coolerShed,
    recommendation: hasActiveCooler
      ? 'Active freezer maintains sub-zero storage (zero spoilage).'
      : 'Natural frost preserves stored food without power draw.',
  };
}

/** Finds the best passive or active food storage room in the colony (for pantryCare.ts / UI wiring). */
export function getBestColonyStorageModifier(
  state: GameState,
  options?: ThermalOptions
): StorageShelfLifeReport {
  const idx = getColonyIndex(state);
  const candidateRoomIds = new Set<number>();
  for (const t of idx.stockpileTiles) {
    const rid = idx.roomGrid[t.y * idx.width + t.x];
    if (rid > 0) candidateRoomIds.add(rid);
  }
  for (const t of idx.structureTiles.shelf ?? []) {
    const rid = idx.roomGrid[t.y * idx.width + t.x];
    if (rid > 0) candidateRoomIds.add(rid);
  }
  for (const t of idx.structureTiles.cooler ?? []) {
    const rid = idx.roomGrid[t.y * idx.width + t.x];
    if (rid > 0) candidateRoomIds.add(rid);
  }

  if (candidateRoomIds.size === 0) {
    return evaluatePassiveStorage(state, 0, options);
  }

  let best: StorageShelfLifeReport | null = null;
  for (const rid of candidateRoomIds) {
    const report = evaluatePassiveStorage(state, rid, options);
    if (!best || report.spoilageRateMultiplier < best.spoilageRateMultiplier) {
      best = report;
    }
  }
  return best ?? evaluatePassiveStorage(state, 0, options);
}

// ============================================================================
// Social & Entertainment Venue Selection (Frontier Tavern, Hearth Cafe, Game Hall)
// ============================================================================

export type SocialVenueKind =
  | 'tavern_bar'
  | 'hearth_cafe'
  | 'game_hall'
  | 'horseshoe_pin'
  | 'table';

export interface SocialVenueChoice {
  x: number;
  y: number;
  tile: Tile;
  venueKind: SocialVenueKind;
  venueName: string;
  roomLabel: string;
  indoors: boolean;
  roomId: number;
  moodBonus: number;
  stressRelief: number;
  joyGain: number;
  distance: number;
  score: number;
}

const SOCIAL_VENUE_PROFILES: Record<
  SocialVenueKind,
  {
    venueName: string;
    moodBonus: number;
    stressRelief: number;
    joyGain: number;
    baseAppeal: number;
    indoorBonus: number;
  }
> = {
  tavern_bar: {
    venueName: 'Frontier Tavern',
    moodBonus: 10,
    stressRelief: 28,
    joyGain: 26,
    baseAppeal: 38,
    indoorBonus: 14,
  },
  hearth_cafe: {
    venueName: 'Hearth Cafe',
    moodBonus: 9,
    stressRelief: 26,
    joyGain: 24,
    baseAppeal: 36,
    indoorBonus: 14,
  },
  game_hall: {
    venueName: 'Entertainment Hall',
    moodBonus: 9,
    stressRelief: 30,
    joyGain: 28,
    baseAppeal: 37,
    indoorBonus: 14,
  },
  horseshoe_pin: {
    venueName: 'Horseshoe Pin',
    moodBonus: 6,
    stressRelief: 18,
    joyGain: 20,
    baseAppeal: 24,
    indoorBonus: 4,
  },
  table: {
    venueName: 'Dining Table',
    moodBonus: 4,
    stressRelief: 12,
    joyGain: 12,
    baseAppeal: 18,
    indoorBonus: 4,
  },
};

const SOCIAL_VENUE_TYPES: readonly SocialVenueKind[] = [
  'tavern_bar',
  'hearth_cafe',
  'game_hall',
  'horseshoe_pin',
  'table',
];

const CAFE_TRAITS = new Set(['Gourmand', 'Kind', 'Optimist', 'Wimp']);
const TAVERN_TRAITS = new Set(['Socialite', 'Brave', 'Tough', 'Night Owl', 'Abrasive', 'Bloodlust']);
const GAME_HALL_TRAITS = new Set(['Fast Walker', 'Lazy', 'Trigger-Happy', 'Loner', 'Industrious']);

function venueVarietyBias(pawnId: string | undefined, day: number, kind: SocialVenueKind): number {
  if (!pawnId) return 0;
  let hash = (day * 31) ^ kind.length;
  for (let i = 0; i < pawnId.length; i++) {
    hash = Math.imul(hash ^ pawnId.charCodeAt(i), 2654435761);
  }
  for (let i = 0; i < kind.length; i++) {
    hash = Math.imul(hash ^ kind.charCodeAt(i), 2246822519);
  }
  const norm = ((hash >>> 0) % 1000) / 1000; // [0, 1)
  return Number((norm * 2.4).toFixed(2));
}

function venueTraitBonus(trait: string | undefined, kind: SocialVenueKind): number {
  if (!trait) return 0;
  if (kind === 'hearth_cafe' && CAFE_TRAITS.has(trait)) return 2.5;
  if (kind === 'tavern_bar' && TAVERN_TRAITS.has(trait)) return 2.5;
  if (kind === 'game_hall' && GAME_HALL_TRAITS.has(trait)) return 2.5;
  return 0;
}

/**
 * Selects the best reachable social/entertainment venue for a colonist after shifts
 * (rotating across Hearth Cafe in the morning/cold, Entertainment Hall in the afternoon,
 * and Frontier Tavern in the evening/night, weighted by enclosed indoor halls, room quality,
 * personality/variety bias, friend company, and walking distance).
 */
export function findSocialVenueTile(
  s: GameState,
  pawn: Pick<Pawn, 'x' | 'y'> & Partial<Pawn>
): SocialVenueChoice | null {
  const idx = getColonyIndex(s);
  const hour = s.hour;
  const ambientTemp = getAmbientTemperature(s);
  const isMorningOrCold = (hour >= 6 && hour < 12) || ambientTemp <= 10;
  const isAfternoon = hour >= 12 && hour < 17;
  const isEveningOrNight = hour >= 17 || hour < 6;
  const realVenueKindsBuilt =
    ((idx.structureCounts.tavern_bar ?? 0) > 0 ? 1 : 0) +
    ((idx.structureCounts.hearth_cafe ?? 0) > 0 ? 1 : 0) +
    ((idx.structureCounts.game_hall ?? 0) > 0 ? 1 : 0);
  let best: SocialVenueChoice | null = null;

  for (const kind of SOCIAL_VENUE_TYPES) {
    const tiles = idx.structureTiles[kind];
    if (!tiles?.length) continue;
    const profile = SOCIAL_VENUE_PROFILES[kind];
    const isSocialHallKind = kind === 'tavern_bar' || kind === 'hearth_cafe' || kind === 'game_hall';

    for (const tile of tiles) {
      if (!tile.structure || tile.structure.hp <= 0 || tile.fire || tile.designation === 'deconstruct') {
        continue;
      }
      if (!canColonyReach(s, pawn.x, pawn.y, tile.x, tile.y, true)) continue;

      const room = getRoomAt(s, tile.x, tile.y);
      const indoors = room !== null;
      const roomId = room?.id ?? 0;
      const roomLabel = room
        ? room.kind === 'tavern'
          ? 'Frontier Tavern'
          : room.kind === 'cafe'
            ? 'Hearth Cafe'
            : room.kind === 'entertainment'
              ? 'Entertainment Hall'
              : room.kind === 'dining'
                ? 'Dining Hall'
                : `Indoor ${room.kind.charAt(0).toUpperCase() + room.kind.slice(1)}`
        : 'Outdoors';
      const distance = Number(Math.hypot(tile.x + 0.5 - pawn.x, tile.y + 0.5 - pawn.y).toFixed(2));
      const roomQualityBoost = room ? Math.round((room.impressiveness - 30) * 0.12) : 0;

      // Time-of-day & cold-weather rotation across Cafe, Game Hall, and Tavern
      let timeOfDayBoost = 0;
      if (kind === 'hearth_cafe' && isMorningOrCold) {
        timeOfDayBoost += 10;
      } else if (kind === 'game_hall' && isAfternoon) {
        timeOfDayBoost += 9;
      } else if (kind === 'tavern_bar' && isEveningOrNight) {
        timeOfDayBoost += 12;
      }

      // Low-joy boost for Entertainment Hall; extra cold indoor comfort for Cafe/Tavern
      const pawnJoy = pawn.joy ?? 75;
      const joyNeedBoost = kind === 'game_hall' && pawnJoy < 45 ? (pawnJoy < 30 ? 9 : 5) : 0;
      const coldIndoorBoost =
        indoors && ambientTemp <= 8
          ? kind === 'hearth_cafe'
            ? 2
            : kind === 'tavern_bar'
              ? 1
              : 0
          : 0;

      // Personality & deterministic per-pawn variety bias when multiple real venues exist
      const traitBoost = isSocialHallKind ? venueTraitBonus(pawn.trait, kind) : 0;
      const varietyBoost =
        isSocialHallKind && realVenueKindsBuilt >= 2 ? venueVarietyBias(pawn.id, s.day, kind) : 0;

      // Friend company & anti-pileup crowding balance across active visitors
      let companyMod = 0;
      if (isSocialHallKind) {
        let visitors = 0;
        let friendPresent = false;
        for (const other of s.pawns) {
          if (other.faction !== 'colony' || other.dead || !isAtCamp(other) || other.id === pawn.id) continue;
          const visitingTile =
            (other.job.type === 'recreation' || other.job.type === 'hearth') &&
            other.job.targetX === tile.x &&
            other.job.targetY === tile.y;
          if (!visitingTile) continue;
          visitors++;
          if (pawn.id) {
            const opinion = s.relationships?.[pawn.id]?.[other.id]?.opinion ?? 0;
            if (opinion >= 15) friendPresent = true;
          }
        }
        if (visitors >= 1 && visitors <= 2) {
          companyMod = friendPresent ? 3 : 1.5;
        } else if (visitors >= 3 && realVenueKindsBuilt >= 2) {
          companyMod = -4;
        }
      }

      const score = Number(
        (
          profile.baseAppeal +
          (indoors ? profile.indoorBonus : 0) +
          roomQualityBoost +
          timeOfDayBoost +
          joyNeedBoost +
          coldIndoorBoost +
          traitBoost +
          varietyBoost +
          companyMod -
          distance * 1.15
        ).toFixed(2)
      );

      if (!best || score > best.score || (score === best.score && distance < best.distance)) {
        best = {
          x: tile.x,
          y: tile.y,
          tile,
          venueKind: kind,
          venueName: profile.venueName,
          roomLabel,
          indoors,
          roomId,
          moodBonus: profile.moodBonus + (indoors && room && room.impressiveness >= 60 ? 2 : 0),
          stressRelief: profile.stressRelief,
          joyGain: profile.joyGain,
          distance,
          score,
        };
      }
    }
  }

  return best;
}


