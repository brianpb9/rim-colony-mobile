/**
 * RimFront Wave 42 — Proactive Colony Steward AI
 *
 * Autonomous Mining, Woodcutting, Deterministic Natural Frontier Reforestation,
 * Repair Priority Recovery & Zero-Gabut Anti-Deadlock Engine.
 *
 * Design invariants:
 * - Zero circular dependencies: pure TypeScript imports from `../types` and `../constants` only.
 * - Zero non-deterministic PRNG: 100% deterministic hash-based frontier reforestation & stable tie-breaks.
 * - Zero free resources: only marks real map tiles (`mine`/`chop`) and regrows wild saplings.
 * - Strict Autopilot isolation: `stepProactiveColonySteward` does NOTHING in manual mode
 *   (`s.autopilot?.enabled !== true`) and NOTHING during active raids/hostile threats.
 * - Bounded runtime overhead: >= 15s game-time cooldown, flat typed-array flood fills (< 0.1ms avg).
 */

import { SECONDS_PER_DAY, STRUCTURES } from '../constants';
import type { BiomeType, GameState, Pawn, RoleType, Tile } from '../types';

// ---------------------------------------------------------------------------
// Constants & Thresholds
// ---------------------------------------------------------------------------

/** Minimum game-time cooldown (in seconds) between proactive steward evaluations. */
export const STEWARD_COOLDOWN_SEC = 15;

/** Colony work hours during which idle colonists trigger proactive gathering. */
export const STEWARD_WORK_HOUR_START = 6;
export const STEWARD_WORK_HOUR_END = 20;

/** Proactive mining triggers & caps. */
export const STEWARD_MINE_STEEL_THRESHOLD = 95;
export const STEWARD_MINE_STONE_THRESHOLD = 85;
export const STEWARD_MINE_MAX_ACTIVE = 4;
export const STEWARD_MINE_MAX_PER_STEP = 3;

/** Proactive woodcutting triggers & caps. */
export const STEWARD_CHOP_WOOD_THRESHOLD = 110;
export const STEWARD_CHOP_REPAIR_WOOD_THRESHOLD = 40;
export const STEWARD_CHOP_MAX_ACTIVE = 4;
export const STEWARD_CHOP_MAX_PER_STEP = 3;

/** Minimum healthy idle adults during work hours to proactively queue gathering when stocks are abundant. */
export const STEWARD_IDLE_TRIGGER_COUNT = 2;
/** Effective work-hour idle trigger when wood, steel, or stone are below healthy colony targets. */
export const STEWARD_LOW_STOCK_IDLE_TRIGGER_COUNT = 1;
export const STEWARD_HEALTHY_STEEL_TARGET = 180;
export const STEWARD_HEALTHY_STONE_TARGET = 160;
export const STEWARD_HEALTHY_WOOD_TARGET = 220;

/** Expanding radial scan rings around colony center (6 -> 16 -> full map). */
export const STEWARD_SCAN_RADII = [6, 16, Number.POSITIVE_INFINITY] as const;

/** Biome healthy exterior wild-tree targets for daily frontier reforestation. */
export const STEWARD_REFOREST_TARGETS: Readonly<Record<BiomeType, number>> = {
  temperate: 28,
  tundra: 16,
  desert: 10,
};

export const STEWARD_REFOREST_MAX_PER_DAY = 2;
export const STEWARD_REFOREST_SAPLING_HP = 55;
export const STEWARD_REFOREST_MIN_CENTER_DIST = 8;

/** Stuck duration threshold (in game days) before an unpaid blocked/gathering project is cleared. */
export const STEWARD_PROJECT_DEADLOCK_DAYS = 1.5;

/** Spatial hazard exclusion radii around active fires & hostiles. */
export const STEWARD_FIRE_EXCLUSION_RADIUS = 4;
export const STEWARD_RAIDER_EXCLUSION_RADIUS = 8;

/** Ambient freeze threshold (°C) below which coatless exterior logging is paused. */
export const STEWARD_LETHAL_FREEZE_TEMP_C = -8;

const ALL_ROLES: readonly RoleType[] = [
  'builder',
  'miner',
  'grower',
  'cook',
  'doctor',
  'hauler',
  'researcher',
] as const;

const CARDINAL_DIRS: ReadonlyArray<readonly [number, number]> = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
];

// ---------------------------------------------------------------------------
// Public Result & Telemetry Types
// ---------------------------------------------------------------------------

export interface StewardTileCoord {
  x: number;
  y: number;
}

export interface ProactiveMiningResult {
  marked: number;
  steelMarked: number;
  stoneMarked: number;
  coords: StewardTileCoord[];
}

export interface ProactiveChoppingResult {
  marked: number;
  skippedFreeze: boolean;
  coords: StewardTileCoord[];
}

export interface FrontierReforestationResult {
  treesRegrown: number;
  wildTreesBefore: number;
  wildTreesAfter: number;
  biomeTarget: number;
  coords: StewardTileCoord[];
}

export interface ProactiveMaintenanceResult {
  repairsQueued: number;
  damagedStructuresCount: number;
  damagedWoodWallsCount: number;
  builderRestoredId: string | null;
  builderRestoredName: string | null;
  staleReservationsCleared: number;
  deadlocksCleared: number;
  clearedProjectIds: string[];
}

export interface ColonyInitiativeReport {
  activeMineOrders: number;
  activeChopOrders: number;
  damagedStructuresCount: number;
  damagedWoodWallsCount: number;
  idleHealthyAdults: number;
  wildTreesCount: number;
  biomeTreeTarget: number;
  reforestNeeded: boolean;
  deadlockedProjectsCount: number;
  hasCapableBuilder: boolean;
  ambientTempC: number;
  isSafeCamp: boolean;
  recommendations: string[];
  summaryLine: string;
}

export interface ProactiveStewardOptions {
  /** Minimum cooldown in game seconds (enforced >= 15s unless `force` is true). */
  cooldownSec?: number;
  /** Bypass the 15s cooldown check (still strictly obeys autopilot & active-raid gates). */
  force?: boolean;
}

export interface ProactiveStewardStepResult {
  ran: boolean;
  skippedReason?: 'manual_mode' | 'game_ended' | 'active_raid' | 'cooldown';
  minedMarked: number;
  steelMarked: number;
  stoneMarked: number;
  choppedMarked: number;
  treesRegrown: number;
  repairsQueued: number;
  damagedWoodWalls: number;
  builderRestoredId: string | null;
  builderRestoredName: string | null;
  staleReservationsCleared: number;
  deadlocksCleared: number;
  clearedProjectIds: string[];
  summaryLine: string;
}

// ---------------------------------------------------------------------------
// Per-GameState Deterministic Runtime Bookkeeping (WeakMap — zero save bloat)
// ---------------------------------------------------------------------------

interface StewardRuntimeState {
  lastStepAt: number;
  lastReforestDay: number;
  projectStuckSince: Map<string, number>;
}

const runtimeByState = new WeakMap<GameState, StewardRuntimeState>();

function getRuntime(s: GameState): StewardRuntimeState {
  let rt = runtimeByState.get(s);
  if (!rt) {
    rt = {
      lastStepAt: Number.NEGATIVE_INFINITY,
      lastReforestDay: -1,
      projectStuckSince: new Map<string, number>(),
    };
    runtimeByState.set(s, rt);
  }
  // If time or day moved backward (e.g., fixture reuse), normalize cleanly.
  if (Number.isFinite(rt.lastStepAt) && rt.lastStepAt > s.gameTime) {
    rt.lastStepAt = Number.NEGATIVE_INFINITY;
  }
  if (rt.lastReforestDay > s.day) {
    rt.lastReforestDay = -1;
  }
  return rt;
}

/** Clears cached cooldown / daily reforestation bookkeeping for a GameState. */
export function resetProactiveStewardRuntime(s: GameState): void {
  runtimeByState.delete(s);
}

// ---------------------------------------------------------------------------
// Deterministic Hash & Pure Environment Helpers
// ---------------------------------------------------------------------------

/**
 * Pure 32-bit deterministic hash mixing `(mapSeed, day, salt)` with zero non-seeded randomness.
 */
