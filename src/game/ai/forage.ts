import { foodYield } from '../fieldCrops';
import { campAnchor, getColonyIndex } from '../colonyIndex';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { hasLineOfSight } from '../engine';
import { readyToHarvest } from '../harvest';
import { findPath, isTileWalkable } from '../pathfinding';
import type { GameState, Pawn, Tile } from '../types';
import { handsFreeActive } from './living';
import { foodOutlook } from './provisions';

function clearToGather(s: GameState, p: Pawn) {
  return handsFreeActive(s) && availableForAssignment(s,p) && p.roles.grower &&
    p.priorities?.grower!==0 && !p.bleeding && !p.carrying && !p.drafted &&
    p.mentalBreakUntil<=s.gameTime && p.job.type!=='sleep' &&
    !s.pawns.some(q=>!q.dead && !q.downed && !q.fleeing && isAtCamp(q) &&
      (q.faction==='raider' || q.faction==='animal'));
}

function inBounds(s: GameState, t: Tile) {
  const idx=getColonyIndex(s);
  const home=campAnchor(s,idx.structureTiles.campfire,idx.stockpileTiles);
  return Math.hypot(t.x-home.x,t.y-home.y)<=(s.autonomy?.policy.radius??0);
}

function available(t:Tile) {
  return t.natural==='berry_bush' && readyToHarvest(t) && t.designation==='none' &&
    !t.structure && !t.blueprint && !t.fire;
}

function safePath(s:GameState, path:Pawn['path']) {
  return path.every(pt=>{
    const tile=s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)];
    return tile && !tile.fire && isTileWalkable(tile) && inBounds(s,tile);
  });
}

export function continueForage(s: GameState, p: Pawn, tile: Tile) {
  return clearToGather(s,p) && available(tile) && inBounds(s,tile) && safePath(s,p.path);
}

// Keep ingredients for two meals per person in reserve, independently of
// the cooked servings. A committed grower counts here, never on the ledger.
export function planForage(s:GameState,p:Pawn) {
  if (!clearToGather(s,p)) return;
  const n=foodOutlook(s);
  let expected=s.resources.raw_food;
  if (expected>=n.target*2) return;
  const urgent=n.short && n.possible<n.target/2;
  if (!urgent && (s.hour<6 || s.hour>=20)) return;
  for (const q of s.pawns) {
    if (q===p || q.job.type!=='harvest' || !availableForAssignment(s,q)) continue;
    const t=s.tiles[q.job.targetY??-1]?.[q.job.targetX??-1];
    if (t && readyToHarvest(t)) expected+=foodYield(s,t);
    if (expected>=n.target*2) return;
  }
  // Prefer a ripe field over sending the crew farther afield. Defer to the
  // cook when only one person can turn existing stock into a needed meal.
  if (n.reserve && n.cooks.length===1 && n.cooks[0]===p && s.resources.raw_food>=2 &&
      getColonyIndex(s).structureTiles.campfire?.length) return;
  const distance=(t:Tile)=>Math.hypot(t.x+.5-p.x,t.y+.5-p.y);
  const nearby=getColonyIndex(s).berryTiles.filter(t=>available(t) && distance(t)<=10 &&
    inBounds(s,t) && !s.pawns.some(q=>q!==p && isAtCamp(q) && !q.dead && q.job.type!=='idle' &&
      q.job.targetX===t.x && q.job.targetY===t.y) && hasLineOfSight(s,p.x,p.y,t.x+.5,t.y+.5));
  for (const tile of nearby.sort((a,b)=>distance(a)-distance(b)).slice(0,5)) {
    const path=findPath(s,p.x,p.y,tile.x,tile.y,{adjacentOk:true,faction:'colony',maxIterations:240});
    if ((!path.length && distance(tile)>1.55) || path.length>14 || !safePath(s,path)) continue;
    return {tile,path,urgent,target:n.target*2};
  }
}
