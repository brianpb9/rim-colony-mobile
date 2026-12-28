import type {GameState,Pawn,Tile,WeaponType} from '../types';
import {WEAPONS} from '../constants';
import type {CarvedSculpture,Coat,FrontierManual,WorkGear} from '../character/wardrobe';
import {availableForAssignment,isAtCamp} from '../character/journey';
import {getColonyIndex,isTileEnclosed} from '../colonyIndex';
import {movePawnAlongPath,addFloatingText} from '../engine';
import {findPath,isTileWalkable,canColonyReach} from '../pathfinding';
import {settleKitchen} from '../recipes';
import {emitLiving,handsFreeActive} from './living';

export type DeliveryGoods='cloth'|'flour'|'tools'|'picks'|'medicine'|'meal';
type BenchPiece={id:number;weapon:WeaponType;maker:string;points?:2|4|6};
type Product={gear?:WorkGear;coat?:Coat;manual?:FrontierManual;sculpture?:CarvedSculpture;goods?:DeliveryGoods;amount?:number;autoEquip?:boolean;weapon?:BenchPiece};
export type Parcel=Product&{
  id:string;name:string;x:number;y:number;targetX?:number;targetY?:number;
  carrier?:string;session?:number;decision?:string;
};
export type StockDelivery={items:Parcel[];serial:number;hasZone?:boolean;last?:string};
export interface StorageSummary{
  tiles:number;warehouseTiles:number;shelfTiles:number;usedSlots:number;totalCapacity:number;freeSlots:number;full:boolean;
}
export interface IndoorDepotInventory {
  indoorShelfCount: number;
  indoorStockpileCount: number;
  coats: Coat[];
  workGear: WorkGear[];
  weapons: Record<string, number>;
  tools: number;
  picks: number;
  flour: number;
  cloth: number;
  fiber: number;
  medicine: number;
  meals: number;
  manuals: FrontierManual[];
  sculptures: CarvedSculpture[];
  totalDistinctGoods: number;
}
const activeShelf=(t?:Tile):t is Tile=>!!t && t.structure?.type==='shelf' && t.structure.hp>0 &&
  t.designation!=='deconstruct' && t.zonePolicy!=='paused' && !t.fire && t.terrain!=='water' &&
  !t.blueprint && isTileWalkable(t);
const active=(t?:Tile):t is Tile=>!!t && !t.fire && t.terrain!=='water' && !t.blueprint && isTileWalkable(t) &&
  ((t.zone==='stockpile' && !t.zonePolicy) || activeShelf(t));
const position=(p:Pawn)=>({x:Math.floor(p.x),y:Math.floor(p.y)});
const at=(p:Pawn,t:{x:number;y:number})=>Math.floor(p.x)===t.x && Math.floor(p.y)===t.y;
const items=(s:GameState):Parcel[]=>Array.isArray(s.stockDelivery?.items)?s.stockDelivery.items:[];
export function storageTiles(s:GameState):Tile[]{
  const idx=getColonyIndex(s);
  const shelves=(idx.structureTiles.shelf??[]).filter(activeShelf);
  if(!shelves.length)return idx.stockpileTiles.filter(active);
  const seen=new Set<Tile>();
  const out:Tile[]=[];
  for(const t of idx.stockpileTiles)if(active(t)&&!seen.has(t)){seen.add(t);out.push(t);}
  for(const t of shelves)if(!seen.has(t)){seen.add(t);out.push(t);}
  return out;
}
export function tileStorageCapacity(s:GameState,t?:Tile):number{
  if(!active(t))return 0;
  const indoor=isTileEnclosed(s,t.x,t.y);
  if(t.structure?.type==='shelf')return indoor?8:6;
  return indoor?5:3;
}
export function tileStorageLoad(s:GameState,t:Tile,ignoreParcelId?:string):number{
  let load=0;
  for(const g of s.groundItems)if(Math.floor(g.x)===t.x && Math.floor(g.y)===t.y)load++;
  for(const o of items(s))if(o.id!==ignoreParcelId && o.carrier && o.targetX===t.x && o.targetY===t.y)load++;
  return load;
}
export function storageSummary(s:GameState):StorageSummary{
  const tiles=storageTiles(s);
  let warehouseTiles=0,shelfTiles=0,usedSlots=0,totalCapacity=0;
  for(const t of tiles){
    if(isTileEnclosed(s,t.x,t.y))warehouseTiles++;
    if(t.structure?.type==='shelf')shelfTiles++;
    const cap=tileStorageCapacity(s,t);
    const load=tileStorageLoad(s,t);
    totalCapacity+=cap;
    usedSlots+=Math.min(cap,load);
  }
  const freeSlots=Math.max(0,totalCapacity-usedSlots);
  return {tiles:tiles.length,warehouseTiles,shelfTiles,usedSlots,totalCapacity,freeSlots,full:tiles.length>0&&freeSlots===0};
}
const usedZone=(s:GameState)=>!!s.stockDelivery?.hasZone || !!storageTiles(s).length ||
  s.tiles.some(r=>r.some(t=>t.zone==='stockpile'));
