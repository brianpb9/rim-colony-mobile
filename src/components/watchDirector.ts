import {newsOf,newsTopics} from '../game/world/campNews';
import { remoteRecovery, outsideRecoveryArea } from '../game/ai/burial';
import { restJobLabel } from '../game/character/rest';
import type { GameState, Pawn } from '../game/types';
import { handsFreeActive, type LivingEvent } from '../game/ai/living';
import type { Point, Project } from '../game/ai/planTypes';
import { isAtCamp } from '../game/character/journey';
import { SECONDS_PER_DAY, TECH_TREE } from '../game/constants';

// Work can begin in an adjacent cell before the movement queue empties.
// Match the engine's interaction radius. A remaining waypoint is not
// evidence that the worker is still travelling.
function outsideReach(pawn: Pawn) {
  const {targetX:x,targetY:y}=pawn.job;
  return x==null || y==null ? !!pawn.path.length : Math.hypot(x+.5-pawn.x,y+.5-pawn.y)>1.55;
}

export function watchActivity(pawn: Pawn) {
  if (pawn.path.length && pawn.job.type==='eat') return 'Walking to eat';
  if (pawn.path.length && outsideReach(pawn) && pawn.job.type === 'chop') return 'Walking to the tree';
  if (pawn.path.length && outsideReach(pawn) && pawn.job.type === 'build') return 'Walking to the site';
  return restJobLabel(pawn);
}

// Observe actual unfinished work between conversations. This is a HUD
// snapshot, never an event, an extra promise, or a call into the scheduler.
export function watchObservation(state: GameState, pawn: Pawn) {
  const job = pawn.job;
  const topic = state.research.activeTech;
  if (job.type==='research') {
    const located=job.targetX!=null && job.targetY!=null;
    if (located && state.tiles[job.targetY!]?.[job.targetX!]?.structure?.type!=='research_bench')
      return 'Research paused · Desk unavailable';
    if (located && !topic) return 'Waiting for a research topic';
    if (located && topic && state.research.unlocked[topic]) return 'Research complete';
    if (!topic || state.research.unlocked[topic]) return watchActivity(pawn);
    const tech = TECH_TREE.find(t=>t.id===topic);
    const progress = state.research.progress[topic];
    if (tech && Number.isFinite(progress)) {
      if (tech.requires?.some(id=>!state.research.unlocked[id])) return 'Research paused · Prerequisite missing';
      if (outsideReach(pawn) && !pawn.path.length) return 'Research paused · Checking the route';
      const prefix = outsideReach(pawn) ? 'To the desk' : located && !job.progress ? 'At the desk' : 'Studying';
      return prefix+' · '+tech.name+' '+Math.floor(100*progress/tech.cost)+'%';
    }
  }
  if (job.type==='eat' && job.targetX!=null && job.targetY!=null) {
    const table=state.tiles[job.targetY]?.[job.targetX]?.structure?.type==='table';
    if (pawn.path.length) return table?'Walking to the table':'Walking to eat';
    if (!table) return 'Eating';
    if (Math.hypot(pawn.x-job.targetX-.5,pawn.y-job.targetY-.5)>=1.65) return 'Waiting for a seat';
  }
  if (job.type==='socialize' && job.targetId && !job.lesson && !job.care && !pawn.path.length) {
    const peer = present(state,job.targetId);
    const favor = state.workshop?.favors[pawn.id];
    if (peer && !peer.downed && favor?.teacher===peer.id && Math.hypot(peer.x-pawn.x,peer.y-pawn.y)<=2.9) {
      return 'Chatting with '+peer.name+' · Lesson still owed';
    }
  }
  if (job.type==='idle' && !pawn.drafted && !pawn.downed && !pawn.bleeding && !pawn.path.length &&
      (job.label==='Idle' || job.label==='Taking a breather') && state.autonomy) {
    const {projects,policy}=state.autonomy;
    const fallen = state.pawns.find(c => c.dead && c.faction==='colony' && isAtCamp(c) && !c.buried &&
      !state.pawns.some(worker=>crewHere(worker) && worker.job.type==='bury' && worker.job.targetId===c.id));
    if (fallen && pawn.hp>=pawn.maxHp*.82) {
      if (visibleThreat(state) || state.pawns.some(c=>crewHere(c) && c.downed)) return 'Rescue and safety come before burial';
      if (!handsFreeActive(state)) return fallen.name+' · Check for an empty grave or start Hands-free';
      if (policy.radius<7) return 'Burial · Build a grave or expand the work radius';
      if (!remoteRecovery(state) && outsideRecoveryArea(state,fallen)) return fallen.name+' · Allow recovery trips in Autopilot or build a grave';
      return fallen.name+' · Waiting for a safe burial shift';
    }
    const wood=state.resources.wood<=policy.reserve && policy.woodTarget>0;
    const blocked=projects.find(p=>(p.goal==='wood' && wood || p.goal==='solar_panel' || p.goal==='battery') &&
      p.status==='blocked' && p.blocked);
    if (blocked) return blocked.blocked!;
    if (wood && !handsFreeActive(state) && policy.mode!=='delegate') return 'Low wood · Check Plans or start Hands-free';
    if (wood && policy.overrides.wood==='manual') return 'Wood is manual · Mark a tree to chop';
    if (wood && policy.overrides.wood==='ask') return 'Low wood · Review the timber plan';
  }
  const label = job.label==='Idle' ? 'Between tasks' : watchActivity(pawn);
  if (pawn.hp<pawn.maxHp*.82 && !pawn.drafted && !pawn.downed && !job.lesson &&
      ['idle','recreation','sleep','socialize','eat'].includes(job.type)) {
    return label+' · '+Math.ceil(pawn.hp)+'/'+pawn.maxHp+' HP';
  }
  return label;
}

