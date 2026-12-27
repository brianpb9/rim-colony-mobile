import type { GameState, Pawn, Tile } from '../types';
import { TECH_TREE, STRUCTURES } from '../constants';
import { applyToolAtTile, getAmbientTemperature, getColonyPower, launchStatus } from '../engine';
import { getColonyIndex } from '../colonyIndex';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { canColonyReach } from '../pathfinding';
import { mealHeld } from '../story/campLife';
import { industryPaused } from '../autoIndustry';
import { emitLiving, handsFreeActive } from './living';
import { powerPlanStatus } from './powerPlan';
import { researchOnly, scholarsDesk } from './scholar';
import { isScheduleSleepHour } from './utility';
import { chooseStudy } from './research';
import { findSites, validSite, withinArea } from './projectSites';
import type { Goal, Point } from './planTypes';

type Works='irrigator'|'ship_reactor';
type Receipt=Point & {decision:string;done?:true};
type Milestones={version:1} & Partial<Record<Works,Receipt>>;
declare module '../types' { interface GameState { milestones?:Milestones } }
type Milestone={title:string;detail:string;progress?:string};
type Survey={next:number;lastStudy:number;note?:string};
const timers=new WeakMap<GameState,Survey>();
const prefix='milestone-';
const local=(p:Pawn)=>!p.dead && p.faction==='colony' && isAtCamp(p);
const ready=(s:GameState,p:Pawn)=>availableForAssignment(s,p) && !p.drafted && !p.carrying &&
  !p.bleeding && p.hp>=p.maxHp*.6 && p.mentalBreakUntil<=s.gameTime && p.food>=40 && p.rest>=36 &&
  !p.aim?.guided && !isScheduleSleepHour(p,s.hour);
const delegated=(s:GameState,key:Goal)=>!!s.autonomy && !s.autonomy.withdrawn?.[key] &&
  (s.autonomy.policy.overrides[key]??'delegate')==='delegate';
function enabled(s:GameState) {
  const p=s.autonomy?.policy;
  return !!(s.autopilot?.enabled===true && handsFreeActive(s) && !s.shipLaunch.active && !s.victory &&
    !s.gameOver && p && Number.isInteger(p.radius) && p.radius>=6 && p.radius<=24 &&
    p.reserve>=0 && p.reserve<=100 && (!s.milestones || s.milestones.version===1));
}
function danger(s:GameState){
  return !!(s.pendingEvent||s.pendingRaidNegotiation||s.defense||getColonyIndex(s).fireTiles.length ||
    s.pawns.some(p=>local(p)?p.downed||p.hp<35||p.bleeding>.05||p.food<22:
      !p.dead && !p.downed && !p.fleeing && isAtCamp(p) && (p.faction==='animal'||p.faction==='raider')));
}
function permission(s:GameState,k:Works){
  return enabled(s) && !industryPaused(s) && delegated(s,'desk') && delegated(s,'solar_panel') &&
    delegated(s,'battery') && delegated(s,k==='irrigator'?'farm':'table') &&
    !!s.research.unlocked[STRUCTURES[k].requiresTech!];
}
function safe(s:GameState){
  const a=getAmbientTemperature(s);
  return a>4 && a<40 && !danger(s);
}
export function milestoneOnHold(s:GameState,t:Tile):boolean {
  const k=t.blueprint?.structure;
  if(k!=='irrigator' && k!=='ship_reactor')return true;
  const receipt=s.milestones?.[k];
  return !receipt || !!receipt.done || receipt.x!==t.x || receipt.y!==t.y ||
    t.blueprint?.projectId!==prefix+k || !permission(s,k) || !safe(s) || !withinArea(s,t,s.autonomy!.policy.radius);
}
function stop(p:Pawn){
  p.path=[];p.job={type:'idle',label:'Idle'};p.idleWaitUntil=0;
}
export function releaseMilestones(s:GameState) {
  timers.delete(s);
  for(const p of s.pawns){
    if((p.job.type==='research' && p.job.shiftPlan==='milestone-study') ||
      (p.job.type==='build' && s.tiles[p.job.targetY??-1]?.[p.job.targetX??-1]?.blueprint?.projectId?.startsWith(prefix)))stop(p);
  }
}

