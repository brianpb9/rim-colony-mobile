import {sendStock, storageTiles} from '../ai/stockDelivery';
import {autoKitAllowed, industryPaused} from '../autoIndustry';
import type { GameState, Pawn, RoleType, SkillKey, Tile, WeaponType } from '../types';
import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { WEAPONS } from '../constants';
import { canColonyReach, findPath, isTileWalkable } from '../pathfinding';
import { addFloatingText, addThought, equipColonistWeapon, getAmbientTemperature, movePawnAlongPath } from '../engine';
import { emitLiving, handsFreeActive } from '../ai/living';
import { learnFromWork } from '../social/learning';
import { availableForAssignment, isAtCamp } from './journey';
import { freezeAppearance, resolveAppearance } from './appearance';
import { refreshMemoryNames } from '../story/campLife';

// Garments have a single location: a person's worn slot OR the colony shelf.
export const layers = {
  coat:{name:'Patch coat',label:'Sewing a patch coat',benefit:'+7°C warmth',cloth:2,work:6,warmth:7},
  parka:{name:'Quilted parka',label:'Quilting a parka',benefit:'+13°C warmth',cloth:4,work:10,warmth:13},
  wrap:{name:'Sun wrap',label:'Sewing a sun wrap',benefit:'Outdoor heat penalty starts at 42°C',cloth:2,work:5,warmth:0},
} as const;
type Layer = keyof typeof layers;
export type Coat = {
  id:string; maker:string; madeFor:string; tint:string; condition:number; pattern?:Layer;
};
export const kitPatterns = {
  belt:{name:'Tool belt',label:'Sewing a tool belt',benefit:'+15% construction and mining speed',cloth:2,work:6,rate:1.15},
  mitts:{name:'Oven mitts',label:'Sewing oven mitts',benefit:'+20% cooking speed',cloth:1,work:4,rate:1.2},
  gloves:{name:'Field gloves',label:'Stitching field gloves',benefit:'+15% sowing and harvesting speed',cloth:1,work:4,rate:1.15},
  cape:{name:'Fire cape',label:'Lining a fire cape',benefit:'+25% firefighting speed',cloth:3,work:8,rate:1.25},
  satchel:{name:'Medic satchel',label:'Stitching a medic satchel',benefit:'+15% treatment speed',cloth:2,work:7,rate:1.15},
  cuffs:{name:'Drafting cuffs',label:'Sewing drafting cuffs',benefit:'+12% research speed',cloth:2,work:6,rate:1.12},
  vest:{name:'Padded vest',label:'Quilting a padded vest',benefit:'12% less hit damage without armor',cloth:4,work:12,rate:1},
  mining:{name:'Miner’s armor',label:'Stitching a reinforced mining suit',benefit:'Mining +18%. Hit damage −25% while mining, −10% otherwise. Does not stack with body armor.',cloth:5,work:13,rate:1.18},
  apron:{name:'Tailor’s apron',label:'Sewing a tailor’s apron',benefit:'+20% weaving and sewing speed',cloth:2,work:6,rate:1.2},
} as const;
export const patterns={
  ...layers,
  mend:{name:'Mend layer',label:'Mending a coat',benefit:'Restore your worn garment to 100%',cloth:1,work:3},
  ...kitPatterns,
  weave:{name:'Weave cloth',label:'Weaving cloth',benefit:'2 fiber → 1 cloth in storage',cloth:0,work:1.25},
} as const;
export type Pattern=keyof typeof patterns;
export type KitKind=keyof typeof kitPatterns;
export type WorkGear={id:string;kind:KitKind;maker:string;madeFor:string};
export type FrontierManual = {
  id: string;
  title: string;
  skill: SkillKey;
  maker: string;
  usesLeft: number;
  researchBoost: number;
  skillXp: number;
  day: number;
  tint?: string;
};
export type CarvedSculpture = {
  id: string;
  title: string;
  material: 'wood' | 'stone';
  maker: string;
  beauty: number;
  tradeValue: number;
  day: number;
  tint?: string;
};
export interface IndoorDepotPickup {
  kind: 'coat' | 'weapon' | 'tool' | 'manual';
  id: string;
  name: string;
  fromShelf: boolean;
  plan: string;
  decision: string;
  session?: number;
}
declare module '../types' {
  interface PawnJob {
    depotPickup?: IndoorDepotPickup;
  }
}
export const MAX_FRONTIER_MANUALS = 6;
export const MAX_CARVED_SCULPTURES = 6;
export const TATTERED_COAT_THRESHOLD = 50;
export const isKit=(kind?:string):kind is KitKind=>!!kind && Object.hasOwn(kitPatterns,kind);
const isLayer=(kind?:string):kind is Layer=>!!kind && Object.hasOwn(layers,kind);
const recognized=(kind:string):kind is Pattern=>Object.hasOwn(patterns,kind);
export const coatType=(coat:Coat):Layer=>isLayer(coat.pattern)?coat.pattern:'coat';
export const advancedPattern=(kind:Pattern)=>!['coat','mend','belt','mitts','gloves','weave'].includes(kind);
export function workGearRate(p:Pawn) {
  const kind=p.workGear?.kind;
  const job=p.job.type;
  if (kind==='mining' && job==='mine') return kitPatterns.mining.rate;
  if (kind==='belt' && (job==='build'||job==='mine')) return kitPatterns.belt.rate;
  if (kind==='mitts' && job==='cook') return kitPatterns.mitts.rate;
  if (kind==='gloves' && (job==='sow'||job==='harvest')) return kitPatterns.gloves.rate;
  if (kind==='cape' && job==='firefight') return kitPatterns.cape.rate;
  if (kind==='cuffs' && job==='research') return kitPatterns.cuffs.rate;
  if (kind==='apron' && job==='tailor' && !['fit','store'].includes(p.job.tailoring?.pattern??'')) return kitPatterns.apron.rate;
  return 1;
}
export type Wardrobe = {
  tools?:WorkGear[]; orders?:string[];
  manuals?:FrontierManual[];
  sculptures?:CarvedSculpture[];
  version: 1; fiber: number; cloth: number; serial: number; shelf: Coat[];
};
export type Tailoring = {
  pattern: Pattern | 'fit' | 'store';
  automatic: boolean;
  spare?: boolean;
  spinning?: boolean;
  person: string;
  item?: string;
  plan?: string;
  decision?: string;
};
export function clothStock(s: GameState): Wardrobe {
  return s.wardrobe ?? {version:1, fiber:0, cloth:0, serial:0, shelf:[]};
}
function ledger(s: GameState) {
  return s.wardrobe ??= clothStock(s);
}

// Called from the one crop payout branch, before the mature crop is removed.
// Rice straw is a byproduct, not a second grant of edible food.
export function saveStraw(s: GameState,count=1) {
  if(Number.isSafeInteger(count) && count>0) ledger(s).fiber+=count;
}
export function warmth(p: Pawn) {
  return p.worn && p.worn.condition>0 ? layers[coatType(p.worn)].warmth : 0;
}
export function sunProtection(p:Pawn) {
  return p.worn?.pattern==='wrap' && p.worn.condition>0 ? 6 : 0;
}
export function wearLayer(p: Pawn,dt: number) {
  if (p.worn && p.worn.condition>0) p.worn.condition=Math.max(0,p.worn.condition-dt/36);
}
export function renameResident(s:GameState,p:Pawn,input:string) {
  const name=input.trim().replace(/\s+/g,' ');
  if (p.dead || p.faction!=='colony' || !s.pawns.includes(p) || !name || name.length>22 ||
    s.pawns.some(c=>c!==p && c.faction==='colony' && c.name.toLowerCase()===name.toLowerCase())) return false;
  freezeAppearance(p);
  p.name=name;
  refreshMemoryNames(s);
  for(const q of s.pawns) for(const m of q.memories??[]) if(m.otherId===p.id && m.otherName) m.otherName=name;
  return true;
}

