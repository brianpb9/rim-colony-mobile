import {
  freshMarket, validMarket, licenseWork, visitMarket, marketMode,
  type IndependentMarket, type MarketMode
} from './ordinaryMarket';
import { sealPay, spendMarkedPay, stepPay } from './lastPay';
import { creditFactionCommissionFavor } from './geopoliticsLegacy17';
import { availableForAssignment } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { BASE_UNIT_PRICES, SECONDS_PER_DAY, WEAPONS } from '../constants';
import { pantry, settleKitchen } from '../recipes';
import type { GameState, Pawn } from '../types';

const work = [
  ['structuresBuilt','Builder'], ['tilesMined','Miner'], ['mealsCooked','Cook'],
  ['cropsHarvested','Grower'], ['patientsTended','Medic'], ['alliesRescued','Rescuer'],
  ['expeditionsReturned','Scout'], ['researchPoints','Scholar'], ['raidersDowned','Guard']
] as const;
const materials = ['wood','steel','stone'] as const;
type Material = typeof materials[number];
type Product = 'flask' | 'cordial';
type Account = {
  id:string; seen:number[]; silver:number; earned:number; short:number;
  lastDrink?:number; lastAid?:number; missedPrice?:number; workedDay?:number;
};
type Depot = {
  id:string; product:Material; stock:Record<Material,number>; silver:number; short:number;
  visit?:number; flasks:number; cordial:number;
};
type Road = {a:string; b:string; trust:number; closedUntil:number; loads:number; relief?:number};
type Freight = {
  from:string; to:string; material:Material; amount:number;
  paid:number; departed:number; arrival:number; delay:number;
}
export type FrontierLedger = {
  independent?:IndependentMarket;
  standing?:Standing;
  freight?:Freight[];
  version:1; hour:number; day:number; accounts:Account[];
  budget:number; wage:1|3; price:0|1|3; flask:number; cordial:number;
  batch?:{kind:Product; started:{id:string; count:number}[]};
  depots:Depot[]; roads:Road[]; news:string[]; receipts:string[];
};

const hour = (s:GameState) => (s.day-1)*24+Math.floor(s.hour);
const residents = (s:GameState) => s.pawns.filter(p=>p.faction==='colony' && !p.dead);
const workCount = (p:Pawn) => work.map(([key])=>
  Math.floor((p.lifeStats?.[key]??0)/(key==='researchPoints'?10:1)));
function account(p:Pawn):Account {
  return {id:p.id,seen:workCount(p),silver:0,earned:0,short:0};
}
export function livelihoodOf(s:GameState,p:Pawn) {
  const e=validLedger(s.economy)?s.economy:undefined, a=e?.accounts.find(x=>x.id===p.id);
  const counts=workCount(p), best=Math.max(...counts);
  const silver=a?.silver??0, earned=a?.earned??0;
  const poor=(!p.awayOnExpeditionId && p.food<30 && s.resources.meal<1 && s.resources.raw_food<1) ||
    ((a?.short??0)>=2 && silver<(e?.price||a?.missedPrice||1));
  const className=poor?'Hardship':silver>=6?'Independent':earned?'Wage earner':'Commons';
  return {className,poor,silver,earned,trade:best?work[counts.indexOf(best)][1]:'Settler'};
}

function start(s:GameState):FrontierLedger {
  const depots:Depot[]=[];
  for (const [i,kind] of (['outlander','guild','pirate'] as const).entries()) {
    const f=s.factions?.find(x=>x.kind===kind);
    if (!f) continue;
    const product=materials[i];
    const stock={wood:4,steel:4,stone:4};
    stock[product]=20+f.strength;
    depots.push({id:f.id,product,stock,silver:60+f.strength*6,short:0,flasks:0,cordial:0});
  }
  const roads:Road[]=[];
  for(const [i,a] of depots.entries()) for(const b of depots.slice(i+1))
    roads.push({a:a.id,b:b.id,trust:b.product==='stone'?-1:1,closedUntil:0,loads:0});
  // Keep a first landing live even when restored from an uninitialized snapshot.
  // Existing ledgers have no way to distinguish an untouched stall from a
  // deliberate closure, so their independent market requires a new choice.
  const fresh=!s.economy && s.day===1 && s.gameTime<5;
  return {version:1,hour:hour(s),day:s.day,accounts:residents(s).map(account),
    independent:freshMarket(fresh?'open':'off'),
    budget:0,wage:1,price:0,flask:0,cordial:0,depots,roads,news:[],receipts:[]};
}

const whole=(n:number)=>Number.isSafeInteger(n) && n>=0;
const named=(x:unknown)=>typeof x==='string' && x.length>0;
const history=(x:string[])=>Array.isArray(x) && x.length<=16 && x.every(named);

