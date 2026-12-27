import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { applyToolAtTile, getColonyPower, stepSimulation } from '../src/game/engine';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { extendStorage, observeBlackout } from '../src/game/ai/powerPlan';
import { outfitLimits } from '../src/game/ai/readiness';
import type { GameState } from '../src/game/types';

function scene(){
  const s=createInitialGameState('Power','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.crashPods=[]; s.groundItems=[]; s.speed=1; s.nextEventAt=1e6;
  s.gameTime=130; s.day=2; s.hour=8;
  s.research.unlocked.electricity=true;
  s.autonomy!.policy.overrides={wood:'manual',table:'manual',farm:'manual',sandbag:'manual',heater:'manual'};
  s.resources.wood=55;s.resources.steel=0;s.resources.meal=24;
  for(const row of s.tiles)for(const t of row)
    Object.assign(t,{structure:null,zone:'none',blueprint:null,natural:'none',designation:'none',fire:0,terrain:'grass'});
  for(let y=14;y<=17;y++)for(let x=21;x<=25;x++){
    if(x===21||x===25||y===14||y===17)s.tiles[y][x].structure={type:'wood_wall',hp:90,maxHp:90};
  }
  s.tiles[17][23].structure!.type='door';
  for(const [i,p] of s.pawns.entries()){
    s.tiles[15][22+i].structure={type:'bed',hp:80,maxHp:80};
    Object.assign(p,{x:22.5+i,y:19.5,rest:90,food:92,hp:p.maxHp,job:{type:'idle',label:'Idle'},
      path:[],mentalBreakUntil:0,bleeding:0,carrying:null});
    p.roles.builder=p.roles.miner=true;
    if(p.priorities) p.priorities.builder=p.priorities.miner=1;
  }
  s.tiles[18][27].structure={type:'campfire',hp:90,maxHp:90};
  s.tiles[20][26].structure={type:'research_bench',hp:90,maxHp:90};
  for(const x of [30,31])s.tiles[18][x].natural='steel_ore';
  markGridDirty(s);
  return s;
}
function advance(s:GameState,secs:number){
  for(let i=0;i<secs*30;i++)stepSimulation(s,1/30);
}
export function runPowerPlanTests(){
  let assertions=0;
  const check=(value:unknown,msg:string)=>{if(!value)throw Error(msg);assertions++};
  const counts=(s:GameState)=>getColonyIndex(s).structureCounts;
  const sample=scene();
  for(const mode of ['manual','ask'] as const) {
    const s=structuredClone(sample);
    s.autonomy!.policy.overrides.solar_panel=mode;
    startHandsFree(s);advance(s,12);
    check(!s.living?.readiness?.mine && !counts(s).solar_panel && s.resources.steel===0,'Ignored '+mode);
  }
  const s=structuredClone(sample);
  startHandsFree(s);advance(s,1);
  check(!counts(s).solar_panel && !getColonyPower(s).powered,'Tech is not generation');
  check(s.resources.steel===0 && getColonyIndex(s).designations.mine.length===1,'Expected one real mine order');
  advance(s,41);
  check(counts(s).solar_panel===1 && counts(s).battery===1,'Power stalled without furniture');
  check(s.resources.wood===45 && s.resources.steel===9,'Mismatch between mining and payments');
  check(getColonyPower(s).generated===420 && s.batteryCharge!>0,'No production after work');
  const proof=s.living!.events.filter(e=>e.action==='power');
  check(proof.length===2 && proof.every(e=>e.decision && e.before!==e.after),'Missing energy receipts');
  s.hour=2;s.batteryCharge=0;
  const flare=structuredClone(s);flare.weather.type='solar_flare';startHandsFree(flare);
  observeBlackout(flare);check(!extendStorage(flare),'A flare cannot justify extra storage');
  observeBlackout(s);check(extendStorage(s),'Actual night outage ignored');
  advance(s,3);
  check(s.resources.steel===9 && counts(s).battery===1,'Borrowed the last steel');
  s.resources.steel=48;advance(s,30);
  check(counts(s).battery===2 && s.resources.steel===30 && !extendStorage(s),'No bounded response to a dark shift');
  const outer=scene();
  for(const x of [30,31])outer.tiles[18][x].natural='none';
  outer.tiles[18][44].natural='steel_ore';
  markGridDirty(outer);startHandsFree(outer);advance(outer,10);
  check(!getColonyIndex(outer).designations.mine.length && outer.living?.readiness?.oreBlock?.includes('Policies'),'Skipped radius or silent failure');
  setPolicy(outer,{radius:18});advance(outer,4);
  check(outer.tiles[18][44].designation==='mine','Policy expansion not honored');
  setPolicy(outer,{radius:6});
  check(outer.tiles[18][44].designation==='none','Radius reduction left a distant trip active');
  setPolicy(outer,{radius:18});advance(outer,3);
  endHandsFree(outer);
  check(outer.tiles[18][44].designation==='none','Unpaid delegated mining survived a takeover');
  const trapped=scene();
  for(let y=19;y<=21;y++)for(let x=20;x<=22;x++)trapped.tiles[y][x].natural='rock';
  trapped.tiles[20][21].designation='mine';
  markGridDirty(trapped);
  startHandsFree(trapped);advance(trapped,37);
  check(!!counts(trapped).solar_panel && trapped.tiles[20][21].designation==='mine',
    'An enclosed manual order either blocked power or was erased');
  const dark=structuredClone(s);
  const bank=getColonyIndex(dark).structureTiles.battery![0];
  bank.structure=null;markGridDirty(dark);dark.batteryCharge=0;
  dark.resources.steel=20;dark.tiles[18][30].natural=dark.tiles[18][31].natural='steel_ore';
  dark.autonomy!.projects=dark.autonomy!.projects.filter(p=>p.goal!=='battery');
  dark.autonomy!.outage=dark.gameTime;
  startHandsFree(dark);advance(dark,40);
  check(counts(dark).battery===2 && dark.resources.steel>=30,'Failed to mine for the reserve shortfall');
  for(const cancel of [true,false]) {
    const camp=scene();camp.resources.steel=75;
    startHandsFree(camp);advance(camp,1);
    const panel=getColonyIndex(camp).blueprints.find(t=>t.blueprint?.structure==='solar_panel');
    check(!!panel,'Solar blueprint required');
    if(cancel)applyToolAtTile(camp,panel!.x,panel!.y,{category:'orders',action:'cancel'},true);
    else {panel!.blueprint=null;markGridDirty(camp)}
    advance(camp,2);endHandsFree(camp);startHandsFree(camp);advance(camp,15);
    check(!!counts(camp).solar_panel!==cancel,'Confused site destruction with a player cancellation');
  }
  check(outfitLimits.steel===32+3*55+3*15 && outfitLimits.veins===9,'Session ceiling drifted from the disclosed plan');
  return {assertions,detail:'Mining before payment, daylight, night outage, flare, cap, user boundary and takeover'};
}
