import { releasePickups, stepAutoEquip } from './autoEquip';
import {canDispatch} from './ai/stockDelivery';
import { emitLiving, handsFreeActive } from './ai/living';
import { neighborhoodDemand } from './ai/neighborhood';
import { findSites, withinArea } from './ai/projectSites';
import { isScheduleSleepHour } from './ai/utility';
import { availableForAssignment, isAtCamp } from './character/journey';
import { clothStock, fiberShort, isKit, kitPatterns, pendingSewing, sewingSpots, startTailoring,
  type KitKind, type Tailoring } from './character/wardrobe';
import { getColonyIndex } from './colonyIndex';
import { STRUCTURES } from './constants';
import { applyToolAtTile, getAmbientTemperature } from './engine';
import { canColonyReach } from './pathfinding';
import { mealHeld } from './story/campLife';
import type { GameState, Pawn, Tile, RoleType } from './types';

type Tool=KitKind;
type Site={x:number;y:number;decision:string;ready?:true};
type Industry={version:1;paused?:boolean;site?:Site};
declare module './types' {
  interface GameState { autoIndustry?:Industry }
}
type Proposal={person:Pawn;kind:Tool;score:number;why:string};
type Review={next:number;note:string;candidate?:Proposal};
const reviews=new WeakMap<GameState,Review>();
const tag='workroom-sewing';
const role=(p:Pawn,k:RoleType)=>p.roles[k] && p.priorities?.[k]!==0;
const local=(p:Pawn)=>p.faction==='colony'&&!p.dead&&isAtCamp(p);
const knowsSewing=(p:Pawn)=>role(p,'grower')||role(p,'builder')||role(p,'hauler');
const equipment=(o:Tailoring|undefined)=>!!o?.automatic && isKit(o.pattern);

