import { personalChoice, personalProgress, stopPersonal, type PersonalPlans } from './lateLife';
import { getExpeditionTravelEstimate } from '../world/livingWorld';
import { availableForAssignment, hasArrived, isAtCamp } from '../character/journey';
import { isResting, tryRestAt } from '../character/rest';
import { getColonyIndex, isTileEnclosed } from '../colonyIndex';
import { hasLineOfSight } from '../engine';
import { findPath, isTileWalkable } from '../pathfinding';
import { getRelation, addPawnMemory } from '../social/social';
import { remember, awaitingSupper } from '../story/campLife';
import type { GameState, Pawn, Tile } from '../types';
import { emitLiving, handsFreeActive } from './living';
import { withinArea } from './projectSites';
import { foodOutlook } from './provisions';
import {
  getActiveInfectionRaces,
  measureTileRoomCleanliness,
  stepWoundDegenerationAndInfectionRace,
  tendWoundInfectionRace,
  type WoundInfectionRace,
} from '../combat/tacticalMedicine17';

type Point = {x:number; y:number};
type KinSearch = {
  arc:string; owner:string; heard:number; source:string;
  knownBy:string[]; wait?:'food'|'caravan'|'route'|'patient'; lookout?:string;
  report?:{method:'map'|'trader'; text:string; effect:string; at:number};
};
type PromiseOfRelief = {
  from:string; to:string; made:number; due:number; effect:string; guarantee?:string; nextBreak?:boolean;
};
interface Work {
  kind:'map'|'trader'|'watch'|'shift';
  id:string; plan:string; actor:string; other?:string; start:number;
  at:Point; before?:number; returned?:boolean; proof?:boolean;
  gift?:'rescue'|'lesson'|'family'; nextBreak?:boolean;
}
export interface Care {
  personal?:PersonalPlans;
  version:1; next:number; serial:number; last?:number; kin?:KinSearch;
  active?:Work; promise?:PromiseOfRelief;
  lastPair?:{guard:string; sleeper:string; day:number};
}
const find=(s:GameState,id?:string)=>s.pawns.find(p=>p.id===id);
const spot=(p:Point)=>({x:p.x,y:p.y});
const cell=(p:Point)=>({x:Math.floor(p.x),y:Math.floor(p.y)});
const visible=(s:GameState,a:Point,b:Point,range=2.9)=>
  Math.hypot(a.x-b.x,a.y-b.y)<=range && hasLineOfSight(s,a.x,a.y,b.x,b.y);
// A recovering resident can ask for news or read a map well before they
// can safely take a shift. Never pull someone out of bed or ongoing care.
const local=(s:GameState,p:Pawn,news=false)=>availableForAssignment(s,p) && hasArrived(s,p) &&
  !p.drafted && !p.carrying && !p.mentalBreakType && p.mentalBreakUntil<=s.gameTime &&
  !p.bleeding && !p.mourning && p.hp>=p.maxHp*(news ? .25 : .65) && p.food>30 && p.rest>27 &&
  !awaitingSupper(s,p) && s.rescueWatch?.reserveId!==p.id;
const free=(s:GameState,p:Pawn,news=false)=>local(s,p,news) && !p.path.length &&
  (p.job.type==='idle' || news && p.job.type==='socialize' && !p.job.lesson && !p.job.care && !p.job.progress);
const inside=(s:GameState,p:Point)=>withinArea(s,cell(p),s.autonomy?.policy.radius??0);
const safe=(s:GameState,path:Point[])=>path.every(pt=>{
  const tile=s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)];
  return tile && !tile.fire && isTileWalkable(tile) && inside(s,pt);
});
const emergency=(s:GameState)=>getColonyIndex(s).burningTiles.length>0 ||
  s.pawns.some(p=>!p.dead && isAtCamp(p) && (p.faction==='colony'
    ? p.downed || p.bleeding>0
    : (p.faction==='animal'||p.faction==='raider') && !p.downed && !p.fleeing));

