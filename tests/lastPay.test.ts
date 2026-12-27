import { startBurial, stepBurial } from '../src/game/ai/burial';
import { markGridDirty } from '../src/game/colonyIndex';
import { applyDamageToPawn } from '../src/game/engine';
import { createInitialGameState,generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { adjustRelation,getRelation } from '../src/game/social/social';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState,Pawn } from '../src/game/types';
import { economyAction,stepEconomy } from '../src/game/world/economy';
import { collectPay,payCases,sealPay,settlePay,stepPay } from '../src/game/world/lastPay';

function hour(s:GameState,h:number){
  s.hour=h;
  s.gameTime=(h-7.5)*5;
  stepEconomy(s);
}
function reload(s:GameState){
  const raw=JSON.parse(exportCurrentProgress(s));
  raw.tiles=decodeTiles(raw.encodedTiles);
  return migrateGameState(raw);
}
function account(s:GameState,p:Pawn){
  const a=s.economy!.accounts.find(x=>x.id===p.id);
  if(!a) throw Error('Missing account for '+p.name);
  return a;
}
function total(s:GameState){
  const e=s.economy!;
  // A stolen purse is already counted in its holder's account.
  const transit=s.pawns.reduce((n,p)=>n+(p.lastPay && ['sealed','carried'].includes(p.lastPay.state)?p.lastPay.amount:0),0);
  return transit+s.resources.silver+e.budget+e.accounts.reduce((n,a)=>n+a.silver,0);
}
function camp(pieces=2){
  const s=createInitialGameState('Wages','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.crashPods=[];s.groundItems=[];s.relationships={};
  s.resources.silver=60;s.speed=1;
  const [body,porter,heir]=s.pawns;
  const witness={...structuredClone(heir),id:'watcher',name:'Eli'};
  s.pawns.push(witness);
  for(const [i,p] of s.pawns.entries()) Object.assign(p,{
    x:[30.5,29.5,42.5,33.5][i],y:16.5,food:90,rest:90,mood:85,
    familyIds:[],owedLifeTo:undefined,memories:[],mentalBreakUntil:0,
    job:{type:'idle',label:'Idle'},path:[],drafted:false,bleeding:0
  });
  for(const row of s.tiles) for(const t of row)Object.assign(t,{
    terrain:'grass',natural:'none',zone:'none',structure:null,blueprint:null,designation:'none',fire:0
  });
  s.tiles[16][32].structure={type:'grave',hp:140,maxHp:140};
  markGridDirty(s);
  body.owedLifeTo=heir.id;
  body.familyIds=[porter.id];
  stepEconomy(s);
  if(pieces){
    economyAction(s,{type:'fund',wage:3});
    body.lifeStats!.tilesMined+=pieces;
    hour(s,9);
    economyAction(s,{type:'withdraw'});
  }
  return {s,body,porter,heir,witness};
}
function bury(s:GameState,body:Pawn,porter:Pawn) {
  if(!startBurial(s,porter)||porter.job.targetId!==body.id)throw Error('Last pay · no physical burial');
  for(let i=0;i<900 && !body.buried;i++)stepBurial(s,porter,1/30);
  if(!body.buried)throw Error('Last pay · burial stalled');
}
function temptation(s:GameState,p:Pawn,q:Pawn){
  account(s,p).short=2;
  adjustRelation(s,p.id,q.id,-12);
  economyAction(s,{type:'price',price:3});
}
const memory=(p:Pawn,id:string)=>(p.memories??[]).filter(m=>m.eventId===id);
export function runLastPayTests(){
  let assertions=0;
  const check=(ok:unknown,label:string)=>{if(!ok)throw Error('Last pay · '+label);assertions++};
  return runWithClock({rng:9100,sequence:1e7,remainder:0},()=>{
    {
      const {s,body,porter,heir}=camp();
      check(account(s,body).silver===6 && total(s)===60,'earned, unspent wages');
      sealPay(s,s.economy!,body);
      check(!body.lastPay,'living resident cannot be sealed');
      applyDamageToPawn(s,body,500,false);
      hour(s,10);
      check(body.dead && body.lastPay?.state==='sealed' && body.lastPay.amount===6 && total(s)===60,'transfer during payroll cleanup');
      check(body.lastPay?.heir===heir.id && !s.economy!.accounts.some(a=>a.id===body.id),'life debt outranks family');
      collectPay(s,body,porter);
      check(body.lastPay?.state==='sealed','unburied wages cannot be collected');
      bury(s,body,porter);
      check(body.lastPay?.state==='carried' && body.lastPay.porter===porter.id && !account(s,porter).silver,'carriage is not a credit');
      const copy=reload(s),[d,p,q]=copy.pawns;
      stepPay(copy);
      check(d.lastPay?.state==='carried' && !account(copy,q).silver && total(copy)===60,'no remote transfer after reload');
      q.x=p.x+1;
      q.job={type:'sleep',label:'Resting'};
      stepPay(copy);
      check(!account(copy,q).silver,'sleeping heir');
      q.job={type:'idle',label:'Available'};
      hour(copy,11);
      check(d.lastPay?.state==='delivered' && account(copy,q).silver===6 && total(copy)===60,'handoff through hourly hook');
      stepPay(copy);collectPay(copy,d,p);sealPay(copy,copy.economy!,d);
      check(memory(q,'last-pay-'+d.id).length===1 && getRelation(copy,q.id,p.id).opinion===8,'single receipt and gratitude');
      const again=reload(copy);
      hour(again,12);
      check(total(again)===60 && account(again,again.pawns[2]).silver===6,'reloaded delivery duplicated wages');
    }
    {
      const {s,body,porter}=camp();
      delete body.owedLifeTo;
      applyDamageToPawn(s,body,500,false);
      bury(s,body,porter);
      check(body.lastPay?.state==='delivered' && body.lastPay.basis==='family' &&
        !account(s,body).silver && account(s,porter).silver===6,'family gravedigger before payroll');
      hour(s,10);
      check(total(s)===60 && memory(porter,'last-pay-'+body.id)[0]?.otherId===body.id,'direct receipt after cleanup');
    }
    for(const reason of ['away','sleep','wall','distance','drafted'] as const){
      const {s,body,porter,heir,witness}=camp();
      temptation(s,porter,heir);
      if(reason==='away')witness.awayOnExpeditionId='road';
      if(reason==='sleep')witness.job={type:'sleep',label:'Asleep'};
      if(reason==='distance')witness.x=22.5;
      if(reason==='drafted')witness.drafted=true;
      if(reason==='wall'){
        witness.x=34.5;
        s.tiles[16][33].structure={type:'stone_wall',hp:200,maxHp:200};
        markGridDirty(s);
      }
      applyDamageToPawn(s,body,500,false);
      bury(s,body,porter);
      check(body.lastPay?.state==='hidden' && !body.lastPay.witness,'ineligible witness '+reason);
      heir.x=porter.x+1;
      stepPay(s);
      check(!settlePay(s,body.id,'return') && !memory(heir,'seen-pay-'+body.id).length && total(s)===60,'no retroactive discovery '+reason);
    }
    {
      const {s,body,porter,heir,witness}=camp();
      temptation(s,porter,heir);
      applyDamageToPawn(s,body,500,false);
      bury(s,body,porter);
      check(body.lastPay?.state==='hidden' && body.lastPay.witness===witness.id && account(s,porter).silver===6,'physical theft');
      stepPay(s);
      check(!memory(heir,'seen-pay-'+body.id).length && !payCases(s)[0].recoverable,'witness cannot report from across camp');
      const copy=reload(s),[d,p,q,w]=copy.pawns;
      w.x=q.x-1;
      w.job={type:'sleep',label:'Sleeping'};
      stepPay(copy);
      check(d.lastPay?.state==='hidden','witness must be awake');
      w.job={type:'idle',label:'Talking'};
      stepPay(copy);stepPay(copy);
      check(d.lastPay?.state==='reported' && payCases(copy)[0]?.recoverable===6 &&
        getRelation(copy,q.id,p.id).opinion===-15 && memory(q,'seen-pay-'+d.id).length===1,'one report after meeting');
      copy.economy!.cordial=1;
      p.mood=35;
      hour(copy,18);
      check(copy.resources.silver===57 && account(copy,p).silver===3 && payCases(copy)[0].recoverable===3,'actual stall spend reduced claim');
      economyAction(copy,{type:'fund',wage:3});
      p.lifeStats!.tilesMined++;
      hour(copy,19);
      check(account(copy,p).silver===6 && payCases(copy)[0].recoverable===3,'fresh earnings immune');
      check(settlePay(copy,d.id,'return') && account(copy,p).silver===3 && account(copy,q).silver===3 && total(copy)===60,'only unspent money returned');
      check(!settlePay(copy,d.id,'return') && !settlePay(copy,d.id,'forgive') &&
        getRelation(copy,q.id,p.id).opinion===-10 && memory(q,'settle-pay-'+d.id).length===1,'one settlement');
    }
    {
      const {s,body,porter,heir}=camp(1);
      temptation(s,porter,heir);
      heir.x=35.5;
      applyDamageToPawn(s,body,500,false);
      bury(s,body,porter);
      check(body.lastPay?.state==='reported' && body.lastPay.witness===heir.id,'direct eyewitness');
      s.economy!.cordial=1;porter.mood=30;
      hour(s,18);
      check(!payCases(s)[0].recoverable && !settlePay(s,body.id,'return'),'spent purse cannot be recovered');
      check(settlePay(s,body.id,'forgive') && total(s)===60 && !account(s,heir).silver &&
        getRelation(s,heir.id,porter.id).opinion===-5,'forgiveness cannot mint silver');
    }
    {
      const {s,body,porter}=camp(0);
      applyDamageToPawn(s,body,500,false);
      bury(s,body,porter);
      check(!body.lastPay && !payCases(s).length,'empty wages');
      delete s.economy;
      const copy=reload(s);
      stepEconomy(copy);hour(copy,10);
      check(total(copy)===60 && !payCases(copy).length,'legacy graves are not new wages');
    }
    for(const direct of [false,true]){
      const {s,body,porter,heir}=camp();
      // A new joiner can finish a burial before the next payroll update.
      s.economy!.accounts=s.economy!.accounts.filter(a=>a.id!==porter.id);
      if(direct)body.owedLifeTo=porter.id;
      applyDamageToPawn(s,body,500,false);
      bury(s,body,porter);
      check(body.lastPay?.state==='carried' && total(s)===60,'new bearer before first account');
      heir.x=porter.x+1;
      hour(s,10);
      check(body.lastPay?.state==='delivered' && account(s,direct?porter:heir).silver===6 &&
        account(s,direct?heir:porter).silver===0 && total(s)===60,'delivery after first payroll');
    }
    for(const direct of [false,true]){
      const {s,body,porter,heir,witness}=camp();
      applyDamageToPawn(s,body,500,false);
      bury(s,body,porter);
      applyDamageToPawn(s,porter,500,false);
      hour(s,10);
      check(body.lastPay?.state==='carried' && !porter.lastPay && total(s)===60,'purse survives courier');
      s.tiles[17][32].structure={type:'grave',hp:140,maxHp:140};
      markGridDirty(s);
      const bearer=direct?heir:witness;
      bury(s,porter,bearer);
      check(body.lastPay?.porter===bearer.id && body.lastPay.state===(direct?'delivered':'carried') &&
        account(s,heir).silver===(direct?6:0),'successor takes custody at second burial');
      if(!direct){heir.x=bearer.x+1;heir.y=bearer.y;}
      stepPay(s);stepPay(s);
      check(account(s,heir).silver===6 && total(s)===60 && memory(heir,'last-pay-'+body.id).length===1,
        'single delivery by successor');
    }
    for(const reason of ['life debt','can afford','no grudge','one miss']){
      const {s,body,porter,heir}=camp();
      temptation(s,porter,heir);
      if(reason==='life debt')porter.owedLifeTo=heir.id;
      if(reason==='can afford')economyAction(s,{type:'grant',id:porter.id});
      if(reason==='no grudge')adjustRelation(s,porter.id,heir.id,12);
      if(reason==='one miss')account(s,porter).short=1;
      applyDamageToPawn(s,body,500,false);
      bury(s,body,porter);
      check(body.lastPay?.state==='carried' && total(s)===60,'honest despite temptation · '+reason);
    }
    return {assertions,detail:'Earned purses, burial, direct handoffs, local witnesses and restitution'};
  });
}
