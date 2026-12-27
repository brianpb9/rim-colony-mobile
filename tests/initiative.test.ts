import { applyToolAtTile, getColonyPower, stepSimulation, undoLastBuildBatch } from '../src/game/engine';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { projectNames, type Goal } from '../src/game/ai/planTypes';
import { startHandsFree, endHandsFree } from '../src/game/ai/living';
import { setPolicy, stepProjects, planAction, requestPlan } from '../src/game/ai/projects';
import { canHeatStove } from '../src/game/ai/powerPlan';
import { reviewReadiness } from '../src/game/ai/readiness';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { STRUCTURES, TREE_WOOD } from '../src/game/constants';
import type { GameState, Tile } from '../src/game/types';

function fixture(...goals:Goal[]) {
  const s=createInitialGameState('Initiative','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.crashPods=[];s.groundItems=[];s.speed=1;s.nextEventAt=1e6;s.day=2;s.hour=8;s.gameTime=130;
  s.workshop={next:1e6,last:{},favors:{},results:{}}; // isolate resource assignments
  s.research.unlocked.electricity=true;
  const policy=s.autonomy!.policy;
  for(const name of Object.keys(projectNames) as Goal[])if(!goals.includes(name))policy.overrides[name]='manual';
  Object.assign(s.resources,{wood:90,steel:52,meal:20,raw_food:20,stone:0});
  for(const row of s.tiles)for(const t of row)Object.assign(t,{zone:'none',terrain:'grass',structure:null,
    natural:'none',designation:'none',blueprint:null,fire:0});
  for(let y=14;y<=17;y++)for(let x=21;x<=25;x++)if(x===21||x===25||y===14||y===17)
    s.tiles[y][x].structure={type:y===17&&x===23?'door':'wood_wall',hp:90,maxHp:90};
  for(const [i,p] of s.pawns.entries()) {
    s.tiles[15][22+i].structure={type:'bed',hp:80,maxHp:80};
    Object.assign(p,{x:25.5+i,y:19.5,hp:p.maxHp,rest:96,food:95,mentalBreakUntil:0,bleeding:0,
      job:{type:'idle',label:'Idle'},path:[],carrying:null});
    for(const role of ['builder','miner','grower','cook'] as const) {
      p.roles[role]=true;
      p.priorities![role]=2;
    }
  }
  s.tiles[18][27].structure={type:'campfire',hp:90,maxHp:90};
  markGridDirty(s);
  return s;
}
function deposit(s:GameState,x:number,y:number,natural:Tile['natural']='rock') {
  const t=s.tiles[y][x];
  t.natural=natural;t.naturalHp=100;markGridDirty(s);
  return t;
}
const counts=(s:GameState)=>getColonyIndex(s).structureCounts;
const delegates=(s:GameState)=>s.living?.readiness?.quarry;
function tick(s:GameState,seconds:number) {
  for(let i=0;i<seconds*30;i++)stepSimulation(s,1/30);
}
function start(s:GameState) {
  startHandsFree(s);
  stepProjects(s);
  reviewReadiness(s);
}
function power(s:GameState) {
  s.tiles[18][32].structure={type:'solar_panel',hp:100,maxHp:100};
  s.tiles[19][32].structure={type:'battery',hp:100,maxHp:100};
  s.stats.mealsCooked=5;
  markGridDirty(s);
}
export function runInitiativeTests(){
  let assertions=0;
  function check(ok:unknown,why:string){if(!ok)throw Error('Initiative: '+why);assertions++;}
  const random=Math.random;
  let seed=92401;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try {
    const base=fixture('sandbag');
    {
      const s=fixture('wood','sandbag');
      s.resources.raw_food=s.resources.meal=s.resources.wood=0;
      deposit(s,22,22,'tree');
      deposit(s,30,21,'berry_bush').cropGrowth=1;
      deposit(s,33,17);
      start(s);tick(s,.2);
      const roles=s.pawns.map(p=>p.job.type);
      check(roles.includes('mine') && roles.includes('harvest') && roles.includes('chop'),
        'three idle workers did not split gathering: '+roles);
      check(s.resources.stone===0 && s.resources.wood===0 && s.resources.raw_food===0,
        'reservation is not delivery');
      tick(s,16);
      check(s.resources.stone>0 && s.resources.wood>0 && s.resources.meal>0,
        'simultaneous shortage did not reach actual stocks');
    }
    for(const mode of ['manual','ask','stocked','covered','off'] as const){
      const s=structuredClone(base),t=deposit(s,35,18);
      if(mode==='ask'||mode==='manual')s.autonomy!.policy.overrides.sandbag=mode;
      if(mode==='stocked')s.resources.stone=10;
      if(mode==='covered'){
        for(const x of [31,32])s.tiles[18][x].structure={type:'sandbag',hp:180,maxHp:180};
        markGridDirty(s);
      }
      if(mode!=='off')start(s);
      tick(s,12);
      check(!delegates(s)&&t.designation==='none'&&t.naturalHp===100,'mined without demand or authority: '+mode);
    }
    {
      const s=structuredClone(base),t=deposit(s,35,18);
      const steel=deposit(s,37,18,'steel_ore');
      applyToolAtTile(s,steel.x,steel.y,{category:'orders',action:'mine'},true);
      start(s);
      check(t.designation==='mine' && steel.designation==='mine' && s.resources.stone===0,'separate simultaneous mining orders');
      const who=delegates(s)?.worker;
      tick(s,.5);
      const workers=s.pawns.filter(p=>p.job.type==='mine'&&p.job.targetX===35);
      check(workers.length===1&&workers[0].id===who&&workers[0].path.length>0,'one miner takes the reserved route');
      check(s.resources.stone===0&&t.naturalHp===100,'no credit before physical extraction');
      tick(s,45);
      const receipt=s.living!.events.filter(e=>e.action==='quarry');
      check(receipt.length===1&&receipt[0].actor===who&&receipt[0].before==='0'&&receipt[0].after==='18','physical stone receipt');
      check(counts(s).sandbag===2&&s.resources.stone===18-2*STRUCTURES.sandbag.cost.stone!,'stone to paid cover');
      check(!delegates(s)&&t.designation==='none','extraction releases site');
    }
    for(const scenario of ['manual','radius','stock','cancel','later','end','patient','blocked','handoff']){
      const s=structuredClone(base),t=deposit(s,35,18);
      start(s);tick(s,.25);
      const q=delegates(s)!;
      check(q?.x===t.x,'missing quarry for '+scenario);
      if(scenario==='manual')setPolicy(s,{overrides:{...s.autonomy!.policy.overrides,sandbag:'manual'}});
      if(scenario==='radius')setPolicy(s,{radius:6});
      if(scenario==='stock'){s.resources.stone=10;reviewReadiness(s);}
      if(scenario==='cancel')check(applyToolAtTile(s,t.x,t.y,{category:'orders',action:'cancel'},true),'order cancellation');
      if(scenario==='later'){
        const p=s.autonomy!.projects.find(p=>p.id===q.project)!;
        planAction(s,p.id,p.version,'later');
      }
      if(scenario==='end')endHandsFree(s);
      if(scenario==='patient'){
        const patient=s.pawns.find(c=>c.id!==q.worker)!;
        patient.downed=true;patient.bleeding=2;patient.hp=7;
        reviewReadiness(s);
      }
      if(scenario==='blocked'){t.zone='grow';markGridDirty(s);reviewReadiness(s);}
      if(scenario==='handoff'){
        s.pawns.find(c=>c.id===q.worker)!.drafted=true;
        reviewReadiness(s);
      }
      check(!delegates(s)&&t.designation==='none','stale claim: '+scenario);
      if(scenario==='handoff'){
        tick(s,1);
        check(delegates(s)?.worker!==q.worker&&!!delegates(s),'no replacement for a drafted miner');
      }
      if(scenario==='cancel'||scenario==='later'||scenario==='manual'){
        tick(s,10);check(t.naturalHp===100&&t.designation==='none','player decision overridden');
      }
    }
    {
      const s=structuredClone(base);
      const far=deposit(s,44,18),wall=deposit(s,31,18);
      wall.structure={type:'wood_wall',hp:90,maxHp:90};
      const restricted=deposit(s,30,18);restricted.zonePolicy='cleared';
      markGridDirty(s);start(s);tick(s,9);
      const blocked=s.autonomy!.projects.find(p=>p.goal==='sandbag')?.blocked;
      check(blocked?.includes('Trade')&&blocked.includes('widen'),'missing honest stone alternative');
      check([far,wall,restricted].every(t=>t.designation==='none'&&t.naturalHp===100),'protected site was stripped');
      setPolicy(s,{radius:18});tick(s,16);
      check(far.natural==='none'&&wall.structure?.hp===90&&restricted.naturalHp===100,'radius change or property boundary ignored');
    }
    {
      const s=fixture('wood');
      start(s);
      for(let cycle=0;cycle<4;cycle++){
        s.resources.wood=0;
        const tree=deposit(s,30+cycle,18,'tree');
        tick(s,18);
        check(tree.natural==='none'&&s.resources.wood===TREE_WOOD&&s.autonomy!.policy.woodTarget===80,'partial timber cycle '+cycle);
      }
      deposit(s,30,19,'tree');deposit(s,31,19,'tree');
      for(let i=0;i<420&&s.resources.wood===TREE_WOOD;i++)stepSimulation(s,1/30);
      check(s.resources.wood===TREE_WOOD*2,'first of two trees missing');
      s.resources.wood-=10;
      tick(s,14);
      check(s.resources.wood===TREE_WOOD*3-10,'spending during delivery credited twice');
    }
    for(const tool of ['deconstruct','fire'] as const) {
      const s=fixture('solar_panel');
      start(s);
      for(let i=0;i<900&&!counts(s).solar_panel;i++)stepSimulation(s,1/30);
      const panel=getColonyIndex(s).structureTiles.solar_panel![0];
      if(tool==='deconstruct')applyToolAtTile(s,panel.x,panel.y,{category:'orders',action:tool},true);
      else {panel.fire=1;panel.structure!.hp=.01;markGridDirty(s);}
      tick(s,60);
      check(tool==='fire'?counts(s).solar_panel===1:!counts(s).solar_panel,'grid recovery ignored '+tool);
      if(tool==='fire')check(s.resources.steel===2&&s.resources.wood===70,'damaged panel replaced without payment');
    }
    {
      const s=fixture('solar_panel');
      start(s);
      check(undoLastBuildBatch(s)===1,'panel not undoable');
      tick(s,15);endHandsFree(s);start(s);tick(s,12);
      check(!counts(s).solar_panel&&s.resources.steel===52,'undo was treated as a fire');
    }
    {
      const s=fixture('solar_panel');
      power(s);
      start(s);
      applyToolAtTile(s,32,18,{category:'orders',action:'deconstruct'},true);
      tick(s,30);
      check(!counts(s).solar_panel&&!getColonyIndex(s).blueprints.some(t=>t.blueprint?.structure==='solar_panel'),
        'untagged deliberate removal was treated as a fire');
    }
    {
      const s=structuredClone(base);
      for(const p of s.pawns)p.roles.miner=false;
      for(let index=3;index<20;index++){
        const extra=structuredClone(s.pawns[0]);
        extra.id='extra-'+index;
        extra.x=index===19?33.5:27.5;
        extra.roles.miner=index===19;
        s.pawns.push(extra);
      }
      deposit(s,36,18);
      // Supply a real plan while keeping the other 17 arrivals' beds out
      // of the miner eligibility test.
      const p=s.autonomy!.policy;
      p.overrides.dorm='manual';
      startHandsFree(s);
      requestPlan(s,'sandbag');reviewReadiness(s);
      check(delegates(s)?.worker==='extra-19','only miner omitted by crew shortlist');
    }
    for(const mode of ['manual','ask','no spare steel','off','surplus']){
      const s=fixture('stove');
      power(s);
      if(mode==='manual'||mode==='ask')s.autonomy!.policy.overrides.stove=mode;
      if(mode==='no spare steel')s.resources.steel=51;
      if(mode!=='off')start(s);
      tick(s,20);
      if(mode!=='surplus'){check(!counts(s).stove,'unapproved kitchen: '+mode);continue;}
      check(counts(s).stove===1&&s.resources.steel===30&&s.resources.wood===80,'stove price and buffers');
      const stove=getColonyIndex(s).structureTiles.stove![0];
      const watts=STRUCTURES.stove.powerUse!;
      check(getColonyPower(s).demand===0 && getColonyPower(s,stove).demand===watts,'stove standby or preview');
      s.resources.meal=10;
      let heated=false;
      for(let frame=0;frame<14*30;frame++) {
        stepSimulation(s,1/30);
        if(s.pawns.some(c=>c.job.type==='cook' && c.job.targetX===stove.x && c.job.targetY===stove.y)) {
          heated=true;
          if(getColonyPower(s).demand!==watts)throw Error('Stove cooked without power');
        }
      }
      check(heated,'no real active stove load');
      const p=s.autonomy!.projects.find(p=>p.goal==='stove');
      check(p?.status==='used'&&!!p.stoveMeals&&s.living!.events.some(e=>e.action==='stove'&&e.decision),'missing powered meal');
      check(getColonyPower(s).demand===0,'finished cook did not turn off');
      s.hour=21;s.batteryCharge=35;
      check(!canHeatStove(s,stove,()=>true),'did not prefer free fire on low battery');
      check(canHeatStove(s,stove,()=>false),'blocked last available powered stove');
      s.batteryCharge=0;
      check(!canHeatStove(s,stove,()=>false),'stove worked without charge');
      s.batteryCharge=600;
      check(canHeatStove(s,stove,()=>true),'adequate discharge denied');
      s.autonomy!.policy.overrides.stove='manual';
      check(getColonyPower(s).demand===watts,'manual override ignored');
      delete s.autonomy!.policy.overrides.stove;
      s.tiles[16][32].structure={type:'stove',hp:90,maxHp:90};markGridDirty(s);
      check(getColonyPower(s).demand===watts,'manual second stove switched off');
      check(getColonyPower(s,stove).demand===2*watts,'activation mispriced');
      endHandsFree(s);
      check(getColonyPower(s).demand===2*watts,'standby persisted without consent');
    }
    return {assertions,detail:'Split gathering, stone permissions, rotating timber shortages, grid recovery and powered cooking'};
  } finally {Math.random=random;}
}
