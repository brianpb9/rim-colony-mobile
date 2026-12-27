import {getColonyIndex,markGridDirty} from '../src/game/colonyIndex';
import {applyToolAtTile,applyToolBatch,getDragTiles,stepSimulation} from '../src/game/engine';
import {createInitialGameState,generateStartingCrew} from '../src/game/mapGen';
import {runWithClock} from '../src/game/simulation';
import {deleteSaveSlot,loadSaveSlot,saveGame} from '../src/game/storage';
import {findSites,validSite} from '../src/game/ai/projectSites';
import {applyZones,changeZone,hasStorage,reviewedCells,undoZone,zoneArea,zoneTargets} from '../src/game/zones';
import type {GameState,Tile} from '../src/game/types';

const clear={category:'zones',zone:'clear'} as const;
const farm={category:'zones',zone:'grow'} as const;
const stock={category:'zones',zone:'stockpile'} as const;
const disassemble={category:'orders',action:'deconstruct'} as const;
function setup(seed:number) {
  const s=runWithClock({rng:seed,sequence:10000000,remainder:0},()=>createInitialGameState(
    'Zone care','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false));
  // A fixed, mixed 4×3 brush fixture independent of generated plots.
  const {x:cx,y:cy}=s.landing!;
  for(const t of s.tiles.flat()){
    t.zone='none';
    if(Math.abs(t.y-cy)<=1 && Math.abs(t.x-cx)>=2 && Math.abs(t.x-cx)<=5){
      t.zone=t.x<cx?'stockpile':'grow';
      t.terrain=t.x<cx?'grass':'rich_soil';
    }
  }
  markGridDirty(s);
  s.nextEventAt=100000;
  s.speed=1;
  s.autonomy!.policy.mode='manual';
  return s;
}
function step(s:GameState,n:number) {for (let i=0;i<n;i++) stepSimulation(s,1/30);}
function physical(t:Tile) {
  return JSON.stringify([t.terrain,t.natural,t.naturalHp,t.cropGrowth,t.structure,t.designation,t.blueprint,t.fire,t.filth]);
}
function load(s:GameState) {
  try {
    if (!saveGame(s).ok) throw new Error('Zone save failed');
    const copy=loadSaveSlot(s.colonyId!);
    if(!copy) throw new Error('Zone reload failed');
    return copy;
  } finally {deleteSaveSlot(s.colonyId!);}
}

export function runZoneCareTests() {
  let assertions=0;
  function check(ok:unknown,message:string) {
    if (!ok) throw new Error('Zone care · '+message);
    assertions++;
  }
  const oldDate=Date.now,oldRandom=Math.random;
  try {
    for(let seed=92801;seed<=92816;seed++) {
      let rng=seed;
      Date.now=()=>1798361109187+seed*1000;
      Math.random=()=>((rng=(Math.imul(rng,1664525)+1013904223)>>>0)/4294967296);
      const s=setup(seed);
      const {x:cx,y:cy}=s.landing!;
      const t=(x:number,y=0)=>s.tiles[cy+y][cx+x];
      const field=t(2),store=t(-3),vacant=t(1),rice=t(3);
      const walls=[t(-5),t(-4),t(-2),t(5)];
      store.terrain='wood_floor';
      rice.natural='crop_rice';rice.cropGrowth=.5;rice.naturalHp=30;
      for (const wall of walls) wall.structure={type:'wood_wall',hp:85,maxHp:85};
      markGridDirty(s);
      const points=getDragTiles(cx-5,cy,cx+5,cy,clear);
      const before=points.map(p=>physical(s.tiles[p.y][p.x]));
      const inventory=JSON.stringify([s.resources,s.groundItems]);
      check(!applyToolAtTile(s,vacant.x,vacant.y,clear) && !s.zoneUndo?.length,'empty tile created an edit');
      check(zoneTargets(s,points,clear).length===8 && zoneTargets(s,points,clear,'stockpile').length===4,'mixed preview includes an empty tile');
      const grower=s.pawns.find(p=>p.faction==='colony')!;
      grower.job={type:'sow',targetX:field.x,targetY:field.y,label:'Sow'};
      grower.path=[{x:field.x+.5,y:field.y+.5}];
      check(changeZone(s,field,'lastHarvest')===12 && !grower.path.length && String(grower.job.type)==='idle','new sowing not stopped');
      check(getColonyIndex(s).harvestTiles.includes(rice) && !getColonyIndex(s).growTiles.length,'last harvest not offered');
      check(changeZone(s,store,'pause')===12 && !getColonyIndex(s).stockpileTiles.length,'paused stockpile still active');
      for (const w of walls) check(!applyToolAtTile(s,w.x,w.y,disassemble) && w.designation==='none','overlap marked wall without consent');
      check(reviewedCells(s,{mode:'structures',points}).cells.length===5,'structure preview omitted a wall or fire');
      check(applyZones(s,points,clear,'grow')===4 && store.zone==='stockpile','filter touched wrong tiles');
      check(undoZone(s)===4 && field.zonePolicy==='lastHarvest','undo lost harvest policy');
      check(applyToolBatch(s,points,clear).placed===8,'drag size mismatch');
      check(points.every((p,i)=>physical(s.tiles[p.y][p.x])===before[i]),'tile layer changed');
      check(JSON.stringify([s.resources,s.groundItems])===inventory,'inventory changed');
      check(!applyToolAtTile(s,field.x,field.y,{...farm,source:'project'}),'AI rezoned a cleared field');
      const copy=load(s);
      const tile=(t:Tile)=>copy.tiles[t.y][t.x];
      check(tile(field).zonePolicy==='cleared' && tile(rice).cropGrowth===.5,'reload damaged crop or exclusion');
      step(copy,42);
      check(copy.gameTime>s.gameTime+1 && tile(rice).cropGrowth>.5 && tile(rice).zone==='none','unmanaged crop stopped growing');
      check(walls.every(w=>tile(w).structure?.hp===85 && tile(w).designation==='none'),'wall damaged after advancing');
      check(tile(store).terrain==='wood_floor' && tile(store).zone==='none','lost the floor on load');
      check(undoZone(copy)===8 && tile(store).zonePolicy==='paused' && tile(rice).zonePolicy==='lastHarvest','restore mixed paused zone after reload');
      check(changeZone(copy,tile(store),'activate')===12 && getColonyIndex(copy).stockpileTiles.length===9,'unusable destinations not excluded');
      check(applyToolAtTile(copy,walls[0].x,walls[0].y,{...disassemble,confirmedStructure:true}) &&
        tile(walls[0]).zone==='stockpile' && tile(walls[0]).designation==='deconstruct','explicit structure target unavailable');
      check(!applyToolAtTile(copy,store.x,store.y,{...disassemble,confirmedStructure:true}),'deconstruct accepted a floor');
    }
    const s=setup(92804);
    const spot=findSites(s,'farm',16)[0];
    check(spot && validSite(s,'farm',spot,16),'fixture lacks a farm');
    check(applyZones(s,[spot],farm)===1 && applyZones(s,[spot],clear)===1 &&
      !validSite(s,'farm',spot,16),'planner ignored a player deletion');
    check(applyZones(s,[spot],farm)===1 && !s.tiles[spot.y][spot.x].zonePolicy,'manual reclaim blocked');
    {
      const s=setup(92805);
      const a=getColonyIndex(s).growTiles[0];
      const extra=s.tiles[a.y][a.x-1], remote=s.tiles[a.y][a.x-3];
      changeZone(s,a,'pause');
      const resize={x:a.x,y:a.y,kind:'grow'} as const;
      check(applyZones(s,[extra,remote],{...farm,resize})===1 && extra.zonePolicy==='paused' &&
        remote.zone==='none','resize crossed a gap');
      check(zoneArea(s,extra).length===13,'new tile did not inherit policy');
      check(applyZones(s,[a,extra,...getColonyIndex(s).stockpileTiles],{...clear,resize})===2,'trim touched another zone');
      check(undoZone(s)===2 && zoneArea(s,a).length===13,'trim undo failed');
    }
    {
      const s=setup(92806);
      const t=getColonyIndex(s).growTiles[0];
      t.natural='crop_rice';t.cropGrowth=1;
      const p=s.pawns.find(p=>p.faction==='colony')!;
      p.job={type:'harvest',targetX:t.x,targetY:t.y,label:'Gather'};
      p.x=t.x+.5;p.y=t.y+.5;p.path=[];
      changeZone(s,t,'pause');
      check(String(p.job.type)==='idle' && !getColonyIndex(s).harvestTiles.length,'paused harvest reservation retained');
      step(s,85);
      check(t.natural==='crop_rice' && t.cropGrowth===1,'paused crop harvested automatically');
      const food=s.resources.raw_food;
      changeZone(s,t,'lastHarvest');
      p.job={type:'harvest',targetX:t.x,targetY:t.y,label:'Gather'};
      p.x=t.x+.5;p.y=t.y+.5;p.path=[];
      step(s,240);
      check(String(t.natural)==='none' && t.zonePolicy==='lastHarvest' && s.resources.raw_food>food,'last harvest never reached stores');
      step(s,100);
      check(String(t.natural)==='none','last harvest reseeded');
    }
    {
      const s=setup(92807);
      const worker=s.pawns.find(p=>p.faction==='colony')!;
      const {x:cx,y:cy}=s.landing!;
      const original=getColonyIndex(s).stockpileTiles[0];
      const alternate=s.tiles[cy+3][cx+4];
      s.groundItems=[{x:cx+.5,y:cy+2.5,id:'zone-crate',type:'steel',amount:27}];
      worker.job={type:'haul',targetId:'zone-crate',label:'Fetch'};
      const steel=s.resources.steel;
      changeZone(s,original,'pause');
      check(String(worker.job.type)==='idle' && s.groundItems.length===1,'cancelled pickup lost loose cargo');
      changeZone(s,original,'activate');
      worker.x=cx+.5;worker.y=cy+2.5;
      worker.job={type:'haul',targetId:'zone-crate',label:'Fetch'};worker.path=[];
      step(s,1);
      check(worker.carrying?.amount===27 && !s.groundItems.length,'no physical pickup');
      applyZones(s,[alternate],stock);
      changeZone(s,original,'pause');
      check(worker.carrying?.amount===27 && worker.job.targetX===alternate.x && worker.job.targetY===alternate.y &&
        worker.path.length>0 && s.resources.steel===steel,'cargo not routed to a real stockpile');
      const copy=load(s);
      const carrier=copy.pawns.find(p=>p.id===worker.id)!;
      step(copy,1);
      check(carrier.carrying?.amount===27 && copy.resources.steel===steel && carrier.path.length>0,
        'reload delivered distant cargo instantly');
      step(copy,88);
      check(!carrier.carrying && copy.resources.steel===steel+27,'delivery did not credit exactly once');
      changeZone(s,alternate,'clear');
      const dropped=s.groundItems[0];
      check(!hasStorage(s,worker) && !worker.carrying && dropped?.amount===27 && dropped.x===worker.x &&
        dropped.y===worker.y && s.resources.steel===steel,'unroutable load vanished or was credited');
      step(s,80);
      check(s.groundItems[0]?.amount===27 && s.resources.steel===steel,'paused warehouse accepted deliveries');
    }
  } finally {Math.random=oldRandom;Date.now=oldDate;}
  return {assertions,detail:'16 First Roof zone fixtures, 64 guarded walls, pause, harvest, resize, hauling, reload and undo'};
}