// Show a quote only while the matching plan still exists. Work already
// charged uses its own paid flag. No future yields are credited here.
export function watchCost(s:GameState,event?:LivingEvent) {
  if (!event) return;
  const project=s.autonomy?.projects.find(p=>p.id===event.plan && p.status!=='cancelled');
  if (project) {
    const {wood,steel,stone}=project.cost;
    const parts=[wood && wood+' wood',steel && steel+' steel',stone && stone+' stone'].filter(Boolean);
    if (parts.length) return (project.paid?'Paid · ':'Quote · ')+parts.join(', ');
  }
  if (event.plan.startsWith('research-')) {
    const topic=TECH_TREE.find(t=>event.plan==='research-'+t.id);
    if (topic) return topic.name+' · '+Math.floor(s.research.progress[topic.id]??0)+' / '+topic.cost+' RP';
  }
  if (event.plan.startsWith('favor-')) return 'A shift away from my own tasks.';
  if (event.plan.startsWith('practice-')) return '6 seconds together, away from work.';
  if (event.plan.startsWith('outfit-')) {
    const receipt = s.living?.events.find(e=>e.plan===event.plan && e.kind==='effect' && e.action==='prepare');
    if (receipt && receipt.id!==event.id) return receipt.text;
    if (!receipt && s.living?.readiness?.order?.plan===event.plan) {
      const choice=s.living.events.find(e=>e.id===s.living?.readiness?.order?.decision)?.choice;
      if (choice==='vest') return 'Quote · 15 steel';
      if (choice==='charge_rifle') return 'Quote · 55 steel';
      if (choice==='rifle') return 'Quote · 32 steel, 12 wood';
    }
  }
}

export function watchTopic(e:LivingEvent) {
  if (e.id.startsWith('news-'))return e.action??'Camp stories';
  if (e.kind==='effect') return 'Result';
  if (e.plan.startsWith('tailor-')) return 'Tailoring';
  if (e.plan.startsWith('burial-')) return 'Farewell';
  if (e.action==='succession') return 'Taking over a shift';
  if (e.plan.startsWith('forage-')) return 'Wild berries';
  if (e.plan.startsWith('harvest-')) return 'Field harvest';
  if (e.plan.startsWith('cook-')) return 'Cooking';
  if (e.plan.startsWith('kin-')) return 'Family';
  if (e.plan.startsWith('recovery-')) return 'Aftercare';
  if (e.plan.startsWith('studyvisit-')) return 'Lab visit';
  if (e.plan.startsWith('cleanup-')) return 'Cleanup';
  if (e.plan.startsWith('gathering-')) return 'Table game';
  if (e.plan.startsWith('favor-')) return 'Watch duty';
  if (e.plan.startsWith('outfit-')) return 'Defense';
  return e.kind==='decision' ? 'Decision' : 'Report';
}

export interface Scene {
  observation?: {sim:number; label:string; job:Pawn['job']['type']};
  focus?: string;
  event?: LivingEvent;
  companion?: string;
  site?: Point;
  threat?: string;
  group: string;
}

// Shared between the mounted HUD and canvas only. Never put a presentation
// clock, selected speaker or read receipt in the simulation or a save slot.
export const visibleScenes = new WeakMap<GameState, Scene>();

export function present(s: GameState, id?: string) {
  return id ? s.pawns.find(p => p.id === id && !p.dead && isAtCamp(p)) : undefined;
}

export function visibleThreat(s: GameState) {
  return s.pawns.find(p => (p.faction === 'raider' || p.faction === 'animal') &&
    !p.dead && !p.downed && !p.fleeing && isAtCamp(p));
}

