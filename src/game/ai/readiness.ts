import { reviewQuarry, releaseQuarry, type Quarry } from './quarry';
import { campAnchor, getColonyIndex, markGridDirty } from '../colonyIndex';
import { isAtCamp } from '../character/journey';
import { WEAPONS } from '../constants';
import { applyToolAtTile, craftFlakArmor, craftWeapon, hasLineOfSight } from '../engine';
import { extendStorage } from './powerPlan';
import { canWorkHere, routeToWork } from './fieldSense';
import type { GameState, Pawn, Tile } from '../types';
import { emitLiving, handsFreeActive } from './living';

// Enough for one bolt rifle, three carbines and three vests. No spending
// unless an explicit session is active, and never below the two reserves.
export const outfitLimits={steel:242, wood:24, keep:30, veins:9, radius:24} as const;
type Side = 'N' | 'S' | 'E' | 'W';
type FieldReport = {
  time:number; witness:string; patient:string; edge:Side; incident:number;
  weapon:Pawn['weapon']; x:number; y:number; reachedBase:boolean; informed?:string;
};
export type Readiness = {
  quarry?:Quarry; stoneCheck?:number; previousMiner?:string; stopStone?:string; stoneBlock?:string;
  next:number; session:number; steel:number; wood:number; report?:FieldReport;
  order?: {builder:string; plan:string; decision:string; target?:string; item:string; due:number; knownBy:string[]};
  mine?: {power?:'battery'|'solar_panel'; x:number; y:number; decision:string; plan:string};
  oreBlock?:string;
  marked?:number; stopMining?:boolean;
  lastPlan?:string; waiting?:'materials'|'study'|'witness';
};
const directions={N:'north',S:'south',W:'west',E:'east'};
const able=(p:Pawn)=>p.faction==='colony'&&!p.dead&&!p.downed&&isAtCamp(p);
function ledger(s:GameState) {
  const log=s.living!;
  const book=log.readiness ??= {next:0,session:log.sessions,steel:0,wood:0};
  if(book.session!==log.sessions){
    releaseQuarry(s,book);
    delete book.stoneBlock; delete book.stopStone; delete book.previousMiner; book.stoneCheck=0;
    delete book.order; delete book.mine; delete book.stopMining; delete book.oreBlock; book.marked=0;
    book.next=0; book.session=log.sessions; book.steel=0; book.wood=0;
  }
  return book;
}
function base(s:GameState){
  const idx=getColonyIndex(s);
  return campAnchor(s,idx.structureTiles.campfire,idx.stockpileTiles);
}

// Only an actual hit from an identified, visible attacker can establish a
// report. Neither the upcoming event nor the storyteller's spawn edge is read.
export function witnessHit(s:GameState,patient:Pawn,source?:string) {
  if(!source || !handsFreeActive(s) || !s.defense || patient.faction!=='colony')return;
  const h=s.pawns.find(p=>p.id===source);
  if(!h||h.faction!=='raider'||!isAtCamp(h))return;
  const book=ledger(s);
  const previous=book.report;
  if(previous?.incident===s.defense.started && previous.reachedBase &&
    s.pawns.some(p=>p.id===previous.witness&&able(p)))return;
  const observer=s.pawns.find(p=>able(p)&&p!==patient&&p.job.type!=='sleep'&&
    Math.hypot(p.x-patient.x,p.y-patient.y)<=6 &&
    hasLineOfSight(s,p.x,p.y,patient.x,patient.y) && hasLineOfSight(s,p.x,p.y,h.x,h.y)) ??
    (patient.hp>0 && able(patient) && hasLineOfSight(s,patient.x,patient.y,h.x,h.y)?patient:undefined);
  if(!observer)return;
  const at=base(s), dx=h.x-at.x,dy=h.y-at.y;
  const edge:Side=Math.abs(dx)>Math.abs(dy)?(dx<0?'W':'E'):(dy<0?'N':'S');
  book.report={witness:observer.id,patient:patient.id,time:s.gameTime,incident:s.defense.started,
    edge,weapon:h.weapon,x:patient.x,y:patient.y,reachedBase:Math.hypot(dx,dy)<9};
  book.next=0;
}

