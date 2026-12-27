import { stepMilestones, nextMilestone, milestoneDemand } from '../src/game/ai/milestones';
import { activateAutopilot, restoreAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { projectOnHold } from '../src/game/ai/projectWork';
import { irrigationBoost } from '../src/game/fieldCrops';
import { TECH_TREE } from '../src/game/constants';
import { applyToolAtTile, stepSimulation, getColonyPower } from '../src/game/engine';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';

function start(){
  return createInitialGameState('First Roof','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
}
function fixture(full=true) {
  const s=runWithClock({rng:10743,remainder:0,sequence:200},start);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  Object.assign(s,{groundItems:[],crashPods:[],nextEventAt:1e6,weather:{type:'clear',endsAt:1e6},
    season:'spring',day:49,gameTime:5760,hour:9.5,speed:1});
  Object.assign(s.resources,{wood:400,steel:400,stone:120,meal:20,raw_food:0});
  for(const t of s.tiles.flat())Object.assign(t,{terrain:'grass',natural:'none',zone:'none',structure:null,
    blueprint:null,fire:0,filth:0,designation:'none'});
  const {x,y}=s.landing!;
  const add=(dx:number,dy:number,type:Structure['type'])=>{
    const hp=STRUCTURES[type].maxHp;
    s.tiles[y+dy][x+dx].structure={type,hp,maxHp:hp};
  };
  add(0,0,'campfire');
  add(-2,1,'research_bench');
  if(full){
    add(-4,2,'solar_panel');add(-3,2,'battery');s.batteryCharge=400;
    for(const t of TECH_TREE){
      s.research.progress[t.id]=t.cost;s.research.unlocked[t.id]=true;
    }
    s.research.activeTech=null;
  }
  add(2,1,'table');
  for(const c of ROOM_PREFABS.find(p=>p.id==='dorm_3bed')!.cells)add(c.dx-2,c.dy-5,c.structure as Structure['type']);
  for(let j=0;j<4;j++)s.tiles[y+j][x+4].zone='grow';
  s.tiles[y+3][x-1].zone='stockpile';
  for(const [j,p] of s.pawns.entries()){
    Object.assign(p,{x:x+j+.5,y:y+.5,food:92,rest:96,joy:95,mentalBreakUntil:0,hp:p.maxHp,bleeding:0,
      job:{type:'idle',label:'Idle'},path:[],schedule:'standard'});
    p.roles={builder:j===0,miner:false,doctor:false,hauler:j===2,researcher:false,cook:false,grower:j===1};
    p.priorities={builder:j===0?1:0,miner:0,doctor:0,hauler:j===2?1:0,researcher:0,cook:0,grower:j===1?1:0};
  }
  s.pawns[1].roles.researcher=true;
  s.pawns[1].priorities!.researcher=1;
  markGridDirty(s);return s;
}
function roundTrip(s:GameState) {
  const data=JSON.parse(exportCurrentProgress(s));
  return migrateGameState({...data,tiles:decodeTiles(data.encodedTiles)});
}
function tick(s:GameState,seconds:number,done=()=>false){
  for(let i=0;i<seconds*30 && !done();i++)stepSimulation(s,1/30);
}
export function runMilestoneTests(){
  let assertions=0;
  const check=(ok:unknown,why:string)=>{if(!ok)throw Error('Milestone · '+why);assertions++};
  function setup(){
    const s=fixture();
    activateAutopilot(s);s.autonomy!.nextCheck=1e6;
    return s;
  }
  for(const hold of ['off','ask','reserve','locked','short','medic','outage','food','builder','lab']) {
    const s=setup();
    if(hold==='off')stopAutopilot(s);
    if(hold==='ask')s.autonomy!.policy.overrides.solar_panel='ask';
    if(hold==='reserve'){s.autonomy!.policy.reserve=90;s.resources.wood=105;}
    if(hold==='locked'){s.research.unlocked.starship=false;s.research.unlocked.irrigation=false;}
    if(hold==='short')s.resources.steel=41;
    if(hold==='medic')s.pawns[0].bleeding=2;
    if(hold==='outage')s.weather.type='solar_flare';
    if(hold==='food')s.resources.meal=3;
    if(hold==='builder')s.pawns[0].priorities!.builder=0;
    if(hold==='lab')s.autonomy!.policy.overrides.desk='manual';
    const before=JSON.stringify(s.resources);
    stepMilestones(s);
    check(!s.milestones && before===JSON.stringify(s.resources),hold);
  }
  {
    const s=setup();stepMilestones(s);
    const tank=s.milestones?.irrigator;
    check(tank && s.resources.wood===384 && s.resources.steel===388,'irrigation charge · '+JSON.stringify(nextMilestone(s)));
    const copy=roundTrip(s),t=copy.tiles[tank!.y][tank!.x];
    check(projectOnHold(copy,t),'ungranted reload');
    restoreAutopilot(copy);check(!projectOnHold(copy,t),'renewal');
    stopAutopilot(copy);check(projectOnHold(copy,t),'takeover');
    check(applyToolAtTile(s,tank!.x,tank!.y,{category:'orders',action:'cancel'},true),'player cancellation');
    s.gameTime+=2;stepMilestones(s);
    check(!getColonyIndex(s).blueprints.some(t=>t.blueprint?.structure==='irrigator'),'no reordering cancelled work');
  }
  {
    const s=setup();
    tick(s,60,()=>!!s.milestones?.ship_reactor?.done);
    const i=getColonyIndex(s);
    check(s.milestones?.irrigator?.done && i.structureCounts.irrigator===1,'worker did not finish tank · '+JSON.stringify(nextMilestone(s)));
    check(i.growTiles.some(t=>irrigationBoost(s,t,i.structureTiles.irrigator)===1.35),'tank not used');
    check(s.milestones?.ship_reactor?.done && i.structureCounts.ship_reactor===1,'reactor construction · '+JSON.stringify(nextMilestone(s)));
    check(!s.shipLaunch.active&&!s.victory&&nextMilestone(s).title==='Review launch','players authorize departure');
    check(s.living?.events.filter(e=>e.plan==='milestone-ship_reactor'&&e.kind==='effect'&&e.decision).length===1,'missing construction receipt');
  }
  {
    const s=fixture(false);activateAutopilot(s);
    s.research.activeTech='medicine_craft';
    stepMilestones(s);
    check(s.research.activeTech==='medicine_craft'&&s.pawns[1].job.type==='research','player research priority');
    stopAutopilot(s);
    check(s.pawns[1].job.type==='idle'&&s.research.activeTech==='medicine_craft','release only our shift');
  }
  {
    const s=fixture(false);activateAutopilot(s);
    s.research.progress.electricity=119;
    tick(s,100,()=>!!getColonyIndex(s).structureCounts.battery && getColonyPower(s).storedWh>0);
    const i=getColonyIndex(s);
    check(s.research.unlocked.electricity && s.pawns[1].lifeStats!.researchPoints>0,'research did not finish');
    check(i.structureCounts.solar_panel && i.structureCounts.battery && getColonyPower(s).powered,
      'grid not online · '+JSON.stringify(nextMilestone(s)));
  }
  {
    const s=setup();
    s.research.unlocked.irrigation=false;
    s.resources.stone=21;
    check(milestoneDemand(s)==='ship_reactor','request 9 missing stone');
    stepMilestones(s);
    check(!s.milestones && nextMilestone(s).detail.includes('9 more stone'),'identify exact shortage');
    s.autonomy!.policy.overrides.table='manual';
    check(!milestoneDemand(s),'manual supply veto');
    delete s.autonomy!.policy.overrides.table;
    s.resources.stone=30;s.resources.steel=120;s.resources.wood=120;
    s.gameTime+=2;stepMilestones(s);
    const reactor=s.milestones?.ship_reactor;
    check(reactor && !s.resources.stone && s.resources.steel===30 && s.resources.wood===80,'exact reserve and charge');
    check(!milestoneDemand(s),'no extra material for existing reactor');
    check(applyToolAtTile(s,reactor!.x,reactor!.y,{category:'orders',action:'cancel'},true),'cancel reactor');
    s.gameTime+=4;stepMilestones(s);
    check(!getColonyIndex(s).blueprints.length&&!milestoneDemand(s),'never repurchase after veto');
  }
  return {assertions,detail:'Real desk work, electricity, solar, battery, field irrigation and paid reactor. Player retains launch.'};
}
