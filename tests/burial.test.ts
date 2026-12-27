import { permitRecovery, remoteRecovery, startBurial, stepBurial, updateBurials } from '../src/game/ai/burial';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { applyDamageToPawn, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Pawn, Tile } from '../src/game/types';

function grave(t:Tile) {
  t.structure={type:'grave',hp:140,maxHp:140};
}

function camp(handsFree=false,stone=false) {
  const s=createInitialGameState('Farewell','temperate','chill','crashlanded',
    generateStartingCrew('crashlanded',true),[],false,false,true,false);
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.groundItems=[];
  s.crashPods=[];
  s.nextEventAt=99999;
  s.speed=1;
  s.gameTime=18;
  s.simulation={rng:91804,sequence:0,remainder:0};
  for (const row of s.tiles) for (const t of row) Object.assign(t,{
    terrain:'grass',natural:'none',zone:'none',structure:null,blueprint:null,
    designation:'none',cropGrowth:0,fire:0,filth:0,
  });
  const x=Math.floor(s.width/2),y=Math.floor(s.height/2);
  s.tiles[y-1][x].structure={type:'campfire',hp:90,maxHp:90};
  const marker=s.tiles[y][x-5];
  if (stone) grave(marker);
  const [porter,other,body]=s.pawns;
  for (const [i,p] of s.pawns.entries()) {
    Object.assign(p,{x:x+[-5,-7,6][i]+.5,y:y+.5,food:95,rest:95,joy:95,social:95,
      path:[],job:{type:'idle',label:'Idle'},mentalBreakUntil:0});
    p.roles={builder:false,miner:false,doctor:true,hauler:true,researcher:false,cook:false,grower:false};
    p.priorities={builder:0,miner:0,doctor:1,hauler:1,researcher:0,cook:0,grower:0};
  }
  applyDamageToPawn(s,body,500,false);
  s.speed=1;
  if (handsFree) startHandsFree(s);
  s.autonomy!.nextCheck=99999;
  markGridDirty(s);
  return {s,porter,other,body,marker};
}
function distance(a:Pawn,b:Pawn) {
  return Math.hypot(a.x-b.x,a.y-b.y);
}
function run(s:GameState,seconds:number) {
  for(let i=0;i<seconds*30;i++)stepSimulation(s,1/30);
}
// Only this outdoor patch is available for hand digging. The intervening
// farmland is walkable, but cannot be used as a grave.
function limitSoil(s:GameState,marker:Tile) {
  for(const row of s.tiles) for (const t of row) t.terrain='rich_soil';
  for(const row of s.tiles.slice(marker.y+2,marker.y+5)) {
    for(const t of row.slice(marker.x-1,marker.x+3))t.terrain='grass';
  }
  markGridDirty(s);
}
function advanceTo(s:GameState,p:Pawn,phase:'carry'|'inter') {
  for(let i=0;i<30*30 && p.job.type==='bury' && p.job.burialPhase!==phase;i++) {
    stepBurial(s,p,1/30);
    s.gameTime+=1/30;
  }
}
function reload(s:GameState) {
  const raw=JSON.parse(exportCurrentProgress(s));
  raw.tiles=decodeTiles(raw.encodedTiles);
  return migrateGameState(raw);
}
function graves(s:GameState) {
  return getColonyIndex(s).structureTiles.grave??[];
}

