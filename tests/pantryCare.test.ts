import {createInitialGameState} from '../src/game/mapGen';
import {markGridDirty} from '../src/game/colonyIndex';
import {deleteSaveSlot,loadSaveSlot,saveCopy} from '../src/game/storage';
import {ateMeal,cookedMeal} from '../src/game/story/campLife';
import {servingIndex} from '../src/game/recipes';
import {foodCase,packMeal,pantryReport,stepPantryCare,exposedToMeal} from '../src/game/world/pantryCare';
import type {GameState} from '../src/game/types';
function start(){
  const s=createInitialGameState('Silver pantry','temperate','chill','crashlanded',undefined,[],false,false,true);
  s.resources.meal=0;
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.hour=12;s.day=1;s.gameTime=22.5;s.weather.type='clear';
  const p=s.pawns[0];p.skills.cooking=1;
  const site={x:10,y:10};s.tiles[10][10].filth=1;
  s.resources.meal++;
  cookedMeal(s,p,site,'stew');
  const one=s.campLife!.meals[0];
  return {s,p,site,one};
}
function tick(s:GameState){
  s.gameTime+=5;
  stepPantryCare(s);
}
export function runPantryCareTests(){
  let assertions=0;
  function ok(x:unknown,label:string){if(!x)throw Error(label);assertions++}
  {
    const {s,p,site,one}=start();
    ok(one.batch!.poorPrep&&one.batch!.shelf===20,'dirty stove and novice');
    p.skills.cooking=8;
    const safe=packMeal(s,p,site,'stew');
    ok(!safe.poorPrep&&safe.shelf===42,'expert hygiene');
    s.tiles[10][10].filth=0;p.skills.cooking=1;
    ok(!packMeal(s,p,site,'stew').poorPrep,'clean kitchen');
    s.tiles[9][11].structure={type:'solar_panel',hp:100,maxHp:100};
    s.tiles[9][10].structure={type:'cooler',hp:90,maxHp:90};markGridDirty(s);
    for(let i=0;i<24;i++)tick(s);
    ok(pantryReport(s).active&&one.batch!.age===0,'power protects stock');
    s.weather.type='solar_flare';tick(s);
    const age=one.batch!.age;
    ok(!pantryReport(s).active&&age>0,'grid interruption');
    stepPantryCare(s);ok(one.batch!.age===age,'idempotent hour');
    s.weather.type='heatwave';s.tiles[9][11].structure=null;markGridDirty(s);
    tick(s);ok(one.batch!.age>age+1,'heat accelerates spoilage');
    const copy=saveCopy(s);
    try{
      const r=loadSaveSlot(copy.copy.colonyId!)!;
      ok(r.campLife!.meals[0].batch!.age===one.batch!.age,'elapsed exposure saved');
      r.weather.type='solar_flare';
      for(let i=0;i<30;i++)tick(r);
      ok(r.resources.meal===0&&r.foodWatch!.spoiled===1&&!r.campLife?.meals.length,'only one debit after reload');
    }finally{deleteSaveSlot(copy.copy.colonyId!)}
  }
  {
    const {s,p,site,one}=start();
    const eater=s.pawns[1];
    one.batch!.age=17;
    s.resources.meal=2;
    cookedMeal(s,p,site,'standard');
    s.resources.meal--;
    ok(ateMeal(s,eater)==='standard'&&!foodCase(s,eater),'avoid unsafe older food');
    s.resources.meal--;
    ateMeal(s,eater);
    ok(foodCase(s,eater)?.phase==='Nausea','scarcity carries a cost');
    const rest=eater.rest=70;
    tick(s);tick(s);ok(eater.rest===rest-2&&foodCase(s,eater)?.phase==='Cramps','tired after eating');
    exposedToMeal(s,eater,one);
    ok(s.foodWatch?.upset.length===1&&foodCase(s,eater)?.left===6,'no extension or stacking');
    eater.job={type:'sleep',label:'Resting'};tick(s);ok(eater.rest===rest-2,'rest helps');
    for(let i=0;i<5;i++)tick(s);
    ok(!foodCase(s,eater)&&!s.foodWatch?.upset.length,'natural recovery');
  }
  {
    const {s,one,p}=start();
    one.batch!.age=19;
    one.batch!.poorPrep=false;
    s.resources.meal=4;
    ok(servingIndex(s,p,[one],()=>true)===0,'old safe stock before unknown cargo');
    ok(servingIndex(s,p,[one],()=>false)===-1,'held food unavailable');
    s.campLife!.arc={stage:'deliver',cook:p.id,asked:0} as NonNullable<NonNullable<GameState['campLife']>['arc']>;
    tick(s);tick(s);
    ok(s.resources.meal===4&&one.batch!.age===19,'protected supper');
    delete s.campLife!.arc;
    tick(s);tick(s);
    ok(s.resources.meal===3,'only actual cooked stock expires');
    const {s:legacy,one:old}=start();delete old.batch;
    for(let i=0;i<100;i++)tick(legacy);
    ok(legacy.resources.meal===1,'old saves do not invent dates');
  }
  return {assertions,detail:'Power and heat, individual meal dates, hygiene, serving choice, soreness, legacy and reload'};
}
