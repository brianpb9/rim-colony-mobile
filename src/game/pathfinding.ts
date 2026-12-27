import { simulationRandom } from './simulation';
import { STRUCTURES } from './constants';
import { GameState, PawnFaction, Tile } from './types';

export function isTileWalkable(
  tile: Tile,
  faction: PawnFaction = 'colony'
): boolean {
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return false;
  if (tile.structure) {
    const def = STRUCTURES[tile.structure.type];
    if (!def.walkable) return false;
    if (tile.structure.type === 'door' && faction !== 'colony' && faction !== 'pet') return false;
  }
  return true;
}

export function getTileMoveCost(tile: Tile): number {
  let cost = 1.0;
  if (tile.terrain === 'water') cost = 2.1;
  else if (tile.terrain === 'wood_floor') cost = 0.82;
  else if (tile.terrain === 'stone_floor') cost = 0.8;
  else if (tile.terrain === 'sand') cost = 1.15;

  if (tile.natural === 'tree') cost *= 1.25;
  if (tile.structure) {
    cost *= STRUCTURES[tile.structure.type].moveCost;
  }
  return cost;
}

// Reusable zero-allocation A* buffers & Binary Min-Heap
let bufSize = 0;
let gScoreBuf = new Float32Array(0);
let cameFromBuf = new Int32Array(0);
let closedStampBuf = new Uint32Array(0);
let gStampBuf = new Uint32Array(0);
let currentStamp = 1;

// Binary min-heap stored in parallel typed arrays (zero object allocations!)
const HEAP_CAP = 4096;
const heapKey = new Int32Array(HEAP_CAP);
const heapG = new Float32Array(HEAP_CAP);
const heapF = new Float32Array(HEAP_CAP);
let heapSize = 0;

function ensureBuffers(size: number) {
  if (size > bufSize) {
    bufSize = size;
    gScoreBuf = new Float32Array(size);
    cameFromBuf = new Int32Array(size);
    closedStampBuf = new Uint32Array(size);
    gStampBuf = new Uint32Array(size);
    currentStamp = 1;
  } else {
    currentStamp++;
    if (currentStamp >= 0xfffffffe) {
      closedStampBuf.fill(0);
      gStampBuf.fill(0);
      currentStamp = 1;
    }
  }
}

function heapPush(key: number, g: number, f: number) {
  if (heapSize >= HEAP_CAP) return;
  let i = heapSize++;
  heapKey[i] = key;
  heapG[i] = g;
  heapF[i] = f;
  while (i > 0) {
    const parent = (i - 1) >> 1;
    if (heapF[parent] <= heapF[i]) break;
    const tk = heapKey[parent];
    const tg = heapG[parent];
    const tf = heapF[parent];
    heapKey[parent] = heapKey[i];
    heapG[parent] = heapG[i];
    heapF[parent] = heapF[i];
    heapKey[i] = tk;
    heapG[i] = tg;
    heapF[i] = tf;
    i = parent;
  }
}

function heapPop(): { key: number; g: number } {
  const key = heapKey[0];
  const g = heapG[0];
  heapSize--;
  if (heapSize > 0) {
    heapKey[0] = heapKey[heapSize];
    heapG[0] = heapG[heapSize];
    heapF[0] = heapF[heapSize];
    let i = 0;
    while (true) {
      const left = (i << 1) + 1;
      const right = left + 1;
      let smallest = i;
      if (left < heapSize && heapF[left] < heapF[smallest]) smallest = left;
      if (right < heapSize && heapF[right] < heapF[smallest]) smallest = right;
      if (smallest === i) break;
      const tk = heapKey[i];
      const tg = heapG[i];
      const tf = heapF[i];
      heapKey[i] = heapKey[smallest];
      heapG[i] = heapG[smallest];
      heapF[i] = heapF[smallest];
      heapKey[smallest] = tk;
      heapG[smallest] = tg;
      heapF[smallest] = tf;
      i = smallest;
    }
  }
  return { key, g };
}