// Treat a damaged extension as an unstarted ledger. In particular, never
// synthesize a refund or apply a partially loaded production authorization.
function validLedger(e:FrontierLedger|undefined):e is FrontierLedger {
  return !!e && e.version===1 && whole(e.hour) && whole(e.day) &&
    whole(e.budget) && e.budget<=12 && [1,3].includes(e.wage) && [0,1,3].includes(e.price) &&
    whole(e.flask) && e.flask<=30 && whole(e.cordial) && e.cordial<=30 &&
    history(e.news) && history(e.receipts) &&
    (e.freight===undefined || (Array.isArray(e.freight) && e.freight.length<=6 &&
      e.freight.every(f=>f&&named(f.from)&&named(f.to)&&f.from!==f.to&&materials.includes(f.material)&&
        whole(f.amount)&&f.amount>0&&f.amount<=5&&whole(f.paid)&&whole(f.delay)&&f.delay<=7&&
        whole(f.departed)&&whole(f.arrival)&&f.arrival>f.departed&&f.arrival<=f.departed+23))) &&
    Array.isArray(e.accounts) && e.accounts.every(a=>a && named(a.id) &&
      whole(a.silver) && whole(a.earned) && whole(a.short) &&
      Array.isArray(a.seen) && a.seen.length===work.length && a.seen.every(whole)) &&
    (!e.batch || (['flask','cordial'].includes(e.batch.kind) && Array.isArray(e.batch.started) &&
      e.batch.started.every(x=>x && named(x.id) && whole(x.count)))) &&
    Array.isArray(e.depots) && e.depots.length<=3 && e.depots.every(d=>d && named(d.id) && materials.includes(d.product) &&
      whole(d.silver) && whole(d.short) && whole(d.flasks) && whole(d.cordial) &&
      materials.every(k=>whole(d.stock?.[k]) && d.stock[k]<=60)) &&
    Array.isArray(e.roads) && e.roads.length<=3 && e.roads.every(r=>r && named(r.a) && named(r.b) &&
      whole(r.closedUntil) && whole(r.loads) && Number.isSafeInteger(r.trust));
}
export function economyView(s:GameState):FrontierLedger {
  let e=s.economy;
  if(!validLedger(e))return start(s);
  if(!validMarket(e.independent))e={...e,independent:freshMarket('off')};
  // Malformed optional terms never invalidate a paid shipment or purse.
  if(e.standing!==undefined && !validOrder(e.standing)){
    const {standing,...safe}=e;
    return safe;
  }
  return e;
}
function note(s:GameState,text:string,foreign=false) {
  const list=foreign?s.economy!.news:s.economy!.receipts;
  list.unshift('D'+s.day+' · '+text);
  if (list.length>16) list.length=16;
}
function thought(s:GameState,p:Pawn,id:string,label:string,moodDelta:number) {
  const t={id,label,moodDelta,expiresAt:s.gameTime+SECONDS_PER_DAY*.75};
  const old=p.thoughts.find(x=>x.id===id);
  if(old) Object.assign(old,t);
  else p.thoughts.push(t);
}

function shifts(s:GameState,e:FrontierLedger,ordinary=false) {
  for(const p of s.pawns)if(p.dead)sealPay(s,e,p);
  const crew=residents(s);
  const next=crew.map(p=>e.accounts.find(a=>a.id===p.id)??account(p));
  e.accounts=next;
  const queue:{p:Pawn;a:Account;due:number}[]=[];
  const offers:Parameters<typeof licenseWork>[2]=[];
  // A workday already claimed by the colony cannot be sold a second time.
  // Cancelling a batch or withdrawing wages does not create a new shift.
  const m=e.independent;
  if(m && (e.budget || e.batch || (e.standing && permits.has(e.standing))))m.booked=s.day;
  for (const [i,p] of crew.entries()) {
    const a=next[i], now=workCount(p);
    const changes=now.map((v,j)=>Math.max(0,v-(a.seen[j]??v)));
    const due=changes.reduce((n,v)=>n+v,0);
    if(due && ordinary && m && m.mode!=='off' && m.booked!==s.day){
      const best=Math.max(...changes);
      offers.push({p,a,units:best,trade:work[changes.indexOf(best)][1]});
    }
    a.seen=now;
    if(due && e.budget>=e.wage) queue.push({p,a,due});
  }
  if(offers.length)licenseWork(s,e,offers);
  // Pay the lowest balance first, one piece per turn until this envelope runs out.
  while (queue.length && e.budget>=e.wage) {
    queue.sort((a,b)=>a.a.silver-b.a.silver);
    const {a,p}=queue[0];
    a.silver+=e.wage;
    a.earned+=e.wage;
    e.budget-=e.wage;
    if(--queue[0].due===0) queue.shift();
    note(s,p.name+' earned '+e.wage+' silver for completed work.');
  }
}

// A reservation labels stock in place. It cannot raise the stock ceiling,
// export the same bottle or authorize spending after a reload.
const sponsorship=new WeakMap<FrontierLedger,{day:number;count:number}>();
export function heldCordial(s:GameState,e:FrontierLedger) {
  const held=sponsorship.get(e);
  return held?.day===s.day?Math.min(e.cordial,held.count):0;
}
function stallLine(s:GameState) {
  return residents(s).filter(p=>availableForAssignment(s,p) && !p.drafted && p.bleeding<=0 &&
    p.mood<75 && !p.mentalBreakType && p.job.type!=='sleep')
    .sort((p,q)=>p.mood-q.mood);
}
export function stallPreview(s:GameState,e:FrontierLedger) {
  const held=heldCordial(s,e);
  const line=stallLine(s).flatMap(p=>{
    const a=e.accounts.find(x=>x.id===p.id);
    return a && a.lastDrink!==s.day?[{p,a}]:[];
  });
  const need=line.filter(({a})=>a.silver<(e.price||1));
  const guests=need.slice(0,held);
  let stock=e.cordial-guests.length;
  const missed=line.filter(({a})=>{
    if(!e.price || !stock || guests.some(x=>x.a===a))return false;
    if(a.silver<e.price)return true;
    stock--;
    return false;
  });
  return {held,guests,missed};
}
function serve(s:GameState,p:Pawn,a:Account,e:FrontierLedger) {
  e.cordial--;
  a.lastDrink=s.day;
  a.short=0;
  delete a.missedPrice;
  p.thoughts=p.thoughts.filter(t=>t.id!=='priced_out');
  thought(s,p,'cordial','Berry cordial at dusk',6);
}
function market(s:GameState,e:FrontierLedger) {
  const held=heldCordial(s,e);
  if(held){
    const {guests}=stallPreview(s,e);
    sponsorship.delete(e);
    for(const {p,a} of guests){
      serve(s,p,a,e);
      note(s,p.name+' received a sponsored cordial. No charge.');
    }
    const left=held-guests.length;
    if(left)note(s,'Returned '+left+' unused cordial to the stall.');
  }
  if (!e.price || !e.cordial) return;
  const line=stallLine(s);
  for (const p of line) {
    const a=e.accounts.find(x=>x.id===p.id);
    if (!a || a.lastDrink===s.day || !e.cordial) continue;
    a.lastDrink=s.day;
    if (a.silver<e.price) {
      a.short=Math.min(5,a.short+1);
      a.missedPrice=e.price;
      if (a.short>=2) thought(s,p,'priced_out','Priced out at the stall',-3);
      note(s,p.name+' could not afford cordial ('+a.silver+' of '+e.price+').');
      continue;
    }
    serve(s,p,a,e);
    spendMarkedPay(s,p.id,e.price);
    a.silver-=e.price;
    s.resources.silver+=e.price;
    note(s,p.name+' bought a cordial for '+e.price+' silver.');
  }
}