export function industryPaused(s:GameState) {
  const a=s.autoIndustry;
  return a!==undefined && (a?.version!==1 || (a.paused!==undefined && a.paused!==false));
}
function permitted(s:GameState) {
  const a=s.autonomy;
  return s.autopilot?.enabled===true && handsFreeActive(s) && a &&
    (a.policy.overrides.table??'delegate')==='delegate' && !a.withdrawn?.table && !industryPaused(s) &&
    a.policy.radius>=6 && a.policy.radius<=24 && a.policy.reserve>=0 && a.policy.reserve<=100;
}
function unsafe(s:GameState) {
  const air=getAmbientTemperature(s);
  return s.pendingEvent || s.pendingRaidNegotiation || s.defense || s.shipLaunch.active ||
    getColonyIndex(s).fireTiles.length || air<=4 || air>=40 ||
    s.pawns.some(p=>!p.dead && isAtCamp(p) && (p.faction==='colony'?
      p.downed || p.bleeding>.05 || p.food<22 || p.hp<35 :
      (p.faction==='raider'||p.faction==='animal') && !p.downed&&!p.fleeing));
}
export function industryOnHold(s:GameState,t:Tile) {
  const site=s.autoIndustry?.site;
  return !permitted(s) || !site || site.ready || site.x!==t.x || site.y!==t.y ||
    t.blueprint?.structure!=='sewing_table' || !withinArea(s,t,s.autonomy!.policy.radius) || !!unsafe(s);
}
export function releaseIndustry(s:GameState) {
  releasePickups(s);
  reviews.delete(s);
  if(Array.isArray(s.stockDelivery?.items))for(const o of s.stockDelivery.items) {
    if(o.gear && o.autoEquip)delete o.autoEquip;
  }
  for(const p of s.pawns) {
    const j=p.job;
    if((j.type==='tailor' && equipment(j.tailoring)) ||
       (j.type==='build' && s.tiles[j.targetY??-1]?.[j.targetX??-1]?.blueprint?.projectId===tag)){
      p.job={type:'idle',label:'Idle'};p.path=[];p.idleWaitUntil=0;
    }
  }
}
export function setIndustryPaused(s:GameState,paused:boolean) {
  if(!s.autoIndustry || s.autoIndustry.version!==1)s.autoIndustry={version:1};
  s.autoIndustry.paused=paused;
  if(paused)releaseIndustry(s);
  else reviews.delete(s);
}
export function industryStatus(s:GameState) {
  const reason=industryPaused(s)?'Paused by player.':!permitted(s)?'Needs Autopilot and delegated table work.':
    reviews.get(s)?.note??'Checking supplies.';
  return 'Workshop · '+reason;
}
function ablePawn(s:GameState,p:Pawn) {
  return availableForAssignment(s,p) && !p.drafted && !p.bleeding && p.hp>=p.maxHp*.5 &&
    p.mentalBreakUntil<=s.gameTime && !p.sewingRequest;
}
function missing(s:GameState,p:Pawn) {
  if(!ablePawn(s,p) || p.gearLocked || p.workGear || s.wardrobe?.tools?.some(g=>g.madeFor===p.id))return false;
  return !s.stockDelivery?.items?.some(o=>o.gear?.madeFor===p.id);
}
function needTool(s:GameState,p:Pawn,kind:Tool) {
  const i=getColonyIndex(s), woven=!!s.research.unlocked.weaving;
  if(kind==='gloves')return role(p,'grower') && i.growTiles.length>=4;
  if(kind==='mitts')return role(p,'cook') && (i.structureCounts.campfire || i.structureCounts.stove) &&
    (s.resources.raw_food>=4 || (p.lifeStats?.mealsCooked??0)>0);
  if(kind==='belt')return role(p,'builder')&&(p.lifeStats?.structuresBuilt??0)>0 ||
    role(p,'miner') && (i.designations.mine.length>0 || (p.lifeStats?.tilesMined??0)>0);
  if(!woven)return false;
  if(kind==='mining')return role(p,'miner') && (i.designations.mine.length>0 || (p.lifeStats?.tilesMined??0)>0);
  if(kind==='satchel')return role(p,'doctor');
  if(kind==='cuffs')return role(p,'researcher') && !!i.structureCounts.research_bench;
  if(kind==='vest')return !p.hasArmor && (p.age??18)>=18;
  if(kind==='apron')return knowsSewing(p) && !!i.structureCounts.sewing_table &&
    (clothStock(s).fiber+clothStock(s).cloth*2>=8);
  return false;
}
function choose(s:GameState) {
  const offers:Proposal[]=[];
  for(const p of s.pawns) {
    if(!missing(s,p))continue;
    const add=(kind:Tool,score:number,why:string)=>{
      if(needTool(s,p,kind) && !fiberShort(s,kind))offers.push({person:p,kind,score,why});
    };
    add('mining',p.skills.mining+8,'Miner’s armor boosts mining speed and cushions impacts.');
    add('gloves',p.skills.growing+Math.min(6,(p.lifeStats?.cropsHarvested??0)/2),
      getColonyIndex(s).growTiles.length+' growing tiles need planting or harvest.');
    add('mitts',p.skills.cooking+Math.min(6,(p.lifeStats?.mealsCooked??0)/2),
      'Oven mitts save time on each batch of meals.');
    add('satchel',p.skills.medical+5,'A medic satchel speeds up treatment shifts.');
    add('cuffs',p.skills.intellectual+4,'Drafting cuffs speed up research at the desk.');
    add('belt',Math.max(p.skills.mining,p.skills.construction),
      'A belt saves time on building and mining shifts.');
    add('apron',p.skills.construction+2,'A tailor’s apron speeds weaving and sewing.');
    add('vest',3+Math.max(p.skills.melee,p.skills.shooting)*0.5,'A padded vest protects unarmored settlers.');
  }
  return offers.sort((a,b)=>b.score-a.score||a.person.id.localeCompare(b.person.id))[0];
}
function materials(s:GameState) {
  const heads=s.pawns.filter(local).length;
  const w=clothStock(s);
  const air=getAmbientTemperature(s);
  const coldSeason=air<=9 || s.season==='winter' || s.season==='autumn';
  // Keep straw for winter coats while any unlocked resident still lacks a healthy warm layer.
  const needsWarmCoat=coldSeason && s.pawns.some(p=>local(p) && !p.layerLocked &&
    (!p.worn || p.worn.pattern==='wrap' || p.worn.condition<=25));
  return heads>0 && s.resources.meal-mealHeld(s)>=heads && Number.isSafeInteger(w.fiber) && w.fiber>=0 &&
    Number.isSafeInteger(w.cloth) && w.cloth>=0 && !pendingSewing(s).length &&
    !needsWarmCoat && !s.weaponOrders?.items?.length;
}
const bench=(s:GameState)=>sewingSpots(s,'gloves').find(t=>t.structure?.type==='sewing_table' &&
  withinArea(s,t,s.autonomy!.policy.radius));
export function autoKitAllowed(s:GameState,p:Pawn,o:Tailoring):boolean {
  if(!permitted(s) || !equipment(o) || !ablePawn(s,p) || !knowsSewing(p) || !materials(s) || unsafe(s))return false;
  const q=s.pawns.find(c=>c.id===o.person);
  if(!q || !missing(s,q) || !needTool(s,q,o.pattern as Tool))return false;
  const t=bench(s);
  if(!t || !canColonyReach(s,p.x,p.y,t.x,t.y,true) || (p.job.type==='idle'&&!canDispatch(s,t)))return false;
  const job=p.job;
  if(job.type==='tailor') {
    const station=s.tiles[job.targetY??-1]?.[job.targetX??-1];
    if(!station || !withinArea(s,station,s.autonomy!.policy.radius) ||
        !(station.structure?.type==='sewing_table'||o.spinning && station.structure?.type==='loom'))return false;
  }
  return true;
}