const owner=(s:GameState,o:Parcel)=>s.pawns.find(p=>!p.dead && !p.downed && !p.drafted &&
  p.job.type==='haul' && p.job.parcel===o.id && isAtCamp(p));
const canCarry=(s:GameState,p:Pawn)=>availableForAssignment(s,p) && !p.drafted && !p.carrying &&
  !!p.roles.hauler && p.priorities?.hauler!==0 && !p.bleeding && p.food>20 && p.rest>15 &&
  p.mentalBreakUntil<=s.gameTime && !s.defense && !s.pendingRaidNegotiation &&
  !s.pawns.some(q=>!q.dead && !q.downed && !q.fleeing && isAtCamp(q) &&
    (q.faction==='animal'||q.faction==='raider'));

function validPiece(s:GameState,o:Parcel) {
  if(!o.weapon)return true;
  const {id,weapon,maker,points}=o.weapon,q=s.weaponOrders;
  return !!q && Number.isSafeInteger(q.serial) && Number.isSafeInteger(id) && id>0 && id<=q.serial &&
    !!WEAPONS[weapon]?.craftCost && typeof maker==='string' && (points===undefined || [2,4,6].includes(points)) &&
    Array.isArray(q.items) && !q.items.some(a=>a?.id===id) &&
    (q.fits===undefined || Array.isArray(q.fits) && !q.fits.some(f=>f?.id===id));
}
function putAway(s:GameState,o:Parcel) {
  if(o.weapon){
    // Neither the inventory nor its quality ledger has a copy while in transit.
    // The order id, rather than the carrier's identity, follows the finished item.
    const {id,weapon,maker,points}=o.weapon,q=s.weaponOrders;
    if(!q || !validPiece(s,o))return;
    const stock=s.weaponStash??={};
    stock[weapon]=(stock[weapon]??0)+1;
    if(points)(q.fits??=[]).push({id,weapon,maker,points});
    return;
  }
  const g=o.gear,c=o.coat;
  if(g||c) {
    const w=s.wardrobe??={version:1,fiber:0,cloth:0,serial:0,shelf:[]};
    const item=(g??c)!;
    const wearer=s.pawns.find(p=>p.id===item.madeFor);
    const fit=o.autoEquip && wearer && availableForAssignment(s,wearer) && !wearer.drafted &&
      !wearer.bleeding && wearer.mentalBreakUntil<=s.gameTime && !wearer.sewingRequest;
    if(g && !w.tools?.some(a=>a.id===g.id) && !s.pawns.some(p=>p.workGear?.id===g.id)) {
      if(fit && wearer && !wearer.gearLocked && !wearer.workGear && handsFreeActive(s) &&
          o.session===s.living?.sessions)wearer.workGear=g;
      else(w.tools??=[]).push(g);
    }
    if(c && !w.shelf.some(a=>a.id===c.id) && !s.pawns.some(p=>p.worn?.id===c.id)) {
      if(fit && wearer && !wearer.layerLocked && !wearer.worn &&
          (o.session===undefined || handsFreeActive(s) && o.session===s.living?.sessions))wearer.worn=c;
      else w.shelf.push(c);
    }
    return;
  }
  if(o.manual){
    const w=s.wardrobe??={version:1,fiber:0,cloth:0,serial:0,shelf:[]};
    const list=(w.manuals??=[]);
    if(list.length<6 && !list.some(m=>m.id===o.manual!.id))list.push(o.manual);
    return;
  }
  if(o.sculpture){
    const w=s.wardrobe??={version:1,fiber:0,cloth:0,serial:0,shelf:[]};
    const list=(w.sculptures??=[]);
    if(list.length<6 && !list.some(sc=>sc.id===o.sculpture!.id))list.push(o.sculpture);
    return;
  }
  const n=o.amount??0;
  if(!Number.isSafeInteger(n)||n<=0||n>100)return;
  if(o.goods==='meal'||o.goods==='medicine'){
    s.resources[o.goods]+=n;settleKitchen(s);
  }else if(o.goods==='cloth'){
    (s.wardrobe??={version:1,fiber:0,cloth:0,serial:0,shelf:[]}).cloth+=n;
  }else if(o.goods==='flour'||o.goods==='tools'||o.goods==='picks'){
    (s.productionQueue??={serial:0,flour:0,picks:0,tools:0,orders:[]})[o.goods]+=n;
  }
}

