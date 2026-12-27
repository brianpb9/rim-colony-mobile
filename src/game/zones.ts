import { getColonyIndex, markGridDirty } from './colonyIndex';
import { canColonyReach, findPath, isTileWalkable } from './pathfinding';
import type { ActiveTool, GameState, Pawn, Tile, ZonePolicy, ZoneSnapshot, ZoneType } from './types';

export type Cell = { x:number; y:number };
export type ZoneTool = Extract<ActiveTool, {category:'zones'}>;
export type ZoneFilter = 'both' | 'stockpile' | 'grow';
export type ZoneAction = 'pause' | 'lastHarvest' | 'activate' | 'clear';
export type ZonePreview = { cells:Cell[]; structures:boolean };

const at = (s:GameState, p:Cell) => s.tiles[p.y]?.[p.x];
const key = (s:GameState, p:Cell) => p.y*s.width+p.x;
const neighbours = ({x,y}:Cell) => [{x:x-1,y},{x:x+1,y},{x,y:y-1},{x,y:y+1}];

export function zoneArea(s:GameState, start:Cell): Tile[] {
  const seed = at(s,start);
  if (!seed || seed.zone==='none') return [];
  const result = [seed];
  const seen = new Set([seed]);
  for (const t of result) for (const p of neighbours(t)) {
    const n = at(s,p);
    if (n && !seen.has(n) && n.zone===seed.zone && n.zonePolicy===seed.zonePolicy) {
      seen.add(n);
      result.push(n);
    }
  }
  return result;
}

export function zoneTargets(s:GameState, points:Cell[], tool:ZoneTool, filter:ZoneFilter='both'): Tile[] {
  const candidates = new Set<Tile>();
  const anchor = tool.resize;
  if (anchor && at(s,anchor)?.zone!==anchor.kind) return [];
  for (const p of points) {
    const t = at(s,p);
    if (!t) continue;
    if (tool.zone==='clear') {
      if (t.zone!=='none' && (filter==='both' || filter===t.zone)) candidates.add(t);
    } else if (t.zone==='none' && t.terrain!=='water' && t.natural!=='rock' && t.natural!=='steel_ore' &&
        !(tool.source==='project' && t.zonePolicy==='cleared') &&
        !(tool.zone==='grow' && (t.terrain==='wood_floor' || t.terrain==='stone_floor' || t.terrain==='sand'))) {
      candidates.add(t);
    }
  }
  // Resizing only edits this connected area. Never reach across a gap or
  // overwrite another policy when extending the paused edge of a field.
  if (!anchor) return [...candidates];
  const area = zoneArea(s,anchor);
  if (tool.zone==='clear') return area.filter(t => candidates.has(t));
  if (tool.zone!==anchor.kind) return [];
  const added:Tile[]=[];
  const queue = area.slice();
  for (const t of queue) for (const p of neighbours(t)) {
    const n = at(s,p);
    if (n && candidates.delete(n)) {
      added.push(n);
      queue.push(n);
    }
  }
  return added;
}

function storageAvailable(t:Tile|undefined) {
  return !!t && t.zone==='stockpile' && !t.zonePolicy && !t.fire &&
    t.terrain!=='water' && isTileWalkable(t);
}

export function hasStorage(s:GameState, origin:Cell) {
  return getColonyIndex(s).stockpileTiles.some(t => storageAvailable(t) &&
    canColonyReach(s,origin.x,origin.y,t.x,t.y));
}

function route(s:GameState, p:Pawn) {
  const distance = (t:Tile) => (p.x-t.x-.5)**2 + (p.y-t.y-.5)**2;
  const choices = getColonyIndex(s).stockpileTiles.filter(t=>storageAvailable(t) &&
    canColonyReach(s,p.x,p.y,t.x,t.y)).sort((a,b)=>distance(a)-distance(b));
  for (const t of choices) {
    const path = findPath(s,p.x,p.y,t.x,t.y);
    if (path.length || (Math.floor(p.x)===t.x && Math.floor(p.y)===t.y)) return {t,path};
  }
}

function release(p:Pawn) {
  p.path=[];
  p.job={type:'idle',label:'Idle'};
}