function assign(s:GameState,r:Review) {
  const offer=r.candidate;
  if(!offer || !s.pawns.some(p=>p.job.type==='idle' && local(p)))return;
  const {person,kind}=offer;
  const makers=s.pawns.filter(p=>p.job.type==='idle' && ablePawn(s,p) && knowsSewing(p) &&
    !p.carrying && !isScheduleSleepHour(p,s.hour) && p.food>=35 && p.rest>=38)
    .sort((a,b)=>b.skills.construction-a.skills.construction||a.id.localeCompare(b.id));
  for(const p of makers) {
    if(!startTailoring(s,p,{person:person.id,pattern:kind,automatic:true}))continue;
    r.note=p.name+' is making '+kitPatterns[kind].name.toLowerCase()+' for '+person.name+'.';
    delete r.candidate;return;
  }
}

export function stepAutoIndustry(s:GameState) {
  stepAutoEquip(s,unsafe);
  if(!permitted(s))return;
  const old=reviews.get(s);
  if(old && old.next>s.gameTime) {
    if(old.candidate)assign(s,old);
    return;
  }
  const r:Review={next:s.gameTime+1.4,note:'Waiting for a safe shift.'};
  reviews.set(s,r);
  const index=getColonyIndex(s),a=s.autonomy!,site=s.autoIndustry?.site;
  if(site){
    const t=s.tiles[site.y]?.[site.x];
    if(!site.ready && t?.blueprint?.projectId===tag) {
      r.note=industryOnHold(s,t)?'Construction on hold.':'Building the sewing table.';
      return;
    }
    if(t?.structure?.type==='sewing_table' && !site.ready){
      site.ready=true;
      const actor=t.structure.history?.builtById;
      if(actor)emitLiving(s,{kind:'effect',actor,plan:tag,decision:site.decision,action:'build',
        text:'The sewing table is ready for work gear.',before:'Paid blueprint',after:'Sewing table',x:t.x,y:t.y});
    }
  }
  if(unsafe(s))return;
  const task=s.pawns.find(p=>p.job.type==='tailor');
  if(task){r.note=task.name+' · '+task.job.label;return;}
  if(!materials(s)){r.note='Meals, warm clothes and player orders come first.';return;}
  const proposal=choose(s);
  if(!proposal){r.note='No unmet equipment need within available cloth and fiber.';return;}
  const {person,kind,why}=proposal;
  if(index.structureCounts.sewing_table) {
    const table=bench(s);
    if(!table){r.note='No working sewing table in range.';return;}
    if(!canDispatch(s,table)){r.note='Waiting for a hauler and accessible storage.';return;}
    r.note='Waiting for a tailor · '+kitPatterns[kind].name+' for '+person.name+'.';
    r.candidate=proposal;assign(s,r);return;
  }
  if(site){r.note='Table removed or cancelled. Place one manually to resume.';return;}
  const heads=s.pawns.filter(local).length;
  if(index.shelteredBeds<heads || !index.structureCounts.campfire || s.resources.meal-mealHeld(s)<heads*2 ||
     index.blueprints.length || a.projects.some(p=>p.status==='gathering'||p.status==='building'||p.status==='proposed')){
    r.note='Finish shelter, stock two meals each and clear building orders.';return;
  }
  const cost=STRUCTURES.sewing_table.cost;
  const wood=Math.max(a.policy.reserve,30,neighborhoodDemand(s))+(cost.wood??0);
  const steel=30+(cost.steel??0);
  if(!(s.resources.wood>=wood && s.resources.steel>=steel)){
    r.note='Need '+wood+' wood and '+steel+' steel including reserves.';return;
  }
  const builder=s.pawns.filter(p=>ablePawn(s,p) && role(p,'builder') && p.rest>35 && p.food>35)
    .sort((a,b)=>b.skills.construction-a.skills.construction)[0];
  if(!builder){r.note='Waiting for a builder.';return;}
  // The same size and collision rules as a research bench. Reuse the
  // access-preserving survey and keep player clearings and job sites free.
  const pt=findSites(s,'desk',a.policy.radius).find(({x,y})=>{
    const t=s.tiles[y][x];
    return !t.zonePolicy && t.terrain!=='rich_soil' &&
      !s.pawns.some(p=>!p.dead&&isAtCamp(p)&&Math.floor(p.x)===x&&Math.floor(p.y)===y) &&
      !a.projects.some(p=>p.site?.x===x&&p.site.y===y) && canColonyReach(s,builder.x,builder.y,x,y,true);
  });
  if(!pt){r.note='Leave an accessible space near camp.';return;}
  if(!canDispatch(s,pt)){r.note='Waiting for a hauler and accessible storage.';return;}
  if(!applyToolAtTile(s,pt.x,pt.y,{category:'build',structure:'sewing_table'},true))return;
  s.tiles[pt.y][pt.x].blueprint!.projectId=tag;
  const decision=emitLiving(s,{kind:'decision',actor:builder.id,other:person.id,plan:tag,action:'build',
    choice:'Sewing table',text:'Set aside '+cost.wood+' wood and '+cost.steel+' steel for a sewing table.',
    why,alternative:'Keep the materials in storage.',next:kitPatterns[kind].name+' for '+person.name+'.',...pt});
  s.autoIndustry={version:1,site:{...pt,decision}};
  r.note='Paid for a sewing table · '+kitPatterns[kind].name+' for '+person.name+'.';
}