function present(s:GameState,p:Pawn) {
  return s.pawns.includes(p) && availableForAssignment(s,p) && !p.drafted && !p.bleeding &&
    p.mentalBreakUntil<=s.gameTime;
}
function suspend(p:Pawn) {
  p.path=[];
  p.job={type:'idle',label:'Idle'};
  p.idleWaitUntil=0;
}
function cancelWork(s:GameState,p:Pawn,automaticOnly=false) {
  for(const q of s.pawns) {
    const work=q.job.tailoring;
    if(q.job.type==='tailor' && work?.person===p.id && (!automaticOnly || work.automatic)) suspend(q);
  }
}
export function lockLayer(s:GameState,p:Pawn,locked:boolean) {
  p.layerLocked=locked;
  if(locked) cancelWork(s,p,true);
}
function exchange(s:GameState,p:Pawn,id?:string) {
  const w=clothStock(s);
  if (id===undefined && !p.worn) return false;
  const idx=id===undefined ? -1 : w.shelf.findIndex(c=>c.id===id);
  if (id!==undefined && (idx<0 || s.pawns.some(q=>q.worn?.id===id))) return false;
  const next=idx<0 ? undefined : w.shelf.splice(idx,1)[0];
  if(p.worn) ledger(s).shelf.push(p.worn);
  p.worn=next;
  return true;
}
export function changeLayer(s:GameState,p:Pawn,id?:string) {
  if(!present(s,p) || !exchange(s,p,id)) return false;
  if (!isKit(p.sewingRequest) && p.sewingRequest!=='weave') {
    cancelWork(s,p);
    clearOrder(s,p);
  }
  lockLayer(s,p,true);
  return true;
}
// Exchange one actual item. A missing or stale selection fails before any
// inventory write, and a second tap on the same item is harmless.
export function changeWorkGear(s:GameState,p:Pawn,id?:string) {
  if(!present(s,p) || p.gearLocked || (!p.workGear && id===undefined)) return false;
  const store=s.wardrobe?.tools;
  const index=store?.findIndex(c=>c.id===id)??-1;
  if(id!==undefined && (index<0 || s.pawns.some(q=>q.workGear?.id===id))) return false;
  const next=index<0?undefined:store!.splice(index,1)[0];
  if (p.workGear) (ledger(s).tools??=[]).push(p.workGear);
  if (!next && s.autopilot?.enabled && handsFreeActive(s)) p.gearLocked=true;
  p.workGear=next;
  return true;
}

export function pendingSewing(s:GameState) {
  const requests=s.pawns.filter(q=>q.faction==='colony' && !q.dead && q.sewingRequest && recognized(q.sewingRequest));
  const queue=s.wardrobe?.orders;
  if (!Array.isArray(queue)) return requests;
  // Older pending orders predate the queue and keep precedence.
  return requests.sort((a,b)=>queue.indexOf(a.id)-queue.indexOf(b.id));
}
function clearOrder(s:GameState,p:Pawn){
  if(s.wardrobe?.orders) s.wardrobe.orders=s.wardrobe.orders.filter(id=>id!==p.id);
  delete p.sewingRequest;
}
export function orderBlock(s:GameState,p:Pawn,pattern:Pattern) {
  if(!recognized(pattern)) return 'Unknown pattern.';
  if(!present(s,p)) return 'Wait for the resident to be fit and at camp.';
  if(p.sewingRequest) return 'Finish or cancel this resident’s order first.';
  if(pattern==='mend' && (!p.worn || p.worn.condition>=99)) return 'Wear a damaged garment to mend it.';
  if(isLayer(pattern) && s.stockDelivery?.items?.some(a=>a.coat?.madeFor===p.id)) return 'A layer is awaiting delivery.';
  if(isLayer(pattern) && p.worn) return 'Store the current layer before ordering another.';
  if(advancedPattern(pattern) && !s.research.unlocked.weaving) return 'Research Pattern cutting first.';
  return '';
}
export function requestLayer(s:GameState,p:Pawn,pattern?:Pattern) {
  if (!s.pawns.includes(p) || p.faction!=='colony' || p.dead) return false;
  if (pattern===undefined ? !p.sewingRequest : !!orderBlock(s,p,pattern)) return false;
  cancelWork(s,p);
  clearOrder(s,p);
  if (pattern) {
    const w=ledger(s);
    w.orders=pendingSewing(s).map(q=>q.id).concat(p.id);
    p.sewingRequest=pattern;
  }
  p.idleWaitUntil=0;
  return true;
}

const atRisk=(s:GameState)=>s.defense || s.pendingRaidNegotiation || getColonyIndex(s).fireTiles.length ||
  s.pawns.some(q=>!q.dead && !q.downed && !q.fleeing && isAtCamp(q) &&
    (q.faction==='raider'||q.faction==='animal'));
const safe=(s:GameState,p:Pawn)=>present(s,p) && !p.carrying && p.food>24 && p.rest>26 && p.hp>=p.maxHp*.45 && !atRisk(s);
const yards=(pattern:Tailoring['pattern'])=>recognized(pattern)?patterns[pattern].cloth:0;
export function fiberShort(s:GameState,pattern:Pattern){
  const w=clothStock(s);
  const need=pattern==='weave'?2:2*Math.max(0,yards(pattern)-w.cloth);
  return Math.max(0,need-w.fiber);
}
const funded=(s:GameState,pattern:Tailoring['pattern'])=>recognized(pattern)?fiberShort(s,pattern)===0:
  pattern==='fit'||pattern==='store';
const canSew=(p:Pawn)=>(['builder','grower','hauler'] as const).some(k=>p.roles[k] && p.priorities?.[k]!==0);

