import { endHandsFree, releaseSessionWork, startHandsFree } from '../src/game/ai/living';
import { planForage } from '../src/game/ai/forage';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { markGridDirty } from '../src/game/colonyIndex';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState } from '../src/game/types';

function patch(automatic=true) {
  const s=createInitialGameState('Gatherers','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.groundItems=[];
  s.nextEventAt=99999;
  s.speed=1;
  s.resources.raw_food=10;
  s.resources.meal=17;
  s.simulation={rng:91723,sequence:0,remainder:0};
  for (const row of s.tiles) for (const t of row) Object.assign(t,{
    terrain:'grass',natural:'none',zone:'none',structure:null,blueprint:null,designation:'none',cropGrowth:0,fire:0,
  });
  Object.assign(s.tiles[14][15],{structure:{type:'campfire',hp:90,maxHp:90}});
  for (const [i,p] of s.pawns.entries()) {
    Object.assign(p,{x:15.5+i,y:15.5,food:95,rest:95,joy:90,social:90,path:[],job:{type:'idle',label:'Idle'}});
    p.roles={builder:false,miner:false,doctor:false,hauler:false,researcher:false,cook:false,grower:i<2};
    p.priorities={builder:0,miner:0,doctor:0,hauler:0,researcher:0,cook:1,grower:1};
    p.skills.growing=8;
  }
  const green=s.tiles[15][18],ripe=s.tiles[15][21],spare=s.tiles[16][22];
  for(const t of [green,ripe,spare]) Object.assign(t,{natural:'berry_bush',cropGrowth:t===green?.2:1});
  markGridDirty(s);
  if (automatic) startHandsFree(s);
  s.autonomy!.nextCheck=99999;
  return {s,green,ripe,spare,p:s.pawns[0],q:s.pawns[1],cook:s.pawns[2]};
}
function run(s:GameState,sec:number) {
  for(let i=0;i<sec*30;++i) stepSimulation(s,1/30);
}

export function runFoodRunTests() {
  let assertions=0;
  function check(ok:unknown,msg:string) { if(!ok) throw Error('Food run: '+msg); assertions++; }
  const prev=Math.random;
  let seed=91723;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try {
    {
      const {s,green,ripe,spare,p,q}=patch();
      chooseUtilityJob(s,p,20,true);
      check(p.job.type==='harvest' && p.job.targetX===ripe.x && p.path.length>0,'ripe bush beyond green bush');
      check(!planForage(s,q),'one assigned grower meets reserve');
      check(s.resources.raw_food===10 && !s.living?.events.some(e=>e.kind==='effect'),'no advance credit');
      run(s,.5);
      check(p.x>15.5 && p.x<20 && s.resources.raw_food===10,'walk to the patch before gathering');
      run(s,7);
      const story=s.living!.events.filter(e=>e.plan.startsWith('forage-'));
      const receipt=story.find(e=>e.kind==='effect');
      check(ripe.cropGrowth<.9 && green.cropGrowth<.9 && spare.cropGrowth>=.9 && s.resources.raw_food===15,'one ripe bush pays five once');
      check(story.length===3 && receipt?.before==='10' && receipt.after==='15' && receipt.action==='provision' &&
        story[0].kind==='fact' && story[1].causes?.includes(story[0].id) && receipt.decision===story[1].id,
        'Watch links the grower’s observation, decision and real ledger change');
      check(!planForage(s,p),'enough ingredients for two servings per resident');
    }
    {
      const {s,p,q,ripe,spare}=patch(false);
      chooseUtilityJob(s,p,20,true);
      check(p.job.type!=='harvest' && !planForage(s,p),'no proactive stock trip without mandate');
      p.job={type:'idle',label:'Idle'};
      startHandsFree(s);
      chooseUtilityJob(s,p,20,true);
      check(p.job.shiftPlan?.startsWith('forage-'),'authorized trip');
      spare.designation='harvest';
      q.job={type:'harvest',label:'Harvesting',targetX:spare.x,targetY:spare.y};
      const restored=JSON.parse(JSON.stringify(s)) as GameState;
      releaseSessionWork(restored);
      check(restored.pawns[0].job.type==='idle' && restored.pawns[1].job.type==='harvest','reload drops only the authorized trip');
      endHandsFree(s);
      check(p.job.type==='idle' && !p.path.length && q.job.type==='harvest' && spare.designation==='harvest' &&
        ripe.cropGrowth===1 && s.resources.raw_food===10,'takeover keeps player harvest, pays nothing');
    }
    {
      const {s,p,ripe,spare}=patch();
      spare.cropGrowth=.2;
      ripe.fire=1;
      check(!planForage(s,p),'no burning patch');
      ripe.fire=0;
      s.autonomy!.policy.radius=6;
      check(!planForage(s,p),'respect work radius');
      s.autonomy!.policy.radius=12;
      p.priorities!.grower=0;
      check(!planForage(s,p),'respect disabled work');
      p.priorities!.grower=1;
      p.bleeding=1;
      check(!planForage(s,p),'no gathering while bleeding');
      p.bleeding=0;
      const hostile={...p,id:'test-foe',faction:'raider' as const,x:23.5,y:14.5};
      s.pawns.push(hostile);
      check(!planForage(s,p),'no field trips under fire');
      s.pawns.pop();
      chooseUtilityJob(s,p,20,true);
      const tile=p.path[1];
      s.tiles[Math.floor(tile.y)][Math.floor(tile.x)].fire=1;
      run(s,.1);
      check(!p.job.shiftPlan && s.resources.raw_food===10 && ripe.cropGrowth===1,'abort if route catches fire');
    }
    {
      const {s,p,q,cook,ripe,spare}=patch();
      s.resources.raw_food=0;
      s.resources.meal=0;
      cook.roles.cook=true;
      const offer=planForage(s,p);
      check(offer?.urgent,'empty stores change priority');
      chooseUtilityJob(s,p,20,true);
      chooseUtilityJob(s,q,20,true);
      check(p.job.targetX===ripe.x && q.job.targetX===spare.x,'gatherers split real shortages across bushes');
      run(s,12);
      check(s.stats.mealsCooked>0 && s.resources.raw_food+2*s.resources.meal===10,'cook spends ingredients after harvest');
      check(s.living!.events.some(e=>e.kind==='effect' && e.plan.startsWith('cook-') && e.target==='meal'),'meal receipt follows work');
    }
    {
      const {s,p,ripe}=patch();
      s.resources.raw_food=30;
      Object.assign(ripe,{natural:'crop_rice',zone:'grow'});
      markGridDirty(s);
      chooseUtilityJob(s,p,20,true);
      run(s,7);
      check(s.resources.raw_food===36 && s.living!.events.some(e=>e.kind==='effect' &&
        e.plan.startsWith('harvest-') && e.before==='30' && e.after==='36'),'first real field harvest visible even above reserve');
    }
    // A skilled cook can outrank sleep, even while too tired to complete
    // a single meal between interruptions. Needs must win before assignment.
    for (const hungry of [false,true]) {
      const {s,cook}=patch();
      cook.roles.cook=true;
      cook.skills.cooking=20;
      cook.rest=5;
      cook.food=hungry?10:90;
      s.resources.meal=3;
      chooseUtilityJob(s,cook,20,true);
      check(cook.job.type===(hungry?'eat':'sleep'),'recover before restarting a high-scoring cook job');
      check(!s.living!.events.some(e=>e.plan.startsWith('cook-')), 'no false kitchen trip while exhausted');
      run(s,2);
      check(cook.job.type!=='cook' && !s.living!.events.some(e=>e.actor===cook.id && e.plan.startsWith('cook-')),
        'no repeated cook announcements while resting');
    }
    for(const boxed of [false,true]) {
      const {s,p,ripe}=patch();
      s.resources.raw_food=0;
      s.resources.meal=0;
      p.priorities!.grower=4;
      const field=s.tiles[15][11];
      Object.assign(field,{natural:'crop_rice',zone:'grow',cropGrowth:1});
      if (boxed) for(let y=14;y<=16;y++) for(let x=10;x<=12;x++) {
        if(x!==field.x || y!==field.y) s.tiles[y][x].natural='rock';
      }
      markGridDirty(s);
      chooseUtilityJob(s,p,20,true);
      check(p.job.type==='harvest' && p.job.targetX===(boxed?ripe.x:field.x),
        'empty pantry prefers rice with a reachable backup if the field is enclosed');
    }
    return {assertions,detail:'Wild berries, rice and cooking with real costs, visible receipts, safe paths, takeover and reload'};
  } finally { Math.random=prev; }
}
