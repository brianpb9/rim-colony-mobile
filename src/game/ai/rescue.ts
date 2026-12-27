import { handsFreeActive } from './living';
import { takePlayerControl } from './defense';
import { isAtCamp } from '../character/journey';
import { WEAPONS } from '../constants';
import { getPawnImpairment, hasLineOfSight, criticalBloodLoss } from '../engine';
import { findPath, getTileMoveCost, isTileWalkable } from '../pathfinding';
import type { GameState, Pawn } from '../types';

type Point = Pawn['path'][number];
type Route = { path: Point[]; seconds: number };
type Dispatch = Route & { medic: Pawn };
export const isMedical = (p: Pawn) => p.job.type === 'rescue' || p.job.type === 'tend';
const local = (p: Pawn) => p.faction === 'colony' && !p.dead && isAtCamp(p);
const distance = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y);
const tile = (s: GameState, pt: Point) => s.tiles[Math.floor(pt.y)]?.[Math.floor(pt.x)];
const armed = (p: Pawn) => (p.faction === 'raider' || p.faction === 'animal') &&
  !p.dead && !p.downed && !p.fleeing && isAtCamp(p);

export function secondsAtSpeed(s: GameState, simulated: number) {
  const speed = s.speed || s.lastActiveSpeed || 1;
  return Math.ceil(simulated / (speed === 3 ? 3.2 : speed === 2 ? 1.9 : 1));
}

export function bloodSeconds(p: Pawn): number {
  if (p.bleeding <= 0) return Infinity;
  const holding = !p.downed && !p.drafted && p.job.label === 'Holding pressure · needs aid';
  return Math.max(0, p.hp) / (p.bleeding * (holding ? 0.4 : 1));
}

export function recovering(s: GameState, p: Pawn) {
  return !p.bleeding && ((p.downed && p.stabilizedWhileDown) || (p.medicalRecoveryUntil ?? 0) > s.gameTime);
}

export function onStandby(s: GameState, p: Pawn) {
  if (s.rescueWatch?.reserveId !== p.id || p.drafted || isMedical(p) || !able(s, p)) return false;
  const threats = s.pawns.filter(armed);
  return threats.length > 0 && !danger(s, p, threats);
}

function able(s: GameState, p: Pawn) {
  return local(p) && !p.downed && !p.carrying && !(p.mentalBreakUntil > s.gameTime) &&
    p.hp > p.maxHp * 0.32 && !criticalBloodLoss(p) && p.bleeding < 1.5;
}

function contact(s: GameState, a: Point, b: Point) {
  if (distance(a, b) > 1.6) return false;
  const x = Math.floor(a.x), y = Math.floor(a.y), u = Math.floor(b.x), v = Math.floor(b.y);
  return x === u || y === v || (isTileWalkable(s.tiles[y][u]) && isTileWalkable(s.tiles[v][x]));
}

function danger(s: GameState, pt: Point, threats: Pawn[]) {
  return (tile(s, pt)?.fire ?? 0) > 0 || threats.some(h => {
    const weapon = WEAPONS[h.weapon];
    const reach = weapon.melee ? 3 : weapon.range;
    return distance(h, pt) <= reach && hasLineOfSight(s, h.x, h.y, pt.x, pt.y);
  });
}

