import { availableForAssignment } from '../character/journey';
import { getColonyIndex } from '../colonyIndex';
import { BASE_UNIT_PRICES, SECONDS_PER_DAY } from '../constants';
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
  lastDrink?:number; lastAid?:number;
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
    ((a?.short??0)>=2 && silver<(e?.price||1));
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
  return {version:1,hour:hour(s),day:s.day,accounts:residents(s).map(account),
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
export function economyView(s:GameState) {
  return validLedger(s.economy)?s.economy:start(s);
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

function shifts(s:GameState,e:FrontierLedger) {
  const crew=residents(s);
  const next=crew.map(p=>e.accounts.find(a=>a.id===p.id)??account(p));
  e.accounts=next;
  const queue:{p:Pawn;a:Account;due:number}[]=[];
  for (const [i,p] of crew.entries()) {
    const a=next[i], now=workCount(p);
    const due=now.reduce((n,v,j)=>n+Math.max(0,v-(a.seen[j]??v)),0);
    a.seen=now;
    if(due && e.budget>=e.wage) queue.push({p,a,due});
  }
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

function market(s:GameState,e:FrontierLedger) {
  if (!e.price || !e.cordial) return;
  const line=residents(s).filter(p=>availableForAssignment(s,p) && !p.drafted && p.bleeding<=0 &&
    p.mood<75 && !p.mentalBreakType && p.job.type!=='sleep')
    .sort((p,q)=>p.mood-q.mood);
  for (const p of line) {
    const a=e.accounts.find(x=>x.id===p.id);
    if (!a || a.lastDrink===s.day || !e.cordial) continue;
    a.lastDrink=s.day;
    if (a.silver<e.price) {
      a.short=Math.min(5,a.short+1);
      if (a.short>=2) thought(s,p,'priced_out','Priced out at the stall',-3);
      note(s,p.name+' could not afford cordial ('+a.silver+' of '+e.price+').');
      continue;
    }
    e.cordial--;
    a.silver-=e.price;
    a.short=0;
    s.resources.silver+=e.price;
    p.thoughts=p.thoughts.filter(t=>t.id!=='priced_out');
    thought(s,p,'cordial','Berry cordial at dusk',6);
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
function workshop(s:GameState,e:FrontierLedger) {
  const job=e.batch;
  if (!job) return;
  const crew=residents(s);
  const artisan=crew.find(p=>availableForAssignment(s,p) && !p.drafted && !p.bleeding &&
    job.started.some(x=>x.id===p.id && labor(p,job.kind)>x.count));
  // A missing input or closed hearth cannot bank a prior work opportunity.
  job.started=crew.map(p=>({id:p.id,count:labor(p,job.kind)}));
  if (!artisan || batchBlock(s,job.kind,e)) return;
  if (job.kind==='flask') {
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
  delete e.batch;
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
  shifts(s,e);
  workshop(s,e);
  if(prev<(s.day-1)*24+18 && s.hour>=18) market(s,e);
}

type Deal='buy'|'flask'|'cordial'|'relief';
export type EconomyAction =
  | {type:'fund';wage:1|3} | {type:'withdraw'} | {type:'grant';id:string}
  | {type:'price';price:0|1|3}
  | {type:'batch';kind:Product} | {type:'cancel'}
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
      if(!(e[k]>=1 && d.silver>=q[k])) return false;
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
    case 'price':
      if (![0,1,3].includes(x.price) || e.price===x.price) return false;
      e.price=x.price;
      note(s,x.price?'Cordial posted at '+x.price+' silver per drink.':'Stall closed.');
      break;
    case 'batch':
      if(e.batch || !['flask','cordial'].includes(x.kind))return false;
      e.batch={kind:x.kind,started:residents(s).map(p=>({id:p.id,count:labor(p,x.kind)}))};
      note(s,'Ordered one batch of '+(x.kind==='flask'?'flasks':'cordial')+'.');
      break;
    case 'cancel':
      if(!e.batch)return false;
      delete e.batch;
      note(s,'Cancelled the batch. No materials spent.');
      break;
    case 'deal':return deal(s,e,x);
    default:return false;
  }
  return true;
}
