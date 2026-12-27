import { campAnchor, getColonyIndex, markGridDirty } from '../colonyIndex';
import { availableForAssignment } from '../character/journey';
import { STRUCTURES } from '../constants';
import { applyToolAtTile } from '../engine';
import { canColonyReach, findPath, isTileWalkable } from '../pathfinding';
import type { GameState, Pawn, Tile } from '../types';
import { emitLiving, handsFreeActive } from './living';
import type { Point } from './planTypes';
import type { Readiness } from './readiness';
import { recovering, urgentPatient } from './rescue';

// A rock reservation belongs to one outstanding, unpaid request for cover.
// It is separate from steel, including manual orders and the ore budget.
export type Quarry = Point & {
  project:string; worker:string; wood?:string; food?:string;
  plan:string; decision:string; checked:number; progress:number;
};
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y);
const same=(a:Point,b:Point)=>a.x===b.x && a.y===b.y;
const mining=(p:Pawn,t:Point)=>p.job.type==='mine' && p.job.targetX===t.x && p.job.targetY===t.y;
const enabled=(p:Pawn,role:'miner'|'cook'|'grower')=>p.roles[role] && p.priorities?.[role]!==0;
const camp=(s:GameState)=>{
  const i=getColonyIndex(s);
  return campAnchor(s,i.structureTiles.campfire,i.stockpileTiles);
};
const inside=(s:GameState,t:Point)=>distance(t,camp(s))<=(s.autonomy?.policy.radius??0);
const crew=(s:GameState,p:Pawn)=>availableForAssignment(s,p) && !p.drafted && !p.carrying &&
  p.mentalBreakUntil<=s.gameTime && p.hp>=35 && p.bleeding<=.05 && p.food>22 && p.rest>22 &&
  !['rescue','tend','sleep','eat','firefight','attack','move','bury'].includes(p.job.type);

function demand(s:GameState) {
  if (!handsFreeActive(s) || (s.autonomy?.policy.overrides.sandbag??'delegate')!=='delegate') return;
  const plan=s.autonomy?.projects.find(p=>p.goal==='sandbag' && !p.paid && p.status==='blocked' &&
    p.site && !p.deferred && (p.cost.stone??0)>s.resources.stone);
  if (!plan || !plan.site || !inside(s,plan.site)) return;
  const idx=getColonyIndex(s);
  if ((idx.structureCounts.sandbag??0)+(idx.structureCounts.turret??0)+
    idx.blueprints.filter(t=>t.blueprint?.structure==='sandbag').length>=2) return;
  return plan;
}

function safe(s:GameState) {
  return !s.pendingRaidNegotiation && !s.defense && !getColonyIndex(s).fireTiles.length &&
    !s.pawns.some(c=> (urgentPatient(c)&&!recovering(s,c)) ||
      ((c.faction==='animal'||c.faction==='raider') && !c.dead&&!c.downed&&!c.fleeing));
}
function vein(s:GameState,t:Tile) {
  return t?.natural==='rock' && !t.structure && !t.blueprint && !t.fire &&
    t.zone==='none' && !t.zonePolicy && t.terrain!=='water' && t.terrain!=='stone_floor' &&
    t.terrain!=='wood_floor' && inside(s,t) &&
    !s.firstLight?.shortcutTiles?.some(a=>same(t,a)) &&
    !s.autonomy?.projects.some(p=>p.site && same(p.site,t) && p.status!=='cancelled');
}
function safeStep(s:GameState,pt:Point) {
  const t=s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)];
  return !!t && inside(s,t) && !t.fire && t.terrain!=='water' && isTileWalkable(t) &&
    (!t.blueprint || STRUCTURES[t.blueprint.structure].walkable);
}
export function quarryRoute(s:GameState,p:Pawn,t:Tile) {
  if(!safeStep(s,p)||!canColonyReach(s,p.x,p.y,t.x,t.y,true))return;
  const path=findPath(s,p.x,p.y,t.x,t.y,{adjacentOk:true,maxIterations:520});
  const end=path.at(-1)??p;
  if(Math.hypot(end.x-t.x-.5,end.y-t.y-.5)>1.55 || !path.every(a=>safeStep(s,a)))return;
  return path;
}

export function releaseQuarry(s:GameState,b=s.living?.readiness) {
  const q=b?.quarry;
  if(!q || !b)return;
  const t=s.tiles[q.y]?.[q.x];
  if(t?.designation==='mine'){
    t.designation='none';
    markGridDirty(s);
  }
  for(const p of s.pawns)if(!p.drafted && mining(p,q) && p.job.shiftPlan===q.plan){
    p.path=[];
    p.job={type:'idle',label:'Mining order ended'};
    p.idleWaitUntil=0;
  }
  delete b.quarry;
  delete b.stoneBlock;
  b.stoneCheck=0;
}
export function cancelQuarry(s:GameState,t:Tile){
  const b=s.living?.readiness;
  if(!b?.quarry || !same(b.quarry,t))return;
  b.stopStone=b.quarry.project;
  releaseQuarry(s,b);
  b.stoneBlock='Stone mining stopped. Mark a rock or trade for stone.';
}
export function stoneDelivered(s:GameState,p:Pawn,t:Tile,amount:number) {
  const b=s.living?.readiness,q=b?.quarry;
  if(!q||!b||!same(q,t)||q.worker!==p.id)return;
  emitLiving(s,{kind:'effect',plan:q.plan,actor:p.id,decision:q.decision,action:'quarry',target:'stone',
    x:t.x,y:t.y,before:String(s.resources.stone-amount),after:String(s.resources.stone),
    text:p.name+' mined '+amount+' stone for the sandbags.'});
  delete b.quarry;
  delete b.stoneBlock;
  const goal=s.autonomy?.projects.find(plan=>plan.id===q.project);
  if(goal)goal.retryAt=0;
}

