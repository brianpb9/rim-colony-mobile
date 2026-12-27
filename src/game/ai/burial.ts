import type { GameState, Pawn, Tile } from '../types';
import { availableForAssignment, isAtCamp } from '../character/journey';
import { campAnchor, getColonyIndex, isTileEnclosed, markGridDirty } from '../colonyIndex';
import { addAlert, addThought, movePawnAlongPath } from '../engine';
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
      c.job.type!=='idle' && c.job.targetX===t.x && c.job.targetY===t.y)) return false;
  if (!earth) return t.structure?.type==='grave' && !t.structure.buriedName && !t.structure.claimedBy;
  if (!handsFreeActive(s) || t.structure || t.zone!=='none' || t.natural!=='none' ||
      !['grass','dirt','sand','snow'].includes(t.terrain) || isTileEnclosed(s,t.x,t.y)) return false;
  const d=distance(anchor(s),t);
  if (d<7 || d>(s.autonomy?.policy.radius??0)) return false;
  const light=s.firstLight;
  return !light?.shortcutTiles?.some(a=>a.x===t.x && a.y===t.y) &&
    !(light?.lampX===t.x && light.lampY===t.y) && !(light?.secondLampX===t.x && light.secondLampY===t.y) &&
    !s.groundItems.some(item=>tileAt(s,item)===t) &&
    !s.pawns.some(c=>c!==p && !c.dead && isAtCamp(c) && tileAt(s,c)===t) &&
    !s.autonomy?.projects.some(q=>q.site?.x===t.x && q.site.y===t.y && q.status!=='cancelled');
}

// Routes must work on both legs before anyone leaves. Empty saved paths
// are rebuilt from real positions. Being pathless never proves arrival.
function passable(s: GameState, at: Point, earth: boolean) {
  const t=tileAt(s,at);
  return t && isTileWalkable(t) && !t.fire && !getColonyIndex(s).fireTiles.some(f=>distance(f,t)<=2) && (!earth ||
    (t.terrain!=='water' && distance(anchor(s),t)<=(s.autonomy?.policy.radius??0)));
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
  if (earth) t.structure={type:'grave',earthGrave:true,hp:40,maxHp:40};
  if (!t.structure) return stopBurial(p);
  body.buried=true;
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
  stopBurial(p);
}