// Cached walkability region IDs (O(1) unreachable rejection!)
let regionCacheState: GameState | undefined;
let regionCacheVersion = -1;
let regionCacheW = 0;
let regionCacheH = 0;
let colonyRegions = new Int32Array(0);
let bfsQueue = new Int32Array(4096);

function getColonyRegions(state: GameState): Int32Array {
  const gv = state.gridVersion ?? 0;
  const size = state.width * state.height;
  if (
    regionCacheState === state &&
    regionCacheVersion === gv &&
    regionCacheW === state.width &&
    regionCacheH === state.height &&
    colonyRegions.length === size
  ) {
    return colonyRegions;
  }
  regionCacheState = state;
  regionCacheVersion = gv;
  regionCacheW = state.width;
  regionCacheH = state.height;
  if (colonyRegions.length !== size) {
    colonyRegions = new Int32Array(size);
    if (bfsQueue.length < size) bfsQueue = new Int32Array(size);
  } else {
    colonyRegions.fill(0);
  }
  const w = state.width;
  const h = state.height;
  let regionId = 0;

  for (let y = 0; y < h; y++) {
    const row = state.tiles[y];
    for (let x = 0; x < w; x++) {
      const startIdx = y * w + x;
      if (colonyRegions[startIdx] !== 0) continue;
      if (!isTileWalkable(row[x], 'colony')) continue;
      regionId++;
      let head = 0;
      let tail = 0;
      bfsQueue[tail++] = startIdx;
      colonyRegions[startIdx] = regionId;
      while (head < tail) {
        const idx = bfsQueue[head++];
        const cx = idx % w;
        const cy = (idx / w) | 0;
        if (cx + 1 < w) {
          const ni = idx + 1;
          if (colonyRegions[ni] === 0 && isTileWalkable(state.tiles[cy][cx + 1], 'colony')) {
            colonyRegions[ni] = regionId;
            bfsQueue[tail++] = ni;
          }
        }
        if (cx - 1 >= 0) {
          const ni = idx - 1;
          if (colonyRegions[ni] === 0 && isTileWalkable(state.tiles[cy][cx - 1], 'colony')) {
            colonyRegions[ni] = regionId;
            bfsQueue[tail++] = ni;
          }
        }
        if (cy + 1 < h) {
          const ni = idx + w;
          if (colonyRegions[ni] === 0 && isTileWalkable(state.tiles[cy + 1][cx], 'colony')) {
            colonyRegions[ni] = regionId;
            bfsQueue[tail++] = ni;
          }
        }
        if (cy - 1 >= 0) {
          const ni = idx - w;
          if (colonyRegions[ni] === 0 && isTileWalkable(state.tiles[cy - 1][cx], 'colony')) {
            colonyRegions[ni] = regionId;
            bfsQueue[tail++] = ni;
          }
        }
      }
    }
  }
  return colonyRegions;
}

export function canColonyReach(
  state: GameState,
  sx: number,
  sy: number,
  gx: number,
  gy: number,
  adjacentOk = false
): boolean {
  const w = state.width;
  const h = state.height;
  const x0 = Math.max(0, Math.min(w - 1, Math.floor(sx)));
  const y0 = Math.max(0, Math.min(h - 1, Math.floor(sy)));
  const x1 = Math.max(0, Math.min(w - 1, Math.floor(gx)));
  const y1 = Math.max(0, Math.min(h - 1, Math.floor(gy)));
  const regions = getColonyRegions(state);
  const sr = regions[y0 * w + x0];
  if (sr === 0) return true; // standing on blocked tile; allow escape path
  if (!adjacentOk) {
    const gr = regions[y1 * w + x1];
    return gr === 0 || gr === sr;
  }
  for (let dy = -1; dy <= 1; dy++) {
    for (let dx = -1; dx <= 1; dx++) {
      const nx = x1 + dx;
      const ny = y1 + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (regions[ny * w + nx] === sr) return true;
    }
  }
  return false;
}