export function hashStewardSeed(mapSeed: number, day: number, salt: number): number {
  const s0 = (Number.isFinite(mapSeed) ? Math.trunc(mapSeed) : 1337) >>> 0;
  const d0 = (Number.isFinite(day) ? Math.trunc(day) : 1) >>> 0;
  const k0 = (Number.isFinite(salt) ? Math.trunc(salt) : 0) >>> 0;

  let h = (s0 ^ Math.imul(d0 + 0x9e3779b9, 0x85ebca6b)) >>> 0;
  h = (h ^ Math.imul(k0 + 0x7f4a7c15, 0xc2b2ae35)) >>> 0;
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Pure ambient temperature model matching `engine.ts` without circular imports.
 */
export function computeStewardAmbientTemperature(
  s: Pick<GameState, 'biome' | 'season' | 'hour' | 'weather'>
): number {
  const base = s.biome === 'desert' ? 31 : s.biome === 'tundra' ? -5 : 19;
  const seasonDelta =
    s.season === 'summer'
      ? 9
      : s.season === 'winter'
        ? -14
        : s.season === 'autumn'
          ? -3
          : 0;
  const diurnal = Math.sin(((s.hour - 8) / 24) * Math.PI * 2) * (s.biome === 'desert' ? 9 : 6);
  let weatherDelta = 0;
  const weatherKind = String(s.weather?.type ?? 'clear');
  if (weatherKind === 'heatwave' || weatherKind === 'heat_wave') weatherDelta = 14;
  else if (weatherKind === 'cold_snap') weatherDelta = -16;
  else if (weatherKind === 'storm') weatherDelta = -5;
  else if (weatherKind === 'rain') weatherDelta = -3;
  return Math.round(base + seasonDelta + diurnal + weatherDelta);
}

function isAutopilotEnabled(s: GameState): boolean {
  return s.autopilot?.enabled === true && s.living?.disabled !== true;
}

function isStewardWorkHour(hour: number): boolean {
  return hour >= STEWARD_WORK_HOUR_START && hour <= STEWARD_WORK_HOUR_END;
}

function isPawnOnExpedition(s: GameState, p: Pawn): boolean {
  if (p.awayOnExpeditionId) return true;
  if (!s.activeExpeditions || s.activeExpeditions.length === 0) return false;
  for (let i = 0; i < s.activeExpeditions.length; i++) {
    if (s.activeExpeditions[i].pawnIds.includes(p.id)) return true;
  }
  return false;
}

function isHealthyCapableColonist(s: GameState, p: Pawn): boolean {
  if (p.faction !== 'colony' || p.dead || p.downed || p.drafted) return false;
  if (isPawnOnExpedition(s, p)) return false;
  if (p.mentalBreakUntil > s.gameTime) return false;
  if (p.hp <= 20 || p.bleeding > 0.2) return false;
  return true;
}

function getRolePriority(p: Pawn, role: RoleType): number {
  if (!p.roles?.[role]) return 0;
  const prio = p.priorities?.[role];
  return prio !== undefined ? prio : 2;
}

function isIdleOrGabutJob(p: Pawn): boolean {
  if (p.job?.type === 'idle') return true;
  const label = (p.job?.label ?? '').toLowerCase();
  return label.includes('taking a breather') || label.includes('strolling colony');
}

function countIdleHealthyAdults(s: GameState): number {
  let count = 0;
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    if (!p.isYouth && isHealthyCapableColonist(s, p) && isIdleOrGabutJob(p)) {
      count++;
    }
  }
  return count;
}

function isHostileStewardThreat(p: Pawn): boolean {
  if (p.dead || p.downed || p.fleeing) return false;
  if (p.faction === 'raider') return true;
  if (p.faction !== 'animal') return false;
  const explicitHostile = (p as Pawn & { hostile?: boolean }).hostile;
  if (explicitHostile !== undefined) return explicitHostile === true;
  if (p.job?.type === 'attack') return true;
  const labelLower = (p.job?.label ?? '').toLowerCase();
  if (labelLower.includes('graz')) return false;
  const traitLower = (p.trait ?? '').toLowerCase();
  if (
    traitLower.includes('manhunter') ||
    traitLower.includes('hostile') ||
    traitLower.includes('predator')
  ) {
    return true;
  }
  const nameLower = (p.name ?? '').toLowerCase();
  if (
    nameLower.includes('wolf') ||
    nameLower.includes('mad ') ||
    nameLower.includes('predator') ||
    nameLower.includes('warg')
  ) {
    return true;
  }
  return false;
}

function hasWarmCoat(p: Pawn): boolean {
  return Boolean(p.worn && p.worn.condition > 0 && p.worn.pattern !== 'wrap');
}

function hasCapableWoodcutterWithWarmCoat(s: GameState): boolean {
  let anyGrower = false;
  let growerHasCoat = false;
  let anyHealthyHasCoat = false;
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    if (!isHealthyCapableColonist(s, p)) continue;
    const coat = hasWarmCoat(p);
    if (coat) anyHealthyHasCoat = true;
    if (getRolePriority(p, 'grower') > 0) {
      anyGrower = true;
      if (coat) growerHasCoat = true;
    }
  }
  return anyGrower ? growerHasCoat : anyHealthyHasCoat;
}

/**
 * Returns true when no active raid, pending raid negotiation, active defense state,
 * or living non-fleeing hostile raider/predator threatens the colony.
 */
export function isColonySafeForProactiveSteward(s: GameState): boolean {
  if (s.pendingRaidNegotiation) return false;
  if (s.defense) return false;
  for (let i = 0; i < s.pawns.length; i++) {
    if (isHostileStewardThreat(s.pawns[i])) {
      return false;
    }
  }
  return true;
}

function isWalkableForColony(tile: Tile | undefined): boolean {
  if (!tile) return false;
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return false;
  if (tile.structure) {
    const def = STRUCTURES[tile.structure.type];
    if (def && !def.walkable) return false;
  }
  return true;
}

function isRoomBarrier(tile: Tile | undefined): boolean {
  if (!tile) return true;
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return true;
  if (!tile.structure) return false;
  const t = tile.structure.type;
  return t === 'wood_wall' || t === 'stone_wall' || t === 'door';
}

function getHeatRadius(tile: Tile): number {
  const st = tile.structure?.type;
  if (!st || tile.structure?.brokenDown || tile.structure?.switchOff) return 0;
  if (st === 'heater') return 7.5;
  if (st === 'campfire') return 6.2;
  if (st === 'torch') return 4.5;
  if (st === 'hearth_cafe') return 4.2;
  if (st === 'stove') return 3.8;
  return 0;
}

function bumpGridVersion(s: GameState): void {
  s.gridVersion = (s.gridVersion ?? 0) + 1;
}

// ---------------------------------------------------------------------------
// Single-Pass Lightweight Map Scan & Reachability Context
// ---------------------------------------------------------------------------

interface HeatSource {
  x: number;
  y: number;
  radius: number;
}

interface StewardScanContext {
  width: number;
  height: number;
  center: { x: number; y: number };
  exteriorMask: Uint8Array;
  reachableMask: Uint8Array;
  fireCoords: StewardTileCoord[];
  hostileCoords: StewardTileCoord[];
  heatSources: HeatSource[];
  activeMineOrders: number;
  activeChopOrders: number;
  wildTreesCount: number;
  damagedStructures: Tile[];
  damagedWoodWallsCount: number;
  occupiedPawnTiles: Set<number>;
  groundItemTiles: Set<number>;
  reservedProjectSites: Set<number>;
}

function buildExteriorMask(s: GameState, w: number, h: number): Uint8Array {
  const mask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const enqueueIfOpen = (x: number, y: number) => {
    const idx = y * w + x;
    if (mask[idx] !== 0) return;
    const tile = s.tiles[y]?.[x];
    if (!tile || isRoomBarrier(tile)) return;
    mask[idx] = 1;
    queue[tail++] = idx;
  };

  for (let x = 0; x < w; x++) {
    enqueueIfOpen(x, 0);
    if (h > 1) enqueueIfOpen(x, h - 1);
  }
  for (let y = 1; y < h - 1; y++) {
    enqueueIfOpen(0, y);
    if (w > 1) enqueueIfOpen(w - 1, y);
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    if (cx > 0) enqueueIfOpen(cx - 1, cy);
    if (cx + 1 < w) enqueueIfOpen(cx + 1, cy);
    if (cy > 0) enqueueIfOpen(cx, cy - 1);
    if (cy + 1 < h) enqueueIfOpen(cx, cy + 1);
  }

  return mask;
}