// Release only orders still owned by this conversation. A normal bed rest
// already under way can finish. The promise belongs to the people, not the grant.
export function releaseCare(s:GameState) {
  stopPersonal(s);
  const c=s.care, w=c?.active;
  if (!c || !w) return;
  if (typeof w.id!=='string' || !w.id) { delete c.active; return; }
  for (const p of s.pawns) if (p.job?.care===w.id) {
    if (p.drafted || p.downed || p.dead || !isAtCamp(p)) { delete p.job.care; continue; }
    if (p.job.type==='sleep' && isResting(p)) delete p.job.care;
    else if (p.job.type==='sleep' || p.job.type==='socialize') {
      p.path=[];
      p.job={type:'idle',label:'Idle'};
      p.idleWaitUntil=0;
    }
  }
  delete c.active;
  c.next=s.gameTime+2;
}

function start(c:Care,p:Pawn,w:Work,label:string,path:Point[]=[]) {
  c.active=w;
  p.path=path;
  p.job={type:'socialize',care:w.id,targetId:w.other,label,progress:0,progressMax:w.kind==='shift'?6:3};
}

function signal(s:GameState) {
  const arc=s.owedLifeArc;
  if (!arc || arc.nodeId!=='owed_life_kin' || !['quest_offered','promised','delayed'].includes(arc.stage) ||
      (arc.expiresDay??Infinity)<s.day || s.activeExpeditions?.some(e=>e.nodeId===arc.nodeId)) return;
  const node=s.worldNodes?.find(n=>n.id===arc.nodeId && n.discovered && !n.resolved && n.kind==='signal');
  return node && {node,arc};
}
const traderHere=(s:GameState,p:Pawn)=>s.trader.available && s.trader.leavesAt>s.gameTime &&
  p.faction==='trader' && !p.dead && !p.downed && !p.fleeing && isAtCamp(p) &&
  (p.leavesAt??0)>s.gameTime && p.leavesAt===s.trader.leavesAt;
function approach(s:GameState,p:Pawn,at:Point) {
  if (!inside(s,at)) return;
  if (visible(s,p,at,1.8)) return [];
  const path=findPath(s,p.x,p.y,at.x,at.y,{adjacentOk:true,faction:'colony',maxIterations:350});
  if (path.length && path.length<=14 && visible(s,path[path.length-1],at,1.8) && safe(s,path)) return path;
}

