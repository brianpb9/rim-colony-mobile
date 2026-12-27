import { vowAtBurial } from '../world/protection';
import { collectPay } from '../world/lastPay';
import { rememberVacancy } from './succession';
import type { GameState, Pawn, Tile } from '../types';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { campAnchor, getColonyIndex, getRoomAt, isTileEnclosed, markGridDirty } from '../colonyIndex';
import { addAlert, addThought, hasLineOfSight, movePawnAlongPath } from '../engine';
import { findPath, isTileWalkable } from '../pathfinding';
import { setSpeechBubble } from '../social/social';
import { emitLiving, handsFreeActive } from './living';
import { recovering, urgentPatient } from './rescue';

type Point = {x:number; y:number};
const tileAt = (s: GameState, p: Point) => s.tiles[Math.floor(p.y)]?.[Math.floor(p.x)];
const distance = (a: Point, b: Point) => Math.hypot(a.x-b.x, a.y-b.y);
const center = (t: Tile) => ({x:t.x+.5, y:t.y+.5});
const anchor = (s: GameState) => {
  const idx=getColonyIndex(s);
  return campAnchor(s,idx.structureTiles.campfire,idx.stockpileTiles);
};

// Permission applies to travel only. The site must still be inside the
// player's work area. Loading, revoking or renewing a mandate cancels it.
const recoveryTrips=new WeakMap<GameState,number>();
export function remoteRecovery(s:GameState) {
  return handsFreeActive(s) && recoveryTrips.has(s) && recoveryTrips.get(s)===s.living?.sessions;
}
export function permitRecovery(s:GameState,allow:boolean) {
  if(allow && handsFreeActive(s)) recoveryTrips.set(s,s.living!.sessions);
  else recoveryTrips.delete(s);
}
export function outsideRecoveryArea(s:GameState,p:Pawn) {
  const t=tileAt(s,p);
  return !!t && distance(anchor(s),t)>(s.autonomy?.policy.radius??0);
}

export function unburiedResident(p: Pawn) {
  return p.faction==='colony' && p.dead && !p.buried && isAtCamp(p);
}
function safeShift(s: GameState, p: Pawn) {
  return availableForAssignment(s,p) && !p.drafted && !p.carrying && p.mentalBreakUntil<=s.gameTime &&
    p.rest>10 && p.food>14 && !p.bleeding && (p.hp>=p.maxHp*.25 || (p.hp>=p.maxHp*.15 && p.rest>=65)) &&
    !s.pendingRaidNegotiation && !s.defense &&
    !getColonyIndex(s).fireTiles.some(t=>distance(center(t),p)<9.5 || distance(t,anchor(s))<9.5) &&
    // Low HP alone can persist through days of stable recovery. Reserve
    // responders for patients who actually need a rescue or treatment.
    !s.pawns.some(c=>
      (urgentPatient(c) && (c.downed || c.bleeding>0 || (c.illness?.severity??0)>.15) && !recovering(s,c)) ||
      ((c.faction==='raider'||c.faction==='animal') && !c.dead && !c.downed && !c.fleeing));
}
function otherWorker(p: Pawn, c: Pawn) {
  return p!==c && c.faction==='colony' && !c.dead && !c.downed && !c.drafted && isAtCamp(c);
}
function available(s: GameState,p: Pawn,body: Pawn) {
  return unburiedResident(body) && !!tileAt(s,body) &&
    !s.activeExpeditions?.some(e=>e.pawnIds.includes(body.id)) &&
    !s.pawns.some(c=>otherWorker(p,c) && c.job.type==='bury' && c.job.targetId===body.id);
}

function validSite(s: GameState, p: Pawn, t: Tile, earth: boolean) {
  if (t.blueprint || t.fire || t.designation!=='none' || s.pawns.some(c=>otherWorker(p,c) &&
      (p.job.type==='bury'?c.job.type==='bury':c.job.type!=='idle') && c.job.targetX===t.x && c.job.targetY===t.y)) return false;
  if (!earth) return t.structure?.type==='grave' && !t.structure.buriedName &&
    !s.pawns.some(c=>c.id===t.structure?.claimedBy && otherWorker(p,c));
  if (!handsFreeActive(s) || t.structure || t.zone!=='none' || t.zonePolicy || t.natural!=='none' ||
      !['grass','dirt','sand','snow'].includes(t.terrain) || isTileEnclosed(s,t.x,t.y)) return false;
  const d=distance(anchor(s),t);
  if (d<7 || d>(s.autonomy?.policy.radius??0)) return false;
  const light=s.firstLight;
  return !light?.shortcutTiles?.some(a=>a.x===t.x && a.y===t.y) &&
    !(light?.lampX===t.x && light.lampY===t.y) && !(light?.secondLampX===t.x && light.secondLampY===t.y) &&
    !s.groundItems.some(item=>tileAt(s,item)===t) &&
    (p.job.type==='bury' || !s.pawns.some(c=>c!==p && !c.dead && isAtCamp(c) && tileAt(s,c)===t)) &&
    !s.autonomy?.projects.some(q=>q.site?.x===t.x && q.site.y===t.y && q.status!=='cancelled');
}