function buildColonyReachableMask(
  s: GameState,
  w: number,
  h: number,
  center: { x: number; y: number }
): Uint8Array {
  const mask = new Uint8Array(w * h);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  const seedAt = (sx: number, sy: number) => {
    const x = Math.max(0, Math.min(w - 1, Math.floor(sx)));
    const y = Math.max(0, Math.min(h - 1, Math.floor(sy)));
    const idx = y * w + x;
    if (mask[idx] !== 0) return;
    const tile = s.tiles[y]?.[x];
    if (tile && isWalkableForColony(tile)) {
      mask[idx] = 1;
      queue[tail++] = idx;
      return;
    }
    for (let d = 0; d < CARDINAL_DIRS.length; d++) {
      const nx = x + CARDINAL_DIRS[d][0];
      const ny = y + CARDINAL_DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (mask[nIdx] !== 0) continue;
      if (isWalkableForColony(s.tiles[ny]?.[nx])) {
        mask[nIdx] = 1;
        queue[tail++] = nIdx;
      }
    }
  };

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    if (p.faction === 'colony' && !p.dead && !isPawnOnExpedition(s, p)) {
      seedAt(p.x, p.y);
    }
  }

  // Fallback to colony center if no living pawns seeded the BFS
  if (tail === 0) {
    seedAt(center.x, center.y);
  }
  // Final fallback: nearest walkable tile on map
  if (tail === 0) {
    for (let y = 0; y < h && tail === 0; y++) {
      for (let x = 0; x < w && tail === 0; x++) {
        if (isWalkableForColony(s.tiles[y]?.[x])) {
          const idx = y * w + x;
          mask[idx] = 1;
          queue[tail++] = idx;
        }
      }
    }
  }

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    for (let d = 0; d < CARDINAL_DIRS.length; d++) {
      const nx = cx + CARDINAL_DIRS[d][0];
      const ny = cy + CARDINAL_DIRS[d][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nIdx = ny * w + nx;
      if (mask[nIdx] !== 0) continue;
      if (!isWalkableForColony(s.tiles[ny]?.[nx])) continue;
      mask[nIdx] = 1;
      queue[tail++] = nIdx;
    }
  }

  return mask;
}

function buildScanContext(s: GameState): StewardScanContext {
  const w = s.width;
  const h = s.height;
  const exteriorMask = buildExteriorMask(s, w, h);

  let sumX = 0;
  let sumY = 0;
  let coreCount = 0;
  let stockSumX = 0;
  let stockSumY = 0;
  let stockCount = 0;

  const fireCoords: StewardTileCoord[] = [];
  const heatSources: HeatSource[] = [];
  const damagedStructures: Tile[] = [];
  let damagedWoodWallsCount = 0;
  let activeMineOrders = 0;
  let activeChopOrders = 0;
  let wildTreesCount = 0;

  for (let y = 0; y < h; y++) {
    const row = s.tiles[y];
    if (!row) continue;
    for (let x = 0; x < w; x++) {
      const t = row[x];
      if (!t) continue;

      if ((t.fire ?? 0) > 0.05) {
        fireCoords.push({ x, y });
      }

      if (t.designation === 'mine' && (t.natural === 'steel_ore' || t.natural === 'rock')) {
        activeMineOrders++;
      } else if (t.designation === 'chop' && t.natural === 'tree') {
        activeChopOrders++;
      }

      if (t.natural === 'tree' && exteriorMask[y * w + x] === 1) {
        wildTreesCount++;
      }

      if (t.structure) {
        const st = t.structure.type;
        if (t.structure.hp < t.structure.maxHp && t.designation !== 'deconstruct') {
          damagedStructures.push(t);
          if (st === 'wood_wall') damagedWoodWallsCount++;
        }
        const heatR = getHeatRadius(t);
        if (heatR > 0) {
          heatSources.push({ x, y, radius: heatR });
        }
        if (
          st === 'bed' ||
          st === 'med_bed' ||
          st === 'table' ||
          st === 'campfire' ||
          st === 'stove' ||
          st === 'research_bench' ||
          st === 'tavern_bar' ||
          st === 'hearth_cafe' ||
          st === 'game_hall'
        ) {
          sumX += x + 0.5;
          sumY += y + 0.5;
          coreCount++;
        }
      }

      if (t.zone === 'stockpile' && stockCount < 4) {
        stockSumX += x + 0.5;
        stockSumY += y + 0.5;
        stockCount++;
      }
    }
  }

  const center =
    coreCount > 0
      ? { x: sumX / coreCount, y: sumY / coreCount }
      : stockCount > 0
        ? { x: stockSumX / stockCount, y: stockSumY / stockCount }
        : s.landing
          ? { x: s.landing.x + 0.5, y: s.landing.y + 0.5 }
          : { x: Math.floor(w / 2) + 0.5, y: Math.floor(h / 2) + 0.5 };

  const reachableMask = buildColonyReachableMask(s, w, h, center);

  const hostileCoords: StewardTileCoord[] = [];
  const occupiedPawnTiles = new Set<number>();
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    if (p.dead) continue;
    const px = Math.floor(p.x);
    const py = Math.floor(p.y);
    if (px >= 0 && py >= 0 && px < w && py < h) {
      occupiedPawnTiles.add(py * w + px);
    }
    if (isHostileStewardThreat(p)) {
      hostileCoords.push({ x: p.x, y: p.y });
    }
  }

  const groundItemTiles = new Set<number>();
  if (Array.isArray(s.groundItems)) {
    for (let i = 0; i < s.groundItems.length; i++) {
      const g = s.groundItems[i];
      const gx = Math.floor(g.x);
      const gy = Math.floor(g.y);
      if (gx >= 0 && gy >= 0 && gx < w && gy < h) {
        groundItemTiles.add(gy * w + gx);
      }
    }
  }

  const reservedProjectSites = new Set<number>();
  if (s.autonomy?.projects) {
    for (let i = 0; i < s.autonomy.projects.length; i++) {
      const proj = s.autonomy.projects[i];
      if (proj.status === 'cancelled') continue;
      if (proj.site) {
        reservedProjectSites.add(proj.site.y * w + proj.site.x);
      }
    }
  }
  if (s.firstLight?.shortcutTiles) {
    for (let i = 0; i < s.firstLight.shortcutTiles.length; i++) {
      const pt = s.firstLight.shortcutTiles[i];
      reservedProjectSites.add(pt.y * w + pt.x);
    }
  }

  return {
    width: w,
    height: h,
    center,
    exteriorMask,
    reachableMask,
    fireCoords,
    hostileCoords,
    heatSources,
    activeMineOrders,
    activeChopOrders,
    wildTreesCount,
    damagedStructures,
    damagedWoodWallsCount,
    occupiedPawnTiles,
    groundItemTiles,
    reservedProjectSites,
  };
}

function isNearHazard(
  coords: readonly StewardTileCoord[],
  x: number,
  y: number,
  radius: number
): boolean {
  const r2 = radius * radius;
  for (let i = 0; i < coords.length; i++) {
    const dx = coords[i].x - x;
    const dy = coords[i].y - y;
    if (dx * dx + dy * dy <= r2) return true;
  }
  return false;
}

function isWarmedByHeatSource(heatSources: readonly HeatSource[], x: number, y: number): boolean {
  for (let i = 0; i < heatSources.length; i++) {
    const h = heatSources[i];
    if (Math.hypot(h.x - x, h.y - y) + 1 <= h.radius) return true;
  }
  return false;
}

function hasSafeReachableAdjacentStandingTile(
  s: GameState,
  ctx: StewardScanContext,
  x: number,
  y: number
): boolean {
  const w = ctx.width;
  const h = ctx.height;
  for (let d = 0; d < CARDINAL_DIRS.length; d++) {
    const nx = x + CARDINAL_DIRS[d][0];
    const ny = y + CARDINAL_DIRS[d][1];
    if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
    const nTile = s.tiles[ny]?.[nx];
    if (!nTile) continue;
    if ((nTile.fire ?? 0) > 0.05) continue;
    if (!isWalkableForColony(nTile)) continue;
    if (ctx.reachableMask[ny * w + nx] === 1) return true;
  }
  return false;
}

interface RankedTileCandidate {
  tile: Tile;
  dist: number;
  ring: number;
}

function ringForDistance(d: number): number {
  for (let i = 0; i < STEWARD_SCAN_RADII.length; i++) {
    if (d <= STEWARD_SCAN_RADII[i]) return i;
  }
  return STEWARD_SCAN_RADII.length - 1;
}

function compareCandidates(a: RankedTileCandidate, b: RankedTileCandidate): number {
  if (a.ring !== b.ring) return a.ring - b.ring;
  if (Math.abs(a.dist - b.dist) > 1e-6) return a.dist - b.dist;
  if (a.tile.y !== b.tile.y) return a.tile.y - b.tile.y;
  return a.tile.x - b.tile.x;
}