export function eventSite(e?: LivingEvent) {
  if (e?.x == null || e.y == null || !Number.isFinite(e.x) || !Number.isFinite(e.y)) return;
  return {x:Math.floor(e.x)+.5, y:Math.floor(e.y)+.5};
}

export function eventClock(state: GameState, event: Pick<LivingEvent,'sim'>) {
  const hours = state.hour - (state.gameTime - event.sim) * 24 / SECONDS_PER_DAY;
  const time = Math.floor(((hours % 24 + 24) % 24) * 60);
  const day = Math.max(1,state.day + Math.floor(hours / 24));
  return 'Day ' + day + ' · ' + String(Math.floor(time / 60)).padStart(2,'0') + ':' + String(time%60).padStart(2,'0');
}

export const crewHere = (p: Pawn) => p.faction === 'colony' && !p.dead && isAtCamp(p);
const urgent = (e: LivingEvent) => e.plan.startsWith('guard-') || ['rescue','protect','tribute'].includes(e.action ?? '');
const importance = (e: LivingEvent) => urgent(e) ? 20 : e.id.startsWith('news-') ? 17 : e.plan.startsWith('burial-') ? 16 : e.action==='succession' ? 15 : e.plan.startsWith('kin-') ? 15 :
  e.plan.startsWith('recovery-') ? 14 : e.plan.startsWith('favor-') ? 13 :
  e.plan.startsWith('outfit-') ? 12 :
  /^(gathering|studyvisit|cleanup|forage|harvest|cook|tailor)-/.test(e.plan) ? 11 :
  e.plan.startsWith('research-') && (e.debate || e.kind==='effect') ? 12 :
  e.action==='power' || e.action==='deliver' ? 10 :
  e.memory ? 8 : e.debate ? 7 :
  e.action === 'assign' ? 2 : ['share','repair','train'].includes(e.action ?? '') ? 6 :
  e.kind === 'effect' ? 5 : e.kind === 'decision' ? 3 : 1;
const score = (p: Pawn) => {
  if (p.downed || ['rescue','firefight','tend','attack'].includes(p.job.type)) return 6;
  if (['socialize','play_pet','bury','visit_grave','social_fight'].includes(p.job.type)) return 5;
  if (['build','repair','chop','mine','harvest','tailor','cook','eat','research'].includes(p.job.type)) return 4;
  if (p.job.type === 'sleep') return 0;
  return p.job.type === 'idle' ? 1 : 2;
};

function subject(s: GameState, recent: string[], danger?: Pawn, plan?: Project) {
  const crew = s.pawns.filter(crewHere);
  const weight = (p: Pawn) => {
    const i = recent.indexOf(p.id);
    const fresh = i < 0 ? 3 : i === 0 ? -3 : i;
    if (danger) return (p.drafted || p.downed ? 8 : 0) - Math.hypot(p.x-danger.x,p.y-danger.y);
    return score(p) + fresh + (plan?.ownerId === p.id ? 1 : 0);
  };
  return crew.sort((a,b) => weight(b)-weight(a))[0];
}

type Beat = { event: LivingEvent; received: number };
export class WatchDirector {
  private clock = 0;
  private cut = -Infinity;
  private readUntil = 0;
  private latest?: string;
  private news=0;
  private queue: Beat[] = [];
  private seen = new Map<string,number>();
  private recent: string[] = [];
  private scene: Scene = {group:''};

  // At entry and on returning to Watch, use the present world instead of
  // reciting an old conversation whose participants may have left.
  constructor(s: GameState) {
    this.latest = s.living?.events.at(-1)?.id;
    this.news=newsOf(s)?.serial??0;
  }

  private collect(s: GameState) {
    if(this.news!==s.campNews?.serial && s.campNews){
      const book=newsOf(s);
      for(const n of book?.entries.slice().reverse()??[]){
        if(n.id<=this.news||s.gameTime-n.sim>25)continue;
        const event:LivingEvent={id:'news-'+n.id,kind:'fact',actor:n.actor,other:n.other,plan:n.plan,
          text:n.text,sim:n.sim,action:newsTopics[n.category]};
        this.queue.push({event,received:this.clock});
      }
      this.news=book?.serial??0;
    }
    const events = s.living?.events ?? [];
    if (this.latest === events.at(-1)?.id) return;
    const start = this.latest ? events.findIndex(e => e.id === this.latest) : -1;
    for (const event of events.slice(start+1)) {
      if (!event.text?.trim() || s.gameTime-event.sim > 25) continue;
      if (this.seen.has(event.actor+'|'+event.text) || this.queue.some(b =>
        b.event.actor===event.actor && b.event.text===event.text)) continue;
      this.queue.push({event,received:this.clock});
    }
    this.latest = events.at(-1)?.id;
    this.queue = this.queue.slice(-16);
  }