function labor(p:Pawn,kind:Product) {
  const a=p.lifeStats;
  return !a?0:kind==='flask'?a.structuresBuilt+a.tilesMined+a.mealsCooked:a.cropsHarvested+a.mealsCooked;
}
export function batchBlock(s:GameState,kind:Product,e=economyView(s)) {
  const r=s.resources;
  if (!(getColonyIndex(s).structureTiles.campfire??[]).some(t=>!t.fire && t.designation!=='deconstruct' && (t.structure?.hp??0)>0))
    return 'Needs a safe campfire.';
  if (kind==='flask') {
    if (e.flask>27) return 'Make space for 3 flasks.';
    if (!(r.stone>=4 && r.wood>=3)) return 'Needs 4 stone and 3 wood.';
  } else {
    if (e.cordial>27) return 'Make space for 3 bottles.';
    if (!(e.flask>=3 && pantry(s).berries>=2)) return 'Needs 3 flasks and 2 harvested berries.';
    if (r.raw_food<4) return 'Leave 2 raw food in reserve.';
    if (s.campLife?.arc && ['decide','deliver','cooking'].includes(s.campLife.arc.stage)) return 'Finish the promised supper first.';
  }
  return '';
}
// Saves contain the terms, never a live permit or banked labor. Reload,
// suspension and editing all require a fresh baseline of completed jobs.
type Terms={kind:Product; target:3|6|9; skill:0|5|9; limit:2|4|6};
type Standing=Terms & {remaining:number};
const permits=new WeakMap<Standing,Map<string,number[]>>();
function terms(t:Terms) {
  return t && ['flask','cordial'].includes(t.kind) && [3,6,9].includes(t.target) &&
    [0,5,9].includes(t.skill) && [2,4,6].includes(t.limit);
}
function validOrder(t:Standing) {
  return !!terms(t) && whole(t.remaining) && t.remaining<=t.limit;
}
function snapshot(s:GameState) {
  return new Map(residents(s).map(p=>[p.id,workCount(p).slice(0,4)]));
}
const skills=['construction','mining','cooking','growing'] as const;
function qualified(s:GameState,p:Pawn,kind:Product,min:number,counts?:number[]) {
  if(!availableForAssignment(s,p) || p.drafted || p.bleeding || p.mentalBreakType || p.food<25 || p.rest<20)return -1;
  const now=counts?workCount(p):[];
  const indices=kind==='flask'?[0,1,2]:[2,3];
  return indices.reduce((best,i)=>{
    const level=p.skills[skills[i]];
    if(level<min || (counts && !(now[i]>counts[i]))) return best;
    return Math.max(best,level);
  },-1);
}
function reason(s:GameState,e:FrontierLedger,t:Standing,kind:Product) {
  if(!t.remaining)return 'Batch limit reached. Set a new order to continue.';
  if(!permits.has(t))return 'On hold. Renew to use the remaining batches.';
  if(e.batch)return 'One-time order takes priority.';
  if(e[t.kind]+3>t.target)return 'Stock is high enough. Waiting for room for three.';
  if(kind!==t.kind && t.remaining<2)return 'One batch left. Supply three flasks first.';
  if(s.pendingRaidNegotiation || s.pawns.some(p=>!p.dead && !p.awayOnExpeditionId &&
      ((p.faction==='raider'||p.faction==='animal') && !p.downed && !p.fleeing ||
       p.faction==='colony' && (p.downed || p.bleeding>0))))return 'On hold during danger or urgent care.';
  const hazard=getColonyIndex(s);
  if(hazard.burningTiles.length)return 'Waiting for fires to be put out.';
  const blocked=batchBlock(s,kind,e);
  if(blocked)return blocked;
  const r=s.resources;
  const home=residents(s).filter(p=>!p.awayOnExpeditionId);
  const reserve=(k:'stone'|'wood'|'raw_food')=>s.activeQuest?.needType===k && s.activeQuest.expiresAt>s.gameTime?
    s.activeQuest.needAmount:0;
  if(t.kind==='cordial'){
    if(s.campLife?.arc && ['decide','deliver','cooking'].includes(s.campLife.arc.stage))return 'The promised supper comes first.';
    const o=s.kitchen?.order;
    if(o && r.meal<o.target)return 'Waiting for the kitchen order to be filled.';
    if(home.some(p=>p.job.type==='cook'))return 'Ingredients are in use at the kitchen.';
    if(pantry(s).berries<2)return 'Needs 2 harvested berries.';
    const raw=2*Math.max(1,home.length)+reserve('raw_food');
    if(r.raw_food<raw+2)return 'Keep '+raw+' raw food for residents and quests.';
  }
  if(kind==='flask'){
    let wood=reserve('wood')+Math.max(0,s.autonomy?.policy.reserve??10), stone=reserve('stone');
    for(const p of s.autonomy?.projects??[]) {
      if(p.paid || p.approvedAt==null || ['used','cancelled','operational'].includes(p.status)) continue;
      wood+=p.cost.wood;
      stone+=p.cost.stone??0;
    }
    for(const job of s.weaponOrders?.items??[])wood+=WEAPONS[job.weapon]?.craftCost?.wood??0;
    if(!(r.wood>=wood+3 && r.stone>=stone+4))return 'Protecting '+wood+' wood and '+stone+' stone for reserves and orders.';
  }
  return '';
}