export function tailoringOrder(s:GameState,p:Pawn,air:number):Tailoring|undefined {
  const w=s.wardrobe;
  if (!w || p.job.type!=='idle' || s.pawns.some(q=>q.job.type==='tailor' && availableForAssignment(s,q))) return;
  // Explicit player orders survive a takeover and take priority over making spares.
  const order=pendingSewing(s).find(q=>q.sewingRequest && (q===p || q.sewingRequest!=='mend') &&
    present(s,q) && funded(s,q.sewingRequest) && !stationIssue(s,q.sewingRequest) && destination(s,p,q.sewingRequest));
  if(order && canSew(p) && safe(s,p)) {
    return {pattern:order.sewingRequest!,automatic:false,person:order.id,item:order.worn?.id};
  }
  if(!handsFreeActive(s) || p.layerLocked || p.sewingRequest || s.stockDelivery?.items?.some(a=>a.coat?.madeFor===p.id)) return;
  const automatic=true,person=p.id;
  if(air>=28 && p.worn && p.worn.pattern!=='wrap' && safe(s,p)) return {automatic,person,pattern:'store',item:p.worn.id};
  if(air>9 && s.season!=='autumn' && s.season!=='winter' || air>=24) return;
  if(p.worn && p.worn.condition>25) return;
  if(!safe(s,p)) return;
  const ready=w.shelf.find(c=>c.madeFor===p.id && c.condition>25 && c.pattern!=='wrap') ?? w.shelf.find(c=>
    c.condition>25 && c.pattern!=='wrap' && !s.pawns.some(owner=>owner.id===c.madeFor && !owner.dead && (s.autopilot?.enabled || owner.layerLocked)));
  if(!p.worn && ready) return s.autopilot?.enabled?undefined:{automatic,person,pattern:'fit',item:ready.id};
  const pattern=p.worn?'mend':'coat';
  if(!canSew(p) || !funded(s,pattern) || pendingSewing(s).some(q=>!stationIssue(s,q.sewingRequest!)) || s.resources.meal<s.pawns.filter(q=>availableForAssignment(s,q)).length) return;
  return {automatic,person,pattern,item:p.worn?.id};
}
export function sewingSpots(s:GameState,pattern?:Pattern) {
  const t=getColonyIndex(s).structureTiles;
  const spots=pattern==='weave' ? t.loom??[] : pattern && advancedPattern(pattern)? t.sewing_table??[] :
    [...(t.sewing_table??[]),...(t.table??[]),...(t.campfire??[])];
  return spots.filter(v=>!v.fire && v.structure && v.structure.hp>0 && v.designation!=='deconstruct');
}
export function stationIssue(s:GameState,kind:Pattern) {
  if (advancedPattern(kind) && !s.research.unlocked.weaving) return 'Research Pattern cutting first.';
  if (sewingSpots(s,kind).length) return '';
  if (kind==='weave') return 'Build a weaving loom.';
  return advancedPattern(kind)?'Build a sewing table.':'Build a sewing table, dining table or campfire.';
}
export function sewingLabel(o:Tailoring) {
  return recognized(o.pattern)?patterns[o.pattern].label:o.pattern==='fit'?'Trying on a coat':'Storing a warm coat';
}
function blocked(s:GameState,t:Tile,p:Pawn) {
  return s.pawns.some(q=>q!==p && !q.dead && isAtCamp(q) && q.job.type!=='idle' &&
    q.job.targetX===t.x && q.job.targetY===t.y);
}
function approach(s:GameState,p:Pawn,tiles:Tile[]) {
  for (const t of tiles) {
    if(blocked(s,t,p)) continue;
    const path=findPath(s,p.x,p.y,t.x,t.y,{adjacentOk:true,faction:'colony'});
    if(!path.length && Math.hypot(t.x+.5-p.x,t.y+.5-p.y)>1.55) continue;
    if(path.some(pos=>s.tiles[Math.floor(pos.y)][Math.floor(pos.x)].fire)) continue;
    return {t,path};
  }
}
function destination(s:GameState,p:Pawn,pattern:Tailoring['pattern'],automatic=false) {
  const benches=sewingSpots(s,recognized(pattern)?pattern:undefined);
  const station=approach(s,p,automatic && isKit(pattern)?benches.filter(t=>t.structure?.type==='sewing_table'):benches);
  if(!station) return;
  if (yards(pattern)>clothStock(s).cloth) return approach(s,p,sewingSpots(s,'weave'))??station;
  return station;
}
function setStage(s:GameState,p:Pawn,o:Tailoring,station:NonNullable<ReturnType<typeof destination>>) {
  const {t,path}=station;
  const spin=o.pattern==='weave' || clothStock(s).cloth<yards(o.pattern);
  o.spinning=spin;
  p.path=path;
  p.job.targetX=t.x;p.job.targetY=t.y;
  p.job.label=spin?'Weaving cloth':sewingLabel(o);
  p.job.progress=0;
  p.job.progressMax=spin?(t.structure?.type==='loom'?1.25:2.5):
    recognized(o.pattern)?patterns[o.pattern].work*(t.structure?.type==='sewing_table'?.75:1):1;
}
const SPARE_COAT_TINTS = ['#4b6a7d', '#8c5338', '#4e6f56', '#7a526e', '#9c7b3e', '#3f5a6e'];

function authorized(s:GameState,p:Pawn,wearer:Pawn,o:Tailoring){
  if(!o.automatic)return wearer.sewingRequest===o.pattern;
  if(!handsFreeActive(s))return false;
  if(o.spare){
    if(s.autopilot?.enabled!==true || industryPaused(s) || !s.autonomy ||
      (s.autonomy.policy.overrides.table??'delegate')!=='delegate' || s.autonomy.withdrawn?.table)return false;
    return !p.sewingRequest && canSew(p) && (isLayer(o.pattern) || isKit(o.pattern) || o.pattern==='weave') &&
      !stationIssue(s,o.pattern);
  }
  if(isKit(o.pattern))return autoKitAllowed(s,p,o);
  return !wearer.layerLocked && p===wearer && ['fit','store','mend','coat'].includes(o.pattern);
}
export function startTailoring(s:GameState,p:Pawn,o:Tailoring) {
  const wearer=s.pawns.find(q=>q.id===o.person);
  if(!wearer || !present(s,wearer) || !safe(s,p) || p.job.type!=='idle' || !funded(s,o.pattern) ||
    !authorized(s,p,wearer,o) || (o.pattern==='mend' && wearer!==p) ||
    (recognized(o.pattern) && (!canSew(p) || stationIssue(s,o.pattern))) ||
    s.pawns.some(q=>q.job.type==='tailor' && availableForAssignment(s,q))) return false;
  const station=destination(s,p,o.pattern,o.automatic);
  if (!station) return false;
  const plan='tailor-'+p.id+'-'+(s.living?.serial??0);
  const decision=emitLiving(s,{kind:'decision',plan,actor:p.id,choice:o.pattern,x:station.t.x,y:station.t.y,
    text:o.pattern==='weave'?'I’ll weave two fiber into cloth.':o.pattern==='fit'?'I’ll try on a warm coat.':
      o.pattern==='store'?'I’ll put this coat away.':o.pattern==='mend'?'I’ll mend my coat.':
      o.spare?patterns[o.pattern].name+' for the indoor wardrobe shelf.':
      patterns[o.pattern].name+' for '+wearer.name+'.',
    why:!o.automatic?'The player placed a sewing order.':
      o.spare?'Stocking spare clothes and gear on indoor shelves.':
      isKit(o.pattern)?'A regular worker still lacks gear for the next shift.':
      o.pattern==='store'?'It is too warm for this coat.':o.pattern==='mend'?'My coat is fraying.':'A warm layer will help in the cold.',
    next:o.pattern==='weave'?'Deliver one cloth to storage.':yards(o.pattern)?'Use '+yards(o.pattern)+' cloth.':'Check the weather.'});
  const tailoring={...o,plan,decision};
  p.job={type:'tailor',tailoring,label:'Tailoring'};
  setStage(s,p,tailoring,station);
  return true;
}
export function stepTailoring(s:GameState,p:Pawn,dt:number,workMult:number) {
  const j=p.job,o=j.tailoring;
  if(j.type!=='tailor') return;
  const wearer=s.pawns.find(q=>q.id===o?.person);
  const t=s.tiles[j.targetY??-1]?.[j.targetX??-1];
  const w=s.wardrobe;
  if(!o || !w || !wearer || !present(s,wearer) || !safe(s,p) || !t || !t.structure ||
      !(o.spinning && t.structure.type==='loom'?sewingSpots(s,'weave'):sewingSpots(s,recognized(o.pattern)?o.pattern:undefined)).includes(t) ||
      (recognized(o.pattern) && (!canSew(p) || stationIssue(s,o.pattern))) ||
      !authorized(s,p,wearer,o) ||
      (o.automatic && isKit(o.pattern) && t.structure.type!=='sewing_table' && t.structure.type!=='loom') ||
      !funded(s,o.pattern) ||
      (isLayer(o.pattern) && !o.spare && wearer.worn) || (o.pattern==='fit' && !w.shelf.some(c=>c.id===o.item)) ||
      ((o.pattern==='mend'||o.pattern==='store') && (!wearer.worn || wearer.worn.id!==o.item))) return suspend(p);
  if(Math.hypot(t.x+.5-p.x,t.y+.5-p.y)>1.55) {
    const next=p.path[0];
    const at=next && s.tiles[Math.floor(next.y)]?.[Math.floor(next.x)];
    if(!at || !isTileWalkable(at) || at.fire) return suspend(p);
    movePawnAlongPath(s,p,dt);
    return;
  }
  // One active sewing job owns the reservation. Only completed stages debit
  // materials, so interruption leaves the completed cloth available for reuse.
  j.progress=(j.progress??0)+dt*workMult*(1+p.skills.construction*.035);
  if(j.progress<(j.progressMax??Infinity)) return;
  const cost=yards(o.pattern);
  if(o.spinning || w.cloth<cost) {
    if(w.fiber<2) return suspend(p);
    w.fiber-=2; w.cloth++;
    if(o.pattern!=='weave') {
      const next=destination(s,p,o.pattern,o.automatic);
      if(!next) return suspend(p);
      return setStage(s,p,o,next);
    }
  }
  const before=o.pattern==='weave'?(w.cloth-1)+' cloth':isKit(o.pattern)?w.cloth+' cloth':wearer.worn ? Math.floor(wearer.worn.condition)+'% coat' : 'Base clothes';
  let after='Patch coat',text='';
  if(o.pattern==='weave'){
    w.cloth--;
    const shipping=sendStock(s,p,'Woven cloth',{goods:'cloth',amount:1});
    after=shipping?'1 cloth awaiting pickup':w.cloth+' cloth';
    text=p.name+' wove 2 fiber into 1 cloth.';
  } else if(isKit(o.pattern)) {
    w.cloth-=cost;
    const item={id:'gear-'+(++w.serial),kind:o.pattern,maker:p.id,madeFor:o.spare?'':wearer.id};
    const shipping=sendStock(s,p,kitPatterns[o.pattern].name,{gear:item,autoEquip:o.automatic && !o.spare},o.automatic);
    after=kitPatterns[o.pattern].name+(shipping?' awaiting pickup':wearer.workGear?.id===item.id?' equipped':' in storage');
    text=p.name+' used '+cost+' cloth. '+after+'.';
  } else if(isLayer(o.pattern)) {
    w.cloth-=cost;
    const nextSerial=++w.serial;
    const tint=o.pattern==='parka'?'#3e6777':o.pattern==='wrap'?'#d9bd85':
      o.spare?SPARE_COAT_TINTS[nextSerial % SPARE_COAT_TINTS.length]:resolveAppearance(wearer).coatColor;
    const item:Coat={id:'coat-'+nextSerial,maker:p.id,madeFor:o.spare?'':wearer.id,tint,condition:100,pattern:o.pattern};
    if (!o.automatic) clearOrder(s,wearer);
    const shipping=sendStock(s,p,layers[o.pattern].name,{coat:item,autoEquip:!o.spare && !wearer.layerLocked && wearer===p},o.automatic);
    after=layers[o.pattern].name+(shipping?' awaiting pickup':(!o.spare && wearer.worn)?'':' in storage');
    text=o.spare
      ? p.name+' used '+cost+' cloth. '+after+' on the indoor wardrobe shelf.'
      : p.name+' used '+cost+' cloth. '+after+' for '+wearer.name+'.';
  } else if(o.pattern==='mend') {
    w.cloth-=cost;
    wearer.worn!.condition=100;
    after='Mended coat';
    text=p.name+' mended a garment with 1 cloth.';
  } else if(o.pattern==='fit') {
    if(!exchange(s,p,o.item)) return suspend(p);
    text=p.name+' put on a warm coat.';
  } else {
    if(!exchange(s,p)) return suspend(p);
    after='Base clothes';text=p.name+' stored a warm coat.';
  }
  if(!o.automatic) clearOrder(s,wearer);
  if(o.plan && o.decision) emitLiving(s,{kind:'effect',actor:p.id,plan:o.plan,decision:o.decision,
    action:'tailor',target:wearer.id,before,after,text,x:t.x,y:t.y});
  suspend(p);
}

