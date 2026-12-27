import { getColonyIndex,markGridDirty,campAnchor } from '../src/game/colonyIndex';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState,generateStartingCrew } from '../src/game/mapGen';
import { cropOf,cropPlan,cropKeys,crops,cropYield,foodYield,fieldGrowth,irrigationBoost,type Crop } from '../src/game/fieldCrops';
import { pantry } from '../src/game/recipes';
import { runWithClock } from '../src/game/simulation';
import { saveCopy,loadSaveSlot,deleteSaveSlot,encodeTiles,decodeTiles } from '../src/game/storage';
import { applyZones,changeZone,planCrop,undoZone } from '../src/game/zones';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree,endHandsFree } from '../src/game/ai/living';
import { fieldMandate,fieldOutlook } from '../src/game/ai/fieldExpansion';
import { stepProjects } from '../src/game/ai/projects';
import { findSites,validSite } from '../src/game/ai/projectSites';
import type { GameState,Tile } from '../src/game/types';

function fixture() {
  const s=runWithClock({rng:92801,sequence:1e7,remainder:0},()=>createInitialGameState('Seed beds','temperate',
    'chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false,240841));
  s.pawns=s.pawns.filter(p=>p.faction==='colony');
  s.nextEventAt=1e6;
  s.autonomy!.policy.mode='manual';
  s.speed=1;
  for(const p of s.pawns) {
    p.roles.grower=true;
    if(p.priorities)p.priorities.grower=1;
    p.food=p.rest=p.joy=92;
    p.job={type:'idle',label:'Idle'};p.path=[];
  }
  return s;
}
function load(s:GameState) {
  const saved=saveCopy(s);
  if(!saved.result.ok) throw Error('Field save');
  try {return loadSaveSlot(saved.copy.colonyId!)!;}
  finally {deleteSaveSlot(saved.copy.colonyId!);}
}
function tend(s:GameState,t:Tile,type:'sow'|'harvest'){
  const p=s.pawns[0];
  p.x=t.x+.5;p.y=t.y+.5;p.path=[];
  p.job={type,targetX:t.x,targetY:t.y,label:type,progress:2};
  markGridDirty(s);stepSimulation(s,1/30);
}
function crowd(s:GameState) {
  while(s.pawns.length<8)s.pawns.push({...structuredClone(s.pawns[0]),id:'farmer-'+s.pawns.length});
  s.autonomy!.policy.overrides={dorm:'manual',desk:'manual',wood:'manual',campfire:'manual',table:'manual'};
  s.resources.raw_food=s.resources.meal=0;
  markGridDirty(s);
}
function council(s:GameState){
  s.gameTime+=1;
  stepProjects(s);
}
export function runFieldCropsTests() {
  let assertions=0;
  const check=(ok:unknown,msg:string)=>{if(!ok)throw Error('Fields · '+msg);assertions++;};
  for(const id of cropKeys) {
    const s=fixture();s.pawns.length=1;
    const t=getColonyIndex(s).growTiles[0];
    t.natural='none';t.cropGrowth=0;
    planCrop(s,t,id);
    tend(s,t,'sow');
    check(cropOf(t)===id && t.cropGrowth>=.05 && t.cropGrowth<.06,id+' sow');
    const n=t.cropGrowth;t.cropGrowth=1;
    const next:Crop=id==='cotton'?'yarrow':'cotton';
    check(planCrop(s,t,next)>0 && cropPlan(t)===next && cropOf(t)===id && t.cropGrowth===1,id+' seed swap');
    const decoded=decodeTiles(JSON.parse(JSON.stringify(encodeTiles([[t]]))))[0][0];
    check(cropOf(decoded)===id && cropPlan(decoded)===next && decoded.cropGrowth===1,id+' compact');
    const raw=s.resources.raw_food,med=s.resources.medicine,fiber=s.wardrobe?.fiber??0,goods=pantry(s);
    const q=crops[id];
    check(fieldGrowth(t,1)>0 && n<1 && foodYield(s,t)===(q.product==='food'?q.yield:0),id+' food estimate');
    tend(s,t,'harvest');
    check(t.natural==='none' && cropPlan(t)===next && !t.crop,id+' harvest');
    check(s.resources.raw_food-raw===(q.product==='food'?q.yield:0) &&
      s.resources.medicine-med===(q.product==='medicine'?q.yield:0) &&
      (s.wardrobe?.fiber??0)-fiber===(q.product==='fiber'?q.yield:q.straw??0),id+' payout');
    check(pantry(s).rice-goods.rice===(id==='rice'?6:0) && pantry(s).berries-goods.berries===(id==='berries'?4:0),id+' ingredients');
    tend(s,t,'sow');
    check(cropOf(t)===next && t.cropGrowth<=.06,id+' next planting');
  }
  {
    const s=fixture(),t=getColonyIndex(s).growTiles[0];
    t.natural='crop_rice';t.cropGrowth=.98;
    check(!encodeTiles([[t]])[0][0][11] && foodYield(s,t)===6,'legacy rice');
    planCrop(s,t,'yarrow');planCrop(s,t,'maize');
    const copy=load(s),u=copy.tiles[t.y][t.x];
    check(cropOf(u)==='rice' && cropPlan(u)==='maize' && u.cropGrowth===.98,'live seed swap reload');
    check(undoZone(copy)>0 && cropPlan(u)==='yarrow' && cropOf(u)==='rice','undo reloaded seed swap');
    s.research.unlocked.horticulture=true;
    check(cropYield(s,'rice')===7 && cropYield(s,'yarrow')===2 && cropYield(s,'cotton')===4,'horticulture');
    s.research.unlocked.irrigation=true;
    const r={...t,x:t.x+3,y:t.y+4,structure:{type:'irrigator',hp:1}} as Tile;
    check(irrigationBoost(s,t,[r])===1.35 && irrigationBoost(s,t,[{...r,x:r.x+1}])===1.15 &&
      irrigationBoost(s,t,[{...r,fire:1}])===1.15,'irrigation cap, radius and fire');
    const sand=s.tiles[1][1];
    Object.assign(sand,{terrain:'sand',zone:'none',natural:'none'});
    check(!applyZones(s,[sand],{category:'zones',zone:'grow',crop:'rice'}) &&
      applyZones(s,[sand],{category:'zones',zone:'grow',crop:'aloe'})===1 && !planCrop(s,sand,'rice'),'sand soil');
  }
  {
    const s=fixture();crowd(s);
    const plots=()=>getColonyIndex(s).growTiles;
    const before=plots().length;
    council(s);
    check(!fieldMandate(s) && plots().length===before,'no mandate');
    s.autonomy!.policy.overrides.farm='manual';
    startHandsFree(s);council(s);
    check(!fieldMandate(s) && plots().length===before,'manual override');
    s.autonomy!.policy.overrides.farm='ask';council(s);
    check(!fieldMandate(s) && plots().length===before,'ask override');
    delete s.autonomy!.policy.overrides.farm;
    s.pawns[0].downed=true;council(s);
    check(plots().length===before,'expanded during rescue');
    s.pawns[0].downed=false;
    s.resources.meal=100;
    check(fieldOutlook(s).target===24,'well-stocked crew');
    s.resources.meal=0;
    check(fieldOutlook(s).target===32,'thin reserve');
    const site=findSites(s,'farm',s.autonomy!.policy.radius)[0];
    check(!!site,'no clean site');
    const denied=s.tiles[site.y][site.x];denied.zonePolicy='cleared';
    check(!validSite(s,'farm',site,s.autonomy!.policy.radius),'protected tile');
    const index=getColonyIndex(s),base=campAnchor(s,index.structureTiles.campfire,index.stockpileTiles);
    const original=new Set(plots());
    council(s);
    check(plots().length===before+4,'first block '+JSON.stringify(s.autonomy!.projects.map(p=>[p.goal,p.status,p.blocked])));
    council(s);
    check(plots().length===before+4,'premature duplicate');
    const added=plots().filter(t=>!original.has(t));
    check(added.every(t=>Math.hypot(t.x-base.x,t.y-base.y)>=5 && t.x!==base.x && t.y!==base.y &&
      t.zonePolicy!=='cleared' && !t.structure && !t.blueprint) && !added.includes(denied),'camp paths or housing');
    for(const t of added)tend(s,t,'sow');
    council(s);council(s);
    check(plots().length===before+8,'no second block after real sowing');
    const fresh=plots().filter(t=>!original.has(t) && !added.includes(t));
    check(new Set(fresh.map(t=>t.x)).size===2 && new Set(fresh.map(t=>t.y)).size===2,'fragmented plot');
    check(s.autonomy!.projects.some(p=>p.goal==='farm' && p.reason.includes('8 people')),'missing rationale');
    check(!fieldMandate(load(s)),'grant persisted on reload');
    changeZone(s,fresh[0],'pause');
    const paused=plots().length;
    council(s);
    check(plots().length===paused,'player pause bypassed');
    endHandsFree(s);council(s);
    check(!fieldMandate(s) && plots().length===paused,'takeover');
  }
  {
    const s=fixture(),initial=new Set(getColonyIndex(s).growTiles);
    crowd(s);s.resources.meal=16;
    activateAutopilot(s);
    for(let i=0;i<30*65;i++)stepSimulation(s,1/30);
    const beds=getColonyIndex(s).growTiles.filter(t=>!initial.has(t));
    check(beds.length>=8 && beds.length<=20 && beds.length%4===0,'unassisted population response');
    check(beds.filter(t=>t.natural==='crop_rice').length>=4,'no real plantings');
    const seen=new Set<Tile>();
    for(const seed of beds) {
      if(seen.has(seed))continue;
      const strip=[seed];seen.add(seed);
      for(const t of strip)for(const near of beds) {
        if(!seen.has(near) && Math.abs(t.x-near.x)+Math.abs(t.y-near.y)===1){seen.add(near);strip.push(near);}
      }
      const w=new Set(strip.map(t=>t.x)).size,h=new Set(strip.map(t=>t.y)).size;
      check(strip.length===w*h && Math.min(w,h)===2 && Math.max(w,h)<=8,'unassisted plot must be rectangular');
    }
  }
  return {assertions,detail:cropKeys.length+' crops, rooted harvest identity, storage, irrigation, soil, pantry, adaptive field plans and takeover'};
}