function seekKin(s:GameState,c:Care,urgent:boolean) {
  const lead=signal(s);
  if (!lead) return;
  const {node,arc}=lead;
  const p=find(s,arc.savedId);
  if (!p || !local(s,p,true) || p.job.type==='sleep') return;
  const plan='kin-'+arc.id;
  const own={plan,actor:p.id,...spot(p)};
  // The existing Owed Life signal is addressed to one colonist. A distant
  // rescuer knowing the owner is not evidence that they heard this call.
  if (c.kin?.arc!==arc.id || c.kin.owner!==p.id || !Array.isArray(c.kin.knownBy)) {
    const source=emitLiving(s,{...own,kind:'fact',text:'My missing kin sent a signal from Drift-7.'});
    c.kin={arc:arc.id,owner:p.id,heard:s.gameTime,source,knownBy:[p.id]};
  }
  const k=c.kin;
  if (k.report) return;
  const q=find(s,arc.rescuerId);
  const together=q && availableForAssignment(s,q) && hasArrived(s,q) && !q.drafted &&
    !q.mentalBreakType && q.job.type!=='sleep' && visible(s,p,q);
  const waiting=(wait:KinSearch['wait'],text:string,why:string,next:string)=>{
    if (k.wait===wait) return;
    k.wait=wait;
    const fact=emitLiving(s,{...own,kind:'fact',text:why});
    emitLiving(s,{...own,kind:'decision',text,choice:'wait',why,causes:[fact],
      alternative:'Leave my shift now.',memory:k.source,next});
  };
  if (together && (q.job.type==='rescue'||q.job.type==='tend') && k.wait!=='patient') {
    const patient=find(s,q.job.targetId);
    if (patient && !patient.dead) {
      if (!k.knownBy.includes(q.id)) k.knownBy.push(q.id);
      const pair=[p.id,q.id];
      const exchange=emitLiving(s,{...own,kind:'fact',other:q.id,knownBy:pair,text:q.name+', watch for a caravan for my family?'});
      const evidence=emitLiving(s,{kind:'fact',actor:q.id,other:p.id,plan,knownBy:pair,...spot(q),
        text:'I’m treating '+patient.name+'. I can’t leave yet.'});
      emitLiving(s,{...own,kind:'decision',knownBy:pair,other:q.id,choice:'wait',causes:[exchange,evidence],
        text:q.name+' stays with '+patient.name+'. I’ll wait.',why:'Patient care comes first.',
        alternative:'Ask for a lookout now.',next:'Check again when the patient is safe.',
        debate:{speakers:pair,reporter:q.id,before:'lookout',exchange,evidence,revision:evidence}});
      k.wait='patient';
    }
    return;
  }
  if (urgent || !free(s,p,true)) return;
  if (foodOutlook(s).short) {
    waiting('food','Meals first. I’ll check the signal later.','Fewer meals than people at camp.','Revisit the signal after cooking.');
    return;
  }
  const merchant=s.pawns.find(m=>traderHere(s,m) && visible(s,p,m,6));
  if (merchant) {
    const path=approach(s,p,merchant);
    if (path) {
      const fact=emitLiving(s,{...own,kind:'fact',other:merchant.id,text:merchant.name+' is here with the caravan.'});
      const id=emitLiving(s,{...own,kind:'decision',other:merchant.id,causes:[fact],memory:k.source,
        text:'I’ll ask '+merchant.name+' about my missing kin.',choice:'ask-trader',
        why:'I can spare three seconds to show the signal.',alternative:'Check our map alone.',
        next:'Share the coordinates in person. No trade.'});
      start(c,p,{kind:'trader',actor:p.id,other:merchant.id,start:s.gameTime,plan,id,at:spot(merchant)},
        'Seeking '+merchant.name,path);
      return;
    }
  }
  if (!k.lookout && together && free(s,q) && inside(s,q) && s.gameTime-k.heard<20) {
    const pair=[p.id,q.id];
    const fact=emitLiving(s,{...own,kind:'fact',knownBy:pair,other:q.id,text:'My family called. Can you watch the road?'});
    const id=emitLiving(s,{...spot(q),actor:q.id,other:p.id,plan,knownBy:pair,kind:'decision',causes:[fact],
      choice:'lookout',text:'I’ll keep watch for a caravan, '+p.name+'.',why:'I have a moment between jobs.',
      alternative:'Stay on break.',next:'Check the road here for three seconds.'});
    k.knownBy=pair;
    start(c,q,{id,kind:'watch',actor:q.id,other:p.id,start:s.gameTime,at:spot(q),plan},'Watching for a caravan');
    return;
  }
  if (s.gameTime-k.heard<20) {
    waiting('caravan','I’ll watch for a caravan.','No trader I can reach.','Check a map if nobody arrives.');
    return;
  }
  // A local map is a fallback, never an invented caravan, expedition or clue.
  const sites=getColonyIndex(s).structureTiles;
  for (const t of [...(sites.table??[]),...(sites.research_bench??[])].slice(0,6)) {
    if (t.fire || !t.structure?.hp || s.pawns.some(a=>a.job.targetX===t.x && a.job.targetY===t.y)) continue;
    const at={x:t.x+.5,y:t.y+.5};
    const path=approach(s,p,at);
    if (!path) continue;
    const fact=emitLiving(s,{...own,kind:'fact',text:'Still no word from a caravan.'});
    const id=emitLiving(s,{...own,kind:'decision',causes:[fact],choice:'read-map',memory:k.source,
      text:'I’ll map the route to my kin myself.',why:'I can spend three seconds checking our map.',
      alternative:'Keep waiting for a trader.',next:'Check travel time and risk. You decide who goes.'});
    start(c,p,{kind:'map',id,actor:p.id,start:s.gameTime,at,plan},'Mapping '+node.name,path);
    return;
  }
  waiting('route','I’ll keep the signal for later.','No map surface I can reach.','Try again when a table is free.');
}

