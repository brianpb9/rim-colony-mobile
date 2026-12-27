import { getColonyIndex } from '../colonyIndex';
import { findPath, isTileWalkable } from '../pathfinding';
import type { GameState, Pawn, Tile } from '../types';
import { isAtCamp } from './journey';

function sharesStandingSpace(p:Pawn) {
  return p.faction==='colony' && !p.dead && !p.downed && !p.drafted &&
    !p.job.rescuePhase && p.job.type!=='sleep' && isAtCamp(p);
}
// Offsets apply only to the drawing and tap target. Evacuees still share
// a path, with collision, cover and arrival handled by the simulation.
export function pawnAnchor(s:GameState,p:Pawn) {
  if (p.job.rescuePhase==='evacuating') return {x:p.x-.23,y:p.y+.06};
  if (p.job.type==='sleep' && s.pawns.some(c=>!c.dead && !c.downed &&
    c.job.rescuePhase==='evacuating' && c.job.targetId===p.id)) return {x:p.x+.28,y:p.y-.23};
  // Partners can stand together for a lesson and then share the same path to dinner. Use
  // persistent IDs for stable sides and the same offset for taps and labels.
  if (sharesStandingSpace(p)) {
    let index=0,count=1;
    for (const peer of s.pawns) {
      if (p===peer || peer.x!==p.x || peer.y!==p.y || !sharesStandingSpace(peer))continue;
      if (peer.id<p.id) index++;
      count++;
    }
    if (count===2) return {x:p.x+(index===0?-.29:.29),y:p.y};
    if (count>2) {
      const angle=2*Math.PI*index/count-Math.PI/2;
      return {x:p.x+.36*Math.cos(angle),y:p.y+.32*Math.sin(angle)};
    }
  }
  return p;
}
function atCenter(p: Pawn, x: number, y: number): boolean {
  // movePawnAlongPath snaps to waypoints. Entering the tile alone is too early.
  return p.x === x + 0.5 && p.y === y + 0.5;
}

// A sleep job reserves a destination. Saves omit paths, so an empty path
// alone never proves arrival. A targetless job is the explicit ground fallback.
export function isResting(p: Pawn): boolean {
  if (p.job?.type !== 'sleep' || p.dead || p.downed || p.drafted || p.carrying ||
      !isAtCamp(p) || p.path?.length) return false;
  const { targetX: x, targetY: y } = p.job;
  if (x === undefined && y === undefined) return true;
  return x !== undefined && y !== undefined && atCenter(p, x, y);
}

export function restJobLabel(p: Pawn): string {
  if (p.job?.type !== 'sleep') return p.job?.label ?? 'Idle';
  if (p.dead) return 'Dead';
  if (p.downed) return 'Downed! Needs rescue';
  if (!isAtCamp(p)) return 'Away';
  if (p.drafted) return 'Drafted';
  if (!isResting(p)) return 'Walking to bed';
  if (p.job.targetX === undefined) return 'Sleeping on ground';
  return p.job.label === 'Recovering in bed' || p.job.label === 'Resting in Med Bed'
    ? p.job.label : 'Sleeping in Bed';
}

function available(state: GameState, p: Pawn, t?: Tile): t is Tile {
  if (!t || (t.structure?.type !== 'bed' && t.structure?.type !== 'med_bed') ||
      t.structure.hp <= 0 || (t.fire ?? 0) > 0 || !isTileWalkable(t)) return false;
  return !state.pawns.some(other =>
    other.id !== p.id && (other.faction === 'colony' || other.faction === 'visitor') && isAtCamp(other) &&
    !other.dead && !other.downed && !other.drafted && other.job.type === 'sleep' &&
    other.job.targetX === t.x && other.job.targetY === t.y);
}

function pathToBed(state: GameState, p: Pawn, bed: Tile): Pawn['path'] | null {
  if (atCenter(p, bed.x, bed.y)) return [];
  // A* returns [] for both same-tile and unreachable targets.
  if (Math.floor(p.x) === bed.x && Math.floor(p.y) === bed.y) {
    return [{ x: bed.x + 0.5, y: bed.y + 0.5 }];
  }
  const path = findPath(state, p.x, p.y, bed.x, bed.y, { faction: 'colony' });
  return path.length ? path : null;
}

// An invitation targets one specific bunk. A failed route must leave the
// current job intact, never silently pick a different bed or the ground.
export function tryRestAt(state: GameState, p: Pawn, bed: Tile): boolean {
  if (!available(state, p, bed)) return false;
  const path = pathToBed(state, p, bed);
  if (path === null) return false;
  p.path = path;
  const label = path.length ? 'Walking to bed'
    : bed.structure?.type === 'med_bed' ? 'Resting in Med Bed' : 'Sleeping in Bed';
  p.job = { type: 'sleep', targetX: bed.x, targetY: bed.y, label };
  return true;
}

export function planRest(state: GameState, p: Pawn, medical: boolean): Tile | null {
  const tiles = getColonyIndex(state).structureTiles;
  const preferred = medical ? tiles.med_bed : tiles.bed;
  const fallback = medical ? tiles.bed : tiles.med_bed;
  const distance = (t: Tile) => Math.hypot(t.x + 0.5 - p.x, t.y + 0.5 - p.y);
  const jacket = state.storyPrototypes?.enabled && state.storyPrototypes.bedJacket;
  let lastResort: Tile | undefined;
  for (const group of [preferred, fallback]) {
    if (!group) continue;
    for (const bed of [...group].sort((a, b) => distance(a) - distance(b))) {
      // Respect the marker when possible. It never locks the last bed.
      if (jacket && (jacket.stage === 'on_bed' || jacket.stage === 'victim_waiting') &&
          bed.x === jacket.bedX && bed.y === jacket.bedY) {
        lastResort = bed;
      } else if (tryRestAt(state, p, bed)) return bed;
    }
  }
  if (lastResort && tryRestAt(state, p, lastResort)) return lastResort;
  p.path = [];
  p.job = { type: 'sleep', label: 'Sleeping on ground' };
  return null;
}

// Validate only the next step and endpoint. Rebuild after reload or obstruction,
// including a wall closing the corner on a diagonal step.
export function prepareRestRoute(state: GameState, p: Pawn): boolean {
  const { targetX: x, targetY: y } = p.job;
  if (x === undefined && y === undefined) return !p.path.length;
  if (x === undefined || y === undefined) return false;
  const bed = state.tiles[y]?.[x];
  if (!available(state, p, bed)) return false;
  if (atCenter(p, x, y)) {
    p.path.length = 0;
    return true;
  }
  const next = p.path[0];
  const last = p.path[p.path.length - 1];
  if (next && last.x === x + 0.5 && last.y === y + 0.5) {
    const cx = Math.floor(p.x), cy = Math.floor(p.y);
    const nx = Math.floor(next.x), ny = Math.floor(next.y);
    const tile = state.tiles[ny]?.[nx];
    if (tile && Math.abs(nx - cx) <= 1 && Math.abs(ny - cy) <= 1 && isTileWalkable(tile) &&
        (cx === nx || cy === ny || (isTileWalkable(state.tiles[cy][nx]) && isTileWalkable(state.tiles[ny][cx])))) {
      return true;
    }
  }
  const path = pathToBed(state, p, bed);
  if (!path) return false;
  p.path = path;
  return true;
}
