import { getColonyIndex, type RoomInfo } from '../colonyIndex';
import { isTileWalkable } from '../pathfinding';
import type { GameState, StructureType, Tile } from '../types';
import type { Point } from './planTypes';

// ============================================================================
// Structural Roof Support, Load-Bearing Preview & Pillar Planning (RF-268)
// ============================================================================

export const DEFAULT_MAX_ROOF_SPAN = 6;

export type PillarMaterial = 'wood' | 'stone' | 'steel';

export interface SupportPillar {
  x: number;
  y: number;
  material: PillarMaterial;
  hp: number;
  maxHp: number;
  builtDay: number;
}

export interface StructuralSupportState {
  version: 1;
  maxSpan: number;
  pillars: SupportPillar[];
  collapseEvents: Array<{
    day: number;
    gameTime: number;
    tileCount: number;
    cause: string;
    x: number;
    y: number;
  }>;
}

declare module '../types' {
  interface GameState {
    structuralSupport?: StructuralSupportState;
  }
}

export interface UnsupportedRoofTile {
  x: number;
  y: number;
  roomId: number;
  distanceToSupport: number;
  excessSpan: number;
}

export interface RoomSupportStatus {
  roomId: number;
  kind: RoomInfo['kind'];
  tileCount: number;
  status: 'safe' | 'marginal' | 'collapse_risk';
  maxObservedSpan: number;
  maxAllowedSpan: number;
  unsupportedCount: number;
  marginalCount: number;
  unsupportedTiles: UnsupportedRoofTile[];
  pillarCount: number;
}

export interface StructuralSupportReport {
  maxSpan: number;
  totalRoofedTiles: number;
  totalUnsupportedTiles: number;
  totalMarginalTiles: number;
  hasCollapseRisk: boolean;
  rooms: RoomSupportStatus[];
  unsupportedTiles: UnsupportedRoofTile[];
  pillars: SupportPillar[];
  summary: string;
}

export interface PillarRecommendation {
  x: number;
  y: number;
  roomId: number;
  tilesCovered: number;
  material: PillarMaterial;
  reason: string;
}

export interface PillarPlacementPlan {
  maxSpan: number;
  recommendations: PillarRecommendation[];
  initialUnsupportedCount: number;
  remainingUnsupportedCount: number;
  fullySupported: boolean;
  summary: string;
}

export interface DeconstructSupportPreview {
  targets: Point[];
  isLoadBearing: boolean;
  wouldCollapse: boolean;
  wouldUnroofRoom: boolean;
  riskLevel: 'safe' | 'caution' | 'collapse_imminent';
  newlyUnsupportedTiles: Array<{
    x: number;
    y: number;
    roomId: number;
    previousSupportDist: number;
    newSupportDist: number;
  }>;
  affectedRoomIds: number[];
  atRiskPawns: Array<{ id: string; name: string; x: number; y: number }>;
  atRiskStructures: Array<{ type: StructureType; x: number; y: number }>;
  recommendedReinforcements: PillarRecommendation[];
  warningMessage: string;
}

export interface RoofCollapseOutcome {
  collapsedTiles: Point[];
  damagedPawns: Array<{ id: string; name: string; damage: number }>;
  damagedStructures: Array<{ type: StructureType; x: number; y: number; damage: number }>;
  summary: string;
}

export interface StructuralSupportOptions {
  maxSpan?: number;
  /** Optional explicit roofed tiles in addition to enclosed rooms (e.g. open porches/overhangs). */
  extraRoofedTiles?: readonly Point[];
}

function clampMaxSpan(span?: number): number {
  if (typeof span !== 'number' || !Number.isFinite(span)) return DEFAULT_MAX_ROOF_SPAN;
  return Math.max(2, Math.min(16, Math.floor(span)));
}

export function createStructuralSupportState(maxSpan = DEFAULT_MAX_ROOF_SPAN): StructuralSupportState {
  return {
    version: 1,
    maxSpan: clampMaxSpan(maxSpan),
    pillars: [],
    collapseEvents: [],
  };
}

export function getStructuralSupportState(state: GameState): StructuralSupportState {
  if (!state.structuralSupport || state.structuralSupport.version !== 1) {
    state.structuralSupport = createStructuralSupportState();
  }
  return state.structuralSupport;
}

export function serializeStructuralSupport(state: GameState): string {
  const s = getStructuralSupportState(state);
  return JSON.stringify({
    version: 1,
    maxSpan: s.maxSpan,
    pillars: s.pillars.map((p) => ({ ...p })),
    collapseEvents: s.collapseEvents.slice(-24).map((e) => ({ ...e })),
  });
}