export function standingStatus(s:GameState,e=economyView(s)) {
  const t=e.standing;
  if(!t)return;
  const kind=t.kind==='cordial' && e.flask<3?'flask':t.kind;
  const crew=residents(s).filter(p=>qualified(s,p,kind,t.skill)>=0);
  const blocked=reason(s,e,t,kind) || (!crew.length?'No qualifying workers available.':'');
  return {kind,blocked,active:permits.has(t),crew};
}

function automaticBatch(s:GameState,e:FrontierLedger) {
  const t=e.standing;
  if(!t)return;
  const before=permits.get(t);
  if(!before)return;
  permits.set(t,snapshot(s));
  const status=standingStatus(s,e);
  if(!status || status.blocked)return;
  const {kind,crew}=status;
  const [maker]=crew.map(p=>({p,score:qualified(s,p,kind,t.skill,before.get(p.id)??[])}))
    .filter(x=>x.score>=0).sort((a,b)=>b.score-a.score);
  if(!maker)return;
  produce(s,e,kind,maker.p);
  if(--t.remaining===0) {
    permits.delete(t);
    note(s,'Standing order complete. No batches left.');
  }
}

function workshop(s:GameState,e:FrontierLedger) {
  if(e.standing)automaticBatch(s,e);
  const job=e.batch;
  if (!job) return;
  const crew=residents(s);
  const artisan=crew.find(p=>availableForAssignment(s,p) && !p.drafted && !p.bleeding &&
    job.started.some(x=>x.id===p.id && labor(p,job.kind)>x.count));
  // A missing input or closed hearth cannot bank a prior work opportunity.
  job.started=crew.map(p=>({id:p.id,count:labor(p,job.kind)}));
  if (!artisan || batchBlock(s,job.kind,e)) return;
  produce(s,e,job.kind,artisan);
  delete e.batch;
}
function produce(s:GameState,e:FrontierLedger,kind:Product,artisan:Pawn){
  if (kind==='flask') {
    s.resources.stone-=4;
    s.resources.wood-=3;
    e.flask+=3;
    note(s,artisan.name+' fired 3 flasks from 4 stone and 3 wood.');
  } else {
    settleKitchen(s);
    s.resources.raw_food-=2;
    s.kitchen!.goods.berries-=2;
    s.kitchen!.raw=s.resources.raw_food;
    e.flask-=3;
    e.cordial+=3;
    note(s,artisan.name+' filled 3 flasks with cordial from 2 berries.');
  }
}

const faction = (s:GameState,id:string) => s.factions?.find(x=>x.id===id);
export const routeName = (s:GameState,id:string) => faction(s,id)?.name??'Unknown';
export function routeStatus(r:Road,day:number) {
  return r.closedUntil>day?'Embargo':r.trust>=4?'Compact':r.trust<0?'Strained':'Open';
}

// The buyer pays on dispatch. Only the shipment owns cargo in transit.
// Advance all due loads before the next day draws down each town's stock.
function receive(e:FrontierLedger) {
  if (!e.freight?.length) return;
  e.freight=e.freight.filter(f=>{
    if (f.arrival>e.hour) return true;
    const dest=e.depots.find(d=>d.id===f.to);
    if (dest) dest.stock[f.material]=Math.min(60,dest.stock[f.material]+f.amount);
    return false;
  });
}

function inTransit(e:FrontierLedger,id:string,k:Material) {
  return (e.freight??[]).reduce((n,f)=>n+Number(f.to===id&&f.material===k)*f.amount,0);
}