// ============================================================================
// Wave 22 Track 2 — RimWorld 1.5/1.6 Frontier Skill Manuals, Carved Sculptures
// & Physical Indoor Shelf / Armory Pickup (with <50% Tattered Clothes Swap)
// ============================================================================

const MANUAL_TITLES: Record<SkillKey, string> = {
  construction: 'Frontier Masonry Manual',
  growing: 'Field Agronomy Guide',
  cooking: 'Hearth Cooking Compendium',
  medical: 'Field Triage Handbook',
  mining: 'Ore & Mining Treatise',
  intellectual: 'Frontier Engineering Codex',
  shooting: 'Marksmanship Field Manual',
  melee: 'Close-Quarters Tactics',
};

const SCULPTURE_TITLES: Record<'wood' | 'stone', readonly string[]> = {
  wood: ['Carved Timber Totem', 'Frontier Hearth Relief', 'Cedar Settler Crest'],
  stone: ['Basalt Pioneer Bust', 'Carved Granite Arch', 'Stone Valley Stele'],
};

const WEAPON_TIER_RANK: Record<WeaponType, number> = {
  fists: 0,
  club: 1,
  knife: 2,
  bow: 3,
  pistol: 4,
  smg: 5,
  rifle: 6,
  charge_rifle: 7,
};

function chooseManualSkill(s: GameState, crafter: Pawn): SkillKey {
  const keys: SkillKey[] = ['intellectual', 'construction', 'growing', 'cooking', 'medical', 'mining', 'shooting', 'melee'];
  const existing = new Set((s.wardrobe?.manuals ?? []).map((m) => m.skill));
  const bestUncovered = [...keys]
    .filter((k) => !existing.has(k))
    .sort((a, b) => crafter.skills[b] - crafter.skills[a] || a.localeCompare(b))[0];
  return bestUncovered ?? [...keys].sort((a, b) => crafter.skills[b] - crafter.skills[a])[0];
}

/**
 * Craft a bound Frontier Skill Manual for indoor shelves/stockpiles.
 * Honest material cost: 2 wood + 1 cloth (ZERO freebies).
 */
export function craftFrontierManual(
  s: GameState,
  crafter: Pawn,
  skill?: SkillKey,
  options?: { deliver?: boolean }
): FrontierManual | null {
  if (!s.pawns.includes(crafter) || crafter.faction !== 'colony' || crafter.dead || !isAtCamp(crafter)) return null;
  const w = clothStock(s);
  const existing = w.manuals ?? [];
  if (existing.length >= MAX_FRONTIER_MANUALS) return null;
  if (s.resources.wood < 2 || w.cloth < 1) return null;

  const store = ledger(s);
  s.resources.wood -= 2;
  store.cloth -= 1;
  const chosenSkill = skill ?? chooseManualSkill(s, crafter);
  const id = 'manual-' + (++store.serial);
  const manual: FrontierManual = {
    id,
    title: MANUAL_TITLES[chosenSkill],
    skill: chosenSkill,
    maker: crafter.id,
    usesLeft: 3,
    researchBoost: 8 + Math.min(6, Math.floor((crafter.skills.intellectual + crafter.skills[chosenSkill]) / 4)),
    skillXp: 1,
    day: s.day,
    tint: '#3b4e8c',
  };

  if (options?.deliver) {
    sendStock(s, crafter, manual.title, { manual }, true);
  } else {
    (store.manuals ??= []).push(manual);
  }
  addFloatingText(s, crafter.x, crafter.y - 0.4, `Bound ${manual.title}`, '#c4b5fd');
  emitLiving(s, {
    kind: 'effect',
    actor: crafter.id,
    plan: `manual-${id}`,
    action: 'craft',
    before: '2 wood + 1 cloth',
    after: manual.title,
    text: `${crafter.name} bound ${manual.title} (2 wood + 1 cloth) for the indoor shelf.`,
    x: Math.floor(crafter.x),
    y: Math.floor(crafter.y),
  });
  return manual;
}

/**
 * Colonist reads a bound Frontier Skill Manual from indoor storage:
 * grants real Skill XP (+1 level up to 18) + Research progress boost on activeTech,
 * consuming 1 use (book retires once usesLeft reaches 0).
 */