// A missing path can mean a reloaded save or a blocked destination. It is
// never, by itself, evidence that a delivery reached a stockpile.
export function routeDelivery(s:GameState,p:Pawn) {
  if (!p.carrying) return false;
  const {targetX:x,targetY:y} = p.job;
  const last = p.path[p.path.length-1];
  const nextStep = p.path[0] && s.tiles[Math.floor(p.path[0].y)]?.[Math.floor(p.path[0].x)];
  if (p.job.type==='haul' && x!==undefined && y!==undefined &&
      storageAvailable(s.tiles[y]?.[x]) && canColonyReach(s,p.x,p.y,x,y) &&
      (!p.path.length || (nextStep && isTileWalkable(nextStep))) &&
      Math.floor(last?.x??p.x)===x && Math.floor(last?.y??p.y)===y) return true;
  // If a rescue or other urgent job has already preempted the trip,
  // keep that new command and its path intact.
  const interrupted=p.job.type!=='haul' && p.job.type!=='idle';
  const next=interrupted ? undefined : route(s,p);
  if (next) {
    p.path=next.path;
    p.job={type:'haul',label:'Storing '+p.carrying.type.replace('_',' '),targetX:next.t.x,targetY:next.t.y};
    return true;
  }
  // The carrier can take a new job. No resources enter the ledger until an
  // actual trip succeeds. Keep the load at the carrier's current position.
  let id='unloaded-'+p.id+'-'+s.gameTime;
  while (s.groundItems.some(i=>i.id===id)) id+='-';
  s.groundItems.push({id,x:p.x,y:p.y,...p.carrying});
  p.carrying=null;
  if (!interrupted) release(p);
  return false;
}

export function mayHarvest(t:Tile) {
  return t.natural!=='crop_rice' || t.designation==='harvest' ||
    (t.zone==='grow' && t.zonePolicy!=='paused');
}

function refresh(s:GameState) {
  markGridDirty(s);
  for (const p of s.pawns) {
    if (p.dead || p.awayOnExpeditionId || p.faction!=='colony') continue;
    const {type,targetX:x,targetY:y,targetId} = p.job;
    if (type==='haul') {
      if (p.carrying) routeDelivery(s,p);
      else {
        const item=s.groundItems.find(i=>i.id===targetId);
        if (!item || !hasStorage(s,item) ||
            s.tiles[Math.floor(item.y)]?.[Math.floor(item.x)]?.zone==='stockpile') release(p);
      }
    } else if (x!==undefined && y!==undefined && (type==='sow' || type==='harvest')) {
      const t=s.tiles[y]?.[x];
      if (!t || (type==='sow' ? t.zone!=='grow' || t.zonePolicy : !mayHarvest(t))) release(p);
    }
  }
}

function write(t:Tile,zone:ZoneType,policy?:ZonePolicy) {
  t.zone=zone;
  if (policy) t.zonePolicy=policy;
  else delete t.zonePolicy;
}

function edit(s:GameState, cells:Tile[], action:ZoneAction|'grow'|'stockpile', tool?:ZoneTool) {
  const changes:ZoneSnapshot[]=[];
  for (const t of cells) {
    if ((action==='pause'||action==='lastHarvest'||action==='activate') && t.zone==='none') continue;
    if (action==='lastHarvest' && t.zone!=='grow') continue;
    const zone=action==='clear'?'none': action==='grow'||action==='stockpile' ? action : t.zone;
    const policy=action==='clear'?'cleared':action==='pause'?'paused':action==='lastHarvest'?'lastHarvest':
      tool?.resize?at(s,tool.resize)?.zonePolicy:undefined;
    if (zone===t.zone && policy===t.zonePolicy) continue;
    changes.push(t.zonePolicy ? [key(s,t),t.zone,t.zonePolicy] : [key(s,t),t.zone]);
    write(t,zone,policy);
  }
  if (changes.length) {
    if (tool?.source!=='project') {
      const undo=s.zoneUndo??=[];
      undo.push(changes);
      while (undo.length>8 || (undo.length>1 && undo.reduce((n,a)=>n+a.length,0)>4096)) undo.shift();
    }
    refresh(s);
  }
  return changes.length;
}

export function applyZones(s:GameState,points:Cell[],tool:ZoneTool,filter:ZoneFilter='both') {
  const cells=zoneTargets(s,points,tool,filter);
  if (tool.source==='project' && cells.length!==points.length) return 0;
  return edit(s,cells,tool.zone,tool);
}

export function changeZone(s:GameState,start:Cell,action:ZoneAction) {
  return edit(s,zoneArea(s,start),action);
}

export function undoZone(s:GameState) {
  const changes=s.zoneUndo?.pop();
  if (!changes?.length) return 0;
  let count=0;
  for (const [id,zone,policy] of changes) {
    const t=s.tiles[Math.floor(id/s.width)]?.[id%s.width];
    if (!t) continue;
    write(t,zone,policy);
    count++;
  }
  if (count) refresh(s);
  return count;
}

/** Transient UI state. Only committed changes belong to a colony save. */
export interface ZoneReview {
  mode: 'inspect' | 'resize' | 'choose' | 'clear' | 'structures';
  points: Cell[];
  filter?: ZoneFilter;
  resize?: ZoneTool['resize'];
}
export function reviewedCells(s:GameState, review:ZoneReview):ZonePreview {
  if (review.mode==='inspect' || review.mode==='resize')
    return {cells:zoneArea(s,review.points[0]),structures:false};
  if (review.mode==='structures') return {cells:review.points.filter(p=>{
    const t=at(s,p);
    return t?.structure && t.designation!=='deconstruct';
  }),structures:true};
  return {cells:zoneTargets(s,review.points,{category:'zones',zone:'clear',resize:review.resize},review.filter),structures:false};
}
