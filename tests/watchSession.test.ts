import { startHandsFree, endHandsFree, handsFreeActive, setLivingEnabled } from '../src/game/ai/living';
import { chooseStudy } from '../src/game/ai/research';
import { planAction, setPolicy, policyFor } from '../src/game/ai/projects';
import { findSites } from '../src/game/ai/projectSites';
import { applyToolBatch, stepSimulation, selectResearchTech } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getColonyIndex } from '../src/game/colonyIndex';
import { deleteSaveSlot,exportSaveJson,importSaveJson,loadSaveSlot,saveNewColony } from '../src/game/storage';
import { foodOutlook, provisionPriority } from '../src/game/ai/provisions';
import { pawnAnchor } from '../src/game/character/rest';
import { runWithClock } from '../src/game/simulation';
import type { GameState, Pawn } from '../src/game/types';

export function runWatchSessionTests() {
  let assertions=0;
  const check=(pass:unknown,why:string)=>{if(!pass)throw Error(why);assertions++};
  function fresh(seed=91701) {
    return runWithClock({rng:seed,sequence:10000000,remainder:0},()=>
      createInitialGameState('Workshop','temperate','chill','crashlanded',
        generateStartingCrew('crashlanded',true),[],false,false,true));
  }
  const ticks=(s:GameState,n:number)=>{for(let i=0;i<n;i++)stepSimulation(s,1/30)};
  const restore=(s:GameState)=>{
    check(saveNewColony(s).ok,'Could not serialize test camp');
    const raw=exportSaveJson(s.colonyId)!;
    deleteSaveSlot(s.colonyId!);
    check(importSaveJson(raw).ok,'Could not import camp');
    const loaded=loadSaveSlot(s.colonyId!)!;
    deleteSaveSlot(s.colonyId!);
    return loaded;
  };
  let old=fresh();
  delete old.living; delete old.mapSeed; delete old.simulation;
  const known=old.pawns.map(p=>p.id).join();
  for(let i=0;i<3;i++){
    old=restore(old);
    check(!old.living && !old.workshop && !handsFreeActive(old) && old.pawns.map(p=>p.id).join()===known,'RF-24 invented history');
  }
  const manual=fresh();
  setPolicy(manual,{mode:'manual',overrides:{table:'ask',desk:'manual'}});
  const places=findSites(manual,'sandbag',16).slice(0,2);
  for (const spot of places)check(applyToolBatch(manual,[spot],{category:'build',structure:'sandbag'}).placed===1,'Manual cover plan');
  const previous=manual.resources.wood;
  check(places.length===2 && getColonyIndex(manual).blueprints.length===2,'RF-02 both orders');
  check(startHandsFree(manual) && startHandsFree(manual) && manual.living?.sessions===1,'One grant');
  check(policyFor(manual).mode==='delegate'&&policyFor(manual).overrides.table==='ask'&&
    policyFor(manual).overrides.desk==='manual','Override lost');
  endHandsFree(manual);
  check(getColonyIndex(manual).blueprints.length===2 && manual.resources.wood===previous &&
    policyFor(manual).mode==='manual','RF-02 temporary delegation edited player work');
  const ask=fresh();
  ticks(ask,75);
  check(ask.autonomy?.projects[0]?.status==='proposed'&&!ask.living && !handsFreeActive(ask),'RF-01 implicit acceptance');
  check(startHandsFree(ask),'RF-01 grant');
  ticks(ask,4);
  const project=ask.autonomy!.projects.find(p=>p.status==='gathering')!;
  check(project?.marked.length,'RF-03 no real wood order');
  const mark=project.marked[0];
  for (const scope of ['takeover','cancel','whole'] as const) {
    const trip=structuredClone(ask);
    startHandsFree(trip);
    const active=trip.autonomy!.projects.find(p=>p.id===project.id)!;
    const [cutter,other]=trip.pawns.filter(p=>p.faction==='colony');
    const own=trip.tiles.flat().find(t=>t.natural==='tree' && t.designation==='none' &&
      !active.marked.some(m=>m.x===t.x && m.y===t.y))!;
    own.designation='chop';
    for(const [pawn,tree] of [[cutter,mark],[other,own]] as const) {
      pawn.job={type:'chop',label:'Cutting wood',targetX:tree.x,targetY:tree.y};
      pawn.path=[{x:tree.x,y:tree.y}];
    }
    const manualJob=other.job;
    if(scope==='whole') endHandsFree(trip);
    else planAction(trip,active.id,active.version,scope);
    check(cutter.job.type==='idle' && !cutter.path.length && !active.permissionId,
      'RF-03 abandoned tree still has a worker in transit');
    check(other.job===manualJob && other.path.length===1 && own.designation==='chop',
      'RF-03 player tree order interrupted');
  }
  const fork=restore(ask);
  check(!handsFreeActive(fork)&&fork.autonomy?.policy.mode==='ask'&&fork.tiles[mark.y][mark.x].designation!=='chop','RF-23 unauthorized tree after reload');
  const price=ask.resources.wood;
  planAction(ask,project.id,project.version,'takeover');
  check(!project.marked.length && ask.tiles[mark.y][mark.x].designation!=='chop' &&
    project.status==='cancelled' && ask.resources.wood===price && handsFreeActive(ask),'RF-03 automatic claim survived');
  ticks(ask,90);
  check(project.status==='cancelled'&&!ask.autonomy?.projects.some(p=>p.goal===project.goal&&p!==project),'RF-03 automatic recapture');
  startHandsFree(fork);
  for (let i=0; i<300 && !getColonyIndex(fork).blueprints.some(t=>t.blueprint?.projectId); i++) ticks(fork,1);
  const paidTrip=structuredClone(fork);
  startHandsFree(paidTrip);
  const target=getColonyIndex(paidTrip).blueprints.find(t=>t.blueprint?.projectId)!;
  const builder=paidTrip.pawns.find(p=>p.faction==='colony')!;
  builder.job={type:'build',label:'Building',targetX:target.x,targetY:target.y};
  builder.path=[{x:target.x,y:target.y}];
  const receipt=target.blueprint;
  endHandsFree(paidTrip);
  check(paidTrip.pawns.find(p=>p.id===builder.id)?.job.type==='idle' && !builder.path.length &&
    target.blueprint===receipt && !!target.blueprint?.projectId,'RF-03 builder must stop without losing the blueprint');
  ticks(fork,300);
  const paid=fork.autonomy!.projects.find(p=>p.goal==='dorm');
  check(paid?.paid,'RF-23 dormant grant did not resume');
  const loaded=restore(fork);
  check(!handsFreeActive(loaded)&&loaded.autonomy?.projects.some(p=>p.id===paid!.id&&p.paid)&&
    loaded.resources.wood===fork.resources.wood,'RF-23 duplicate debit on import');
  startHandsFree(loaded);
  ticks(loaded,1500);
  check((getColonyIndex(loaded).structureCounts.bed??0)===3,'RF-23 one finished dorm after load');
  const n=loaded.living!.serial;
  setLivingEnabled(loaded,false);
  ticks(loaded,90);
  check(!startHandsFree(loaded) && !handsFreeActive(loaded) && loaded.living?.serial===n,'Disable should retain history only');
  const core=fresh();
  const team=core.pawns.filter(p=>p.faction==='colony');
  const [a,b]=team;
  startHandsFree(core);
  core.research.unlocked.electricity=true;
  core.research.activeTech=null;
  const short=structuredClone(core);
  startHandsFree(short);
  short.resources.medicine=1;
  chooseStudy(short,short.pawns.find(p=>p.id===a.id)!);
  chooseStudy(core,a);
  check(short.research.activeTech==='medicine_craft' && core.research.activeTech==='stonecutting','Medicine shortage ignored');
  selectResearchTech(short,'stonecutting');
  chooseStudy(short,short.pawns.find(p=>p.id===a.id)!);
  check(short.research.activeTech==='stonecutting' && !short.research.study,'Player research lost');
  const outlook=fresh();
  startHandsFree(outlook);
  const staff=outlook.pawns.filter(p=>p.faction==='colony');
  outlook.resources.meal=1;
  outlook.resources.raw_food=16;
  for (const p of staff){p.roles.cook=false;p.carrying=null;p.mentalBreakUntil=0}
  const alone=foodOutlook(outlook);
  staff[0].roles.cook=true;
  staff[0].priorities!.cook=1;
  const ready=foodOutlook(outlook);
  check(alone.possible===1 && ready.possible>1 && ready.prepared===1,'RF-33 cook capacity double-counted ingredients');
  const priority=provisionPriority(outlook,staff[0],'cook');
  outlook.resources.meal=18;
  check(priority>provisionPriority(outlook,staff[0],'cook'),'RF-33 no actual priority change');
  const [patient,medic]=team;
  patient.job={type:'sleep',label:'Being evacuated'};
  medic.job={type:'rescue',targetId:patient.id,rescuePhase:'evacuating',label:'Carrying'};
  patient.x=medic.x;patient.y=medic.y;
  check(pawnAnchor(core,patient).x>pawnAnchor(core,medic).x && patient.x===medic.x,'Carried patient hidden');
  for(const p of [patient,medic]) {
    p.job={type:'socialize',label:'Practice',lesson:'pair'};
    p.path=[];
  }
  const grouped=JSON.stringify(core.pawns);
  const lhs=pawnAnchor(core,patient),rhs=pawnAnchor(core,medic);
  check(Math.abs(lhs.x-rhs.x)>.55 && grouped===JSON.stringify(core.pawns),'Lesson partners overlap or moved in the world');
  core.pawns.reverse();
  check(pawnAnchor(core,patient).x===lhs.x && pawnAnchor(core,medic).x===rhs.x,'Churned presentation after roster change');
  patient.path=[{x:patient.x,y:patient.y+1}];
  medic.path=[...patient.path];
  check(pawnAnchor(core,patient).x===lhs.x && pawnAnchor(core,medic).x===rhs.x,'Partners collapsed into one figure walking together');
  const fixed=fresh();
  const bare=structuredClone(fixed);
  startHandsFree(fixed);startHandsFree(bare);
  for(let i=0;i<4200;i++){
    stepSimulation(fixed,1/30);
    stepSimulation(bare,1/60);stepSimulation(bare,1/60);
  }
  const domain=(s:GameState)=>JSON.stringify([s.autonomy,s.resources,s.living,s.simulation?.rng,s.workshop,s.pawns.map(p=>[p.id,p.x,p.y,p.hp,p.job])]);
  check(domain(fixed)===domain(bare),'RF-26 decisions depend on frame cadence');
  return {assertions,detail:'Mandate, interruption, import, work receipt, food, research, patient rendering and tick parity'};
}