// Reserve only an existing reachable bunk. A failed attempt must not replace
// a job with the ordinary planner's fallback of sleeping on the ground.
function bunk(s:GameState,p:Pawn,bed:Tile) {
  if (bed?.structure?.type!=='bed' || !isTileEnclosed(s,bed.x,bed.y) || !inside(s,bed)) return;
  const jacket=s.storyPrototypes?.bedJacket;
  if (jacket && jacket.bedX===bed.x && jacket.bedY===bed.y &&
      (jacket.stage==='on_bed' || jacket.stage==='victim_waiting')) return;
  const probe={...p,path:[]};
  return tryRestAt(s,probe,bed) && probe.path.length<=10 && safe(s,probe.path) ? probe : undefined;
}
function acceptRest(p:Pawn,probe:Pawn,id:string) {
  p.job={...probe.job,care:id};
  p.path=probe.path;
}

// An overdue promise is private. Only the original two people discuss it
// when they next meet. Proof means taking the post before asking for trust.
function offerShift(s:GameState,c:Care) {
  if (s.day<2 || s.hour<6 || s.hour>22 || (c.last===s.day && !c.promise?.nextBreak) || s.workshop?.lesson) return;
  const idx=getColonyIndex(s);
  if (idx.blueprints.length || !idx.structureTiles.bed?.length || foodOutlook(s).short) return;
  if (c.promise && [c.promise.from,c.promise.to].some(id=>{
    const p=find(s,id);
    return !p || p.dead || p.faction!=='colony';
  })) delete c.promise;
  const due=c.promise;
  if (due && !due.nextBreak && s.day<=due.made) return;
  const ready=s.pawns.filter(p=>free(s,p) && inside(s,p)).sort((a,b)=>a.rest-b.rest || a.id.localeCompare(b.id));
  // Bound comparisons in large settlements. Always admit the original pair.
  const candidates=due ? ready.filter(p=>p.id===due.from || p.id===due.to) : ready.slice(0,8);
  for (const tired of candidates) {
    if (due ? tired.id!==due.to || tired.rest>78 : tired.rest>68) continue;
    for (const guard of candidates) {
      if (guard===tired || guard.rest<56 || (due && guard.id!==due.from) || !visible(s,guard,tired)) continue;
      const edge=getRelation(s,guard.id,tired.id);
      const rival=edge.status==='rival';
      const owes=guard.owedLifeTo===tired.id;
      const close=edge.status==='lover' || edge.status==='spouse' || guard.familyIds?.includes(tired.id);
      const lesson=s.workshop?.favors[guard.id];
      const tutor=lesson?.teacher===tired.id && s.workshop?.results[guard.id]?.day===s.day &&
        s.living?.events.some(e=>e.id===lesson.effect && e.actor===guard.id && e.other===tired.id && e.action==='train');
      const thanks=due || rival ? undefined : owes?'rescue':tutor?'lesson':close?'family':undefined;
      if (!due && !thanks && (rival ? guard.rest>75 : edge.opinion<30 || guard.rest<tired.rest+5)) continue;
      const last=c.lastPair;
      if (!due && last && s.day-last.day<4 && tired.rest>=55 &&
          [guard.id,tired.id].every(id=>id===last.guard || id===last.sleeper)) continue;
      let candidate:{bed:Tile;probe:Pawn}|undefined;
      for (const bed of idx.structureTiles.bed.slice(0,8)) {
        const probe=bunk(s,tired,bed);
        if (probe) { candidate={bed,probe}; break; }
      }
      if (!candidate) return;
      const {bed,probe}=candidate;
      // A shared bunk or no other volunteer within earshot can put two
      // people in contention. Instead of a gift or a later favor, negotiate
      // immediate relief as soon as the first sleeper is up and back.
      const wantsRest=!due && !rival && (!thanks || thanks==='lesson') && guard.rest<78 &&
        tired.rest+2<guard.rest && !!bunk(s,guard,bed);
      const oneBunk=wantsRest && idx.structureTiles.bed.length<=8 &&
        !idx.structureTiles.bed.some(t=>t!==bed && bunk(s,guard,t));
      const contend=wantsRest && (oneBunk || !ready.some(p=>p!==guard && p!==tired &&
        p.rest>=56 && visible(s,p,guard) && visible(s,p,tired)));
      const gift=contend?undefined:thanks;
      const plan='favor-'+(++c.serial);
      const pair=[guard.id,tired.id];
      const lead={actor:guard.id,other:tired.id,knownBy:pair,plan,...spot(guard)};
      const reply={actor:tired.id,other:guard.id,knownBy:pair,plan,...spot(tired)};
      const proof=!!due && s.day>due.due;
      const exchange=emitLiving(s,{...lead,kind:'fact',text:due?'You took my watch. Let me pay you back.':
        contend?(oneBunk?'I need that last bunk. Can you take watch?':'I need a break. Can you keep watch?'):rival?'Neither of us can stay up all night.':gift==='lesson'?'You spent your break teaching me.':
        gift==='rescue'?'You looked after me when I was hurt.':'You look worn out, '+tired.name+'.'});
      const evidence=emitLiving(s,{...reply,kind:'fact',text:proof?'You missed your turn. Take the post first.':
        due?'I could use that break now.':contend?'I’m running on fumes. Let me sleep first.':gift?'Could you cover for a bit?':rival?'Only if we take turns.':'I’ll take your watch next time.'});
      if (proof && !due.guarantee) {
        due.guarantee=evidence;
        remember(s,tired,guard,evidence,guard.name+' missed a promised watch. I asked for proof.',-3);
      }
      const why=proof?'I missed my turn. I’ll stand watch first.':due?tired.name+' covered for me. I promised to return the favor.':
        contend?tired.name+' has less energy. We’ll alternate this shift.':gift==='lesson'?'I remember who taught me today.':owes?tired.name+' saved my life.':rival?'We both need sleep. Trading watches helps us both.':
        close?'I want someone close to me to get some sleep.':'A friend needs a break more than I do.';
      const id=emitLiving(s,{...lead,kind:'decision',choice:proof?'prove':due?'repay':contend?'yield-bunk':gift??'cover',why,
        alternative:contend?'Use the bunk myself.':'Keep this time for my own tasks.',next:proof?'Stand watch for two seconds before the handoff.':
          contend?'Trade places when we meet after the first nap.':due || gift?'Stay until the break is over.':'Give up my break. Ask for relief by day '+(s.day+2)+'.',
        text:proof?'I’ll take the post first. You can see for yourself.':
          due?'My turn, '+tired.name+'. Get some sleep.':gift==='rescue'?'You saved me. I can take one watch.':
          contend?'You sleep first, '+tired.name+'. Relieve me when you’re up.':gift==='lesson'?'Thank you for the lesson. Take a break.':rival?'We’ll trade watches. You sleep first.':
          gift==='family'?'I’ve got this. Go to bed, '+tired.name+'.':tired.name+', rest. I’ll take your watch.',
        causes:[exchange,evidence],memory:due?.effect??(gift==='lesson'?lesson?.effect:undefined),
        debate:proof || contend || (rival && !due) ? {speakers:pair,reporter:tired.id,before:proof?'direct handoff':contend?'sleep first':'solo watch',
          exchange,evidence,revision:plan+'-swap'}:undefined});
      start(c,guard,{kind:'shift',id,plan,actor:guard.id,other:tired.id,start:s.gameTime,at:spot(bed),
        before:tired.rest,returned:!!due,proof,gift,nextBreak:contend},'Keeping watch for '+tired.name);
      if (proof) {
        // Hold the listener's attention, never the bunk, until proof arrives.
        tired.job={type:'socialize',care:id,targetId:guard.id,progress:0,progressMax:2,label:'Checking the handoff'};
      } else acceptRest(tired,probe,id);
      return;
    }
  }
}

