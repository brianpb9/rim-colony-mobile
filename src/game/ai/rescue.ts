import { kitPatterns } from '../character/wardrobe';
import { paceMultiplier } from '../simulation';
import { handsFreeActive } from './living';
import { allowTreatmentSupply, takePlayerControl } from './defense';
import { isAtCamp } from '../character/journey';
import { WEAPONS } from '../constants';
import { computeCoverBonus, getPawnImpairment, hasLineOfSight, criticalBloodLoss } from '../engine';
import { findPath, getTileMoveCost, isTileWalkable } from '../pathfinding';
import {
  evaluateMortalChoiceThreshold,
  resolveMortalChoice,
  type MortalChoiceOutcome,
  type MortalChoiceRecord,
} from '../combat/tacticalMedicine17';
import type { BodyPartSlot, GameState, Pawn } from '../types';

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
  return Math.ceil(simulated / paceMultiplier(speed));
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
    (p.hp > p.maxHp * 0.32 || (handsFreeActive(s) && !p.bleeding && p.hp > p.maxHp*0.1 && !recovering(s,p) && !s.pawns.some(armed))) &&
    !criticalBloodLoss(p) && p.bleeding < 1.5;
}

function contact(s: GameState, a: Point, b: Point) {
  if (distance(a, b) > 1.6) return false;
  const x = Math.floor(a.x), y = Math.floor(a.y), u = Math.floor(b.x), v = Math.floor(b.y);
  // Two actors can be within reach on opposite edges of a narrow tile.
  // A wall between them still blocks first aid.
  if (Math.abs(x-u) > 1 || Math.abs(y-v) > 1) {
    const between = s.tiles[Math.floor((a.y+b.y)/2)]?.[Math.floor((a.x+b.x)/2)];
    if (!between || !isTileWalkable(between) || between.fire) return false;
  }
  return x === u || y === v || (isTileWalkable(s.tiles[y][u]) && isTileWalkable(s.tiles[v][x]));
}

function danger(s: GameState, pt: Point, threats: Pawn[]) {
  const here = tile(s, pt);
  return !here || !isTileWalkable(here) || (here.fire ?? 0) > 0 || threats.some(h => {
    const weapon = WEAPONS[h.weapon];
    const reach = weapon.melee ? 3 : weapon.range + (h.raiderRole === 'sniper' ? 1.5 : 0);
    return distance(h, pt) <= reach && hasLineOfSight(s, h.x, h.y, pt.x, pt.y);
  });
}

// Carrying a stabilized ally moves at 0.78x speed. During active multi-raider
// assaults, keep a crossfire advance buffer so unarmored medics never slowly
// carry a patient straight into advancing Automaton/SMG firelines.
function crossfireDanger(s: GameState, pt: Point, threats: Pawn[]) {
  if (danger(s, pt, threats)) return true;
  if (!threats.length) return false;
  const multi = threats.length >= 2;
  return threats.some(h => {
    const weapon = WEAPONS[h.weapon];
    const reach = weapon.melee ? 3 : weapon.range + (h.raiderRole === 'sniper' ? 1.5 : 0);
    const cover = weapon.melee ? 0 : computeCoverBonus(s, pt, h.x, h.y);
    const margin = multi ? (cover >= 0.5 ? 2.0 : 4.2) : (cover >= 0.5 ? 1.2 : 2.5);
    return distance(h, pt) <= reach + margin && hasLineOfSight(s, h.x, h.y, pt.x, pt.y);
  });
}

// In a delegated emergency, a fallen patient may be exposed while an
// adjacent medic is still behind the wall or outside the enemy's range.
// Every step, including the actual treatment position, must stay safe.
function patientUnsafe(s: GameState, p: Pawn, threats: Pawn[]) {
  if (!danger(s,p,threats)) return false;
  const at=tile(s,p);
  return !p.downed || !handsFreeActive(s) || s.defense?.order !== 'delegate' ||
    s.defense.excluded.includes(p.id) || !at || !isTileWalkable(at) || !!at.fire;
}

