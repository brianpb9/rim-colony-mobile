import { STRUCTURES } from './constants';
import { GameState, Tile } from './types';

export function isTileWalkable(
  tile: Tile,
  faction: 'colony' | 'raider' | 'animal' | 'wildlife' | 'pet' = 'colony'
): boolean {
  if (tile.natural === 'rock' || tile.natural === 'steel_ore') return false;
  if (tile.structure) {
    const def = STRUCTURES[tile.structure.type];
    if (!def.walkable) return false;
    if (tile.structure.type === 'door' && faction !== 'colony') return false;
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

interface Node {
  x: number;
  y: number;
  g: number;
  f: number;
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
    faction?: 'colony' | 'raider' | 'animal' | 'wildlife' | 'pet';
    maxIterations?: number;
  }
): Array<{ x: number; y: number }> {
  const sx = Math.max(0, Math.min(state.width - 1, Math.floor(startX)));
  const sy = Math.max(0, Math.min(state.height - 1, Math.floor(startY)));
  const gx = Math.max(0, Math.min(state.width - 1, Math.floor(goalX)));
  const gy = Math.max(0, Math.min(state.height - 1, Math.floor(goalY)));

  const adjacentOk = options?.adjacentOk ?? false;
  const faction = options?.faction ?? 'colony';
  const maxIter = options?.maxIterations ?? 900;

  if (sx === gx && sy === gy) return [];
  if (adjacentOk && Math.abs(sx - gx) <= 1 && Math.abs(sy - gy) <= 1) {
    return [];
  }

  const w = state.width;
  const h = state.height;
  const key = (x: number, y: number) => y * w + x;

  const open: Node[] = [{ x: sx, y: sy, g: 0, f: Math.hypot(gx - sx, gy - sy) }];
  const gScore = new Float32Array(w * h);
  gScore.fill(1e9);
  gScore[key(sx, sy)] = 0;

  const cameFrom = new Int32Array(w * h);
  cameFrom.fill(-1);
  const closed = new Uint8Array(w * h);

  let bestGoalKey = -1;
  let iter = 0;

  while (open.length > 0 && iter < maxIter) {
    iter++;
    // Pop lowest f
    let bestIdx = 0;
    for (let i = 1; i < open.length; i++) {
      if (open[i].f < open[bestIdx].f) bestIdx = i;
    }
    const cur = open[bestIdx];
    open[bestIdx] = open[open.length - 1];
    open.pop();

    const ck = key(cur.x, cur.y);
    if (closed[ck]) continue;
    closed[ck] = 1;

    if (
      (cur.x === gx && cur.y === gy) ||
      (adjacentOk && Math.abs(cur.x - gx) <= 1 && Math.abs(cur.y - gy) <= 1)
    ) {
      bestGoalKey = ck;
      break;
    }

    for (const d of DIRS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const nk = key(nx, ny);
      if (closed[nk]) continue;

      const tile = state.tiles[ny][nx];
      const isGoal = nx === gx && ny === gy;

      if (!isTileWalkable(tile, faction)) {
        if (!(isGoal && !adjacentOk)) continue;
      }

      // Prevent diagonal corner cutting through blocked tiles
      if (d.dx !== 0 && d.dy !== 0) {
        if (
          !isTileWalkable(state.tiles[cur.y][nx], faction) ||
          !isTileWalkable(state.tiles[ny][cur.x], faction)
        ) {
          continue;
        }
      }

      const stepCost = d.cost * getTileMoveCost(tile);
      const tentativeG = cur.g + stepCost;

      if (tentativeG < gScore[nk]) {
        gScore[nk] = tentativeG;
        cameFrom[nk] = ck;
        const hCost = Math.hypot(gx - nx, gy - ny);
        open.push({ x: nx, y: ny, g: tentativeG, f: tentativeG + hCost });
      }
    }
  }

  if (bestGoalKey === -1) return [];

  const path: Array<{ x: number; y: number }> = [];
  let curr = bestGoalKey;
  while (curr !== -1 && curr !== key(sx, sy)) {
    const px = curr % w;
    const py = Math.floor(curr / w);
    path.push({ x: px + 0.5, y: py + 0.5 });
    curr = cameFrom[curr];
  }
  path.reverse();
  return path;
}

export function findNearestWalkable(
  state: GameState,
  tx: number,
  ty: number,
  faction: 'colony' | 'raider' | 'animal' | 'wildlife' | 'pet' = 'colony'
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
