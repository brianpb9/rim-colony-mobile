import { availableForAssignment, hasArrived, isAtCamp } from '../character/journey';
import { fiberShort, patterns, pendingSewing, startTailoring, stationIssue, tailoringOrder, warmth } from '../character/wardrobe';
import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { STRUCTURES, WEAPONS } from '../constants';
import { getAmbientTemperature } from '../engine';
import { awaitingSupper } from '../story/campLife';
import type { GameState, Pawn, Tile } from '../types';
import { canWorkHere, routeToWork } from './fieldSense';
import { emitLiving, handsFreeActive } from './living';
import { recovering, urgentPatient } from './rescue';
import { isScheduleSleepHour } from './utility';
import { availableWeaponOrder, benchSeconds, benchStatus, benchWorker, startWeaponOrder, weaponQueue } from './weaponOrders';

export type ForemanRow = {
  kind:'bench'|'build'; orderId?:number; title:string; workerId?:string; worker?:string; skill?:number;
  x?:number; y?:number; status:'ready'|'working'|'waiting'; reason:string; progress:number;
};
const scheduled=new WeakMap<GameState,number>();
const local=(p:Pawn)=>p.faction==='colony'&&!p.dead&&isAtCamp(p);
const priority=(p:Pawn)=>p.roles.builder?(p.priorities?.builder??2):0;
const manual=(t:Tile)=>t.blueprint?.playerOrder===true&&!t.blueprint.projectId;
const range=(p:Pawn,t:Tile)=>Math.hypot(p.x-t.x-.5,p.y-t.y-.5);
const present=(s:GameState,p:Pawn)=>availableForAssignment(s,p)&&hasArrived(s,p)&&!p.drafted;
const siteClaim=(s:GameState,t:Tile)=>s.pawns.find(p=>local(p)&&!p.downed&&p.job.type!=='idle'&&
  p.job.targetX===t.x&&p.job.targetY===t.y);
const idle=(p:Pawn)=>p.job.type==='idle'||(!p.job.shiftPlan&&(p.joy??75)>40&&
  (p.job.type==='hearth'||p.job.type==='recreation'||p.job.type==='clean'));