// Start with the normal colony route, then search for a detour around fire and fields of fire.
// Never use an empty A* result as evidence of arrival.
function route(
  s: GameState,
  start: Point,
  target: Point,
  threats: Pawn[],
  exact: boolean,
  hazard: (s: GameState, pt: Point, threats: Pawn[]) => boolean = danger
): Point[] | null {
  const arrived = (p: Point) => exact ? distance(p, target) < 0.001 : contact(s, p, target);
  if (arrived(start)) return [];
  const path = findPath(s, start.x, start.y, target.x, target.y, { faction: 'colony', maxIterations: s.width * s.height });
  if (!path.length && tile(s, start) === tile(s, target)) path.push({x: target.x, y: target.y});
  if (!path.length) return null;
  if (exact && !arrived(path[path.length - 1])) path.push({x: target.x, y: target.y});
  if (path.length > 1 && arrived(path[path.length - 2])) path.pop();
  if (arrived(path[path.length - 1]) && path.every(pt => !hazard(s, pt, threats))) return path;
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
      if (hazard(s, p, threats)) continue;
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

function duration(s: GameState, p: Pawn, path: Point[], progress = 0, start: Point = p) {
  let seconds = 0;
  const speed = 3.1 * getPawnImpairment(p).moveMult * (p.trait === 'Fast Walker' ? 1.22 : 1) *
    (p.hasBionic ? 1.3 : 1) * ((s.rallyUntil ?? 0) > s.gameTime ? 1.25 : 1);
  let cur = start;
  for (const next of path) {
    const cost = Math.min(2.4, Math.max(0.75, getTileMoveCost(tile(s, cur))));
    const shortcut = s.firstLight?.shortcutTiles?.some(t =>
      t.x === Math.floor(cur.x) && t.y === Math.floor(cur.y));
    seconds += distance(cur, next) * cost / (speed * (shortcut ? 1.22 : 1));
    cur = next;
  }
  return seconds + Math.max(0, 3.6 - progress) / treatmentRate(s, p);
}

export function treatmentRate(s: GameState, p: Pawn) {
  return (0.75 + p.skills.medical * 0.055) * (s.research.unlocked.medicine_craft ? 1.35 : 1) *
    (p.workGear?.kind==='satchel'?kitPatterns.satchel.rate:1);
}

const binding = 'Binding own wounds';
const pressureWork = 0.35;
const pressedRate = 0.3;

// Travel costs full blood loss. Only after the medic reaches the patient and
// starts compression does the loss slow. The full tending job is still owed.
function bloodCost(s: GameState, patient: Pawn, medic: Pawn, seconds: number, progress=0) {
  if (!patient.downed || !handsFreeActive(s) || s.defense?.excluded.includes(patient.id)) return seconds;
  const pressed = Math.max(0,3.6-Math.max(progress,pressureWork)) / treatmentRate(s,medic);
  return Math.max(0,seconds - pressed * (1-pressedRate));
}

export function pressureRate(s: GameState, patient: Pawn) {
  if (!handsFreeActive(s) || s.defense?.excluded.includes(patient.id)) return 1;
  if (!patient.downed) {
    if (patient.job.label !== binding || patient.drafted || patient.carrying ||
        patient.mentalBreakUntil > s.gameTime || danger(s,patient,s.pawns.filter(armed))) return 1;
    return 0.4;
  }
  const medic = activeMedic(s,patient);
  if (!medic || medic.job.rescuePhase !== 'treating' || (medic.job.progress??0) < pressureWork ||
      !contact(s,medic,patient)) return 1;
  // A routine dressing already reaches hemostasis in time. Reserve direct
  // compression for the interval when the patient could bleed out first.
  if (bloodSeconds(patient) > duration(s,medic,[],medic.job.progress) + 0.5) return 1;
  const threats=s.pawns.filter(armed);
  return patientUnsafe(s,patient,threats) || danger(s,medic,threats) ? 1 : pressedRate;
}

// A conscious survivor can bind a wound in safety when no helper is coming.
// This occupies their hands and does not restore HP, cure injury or spend a kit.
export function bindWound(s:GameState,p:Pawn,dt:number) {
  const bindingNow = p.job.type==='idle' && p.job.label===binding;
  if (!p.bleeding && !bindingNow) return false;
  const free = p.bleeding>0 && handsFreeActive(s) && local(p) && !p.downed && !p.drafted &&
    !p.carrying && !isMedical(p) && p.job.type!=='move' && p.job.type!=='firefight' &&
    !s.defense?.excluded.includes(p.id) && !(p.mentalBreakUntil>s.gameTime);
  if (!free || activeMedic(s,p) || danger(s,p,s.pawns.filter(armed))) {
    if (bindingNow) stop(p);
    return false;
  }
  if (!bindingNow) {
    // Give a reachable doctor the first chance to perform a full treatment.
    if (!criticalBloodLoss(p) && s.pawns.some(q => q !== p && isMedical(q) && able(s,q))) return false;
    if (assessRescue(s,p,true).candidate) return false;
    // A healthy worker first responds to a casualty who cannot help themselves.
    if (s.pawns.some(q=>q!==p && q.downed && q.bleeding>0 && !activeMedic(s,q) &&
        assessRescue(s,q,true,p).candidate)) return false;
    p.path=[];
    p.job={type:'idle',label:binding,progress:0,progressMax:5.4};
  }
  p.job.progress=(p.job.progress??0)+dt*treatmentRate(s,p);
  if (p.job.progress>=5.4) {
    p.bleeding=0;
    if (p.bodyParts) for (const part of Object.values(p.bodyParts)) part.bleeding=0;
    p.job={type:'idle',label:'Bleeding controlled'};
    p.lastAiEval=0;
  }
  return true;
}

export function reserveMedic(s: GameState) {
  const threats = s.pawns.filter(armed);
  const team = s.pawns.filter(p => able(s, p) && !danger(s, p, threats) && p.drafted && !p.draftAttackId && !isMedical(p) &&
    (p.job.type === 'idle' || p.job.type === 'attack' || p.job.label === 'Taking cover!'))
    .sort((a, b) => b.skills.medical - a.skills.medical || a.id.localeCompare(b.id));
  const waiting = s.pawns.filter(p => urgentPatient(p) && !activeMedic(s,p));
  return waiting.length ? rankCare(s, waiting, team, true)[0]?.candidate?.medic : team[0];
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
  medic.assault = medic.approachAt = medic.draftTargetX = medic.draftTargetY = medic.draftAttackId = undefined;
  medic.job = {type: 'idle', label: 'Rescue standby'};
  medic.path = [];
  rescueWatch(s).reserveId = medic.id;
  return medic;
}

export function activeMedic(s: GameState, patient: Pawn) {
  return s.pawns.filter(p => p.id !== patient.id && isMedical(p) && p.job.targetId === patient.id &&
    !p.drafted && able(s, p) && (p.job.manualAid !== false || authorized(s,p))).sort((a,b) => Number(!!b.job.manualAid) - Number(!!a.job.manualAid) ||
      (b.job.progress ?? 0) - (a.job.progress ?? 0) || a.id.localeCompare(b.id))[0];
}

function authorized(s: GameState, p: Pawn) {
  return s.rescueWatch?.reserveId === p.id || (p.roles.doctor && p.priorities?.doctor !== 0);
}

function eligible(s: GameState, patient: Pawn, p: Pawn, manual: boolean) {
  if (p.id === patient.id || !able(s, p) || isMedical(p)) return false;
  if (!manual && handsFreeActive(s) && p.bleeding > 0 && !activeMedic(s, p) &&
      patient.downed && patient.bleeding <= 0 && recovering(s, patient) && !s.pawns.some(armed)) {
    return false;
  }
  if (p.drafted) return manual && !p.draftAttackId && (p.job.type === 'idle' || p.job.type === 'attack' ||
    p.job.label === 'Taking cover!' || (patient.downed && handsFreeActive(s) &&
      s.defense?.controlled.includes(p.id) && !s.defense.excluded.includes(p.id) && p.job.type === 'move'));
  if (p.job.type === 'move' || p.job.type === 'firefight') return false;
  return manual || authorized(s,p);
}

function compare(a: Dispatch, b: Dispatch, underFire = false) {
  const baseDiff = Number(a.medic.drafted) - Number(b.medic.drafted) ||
    Number(a.medic.bleeding > 0) - Number(b.medic.bleeding > 0);
  if (baseDiff) return baseDiff;
  if (underFire && Math.abs(a.seconds - b.seconds) <= 1.2) {
    const armorDiff = Number(b.medic.hasArmor) - Number(a.medic.hasArmor);
    if (armorDiff) return armorDiff;
    const heavyDiff = Number(a.medic.weapon === 'charge_rifle') - Number(b.medic.weapon === 'charge_rifle');
    if (heavyDiff) return heavyDiff;
  }
  return a.seconds - b.seconds || (a.medic.priorities?.doctor ?? 2) - (b.medic.priorities?.doctor ?? 2) ||
    a.medic.id.localeCompare(b.medic.id);
}

type Assessment = { candidate?: Dispatch; reason: string };
export function assessRescue(s: GameState, patient: Pawn, automatic = false, only?: Pawn): Assessment {
  if (!local(patient) || (!patient.downed && recovering(s, patient))) return { reason: 'Stable' };
  // The manual button should offer the same responder the clinical queue
  // selected, unless only a player-authorized release could make it in time.
  if (!only && !automatic && urgentPatient(patient) && !activeMedic(s,patient)) {
    const cases = s.pawns.filter(p => urgentPatient(p) && !activeMedic(s,p));
    const auto = rankCare(s, cases).find(r => r.patient === patient)?.candidate;
    const pick = auto ?? rankCare(s, cases, s.pawns, true).find(r => r.patient === patient)?.candidate;
    if (pick) only = pick.medic;
  }
  const candidates = (only ? [only] : s.pawns).filter(p => eligible(s, patient, p, !automatic));
  if (!candidates.length) return { reason: 'No available rescuer at camp' };
  const threats = s.pawns.filter(armed);
  const drafted = candidates.every(p => p.drafted) ? 'All drafted · ' : '';
  if (patientUnsafe(s, patient, threats)) return { reason: drafted + 'No safe route · patient exposed' };
  let best: Dispatch | undefined;
  let late = false;
  for (const medic of candidates) {
    if (danger(s, medic, threats)) continue;
    const path = route(s, medic, patient, threats, false);
    if (!path) continue;
    const seconds = duration(s, medic, path);
    if (bloodCost(s,patient,medic,seconds) >= bloodSeconds(patient)) { late = true; continue; }
    const candidate = { medic, path, seconds };
    if (!best || compare(candidate, best, threats.length > 0) < 0) best = candidate;
  }
  if (!best) return {reason: drafted + (late
    ? 'Too late on foot' + (s.resources.medicine >= 1 ? ' · use a medkit' : ' · no medicine')
    : 'No safe route')};
  return {candidate: best, reason: drafted + best.medic.name + ' · ~' + secondsAtSpeed(s,best.seconds) + 's if sent'};
}

function assign(s: GameState, patient: Pawn, {medic, path}: Dispatch, reason: string, manual: boolean) {
  if (medic.drafted) {
    medic.drafted = false;
    medic.assault = medic.approachAt = medic.draftTargetX = medic.draftTargetY = medic.draftAttackId = undefined;
    rescueWatch(s).reserveId = medic.id;
  }
  medic.path = path;
  medic.job = {
    type: patient.downed ? 'rescue' : 'tend', targetId: patient.id,
    manualAid: manual, triageReason: reason,
    targetX: Math.floor(patient.x), targetY: Math.floor(patient.y),
    progress: 0, progressMax: 3.6, rescuePhase: 'assigned', label: 'Assigned to ' + patient.name,
  };
}

export function dispatch(s: GameState, patient: Pawn, automatic: boolean, only?: Pawn, releaseDrafted = false, reason?: string) {
  if (activeMedic(s, patient)) return false;
  const {candidate} = assessRescue(s, patient, automatic, only);
  if (!candidate || (candidate.medic.drafted && !releaseDrafted)) return false;
  const manual = !automatic && !only;
  assign(s, patient, candidate, reason ?? (manual ? 'Player order' : 'First available aid'), manual);
  return true;
}

export function rescueLabel(s: GameState, patient: Pawn) {
  const medic = activeMedic(s, patient);
  if (medic) {
    const why = patient.downed && pressureRate(s,patient)<1 ? 'Direct pressure' : medic.job.triageReason;
    return {text: [medic.job.label, medic.name, why].filter(Boolean).join(' · '), helper: medic, button: null};
  }
  const {candidate, reason} = assessRescue(s, patient);
  const text = patient.bleeding && !patient.downed && pressureRate(s,patient)<1 ? binding : reason;
  return {text, helper: candidate?.medic,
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
  if (danger(s, medic, threats) || patientUnsafe(s, patient, threats)) return false;
  job.targetX = Math.floor(patient.x);
  job.targetY = Math.floor(patient.y);
  if (contact(s, medic, patient)) {
    if (bloodCost(s,patient,medic,duration(s, medic, [], job.progress), job.progress) >= bloodSeconds(patient)) return false;
    medic.path = [];
    job.rescuePhase = 'treating';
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
  if (bloodCost(s,patient,medic,duration(s, medic, medic.path, job.progress),job.progress) >= bloodSeconds(patient)) return false;
  job.rescuePhase = 'departed';
  job.label = 'On the way to ' + patient.name;
  return true;
}

export function evacuationPath(s: GameState, medic: Pawn, target: Point) {
  const threats = s.pawns.filter(armed);
  if (!threats.length) {
    if (danger(s, target, threats) || danger(s, medic, threats)) return null;
    return route(s, medic, target, threats, true);
  }
  // Under active threats, refuse suicidal open-field carries directly across
  // advancing Automaton/SMG firelines; let the stabilized patient shelter in place
  // until raiders are suppressed, flanked, or cleared.
  if (crossfireDanger(s, target, threats) || crossfireDanger(s, medic, threats)) return null;
  return route(s, medic, target, threats, true, crossfireDanger);
}

export function estimateAid(s: GameState, medic: Pawn) {
  const patient = s.pawns.find(p => p.id === medic.job.targetId);
  return patient ? currentRoute(s, medic, patient, s.pawns.filter(armed))?.seconds ?? Infinity : Infinity;
}

export function byUrgency(a: Pawn, b: Pawn) {
  return bloodSeconds(a) - bloodSeconds(b) || Number(b.downed) - Number(a.downed) ||
    a.hp / a.maxHp - b.hp / b.maxHp || a.id.localeCompare(b.id);
}

// A candidate has already passed the permission, exposure, route and deadline
// checks. Neither the route estimate nor a supply preview claims or spends anything.
function secondArrival(s: GameState, first: Dispatch, patient: Pawn, threats: Pawn[]) {
  const start = first.path[first.path.length - 1] ?? first.medic;
  const path = route(s, start, patient, threats, false);
  if (!path) return Infinity;
  // Jobs complete on separate simulation ticks.
  return first.seconds + 1 / 30 + bloodCost(s,patient,first.medic,duration(s, first.medic, path, 0, start));
}

function currentRoute(s: GameState, medic: Pawn, patient: Pawn, threats: Pawn[]): Dispatch | undefined {
  if (danger(s, medic, threats) || patientUnsafe(s, patient, threats)) return;
  const path = route(s, medic, patient, threats, false);
  if (path) return {medic, path, seconds: duration(s, medic, path, medic.job.progress)};
}

// Score complete first actions against the same set of reachable casualties.
// Pairwise comparisons of "would B survive after A?" are not transitive.
// With several casualties this is two steps of lookahead, not a global schedule.
export function rankCare(s: GameState, patients: Pawn[], team = s.pawns, release = false, reconsider?: Pawn) {
  if (!patients.length) return [];
  const threats = s.pawns.filter(armed);
  const rows = patients.map(patient => {
    const incumbent = activeMedic(s, patient);
    const choices: Dispatch[] = [];
    if (incumbent && incumbent.job.rescuePhase !== 'evacuating') {
      const current = currentRoute(s, incumbent, patient, threats);
      if (current && bloodCost(s,patient,incumbent,current.seconds,incumbent.job.progress) < bloodSeconds(patient)) choices.push(current);
    } else if (!incumbent) {
      for (const responder of team) {
        const medic: Pawn = responder === reconsider
          ? {...responder, job:{type:'idle', label:'Available'}} : responder;
        const {candidate} = assessRescue(s, patient, !release, medic);
        if (candidate) choices.push({...candidate, medic: responder});
      }
    }
    const emergency = urgentPatient(patient);
    const deadline = emergency ? bloodSeconds(patient) : Infinity;
    const tier = emergency && patient.bleeding > 0 ? 0 : (patient.downed || emergency) ? 1 : 2;
    return {patient, choices, incumbent, deadline, tier};
  });
  const ranked = rows.map(row => {
    const {patient, choices, incumbent, deadline, tier} = row;
    const options = choices.map(candidate => {
      let losses = 0;
      for (const other of rows) {
        if (other === row || !Number.isFinite(other.deadline) || !other.choices.length ||
            other.choices.some(c => c.medic !== candidate.medic)) continue;
        if (secondArrival(s, candidate, other.patient, threats) >= other.deadline) losses++;
      }
      return {candidate, losses};
    }).sort((a,b) => a.losses - b.losses || compare(a.candidate, b.candidate, threats.length > 0));
    const candidate = options[0]?.candidate;
    const losses = options[0]?.losses ?? 0;
    const medic = candidate?.medic;
    const bond = !!medic && (medic.owedLifeTo === patient.id ||
      (s.relationships?.[medic.id]?.[patient.id]?.opinion ?? 0) >= 45);
    const supply = !!medic && s.resources.medicine >= 1 && allowTreatmentSupply(s, medic, false);
    const shelteredDowned = Boolean(
      threats.length > 0 && patient.downed &&
      threats.some(h => !WEAPONS[h.weapon].melee && computeCoverBonus(s, patient, h.x, h.y) >= 0.5)
    );
    // Medicine improves recovery, but a bandage arrests bleeding in the same time.
    const score = patient.bleeding * 80 + (bond ? 25 : 0) + (shelteredDowned ? 18 : 0);
    const stable = !patient.downed && recovering(s, patient);
    const available = candidate ? 0 : stable ? 2 : 1;
    return {patient, candidate, losses, deadline, tier, available, score, bond, supply, incumbent, reason:''};
  });
  ranked.sort((a,b) => a.available - b.available || a.tier - b.tier ||
    a.losses - b.losses || a.deadline - b.deadline || b.score - a.score ||
    (a.candidate?.seconds ?? Infinity) - (b.candidate?.seconds ?? Infinity) || byUrgency(a.patient,b.patient));
  for (const r of ranked) {
    const same = ranked.filter(other => other !== r && other.candidate && other.tier === r.tier);
    const reason = same.some(o => o.losses > r.losses) ? 'More lives within reach' :
      r.bond && same.some(o => o.deadline === r.deadline && o.losses === r.losses) ? 'Safe tie · close bond' :
      r.tier === 0 ? (same.some(o => o.deadline > r.deadline) ? 'Less time left' : 'Urgent bleeding') :
      r.tier === 1 ? (r.patient.downed ? 'Needs help up' : 'Critical condition') : 'Needs care';
    r.reason = r.incumbent?.job.triageReason ?? (reason + (r.supply ? '' : ' · bandage only'));
  }
  return ranked;
}

/**
 * Pure read-only lookup for the best safe backup medic for a patient,
 * excluding the current/primary rescuer (e.g. if primary is downed, busy, or away).
 */
export function findBackupMedic(
  s: GameState,
  patient: Pawn,
  excludeId?: string,
  allowDrafted = false
): { medic: Pawn; etaSec: number } | null {
  if (!local(patient) || (!patient.downed && recovering(s, patient))) return null;
  const primaryId = excludeId ?? activeMedic(s, patient)?.id;
  const threats = s.pawns.filter(armed);
  if (patientUnsafe(s, patient, threats)) return null;
  let best: Dispatch | undefined;
  for (const p of s.pawns) {
    if (p.id === primaryId || !eligible(s, patient, p, allowDrafted)) continue;
    if (danger(s, p, threats)) continue;
    const path = route(s, p, patient, threats, false);
    if (!path) continue;
    const seconds = duration(s, p, path);
    if (bloodCost(s, patient, p, seconds) >= bloodSeconds(patient)) continue;
    const candidate = { medic: p, path, seconds };
    if (!best || compare(candidate, best) < 0) best = candidate;
  }
  return best ? { medic: best.medic, etaSec: Number(best.seconds.toFixed(1)) } : null;
}

// Switch only if another casualty would otherwise miss a reachable deadline.
// A new bond, a tie or a small ETA change never resets work. Player orders win.
function reconsiderAid(s: GameState, medic: Pawn, patient: Pawn, waiting: Pawn[]) {
  if (medic.job.manualAid || medic.job.rescuePhase === 'evacuating' || (medic.job.progress ?? 0) >= 3.1) return;
  const ranked = rankCare(s, [patient,...waiting], [medic], false, medic);
  const next = ranked[0], current = ranked.find(r => r.patient === patient)!;
  if (next.patient === patient || !next.candidate || next.tier !== 0 ||
      (current.candidate && next.losses >= current.losses)) return;
  assign(s, next.patient, next.candidate, 'New bleeding deadline', false);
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
  if (critical && !handsFreeActive(s) && watch?.pauseAtSpeed && !watch.pausedForIncident && s.speed >= 3 &&
      !s.pendingRaidNegotiation && !s.pendingEvent && !s.gameOver && !s.victory) {
    watch.pausedForIncident = true;
    s.lastActiveSpeed = s.speed === 5 ? 5 : 3;
    s.speed = 0;
    s.pauseReason = 'manual';
    s.pauseDetail = critical.name + ' · Critical bleeding';
  }

  const assigned = new Set<string>();
  for (const medic of s.pawns) {
    if (!local(medic) || !isMedical(medic)) continue;
    const patient = s.pawns.find(p => p.id === medic.job.targetId);
    if (!patient || !local(patient) || activeMedic(s,patient) !== medic ||
        (medic.job.rescuePhase !== 'evacuating' && !patient.downed && recovering(s, patient))) {
      stop(medic);
    } else assigned.add(patient.id);
  }
  const activeThreats = handsFreeActive(s) && s.defense ? s.pawns.filter(armed).length : 0;
  const waiting = casualties.filter(p =>
    !assigned.has(p.id) &&
    (p.downed || p.bleeding > 0) &&
    !(activeThreats >= 2 && p.downed && p.bleeding <= 0 && recovering(s, p))
  );
  if (!waiting.length) { retry.delete(s); return; }
  const key = [s.gridVersion, ...waiting.map(p => p.id + '@' + Math.floor(p.x) + '/' + Math.floor(p.y)), 'responders', ...s.pawns.filter(p =>
    armed(p) || (able(s,p) && !p.drafted && authorized(s,p) && !isMedical(p) &&
      p.job.type !== 'move' && p.job.type !== 'firefight')).map(p => p.id)].join('|');
  const last = retry.get(s);
  if (last && last.key === key && last.at > s.gameTime) return;
  retry.set(s, { key, at: s.gameTime + 0.4 });
  let open = waiting;
  while (open.length) {
    const option = rankCare(s, open)[0];
    if (!option.candidate) break;
    assign(s, option.patient, option.candidate, option.reason, false);
    open = open.filter(p => p !== option.patient);
  }
  if (open.some(p => p.bleeding > 0)) {
    for (const medic of s.pawns.filter(isMedical)) {
      const patient = s.pawns.find(p => p.id === medic.job.targetId);
      if (patient && activeMedic(s,patient) === medic) {
        reconsiderAid(s, medic, patient, open);
        open = open.filter(p => !activeMedic(s,p));
        if (!open.length) break;
      }
    }
  }
}

/**
 * Pure read-only check verifying whether a real medic or bonded ally can
 * physically reach a colonist in time for a Wildermyth `narrow_rescue`
 * Mortal Choice (uses real map pathfinding, movement speed, and fire/wall checks).
 */
export function findNarrowRescueIntervenor(
  s: GameState,
  patient: Pawn,
  maxInterceptSec = 7.5
): { rescuer: Pawn; etaSec: number; relationship: 'bonded_ally' | 'medic'; path: Point[] } | null {
  if (!local(patient)) return null;
  const threats = s.pawns.filter(armed);
  let best: { rescuer: Pawn; etaSec: number; relationship: 'bonded_ally' | 'medic'; path: Point[] } | null = null;

  for (const p of s.pawns) {
    if (p.id === patient.id || !able(s, p)) continue;
    const rel = s.relationships?.[p.id]?.[patient.id] ?? s.relationships?.[patient.id]?.[p.id];
    const bonded =
      p.owedLifeTo === patient.id ||
      patient.owedLifeTo === p.id ||
      Boolean(p.familyIds?.includes(patient.id)) ||
      (rel !== undefined &&
        (rel.opinion >= 45 || rel.status === 'friend' || rel.status === 'lover' || rel.status === 'spouse'));
    const medic = Boolean(authorized(s, p) && p.skills.medical >= 5);
    if (!bonded && !medic) continue;

    // Must have an actual unobstructed walkable route (no teleporting through walls or fire)
    const directPath = route(s, p, patient, [], false);
    if (!directPath) continue;
    const travelOnlySec = Math.max(0, duration(s, p, directPath, 3.6));
    if (travelOnlySec > maxInterceptSec) continue;
    // If threats are actively firing right onto the rescuer's current tile, only a bonded ally can still lunge in
    if (!bonded && danger(s, p, threats)) continue;

    const etaSec = Number(travelOnlySec.toFixed(2));
    const candidate = {
      rescuer: p,
      etaSec,
      relationship: bonded ? ('bonded_ally' as const) : ('medic' as const),
      path: directPath,
    };
    if (
      !best ||
      candidate.etaSec < best.etaSec ||
      (candidate.etaSec === best.etaSec && candidate.relationship === 'bonded_ally' && best.relationship !== 'bonded_ally')
    ) {
      best = candidate;
    }
  }
  return best;
}

/**
 * Evaluates (and optionally resolves) a Wildermyth Mortal Choice for a beloved/veteran
 * colonist at fatal combat threshold, using physically verified `narrow_rescue` reachability.
 */
export function triggerCombatMortalChoiceWithRescue(
  s: GameState,
  patient: Pawn,
  input: {
    lethalSlot?: BodyPartSlot;
    attackerName?: string;
    autoResolve?: boolean;
    chosenOutcome?: MortalChoiceOutcome;
  } = {}
): { ok: boolean; reason?: string; record?: MortalChoiceRecord; dispatchedRescuerId?: string } {
  const intervenor = findNarrowRescueIntervenor(s, patient);
  const narrowRescuer = intervenor
    ? {
        pawnId: intervenor.rescuer.id,
        name: intervenor.rescuer.name,
        etaSec: intervenor.etaSec,
        relationship: intervenor.relationship,
      }
    : null;

  const evaluated = evaluateMortalChoiceThreshold(s, patient.id, {
    lethalSlot: input.lethalSlot,
    attackerName: input.attackerName,
    narrowRescuer,
    autoResolve: input.chosenOutcome ? false : Boolean(input.autoResolve),
  });
  if (!evaluated.ok || !evaluated.record) {
    return { ok: false, reason: evaluated.reason };
  }

  let record = evaluated.record;
  if (input.chosenOutcome && record.status === 'pending') {
    const resolved = resolveMortalChoice(s, record.id, input.chosenOutcome);
    if (!resolved.ok) return { ok: false, reason: resolved.reason, record };
    record = resolved.record ?? record;
  }

  let dispatchedRescuerId: string | undefined;
  if (record.status === 'resolved' && record.chosenOutcome === 'narrow_rescue' && intervenor && !activeMedic(s, patient)) {
    const rescuer = intervenor.rescuer;
    if (able(s, rescuer) && !isMedical(rescuer)) {
      assign(
        s,
        patient,
        { medic: rescuer, path: intervenor.path, seconds: intervenor.etaSec },
        intervenor.relationship === 'bonded_ally' ? 'Narrow bonded rescue' : 'Narrow field rescue',
        false
      );
      dispatchedRescuerId = rescuer.id;
    }
  }

  return { ok: true, record, dispatchedRescuerId };
}