function eyewitness(s:GameState,log:Readiness){
  if(!log.report || s.gameTime-log.report.time>6*120)return;
  const person=s.pawns.find(p=>p.id===log.report?.witness && able(p) && p.job.type!=='sleep');
  if(person)return {person,report:log.report};
}
export function reportedSide(s:GameState){
  const book=s.living?.readiness;
  if(!book||!handsFreeActive(s))return;
  const report=eyewitness(s,book)?.report;
  if(report?.informed && s.pawns.some(p=>p.id===report.informed&&able(p)))return report.edge;
}

export function releaseOutfit(s:GameState) {
  const book=s.living?.readiness;
  if(!book)return;
  delete book.order;
  delete book.oreBlock;
  releaseMiningTrip(s,book);
  releaseQuarry(s,book);
}

export function reviewMiningPermission(s:GameState) {
  const book=s.living?.readiness, at=book?.mine;
  if(book && handsFreeActive(s))reviewQuarry(s,book,true);
  if(!book || !at || !s.autonomy || !handsFreeActive(s))return;
  const c=base(s), policy=s.autonomy.policy;
  if(Math.hypot(at.x-c.x,at.y-c.y)>Math.min(policy.radius,outfitLimits.radius) ||
    (at.power && (policy.overrides[at.power]??'delegate')!=='delegate')){
    releaseMiningTrip(s,book);
    book.next=0;
  }
}

function releaseMiningTrip(s:GameState,book:Readiness) {
  const at=book.mine;
  if(!at)return;
  const tile=s.tiles[at.y]?.[at.x];
  if(tile?.natural!=='rock'){
    if(tile?.designation==='mine'){
      tile.designation='none';
      markGridDirty(s);
    }
    for(const p of s.pawns)if(p.job.type==='mine' && !p.drafted &&
      p.job.targetX===at.x && p.job.targetY===at.y){
      p.path=[];p.job={type:'idle',label:'Orders ended'};
    }
  }
  delete book.mine;
}

// A cancellation belongs to the player. Don't reclaim this or a different
// vein on the next review, even if the player re-marks the same tile.
export function cancelOutfitMine(s:GameState, t:Tile) {
  const b=s.living?.readiness;
  if(!b?.mine || b.mine.x!==t.x || b.mine.y!==t.y)return;
  delete b.mine;
  b.stopMining=true;
  b.oreBlock='Mining stopped by player.';
}
export function deliveredSteel(s:GameState, p:Pawn, t:Tile, amount:number) {
  const b=s.living?.readiness;
  if(!b?.mine || b.mine.x!==t.x || b.mine.y!==t.y)return;
  const {power,...trip}=b.mine;
  emitLiving(s,{...trip,kind:'effect',actor:p.id,action:'mine',target:'steel',
    before:String(s.resources.steel-amount),after:String(s.resources.steel),
    text:p.name+' brought back '+amount+(power?' steel for camp power.':' steel for the watch.')});
  delete b.mine;
}

