import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../constants';
import { applyToolAtTile, getAmbientTemperature, prefabCost } from '../engine';
import { availableForAssignment, isAtCamp } from '../character/journey';
import type { GameState, StructureType, Tile } from '../types';
import type { Point } from './planTypes';
import { accessibleDorm, cabinSurvey, withinArea } from './projectSites';
import { emitLiving, handsFreeActive } from './living';

// The receipt survives a reload or a changed layout. A player's cancellation
// cannot be mistaken for permission to buy another house.
export interface Neighborhood extends Point {
  walk: Point[];
  paid: number;
  decision: string;
  completed?: number;
}
type Cell = Point & {structure:StructureType};
const annex = ROOM_PREFABS.find(p=>p.id==='lantern_annex')!;
const tag = 'lantern-annex';
type Review = {next:number; demand:number; note:string; trees?:Point[]};
const survey = new WeakMap<GameState,Review>();

function permitted(s:GameState) {
  const policy=s.autonomy?.policy;
  return !!policy && !s.autonomy?.withdrawn?.dorm && !s.gameOver && !s.victory &&
    (policy.overrides.dorm ?? (handsFreeActive(s) && s.autopilot?.enabled ? 'delegate':policy.mode))==='delegate';
}
function unsafe(s:GameState) {
  const temp=getAmbientTemperature(s);
  return !!s.defense || !!s.pendingEvent || !!s.pendingRaidNegotiation || !!getColonyIndex(s).fireTiles.length ||
    temp<=4 || temp>=40 || s.pawns.some(p=>!p.dead && isAtCamp(p) && (p.faction==='colony'
      ? p.downed || p.hp<35 || p.bleeding>.05 || p.food<22
      : (p.faction==='animal'||p.faction==='raider') && !p.downed && !p.fleeing));
}
export function neighborhoodOnHold(s:GameState) {
  return !permitted(s) || unsafe(s);
}
export function pauseNeighborhood(s:GameState) {
  survey.delete(s);
  if (!s.neighborhood || permitted(s)) return;
  for(const p of s.pawns) {
    const {type,targetX:x,targetY:y}=p.job;
    if(type==='build'&& x!=null && y!=null && s.tiles[y]?.[x]?.blueprint?.projectId===tag) {
      p.job={type:'idle',label:'Idle'};
      p.path=[];
      p.idleWaitUntil=0;
    }
  }
}

const paved=(t:Tile)=>t.terrain==='wood_floor'||t.terrain==='stone_floor';
function free(t:Tile|undefined, trees=false):boolean {
  return !!t && !t.structure && !t.blueprint && !t.zonePolicy && !t.cropPlan && !t.fire &&
    (t.natural==='none'||trees&&t.natural==='tree') && t.zone==='none' && t.designation==='none' &&
    t.terrain!=='water';
}
const offsets=[[1,0],[-1,0],[0,1],[0,-1]];
// A short, continuous boardwalk, starting immediately outside each door.
// Reserve good soil, stockpiles, explicit clearings and the room itself.
function connect(s:GameState, from:Tile, plot:Point, radius:number) {
  const start=s.tiles[from.y+1]?.[from.x];
  const end=s.tiles[plot.y+4]?.[plot.x+1];
  const pass=(t:Tile|undefined)=>!!t && (free(t)||t===start&&t.structure?.type==='campfire');
  if(!start||!pass(start)||!free(end)||!withinArea(s,start,radius))return;
  const queue=[[start]], seen=new Set([start]);
  for(const path of queue) {
    const t=path[path.length-1];
    if(t===end)return path.filter(t=>free(t)).map(({x,y})=>({x,y}));
    if(path.length>=16)continue;
    for(const [dx,dy] of offsets) {
      const x=t.x+dx,y=t.y+dy;
      if(x>=plot.x&&x<plot.x+4&&y>=plot.y&&y<plot.y+4)continue;
      const next=s.tiles[y]?.[x];
      if(pass(next)&&!seen.has(next)&&withinArea(s,next,radius)) {
        seen.add(next);
        queue.push([...path,next]);
      }
    }
  }
}

