import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../constants';
import { applyToolAtTile, getAmbientTemperature, prefabCost } from '../engine';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { canColonyReach } from '../pathfinding';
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
  if (!s.neighborhood && !s.lanternLane) return;
  for(const p of s.pawns) {
    const {type,targetX:x,targetY:y}=p.job;
    if(type!=='build'||x==null||y==null)continue;
    const id=s.tiles[y]?.[x]?.blueprint?.projectId;
    if(id===tag&&!permitted(s)||id===laneTag&&laneOnHold(s)) {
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
  if(s.lanternLane)return laneStatus(s,s.lanternLane);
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
  if(s.autonomy && (s.lanternLane || s.day>=3&&s.pawns.length>=5))stepLane(s);
  if(s.lanternLane)return;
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

// Two finite improvements for established settlements, including those founded
// before Lantern Annex. No extra logging quota, clearing or replacement orders.
const laneTag='lantern-lane';
type PaidAddition={orders:Cell[];decision:string;paid:number;completed?:number};
export type LanternLane=PaidAddition&{hall?:PaidAddition};
const laneChecks=new WeakMap<GameState,number>();
const asCell=(t:Point,structure:StructureType):Cell=>({x:t.x,y:t.y,structure});
const laneGrant=(s:GameState)=>handsFreeActive(s)&&!!s.autopilot?.enabled&&permitted(s);
export function laneOnHold(s:GameState){
  return !laneGrant(s)||unsafe(s);
}
function laneProgress(s:GameState,q:PaidAddition){
  if(!Array.isArray(q.orders)||!q.orders.length||q.orders.length>32)return;
  let done=0;
  for(const cell of q.orders){
    if(!cell||!Number.isInteger(cell.x)||!Number.isInteger(cell.y))return;
    const t=s.tiles[cell.y]?.[cell.x];
    if(!t)return;
    if(cell.structure==='wood_floor'?paved(t):t.structure?.type===cell.structure)done++;
    else if(t.blueprint?.projectId!==laneTag||t.blueprint.structure!==cell.structure)return;
  }
  return {done,total:q.orders.length};
}
function laneStatus(s:GameState,lane:LanternLane){
  const q=lane.hall??lane,p=laneProgress(s,q);
  const name=lane.hall?'Games hall':'Lantern Lane';
  if(!p)return name+' · Layout changed. No automatic replacement.';
  if(p.done===p.total)return lane.hall?'Lantern Lane · Games hall open beside the lit path.':
    'Lantern Lane · Homes connected by a lighted walk.';
  return name+' · '+p.done+'/'+p.total+' built · '+(laneOnHold(s)?'On hold':'Building');
}
function laneRoute(s:GameState,doors:Tile[],radius:number){
  const clear=(t?:Tile):t is Tile=>!!t&&free(t)&&t.terrain!=='rich_soil'&&!isTileEnclosed(s,t.x,t.y)&&
    withinArea(s,t,radius)&&!s.groundItems.some(g=>Math.floor(g.x)===t.x&&Math.floor(g.y)===t.y);
  // Leave an existing shade tree intact at a threshold. The original tile
  // stays walkable, so the boardwalk can meet it from the side.
  const starts=doors.map(d=>s.tiles[d.y+1]?.[d.x]).filter(t=>t&&(
    t.natural==='tree'&&free(t,true)&&withinArea(s,t,radius)&&!isTileEnclosed(s,t.x,t.y)&&t.terrain!=='rich_soil'||clear(t)));
  if(starts.length<2)return;
  const walkways:Tile[][]=[];
  for(let i=0;i<starts.length-1;i++){
    const start=starts[i],queue=[[start]],seen=new Set([start]);
    for(const path of queue){
      const last=path[path.length-1];
      if(starts.slice(i+1).includes(last))walkways.push(path);
      if(path.length>=20)continue;
      const previous=path[path.length-2];
      // Continue straight when equally short routes exist.
      const steps=previous?[[last.x-previous.x,last.y-previous.y],...offsets]:offsets;
      const neighbors=steps.map(([dx,dy])=>s.tiles[last.y+dy]?.[last.x+dx]).filter(Boolean);
      for(const next of neighbors.sort((a,b)=>Number(paved(b))-Number(paved(a)))){
        if(next&&!seen.has(next)&&(clear(next)||starts.includes(next))){queue.push([...path,next]);seen.add(next)}
      }
    }
  }
  // Extend a route before adding lighting to an already paved pair.
  const cost=(w:Tile[])=>w.length+(w.every(paved)?20:0);
  for(const path of walkways.sort((a,b)=>cost(a)-cost(b))){
    const lamps:Tile[]=[];
    const count=path.length>=7?2:1;
    for(const fraction of count===1?[.5]:[.2,.8]){
      const prefer=fraction*(path.length-1);
      const nearby=path.map((t,i)=>({t,d:Math.abs(i-prefer)})).sort((a,b)=>a.d-b.d);
      const spot=nearby.flatMap(({t})=>offsets.map(([x,y])=>s.tiles[t.y+y]?.[t.x+x])).find(t=>
        clear(t)&&!paved(t)&&!path.includes(t)&&!starts.includes(t)&&
        lamps.every(l=>Math.hypot(l.x-t.x,l.y-t.y)>=4)&&
        !offsets.some(([x,y])=>s.tiles[t.y+y]?.[t.x+x]?.structure?.type==='door'));
      if(spot)lamps.push(spot);
    }
    if(lamps.length)return [...path.filter(t=>!paved(t)&&clear(t)).map(t=>asCell(t,'wood_floor')),
      ...lamps.map(t=>asCell(t,'torch'))];
  }
}
function stepLane(s:GameState){
  const lane=s.lanternLane;
  if(!laneGrant(s)||lane?.hall?.completed!=null||(laneChecks.get(s)??0)>s.gameTime)return;
  const pending=lane?.hall??lane;
  laneChecks.set(s,s.gameTime+(pending&&pending.completed==null?1:6));
  if(pending){
    const q=laneProgress(s,pending);
    if(!q||q.done<q.total)return;
    if(pending.completed==null){
      const anchor=pending.orders.find(c=>c.structure===(lane?.hall?'horseshoe_pin':'torch'))!;
      if(!anchor||lane?.hall&&!isTileEnclosed(s,anchor.x,anchor.y))return;
      pending.completed=s.gameTime;
      const actor=s.tiles[anchor.y][anchor.x].structure?.history?.builtById;
      if(actor)emitLiving(s,{kind:'effect',actor,plan:laneTag,decision:pending.decision,action:'build',
        text:lane?.hall?'The games hall is open for evening matches.':'Torches now light the walk between homes.',
        x:anchor.x,y:anchor.y,before:'Paid orders',after:lane?.hall?'Games hall':'Lit boardwalk'});
      return;
    }
    if(s.gameTime-pending.completed<20||!Number.isFinite(pending.completed))return;
  }
  if(s.neighborhood&&(!s.neighborhood.completed||!progress(s,s.neighborhood)?.ready))return;
  const a=s.autonomy!,idx=getColonyIndex(s),residents=s.pawns.filter(p=>p.faction==='colony'&&!p.dead);
  if(residents.length<5||idx.shelteredBeds<residents.length||!idx.structureCounts.table||
    s.resources.meal<residents.length*2||idx.blueprints.length||unsafe(s)||s.weaponOrders?.items?.length||
    s.productionQueue?.orders?.length||s.pawns.some(p=>p.sewingRequest)||
    idx.damagedStructures.some(t=>t.structure&&t.structure.hp<t.structure.maxHp*.5)||
    a.projects.some(p=>p.status==='building'||p.status==='gathering'||p.status==='proposed'||p.pledge?.repair||
      p.status==='blocked'&&['dorm','campfire','farm'].includes(p.goal)))return;
  const radius=a.policy.radius,surplus=s.resources.wood-Math.max(60,a.policy.reserve,a.policy.woodTarget);
  if(surplus<(lane?90:8))return;
  const doors=(idx.structureTiles.door??[]).filter(d=>s.tiles[d.y-2]?.[d.x]?.structure?.type==='bed'&&
    isTileEnclosed(s,d.x,d.y-2)&&withinArea(s,d,radius)).slice(0,8);
  if(doors.length<2)return;
  let orders:Cell[]|undefined;
  if(!lane)orders=laneRoute(s,doors,radius);
  else if(!idx.structureCounts.horseshoe_pin){
    for(const d of doors){
      const site=findPlot(s,d,radius);
      if(!site||site.trees.length)continue;
      const layout=cells(site,site.walk.filter(t=>!paved(s.tiles[t.y][t.x])));
      if(layout.some(t=>s.tiles[t.y][t.x].terrain==='rich_soil'||!withinArea(s,t,radius)))continue;
      // Reuse the vetted cabin footprint with accessible recreation instead
      // of another bed. The pin and torch are both walkable.
      orders=layout.map(c=>c.structure==='bed'?asCell(c,'horseshoe_pin'):c);
      break;
    }
  }
  if(!orders?.length||orders.length>32)return;
  const cost=orders.reduce((sum,c)=>sum+(STRUCTURES[c.structure].cost.wood??0),0);
  if(!(surplus>=cost))return;
  const worker=residents.find(p=>availableForAssignment(s,p)&&!p.drafted&&p.roles.builder&&p.priorities?.builder!==0&&
    p.mentalBreakUntil<=s.gameTime&&canColonyReach(s,p.x,p.y,orders![0].x,orders![0].y));
  if(!worker)return;
  const placed:Cell[]=[];
  for(const c of orders){
    if(!applyToolAtTile(s,c.x,c.y,{category:'build',structure:c.structure},true)){
      for(const t of placed)applyToolAtTile(s,t.x,t.y,{category:'orders',action:'cancel'},true);
      return;
    }
    s.tiles[c.y][c.x].blueprint!.projectId=laneTag;placed.push(c);
  }
  const decision=emitLiving(s,{kind:'decision',actor:worker.id,plan:laneTag,action:'build',
    x:orders[0].x,y:orders[0].y,text:'Set aside '+cost+' wood for '+(lane?'a shared games hall.':'a lit walk between homes.'),
    choice:lane?'Games hall':'Lantern Lane',why:'Everyone has shelter and meals are stocked.'});
  const receipt={orders,decision,paid:cost};
  if(lane)lane.hall=receipt;else s.lanternLane=receipt;
}