// A parcel owns its payload exclusively until it reaches an active stockpile.
// Colonies which never designated storage retain the old local handoff.
export function sendStock(s:GameState,p:Pawn,name:string,product:Product,automatic=false){
  const book=s.stockDelivery??={items:[],serial:0};
  const o:Parcel={...product,...position(p),name,id:'parcel-'+(++book.serial),
    session:automatic?s.living?.sessions:undefined};
  if(!usedZone(s)){
    putAway(s,o);
    book.last=name+' · Stored locally.';
    return false;
  }
  book.hasZone=true;
  book.items.push(o);
  return true;
}

function release(p:Pawn,o?:Parcel){
  if(o){
    delete o.carrier;delete o.targetX;delete o.targetY;
  }
  if(p.job.type==='haul' && p.job.parcel){
    p.job={type:'idle',label:'Idle'};p.path=[];p.idleWaitUntil=0;
  }
}
export function reconcileDeliveries(s:GameState){
  for(const o of items(s)){
    if(!o.carrier)continue;
    const p=s.pawns.find(q=>q.id===o.carrier);
    if(!p || p.job.type!=='haul' || p.job.parcel!==o.id || !canCarry(s,p)){
      // Leave the parcel at the last tile reached, never at the next destination.
      delete o.carrier;delete o.targetX;delete o.targetY;
      if(p?.job.parcel===o.id)release(p);
    }
  }
}
function pathTo(s:GameState,p:Pawn,t:Tile){
  if(!isTileWalkable(t)||t.fire)return;
  if(!canColonyReach(s,p.x,p.y,t.x,t.y))return;
  const path=findPath(s,p.x,p.y,t.x,t.y,{faction:'colony'});
  if(!path.length&&!at(p,t) || path.some(a=>s.tiles[Math.floor(a.y)][Math.floor(a.x)].fire))return;
  return path;
}
function reachableStorage(s:GameState,x:number,y:number){
  return storageTiles(s).filter(t=>canColonyReach(s,x,y,t.x,t.y));
}
function dropSite(s:GameState,x:number,y:number,ignoreParcelId?:string){
  const candidates=reachableStorage(s,x,y).map(t=>({
    t,
    load:tileStorageLoad(s,t,ignoreParcelId),
    cap:tileStorageCapacity(s,t),
    indoor:isTileEnclosed(s,t.x,t.y),
    shelf:t.structure?.type==='shelf',
  })).filter(c=>c.load<c.cap);
  if(!candidates.length)return undefined;
  const score=(c:typeof candidates[number])=>
    (x-c.t.x)**2+(y-c.t.y)**2 + c.load*9 - (c.shelf?25:0) - (c.indoor?16:0);
  return candidates.sort((a,b)=>score(a)-score(b))[0]?.t;
}
export function stockDeliveryChoice(s:GameState,p:Pawn){
  if(!items(s).length || p.job.type!=='idle' || !canCarry(s,p))return;
  const waiting=items(s);
  // A requested weapon shouldn't wait behind a rolling supply of routine batches.
  const ordered=waiting.some(o=>o.weapon)?[...waiting].sort((a,b)=>Number(!!b.weapon)-Number(!!a.weapon)):waiting;
  for(const o of ordered){
    if(o.carrier || owner(s,o) || !validPiece(s,o))continue;
    const t=s.tiles[o.y]?.[o.x];
    if(!t || !dropSite(s,o.x,o.y,o.id))continue;
    const path=pathTo(s,p,t);
    if(!path)continue;
    return {jobType:'haul' as const,label:'Collecting '+o.name,reason:'Finished work awaiting storage',orderedWeapon:!!o.weapon,
      apply:()=>{
        if(!items(s).includes(o)||owner(s,o)||o.carrier||p.job.type!=='idle'||!canCarry(s,p))return false;
        p.path=path;
        p.job={type:'haul',label:'Collecting '+o.name,parcel:o.id,targetX:o.x,targetY:o.y};
        return true;
      }};
  }
}
export function stepStockDelivery(s:GameState,p:Pawn,dt:number){
  const o=items(s).find(a=>a.id===p.job.parcel);
  if(!o || owner(s,o)!==p || (o.carrier && o.carrier!==p.id))return release(p);
  if(!canCarry(s,p)||!validPiece(s,o))return release(p,o);
  const source=s.tiles[o.y]?.[o.x];
  if(!source||source.fire)return release(p,o);
  if(!o.carrier && at(p,o)){
    o.carrier=p.id;p.path=[];
    o.decision=emitLiving(s,{kind:'decision',actor:p.id,plan:o.id,text:'I’ll take '+o.name+' to the stockpile.',
      x:o.x,y:o.y,why:'Finished work is awaiting delivery.'});
  }
  const carried=!!o.carrier;
  let t:Tile|undefined=carried?s.tiles[o.targetY??-1]?.[o.targetX??-1]:source;
  if(carried && (!active(t) || tileStorageLoad(s,t,o.id)>=tileStorageCapacity(s,t))){
    t=dropSite(s,o.x,o.y,o.id);
    if(!t)return release(p,o);
    o.targetX=t.x;o.targetY=t.y;
    p.path=[];p.job.targetX=t.x;p.job.targetY=t.y;p.job.label='Storing '+o.name;
  }
  if(!carried && !dropSite(s,o.x,o.y,o.id))return release(p,o);
  if(!at(p,t)){
    const n=p.path[0],tile=n&&s.tiles[Math.floor(n.y)]?.[Math.floor(n.x)];
    if(!n||!tile||!isTileWalkable(tile)||tile.fire){
      const path=pathTo(s,p,t);
      if(!path)return release(p,o);
      p.path=path;
    }
    movePawnAlongPath(s,p,dt);
    if(carried)Object.assign(o,position(p));
    return;
  }
  if(!carried || !active(t) || tileStorageLoad(s,t,o.id)>=tileStorageCapacity(s,t))return release(p,o);
  const b=s.stockDelivery!;
  b.items.splice(b.items.indexOf(o),1);
  if(o.weapon)b.items=b.items.filter(other=>other.weapon?.id!==o.weapon!.id);
  putAway(s,o);
  b.last=p.name+' delivered '+o.name+' to stockpile '+t.x+', '+t.y+'.';
  emitLiving(s,{kind:'effect',actor:p.id,plan:o.id,decision:o.decision,action:'haul',text:b.last,
    x:t.x,y:t.y,before:'In transit',after:'Delivered'});
  addFloatingText(s,t.x+.5,t.y,o.name,'#8fe3c2');
  release(p,o);
}

