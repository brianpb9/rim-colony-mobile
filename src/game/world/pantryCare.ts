import { getColonyIndex, getRoomAt } from '../colonyIndex';
import { SECONDS_PER_DAY } from '../constants';
import { getAmbientTemperature, getColonyPower, addAlert, addThought } from '../engine';
import {
  evaluatePassiveStorage,
  getBestColonyStorageModifier,
  type StorageShelfLifeReport,
} from '../ai/roomDynamics';
import { comfortNeed, settleKitchen, type Dish } from '../recipes';
import type { GameState, Pawn } from '../types';
import { isAtCamp } from '../character/journey';

export type Batch={age:number; shelf:number; poorPrep:boolean};
export type Stomach={id:string; since:number; cook:string; serving:string; dish:string};
export type FoodWatch={version:1;hour:number; spoiled:number; lastLoss?:number; upset:Stomach[]; newest?:string};
export interface CellarShelfLifeState {
  roomId: number;
  kind: StorageShelfLifeReport['kind'];
  roomTemp: number;
  ambientTemp: number;
  insulation: number;
  isColdCellar: boolean;
  spoilageRate: number;
  shelfLifeMultiplier: number;
  label: string;
  active: boolean;
  openDoorCount: number;
  doorHeatPenalty: number;
}
type Serving=NonNullable<GameState['campLife']>['meals'][number];
const H=SECONDS_PER_DAY/24;
const hour=(s:GameState)=>Math.floor(s.gameTime/H+.5);
function watch(s:GameState){
  const w=s.foodWatch;
  if(w?.version===1&&Number.isInteger(w.hour)&&Number.isInteger(w.spoiled)&&Array.isArray(w.upset)&&
    w.upset.every(i=>i&&Number.isFinite(i.since)&&typeof i.id==='string'&&typeof i.dish==='string'))return w;
  return {version:1,hour:hour(s)-1,spoiled:0,upset:[]} as FoodWatch;
}
export function packMeal(s:GameState,p:Pawn,kitchen:{x:number;y:number},dish?:Dish):Batch{
  const kx=Math.floor(kitchen.x),ky=Math.floor(kitchen.y);
  const tile=s.tiles[ky]?.[kx];
  const room=getRoomAt(s,kx,ky);
  const dirt=Math.min(1,Math.max(0,tile?.filth??0));
  const roomDirty=Boolean(room?.enclosed && room.cleanliness<0.45);
  const poorPrep=(dirt>=.65 || roomDirty) && p.skills.cooking<6;
  const life=dish==='stew'?38:dish==='berryCakes'?72:56;
  const bonus=Math.min(8,Math.floor(p.skills.cooking/2));
  const cleanKitchenBonus=room?.enclosed && room.cleanliness>=0.85 && !poorPrep ? 4 : 0;
  return {age:0,shelf:Math.min(80,life+bonus+cleanKitchenBonus-(poorPrep?18:0)),poorPrep};
}
const tracked=(m:Serving)=>!!m.batch&&Number.isFinite(m.batch.age)&&m.batch.age>=0&&
  Number.isFinite(m.batch.shelf)&&m.batch.shelf>=20&&m.batch.shelf<=80;
export const freshness=(m:Serving)=>tracked(m)?1-m.batch!.age/m.batch!.shelf:1;

/**
 * Evaluates live per-room food preservation using roomDynamics.ts thermodynamics.
 * Enclosed stone rooms below 5°C act as genuine Cold Cellars multiplying shelf life.
 */