export function deserializeStructuralSupport(raw: unknown): StructuralSupportState {
  if (typeof raw === 'string') {
    try {
      return deserializeStructuralSupport(JSON.parse(raw));
    } catch {
      return createStructuralSupportState();
    }
  }
  if (!raw || typeof raw !== 'object') return createStructuralSupportState();
  const obj = raw as Partial<StructuralSupportState>;
  const validMaterial = (m: unknown): m is PillarMaterial =>
    m === 'wood' || m === 'stone' || m === 'steel';
  const pillars: SupportPillar[] = Array.isArray(obj.pillars)
    ? obj.pillars
        .filter(
          (p): p is SupportPillar =>
            !!p &&
            typeof p === 'object' &&
            Number.isInteger(p.x) &&
            Number.isInteger(p.y) &&
            validMaterial(p.material) &&
            typeof p.hp === 'number' &&
            typeof p.maxHp === 'number'
        )
        .map((p) => ({
          x: p.x,
          y: p.y,
          material: p.material,
          hp: Math.max(1, p.hp),
          maxHp: Math.max(1, p.maxHp),
          builtDay: typeof p.builtDay === 'number' && Number.isFinite(p.builtDay) ? p.builtDay : 1,
        }))
    : [];
  const collapseEvents = Array.isArray(obj.collapseEvents)
    ? obj.collapseEvents
        .filter(
          (e) =>
            !!e &&
            typeof e === 'object' &&
            typeof e.day === 'number' &&
            typeof e.gameTime === 'number' &&
            typeof e.tileCount === 'number' &&
            typeof e.cause === 'string' &&
            Number.isInteger(e.x) &&
            Number.isInteger(e.y)
        )
        .slice(-24)
        .map((e) => ({ ...e }))
    : [];
  return {
    version: 1,
    maxSpan: clampMaxSpan(obj.maxSpan),
    pillars,
    collapseEvents,
  };
}

export function restoreStructuralSupport(state: GameState, raw: unknown): StructuralSupportState {
  const restored = deserializeStructuralSupport(raw);
  state.structuralSupport = restored;
  return restored;
}

const PILLAR_MAX_HP: Record<PillarMaterial, number> = {
  wood: 140,
  stone: 320,
  steel: 280,
};

export function placeSupportPillar(
  state: GameState,
  x: number,
  y: number,
  material: PillarMaterial = 'stone'
): { ok: boolean; pillar?: SupportPillar; reason: string } {
  if (x < 0 || y < 0 || x >= state.width || y >= state.height) {
    return { ok: false, reason: 'Out of map bounds.' };
  }
  const tile = state.tiles[y][x];
  if (tile.terrain === 'water') {
    return { ok: false, reason: 'Cannot anchor a load-bearing pillar in water.' };
  }
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') {
    return { ok: false, reason: 'Solid rock already supports the roof here.' };
  }
  if (
    tile.structure &&
    (tile.structure.type === 'wood_wall' ||
      tile.structure.type === 'stone_wall' ||
      tile.structure.type === 'door')
  ) {
    return { ok: false, reason: 'A load-bearing wall or doorway already occupies this tile.' };
  }
  const supportState = getStructuralSupportState(state);
  const existing = supportState.pillars.find((p) => p.x === x && p.y === y);
  if (existing) {
    return { ok: false, pillar: existing, reason: 'A support pillar is already placed here.' };
  }
  const maxHp = PILLAR_MAX_HP[material];
  const pillar: SupportPillar = {
    x,
    y,
    material,
    hp: maxHp,
    maxHp,
    builtDay: state.day,
  };
  supportState.pillars.push(pillar);
  return { ok: true, pillar, reason: `Placed ${material} support pillar at (${x}, ${y}).` };
}

export function removeSupportPillar(state: GameState, x: number, y: number): boolean {
  const supportState = getStructuralSupportState(state);
  const idx = supportState.pillars.findIndex((p) => p.x === x && p.y === y);
  if (idx < 0) return false;
  supportState.pillars.splice(idx, 1);
  return true;
}