// The neighbouring towns have separate chests. They cannot spend colony goods.
// Weather and blockades change what is left on offer the following morning.
function abroad(s:GameState,e:FrontierLedger) {
  const towns=e.depots.filter(d=>faction(s,d.id));
  for (const d of towns) {
    const f=faction(s,d.id)!;
    const bad=s.weather.type==='heatwave'||s.weather.type==='cold_snap';
    const production=8+Math.floor(f.strength/2)+(d.flasks?2:0)-(bad?3:0);
    d.stock[d.product]=Math.min(60,d.stock[d.product]+production);
    d.short=0;
    for(const [i,k] of materials.entries()){
      const demand=2+((s.mapSeed??0)+s.day+i+f.strength)%3;
      d.short+=Math.max(0,demand-d.stock[k]);
      d.stock[k]=Math.max(0,d.stock[k]-demand);
    }
    if (d.cordial>0) {
      d.short=Math.max(0,d.short-2);
      d.cordial--;
    }
    if(d.flasks) d.flasks--;
  }
  // Rotate dispatch order so one buyer cannot always claim the last load.
  for(let i=0;i<e.roads.length;i++) {
    const r=e.roads[(i+s.day)%e.roads.length];
    const a=towns.find(d=>d.id===r.a), b=towns.find(d=>d.id===r.b);
    if(!a||!b || r.closedUntil>s.day) continue;
    const pair=routeName(s,r.a)+' ↔ '+routeName(s,r.b);
    if(r.closedUntil) {
      r.closedUntil=0;
      r.trust=-1;
      note(s,pair+' reopened a trial route.',true);
    }
    let moved=0,failed=0;
    for(const [from,to] of [[a,b],[b,a]]) {
      const k=from.product;
      if(to.stock[k]>=6) continue;
      const n=Math.min(5,Math.max(0,from.stock[k]-6));
      const cost=Math.ceil(n*BASE_UNIT_PRICES[k]*(r.trust>=4 ? .75 : 1));
      if(!n || to.silver<cost) {failed++;continue;}
      const delay=s.weather.type==='rain'?4:
        (s.weather.type==='heatwave'||s.weather.type==='cold_snap')?7:0;
      const duration=(k==='stone'?14:k==='steel'?10:8)+delay-(r.trust>=4?3:0);
      (e.freight??=[]).push({from:from.id,to:to.id,material:k,amount:n,paid:cost,
        departed:e.hour,arrival:e.hour+duration,delay});
      from.stock[k]-=n;
      to.silver-=cost;
      from.silver+=cost;
      moved++;
      r.loads++;
      note(s,routeName(s,to.id)+' paid '+cost+' silver for '+n+' '+k+' from '+routeName(s,from.id)+'.',true);
    }
    const was=r.trust;
    r.trust=Math.max(-5,Math.min(6,r.trust+(moved===2?2:moved?1:0)-failed*2));
    if(was<4 && r.trust>=4) note(s,pair+' signed a freight compact. Lower road fees.',true);
    if(r.trust<=-3) {
      r.closedUntil=s.day+3;
      note(s,pair+' suspended freight for three days after an unfilled order.',true);
    }
  }
}

export function stepEconomy(s:GameState) {
  if (s.gameOver||s.victory) return;
  const e=s.economy=economyView(s);
  if(e.hour>=hour(s)) return;
  const prev=e.hour;
  e.hour=hour(s);
  receive(e);
  if(s.day>e.day) {e.day=s.day;abroad(s,e);}
  shifts(s,e,true);
  stepPay(s);
  workshop(s,e);
  if(prev<(s.day-1)*24+18 && s.hour>=18){
    const reserved=heldCordial(s,e);
    market(s,e);
    if(!reserved && !e.price)visitMarket(s,e,thought);
  }
}

type Deal='buy'|'flask'|'cordial'|'relief';
export type EconomyAction =
  | {type:'fund';wage:1|3} | {type:'withdraw'} | {type:'grant';id:string}
  | {type:'price';price:0|1|3}
  | {type:'independent';mode:MarketMode}
  | {type:'invite'}
  | {type:'sponsor';count:1|2|3} | {type:'releaseSponsor'}
  | {type:'batch';kind:Product} | {type:'cancel'}
  | ({type:'standing'} & Terms) | {type:'hold'|'renew'|'endStanding'}
  | {type:'deal';id:string;deal:Deal;day:number;amount:number};

export function quotation(s:GameState,e:FrontierLedger,d:Depot) {
  const f=faction(s,d.id);
  const links=e.roads.filter(r=>r.a===d.id||r.b===d.id);
  const compact=links.some(r=>routeStatus(r,s.day)==='Compact');
  const closed=links.filter(r=>r.closedUntil>s.day);
  const trusted=(f?.goodwill??-100)>=25;
  // Settlements with a shortage pay a premium for priority road access.
  const congestion=Number(d.short>0&&!!e.freight?.some(f=>f.to===d.id));
  const fee=congestion+2*closed.length-(compact?1:0)-(trusted?2:0);
  const buy=Math.ceil(6*BASE_UNIT_PRICES[d.product]*1.4)+3+fee+Math.min(4,d.short);
  const flask=5+Number(!d.flasks)+Number(trusted);
  const cordial=5+Math.min(5,d.short)+Number(trusted)+Number(compact);
  const blocked=!f?'No contact.':d.visit===s.day?'Dispatch used today.':
    f.goodwill<0?'Trade refused. Relief still accepted.':
    closed.length===links.length && closed.length?'No open roads.':'';
  const relief=links.filter(r=>r.trust<0 || r.closedUntil>s.day)
    .sort((a,b)=>a.trust-b.trust)[0];
  return {buy,flask,cordial,relief,congestion,closed:closed.length,compact,trusted,blocked,
    canSend:!!f && d.visit!==s.day && s.resources.wood>=6 && d.stock.wood+inTransit(e,d.id,'wood')<=54};
}

