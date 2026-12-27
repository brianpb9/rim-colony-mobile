import type { GameState, Pawn, Tile } from '../types';
import { getColonyIndex } from '../colonyIndex';
import { findPath, isTileWalkable } from '../pathfinding';
import { movePawnAlongPath } from '../engine';
import { emitLiving, handsFreeActive } from '../ai/living';
import { availableForAssignment, isAtCamp } from './journey';
import { freezeAppearance, resolveAppearance } from './appearance';
import { refreshMemoryNames } from '../story/campLife';

// Garments have a single location: a person's worn slot OR the colony shelf.
export type Coat = {
  id: string; maker: string; madeFor: string; tint: string; condition: number;
};
// Hand-sewn work equipment occupies one independent slot. These orders
// always come from the player. A cosmetic accessory cannot supply a bonus.
export const kitPatterns = {
  belt: {name:'Tool belt',label:'Sewing a tool belt',benefit:'+15% construction and mining speed',
    cloth:2,work:6,rate:1.15},
  mitts: {name:'Oven mitts',label:'Sewing oven mitts',benefit:'+20% cooking speed',
    cloth:1,work:4,rate:1.2},
} as const;
export type KitKind = keyof typeof kitPatterns;
export type WorkGear = {id:string;kind:KitKind;maker:string;madeFor:string};
export function isKit(kind?:string):kind is KitKind {
  return kind==='belt' || kind==='mitts';
}
export function workGearRate(p:Pawn) {
  const kind=p.workGear?.kind;
  const job=p.job.type;
  if (kind==='belt' && (job==='build'||job==='mine')) return kitPatterns.belt.rate;
  if (kind==='mitts' && job==='cook') return kitPatterns.mitts.rate;
  return 1;
}
export type Wardrobe = {
  tools?:WorkGear[];
  version: 1; fiber: number; cloth: number; serial: number; shelf: Coat[];
};
export type Pattern = 'coat' | 'mend' | KitKind;
export type Tailoring = {
  pattern: Pattern | 'fit' | 'store';
  automatic: boolean;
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
export function saveStraw(s: GameState) {
  ledger(s).fiber++;
}
export function warmth(p: Pawn) {
  return p.worn && p.worn.condition>0 ? 7 : 0;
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
  if (!isKit(p.sewingRequest)) {
    cancelWork(s,p);
    delete p.sewingRequest;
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
  p.workGear=next;
  return true;
}

export function requestLayer(s:GameState,p:Pawn,pattern?:Pattern) {
  if (!s.pawns.includes(p) || p.faction!=='colony' || p.dead) return false;
  if(pattern && (!present(s,p) || p.sewingRequest ||
    (pattern==='mend' ? !p.worn || p.worn.condition>=99 : pattern==='coat' && !!p.worn))) return false;
  cancelWork(s,p);
  p.sewingRequest=pattern;
  p.idleWaitUntil=0;
  return true;
}

const atRisk=(s:GameState)=>s.defense || s.pendingRaidNegotiation || getColonyIndex(s).fireTiles.length ||
  s.pawns.some(q=>!q.dead && !q.downed && !q.fleeing && isAtCamp(q) &&
    (q.faction==='raider'||q.faction==='animal'));
const safe=(s:GameState,p:Pawn)=>present(s,p) && !p.carrying && p.food>24 && p.rest>26 && p.hp>=p.maxHp*.45 && !atRisk(s);
const yards=(pattern:Tailoring['pattern'])=>isKit(pattern)?kitPatterns[pattern].cloth:
  pattern==='coat'?2:pattern==='mend'?1:0;
const funded=(s:GameState,pattern:Tailoring['pattern'])=>{
  const w=clothStock(s);
  return w.cloth+Math.floor(w.fiber/2)>=yards(pattern);
};
const canSew=(p:Pawn)=>(['builder','grower','hauler'] as const).some(k=>p.roles[k] && p.priorities?.[k]!==0);

export function tailoringOrder(s:GameState,p:Pawn,air:number):Tailoring|undefined {
  const w=s.wardrobe;
  if (!w || p.job.type!=='idle' || s.pawns.some(q=>q.job.type==='tailor' && availableForAssignment(s,q))) return;
  // Explicit player orders survive a takeover and take priority over making spares.
  const order=s.pawns.find(q=>q.sewingRequest && (q===p || q.sewingRequest==='coat' || isKit(q.sewingRequest)) &&
    present(s,q) && funded(s,q.sewingRequest));
  if(order && canSew(p) && safe(s,p)) {
    return {pattern:order.sewingRequest!,automatic:false,person:order.id,item:order.worn?.id};
  }
  if(!handsFreeActive(s) || p.layerLocked || p.sewingRequest) return;
  const automatic=true,person=p.id;
  if(air>=28 && p.worn && safe(s,p)) return {automatic,person,pattern:'store',item:p.worn.id};
  if(air>9 && s.season!=='autumn' && s.season!=='winter' || air>=24) return;
  if(p.worn && p.worn.condition>25) return;
  if(!safe(s,p)) return;
  const ready=w.shelf.find(c=>c.madeFor===p.id && c.condition>25) ?? w.shelf.find(c=>
    c.condition>25 && !s.pawns.some(owner=>owner.id===c.madeFor && !owner.dead && owner.layerLocked));
  if(!p.worn && ready) return {automatic,person,pattern:'fit',item:ready.id};
  const pattern=p.worn?'mend':'coat';
  if(!canSew(p) || !funded(s,pattern) || s.resources.meal<s.pawns.filter(q=>availableForAssignment(s,q)).length) return;
  return {automatic,person,pattern,item:p.worn?.id};
}
export function sewingSpots(s:GameState) {
  const t=getColonyIndex(s).structureTiles;
  return [...(t.table??[]),...(t.campfire??[])].filter(v=>!v.fire);
}
export function sewingLabel(o:Tailoring) {
  if(isKit(o.pattern)) return kitPatterns[o.pattern].label;
  return o.pattern==='fit'?'Trying on a coat':o.pattern==='store'?'Storing a warm coat':
    o.pattern==='mend'?'Mending a coat':'Sewing a patch coat';
}
function setStage(s:GameState,p:Pawn,o:Tailoring) {
  const spin=clothStock(s).cloth<yards(o.pattern);
  p.job.label=spin?'Weaving rice straw':sewingLabel(o);
  p.job.progress=0;
  p.job.progressMax=spin?2.5:isKit(o.pattern)?kitPatterns[o.pattern].work:
    o.pattern==='coat'?6:o.pattern==='mend'?3:1;
}
function blocked(s:GameState,t:Tile,p:Pawn) {
  return s.pawns.some(q=>q!==p && !q.dead && isAtCamp(q) && q.job.type!=='idle' &&
    q.job.targetX===t.x && q.job.targetY===t.y);
}
export function startTailoring(s:GameState,p:Pawn,o:Tailoring) {
  const wearer=s.pawns.find(q=>q.id===o.person);
  if(!wearer || !present(s,wearer) || !safe(s,p) || p.job.type!=='idle' || !funded(s,o.pattern) ||
    (o.automatic ? !handsFreeActive(s) || wearer.layerLocked || p!==wearer : wearer.sewingRequest!==o.pattern) ||
    (isKit(o.pattern) ? o.automatic : o.pattern!=='coat' && wearer!==p) || (yards(o.pattern)>0 && !canSew(p)) ||
    s.pawns.some(q=>q.job.type==='tailor' && availableForAssignment(s,q))) return false;
  for (const t of sewingSpots(s)) {
    if(blocked(s,t,p)) continue;
    const path=findPath(s,p.x,p.y,t.x,t.y,{adjacentOk:true,faction:'colony'});
    if(!path.length && Math.hypot(t.x+.5-p.x,t.y+.5-p.y)>1.55) continue;
    if(path.some(pos=>s.tiles[Math.floor(pos.y)][Math.floor(pos.x)].fire)) continue;
    const plan='tailor-'+p.id+'-'+(s.living?.serial??0);
    const decision=emitLiving(s,{kind:'decision',plan,actor:p.id,choice:o.pattern,x:t.x,y:t.y,
      text:isKit(o.pattern)?kitPatterns[o.pattern].name+' ordered for '+wearer.name+'.':o.pattern==='coat'?(p===wearer?'I’ll sew a warm coat.':'I’ll make a coat for '+wearer.name+'.'):
        o.pattern==='fit'?'I’ll try on a warm coat.':o.pattern==='store'?'I’ll put this coat away.':'I’ll mend my coat.',
      why:!o.automatic?'The player placed a sewing order.':
      o.pattern==='store'?'It is too warm for this coat.':o.pattern==='mend'?'My coat is fraying.':'A warm layer will help in the cold.',
      next:isKit(o.pattern)?'Use '+yards(o.pattern)+' cloth and store the finished gear.':o.pattern==='coat'?'Use two cloth and check the fit.':o.pattern==='mend'?'Use one cloth to patch the lining.':'Check the weather.'});
    p.path=path;
    p.job={type:'tailor',tailoring:{...o,plan,decision},targetX:t.x,targetY:t.y,label:'Tailoring'};
    setStage(s,p,o);
    return true;
  }
  return false;
}

export function stepTailoring(s:GameState,p:Pawn,dt:number,workMult:number) {
  const j=p.job,o=j.tailoring;
  if(j.type!=='tailor') return;
  const wearer=s.pawns.find(q=>q.id===o?.person);
  const t=s.tiles[j.targetY??-1]?.[j.targetX??-1];
  const w=s.wardrobe;
  if(!o || !w || !wearer || !present(s,wearer) || !safe(s,p) || !t || !sewingSpots(s).includes(t) ||
      (o.automatic ? !handsFreeActive(s) || wearer.layerLocked : wearer.sewingRequest!==o.pattern) ||
      (o.automatic && isKit(o.pattern)) || !funded(s,o.pattern) || (yards(o.pattern)>0 && !canSew(p)) ||
      (o.pattern==='coat' && wearer.worn) || (o.pattern==='fit' && !w.shelf.some(c=>c.id===o.item)) ||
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
  if(w.cloth<cost) {
    w.fiber-=2; w.cloth++;
    setStage(s,p,o);
    return;
  }
  const before=isKit(o.pattern)?w.cloth+' cloth':wearer.worn ? Math.floor(wearer.worn.condition)+'% coat' : 'Base clothes';
  let after='Patch coat',text='';
  if(isKit(o.pattern)) {
    w.cloth-=cost;
    const item={id:'gear-'+(++w.serial),kind:o.pattern,maker:p.id,madeFor:wearer.id};
    (w.tools??=[]).push(item);
    after=kitPatterns[o.pattern].name+' in storage';
    text=p.name+' used '+cost+' cloth. '+after+'.';
  } else if(o.pattern==='coat') {
    w.cloth-=cost;
    const item={id:'coat-'+(++w.serial),maker:p.id,madeFor:wearer.id,tint:resolveAppearance(wearer).coatColor,condition:100};
    w.shelf.push(item);
    if (!wearer.layerLocked && wearer===p) exchange(s,p,item.id);
    if(!wearer.worn) after='Coat in storage';
    text=p.name+(wearer===p && wearer.worn?' used 2 cloth and put on a patch coat.':
      ' used 2 cloth for a coat. Stored for '+wearer.name+'.');
  } else if(o.pattern==='mend') {
    w.cloth-=cost;
    wearer.worn!.condition=100;
    after='Mended coat';
    text=p.name+' mended a patch coat with 1 cloth.';
  } else if(o.pattern==='fit') {
    if(!exchange(s,p,o.item)) return suspend(p);
    text=p.name+' put on a patch coat.';
  } else {
    if(!exchange(s,p)) return suspend(p);
    after='Base clothes';text=p.name+' stored a warm coat.';
  }
  if(!o.automatic) delete wearer.sewingRequest;
  if(o.plan && o.decision) emitLiving(s,{kind:'effect',actor:p.id,plan:o.plan,decision:o.decision,
    action:'tailor',target:wearer.id,before,after,text,x:t.x,y:t.y});
  suspend(p);
}