export function isTileLoadBearingSupport(
  state: GameState,
  x: number,
  y: number,
  excludedKeys?: ReadonlySet<number>,
  extraPillarKeys?: ReadonlySet<number>
): boolean {
  const w = state.width;
  const h = state.height;
  if (x < 0 || y < 0 || x >= w || y >= h) return false;
  const flat = y * w + x;
  if (excludedKeys?.has(flat)) return false;
  if (extraPillarKeys?.has(flat)) return true;

  const tile = state.tiles[y][x];
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return true;
  if (tile.structure && tile.structure.hp > 0) {
    const st = tile.structure.type;
    if (st === 'wood_wall' || st === 'stone_wall' || st === 'door') return true;
  }
  const pillars = state.structuralSupport?.pillars;
  if (pillars?.length) {
    for (let i = 0; i < pillars.length; i++) {
      const p = pillars[i];
      if (p.x === x && p.y === y && p.hp > 0) return true;
    }
  }
  return false;
}

interface RoofedTileEntry {
  x: number;
  y: number;
  flat: number;
  roomId: number;
}

function collectRoofedTiles(
  state: GameState,
  options?: StructuralSupportOptions
): {
  roofed: RoofedTileEntry[];
  roomMap: Map<number, RoomInfo>;
  roofedSet: Set<number>;
} {
  const idx = getColonyIndex(state);
  const w = idx.width;
  const h = idx.height;
  const roofed: RoofedTileEntry[] = [];
  const roofedSet = new Set<number>();

  for (let y = 1; y < h - 1; y++) {
    for (let x = 1; x < w - 1; x++) {
      const flat = y * w + x;
      const rid = idx.roomGrid[flat];
      if (rid > 0) {
        roofedSet.add(flat);
        roofed.push({ x, y, flat, roomId: rid });
      }
    }
  }

  if (options?.extraRoofedTiles?.length) {
    for (const pt of options.extraRoofedTiles) {
      if (pt.x < 0 || pt.y < 0 || pt.x >= w || pt.y >= h) continue;
      const flat = pt.y * w + pt.x;
      if (roofedSet.has(flat)) continue;
      roofedSet.add(flat);
      roofed.push({ x: pt.x, y: pt.y, flat, roomId: idx.roomGrid[flat] > 0 ? idx.roomGrid[flat] : 0 });
    }
  }

  return { roofed, roomMap: idx.rooms, roofedSet };
}

/**
 * Multi-source 8-way (Chebyshev) distance transform from all load-bearing supports.
 * Using Chebyshev distance mirrors grid-based colony roof span rules: a wall or pillar
 * supports a square radius of `maxSpan` tiles around it (so two parallel walls up to
 * `2 * maxSpan` tiles apart need no central pillar, while a wider span requires pillars).
 */
function computeSupportDistanceGrid(
  state: GameState,
  excludedKeys?: ReadonlySet<number>,
  extraPillarKeys?: ReadonlySet<number>
): Int16Array {
  const w = state.width;
  const h = state.height;
  const dist = new Int16Array(w * h);
  dist.fill(32000);
  const queue = new Int32Array(w * h);
  let head = 0;
  let tail = 0;

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (isTileLoadBearingSupport(state, x, y, excludedKeys, extraPillarKeys)) {
        const flat = y * w + x;
        dist[flat] = 0;
        queue[tail++] = flat;
      }
    }
  }

  const dirs = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [1, -1],
    [-1, 1],
    [-1, -1],
  ];

  while (head < tail) {
    const cur = queue[head++];
    const cx = cur % w;
    const cy = (cur / w) | 0;
    const nextDist = dist[cur] + 1;

    for (let d = 0; d < dirs.length; d++) {
      const nx = cx + dirs[d][0];
      const ny = cy + dirs[d][1];
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nFlat = ny * w + nx;
      if (nextDist < dist[nFlat]) {
        dist[nFlat] = nextDist;
        queue[tail++] = nFlat;
      }
    }
  }

  return dist;
}