export function computeCellarShelfLife(s: GameState, targetRoomId?: number): CellarShelfLifeState {
  const ambientTemp = getAmbientTemperature(s);
  const storage =
    targetRoomId !== undefined
      ? evaluatePassiveStorage(s, targetRoomId)
      : getBestColonyStorageModifier(s);

  if (storage.roomId > 0) {
    const isStone = storage.insulation >= 0.8;
    const roomTemp = storage.roomTemp;
    if (roomTemp <= 0 || (storage.hasActiveCooler && roomTemp <= 2)) {
      return {
        roomId: storage.roomId,
        kind: storage.hasActiveCooler ? 'active_freezer' : 'stone_cellar',
        roomTemp,
        ambientTemp,
        insulation: storage.insulation,
        isColdCellar: true,
        spoilageRate: 0,
        shelfLifeMultiplier: Infinity,
        label: storage.hasActiveCooler ? 'Cold cellar (freezer)' : 'Cold cellar (frozen)',
        active: true,
        openDoorCount: storage.openDoorCount,
        doorHeatPenalty: 0,
      };
    }
    if (roomTemp < 5) {
      const baseCellarRate = isStone ? 0.15 : 0.25;
      const rate = Number(Math.min(0.45, baseCellarRate + Math.min(0.12, storage.doorHeatPenalty)).toFixed(2));
      return {
        roomId: storage.roomId,
        kind: isStone ? 'stone_cellar' : storage.kind,
        roomTemp,
        ambientTemp,
        insulation: storage.insulation,
        isColdCellar: true,
        spoilageRate: rate,
        shelfLifeMultiplier: Number((1 / rate).toFixed(2)),
        label: isStone ? 'Cold cellar (<5°C)' : 'Cold storage (<5°C)',
        active: true,
        openDoorCount: storage.openDoorCount,
        doorHeatPenalty: storage.doorHeatPenalty,
      };
    }
    const rate = storage.spoilageRateMultiplier;
    const label =
      storage.kind === 'warm_room'
        ? 'Warm room storage'
        : storage.coolerShedByPower
          ? 'Cooler offline'
          : isStone
            ? 'Stone cellar'
            : 'Sheltered pantry';
    return {
      roomId: storage.roomId,
      kind: storage.kind,
      roomTemp,
      ambientTemp,
      insulation: storage.insulation,
      isColdCellar: false,
      spoilageRate: rate,
      shelfLifeMultiplier: rate > 0 ? Number((1 / rate).toFixed(2)) : Infinity,
      label,
      active: storage.hasActiveCooler,
      openDoorCount: storage.openDoorCount,
      doorHeatPenalty: storage.doorHeatPenalty,
    };
  }

  // Fallback when no enclosed storage room exists yet (including outdoor cooler setups).
  const cooler = getColonyIndex(s).structureTiles.cooler?.some(
    (t) => !t.fire && t.designation !== 'deconstruct' && (t.structure?.hp ?? 0) > 0
  );
  const powered = !!cooler && getColonyPower(s).powered;
  const rate = powered || ambientTemp <= 0 ? 0 : ambientTemp < 10 ? 0.45 : ambientTemp >= 32 ? 1.8 : 1;
  const label = powered
    ? 'Cold storage'
    : ambientTemp <= 0
      ? 'Natural frost'
      : cooler
        ? 'Cooler offline'
        : ambientTemp >= 32
          ? 'Heat exposure'
          : 'Ambient storage';
  return {
    roomId: 0,
    kind: powered ? 'active_freezer' : 'outdoor_stockpile',
    roomTemp: powered ? Math.min(ambientTemp, 0) : ambientTemp,
    ambientTemp,
    insulation: 0,
    isColdCellar: false,
    spoilageRate: rate,
    shelfLifeMultiplier: rate > 0 ? Number((1 / rate).toFixed(2)) : Infinity,
    label,
    active: powered,
    openDoorCount: 0,
    doorHeatPenalty: 0,
  };
}

/**
 * Returns effective shelf-life multiplier & hours for cooked meals or raw_food
 * in the colony's best storage room (or a specific room ID).
 */
export function computeFoodShelfLifeMultiplier(
  s: GameState,
  kind: 'meal' | 'raw_food' = 'meal',
  targetRoomId?: number
): {
  shelfLifeMultiplier: number;
  spoilageRate: number;
  effectiveHours: number;
  isColdCellar: boolean;
  roomTemp: number;
  label: string;
} {
  const cellar = computeCellarShelfLife(s, targetRoomId);
  const baseHours = kind === 'raw_food' ? 72 : 48;
  const effectiveHours =
    cellar.spoilageRate > 0 ? Math.round(baseHours / cellar.spoilageRate) : Infinity;
  return {
    shelfLifeMultiplier: cellar.shelfLifeMultiplier,
    spoilageRate: cellar.spoilageRate,
    effectiveHours,
    isColdCellar: cellar.isColdCellar,
    roomTemp: cellar.roomTemp,
    label: cellar.label,
  };
}

function cooling(s:GameState) {
  const cellar = computeCellarShelfLife(s);
  return {
    label: cellar.label,
    rate: cellar.spoilageRate,
    temp: cellar.ambientTemp,
    roomTemp: cellar.roomTemp,
    active: cellar.active,
    isColdCellar: cellar.isColdCellar,
    shelfLifeMultiplier: cellar.shelfLifeMultiplier,
    storageKind: cellar.kind,
  };
}
export function pantryReport(s:GameState) {
  const w=watch(s), c=cooling(s);
  const meals=(s.campLife?.meals??[]).filter(tracked);
  const left=Math.min(...meals.map(m=>m.batch!.shelf-m.batch!.age));
  const hours=c.rate>0?Math.ceil(left/c.rate):Infinity;
  return {...c,hours,tracked:meals.length,soon:meals.filter(m=>freshness(m)<=.25).length,
    dirty:meals.filter(m=>m.batch?.poorPrep).length,spoiled:w.spoiled,last:w.newest};
}