  private next(s: GameState, danger?: Pawn) {
    for (const [key,t] of this.seen) if (this.clock-t > 65) this.seen.delete(key);
    this.queue = this.queue.filter(b => this.clock-b.received <= (b.event.kind === 'fact' ? 7 : 15) &&
      present(s,b.event.actor));
    const ready = this.queue.filter(b => !danger || urgent(b.event));
    const rank = (b: Beat) => importance(b.event) +
      (b.event.plan === this.scene.event?.plan && this.clock-b.received < 12 ? 3 : 0);
    const best = ready.sort((a,b) => rank(b)-rank(a))[0];
    if (!best) return;
    // Allow the reporter their turn before showing a change of mind. A
    // backlog from 3× eventually collapses to the outcome in the transcript.
    const decision = this.queue.find(b => b.event.id === best.event.decision &&
      this.clock-b.received < 8) ?? best;
    const report = this.queue.find(b => this.clock-b.received < 5 &&
      b.event.kind === 'fact' && decision.event.causes?.includes(b.event.id));
    const beat = report ?? decision;
    this.queue = this.queue.filter(b => b !== beat && !(b.event.plan === beat.event.plan &&
      b.event.sim <= beat.event.sim && (beat.event.kind === 'effect' ||
        (beat.event.kind === 'decision' && b.event.kind === 'fact'))));
    const e = beat.event;
    this.seen.set(e.actor+'|'+e.text,this.clock);
    this.readUntil = this.clock + Math.min(6,Math.max(3,1.75+e.text.length/28));
    return e;
  }

  tick(s: GameState, elapsed: number, plan?: Project): Scene {
    this.clock += elapsed;
    this.collect(s);
    const threat = visibleThreat(s);
    const current = present(s,this.scene.focus);
    const changed = !!threat !== !!this.scene.threat;
    if (!changed && this.clock < this.readUntil && current) return this.scene;
    const event = this.next(s,threat);
    const actor = present(s,event?.actor);
    const other = present(s,event?.other ?? event?.debate?.reporter);
    const repeat = !changed && current && this.clock-this.cut < 10;
    if (!event && repeat && !this.scene.event && this.clock-this.readUntil < 3) return this.scene;
    const focus = actor ?? (repeat ? current : subject(s,this.recent,threat,plan));
    if (changed || !repeat || focus?.id !== this.scene.focus) {
      this.cut = this.clock;
      if (focus) this.recent = [focus.id,...this.recent.filter(id => id !== focus.id)].slice(0,3);
    }
    const observation = !event && focus ? {sim:s.gameTime,job:focus.job.type,
      label:watchObservation(s,focus)} : undefined;
    // Quick successive utility jobs can change in just a few frames at 3×.
    // Keep a timestamped observation readable instead of flashing labels.
    if (!event) this.readUntil = this.clock;
    const site = eventSite(event);
    const partner = other && other.id !== focus?.id ? other : present(s,focus?.job.targetId);
    const group = threat ? 'threat:'+threat.id : event ? event.plan : focus?.id ?? '';
    this.scene = {event,observation,focus:focus?.id,site,companion:partner?.id,threat:threat?.id,group};
    return this.scene;
  }
}

// Prefer physical evidence of an outcome. If a witness has moved far away,
// frame the location instead of showing empty ground halfway between them.
export function composeShot(s: GameState, scene: Scene | undefined, width: number, height: number, tile: number) {
  if (!scene) return;
  const lead = present(s,scene.focus);
  const site = scene.site;
  const other = present(s,scene.companion);
  const danger = present(s,scene.threat);
  const outcome = scene.event?.kind === 'effect' && site;
  const first = outcome || lead || site || danger;
  if (!first) return;
  let left=first.x, right=left, top=first.y, bottom=top;
  const available = Math.max(120, height-164);
  for (const p of [lead,danger,site,other]) {
    if (!p) continue;
    const x1=Math.min(left,p.x), x2=Math.max(right,p.x), y1=Math.min(top,p.y), y2=Math.max(bottom,p.y);
    if ((x2-x1+2.7)*tile*.55 > width || (y2-y1+2.8)*tile*.55 > available) continue;
    left=x1; right=x2; top=y1; bottom=y2;
  }
  const zoom = Math.max(.55,Math.min(1.04,width/(tile*(right-left+3.1)),available/(tile*(bottom-top+3.1))));
  return {x:(left+right)/2, y:(top+bottom)/2+Math.min(.9,29/(tile*zoom)), zoom};
}
