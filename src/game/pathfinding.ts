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
let regionCacheVersion = -1;
let regionCacheW = 0;
let regionCacheH = 0;
let colonyRegions = new Int32Array(0);
const bfsQueue = new Int32Array(4096);

function getColonyRegions(state: GameState): Int32Array {
  const gv = state.gridVersion ?? 0;
  const size = state.width * state.height;
  if (
    regionCacheVersion === gv &&
    regionCacheW === state.width &&
    regionCacheH === state.height &&
    colonyRegions.length === size
  ) {
    return colonyRegions;
  }
  regionCacheVersion = gv;
  regionCacheW = state.width;
  regionCacheH = state.height;
  if (colonyRegions.length !== size) {
    colonyRegions = new Int32Array(size);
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
  const maxIter = options?.maxIterations ?? 900;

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