// ---------------------------------------------------------------------------
// A. Proactive Autonomous Mining Designation
// ---------------------------------------------------------------------------

function runProactiveMining(s: GameState, ctx: StewardScanContext): ProactiveMiningResult {
  const empty: ProactiveMiningResult = { marked: 0, steelMarked: 0, stoneMarked: 0, coords: [] };
  if (!isAutopilotEnabled(s) || s.gameOver || s.victory) return empty;
  if (!isColonySafeForProactiveSteward(s)) return empty;
  if (ctx.activeMineOrders >= STEWARD_MINE_MAX_ACTIVE) return empty;

  const needSteel = s.resources.steel < STEWARD_MINE_STEEL_THRESHOLD;
  const needStone = s.resources.stone < STEWARD_MINE_STONE_THRESHOLD;
  const belowHealthyMineralTargets =
    s.resources.steel < STEWARD_HEALTHY_STEEL_TARGET ||
    s.resources.stone < STEWARD_HEALTHY_STONE_TARGET;
  const effectiveIdleTrigger = belowHealthyMineralTargets
    ? STEWARD_LOW_STOCK_IDLE_TRIGGER_COUNT
    : STEWARD_IDLE_TRIGGER_COUNT;
  const idleCount = countIdleHealthyAdults(s);
  const idleTrigger = idleCount >= effectiveIdleTrigger && isStewardWorkHour(s.hour);

  if (!needSteel && !needStone && !idleTrigger) return empty;

  const remainingCap = Math.max(0, STEWARD_MINE_MAX_ACTIVE - ctx.activeMineOrders);
  const quota = Math.min(STEWARD_MINE_MAX_PER_STEP, remainingCap);
  if (quota <= 0) return empty;

  const steelCandidates: RankedTileCandidate[] = [];
  const rockCandidates: RankedTileCandidate[] = [];
  const w = ctx.width;
  const h = ctx.height;

  for (let y = 0; y < h; y++) {
    const row = s.tiles[y];
    if (!row) continue;
    for (let x = 0; x < w; x++) {
      const t = row[x];
      if (!t) continue;
      if (t.natural !== 'steel_ore' && t.natural !== 'rock') continue;
      if (t.designation !== 'none') continue;
      if (t.structure || t.blueprint) continue;
      if ((t.fire ?? 0) > 0.05) continue;
      if (t.zone !== 'none') continue;
      if (ctx.reservedProjectSites.has(y * w + x)) continue;
      if (isNearHazard(ctx.fireCoords, x, y, STEWARD_FIRE_EXCLUSION_RADIUS)) continue;
      if (isNearHazard(ctx.hostileCoords, x, y, STEWARD_RAIDER_EXCLUSION_RADIUS)) continue;
      if (!hasSafeReachableAdjacentStandingTile(s, ctx, x, y)) continue;

      const dist = Math.hypot(x + 0.5 - ctx.center.x, y + 0.5 - ctx.center.y);
      const entry: RankedTileCandidate = { tile: t, dist, ring: ringForDistance(dist) };
      if (t.natural === 'steel_ore') steelCandidates.push(entry);
      else rockCandidates.push(entry);
    }
  }

  steelCandidates.sort(compareCandidates);
  rockCandidates.sort(compareCandidates);

  const selected: Tile[] = [];
  let steelIdx = 0;
  let rockIdx = 0;

  const pickSteel = () => {
    if (steelIdx < steelCandidates.length) {
      selected.push(steelCandidates[steelIdx++].tile);
      return true;
    }
    return false;
  };
  const pickRock = () => {
    if (rockIdx < rockCandidates.length) {
      selected.push(rockCandidates[rockIdx++].tile);
      return true;
    }
    return false;
  };

  if (needSteel && needStone) {
    // Prioritize steel_ore veins when steel < 95 while also guaranteeing stone quarry progress.
    const steelTarget = Math.min(quota >= 2 ? 2 : 1, quota);
    while (selected.length < steelTarget && pickSteel()) {
      // keep picking steel
    }
    while (selected.length < quota && pickRock()) {
      // fill remaining with rock
    }
    while (selected.length < quota && pickSteel()) {
      // top up with any extra steel if rock ran out
    }
  } else if (needSteel) {
    while (selected.length < quota && pickSteel()) {
      // prioritize steel_ore across 6 -> 16 -> full map
    }
    if (idleTrigger) {
      while (selected.length < quota && pickRock()) {
        // idle workers can quarry rock if map is out of steel_ore
      }
    }
  } else if (needStone) {
    while (selected.length < quota && pickRock()) {
      // prioritize rock across 6 -> 16 -> full map
    }
    if (idleTrigger) {
      while (selected.length < quota && pickSteel()) {
        // idle workers can mine steel_ore if map is out of rock
      }
    }
  } else {
    // Idle anti-gabut work during daytime: favor whichever mineral reserve is lower.
    const preferSteelFirst = s.resources.steel <= s.resources.stone;
    while (selected.length < quota) {
      const ok = preferSteelFirst ? pickSteel() || pickRock() : pickRock() || pickSteel();
      if (!ok) break;
    }
  }

  let steelMarked = 0;
  let stoneMarked = 0;
  const coords: StewardTileCoord[] = [];

  for (let i = 0; i < selected.length; i++) {
    const t = selected[i];
    t.designation = 'mine';
    ctx.activeMineOrders++;
    coords.push({ x: t.x, y: t.y });
    if (t.natural === 'steel_ore') steelMarked++;
    else stoneMarked++;
  }

  if (selected.length > 0) {
    bumpGridVersion(s);
  }

  return {
    marked: selected.length,
    steelMarked,
    stoneMarked,
    coords,
  };
}

/**
 * Proactive Autonomous Mining Designation.
 * Strictly gated to Autopilot mode and safe camp. Scans expanding radii `6 -> 16 -> full map`
 * for walkable-adjacent `steel_ore` and `rock` tiles and marks up to 3 tiles with `mine`.
 */
export function stepProactiveMining(s: GameState): ProactiveMiningResult {
  if (!isAutopilotEnabled(s) || s.gameOver || s.victory) {
    return { marked: 0, steelMarked: 0, stoneMarked: 0, coords: [] };
  }
  if (!isColonySafeForProactiveSteward(s)) {
    return { marked: 0, steelMarked: 0, stoneMarked: 0, coords: [] };
  }
  const ctx = buildScanContext(s);
  return runProactiveMining(s, ctx);
}

// ---------------------------------------------------------------------------
// B. Proactive Autonomous Woodcutting Designation
// ---------------------------------------------------------------------------

function runProactiveChopping(s: GameState, ctx: StewardScanContext): ProactiveChoppingResult {
  const empty: ProactiveChoppingResult = { marked: 0, skippedFreeze: false, coords: [] };
  if (!isAutopilotEnabled(s) || s.gameOver || s.victory) return empty;
  if (!isColonySafeForProactiveSteward(s)) return empty;
  if (ctx.activeChopOrders >= STEWARD_CHOP_MAX_ACTIVE) return empty;

  const lowWood = s.resources.wood < STEWARD_CHOP_WOOD_THRESHOLD;
  const repairWoodUrgent =
    ctx.damagedWoodWallsCount > 0 && s.resources.wood < STEWARD_CHOP_REPAIR_WOOD_THRESHOLD;
  const belowHealthyWoodTarget = s.resources.wood < STEWARD_HEALTHY_WOOD_TARGET;
  const effectiveIdleTrigger = belowHealthyWoodTarget
    ? STEWARD_LOW_STOCK_IDLE_TRIGGER_COUNT
    : STEWARD_IDLE_TRIGGER_COUNT;
  const idleCount = countIdleHealthyAdults(s);
  const idleTrigger = idleCount >= effectiveIdleTrigger && isStewardWorkHour(s.hour);

  if (!lowWood && !repairWoodUrgent && !idleTrigger) return empty;

  const ambientTemp = computeStewardAmbientTemperature(s);
  const coatReady = hasCapableWoodcutterWithWarmCoat(s);
  const lethalSubZero =
    (ambientTemp <= STEWARD_LETHAL_FREEZE_TEMP_C ||
      (ambientTemp < 0 && s.weather?.type === 'cold_snap')) &&
    !coatReady;

  const remainingCap = Math.max(0, STEWARD_CHOP_MAX_ACTIVE - ctx.activeChopOrders);
  const quota = Math.min(STEWARD_CHOP_MAX_PER_STEP, remainingCap);
  if (quota <= 0) return empty;

  const candidates: RankedTileCandidate[] = [];
  let sawBlockedColdTree = false;
  const w = ctx.width;
  const h = ctx.height;

  for (let y = 0; y < h; y++) {
    const row = s.tiles[y];
    if (!row) continue;
    for (let x = 0; x < w; x++) {
      const t = row[x];
      if (!t) continue;
      if (t.natural !== 'tree') continue;
      if (t.designation !== 'none') continue;
      if (t.structure || t.blueprint) continue;
      if ((t.fire ?? 0) > 0.05) continue;
      if (t.zone !== 'none') continue;
      const idx = y * w + x;
      if (ctx.exteriorMask[idx] !== 1) continue;
      if (ctx.reachableMask[idx] !== 1) continue;
      if (isNearHazard(ctx.fireCoords, x, y, STEWARD_FIRE_EXCLUSION_RADIUS)) continue;
      if (isNearHazard(ctx.hostileCoords, x, y, STEWARD_RAIDER_EXCLUSION_RADIUS)) continue;

      if (lethalSubZero && !isWarmedByHeatSource(ctx.heatSources, x, y)) {
        sawBlockedColdTree = true;
        continue;
      }

      const dist = Math.hypot(x + 0.5 - ctx.center.x, y + 0.5 - ctx.center.y);
      candidates.push({ tile: t, dist, ring: ringForDistance(dist) });
    }
  }

  candidates.sort(compareCandidates);

  const count = Math.min(quota, candidates.length);
  const coords: StewardTileCoord[] = [];
  for (let i = 0; i < count; i++) {
    const t = candidates[i].tile;
    t.designation = 'chop';
    ctx.activeChopOrders++;
    coords.push({ x: t.x, y: t.y });
  }

  if (count > 0) {
    bumpGridVersion(s);
  }

  return {
    marked: count,
    skippedFreeze: count === 0 && lethalSubZero && sawBlockedColdTree,
    coords,
  };
}