// One ordinary mining designation at a time, on a reachable local vein.
// Only actual extraction grants resources, credit or a discovery.
function seekOre(s:GameState, book:Readiness, residents:Pawn[], radius:number, power?:'battery'|'solar_panel') {
  if(book.mine || book.stopMining)return;
  if((book.marked??0)>=outfitLimits.veins) {
    book.oreBlock='Mining limit reached. Trade or order mining.';
    return;
  }
  const miners=residents.filter(p=>p.roles.miner && p.priorities?.miner!==0);
  if(!miners.length) {
    book.oreBlock='Waiting for a miner. Check Mine priority.';
    return;
  }
  // Give workable manual orders first use of the miner. A buried, sealed or
  // closed-corner order stays untouched, but must not suppress other ore runs.
  if(getColonyIndex(s).designations.mine.some(t=>t.natural==='steel_ore'&&miners.some(m=>canWorkHere(s,m,t))))return;
  const c=base(s), veins:Tile[]=[];
  const dist=(t:Tile)=>Math.hypot(c.x-t.x,c.y-t.y);
  for(let y=Math.max(0,c.y-radius);y<=Math.min(s.height-1,c.y+radius);y++)
    for(let x=Math.max(0,c.x-radius);x<=Math.min(s.width-1,c.x+radius);x++){
      const t=s.tiles[y][x];
      if(t.natural==='steel_ore'&&!t.structure&&!t.blueprint&&!t.fire&&t.designation==='none'&&
        t.zone==='none'&&!t.zonePolicy&&dist(t)<=radius&&miners.some(m=>canWorkHere(s,m,t)))veins.push(t);
    }
  for(const t of veins.sort((a,b)=>dist(a)-dist(b)).slice(0,12)){
    const miner=miners.find(m=>{
      if(!canWorkHere(s,m,t))return false;
      const route=routeToWork(s,m,t);
      return !!route && !route.some(a=>s.tiles[Math.floor(a.y)][Math.floor(a.x)].fire ||
        Math.hypot(a.x-.5-c.x,a.y-.5-c.y)>radius);
    });
    if(!miner)continue;
    if(!applyToolAtTile(s,t.x,t.y,{category:'orders',action:'mine'},true))continue;
    const plan='ore-'+s.living!.sessions+'-'+s.living!.serial;
    const common={actor:miner.id,plan,x:t.x,y:t.y};
    const why=power?'We need steel for the '+(power==='solar_panel'?'solar panel.':'battery.') :
      'We need steel for gear without using our last 30.';
    const fact=emitLiving(s,{...common,kind:'fact',text:why});
    const decision=emitLiving(s,{...common,kind:'decision',choice:'mine',causes:[fact],why,
      text:'Mark one nearby steel vein.',alternative:'Wait for salvage.',next:'Check our stock after mining.'});
    delete book.oreBlock;
    book.mine={x:t.x,y:t.y,plan,decision,power};
    book.marked=(book.marked??0)+1;
    return;
  }
  book.oreBlock=radius<outfitLimits.radius?'No safe steel within '+radius+' tiles. Widen the area in Policies.':
    'No safe steel nearby. Trade or order mining.';
}