function deal(s:GameState,e:FrontierLedger,x:Extract<EconomyAction,{type:'deal'}>) {
  const f=faction(s,x.id), d=e.depots.find(t=>t.id===x.id);
  if(!d||!f||x.day!==s.day||d.visit===s.day) return false;
  const q=quotation(s,e,d),k=x.deal;
  if(k==='relief') {
    if(!q.canSend || x.amount!==6 || d.stock.wood+inTransit(e,d.id,'wood')>54) return false;
    s.resources.wood-=6;
    d.stock.wood+=6;
    f.goodwill=Math.min(100,f.goodwill+8);
    if (q.relief) {
      q.relief.trust=Math.max(0,q.relief.trust+3);
      q.relief.closedUntil=0;
      note(s,routeName(s,q.relief.a)+' ↔ '+routeName(s,q.relief.b)+' accepted a new freight agreement.',true);
    }
    note(s,'Sent 6 wood to '+f.name+'. Goodwill now '+f.goodwill+'.');
  } else {
    if(q.blocked || !['buy','flask','cordial'].includes(k) || x.amount!==q[k]) return false;
    if(k==='buy') {
      if(!(s.resources.silver>=q.buy && d.stock[d.product]>=6)) return false;
      s.resources.silver-=q.buy;
      d.silver+=q.buy;
      d.stock[d.product]-=6;
      s.resources[d.product]+=6;
      note(s,'Bought 6 '+d.product+' from '+f.name+' for '+q.buy+' silver.');
    } else {
      if(!(e[k]>=1 && d.silver>=q[k]) || (k==='cordial' && e.cordial<=heldCordial(s,e))) return false;
      d.silver-=q[k];
      s.resources.silver+=q[k];
      e[k]--;
      if(k==='flask') d.flasks++;
      else d.cordial++;
      note(s,'Sold 1 '+k+' to '+f.name+' for '+q[k]+' silver.');
    }
    f.goodwill=Math.min(100,f.goodwill+2);
  }
  d.visit=s.day;
  return true;
}

export function economyAction(s:GameState,x:EconomyAction):boolean {
  if (s.gameOver || s.victory) return false;
  stepEconomy(s);
  const e=s.economy!;
  switch(x.type) {
    case 'fund':
      if(e.budget || ![1,3].includes(x.wage) || !(s.resources.silver>=12)) return false;
      // No retroactive payments for tasks finished before the vote.
      shifts(s,e);
      s.resources.silver-=12;
      e.budget=12;
      e.wage=x.wage;
      note(s,'Reserved 12 silver at '+e.wage+' per piece.');
      break;
    case 'withdraw':
      if(!(e.budget>0)) return false;
      shifts(s,e);
      note(s,'Returned '+e.budget+' unspent silver.');
      s.resources.silver+=e.budget;
      e.budget=0;
      break;
    case 'grant': {
      const p=residents(s).find(p=>p.id===x.id);
      const a=e.accounts.find(a=>a.id===x.id);
      if(!p||!a||p.awayOnExpeditionId||a.lastAid===s.day||!(s.resources.silver>=3))return false;
      s.resources.silver-=3;
      a.silver+=3;
      a.lastAid=s.day;
      note(s,p.name+' received 3 silver in relief.');
      break;
    }
    case 'sponsor':
      if(s.hour>=18 || heldCordial(s,e) || ![1,2,3].includes(x.count) || e.cordial<x.count)return false;
      sponsorship.set(e,{day:s.day,count:x.count});
      note(s,'Reserved '+x.count+' cordial for tonight.');
      break;
    case 'releaseSponsor':
      if(!heldCordial(s,e))return false;
      sponsorship.delete(e);
      note(s,'Released tonight’s cordial reservation.');
      break;
    case 'independent': {
      const m=e.independent!;
      if(!marketMode(x.mode)||m.mode===x.mode)return false;
      if(m.mode==='off' && !e.budget)shifts(s,e);
      m.mode=x.mode;
      note(s,x.mode==='off'?'Independent trade stopped.':x.mode==='fair'?'Only licensed merchants may trade.':'Independent trade open, including the black market.');
      break;
    }
    case 'invite':
      if(e.price || !e.independent?.manual || e.independent.mode==='off')return false;
      delete e.independent.manual;
      note(s,'Visiting sellers welcome again.');
      break;
    case 'price':
      if (![0,1,3].includes(x.price) || (e.price===x.price && (x.price || e.independent!.manual))) return false;
      e.independent!.manual=true;
      e.price=x.price;
      note(s,x.price?'Cordial posted at '+x.price+' silver per drink.':'Stall closed.');
      break;
    case 'standing': {
      if(e.standing || !terms(x))return false;
      const {kind,target,skill,limit}=x;
      e.standing={kind,target,skill,limit,remaining:limit};
      permits.set(e.standing,snapshot(s));
      note(s,'Standing order for '+kind+' stock up to '+target+'. Limit '+limit+' batches.');
      break;
    }
    case 'hold':
      if(!e.standing || !permits.delete(e.standing))return false;
      note(s,'Standing order on hold.');
      break;
    case 'renew':
      if(!e.standing || !e.standing.remaining || permits.has(e.standing))return false;
      permits.set(e.standing,snapshot(s));
      note(s,'Standing order renewed. '+e.standing.remaining+' batches left.');
      break;
    case 'endStanding':
      if(!e.standing)return false;
      permits.delete(e.standing);
      delete e.standing;
      note(s,'Standing order removed.');
      break;
    case 'batch':
      if(e.batch || !['flask','cordial'].includes(x.kind))return false;
      if(e.standing && permits.has(e.standing))permits.set(e.standing,snapshot(s));
      e.batch={kind:x.kind,started:residents(s).map(p=>({id:p.id,count:labor(p,x.kind)}))};
      note(s,'Ordered one batch of '+(x.kind==='flask'?'flasks':'cordial')+'.');
      break;
    case 'cancel':
      if(!e.batch)return false;
      if(e.standing && permits.has(e.standing))permits.set(e.standing,snapshot(s));
      delete e.batch;
      note(s,'Cancelled the batch. No materials spent.');
      break;
    case 'deal':return deal(s,e,x);
    default:return false;
  }
  if(e.independent && ['fund','batch','standing','renew'].includes(x.type))e.independent.booked=s.day;
  return true;
}