/**
 * Proactive Autonomous Woodcutting Designation.
 * Strictly gated to Autopilot mode and safe camp. Scans expanding exterior radii
 * (skipping lethal sub-zero freeze without warm coats and fire/raider hazards) and marks up to 3 trees.
 */
export function stepProactiveChopping(s: GameState): ProactiveChoppingResult {
  if (!isAutopilotEnabled(s) || s.gameOver || s.victory) {
    return { marked: 0, skippedFreeze: false, coords: [] };
  }
  if (!isColonySafeForProactiveSteward(s)) {
    return { marked: 0, skippedFreeze: false, coords: [] };
  }
  const ctx = buildScanContext(s);
  return runProactiveChopping(s, ctx);
}

// ---------------------------------------------------------------------------
// C. Deterministic Natural Frontier Reforestation
// ---------------------------------------------------------------------------

function runFrontierReforestation(
  s: GameState,
  ctx: StewardScanContext,
  rt: StewardRuntimeState
): FrontierReforestationResult {
  const target = STEWARD_REFOREST_TARGETS[s.biome] ?? STEWARD_REFOREST_TARGETS.temperate;
  const before = ctx.wildTreesCount;

  if (s.gameOver || s.victory || !isColonySafeForProactiveSteward(s)) {
    return {
      treesRegrown: 0,
      wildTreesBefore: before,
      wildTreesAfter: before,
      biomeTarget: target,
      coords: [],
    };
  }

  if (s.day <= rt.lastReforestDay) {
    return {
      treesRegrown: 0,
      wildTreesBefore: before,
      wildTreesAfter: before,
      biomeTarget: target,
      coords: [],
    };
  }

  if (before >= target) {
    return {
      treesRegrown: 0,
      wildTreesBefore: before,
      wildTreesAfter: before,
      biomeTarget: target,
      coords: [],
    };
  }

  const maxToSprout = Math.min(STEWARD_REFOREST_MAX_PER_DAY, target - before);
  const seed = s.mapSeed ?? 1337;
  const w = ctx.width;
  const h = ctx.height;
  const minDistSq = STEWARD_REFOREST_MIN_CENTER_DIST * STEWARD_REFOREST_MIN_CENTER_DIST;

  interface SproutCandidate {
    tile: Tile;
    hash: number;
  }

  const candidates: SproutCandidate[] = [];

  for (let y = 0; y < h; y++) {
    const row = s.tiles[y];
    if (!row) continue;
    for (let x = 0; x < w; x++) {
      const t = row[x];
      if (!t) continue;
      if (t.natural !== 'none') continue;
      if (t.zone !== 'none' || t.zonePolicy) continue;
      if (t.structure || t.blueprint) continue;
      if (t.designation !== 'none') continue;
      if ((t.fire ?? 0) > 0.05) continue;
      if (t.terrain !== 'grass' && t.terrain !== 'rich_soil' && t.terrain !== 'dirt') continue;
      if (!isWalkableForColony(t)) continue;

      const idx = y * w + x;
      if (ctx.exteriorMask[idx] !== 1) continue;
      if (ctx.occupiedPawnTiles.has(idx)) continue;
      if (ctx.groundItemTiles.has(idx)) continue;
      if (ctx.reservedProjectSites.has(idx)) continue;

      const dx = x + 0.5 - ctx.center.x;
      const dy = y + 0.5 - ctx.center.y;
      if (dx * dx + dy * dy < minDistSq) continue;

      if (isNearHazard(ctx.fireCoords, x, y, STEWARD_FIRE_EXCLUSION_RADIUS)) continue;
      if (isNearHazard(ctx.hostileCoords, x, y, STEWARD_RAIDER_EXCLUSION_RADIUS)) continue;

      candidates.push({
        tile: t,
        hash: hashStewardSeed(seed, s.day, idx),
      });
    }
  }

  candidates.sort((a, b) => {
    if (a.hash !== b.hash) return a.hash - b.hash;
    if (a.tile.y !== b.tile.y) return a.tile.y - b.tile.y;
    return a.tile.x - b.tile.x;
  });

  const sproutCount = Math.min(maxToSprout, candidates.length);
  const coords: StewardTileCoord[] = [];

  for (let i = 0; i < sproutCount; i++) {
    const t = candidates[i].tile;
    t.natural = 'tree';
    t.naturalHp = STEWARD_REFOREST_SAPLING_HP;
    t.cropGrowth = 0;
    coords.push({ x: t.x, y: t.y });
  }

  if (sproutCount > 0) {
    rt.lastReforestDay = s.day;
    ctx.wildTreesCount += sproutCount;
    bumpGridVersion(s);
  }

  return {
    treesRegrown: sproutCount,
    wildTreesBefore: before,
    wildTreesAfter: before + sproutCount,
    biomeTarget: target,
    coords,
  };
}

/**
 * Deterministic Natural Frontier Reforestation.
 * Once per game day (`s.day > lastReforestDay`), if living exterior trees are below
 * biome healthy target (`temperate: 28`, `tundra: 16`, `desert: 10`), deterministically sprouts
 * up to 2 new wild trees (`naturalHp = 55`) at distance >= 8 tiles from colony center using
 * a pure hash of `(s.mapSeed, s.day)` — zero non-seeded randomness.
 */
export function stepFrontierReforestation(s: GameState): FrontierReforestationResult {
  const ctx = buildScanContext(s);
  const rt = getRuntime(s);
  return runFrontierReforestation(s, ctx, rt);
}

// ---------------------------------------------------------------------------
// D. Proactive Maintenance, Repair Readiness, Anti-Deadlock & Telemetry
// ---------------------------------------------------------------------------

function hasRemainingProjectDesignations(
  s: GameState,
  marked: ReadonlyArray<{ x: number; y: number }>,
  trees: ReadonlyArray<{ x: number; y: number }>
): boolean {
  for (let i = 0; i < marked.length; i++) {
    const pt = marked[i];
    const tile = s.tiles[pt.y]?.[pt.x];
    if (
      tile &&
      ((tile.designation === 'chop' && tile.natural === 'tree') ||
        (tile.designation === 'mine' && (tile.natural === 'rock' || tile.natural === 'steel_ore')))
    ) {
      return true;
    }
  }
  for (let i = 0; i < trees.length; i++) {
    const pt = trees[i];
    const tile = s.tiles[pt.y]?.[pt.x];
    if (tile && tile.designation === 'chop' && tile.natural === 'tree') {
      return true;
    }
  }
  return false;
}