export function readFrontierManual(
  s: GameState,
  reader: Pawn,
  manualId?: string
): { manual: FrontierManual; skill: SkillKey; skillGained: number; researchGained: number } | null {
  if (!s.pawns.includes(reader) || reader.faction !== 'colony' || reader.dead || !isAtCamp(reader)) return null;
  const list = s.wardrobe?.manuals;
  if (!Array.isArray(list) || list.length === 0) return null;
  const idx = manualId ? list.findIndex((m) => m.id === manualId && m.usesLeft > 0) : list.findIndex((m) => m.usesLeft > 0);
  if (idx < 0) return null;
  const manual = list[idx];
  const beforeSkill = reader.skills[manual.skill] ?? 0;
  const skillGained = beforeSkill < 18 ? Math.min(18 - beforeSkill, Math.max(1, Math.floor(manual.skillXp))) : 0;
  if (skillGained > 0) {
    reader.skills[manual.skill] = beforeSkill + skillGained;
  }

  let researchGained = 0;
  const activeTech = s.research?.activeTech;
  if (activeTech && !s.research.unlocked[activeTech]) {
    s.research.progress[activeTech] = (s.research.progress[activeTech] ?? 0) + manual.researchBoost;
    researchGained = manual.researchBoost;
    if (reader.lifeStats) {
      reader.lifeStats.researchPoints = (reader.lifeStats.researchPoints ?? 0) + researchGained;
    }
  }

  manual.usesLeft = Math.max(0, manual.usesLeft - 1);
  if (manual.usesLeft <= 0) {
    list.splice(idx, 1);
  }

  const thought = {
    id: 'studied_manual',
    label: `Studied ${manual.title}`,
    moodDelta: 3,
    expiresAt: s.gameTime + 120,
  };
  const ti = reader.thoughts.findIndex((t) => t.id === thought.id);
  if (ti >= 0) reader.thoughts[ti] = thought;
  else reader.thoughts.push(thought);

  addFloatingText(
    s,
    reader.x,
    reader.y - 0.5,
    `Read ${manual.title}${researchGained ? ` (+${researchGained} Res)` : ''}`,
    '#93c5fd'
  );
  emitLiving(s, {
    kind: 'effect',
    actor: reader.id,
    plan: `read-${manual.id}`,
    action: 'study',
    before: `Skill ${beforeSkill}`,
    after: `Skill ${reader.skills[manual.skill]}${researchGained ? ` · +${researchGained} Research` : ''}`,
    text: `${reader.name} studied ${manual.title} from the indoor shelf (+${skillGained} ${manual.skill}${researchGained ? `, +${researchGained} research` : ''}).`,
    x: Math.floor(reader.x),
    y: Math.floor(reader.y),
  });
  return { manual, skill: manual.skill, skillGained, researchGained };
}

/**
 * Craft a Carved Sculpture for indoor room beauty, colonist mood, and high trade value.
 * Honest material cost: 8 stone OR 8 wood (ZERO freebies).
 */
export function craftCarvedSculpture(
  s: GameState,
  crafter: Pawn,
  material?: 'wood' | 'stone',
  options?: { deliver?: boolean }
): CarvedSculpture | null {
  if (!s.pawns.includes(crafter) || crafter.faction !== 'colony' || crafter.dead || !isAtCamp(crafter)) return null;
  const existing = s.wardrobe?.sculptures ?? [];
  if (existing.length >= MAX_CARVED_SCULPTURES) return null;

  const chosen: 'wood' | 'stone' = material ?? (s.resources.stone >= 8 ? 'stone' : 'wood');
  if (s.resources[chosen] < 8) return null;

  s.resources[chosen] -= 8;
  const store = ledger(s);
  const serial = ++store.serial;
  const pool = SCULPTURE_TITLES[chosen];
  const title = pool[serial % pool.length];
  const skillBonus = Math.min(6, Math.floor((crafter.skills.construction ?? 0) / 3));
  const sculpture: CarvedSculpture = {
    id: 'sculpture-' + serial,
    title,
    material: chosen,
    maker: crafter.id,
    beauty: (chosen === 'stone' ? 12 : 9) + skillBonus,
    tradeValue: (chosen === 'stone' ? 52 : 38) + (crafter.skills.construction ?? 0) * 2,
    day: s.day,
    tint: chosen === 'stone' ? '#94a3b8' : '#b57c4a',
  };

  if (options?.deliver) {
    sendStock(s, crafter, sculpture.title, { sculpture }, true);
  } else {
    (store.sculptures ??= []).push(sculpture);
  }
  addFloatingText(s, crafter.x, crafter.y - 0.4, `Carved ${sculpture.title}`, '#fcd34d');
  emitLiving(s, {
    kind: 'effect',
    actor: crafter.id,
    plan: `sculpture-${sculpture.id}`,
    action: 'craft',
    before: `8 ${chosen}`,
    after: `${sculpture.title} (+${sculpture.beauty} beauty, ${sculpture.tradeValue}s)`,
    text: `${crafter.name} carved ${sculpture.title} from 8 ${chosen} for indoor display.`,
    x: Math.floor(crafter.x),
    y: Math.floor(crafter.y),
  });
  return sculpture;
}

/** Pure read-only summary of indoor sculpture beauty, mood boost, and trade value. */
export function getIndoorSculptureBeautyBonus(s: GameState): {
  count: number;
  totalBeauty: number;
  moodBonus: number;
  totalTradeValue: number;
  hasIndoorDisplay: boolean;
} {
  const sculptures = Array.isArray(s?.wardrobe?.sculptures) ? s.wardrobe!.sculptures : [];
  if (sculptures.length === 0) {
    return { count: 0, totalBeauty: 0, moodBonus: 0, totalTradeValue: 0, hasIndoorDisplay: false };
  }
  const hasIndoorDisplay =
    Array.isArray(s.tiles) &&
    s.tiles.length > 0 &&
    storageTiles(s).some((t) => isTileEnclosed(s, t.x, t.y));
  const totalBeauty = sculptures.reduce((sum, sc) => sum + (Number.isFinite(sc.beauty) ? sc.beauty : 0), 0);
  const totalTradeValue = sculptures.reduce((sum, sc) => sum + (Number.isFinite(sc.tradeValue) ? sc.tradeValue : 0), 0);
  const moodBonus = hasIndoorDisplay ? Math.min(6, 2 + sculptures.length) : 0;
  return { count: sculptures.length, totalBeauty, moodBonus, totalTradeValue, hasIndoorDisplay };
}

/** Applies bounded indoor sculpture beauty mood boost to colonists at camp when displayed indoors. */
export function applyIndoorSculptureBeautyBonus(s: GameState): number {
  const info = getIndoorSculptureBeautyBonus(s);
  if (!info.hasIndoorDisplay || info.moodBonus <= 0) return 0;
  let updated = 0;
  for (const p of s.pawns) {
    if (p.faction !== 'colony' || p.dead || !isAtCamp(p)) continue;
    const thought = {
      id: 'indoor_sculptures',
      label: `Carved indoor sculptures (+${info.totalBeauty} beauty)`,
      moodDelta: info.moodBonus,
      expiresAt: s.gameTime + 120,
    };
    const idx = p.thoughts.findIndex((t) => t.id === thought.id);
    if (idx >= 0) p.thoughts[idx] = thought;
    else p.thoughts.push(thought);
    updated++;
  }
  return updated;
}

const depotPickupCooldown = new WeakMap<GameState, number>();
const lastManualReadAt = new WeakMap<Pawn, number>();

function isSleepHourLocal(p: Pawn, hour: number): boolean {
  const sched = p.schedule ?? (p.trait === 'Night Owl' ? 'night_owl' : 'standard');
  if (sched === 'night_owl') return hour >= 10 && hour < 17;
  if (sched === 'workaholic') return hour >= 23 || hour < 4;
  if (sched === 'leisure') return hour >= 21.5 || hour < 6.5;
  return hour >= 22 || hour < 5.5;
}

function titleCaseGarment(name: string): string {
  return name
    .split(' ')
    .map((w) => (w.length ? w[0].toUpperCase() + w.slice(1) : w))
    .join(' ');
}