function heads(s:GameState){return s.pawns.filter(local).length;}
function rations(s:GameState){return s.resources.meal-mealHeld(s);}
function researchGoal(s:GameState){
  const eligible=(t:typeof TECH_TREE[number])=>!s.research.unlocked[t.id] && !t.requires?.some(k=>!s.research.unlocked[k]);
  const current=TECH_TREE.find(t=>t.id===s.research.activeTech && eligible(t));
  return current??TECH_TREE.find(eligible);
}
function grid(s:GameState) {
  const n=getColonyIndex(s).structureCounts,power=getColonyPower(s);
  const sun=(s.hour>=6&&s.hour<=19)?420*(n.solar_panel??0):0;
  const battery=power.storedWh>=60?320*(n.battery??0):0;
  return { ...power, margin:s.weather.type==='solar_flare'?0:sun+battery-power.demand };
}
function shortfall(s:GameState,k:Works) {
  const cost=STRUCTURES[k].cost,policy=s.autonomy!.policy;
  const due={wood:(cost.wood??0)+Math.max(30,policy.reserve,policy.woodTarget),steel:(cost.steel??0)+30,
    stone:cost.stone??0};
  const need=(Object.keys(due) as (keyof typeof due)[]).filter(a=>!(s.resources[a]>=due[a]));
  return need.length?'Need '+need.map(a=>Math.ceil(due[a]-s.resources[a])+' more '+a).join(', ')+' to protect reserves.':'';
}
function occupied(s:GameState,k:Works|'solar_panel'|'battery') {
  const i=getColonyIndex(s);
  return !!i.structureCounts[k] || i.blueprints.some(t=>t.blueprint?.structure===k);
}
function advanceStudy(s:GameState,r:Survey){
  if(!delegated(s,'desk')||s.gameTime-r.lastStudy<3||!researchGoal(s))return;
  const i=getColonyIndex(s);
  if(!i.structureCounts.research_bench||s.pawns.some(p=>local(p)&&p.job.type==='research'))return;
  const freeForStudy=(p:Pawn)=>p.job.type==='idle' ||
    (!p.job.shiftPlan && (p.joy??75)>55 && ['hearth','clean','recreation'].includes(p.job.type));
  const scholars=s.pawns.filter(p=>freeForStudy(p) && ready(s,p) && p.roles.researcher &&
    p.priorities?.researcher!==0 && !p.sewingRequest)
    .sort((a,b)=>Number(researchOnly(b))-Number(researchOnly(a)) ||
      (a.priorities?.researcher??2)-(b.priorities?.researcher??2) ||
      b.skills.intellectual-a.skills.intellectual);
  if(!scholars.length)return;
  // Clear stale activeTech whose prerequisites are unmet so chooseStudy can select a valid tech.
  if(s.research.activeTech){
    const cur=TECH_TREE.find(t=>t.id===s.research.activeTech);
    if(!cur || s.research.unlocked[cur.id] || cur.requires?.some(k=>!s.research.unlocked[k])){
      s.research.activeTech=null;
    }
  }
  for(const p of scholars){
    const desk=scholarsDesk(s,p);
    if(!desk || desk.owner || !withinArea(s,desk.desk,s.autonomy!.policy.radius))continue;
    chooseStudy(s,p);
    const goal=researchGoal(s);
    if(!goal || s.research.activeTech!==goal.id || goal.requires?.some(k=>!s.research.unlocked[k]))return;
    p.path=desk.path;
    p.job={type:'research',label:'Studying '+goal.name,targetX:desk.desk.x,targetY:desk.desk.y,shiftPlan:'milestone-study'};
    p.idleWaitUntil=0;
    r.lastStudy=s.gameTime;
    return;
  }
  r.note='Research desk is unreachable or outside the work area.';
}

function siteFor(s:GameState,k:Works,b:Pawn) {
  const radius=s.autonomy!.policy.radius;
  const index=getColonyIndex(s);
  const free=(pt:Point)=>{
    const t=s.tiles[pt.y]?.[pt.x];
    return t && !t.zonePolicy && t.zone==='none' && !t.cropPlan && !t.structure && !t.blueprint &&
      !t.fire && t.natural==='none' && t.terrain!=='rich_soil' && t.terrain!=='wood_floor' &&
      t.terrain!=='stone_floor' && !s.pawns.some(p=>!p.dead&&Math.floor(p.x)===pt.x&&Math.floor(p.y)===pt.y) &&
      !s.stockDelivery?.items?.some(o=>o.x===pt.x&&o.y===pt.y) &&
      !s.autonomy!.projects.some(p=>p.site?.x===pt.x&&p.site.y===pt.y) &&
      canColonyReach(s,b.x,b.y,t.x,t.y,true);
  };
  // Both are solid 1×1 structures. The desk survey also protects paths,
  // doors and the entire walking area after the new footprint goes in.
  if(k==='ship_reactor')return findSites(s,'desk',radius).find(free);
  const rim=new Set<Tile>();
  for(const t of index.growTiles){
    for(const [x,y] of [[t.x-1,t.y],[t.x+1,t.y],[t.x,t.y-1],[t.x,t.y+1]]){
      const edge=s.tiles[y]?.[x];
      if(edge && edge.zone==='none' && withinArea(s,edge,radius))rim.add(edge);
    }
  }
  const scored=Array.from(rim).filter(free).map(t=>({t,count:index.growTiles.filter(g=>!g.zonePolicy&&
    (t.x-g.x)**2+(t.y-g.y)**2<=25).length})).sort((a,b)=>b.count-a.count);
  return scored.slice(0,12).find(a=>a.count>=4&&validSite(s,'desk',a.t,radius))?.t;
}