// ============================================================================
// Wave 8 (W8-E) + Wave 11: Bannerlord-Style Faction Craft & Supply Commissions
// Stored via module augmentation on GameState so FrontierLedger stays 100% intact.
// ============================================================================

export type CommissionDeliverable = 'steel' | 'wood' | 'stone' | 'medicine' | 'meal';
export type CommissionCraftedGood = 'flour' | 'tools';

export interface CommissionCraftedAlternative {
  good: CommissionCraftedGood;
  amountRequired: number;
  rewardSilver: number;
}

export interface FactionCommissionOrder {
  id: string;
  factionId: string;
  factionName: string;
  title: string;
  deliverable: CommissionDeliverable;
  amountRequired: number;
  craftedAlternative?: CommissionCraftedAlternative;
  rewardSilver: number;
  goodwillReward: number;
  favorReward: number;
  issuedDay: number;
  expiresDay: number;
  status: 'open' | 'fulfilled' | 'expired';
}

declare module '../types' {
  interface GameState {
    factionCommissions?: FactionCommissionOrder[];
  }
}

function pushCommissionWorldNews(s: GameState, line: string): void {
  if (!Array.isArray(s.worldNews)) s.worldNews = [];
  const trimmed = line.trim();
  if (!trimmed || s.worldNews[0] === trimmed) return;
  s.worldNews.unshift(trimmed);
  if (s.worldNews.length > 8) s.worldNews.length = 8;
}

function pruneFactionCommissions(s: GameState): void {
  const list = s.factionCommissions;
  if (!Array.isArray(list)) return;
  const open = list.filter((c) => c.status === 'open');
  const fulfilled = list.filter((c) => c.status === 'fulfilled').slice(-3);
  const expired = open.length === 0 ? list.filter((c) => c.status === 'expired').slice(-1) : [];
  s.factionCommissions = [...expired, ...fulfilled, ...open];
}

export function getActiveFactionCommissions(s: GameState): FactionCommissionOrder[] {
  const list = s.factionCommissions ?? [];
  for (const c of list) {
    if (c.status === 'open' && s.day > c.expiresDay) {
      c.status = 'expired';
    }
  }
  pruneFactionCommissions(s);
  return (s.factionCommissions ?? []).filter((c) => c.status === 'open');
}

/**
 * Generates a deterministic regional commission from a friendly/neutral faction
 * requesting honest colony materials/craft output (wood, stone, steel/tools, meal/flour,
 * or medicine) in exchange for fair zero-arbitrage silver + goodwill + +10 favorBalance.
 */
export function generateFactionCommission(
  s: GameState,
  preferredFactionId?: string
): FactionCommissionOrder | null {
  if (!s.factionCommissions) s.factionCommissions = [];
  const factions = (s.factions ?? []).filter(
    (f) => f.kind !== 'pirate' && f.kind !== 'mech' && f.goodwill >= -10
  );
  if (factions.length === 0) return null;

  const active = getActiveFactionCommissions(s);
  const openCountFor = (fid: string) => active.filter((c) => c.factionId === fid).length;

  let target =
    (preferredFactionId ? factions.find((f) => f.id === preferredFactionId) : undefined) ??
    factions[(s.day + (s.mapSeed ?? 0)) % factions.length];

  if (openCountFor(target.id) >= 2) {
    if (preferredFactionId) return null;
    const altTarget = factions.find((f) => openCountFor(f.id) < 2);
    if (!altTarget) return null;
    target = altTarget;
  }

  const templates: Array<{
    deliverable: CommissionDeliverable;
    amount: number;
    priceMult: number;
    title: string;
    craftedAlternative?: CommissionCraftedAlternative;
  }> = [
    {
      deliverable: 'steel',
      amount: 12,
      priceMult: 1.02,
      title: 'Tempered Frontier Blades & Carpenter Tools',
      // 10 tools costs 4 steel + 2 wood (~10.3 base) -> 12s strictly below trader buy rates (zero arbitrage)
      craftedAlternative: { good: 'tools', amountRequired: 10, rewardSilver: 12 },
    },
    {
      deliverable: 'medicine',
      amount: 3,
      priceMult: 1.05,
      title: 'Field Infirmary Tincture Crates',
    },
    {
      deliverable: 'meal',
      amount: 6,
      priceMult: 1.05,
      title: 'Caravan Provision Packs (Meals or Milled Flour)',
      // 6 flour costs 6-9 raw_food (18-27 base) -> 18s fair & zero arbitrage
      craftedAlternative: { good: 'flour', amountRequired: 6, rewardSilver: 18 },
    },
    {
      deliverable: 'wood',
      amount: 18,
      priceMult: 1.08,
      title: 'Seasoned Timber Wagon Beams',
    },
    {
      deliverable: 'stone',
      amount: 16,
      priceMult: 1.08,
      title: 'Cut Mason Watchtower Blocks',
    },
  ];
  const pick = templates[(s.day * 7 + (s.mapSeed ?? 13) + s.factionCommissions.length) % templates.length];
  const unitVal = BASE_UNIT_PRICES[pick.deliverable] ?? 2;
  // Fair artisan payout strictly below even 0.82x caravan/depot buy prices (zero arbitrage!)
  const rewardSilver = Math.max(12, Math.round(pick.amount * unitVal * pick.priceMult));

  const order: FactionCommissionOrder = {
    id: `comm_${s.day}_${target.id}_${s.factionCommissions.length + 1}`,
    factionId: target.id,
    factionName: target.name,
    title: pick.title,
    deliverable: pick.deliverable,
    amountRequired: pick.amount,
    ...(pick.craftedAlternative ? { craftedAlternative: { ...pick.craftedAlternative } } : {}),
    rewardSilver,
    goodwillReward: 6,
    favorReward: 10,
    issuedDay: s.day,
    expiresDay: s.day + 8,
    status: 'open',
  };
  s.factionCommissions.push(order);
  pruneFactionCommissions(s);
  return order;
}