function getDeadlockedProjectIds(
  s: GameState,
  rt: StewardRuntimeState,
  recordNewObservations: boolean
): string[] {
  const projects = s.autonomy?.projects;
  if (!projects || projects.length === 0) {
    if (recordNewObservations) rt.projectStuckSince.clear();
    return [];
  }

  const deadlockSec = STEWARD_PROJECT_DEADLOCK_DAYS * SECONDS_PER_DAY;
  const activeIds = new Set<string>();
  const deadlocked: string[] = [];

  for (let i = 0; i < projects.length; i++) {
    const p = projects[i];
    activeIds.add(p.id);
    if (p.paid || (p.status !== 'blocked' && p.status !== 'gathering')) {
      if (recordNewObservations) rt.projectStuckSince.delete(p.id);
      continue;
    }

    const hasDesignations = hasRemainingProjectDesignations(s, p.marked ?? [], p.trees ?? []);
    if (hasDesignations) {
      if (recordNewObservations) rt.projectStuckSince.delete(p.id);
      continue;
    }

    let stuckSince = rt.projectStuckSince.get(p.id);
    if (stuckSince === undefined) {
      if (p.approvedAt !== undefined && Number.isFinite(p.approvedAt) && p.approvedAt <= s.gameTime) {
        stuckSince = p.approvedAt;
      } else if (Number.isFinite(p.retryAt) && p.retryAt > 0 && p.retryAt <= s.gameTime) {
        stuckSince = p.retryAt;
      } else {
        stuckSince = s.gameTime;
      }
      if (recordNewObservations) {
        rt.projectStuckSince.set(p.id, stuckSince);
      }
    }

    if (s.gameTime - stuckSince > deadlockSec) {
      deadlocked.push(p.id);
    }
  }

  if (recordNewObservations) {
    for (const id of rt.projectStuckSince.keys()) {
      if (!activeIds.has(id)) rt.projectStuckSince.delete(id);
    }
  }

  return deadlocked;
}

function selectBestBuilderCandidate(s: GameState): Pawn | null {
  let best: Pawn | null = null;
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    if (!isHealthyCapableColonist(s, p)) continue;
    if (!best) {
      best = p;
      continue;
    }
    const pYouth = p.isYouth ? 1 : 0;
    const bYouth = best.isYouth ? 1 : 0;
    if (pYouth !== bYouth) {
      if (pYouth < bYouth) best = p;
      continue;
    }
    const pSkill = p.skills?.construction ?? 0;
    const bSkill = best.skills?.construction ?? 0;
    if (pSkill !== bSkill) {
      if (pSkill > bSkill) best = p;
      continue;
    }
    if (p.hp !== best.hp) {
      if (p.hp > best.hp) best = p;
      continue;
    }
    if (p.id < best.id) best = p;
  }
  return best;
}

function hasHealthyCapableBuilder(s: GameState): boolean {
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    if (isHealthyCapableColonist(s, p) && getRolePriority(p, 'builder') >= 1) {
      return true;
    }
  }
  return false;
}

function ensurePrioritiesObject(p: Pawn): Record<RoleType, 0 | 1 | 2 | 3 | 4> {
  if (!p.priorities) {
    const init = {} as Record<RoleType, 0 | 1 | 2 | 3 | 4>;
    for (let i = 0; i < ALL_ROLES.length; i++) {
      const r = ALL_ROLES[i];
      init[r] = p.roles?.[r] ? 2 : 0;
    }
    p.priorities = init;
  }
  return p.priorities;
}

function runProactiveMaintenanceAndAntiGabut(
  s: GameState,
  ctx: StewardScanContext,
  rt: StewardRuntimeState
): ProactiveMaintenanceResult {
  const empty: ProactiveMaintenanceResult = {
    repairsQueued: 0,
    damagedStructuresCount: ctx.damagedStructures.length,
    damagedWoodWallsCount: ctx.damagedWoodWallsCount,
    builderRestoredId: null,
    builderRestoredName: null,
    staleReservationsCleared: 0,
    deadlocksCleared: 0,
    clearedProjectIds: [],
  };

  if (!isAutopilotEnabled(s) || s.gameOver || s.victory) return empty;
  if (!isColonySafeForProactiveSteward(s)) return empty;

  let staleReservationsCleared = 0;
  let dirtyGrid = false;

  // 1. Build living colony pawn lookup for dead-reservation checks
  const livingColonyIds = new Set<string>();
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    if (p.faction === 'colony' && !p.dead && !isPawnOnExpedition(s, p)) {
      livingColonyIds.add(p.id);
    }
  }

  // 2. Clear stale claims on damaged structures (`claimedBy` pointing to dead/missing pawn)
  for (let i = 0; i < ctx.damagedStructures.length; i++) {
    const t = ctx.damagedStructures[i];
    if (t.structure?.claimedBy && !livingColonyIds.has(t.structure.claimedBy)) {
      delete t.structure.claimedBy;
      staleReservationsCleared++;
    }
  }

  // 3. Clear dead/downed pawn job reservations & stale work jobs targeting finished tiles
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    if (p.faction !== 'colony') continue;

    if ((p.dead || p.downed) && p.job && p.job.type !== 'idle' && p.job.targetX !== undefined) {
      p.job = { type: 'idle', label: 'Idle' };
      p.path = [];
      staleReservationsCleared++;
      continue;
    }

    if (!isHealthyCapableColonist(s, p)) continue;

    const j = p.job;
    if (j && j.targetX !== undefined && j.targetY !== undefined) {
      const targetTile = s.tiles[j.targetY]?.[j.targetX];
      if (j.type === 'repair' && (!targetTile?.structure || targetTile.structure.hp >= targetTile.structure.maxHp)) {
        p.job = { type: 'idle', label: 'Idle' };
        p.path = [];
        p.idleWaitUntil = 0;
        staleReservationsCleared++;
      } else if (
        j.type === 'mine' &&
        (!targetTile ||
          targetTile.designation !== 'mine' ||
          (targetTile.natural !== 'rock' && targetTile.natural !== 'steel_ore'))
      ) {
        p.job = { type: 'idle', label: 'Idle' };
        p.path = [];
        p.idleWaitUntil = 0;
        staleReservationsCleared++;
      } else if (
        j.type === 'chop' &&
        (!targetTile || targetTile.designation !== 'chop' || targetTile.natural !== 'tree')
      ) {
        p.job = { type: 'idle', label: 'Idle' };
        p.path = [];
        p.idleWaitUntil = 0;
        staleReservationsCleared++;
      }
    }
  }

  // 4. Clear stale campLife wall reservation if ancient (> 2 days) or participants are dead
  const arc = s.campLife?.arc;
  if (arc && !arc.hidden && arc.wall) {
    const wt = s.tiles[arc.wall.y]?.[arc.wall.x];
    const participantsAlive =
      livingColonyIds.has(arc.cook) ||
      livingColonyIds.has(arc.guard) ||
      livingColonyIds.has(arc.patient);
    const staleArc = s.gameTime - arc.started > 2 * SECONDS_PER_DAY || !participantsAlive;
    if (staleArc && wt?.structure && wt.structure.hp < wt.structure.maxHp) {
      delete arc.wall;
      staleReservationsCleared++;
    }
  }

  // 5. Clear stale quarry reservation when worker is dead/downed or tile is gone
  const readiness = s.living?.readiness;
  if (readiness?.quarry) {
    const q = readiness.quarry;
    const worker = s.pawns.find((p) => p.id === q.worker);
    const qTile = s.tiles[q.y]?.[q.x];
    const invalidWorker = !worker || !isHealthyCapableColonist(s, worker);
    const invalidTile = !qTile || (qTile.natural !== 'rock' && qTile.natural !== 'steel_ore');
    if (invalidWorker || invalidTile) {
      delete readiness.quarry;
      delete readiness.stoneBlock;
      readiness.stoneCheck = 0;
      staleReservationsCleared++;
    }
  }

  // 6. Guarantee at least 1 healthy capable non-downed colonist has builder priority >= 1
  //    whenever damaged structures need repair so wooden walls & infrastructure never rot forever.
  let builderRestoredId: string | null = null;
  let builderRestoredName: string | null = null;

  if (ctx.damagedStructures.length > 0 && !hasHealthyCapableBuilder(s)) {
    const bestBuilder = selectBestBuilderCandidate(s);
    if (bestBuilder) {
      bestBuilder.roles.builder = true;
      const prios = ensurePrioritiesObject(bestBuilder);
      prios.builder = 1;
      bestBuilder.idleWaitUntil = 0;
      builderRestoredId = bestBuilder.id;
      builderRestoredName = bestBuilder.name;
    }
  }

  // 7. Wake idle healthy builders/workers with stale long idleWaitUntil (or breather/stroll) when repairs or orders exist
  if (
    ctx.damagedStructures.length > 0 ||
    ctx.activeMineOrders > 0 ||
    ctx.activeChopOrders > 0
  ) {
    for (let i = 0; i < s.pawns.length; i++) {
      const p = s.pawns[i];
      if (!isHealthyCapableColonist(s, p) || !isIdleOrGabutJob(p)) continue;
      const lbl = (p.job?.label ?? '').toLowerCase();
      const isGabutWander = lbl.includes('taking a breather') || lbl.includes('strolling colony');
      if ((p.idleWaitUntil ?? 0) > s.gameTime + 1 || isGabutWander) {
        p.idleWaitUntil = 0;
        if (isGabutWander) {
          p.path = [];
          p.job = { type: 'idle', label: 'Idle' };
        }
      }
    }
  }

  // 8. Detect & clear deadlocked unpaid autonomy projects (blocked/gathering > 1.5 game days
  //    with zero remaining designated tiles) so settlement expansion resumes cleanly.
  const deadlockedIds = getDeadlockedProjectIds(s, rt, true);
  if (deadlockedIds.length > 0 && s.autonomy) {
    const deadlockedSet = new Set(deadlockedIds);
    const clearedGoals: string[] = [];

    for (let i = 0; i < s.autonomy.projects.length; i++) {
      const p = s.autonomy.projects[i];
      if (!deadlockedSet.has(p.id)) continue;
      clearedGoals.push(`${p.goal} (${p.status})`);
      // Release any dangling tile references safely
      if (Array.isArray(p.marked)) {
        for (let j = 0; j < p.marked.length; j++) {
          const pt = p.marked[j];
          const tile = s.tiles[pt.y]?.[pt.x];
          if (tile && tile.designation === 'chop' && tile.natural !== 'tree') {
            tile.designation = 'none';
            dirtyGrid = true;
          }
        }
      }
      rt.projectStuckSince.delete(p.id);
    }

    s.autonomy.projects = s.autonomy.projects.filter((p) => !deadlockedSet.has(p.id));
    s.autonomy.nextCheck = 0;
    s.autonomy.serial = (s.autonomy.serial ?? 0) + 1;
    if (!Array.isArray(s.autonomy.log)) s.autonomy.log = [];
    s.autonomy.log.unshift(
      `D${s.day} · Steward AI · Cleared ${deadlockedIds.length} deadlocked project${
        deadlockedIds.length === 1 ? '' : 's'
      } (${clearedGoals.join(', ')}) so expansion resumes.`
    );
    if (s.autonomy.log.length > 12) s.autonomy.log.length = 12;
  }

  if (dirtyGrid) {
    bumpGridVersion(s);
  }

  return {
    repairsQueued: ctx.damagedStructures.length,
    damagedStructuresCount: ctx.damagedStructures.length,
    damagedWoodWallsCount: ctx.damagedWoodWallsCount,
    builderRestoredId,
    builderRestoredName,
    staleReservationsCleared,
    deadlocksCleared: deadlockedIds.length,
    clearedProjectIds: deadlockedIds,
  };
}

