import type {GameState,Pawn,Tile,WeaponType} from '../types';
import {WEAPONS} from '../constants';
import type {Coat,WorkGear} from '../character/wardrobe';
import {availableForAssignment,isAtCamp} from '../character/journey';
import {getColonyIndex} from '../colonyIndex';
import {movePawnAlongPath,addFloatingText} from '../engine';
import {findPath,isTileWalkable,canColonyReach} from '../pathfinding';
import {settleKitchen} from '../recipes';
import {emitLiving,handsFreeActive} from './living';

export type DeliveryGoods='cloth'|'flour'|'tools'|'picks'|'medicine'|'meal';
type BenchPiece={id:number;weapon:WeaponType;maker:string;points?:2|4|6};
type Product={gear?:WorkGear;coat?:Coat;goods?:DeliveryGoods;amount?:number;autoEquip?:boolean;weapon?:BenchPiece};
export type Parcel=Product&{
  id:string;name:string;x:number;y:number;targetX?:number;targetY?:number;
  carrier?:string;session?:number;decision?:string;
};
export type StockDelivery={items:Parcel[];serial:number;hasZone?:boolean;last?:string};
const active=(t?:Tile):t is Tile=>!!t && t.zone==='stockpile' && !t.zonePolicy && !t.fire &&
  t.terrain!=='water' && !t.blueprint && isTileWalkable(t);
const position=(p:Pawn)=>({x:Math.floor(p.x),y:Math.floor(p.y)});
const at=(p:Pawn,t:{x:number;y:number})=>Math.floor(p.x)===t.x && Math.floor(p.y)===t.y;
const items=(s:GameState):Parcel[]=>Array.isArray(s.stockDelivery?.items)?s.stockDelivery.items:[];
const usedZone=(s:GameState)=>!!s.stockDelivery?.hasZone || !!getColonyIndex(s).stockpileTiles.length ||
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
  const n=o.amount??0;
  if(!Number.isSafeInteger(n)||n<=0||n>100)return;
  if(o.goods==='meal'||o.goods==='medicine'){
    s.resources[o.goods]+=n;settleKitchen(s);
  }else if(o.goods==='cloth' && s.wardrobe)s.wardrobe.cloth+=n;
  else if(s.productionQueue && (o.goods==='flour'||o.goods==='tools'||o.goods==='picks'))s.productionQueue[o.goods]+=n;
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
function dropSite(s:GameState,x:number,y:number){
  const distance=(t:Tile)=>(x-t.x)**2+(y-t.y)**2;
  return getColonyIndex(s).stockpileTiles.filter(t=>active(t) && canColonyReach(s,x,y,t.x,t.y))
    .sort((a,b)=>distance(a)-distance(b))[0];
}
export function stockDeliveryChoice(s:GameState,p:Pawn){
  if(!items(s).length || p.job.type!=='idle' || !canCarry(s,p))return;
  const waiting=items(s);
  // A requested weapon shouldn't wait behind a rolling supply of routine batches.
  const ordered=waiting.some(o=>o.weapon)?[...waiting].sort((a,b)=>Number(!!b.weapon)-Number(!!a.weapon)):waiting;
  for(const o of ordered){
    if(o.carrier || owner(s,o) || !validPiece(s,o))continue;
    const t=s.tiles[o.y]?.[o.x];
    if(!t || !dropSite(s,o.x,o.y))continue;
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
  let t=carried?s.tiles[o.targetY??-1]?.[o.targetX??-1]:source;
  if(carried && !active(t)){
    t=dropSite(s,o.x,o.y);
    if(!t)return release(p,o);
    o.targetX=t.x;o.targetY=t.y;
    p.path=[];p.job.targetX=t.x;p.job.targetY=t.y;p.job.label='Storing '+o.name;
  }
  if(!carried && !dropSite(s,o.x,o.y))return release(p,o);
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
  if(!carried || !active(t))return release(p,o);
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
    const route=!validPiece(s,o)?'Weapon record mismatch. Check the save.':p ? (o.carrier?p.name+' → stockpile '+o.targetX+', '+o.targetY:p.name+' collecting'):
      !dropSite(s,o.x,o.y)?'Create or resume a reachable Stockpile Zone.':'Waiting for a hauler.';
    return o.name+' · '+o.x+', '+o.y+' · '+route;
  });
  if(b?.last) lines.push(b.last);
  if(!b?.hasZone&&!getColonyIndex(s).stockpileTiles.length)lines.push('Local storage. Mark a Stockpile Zone for hauler deliveries.');
  return lines;
}

export function canDispatch(s:GameState,p:{x:number;y:number}){
  if(!usedZone(s))return true;
  if(!s.pawns.some(q=>canCarry(s,q)))return false;
  return getColonyIndex(s).stockpileTiles.some(t=>active(t)&&canColonyReach(s,t.x,t.y,p.x,p.y,true));
}