function finishShift(s:GameState,c:Care,w:Work,guard:Pawn) {
  const p=find(s,w.other);
  if (!p || !local(s,p) || p.job.care!==w.id || !safe(s,p.path) || !inside(s,w.at)) return releaseCare(s);
  if (w.proof && p.job.type==='socialize') {
    if (!visible(s,p,guard)) return releaseCare(s);
    if (s.gameTime-w.start<2) return;
    const probe=bunk(s,p,s.tiles[w.at.y]?.[w.at.x]);
    if (!probe) return releaseCare(s);
    acceptRest(p,probe,w.id);
    return;
  }
  if (p.job.type!=='sleep' || p.job.targetX!==w.at.x || p.job.targetY!==w.at.y) return releaseCare(s);
  if (!isResting(p) || p.rest<(w.before??p.rest)+12) return;
  const text=w.gift?guard.name+' covered for '+p.name+'. No favor owed.':w.returned ?
    w.proof?guard.name+' showed up. '+p.name+' trusted them again.':guard.name+' kept the promise. '+p.name+' got some sleep.':
    guard.name+' kept watch. '+p.name+' owes a shift.';
  // The sleep handler, not this conversation, earned every point of rest.
  const effect=emitLiving(s,{kind:'effect',action:'promise',decision:w.id,plan:w.plan,
    actor:guard.id,other:p.id,knownBy:[guard.id,p.id],...spot(p),target:p.id+'-rest',
    before:String(Math.round(w.before!)),after:String(Math.round(p.rest)),text,
    next:w.nextBreak?'Return the watch at the next break.':w.gift?'Return to my own work.':w.returned?'Both watches covered.':p.name+' will return the favor by day '+(s.day+2)+'.'});
  remember(s,p,guard,effect,guard.name+' took my watch so I could sleep.',w.proof?5:3);
  if (w.returned || w.gift) delete c.promise;
  else c.promise={from:p.id,to:guard.id,made:s.day,due:s.day+(w.nextBreak?1:2),effect,nextBreak:w.nextBreak};
  c.last=s.day;
  c.lastPair={guard:guard.id,sleeper:p.id,day:s.day};
  releaseCare(s);
}