function stage(s:GameState,k:Works,r:Survey){
  if(!permission(s,k)||occupied(s,k)||s.milestones?.[k]||shortfall(s,k))return false;
  const b=s.pawns.filter(p=>ready(s,p)&&p.roles.builder&&p.priorities?.builder!==0)
    .sort((a,b)=>b.skills.construction-a.skills.construction)[0];
  if(!b){r.note='Waiting for a rested builder.';return false;}
  const site=siteFor(s,k,b);
  if(!site){r.note=k==='irrigator'?'Leave room beside four active field tiles.':'Leave a clear site near camp.';return false;}
  const {x,y}=site;
  if(!applyToolAtTile(s,x,y,{category:'build',structure:k},true))return false;
  s.tiles[y][x].blueprint!.projectId=prefix+k;
  const decision=emitLiving(s,{kind:'decision',actor:b.id,plan:prefix+k,action:'build',choice:k,x,y,
    text:k==='irrigator'?'Build an irrigation tank beside the fields.':'Build a reactor. Only you can start launch.',
    why:k==='irrigator'?'Water will speed nearby growth.':'We have reserve materials and power for boarding.'});
  (s.milestones??={version:1})[k]={x,y,decision};return true;
}

export function stepMilestones(s:GameState) {
  if(!enabled(s))return;
  const r=timers.get(s)??{next:0,lastStudy:-100};
  if(s.gameTime<r.next)return;
  timers.set(s,r);r.next=s.gameTime+1.4;delete r.note;
  const i=getColonyIndex(s),n=i.structureCounts;
  for(const k of ['irrigator','ship_reactor'] as const){
    const o=s.milestones?.[k];
    if(!o || o.done)continue;
    const t=s.tiles[o.y]?.[o.x],st=t?.structure;
    if(st?.type===k){
      o.done=true;
      if(st.history?.builtById)emitLiving(s,{kind:'effect',action:'build',actor:st.history.builtById,plan:prefix+k,
        decision:o.decision,before:'Blueprint',after:STRUCTURES[k].name,text:STRUCTURES[k].name+' complete.',x:o.x,y:o.y});
    }
  }
  const count=heads(s);
  if(!count||!safe(s)||rations(s)<count||i.shelteredBeds<count||!n.campfire){
    for(const p of s.pawns)if(p.job.type==='research'&&p.job.shiftPlan==='milestone-study')stop(p);
    return;
  }
  // Idle scholars can advance research even while builders/crafters work on orders.
  advanceStudy(s,r);
  if(i.blueprints.length || s.weaponOrders?.items?.length || s.productionQueue?.orders?.length || s.pawns.some(p=>p.sewingRequest))return;
  const power=grid(s);
  if(!n.solar_panel || !n.battery || !power.powered || !s.research.unlocked.electricity ||
    rations(s)<2*count || s.autonomy!.projects.some(p=>p.status==='building'||p.status==='proposed'||p.status==='gathering'))return;
  if(i.growTiles.filter(t=>!t.zonePolicy).length>=4 && stage(s,'irrigator',r))return;
  if(power.margin>=200)stage(s,'ship_reactor',r);
}

