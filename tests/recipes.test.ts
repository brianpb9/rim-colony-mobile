import { chooseUtilityJob } from '../src/game/ai/utility';
import { getColonyIndex,markGridDirty } from '../src/game/colonyIndex';
import { applyDamageToPawn, spendResources, stepSimulation } from '../src/game/engine';
import { createInitialGameState,generateStartingCrew } from '../src/game/mapGen';
import { comfortNeed,gatherIngredient,kitchenPlan,pantry,recipes,servedDish,servingIndex,setKitchenOrder, type Dish, type Menu } from '../src/game/recipes';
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
  for(const id of ['riceBowl','berryCakes','stew','standard','porridge'] as Dish[]) {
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
  {
    // One real harvest and one paid batch. Branch the same saved serving,
    // changing only the diner's condition or competing stock.
    const s=setup(),cook=s.pawns[0];
    cook.roles.grower=true;
    if (cook.priorities) cook.priorities.grower=1;
    const plot=getColonyIndex(s).growTiles[0];
    for (const natural of ['crop_rice','berry_bush'] as const) {
      plot.natural=natural;plot.cropGrowth=1;plot.designation='harvest';markGridDirty(s);
      cook.x=plot.x+.5;cook.y=plot.y+.5;
      cook.job={type:'harvest',targetX:plot.x,targetY:plot.y,label:'Picking',progress:1.19};
      run(s,2);
    }
    cook.roles.grower=false;
    const fire=getColonyIndex(s).structureTiles.campfire![0];
    cook.x=fire.x+.5;cook.y=fire.y+1.5;cook.path=[];
    check(s.resources.raw_food===11 && pantry(s).rice===6 && pantry(s).berries===5,'harvest not credited');
    s.resources.meal=2;
    order(s,'auto',5);
    check(kitchenPlan(s).dish!=='porridge','auto spent a double portion');
    s.resources.meal=0;
    order(s,'porridge');
    check(chooseUtilityJob(s,cook,20,true) && cook.job.dish==='porridge','porridge not assigned');
    run(s,190);
    check(s.resources.meal===1 && s.resources.raw_food===7 && pantry(s).rice===4 && pantry(s).berries===3,
      'two rice and two berries should yield exactly one bowl');
    check(!s.kitchen?.served && !cook.thoughts.some(t=>t.id==='ate_meal'),'effect before serving');
    const count=(state:GameState)=>state.campLife!.meals.filter(m=>m.dish==='porridge').length;
    const initial=cook.comfort;
    check(!servedDish(s,cook,'porridge') && !s.kitchen?.served && cook.comfort===initial,
      'no debit should give no relief');
    const held=reload(s);
    held.resources.meal--;
    held.pawns[0].hp*=.7;
    check(servingIndex(held,held.pawns[0],held.campLife!.meals,()=>false)===-1,'reserved supper taken');
    for (const flag of ['downed','dead','away'] as const) {
      const person=structuredClone(held.pawns[0]);
      if (flag==='away') person.awayOnExpeditionId='trip';
      else person[flag]=true;
      check(!comfortNeed(held,person),'ineligible priority diner '+flag);
    }
    for (const condition of ['healthy','injury','grief','both','expired','arm'] as const) {
      const x=reload(s),p=x.pawns[0];
      check(count(x)===1 && x.kitchen?.order?.menu==='porridge','saved bowl lost');
      p.comfort=40;
      if (condition==='injury'||condition==='both') p.hp=p.maxHp*.7;
      if (condition==='arm') p.bodyParts!.right_arm.status='wounded';
      if (condition==='grief'||condition==='both'||condition==='expired') p.memories=[{
        id:'loss',kind:'witnessed_death',day:x.day,moodDelta:-12,opinionDelta:0,
        expiresAt:x.gameTime+(condition==='expired'?-1:50),summary:'Lost a friend.'}];
      const hp=p.hp,care=condition!=='healthy'&&condition!=='expired';
      check(!!comfortNeed(x,p)===care,'wrong eligibility '+condition);
      const thought=eat(x);
      check(thought?.moodDelta===(care?13:7) && Math.abs(p.comfort-(care?51:43))<.1,
        'incorrect relief '+condition);
      check(p.hp===hp && count(x)===0 && x.resources.meal===0 && p.thoughts.filter(t=>t.id==='ate_meal').length===1,
        'healing or duplicate relief '+condition);
      check(!!reload(x).kitchen?.served?.care===care,'lost serving history '+condition);
      if (care) {
        x.resources.meal=1;
        check(eat(x)?.moodDelta===6 && count(x)===0,'ordinary meal inherited relief');
      }
    }
    for (const hurt of [false,true]) {
      const x=reload(s);
      x.resources.meal++; // one anonymous ration from a delivery
      const p=x.pawns[0];
      if (hurt) p.hp=p.maxHp*.7;
      check(eat(x)?.moodDelta===(hurt?13:6) && count(x)===(hurt?0:1) && x.resources.meal===1,
        'wrong diner took the priority bowl');
    }
    const mixed=reload(s);
    order(mixed,'riceBowl',2);
    chooseUtilityJob(mixed,mixed.pawns[0],20,true);
    run(mixed,180);
    check(mixed.resources.meal===2 && count(mixed)===1 && eat(mixed)?.moodDelta===8 && count(mixed)===1,
      'healthy diner took porridge ahead of another prepared meal');
    mixed.pawns[0].hp*=.7;
    check(eat(mixed)?.moodDelta===13 && !count(mixed) && !mixed.resources.meal,'mixed meal priority failed');
    const sold=reload(s);
    spendResources(sold,{meal:1});sold.resources.meal=1;sold.pawns[0].hp*=.7;
    check(eat(sold)?.moodDelta===6 && !count(sold),'sold bowl gave relief');
  }
  return {assertions,detail:'Serving priority and comfort, ingredient provenance, kitchen bills, interruption, save/reload, receipts, serving effects, default routine'};
}