function indoorDepotTiles(s: GameState): Tile[] {
  const radius = s.autonomy?.policy?.radius ?? 24;
  const idx = getColonyIndex(s);
  const tiles = storageTiles(s).filter((t) => {
    if (!isTileEnclosed(s, t.x, t.y)) return false;
    if (s.autonomy?.policy && idx.structureTiles.campfire?.length) {
      const anchor = idx.structureTiles.campfire[0];
      if (Math.hypot(t.x - anchor.x, t.y - anchor.y) > radius + 4) return false;
    }
    return true;
  });
  return tiles.sort((a, b) => Number(b.structure?.type === 'shelf') - Number(a.structure?.type === 'shelf'));
}

function toolAffinityForDepot(p: Pawn, k: KitKind): number {
  const can = (r: RoleType) => Boolean(p.roles[r] && p.priorities?.[r] !== 0);
  switch (k) {
    case 'mining': return can('miner') ? 55 + p.skills.mining : 0;
    case 'vest': return p.hasArmor ? 0 : 44 + p.skills.melee;
    case 'satchel': return can('doctor') ? 35 + p.skills.medical : 0;
    case 'mitts': return can('cook') ? 35 + p.skills.cooking : 0;
    case 'gloves': return can('grower') ? 35 + p.skills.growing : 0;
    case 'cuffs': return can('researcher') ? 35 + p.skills.intellectual : 0;
    case 'belt': return can('builder') || can('miner') ? 34 + Math.max(p.skills.construction, p.skills.mining) : 0;
    case 'apron': return can('builder') || can('grower') || can('hauler') ? 25 : 0;
    case 'cape': return 20;
  }
}

function cancelDepotPickup(p: Pawn): void {
  if (p.job.type === 'move' && p.job.depotPickup) {
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
    p.idleWaitUntil = 0;
  }
}

export function releaseIndoorDepotPickups(s: GameState): void {
  depotPickupCooldown.delete(s);
  for (const p of s.pawns) cancelDepotPickup(p);
}

interface DepotCandidate {
  kind: IndoorDepotPickup['kind'];
  id: string;
  name: string;
  score: number;
}

function depotCandidatesForPawn(s: GameState, p: Pawn, air: number): DepotCandidate[] {
  const out: DepotCandidate[] = [];
  const inTransit = s.stockDelivery?.items ?? [];
  const fitsOwner = (item: { id: string; madeFor: string }) =>
    Boolean(item?.id) &&
    !s.pawns.some(
      (q) =>
        (q !== p && !q.dead && item.madeFor !== '' && q.id === item.madeFor) ||
        q.workGear?.id === item.id ||
        q.worn?.id === item.id ||
        q.job.tailoring?.item === item.id ||
        (q !== p && q.job.depotPickup?.id === item.id)
    );

  // 1. Missing coat OR tattered coat (condition < 50%) -> swap for healthy coat (>= 60%) on indoor shelf!
  if (!p.layerLocked && !inTransit.some((o) => o.coat?.madeFor === p.id)) {
    const cur = p.worn;
    const curType = cur ? coatType(cur) : undefined;
    const isTattered = Boolean(cur && cur.condition < TATTERED_COAT_THRESHOLD);
    const climateMismatch = Boolean(cur && ((curType === 'wrap' && air <= 9) || (curType !== 'wrap' && air >= 27)));
    if (!cur || isTattered || climateMismatch) {
      for (const c of s.wardrobe?.shelf ?? []) {
        if (!fitsOwner(c) || c.condition < 60 || inTransit.some((o) => o.coat?.id === c.id)) continue;
        const pattern = coatType(c);
        if (pattern === 'wrap' ? air < 27 && !isTattered : air >= 27) continue;
        if (cur && !isTattered && pattern === curType) continue;
        const baseScore = isTattered ? 130 : !cur ? 95 : 85;
        const warmthBonus = pattern === 'wrap' ? (air >= 27 ? 20 : 0) : air <= 12 ? layers[pattern].warmth * 2 : layers[pattern].warmth;
        out.push({
          kind: 'coat',
          id: c.id,
          name: titleCaseGarment(layers[pattern].name),
          score: baseScore + warmthBonus + (c.condition - 60) * 0.1,
        });
      }
    }
  }

  // 2. Armory weapon upgrade from indoor shelf/stockpile
  if (!p.gearLocked && !p.storedWeapon && (p.age ?? 18) >= 18) {
    const curRank = WEAPON_TIER_RANK[p.weapon] ?? 0;
    const unarmed = p.weapon === 'fists';
    for (const id of Object.keys(WEAPONS) as WeaponType[]) {
      const count = s.weaponStash?.[id] ?? 0;
      if (id === 'fists' || !Number.isSafeInteger(count) || count < 1) continue;
      if (s.pawns.some((q) => q !== p && q.job.depotPickup?.kind === 'weapon' && q.job.depotPickup.id === id) && count < 2) {
        continue;
      }
      const wDef = WEAPONS[id];
      const nextRank = WEAPON_TIER_RANK[id] ?? 0;
      if (nextRank <= curRank) continue;
      if (!unarmed && wDef.requiresTech && !s.research.unlocked[wDef.requiresTech]) continue;
      out.push({
        kind: 'weapon',
        id,
        name: wDef.name,
        score: (unarmed ? 115 : 75) + nextRank * 6 + (wDef.melee ? p.skills.melee : p.skills.shooting),
      });
    }
  }

  // 3. Work gear from indoor shelf
  if (!p.gearLocked && !p.workGear && !inTransit.some((o) => o.gear?.madeFor === p.id)) {
    for (const g of s.wardrobe?.tools ?? []) {
      if (!fitsOwner(g) || !isKit(g.kind) || inTransit.some((o) => o.gear?.id === g.id)) continue;
      const aff = toolAffinityForDepot(p, g.kind);
      if (aff > 0) {
        out.push({
          kind: 'tool',
          id: g.id,
          name: titleCaseGarment(kitPatterns[g.kind].name),
          score: 40 + aff,
        });
      }
    }
  }

  // 4. Frontier Skill Manual study from indoor shelf (idle colonist, bounded cooldown)
  if (p.job.type === 'idle' && (lastManualReadAt.get(p) ?? -999) + 60 <= s.gameTime) {
    for (const m of s.wardrobe?.manuals ?? []) {
      if (m.usesLeft <= 0) continue;
      if (s.pawns.some((q) => q !== p && q.job.depotPickup?.kind === 'manual' && q.job.depotPickup.id === m.id)) continue;
      const activeBonus = s.research.activeTech && !s.research.unlocked[s.research.activeTech] ? 15 : 0;
      const roomToLearn = p.skills[m.skill] < 18 ? 20 : 5;
      out.push({
        kind: 'manual',
        id: m.id,
        name: m.title,
        score: 25 + roomToLearn + activeBonus,
      });
    }
  }

  return out.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}

