import { canColonyReach, findPath, isTileWalkable } from '../pathfinding';
import type { GameState, Pawn, Tile } from '../types';

type Point={x:number;y:number};
const sides=[[1,0],[-1,0],[0,1],[0,-1]] as const;
const accessible=(s:GameState,p:Pawn,t:Tile|undefined)=>!!t&&isTileWalkable(t)&&canColonyReach(s,p.x,p.y,t.x,t.y);

// A diagonal counts as contact only when at least one side of the corner
// is open. Otherwise the normal 1.55-tile interaction radius reaches through
// the walls even though a colonist cannot move between them.
function closedCorner(s:GameState,from:Point,t:Tile){
  const x=Math.floor(from.x),y=Math.floor(from.y);
  return Math.abs(t.x-x)===1&&Math.abs(t.y-y)===1&&
    !isTileWalkable(s.tiles[t.y][x])&&!isTileWalkable(s.tiles[y][t.x]);
}

export function canWorkHere(s:GameState,p:Pawn,t:Tile) {
  if(closedCorner(s,p,t))return false;
  if(accessible(s,p,t))return true;
  for(const [dx,dy] of sides)if(accessible(s,p,s.tiles[t.y+dy]?.[t.x+dx]))return true;
  return false;
}

// Reuse the navigation grid's connected components. Checking only contenders
// nearer than the current winner avoids running a full path search per tile.
export function workSite(s:GameState,p:Pawn,tiles:Tile[],allowed:(t:Tile)=>boolean,preferred?:Tile){
  if(preferred&&canWorkHere(s,p,preferred))return {tile:preferred,reason:''};
  let tile:Tile|undefined, distance=Infinity, blocked=Infinity;
  for(const t of tiles){
    const d=(t.x+.5-p.x)**2+(t.y+.5-p.y)**2;
    if(d>=distance||!allowed(t))continue;
    if(!canWorkHere(s,p,t)){
      blocked=Math.min(blocked,d);
      continue;
    }
    tile=t;
    distance=d;
  }
  const reason=tile&&(blocked<distance||preferred)?'another site was blocked, taking an open route':'';
  return {tile,reason};
}

// A* may stop at a sealed diagonal even with a valid door farther around the
// building. Only then try explicit working positions beside the target.
export function routeToWork(s:GameState,p:Pawn,t:Tile):Point[]|undefined{
  const safe=(path:Point[])=>!path.some(point=>closedCorner(s,point,t));
  if(closedCorner(s,p,t))return;
  const path=findPath(s,p.x,p.y,t.x,t.y,{adjacentOk:true,faction:'colony'});
  if(!path.length){
    if(Math.hypot(p.x-t.x-.5,p.y-t.y-.5)<=1.55)return path;
    // A* uses integer adjacency. An interrupted walker near the outer edge
    // of an adjacent cell still needs a short physical step to work range.
    const x=Math.floor(p.x),y=Math.floor(p.y);
    if(Math.abs(x-t.x)<=1&&Math.abs(y-t.y)<=1&&isTileWalkable(s.tiles[y][x]))
      return [{x:x+.5,y:y+.5}];
    return;
  }
  if(safe(path))return path;
  let best:Point[]|undefined;
  for(const [dx,dy] of sides){
    const x=t.x+dx,y=t.y+dy;
    if(!accessible(s,p,s.tiles[y]?.[x]))continue;
    const alternate=findPath(s,p.x,p.y,x,y,{faction:'colony'});
    if(alternate.length&&(!best||alternate.length<best.length)&&safe(alternate))best=alternate;
  }
  return best;
}