// Start with the normal colony route, then search for a detour around fire and fields of fire.
// Never use an empty A* result as evidence of arrival.
function route(s: GameState, start: Point, target: Point, threats: Pawn[], exact: boolean): Point[] | null {
  const arrived = (p: Point) => exact ? distance(p, target) < 0.001 : contact(s, p, target);
  if (arrived(start)) return [];
  const path = findPath(s, start.x, start.y, target.x, target.y, { faction: 'colony', maxIterations: s.width * s.height });
  if (!path.length && tile(s, start) === tile(s, target)) path.push({x: target.x, y: target.y});
  if (!path.length) return null;
  if (path.length > 1 && arrived(path[path.length - 2])) path.pop();
  if (arrived(path[path.length - 1]) && path.every(pt => !danger(s, pt, threats))) return path;
  const w = s.width;
  const first = Math.floor(start.y) * w + Math.floor(start.x);
  const queue = [first];
  const parent = new Map<number, number>([[first, first]]);
  for (let i = 0; i < queue.length; i++) {
    const key = queue[i], x = key % w, y = Math.floor(key / w);
    for (const [nx, ny] of [[x+1,y],[x-1,y],[x,y+1],[x,y-1]]) {
      const t = s.tiles[ny]?.[nx], k = ny * w + nx;
      if (!t || parent.has(k) || !isTileWalkable(t)) continue;
      parent.set(k, key);
      const p = {x: nx + 0.5, y: ny + 0.5};
      if (danger(s, p, threats)) continue;
      if (arrived(p)) {
        const steps: Point[] = [];
        for (let j = k; j !== first; j = parent.get(j)!) {
          steps.push({x: (j % w) + 0.5, y: Math.floor(j / w) + 0.5});
        }
        return steps.reverse();
      }
      queue.push(k);
    }
  }
  return null;
}

function duration(s: GameState, p: Pawn, path: Point[], progress = 0) {
  let seconds = 0;
  const speed = 3.1 * getPawnImpairment(p).moveMult * (p.trait === 'Fast Walker' ? 1.22 : 1) *
    (p.hasBionic ? 1.3 : 1) * ((s.rallyUntil ?? 0) > s.gameTime ? 1.25 : 1);
  let cur: Point = p;
  for (const next of path) {
    const cost = Math.min(2.4, Math.max(0.75, getTileMoveCost(tile(s, cur))));
    seconds += distance(cur, next) * cost / speed;
    cur = next;
  }
  return seconds + Math.max(0, 3.6 - progress) / treatmentRate(s, p);
}

export function treatmentRate(s: GameState, p: Pawn) {
  return (0.75 + p.skills.medical * 0.055) * (s.research.unlocked.medicine_craft ? 1.35 : 1);
}

export function reserveMedic(s: GameState) {
  const threats = s.pawns.filter(armed);
  return s.pawns.filter(p => able(s, p) && !danger(s, p, threats) && p.drafted && !p.draftAttackId && !isMedical(p) &&
    (p.job.type === 'idle' || p.job.type === 'attack' || p.job.label === 'Taking cover!'))
    .sort((a, b) => b.skills.medical - a.skills.medical || a.id.localeCompare(b.id))[0];
}

export function rescueWatch(s: GameState) {
  if (s.rescueWatch?.version !== 1) s.rescueWatch = {version: 1};
  return s.rescueWatch;
}

export function releaseMedic(s: GameState) {
  const medic = reserveMedic(s);
  if (!medic) return;
  takePlayerControl(s, medic);
  medic.drafted = false;
  medic.draftTargetX = medic.draftTargetY = medic.draftAttackId = undefined;
  medic.job = {type: 'idle', label: 'Rescue standby'};
  medic.path = [];
  rescueWatch(s).reserveId = medic.id;
  return medic;
}

export function activeMedic(s: GameState, patient: Pawn) {
  return s.pawns.find(p => p.id !== patient.id && isMedical(p) && p.job.targetId === patient.id &&
    !p.drafted && able(s, p));
}

function eligible(s: GameState, patient: Pawn, p: Pawn, manual: boolean) {
  if (p.id === patient.id || !able(s, p) || isMedical(p)) return false;
  if (p.drafted) return manual && !p.draftAttackId && (p.job.type === 'idle' || p.job.type === 'attack' || p.job.label === 'Taking cover!');
  if (p.job.type === 'move' || p.job.type === 'firefight') return false;
  return manual || s.rescueWatch?.reserveId === p.id || (p.roles.doctor && p.priorities?.doctor !== 0);
}