function continueWork(s:GameState,c:Care,w:Work) {
  const p=find(s,w.actor);
  if (!p || !local(s,p,w.kind==='trader'||w.kind==='map') || p.job.care!==w.id || p.job.type!=='socialize' ||
      s.gameTime-w.start>14 || emergency(s) || !safe(s,p.path)) return releaseCare(s);
  if (w.kind==='shift') return finishShift(s,c,w,p);
  const k=c.kin, lead=signal(s);
  if (!k || !lead || lead.arc.id!==k.arc || foodOutlook(s).short ||
      k.owner!==lead.arc.savedId || !inside(s,w.at)) return releaseCare(s);
  const other=find(s,w.other);
  let target=w.at;
  if (w.kind==='trader') {
    if (!other || !traderHere(s,other) || !visible(s,p,other,7) || !inside(s,other)) return releaseCare(s);
    target=other;
  } else if (w.kind==='map') {
    const t=s.tiles[Math.floor(w.at.y)]?.[Math.floor(w.at.x)];
    if (!t?.structure?.hp || !['table','research_bench'].includes(t.structure.type)) return releaseCare(s);
  }
  if (p.path.length) return;
  if (!visible(s,p,target,1.8)) {
    const path=approach(s,p,target);
    if (!path) return releaseCare(s);
    p.path=path;
    p.job.progress=0;
    return;
  }
  if ((p.job.progress??0)<3) return;
  const base={actor:p.id,decision:w.id,plan:w.plan,kind:'effect' as const,...spot(p)};
  if (w.kind==='watch') {
    const seen=s.pawns.find(m=>traderHere(s,m) && visible(s,p,m,6));
    const notify=other && local(s,other,true) && other.job.type!=='sleep' && visible(s,p,other);
    k.lookout=emitLiving(s,{...base,action:'cover',other:other?.id,knownBy:notify?[p.id,other.id]:[p.id],
      text:seen?'I can see '+seen.name+' on the road.':'No caravan in sight yet.',
      before:'Road unchecked',after:seen?.name??'No contact',target:k.arc});
    if (notify) remember(s,other,p,k.lookout,p.name+' watched the road for news of my family.',2);
  } else {
    const n=lead.node;
    const text=w.kind==='trader'?'I showed '+other!.name+' the signal. They know who’s missing.':
      'Route to my kin · '+getExpeditionTravelEstimate(n.distanceDays).outboundHours+'h out at normal pace · '+n.risk+' risk.';
    const effect=emitLiving(s,{...base,action:'listen',target:n.id,text,other:other?.id,
      knownBy:other?[p.id,other.id]:[p.id],before:'Signal only',after:w.kind==='trader'?'Signal shared':'Route checked',
      next:'An expedition still needs your orders.'});
    delete k.wait;
    k.report={at:s.gameTime,method:w.kind,text,effect};
    addPawnMemory(s,p,{eventId:effect,kind:'owed_life',moodDelta:0,summary:text,durationSec:480});
  }
  releaseCare(s);
}