const DIRS = [
  { dx: 1, dy: 0, cost: 1 },
  { dx: -1, dy: 0, cost: 1 },
  { dx: 0, dy: 1, cost: 1 },
  { dx: 0, dy: -1, cost: 1 },
  { dx: 1, dy: 1, cost: 1.414 },
  { dx: -1, dy: 1, cost: 1.414 },
  { dx: 1, dy: -1, cost: 1.414 },
  { dx: -1, dy: -1, cost: 1.414 },
];

export function findPath(
  state: GameState,
  startX: number,
  startY: number,
  goalX: number,
  goalY: number,
  options?: {
    adjacentOk?: boolean;
    faction?: PawnFaction;
    maxIterations?: number;
  }
): Array<{ x: number; y: number }> {
  const w = state.width;
  const h = state.height;
  const sx = Math.max(0, Math.min(w - 1, Math.floor(startX)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(startY)));
  const gx = Math.max(0, Math.min(w - 1, Math.floor(goalX)));
  const gy = Math.max(0, Math.min(h - 1, Math.floor(goalY)));

  const adjacentOk = options?.adjacentOk ?? false;
  const faction = options?.faction ?? 'colony';
  const maxIter = options?.maxIterations ?? (w*h>1944 ? w*h*2 : 900);

  if (sx === gx && sy === gy) return [];
  if (adjacentOk && Math.abs(sx - gx) <= 1 && Math.abs(sy - gy) <= 1) {
    return [];
  }

  // O(1) region reachability short-circuit for colonists/pets
  if ((faction === 'colony' || faction === 'pet') && !canColonyReach(state, sx, sy, gx, gy, adjacentOk)) {
    return [];
  }

  const size = w * h;
  ensureBuffers(size);
  const stamp = currentStamp;

  const startKey = sy * w + sx;
  gScoreBuf[startKey] = 0;
  gStampBuf[startKey] = stamp;
  cameFromBuf[startKey] = -1;

  heapSize = 0;
  heapPush(startKey, 0, Math.hypot(gx - sx, gy - sy));

  let bestGoalKey = -1;
  let iter = 0;

  while (heapSize > 0 && iter < maxIter) {
    iter++;
    const popped = heapPop();
    const ck = popped.key;
    if (closedStampBuf[ck] === stamp) continue;
    closedStampBuf[ck] = stamp;

    const cx = ck % w;
    const cy = (ck / w) | 0;

    if (
      (cx === gx && cy === gy) ||
      (adjacentOk && Math.abs(cx - gx) <= 1 && Math.abs(cy - gy) <= 1)
    ) {
      bestGoalKey = ck;
      break;
    }

    for (let di = 0; di < 8; di++) {
      const d = DIRS[di];
      const nx = cx + d.dx;
      const ny = cy + d.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nk = ny * w + nx;
      if (closedStampBuf[nk] === stamp) continue;

      const tile = state.tiles[ny][nx];
      const isGoal = nx === gx && ny === gy;

      if (!isTileWalkable(tile, faction)) {
        if (!(isGoal && !adjacentOk)) continue;
      }

      if (d.dx !== 0 && d.dy !== 0) {
        if (
          !isTileWalkable(state.tiles[cy][nx], faction) ||
          !isTileWalkable(state.tiles[ny][cx], faction)
        ) {
          continue;
        }
      }

      const tentativeG = popped.g + d.cost * getTileMoveCost(tile);
      const prevG = gStampBuf[nk] === stamp ? gScoreBuf[nk] : 1e9;

      if (tentativeG < prevG) {
        gScoreBuf[nk] = tentativeG;
        gStampBuf[nk] = stamp;
        cameFromBuf[nk] = ck;
        const dx = gx - nx;
        const dy = gy - ny;
        const hCost = Math.sqrt(dx * dx + dy * dy);
        heapPush(nk, tentativeG, tentativeG + hCost);
      }
    }
  }

  if (bestGoalKey === -1) return [];

  const path: Array<{ x: number; y: number }> = [];
  let curr = bestGoalKey;
  while (curr !== -1 && curr !== startKey) {
    const px = curr % w;
    const py = (curr / w) | 0;
    path.push({ x: px + 0.5, y: py + 0.5 });
    curr = cameFromBuf[curr];
  }
  path.reverse();
  return path;
}

