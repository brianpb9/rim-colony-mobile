import { emitLiving, handsFreeActive } from './ai/living';
import { withinArea } from './ai/projectSites';
import { isScheduleSleepHour } from './ai/utility';
import { availableForAssignment } from './character/journey';
import { changeWorkGear, coatType, isKit, kitPatterns, layers, type KitKind } from './character/wardrobe';
import { getColonyIndex } from './colonyIndex';
import { WEAPONS } from './constants';
import { equipColonistWeapon, getAmbientTemperature } from './engine';
import { canColonyReach, findPath, isTileWalkable } from './pathfinding';
import type { GameState, Pawn, RoleType, Tile, WeaponType } from './types';

type Pickup={kind:'weapon'|'tool'|'coat';id:string;name:string;score:number};
type Trip=Pickup & {session:number;decision:string;plan:string};
declare module './types' {
  interface PawnJob { pickup?:Trip }
  interface Pawn { storedWeapon?:true }
}
export function markStoredWeapon(p:Pawn){p.storedWeapon=true;}
const reviews=new WeakMap<GameState,number>();
const same=(a:Pickup,b:Pickup)=>a.kind===b.kind && a.id===b.id;
const free=(s:GameState,p:Pawn)=>availableForAssignment(s,p) && !p.drafted && !p.carrying && !p.sewingRequest &&
  !p.bleeding && p.hp>=p.maxHp*.5 && p.rest>=35 && p.food>=35 && p.mentalBreakUntil<=s.gameTime &&
  !isScheduleSleepHour(p,s.hour);
const at=(p:Pawn,t:Tile)=>Math.floor(p.x)===t.x && Math.floor(p.y)===t.y;
const active=(s:GameState,t:Tile)=>t.zone==='stockpile'&&!t.zonePolicy&&!t.fire&&!t.blueprint &&
  isTileWalkable(t) && withinArea(s,t,s.autonomy!.policy.radius);

function affinity(p:Pawn,k:KitKind){
  const can=(r:RoleType)=>p.roles[r] && p.priorities?.[r]!==0;
  switch(k){
    case 'mining':return can('miner')?55+p.skills.mining:0;
    case 'vest':return p.hasArmor?0:44+p.skills.melee;
    case 'satchel':return can('doctor')?35+p.skills.medical:0;
    case 'mitts':return can('cook')?35+p.skills.cooking:0;
    case 'gloves':return can('grower')?35+p.skills.growing:0;
    case 'cuffs':return can('researcher')?35+p.skills.intellectual:0;
    case 'belt':return can('builder')||can('miner')?34+Math.max(p.skills.construction,p.skills.mining):0;
    case 'apron':return can('builder')||can('grower')||can('hauler')?25:0;
    case 'cape':return 20;
  }
}

function options(s:GameState,p:Pawn,air:number) {
  const choices:Pickup[]=[];
  if(!p.gearLocked && !p.storedWeapon && p.weapon==='fists' && (p.age??18)>=18) {
    for(const id of Object.keys(WEAPONS) as WeaponType[]){
      const count=s.weaponStash?.[id]??0;
      if(id==='fists'||!Number.isSafeInteger(count)||count<1)continue;
      const w=WEAPONS[id];
      choices.push({kind:'weapon',id,name:w.name,
        score:65+(w.melee?p.skills.melee:p.skills.shooting)+w.range+w.damage/5});
    }
  }
  // Named goods stay available for their intended owner, including while away.
  const fits=(item:{id:string;madeFor:string})=>item?.id &&
    !s.pawns.some(q=>(q!==p && !q.dead && q.id===item.madeFor) ||
      q.workGear?.id===item.id || q.worn?.id===item.id || q.job.tailoring?.item===item.id);
  const items=s.stockDelivery?.items??[];
  if(!p.gearLocked && !p.workGear && !items.some(o=>o.gear?.madeFor===p.id)){
    for(const g of s.wardrobe?.tools??[]){
      if(!fits(g)||!isKit(g.kind)||items.some(o=>o.gear?.id===g.id))continue;
      const score=affinity(p,g.kind);
      if(score)choices.push({kind:'tool',id:g.id,name:kitPatterns[g.kind].name,score});
    }
  }
  if(!p.layerLocked && !p.worn && !items.some(o=>o.coat?.madeFor===p.id)){
    for(const c of s.wardrobe?.shelf??[]){
      if(!fits(c)||!(c.condition>25)||items.some(o=>o.coat?.id===c.id))continue;
      const pattern=coatType(c);
      if(pattern==='wrap'?air<27:air>=24)continue;
      choices.push({kind:'coat',id:c.id,name:layers[pattern].name,score:air<=9?110+layers[pattern].warmth:30});
    }
  }
  return choices;
}