export interface InfirmaryCareNeed {
  raceId: string;
  pawnId: string;
  pawnName: string;
  slot: WoundInfectionRace['slot'];
  woundLabel: string;
  infectionPct: number;
  immunityPct: number;
  degenerationMult: number;
  roomCleanliness: number;
  inMedBed: boolean;
  treated: boolean;
  urgency: 'critical' | 'elevated' | 'stable';
  recommendation: string;
}

export function assessInfirmaryCareNeeds(s: GameState): InfirmaryCareNeed[] {
  const active = getActiveInfectionRaces(s);
  if (!active.length) return [];
  const needs: InfirmaryCareNeed[] = [];
  for (const race of active) {
    const pawn = find(s, race.pawnId);
    if (!pawn || pawn.dead || !isAtCamp(pawn)) continue;
    const env = measureTileRoomCleanliness(s, pawn.x, pawn.y);
    const gap = race.infectionPct - race.immunityPct;
    const urgency: InfirmaryCareNeed['urgency'] =
      race.status === 'sepsis_critical' || gap >= 15 || (!race.treated && race.woundSeverity >= 65)
        ? 'critical'
        : !race.treated || gap >= 0 || env.cleanliness < 0.55
          ? 'elevated'
          : 'stable';
    const recommendation = !race.treated
      ? 'Antiseptic dressing & doctor tend needed immediately'
      : !env.inMedBed && race.infectionPct >= 45
        ? 'Move patient to a clean medical bed to boost immunity'
        : env.cleanliness < 0.55
          ? 'Clean infirmary floor to slow infection spread'
          : pawn.food < 35
            ? 'Provide cooked meal to sustain immunity recovery'
            : 'Maintain rest and monitor immunity lead';
    needs.push({
      raceId: race.id,
      pawnId: pawn.id,
      pawnName: pawn.name,
      slot: race.slot,
      woundLabel: race.woundLabel,
      infectionPct: race.infectionPct,
      immunityPct: race.immunityPct,
      degenerationMult: race.degenerationMult,
      roomCleanliness: env.cleanliness,
      inMedBed: env.inMedBed,
      treated: race.treated,
      urgency,
      recommendation,
    });
  }
  return needs.sort((a, b) => {
    const rank = { critical: 0, elevated: 1, stable: 2 };
    return rank[a.urgency] - rank[b.urgency] || (b.infectionPct - b.immunityPct) - (a.infectionPct - a.immunityPct);
  });
}