/**
 * Proactive Maintenance, Repair Readiness & Anti-Deadlock Sweeper.
 * Strictly gated to Autopilot mode and safe camp.
 */
export function stepProactiveMaintenanceAndAntiGabut(s: GameState): ProactiveMaintenanceResult {
  const ctx = buildScanContext(s);
  if (!isAutopilotEnabled(s) || s.gameOver || s.victory || !isColonySafeForProactiveSteward(s)) {
    return {
      repairsQueued: 0,
      damagedStructuresCount: ctx.damagedStructures.length,
      damagedWoodWallsCount: ctx.damagedWoodWallsCount,
      builderRestoredId: null,
      builderRestoredName: null,
      staleReservationsCleared: 0,
      deadlocksCleared: 0,
      clearedProjectIds: [],
    };
  }
  const rt = getRuntime(s);
  return runProactiveMaintenanceAndAntiGabut(s, ctx, rt);
}

// ---------------------------------------------------------------------------
// Human-Readable Telemetry Report (Read-Only for Live AI Mind Feed)
// ---------------------------------------------------------------------------

/**
 * Read-only colony initiative & readiness telemetry snapshot for `AiMindFeedPanel`
 * and diagnostics. Never mutates `GameState`.
 */
export function computeColonyInitiativeReport(s: GameState): ColonyInitiativeReport {
  const ctx = buildScanContext(s);
  const rt = getRuntime(s);
  const biomeTreeTarget = STEWARD_REFOREST_TARGETS[s.biome] ?? STEWARD_REFOREST_TARGETS.temperate;
  const idleHealthyAdults = countIdleHealthyAdults(s);
  const reforestNeeded = ctx.wildTreesCount < biomeTreeTarget;
  const deadlockedProjectsCount = getDeadlockedProjectIds(s, rt, false).length;
  const hasCapableBuilder = hasHealthyCapableBuilder(s);
  const ambientTempC = computeStewardAmbientTemperature(s);
  const isSafeCamp = isColonySafeForProactiveSteward(s);
  const recommendations: string[] = [];

  if (!isSafeCamp) {
    recommendations.push(
      'Active raid or hostile threat — Steward AI holding proactive work orders until camp is safe.'
    );
  } else {
    if (ctx.damagedStructures.length > 0) {
      if (ctx.damagedWoodWallsCount > 0 && ctx.damagedWoodWallsCount === ctx.damagedStructures.length) {
        recommendations.push(
          `Dispatch Builder to repair ${ctx.damagedWoodWallsCount} damaged Timber Wall${
            ctx.damagedWoodWallsCount === 1 ? '' : 's'
          }.`
        );
      } else if (ctx.damagedWoodWallsCount > 0) {
        recommendations.push(
          `Dispatch Builder to repair ${ctx.damagedStructures.length} damaged structures (${ctx.damagedWoodWallsCount} Timber Wall${
            ctx.damagedWoodWallsCount === 1 ? '' : 's'
          }).`
        );
      } else {
        recommendations.push(
          `Dispatch Builder to repair ${ctx.damagedStructures.length} damaged structure${
            ctx.damagedStructures.length === 1 ? '' : 's'
          }.`
        );
      }
      if (!hasCapableBuilder) {
        recommendations.push(
          'No healthy colonist has Builder priority enabled — restore Builder priority so repairs resume.'
        );
      }
    }

    if (s.resources.steel < STEWARD_MINE_STEEL_THRESHOLD && ctx.activeMineOrders < STEWARD_MINE_MAX_ACTIVE) {
      recommendations.push(
        `Steel reserve low (${Math.floor(s.resources.steel)}/${STEWARD_MINE_STEEL_THRESHOLD}) — mark walkable Steel Ore veins across the map.`
      );
    }

    if (s.resources.stone < STEWARD_MINE_STONE_THRESHOLD && ctx.activeMineOrders < STEWARD_MINE_MAX_ACTIVE) {
      recommendations.push(
        `Stone reserve low (${Math.floor(s.resources.stone)}/${STEWARD_MINE_STONE_THRESHOLD}) — mark exposed Rock outcrops for mining.`
      );
    }

    if (
      (s.resources.wood < STEWARD_CHOP_WOOD_THRESHOLD ||
        (ctx.damagedWoodWallsCount > 0 && s.resources.wood < STEWARD_CHOP_REPAIR_WOOD_THRESHOLD)) &&
      ctx.activeChopOrders < STEWARD_CHOP_MAX_ACTIVE
    ) {
      recommendations.push(
        `Wood reserve low (${Math.floor(s.resources.wood)}/${STEWARD_CHOP_WOOD_THRESHOLD}) — mark safe exterior trees for chopping.`
      );
    }

    if (reforestNeeded) {
      recommendations.push(
        `Frontier woodland low (${ctx.wildTreesCount}/${biomeTreeTarget} trees) — daily natural reforestation queued.`
      );
    }

    if (deadlockedProjectsCount > 0) {
      recommendations.push(
        `Clear ${deadlockedProjectsCount} deadlocked autonomy project${
          deadlockedProjectsCount === 1 ? '' : 's'
        } stuck over ${STEWARD_PROJECT_DEADLOCK_DAYS} days.`
      );
    }

    const belowHealthyStock =
      s.resources.wood < STEWARD_HEALTHY_WOOD_TARGET ||
      s.resources.steel < STEWARD_HEALTHY_STEEL_TARGET ||
      s.resources.stone < STEWARD_HEALTHY_STONE_TARGET;
    const effectiveIdleTrigger = belowHealthyStock
      ? STEWARD_LOW_STOCK_IDLE_TRIGGER_COUNT
      : STEWARD_IDLE_TRIGGER_COUNT;
    if (
      idleHealthyAdults >= effectiveIdleTrigger &&
      ctx.activeMineOrders === 0 &&
      ctx.activeChopOrders === 0 &&
      ctx.damagedStructures.length === 0
    ) {
      recommendations.push(
        `${idleHealthyAdults} healthy colonist${idleHealthyAdults === 1 ? '' : 's'} idle — queue proactive mining or woodcutting orders.`
      );
    }

    if (recommendations.length === 0) {
      recommendations.push('Colony stocks, repairs, and frontier forests are healthy.');
    }
  }

  const summaryLine =
    recommendations[0] ?? 'Colony stocks, repairs, and frontier forests are healthy.';

  return {
    activeMineOrders: ctx.activeMineOrders,
    activeChopOrders: ctx.activeChopOrders,
    damagedStructuresCount: ctx.damagedStructures.length,
    damagedWoodWallsCount: ctx.damagedWoodWallsCount,
    idleHealthyAdults,
    wildTreesCount: ctx.wildTreesCount,
    biomeTreeTarget,
    reforestNeeded,
    deadlockedProjectsCount,
    hasCapableBuilder,
    ambientTempC,
    isSafeCamp,
    recommendations,
    summaryLine,
  };
}

