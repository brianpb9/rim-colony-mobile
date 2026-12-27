import {availableForAssignment,hasArrived,isAtCamp} from '../character/journey';
import {campAnchor,getColonyIndex,markGridDirty} from '../colonyIndex';
import {STRUCTURES,WEAPONS} from '../constants';
import {applyToolAtTile,getAmbientTemperature} from '../engine';
import {awaitingSupper} from '../story/campLife';
import type {GameState,Pawn,Tile} from '../types';
import {emitLiving,handsFreeActive} from './living';
import {milestoneDemand} from './milestones';
import {withinArea} from './projectSites';
import {quarryRoute,reviewQuarry} from './quarry';
import {outfitLimits} from './readiness';
import {recovering,urgentPatient} from './rescue';
import {isScheduleSleepHour} from './utility';
import {weaponQueue} from './weaponOrders';
import {jobInfo,workshop} from './workshop';

type Material='steel'|'wood'|'stone';
type Trip={x:number;y:number;kind:Material;worker:string;plan:string;decision:string;before:number;session:number};
export type SupplyJobs={trip?:Trip;veto?:Partial<Record<Material,boolean>>;notice?:string};
const checkAt=new WeakMap<GameState,number>();
const mode=(s:GameState)=>s.autopilot?.enabled && handsFreeActive(s) && s.autonomy && s.living;
const action=(k:Material)=>k==='wood'?'chop':'mine';
const node=(k:Material)=>k==='steel'?'steel_ore':k==='stone'?'rock':'tree';
const same=(a:{x:number;y:number},b:{x:number;y:number})=>a.x===b.x && a.y===b.y;
const stores=(s:GameState)=>{
  const work={wood:0,steel:0,stone:0},a=s.autonomy;
  const add=(c?:Partial<typeof work>)=>{
    for(const k of ['wood','steel','stone'] as const)if(c?.[k] && Number.isFinite(c[k]) && c[k]!>0)work[k]+=c[k]!;
  };
  // The build tool charges blueprints on placement. Do not bill a second
  // time for unfinished walls. Orders at staffed benches are paid on finish.
  for(const o of weaponQueue(s))add(WEAPONS[o.weapon].craftCost);
  for(const o of workshop(s).orders)add(jobInfo(o.product).cost);
  for(const p of a?.projects??[])if(p.goal!=='wood' && !p.paid && p.site && !p.deferred &&
    ['proposed','gathering','blocked'].includes(p.status) && !a?.withdrawn?.[p.goal] &&
    (a?.policy.overrides[p.goal]??'delegate')==='delegate')add(p.cost);
  const policy=a?.policy;
  const milestone=milestoneDemand(s);
  if(milestone)add(STRUCTURES[milestone].cost);
  const keep=milestone?Math.max(30,policy?.woodTarget??0,policy?.reserve??0):(policy?.reserve??0);
  return {work,milestone,wood:Math.max(work.wood+keep,policy?.woodTarget??0),
    steel:work.steel+outfitLimits.keep,stone:work.stone};
};
const gap=(s:GameState,k:Material|'stone',target:number)=>Math.max(0,Math.ceil(target-s.resources[k]));
export function supplyReport(s:GameState):string[]{
  const d=stores(s),b=s.supplyJobs,i=getColonyIndex(s),lines:string[]=[];
  for(const k of ['wood','steel','stone'] as const){
    if(k==='stone'&&!d.stone)continue;
    const short=gap(s,k,d[k]);
    const sources=k==='wood'?i.designations.chop:i.designations.mine.filter(t=>t.natural===(k==='steel'?'steel_ore':'rock'));
    lines.push(k[0].toUpperCase()+k.slice(1)+' · '+Math.floor(s.resources[k])+' / '+d[k]+' target · '+d.work[k]+
      ' for orders'+(short?' · short '+short:'')+(sources.length?' · '+sources.length+' marked':''));
  }
  if(i.blueprints.length)lines.push(i.blueprints.length+' blueprints already paid for.');
  if(s.civicIdea?.stage==='supported' && !s.civicIdea.paid)lines.push('Council · '+(STRUCTURES[s.civicIdea.goal].cost.steel??0)+
    ' steel awaiting approval. Not reserved.');
  if(b?.trip)lines.push((s.pawns.find(p=>p.id===b.trip!.worker)?.name??'Worker')+' gathering '+b.trip.kind+' at '+b.trip.x+', '+b.trip.y+'.');
  else if(b?.notice)lines.push(b.notice);
  if(b?.veto?.wood||b?.veto?.steel||b?.veto?.stone)lines.push('Auto-supply paused for '+(['wood','steel','stone'] as const).filter(k=>b.veto?.[k]).join(' and ')+'. Mark a source to resume.');
  return lines;
}
function release(s:GameState){
  const b=s.supplyJobs,t=b?.trip;
  if(!b||!t)return;
  const tile=s.tiles[t.y]?.[t.x];
  if(tile?.designation===action(t.kind) && tile.natural===node(t.kind)){
    tile.designation='none';markGridDirty(s);
  }
  const p=s.pawns.find(q=>q.id===t.worker);
  if(p && !p.drafted && p.job.type===action(t.kind) && p.job.shiftPlan===t.plan){
    p.job={type:'idle',label:'Supply trip ended'};p.path=[];p.idleWaitUntil=0;
  }
  delete b.trip;
}
export function releaseSupplyJobs(s:GameState){
  release(s);checkAt.delete(s);
  if(s.supplyJobs)delete s.supplyJobs.notice;
}
export function cancelSupplyJob(s:GameState,t:Tile){
  const b=s.supplyJobs,o=b?.trip;
  if(!b||!o||!same(o,t))return;
  (b.veto??={})[o.kind]=true;
  if(o.kind==='steel'&&s.living?.readiness)s.living.readiness.stopMining=true;
  releaseSupplyJobs(s);
}
function safe(s:GameState){
  const temp=getAmbientTemperature(s);
  return (s.resources.meal>=1||s.resources.raw_food>=2)&&!s.pendingEvent&&!s.pendingRaidNegotiation&&!s.defense&&!s.shipLaunch.active&&!getColonyIndex(s).fireTiles.length&&
    temp>3&&temp<40&&!s.pawns.some(p=>isAtCamp(p)&&!p.dead&&
      (p.faction==='colony'?(urgentPatient(p)&&!recovering(s,p))||p.food<20:
        (p.faction==='raider'||p.faction==='animal')&&!p.downed&&!p.fleeing));
}
function able(s:GameState,p:Pawn,k:Material){
  const role=k==='wood'?'grower':'miner';
  return availableForAssignment(s,p)&&hasArrived(s,p)&&p.roles[role]&&p.priorities?.[role]!==0&&!p.drafted&&
    !p.aim?.guided&&!p.bleeding&&!p.carrying&&p.hp>=35&&p.rest>28&&p.food>30&&p.mentalBreakUntil<=s.gameTime&&
    !awaitingSupper(s,p)&&!recovering(s,p);
}
function clear(s:GameState,t:Tile,k:Material){
  return t?.natural===node(k)&&!t.fire&&!t.structure&&!t.blueprint&&!t.zonePolicy&&!t.cropPlan&&t.zone==='none'&&
    !['water','wood_floor','stone_floor'].includes(t.terrain)&&withinArea(s,t,s.autonomy!.policy.radius)&&
    !s.firstLight?.shortcutTiles?.some(q=>same(t,q));
}
function allowed(s:GameState,k:Material){
  const a=s.autonomy!,b=s.living!.readiness;
  if(s.supplyJobs?.veto?.[k])return false;
  if(k==='stone')return !!b && b.session===s.living!.sessions&&!b.stopStone&&!b.mine&&!b.quarry;
  if(k==='steel')return !!b && b.session===s.living!.sessions&&!b.stopMining&&!b.mine&&!b.quarry;
  return a.policy.woodTarget>0&&(a.policy.overrides.wood??'delegate')==='delegate'&&!a.withdrawn?.wood&&
    !a.projects.some(p=>p.status==='gathering'||p.goal==='wood'&&p.status!=='used');
}
export function stepSupplyJobs(s:GameState){
  if(!mode(s)){if(s.supplyJobs?.trip)releaseSupplyJobs(s);return;}
  const old=s.supplyJobs?.trip;
  if(!old&&(checkAt.get(s)??0)>s.gameTime)return;
  const b=s.supplyJobs??={},idx=getColonyIndex(s),log=s.living!;
  const r=log.readiness??={session:log.sessions,next:0,steel:0,wood:0};
  if(old){
    const t=s.tiles[old.y]?.[old.x],p=s.pawns.find(c=>c.id===old.worker),k=old.kind;
    if(t?.natural==='none'&&p&&!p.dead&&!p.downed&&s.resources[k]>old.before){
      b.notice=p.name+' delivered '+k+' for the colony.';
      emitLiving(s,{actor:p.id,plan:old.plan,decision:old.decision,kind:'effect',text:b.notice,
        x:old.x,y:old.y,before:String(old.before),after:String(s.resources[k]),action:action(k)});
      release(s);checkAt.set(s,s.gameTime+.5);
      return;
    }
    if(!t||!p||old.session!==log.sessions||!safe(s)||!allowed(s,k)||!clear(s,t,k)||!able(s,p,k)||
      t.designation!==action(k)||p.job.shiftPlan!==old.plan||p.job.type!==action(k)||
      (p.path[0]&&!withinArea(s,{x:Math.floor(p.path[0].x),y:Math.floor(p.path[0].y)},s.autonomy!.policy.radius))){
      release(s);return;
    }
    // Recover dropped transient path after save/reload mid-walk.
    if(!p.path.length && Math.hypot(t.x+.5-p.x,t.y+.5-p.y)>1.6){
      const route=quarryRoute(s,p,t);
      if(!route){release(s);return;}
      p.path=route;
    }
    if((checkAt.get(s)??0)>s.gameTime)return;
    checkAt.set(s,s.gameTime+.5);
    const current=stores(s);
    if(!gap(s,k,current[k]) || (k==='stone' && current.milestone!=='ship_reactor'))release(s);
    return;
  }
  checkAt.set(s,s.gameTime+1);
  if(!safe(s)){b.notice='Supply runs wait for safe conditions.';return;}
  const needs=stores(s);
  if(gap(s,'stone',needs.stone))reviewQuarry(s,r);
  if(r.quarry)return;
  const home=campAnchor(s,idx.structureTiles.campfire,idx.stockpileTiles);
  const dist=(t:Tile)=>Math.hypot(t.x-home.x,t.y-home.y);
  let issue='';
  for(const k of ['wood','steel','stone'] as const){
    if(k==='stone' && needs.milestone!=='ship_reactor')continue;
    const manual=idx.designations[action(k)].filter(t=>t.natural===node(k));
    if(manual.length){
      const owned=manual.every(t=>k==='steel' ? r.mine&&same(r.mine,t) :
        k==='stone' ? r.quarry&&same(r.quarry,t) : s.autonomy!.projects.some(p=>p.marked.some(pt=>same(pt,t))));
      if(b.veto?.[k] && !owned){
        delete b.veto[k];if(k==='steel')delete r.stopMining;
      }
      continue;
    }
    const short=gap(s,k,needs[k]);
    if(!short || !allowed(s,k))continue;
    if(k==='steel'&&(r.marked??0)>=outfitLimits.veins){issue='Steel mining limit reached. Trade or mark a vein.';continue;}
    const role=k==='wood'?'grower':'miner';
    const skill=(p:Pawn)=>k==='wood'?p.skills.growing:p.skills.mining;
    const workers=s.pawns.filter(p=>able(s,p,k) && !p.job.shiftPlan &&
      (p.job.type==='idle'||(p.joy??75)>45&&['hearth','clean','recreation'].includes(p.job.type)) &&
      !isScheduleSleepHour(p,s.hour))
      .sort((a,b)=>(a.priorities?.[role]??2)-(b.priorities?.[role]??2)||skill(b)-skill(a));
    if(!workers.length){issue='Waiting for a rested '+(k!=='wood'?'miner. Check Mine priority.':'woodcutter. Check Grow priority.');continue;}
    const sites=s.tiles.flat().filter(t=>t.designation==='none'&&clear(s,t,k)).sort((a,b)=>dist(a)-dist(b));
    for(const t of sites.slice(0,48))for(const p of workers){
      const route=quarryRoute(s,p,t);
      if(!route || !applyToolAtTile(s,t.x,t.y,{category:'orders',action:action(k)},true))continue;
      if(k==='steel')r.marked=(r.marked??0)+1;
      const plan='supply-'+log.sessions+'-'+log.serial;
      const decision=emitLiving(s,{kind:'decision',plan,actor:p.id,x:t.x,y:t.y,
        text:'I’ll collect '+k+' for the next shift.',why:'Short '+short+' '+k+' including reserves.',
        next:'Recheck stock after this trip.',alternative:'Wait for trade.'});
      b.trip={kind:k,x:t.x,y:t.y,worker:p.id,plan,decision,before:s.resources[k],session:log.sessions};
      delete b.notice;
      p.path=route;p.job={type:action(k),targetX:t.x,targetY:t.y,shiftPlan:plan,label:k!=='wood'?'Mining '+k+' for supplies':'Cutting timber for supplies'};
      return;
    }
    issue='No safe '+k+' in range. Widen the work area or trade.';
  }
  if(issue)b.notice=issue;
  else if(b.notice?.startsWith('Waiting')||b.notice?.startsWith('No safe')||b.notice?.startsWith('Supply runs'))delete b.notice;
}