function compare(a: Dispatch, b: Dispatch) {
  return Number(a.medic.drafted) - Number(b.medic.drafted) ||
    a.seconds - b.seconds || a.medic.id.localeCompare(b.medic.id);
}

type Assessment = { candidate?: Dispatch; reason: string };
export function assessRescue(s: GameState, patient: Pawn, automatic = false, only?: Pawn): Assessment {
  if (!local(patient) || (!patient.downed && recovering(s, patient))) return { reason: 'Stable' };
  const candidates = (only ? [only] : s.pawns).filter(p => eligible(s, patient, p, !automatic));
  if (!candidates.length) return { reason: 'No available rescuer at camp' };
  const threats = s.pawns.filter(armed);
  const drafted = candidates.every(p => p.drafted) ? 'All drafted · ' : '';
  if (danger(s, patient, threats)) return { reason: drafted + 'No safe route · patient exposed' };
  let best: Dispatch | undefined;
  let late = false;
  for (const medic of candidates) {
    if (danger(s, medic, threats)) continue;
    const path = route(s, medic, patient, threats, false);
    if (!path) continue;
    const seconds = duration(s, medic, path);
    if (seconds >= bloodSeconds(patient)) { late = true; continue; }
    const candidate = { medic, path, seconds };
    if (!best || compare(candidate, best) < 0) best = candidate;
  }
  if (!best) return {reason: drafted + (late ? 'Too late on foot · use a medkit' : 'No safe route')};
  return {candidate: best, reason: drafted + best.medic.name + ' · ~' + secondsAtSpeed(s,best.seconds) + 's if sent'};
}

function assign(s: GameState, patient: Pawn, {medic, path}: Dispatch) {
  if (medic.drafted) {
    medic.drafted = false;
    medic.draftTargetX = medic.draftTargetY = medic.draftAttackId = undefined;
    rescueWatch(s).reserveId = medic.id;
  }
  medic.path = path;
  medic.job = {
    type: patient.downed ? 'rescue' : 'tend', targetId: patient.id,
    targetX: Math.floor(patient.x), targetY: Math.floor(patient.y),
    progress: 0, progressMax: 3.6, rescuePhase: 'assigned', label: 'Assigned to ' + patient.name,
  };
}

export function dispatch(s: GameState, patient: Pawn, automatic: boolean, only?: Pawn, releaseDrafted = false) {
  if (activeMedic(s, patient)) return false;
  const {candidate} = assessRescue(s, patient, automatic, only);
  if (!candidate || (candidate.medic.drafted && !releaseDrafted)) return false;
  assign(s, patient, candidate);
  return true;
}

export function rescueLabel(s: GameState, patient: Pawn) {
  const medic = activeMedic(s, patient);
  if (medic) return {text: medic.job.label + ' · ' + medic.name, helper: medic, button: null};
  const {candidate, reason} = assessRescue(s, patient);
  return {text: reason, helper: candidate?.medic,
    button: candidate ? (candidate.medic.drafted ? 'Release one medic' : 'Rescue') : null};
}

export function urgentPatient(p: Pawn) {
  return local(p) && (p.downed || p.bleeding >= 1.5 || p.hp <= p.maxHp * 0.32 || criticalBloodLoss(p));
}

function stop(medic: Pawn) {
  medic.path = [];
  medic.job = {type: 'idle', label: 'Idle'};
}