function executeIndoorDepotPickup(s: GameState, p: Pawn, o: IndoorDepotPickup, tile: Tile): boolean {
  const fromLabel = o.fromShelf ? 'indoor shelf' : 'indoor depot';
  cancelDepotPickup(p);

  if (o.kind === 'coat') {
    const shelf = s.wardrobe?.shelf;
    if (!shelf) return false;
    const idx = shelf.findIndex((c) => c.id === o.id);
    if (idx < 0 || s.pawns.some((q) => q.worn?.id === o.id)) return false;
    const nextCoat = shelf.splice(idx, 1)[0];
    const oldCoat = p.worn;
    if (oldCoat) shelf.push(oldCoat);
    p.worn = nextCoat;
    const note = `Put on ${o.name} from ${fromLabel}`;
    addFloatingText(s, tile.x + 0.5, tile.y, note, '#93c5fd');
    emitLiving(s, {
      kind: 'effect',
      actor: p.id,
      plan: o.plan,
      decision: o.decision,
      action: 'equip',
      target: o.id,
      before: oldCoat ? `Tattered coat (${Math.floor(oldCoat.condition)}%)` : 'No coat',
      after: `${o.name} (${Math.floor(nextCoat.condition)}%)`,
      text: `${p.name}: ${note}.`,
      x: tile.x,
      y: tile.y,
    });
    return true;
  }

  if (o.kind === 'weapon') {
    const beforeWep = p.weapon;
    if (!equipColonistWeapon(s, p.id, o.id as WeaponType, true)) return false;
    const note = `Equipped ${o.name} from armory`;
    addFloatingText(s, tile.x + 0.5, tile.y, note, '#fde68a');
    emitLiving(s, {
      kind: 'effect',
      actor: p.id,
      plan: o.plan,
      decision: o.decision,
      action: 'equip',
      target: o.id,
      before: WEAPONS[beforeWep]?.name ?? beforeWep,
      after: o.name,
      text: `${p.name}: ${note}.`,
      x: tile.x,
      y: tile.y,
    });
    return true;
  }

  if (o.kind === 'tool') {
    if (!changeWorkGear(s, p, o.id)) return false;
    const note = `Put on ${o.name} from ${fromLabel}`;
    addFloatingText(s, tile.x + 0.5, tile.y, note, '#86efac');
    emitLiving(s, {
      kind: 'effect',
      actor: p.id,
      plan: o.plan,
      decision: o.decision,
      action: 'equip',
      target: o.id,
      before: 'No work gear',
      after: o.name,
      text: `${p.name}: ${note}.`,
      x: tile.x,
      y: tile.y,
    });
    return true;
  }

  if (o.kind === 'manual') {
    const res = readFrontierManual(s, p, o.id);
    if (!res) return false;
    lastManualReadAt.set(p, s.gameTime);
    return true;
  }
  return false;
}

/**
 * Physical Indoor Wardrobe & Armory Pickup Step:
 * Routes colonists to enclosed indoor `shelf` / `stockpile` tiles to equip missing coats,
 * swap tattered coats (`condition < 50%`), upgrade weapons from the armory, grab work gear,
 * or read Frontier Skill Manuals — and applies indoor carved sculpture room beauty.
 */
export function stepIndoorWardrobeAndArmoryPickup(s: GameState): boolean {
  if (s.gameOver || s.victory) return false;
  applyIndoorSculptureBeautyBonus(s);

  const manualMode =
    !s.autonomy ||
    s.autonomy.policy.mode === 'manual' ||
    !handsFreeActive(s) ||
    industryPaused(s);
  if (manualMode || atRisk(s)) {
    releaseIndoorDepotPickups(s);
    return false;
  }

  const depotTiles = indoorDepotTiles(s);
  if (depotTiles.length === 0) {
    releaseIndoorDepotPickups(s);
    return false;
  }

  const air = getAmbientTemperature(s);
  const eligible = (p: Pawn) =>
    present(s, p) &&
    !p.carrying &&
    !p.sewingRequest &&
    p.hp >= p.maxHp * 0.5 &&
    p.food >= 30 &&
    p.rest >= 30 &&
    !isSleepHourLocal(p, s.hour);

  // 1. Progress / complete any active indoor depot pickup trips.
  let acted = false;
  const activeMovers = s.pawns.filter((p) => p.job.type === 'move' && p.job.depotPickup);
  for (const p of activeMovers) {
    const o = p.job.depotPickup!;
    const t = s.tiles[p.job.targetY ?? -1]?.[p.job.targetX ?? -1];
    const validTile = Boolean(t && depotTiles.includes(t));
    const sessionOk = o.session === undefined || o.session === s.living?.sessions;
    const stillValid = depotCandidatesForPawn(s, p, air).some((c) => c.kind === o.kind && c.id === o.id);
    if (!validTile || !sessionOk || !eligible(p) || !stillValid) {
      cancelDepotPickup(p);
      continue;
    }
    const arrived =
      (Math.floor(p.x) === t!.x && Math.floor(p.y) === t!.y) ||
      Math.hypot(t!.x + 0.5 - p.x, t!.y + 0.5 - p.y) <= 1.25;
    if (arrived) {
      depotPickupCooldown.delete(s);
      if (executeIndoorDepotPickup(s, p, o, t!)) acted = true;
      continue;
    }
    if (!p.path.length) {
      const reroute = findPath(s, p.x, p.y, t!.x, t!.y, { faction: 'colony' });
      if (!reroute.length || reroute.some((pt) => s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)]?.fire)) {
        cancelDepotPickup(p);
      } else {
        p.path = reroute;
      }
    }
  }

  // 2. Dispatch eligible colonists to walk to an indoor shelf or indoor stockpile tile.
  if ((depotPickupCooldown.get(s) ?? 0) > s.gameTime) return acted;
  depotPickupCooldown.set(s, s.gameTime + 0.6);

  const canInterrupt = (p: Pawn) => {
    const jt = p.job.type;
    return (
      !p.job.pickup &&
      !p.job.depotPickup &&
      (jt === 'idle' || jt === 'hearth' || jt === 'recreation' || jt === 'play_pet')
    );
  };

  const candidates = s.pawns
    .filter((p) => eligible(p) && canInterrupt(p))
    .flatMap((p) => depotCandidatesForPawn(s, p, air).map((c) => ({ p, c })))
    .sort((a, b) => b.c.score - a.c.score || a.p.id.localeCompare(b.p.id));

  const claimedPawnIds = new Set<string>();
  const claimedItemKeys = new Set<string>();
  for (const { p, c } of candidates) {
    if (claimedPawnIds.has(p.id)) continue;
    const itemKey = `${c.kind}:${c.id}`;
    if (c.kind !== 'weapon' && claimedItemKeys.has(itemKey)) continue;
    if (c.kind === 'weapon') {
      const stashCount = s.weaponStash?.[c.id as WeaponType] ?? 0;
      const alreadyClaimed =
        s.pawns.filter((q) => q.job.depotPickup?.kind === 'weapon' && q.job.depotPickup.id === c.id).length;
      if (alreadyClaimed >= stashCount) continue;
    }
    const reachable = depotTiles
      .filter((t) => canColonyReach(s, p.x, p.y, t.x, t.y))
      .sort(
        (a, b) =>
          Number(b.structure?.type === 'shelf') - Number(a.structure?.type === 'shelf') ||
          (a.x + 0.5 - p.x) ** 2 + (a.y + 0.5 - p.y) ** 2 - ((b.x + 0.5 - p.x) ** 2 + (b.y + 0.5 - p.y) ** 2)
      );
    const t = reachable[0];
    if (!t) continue;
    const arrivedNow =
      (Math.floor(p.x) === t.x && Math.floor(p.y) === t.y) ||
      Math.hypot(t.x + 0.5 - p.x, t.y + 0.5 - p.y) <= 1.25;
    const path = arrivedNow ? [] : findPath(s, p.x, p.y, t.x, t.y, { faction: 'colony' });
    if (!arrivedNow && (!path.length || path.some((pt) => s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)]?.fire))) {
      continue;
    }
    const fromShelf = t.structure?.type === 'shelf';
    const plan = 'depot-pickup-' + (s.living?.serial ?? 0);
    const decision = emitLiving(s, {
      kind: 'decision',
      actor: p.id,
      plan,
      choice: c.name,
      x: t.x,
      y: t.y,
      text: `Walking to ${fromShelf ? 'indoor shelf' : 'indoor stockpile'} for ${c.name}.`,
      why:
        c.kind === 'coat'
          ? p.worn && p.worn.condition < TATTERED_COAT_THRESHOLD
            ? 'My coat is tattered (<50% condition); swapping for a fresh one.'
            : 'Putting on a coat from indoor shelves.'
          : c.kind === 'weapon'
            ? 'Upgrading weapon from the indoor armory.'
            : c.kind === 'manual'
              ? 'Studying a Frontier Skill Manual from the indoor shelf.'
              : 'Equipping work gear from the indoor shelf.',
    });
    const pickup: IndoorDepotPickup = {
      kind: c.kind,
      id: c.id,
      name: c.name,
      fromShelf,
      plan,
      decision,
      session: s.living?.sessions,
    };
    claimedPawnIds.add(p.id);
    claimedItemKeys.add(itemKey);
    if (arrivedNow) {
      depotPickupCooldown.delete(s);
      if (executeIndoorDepotPickup(s, p, pickup, t)) acted = true;
      continue;
    }
    p.job = {
      type: 'move',
      label: `Fetching ${c.name} from ${fromShelf ? 'indoor shelf' : 'armory'}`,
      targetX: t.x,
      targetY: t.y,
      depotPickup: pickup,
    };
    p.path = path;
    acted = true;
  }

  return acted;
}