export function analyzeStructuralSupport(
  state: GameState,
  options?: StructuralSupportOptions
): StructuralSupportReport {
  const supportState = getStructuralSupportState(state);
  const maxSpan = clampMaxSpan(options?.maxSpan ?? supportState.maxSpan);
  const { roofed, roomMap } = collectRoofedTiles(state, options);
  const distGrid = computeSupportDistanceGrid(state);

  const byRoom = new Map<
    number,
    {
      tileCount: number;
      maxObserved: number;
      unsupported: UnsupportedRoofTile[];
      marginalCount: number;
      pillarCount: number;
    }
  >();

  const allUnsupported: UnsupportedRoofTile[] = [];
  let totalMarginal = 0;

  const pillarSet = new Set<number>(
    supportState.pillars.filter((p) => p.hp > 0).map((p) => p.y * state.width + p.x)
  );

  for (const entry of roofed) {
    const d = distGrid[entry.flat];
    let bucket = byRoom.get(entry.roomId);
    if (!bucket) {
      bucket = {
        tileCount: 0,
        maxObserved: 0,
        unsupported: [],
        marginalCount: 0,
        pillarCount: 0,
      };
      byRoom.set(entry.roomId, bucket);
    }
    bucket.tileCount++;
    if (pillarSet.has(entry.flat)) bucket.pillarCount++;
    if (d > bucket.maxObserved && d < 32000) bucket.maxObserved = d;

    if (d > maxSpan) {
      const item: UnsupportedRoofTile = {
        x: entry.x,
        y: entry.y,
        roomId: entry.roomId,
        distanceToSupport: d,
        excessSpan: d - maxSpan,
      };
      bucket.unsupported.push(item);
      allUnsupported.push(item);
    } else if (d === maxSpan) {
      bucket.marginalCount++;
      totalMarginal++;
    }
  }

  const rooms: RoomSupportStatus[] = [];
  for (const [roomId, bucket] of byRoom.entries()) {
    const info = roomMap.get(roomId);
    const status: RoomSupportStatus['status'] =
      bucket.unsupported.length > 0
        ? 'collapse_risk'
        : bucket.marginalCount > 0
          ? 'marginal'
          : 'safe';
    rooms.push({
      roomId,
      kind: info?.kind ?? 'outdoors',
      tileCount: bucket.tileCount,
      status,
      maxObservedSpan: bucket.maxObserved,
      maxAllowedSpan: maxSpan,
      unsupportedCount: bucket.unsupported.length,
      marginalCount: bucket.marginalCount,
      unsupportedTiles: bucket.unsupported,
      pillarCount: bucket.pillarCount,
    });
  }
  rooms.sort((a, b) => b.unsupportedCount - a.unsupportedCount || a.roomId - b.roomId);

  const hasCollapseRisk = allUnsupported.length > 0;
  const summary = hasCollapseRisk
    ? `${allUnsupported.length} roof tile(s) exceed max support span (${maxSpan} tiles) across ${rooms.filter((r) => r.status === 'collapse_risk').length} room(s). Add reinforcement pillars.`
    : totalMarginal > 0
      ? `All ${roofed.length} roofed tiles supported (max span ${maxSpan}), with ${totalMarginal} tile(s) at full span margin.`
      : `All ${roofed.length} roofed tiles are safely supported within ${maxSpan}-tile span.`;

  return {
    maxSpan,
    totalRoofedTiles: roofed.length,
    totalUnsupportedTiles: allUnsupported.length,
    totalMarginalTiles: totalMarginal,
    hasCollapseRisk,
    rooms,
    unsupportedTiles: allUnsupported,
    pillars: supportState.pillars.map((p) => ({ ...p })),
    summary,
  };
}

function isGoodPillarCandidate(
  state: GameState,
  tile: Tile,
  excludedKeys?: ReadonlySet<number>,
  extraPillarKeys?: ReadonlySet<number>
): { ok: boolean; scorePenalty: number } {
  const flat = tile.y * state.width + tile.x;
  if (excludedKeys?.has(flat) || extraPillarKeys?.has(flat)) return { ok: false, scorePenalty: 999 };
  if (tile.terrain === 'water') return { ok: false, scorePenalty: 999 };
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return { ok: false, scorePenalty: 999 };
  if (isTileLoadBearingSupport(state, tile.x, tile.y, excludedKeys, extraPillarKeys)) {
    return { ok: false, scorePenalty: 999 };
  }
  // Never block a doorway or sit directly adjacent to a door if avoidable.
  if (tile.structure?.type === 'door') return { ok: false, scorePenalty: 999 };
  if (!isTileWalkable(tile)) return { ok: false, scorePenalty: 999 };

  let penalty = 0;
  if (tile.structure) penalty += 12; // Prefer empty floor over beds/shelves/pins
  if (tile.zone !== 'none') penalty += 4;

  // Check if adjacent to a door (penalize heavily so doorways stay clear)
  for (const [dx, dy] of [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ]) {
    const nb = state.tiles[tile.y + dy]?.[tile.x + dx];
    if (nb?.structure?.type === 'door') penalty += 20;
  }

  // Ensure placing a pillar does not pinch off a 1-tile corridor between two walls
  const nBlocked = !isTileWalkable(state.tiles[tile.y - 1]?.[tile.x]);
  const sBlocked = !isTileWalkable(state.tiles[tile.y + 1]?.[tile.x]);
  const eBlocked = !isTileWalkable(state.tiles[tile.y]?.[tile.x + 1]);
  const wBlocked = !isTileWalkable(state.tiles[tile.y]?.[tile.x - 1]);
  if ((nBlocked && sBlocked) || (eBlocked && wBlocked)) {
    penalty += 15;
  }

  return { ok: true, scorePenalty: penalty };
}

