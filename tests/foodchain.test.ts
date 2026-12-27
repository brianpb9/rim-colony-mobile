import { chooseUtilityJob } from '../src/game/ai/utility';
import { queueWeapon, startWeaponOrder, stepWeaponOrder, weaponQueue } from '../src/game/ai/weaponOrders';
import { markGridDirty } from '../src/game/colonyIndex';
import { WEAPONS } from '../src/game/constants';
import { applyToolAtTile, equipColonistWeapon, spendResources, stepSimulation } from '../src/game/engine';
import { cropOf, crops } from '../src/game/fieldCrops';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { dishes, ingredients, kitchenPlan, pantry, recipes, setKitchenOrder, type Ingredient } from '../src/game/recipes';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';
import { applyZones, planCrop } from '../src/game/zones';

function fixture() {
  const s=runWithClock({rng:150703,sequence:1e7,remainder:0},()=>createInitialGameState(
    'Field to fire','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],
    false,false,true,false,720904));
  s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,1);
  s.crashPods=[];s.groundItems=[];s.nextEventAt=1e6;s.speed=1;s.autonomy!.policy.mode='manual';
  s.weather={type:'clear',endsAt:1e6};s.resources.meal=s.resources.raw_food=0;
  for(const row of s.tiles)for(const t of row)Object.assign(t,{
    terrain:'grass',natural:'none',zone:'none',designation:'none',structure:null,blueprint:null,
    cropGrowth:0,filth:0,fire:0,
  });
  s.tiles[18][23].structure={type:'campfire',hp:70,maxHp:70};
  const p=s.pawns[0];
  Object.assign(p,{x:22.5,y:18.5,food:92,rest:96,mood:82,joy:92,hp:p.maxHp,bleeding:0,mentalBreakUntil:0,
    weapon:'rifle',attackCooldown:0,job:{type:'idle',label:'Idle'},path:[],carrying:null});
  p.skills.shooting=18;
  p.roles={builder:false,miner:false,doctor:false,hauler:false,researcher:false,cook:false,grower:true};
  p.priorities={builder:0,miner:0,doctor:0,hauler:0,researcher:0,cook:0,grower:1};
  markGridDirty(s);
  return s;
}
function restore(s:GameState,legacy=false) {
  const data=JSON.parse(exportCurrentProgress(s));
  if(legacy)for(const key of ingredients)if(!['rice','meat','berries'].includes(key))delete data.kitchen.goods[key];
  return migrateGameState({...data,tiles:decodeTiles(data.encodedTiles)});
}
function work(s:GameState,ticks:number,done:()=>boolean) {
  for(let i=0;i<ticks&&!done();i++)stepSimulation(s,1/30);
}
export function runFoodchainTests() {
  let assertions=0;
  const check=(ok:unknown,msg:string)=>{if(!ok)throw Error('Field to fire · '+msg);assertions++;};
  function gather(s:GameState,key:Ingredient) {
    const p=s.pawns[0],before=s.resources.raw_food;
    p.job={type:'idle',label:'Idle'};p.path=[];
    if(key==='meat') {
      const deer:Pawn={...structuredClone(p),id:'doe',name:'Doe',faction:'wildlife',hp:1,maxHp:32,x:21.5,y:18.5,weapon:'fists'};
      s.pawns.push(deer);
      check(applyToolAtTile(s,21,18,{category:'orders',action:'hunt'}) && !s.stats.animalsHunted &&
        !pantry(s).meat,'hunt did not wait for a kill');
      check(chooseUtilityJob(s,p,20,true) && p.job.type==='hunt','hunter refused a marked animal');
      work(s,180,()=>deer.dead);
      check(deer.dead && s.stats.animalsHunted===1 && pantry(s).meat===10 && s.resources.raw_food===before+10,
        'hunting must deliver one meat lot');
      check(!applyToolAtTile(s,Math.floor(deer.x),Math.floor(deer.y),{category:'orders',action:'hunt'}),'dead prey remarked');
      return;
    }
    const t=s.tiles[18][22];
    if(t.zone==='grow')planCrop(s,t,key);
    else applyZones(s,[t],{category:'zones',zone:'grow',crop:key});
    check(chooseUtilityJob(s,p,20,true) && p.job.type==='sow',key+' did not attract a grower');
    work(s,100,()=>t.natural==='crop_rice');
    check(t.natural==='crop_rice' && cropOf(t)===key && t.cropGrowth<.1,key+' was not planted');
    // Advance only the wait between germination and the last daylight tick.
    // The engine must ripen, discover, harvest, price and label the plant.
    t.cropGrowth=.99999;
    work(s,150,()=>t.natural==='none');
    check(t.natural==='none' && s.resources.raw_food-before===crops[key].yield &&
      pantry(s)[key]===crops[key].yield,key+' harvest provenance');
  }

  check(new Set(dishes).size===16,'menu coverage');
  for(const id of dishes) {
    const s=fixture(), recipe=recipes[id];
    const needed:Ingredient[]=id==='standard'?['beans']:ingredients.filter(key=>recipe.use[key]);
    for(const key of needed)gather(s,key);
    const supplies=pantry(s),raw=s.resources.raw_food;
    check(Object.values(supplies).reduce((a,b)=>a+b,0)===raw,id+' ingredients counted twice');
    const p=s.pawns[0];
    p.roles.grower=false;p.priorities!.grower=0;
    p.roles.cook=true;p.priorities!.cook=1;
    p.job={type:'idle',label:'Available'};p.path=[];
    check(setKitchenOrder(s,{menu:id,paused:false,target:1}) && kitchenPlan(s).dish===id,id+' not available');
    check(chooseUtilityJob(s,p,20,true) && p.job.type==='cook' && p.job.dish===id,id+' no kitchen job');
    work(s,240,()=>s.resources.meal===1);
    check(s.stats.mealsCooked===1 && s.resources.meal===1 && raw-s.resources.raw_food===recipe.raw &&
      s.kitchen?.latest?.dish===id,id+' wrong price or yield');
    const remaining=pantry(s);
    check(ingredients.every(key=>supplies[key]-remaining[key]===(id==='standard'&&key==='beans'?recipe.raw:recipe.use[key]??0)),
      id+' spent the wrong labels');
    const ready=restore(s),diner=ready.pawns[0];
    check(ready.resources.meal===1 && !diner.thoughts.some(t=>t.id==='ate_meal'),id+' benefited before serving');
    const eat=()=>{
      diner.job={type:'eat',label:'Eating',progress:1.49};diner.path=[];diner.food=8;
      stepSimulation(ready,1/30);
      return diner.thoughts.find(t=>t.id==='ate_meal')?.moodDelta;
    };
    check(eat()===6+recipe.mood && diner.food>=81+recipe.fullness && diner.food<=82.01+recipe.fullness &&
      !ready.resources.meal,id+' meal did not apply its effects');
    ready.resources.meal=1;
    check(eat()===6 && diner.food<=82.01,id+' duplicate effect');
  }
  {
    const s=fixture();gather(s,'rice');
    const old=restore(s,true);
    check(pantry(old).rice===6 && ingredients.every(k=>k==='rice'||pantry(old)[k]===0),'old pantry migration');
    spendResources(old,{raw_food:6});old.resources.raw_food=20;
    setKitchenOrder(old,{menu:'soup',target:1,paused:false});
    check(!kitchenPlan(old).dish && !pantry(old).rice && !pantry(old).beans,'legacy unidentified supplies became special food');
  }
  {
    function forge(type:'forge'|'table') {
      const s=fixture(),p=s.pawns[0];
      s.tiles[18][23].structure={type,hp:100,maxHp:100};
      p.roles.builder=true;p.priorities!.builder=1;
      s.research.unlocked.armory=true;
      s.resources.wood=s.resources.steel=100;s.weaponStash={};
      markGridDirty(s);
      check(queueWeapon(s,'rifle') && startWeaponOrder(s,p,1),type+' unavailable for weapon work');
      stepWeaponOrder(s,p,1,1);
      check(s.resources.steel===100 && !s.weaponStash.rifle,type+' early payment');
      return s;
    }
    const table=forge('table'),s=forge('forge');
    check(Math.abs(weaponQueue(s)[0].work-weaponQueue(table)[0].work*1.25)<1e-8,'forge rate');
    const saved=restore(s),p=saved.pawns[0];
    work(saved,600,()=>!!saved.weaponStash?.rifle);
    const price=WEAPONS.rifle.craftCost!;
    check(saved.weaponStash?.rifle===1 && saved.resources.steel===100-price.steel! &&
      saved.resources.wood===100-price.wood! && !weaponQueue(saved).length,'forge lost order or overcharged');
    p.weapon='fists';
    check(equipColonistWeapon(saved,p.id,'rifle') && !saved.weaponStash?.rifle,'forge output not equippable');
  }
  return {assertions,detail:'16 cooked dishes, live sowing, harvest, hunted meat, old pantry, serving after reload, forge speed, price and equipment'};
}