export function deliveryStatus(s:GameState):string[]{
  const b=s.stockDelivery;
  const lines=items(s).map(o=>{
    const p=owner(s,o);
    const hasReachable=reachableStorage(s,o.x,o.y).length>0;
    const hasSlot=!!dropSite(s,o.x,o.y,o.id);
    const route=!validPiece(s,o)?'Weapon record mismatch. Check the save.':p ? (o.carrier?p.name+' → stockpile '+o.targetX+', '+o.targetY:p.name+' collecting'):
      !hasReachable?'Create or resume a reachable Stockpile Zone.':
      !hasSlot?'Storage full. Expand Stockpile Zone or build shelves.':'Waiting for a hauler.';
    return o.name+' · '+o.x+', '+o.y+' · '+route;
  });
  if(b?.last) lines.push(b.last);
  if(!b?.hasZone&&!storageTiles(s).length)lines.push('Local storage. Mark a Stockpile Zone for hauler deliveries.');
  return lines;
}

export function canDispatch(s:GameState,p:{x:number;y:number}){
  if(!usedZone(s))return true;
  if(!s.pawns.some(q=>canCarry(s,q)))return false;
  return storageTiles(s).some(t=>tileStorageLoad(s,t)<tileStorageCapacity(s,t) && canColonyReach(s,t.x,t.y,p.x,p.y,true));
}

