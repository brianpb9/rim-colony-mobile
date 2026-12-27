import { releaseMilestones } from './milestones';
import { releaseIndustry } from '../autoIndustry';
import { releaseSupplyJobs } from './supplyJobs';
import { releaseOutfit } from './readiness';
import { markGridDirty } from '../colonyIndex';
import { releaseCare } from './care';
import { pauseNeighborhood } from './neighborhood';
import { endEmergencyOrders } from './defense';
import type { Project } from './planTypes';
import { isAtCamp } from '../character/journey';
import type { GameState } from '../types';

export interface LivingEvent {
  id: string;
  sim: number;
  kind: 'fact' | 'decision' | 'effect';
  actor: string;
  plan: string;
  text: string;
  x?: number;
  y?: number;
  other?: string;
  knownBy?: string[];
  choice?: string;
  why?: string;
  alternative?: string;
  next?: string;
  causes?: string[];
  debate?: { speakers: string[]; reporter: string; before: string; evidence: string; exchange: string; revision: string };
  memory?: string;
  offers?: import('./apprentice').ChoiceInput;
  decision?: string;
  action?: string;
  target?: string;
  before?: string;
  after?: string;
  authority?: string;
}

export interface Living {
  version: 1;
  serial: number;
  sessions: number;
  keepAwake?: boolean;
  readiness?: import('./readiness').Readiness;
  tributeReceipt?: {session:number; demand:string; amount:number; balance:number; reason:string};
  events: LivingEvent[];
  disabled?: boolean;
}

// Authority is deliberately out of the save. A copy, a restored backup, and a
// cold start all require a new explicit grant. Camera state never grants one.
const grants = new WeakMap<GameState, string>();
// Silver permission expires with this specific live session. A receipt in
// a saved game can explain a payment, but can never authorize another one.
const tribute = new WeakMap<GameState, {existing?: string}>();
export function tributeAvailable(s: GameState) {
  return handsFreeActive(s) && tribute.has(s);
}
export function revokeTribute(s: GameState) {
  tribute.delete(s);
}
export function allowsDemand(s: GameState, demand: string) {
  return tributeAvailable(s) && tribute.get(s)?.existing !== demand &&
    s.living?.tributeReceipt?.demand !== demand;
}
function journal(s: GameState): Living {
  if (s.living?.version !== 1 || !Array.isArray(s.living.events))
    s.living = {version:1, serial:0, sessions:0, events:[]};
  return s.living;
}
export function handsFreeAvailable(s: GameState): boolean {
  return !!s.autonomy && !s.living?.disabled && !s.gameOver && !s.victory;
}
export function handsFreeActive(s: GameState): boolean {
  return grants.has(s) && handsFreeAvailable(s);
}
export function startHandsFree(s: GameState, options?: {tribute?:boolean}): boolean {
  if (!handsFreeAvailable(s) || !s.autonomy) return false;
  if (grants.has(s)) return true;
  const log = journal(s);
  grants.set(s, 'mandate-' + (++log.sessions));
  if (options?.tribute === true) tribute.set(s,{existing:s.pendingRaidNegotiation?.id});
  s.simulation ??= {rng:(s.mapSeed ?? s.storyPrototypes?.seed ?? Math.trunc(1000*s.gameTime)) >>> 0, sequence:0, remainder:0};
  for (const p of s.autonomy.projects) {
    if (p.status==='paused' && p.sessionHeld && (s.autonomy.policy.overrides[p.goal]??'delegate')==='delegate') {
      p.status=p.paid?'building':'blocked';
      p.blocked=undefined;
      p.retryAt=0;
      delete p.sessionHeld;
      p.version++;
    }
  }
  s.autonomy.nextCheck = 0;
  return true;
}
// Only project-owned marks belong to this trip. A tree on the quote may
// already carry a player's order and therefore not be in marked.
// A paid blueprint only goes on hold when the entire grant expires. Taking
// over just that project leaves the blueprint in the player's work queue.
export function stopProjectTrips(s: GameState, project: Project, reason: 'hold' | 'unsafe' | 'takeover') {
  const holdBuilding = reason === 'hold' && project.paid;
  if (!project.marked.length && !holdBuilding) return;
  for (const pawn of s.pawns) {
    if (pawn.faction !== 'colony' || pawn.dead || pawn.drafted || pawn.downed ||
        !isAtCamp(pawn) ||
        s.activeExpeditions?.some(e => e.pawnIds.includes(pawn.id))) continue;
    const { type, targetX, targetY } = pawn.job;
    if (targetX == null || targetY == null) continue;
    const chopping = type === 'chop' && project.marked.some(t => t.x === targetX && t.y === targetY);
    const building = holdBuilding && type === 'build' &&
      s.tiles[targetY]?.[targetX]?.blueprint?.projectId === project.id;
    if (!chopping && !building) continue;
    pawn.job = { type: 'idle', label: reason === 'unsafe' ? 'Waiting for a safe route' : 'Idle' };
    pawn.path = [];
    pawn.idleWaitUntil = 0;
  }
}

// An unpaid wood order belongs to the temporary grant. Release only its
// own marks. Paid construction retains its tile progress and its receipt.
export function releaseSessionWork(s:GameState) {
  releaseSupplyJobs(s);
  pauseNeighborhood(s);
  releaseIndustry(s);
  releaseMilestones(s);
  releaseCare(s);
  for (const p of s.pawns) {
    const digging=p.job.type==='bury' && p.job.earthGrave;
    const foraging=p.job.type==='harvest' && p.job.shiftPlan?.startsWith('forage-');
    const sewing=p.job.type==='tailor' && p.job.tailoring?.automatic;
    if (!digging && !foraging && !sewing) continue;
    p.path=[];
    p.job={type:'idle',label:'Idle'};
    p.idleWaitUntil=0;
  }
  releaseOutfit(s);
  const a=s.autonomy;
  if (!a || !s.living?.sessions) return;
  for (const p of a.projects) {
    if (p.decision!=='delegate' || (a.policy.overrides[p.goal]??a.policy.mode)==='delegate' ||
        (p.status!=='building' && p.status!=='gathering')) continue;
    stopProjectTrips(s, p, 'hold');
    for (const at of p.marked) {
      const t=s.tiles[at.y]?.[at.x];
      if (t?.designation==='chop') {
        t.designation='none';
        markGridDirty(s);
      }
    }
    p.marked=[];
    p.suspended=undefined;
    if (!p.paid) { p.permissionId=undefined; p.decision=undefined; }
    p.sessionHeld=true;
    p.status='paused';
    p.blocked='Hands-free ended. Resume or take over.';
    a.serial++; p.version++;
  }
  a.nextCheck=0;
}
export function endHandsFree(s: GameState) {
  if (s.autopilot) s.autopilot.enabled=false;
  revokeTribute(s);
  if (grants.delete(s)) {
    endEmergencyOrders(s);
    releaseSessionWork(s);
  }
}
export function setLivingEnabled(s:GameState, enabled:boolean) {
  if (!enabled) endHandsFree(s);
  journal(s).disabled = !enabled;
}
export function emitLiving(s:GameState, event: Omit<LivingEvent,'id'|'sim'>): string {
  if (!handsFreeActive(s)) return '';
  const log = journal(s);
  const id = 'life-' + (++log.serial);
  const knownBy = [...new Set(event.knownBy ?? [event.actor])];
  log.events.push({...event,id,sim:s.gameTime,knownBy,authority:grants.get(s)});
  if (log.events.length > 100) log.events.splice(0,log.events.length - 100);
  return id;
}