// Jobs with a named recipient keep their serving through the handoff. Their
// clock stops while the decision is pending, including legacy story saves.
function protectedMeal(s:GameState){
  const arc=s.campLife?.arc;
  if(arc&&(arc.stage==='decide'||arc.stage==='deliver'))
    return s.campLife!.meals.find(m=>m.cook===arc.cook&&m.when>=(arc.asked??0));
}
export function exposedToMeal(s:GameState,p:Pawn,m:Serving){
  if(!tracked(m)||!m.batch!.poorPrep||freshness(m)>.25||p.dead||p.faction!=='colony')return;
  const w=s.foodWatch=watch(s);
  if(w.upset.some(i=>i.id===p.id))return;
  const cook=s.pawns.find(q=>q.id===m.cook)?.name??'an unknown cook';
  w.upset.push({id:p.id,cook:m.cook,since:s.gameTime,serving:m.id,dish:m.dish??'standard'});
  w.newest=p.name+' felt ill after a serving prepared by '+cook+'.';
  addThought(p,'food_upset','Nausea after a risky meal',-5,H*8,s.gameTime);
  addAlert(s,'Kitchen warning',w.newest+' Clean the cooking area.','warn',m.at.x,m.at.y);
}
export function foodCase(s:GameState,p:Pawn){
  const i=watch(s).upset.find(i=>i.id===p.id);
  if(!i)return;
  const elapsed=(s.gameTime-i.since)/H;
  return elapsed<8?{left:Math.ceil(8-elapsed),phase:elapsed<2?'Nausea':elapsed<5?'Cramps':'Recovering'}:undefined;
}
export function stepPantryCare(s:GameState){
  const meals=s.campLife?.meals;
  if(!s.foodWatch&&!meals?.some(tracked))return;
  const w=s.foodWatch=watch(s);
  if(w.hour>=hour(s))return;
  w.hour=hour(s);
  w.upset=w.upset.filter(i=>{
    const p=s.pawns.find(p=>p.id===i.id&&!p.dead);
    if(!p||s.gameTime-i.since>=8*H)return false;
    const t=(s.gameTime-i.since)/H;
    if(isAtCamp(p)&&!p.downed&&!p.drafted&&t>=2&&t<5&&p.job.type!=='sleep')
      p.rest=Math.max(0,p.rest-2);
    return true;
  });
  if(!meals?.length||!s.resources.meal)return;
  if(s.kitchen&&s.kitchen.meals!==Math.floor(s.resources.meal))settleKitchen(s);
  const held=protectedMeal(s);
  // A delivery or another withdrawal may have consumed the portion earlier.
  while(meals.length>Math.floor(s.resources.meal)) {
    const i=meals.findIndex(m=>m!==held);
    if(i<0)break;
    meals.splice(i,1);
  }
  const rate=cooling(s).rate;
  if(!rate)return;
  let lost=0;
  for(let i=meals.length-1;i>=0;i--){
    const m=meals[i];
    if(m===held||!tracked(m)||s.resources.meal<=(held?1:0))continue;
    m.batch!.age+=rate;
    if(m.batch!.age<m.batch!.shelf)continue;
    meals.splice(i,1);
    s.resources.meal--;
    if(s.kitchen)s.kitchen.meals=Math.max(0,s.kitchen.meals-1);
    lost++;
  }
  if(lost){
    const notify=!w.lastLoss||s.gameTime-w.lastLoss>6*H;
    w.spoiled+=lost;
    w.lastLoss=s.gameTime;
    w.newest='Day '+s.day+' · '+lost+' serving'+(lost>1?'s':'')+' spoiled. '+s.resources.meal+' left.';
    if(notify)addAlert(s,'Meals spoiled',w.newest+' Use smaller batches or power a cooler.','warn');
  }
}

// Prefer ready-to-expire safe plates over anonymous stores. Reserve care
// dishes for wounded or grieving diners while other food is available.
export function serveSoon(s:GameState,p:Pawn,meals:Serving[],available:(m:Serving)=>boolean){
  const urgent=meals.some(m=>freshness(m)<=.25);
  if(!urgent)return;
  const needs=!!comfortNeed(s,p);
  const anonymous=s.resources.meal>=meals.length;
  let best=-1,rank=Infinity;
  for(const [i,m] of meals.entries()){
    if(!available(m))continue;
    const f=freshness(m);
    const risk=f<=.25&&m.batch?.poorPrep;
    const penalty=risk?10:0;
    if(anonymous&&(risk||(m.dish==='porridge'&&!needs)))continue;
    const score=penalty+(m.dish==='porridge'&&!needs?2:0)-(m.dish==='porridge'&&needs?2:0)+f;
    if(score<rank){best=i;rank=score}
  }
  if(best<0)return anonymous?-1:undefined;
  if(anonymous&&rank>.25)return -1;
  return best;
}