// ---------------------------------------------------------------------------
// Summary Formatting & E. Unified Safe Entrypoint
// ---------------------------------------------------------------------------

function treeSpeciesLabel(biome: BiomeType): string {
  if (biome === 'desert') return 'Desert tree';
  return 'Pine tree';
}

function plural(n: number, singular: string, pluralForm = `${singular}s`): string {
  return `${n} ${n === 1 ? singular : pluralForm}`;
}

function formatStewardSummaryLine(
  s: GameState,
  mining: ProactiveMiningResult,
  chopping: ProactiveChoppingResult,
  reforest: FrontierReforestationResult,
  maint: ProactiveMaintenanceResult
): string {
  const clauses: string[] = [];

  const markParts: string[] = [];
  if (mining.steelMarked > 0) markParts.push(plural(mining.steelMarked, 'Steel Ore vein'));
  if (mining.stoneMarked > 0) markParts.push(plural(mining.stoneMarked, 'Rock outcrop'));
  if (chopping.marked > 0) markParts.push(plural(chopping.marked, treeSpeciesLabel(s.biome)));

  if (markParts.length === 1) {
    clauses.push(`marked ${markParts[0]}`);
  } else if (markParts.length === 2) {
    clauses.push(`marked ${markParts[0]} and ${markParts[1]}`);
  } else if (markParts.length === 3) {
    clauses.push(`marked ${markParts[0]}, ${markParts[1]} and ${markParts[2]}`);
  }

  if (reforest.treesRegrown > 0) {
    clauses.push(`sprouted ${plural(reforest.treesRegrown, 'wild sapling')}`);
  }

  if (maint.repairsQueued > 0) {
    const repairTarget =
      maint.damagedWoodWallsCount > 0 && maint.damagedWoodWallsCount === maint.repairsQueued
        ? plural(maint.damagedWoodWallsCount, 'damaged Timber Wall')
        : maint.damagedWoodWallsCount > 0
          ? `${plural(maint.repairsQueued, 'damaged structure')} (${plural(
              maint.damagedWoodWallsCount,
              'Timber Wall'
            )})`
          : plural(maint.repairsQueued, 'damaged structure');

    if (maint.builderRestoredName) {
      clauses.push(
        `restored Builder priority on ${maint.builderRestoredName} and dispatched repair for ${repairTarget}`
      );
    } else {
      clauses.push(`dispatched Builder to repair ${repairTarget}`);
    }
  }

  if (maint.deadlocksCleared > 0) {
    clauses.push(`cleared ${plural(maint.deadlocksCleared, 'deadlocked project')}`);
  } else if (maint.staleReservationsCleared > 0) {
    clauses.push(`cleared ${plural(maint.staleReservationsCleared, 'stale reservation')}`);
  }

  if (clauses.length === 0) {
    if (chopping.skippedFreeze) {
      return 'Steward AI paused outdoor woodcutting during lethal sub-zero freeze until colonists wear warm coats.';
    }
    return 'Steward AI standing by — colony stocks, repairs, and forests are steady.';
  }

  return `Steward AI ${clauses.join('; ')}.`;
}

/**
 * Unified Safe Entrypoint for Proactive Colony Steward AI.
 *
 * - Strictly gated for Autopilot / Hands-Free mode (`s.autopilot?.enabled === true`).
 * - Strictly pauses during active raids / hostile threats (`isColonySafeForProactiveSteward`).
 * - Enforces bounded deterministic cooldown (`>= 15s` game time, zero per-tick overhead).
 * - Never grants free resources and uses zero non-seeded randomness.
 */
export function stepProactiveColonySteward(
  s: GameState,
  opts?: ProactiveStewardOptions
): ProactiveStewardStepResult {
  const noOp = (
    skippedReason: ProactiveStewardStepResult['skippedReason']
  ): ProactiveStewardStepResult => ({
    ran: false,
    skippedReason,
    minedMarked: 0,
    steelMarked: 0,
    stoneMarked: 0,
    choppedMarked: 0,
    treesRegrown: 0,
    repairsQueued: 0,
    damagedWoodWalls: 0,
    builderRestoredId: null,
    builderRestoredName: null,
    staleReservationsCleared: 0,
    deadlocksCleared: 0,
    clearedProjectIds: [],
    summaryLine: '',
  });

  if (s.gameOver || s.victory) return noOp('game_ended');
  if (!isAutopilotEnabled(s)) return noOp('manual_mode');
  if (!isColonySafeForProactiveSteward(s)) return noOp('active_raid');

  const rt = getRuntime(s);
  const cooldown = Math.max(STEWARD_COOLDOWN_SEC, opts?.cooldownSec ?? STEWARD_COOLDOWN_SEC);
  if (!opts?.force && s.gameTime - rt.lastStepAt < cooldown) {
    return noOp('cooldown');
  }
  rt.lastStepAt = s.gameTime;

  const ctx = buildScanContext(s);

  // 1. Maintenance, stale-reservation cleanup, builder priority guarantee & deadlock clearing
  const maint = runProactiveMaintenanceAndAntiGabut(s, ctx, rt);

  // 2. Proactive autonomous mining across expanding radii (6 -> 16 -> full map)
  const mining = runProactiveMining(s, ctx);

  // 3. Proactive autonomous woodcutting across safe exterior trees
  const chopping = runProactiveChopping(s, ctx);

  // Wake any idle/gabut healthy colonists (including Taking a breather / Strolling colony) now that fresh mine/chop orders exist
  if (mining.marked > 0 || chopping.marked > 0) {
    for (let i = 0; i < s.pawns.length; i++) {
      const p = s.pawns[i];
      if (!isHealthyCapableColonist(s, p) || !isIdleOrGabutJob(p)) continue;
      const lbl = (p.job?.label ?? '').toLowerCase();
      const isGabutWander = lbl.includes('taking a breather') || lbl.includes('strolling colony');
      if ((p.idleWaitUntil ?? 0) > s.gameTime + 1 || isGabutWander) {
        p.idleWaitUntil = 0;
        if (isGabutWander) {
          p.path = [];
          p.job = { type: 'idle', label: 'Idle' };
        }
      }
    }
  }

  // 4. Deterministic daily natural frontier reforestation (after chopping so fresh saplings aren't immediately felled)
  const reforest = runFrontierReforestation(s, ctx, rt);

  const summaryLine = formatStewardSummaryLine(s, mining, chopping, reforest, maint);

  return {
    ran: true,
    minedMarked: mining.marked,
    steelMarked: mining.steelMarked,
    stoneMarked: mining.stoneMarked,
    choppedMarked: chopping.marked,
    treesRegrown: reforest.treesRegrown,
    repairsQueued: maint.repairsQueued,
    damagedWoodWalls: maint.damagedWoodWallsCount,
    builderRestoredId: maint.builderRestoredId,
    builderRestoredName: maint.builderRestoredName,
    staleReservationsCleared: maint.staleReservationsCleared,
    deadlocksCleared: maint.deadlocksCleared,
    clearedProjectIds: maint.clearedProjectIds,
    summaryLine,
  };
}