export function nextMilestone(s:GameState):Milestone{
  const i=getColonyIndex(s),n=i.structureCounts,head=heads(s),power=grid(s);
  if(s.victory)return {title:'Crew aboard',detail:'Review the journey or plan your next colony.'};
  if(s.gameOver)return {title:'Camp lost',detail:'Review your colony history.'};
  if(s.shipLaunch.active)return {title:'Defend boarding',detail:launchStatus(s).reason||'Boarding crew ready.',
    progress:Math.floor(s.shipLaunch.progress)+'% · '+s.shipLaunch.wavesSpawned+'/3 waves'};
  if(danger(s))return {title:'Protect the crew',detail:'Resolve danger and tend casualties before new projects.'};
  if(!n.campfire||rations(s)<head)return {title:'Feed the camp',detail:'Keep a campfire and one cooked meal per resident.',
    progress:Math.max(0,rations(s))+'/'+head+' meals'};
  if(i.shelteredBeds<head)return {title:'Shelter everyone',detail:'Finish enclosed beds before expansion.',
    progress:i.shelteredBeds+'/'+head+' beds'};
  const tech=researchGoal(s);
  if(!n.research_bench&&tech)return {title:'Research desk',detail:'Build a reachable desk and enable Research on a resident.'};
  const study=():Milestone=>{
    const researchers=s.pawns.filter(p=>local(p)&&p.roles.researcher&&p.priorities?.researcher!==0);
    const deskBlocked=researchers.length>0 && !researchers.some(p=>!!scholarsDesk(s,p));
    return {
      title:tech?.name??'Technology complete',
      detail:!researchers.length ? 'Enable Research in a resident’s work priorities.' :
        deskBlocked ? 'Open a safe path to the research desk.' :
        timers.get(s)?.note || tech?.effectSummary || 'Check remaining building orders.',
      progress:tech?Math.floor(s.research.progress[tech.id]??0)+'/'+tech.cost+' RP':undefined};
  };
  if(!s.research.unlocked.electricity)return study();
  if(!n.solar_panel || !n.battery){
    const k=n.solar_panel?'battery':'solar_panel';
    const plan=s.autonomy?.projects.find(p=>p.goal===k);
    const pStatus=powerPlanStatus(s);
    return {title:STRUCTURES[k].name,detail:!delegated(s,k)?'Check the project policy or build manually.':
      plan?.blocked || pStatus.blocker || STRUCTURES[k].description,progress:occupied(s,k)?'Building':undefined};
  }
  if(!power.powered){
    const pStatus=powerPlanStatus(s);
    return {title:'Restore power',detail:pStatus.blocker ?? (s.weather.type==='solar_flare'?'Wait for the flare to pass.':
      'Wait for sunlight or increase solar output and storage.'),progress:Math.round(power.storedWh)+' Wh stored'};
  }
  if(!n.ship_reactor){
    const k:Works=s.research.unlocked.irrigation && i.growTiles.length>=4 &&
      !n.irrigator && (!s.milestones?.irrigator || occupied(s,'irrigator')) && !occupied(s,'ship_reactor')?'irrigator':'ship_reactor';
    if(k==='ship_reactor' && !s.research.unlocked.starship)return study();
    const cost=k==='ship_reactor'?'90 steel · 40 wood · 30 stone':'12 steel · 16 wood';
    const msg=occupied(s,k)?'Complete the paid blueprint.':s.milestones?.[k]?'Removed or cancelled. Place one manually.':
      !permission(s,k)?'Paused or under player control.':rations(s)<2*head?'Stock two meals per resident first.':
      k==='ship_reactor'&&power.margin<200?'Allow another 200 W for launch.':
      shortfall(s,k)||timers.get(s)?.note||(k==='irrigator'?'Water crops within five tiles.':'Prepare boarding. Only you can start launch.');
    return {title:STRUCTURES[k].name,detail:msg,progress:cost};
  }
  if(power.margin<200)return {title:'Launch power',detail:'Free 200 W before boarding. Increase generation or charge batteries.',
    progress:Math.round(power.margin)+' W available'};
  return {title:'Review launch',detail:'You decide when to launch. Defend three waves and move a mobile settler beside the reactor.',
    progress:Math.round(power.margin)+' W available'};
}

// A shortage requests materials only for the next unpaid, authorized project.
// No demand for a cancelled, already paid, locked or manually controlled site.
export function milestoneDemand(s:GameState):Works|undefined {
  if(!enabled(s) || !safe(s) || !s.research.unlocked.electricity)return;
  const count=heads(s),i=getColonyIndex(s),n=i.structureCounts;
  if(!count || i.shelteredBeds<count || !n.campfire || !n.solar_panel || !n.battery ||
    rations(s)<2*count || !s.pawns.some(p=>local(p) && p.roles.builder && p.priorities?.builder!==0))return;
  const power=grid(s);
  if(!power.powered)return;
  const allowed=(k:Works)=>!s.milestones?.[k] && !occupied(s,k) && permission(s,k);
  if(i.growTiles.filter(t=>!t.zonePolicy).length>=4 && allowed('irrigator'))return 'irrigator';
  if(power.margin>=200 && allowed('ship_reactor'))return 'ship_reactor';
}