// Routes must work on both legs before anyone leaves. Empty saved paths
// are rebuilt from real positions. Being pathless never proves arrival.
function passable(s: GameState, at: Point, earth: boolean) {
  const t=tileAt(s,at);
  return t && isTileWalkable(t) && !t.fire && !getColonyIndex(s).fireTiles.some(f=>distance(f,t)<=2) && (!earth ||
    remoteRecovery(s) || distance(anchor(s),t)<=(s.autonomy?.policy.radius??0));
}
function route(s: GameState, from: Point, to: Point, earth: boolean) {
  if (!passable(s,from,earth) || !passable(s,to,earth)) return;
  const path=findPath(s,from.x,from.y,to.x,to.y,{faction:'colony'});
  if (!path.length && tileAt(s,from)!==tileAt(s,to)) return;
  if (path.some(a=>!passable(s,a,earth))) return;
  if (distance(path.at(-1)??from,to)>.04) path.push({x:to.x,y:to.y});
  return path;
}

export function startBurial(s: GameState,p: Pawn): boolean {
  if (p.job.type!=='idle' || !safeShift(s,p)) return false;
  const bodies=s.pawns.filter(c=>available(s,p,c)).sort((a,b)=>distance(a,p)-distance(b,p));
  if (!bodies.length) return false;
  for (const earth of [false,true]) {
    if (earth && (!handsFreeActive(s) || (s.autonomy?.policy.radius??0)<7)) break;
    const plots=earth?s.tiles.flat():getColonyIndex(s).structureTiles.grave??[];
    const sites=plots.filter(t=>validSite(s,p,t,earth));
    if (!sites.length) continue;
    for (const body of bodies) {
      const path=route(s,p,body,earth);
      if (!path) continue;
      const grave=sites.sort((a,b)=>distance(body,center(a))-distance(body,center(b)))
        .find(t=>route(s,body,center(t),earth));
      if (!grave) continue;
      const plan='burial-'+body.id+'-'+(s.living?.serial??0);
      const decision=emitLiving(s,{kind:'decision',plan,actor:p.id,other:body.id,x:grave.x,y:grave.y,
        choice:'bury',text:'I’ll carry '+body.name+' to a resting place.',
        why:earth?'No free grave within reach. I can dig one by hand.':'We have an empty grave ready.',
        alternative:'Wait for another shift.',next:earth?'Dig a grave outside camp.':'Lay them to rest.'});
      p.path=path;
      p.job={type:'bury',burialPhase:'fetch',targetId:body.id,targetX:grave.x,targetY:grave.y,
        earthGrave:earth,progress:0,progressMax:earth?8:3,label:'Going to '+body.name,
        burialPlan:plan,burialDecision:decision};
      return true;
    }
  }
  return false;
}

export function stopBurial(p: Pawn) {
  if (p.job.type!=='bury') return;
  p.job={type:'idle',label:'Idle'};
  p.path=[];
  p.idleWaitUntil=0;
}