/**
 * Organically posts 1 realistic Bannerlord-style Faction Commission on Day 4+
 * and every ~5 days while active commissions < 2. Strictly bounded & idempotent.
 */
export function stepFactionCommissionsDay(s: GameState): FactionCommissionOrder | null {
  if (s.gameOver || s.victory) return null;
  const active = getActiveFactionCommissions(s);
  if (s.day < 4) return null;
  if (active.length >= 2) return null;

  const list = s.factionCommissions ?? [];
  const lastIssuedDay = list.reduce((max, c) => Math.max(max, c.issuedDay ?? 0), 0);
  if (lastIssuedDay > 0 && s.day - lastIssuedDay < 5) return null;

  const friendly = (s.factions ?? []).filter(
    (f) => f.kind !== 'pirate' && f.kind !== 'mech' && f.goodwill >= -10
  );
  if (friendly.length === 0) return null;

  // Prefer a friendly faction that does not currently have an open commission for variety
  const openFactions = new Set(active.map((c) => c.factionId));
  const varied = friendly.filter((f) => !openFactions.has(f.id));
  const pool = varied.length > 0 ? varied : friendly;
  const pickFac = pool[(s.day + (s.mapSeed ?? 0) + list.length) % pool.length];

  const order = generateFactionCommission(s, pickFac.id);
  if (!order) return null;

  const altHint = order.craftedAlternative
    ? ` or ${order.craftedAlternative.amountRequired} ${order.craftedAlternative.good}`
    : '';
  pushCommissionWorldNews(
    s,
    `Day ${s.day}: [Commission] ${order.factionName} posted "${order.title}" (${order.amountRequired} ${order.deliverable}${altHint} → ${order.rewardSilver}s, +${order.favorReward} Favor).`
  );
  return order;
}

export function fulfillFactionCommission(
  s: GameState,
  commissionId: string,
  options?: { preferCrafted?: boolean }
): {
  ok: boolean;
  reason?: string;
  silverPaid: number;
  goodwillDelta: number;
  favorDelta: number;
  deliveredGood?: CommissionDeliverable | CommissionCraftedGood;
} {
  const list = s.factionCommissions ?? [];
  const order = list.find((c) => c.id === commissionId);
  if (!order) {
    return { ok: false, reason: 'commission_not_found', silverPaid: 0, goodwillDelta: 0, favorDelta: 0 };
  }
  if (order.status !== 'open') {
    return { ok: false, reason: `commission_${order.status}`, silverPaid: 0, goodwillDelta: 0, favorDelta: 0 };
  }
  if (s.day > order.expiresDay) {
    order.status = 'expired';
    return { ok: false, reason: 'commission_expired', silverPaid: 0, goodwillDelta: 0, favorDelta: 0 };
  }

  const havePrimary = s.resources[order.deliverable] ?? 0;
  const alt = order.craftedAlternative;
  const haveCrafted = alt ? (s.productionQueue?.[alt.good] ?? 0) : 0;
  const canPrimary = havePrimary >= order.amountRequired;
  const canCrafted = Boolean(alt && haveCrafted >= alt.amountRequired);

  const useCrafted = Boolean(
    alt && canCrafted && (options?.preferCrafted || !canPrimary)
  );

  if (!canPrimary && !useCrafted) {
    return { ok: false, reason: 'insufficient_deliverable', silverPaid: 0, goodwillDelta: 0, favorDelta: 0 };
  }

  let silverPaid = order.rewardSilver;
  let deliveredGood: CommissionDeliverable | CommissionCraftedGood = order.deliverable;
  let deliveredAmount = order.amountRequired;

  if (useCrafted && alt && s.productionQueue) {
    s.productionQueue[alt.good] = Math.max(0, haveCrafted - alt.amountRequired);
    silverPaid = alt.rewardSilver;
    deliveredGood = alt.good;
    deliveredAmount = alt.amountRequired;
  } else {
    s.resources[order.deliverable] = havePrimary - order.amountRequired;
  }

  s.resources.silver = (s.resources.silver ?? 0) + silverPaid;
  order.status = 'fulfilled';

  const f = faction(s, order.factionId);
  if (f) {
    f.goodwill = Math.min(100, f.goodwill + order.goodwillReward);
  }
  creditFactionCommissionFavor(
    s,
    order.factionId,
    order.favorReward,
    `Delivered commission "${order.title}" (${deliveredAmount} ${deliveredGood}) to ${order.factionName}.`
  );
  if (s.economy && validLedger(s.economy)) {
    note(
      s,
      `Fulfilled ${order.factionName} commission (${deliveredAmount} ${deliveredGood}) for ${silverPaid} silver.`
    );
  }
  pushCommissionWorldNews(
    s,
    `Day ${s.day}: [Commission] Delivered ${deliveredAmount} ${deliveredGood} to ${order.factionName} for ${silverPaid}s and +${order.favorReward} Favor.`
  );
  return {
    ok: true,
    silverPaid,
    goodwillDelta: order.goodwillReward,
    favorDelta: order.favorReward,
    deliveredGood,
  };
}