function hold(s:GameState) {
  if(!handsFreeActive(s))return 'Autopilot off. Regular work priorities apply.';
  if(s.pendingRaidNegotiation||s.defense||s.pawns.some(p=>isAtCamp(p)&&!p.dead&&!p.downed&&!p.fleeing&&
    (p.faction==='raider'||p.faction==='animal')))return 'Waiting for the all-clear.';
  if(getColonyIndex(s).fireTiles.length)return 'Put out the fire first.';
  if(s.pawns.some(p=>local(p)&&(p.bleeding>0||urgentPatient(p))))return 'Medical emergency first.';
  if(s.resources.meal<1&&s.resources.raw_food<2)return 'Recover food first.';
  return '';
}
function assignable(s:GameState,p:Pawn,temp:number) {
  const heat=getColonyIndex(s).heatTiles;
  return present(s,p)&&idle(p)&&!p.carrying&&!recovering(s,p)&&!awaitingSupper(s,p)&&
    p.mentalBreakUntil<=s.gameTime&&p.food>=36&&p.rest>=30&&p.hp>=p.maxHp*.6&&
    !(p.illness&&p.illness.severity>.25)&&
    !(p.mourning&&p.mourning.until>s.gameTime&&p.rest<50)&&
    !(isScheduleSleepHour(p,s.hour)&&p.rest<86)&&
    (temp+warmth(p)>(p.origin?.limitation==='frost_sensitive'?7:3)||isTileEnclosed(s,p.x,p.y)||
      heat.some(t=>Math.hypot(p.x-t.x-.5,p.y-t.y-.5)<=t.radius*.55)||
      !heat.length&&getColonyIndex(s).blueprints.some(t=>manual(t)&&t.blueprint?.structure==='campfire'));
}
function rank(a:Pawn,b:Pawn) {
  return b.skills.construction-a.skills.construction||priority(a)-priority(b)||b.rest-a.rest||
    (a.id<b.id?-1:a.id>b.id?1:0);
}
function describe(row:ForemanRow,p:Pawn,working:boolean,t?:Tile){
  row.workerId=p.id;row.worker=p.name;row.skill=p.skills.construction;
  row.x=t?.x??p.job.targetX;row.y=t?.y??p.job.targetY;
  row.status=working?'working':'ready';
  row.reason=working?(p.path.length?'On the way':p.job.label):'Next available shift';
}
// A failed claim must leave the old path and activity intact.
function claim(p:Pawn,begin:()=>boolean){
  const prev=p.job,path=p.path;
  p.job={type:'idle',label:'Idle'};p.path=[];
  if(!begin()){p.job=prev;p.path=path;return false}
  p.lastWorkReason='Player order · '+p.job.label+' · Construction '+p.skills.construction;
  p.lastDecisionTrace=[{jobType:p.job.type,label:p.job.label,reason:p.lastWorkReason,score:90,chosen:true}];
  return true;
}
const probe=(p:Pawn):Pawn=>p.job.type==='idle'?p:{...p,job:{type:'idle',label:'Idle'}};
function inspect(s:GameState,apply:boolean):ForemanRow[] {
  const rows:ForemanRow[]=[], idx=getColonyIndex(s);
  const orders=weaponQueue(s),requests=pendingSewing(s),sites=idx.blueprints.filter(manual);
  if(!orders.length&&!requests.length&&!sites.length)return rows;
  const block=hold(s),temperature=getAmbientTemperature(s);
  if(apply&&block)return rows;
  const ready=block?[]:s.pawns.filter(p=>assignable(s,p,temperature)).sort(rank);
  const busy=new Set<string>();
  const enabled=s.pawns.some(p=>local(p)&&priority(p)>0);
  const why=block||(!enabled?'Enable Building for a resident.':'Waiting for a rested builder.');
  const waiting=(kind:ForemanRow['kind'],title:string,progress:number,reason:string)=>{
    const row:ForemanRow={kind,title,status:'waiting',progress:Math.min(1,Math.max(0,progress)),reason};
    rows.push(row);
    return row;
  };
  for(const o of orders){
    const row=waiting('bench',WEAPONS[o.weapon].name,o.work/benchSeconds(o.weapon,o.fitted),'Earlier order in progress.');
    row.orderId=o.id;
    const worker=benchWorker(s,o.id);
    if(worker){describe(row,worker,true);continue}
    if(o!==orders[0])continue;
    row.reason=block||benchStatus(s,o);
    if(!block&&enabled&&!ready.some(p=>priority(p)>0)&&row.reason.includes('route'))row.reason=why;
    const tables=[...(idx.structureTiles.forge??[]),...(idx.structureTiles.table??[])].filter(t=>
      t.structure&&t.structure.hp>0&&!t.fire&&!t.blueprint&&t.designation!=='deconstruct'&&!siteClaim(s,t));
    for(const p of ready){
      if(!priority(p)||!availableWeaponOrder(s,probe(p)))continue;
      const t=tables.sort((a,b)=>range(p,a)-range(p,b)).find(t=>canWorkHere(s,p,t)&&routeToWork(s,p,t));
      if(!t){row.reason='Open a route to the forge or dining table.';continue}
      if(apply&&!claim(p,()=>startWeaponOrder(s,p,o.id)))continue;
      describe(row,p,apply,apply?undefined:t);
      busy.add(p.id);
      break;
    }
  }
  // Manual clothing orders include protective vests and reinforced mining suits.
  // Their own resolver retains skill gates, material checks and the wearer's identity.
  let tailoring=false;
  for(const wearer of requests){
    const k=wearer.sewingRequest!, missing=fiberShort(s,k);
    const row=waiting('bench',patterns[k].name+' · '+wearer.name,0,block||stationIssue(s,k)||
      (missing?'Need '+missing+' more fiber.':'Waiting for an available tailor and station.'));
    const worker=s.pawns.find(p=>local(p)&&p.job.type==='tailor'&&p.job.tailoring?.person===wearer.id&&!p.job.tailoring.automatic);
    if(worker){
      describe(row,worker,true);
      row.progress=(worker.job.progress??0)/Math.max(1,worker.job.progressMax??1);
      tailoring=true;continue;
    }
    if(tailoring)continue;
    for(const p of ready){
      if(busy.has(p.id)||p.job.type!=='idle')continue;
      const plan=tailoringOrder(s,p,temperature);
      if(!plan||plan.automatic||plan.person!==wearer.id)continue;
      if(apply&&!claim(p,()=>startTailoring(s,p,plan)))continue;
      describe(row,p,apply);
      busy.add(p.id);tailoring=true;break;
    }
  }
  // Give each builder the nearest reachable paid order. Resume unfinished
  // work first, never claim a project or a tile already in use.
  const open=new Map<Tile,ForemanRow>();
  for(const t of sites){
    const b=t.blueprint!,row=waiting('build',STRUCTURES[b.structure].shortName,b.progress/b.workRequired,why);
    row.x=t.x;row.y=t.y;
    const worker=siteClaim(s,t);
    if(worker?.job.type==='build')describe(row,worker,true);
    else if(worker)row.reason=worker.name+' is using this site.';
    else open.set(t,row);
  }
  for(const p of ready){
    if(!open.size)break;
    if(busy.has(p.id)||!priority(p))continue;
    const sorted=[...open.keys()].sort((a,b)=>Number(b.blueprint!.progress>0)-Number(a.blueprint!.progress>0)||
      range(p,a)-range(p,b)||a.y-b.y||a.x-b.x);
    for(const t of sorted){
      const row=open.get(t)!;
      const path=canWorkHere(s,p,t)&&routeToWork(s,p,t);
      if(!path){row.reason='Open a path to this site.';continue}
      if(apply){
        claim(p,()=>{
          p.path=path;p.job={type:'build',targetX:t.x,targetY:t.y,label:'Building '+row.title};
          return true;
        });
        emitLiving(s,{kind:'decision',actor:p.id,plan:'site-'+t.x+'-'+t.y,x:t.x,y:t.y,
          text:p.name+' took the '+row.title+' order.',why:'Player blueprint · Construction '+p.skills.construction});
      }
      describe(row,p,apply,t);open.delete(t);
      break;
    }
  }
  return rows;
}
export function foremanReport(s:GameState){return inspect(s,false)}
// Catch a builder finishing another job between the regular dispatch passes.
// Assess all available hands before the first pawn in roster order can claim it.
export function takePlayerOrder(s:GameState,p:Pawn){
  if(!handsFreeActive(s)||p.job.type!=='idle'||(!s.weaponOrders?.items?.length&&
    !s.pawns.some(q=>q.sewingRequest)&&!getColonyIndex(s).blueprints.some(manual)))return false;
  inspect(s,true);
  return p.job.type!=='idle';
}
export function stepForeman(s:GameState){
  if(!handsFreeActive(s))return;
  const next=scheduled.get(s);
  if(next!==undefined&&s.gameTime<next&&next-s.gameTime<=.4)return;
  scheduled.set(s,s.gameTime+.35);
  inspect(s,true);
}