export function stepBurial(s: GameState,p: Pawn,dt: number,workMult=1) {
  const j=p.job;
  if (j.type!=='bury') return;
  const body=s.pawns.find(c=>c.id===j.targetId);
  const t=j.targetX!=null && j.targetY!=null ? s.tiles[j.targetY]?.[j.targetX] : undefined;
  const earth=!!j.earthGrave;
  if (!j.burialPhase || !body || !t || !safeShift(s,p) || !available(s,p,body) ||
      !passable(s,p,earth) || !passable(s,body,earth) || !validSite(s,p,t,earth))
    return stopBurial(p);
  const fetch=j.burialPhase==='fetch';
  const goal=fetch?body:center(t);
  if (!fetch && distance(p,body)>.12) return stopBurial(p);
  if (j.burialPhase!=='inter') {
    if (!p.path.length || distance(p.path.at(-1)!,goal)>.1) {
      const path=route(s,p,goal,earth);
      if (!path) return stopBurial(p);
      p.path=path;
    }
    if (p.path.length && !passable(s,p.path[0],earth)) return stopBurial(p);
    const arrived=movePawnAlongPath(s,p,dt*(fetch?1:.65));
    // A disrupted carrier leaves the body at the exact interruption point.
    if (!fetch) { body.x=p.x; body.y=p.y; }
    if (!arrived || distance(p,goal)>.1) return;
    j.burialPhase=fetch?'carry':'inter';
    j.label=fetch?'Carrying '+body.name:earth?'Digging a grave':'Burying '+body.name;
    j.progress=0;
    return;
  }
  if (distance(p,goal)>.1 || distance(body,goal)>.1) return stopBurial(p);
  j.progress=(j.progress??0)+dt*workMult;
  if (j.progress<(earth?8:3)) return;
  // A visitor crossing the plot does not erase digging progress.
  if (earth && s.pawns.some(c=>c!==p && !c.dead && isAtCamp(c) && tileAt(s,c)===t)) return;
  if (earth) t.structure={type:'grave',earthGrave:true,hp:40,maxHp:40};
  if (!t.structure) return stopBurial(p);
  body.buried=true;
  delete body.unburiedSince;
  updateOdor(s,s.pawns.filter(unburiedResident));
  t.structure.buriedName=body.name;
  t.structure.buriedEpitaph='Here lies '+body.name+' ('+(body.backstory??'Pioneer')+'), remembered forever.';
  markGridDirty(s);
  for (const c of s.pawns) if (c.faction==='colony' && !c.dead && isAtCamp(c)) {
    addThought(c,'funeral',"Honored "+body.name+"'s funeral",6,200,s.gameTime);
    setSpeechBubble(c,'🕯️',s.gameTime,5);
  }
  const text=p.name+' laid '+body.name+' to rest in '+(earth?'an earthen grave.':'a Stone Grave.');
  addAlert(s,'Funeral Held for '+body.name,text+' Colonists can now visit.','info',t.x,t.y);
  if (j.burialPlan && j.burialDecision) emitLiving(s,{kind:'effect',actor:p.id,other:body.id,
    action:'bury',target:body.id,x:t.x,y:t.y,text,plan:j.burialPlan,decision:j.burialDecision,
    before:'Unburied',after:earth?'Earthen grave':'Stone Grave'});
  collectPay(s,body,p);
  vowAtBurial(s,p,body);
  rememberVacancy(s,p,body);
  stopBurial(p);
}


const smell='unburied_smell';
// A single local thought follows the physical remains, even in transit.
// A wall, separate room, or a distant death is never sensed by the crew.
function updateOdor(s:GameState,bodies:Pawn[]) {
  const sources=bodies.filter(body=>s.gameTime-(body.unburiedSince??s.gameTime)>=8);
  for(const p of s.pawns){
    if(p.faction!=='colony' || p.dead)continue;
    const prev=p.thoughts.findIndex(t=>t.id===smell);
    const room=sources.length?getRoomAt(s,p.x,p.y):null;
    const exposed=isAtCamp(p) && sources.some(b=>distance(b,p)<=(room?5:3.5) &&
      getRoomAt(s,b.x,b.y)===room && hasLineOfSight(s,p.x,p.y,b.x,b.y));
    if(exposed) addThought(p,smell,room?'Smell of decay indoors':'Smell of decay nearby',room?-6:-3,2,s.gameTime);
    else if(prev>=0)p.thoughts.splice(prev,1);
  }
}

// Once per simulated second. Long research jobs have no ordinary breaks
// until a technology completes. Leave earned points in the shared ledger.
// Never replace meals, rest, a visit, care, a player order or moving work.
export function updateBurials(s:GameState) {
  const bodies=s.pawns.filter(c=>unburiedResident(c) && tileAt(s,c) &&
    !s.activeExpeditions?.some(e=>e.pawnIds.includes(c.id)));
  for(const b of bodies)if(!Number.isFinite(b.unburiedSince)||b.unburiedSince!>s.gameTime)
    b.unburiedSince=s.gameTime;
  updateOdor(s,bodies);
  if(!bodies.length || s.gameOver || s.victory || s.defense || s.pendingRaidNegotiation)return;
  const stone=getColonyIndex(s).structureTiles.grave?.some(t=>!t.structure?.buriedName);
  if(!stone && !handsFreeActive(s))return;
  const free=bodies.filter(b=>!s.pawns.some(c=>!c.dead&&!c.downed&&!c.drafted&&isAtCamp(c)&&
    c.job.type==='bury'&&c.job.targetId===b.id));
  if(!free.length)return;
  const waited=Math.max(...free.map(b=>s.gameTime-b.unburiedSince!));
  if(waited<3)return;
  const nearby=(p:Pawn)=>Math.min(...free.map(b=>distance(b,p)));
  const workers=s.pawns.filter(p=>(p.job.type==='idle'||(p.job.type==='research'&&waited>=6)) &&
    p.rest>=26 && p.food>=30 && !(p.rest<42 && (p.mourning?.until??0)>s.gameTime) &&
    safeShift(s,p)).sort((a,b)=>Number(a.job.type==='research')-Number(b.job.type==='research')||
      nearby(a)-nearby(b) || a.id.localeCompare(b.id));
  for(const p of workers.slice(0,6)){
    const previous=p.job;
    if(previous.type==='research')p.job={type:'idle',label:'Idle'};
    if(startBurial(s,p))break;
    p.job=previous;
  }
}