function leave(p:Pawn){
  if(p.job.type!=='move'||!p.job.pickup)return;
  p.path=[];p.job={type:'idle',label:'Idle'};p.idleWaitUntil=0;
}
export function releasePickups(s:GameState){
  reviews.delete(s);
  for(const p of s.pawns)leave(p);
}

function collect(s:GameState,p:Pawn,o:Trip) {
  // No stock leaves the shelf before the worker arrives. Revalidate the
  // named item and its slot, including any intervening manual assignment.
  const choice=options(s,p,getAmbientTemperature(s)).find(a=>same(a,o));
  leave(p);
  if(!choice)return;
  if(o.kind==='weapon'){
    if(!equipColonistWeapon(s,p.id,o.id as WeaponType,true))return;
  }else if(o.kind==='tool'){
    if(!changeWorkGear(s,p,o.id))return;
  }else{
    const shelf=s.wardrobe!.shelf;
    const i=shelf.findIndex(c=>c.id===o.id);
    if(i<0)return;
    p.worn=shelf.splice(i,1)[0];
  }
  emitLiving(s,{kind:'effect',actor:p.id,plan:o.plan,decision:o.decision,action:'equip',
    before:'Available',after:'Equipped',target:o.id,text:p.name+' equipped '+choice.name+'.',x:p.x,y:p.y});
}

export function stepAutoEquip(s:GameState,unsafe:(s:GameState)=>unknown){
  const moving=s.pawns.find(p=>p.job.type==='move' && p.job.pickup);
  if(!s.autopilot?.enabled||!handsFreeActive(s)||!s.autonomy||s.autoIndustry?.paused||
     (s.autoIndustry!==undefined && s.autoIndustry?.version!==1)){
    if(moving)releasePickups(s);
    return;
  }
  if(moving){
    const p=moving,o=p.job.pickup!, t=s.tiles[p.job.targetY??-1]?.[p.job.targetX??-1];
    if(o.session!==s.living?.sessions || !t || !active(s,t) || !free(s,p) || unsafe(s) ||
        !options(s,p,getAmbientTemperature(s)).some(a=>same(a,o)))return leave(p);
    if(at(p,t))return collect(s,p,o);
    const n=p.path[0],next=n && s.tiles[Math.floor(n.y)]?.[Math.floor(n.x)];
    if(!next || !isTileWalkable(next))leave(p);
    return;
  }
  if((reviews.get(s)??0)>s.gameTime)return;
  reviews.set(s,s.gameTime+.7);
  if(unsafe(s))return;
  const air=getAmbientTemperature(s),candidates=s.pawns.filter(p=>p.job.type==='idle'&&free(s,p))
    .flatMap(p=>options(s,p,air).map(o=>({p,o}))).sort((a,b)=>b.o.score-a.o.score);
  if(!candidates.length)return;
  const zones=getColonyIndex(s).stockpileTiles;
  const local=!zones.length && !s.stockDelivery?.hasZone && !s.tiles.some(row=>row.some(t=>t.zone==='stockpile'));
  for(const {p,o} of candidates){
    const dist=(t:Tile)=>(t.x+.5-p.x)**2+(t.y+.5-p.y)**2;
    const t=local?undefined:zones.filter(t=>active(s,t) && canColonyReach(s,p.x,p.y,t.x,t.y))
      .sort((a,b)=>dist(a)-dist(b))[0];
    if(!t&&!local)continue;
    const path=t?findPath(s,p.x,p.y,t.x,t.y,{faction:'colony'}):[];
    if(t&&!at(p,t)&&!path.length)continue;
    const plan='collect-'+s.living!.serial;
    const decision=emitLiving(s,{kind:'decision',actor:p.id,plan,choice:o.name,x:t?.x,y:t?.y,
      text:'I’ll collect '+o.name+' from '+(local?'local storage.':'the stockpile.'),
      why:o.kind==='weapon'?'I have no weapon.':o.kind==='coat'?'I need a layer for this weather.':'This matches my work.'});
    const pickup={...o,decision,plan,session:s.living!.sessions};
    if(!t||at(p,t))return collect(s,p,pickup);
    p.job={type:'move',label:'Collecting '+o.name,targetX:t.x,targetY:t.y,pickup};
    p.path=path;return;
  }
}