// ============================================================================
// Wave 24 Track 2 — Real Paid Apparel Mending (Zero Freebies, Bounded XP)
// ============================================================================

export const APPAREL_MEND_THRESHOLD = 90;
export const APPAREL_MEND_CLOTH_COST = 2;
export const APPAREL_MEND_WOOD_FALLBACK_COST = 4;

export interface ApparelMendResult {
  ok: boolean;
  reason?: string;
  pawnId?: string;
  actorId?: string;
  coatId?: string;
  beforeCondition?: number;
  afterCondition?: number;
  rescuedTattered?: boolean;
  costPaid?: { cloth: number; wood: number };
  xpGained?: number;
  station?: string;
}

function isOperationalBenchTile(t: Tile | undefined, allowed: readonly string[]): boolean {
  if (!t || !t.structure) return false;
  if (t.fire || t.blueprint || t.designation === 'deconstruct') return false;
  if (!(t.structure.hp > 0)) return false;
  return allowed.includes(t.structure.type as string);
}

/**
 * Locate an operational apparel mending bench (`sewing_table`, `loom`, or `table`/`workbench`).
 * When `dedicatedOnly` is true, requires an actual `sewing_table` or `loom`.
 */
export function findApparelMendingStation(
  state: GameState,
  options?: { dedicatedOnly?: boolean }
): Tile | null {
  const allowed = options?.dedicatedOnly
    ? (['sewing_table', 'loom'] as const)
    : (['sewing_table', 'loom', 'table', 'workbench'] as const);
  const idx = getColonyIndex(state).structureTiles;
  const indexedCandidates: Tile[] = [
    ...(idx.sewing_table ?? []),
    ...(idx.loom ?? []),
    ...(options?.dedicatedOnly ? [] : (idx.table ?? [])),
  ];
  for (const t of indexedCandidates) {
    if (isOperationalBenchTile(t, allowed)) return t;
  }
  if (Array.isArray(state.tiles)) {
    let fallback: Tile | null = null;
    for (const row of state.tiles) {
      if (!Array.isArray(row)) continue;
      for (const t of row) {
        if (!isOperationalBenchTile(t, allowed)) continue;
        if (t.structure!.type === 'sewing_table') return t;
        if (!fallback || (fallback.structure!.type !== 'loom' && t.structure!.type === 'loom')) {
          fallback = t;
        }
      }
    }
    if (fallback) return fallback;
  }
  return null;
}

/**
 * Restore a colonist's worn/tattered coat (`condition < 90`) back to `100` durability.
 * Strictly requires an operational `sewing_table`, `loom`, or `table`/`workbench` AND
 * spends real materials (`cloth >= 2` or `wood >= 4` fallback if `cloth < 2` — ZERO freebies).
 * Awards bounded Crafting XP to the actor, lifts tattered penalty, and adds a subtle
 * positive thought + chronicle entry when rescuing a tattered coat (`< 50%`).
 */
export function mendColonistApparel(
  state: GameState,
  pawnId: string,
  actorId?: string
): ApparelMendResult {
  const pawn = state.pawns.find((p) => p.id === pawnId && p.faction === 'colony' && !p.dead && isAtCamp(p));
  if (!pawn) {
    return { ok: false, reason: 'Colonist not found at camp.' };
  }
  const coat = pawn.worn;
  if (!coat) {
    return { ok: false, reason: 'Colonist is not wearing a coat.' };
  }
  if (!Number.isFinite(coat.condition) || coat.condition >= APPAREL_MEND_THRESHOLD) {
    return { ok: false, reason: 'Garment does not need mending (condition >= 90%).' };
  }

  let actor: Pawn | undefined;
  if (actorId !== undefined) {
    actor = state.pawns.find(
      (p) => p.id === actorId && p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
    );
    if (!actor) {
      return { ok: false, reason: 'Mending actor is unavailable at camp.' };
    }
  } else {
    actor = !pawn.downed
      ? pawn
      : state.pawns.find((p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p));
    if (!actor) {
      return { ok: false, reason: 'No able colonist available to mend apparel.' };
    }
  }

  const station = findApparelMendingStation(state);
  if (!station) {
    return { ok: false, reason: 'Requires an operational sewing table, loom, or workbench.' };
  }

  const availableCloth = clothStock(state).cloth;
  const availableWood = Number.isFinite(state.resources.wood) ? state.resources.wood : 0;
  let costPaid: { cloth: number; wood: number };
  if (availableCloth >= APPAREL_MEND_CLOTH_COST) {
    ledger(state).cloth -= APPAREL_MEND_CLOTH_COST;
    costPaid = { cloth: APPAREL_MEND_CLOTH_COST, wood: 0 };
  } else if (availableWood >= APPAREL_MEND_WOOD_FALLBACK_COST) {
    state.resources.wood = Math.max(0, availableWood - APPAREL_MEND_WOOD_FALLBACK_COST);
    costPaid = { cloth: 0, wood: APPAREL_MEND_WOOD_FALLBACK_COST };
  } else {
    return { ok: false, reason: 'Need 2 cloth or 4 wood to mend apparel.' };
  }

  const beforeCondition = Math.max(0, Math.min(100, coat.condition));
  const rescuedTattered = beforeCondition < TATTERED_COAT_THRESHOLD;
  coat.condition = 100;

  const skillBefore = actor.skills.construction ?? 0;
  learnFromWork(state, actor, 'construction', 0.35, 'mend-apparel');
  const xpGained = Math.max(0, (actor.skills.construction ?? 0) - skillBefore);

  const garmentName = titleCaseGarment(layers[coatType(coat)].name);
  const costText = costPaid.cloth > 0 ? `${costPaid.cloth} cloth` : `${costPaid.wood} wood`;

  if (rescuedTattered) {
    addThought(pawn, 'mended_apparel', 'Wearing freshly mended clothes', 3, 120, state.gameTime);
    if (!state.eventHistory) state.eventHistory = [];
    state.eventHistory.unshift({
      id: `mend-apparel-${coat.id}-d${state.day}-${Math.floor(state.gameTime)}`,
      day: state.day,
      hour: state.hour,
      severity: 'good',
      title: 'Tattered garment mended',
      detail: `${actor.name} mended ${pawn.name}'s tattered ${garmentName} (${Math.floor(beforeCondition)}% -> 100%) using ${costText}.`,
      actorId: actor.id,
      focusX: station.x,
      focusY: station.y,
    });
    if (state.eventHistory.length > 60) state.eventHistory.length = 60;
  }

  addFloatingText(state, pawn.x, pawn.y - 0.5, `Mended ${garmentName}`, '#86efac');
  emitLiving(state, {
    kind: 'effect',
    actor: actor.id,
    plan: `mend-${coat.id}`,
    action: 'mend',
    target: pawn.id,
    before: `${garmentName} (${Math.floor(beforeCondition)}%)`,
    after: `${garmentName} (100%)`,
    text: `${actor.name} mended ${pawn.name}'s ${garmentName} using ${costText}.`,
    x: station.x,
    y: station.y,
  });

  return {
    ok: true,
    pawnId: pawn.id,
    actorId: actor.id,
    coatId: coat.id,
    beforeCondition,
    afterCondition: 100,
    rescuedTattered,
    costPaid,
    xpGained,
    station: station.structure!.type,
  };
}