export function computeReinforcementPillars(
  state: GameState,
  options?: StructuralSupportOptions & {
    excludeTiles?: readonly Point[];
    roomId?: number;
    material?: PillarMaterial;
    maxPillars?: number;
  }
): PillarPlacementPlan {
  const supportState = getStructuralSupportState(state);
  const maxSpan = clampMaxSpan(options?.maxSpan ?? supportState.maxSpan);
  const material: PillarMaterial = options?.material ?? (state.resources.stone >= 10 ? 'stone' : 'wood');
  const maxPillars = Math.max(1, Math.min(24, options?.maxPillars ?? 12));

  const excludedKeys = new Set<number>(
    (options?.excludeTiles ?? []).map((pt) => pt.y * state.width + pt.x)
  );
  const { roofed } = collectRoofedTiles(state, options);
  const targetRoofed =
    options?.roomId != null ? roofed.filter((r) => r.roomId === options.roomId) : roofed;

  const extraPillars = new Set<number>();
  let distGrid = computeSupportDistanceGrid(state, excludedKeys, extraPillars);

  const getUnsupported = () => targetRoofed.filter((r) => distGrid[r.flat] > maxSpan);
  let unsupported = getUnsupported();
  const initialUnsupportedCount = unsupported.length;
  const recommendations: PillarRecommendation[] = [];

  // Candidate tiles: any roofed tile inside target rooms (or within maxSpan of an unsupported tile)
  const candidatePool = targetRoofed.filter((r) => {
    const t = state.tiles[r.y][r.x];
    return isGoodPillarCandidate(state, t, excludedKeys, extraPillars).ok;
  });

  while (unsupported.length > 0 && recommendations.length < maxPillars) {
    let best: {
      entry: RoofedTileEntry;
      covered: number;
      score: number;
    } | null = null;

    // Compute centroid of unsupported tiles to prefer balanced central pillars
    let cx = 0;
    let cy = 0;
    for (const u of unsupported) {
      cx += u.x;
      cy += u.y;
    }
    cx /= unsupported.length;
    cy /= unsupported.length;

    for (const cand of candidatePool) {
      if (extraPillars.has(cand.flat)) continue;
      const tile = state.tiles[cand.y][cand.x];
      const check = isGoodPillarCandidate(state, tile, excludedKeys, extraPillars);
      if (!check.ok) continue;

      let covered = 0;
      for (const u of unsupported) {
        if (Math.max(Math.abs(u.x - cand.x), Math.abs(u.y - cand.y)) <= maxSpan) {
          covered++;
        }
      }
      if (covered === 0) continue;

      const distToCenter = Math.hypot(cand.x - cx, cand.y - cy);
      const score = covered * 10 - check.scorePenalty - distToCenter * 0.35;
      if (
        !best ||
        score > best.score ||
        (score === best.score && covered > best.covered)
      ) {
        best = { entry: cand, covered, score };
      }
    }

    if (!best) break;
    extraPillars.add(best.entry.flat);
    recommendations.push({
      x: best.entry.x,
      y: best.entry.y,
      roomId: best.entry.roomId,
      tilesCovered: best.covered,
      material,
      reason: `Reinforces ${best.covered} unsupported roof tile(s) within ${maxSpan}-tile span.`,
    });

    distGrid = computeSupportDistanceGrid(state, excludedKeys, extraPillars);
    unsupported = getUnsupported();
  }

  const remainingUnsupportedCount = unsupported.length;
  const fullySupported = remainingUnsupportedCount === 0;
  const summary =
    initialUnsupportedCount === 0
      ? 'Roof span is already fully supported; no extra pillars needed.'
      : fullySupported
        ? `Place ${recommendations.length} ${material} pillar(s) to stabilize all ${initialUnsupportedCount} unsupported roof tile(s).`
        : `Suggested ${recommendations.length} pillar(s); ${remainingUnsupportedCount} roof tile(s) still lack valid floor space for a pillar.`;

  return {
    maxSpan,
    recommendations,
    initialUnsupportedCount,
    remainingUnsupportedCount,
    fullySupported,
    summary,
  };
}

/**
 * Check if removing a wall at (x,y) exposes an enclosed interior room directly to outdoors.
 */
