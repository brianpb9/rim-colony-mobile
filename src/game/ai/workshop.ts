import {sendStock,type DeliveryGoods} from './stockDelivery';
import {settleKitchen} from '../recipes';
import type { GameState,Pawn,ResourceType,RoleType,TechId,Tile } from '../types';
import { getColonyIndex } from '../colonyIndex';
import { availableForAssignment,isAtCamp } from '../character/journey';
import { findPath,isTileWalkable } from '../pathfinding';
import { movePawnAlongPath,addFloatingText } from '../engine';
import { clothStock } from '../character/wardrobe';
import { emitLiving } from './living';
import {
  evaluateWorkshopEnvironment,
  getColonyToolQuality,
  type CddaToolQuality,
  type ColonyToolQualityEval,
  type WorkshopEnvironmentEval,
} from '../production/materialChains15';

type Bench='mill'|'forge'|'herb_bench';
type Supply='fiber'|'flour'|'picks'|'tools'|ResourceType;
type Amounts=Partial<Record<Supply,number>>;
type Recipe={name:string;bench:Bench;role:RoleType;time:number;cost:Amounts;out:Amounts;tip:string;tech?:TechId;toolQuality:CddaToolQuality};
export const workshopRecipes={
  flour:{name:'Grind grain',bench:'mill',role:'cook',time:3,cost:{raw_food:3},out:{flour:2},tip:'Milling research yields an extra bag.',toolQuality:'CUT'},
  bread:{name:'Hearth bread',bench:'mill',role:'cook',time:4,cost:{flour:2,wood:1},out:{meal:3},tip:'Feeds three residents. Uses wood for the oven.',toolQuality:'CUT'},
  biscuits:{name:'Travel biscuits',bench:'mill',role:'cook',time:6,cost:{flour:3,raw_food:1},out:{meal:5},tip:'Conserves wood. Requires a supply of flour.',tech:'milling',toolQuality:'CUT'},
  dressing:{name:'Boiled dressings',bench:'herb_bench',role:'doctor',time:6,cost:{fiber:4,wood:2},out:{medicine:1},tip:'Sterilize fiber for the next emergency.',toolQuality:'MEDICAL'},
  tincture:{name:'Herbal tincture',bench:'herb_bench',role:'doctor',time:7,cost:{fiber:3,raw_food:2,wood:1},out:{medicine:2},tip:'Trade food and fiber for faster restocking.',tech:'herbalism',toolQuality:'MEDICAL'},
  tools:{name:'Carpenter tools',bench:'forge',role:'builder',time:5,cost:{steel:4,wood:2},out:{tools:10},tip:'Build structures 25% faster for 10 seconds of active labor.',toolQuality:'FORGE'},
  picks:{name:'Tempered picks',bench:'forge',role:'builder',time:5,cost:{steel:5,wood:2},out:{picks:24},tip:'Mine 40% faster for 24 seconds of active labor.',tech:'metallurgy',toolQuality:'FORGE'},
} as const satisfies Record<string,Recipe>;
export type Product=keyof typeof workshopRecipes;
export type WorkshopOrder={id:number;product:Product;work:number;decision?:string;boosted?:boolean;autoQuota?:boolean};
export type Workshop={serial:number;flour:number;picks:number;tools:number;orders:WorkshopOrder[];receipt?:string};
const good=(n:number)=>Number.isFinite(n)&&n>=0;
export function workshop(s:GameState):Workshop {
  const q=s.productionQueue;
  if(q&&Number.isSafeInteger(q.serial)&&good(q.serial)&&[q.flour,q.picks,q.tools].every(good)&&
    Array.isArray(q.orders)&&q.orders.length<=8&&q.orders.every((o,i,all)=>o&&Number.isSafeInteger(o.id)&&
      o.id>0&&o.id<=q.serial&&(!i||o.id>all[i-1].id)&&good(o.work)&&Object.hasOwn(workshopRecipes,o.product)))return q;
  return {serial:0,flour:0,picks:0,tools:0,orders:[]};
}
function supplies(s:GameState,q:Workshop,key:Supply){
  if(key==='fiber')return clothStock(s);
  if(key==='flour'||key==='picks'||key==='tools')return q;
  return s.resources;
}
function entries(cost:Amounts){return Object.entries(cost) as [Supply,number][]}
export function stores(s:GameState,q:Workshop,key:Supply):number{
  return (supplies(s,q,key) as unknown as Record<Supply,number>)[key]??0;
}
function change(s:GameState,q:Workshop,key:Supply,n:number){
  const inv=supplies(s,q,key) as unknown as Record<Supply,number>;
  inv[key]=stores(s,q,key)+n;
}
export function output(s:GameState,item:Product):Amounts{
  return item==='flour'&&s.research.unlocked.milling?{flour:3}:workshopRecipes[item].out;
}
export function jobInfo(item:Product):Recipe{return workshopRecipes[item]}
function benches(s:GameState,station:Bench){
  return (getColonyIndex(s).structureTiles[station]??[]).filter(t=>t.structure?.type===station&&t.structure.hp>0&&!t.fire&&t.designation!=='deconstruct');
}
function canWork(s:GameState,p:Pawn,role:RoleType){
  return p.faction==='colony'&&availableForAssignment(s,p)&&!p.drafted&&!!p.roles[role]&&p.priorities?.[role]!==0&&
    !p.bleeding&&!p.carrying&&p.food>24&&p.rest>22&&p.mentalBreakUntil<=s.gameTime&&
    !s.pendingRaidNegotiation&&!s.defense&&!getColonyIndex(s).fireTiles.length&&
    !s.pawns.some(v=>!v.dead&&isAtCamp(v)&&(v.faction==='colony'?v.downed||v.bleeding>0:
      (v.faction==='raider'||v.faction==='animal')&&!v.downed&&!v.fleeing));
}
const owner=(s:GameState,o:WorkshopOrder)=>s.pawns.find(p=>!p.dead&&!p.downed&&p.job.type==='workshop'&&p.job.batch===o.id);
export function issue(s:GameState,k:Product,q=workshop(s)){
  const r=jobInfo(k);
  if(r.tech&&!s.research.unlocked[r.tech])return 'Research required';
  if(!benches(s,r.bench).length)return 'Build this station first';
  for(const [key,amount] of entries(r.cost))if(!(stores(s,q,key)>=amount))return 'Need '+amount+' '+key.replace('_',' ');
  return '';
}
export function placeBatch(s:GameState,k:Product,options?:{boosted?:boolean;autoQuota?:boolean}){
  const q=workshop(s);
  if(!Object.hasOwn(workshopRecipes,k)||q.orders.length>=8||q.serial>=Number.MAX_SAFE_INTEGER||issue(s,k,q))return false;
  const order:WorkshopOrder={
    id:++q.serial,
    product:k,
    work:0,
    ...(options?.boosted?{boosted:true}:{}),
    ...(options?.autoQuota?{autoQuota:true}:{}),
  };
  q.orders.push(order);s.productionQueue=q;
  if(options?.boosted){
    const role=jobInfo(k).role;
    for(const p of s.pawns)if(p.job.type==='idle'&&p.roles[role]&&availableForAssignment(s,p))p.idleWaitUntil=0;
  }
  return true;
}
/** 1-tap `!` priority boost for any queued workshop batch. */
export function boostWorkshopOrder(s:GameState,id:number,boosted?:boolean):boolean{
  const q=workshop(s);
  const o=q.orders.find(x=>x.id===id);
  if(!o)return false;
  const next=boosted===undefined?!o.boosted:boosted;
  if(next)o.boosted=true;
  else delete o.boosted;
  if(next){
    const role=jobInfo(o.product).role;
    for(const p of s.pawns)if(p.job.type==='idle'&&p.roles[role]&&availableForAssignment(s,p))p.idleWaitUntil=0;
  }
  return true;
}
/** Inspect real CDDA tool quality and workshop lighting/heat speed modifiers for a batch. */
export function getWorkshopCraftModifiers(
  s:GameState,
  product:Product,
  tile?:Tile,
  pawn?:Pawn
):{tool:ColonyToolQualityEval;env:WorkshopEnvironmentEval;speedMult:number}{
  const r=jobInfo(product);
  const tool=getColonyToolQuality(s,r.toolQuality,pawn);
  const env=evaluateWorkshopEnvironment(s,tile,pawn,r.bench);
  return {tool,env,speedMult:Number((tool.speedMult*env.speedMult).toFixed(3))};
}
function idle(p:Pawn){p.path=[];p.job={type:'idle',label:'Idle'};p.idleWaitUntil=0}
export function cancelBatch(s:GameState,id:number){
  const q=workshop(s),i=q.orders.findIndex(o=>o.id===id);
  if(i<0)return false;
  const p=owner(s,q.orders[i]);if(p)idle(p);
  q.orders.splice(i,1);return true;
}
const near=(p:Pawn,t:Tile)=>Math.hypot(p.x-t.x-.5,p.y-t.y-.5)<=1.55;
function available(s:GameState,p:Pawn,q:Workshop,o:WorkshopOrder){
  const r=jobInfo(o.product);
  return !owner(s,o)&&canWork(s,p,r.role)&&!issue(s,o.product,q);
}
function benchFree(s:GameState,t:Tile,worker?:Pawn){
  return !s.pawns.some(a=>a!==worker && !a.dead && isAtCamp(a) && a.job.type!=='idle' &&
    a.job.targetX===t.x && a.job.targetY===t.y);
}
function findBench(s:GameState,p:Pawn,station:Bench){
  const dist=(t:Tile)=>Math.hypot(t.x+.5-p.x,t.y+.5-p.y);
  for(const t of benches(s,station).sort((a,b)=>dist(a)-dist(b))){
    if(!benchFree(s,t,p))continue;
    const path=findPath(s,p.x,p.y,t.x,t.y,{adjacentOk:true,faction:'colony'});
    if((!path.length&&!near(p,t))||path.some(pt=>s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)]?.fire))continue;
    return {t,path};
  }
}
export function workshopChoice(s:GameState,p:Pawn){
  if(!s.productionQueue?.orders?.length||p.job.type!=='idle')return;
  const q=workshop(s);
  // Check 1-tap boosted (`!`) orders first without mutating ascending ID order in q.orders.
  const ordered=[...q.orders.filter(o=>o.boosted),...q.orders.filter(o=>!o.boosted)];
  for(const o of ordered){
    if(!available(s,p,q,o))continue;
    const r=jobInfo(o.product);
    if(!findBench(s,p,r.bench))continue;
    const boostBonus=o.boosted?18:0;
    return {jobType:'workshop' as const,label:(o.boosted?'! ':'')+r.name,reason:o.boosted?'Boosted workshop order':'Workshop order',score:81+boostBonus-(p.priorities?.[r.role]??2),
      apply:()=>{
        if(!q.orders.includes(o)||!available(s,p,q,o))return false;
        const found=findBench(s,p,r.bench);
        if(!found)return false;
        const {t,path}=found;
        p.path=path;p.job={type:'workshop',batch:o.id,label:r.name,targetX:t.x,targetY:t.y,progress:o.work,progressMax:r.time};
        o.decision=emitLiving(s,{kind:'decision',plan:'workshop-'+o.id,actor:p.id,text:r.name+' · '+p.name+' took the order.',x:t.x,y:t.y});
        return true;
      }};
  }
}
export function stepBatch(s:GameState,p:Pawn,dt:number,rate:number){
  const j=p.job,q=workshop(s),o=q.orders.find(x=>x.id===j.batch);
  if(j.type!=='workshop'||!o||owner(s,o)!==p)return idle(p);
  const r=jobInfo(o.product),t=s.tiles[j.targetY??-1]?.[j.targetX??-1];
  if(!t||!canWork(s,p,r.role)||issue(s,o.product,q)||!benches(s,r.bench).includes(t)||!benchFree(s,t,p))return idle(p);
  if(!near(p,t)){
    const n=p.path[0],step=n&&s.tiles[Math.floor(n.y)]?.[Math.floor(n.x)];
    if(!step||!isTileWalkable(step)||step.fire){
      const reroute=findPath(s,p.x,p.y,t.x,t.y,{adjacentOk:true,faction:'colony'});
      if(!reroute.length||reroute.some(pt=>s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)]?.fire))return idle(p);
      p.path=reroute;
    }
    movePawnAlongPath(s,p,dt);return;
  }
  p.path=[];
  const mods=getWorkshopCraftModifiers(s,o.product,t,p);
  o.work+=dt*rate*mods.speedMult;j.progress=o.work;
  if(o.work<r.time)return;
  for(const [key,n] of entries(r.cost))change(s,q,key,-n);
  let waiting=false;
  for(const [key,n] of entries(output(s,o.product))) {
    waiting=sendStock(s,p,r.name,{goods:key as DeliveryGoods,amount:n})||waiting;
  }
  settleKitchen(s);
  q.orders.splice(q.orders.indexOf(o),1);
  q.receipt=p.name+' finished '+r.name.toLowerCase()+'.';
  emitLiving(s,{kind:'effect',plan:'workshop-'+o.id,decision:o.decision,actor:p.id,text:q.receipt,before:'Ordered',after:waiting?'Awaiting pickup':'Stored locally',x:t.x,y:t.y});
  addFloatingText(s,t.x+.5,t.y,r.name,'#f8d189');idle(p);
}
export function useTools(s:GameState,kind:'tools'|'picks',dt:number){
  if(!s.productionQueue||!(dt>0))return 1;
  const q=workshop(s),use=Math.min(q[kind],dt);
  q[kind]-=use;
  return 1+(kind==='tools'?.25:.4)*use/dt;
}
