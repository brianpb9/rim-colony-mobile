import { chooseUtilityJob } from '../src/game/ai/utility';
import { getColonyIndex,markGridDirty } from '../src/game/colonyIndex';
import { applyDamageToPawn, spendResources, stepSimulation } from '../src/game/engine';
import { createInitialGameState,generateStartingCrew } from '../src/game/mapGen';
import { gatherIngredient,kitchenPlan,pantry,recipes,setKitchenOrder, type Dish, type Menu } from '../src/game/recipes';
import { runWithClock } from '../src/game/simulation';
import { saveCopy,loadSaveSlot,deleteSaveSlot } from '../src/game/storage';
import type {GameState} from '../src/game/types';

function setup() {
  const s=runWithClock({rng:92801,sequence:1e7,remainder:0},()=>createInitialGameState('Kitchen test','temperate',
    'chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false));
  s.nextEventAt=1e6;
  s.autonomy!.policy.mode='manual';
  s.speed=1;
  s.resources.meal=s.resources.raw_food=0;
  const p=s.pawns.find(q=>q.faction==='colony')!;
  s.pawns=[p];s.groundItems=[];
  p.x=s.width/2+.5;p.y=s.height/2+1.5;
  p.job={type:'idle',label:'Available'};p.path=[];
  p.food=p.rest=p.joy=92;
  for (const role of Object.keys(p.roles) as (keyof typeof p.roles)[]) {
    p.roles[role]=role==='cook';
    if (p.priorities) p.priorities[role]=role==='cook'?1:0;
  }
  return s;
}
function order(s:GameState,menu:Menu,target=1,paused=false) {
  return setKitchenOrder(s,{menu,target,paused});
}
function run(s:GameState,n:number) {for(let i=0;i<n;i++)stepSimulation(s,1/30);}
function reload(s:GameState) {
  const saved=saveCopy(s);
  if(!saved.result.ok) throw Error('Could not save kitchen fixture');
  try {
    const copy=loadSaveSlot(saved.copy.colonyId!);
    if(!copy)throw Error('Could not load pantry');
    return copy;
  } finally {deleteSaveSlot(saved.copy.colonyId!);}
}
function eat(s:GameState) {
  const p=s.pawns[0];
  p.job={type:'eat',progress:1.49,label:'Eating'};p.path=[];p.food=8;
  run(s,1);
  return p.thoughts.find(t=>t.id==='ate_meal');
}

export function runRecipeTests() {
  let assertions=0;
  const check=(c:unknown,msg:string)=>{if(!c)throw Error('Recipes · '+msg);assertions++;};
  {
    const s=setup();
    s.resources.raw_food=10;
    order(s,'stew');
    check(!kitchenPlan(s).dish && kitchenPlan(s).why.includes('meat'),'generic raw food masquerades as meat');
    const p=s.pawns[0];
    p.roles.grower=true;if(p.priorities)p.priorities.grower=1;
    const t=getColonyIndex(s).growTiles[0];
    for(const natural of ['crop_rice','berry_bush'] as const) {
      t.natural=natural;t.cropGrowth=1;t.designation='harvest';markGridDirty(s);
      p.x=t.x+.5;p.y=t.y+.5;
      p.job={type:'harvest',targetX:t.x,targetY:t.y,label:'Picking',progress:1.19};
      run(s,2);
    }
    const wild={...structuredClone(p),id:'wild',faction:'wildlife' as const,hp:1};
    s.pawns.push(wild);
    applyDamageToPawn(s,wild,200,false,'Hunt',p.id);
    const goods=pantry(s);
    check(goods.rice===6 && goods.berries===5 && goods.meat===10 && s.resources.raw_food===31,'harvest or hunt labels double-counted');
    check(kitchenPlan(s).dish==='stew','actual hunt did not unblock stew');
    spendResources(s,{raw_food:31});
    s.resources.raw_food=20;
    check(!kitchenPlan(s).dish && pantry(s).meat===0,'withdrawn ingredients reappeared after restocking');
  }
  for(const id of ['riceBowl','berryCakes','stew','standard'] as Dish[]) {
    const s=setup(),p=s.pawns[0],r=recipes[id];
    if (id==='standard') s.resources.raw_food=2;
    else for (const ing of ['rice','berries','meat'] as const) gatherIngredient(s,ing,r.use[ing]??0);
    const sim=s.simulation!.rng;
    order(s,id);
    check(s.simulation!.rng===sim && kitchenPlan(s).dish===id,'selection used RNG or failed '+id);
    check(chooseUtilityJob(s,p,20,true) && p.job.type==='cook' && p.job.dish===id,'real utility did not select '+id);
    run(s,10);
    check(s.resources.raw_food===r.raw && !s.resources.meal,'premature payment '+id);
    order(s,id,1,true);
    check(!kitchenPlan(s).dish && p.job.type!=='cook' && !p.path.length && s.resources.raw_food===r.raw,'pause lost food '+id);
    const resumed=reload(s);
    check(resumed.kitchen?.order?.paused && resumed.resources.raw_food===r.raw,'pause lost on reload '+id);
    order(resumed,id);
    chooseUtilityJob(resumed,resumed.pawns[0],20,true);
    run(resumed,180);
    check(!resumed.resources.raw_food && resumed.resources.meal===1 && resumed.stats.mealsCooked===1,'wrong debit or duplicate '+id);
    check(resumed.kitchen?.latest?.dish===id && !kitchenPlan(resumed).dish,'target or last result '+id);
    check(resumed.campLife?.facts.some(e=>e.items?.raw_food===-r.raw && e.items?.meal===1),'receipt cost '+id);
    const ready=reload(resumed);
    const thought=eat(ready);
    check(thought?.moodDelta===6+r.mood && ready.pawns[0].food>=81+r.fullness && !ready.resources.meal,'missing eater effect '+id);
    ready.resources.meal=1;
    check(eat(ready)?.moodDelta===6,'duplicate effect '+id);
    const sold=reload(resumed);
    spendResources(sold,{meal:1});sold.resources.meal=1;
    check(eat(sold)?.moodDelta===6,'sold serving retained bonus '+id);
  }
  {
    const s=setup();
    gatherIngredient(s,'rice',4);
    order(s,'riceBowl');
    const p=s.pawns[0];
    chooseUtilityJob(s,p,20,true);
    check(kitchenPlan(s).waiting===1 && !kitchenPlan(s).dish,'second cook could claim final serving');
    run(s,12);
    spendResources(s,{raw_food:4});
    run(s,120);
    check(!s.resources.meal && !s.stats.mealsCooked && s.resources.raw_food===0,'stale recipe paid out');
    check(!order(s,'stew',0) && !order(s,'auto',101),'invalid target accepted');
    order(s,'auto',8);
    gatherIngredient(s,'rice',3);
    check(kitchenPlan(s).dish==='standard','auto did not conserve scarce food');
    s.resources.meal=2;
    check(kitchenPlan(s).dish==='riceBowl','auto did not use safe surplus');
    spendResources(s,{raw_food:3});s.resources.raw_food=4;
    check(kitchenPlan(s).dish==='standard','auto did not fall back');
    check(setKitchenOrder(s,null) && !s.kitchen?.order,'reset did not restore default');
  }
  {
    const s=setup();
    s.resources.raw_food=2;
    const p=s.pawns[0];
    chooseUtilityJob(s,p,20,true);
    check(!s.kitchen && p.job.type!=='cook','legacy manual threshold changed');
    s.resources.raw_food=3;
    chooseUtilityJob(s,p,20,true);
    check(p.job.type==='cook' && !p.job.dish,'default auto-opted into a special');
    run(s,160);
    check(s.resources.raw_food===1 && s.resources.meal===1 && !s.kitchen,'default two-unit recipe changed');
  }
  {
    const s=setup(), p=s.pawns[0];
    gatherIngredient(s,'rice',3);
    gatherIngredient(s,'berries',2);
    order(s,'riceBowl');
    chooseUtilityJob(s,p,20,true);
    run(s,152);
    order(s,'berryCakes',2);
    chooseUtilityJob(s,p,20,true);
    run(s,152);
    check(s.resources.meal===2 && s.resources.raw_food===0,'two-recipe batch');
    spendResources(s,{meal:1});
    check(eat(s)?.moodDelta===10 && s.kitchen?.served?.dish==='berryCakes','sale retired the wrong serving');
  }
  return {assertions,detail:'Ingredient provenance, kitchen bills, interruption, save/reload, receipts, serving effects, default routine'};
}