function doesRemovalBreachEnclosure(state: GameState, targets: readonly Point[]): boolean {
  const idx = getColonyIndex(state);
  const w = idx.width;
  const h = idx.height;
  for (const pt of targets) {
    let touchesRoom = false;
    let touchesOutdoors = false;
    for (const [dx, dy] of [
      [1, 0],
      [-1, 0],
      [0, 1],
      [0, -1],
    ]) {
      const nx = pt.x + dx;
      const ny = pt.y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) {
        touchesOutdoors = true;
        continue;
      }
      const rid = idx.roomGrid[ny * w + nx];
      if (rid > 0) touchesRoom = true;
      else if (rid < 0) touchesOutdoors = true;
    }
    if (touchesRoom && touchesOutdoors) return true;
  }
  return false;
}

export function previewBatchDeconstruction(
  state: GameState,
  targets: readonly Point[],
  options?: StructuralSupportOptions
): DeconstructSupportPreview {
  const supportState = getStructuralSupportState(state);
  const maxSpan = clampMaxSpan(options?.maxSpan ?? supportState.maxSpan);
  const validTargets = targets.filter(
    (pt) => pt.x >= 0 && pt.y >= 0 && pt.x < state.width && pt.y < state.height
  );

  const excludedKeys = new Set<number>(validTargets.map((pt) => pt.y * state.width + pt.x));
  const { roofed } = collectRoofedTiles(state, options);

  const beforeDist = computeSupportDistanceGrid(state);
  const afterDist = computeSupportDistanceGrid(state, excludedKeys);

  const newlyUnsupportedTiles: DeconstructSupportPreview['newlyUnsupportedTiles'] = [];
  const affectedRooms = new Set<number>();

  for (const entry of roofed) {
    const prev = beforeDist[entry.flat];
    const next = afterDist[entry.flat];
    if (next > maxSpan && next > prev) {
      newlyUnsupportedTiles.push({
        x: entry.x,
        y: entry.y,
        roomId: entry.roomId,
        previousSupportDist: prev,
        newSupportDist: next,
      });
      if (entry.roomId > 0) affectedRooms.add(entry.roomId);
    }
  }

  const targetIsSupport = validTargets.some((pt) => isTileLoadBearingSupport(state, pt.x, pt.y));
  const wouldCollapse = newlyUnsupportedTiles.length > 0;
  const wouldUnroofRoom = targetIsSupport && doesRemovalBreachEnclosure(state, validTargets);
  const isLoadBearing = targetIsSupport && (wouldCollapse || newlyUnsupportedTiles.length > 0);

  const unsupportedFlatSet = new Set<number>(
    newlyUnsupportedTiles.map((t) => t.y * state.width + t.x)
  );

  const atRiskPawns = state.pawns
    .filter((p) => {
      if (p.dead) return false;
      const px = Math.floor(p.x);
      const py = Math.floor(p.y);
      return unsupportedFlatSet.has(py * state.width + px);
    })
    .map((p) => ({ id: p.id, name: p.name, x: Math.floor(p.x), y: Math.floor(p.y) }));

  const atRiskStructures: Array<{ type: StructureType; x: number; y: number }> = [];
  for (const u of newlyUnsupportedTiles) {
    const st = state.tiles[u.y]?.[u.x]?.structure;
    if (st) {
      atRiskStructures.push({ type: st.type, x: u.x, y: u.y });
    }
  }

  const reinforcementPlan = wouldCollapse
    ? computeReinforcementPillars(state, { ...options, maxSpan, excludeTiles: validTargets })
    : null;

  const riskLevel: DeconstructSupportPreview['riskLevel'] = wouldCollapse
    ? 'collapse_imminent'
    : wouldUnroofRoom
      ? 'caution'
      : 'safe';

  let warningMessage = 'Safe to deconstruct — roof remains fully supported.';
  if (wouldCollapse) {
    const firstPillar = reinforcementPlan?.recommendations[0];
    const pillarHint = firstPillar
      ? ` Build a ${firstPillar.material} pillar at (${firstPillar.x}, ${firstPillar.y}) first.`
      : ' Add interior support pillars first.';
    const pawnNote =
      atRiskPawns.length > 0
        ? ` ${atRiskPawns.map((p) => p.name).join(', ')} directly underneath!`
        : '';
    warningMessage = `COLLAPSE RISK: Removing this load-bearing support leaves ${newlyUnsupportedTiles.length} roof tile(s) beyond ${maxSpan}-tile span.${pawnNote}${pillarHint}`;
  } else if (wouldUnroofRoom) {
    warningMessage =
      'Caution: Removing this exterior wall will break room enclosure and expose the interior to weather.';
  }

  return {
    targets: validTargets.map((pt) => ({ x: pt.x, y: pt.y })),
    isLoadBearing,
    wouldCollapse,
    wouldUnroofRoom,
    riskLevel,
    newlyUnsupportedTiles,
    affectedRoomIds: Array.from(affectedRooms).sort((a, b) => a - b),
    atRiskPawns,
    atRiskStructures,
    recommendedReinforcements: reinforcementPlan?.recommendations ?? [],
    warningMessage,
  };
}