export function runBurialTests() {
  let assertions=0;
  function check(ok:unknown,why:string){if(!ok)throw Error('Burial: '+why);assertions++;}
  const saved=Math.random;
  let seed=91804;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try {
    {
      const {s,porter,other,body,marker}=camp(false,true);
      const atDeath=body.x;
      check(s.memorials?.[0]?.id===body.id && body.dead,'real death and memorial');
      chooseUtilityJob(s,porter,20,true);
      check(porter.job.type==='bury' && porter.job.targetId===body.id,'existing grave permits a funeral without a grant');
      chooseUtilityJob(s,other,20,true);
      check(other.job.type!=='bury','only one porter for this person');
      run(s,1);
      check(!body.buried && body.x===atDeath && distance(porter,body)<10 && distance(porter,body)>6,
        'porter walks away from the grave to collect the body');
      run(s,3);
      check(!body.buried && !marker.structure?.buriedName,'empty grave cannot bury someone from across camp');
    }
    {
      const {s,porter,body,marker}=camp(false,true);
      const initial=body.x;
      check(startBurial(s,porter),'stone grave can be used in manual mode');
      advanceTo(s,porter,'carry');
      check(porter.job.burialPhase==='carry' && distance(porter,body)<=1.6 && !body.buried,
        'arrive at the fallen resident before picking up');
      const pickup=porter.x;
      for(let i=0;i<30;i++)stepBurial(s,porter,1/30);
      check(porter.x<pickup && body.x<initial && body.x>marker.x+2 && distance(porter,body)<=1.6,
        'body moves together with its carrier');
      const resumed=reload(s);
      const carrier=resumed.pawns[0],fallen=resumed.pawns[2];
      const before=fallen.x;
      check(!carrier.path.length && carrier.job.burialPhase==='carry','compact save retains the phase, never the path');
      stepBurial(resumed,carrier,1/30);
      check(carrier.path.length>0 && fallen.x<before && before-fallen.x<.2 && distance(carrier,fallen)<.1 &&
        !fallen.buried,'resumed carry rebuilds its path without skipping distance');
      advanceTo(s,porter,'inter');
      check(porter.job.burialPhase==='inter' && Math.hypot(porter.x-marker.x-.5,porter.y-marker.y-.5)<=1.6,
        'arrive at the stone marker to start the funeral');
      for(let i=0;i<60;i++)stepBurial(s,porter,1/30);
      check(!body.buried && !marker.structure?.buriedName,'stone marker needs real work after arriving');
      for(let i=0;i<60 && porter.job.type==='bury';i++)stepBurial(s,porter,1/30);
      check(body.buried && marker.structure?.buriedName===body.name && !marker.structure?.earthGrave &&
        marker.structure?.buriedEpitaph?.includes(body.name),'old stone marker used once and inscribed');
      check(!startBurial(s,porter) && s.memorials?.length===1 && graves(s).length===1,'no duplicate funeral or memorial');
      const copy=reload(s);
      check(graves(copy)[0].structure?.buriedName===body.name && copy.pawns[2].buried &&
        copy.memorials?.[0].id===body.id,'compact save persists stone inscription and identity');
    }
    {
      const {s,porter,body}=camp();
      check(!startBurial(s,porter),'manual mode cannot create graves');
      run(s,14);
      check(!body.buried && !graves(s).length,'manual play waits for a marker');
    }
    {
      const {s,porter,body,marker}=camp(true);
      limitSoil(s,marker);
      const stone=s.resources.stone;
      chooseUtilityJob(s,porter,20,true);
      const tx=porter.job.targetX!,ty=porter.job.targetY!;
      check(porter.job.type==='bury' && porter.job.earthGrave && s.tiles[ty][tx].terrain==='grass' &&
        !isTileEnclosed(s,tx,ty),'Hands-free reserves suitable outdoor ground');
      check(!graves(s).length,'a reservation is not a completed grave');
      advanceTo(s,porter,'inter');
      check(porter.job.burialPhase==='inter' && !body.buried,'carry precedes digging');
      for(let i=0;i<180;i++)stepBurial(s,porter,1/30);
      check(!graves(s).length && !body.buried,'digging takes longer than using a stone marker');
      for(let i=0;i<90 && porter.job.type==='bury';i++)stepBurial(s,porter,1/30);
      const plot=s.tiles[ty][tx].structure;
      check(plot?.earthGrave && plot.buriedName===body.name && body.buried && s.resources.stone===stone,
        'earth grave records the resident without billing stone');
      const log=s.living!.events.filter(e=>e.plan.startsWith('burial-'));
      const decision=log.find(e=>e.kind==='decision');
      const receipt=log.find(e=>e.kind==='effect');
      check(log.length===2 && decision && receipt?.decision===decision.id && receipt.actor===porter.id &&
        receipt.target===body.id && receipt.before==='Unburied' && receipt.after==='Earthen grave' &&
        receipt.x===tx && receipt.y===ty,'Watch records one linked receipt after completion');
      const copy=reload(s);
      check(graves(copy)[0].structure?.earthGrave && copy.pawns[2].buried,'earth marker survives compact reload');
    }
    {
      const {s,porter,body,marker}=camp(true);
      limitSoil(s,marker);
      check(startBurial(s,porter),'empty outdoor site available');
      advanceTo(s,porter,'carry');
      for(let i=0;i<30;i++)stepBurial(s,porter,1/30);
      const x=body.x,y=body.y;
      const copy=reload(s);
      check(copy.pawns[0].job.type!=='bury' && !copy.pawns[2].buried && copy.pawns[2].x===x && !graves(copy).length,
        'reload releases temporary permission and keeps the body where carried');
      endHandsFree(s);
      check(porter.job.type!=='bury' && !porter.path.length && !body.buried && body.x===x && body.y===y,
        'takeover stops transport without moving remains');
      run(s,12);
      check(!graves(s).length && !body.buried,'no stale digging work resumes without permission');
      check(!s.living!.events.some(e=>e.action==='bury'),'no false receipt after cancellation');
    }
    {
      const {s,porter,body,marker}=camp(false,true);
      porter.job={type:'bury',label:'Burying '+body.name,targetId:body.id,
        targetX:marker.x,targetY:marker.y,progress:2.99,progressMax:3.2};
      const restored=reload(s);
      run(restored,.25);
      check(!restored.pawns[2].buried && restored.pawns[2].x===body.x && !graves(restored)[0].structure?.buriedName,
        'legacy job with no carry phase and no path cannot finish remotely');
    }
    {
      const {s,porter,body,marker}=camp(true,true);
      check(startBurial(s,porter) && !porter.job.earthGrave,'existing empty marker takes priority');
      advanceTo(s,porter,'inter');
      marker.structure!.buriedName='Earlier resident';
      markGridDirty(s);
      stepBurial(s,porter,1/30);
      check(porter.job.type!=='bury' && !body.buried && marker.structure?.buriedName==='Earlier resident',
        'occupied marker cannot be overwritten after arrival');
    }
    {
      const {s,porter,body,marker}=camp(false,true);
      const far=s.tiles[marker.y+5][marker.x-2];
      grave(far);
      // Seal the nearer stone without trapping the porter inside it.
      porter.x+=3;
      for(let y=marker.y-1;y<=marker.y+1;y++)for(let x=marker.x-1;x<=marker.x+1;x++) {
        if (x!==marker.x || y!==marker.y) s.tiles[y][x].natural='rock';
      }
      markGridDirty(s);
      check(startBurial(s,porter) && porter.job.targetX===far.x && porter.job.targetY===far.y,
        'unreachable marker does not suppress a reachable fallback');
      far.structure=null;
      markGridDirty(s);
      stepBurial(s,porter,1/30);
      check(!body.buried && !startBurial(s,porter),'no burial into a destroyed or unreachable marker');
    }
    {
      const {s,porter,body}=camp(true);
      for(const row of s.tiles)for(const t of row)t.terrain='rich_soil';
      markGridDirty(s);
      check(!startBurial(s,porter) && !body.buried,'no automatic conversion of rich soil into a cemetery');
    }
    {
      const {s,porter,other,body}=camp(true,true);
      check(startBurial(s,porter),'begin before new casualty');
      advanceTo(s,porter,'carry');
      const at=body.x;
      other.downed=true;
      other.hp=14;
      other.bleeding=1;
      stepBurial(s,porter,1/30);
      check(porter.job.type!=='bury' && !body.buried && body.x===at &&
        !startBurial(s,porter),'living casualty interrupts the funeral');
      other.downed=false;
      other.bleeding=0;
      other.hp=other.maxHp;
      check(startBurial(s,porter),'resume after care from the current position');
      porter.rest=5;
      stepBurial(s,porter,1/30);
      check(porter.job.type!=='bury' && !body.buried,'exhaustion stops nonessential work');
      porter.rest=90;
      s.pawns.push({...other,faction:'raider',id:'active-foe'});
      check(!startBurial(s,porter),'active hostiles delay the funeral');
    }
    {
      const {s,porter,other,body,marker}=camp(false,true);
      s.pawns.push({...body,id:'second-resident',name:'Rain',y:body.y+1});
      check(startBurial(s,porter) && !startBurial(s,other),'two residents cannot share one reserved grave');
      grave(s.tiles[marker.y+4][marker.x]);
      markGridDirty(s);
      check(startBurial(s,other) && other.job.targetId!==porter.job.targetId &&
        other.job.targetY!==porter.job.targetY,'two concurrent funerals claim separate people and graves');
    }
    {
      const {s,porter,body,marker}=camp(true);
      limitSoil(s,marker);
      s.autonomy!.policy.radius=6;
      check(!startBurial(s,porter),'respect the delegated radius even when no marker exists');
      s.autonomy!.policy.radius=16;
      body.awayOnExpeditionId='off-map';
      check(!startBurial(s,porter),'an absent resident cannot be collected from stale coordinates');
      delete body.awayOnExpeditionId;
      s.tiles[marker.y][marker.x+2].fire=1;
      markGridDirty(s);
      check(!startBurial(s,porter),'fire response precedes a funeral');
      s.tiles[marker.y][marker.x+2].fire=0;
      for(const row of s.tiles)for(const t of row)if(t.terrain==='grass')t.zone='grow';
      markGridDirty(s);
      check(!startBurial(s,porter),'never dig over a planned crop field');
    }
    {
      const {s,porter}=camp(true,true);
      porter.hp=porter.maxHp*.14;
      check(!startBurial(s,porter),'a severely weakened resident cannot carry a body');
      porter.hp=porter.maxHp*.20;
      porter.rest=50;
      check(!startBurial(s,porter),'a recovering carrier needs extra rest');
      porter.rest=90;
      porter.bleeding=.01;
      check(!startBurial(s,porter),'even a small untreated bleed delays the funeral');
      porter.bleeding=0;
      s.tiles[1][1].fire=1;
      markGridDirty(s);
      check(startBurial(s,porter),'a stable rested carrier can work despite a distant fire away from the route');
    }
    {
      const {s,body}=camp(true);
      run(s,42);
      check(body.buried && graves(s).length===1 && graves(s)[0].structure?.buriedName===body.name,
        'full simulation schedules, carries, digs and finishes once without commands');
    }
    {
      const {s,porter,body,other}=camp(false,false);
      const odor=(p:Pawn)=>p.thoughts.filter(t=>t.id==='unburied_smell');
      body.x=porter.x+1;
      s.gameTime+=7.9;updateBurials(s);
      check(odor(porter).length===0,'fresh loss has no instant smell');
      s.gameTime+=.2;updateBurials(s);
      check(odor(porter).length===1 && odor(porter)[0].moodDelta===-3,'exposed to nearby remains');
      const second={...body,id:'another',name:'Kay'};
      s.pawns.push(second);updateBurials(s);updateBurials(s);
      check(odor(porter).length===1&&odor(porter)[0].moodDelta===-3,'nearby deaths do not stack');
      second.buried=true;
      const midX=Math.floor(body.x),midY=Math.floor(body.y);
      for(let y=midY-2;y<=midY+2;y++)for(let x=midX-2;x<=midX+2;x++)if(Math.abs(x-midX)===2||Math.abs(y-midY)===2)
        s.tiles[y][x].structure={type:'wood_wall',hp:90,maxHp:90};
      markGridDirty(s);updateBurials(s);
      check(isTileEnclosed(s,porter.x,porter.y)&&odor(porter)[0]?.moodDelta===-6,'confined room intensifies odor');
      check(!odor(other).length,'separate room keeps the smell local');
      body.x=45.5;updateBurials(s);
      check(!odor(porter).length,'odor follows physical remains');
      body.x=porter.x+1;
      const snap=reload(s);updateBurials(snap);
      check(odor(snap.pawns[0]).length===1,'physical age survives a reload');
      body.buried=true;updateBurials(s);
      check(!odor(porter).length,'no residual smell after burial');
      body.buried=false;body.faction='raider';
      updateBurials(s);check(!odor(porter).length,'unrelated hostiles do not add resident odor');
      body.faction='colony';delete body.unburiedSince;
      updateBurials(s);
      check(body.unburiedSince===s.gameTime&&!odor(porter).length,'legacy death starts a local clock');
    }
    {
      const {s,porter,other,body,marker}=camp(true,true);
      applyDamageToPawn(s,other,500,false);s.speed=1;
      s.resources.meal=2;s.resources.wood=0;
      porter.job={type:'research',targetX:22,targetY:17,label:'Studying'};
      s.tiles[17][22].structure={type:'research_bench',hp:90,maxHp:90};markGridDirty(s);
      s.research.progress.electricity=11;
      s.gameTime+=9;updateBurials(s);
      check(String(porter.job.type)==='bury' && !porter.job.earthGrave,'last worker leaves a long study for the first grave');
      check(s.research.progress.electricity===11,'research progress preserved');
      run(s,40);
      check(body.buried && other.buried && graves(s).length===2 && !!marker.structure?.buriedName,
        'one survivor carries both, using the player marker before digging');
      check(s.living?.events.filter(e=>e.action==='bury').length===2,'one receipt per inhabitant');
      check(!porter.thoughts.some(t=>t.id==='unburied_smell'),'all remains buried clears the thought');
    }
    {
      const {s,porter,other,body}=camp(false,true);
      other.drafted=true;
      porter.idleWaitUntil=s.gameTime+999;
      porter.job={type:'idle',label:'Idle'};
      const hostile={...other,id:'attacker',faction:'raider' as const};
      s.pawns.push(hostile);s.gameTime+=9;
      updateBurials(s);
      check(porter.job.type==='idle','threat blocks idle dispatch');
      s.pawns.pop();
      other.downed=true;other.hp=8;other.bleeding=1;other.drafted=false;
      updateBurials(s);check(porter.job.type==='idle','living critical patient blocks idle dispatch');
      other.downed=false;other.bleeding=0;other.hp=other.maxHp;other.drafted=true;
      updateBurials(s);
      check(String(porter.job.type)==='bury','previous threat or idle cooldown did not strand a free grave');
      run(s,24);
      check(body.buried && graves(s).length===1,'safe work resumes after emergency');
    }
    {
      const {s,porter,body,marker,other}=camp(true);
      s.tiles[marker.y][Math.floor(body.x)].terrain='water';
      markGridDirty(s);
      check(startBurial(s,porter),'recover from walkable shallow water');
      advanceTo(s,porter,'inter');
      const site=s.tiles[porter.job.targetY!][porter.job.targetX!];
      check(site.terrain!=='water'&&porter.job.burialPhase==='inter','only dig on dry ground');
      other.job={type:'socialize',targetX:site.x,targetY:site.y,label:'Visiting'};
      other.x=site.x+.5; other.y=site.y+.5;
      for(let i=0;i<270;i++)stepBurial(s,porter,1/30);
      check(!body.buried&&porter.job.burialPhase==='inter'&&(porter.job.progress??0)>=8,'passing friend cannot reset digging or be built over');
      other.x+=2;stepBurial(s,porter,1/30);
      check(body.buried&&site.structure?.buriedName===body.name,'complete once visitor leaves');
    }
    {
      const {s,porter,body,marker}=camp(true);
      body.x=marker.x+27.5;
      check(!startBurial(s,porter),'do not cross the work limit without a grant');
      permitRecovery(s,true);
      check(startBurial(s,porter)&&remoteRecovery(s),'one recovery permission enables distant pickup');
      check(Math.hypot(porter.job.targetX!-marker.x-5,porter.job.targetY!-marker.y+1)<=16,'dig inside work area');
      check(!remoteRecovery(structuredClone(s)),'permission stays local');
      permitRecovery(s,false);stepBurial(s,porter,1/30);
      check(porter.job.type==='idle'&&!body.buried,'revocation stops distant pickup');
      permitRecovery(s,true);
      check(startBurial(s,porter),'restart authorized trip');
      for(let i=0;i<60*30&&!body.buried;i++)stepBurial(s,porter,1/30);
      check(body.buried,'distant resident actually laid to rest');
      endHandsFree(s);startHandsFree(s);
      check(!remoteRecovery(s),'replacement mandate cannot inherit distant permissions');
    }
    return {assertions,detail:'Physical carry, graves, interrupted funerals, local odor and sole survivor'};
  } finally { Math.random=saved; }
}