function cells(site:Point,walk:Point[]):Cell[] {
  return [...annex.cells.map(({dx,dy,structure})=>({x:site.x+dx,y:site.y+dy,structure})),
    ...walk.map(({x,y})=>({x,y,structure:'wood_floor' as const}))];
}
function findPlot(s:GameState,door:Tile,radius:number) {
  // Prefer a common frontage and at least a one-tile alley. When the farm
  // occupies that side, compare offsets behind the dorm or across the lane.
  const plots:{x:number;y:number;score:number}[]=[];
  for(let dy=-10;dy<=10;dy++)for(let dx=-10;dx<=10;dx++) {
    const x=door.x-1+dx,y=door.y-3+dy;
    if(x<1||y<1||x+4>=s.width||y+4>=s.height)continue;
    const score=Math.abs(dx)+Math.abs(dy)+(dy===0?0:dx===0?2:5);
    plots.push({x,y,score});
  }
  plots.sort((a,b)=>a.score-b.score);
  const fits=cabinSurvey(s,radius);
  let future;
  for(const plot of plots) {
    const {x,y}=plot;
    const inside=(pt:Point)=>pt.x>=x&&pt.x<x+4&&pt.y>=y&&pt.y<y+4;
    if(!annex.cells.every(c=>{
      const t=s.tiles[y+c.dy][x+c.dx];
      return free(t,true)&&t.terrain!=='rich_soil'&&!paved(t)&&offsets.every(([dx,dy])=>{
        const other=s.tiles[t.y+dy][t.x+dx];
        return !other.structure || !['wood_wall','stone_wall','door'].includes(other.structure.type);
      });
    })||s.pawns.some(p=>isAtCamp(p)&&inside(p)))continue;
    if(!fits(plot))continue;
    const walk=connect(s,door,plot,radius);
    if(!walk||walk.some(t=>s.groundItems.some(a=>Math.floor(a.x)===t.x&&Math.floor(a.y)===t.y)))continue;
    const trees=annex.cells.map(c=>s.tiles[y+c.dy][x+c.dx]).filter(t=>t.natural==='tree');
    if(!trees.length)return {x,y,walk,trees};
    if(trees.length<=2 && (!future || trees.length<future.trees.length))future={x,y,walk,trees};
  }
  return future;
}
function progress(s:GameState,n:Neighborhood) {
  if(!Array.isArray(n.walk)||n.walk.length>16||!Number.isInteger(n.x)||!Number.isInteger(n.y)||
     n.walk.some(p=>!p||!Number.isInteger(p.x)||!Number.isInteger(p.y)))return;
  const orders=cells(n,n.walk);
  let done=0,pending=0;
  for(const {x,y,structure} of orders) {
    const t=s.tiles[y]?.[x];
    if(!t)continue;
    if(structure==='wood_floor'?paved(t):t.structure?.type===structure)done++;
    else if(t.blueprint?.projectId===tag&&t.blueprint.structure===structure)pending++;
  }
  return {done,pending,total:orders.length,ready:done===orders.length&&accessibleDorm(s,n,'cabin')&&
    isTileEnclosed(s,n.x+1,n.y+1)};
}
export function neighborhoodStatus(s:GameState):string {
  const n=s.neighborhood;
  if(!n) return !permitted(s)?'Lantern Annex · Delegate housing or place a room yourself.':
    survey.get(s)?.note ?? 'Lantern Annex · Shelter and food come first.';
  const q=progress(s,n);
  if(!q||q.done+q.pending<q.total)return 'Lantern Annex · Layout changed. No automatic replacement.';
  if(q.ready)return 'Lantern Annex · Sheltered bed, torch and '+n.walk.length+'-tile path.';
  return 'Lantern Annex · '+q.done+'/'+q.total+' built · '+(neighborhoodOnHold(s)?'On hold':q.pending?'Building':'Check the doorway');
}
export function neighborhoodDemand(s:GameState) {
  const q=survey.get(s);
  return q && !s.neighborhood && q.next>=s.gameTime && permitted(s) && !unsafe(s) ? q.demand : 0;
}
// Reorder only the already eligible trees on an ordinary restock. No extra
// designations, no expansion of the work area or override of cancelled trees.
export function preferPlotTimber(s:GameState,trees:Point[]) {
  const plot=survey.get(s)?.trees;
  if(!plot?.length || !neighborhoodDemand(s))return trees;
  const rank=(t:Point)=>Number(plot.some(p=>p.x===t.x&&p.y===t.y));
  return trees.sort((a,b)=>rank(b)-rank(a));
}
export function stepNeighborhood(s:GameState) {
  if(!s.autonomy || s.neighborhood?.completed!=null || (survey.get(s)?.next??0)>s.gameTime)return;
  if(!permitted(s))return;
  const review:Review={next:s.gameTime+(s.neighborhood?1:4),demand:0,note:'Lantern Annex · Shelter and food come first.'};
  survey.set(s,review);
  const n=s.neighborhood;
  if(n) {
    if(progress(s,n)?.ready) {
      n.completed=s.gameTime;
      const bed=s.tiles[n.y+1][n.x+1].structure;
      const actor=bed?.history?.builtById;
      if(actor)emitLiving(s,{kind:'effect',actor,plan:tag,decision:n.decision,action:'build',
        text:'The Lantern Annex is ready. A plank walk connects both homes.',
        before:'Paid blueprints',after:'One sheltered bed and a lit entrance',x:n.x+1,y:n.y+1});
    }
    return;
  }
  if(s.day<2 || unsafe(s))return;
  const {projects,policy}=s.autonomy, i=getColonyIndex(s);
  const residents=s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
  if(residents.length<3 || i.shelteredBeds!==residents.length ||
     i.blueprints.length || !i.structureCounts.table || s.resources.meal<residents.length*2 ||
     projects.some(p=>p.goal==='dorm'&&!['operational','used'].includes(p.status) ||
       p.goal!=='wood'&&(p.status==='gathering'||p.status==='building'||p.status==='proposed'||p.pledge?.repair)))return;
  const worker=residents.find(p=>availableForAssignment(s,p)&&!p.drafted&&p.roles.builder&&p.priorities?.builder!==0);
  const door=i.structureTiles.door?.find(t=>s.tiles[t.y-2]?.[t.x]?.structure?.type==='bed' &&
    isTileEnclosed(s,t.x,t.y-2));
  if(!door||!worker)return;
  if(i.structureTiles.door?.some(t=>s.tiles[t.y-2]?.[t.x]?.structure?.type==='bed'&&
    s.tiles[t.y-2]?.[t.x+1]?.structure?.type==='torch'&&s.tiles[t.y-1]?.[t.x]?.terrain==='wood_floor'&&
    s.tiles[t.y-1]?.[t.x+1]?.terrain==='wood_floor')){
    review.note='Lantern Annex · A furnished room is already in use.';
    return;
  }
  const site=findPlot(s,door,policy.radius);
  if(!site){review.note='Lantern Annex · Leave a clear 4×4 plot and a path from the dorm.';return}
  const orders=cells(site,site.walk.filter(t=>!paved(s.tiles[t.y][t.x])));
  const cost=(prefabCost(annex).wood??0)+(orders.length-annex.cells.length)*(STRUCTURES.wood_floor.cost.wood??0);
  const reserve=Math.max(policy.reserve,30);
  review.demand=cost+reserve;
  review.trees=site.trees;
  review.note='Lantern Annex · '+Math.floor(s.resources.wood)+'/'+review.demand+' wood including reserve.';
  if(site.trees.length) {
    review.note='Lantern Annex · Waiting for '+(site.trees.length===1?'one tree':site.trees.length+' trees')+' to be cleared.';
    return;
  }
  if(s.resources.wood<review.demand || projects.some(p=>p.status==='gathering'))return;
  // All inputs are validated above in this tick. Roll back only our own
  // unstarted orders if a new construction rule rejects any individual tile.
  const placed:Cell[]=[];
  for(const order of orders) {
    const {x,y,structure}=order;
    if(!applyToolAtTile(s,x,y,{category:'build',structure},true)) {
      for(const pt of placed)applyToolAtTile(s,pt.x,pt.y,{category:'orders',action:'cancel'},true);
      return;
    }
    s.tiles[y][x].blueprint!.projectId=tag;
    placed.push(order);
  }
  const decision=emitLiving(s,{kind:'decision',actor:worker.id,plan:tag,action:'build',
    text:'We set aside '+cost+' wood for a spare bedroom and a plank walk.',
    choice:'Lantern Annex',alternative:'Keep sharing the dorm',why:'Every sheltered bed is taken.',
    next:'Build the room and connect both doors.',x:site.x+1,y:site.y+1});
  s.neighborhood={x:site.x,y:site.y,walk:site.walk,paid:cost,decision};
}
