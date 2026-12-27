import { startHandsFree } from '../src/game/ai/living';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState } from '../src/game/types';
import { economyAction, economyView, livelihoodOf, stepEconomy } from '../src/game/world/economy';
import { visitorQuote } from '../src/game/world/ordinaryMarket';

function landing(){
  return createInitialGameState('First Roof','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
}
function fixture(){
  const s=landing();
  s.crashPods=[];s.weather.type='clear';
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  for(const [i,p] of s.pawns.entries()){
    Object.assign(p,{x:[30.5,31.5,42.5][i],y:20.5,mood:60-i*5,rest:80,food:80,
      mentalBreakUntil:0,bleeding:0,drafted:false,secretTrait:undefined,job:{type:'idle',label:'Waiting'}});
  }
  s.relationships={};
  stepEconomy(s);
  const e=s.economy!,m=e.independent!,[p,q,r]=s.pawns;
  return {s,e,m,p,q,r};
}
function reload(s:GameState){
  const raw=JSON.parse(exportCurrentProgress(s));
  raw.tiles=decodeTiles(raw.encodedTiles);
  return migrateGameState(raw);
}
function time(s:GameState,d:number,h:number){
  s.day=d;s.hour=h;s.gameTime=((d-1)*24+h-7.5)*5;
  stepEconomy(s);
}
function money(s:GameState){
  const e=s.economy!;
  return e.budget+s.resources.silver+[...e.depots,...e.accounts].reduce((n,v)=>n+v.silver,0);
}
export function runOrdinaryMarketTests(){
  let assertions=0;
  const check=(ok:unknown,msg:string)=>{if(!ok)throw Error('Independent trade · '+msg);assertions++};
  return runWithClock({rng:91701,sequence:1e7,remainder:0},()=>{
    {
      const s=landing();
      s.speed=3;
      check(startHandsFree(s),'first roof mandate');
      for(let i=0;s.day===1 && s.hour<19 && i<800;i++)stepSimulation(s,1/30);
      const m=s.economy?.independent;
      check(m?.mode==='open' && m.paid && m.sales,'natural work and tea without a player order');
      check(s.campNews?.entries.some(n=>n.category==='market') &&
        s.living?.events.some(n=>n.action==='marketSale'),'public bulletin and watch');
    }
    {
      const {s,e,m,p,q,r}=fixture();
      const cash=money(s), supplies=JSON.stringify(s.resources);
      const stock=structuredClone(e.depots);
      time(s,1,8);
      check(m.mode==='open' && !m.paid && !m.sales,'no gift on landing');
      p.lifeStats!.tilesMined++;
      time(s,1,9);
      const bid=visitorQuote(s,e)!;
      const old=stock.find(d=>d.id===bid.d.id)!;
      check(bid.price===2 && bid.d.silver===old.silver-3 && e.accounts[0].silver===3 &&
        bid.d.stock.stone===old.stock.stone-1 && bid.d.stock.wood===old.stock.wood-1 && bid.d.flasks===1,
        'real chest, labor, materials and tool');
      p.lifeStats!.tilesMined+=10;
      time(s,1,10);
      check(m.paid===3 && !e.budget && !e.price && !e.cordial,'one bid per workday');
      const copy=reload(s);
      time(copy,1,11);
      check(copy.economy!.independent?.paid===3 && money(copy)===cash,'reload duplicated contract');
      const prev=bid.road.trust;
      time(s,1,18);time(s,1,18);
      check(m.sales===1 && m.missed===2 && e.accounts[0].silver===1 && bid.d.silver===old.silver-1 &&
        bid.d.stock.wood===old.stock.wood-2 && bid.road.trust===prev+1,'one tea, two credible misses');
      check(p.thoughts.some(t=>t.id==='market_tea') && !q.thoughts.some(t=>t.id==='market_tea') &&
        !livelihoodOf(s,q).poor,'only a paid serving helps');
      check(!e.depots.some(d=>d.visit) && money(s)===cash && JSON.stringify(s.resources)===supplies,'no use of player goods or dispatch');
      time(s,2,0);time(s,2,14);p.lifeStats!.mealsCooked++;
      time(s,2,15);
      check(!m.black && m.visitor!==bid.d.id,'fresh supplier, no secret contact');
      time(s,2,18);
      check(livelihoodOf(s,q).poor && !!q.memories?.some(v=>v.otherId===p.id && v.opinionDelta===-4) &&
        !r.memories?.some(v=>v.otherId===p.id && v.opinionDelta===-4),'hardship for two misses, resentment only in sight');
      check(economyAction(s,{type:'grant',id:q.id}) && !livelihoodOf(s,q).poor && money(s)===cash,'direct relief');
    }
    {
      const {s,e,m,p,q}=fixture();
      q.secretTrait={id:'smuggler_contact',label:'Contact',revealed:false};
      const cash=money(s);
      p.lifeStats!.structuresBuilt++;
      time(s,1,9);time(s,1,18);
      check(!m.black,'contacts alone do not trigger smuggling');
      time(s,2,0);time(s,2,14);p.lifeStats!.tilesMined++;
      const vigil=reload(s);
      vigil.protection={version:1,serial:0,next:0,hour:0,cases:[],remembered:[],
        vigil:{speaker:p.id,lost:'friend',began:s.gameTime,work:0}};
      time(vigil,2,15);
      check(vigil.economy!.independent?.paid===6 && !vigil.economy!.independent?.black,
        'mourner declines a smuggling offer but can still work');
      time(s,2,15);
      const bid=visitorQuote(s,e)!;
      check(bid.black && bid.price===1 && m.paid===7 && m.black===1,'shortfall and local contact bring higher bid');
      const copy=reload(s);
      check(economyAction(copy,{type:'independent',mode:'fair'}) && !visitorQuote(copy,copy.economy!), 'cancel shadow sales at dusk');
      time(copy,2,18);
      check(copy.economy!.independent?.sales===1 && money(copy)===cash,'no replacement charge');
      const prior=bid.road.trust;
      time(s,2,18);
      check(bid.road.trust===prior-2 && m.black===2 && money(s)===cash,'one smuggling penalty per evening');
      const saved=reload(s);
      time(saved,2,19);
      check(saved.economy!.independent?.black===2 && money(saved)===cash,'no repeat trading after migration');
    }
    {
      const {s,e,m,p}=fixture();
      check(economyAction(s,{type:'independent',mode:'off'}),'pause private work');
      p.lifeStats!.structuresBuilt+=2;
      check(economyAction(s,{type:'independent',mode:'fair'}),'opt back in');
      time(s,1,9);
      check(!m.paid,'no back pay while off');
      p.lifeStats!.tilesMined++;
      time(s,1,10);
      check(!!visitorQuote(s,e) && economyAction(s,{type:'price',price:0}) && !visitorQuote(s,e),'explicit closure respected');
      const copy=reload(s);
      time(copy,1,18);
      check(!copy.economy!.independent?.sales && !copy.economy!.independent?.missed,'closed after reload');
      check(economyAction(s,{type:'invite'}) && !!visitorQuote(s,e),'explicit reopening');
      check(economyAction(s,{type:'price',price:3}) && !economyAction(s,{type:'invite'}),'player price overrides visiting sellers');
      time(s,1,18);check(!m.sales && e.price===3,'no personal sales through empty public stall');
    }
    {
      const {s,e,m,p,q,r}=fixture();
      q.job={type:'sleep',label:'Sleeping'};
      r.awayOnExpeditionId='trip';
      p.lifeStats!.tilesMined++;
      time(s,1,9);
      const {d}=visitorQuote(s,e)!;
      const sold=reload(s);
      sold.economy!.depots.find(v=>v.id===d.id)!.stock.wood=0;
      time(sold,1,18);
      check(!sold.economy!.independent?.sales && !sold.economy!.independent?.missed,'no stock, no purchases or exclusion');
      time(s,1,18);
      check(m.sales===1 && !m.missed && !e.accounts[1].short && !e.accounts[2].short,
        'no pressure on sleepers or travellers');
    }
    {
      const {s,e,p}=fixture();
      economyAction(s,{type:'independent',mode:'off'});
      check(economyAction(s,{type:'fund',wage:3}),'reserve public payroll');
      p.lifeStats!.tilesMined++;
      check(economyAction(s,{type:'independent',mode:'open'}) && e.budget===12 &&
        !e.accounts[0].silver,'switching market does not touch current payroll');
      time(s,1,9);
      check(e.budget===9 && !e.independent?.paid && e.accounts[0].silver===3,'single public payment at scheduled hour');
    }
    for(const reason of ['insolvent','empty','embargo','asleep','away','budget','order']){
      const {s,e,m,p}=fixture();
      if(reason==='insolvent')for(const d of e.depots)d.silver=0;
      if(reason==='empty')for(const d of e.depots)d.stock.wood=0;
      if(reason==='embargo')for(const r of e.roads)r.closedUntil=4;
      if(reason==='asleep')p.job={type:'sleep',label:'Sleeping'};
      if(reason==='away')p.awayOnExpeditionId='trip';
      if(reason==='budget')economyAction(s,{type:'fund',wage:3});
      if(reason==='order')economyAction(s,{type:'batch',kind:'flask'});
      const cash=money(s);
      p.lifeStats!.mealsCooked++;time(s,1,10);time(s,1,18);
      check(!m.paid && !m.missed && !m.sales && money(s)===cash,'blocked without private side effects · '+reason);
    }
    {
      const {s,e,p}=fixture();
      delete e.independent;
      p.lifeStats!.mealsCooked++;
      time(s,1,9);
      check(s.economy!.independent?.mode==='off' && !s.economy!.accounts[0].silver,'legacy ledgers preserve manual ownership');
      s.economy!.independent!.events=[null as never];
      check(economyView(s).independent?.mode==='off' && s.economy!.independent!.events[0]===null,'safe read of malformed history');
      time(s,1,10);
      check(!s.economy!.independent!.events.length && s.economy!.independent!.mode==='off','invalid history discarded safely');
    }
    return {assertions,detail:'Private wages, merchant stock, hardship, contacts, route trust, opt-out and legacy saves'};
  });
}