export function findNearestWalkable(
  state: GameState,
  tx: number,
  ty: number,
  faction: PawnFaction = 'colony'
): { x: number; y: number } {
  const cx = Math.max(0, Math.min(state.width - 1, Math.floor(tx)));
  const cy = Math.max(0, Math.min(state.height - 1, Math.floor(ty)));
  if (isTileWalkable(state.tiles[cy][cx], faction)) {
    return { x: cx + 0.5, y: cy + 0.5 };
  }
  for (let r = 1; r <= 5; r++) {
    for (let dy = -r; dy <= r; dy++) {
      for (let dx = -r; dx <= r; dx++) {
        const nx = cx + dx;
        const ny = cy + dy;
        if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
        if (isTileWalkable(state.tiles[ny][nx], faction)) {
          return { x: nx + 0.5, y: ny + 0.5 };
        }
      }
    }
  }
  return { x: cx + 0.5, y: cy + 0.5 };
}

export type CardinalEdge = 'N' | 'S' | 'E' | 'W';

/**
 * Fast 4-directional BFS returning a Uint8Array mask (1 = reachable, 0 = unreachable)
 * over walkable tiles connected to (startX, startY) (or nearest walkable tile).
 */
export function computeReachableTiles(
  state: GameState,
  startX: number,
  startY: number,
  faction: PawnFaction = 'colony'
): Uint8Array {
  const w = state.width;
  const h = state.height;
  const size = w * h;
  const reachable = new Uint8Array(size);
  if (size === 0) return reachable;

  let sx = Math.max(0, Math.min(w - 1, Math.floor(startX)));
  let sy = Math.max(0, Math.min(h - 1, Math.floor(startY)));

  if (!isTileWalkable(state.tiles[sy][sx], faction)) {
    const near = findNearestWalkable(state, sx, sy, faction);
    sx = Math.max(0, Math.min(w - 1, Math.floor(near.x)));
    sy = Math.max(0, Math.min(h - 1, Math.floor(near.y)));
  }

  // Wide fallback if start was deep inside solid rock (> 5 tiles)
  if (!isTileWalkable(state.tiles[sy][sx], faction)) {
    let bestDist = Infinity;
    let found = false;
    for (let y = 0; y < h; y++) {
      const row = state.tiles[y];
      for (let x = 0; x < w; x++) {
        if (!isTileWalkable(row[x], faction)) continue;
        const d = (x - sx) * (x - sx) + (y - sy) * (y - sy);
        if (d < bestDist) {
          bestDist = d;
          sx = x;
          sy = y;
          found = true;
        }
      }
    }
    if (!found) return reachable;
  }

  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  const startIdx = sy * w + sx;
  reachable[startIdx] = 1;
  queue[tail++] = startIdx;

  while (head < tail) {
    const idx = queue[head++];
    const cx = idx % w;
    const cy = (idx / w) | 0;

    if (cx + 1 < w) {
      const ni = idx + 1;
      if (reachable[ni] === 0 && isTileWalkable(state.tiles[cy][cx + 1], faction)) {
        reachable[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (cx - 1 >= 0) {
      const ni = idx - 1;
      if (reachable[ni] === 0 && isTileWalkable(state.tiles[cy][cx - 1], faction)) {
        reachable[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (cy + 1 < h) {
      const ni = idx + w;
      if (reachable[ni] === 0 && isTileWalkable(state.tiles[cy + 1][cx], faction)) {
        reachable[ni] = 1;
        queue[tail++] = ni;
      }
    }
    if (cy - 1 >= 0) {
      const ni = idx - w;
      if (reachable[ni] === 0 && isTileWalkable(state.tiles[cy - 1][cx], faction)) {
        reachable[ni] = 1;
        queue[tail++] = ni;
      }
    }
  }

  return reachable;
}

function collectEdgeBorderCoords(
  w: number,
  h: number,
  edge: CardinalEdge
): Array<{ x: number; y: number }> {
  const coords: Array<{ x: number; y: number }> = [];
  const xMin = Math.min(2, Math.max(0, w - 1));
  const xMax = Math.max(xMin, w - 3);
  const yMin = Math.min(2, Math.max(0, h - 1));
  const yMax = Math.max(yMin, h - 3);

  if (edge === 'N') {
    const ys = h > 3 ? [1, 2] : [0];
    for (const y of ys) {
      for (let x = xMin; x <= xMax; x++) coords.push({ x, y });
    }
  } else if (edge === 'S') {
    const ys = h > 3 ? [h - 2, h - 3] : [h - 1];
    for (const y of ys) {
      for (let x = xMin; x <= xMax; x++) coords.push({ x, y });
    }
  } else if (edge === 'W') {
    const xs = w > 3 ? [1, 2] : [0];
    for (const x of xs) {
      for (let y = yMin; y <= yMax; y++) coords.push({ x, y });
    }
  } else {
    const xs = w > 3 ? [w - 2, w - 3] : [w - 1];
    for (const x of xs) {
      for (let y = yMin; y <= yMax; y++) coords.push({ x, y });
    }
  }
  return coords;
}

/**
 * Finds a guaranteed reachable border spawn tile along `preferredEdge` first,
 * falling back to the other 3 cardinal edges if `preferredEdge` is rock-sealed/walled off.
 * If ALL 4 edges are sealed, picks the border tile closest to the reachable colony region
 * and sets `blockedPreferredEdge = true` so raiders can deploy as sappers to breach in.
 */
export function findReachableEdgeSpawn(
  state: GameState,
  preferredEdge: CardinalEdge,
  targetX: number,
  targetY: number
): { x: number; y: number; edge: CardinalEdge; blockedPreferredEdge: boolean } {
  const w = state.width;
  const h = state.height;
  const reachable = computeReachableTiles(state, targetX, targetY, 'colony');

  const pickReachableOnEdge = (edge: CardinalEdge): { x: number; y: number } | null => {
    const coords = collectEdgeBorderCoords(w, h, edge);
    const dry: Array<{ x: number; y: number }> = [];
    const anyWalkable: Array<{ x: number; y: number }> = [];
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      const tile = state.tiles[c.y]?.[c.x];
      if (!tile) continue;
      if (reachable[c.y * w + c.x] !== 1) continue;
      if (!isTileWalkable(tile, 'raider')) continue;
      anyWalkable.push(c);
      if (tile.terrain !== 'water') dry.push(c);
    }
    const pool = dry.length > 0 ? dry : anyWalkable;
    if (pool.length === 0) return null;
    const chosen = pool[Math.floor(simulationRandom() * pool.length)];
    return { x: chosen.x + 0.5, y: chosen.y + 0.5 };
  };

  // 1. Try preferred edge first
  const preferredHit = pickReachableOnEdge(preferredEdge);
  if (preferredHit) {
    return {
      x: preferredHit.x,
      y: preferredHit.y,
      edge: preferredEdge,
      blockedPreferredEdge: false,
    };
  }

  // 2. Fallback to the other 3 edges (randomized order for flanking variety)
  const otherEdges: CardinalEdge[] = (['N', 'S', 'E', 'W'] as CardinalEdge[]).filter(
    (e) => e !== preferredEdge
  );
  for (let i = otherEdges.length - 1; i > 0; i--) {
    const j = Math.floor(simulationRandom() * (i + 1));
    const tmp = otherEdges[i];
    otherEdges[i] = otherEdges[j];
    otherEdges[j] = tmp;
  }

  for (const altEdge of otherEdges) {
    const altHit = pickReachableOnEdge(altEdge);
    if (altHit) {
      return {
        x: altHit.x,
        y: altHit.y,
        edge: altEdge,
        blockedPreferredEdge: true,
      };
    }
  }

  // 3. ALL 4 edges are sealed! Compute Manhattan distance from reachable region to every tile
  // and pick the border tile closest to a reachable tile (preferring walkable border tiles).
  const size = w * h;
  const distGrid = new Int32Array(size);
  distGrid.fill(-1);
  const queue = new Int32Array(size);
  let head = 0;
  let tail = 0;
  for (let i = 0; i < size; i++) {
    if (reachable[i] === 1) {
      distGrid[i] = 0;
      queue[tail++] = i;
    }
  }
  while (head < tail) {
    const idx = queue[head++];
    const d = distGrid[idx] + 1;
    const cx = idx % w;
    const cy = (idx / w) | 0;
    if (cx + 1 < w && distGrid[idx + 1] === -1) {
      distGrid[idx + 1] = d;
      queue[tail++] = idx + 1;
    }
    if (cx - 1 >= 0 && distGrid[idx - 1] === -1) {
      distGrid[idx - 1] = d;
      queue[tail++] = idx - 1;
    }
    if (cy + 1 < h && distGrid[idx + w] === -1) {
      distGrid[idx + w] = d;
      queue[tail++] = idx + w;
    }
    if (cy - 1 >= 0 && distGrid[idx - w] === -1) {
      distGrid[idx - w] = d;
      queue[tail++] = idx - w;
    }
  }

  const orderedEdges: CardinalEdge[] = [preferredEdge, ...otherEdges];
  let bestWalkable: { x: number; y: number; edge: CardinalEdge; dist: number } | null = null;
  let bestAny: { x: number; y: number; edge: CardinalEdge; dist: number } | null = null;

  for (const edge of orderedEdges) {
    const coords = collectEdgeBorderCoords(w, h, edge);
    for (let i = 0; i < coords.length; i++) {
      const c = coords[i];
      const tile = state.tiles[c.y]?.[c.x];
      if (!tile) continue;
      const dRaw = distGrid[c.y * w + c.x];
      const d =
        dRaw >= 0
          ? dRaw
          : Math.hypot(c.x + 0.5 - targetX, c.y + 0.5 - targetY);
      if (isTileWalkable(tile, 'raider')) {
        if (!bestWalkable || d < bestWalkable.dist) {
          bestWalkable = { x: c.x, y: c.y, edge, dist: d };
        }
      }
      if (!bestAny || d < bestAny.dist) {
        bestAny = { x: c.x, y: c.y, edge, dist: d };
      }
    }
  }

  const picked = bestWalkable ?? bestAny ?? { x: 1, y: 1, edge: preferredEdge, dist: 0 };
  return {
    x: picked.x + 0.5,
    y: picked.y + 0.5,
    edge: picked.edge,
    blockedPreferredEdge: true,
  };
}

function isHardBlockingTile(tile: Tile): boolean {
  const nat = tile.natural as string;
  if (nat === 'rock' || nat === 'steel_ore' || nat === 'ore' || nat === 'gold_ore') {
    return true;
  }
  if (tile.structure) {
    const def = STRUCTURES[tile.structure.type];
    if (!def.walkable || tile.structure.type === 'door') {
      return true;
    }
  }
  return false;
}

/**
 * Walks a DDA ray from (fromX, fromY) toward (toX, toY) and returns the first
 * non-walkable rock/ore or destructible structure (wall, door, sandbag, etc.)
 * blocking the raider's path toward the colony target.
 */
export function findNearestBlockingTile(
  state: GameState,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number
): { x: number; y: number } | null {
  const w = state.width;
  const h = state.height;
  const sx = Math.max(0, Math.min(w - 1, Math.floor(fromX)));
  const sy = Math.max(0, Math.min(h - 1, Math.floor(fromY)));

  const dx = toX - fromX;
  const dy = toY - fromY;
  const dist = Math.hypot(dx, dy);
  const steps = Math.max(1, Math.ceil(dist * 4));

  let lastTx = sx;
  let lastTy = sy;
  let fallbackSandbag: { x: number; y: number } | null = null;

  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    const rx = fromX + dx * t;
    const ry = fromY + dy * t;
    const tx = Math.max(0, Math.min(w - 1, Math.floor(rx)));
    const ty = Math.max(0, Math.min(h - 1, Math.floor(ry)));
    if (tx === lastTx && ty === lastTy) continue;
    lastTx = tx;
    lastTy = ty;

    const tile = state.tiles[ty]?.[tx];
    if (!tile) continue;
    if (isHardBlockingTile(tile)) {
      return { x: tx, y: ty };
    }
    if (!fallbackSandbag && tile.structure?.type === 'sandbag') {
      fallbackSandbag = { x: tx, y: ty };
    }
  }

  if (fallbackSandbag) return fallbackSandbag;

  // Fallback: check immediate 8 neighbors (then radius 2) biased toward target direction
  let bestX = -1;
  let bestY = -1;
  let bestScore = Infinity;
  for (let r = 1; r <= 2; r++) {
    for (let oy = -r; oy <= r; oy++) {
      for (let ox = -r; ox <= r; ox++) {
        if (ox === 0 && oy === 0) continue;
        const nx = sx + ox;
        const ny = sy + oy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const tile = state.tiles[ny][nx];
        if (!isHardBlockingTile(tile) && tile.structure?.type !== 'sandbag') continue;
        const score = Math.hypot(nx + 0.5 - toX, ny + 0.5 - toY) + r * 0.5;
        if (score < bestScore) {
          bestScore = score;
          bestX = nx;
          bestY = ny;
        }
      }
    }
    if (bestX >= 0) return { x: bestX, y: bestY };
  }

  // Last resort: pawn is standing inside a blocked tile itself
  const selfTile = state.tiles[sy]?.[sx];
  if (selfTile && isHardBlockingTile(selfTile)) {
    return { x: sx, y: sy };
  }

  return null;
}


// A retreat can end at ANY edge. Search once per exit, not once per target
// or frame. If completely sealed, head to the nearest edge of the enclosure.
export function withdrawalRoute(state: GameState, x: number, y: number, faction: PawnFaction) {
  const { width: w, height: h, tiles } = state;
  const root = Math.floor(y) * w + Math.floor(x);
  const queue = new Int32Array(w * h);
  const parent = new Int32Array(w * h).fill(-1);
  queue[0] = root;
  parent[root] = root;
  let best = root, gap = Infinity;
  for (let read = 0, end = 1; read < end; read++) {
    const idx = queue[read], ix = idx % w, iy = Math.floor(idx / w);
    const distance = Math.min(ix, iy, w - 1 - ix, h - 1 - iy);
    if (distance < gap) {
      gap = distance;
      best = idx;
      if (gap <= 1) break;
    }
    for (const to of [idx - 1, idx + 1, idx - w, idx + w]) {
      if (parent[to] !== -1 || !isTileWalkable(tiles[Math.floor(to / w)][to % w], faction)) continue;
      parent[to] = idx;
      queue[end++] = to;
    }
  }
  const path = [];
  for (let i = best; i !== root; i = parent[i]) {
    path.push({ x: i % w + .5, y: Math.floor(i / w) + .5 });
  }
  const bx = best % w, by = Math.floor(best / w);
  const breach = gap <= 1 ? null :
    bx === gap ? { x: bx - 1, y: by } : by === gap ? { x: bx, y: by - 1 } :
    w - 1 - bx === gap ? { x: bx + 1, y: by } : { x: bx, y: by + 1 };
  return { path: path.reverse(), breach };
}