export function previewWallDeconstruction(
  state: GameState,
  x: number,
  y: number,
  options?: StructuralSupportOptions
): DeconstructSupportPreview {
  return previewBatchDeconstruction(state, [{ x, y }], options);
}

/**
 * Deterministic collapse resolution when unsupported roof tiles actually fail
 * (e.g., player ignores warning or raiders breach a load-bearing column).
 */
export function applyRoofCollapse(
  state: GameState,
  unsupportedTiles: readonly Point[],
  cause = 'Load-bearing support lost'
): RoofCollapseOutcome {
  const collapsedTiles: Point[] = [];
  const damagedPawns: Array<{ id: string; name: string; damage: number }> = [];
  const damagedStructures: Array<{ type: StructureType; x: number; y: number; damage: number }> = [];
  const seen = new Set<number>();

  for (const pt of unsupportedTiles) {
    if (pt.x < 0 || pt.y < 0 || pt.x >= state.width || pt.y >= state.height) continue;
    const flat = pt.y * state.width + pt.x;
    if (seen.has(flat)) continue;
    seen.add(flat);
    collapsedTiles.push({ x: pt.x, y: pt.y });

    const tile = state.tiles[pt.y][pt.x];
    tile.filth = Math.min(1, (tile.filth ?? 0) + 0.65);
    if (tile.structure && tile.structure.hp > 0) {
      const dmg = Math.min(tile.structure.hp, 45);
      tile.structure.hp = Math.max(0, tile.structure.hp - dmg);
      damagedStructures.push({ type: tile.structure.type, x: pt.x, y: pt.y, damage: dmg });
      if (tile.structure.hp <= 0) {
        tile.structure = null;
      }
    }
  }

  for (const pawn of state.pawns) {
    if (pawn.dead) continue;
    const flat = Math.floor(pawn.y) * state.width + Math.floor(pawn.x);
    if (!seen.has(flat)) continue;
    const damage = Math.min(Math.max(1, pawn.hp - 1), 28);
    pawn.hp = Math.max(1, pawn.hp - damage);
    pawn.bleeding = Math.max(pawn.bleeding, 0.15);
    damagedPawns.push({ id: pawn.id, name: pawn.name, damage });
  }

  if (collapsedTiles.length > 0) {
    const supportState = getStructuralSupportState(state);
    supportState.collapseEvents.push({
      day: state.day,
      gameTime: state.gameTime,
      tileCount: collapsedTiles.length,
      cause,
      x: collapsedTiles[0].x,
      y: collapsedTiles[0].y,
    });
    if (supportState.collapseEvents.length > 24) {
      supportState.collapseEvents = supportState.collapseEvents.slice(-24);
    }
  }

  const summary =
    collapsedTiles.length === 0
      ? 'No roof tiles collapsed.'
      : `Roof collapsed across ${collapsedTiles.length} tile(s) (${cause}); ${damagedPawns.length} colonist(s) injured, ${damagedStructures.length} structure(s) damaged.`;

  return {
    collapsedTiles,
    damagedPawns,
    damagedStructures,
    summary,
  };
}

export interface HallSupportBlueprintCheck {
  width: number;
  height: number;
  maxSpan: number;
  maxWallDistance: number;
  needsInteriorPillar: boolean;
  pillarOffsets: Point[];
  reason: string;
}

/**
 * Evaluates whether a rectangular enclosed hall (e.g. 5×5, 6×5, 7×5, or wider)
 * requires interior roof support pillars under `maxSpan`, avoiding both roof
 * collapses and wasted pillar materials on halls already supported by outer walls.
 */
