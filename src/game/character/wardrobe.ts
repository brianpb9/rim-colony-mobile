import {sendStock} from '../ai/stockDelivery';
import {autoKitAllowed} from '../autoIndustry';
import type { GameState, Pawn, Tile } from '../types';
import { getColonyIndex } from '../colonyIndex';
import { findPath, isTileWalkable } from '../pathfinding';
import { movePawnAlongPath } from '../engine';
import { emitLiving, handsFreeActive } from '../ai/living';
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
  version: 1; fiber: number; cloth: number; serial: number; shelf: Coat[];
};
export type Tailoring = {
  pattern: Pattern | 'fit' | 'store';
  automatic: boolean;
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
function authorized(s:GameState,p:Pawn,wearer:Pawn,o:Tailoring){
  if(!o.automatic)return wearer.sewingRequest===o.pattern;
  if(!handsFreeActive(s))return false;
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
      patterns[o.pattern].name+' for '+wearer.name+'.',
    why:!o.automatic?'The player placed a sewing order.':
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
      (isLayer(o.pattern) && wearer.worn) || (o.pattern==='fit' && !w.shelf.some(c=>c.id===o.item)) ||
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
    const item={id:'gear-'+(++w.serial),kind:o.pattern,maker:p.id,madeFor:wearer.id};
    const shipping=sendStock(s,p,kitPatterns[o.pattern].name,{gear:item,autoEquip:o.automatic},o.automatic);
    after=kitPatterns[o.pattern].name+(shipping?' awaiting pickup':wearer.workGear?.id===item.id?' equipped':' in storage');
    text=p.name+' used '+cost+' cloth. '+after+'.';
  } else if(isLayer(o.pattern)) {
    w.cloth-=cost;
    const tint=o.pattern==='parka'?'#3e6777':o.pattern==='wrap'?'#d9bd85':resolveAppearance(wearer).coatColor;
    const item:Coat={id:'coat-'+(++w.serial),maker:p.id,madeFor:wearer.id,tint,condition:100,pattern:o.pattern};
    if (!o.automatic) clearOrder(s,wearer);
    const shipping=sendStock(s,p,layers[o.pattern].name,{coat:item,autoEquip:!wearer.layerLocked && wearer===p},o.automatic);
    after=layers[o.pattern].name+(shipping?' awaiting pickup':wearer.worn?'':' in storage');
    text=p.name+' used '+cost+' cloth. '+after+' for '+wearer.name+'.';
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
