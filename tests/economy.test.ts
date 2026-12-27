import { getColonyIndex } from '../src/game/colonyIndex';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState,generateStartingCrew } from '../src/game/mapGen';
import { gatherIngredient, pantry } from '../src/game/recipes';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, loadSaveSlot, saveCopy } from '../src/game/storage';
import type { GameState } from '../src/game/types';
import { heldCordial, stallPreview, standingStatus, batchBlock, economyAction, economyView, livelihoodOf, quotation, routeStatus, stepEconomy } from '../src/game/world/economy';

function setup(seed=92801) {
  const s=runWithClock({rng:seed,sequence:1e7,remainder:0},()=>createInitialGameState('Ledger test','temperate',
    'chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false));
  s.nextEventAt=1e6;
  s.autonomy!.policy.mode='manual';
  s.speed=1;
  s.resources.silver=60;
  s.resources.stone=16;
  s.resources.wood=32;
  return s;
}
function time(s:GameState,day:number,hour:number) {
  s.day=day;
  s.hour=hour;
  s.gameTime=((day-1)*24+hour-7.5)*5;
  stepEconomy(s);
}
function reload(s:GameState) {
  const saved=saveCopy(s);
  if (!saved.result.ok) throw Error('Could not save ledger');
  try {
    const copy=loadSaveSlot(saved.copy.colonyId!);
    if(!copy) throw Error('Could not load ledger');
    return copy;
  } finally { deleteSaveSlot(saved.copy.colonyId!); }
}
function total(s:GameState) {
  const e=s.economy!;
  return s.resources.silver+e.budget+e.accounts.reduce((n,a)=>n+a.silver,0)+e.depots.reduce((n,d)=>n+d.silver,0);
}
export function runEconomyTests(){
  let assertions=0;
  const check=(test:unknown,msg:string)=>{if(!test)throw Error('Economy · '+msg);assertions++;};
  let compacts=0, embargoes=0,loads=0;
  {
    const s=setup();
    stepEconomy(s);
    const e=s.economy!,d=e.depots[0], [a,b,c]=e.accounts;
    const crew=s.pawns.filter(p=>p.faction==='colony');
    for(const [i,p] of crew.entries()){
      p.job={type:'idle',label:'Waiting'};
      p.food=p.rest=75;
      p.mood=25+10*i;
      p.bleeding=0;
    }
    a.silver=3;
    b.short=1;
    e.cordial=2;
    const old=total(s);
    check(economyAction(s,{type:'price',price:3}) && stallPreview(s,e).missed[0].a===b,'preview price hardship');
    check(!economyAction(s,{type:'sponsor',count:3}),'overbooked stock');
    check(economyAction(s,{type:'sponsor',count:2}) && heldCordial(s,e)===2 && e.cordial===2,'hold labels existing stock');
    check(!economyAction(s,{type:'sponsor',count:1}),'duplicate hold');
    const offer={type:'deal',id:d.id,deal:'cordial',amount:quotation(s,e,d).cordial,day:1} as const;
    check(!economyAction(s,offer) && !d.visit && total(s)===old,'reserved drink exported');
    const copy=reload(s);
    check(heldCordial(copy,copy.economy!)===0 && copy.economy!.cordial===2,'reload authorized giveaway or lost stock');
    check(economyAction(s,{type:'releaseSponsor'}) && !heldCordial(s,e) && e.cordial===2,'release');
    check(economyAction(s,{type:'sponsor',count:1}) && stallPreview(s,e).guests[0].a===b,'priority to lowest mood priced out');
    time(s,1,18);
    check(e.cordial===0 && a.silver===0 && b.silver===0 && !b.short && total(s)===old && s.resources.silver===63,
      'sponsored before sales, independent purses, no money created');
    check(a.lastDrink===1 && b.lastDrink===1 && !c.lastDrink && !heldCordial(s,e),'two served once');
    check(crew[1].thoughts.some(t=>t.id==='cordial') && !crew[2].thoughts.some(t=>t.id==='cordial') &&
      e.receipts.some(x=>x.includes(crew[1].name+' received a sponsored cordial')),'real benefit and receipt only for recipient');
    e.cordial=3;
    check(!economyAction(s,{type:'sponsor',count:1}),'late reservation');
    time(s,2,7);
    economyAction(s,{type:'price',price:0});
    check(economyAction(s,{type:'sponsor',count:3}),'independent of paid sales');
    crew[0].awayOnExpeditionId='trip';
    crew[2].mood=90;
    time(s,2,18);
    check(e.cordial===2 && b.lastDrink===2 && a.lastDrink===1 && !c.lastDrink && !heldCordial(s,e) &&
      e.receipts.some(t=>t.includes('Returned 2 unused cordial')) && total(s)===old,'unused returned after re-evaluation');
    time(s,3,18);
    check(e.cordial===2 && b.lastDrink===2,'tonight did not expire');
  }
  const standing={type:'standing',kind:'flask',target:6,limit:4,skill:5} as const;
  {
    let s=setup();
    const p=s.pawns[0];
    p.food=p.rest=80;
    p.skills.mining=7;p.skills.cooking=3;
    p.lifeStats!.tilesMined+=6;
    check(economyAction(s,standing) && !economyAction(s,standing),'duplicate standing order');
    time(s,1,8);
    check(!s.economy!.flask,'retroactive work');
    p.lifeStats!.mealsCooked++;
    time(s,1,9);
    check(!s.economy!.flask,'borrowed skill from unrelated trade');
    p.lifeStats!.tilesMined++;
    time(s,1,10);
    check(s.economy!.flask===3 && s.economy!.standing?.remaining===3,'first firing');
    check(s.resources.stone===12 && s.resources.wood===29,'firing costs');
    s=reload(s);
    const a=s.pawns[0];
    a.lifeStats!.tilesMined++;
    time(s,1,11);
    check(!standingStatus(s)?.active && s.economy!.flask===3,'reloaded order retained authority');
    check(economyAction(s,{type:'renew'}) && !economyAction(s,{type:'renew'}),'renew once');
    time(s,1,12);
    check(s.economy!.flask===3,'renewal banked old work');
    a.lifeStats!.tilesMined+=5;
    time(s,1,13);
    check(s.economy!.flask===6 && s.economy!.standing?.remaining===2,'one batch per hour');
    a.lifeStats!.tilesMined++;
    time(s,1,14);
    check(s.economy!.flask===6 && standingStatus(s)?.blocked.includes('three'),'full stock');
    const e=s.economy!, d=e.depots[0];
    check(economyAction(s,{type:'deal',id:d.id,day:s.day,deal:'flask',amount:quotation(s,e,d).flask}),'manual sale');
    a.lifeStats!.tilesMined++;
    time(s,1,15);
    check(e.flask===5 && e.standing?.remaining===2,'refill would overshoot ceiling');
    e.flask-=2;
    a.lifeStats!.tilesMined++;
    time(s,1,16);
    check(e.flask===6 && e.standing?.remaining===1,'fresh demand restored production');
    check(economyAction(s,{type:'hold'}),'pause order');
    e.flask=3;
    a.lifeStats!.tilesMined++;
    time(s,1,17);
    check(e.flask===3 && economyAction(s,{type:'renew'}),'no use while held');
    a.lifeStats!.tilesMined++;
    time(s,1,18);
    check(!standingStatus(s)?.active && !e.standing?.remaining && !economyAction(s,{type:'renew'}),'cannot renew spent permit');
    check(economyAction(s,{type:'endStanding'}) && !e.standing,'clear finished order');
  }
  {
    const s=setup(), p=s.pawns[0];
    p.food=p.rest=80;
    p.skills.construction=p.skills.growing=9;
    s.resources.raw_food=12;
    check(economyAction(s,{...standing,kind:'cordial',limit:2}),'cordial order');
    p.lifeStats!.structuresBuilt++;
    time(s,1,8);
    check(!s.economy!.flask,'missing actual berries prevented early firing');
    gatherIngredient(s,'berries',3);gatherIngredient(s,'rice',1);
    s.kitchen!.order={menu:'berryCakes',target:24,paused:false};
    s.resources.meal=2;
    p.lifeStats!.structuresBuilt++;
    time(s,1,9);
    check(!s.economy!.flask && standingStatus(s)?.blocked.includes('kitchen'),'manual kitchen priority');
    delete s.kitchen!.order;
    p.lifeStats!.structuresBuilt++;
    time(s,1,10);
    check(s.economy!.flask===3 && s.economy!.standing?.remaining===1,'chain starts with missing flasks');
    p.lifeStats!.cropsHarvested++;
    time(s,1,11);
    check(!s.economy!.flask && s.economy!.cordial===3 && pantry(s).berries===1 && pantry(s).rice===1 && s.resources.raw_food===14,'chain paid in real harvested ingredients');
    check(!s.economy!.standing?.remaining && s.resources.silver===60 && !s.economy!.depots.some(d=>d.visit),'no automatic sale or extra charge');
  }
  {
    const s=setup(),p=s.pawns[0],q=s.pawns[1];
    p.food=p.rest=80;p.skills.mining=10;
    economyAction(s,standing);
    q.downed=true;
    p.lifeStats!.tilesMined++;
    time(s,1,8);
    check(standingStatus(s)?.blocked.includes('danger') && !s.economy!.flask,'danger gate');
    q.downed=false;
    time(s,1,9);
    check(!s.economy!.flask,'production resumed without fresh work');
    s.resources.wood=12;
    p.lifeStats!.tilesMined++;
    time(s,1,10);
    check(!s.economy!.flask && s.resources.wood===12,'wood reserve');
    s.resources.wood=24;
    p.drafted=true;
    p.lifeStats!.tilesMined++;
    time(s,1,11);
    check(!s.economy!.flask,'drafted worker');
    p.drafted=false;
    economyAction(s,{type:'batch',kind:'flask'});
    p.lifeStats!.tilesMined++;
    time(s,1,12);
    check(s.economy!.flask===3 && s.economy!.standing?.remaining===4,'manual order took precedence');
    time(s,1,13);
    check(s.economy!.flask===3,'manual completion reused by automation');
    check(economyAction(s,{type:'endStanding'}),'cancel running order');
    p.lifeStats!.tilesMined++;
    time(s,1,14);
    check(s.economy!.flask===3 && !s.economy!.standing,'cancelled permit triggered production');
    const e=s.economy!;
    e.standing={...standing,remaining:100};
    check(!standingStatus(s) && economyView(s).flask===3,'corrupt terms damaged unrelated stock');
    time(s,1,15);
    check(!s.economy!.standing && s.economy!.flask===3,'corrupt order not discarded');
  }

  {
    const s=setup(),rain=setup();
    stepEconomy(s);
    stepEconomy(rain);
    s.weather.type='clear';rain.weather.type='rain';
    time(s,2,0);time(rain,2,0);
    const f=s.economy!.freight![0];
    const wet=rain.economy!.freight!.find(c=>c.to===f.to&&c.from===f.from);
    check(!!wet && wet.arrival-f.arrival===4,'weather changes freight ETA');
    const stock=(g:GameState)=>g.economy!.depots.find(t=>t.id===f.to)!.stock[f.material];
    const n=stock(s),paid=total(s);
    const copy=reload(s);
    time(copy,2,f.arrival-25);
    check(stock(copy)===n&&total(copy)===paid,'undelivered stock not available after reload');
    time(copy,2,f.arrival-24);
    check(stock(copy)===n+f.amount && total(copy)===paid,'one arrival without a second payment');
    time(copy,2,23);
    check(!copy.economy!.freight!.length&&stock(copy)===n+f.amount,'no duplicate cargo');
    time(rain,2,f.arrival-24);
    check(stock(rain)===n,'rain leaves freight on the road');
  }
  {
    const s=setup();
    for (const partial of [{version:1},{version:1,accounts:{}},{...economyView(s),accounts:[null],budget:12},
      {...economyView(s),depots:[{id:'broken'}]},{...economyView(s),batch:{kind:'flask'}}]) {
      s.economy=partial as GameState['economy'];
      const before=JSON.stringify(s.economy);
      check(economyView(s).budget===0 && !livelihoodOf(s,s.pawns[0]).poor && JSON.stringify(s.economy)===before,
        'malformed ledger view mutated state or attempted payment');
      stepEconomy(s);
      check(s.economy?.accounts.length===3 && s.economy?.depots.length===3 && !s.economy?.batch && s.resources.silver===60,
        'invalid ledger must restart with no spending or refund');
    }
  }
  {
    const s=setup();
    const before=JSON.stringify(s);
    economyView(s);
    livelihoodOf(s,s.pawns[0]);
    check(JSON.stringify(s)===before,'reading the ledger mutated a legacy save');
    stepEconomy(s);
    const e=s.economy!;
    const start=total(s), colony=JSON.stringify([s.resources,s.factions,s.simulation,s.pawns]);
    for(let i=2;i<=121;i++){
      time(s,i,0);
      check(total(s)===start,'money created between towns');
      check(e.depots.every(d=>d.silver>=0 && Object.values(d.stock).every(n=>n>=0 && n<=60)),'negative or unbounded stock');
      compacts+=e.roads.filter(r=>routeStatus(r,s.day)==='Compact').length;
      embargoes+=e.roads.filter(r=>routeStatus(r,s.day)==='Embargo').length;
    }
    loads=e.roads.reduce((n,r)=>n+r.loads,0);
    check(loads>6 && compacts>0 && embargoes>0,'autonomous shipments, treaties and embargoes');
    check(e.news.length<=16 && !e.budget && !e.price && !e.batch,'bounded news and no opt-ins');
    check(JSON.stringify([s.resources,s.factions,s.simulation,s.pawns])===colony,'unauthorized treasury, relation, RNG or needs change');
  }
  {
    let s=setup();
    const p=s.pawns[0];
    p.lifeStats!.structuresBuilt=45;
    stepEconomy(s);
    const sum=total(s);
    p.lifeStats!.tilesMined++;
    check(economyAction(s,{type:'fund',wage:3}) && s.resources.silver===48,'fund envelope');
    check(!economyAction(s,{type:'fund',wage:1}),'overlapping payrolls');
    time(s,1,8);
    check(livelihoodOf(s,p).earned===0,'retroactive wages');
    p.lifeStats!.structuresBuilt+=2;
    time(s,1,9);
    check(livelihoodOf(s,p).className==='Independent' && livelihoodOf(s,p).trade==='Builder','work record and savings');
    check(s.economy!.budget===6 && total(s)===sum,'paid exactly two pieces');
    s=reload(s);
    stepEconomy(s);
    time(s,1,10);
    check(livelihoodOf(s,s.pawns[0]).earned===6 && s.economy!.budget===6,'repeat or reload duplicate');
    check(economyAction(s,{type:'withdraw'}) && s.resources.silver===54 && total(s)===sum,'refund remainder');
    check(!economyAction(s,{type:'withdraw'}),'second refund');
    check(economyAction(s,{type:'fund',wage:1}),'restart');
    s.pawns[0].lifeStats!.tilesMined+=20;
    s.pawns[1].lifeStats!.patientsTended++;
    time(s,1,11);
    check(s.economy!.budget===0 && livelihoodOf(s,s.pawns[1]).silver===1 && total(s)===sum,'hard cap and lowest balance first');
    s.resources.silver=11;
    check(!economyAction(s,{type:'fund',wage:1}),'funds missing');
  }
  {
    let s=setup();
    const p=s.pawns[0];
    s.resources.raw_food=18;
    const fire=getColonyIndex(s).structureTiles.campfire![0];
    check(economyAction(s,{type:'batch',kind:'flask'}),'queue first batch');
    check(!economyAction(s,{type:'batch',kind:'cordial'}),'overwrite batch');
    time(s,1,8);
    check(!s.economy!.flask && s.resources.stone===16,'no instant or unpaid output');
    fire.designation='deconstruct';
    p.lifeStats!.tilesMined++;
    time(s,1,9);
    fire.designation='none';
    time(s,1,10);
    check(!s.economy!.flask,'lost hearth cannot bank labor');
    p.lifeStats!.structuresBuilt++;
    time(s,1,11);
    check(s.economy!.flask===3 && s.resources.stone===12 && s.resources.wood===29 && !s.economy!.batch,'production costs');
    check(batchBlock(s,'cordial').includes('berries'),'generic food counted as berries');
    gatherIngredient(s,'berries',2);
    gatherIngredient(s,'rice',3);
    check(economyAction(s,{type:'batch',kind:'cordial'}),'second-stage order');
    s=reload(s);
    s.pawns[0].lifeStats!.cropsHarvested++;
    time(s,1,12);
    check(s.resources.raw_food===21 && pantry(s).berries===0 && pantry(s).rice===3,'food provenance');
    check(!s.economy!.flask && s.economy!.cordial===3,'flasks consumed once after reload');
    economyAction(s,{type:'batch',kind:'flask'});
    check(economyAction(s,{type:'cancel'}),'cancel');
    s.pawns[0].lifeStats!.mealsCooked++;
    time(s,1,13);
    check(s.resources.stone===12,'cancelled batch produced anyway');
    const sum=total(s), a=s.pawns[0], b=s.pawns[1];
    a.food=b.food=60;
    a.mood=b.mood=48;
    a.job=b.job={type:'idle',label:'Available'};
    s.pawns[2].awayOnExpeditionId='road';
    check(!economyAction(s,{type:'grant',id:s.pawns[2].id}),'absent recipient');
    check(economyAction(s,{type:'grant',id:a.id}) && !economyAction(s,{type:'grant',id:a.id}),'duplicate aid');
    check(economyAction(s,{type:'price',price:3}),'price set');
    time(s,1,18);
    check(s.economy!.cordial===2 && total(s)===sum && s.resources.silver===60,'purse sale settlement');
    check(a.thoughts.some(t=>t.id==='cordial' && t.moodDelta===6) && !b.thoughts.some(t=>t.id==='cordial'),'only paying diner comforted');
    check(!livelihoodOf(s,b).poor,'one failed purchase triggered hardship early');
    time(s,2,18);
    check(livelihoodOf(s,b).poor && b.thoughts.some(t=>t.id==='priced_out'),'repeated exclusion');
    check(economyAction(s,{type:'grant',id:b.id}) && !livelihoodOf(s,b).poor,'relief changes hardship');
    time(s,3,18);
    check(s.economy!.cordial===1 && !b.thoughts.some(t=>t.id==='priced_out') && total(s)===sum,'recovered access and balanced money');
  }
  {
    const s=setup();
    stepEconomy(s);
    const e=s.economy!, [a,b,c]=e.depots, sum=total(s);
    const amount=quotation(s,e,a).buy, wood=a.stock.wood;
    const x={type:'deal',deal:'buy',id:a.id,amount,day:1} as const;
    check(!economyAction(s,{...x,amount:0}) && !economyAction(s,{...x,day:0}),'stale price and day');
    check(economyAction(s,x) && !economyAction(s,x),'one delivery per day');
    check(a.stock.wood===wood-6 && s.resources.wood===38 && total(s)===sum,'two-sided import');
    check(!economyAction(s,{...x,id:c.id,amount:quotation(s,e,c).buy}),'hostile refusal');
    const link=e.roads.find(r=>r.b===c.id)!;
    link.trust=-4;
    link.closedUntil=4;
    check(economyAction(s,{...x,id:c.id,amount:6,deal:'relief'}) && s.resources.wood===32,'paid diplomacy');
    check(link.closedUntil===0 && link.trust>=0 && s.factions!.find(f=>f.id===c.id)!.goodwill===-57,'embargo ended');
    e.flask=1;
    const y={...x,id:b.id,amount:quotation(s,e,b).flask,deal:'flask'} as const;
    const old=b.silver;
    b.silver=0;
    check(!economyAction(s,y),'insolvent buyer refused');
    b.silver=old;
    check(economyAction(s,y) && !e.flask && b.flasks===1 && total(s)===sum,'export settlement');
    time(s,2,1);
    check(b.flasks===0,'buyer used imported tools');
    check(!economyAction(s,x),'stale offer reused on new day');
    a.silver=b.silver=c.silver=0;
    for(let day=3;day<=9;day++)time(s,day,0);
    check(e.roads.some(t=>t.closedUntil>0),'missed freight did not change relations');
  }
  {
    const s=setup();
    s.groundItems=[];
    s.resources.meal=0;
    s.resources.raw_food=26;
    s.pawns=s.pawns.filter(p=>p.faction==='colony');
    const p=s.pawns[0];
    for(const pawn of s.pawns) {
      pawn.food=pawn.rest=pawn.joy=95;
      for(const role of Object.keys(pawn.roles) as (keyof typeof p.roles)[]) {
        pawn.roles[role]=role==='cook';
        if(pawn.priorities)pawn.priorities[role]=role==='cook'?1:0;
      }
    }
    const fire=getColonyIndex(s).structureTiles.campfire![0];
    p.x=fire.x+.5;p.y=fire.y+1.5;
    economyAction(s,{type:'fund',wage:1});
    economyAction(s,{type:'batch',kind:'flask'});
    const sum=total(s);
    for(let i=0;i<750 && !s.economy!.flask;i++)stepSimulation(s,1/30);
    check(s.stats.mealsCooked>0 && s.economy!.flask===3,'natural labor did not fill order');
    check(s.economy!.accounts.some(a=>a.earned>0) && total(s)===sum,'natural payroll');
    const cooked=s.stats.mealsCooked;
    economyAction(s,{...standing,skill:0});
    for(let i=0;i<750 && s.economy!.flask<6;i++)stepSimulation(s,1/30);
    check(s.economy!.flask===6 && s.economy!.standing?.remaining===3 &&
      s.stats.mealsCooked>cooked && total(s)===sum,'natural repeat used fresh labor');
  }
  return {assertions,detail:'Sponsored cordial, standing orders, household wages, hardship, hearth chains, relief and '+loads+' autonomous loads over 120 days ('+compacts+' compact-days, '+embargoes+' embargo-days)'};
}