export function planSpaciousHallSupport(
  width: number,
  height: number,
  maxSpan = DEFAULT_MAX_ROOF_SPAN
): HallSupportBlueprintCheck {
  const span = clampMaxSpan(maxSpan);
  const interiorW = Math.max(0, Math.floor(width) - 2);
  const interiorH = Math.max(0, Math.floor(height) - 2);
  const maxWallDistance = Math.min(Math.ceil(interiorW / 2), Math.ceil(interiorH / 2));

  if (maxWallDistance <= span || interiorW === 0 || interiorH === 0) {
    return {
      width,
      height,
      maxSpan: span,
      maxWallDistance,
      needsInteriorPillar: false,
      pillarOffsets: [],
      reason: `Perimeter walls of ${width}×${height} hall support all roof tiles (max distance ${maxWallDistance} <= ${span}); no interior pillars needed.`,
    };
  }

  // Place minimal spaced interior pillars away from outer perimeter & doorway edge (dy = height - 2).
  const step = Math.max(2, span * 2);
  const pillarOffsets: Point[] = [];
  const startX = 1 + Math.min(span, Math.floor((interiorW - 1) / 2));
  const startY = 1 + Math.min(span, Math.floor((interiorH - 1) / 2));
  for (let dy = startY; dy <= height - 2; dy += step) {
    for (let dx = startX; dx <= width - 2; dx += step) {
      pillarOffsets.push({ x: dx, y: dy });
    }
  }
  if (pillarOffsets.length === 0) {
    pillarOffsets.push({
      x: Math.floor(width / 2),
      y: Math.max(1, Math.min(height - 3, Math.floor(height / 2))),
    });
  }

  return {
    width,
    height,
    maxSpan: span,
    maxWallDistance,
    needsInteriorPillar: true,
    pillarOffsets,
    reason: `Wide ${width}×${height} hall exceeds ${span}-tile span (max wall distance ${maxWallDistance}); place ${pillarOffsets.length} interior pillar(s).`,
  };
}

export interface AutoHallSupportResult {
  placed: SupportPillar[];
  spent: { wood: number; stone: number };
  report: StructuralSupportReport;
  summary: string;
}

/**
 * Automatically installs minimal paid interior roof support pillars ONLY when
 * an enclosed hall actually exceeds safe roof span (zero wasted materials on
 * safely supported 5×5–7×5 halls, zero collapse risk on wide/merged halls).
 */
export function ensureHallRoofSupport(
  state: GameState,
  options?: StructuralSupportOptions & {
    roomId?: number;
    woodCostPerPillar?: number;
    stoneCostPerPillar?: number;
  }
): AutoHallSupportResult {
  const before = analyzeStructuralSupport(state, options);
  const targetUnsupported =
    options?.roomId != null
      ? before.unsupportedTiles.filter((t) => t.roomId === options.roomId)
      : before.unsupportedTiles;

  if (targetUnsupported.length === 0) {
    return {
      placed: [],
      spent: { wood: 0, stone: 0 },
      report: before,
      summary: 'All spacious halls are safely supported by perimeter walls; 0 pillars spent.',
    };
  }

  const woodCost = Math.max(1, Math.floor(options?.woodCostPerPillar ?? 5));
  const stoneCost = Math.max(1, Math.floor(options?.stoneCostPerPillar ?? 5));
  const plan = computeReinforcementPillars(state, {
    maxSpan: options?.maxSpan,
    extraRoofedTiles: options?.extraRoofedTiles,
    roomId: options?.roomId,
  });

  const placed: SupportPillar[] = [];
  const spent = { wood: 0, stone: 0 };

  for (const rec of plan.recommendations) {
    let chosen: PillarMaterial | null = null;
    if (state.resources.stone >= stoneCost + 5) {
      chosen = 'stone';
    } else if (state.resources.wood >= woodCost + 5) {
      chosen = 'wood';
    } else if (state.resources.stone >= stoneCost) {
      chosen = 'stone';
    } else if (state.resources.wood >= woodCost) {
      chosen = 'wood';
    }
    if (!chosen) break;

    const res = placeSupportPillar(state, rec.x, rec.y, chosen);
    if (!res.ok || !res.pillar) continue;
    if (chosen === 'stone') {
      state.resources.stone -= stoneCost;
      spent.stone += stoneCost;
    } else {
      state.resources.wood -= woodCost;
      spent.wood += woodCost;
    }
    placed.push(res.pillar);
  }

  const after = analyzeStructuralSupport(state, options);
  const summary =
    placed.length > 0
      ? `Installed ${placed.length} interior roof support pillar(s) (spent ${spent.stone} stone, ${spent.wood} wood); remaining unsupported tiles: ${after.totalUnsupportedTiles}.`
      : `Could not install roof reinforcement pillars (insufficient stone/wood or no valid floor tile).`;

  return { placed, spent, report: after, summary };
}