// A serialized route is never trusted. Rebuild after a reload, a moving target or a blocked leg.
export function checkApproach(s: GameState, medic: Pawn, patient: Pawn) {
  const job = medic.job;
  const threats = s.pawns.filter(armed);
  if (danger(s, medic, threats) || danger(s, patient, threats)) return false;
  if (contact(s, medic, patient)) {
    medic.path = [];
    if (job.rescuePhase) job.rescuePhase = 'treating';
    job.label = 'Treating ' + patient.name;
    return true;
  }
  const path = medic.path;
  if (!path.length || !contact(s, path[path.length - 1], patient) ||
      !contact(s, medic, path[0]) || path.some(p => !isTileWalkable(tile(s,p)) || danger(s,p,threats))) {
    const next = route(s, medic, patient, threats, false);
    if (!next) return false;
    medic.path = next;
  }
  if (duration(s, medic, medic.path, job.progress) >= bloodSeconds(patient)) return false;
  if (job.rescuePhase) job.rescuePhase = 'departed';
  job.label = 'On the way to ' + patient.name;
  return true;
}

export function evacuationPath(s: GameState, medic: Pawn, target: Point) {
  const threats = s.pawns.filter(armed);
  if (danger(s, target, threats) || danger(s, medic, threats)) return null;
  return route(s, medic, target, threats, true);
}

export function estimateAid(s: GameState, medic: Pawn) {
  const patient = s.pawns.find(p => p.id === medic.job.targetId);
  const path = patient && !medic.path.length && !contact(s, medic, patient)
    ? route(s, medic, patient, s.pawns.filter(armed), false) : medic.path;
  return path ? duration(s, medic, path, medic.job.progress) : Infinity;
}

export function byUrgency(a: Pawn, b: Pawn) {
  return bloodSeconds(a) - bloodSeconds(b) || Number(b.downed) - Number(a.downed) ||
    a.hp / a.maxHp - b.hp / b.maxHp || a.id.localeCompare(b.id);
}

// Do not pathfind for a whole colony on every frame while an exit is sealed.
const retry = new WeakMap<GameState, {key: string; at: number}>();
export function coordinateAid(s: GameState) {
  const watch = s.rescueWatch;
  if (!watch && !s.pawns.some(p => urgentPatient(p) || isMedical(p))) return;
  const casualties = s.pawns.filter(urgentPatient);
  if (watch?.reserveId && ((!casualties.length && !s.pawns.some(armed)) ||
      !s.pawns.some(p => p.id === watch.reserveId && able(s, p) && !p.drafted))) {
    watch.reserveId = undefined;
  }
  const critical = casualties.find(criticalBloodLoss);
  if (watch?.pausedForIncident && !critical && !s.pawns.some(armed)) watch.pausedForIncident = false;
  if (critical && !handsFreeActive(s) && watch?.pauseAtSpeed && !watch.pausedForIncident && s.speed === 3 &&
      !s.pendingRaidNegotiation && !s.pendingEvent && !s.gameOver && !s.victory) {
    watch.pausedForIncident = true;
    s.lastActiveSpeed = 3;
    s.speed = 0;
    s.pauseReason = 'manual';
    s.pauseDetail = critical.name + ' · Critical bleeding';
  }

  const assigned = new Set<string>();
  for (const medic of s.pawns) {
    if (!local(medic) || !isMedical(medic)) continue;
    const patient = s.pawns.find(p => p.id === medic.job.targetId);
    if (!patient || !local(patient) || assigned.has(patient.id) || medic.drafted || !able(s, medic) ||
        (medic.job.rescuePhase !== 'evacuating' && !patient.downed && recovering(s, patient))) {
      stop(medic);
    } else assigned.add(patient.id);
  }
  const waiting = casualties.filter(p => !assigned.has(p.id) && (p.downed || p.bleeding > 0)).sort(byUrgency);
  if (!waiting.length) { retry.delete(s); return; }
  const key = [s.gridVersion, ...waiting.map(p => p.id), 'responders', ...s.pawns.filter(p =>
    armed(p) || (able(s,p) && !p.drafted && !isMedical(p))).map(p => p.id)].join('|');
  const last = retry.get(s);
  if (last && last.key === key && last.at > s.gameTime) return;
  retry.set(s, { key, at: s.gameTime + 0.4 });
  for (const p of waiting) dispatch(s, p, true);
}
