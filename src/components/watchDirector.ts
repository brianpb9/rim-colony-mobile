import { restJobLabel } from '../game/character/rest';
import type { GameState, Pawn } from '../game/types';
import type { LivingEvent } from '../game/ai/living';
import type { Point, Project } from '../game/ai/planTypes';
import { isAtCamp } from '../game/character/journey';
import { SECONDS_PER_DAY, TECH_TREE } from '../game/constants';

export function watchActivity(pawn: Pawn) {
  if (pawn.path.length && pawn.job.type==='eat') return 'Walking to eat';
  if (pawn.path.length && pawn.job.type === 'chop') return 'Walking to the tree';
  if (pawn.path.length && pawn.job.type === 'build') return 'Walking to the site';
  return restJobLabel(pawn);
}

// Observe actual unfinished work between conversations. This is a HUD
// snapshot, never an event, an extra promise, or a call into the scheduler.
export function watchObservation(state: GameState, pawn: Pawn) {
  const job = pawn.job;
  const topic = state.research.activeTech;
  if (job.type==='research' && topic && !state.research.unlocked[topic]) {
    const tech = TECH_TREE.find(t=>t.id===topic);
    const progress = state.research.progress[topic];
    if (tech && Number.isFinite(progress)) {
      const prefix = pawn.path.length ? 'To the desk' : 'Studying';
      return prefix+' · '+tech.name+' '+Math.floor(100*progress/tech.cost)+'%';
    }
  }
  if (job.type==='socialize' && job.targetId && !job.lesson && !pawn.path.length) {
    const peer = present(state,job.targetId);
    const favor = state.workshop?.favors[pawn.id];
    if (peer && !peer.downed && favor?.teacher===peer.id && Math.hypot(peer.x-pawn.x,peer.y-pawn.y)<=2.9) {
      return 'Chatting with '+peer.name+' · Lesson still owed';
    }
  }
  const label = job.label==='Idle' ? 'Between tasks' : watchActivity(pawn);
  if (pawn.hp<pawn.maxHp*.82 && !pawn.drafted && !pawn.downed && !job.lesson &&
      ['idle','recreation','sleep','socialize','eat'].includes(job.type)) {
    return label+' · '+Math.ceil(pawn.hp)+'/'+pawn.maxHp+' HP';
  }
  return label;
}

export interface Scene {
  observation?: {sim:number; label:string};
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
const urgent = (e: LivingEvent) => e.plan.startsWith('guard-') || ['rescue','protect'].includes(e.action ?? '');
const importance = (e: LivingEvent) => urgent(e) ? 10 : e.memory ? 8 : e.debate ? 7 :
  e.action === 'assign' ? 2 : ['share','repair','train'].includes(e.action ?? '') ? 6 :
  e.kind === 'effect' ? 5 : e.kind === 'decision' ? 3 : 1;
const score = (p: Pawn) => {
  if (p.downed || ['rescue','firefight','tend','attack'].includes(p.job.type)) return 6;
  if (['socialize','play_pet','visit_grave','social_fight'].includes(p.job.type)) return 5;
  if (['build','repair','chop','cook','eat','research'].includes(p.job.type)) return 4;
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
  private queue: Beat[] = [];
  private seen = new Map<string,number>();
  private recent: string[] = [];
  private scene: Scene = {group:''};

  // At entry and on returning to Watch, use the present world instead of
  // reciting an old conversation whose participants may have left.
  constructor(s: GameState) {
    this.latest = s.living?.events.at(-1)?.id;
  }

  private collect(s: GameState) {
    const events = s.living?.events ?? [];
    if (this.latest === events.at(-1)?.id) return;
    const start = this.latest ? events.findIndex(e => e.id === this.latest) : -1;
    for (const event of events.slice(start+1)) {
      if (!event.text?.trim() || s.gameTime-event.sim > 25) continue;
      if (this.seen.has(event.text) || this.queue.some(b => b.event.text === event.text)) continue;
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
    this.seen.set(e.text,this.clock);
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
    const observation = !event && focus ? {sim:s.gameTime,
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