// Compare the best remaining pair after committing each prospective miner.
// Bound large rosters. This never interrupts care, sleep or a manual order.
function team(s:GameState,people:Pawn[],miner:Pawn) {
  const short=s.resources.raw_food<2 && s.resources.meal<people.length;
  const low=s.resources.wood<=(s.autonomy?.policy.reserve??0);
  const growers=people.filter(p=>p!==miner && enabled(p,'grower'));
  let best:{score:number;wood?:string;food?:string}={score:0};
  for(const food of short?[undefined,...growers]:[undefined])
    for(const wood of low?[undefined,...growers]:[undefined]){
      if(food && food===wood)continue;
      const score=(food?55+food.skills.growing+(food.job.type==='harvest'?20:0):0)+
        (wood?32+wood.skills.growing+(wood.job.type==='chop'?20:0):0);
      if(score>best.score)best={score,wood:wood?.id,food:food?.id};
    }
  return best;
}
const quarryWork=(p:Pawn,t:Tile)=>t.naturalHp + Math.hypot(p.x-t.x-.5,p.y-t.y-.5);
export function reviewQuarry(s:GameState,b:Readiness,force=false) {
  const q=b.quarry;
  if(!q && !force && (b.stoneCheck??0)>s.gameTime)return;
  b.stoneCheck=s.gameTime+.67;
  const plan=demand(s);
  if(!plan || !safe(s) || plan.id===b.stopStone){
    if(q)releaseQuarry(s,b);
    return;
  }
  if(q){
    const p=s.pawns.find(c=>c.id===q.worker),t=s.tiles[q.y]?.[q.x];
    if(plan.id!==q.project||!p||!crew(s,p)||!enabled(p,'miner')||!vein(s,t)||t.designation!=='mine'||
       !safeStep(s,p)||(mining(p,t)&&p.path.length&&!safeStep(s,p.path[0]))){
      releaseQuarry(s,b);
      return;
    }
    const current=quarryWork(p,t);
    if(mining(p,t)&&current<q.progress-.05){q.progress=current;q.checked=s.gameTime;}
    if(s.gameTime-q.checked<7)return;
    b.previousMiner=p.id;
    releaseQuarry(s,b);
  }
  const ranked=s.pawns.filter(p=>crew(s,p)).sort((a,b)=>Number(a.job.type!=='idle')-Number(b.job.type!=='idle')||
    distance(a,camp(s))-distance(b,camp(s)));
  const people=ranked.slice(0,8);
  const miners=ranked.filter(p=>enabled(p,'miner')).slice(0,8);
  if(!miners.length){ b.stoneBlock='Waiting for a miner. Check Mine priority.'; return; }
  if(getColonyIndex(s).designations.mine.some(t=>t.natural==='rock'&&miners.some(p=>quarryRoute(s,p,t)))){
    b.stoneBlock='Waiting for the marked stone.';return;
  }
  const center=camp(s),r=Math.floor(s.autonomy!.policy.radius);
  const rocks:Tile[]=[];
  for(let y=Math.max(0,center.y-r);y<=Math.min(s.height-1,center.y+r);y++)
    for(let x=Math.max(0,center.x-r);x<=Math.min(s.width-1,center.x+r);x++){
      const t=s.tiles[y][x];
      if(t.designation==='none' && vein(s,t) && canColonyReach(s,center.x,center.y,x,y,true))rocks.push(t);
    }
  rocks.sort((a,b)=>distance(a,center)-distance(b,center));
  let best:{score:number;worker:Pawn;t:Tile;wood?:string;food?:string}|undefined;
  const nearby=rocks.slice(0,24);
  for(const worker of miners){
    const pair=team(s,people,worker);
    for(const t of nearby){
      const path=quarryRoute(s,worker,t);
      if(!path)continue;
      const score=pair.score+worker.skills.mining*2-(worker.priorities?.miner??2)*3-path.length-
        (worker.job.type!=='idle'?18:0)-(worker.id===b.previousMiner?60:0);
      if(!best||score>best.score)best={...pair,score,worker,t};
      break;
    }
  }
  if(!best){
    b.stoneBlock='No safe stone within '+r+' tiles. Trade for stone or widen the work area.';
    b.stoneCheck=s.gameTime+4;
    return;
  }
  const {worker,t,food,wood}=best;
  if(!applyToolAtTile(s,t.x,t.y,{category:'orders',action:'mine'},true))return;
  const id='stone-'+s.living!.sessions+'-'+s.living!.serial;
  const why='We need '+Math.ceil((plan.cost.stone??0)-s.resources.stone)+' more stone for cover.';
  const decision=emitLiving(s,{kind:'decision',actor:worker.id,plan:id,x:t.x,y:t.y,choice:'stone',
    text:'I’ll mine a nearby rock for the sandbags.',why,alternative:'Wait for a trade.',next:'Build cover when the stone arrives.'});
  b.quarry={x:t.x,y:t.y,worker:worker.id,wood,food,project:plan.id,plan:id,decision,
    checked:s.gameTime,progress:quarryWork(worker,t)};
  b.stoneBlock=worker.name+' will gather stone for cover.';
}