function safeNonNegInt(v: unknown): number {
  return typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0;
}

/**
 * Pure read-only summary of every physical item stored in indoor shelves & stockpiles.
 * Strictly zero mutation on fresh, sparse, or legacy saves.
 */
export function getIndoorDepotInventory(state: GameState): IndoorDepotInventory {
  let indoorShelfCount = 0;
  let indoorStockpileCount = 0;

  if (Array.isArray(state?.tiles) && state.tiles.length > 0 && state.width > 0 && state.height > 0) {
    const idx = getColonyIndex(state);
    for (const t of idx.structureTiles.shelf ?? []) {
      if (activeShelf(t) && isTileEnclosed(state, t.x, t.y)) indoorShelfCount++;
    }
    for (const t of idx.stockpileTiles) {
      if (t.zone === 'stockpile' && !t.zonePolicy && active(t) && isTileEnclosed(state, t.x, t.y)) {
        indoorStockpileCount++;
      }
    }
  }

  const w = state?.wardrobe;
  const coats: Coat[] = Array.isArray(w?.shelf) ? w.shelf.filter((c): c is Coat => Boolean(c && typeof c.id === 'string')).map((c) => ({ ...c })) : [];
  const workGear: WorkGear[] = Array.isArray(w?.tools) ? w.tools.filter((g): g is WorkGear => Boolean(g && typeof g.id === 'string')).map((g) => ({ ...g })) : [];
  const manuals: FrontierManual[] = Array.isArray(w?.manuals)
    ? w.manuals.filter((m): m is FrontierManual => Boolean(m && typeof m.id === 'string' && m.usesLeft > 0)).map((m) => ({ ...m }))
    : [];
  const sculptures: CarvedSculpture[] = Array.isArray(w?.sculptures)
    ? w.sculptures.filter((sc): sc is CarvedSculpture => Boolean(sc && typeof sc.id === 'string')).map((sc) => ({ ...sc }))
    : [];

  const weapons: Record<string, number> = {};
  if (state?.weaponStash && typeof state.weaponStash === 'object') {
    for (const [k, raw] of Object.entries(state.weaponStash)) {
      if (k === 'fists') continue;
      const qty = safeNonNegInt(raw);
      if (qty > 0) weapons[k] = qty;
    }
  }

  const pq = state?.productionQueue;
  const tools = safeNonNegInt(pq?.tools);
  const picks = safeNonNegInt(pq?.picks);
  const flour = safeNonNegInt(pq?.flour);
  const cloth = safeNonNegInt(w?.cloth);
  const fiber = safeNonNegInt(w?.fiber);
  const medicine = safeNonNegInt(state?.resources?.medicine);
  const meals = safeNonNegInt(state?.resources?.meal);

  let totalDistinctGoods = 0;
  if (coats.length > 0) totalDistinctGoods++;
  if (workGear.length > 0) totalDistinctGoods++;
  totalDistinctGoods += Object.keys(weapons).length;
  if (tools > 0) totalDistinctGoods++;
  if (picks > 0) totalDistinctGoods++;
  if (flour > 0) totalDistinctGoods++;
  if (cloth > 0) totalDistinctGoods++;
  if (fiber > 0) totalDistinctGoods++;
  if (medicine > 0) totalDistinctGoods++;
  if (meals > 0) totalDistinctGoods++;
  if (manuals.length > 0) totalDistinctGoods++;
  if (sculptures.length > 0) totalDistinctGoods++;

  return {
    indoorShelfCount,
    indoorStockpileCount,
    coats,
    workGear,
    weapons,
    tools,
    picks,
    flour,
    cloth,
    fiber,
    medicine,
    meals,
    manuals,
    sculptures,
    totalDistinctGoods,
  };
}