export function stepInfirmaryInfectionCare(
  s: GameState,
  elapsedSec = 0.65,
  options: { allowAutoTend?: boolean } = {}
): { stepped: number; tended: number; scarsCount: number } {
  const active = getActiveInfectionRaces(s);
  if (!active.length) return { stepped: 0, tended: 0, scarsCount: 0 };

  let stepped = 0;
  let tended = 0;
  let scarsCount = 0;

  for (const race of active) {
    const patient = find(s, race.pawnId);
    if (!patient || patient.dead || !isAtCamp(patient)) continue;

    if (!race.treated && options.allowAutoTend !== false && !emergency(s)) {
      // Find a nearby, free, able doctor who can physically tend the patient
      const doc = s.pawns
        .filter(
          (p) =>
            p.id !== patient.id &&
            p.faction === 'colony' &&
            !p.dead &&
            !p.downed &&
            !p.drafted &&
            p.roles.doctor &&
            p.priorities?.doctor !== 0 &&
            isAtCamp(p) &&
            visible(s, p, patient, 4.5)
        )
        .sort((a, b) => b.skills.medical - a.skills.medical || a.id.localeCompare(b.id))[0];
      if (doc) {
        const useMed = s.resources.medicine >= 2;
        const tendRes = tendWoundInfectionRace(s, race.id, doc.id, { consumeMedicine: useMed });
        if (tendRes.ok) tended += 1;
      }
    }

    const stepRes = stepWoundDegenerationAndInfectionRace(s, race.id, elapsedSec);
    if (stepRes.ok) {
      stepped += stepRes.races.length;
      scarsCount += stepRes.scarsRecorded.length;
    }
  }
  return { stepped, tended, scarsCount };
}

export function stepCare(s:GameState) {
  if (!handsFreeActive(s)) {
    if (s.care?.active || s.care?.personal?.active) releaseCare(s);
    return;
  }
  if (s.care?.version!==1 || !Number.isFinite(s.care.next) || !Number.isSafeInteger(s.care.serial))
    s.care={version:1,next:0,serial:0};
  const c=s.care;
  if (c.active) return continueWork(s,c,c.active);
  if (c.personal?.active) {
    if (emergency(s) || s.defense || s.pendingRaidNegotiation) return stopPersonal(s);
    return personalProgress(s);
  }
  if (s.gameTime<c.next) return;
  c.next=s.gameTime+.65;
  if (getActiveInfectionRaces(s).length > 0) {
    stepInfirmaryInfectionCare(s, 0.65);
  }
  const urgent=emergency(s);
  if (s.owedLifeArc) seekKin(s,c,urgent);
  if (!urgent && !c.active && s.campLife?.arc?.stage!=='work') {
    offerShift(s,c);
    if (!c.active) personalChoice(s);
  }
}

// The ordinary job loop still handles danger and interruptions before any
// listening or guard duty. Saved path loss cannot count as arrival.
export function advanceCareJob(s:GameState,p:Pawn,dt:number,move:(s:GameState,p:Pawn,dt:number)=>boolean) {
  const w=s.care?.active??s.care?.personal?.active;
  if (!w || w.id!==p.job.care || !handsFreeActive(s)) {
    p.job={type:'idle',label:'Idle'};
    p.path=[];
    return;
  }
  if (p.path.length) move(s,p,dt);
  else if (s.care?.personal?.active?.id===w.id) {
    const since=s.care.personal.active.together;
    p.job.progress=since===undefined?0:s.gameTime-since;
  } else p.job.progress=(p.job.progress??0)+dt;
}