// Review stock on a coarse clock. Craft through the existing armory only.
// Nothing is equipped here. Guards sign equipment out for an incident.
export function reviewReadiness(s:GameState){
  if(!handsFreeActive(s)||!s.autonomy)return;
  const book=ledger(s);
  reviewQuarry(s,book);
  if(book.mine){
    const job=book.mine,t=s.tiles[job.y]?.[job.x];
    const miners=s.pawns.filter(p=>able(p)&&!p.drafted&&p.roles.miner&&p.priorities?.miner!==0);
    if(!t || t.designation!=='mine' || t.natural!=='steel_ore' || t.fire || t.structure ||
      t.blueprint || t.zone!=='none' || t.zonePolicy || (miners.length && !miners.some(m=>canWorkHere(s,m,t))) ||
      (job.power && !s.autonomy.projects.some(
        p=>p.goal===job.power && !p.paid && p.status==='blocked' && !p.deferred))) {
      releaseMiningTrip(s,book);
      book.next=0;
    }
  }
  if(s.defense||s.pendingRaidNegotiation){
    if(s.living?.readiness?.order)delete s.living.readiness.order;
    return;
  }
  if(s.gameTime<book.next)return;
  const order=book.order;
  if(order && s.gameTime<order.due)return;
  delete book.order;
  book.next=s.gameTime+3;
  const idx=getColonyIndex(s);
  if(idx.fireTiles.length)return;
  const members=s.pawns.filter(able), residents=members.filter(p=>!p.drafted&&!p.carrying&&
    p.mentalBreakUntil<=s.gameTime && p.job.type!=='sleep'&&p.job.type!=='tend'&&p.job.type!=='rescue');
  if(!residents.length || idx.shelteredBeds<members.length || s.resources.meal<members.length ||
     members.some(p=>p.bleeding>.1)||s.pawns.some(p=>p.faction==='colony'&&!p.dead&&p.downed&&isAtCamp(p)))return;
  const center=base(s),radius=s.autonomy.policy.radius;
  // A blocked power project can request a real mining trip even without
  // a dining table. It shares the existing per-session vein cap with gear.
  const grid=s.autonomy.projects.find(p=>!p.paid && !p.deferred && p.site &&
    (p.goal==='solar_panel'||(p.goal==='battery' && idx.structureCounts.solar_panel)) && p.status==='blocked' &&
    (s.autonomy?.policy.overrides[p.goal]??'delegate')==='delegate' &&
    p.cost.steel+(p.goal==='battery' && extendStorage(s)?outfitLimits.keep:0)>s.resources.steel &&
    s.research.unlocked.electricity);
  if(grid && (grid.goal==='solar_panel'||grid.goal==='battery')){
    seekOre(s,book,residents,Math.min(outfitLimits.radius,Math.floor(radius)),grid.goal);
    return;
  }
  if(!idx.structureCounts.research_bench || !idx.structureCounts.table ||
    s.autonomy.projects.some(p=>p.status==='gathering'&&p.goal!=='wood'))return;
  const builders=residents.filter(p=>p.roles.builder&&p.priorities?.builder!==0&&
    Math.hypot(p.x-center.x,p.y-center.y)<=radius);
  if(!builders.length)return;
  const local=eyewitness(s,book);
  const adviser=local?.person;
  const informed=adviser && builders.find(b=>b.id!==adviser.id &&
    Math.hypot(b.x-adviser.x,b.y-adviser.y)<4 && hasLineOfSight(s,b.x,b.y,adviser.x,adviser.y));
  if(informed && local)local.report.informed=informed.id;
  const builder=builders.find(b=>b.id===order?.builder)??informed??builders.find(b=>b.id===book.report?.informed)??builders[0];
  const report=local && (local.report.informed===builder.id||local.person===builder)?local.report:undefined;
  const line=members.filter(p=>(p.age??18)>=18);
  const rifles=line.filter(p=>WEAPONS[p.weapon].range>=12).length+
    (s.weaponStash?.rifle??0)+(s.weaponStash?.charge_rifle??0);
  const shortage=rifles<line.length;
  const carbines=(s.weaponStash?.charge_rifle??0)+line.filter(p=>p.weapon==='charge_rifle').length;
  const budget=outfitLimits.steel-book.steel;
  const steel=Math.min(budget,s.resources.steel-outfitLimits.keep);
  const upgrade=carbines<Math.min(3,line.length);
  const wood=Math.min(outfitLimits.wood-book.wood,s.resources.wood-Math.max(0,s.autonomy.policy.reserve));
  const armory=!!s.research.unlocked.armory;
  const injured=report && residents.find(p=>p.id===report.patient&&!p.hasArmor);
  const near=(p:Pawn)=>p===builder || (Math.hypot(builder.x-p.x,builder.y-p.y)<=4 &&
    hasLineOfSight(s,builder.x,builder.y,p.x,p.y));
  const unarmored=residents.filter(p=>!p.hasArmor).sort((a,b)=>
    Number(b.roles.doctor)-Number(a.roles.doctor)||b.skills.medical-a.skills.medical);
  const standard=unarmored[0];
  const armorTarget=injured||unarmored.find(near)||standard;
  const canVest=armory && armorTarget && steel>=15;
  const meleeGuards=line.some(p=>WEAPONS[p.weapon].melee);
  const canBowFallback=shortage && !armory && wood>=22 && Boolean(book.oreBlock) && steel<32 &&
    meleeGuards && !(s.weaponStash?.bow);
  const canSmgFallback=shortage && armory && steel>=36 && (budget<55 || ((book.marked??0)>=outfitLimits.veins && steel<55));
  const weapon=(shortage || upgrade) && armory && steel>=55?'charge_rifle':
    shortage && steel>=32 && wood>=12?'rifle':
    canSmgFallback?'smg':
    canBowFallback?'bow':undefined;
  const favorVest=!!(report && WEAPONS[report.weapon] && !WEAPONS[report.weapon].melee && injured && canVest);
  const armorFirst=Boolean(canVest && near(armorTarget) && (!shortage || (unarmored.length>0 && steel<70)));
  const vest=canVest && (favorVest||!weapon||armorFirst);
  const needOre=()=>{
    const needsRifleSteel=shortage && wood>=12 && budget>=32 && steel<32;
    const needsArmorySteel=armory && (
      (upgrade && budget>=55 && steel<55) ||
      (shortage && budget>=36 && steel<36) ||
      (standard && budget>=15 && steel<15)
    );
    // Reserve 2 of the 9 session veins for post-armory vests & carbines while
    // keeping enough pre-armory steel (>= 45 total) so armory research prioritizes early.
    const preArmoryStockpile=!armory && !needsRifleSteel && (book.marked??0)<7 &&
      ((upgrade && budget>=55) || (standard && budget>=15)) && steel<55;
    if((needsRifleSteel || needsArmorySteel || preArmoryStockpile) && radius>=1)
      seekOre(s,book,residents,Math.min(outfitLimits.radius,Math.floor(radius)));
  };
  if(!vest&&!weapon){
    needOre();
    book.waiting=shortage?'materials':!armory?'study':undefined;
    return;
  }
  if(vest && !near(armorTarget)){
    needOre();
    return;
  }
  const stock=s.resources, pre={steel:stock.steel,wood:stock.wood};
  const item=vest?'Composite Vest':WEAPONS[weapon!].name;
  const target=vest?armorTarget.id:undefined;
  if(order && order.item===item && order.target===target && order.builder===builder.id) {
    // Selection, distance, urgency, permissions, budget and tech were all
    // re-evaluated above. No cost is incurred for an interrupted plan.
    const ok=vest?craftFlakArmor(s,armorTarget.id):craftWeapon(s,weapon!);
    if(!ok)return;
    const cost=pre.steel-stock.steel,boards=pre.wood-stock.wood;
    book.steel+=cost;book.wood+=boards;book.lastPlan=order.plan;delete book.waiting;
    emitLiving(s,{plan:order.plan,knownBy:order.knownBy,x:builder.x,y:builder.y,kind:'effect',
      actor:builder.id,action:'prepare',decision:order.decision,target:target??'armory-'+weapon,
      before:JSON.stringify(pre),after:JSON.stringify({steel:stock.steel,wood:stock.wood}),
      text:(vest?armorTarget.name+' has armor.':item+' stored.')+' −'+cost+' steel'+(boards?', −'+boards+' wood':'')+'.'});
    return;
  }
  const changed=!!(informed===builder && favorVest && (weapon || standard!==injured) && report);
  const plan='outfit-'+s.living!.sessions+'-'+s.living!.serial;
  const source=changed?adviser!:builder;
  const knownBy=changed?[source.id,builder.id]:[builder.id];
  const why=changed?armorTarget.name+' was hit from the '+directions[report!.edge]+'. Armor first?':
    vest?'We have the steel to fit a vest.':!shortage?'A carbine reloads faster than our bolt rifles.':rifles+' long guns for '+line.length+' guards.';
  const common={plan,knownBy,x:builder.x,y:builder.y};
  const fact=emitLiving(s,{...common,kind:'fact',actor:source.id,text:why});
  const before=weapon?WEAPONS[weapon].name:changed?'Fit '+standard.name+' first':'Keep supplies in reserve';
  const decision=emitLiving(s,{...common,kind:'decision',actor:builder.id,choice:vest?'vest':weapon,
    causes:[fact],alternative:vest?before:'Keep the steel for construction.',why,
    text:vest?(armorTarget===builder?'I’ll make myself a vest.':'I’ll fit '+armorTarget.name+' with armor.'):'I’ll make '+(weapon==='charge_rifle'?'an ':'a ')+item+' for the next watch.',
    next:vest?'Fit the vest for 15 steel.':'Store it for the next attack.',
    debate:changed?{reporter:source.id,speakers:knownBy,before,evidence:fact,exchange:why,
      revision:before+' postponed for armor'}:undefined});
  book.order={builder:builder.id,plan,decision,target,item,due:s.gameTime+3,knownBy};
}
