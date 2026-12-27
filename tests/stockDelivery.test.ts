import {changeWorkGear, clothStock, requestLayer, saveStraw, startTailoring, stepTailoring, tailoringOrder, type Pattern} from '../src/game/character/wardrobe';
import {canDispatch,deliveryStatus,reconcileDeliveries,stockDeliveryChoice,stepStockDelivery} from '../src/game/ai/stockDelivery';
import {placeBatch,workshop,workshopChoice,stepBatch} from '../src/game/ai/workshop';
import {equipColonistWeapon,stepSimulation} from '../src/game/engine';
import {cancelWeaponOrder,fitBonus,fitsFor,queueWeapon,startWeaponOrder,stepWeaponOrder,weaponQueue} from '../src/game/ai/weaponOrders';
import {createInitialGameState,generateStartingCrew} from '../src/game/mapGen';
import {markGridDirty} from '../src/game/colonyIndex';
import {applyZones,changeZone,undoZone} from '../src/game/zones';
import {decodeTiles,exportCurrentProgress,migrateGameState} from '../src/game/storage';
import type {GameState} from '../src/game/types';

const site={x:29,y:15};
function camp(stock=true){
  const s=createInitialGameState('Parcel post','temperate','chill','crashlanded',generateStartingCrew('crashlanded',true),[],false,false,true,false);
  s.pawns=s.pawns.filter(p=>p.faction==='colony').slice(0,2);
  s.groundItems=[];s.crashPods=[];s.nextEventAt=99999;s.hour=10;s.speed=1;
  s.resources.raw_food=0;s.resources.meal=30;s.resources.steel=25;s.resources.wood=60;
  s.weather.type='clear';
  delete s.stockDelivery;
  for(const row of s.tiles)for(const t of row)Object.assign(t,{
    terrain:'grass',fire:0,zone:'none',zonePolicy:undefined,designation:'none',natural:'none',blueprint:null,structure:null,
  });
  for(const [i,type] of (['loom','sewing_table','forge'] as const).entries())
    s.tiles[15][11+2*i].structure={type,hp:120,maxHp:120};
  for(const [i,p] of s.pawns.entries()){
    Object.assign(p,{x:i?20.5:12.5,y:15.5,food:97,rest:96,joy:96,social:97,job:{type:'idle',label:'Idle'},path:[]});
    p.roles={hauler:!!i,builder:!i,grower:false,miner:false,doctor:false,researcher:false,cook:false};
    p.priorities={hauler:i?1:0,builder:i?0:1,grower:0,miner:0,doctor:0,researcher:0,cook:0};
  }
  markGridDirty(s);
  if(stock)applyZones(s,[site],{category:'zones',zone:'stockpile'});
  return s;
}
function reload(s:GameState){
  const data=JSON.parse(exportCurrentProgress(s));
  data.tiles=decodeTiles(data.encodedTiles);
  return migrateGameState(data);
}
function sew(s:GameState,kind:Pattern){
  const [maker,client]=s.pawns;
  if(!requestLayer(s,client,kind))return false;
  const order=tailoringOrder(s,maker,17);
  if(!order||!startTailoring(s,maker,order))return false;
  for(let i=0;i<900&&maker.job.type==='tailor';i++)stepTailoring(s,maker,1/30,1);
  return !client.sewingRequest;
}
function run(s:GameState,ticks:number){
  for(let i=0;i<ticks;i++)stepSimulation(s,1/30);
}
export function runStockDeliveryTests(){
  let assertions=0;
  function check(ok:unknown,why:string){if(!ok)throw Error('Stock delivery: '+why);assertions++}
  const prev=Math.random;
  let seed=378;
  Math.random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  try{
    {
      const s=camp(),[a,b]=s.pawns;
      saveStraw(s,2);
      check(sew(s,'gloves'),'gloves completed');
      const parcel=s.stockDelivery!.items[0];
      check(parcel.gear?.madeFor===b.id && parcel.gear.maker===a.id && !clothStock(s).tools?.length &&
        !clothStock(s).fiber && !changeWorkGear(s,b,parcel.gear.id),'cost paid but no equipment in remote inventory');
      check(!stockDeliveryChoice(s,a) && canDispatch(s,a),'disabled hauling role respected');
      run(s,5);
      check(b.job.parcel===parcel.id && b.x<20.5 && !parcel.carrier && !clothStock(s).tools?.length,'utility assigns a walk to collect');
      a.roles.hauler=true;a.priorities!.hauler=1;
      check(!stockDeliveryChoice(s,a),'second hauler cannot claim the same package');
      for(let i=0;i<300&&!parcel.carrier;i++)run(s,1);
      check(parcel.carrier===b.id && parcel.x===Math.floor(b.x) && parcel.targetX===site.x,'real pickup and target');
      run(s,35);
      check(parcel.x>13 && parcel.x<site.x && !clothStock(s).tools?.length,'walking across the map with no early credit');
      const copy=reload(s);
      check(copy.stockDelivery!.items.length===1 && !clothStock(copy).tools?.length,'saved load survives with no early credit');
      run(copy,600);
      const ready=clothStock(copy).tools!;
      check(!copy.stockDelivery!.items.length && ready?.length===1 && ready[0].id===parcel.gear!.id &&
        deliveryStatus(copy).some(t=>t.includes('29, 15')),'same gloves stored at actual zone after reload');
      check(changeWorkGear(copy,copy.pawns[1],ready[0].id) && !changeWorkGear(copy,copy.pawns[0],parcel.gear!.id),
        'one owner after delivery');
      run(copy,100);
      check(!ready.length && copy.pawns[1].workGear?.id===parcel.gear!.id,'no stale job delivers a second copy');
    }
    {
      const s=camp(),[,p]=s.pawns;
      saveStraw(s,4);
      check(sew(s,'coat') && !clothStock(s).shelf.length && !p.worn && !requestLayer(s,p,'coat'),'layer still in transit');
      check(stockDeliveryChoice(s,p)?.apply(),'claim layer');
      const box=s.stockDelivery!.items[0];
      for(let i=0;i<240&&!box.carrier;i++)stepStockDelivery(s,p,1/30);
      check(box.carrier===p.id,'fetch before interruption');
      const tile=box.x;
      p.job={type:'move',label:'Manual order'};p.path=[];
      reconcileDeliveries(s);
      check(!box.carrier && box.x===tile && p.job.label==='Manual order' && !clothStock(s).shelf.length,'manual order drops at the real position');
      p.job={type:'idle',label:'Idle'};
      check(stockDeliveryChoice(s,p)?.apply(),'load can be collected again');
      for(let i=0;i<30;i++)stepStockDelivery(s,p,1/30);
      check(changeZone(s,site,'pause')===1,'pause while carrying');
      stepStockDelivery(s,p,1/30);
      check(!box.carrier && !stockDeliveryChoice(s,p) && !clothStock(s).shelf.length &&
        deliveryStatus(s)[0].includes('resume'),'paused stockpile cannot absorb output');
      check(changeZone(s,site,'clear')===1 && !canDispatch(s,p),'removed stockpile is not local storage');
      const copy=reload(s);
      check(!stockDeliveryChoice(copy,copy.pawns[1]) && copy.stockDelivery?.items.length===1,'removed zone survives reload');
      check(undoZone(s)===1 && changeZone(s,site,'activate')===1,'restore destination');
      run(s,600);
      check(clothStock(s).shelf[0]?.id===box.coat?.id && !s.stockDelivery?.items.length,'layer delivered after reactivation');
    }
    {
      const s=camp(),[a,p]=s.pawns;
      check(placeBatch(s,'tools') && workshopChoice(s,a)?.apply(),'forge work claimed');
      for(let i=0;i<400 && a.job.type==='workshop';i++)stepBatch(s,a,1/30,1);
      check(workshop(s).tools===0 && s.resources.steel===21 && s.resources.wood===58 &&
        s.stockDelivery?.items[0].goods==='tools','forged tools unavailable before delivery');
      p.drafted=true;
      check(!stockDeliveryChoice(s,p),'draft prevents dispatch');
      p.drafted=false;
      run(s,650);
      check(workshop(s).tools===10 && !s.stockDelivery!.items.length,'forge bonus available exactly once at destination');
    }
    {
      const s=camp(false);
      saveStraw(s,2);
      check(sew(s,'mitts') && clothStock(s).tools?.length===1 && deliveryStatus(s).some(t=>t.includes('Local storage')),
        'legacy colony without any zone has explicit local storage');
      applyZones(s,[site],{category:'zones',zone:'stockpile'});changeZone(s,site,'clear');
      saveStraw(s,2);
      check(sew(s,'weave') && !clothStock(s).cloth && s.stockDelivery?.items[0].goods==='cloth' &&
        clothStock(s).tools?.length===1,'cleared zone never bypassed, old inventory preserved');
      applyZones(s,[site],{category:'zones',zone:'stockpile'});
      run(s,600);
      check(clothStock(s).cloth===1 && !clothStock(s).fiber && !s.stockDelivery!.items.length,'one woven cloth after physical delivery');
    }
    {
      const s=camp(),[smith,porter]=s.pawns;
      s.weaponStash={knife:1};
      smith.weapon=porter.weapon='fists';
      smith.mood=98;smith.skills.construction=12;
      check(queueWeapon(s,'knife',true) && startWeaponOrder(s,smith,1),'fitted blade claimed at forge');
      for(let n=0;n<700 && smith.job.type==='craft_weapon';n++)stepWeaponOrder(s,smith,1/30,1);
      const pack=s.stockDelivery!.items[0];
      check(!weaponQueue(s).length && pack.weapon?.points===6 && pack.weapon.maker===smith.name &&
        s.resources.steel===13 && s.weaponStash.knife===1 && !fitsFor(s,'knife').length,'paid precision finish held exclusively in parcel');
      check(!cancelWeaponOrder(s,1) && queueWeapon(s,'knife') && cancelWeaponOrder(s,2) &&
        s.stockDelivery!.items[0]===pack && s.resources.steel===13,'another cancelled instruction cannot take the completed piece');
      const damaged=reload(s);
      damaged.weaponOrders!.serial=0;
      check(!stockDeliveryChoice(damaged,damaged.pawns[1]) && deliveryStatus(damaged)[0].includes('mismatch') &&
        damaged.weaponStash?.knife===1,'unmatched parcel in a damaged save cannot create a weapon');
      check(equipColonistWeapon(s,smith.id,'knife',true) && !fitBonus(s,smith) &&
        !equipColonistWeapon(s,porter.id,'knife',true),'older stock can be worn without stealing the grade');
      for(let n=0;n<400&&!pack.carrier;n++)run(s,1);
      check(pack.carrier===porter.id && pack.targetX===site.x && !fitsFor(s,'knife').length,'hauler physically picks up the fitted blade');
      const fresh=reload(s),[owner,courier]=fresh.pawns;
      fresh.stockDelivery!.items.push({...structuredClone(pack),id:'duplicate',carrier:undefined});
      courier.drafted=true;
      reconcileDeliveries(fresh);
      check(!fresh.stockDelivery!.items[0]?.carrier && !fresh.weaponStash?.knife && !fitBonus(fresh,owner),'draft drops saved weapon without credit');
      courier.drafted=false;
      run(fresh,620);
      check(!fresh.stockDelivery!.items.length && fresh.weaponStash?.knife===1 && fitsFor(fresh,'knife')[0]?.maker===owner.name &&
        fitsFor(fresh,'knife')[0].points===6 && !fitBonus(fresh,owner),'one physical weapon and its original mark arrive together');
      check(equipColonistWeapon(fresh,courier.id,'knife',true) && fitBonus(fresh,courier)===.06 &&
        !fitBonus(fresh,owner) && !fresh.weaponStash?.knife,'only the wearer receives the precision grade');
      run(fresh,45);
      check(!fresh.weaponStash?.knife && fitsFor(fresh,'knife').length===1 && fresh.resources.steel===13,'stale job cannot duplicate a fitted item');
    }
    {
      const s=camp();
      s.weaponStash={};
      s.tiles[15][15].structure={type:'table',hp:100,maxHp:100};
      markGridDirty(s);
      check(queueWeapon(s,'knife') && queueWeapon(s,'knife'),'two routine table orders');
      run(s,1350);
      check(!weaponQueue(s).length && !s.stockDelivery?.items.length && s.weaponStash?.knife===2 &&
        !fitsFor(s,'knife').length && s.resources.steel===1,'ordinary AI completes two standard orders and deliveries');
    }
    return {assertions,detail:'Physical sewing and forge deliveries, fitted armory custody, stockpile changes, interruption, reload and local fallback'};
  }finally{Math.random=prev}
}
