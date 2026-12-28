/**
 * RimFront Wave 44 — Autonomous Prison & Captive Detention, Physical Carry-to-Hospital
 * Rescue, Autonomous Corpse Burial, Military Defense Corps, Self-Governing Political
 * Regimes (incl. Communal -> Dictator Seizure) & Religious/Political Civil Wars.
 *
 * Design invariants:
 * - Standalone, zero circular dependencies (type-only import from `./aiThoughtStream`).
 * - 100% deterministic seeded logic (zero non-deterministic PRNG calls anywhere).
 * - Zero instant magic revives: downed colonists must be physically carried step-by-step
 *   to a hospital/med bed (or fallback regular bed), laid down, tended, and kept in
 *   mandatory multi-day bed rest until healed.
 * - Zero freebies: autonomous prison cells and graves require and deduct real wood/stone
 *   costs and real labor work.
 * - Compact JSON serialization strictly < 5 KB (4,900-byte target cap).
 * - Crystal-clear 100% English Chronicle & AiMindFeedPanel-compatible headlines.
 */

import type {
  AiActorRole,
  AiBrainSource,
  AiThoughtCategory,
  AiThoughtEntry,
  AiThoughtOption,
} from './aiThoughtStream';

// ============================================================================
// Constants & Deterministic Seeded PRNG Helpers
// ============================================================================

/** Hard serialized JSON byte budget (strictly < 5,000 and < 5,120 bytes). */
export const GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES = 4900;

export const UNBURIED_FALLEN_MOOD_PENALTY = -5;
export const UNBURIED_FALLEN_MOOD_LABEL = 'Unburied Fallen (-5 Mood)';

export const PRISON_BLUEPRINT_MIN_DAY = 5;
export const PRISON_BLUEPRINT_MIN_MATERIAL = 45;

/** Real RimFront unit structure costs (matching src/game/constants.ts — zero freebies). */
export const STRUCTURE_UNIT_COSTS = {
  wood_wall: { wood: 5, stone: 0, work: 2.0 },
  stone_wall: { wood: 0, stone: 5, work: 3.4 },
  door: { wood: 12, stone: 0, work: 2.2 },
  prison_bed: { wood: 14, stone: 0, work: 2.2 },
  stone_grave: { wood: 0, stone: 8, work: 2.6 },
  timber_grave: { wood: 6, stone: 0, work: 3.2 },
} as const;

export const MILITARY_GUARD_POP_RATIO = 4;
export const DICTATORSHIP_LOW_LEGITIMACY_THRESHOLD = 45;
export const DICTATORSHIP_AMBITION_THRESHOLD = 65;
export const DICTATORSHIP_SEIZURE_DRIFT = 100;

export const MIN_MANDATORY_BED_REST_DAYS = 1.5;
export const MAX_MANDATORY_BED_REST_DAYS = 4.5;

const MAX_CHRONICLE_LOG = 16;
const MAX_MIND_FEED_HEADLINES = 14;
const MAX_ACTIVE_DECREES = 4;
const MAX_EXILED_LEADERS = 6;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

function manhattan(ax: number, ay: number, bx: number, by: number): number {
  return Math.abs(ax - bx) + Math.abs(ay - by);
}

/** Deterministic FNV-1a 32-bit hash for string salts. */
export function hashGovernmentSalt(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** Deterministic SplitMix32/Mulberry32 uint32 mixer. */
export function mixGovernmentSeed(seed: number, salt: number | string = 0): number {
  const base = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const saltInt = typeof salt === 'string' ? hashGovernmentSalt(salt) : (Math.trunc(salt) >>> 0);
  let state = (base ^ Math.imul(saltInt ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Deterministic float in [0, 1). */
export function deterministicGovFloat(seed: number, salt: number | string = 0): number {
  return mixGovernmentSeed(seed, salt) / 0x100000000;
}

/** Deterministic integer in [min, max] inclusive. */
export function deterministicGovInt(
  seed: number,
  min: number,
  max: number,
  salt: number | string = 0
): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  return lo + (mixGovernmentSeed(seed, salt) % (hi - lo + 1));
}

function utf8ByteLength(text: string): number {
  if (typeof TextEncoder !== 'undefined') {
    return new TextEncoder().encode(text).length;
  }
  let bytes = 0;
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i);
    if (code < 0x80) bytes += 1;
    else if (code < 0x800) bytes += 2;
    else if (code >= 0xd800 && code <= 0xdbff) {
      bytes += 4;
      i++;
    } else bytes += 3;
  }
  return bytes;
}

function moveOneStepToward(
  cx: number,
  cy: number,
  tx: number,
  ty: number,
  stepBudget: number
): { x: number; y: number; moved: number } {
  let x = cx;
  let y = cy;
  let remaining = Math.max(0, stepBudget);
  let moved = 0;
  while (remaining > 0.0001 && (Math.abs(tx - x) > 0.0001 || Math.abs(ty - y) > 0.0001)) {
    const dx = tx - x;
    const dy = ty - y;
    if (Math.abs(dx) >= Math.abs(dy)) {
      const step = Math.min(remaining, Math.abs(dx));
      x = round2(x + Math.sign(dx) * step);
      remaining = round2(remaining - step);
      moved = round2(moved + step);
    } else {
      const step = Math.min(remaining, Math.abs(dy));
      y = round2(y + Math.sign(dy) * step);
      remaining = round2(remaining - step);
      moved = round2(moved + step);
    }
  }
  return { x, y, moved };
}

// ============================================================================
// Shared Chronicle & AiMindFeedPanel-Compatible Event Contracts
// ============================================================================

export type GovEventSeverity = 'info' | 'good' | 'warn' | 'danger';

export interface ChronicleDispatch {
  day: number;
  hour: number;
  severity: GovEventSeverity;
  category: AiThoughtCategory;
  headline: string;
  detail: string;
}

export interface MindFeedHeadline {
  day: number;
  hour: number;
  actorId: string;
  actorName: string;
  actorRole: AiActorRole;
  category: AiThoughtCategory;
  headline: string;
  situation: string;
  decision: string;
  actionTaken: string;
  outcome?: string;
  optionsConsidered: AiThoughtOption[];
}

export function toAiMindFeedThoughtEntries(
  headlines: readonly MindFeedHeadline[],
  startId = 1,
  brainSource: AiBrainSource = 'tactical_brain'
): AiThoughtEntry[] {
  return headlines.map((item, idx) => ({
    id: startId + idx,
    day: item.day,
    hour: item.hour,
    actorId: item.actorId,
    actorName: item.actorName,
    actorRole: item.actorRole,
    brainSource,
    situation: item.situation,
    optionsConsidered: item.optionsConsidered.map((opt) => ({ ...opt })),
    decision: item.decision,
    actionTaken: item.actionTaken,
    ...(item.outcome ? { outcome: item.outcome } : {}),
    category: item.category,
  }));
}

// ============================================================================
// Creed Compatibility Metadata (Aligned with Wave 31 ideoligionFaith)
// ============================================================================

export type ColonyCreedId =
  | 'church_of_dawn'
  | 'wilderness_pact'
  | 'iron_vanguard'
  | 'church_of_singularity'
  | 'archon_logic_creed';

export const COLONY_CREED_LABELS: Readonly<Record<ColonyCreedId, string>> = {
  church_of_dawn: 'Church of Dawn',
  wilderness_pact: 'Wilderness Pact',
  iron_vanguard: 'Iron Vanguard',
  church_of_singularity: 'Church of the Singularity AI Cult',
  archon_logic_creed: 'Archon Logic Creed',
};

const CREED_FRICTION_MATRIX: Readonly<Record<ColonyCreedId, Readonly<Record<ColonyCreedId, number>>>> = {
  church_of_dawn: {
    church_of_dawn: 0,
    wilderness_pact: 0.7,
    iron_vanguard: 1.0,
    church_of_singularity: 1.5,
    archon_logic_creed: 0.9,
  },
  wilderness_pact: {
    church_of_dawn: 0.7,
    wilderness_pact: 0,
    iron_vanguard: 0.9,
    church_of_singularity: 1.6,
    archon_logic_creed: 1.2,
  },
  iron_vanguard: {
    church_of_dawn: 1.0,
    wilderness_pact: 0.9,
    iron_vanguard: 0,
    church_of_singularity: 1.1,
    archon_logic_creed: 0.85,
  },
  church_of_singularity: {
    church_of_dawn: 1.5,
    wilderness_pact: 1.6,
    iron_vanguard: 1.1,
    church_of_singularity: 0,
    archon_logic_creed: 0.5,
  },
  archon_logic_creed: {
    church_of_dawn: 0.9,
    wilderness_pact: 1.2,
    iron_vanguard: 0.85,
    church_of_singularity: 0.5,
    archon_logic_creed: 0,
  },
};

export function getCreedFriction(a: ColonyCreedId, b: ColonyCreedId): number {
  return CREED_FRICTION_MATRIX[a]?.[b] ?? 0.8;
}

// ============================================================================
// A. Physical Carry-to-Hospital-Bed Rescue (Zero Instant Magic Revives)
// ============================================================================

export type MedicalBedKind = 'hospital_bed' | 'med_bed' | 'bed';

export interface RescueBedTarget {
  id: string;
  kind: MedicalBedKind;
  x: number;
  y: number;
  occupiedByPawnId?: string | null;
  reservedByPawnId?: string | null;
  enclosed?: boolean;
  hasVitalsMonitor?: boolean;
}

export interface RescueActorSnapshot {
  id: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  bleeding: number;
  downed: boolean;
  dead: boolean;
  isDoctor?: boolean;
  medicalSkill?: number;
  busy?: boolean;
  drafted?: boolean;
  carryingPawnId?: string | null;
  inBedForRecovery?: boolean;
  bedId?: string | null;
  bedRestDaysRemaining?: number;
  tended?: boolean;
  tendedQuality?: number;
  moveSpeedTilesPerStep?: number;
}

export type RescueTaskPhase =
  | 'approaching_patient'
  | 'carrying_to_bed'
  | 'laid_in_bed'
  | 'recovering_in_bed'
  | 'healed_discharged';

export interface PhysicalRescueTask {
  id: string;
  patientId: string;
  patientName: string;
  rescuerId: string;
  rescuerName: string;
  rescuerWasDoctor: boolean;
  bedId: string;
  bedKind: MedicalBedKind;
  bedX: number;
  bedY: number;
  phase: RescueTaskPhase;
  carryingPawnId: string | null;
  inBedForRecovery: boolean;
  mandatoryBedRestDays: number;
  bedRestDaysRemaining: number;
  tended: boolean;
  tendedQuality: number;
  stepsMoved: number;
  startedDay: number;
  laidInBedDay: number | null;
}

export interface PlanPhysicalMedicalRescueInput {
  actors: readonly RescueActorSnapshot[];
  beds: readonly RescueBedTarget[];
  existingTasks?: readonly PhysicalRescueTask[];
  day: number;
  hour?: number;
}

export interface PlanPhysicalMedicalRescueResult {
  newTasks: PhysicalRescueTask[];
  activeTasks: PhysicalRescueTask[];
  unassignedPatients: Array<{
    patientId: string;
    patientName: string;
    reason: 'no_available_bed' | 'no_available_rescuer';
  }>;
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

export interface StepPhysicalCarryRescueInput {
  task: PhysicalRescueTask;
  rescuer: RescueActorSnapshot;
  patient: RescueActorSnapshot;
  day: number;
  hour?: number;
  /** Number of movement steps (tiles) the rescuer may travel during this tick. Default 1. */
  stepTiles?: number;
  /** Fractional in-game days elapsed during this recovery step (for in-bed healing). Default 0. */
  elapsedDays?: number;
  /** Explicit tend attempt once patient is laid in bed. */
  tendAttempt?: {
    doctorMedicalSkill: number;
    medicineAvailable: number;
  };
  hasVitalsMonitor?: boolean;
}

export interface StepPhysicalCarryRescueResult {
  task: PhysicalRescueTask;
  rescuer: RescueActorSnapshot;
  patient: RescueActorSnapshot;
  movedTiles: number;
  pickedUpPatient: boolean;
  laidPatientInBed: boolean;
  tendedNow: boolean;
  medicineConsumed: number;
  dischargedNow: boolean;
  hpHealed: number;
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

function bedTierRank(kind: MedicalBedKind): number {
  if (kind === 'hospital_bed') return 0;
  if (kind === 'med_bed') return 1;
  return 2;
}

export function computeMandatoryBedRestDays(hp: number, maxHp: number, bleeding: number): number {
  const safeMax = Math.max(1, maxHp);
  const hpRatio = clamp(hp / safeMax, 0, 1);
  const missingRatio = 1 - hpRatio;
  const bleedFactor = clamp(bleeding / 50, 0, 1.5);
  const raw = MIN_MANDATORY_BED_REST_DAYS + missingRatio * 2.2 + bleedFactor * 0.9;
  return round2(clamp(raw, MIN_MANDATORY_BED_REST_DAYS, MAX_MANDATORY_BED_REST_DAYS));
}

function bedKindLabel(kind: MedicalBedKind): string {
  if (kind === 'hospital_bed') return 'Hospital Bed';
  if (kind === 'med_bed') return 'Medical Bed';
  return 'Regular Bed';
}

/**
 * Plans physical carry-to-bed medical rescues for downed/bleeding colonists.
 * Prioritizes nearest available Doctor, falling back to ANY healthy colonist
 * when no Doctor is free, and prioritizes `hospital_bed`/`med_bed` before regular `bed`.
 * NEVER instantly revives or teleports patients.
 */
export function planPhysicalMedicalRescue(
  input: PlanPhysicalMedicalRescueInput
): PlanPhysicalMedicalRescueResult {
  const day = Math.max(1, Math.floor(input.day));
  const hour = clampInt(input.hour ?? 8, 0, 23);
  const existing = (input.existingTasks ?? []).map((t) => ({ ...t }));
  const activeTasks: PhysicalRescueTask[] = [...existing];
  const newTasks: PhysicalRescueTask[] = [];
  const unassignedPatients: PlanPhysicalMedicalRescueResult['unassignedPatients'] = [];
  const chronicle: ChronicleDispatch[] = [];
  const mindFeed: MindFeedHeadline[] = [];

  const coveredPatientIds = new Set<string>(
    existing
      .filter((t) => t.phase !== 'healed_discharged')
      .map((t) => t.patientId)
  );
  const busyRescuerIds = new Set<string>(
    existing
      .filter((t) => t.phase === 'approaching_patient' || t.phase === 'carrying_to_bed')
      .map((t) => t.rescuerId)
  );
  const reservedBedIds = new Set<string>(
    existing
      .filter((t) => t.phase !== 'healed_discharged')
      .map((t) => t.bedId)
  );
  for (const bed of input.beds) {
    if (bed.occupiedByPawnId || bed.reservedByPawnId) {
      reservedBedIds.add(bed.id);
    }
  }

  const patients = input.actors
    .filter(
      (a) =>
        !a.dead &&
        (a.downed || a.bleeding > 0) &&
        !a.inBedForRecovery &&
        !coveredPatientIds.has(a.id)
    )
    .sort((a, b) => {
      if (b.bleeding !== a.bleeding) return b.bleeding - a.bleeding;
      const aRatio = a.hp / Math.max(1, a.maxHp);
      const bRatio = b.hp / Math.max(1, b.maxHp);
      if (aRatio !== bRatio) return aRatio - bRatio;
      return a.id.localeCompare(b.id);
    });

  for (const patient of patients) {
    const candidateBeds = input.beds
      .filter((bed) => !reservedBedIds.has(bed.id))
      .sort((a, b) => {
        const tierDiff = bedTierRank(a.kind) - bedTierRank(b.kind);
        if (tierDiff !== 0) return tierDiff;
        const encDiff = (b.enclosed ? 1 : 0) - (a.enclosed ? 1 : 0);
        if (encDiff !== 0) return encDiff;
        const distDiff = manhattan(a.x, a.y, patient.x, patient.y) - manhattan(b.x, b.y, patient.x, patient.y);
        if (distDiff !== 0) return distDiff;
        return a.id.localeCompare(b.id);
      });

    const chosenBed = candidateBeds[0];
    if (!chosenBed) {
      unassignedPatients.push({
        patientId: patient.id,
        patientName: patient.name,
        reason: 'no_available_bed',
      });
      continue;
    }

    const healthyCandidates = input.actors.filter(
      (a) =>
        a.id !== patient.id &&
        !a.dead &&
        !a.downed &&
        a.bleeding <= 0 &&
        !a.inBedForRecovery &&
        !a.carryingPawnId &&
        !a.drafted &&
        !busyRescuerIds.has(a.id)
    );

    const freeDoctors = healthyCandidates
      .filter((a) => (a.isDoctor === true || (a.medicalSkill ?? 0) >= 6) && !a.busy)
      .sort((a, b) => {
        const distDiff = manhattan(a.x, a.y, patient.x, patient.y) - manhattan(b.x, b.y, patient.x, patient.y);
        if (distDiff !== 0) return distDiff;
        const medDiff = (b.medicalSkill ?? 0) - (a.medicalSkill ?? 0);
        if (medDiff !== 0) return medDiff;
        return a.id.localeCompare(b.id);
      });

    const fallbackColonists = healthyCandidates.sort((a, b) => {
      const busyDiff = (a.busy ? 1 : 0) - (b.busy ? 1 : 0);
      if (busyDiff !== 0) return busyDiff;
      const distDiff = manhattan(a.x, a.y, patient.x, patient.y) - manhattan(b.x, b.y, patient.x, patient.y);
      if (distDiff !== 0) return distDiff;
      const medDiff = (b.medicalSkill ?? 0) - (a.medicalSkill ?? 0);
      if (medDiff !== 0) return medDiff;
      return a.id.localeCompare(b.id);
    });

    const rescuer = freeDoctors[0] ?? fallbackColonists[0];
    if (!rescuer) {
      unassignedPatients.push({
        patientId: patient.id,
        patientName: patient.name,
        reason: 'no_available_rescuer',
      });
      continue;
    }

    const rescuerWasDoctor = freeDoctors.length > 0 && freeDoctors[0].id === rescuer.id;
    const mandatoryBedRestDays = computeMandatoryBedRestDays(
      patient.hp,
      patient.maxHp,
      patient.bleeding
    );

    const task: PhysicalRescueTask = {
      id: `rescue-${day}-${patient.id}-${rescuer.id}`,
      patientId: patient.id,
      patientName: patient.name,
      rescuerId: rescuer.id,
      rescuerName: rescuer.name,
      rescuerWasDoctor,
      bedId: chosenBed.id,
      bedKind: chosenBed.kind,
      bedX: chosenBed.x,
      bedY: chosenBed.y,
      phase: 'approaching_patient',
      carryingPawnId: null,
      inBedForRecovery: false,
      mandatoryBedRestDays,
      bedRestDaysRemaining: mandatoryBedRestDays,
      tended: false,
      tendedQuality: 0,
      stepsMoved: 0,
      startedDay: day,
      laidInBedDay: null,
    };

    newTasks.push(task);
    activeTasks.push(task);
    busyRescuerIds.add(rescuer.id);
    reservedBedIds.add(chosenBed.id);

    const bedDesc = bedKindLabel(chosenBed.kind);
    const headline = rescuerWasDoctor
      ? `Doctor ${rescuer.name} dispatched to carry downed ${patient.name} to ${bedDesc}`
      : `No free doctor — ${rescuer.name} rushes to physically carry downed ${patient.name} to ${bedDesc}`;
    const detail = `${rescuer.name} will physically haul ${patient.name} to ${bedDesc} (${chosenBed.x},${chosenBed.y}) for ${mandatoryBedRestDays} days of mandatory bed rest.`;

    chronicle.push({
      day,
      hour,
      severity: 'warn',
      category: 'medical',
      headline,
      detail,
    });
    mindFeed.push({
      day,
      hour,
      actorId: rescuer.id,
      actorName: rescuer.name,
      actorRole: rescuerWasDoctor ? 'specialist' : 'crew_ai',
      category: 'medical',
      headline,
      situation: `${patient.name} is downed (${Math.round(patient.hp)}/${patient.maxHp} HP, bleeding ${Math.round(patient.bleeding)}) and requires physical evacuation.`,
      decision: `Assign ${rescuer.name} to physically carry ${patient.name} to ${bedDesc}.`,
      actionTaken: `Moving to (${patient.x},${patient.y}) to lift ${patient.name} and carry to (${chosenBed.x},${chosenBed.y}).`,
      outcome: `Mandatory ${mandatoryBedRestDays}-day bed rest scheduled upon arrival.`,
      optionsConsidered: [
        {
          label: `Physical carry to ${bedDesc}`,
          score: 96,
          chosen: true,
        },
        {
          label: 'Leave patient on field',
          score: 8,
          rejectedReason: 'Bleeding colonist risks fatal blood loss without bed care',
        },
      ],
    });
  }

  return {
    newTasks,
    activeTasks,
    unassignedPatients,
    chronicle,
    mindFeed,
  };
}

/**
 * Steps a physical carry-to-hospital-bed rescue task forward without any magic revive:
 * 1. Rescuer walks step-by-step to patient -> lifts patient (`carryingPawnId = patient.id`).
 * 2. Rescuer walks step-by-step carrying patient to bed -> lays down (`inBedForRecovery = true`).
 * 3. Patient stays in bed until tended AND mandatory multi-day bed rest finishes.
 */
export function stepPhysicalCarryRescue(
  input: StepPhysicalCarryRescueInput
): StepPhysicalCarryRescueResult {
  const day = Math.max(1, Math.floor(input.day));
  const hour = clampInt(input.hour ?? 10, 0, 23);
  const task: PhysicalRescueTask = { ...input.task };
  const rescuer: RescueActorSnapshot = { ...input.rescuer };
  const patient: RescueActorSnapshot = { ...input.patient };
  const chronicle: ChronicleDispatch[] = [];
  const mindFeed: MindFeedHeadline[] = [];

  let movedTiles = 0;
  let pickedUpPatient = false;
  let laidPatientInBed = false;
  let tendedNow = false;
  let medicineConsumed = 0;
  let dischargedNow = false;
  let hpHealed = 0;

  if (patient.dead) {
    rescuer.carryingPawnId = null;
    task.carryingPawnId = null;
    return {
      task,
      rescuer,
      patient,
      movedTiles,
      pickedUpPatient,
      laidPatientInBed,
      tendedNow,
      medicineConsumed,
      dischargedNow,
      hpHealed,
      chronicle,
      mindFeed,
    };
  }

  const baseStep = Math.max(0.25, input.stepTiles ?? rescuer.moveSpeedTilesPerStep ?? 1);

  if (task.phase === 'approaching_patient') {
    const move = moveOneStepToward(rescuer.x, rescuer.y, patient.x, patient.y, baseStep);
    rescuer.x = move.x;
    rescuer.y = move.y;
    movedTiles = move.moved;
    task.stepsMoved = round2(task.stepsMoved + move.moved);

    // Patient stays strictly downed on the ground while waiting — zero magic revive.
    patient.downed = true;
    patient.inBedForRecovery = false;

    if (manhattan(rescuer.x, rescuer.y, patient.x, patient.y) <= 0.01) {
      task.phase = 'carrying_to_bed';
      task.carryingPawnId = patient.id;
      rescuer.carryingPawnId = patient.id;
      pickedUpPatient = true;

      const headline = `${rescuer.name} lifts wounded ${patient.name} and begins carrying them to ${bedKindLabel(task.bedKind)}`;
      chronicle.push({
        day,
        hour,
        severity: 'info',
        category: 'medical',
        headline,
        detail: `${rescuer.name} hoisted ${patient.name} onto their shoulders at (${patient.x},${patient.y}) and is heading for (${task.bedX},${task.bedY}).`,
      });
    }
  } else if (task.phase === 'carrying_to_bed') {
    // Carrying a wounded colonist moves at a realistic encumbered pace.
    const carryStep = Math.max(0.25, round2(baseStep * 0.85));
    const move = moveOneStepToward(rescuer.x, rescuer.y, task.bedX, task.bedY, carryStep);
    rescuer.x = move.x;
    rescuer.y = move.y;
    patient.x = rescuer.x;
    patient.y = rescuer.y;
    movedTiles = move.moved;
    task.stepsMoved = round2(task.stepsMoved + move.moved);
    task.carryingPawnId = patient.id;
    rescuer.carryingPawnId = patient.id;

    // Patient remains strictly downed while being carried — zero instant revive.
    patient.downed = true;
    patient.inBedForRecovery = false;

    if (manhattan(rescuer.x, rescuer.y, task.bedX, task.bedY) <= 0.01) {
      patient.x = task.bedX;
      patient.y = task.bedY;
      rescuer.carryingPawnId = null;
      task.carryingPawnId = null;
      task.inBedForRecovery = true;
      patient.inBedForRecovery = true;
      patient.bedId = task.bedId;
      patient.bedRestDaysRemaining = task.bedRestDaysRemaining;
      patient.downed = true; // Still downed/bedridden until tended & multi-day rest completes!
      task.phase = 'laid_in_bed';
      task.laidInBedDay = day;
      laidPatientInBed = true;

      const headline = `${rescuer.name} laid ${patient.name} into ${bedKindLabel(task.bedKind)} for ${task.mandatoryBedRestDays}-day bed rest`;
      chronicle.push({
        day,
        hour,
        severity: 'good',
        category: 'medical',
        headline,
        detail: `${patient.name} is now stabilized in ${bedKindLabel(task.bedKind)} (${task.bedX},${task.bedY}) and requires tending plus ${task.mandatoryBedRestDays} days of mandatory bed rest.`,
      });
      mindFeed.push({
        day,
        hour,
        actorId: rescuer.id,
        actorName: rescuer.name,
        actorRole: task.rescuerWasDoctor ? 'specialist' : 'crew_ai',
        category: 'medical',
        headline,
        situation: `${patient.name} physically delivered to ${bedKindLabel(task.bedKind)}.`,
        decision: 'Enforce mandatory multi-day bed rest until wounds are tended and healed.',
        actionTaken: `Laid ${patient.name} down (inBedForRecovery=true, ${task.bedRestDaysRemaining} days remaining).`,
        optionsConsidered: [
          { label: 'Lay in bed & enforce multi-day recovery', score: 98, chosen: true },
          { label: 'Return patient immediately to duty', score: 5, rejectedReason: 'Untended severe wounds forbid duty' },
        ],
      });
    }
  } else if (task.phase === 'laid_in_bed' || task.phase === 'recovering_in_bed') {
    task.phase = 'recovering_in_bed';
    task.inBedForRecovery = true;
    patient.inBedForRecovery = true;
    patient.bedId = task.bedId;

    if (input.tendAttempt && !task.tended) {
      const medSkill = clamp(input.tendAttempt.doctorMedicalSkill, 0, 20);
      const usedMedicine = input.tendAttempt.medicineAvailable >= 1;
      medicineConsumed = usedMedicine ? 1 : 0;
      const quality = round2(clamp(0.35 + medSkill * 0.025 + (usedMedicine ? 0.25 : 0), 0.35, 1.0));
      task.tended = true;
      task.tendedQuality = quality;
      patient.tended = true;
      patient.tendedQuality = quality;
      patient.bleeding = 0;
      tendedNow = true;

      const headline = `${patient.name}'s wounds tended in ${bedKindLabel(task.bedKind)} (${Math.round(quality * 100)}% care quality)`;
      chronicle.push({
        day,
        hour,
        severity: 'good',
        category: 'medical',
        headline,
        detail: `${usedMedicine ? 'Used 1 Medicine kit' : 'Field bandages applied (no medicine in stock)'}; ${patient.name} remains on mandatory bed rest (${task.bedRestDaysRemaining} days left).`,
      });
    }

    const elapsedDays = Math.max(0, input.elapsedDays ?? 0);
    if (elapsedDays > 0) {
      const bedMult =
        task.bedKind === 'hospital_bed'
          ? 1.3
          : task.bedKind === 'med_bed'
            ? 1.15
            : 0.95;
      const monitorMult = input.hasVitalsMonitor ? 1.1 : 1.0;
      const tendMult = task.tended ? 0.85 + task.tendedQuality * 0.3 : 0.3;
      const effectiveRestDays = round2(elapsedDays * bedMult * monitorMult * tendMult);
      task.bedRestDaysRemaining = round2(Math.max(0, task.bedRestDaysRemaining - effectiveRestDays));
      patient.bedRestDaysRemaining = task.bedRestDaysRemaining;

      const missingHp = Math.max(0, patient.maxHp - patient.hp);
      if (task.tended && missingHp > 0) {
        const healPerDay = patient.maxHp * 0.38 * bedMult * monitorMult * (0.75 + task.tendedQuality * 0.35);
        hpHealed = round2(Math.min(missingHp, healPerDay * elapsedDays));
        patient.hp = round2(Math.min(patient.maxHp, patient.hp + hpHealed));
      }

      // Patient can ONLY be discharged when tended, bleeding stopped, mandatory bed rest done, and HP >= 85%.
      if (
        task.tended &&
        patient.bleeding <= 0 &&
        task.bedRestDaysRemaining <= 0 &&
        patient.hp >= patient.maxHp * 0.85
      ) {
        task.phase = 'healed_discharged';
        task.inBedForRecovery = false;
        patient.inBedForRecovery = false;
        patient.downed = false;
        patient.bedId = null;
        patient.bedRestDaysRemaining = 0;
        dischargedNow = true;

        const headline = `${patient.name} recovered after mandatory bed rest and is discharged from ${bedKindLabel(task.bedKind)}`;
        chronicle.push({
          day,
          hour,
          severity: 'good',
          category: 'medical',
          headline,
          detail: `After completing ${task.mandatoryBedRestDays} days of bed rest and tending, ${patient.name} returned to duty at ${Math.round(patient.hp)}/${patient.maxHp} HP.`,
        });
      } else {
        patient.downed = true;
      }
    }
  }

  return {
    task,
    rescuer,
    patient,
    movedTiles,
    pickedUpPatient,
    laidPatientInBed,
    tendedNow,
    medicineConsumed,
    dischargedNow,
    hpHealed,
    chronicle,
    mindFeed,
  };
}

// ============================================================================
// E. Self-Governing Political Regimes & Dictatorship Drift (Core Types Early)
// ============================================================================

export type GovernmentRegimeId =
  | 'frontier_republic'
  | 'noble_monarchy'
  | 'communal_collective'
  | 'authoritarian_dictatorship'
  | 'theocratic_synod'
  | 'ai_technocracy';

export const GOVERNMENT_REGIME_IDS: readonly GovernmentRegimeId[] = [
  'frontier_republic',
  'noble_monarchy',
  'communal_collective',
  'authoritarian_dictatorship',
  'theocratic_synod',
  'ai_technocracy',
] as const;

export type TaxOrRationPolicy =
  | 'balanced_tithe'
  | 'generous_commons'
  | 'war_rationing'
  | 'heavy_extraction'
  | 'sacred_tithe'
  | 'algorithmic_quota';

export interface GovernmentRegimeDefinition {
  id: GovernmentRegimeId;
  name: string;
  rulerTitle: string;
  defaultPolicy: TaxOrRationPolicy;
  workSpeedMult: number;
  researchMult: number;
  militaryReadinessBonus: number;
  baseMoodDelta: number;
  captiveBias: 'merciful' | 'strict' | 'reeducate' | 'ransom';
  summary: string;
}

export const GOVERNMENT_REGIMES: Readonly<Record<GovernmentRegimeId, GovernmentRegimeDefinition>> = {
  frontier_republic: {
    id: 'frontier_republic',
    name: 'Frontier Republic',
    rulerTitle: 'Elected Consul',
    defaultPolicy: 'balanced_tithe',
    workSpeedMult: 1.04,
    researchMult: 1.06,
    militaryReadinessBonus: 4,
    baseMoodDelta: 4,
    captiveBias: 'merciful',
    summary: 'Constitutional council governance balancing civil rights, civic elections, and pragmatic mercy.',
  },
  noble_monarchy: {
    id: 'noble_monarchy',
    name: 'Noble Monarchy',
    rulerTitle: 'High Sovereign',
    defaultPolicy: 'balanced_tithe',
    workSpeedMult: 1.03,
    researchMult: 0.98,
    militaryReadinessBonus: 10,
    baseMoodDelta: 1,
    captiveBias: 'ransom',
    summary: 'Hereditary crown backed by landed houses, ceremonial titles, and knightly guard corps.',
  },
  communal_collective: {
    id: 'communal_collective',
    name: 'Communal Collective',
    rulerTitle: 'First Steward',
    defaultPolicy: 'generous_commons',
    workSpeedMult: 1.08,
    researchMult: 1.0,
    militaryReadinessBonus: 2,
    baseMoodDelta: 6,
    captiveBias: 'merciful',
    summary: 'Shared hearth-and-granary assembly; high solidarity, yet vulnerable to emergency strongman seizure.',
  },
  authoritarian_dictatorship: {
    id: 'authoritarian_dictatorship',
    name: 'Authoritarian Dictatorship',
    rulerTitle: 'Supreme Marshal',
    defaultPolicy: 'heavy_extraction',
    workSpeedMult: 1.12,
    researchMult: 0.92,
    militaryReadinessBonus: 16,
    baseMoodDelta: -7,
    captiveBias: 'strict',
    summary: 'Absolute strongman rule enforcing harsh decrees, loyalty purges, and relentless prison detention.',
  },
  theocratic_synod: {
    id: 'theocratic_synod',
    name: 'Theocratic Synod',
    rulerTitle: 'High Prelate',
    defaultPolicy: 'sacred_tithe',
    workSpeedMult: 1.02,
    researchMult: 0.94,
    militaryReadinessBonus: 8,
    baseMoodDelta: 3,
    captiveBias: 'reeducate',
    summary: 'Clerical assembly uniting church law and colony rule; fervent unity for faithful, sharp friction with rival sects.',
  },
  ai_technocracy: {
    id: 'ai_technocracy',
    name: 'AI Technocracy',
    rulerTitle: 'Prime Archon',
    defaultPolicy: 'algorithmic_quota',
    workSpeedMult: 1.06,
    researchMult: 1.24,
    militaryReadinessBonus: 9,
    baseMoodDelta: 0,
    captiveBias: 'reeducate',
    summary: 'Data-driven governance aligned with cybernetics and machine logic; accelerates tech while alienating traditionalists.',
  },
};

// ============================================================================
// B. Autonomous Prison Building & Hands-Free Captive/Recruit Policy
// ============================================================================

export interface PrisonBlueprintTile {
  x: number;
  y: number;
  structure: 'wood_wall' | 'stone_wall' | 'door' | 'prison_bed';
  cost: { wood: number; stone: number };
  workRequired: number;
  built: boolean;
}

export interface PrisonCellBlueprint {
  id: string;
  originX: number;
  originY: number;
  width: 4;
  height: 4;
  wallMaterial: 'wood' | 'stone';
  tiles: PrisonBlueprintTile[];
  doorTile: { x: number; y: number };
  prisonBedTile: { x: number; y: number };
  totalCost: { wood: number; stone: number };
  totalWork: number;
  fullyFunded: boolean;
  shortfall: { wood: number; stone: number };
  requiresPlayerInput: false;
  createdDay: number;
}

export interface AvailablePrisonCell {
  id: string;
  x: number;
  y: number;
  occupiedById?: string | null;
}

export interface DownedRaiderCandidate {
  id: string;
  name: string;
  x: number;
  y: number;
  hp: number;
  maxHp: number;
  bleeding: number;
  downed: boolean;
  dead: boolean;
  factionId: string;
  creedId?: ColonyCreedId;
  factionGoodwill?: number;
  compatibilityScore?: number;
  trait?: string;
  combatSkill?: number;
  hostileViolentHistory?: boolean;
}

export interface WardenCandidate {
  id: string;
  name: string;
  x: number;
  y: number;
  role?: string;
  isMilitaryGuard?: boolean;
  healthy: boolean;
  busy?: boolean;
}

export type CaptiveDispositionAction = 'detain' | 'recruit_offer' | 'hold_pending_cell';

export interface CaptiveDispositionOrder {
  raiderId: string;
  raiderName: string;
  action: CaptiveDispositionAction;
  wardenId: string | null;
  wardenName: string | null;
  targetCellId: string | null;
  targetBedPos: { x: number; y: number } | null;
  compatibilityScore: number;
  regime: GovernmentRegimeId;
  creedId: ColonyCreedId;
  requiresPlayerPrompt: false;
  reason: string;
  headline: string;
}

export interface PlanAutonomousPrisonAndCaptivesInput {
  autopilotEnabled: boolean;
  day: number;
  hour?: number;
  combatActive: boolean;
  hasEnclosedPrisonCell: boolean;
  availablePrisonCells?: readonly AvailablePrisonCell[];
  existingPrisonBlueprint?: PrisonCellBlueprint | null;
  resources: { wood: number; stone: number };
  suggestedOrigin?: { x: number; y: number };
  regime: GovernmentRegimeId;
  colonyCreedId: ColonyCreedId;
  downedRaiders?: readonly DownedRaiderCandidate[];
  wardens?: readonly WardenCandidate[];
}

export interface PlanAutonomousPrisonAndCaptivesResult {
  emittedBlueprint: PrisonCellBlueprint | null;
  blueprintSkippedReason?:
    | 'manual_mode'
    | 'already_has_prison_cell'
    | 'blueprint_already_queued'
    | 'before_day_5'
    | 'insufficient_materials';
  captiveOrders: CaptiveDispositionOrder[];
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

function buildPrisonCellBlueprint(
  originX: number,
  originY: number,
  wallMaterial: 'wood' | 'stone',
  resources: { wood: number; stone: number },
  day: number
): PrisonCellBlueprint {
  const wallStructure = wallMaterial === 'stone' ? 'stone_wall' : 'wood_wall';
  const wallUnit = STRUCTURE_UNIT_COSTS[wallStructure];
  const doorUnit = STRUCTURE_UNIT_COSTS.door;
  const bedUnit = STRUCTURE_UNIT_COSTS.prison_bed;

  const doorTile = { x: originX + 1, y: originY + 3 };
  const prisonBedTile = { x: originX + 1, y: originY + 1 };
  const tiles: PrisonBlueprintTile[] = [];

  for (let dy = 0; dy < 4; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      const isBorder = dx === 0 || dy === 0 || dx === 3 || dy === 3;
      if (!isBorder) continue;
      const x = originX + dx;
      const y = originY + dy;
      if (x === doorTile.x && y === doorTile.y) {
        tiles.push({
          x,
          y,
          structure: 'door',
          cost: { wood: doorUnit.wood, stone: doorUnit.stone },
          workRequired: doorUnit.work,
          built: false,
        });
      } else {
        tiles.push({
          x,
          y,
          structure: wallStructure,
          cost: { wood: wallUnit.wood, stone: wallUnit.stone },
          workRequired: wallUnit.work,
          built: false,
        });
      }
    }
  }

  tiles.push({
    x: prisonBedTile.x,
    y: prisonBedTile.y,
    structure: 'prison_bed',
    cost: { wood: bedUnit.wood, stone: bedUnit.stone },
    workRequired: bedUnit.work,
    built: false,
  });

  const totalCost = tiles.reduce(
    (acc, tile) => ({
      wood: acc.wood + tile.cost.wood,
      stone: acc.stone + tile.cost.stone,
    }),
    { wood: 0, stone: 0 }
  );
  const totalWork = round2(tiles.reduce((acc, tile) => acc + tile.workRequired, 0));
  const shortfall = {
    wood: Math.max(0, totalCost.wood - Math.floor(resources.wood)),
    stone: Math.max(0, totalCost.stone - Math.floor(resources.stone)),
  };

  return {
    id: `prison-cell-d${day}-${originX}-${originY}`,
    originX,
    originY,
    width: 4,
    height: 4,
    wallMaterial,
    tiles,
    doorTile,
    prisonBedTile,
    totalCost,
    totalWork,
    fullyFunded: shortfall.wood === 0 && shortfall.stone === 0,
    shortfall,
    requiresPlayerInput: false,
    createdDay: day,
  };
}

/**
 * Real-cost construction stepper for an autonomous Prison Cell Blueprint.
 * Deducts exact wood/stone for each tile built — NEVER builds any tile for free.
 */
export function constructPrisonCellBlueprintStep(
  blueprint: PrisonCellBlueprint,
  resources: { wood: number; stone: number },
  workBudget: number
): {
  blueprint: PrisonCellBlueprint;
  resources: { wood: number; stone: number };
  tilesCompleted: number;
  woodSpent: number;
  stoneSpent: number;
  cellCompleted: boolean;
} {
  const nextRes = { wood: Math.max(0, resources.wood), stone: Math.max(0, resources.stone) };
  const nextTiles = blueprint.tiles.map((t) => ({ ...t, cost: { ...t.cost } }));
  let remainingWork = Math.max(0, workBudget);
  let tilesCompleted = 0;
  let woodSpent = 0;
  let stoneSpent = 0;

  for (const tile of nextTiles) {
    if (tile.built) continue;
    if (remainingWork < tile.workRequired) break;
    if (nextRes.wood < tile.cost.wood || nextRes.stone < tile.cost.stone) {
      continue;
    }
    nextRes.wood -= tile.cost.wood;
    nextRes.stone -= tile.cost.stone;
    woodSpent += tile.cost.wood;
    stoneSpent += tile.cost.stone;
    remainingWork = round2(remainingWork - tile.workRequired);
    tile.built = true;
    tilesCompleted++;
  }

  const remainingCost = nextTiles
    .filter((t) => !t.built)
    .reduce(
      (acc, t) => ({ wood: acc.wood + t.cost.wood, stone: acc.stone + t.cost.stone }),
      { wood: 0, stone: 0 }
    );
  const cellCompleted = nextTiles.every((t) => t.built);

  return {
    blueprint: {
      ...blueprint,
      tiles: nextTiles,
      fullyFunded: nextRes.wood >= remainingCost.wood && nextRes.stone >= remainingCost.stone,
      shortfall: {
        wood: Math.max(0, remainingCost.wood - Math.floor(nextRes.wood)),
        stone: Math.max(0, remainingCost.stone - Math.floor(nextRes.stone)),
      },
    },
    resources: nextRes,
    tilesCompleted,
    woodSpent,
    stoneSpent,
    cellCompleted,
  };
}

function computeRaiderCompatibility(
  raider: DownedRaiderCandidate,
  colonyCreedId: ColonyCreedId
): number {
  if (typeof raider.compatibilityScore === 'number' && Number.isFinite(raider.compatibilityScore)) {
    return clampInt(raider.compatibilityScore, 0, 100);
  }
  let score = 46;
  if (raider.creedId) {
    if (raider.creedId === colonyCreedId) score += 28;
    else {
      const friction = getCreedFriction(raider.creedId, colonyCreedId);
      if (friction <= 0.75) score += 12;
      else if (friction >= 1.3) score -= 22;
      else score -= 6;
    }
  }
  if (typeof raider.factionGoodwill === 'number') {
    score += clampInt(raider.factionGoodwill * 0.35, -25, 25);
  }
  const trait = (raider.trait ?? '').toLowerCase();
  if (
    trait.includes('kind') ||
    trait.includes('steadfast') ||
    trait.includes('industrious') ||
    trait.includes('merciful') ||
    trait.includes('scholar')
  ) {
    score += 14;
  } else if (
    trait.includes('bloodlust') ||
    trait.includes('cruel') ||
    trait.includes('pyromaniac') ||
    trait.includes('fanatic')
  ) {
    score -= 26;
  }
  if (raider.hostileViolentHistory) score -= 40;
  return clampInt(score, 0, 100);
}

/**
 * Autonomous Prison Blueprint planner & Hands-Free Captive Detention/Recruit dispatcher.
 * - In Autopilot/Hands-Free mode on Day >= 5 with wood >= 45 or stone >= 45 and no enclosed
 *   prison cell, emits a real-cost 4x4 Enclosed Prison Cell Blueprint (11 walls + door + prison_bed).
 * - After combat ends, autonomously decides per regime & creed whether a Warden carries downed
 *   raiders to a Prison Cell (`detain`) or extends a sanctuary join offer (`recruit_offer`).
 */
export function planAutonomousPrisonAndCaptives(
  input: PlanAutonomousPrisonAndCaptivesInput
): PlanAutonomousPrisonAndCaptivesResult {
  const day = Math.max(1, Math.floor(input.day));
  const hour = clampInt(input.hour ?? 12, 0, 23);
  const chronicle: ChronicleDispatch[] = [];
  const mindFeed: MindFeedHeadline[] = [];
  const captiveOrders: CaptiveDispositionOrder[] = [];

  if (!input.autopilotEnabled) {
    return {
      emittedBlueprint: null,
      blueprintSkippedReason: 'manual_mode',
      captiveOrders,
      chronicle,
      mindFeed,
    };
  }

  let emittedBlueprint: PrisonCellBlueprint | null = null;
  let blueprintSkippedReason: PlanAutonomousPrisonAndCaptivesResult['blueprintSkippedReason'];

  if (input.hasEnclosedPrisonCell) {
    blueprintSkippedReason = 'already_has_prison_cell';
  } else if (input.existingPrisonBlueprint) {
    blueprintSkippedReason = 'blueprint_already_queued';
  } else if (day < PRISON_BLUEPRINT_MIN_DAY) {
    blueprintSkippedReason = 'before_day_5';
  } else if (
    input.resources.wood < PRISON_BLUEPRINT_MIN_MATERIAL &&
    input.resources.stone < PRISON_BLUEPRINT_MIN_MATERIAL
  ) {
    blueprintSkippedReason = 'insufficient_materials';
  } else {
    const useStone =
      input.resources.stone >= PRISON_BLUEPRINT_MIN_MATERIAL &&
      (input.resources.stone >= input.resources.wood ||
        input.resources.wood < PRISON_BLUEPRINT_MIN_MATERIAL);
    const originX = input.suggestedOrigin?.x ?? 18;
    const originY = input.suggestedOrigin?.y ?? 14;
    emittedBlueprint = buildPrisonCellBlueprint(
      originX,
      originY,
      useStone ? 'stone' : 'wood',
      input.resources,
      day
    );

    const wallLabel = useStone ? 'Stone' : 'Timber';
    const costLabel = useStone
      ? `${emittedBlueprint.totalCost.stone} Stone + ${emittedBlueprint.totalCost.wood} Wood`
      : `${emittedBlueprint.totalCost.wood} Wood`;
    const headline = `Autopilot queued real-cost 4x4 ${wallLabel} Prison Cell Blueprint (${costLabel})`;
    chronicle.push({
      day,
      hour,
      severity: 'info',
      category: 'building',
      headline,
      detail: `Hands-free steward designated an enclosed 4x4 prison block (11 ${wallLabel.toLowerCase()} walls, 1 door, 1 Prison Cot) at (${originX},${originY}) with zero player interruption.`,
    });
    mindFeed.push({
      day,
      hour,
      actorId: 'colony_steward',
      actorName: 'Colony Steward',
      actorRole: 'steward',
      category: 'building',
      headline,
      situation: `Day ${day}: colony lacks an enclosed prison cell and holds ${Math.floor(input.resources.wood)} Wood / ${Math.floor(input.resources.stone)} Stone.`,
      decision: `Emit concrete real-cost 4x4 ${wallLabel} Prison Cell Blueprint.`,
      actionTaken: `Designated 13-tile enclosed cell at (${originX},${originY}) costing ${costLabel}.`,
      outcome: emittedBlueprint.fullyFunded
        ? 'Materials in stock — builders can begin immediately.'
        : `Haulers will gather remaining shortfall (${emittedBlueprint.shortfall.wood}W/${emittedBlueprint.shortfall.stone}S).`,
      optionsConsidered: [
        { label: `Build real-cost 4x4 ${wallLabel} Prison Cell`, score: 92, chosen: true },
        { label: 'Wait for manual player blueprint', score: 15, rejectedReason: 'Autopilot hands-free doctrine active' },
      ],
    });
  }

  // Post-combat hands-free downed raider decisions (never interrupt active combat)
  if (!input.combatActive && input.downedRaiders && input.downedRaiders.length > 0) {
    const freeCells = (input.availablePrisonCells ?? [])
      .filter((c) => !c.occupiedById)
      .map((c) => ({ ...c }));
    const usedWardenIds = new Set<string>();
    const availableWardens = (input.wardens ?? []).filter((w) => w.healthy && !w.busy);

    const downed = input.downedRaiders
      .filter((r) => r.downed && !r.dead)
      .sort((a, b) => a.id.localeCompare(b.id));

    for (const raider of downed) {
      const compatibility = computeRaiderCompatibility(raider, input.colonyCreedId);
      const creedAdjust =
        input.colonyCreedId === 'church_of_dawn'
          ? -8
          : input.colonyCreedId === 'iron_vanguard'
            ? 12
            : 0;

      let shouldRecruit = false;
      let policyReason = '';

      if (raider.hostileViolentHistory) {
        shouldRecruit = false;
        policyReason = 'Violent hostility record mandates prison detention.';
      } else if (input.regime === 'authoritarian_dictatorship') {
        shouldRecruit = false;
        policyReason = 'Authoritarian Dictatorship decree mandates detention of all hostile captives.';
      } else if (input.regime === 'theocratic_synod') {
        const threshold = 72 + creedAdjust;
        shouldRecruit = raider.creedId === input.colonyCreedId && compatibility >= threshold;
        policyReason = shouldRecruit
          ? `Fellow believer (${COLONY_CREED_LABELS[input.colonyCreedId]}) with ${compatibility} compatibility offered sanctuary.`
          : 'Theocratic Synod detains unaligned raiders in prison for penance and conversion.';
      } else if (input.regime === 'ai_technocracy') {
        const threshold = 68 + creedAdjust;
        shouldRecruit = compatibility >= threshold;
        policyReason = shouldRecruit
          ? `High cognitive/ideological compatibility (${compatibility}) approved for technocratic recruitment.`
          : 'AI Technocracy detains incompatible raider for algorithmic re-education.';
      } else if (input.regime === 'noble_monarchy') {
        const threshold = 66 + creedAdjust;
        shouldRecruit = compatibility >= threshold;
        policyReason = shouldRecruit
          ? `Compatible survivor (${compatibility}) invited to swear fealty under the Crown.`
          : 'Noble Monarchy detains captive raider for ransom or guarded labor.';
      } else {
        // frontier_republic or communal_collective
        const threshold = 60 + creedAdjust;
        shouldRecruit = compatibility >= threshold;
        policyReason = shouldRecruit
          ? `${GOVERNMENT_REGIMES[input.regime].name} and ${COLONY_CREED_LABELS[input.colonyCreedId]} extend a merciful recruitment offer (${compatibility} compatibility).`
          : `Low compatibility (${compatibility}) — ${GOVERNMENT_REGIMES[input.regime].name} orders lawful detention.`;
      }

      const chosenWarden =
        availableWardens
          .filter((w) => !usedWardenIds.has(w.id))
          .sort((a, b) => {
            const guardDiff =
              ((b.isMilitaryGuard || b.role === 'warden') ? 1 : 0) -
              ((a.isMilitaryGuard || a.role === 'warden') ? 1 : 0);
            if (guardDiff !== 0) return guardDiff;
            const distDiff = manhattan(a.x, a.y, raider.x, raider.y) - manhattan(b.x, b.y, raider.x, raider.y);
            if (distDiff !== 0) return distDiff;
            return a.id.localeCompare(b.id);
          })[0] ?? null;

      if (shouldRecruit) {
        if (chosenWarden) usedWardenIds.add(chosenWarden.id);
        const headline = `${chosenWarden ? chosenWarden.name : 'Colony Council'} extends hands-free recruit offer to downed survivor ${raider.name}`;
        captiveOrders.push({
          raiderId: raider.id,
          raiderName: raider.name,
          action: 'recruit_offer',
          wardenId: chosenWarden?.id ?? null,
          wardenName: chosenWarden?.name ?? null,
          targetCellId: null,
          targetBedPos: null,
          compatibilityScore: compatibility,
          regime: input.regime,
          creedId: input.colonyCreedId,
          requiresPlayerPrompt: false,
          reason: policyReason,
          headline,
        });
        chronicle.push({
          day,
          hour,
          severity: 'good',
          category: 'diplomacy',
          headline,
          detail: policyReason,
        });
        mindFeed.push({
          day,
          hour,
          actorId: chosenWarden?.id ?? 'colony_council',
          actorName: chosenWarden?.name ?? 'Colony Council',
          actorRole: 'leader_ai',
          category: 'diplomacy',
          headline,
          situation: `Post-combat downed raider ${raider.name} evaluated (compatibility ${compatibility}/100).`,
          decision: `Invite ${raider.name} to join under ${GOVERNMENT_REGIMES[input.regime].name} policy.`,
          actionTaken: 'Dispatched autonomous recruit offer without player popup.',
          optionsConsidered: [
            { label: 'Extend hands-free recruit offer', score: compatibility + 25, chosen: true },
            { label: 'Detain in prison cell', score: 100 - compatibility, rejectedReason: 'Ideology favors merciful integration' },
          ],
        });
      } else {
        const cell = freeCells.shift() ?? null;
        if (cell) {
          if (chosenWarden) usedWardenIds.add(chosenWarden.id);
          const headline = `${chosenWarden ? chosenWarden.name : 'Guard Corps'} assigned to carry downed raider ${raider.name} to Prison Cell ${cell.id}`;
          captiveOrders.push({
            raiderId: raider.id,
            raiderName: raider.name,
            action: 'detain',
            wardenId: chosenWarden?.id ?? null,
            wardenName: chosenWarden?.name ?? null,
            targetCellId: cell.id,
            targetBedPos: { x: cell.x, y: cell.y },
            compatibilityScore: compatibility,
            regime: input.regime,
            creedId: input.colonyCreedId,
            requiresPlayerPrompt: false,
            reason: policyReason,
            headline,
          });
          chronicle.push({
            day,
            hour,
            severity: 'info',
            category: 'defense',
            headline,
            detail: policyReason,
          });
          mindFeed.push({
            day,
            hour,
            actorId: chosenWarden?.id ?? 'guard_corps',
            actorName: chosenWarden?.name ?? 'Guard Corps',
            actorRole: 'specialist',
            category: 'defense',
            headline,
            situation: `Post-combat downed raider ${raider.name} evaluated (compatibility ${compatibility}/100).`,
            decision: `Detain ${raider.name} in Prison Cell ${cell.id}.`,
            actionTaken: `Warden carrying ${raider.name} to (${cell.x},${cell.y}).`,
            optionsConsidered: [
              { label: `Detain in Prison Cell ${cell.id}`, score: 90, chosen: true },
              { label: 'Offer immediate recruitment', score: compatibility, rejectedReason: policyReason },
            ],
          });
        } else {
          const headline = `${raider.name} marked for detention — awaiting completion of enclosed Prison Cell`;
          captiveOrders.push({
            raiderId: raider.id,
            raiderName: raider.name,
            action: 'hold_pending_cell',
            wardenId: chosenWarden?.id ?? null,
            wardenName: chosenWarden?.name ?? null,
            targetCellId: null,
            targetBedPos: emittedBlueprint ? { ...emittedBlueprint.prisonBedTile } : null,
            compatibilityScore: compatibility,
            regime: input.regime,
            creedId: input.colonyCreedId,
            requiresPlayerPrompt: false,
            reason: `${policyReason} No vacant enclosed prison bed is ready yet.`,
            headline,
          });
        }
      }
    }
  }

  return {
    emittedBlueprint,
    ...(blueprintSkippedReason ? { blueprintSkippedReason } : {}),
    captiveOrders,
    chronicle,
    mindFeed,
  };
}

// ============================================================================
// C. Autonomous Grave Digging & Corpse Burial
// ============================================================================

export interface UnburiedBodyRecord {
  id: string;
  name: string;
  x: number;
  y: number;
  diedDay: number;
  isColonist: boolean;
  buried: boolean;
  causeOfDeath?: string;
  roleOrTitle?: string;
  graveX?: number;
  graveY?: number;
  buriedDay?: number;
  epitaph?: string;
}

export interface UnburiedMoodEffect {
  active: boolean;
  unburiedCount: number;
  moodDelta: number;
  label: string;
}

export function evaluateUnburiedFallenMood(
  bodies: readonly UnburiedBodyRecord[]
): UnburiedMoodEffect {
  const unburiedCount = bodies.filter((b) => !b.buried).length;
  if (unburiedCount > 0) {
    return {
      active: true,
      unburiedCount,
      moodDelta: UNBURIED_FALLEN_MOOD_PENALTY,
      label: UNBURIED_FALLEN_MOOD_LABEL,
    };
  }
  return {
    active: false,
    unburiedCount: 0,
    moodDelta: 0,
    label: '',
  };
}

export type BurialPhase =
  | 'digging_grave'
  | 'fetching_body'
  | 'carrying_to_grave'
  | 'interring'
  | 'buried';

export interface BurialColonistCandidate {
  id: string;
  name: string;
  x: number;
  y: number;
  role: string;
  healthy: boolean;
  busy?: boolean;
  drafted?: boolean;
  carryingPawnId?: string | null;
}

export interface CemeteryZoneBounds {
  xMin: number;
  xMax: number;
  yMin: number;
  yMax: number;
}

export interface CorpseBurialTask {
  id: string;
  bodyId: string;
  bodyName: string;
  isColonist: boolean;
  bearerId: string;
  bearerName: string;
  bearerRole: string;
  graveX: number;
  graveY: number;
  graveMaterial: 'stone' | 'wood';
  graveCost: { stone: number; wood: number };
  graveCostPaid: boolean;
  graveWorkRequired: number;
  graveWorkDone: number;
  graveBuilt: boolean;
  carryingBodyId: string | null;
  phase: BurialPhase;
  stepsMoved: number;
  startedDay: number;
  completedDay: number | null;
  epitaph: string | null;
}

export interface PlanAutonomousBurialInput {
  bodies: readonly UnburiedBodyRecord[];
  colonists: readonly BurialColonistCandidate[];
  cemeteryZone: CemeteryZoneBounds;
  occupiedGraveCoords?: ReadonlyArray<{ x: number; y: number }>;
  existingTasks?: readonly CorpseBurialTask[];
  resources: { stone: number; wood: number };
  day: number;
  hour?: number;
}

export interface PlanAutonomousBurialResult {
  moodEffect: UnburiedMoodEffect;
  newTasks: CorpseBurialTask[];
  activeTasks: CorpseBurialTask[];
  blockedBodies: Array<{
    bodyId: string;
    bodyName: string;
    reason: 'no_healthy_bearer' | 'no_cemetery_space' | 'insufficient_materials';
  }>;
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

export interface StepCorpseBurialInput {
  task: CorpseBurialTask;
  bearer: BurialColonistCandidate;
  body: UnburiedBodyRecord;
  allBodies: readonly UnburiedBodyRecord[];
  resources: { stone: number; wood: number };
  day: number;
  hour?: number;
  stepTiles?: number;
  workPerStep?: number;
  colonyCreedId?: ColonyCreedId;
  seed?: number;
}

export interface StepCorpseBurialResult {
  task: CorpseBurialTask;
  bearer: BurialColonistCandidate;
  body: UnburiedBodyRecord;
  resources: { stone: number; wood: number };
  stoneSpent: number;
  woodSpent: number;
  movedTiles: number;
  graveCompletedNow: boolean;
  buriedNow: boolean;
  moodEffectAfter: UnburiedMoodEffect;
  epitaph: string | null;
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

function burialRolePriority(role: string): number {
  const norm = role.toLowerCase();
  if (norm === 'hauler') return 0;
  if (norm === 'cleaner' || norm === 'janitor') return 1;
  if (norm === 'preacher' || norm === 'moral_guide' || norm === 'chaplain') return 2;
  return 5;
}

function generateMovingEpitaph(
  body: UnburiedBodyRecord,
  day: number,
  creedId: ColonyCreedId,
  seed: number
): string {
  const roleDesc = body.roleOrTitle ? `, ${body.roleOrTitle}` : '';
  const causeDesc = body.causeOfDeath ? ` — ${body.causeOfDeath}` : '';
  if (!body.isColonist) {
    return `Here rests ${body.name}, fallen outsider on Day ${body.diedDay}${causeDesc}. Interred with quiet frontier mercy on Day ${day}.`;
  }
  const templates: readonly string[] = [
    `Here lies ${body.name}${roleDesc}, who walked the frontier with courage until Day ${body.diedDay}${causeDesc}. May the hearth-light never fade on their memory.`,
    `In remembrance of ${body.name}${roleDesc} (fallen Day ${body.diedDay}${causeDesc}). Their hands shaped these walls; their quiet watch endures beneath the stones.`,
    `Rest well, ${body.name}${roleDesc}, taken on Day ${body.diedDay}${causeDesc}. Under the ${COLONY_CREED_LABELS[creedId]}, we honor a life given for the settlement.`,
    `To ${body.name}${roleDesc}, whose lantern burned steady until Day ${body.diedDay}${causeDesc}. The colony stands because they did not yield.`,
  ];
  const idx = deterministicGovInt(seed, 0, templates.length - 1, `epitaph:${body.id}:${day}`);
  return templates[idx];
}

/**
 * Evaluates unburied corpse morale hit ("Unburied Fallen (-5 Mood)") and plans
 * autonomous real-cost grave digging & physical corpse burial tasks.
 */
export function planAutonomousBurial(
  input: PlanAutonomousBurialInput
): PlanAutonomousBurialResult {
  const day = Math.max(1, Math.floor(input.day));
  const hour = clampInt(input.hour ?? 10, 0, 23);
  const moodEffect = evaluateUnburiedFallenMood(input.bodies);
  const existing = (input.existingTasks ?? []).map((t) => ({ ...t, graveCost: { ...t.graveCost } }));
  const activeTasks: CorpseBurialTask[] = [...existing];
  const newTasks: CorpseBurialTask[] = [];
  const blockedBodies: PlanAutonomousBurialResult['blockedBodies'] = [];
  const chronicle: ChronicleDispatch[] = [];
  const mindFeed: MindFeedHeadline[] = [];

  const assignedBodyIds = new Set<string>(
    existing.filter((t) => t.phase !== 'buried').map((t) => t.bodyId)
  );
  const busyBearerIds = new Set<string>(
    existing.filter((t) => t.phase !== 'buried').map((t) => t.bearerId)
  );
  const usedCoords = new Set<string>();
  for (const coord of input.occupiedGraveCoords ?? []) {
    usedCoords.add(`${coord.x},${coord.y}`);
  }
  for (const t of existing) {
    usedCoords.add(`${t.graveX},${t.graveY}`);
  }

  // Track projected real materials so we never promise more graves than stock allows.
  let projectedStone = Math.max(0, Math.floor(input.resources.stone));
  let projectedWood = Math.max(0, Math.floor(input.resources.wood));

  const unburied = input.bodies
    .filter((b) => !b.buried && !assignedBodyIds.has(b.id))
    .sort((a, b) => {
      if (a.isColonist !== b.isColonist) return a.isColonist ? -1 : 1;
      if (a.diedDay !== b.diedDay) return a.diedDay - b.diedDay;
      return a.id.localeCompare(b.id);
    });

  const findOpenGraveSpot = (): { x: number; y: number } | null => {
    const xMin = Math.min(input.cemeteryZone.xMin, input.cemeteryZone.xMax);
    const xMax = Math.max(input.cemeteryZone.xMin, input.cemeteryZone.xMax);
    const yMin = Math.min(input.cemeteryZone.yMin, input.cemeteryZone.yMax);
    const yMax = Math.max(input.cemeteryZone.yMin, input.cemeteryZone.yMax);
    for (let y = yMin; y <= yMax; y++) {
      for (let x = xMin; x <= xMax; x++) {
        const key = `${x},${y}`;
        if (!usedCoords.has(key)) {
          usedCoords.add(key);
          return { x, y };
        }
      }
    }
    return null;
  };

  for (const body of unburied) {
    const bearer =
      input.colonists
        .filter(
          (c) =>
            c.healthy &&
            !c.busy &&
            !c.drafted &&
            !c.carryingPawnId &&
            !busyBearerIds.has(c.id)
        )
        .sort((a, b) => {
          const prioDiff = burialRolePriority(a.role) - burialRolePriority(b.role);
          if (prioDiff !== 0) return prioDiff;
          const distDiff = manhattan(a.x, a.y, body.x, body.y) - manhattan(b.x, b.y, body.x, body.y);
          if (distDiff !== 0) return distDiff;
          return a.id.localeCompare(b.id);
        })[0] ?? null;

    if (!bearer) {
      blockedBodies.push({
        bodyId: body.id,
        bodyName: body.name,
        reason: 'no_healthy_bearer',
      });
      continue;
    }

    let graveMaterial: 'stone' | 'wood';
    let graveCost: { stone: number; wood: number };
    let graveWorkRequired: number;

    if (projectedStone >= STRUCTURE_UNIT_COSTS.stone_grave.stone) {
      graveMaterial = 'stone';
      graveCost = { stone: STRUCTURE_UNIT_COSTS.stone_grave.stone, wood: 0 };
      graveWorkRequired = STRUCTURE_UNIT_COSTS.stone_grave.work;
      projectedStone -= graveCost.stone;
    } else if (projectedWood >= STRUCTURE_UNIT_COSTS.timber_grave.wood) {
      graveMaterial = 'wood';
      graveCost = { stone: 0, wood: STRUCTURE_UNIT_COSTS.timber_grave.wood };
      graveWorkRequired = STRUCTURE_UNIT_COSTS.timber_grave.work;
      projectedWood -= graveCost.wood;
    } else {
      blockedBodies.push({
        bodyId: body.id,
        bodyName: body.name,
        reason: 'insufficient_materials',
      });
      continue;
    }

    const spot = findOpenGraveSpot();
    if (!spot) {
      blockedBodies.push({
        bodyId: body.id,
        bodyName: body.name,
        reason: 'no_cemetery_space',
      });
      continue;
    }

    const task: CorpseBurialTask = {
      id: `burial-${day}-${body.id}-${bearer.id}`,
      bodyId: body.id,
      bodyName: body.name,
      isColonist: body.isColonist,
      bearerId: bearer.id,
      bearerName: bearer.name,
      bearerRole: bearer.role,
      graveX: spot.x,
      graveY: spot.y,
      graveMaterial,
      graveCost,
      graveCostPaid: false,
      graveWorkRequired,
      graveWorkDone: 0,
      graveBuilt: false,
      carryingBodyId: null,
      phase: 'digging_grave',
      stepsMoved: 0,
      startedDay: day,
      completedDay: null,
      epitaph: null,
    };

    newTasks.push(task);
    activeTasks.push(task);
    busyBearerIds.add(bearer.id);

    const matDesc =
      graveMaterial === 'stone'
        ? `${graveCost.stone} Stone`
        : `${graveCost.wood} Wood`;
    const headline = `${bearer.name} (${bearer.role}) designated a ${graveMaterial} grave for ${body.name} (${matDesc})`;
    chronicle.push({
      day,
      hour,
      severity: 'info',
      category: 'faith',
      headline,
      detail: `Clearing "${UNBURIED_FALLEN_MOOD_LABEL}": ${bearer.name} is digging a real-cost grave at (${spot.x},${spot.y}) before carrying ${body.name} to rest.`,
    });
    mindFeed.push({
      day,
      hour,
      actorId: bearer.id,
      actorName: bearer.name,
      actorRole: 'crew_ai',
      category: 'faith',
      headline,
      situation: `${moodEffect.unburiedCount} unburied fallen inflicting "${UNBURIED_FALLEN_MOOD_LABEL}".`,
      decision: `Assign ${bearer.name} (${bearer.role}) to dig grave at (${spot.x},${spot.y}) and bury ${body.name}.`,
      actionTaken: `Reserved real-cost ${graveMaterial} grave (${matDesc}) in cemetery zone.`,
      optionsConsidered: [
        { label: `Dig real ${graveMaterial} grave & inter ${body.name}`, score: 94, chosen: true },
        { label: 'Leave fallen unburied', score: 5, rejectedReason: 'Causes sustained -5 Mood penalty across the colony' },
      ],
    });
  }

  return {
    moodEffect,
    newTasks,
    activeTasks,
    blockedBodies,
    chronicle,
    mindFeed,
  };
}

/**
 * Steps a real-cost grave digging & physical corpse burial task forward:
 * digging_grave (deducts real stone/wood) -> fetching_body -> carrying_to_grave -> interring -> buried.
 */
export function stepCorpseBurial(input: StepCorpseBurialInput): StepCorpseBurialResult {
  const day = Math.max(1, Math.floor(input.day));
  const hour = clampInt(input.hour ?? 14, 0, 23);
  const task: CorpseBurialTask = { ...input.task, graveCost: { ...input.task.graveCost } };
  const bearer: BurialColonistCandidate = { ...input.bearer };
  const body: UnburiedBodyRecord = { ...input.body };
  const resources = {
    stone: Math.max(0, input.resources.stone),
    wood: Math.max(0, input.resources.wood),
  };
  const chronicle: ChronicleDispatch[] = [];
  const mindFeed: MindFeedHeadline[] = [];

  let stoneSpent = 0;
  let woodSpent = 0;
  let movedTiles = 0;
  let graveCompletedNow = false;
  let buriedNow = false;
  let epitaph: string | null = task.epitaph;

  const stepTiles = Math.max(0.5, input.stepTiles ?? 1);
  const workStep = Math.max(0.5, input.workPerStep ?? 1.5);

  if (task.phase === 'digging_grave') {
    if (manhattan(bearer.x, bearer.y, task.graveX, task.graveY) > 0.01) {
      const move = moveOneStepToward(bearer.x, bearer.y, task.graveX, task.graveY, stepTiles);
      bearer.x = move.x;
      bearer.y = move.y;
      movedTiles = move.moved;
      task.stepsMoved = round2(task.stepsMoved + move.moved);
    } else {
      // Pay real stone/wood material cost once upon breaking ground (zero freebies!)
      if (!task.graveCostPaid) {
        if (resources.stone < task.graveCost.stone || resources.wood < task.graveCost.wood) {
          const allAfterBlocked = input.allBodies.map((b) => (b.id === body.id ? body : b));
          return {
            task,
            bearer,
            body,
            resources,
            stoneSpent: 0,
            woodSpent: 0,
            movedTiles,
            graveCompletedNow: false,
            buriedNow: false,
            moodEffectAfter: evaluateUnburiedFallenMood(allAfterBlocked),
            epitaph,
            chronicle,
            mindFeed,
          };
        }
        resources.stone -= task.graveCost.stone;
        resources.wood -= task.graveCost.wood;
        stoneSpent = task.graveCost.stone;
        woodSpent = task.graveCost.wood;
        task.graveCostPaid = true;
      }

      task.graveWorkDone = round2(Math.min(task.graveWorkRequired, task.graveWorkDone + workStep));
      if (task.graveWorkDone >= task.graveWorkRequired) {
        task.graveBuilt = true;
        task.phase = 'fetching_body';
        graveCompletedNow = true;
      }
    }
  } else if (task.phase === 'fetching_body') {
    const move = moveOneStepToward(bearer.x, bearer.y, body.x, body.y, stepTiles);
    bearer.x = move.x;
    bearer.y = move.y;
    movedTiles = move.moved;
    task.stepsMoved = round2(task.stepsMoved + move.moved);

    if (manhattan(bearer.x, bearer.y, body.x, body.y) <= 0.01) {
      task.carryingBodyId = body.id;
      bearer.carryingPawnId = body.id;
      task.phase = 'carrying_to_grave';
    }
  } else if (task.phase === 'carrying_to_grave') {
    const carryStep = Math.max(0.5, round2(stepTiles * 0.85));
    const move = moveOneStepToward(bearer.x, bearer.y, task.graveX, task.graveY, carryStep);
    bearer.x = move.x;
    bearer.y = move.y;
    body.x = bearer.x;
    body.y = bearer.y;
    movedTiles = move.moved;
    task.stepsMoved = round2(task.stepsMoved + move.moved);
    task.carryingBodyId = body.id;
    bearer.carryingPawnId = body.id;

    if (manhattan(bearer.x, bearer.y, task.graveX, task.graveY) <= 0.01) {
      task.phase = 'interring';
    }
  } else if (task.phase === 'interring') {
    bearer.carryingPawnId = null;
    task.carryingBodyId = null;
    body.x = task.graveX;
    body.y = task.graveY;
    body.buried = true;
    body.graveX = task.graveX;
    body.graveY = task.graveY;
    body.buriedDay = day;

    epitaph = generateMovingEpitaph(
      body,
      day,
      input.colonyCreedId ?? 'church_of_dawn',
      input.seed ?? day * 7919
    );
    body.epitaph = epitaph;
    task.epitaph = epitaph;
    task.completedDay = day;
    task.phase = 'buried';
    buriedNow = true;
  }

  const allAfter = input.allBodies.map((b) => (b.id === body.id ? body : b));
  const moodEffectAfter = evaluateUnburiedFallenMood(allAfter);

  if (buriedNow && epitaph) {
    const clearedNote = moodEffectAfter.active
      ? `${moodEffectAfter.unburiedCount} unburied fallen still remain.`
      : `Colony morale restored — "${UNBURIED_FALLEN_MOOD_LABEL}" cleared.`;
    const headline = `${body.name} laid to rest by ${bearer.name} at Cemetery (${task.graveX},${task.graveY})`;
    chronicle.push({
      day,
      hour,
      severity: 'good',
      category: 'faith',
      headline,
      detail: `${epitaph} ${clearedNote}`,
    });
    mindFeed.push({
      day,
      hour,
      actorId: bearer.id,
      actorName: bearer.name,
      actorRole: 'crew_ai',
      category: 'faith',
      headline,
      situation: `${body.name} physically carried to dug ${task.graveMaterial} grave.`,
      decision: 'Complete burial rite and carve epitaph.',
      actionTaken: `Interred ${body.name} (buried=true).`,
      outcome: clearedNote,
      optionsConsidered: [
        { label: 'Complete solemn burial & carve epitaph', score: 97, chosen: true },
      ],
    });
  }

  return {
    task,
    bearer,
    body,
    resources,
    stoneSpent,
    woodSpent,
    movedTiles,
    graveCompletedNow,
    buriedNow,
    moodEffectAfter,
    epitaph,
    chronicle,
    mindFeed,
  };
}

// ============================================================================
// D. Dedicated Military Defense Corps
// ============================================================================

export type DefensePostKind =
  | 'perimeter_gate'
  | 'turret_post'
  | 'prison_escort'
  | 'citadel_response';

export interface DefensePost {
  id: string;
  kind: DefensePostKind;
  label: string;
  x: number;
  y: number;
}

export interface DefenseCorpsCandidate {
  id: string;
  name: string;
  healthy: boolean;
  dead?: boolean;
  downed?: boolean;
  isYouth?: boolean;
  shooting: number;
  melee: number;
  leadership?: number;
  loyalty?: number;
  ambition?: number;
  weaponTier?: number;
  hasArmor?: boolean;
  creedId?: ColonyCreedId;
  isRuler?: boolean;
}

export type DefenseAlertMode =
  | 'peacetime_patrol'
  | 'raid_first_response'
  | 'civil_war_response'
  | 'captive_escort';

export interface GuardAssignment {
  pawnId: string;
  pawnName: string;
  rank: 'captain_of_the_guard' | 'military_defender';
  combatScore: number;
  postId: string | null;
  postKind: DefensePostKind;
  postLabel: string;
  dutyOrder: string;
  alertMode: DefenseAlertMode;
  responsePriority: 1 | 2;
}

export interface MilitaryDefenseCorpsState {
  captainPawnId: string | null;
  captainName: string | null;
  targetGuardCount: number;
  totalPopulation: number;
  guards: GuardAssignment[];
  alertMode: DefenseAlertMode;
  readinessScore: number;
  lastUpdatedDay: number;
}

export interface AssignMilitaryDefenseCorpsInput {
  colonists: readonly DefenseCorpsCandidate[];
  posts?: readonly DefensePost[];
  day: number;
  hour?: number;
  regime?: GovernmentRegimeId;
  raidActive?: boolean;
  civilWarActive?: boolean;
  pendingCaptivesCount?: number;
  previousCaptainId?: string | null;
}

export interface AssignMilitaryDefenseCorpsResult {
  corps: MilitaryDefenseCorpsState;
  captainChanged: boolean;
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

function computeGuardCombatScore(
  c: DefenseCorpsCandidate,
  regime: GovernmentRegimeId
): number {
  let score =
    clamp(c.shooting, 0, 20) * 2.4 +
    clamp(c.melee, 0, 20) * 2.1 +
    clamp(c.leadership ?? 4, 0, 20) * 1.4 +
    clamp(c.weaponTier ?? 1, 0, 5) * 4.5 +
    (c.hasArmor ? 9 : 0) +
    clamp(c.loyalty ?? 60, 0, 100) * 0.12;

  // Keep civilian rulers in civil office unless regime is martial/strongman
  if (c.isRuler && regime !== 'authoritarian_dictatorship' && regime !== 'noble_monarchy') {
    score -= 10;
  }
  return round2(Math.max(0, score));
}

/**
 * Elects a Captain of the Guard and assigns dedicated Military Defenders scaled to
 * population (1 guard per 4 colonists) across perimeter gates, turrets, captive escorts,
 * and first-response combat duties for raids or civil-war uprisings.
 */
export function assignMilitaryDefenseCorps(
  input: AssignMilitaryDefenseCorpsInput
): AssignMilitaryDefenseCorpsResult {
  const day = Math.max(1, Math.floor(input.day));
  const hour = clampInt(input.hour ?? 7, 0, 23);
  const regime = input.regime ?? 'frontier_republic';
  const chronicle: ChronicleDispatch[] = [];
  const mindFeed: MindFeedHeadline[] = [];

  const livingColonists = input.colonists.filter((c) => !c.dead);
  const totalPopulation = livingColonists.length;
  const eligible = livingColonists.filter((c) => c.healthy && !c.downed && !c.isYouth);

  // Scale strictly 1 guard per 4 colonists (minimum 1 if any healthy adult exists).
  const targetGuardCount =
    totalPopulation === 0 ? 0 : Math.min(eligible.length, Math.max(1, Math.floor(totalPopulation / MILITARY_GUARD_POP_RATIO)));

  const alertMode: DefenseAlertMode = input.raidActive
    ? 'raid_first_response'
    : input.civilWarActive
      ? 'civil_war_response'
      : (input.pendingCaptivesCount ?? 0) > 0
        ? 'captive_escort'
        : 'peacetime_patrol';

  const ranked = eligible
    .map((c) => ({ candidate: c, score: computeGuardCombatScore(c, regime) }))
    .sort((a, b) => {
      if (b.score !== a.score) return b.score - a.score;
      return a.candidate.id.localeCompare(b.candidate.id);
    });

  const selected = ranked.slice(0, targetGuardCount);
  const posts = input.posts && input.posts.length > 0 ? [...input.posts] : [];
  const gatePosts = posts.filter((p) => p.kind === 'perimeter_gate');
  const turretPosts = posts.filter((p) => p.kind === 'turret_post');
  const escortPosts = posts.filter((p) => p.kind === 'prison_escort');
  const citadelPosts = posts.filter((p) => p.kind === 'citadel_response');

  const guards: GuardAssignment[] = selected.map((entry, idx) => {
    const isCaptain = idx === 0;
    const rank: GuardAssignment['rank'] = isCaptain ? 'captain_of_the_guard' : 'military_defender';
    let post: DefensePost | null = null;
    let postKind: DefensePostKind = 'perimeter_gate';
    let postLabel = 'Main Perimeter Gate';
    let dutyOrder = 'Patrol perimeter gates and watch frontier approaches.';

    if (alertMode === 'raid_first_response') {
      if (isCaptain) {
        post = gatePosts[0] ?? turretPosts[0] ?? null;
        postKind = post?.kind ?? 'perimeter_gate';
        postLabel = post?.label ?? 'Front Gate Killbox';
        dutyOrder = 'Command first-response defense line against incoming raiders.';
      } else if (turretPosts.length > 0) {
        post = turretPosts[(idx - 1) % turretPosts.length];
        postKind = 'turret_post';
        postLabel = post.label;
        dutyOrder = `Man ${post.label} and suppress enemy breachers.`;
      } else {
        post = gatePosts[idx % Math.max(1, gatePosts.length)] ?? null;
        postKind = 'perimeter_gate';
        postLabel = post?.label ?? 'Perimeter Rampart';
        dutyOrder = 'Hold perimeter firing cover as first responder.';
      }
    } else if (alertMode === 'civil_war_response') {
      post = citadelPosts[idx % Math.max(1, citadelPosts.length)] ?? gatePosts[0] ?? null;
      postKind = 'citadel_response';
      postLabel = post?.label ?? 'Capitol Barricade Line';
      dutyOrder = isCaptain
        ? 'Lead Military Defense Corps against armed civil-war barricades.'
        : 'Secure capitol approaches and hold order during civil-war uprising.';
    } else if (alertMode === 'captive_escort' && idx === selected.length - 1) {
      post = escortPosts[0] ?? null;
      postKind = 'prison_escort';
      postLabel = post?.label ?? 'Prison Block Wing';
      dutyOrder = 'Escort captured raiders to enclosed prison cells and monitor lockup.';
    } else {
      // Peacetime patrol: rotate across perimeter gates & turret batteries
      const patrolPool = [...gatePosts, ...turretPosts];
      if (patrolPool.length > 0) {
        post = patrolPool[(idx + day) % patrolPool.length];
        postKind = post.kind;
        postLabel = post.label;
        dutyOrder =
          post.kind === 'turret_post'
            ? `Inspect and man ${post.label} readiness watch.`
            : `Patrol ${post.label} perimeter watch.`;
      } else {
        postKind = idx % 2 === 0 ? 'perimeter_gate' : 'turret_post';
        postLabel = idx % 2 === 0 ? 'Perimeter Gate Watch' : 'Turret Battery Watch';
        dutyOrder =
          postKind === 'turret_post'
            ? 'Man perimeter turret battery and maintain ammo readiness.'
            : 'Patrol colony perimeter gates.';
      }
    }

    return {
      pawnId: entry.candidate.id,
      pawnName: entry.candidate.name,
      rank,
      combatScore: entry.score,
      postId: post?.id ?? null,
      postKind,
      postLabel,
      dutyOrder,
      alertMode,
      responsePriority: 1,
    };
  });

  const captain = guards[0] ?? null;
  const captainChanged = Boolean(captain && captain.pawnId !== (input.previousCaptainId ?? null));
  const avgScore =
    guards.length > 0
      ? guards.reduce((sum, g) => sum + g.combatScore, 0) / guards.length
      : 0;
  const regimeBonus = GOVERNMENT_REGIMES[regime].militaryReadinessBonus;
  const readinessScore =
    guards.length === 0
      ? 0
      : clampInt(avgScore * 1.05 + guards.length * 4 + regimeBonus, 10, 100);

  const corps: MilitaryDefenseCorpsState = {
    captainPawnId: captain?.pawnId ?? null,
    captainName: captain?.pawnName ?? null,
    targetGuardCount,
    totalPopulation,
    guards,
    alertMode,
    readinessScore,
    lastUpdatedDay: day,
  };

  if (captain && (captainChanged || alertMode === 'raid_first_response' || alertMode === 'civil_war_response')) {
    const headline =
      alertMode === 'raid_first_response'
        ? `Captain ${captain.pawnName} mobilizes ${guards.length} Military Defenders to repel raid!`
        : alertMode === 'civil_war_response'
          ? `Captain ${captain.pawnName} deploys Defense Corps (${guards.length} guards) against civil-war insurgents!`
          : `${captain.pawnName} elected Captain of the Guard (${guards.length}/${targetGuardCount} Military Defenders)`;
    chronicle.push({
      day,
      hour,
      severity: alertMode === 'peacetime_patrol' ? 'good' : 'warn',
      category: 'defense',
      headline,
      detail: `Defense Corps scaled to 1 guard per 4 colonists (pop ${totalPopulation}, readiness ${readinessScore}/100).`,
    });
    mindFeed.push({
      day,
      hour,
      actorId: captain.pawnId,
      actorName: captain.pawnName,
      actorRole: 'specialist',
      category: 'defense',
      headline,
      situation: `Colony pop ${totalPopulation}; alert mode: ${alertMode}.`,
      decision: `Assign ${guards.length} dedicated defenders under Captain ${captain.pawnName}.`,
      actionTaken: guards.map((g) => `${g.pawnName} -> ${g.postLabel}`).join('; '),
      outcome: `Military readiness at ${readinessScore}/100.`,
      optionsConsidered: [
        { label: `Deploy ${guards.length}-guard Military Defense Corps`, score: readinessScore, chosen: true },
        { label: 'Rely on ad-hoc civilian militia only', score: 25, rejectedReason: 'Dedicated guard corps responds faster to raids and revolts' },
      ],
    });
  }

  return {
    corps,
    captainChanged,
    chronicle,
    mindFeed,
  };
}

// ============================================================================
// E & F. Political Regimes, Dictatorship Seizure & Religious/Political Civil Wars
// ============================================================================

export type ConflictStageNumber = 0 | 1 | 2 | 3;

export type ConflictStageId =
  | 'calm'
  | 'heated_debates'
  | 'sectarian_clash'
  | 'civil_war';

export const CONFLICT_STAGE_BY_LEVEL: Readonly<Record<ConflictStageNumber, ConflictStageId>> = {
  0: 'calm',
  1: 'heated_debates',
  2: 'sectarian_clash',
  3: 'civil_war',
};

export type InternalFactionKind = 'religious_sect' | 'political_opposition';

export interface InternalFaction {
  id: string;
  name: string;
  kind: InternalFactionKind;
  creedId?: ColonyCreedId;
  desiredRegime?: GovernmentRegimeId;
  leaderPawnId: string;
  leaderName: string;
  leaderTrait?: string;
  leaderAge?: number;
  memberPawnIds: string[];
  grievance: number; // 0..100
  radicalization: number; // 0..100
  demand: string;
  demandKind: 'shrine' | 'charter' | 'resignation' | 'creed_primacy';
  armedBarricadesBuilt: boolean;
}

export type CivilWarResolution =
  | 'charter_of_tolerance'
  | 'exile_rebel_leader'
  | 'regime_overthrow'
  | 'armed_suppression';

export interface ExiledLeaderProfile {
  pawnId: string;
  name: string;
  trait: string;
  age: number;
  exiledDay: number;
  formerColonyName: string;
  factionName: string;
  creedId?: ColonyCreedId;
  ideologySummary: string;
  grievanceScore: number;
  worldPowerArchetype: 'feudal_kingdom' | 'outlaw_syndicate' | 'spacer_enclave' | 'sacred_citadel';
  suggestedRivalFactionName: string;
  suggestedTitle: string;
  bannerMotto: string;
  initialPlayerStanding: number;
  canReturnOnGrandWorldMap: true;
}

export interface CivilWarCasualtyReport {
  injuredPawnIds: string[];
  fallenPawnIds: string[];
  barricadesDestroyed: number;
  defenseCorpsCasualties: number;
  rebelCasualties: number;
  unburiedBodiesCreated: UnburiedBodyRecord[];
}

export interface CivilWarState {
  id: string;
  cause: 'religious_schism' | 'anti_dictatorship_revolt' | 'combined_crisis';
  stageNumber: ConflictStageNumber;
  stage: ConflictStageId;
  tension: number; // 0..100
  incumbentFactionId: string;
  rebelFactionId: string;
  rebelLeaderPawnId: string;
  rebelLeaderName: string;
  rebelPawnIds: string[];
  loyalistPawnIds: string[];
  barricadeCoords: Array<{ x: number; y: number }>;
  activeDemands: string[];
  startedDay: number;
  escalatedToCivilWarDay: number | null;
  resolved: boolean;
  resolution: CivilWarResolution | null;
  resolvedDay: number | null;
  summary: string;
}

export interface DictatorshipDecree {
  id: string;
  title: string;
  issuedDay: number;
  loyaltyPurgeIntensity: number;
  moodPenalty: number;
  summary: string;
}

export interface GovernmentState {
  regime: GovernmentRegimeId;
  rulerPawnId: string | null;
  rulerName: string | null;
  emergencyPowersActive: boolean;
  dictatorshipDrift: number; // 0..100
  publicLegitimacy: number;  // 0..100
  taxOrRationPolicy: TaxOrRationPolicy;
  civilWar: CivilWarState | null;
  officialCreedId: ColonyCreedId;
  activeDecrees: DictatorshipDecree[];
  secretPolicePurgeCount: number;
  undergroundOppositionStrength: number; // 0..100
  seizedPowerDay: number | null;
  formerRegime: GovernmentRegimeId | null;
  lastStepDay: number;
}

export function createInitialGovernmentState(
  options?: Partial<GovernmentState>
): GovernmentState {
  const regime: GovernmentRegimeId = options?.regime ?? 'communal_collective';
  return {
    regime,
    rulerPawnId: options?.rulerPawnId ?? null,
    rulerName: options?.rulerName ?? null,
    emergencyPowersActive: options?.emergencyPowersActive ?? false,
    dictatorshipDrift: clampInt(options?.dictatorshipDrift ?? 0, 0, 100),
    publicLegitimacy: clampInt(options?.publicLegitimacy ?? 72, 0, 100),
    taxOrRationPolicy: options?.taxOrRationPolicy ?? GOVERNMENT_REGIMES[regime].defaultPolicy,
    civilWar: options?.civilWar ?? null,
    officialCreedId: options?.officialCreedId ?? 'church_of_dawn',
    activeDecrees: options?.activeDecrees ? [...options.activeDecrees] : [],
    secretPolicePurgeCount: options?.secretPolicePurgeCount ?? 0,
    undergroundOppositionStrength: clampInt(options?.undergroundOppositionStrength ?? 0, 0, 100),
    seizedPowerDay: options?.seizedPowerDay ?? null,
    formerRegime: options?.formerRegime ?? null,
    lastStepDay: options?.lastStepDay ?? 1,
  };
}

export interface PoliticianSnapshot {
  id: string;
  name: string;
  ambition: number; // 0..100
  loyalty?: number; // 0..100
  charisma?: number; // 0..20
  trait?: string;
  age?: number;
  isRuler?: boolean;
  creedId?: ColonyCreedId;
  dead?: boolean;
}

export interface StepPoliticalRegimeInput {
  government: GovernmentState;
  politicians: readonly PoliticianSnapshot[];
  day: number;
  hour?: number;
  crisisActive?: boolean;
  averageMood?: number;
  activateEmergencyPowers?: boolean;
  revokeEmergencyPowers?: boolean;
  autopilotEnabled?: boolean;
  seed?: number;
}

export interface StepPoliticalRegimeResult {
  government: GovernmentState;
  driftDelta: number;
  dictatorshipSeizedNow: boolean;
  seizedByPawnId: string | null;
  seizedByName: string | null;
  issuedDecree: DictatorshipDecree | null;
  secretPolicePurgeTriggered: boolean;
  spawnedOppositionFaction: InternalFaction | null;
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

const HARSH_DICTATOR_DECREES: ReadonlyArray<Omit<DictatorshipDecree, 'issuedDay'>> = [
  {
    id: 'decree_perpetual_emergency',
    title: 'Decree of Perpetual Emergency',
    loyaltyPurgeIntensity: 45,
    moodPenalty: -6,
    summary: 'Suspends assembly elections indefinitely and concentrates all military & granary authority in the Supreme Marshal.',
  },
  {
    id: 'decree_secret_police_vetting',
    title: 'Secret Police Loyalty Purge',
    loyaltyPurgeIntensity: 65,
    moodPenalty: -8,
    summary: 'Dispatches state loyalists to interrogate suspected dissidents and confiscate unauthorized pamphlets.',
  },
  {
    id: 'decree_iron_curfew',
    title: 'Iron Curfew & Ration Quota',
    loyaltyPurgeIntensity: 55,
    moodPenalty: -7,
    summary: 'Bans evening tavern assemblies and redirects surplus rations to loyalist guards.',
  },
];

/**
 * Advances daily self-governing political regimes and the authentic
 * Communal Collective / Frontier Republic -> Authoritarian Dictatorship seizure mechanic.
 */
export function stepPoliticalRegime(
  input: StepPoliticalRegimeInput
): StepPoliticalRegimeResult {
  const day = Math.max(1, Math.floor(input.day));
  const hour = clampInt(input.hour ?? 9, 0, 23);
  const crisisActive = input.crisisActive === true;
  const avgMood = clamp(input.averageMood ?? 60, 0, 100);
  const chronicle: ChronicleDispatch[] = [];
  const mindFeed: MindFeedHeadline[] = [];

  const gov: GovernmentState = {
    ...input.government,
    activeDecrees: input.government.activeDecrees.map((d) => ({ ...d })),
    civilWar: input.government.civilWar ? { ...input.government.civilWar } : null,
    lastStepDay: day,
  };

  const living = input.politicians.filter((p) => !p.dead);
  const ambitiousCandidates = living
    .filter((p) => p.ambition >= DICTATORSHIP_AMBITION_THRESHOLD)
    .sort((a, b) => {
      if (b.ambition !== a.ambition) return b.ambition - a.ambition;
      const aRuler = a.isRuler || a.id === gov.rulerPawnId ? 1 : 0;
      const bRuler = b.isRuler || b.id === gov.rulerPawnId ? 1 : 0;
      if (bRuler !== aRuler) return bRuler - aRuler;
      return a.id.localeCompare(b.id);
    });
  const strongman = ambitiousCandidates[0] ?? null;

  // Toggle emergency powers (explicit or autonomous under crisis)
  if (input.activateEmergencyPowers && !gov.emergencyPowersActive) {
    gov.emergencyPowersActive = true;
    const headline = `${gov.rulerName ?? strongman?.name ?? 'Colony Leadership'} invokes Emergency Powers under ${GOVERNMENT_REGIMES[gov.regime].name}!`;
    chronicle.push({
      day,
      hour,
      severity: 'warn',
      category: 'diplomacy',
      headline,
      detail: 'Executive emergency authority suspended routine assembly checks; constitutional watchdogs warn of dictatorship drift.',
    });
  } else if (input.revokeEmergencyPowers && gov.emergencyPowersActive && gov.regime !== 'authoritarian_dictatorship') {
    gov.emergencyPowersActive = false;
  } else if (
    input.autopilotEnabled &&
    crisisActive &&
    !gov.emergencyPowersActive &&
    (gov.regime === 'communal_collective' || gov.regime === 'frontier_republic') &&
    strongman &&
    gov.publicLegitimacy < 55
  ) {
    gov.emergencyPowersActive = true;
    const headline = `${strongman.name} secures Emergency Powers amid colony crisis!`;
    chronicle.push({
      day,
      hour,
      severity: 'warn',
      category: 'diplomacy',
      headline,
      detail: `Citing acute crisis and faltering legitimacy (${gov.publicLegitimacy}/100), ${strongman.name} centralized executive command.`,
    });
  }

  // Legitimacy evolution
  let legDelta = 0;
  if (crisisActive) legDelta -= 3;
  if (avgMood < 45) legDelta -= 3;
  else if (avgMood >= 70 && !crisisActive) legDelta += 2;
  if (gov.emergencyPowersActive && gov.regime !== 'authoritarian_dictatorship') legDelta -= 2;
  if (gov.taxOrRationPolicy === 'heavy_extraction') legDelta -= 3;
  if (gov.taxOrRationPolicy === 'generous_commons') legDelta += 1;
  gov.publicLegitimacy = clampInt(gov.publicLegitimacy + legDelta, 5, 100);

  let driftDelta = 0;
  let dictatorshipSeizedNow = false;
  let seizedByPawnId: string | null = null;
  let seizedByName: string | null = null;
  let issuedDecree: DictatorshipDecree | null = null;
  let secretPolicePurgeTriggered = false;
  let spawnedOppositionFaction: InternalFaction | null = null;

  const vulnerableToSeizure =
    gov.regime === 'communal_collective' || gov.regime === 'frontier_republic';

  if (vulnerableToSeizure) {
    const emergencyTrigger = gov.emergencyPowersActive;
    const lowLegitimacyAmbitionTrigger =
      gov.publicLegitimacy < DICTATORSHIP_LOW_LEGITIMACY_THRESHOLD && strongman !== null;

    if (emergencyTrigger || lowLegitimacyAmbitionTrigger) {
      if (emergencyTrigger) {
        driftDelta += crisisActive ? 18 : 14;
      }
      if (lowLegitimacyAmbitionTrigger && strongman) {
        driftDelta +=
          12 +
          Math.round((DICTATORSHIP_LOW_LEGITIMACY_THRESHOLD - gov.publicLegitimacy) * 0.25) +
          Math.round((strongman.ambition - DICTATORSHIP_AMBITION_THRESHOLD) * 0.35);
      } else if (strongman) {
        driftDelta += Math.round((strongman.ambition - 55) * 0.2);
      }
      driftDelta = clampInt(driftDelta, 8, 36);
      const prevDrift = gov.dictatorshipDrift;
      gov.dictatorshipDrift = clampInt(gov.dictatorshipDrift + driftDelta, 0, 100);

      if (prevDrift < 50 && gov.dictatorshipDrift >= 50 && gov.dictatorshipDrift < 100) {
        const suspect = strongman?.name ?? gov.rulerName ?? 'Executive faction';
        const headline = `Dictatorship Warning: ${suspect} tightens grip on ${GOVERNMENT_REGIMES[gov.regime].name} (Drift ${gov.dictatorshipDrift}/100)`;
        chronicle.push({
          day,
          hour,
          severity: 'warn',
          category: 'diplomacy',
          headline,
          detail: 'Emergency powers and low legitimacy are eroding communal governance; citizens whisper of an impending coup.',
        });
        mindFeed.push({
          day,
          hour,
          actorId: strongman?.id ?? gov.rulerPawnId ?? 'regime_monitor',
          actorName: suspect,
          actorRole: 'leader_ai',
          category: 'diplomacy',
          headline,
          situation: `Dictatorship drift crossed ${gov.dictatorshipDrift}/100 (Legitimacy ${gov.publicLegitimacy}/100, Emergency Powers ${gov.emergencyPowersActive ? 'ON' : 'OFF'}).`,
          decision: 'Consolidate loyalist control over key civic posts.',
          actionTaken: 'Bypassed assembly vote using emergency authority.',
          optionsConsidered: [
            { label: 'Expand emergency executive authority', score: 86, chosen: true },
            { label: 'Return powers to communal assembly', score: 34, rejectedReason: 'High personal ambition overrides constitutional restraint' },
          ],
        });
      }

      if (gov.dictatorshipDrift >= DICTATORSHIP_SEIZURE_DRIFT) {
        const usurper = strongman ?? living.find((p) => p.id === gov.rulerPawnId) ?? living[0] ?? null;
        dictatorshipSeizedNow = true;
        seizedByPawnId = usurper?.id ?? gov.rulerPawnId ?? 'dictator_marshal';
        seizedByName = usurper?.name ?? gov.rulerName ?? 'Supreme Marshal';

        const prevRegimeName = GOVERNMENT_REGIMES[gov.regime].name;
        gov.formerRegime = gov.regime;
        gov.regime = 'authoritarian_dictatorship';
        gov.rulerPawnId = seizedByPawnId;
        gov.rulerName = seizedByName;
        gov.dictatorshipDrift = 100;
        gov.emergencyPowersActive = true;
        gov.taxOrRationPolicy = 'heavy_extraction';
        gov.seizedPowerDay = day;
        gov.publicLegitimacy = clampInt(gov.publicLegitimacy - 22, 8, 52);

        const decreeBase = HARSH_DICTATOR_DECREES[0];
        issuedDecree = { ...decreeBase, issuedDay: day };
        gov.activeDecrees.unshift(issuedDecree);
        if (gov.activeDecrees.length > MAX_ACTIVE_DECREES) {
          gov.activeDecrees.length = MAX_ACTIVE_DECREES;
        }
        gov.secretPolicePurgeCount += 1;
        secretPolicePurgeTriggered = true;
        gov.undergroundOppositionStrength = clampInt(
          gov.undergroundOppositionStrength + 38,
          0,
          100
        );

        // Spawn underground political opposition led by the most vocal non-usurper colonist
        const dissidentLeader =
          living
            .filter((p) => p.id !== seizedByPawnId)
            .sort((a, b) => {
              const aLoy = a.loyalty ?? 50;
              const bLoy = b.loyalty ?? 50;
              if (aLoy !== bLoy) return aLoy - bLoy;
              return a.id.localeCompare(b.id);
            })[0] ?? null;

        if (dissidentLeader) {
          const rebelMembers = living
            .filter((p) => p.id !== seizedByPawnId && (p.loyalty ?? 55) <= 65)
            .map((p) => p.id);
          if (!rebelMembers.includes(dissidentLeader.id)) {
            rebelMembers.unshift(dissidentLeader.id);
          }
          spawnedOppositionFaction = {
            id: `faction-underground-${day}`,
            name: 'Free Frontier Underground',
            kind: 'political_opposition',
            desiredRegime: gov.formerRegime === 'communal_collective' ? 'frontier_republic' : 'frontier_republic',
            leaderPawnId: dissidentLeader.id,
            leaderName: dissidentLeader.name,
            leaderTrait: dissidentLeader.trait ?? 'Steadfast',
            leaderAge: dissidentLeader.age ?? 31,
            memberPawnIds: rebelMembers,
            grievance: 52,
            radicalization: 44,
            demand: `Resignation of Supreme Marshal ${seizedByName} and restoration of constitutional charter`,
            demandKind: 'resignation',
            armedBarricadesBuilt: false,
          };
        }

        const headline = `COUP D'ETAT! ${seizedByName} Seizes Absolute Power — ${prevRegimeName} Falls to Authoritarian Dictatorship!`;
        chronicle.push({
          day,
          hour,
          severity: 'danger',
          category: 'diplomacy',
          headline,
          detail: `${seizedByName} dissolved the ${prevRegimeName}, issued "${issuedDecree.title}", launched secret-police Loyalty purges, and sparked underground resistance!`,
        });
        mindFeed.push({
          day,
          hour,
          actorId: seizedByPawnId,
          actorName: seizedByName,
          actorRole: 'leader_ai',
          category: 'diplomacy',
          headline,
          situation: `Dictatorship drift reached 100/100 under ${prevRegimeName}.`,
          decision: 'Dissolve assembly, proclaim Authoritarian Dictatorship, and launch Loyalty purge.',
          actionTaken: `Issued "${issuedDecree.title}" and placed colony under heavy extraction rations.`,
          outcome: `Public legitimacy fell to ${gov.publicLegitimacy}/100; underground opposition surged to ${gov.undergroundOppositionStrength}/100.`,
          optionsConsidered: [
            { label: 'Seize absolute power & purge disloyal factions', score: 97, chosen: true },
            { label: 'Step down for emergency elections', score: 12, rejectedReason: 'Strongman refuses to relinquish emergency control' },
          ],
        });
      }
    } else if (gov.publicLegitimacy >= 55 && gov.dictatorshipDrift > 0) {
      driftDelta = -5;
      gov.dictatorshipDrift = clampInt(gov.dictatorshipDrift + driftDelta, 0, 100);
    }
  } else if (gov.regime === 'authoritarian_dictatorship') {
    // Ongoing dictatorship decrees, secret-police Loyalty purges & underground backlash
    const shouldPurge =
      day > (gov.seizedPowerDay ?? 0) &&
      (day % 2 === 0 || gov.undergroundOppositionStrength >= 45);
    if (shouldPurge) {
      secretPolicePurgeTriggered = true;
      gov.secretPolicePurgeCount += 1;
      const decreeIdx = gov.secretPolicePurgeCount % HARSH_DICTATOR_DECREES.length;
      issuedDecree = { ...HARSH_DICTATOR_DECREES[decreeIdx], issuedDay: day };
      if (!gov.activeDecrees.some((d) => d.id === issuedDecree!.id)) {
        gov.activeDecrees.unshift(issuedDecree);
        if (gov.activeDecrees.length > MAX_ACTIVE_DECREES) {
          gov.activeDecrees.length = MAX_ACTIVE_DECREES;
        }
      }
      gov.undergroundOppositionStrength = clampInt(
        gov.undergroundOppositionStrength + 14,
        0,
        100
      );
      gov.publicLegitimacy = clampInt(gov.publicLegitimacy - 4, 5, 100);

      const headline = `Secret Police Loyalty Purge #${gov.secretPolicePurgeCount} ordered by ${gov.rulerName ?? 'Supreme Marshal'}`;
      chronicle.push({
        day,
        hour,
        severity: 'warn',
        category: 'defense',
        headline,
        detail: `"${issuedDecree.title}" tightened control while driving underground opposition to ${gov.undergroundOppositionStrength}/100.`,
      });
    }
  }

  return {
    government: gov,
    driftDelta,
    dictatorshipSeizedNow,
    seizedByPawnId,
    seizedByName,
    issuedDecree,
    secretPolicePurgeTriggered,
    spawnedOppositionFaction,
    chronicle,
    mindFeed,
  };
}

export interface StepConflictInput {
  government: GovernmentState;
  factions: readonly InternalFaction[];
  defenseCorps?: MilitaryDefenseCorpsState | null;
  day: number;
  hour?: number;
  hasToleranceCharter?: boolean;
  averageMood?: number;
  seed?: number;
}

export interface StepConflictResult {
  government: GovernmentState;
  factions: InternalFaction[];
  civilWar: CivilWarState;
  previousStage: ConflictStageId;
  currentStage: ConflictStageId;
  stageEscalated: boolean;
  stageDeescalated: boolean;
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

function stageForTension(tension: number): ConflictStageNumber {
  if (tension >= 85) return 3;
  if (tension >= 55) return 2;
  if (tension >= 25) return 1;
  return 0;
}

function buildBarricadeCoords(seed: number, count: number): Array<{ x: number; y: number }> {
  const coords: Array<{ x: number; y: number }> = [];
  for (let i = 0; i < count; i++) {
    coords.push({
      x: deterministicGovInt(seed, 12, 28, `barricade-x-${i}`),
      y: deterministicGovInt(seed, 10, 22, `barricade-y-${i}`),
    });
  }
  return coords;
}

/**
 * Escalates (or calms) religious schisms (e.g. Church of Dawn vs Church of the Singularity AI Cult)
 * and political anti-dictatorship revolts organically through readable stages:
 * 0: 'calm' -> 1: 'heated_debates' -> 2: 'sectarian_clash' -> 3: 'civil_war'.
 */
export function stepReligiousAndPoliticalConflict(
  input: StepConflictInput
): StepConflictResult {
  const day = Math.max(1, Math.floor(input.day));
  const hour = clampInt(input.hour ?? 18, 0, 23);
  const seed = input.seed ?? day * 4099;
  const avgMood = clamp(input.averageMood ?? 55, 0, 100);
  const chronicle: ChronicleDispatch[] = [];
  const mindFeed: MindFeedHeadline[] = [];

  const gov: GovernmentState = {
    ...input.government,
    activeDecrees: input.government.activeDecrees.map((d) => ({ ...d })),
  };
  const factions: InternalFaction[] = input.factions.map((f) => ({
    ...f,
    memberPawnIds: [...f.memberPawnIds],
  }));

  const existingWar = gov.civilWar && !gov.civilWar.resolved ? { ...gov.civilWar } : null;
  const prevStageNum: ConflictStageNumber = existingWar ? existingWar.stageNumber : 0;
  const previousStage = CONFLICT_STAGE_BY_LEVEL[prevStageNum];

  // Identify rival religious sects & political opposition
  const religiousFactions = factions.filter((f) => f.kind === 'religious_sect' && f.creedId);
  const politicalOpposition = factions.filter((f) => f.kind === 'political_opposition');

  let religiousFrictionScore = 0;
  let primaryIncumbent: InternalFaction | null = null;
  let primaryRebel: InternalFaction | null = null;

  if (religiousFactions.length >= 2) {
    let bestPairFriction = 0;
    for (let i = 0; i < religiousFactions.length; i++) {
      for (let j = i + 1; j < religiousFactions.length; j++) {
        const a = religiousFactions[i];
        const b = religiousFactions[j];
        const friction = getCreedFriction(a.creedId!, b.creedId!);
        if (friction > bestPairFriction) {
          bestPairFriction = friction;
          const aOfficial = a.creedId === gov.officialCreedId;
          const bOfficial = b.creedId === gov.officialCreedId;
          if (aOfficial && !bOfficial) {
            primaryIncumbent = a;
            primaryRebel = b;
          } else if (bOfficial && !aOfficial) {
            primaryIncumbent = b;
            primaryRebel = a;
          } else if (a.memberPawnIds.length >= b.memberPawnIds.length) {
            primaryIncumbent = a;
            primaryRebel = b;
          } else {
            primaryIncumbent = b;
            primaryRebel = a;
          }
        }
      }
    }
    if (bestPairFriction > 0 && primaryRebel && primaryIncumbent) {
      const regimeBias =
        gov.regime === 'theocratic_synod' || gov.regime === 'ai_technocracy'
          ? 7
          : gov.regime === 'authoritarian_dictatorship'
            ? 8
            : 2;
      const moodFactor = avgMood < 50 ? 6 : avgMood >= 75 ? -4 : 1;
      const charterDamping = input.hasToleranceCharter ? -18 : 0;
      religiousFrictionScore = Math.max(
        0,
        Math.round(bestPairFriction * 13 + regimeBias + moodFactor + charterDamping)
      );
    }
  }

  let politicalFrictionScore = 0;
  const topPoliticalRebel =
    politicalOpposition.sort((a, b) => b.grievance - a.grievance || a.id.localeCompare(b.id))[0] ??
    null;
  if (topPoliticalRebel) {
    const dictatorBonus = gov.regime === 'authoritarian_dictatorship' ? 16 : 0;
    const lowLegBonus = gov.publicLegitimacy < 45 ? Math.round((45 - gov.publicLegitimacy) * 0.45) : 0;
    const undergroundBonus = Math.round(gov.undergroundOppositionStrength * 0.2);
    const charterDamping = input.hasToleranceCharter ? -16 : 0;
    politicalFrictionScore = Math.max(
      0,
      dictatorBonus + lowLegBonus + undergroundBonus + charterDamping
    );
  }

  // Decide dominant conflict cause & rebel faction
  let cause: CivilWarState['cause'] = 'religious_schism';
  if (religiousFrictionScore > 0 && politicalFrictionScore > 0) {
    cause = 'combined_crisis';
    if (politicalFrictionScore > religiousFrictionScore && topPoliticalRebel) {
      primaryRebel = topPoliticalRebel;
    }
  } else if (politicalFrictionScore > 0 && topPoliticalRebel) {
    cause = 'anti_dictatorship_revolt';
    primaryRebel = topPoliticalRebel;
  }

  const totalGain = Math.max(religiousFrictionScore, politicalFrictionScore) +
    (cause === 'combined_crisis' ? Math.round(Math.min(religiousFrictionScore, politicalFrictionScore) * 0.4) : 0);

  const prevTension = existingWar ? existingWar.tension : 0;
  const nextTension =
    totalGain > 0
      ? clampInt(prevTension + totalGain, 0, 100)
      : clampInt(prevTension - 10, 0, 100);

  // Organic step-by-step escalation: advance at most 1 stage per step so players witness
  // Calm -> Heated Debates -> Sectarian Clash -> Civil War clearly!
  const targetStageNum = stageForTension(nextTension);
  let nextStageNum: ConflictStageNumber = prevStageNum;
  if (targetStageNum > prevStageNum) {
    nextStageNum = Math.min(3, prevStageNum + 1) as ConflictStageNumber;
  } else if (targetStageNum < prevStageNum) {
    nextStageNum = Math.max(0, prevStageNum - 1) as ConflictStageNumber;
  }

  const currentStage = CONFLICT_STAGE_BY_LEVEL[nextStageNum];
  const stageEscalated = nextStageNum > prevStageNum;
  const stageDeescalated = nextStageNum < prevStageNum;

  // Update rebel faction grievance/radicalization & barricades
  if (primaryRebel) {
    primaryRebel.grievance = clampInt(
      primaryRebel.grievance + (totalGain > 0 ? Math.round(totalGain * 0.7) : -8),
      0,
      100
    );
    primaryRebel.radicalization = clampInt(
      primaryRebel.radicalization + (totalGain > 0 ? Math.round(totalGain * 0.65) : -8),
      0,
      100
    );
    if (nextStageNum === 3) {
      primaryRebel.armedBarricadesBuilt = true;
    } else if (nextStageNum === 0) {
      primaryRebel.armedBarricadesBuilt = false;
    }
  }

  const loyalistPawnIds =
    input.defenseCorps?.guards.map((g) => g.pawnId) ??
    (primaryIncumbent ? [...primaryIncumbent.memberPawnIds] : gov.rulerPawnId ? [gov.rulerPawnId] : []);
  const rebelPawnIds = primaryRebel ? [...primaryRebel.memberPawnIds] : [];
  const incumbentName =
    primaryIncumbent?.name ??
    (gov.regime === 'authoritarian_dictatorship'
      ? `${gov.rulerName ?? 'Regime'} Loyalists`
      : COLONY_CREED_LABELS[gov.officialCreedId]);
  const rebelName = primaryRebel?.name ?? 'Dissident Faction';
  const rebelLeaderId = primaryRebel?.leaderPawnId ?? 'rebel_leader';
  const rebelLeaderName = primaryRebel?.leaderName ?? 'Rebel Spokesperson';
  const demandText =
    primaryRebel?.demand ??
    (cause === 'anti_dictatorship_revolt'
      ? 'Resignation of the Dictator and a Charter of Liberty'
      : `Consecrate a ${rebelName} Shrine and sign a Charter of Tolerance`);

  const barricadeCoords =
    nextStageNum === 3
      ? existingWar?.barricadeCoords && existingWar.barricadeCoords.length > 0
        ? existingWar.barricadeCoords
        : buildBarricadeCoords(seed, Math.max(2, Math.min(4, rebelPawnIds.length)))
      : [];

  const stageSummary =
    nextStageNum === 0
      ? 'Colony civic and religious tensions are calm.'
      : nextStageNum === 1
        ? `Heated public sermons and tavern debates erupt between ${incumbentName} and ${rebelName}.`
        : nextStageNum === 2
          ? `Sectarian street brawls break out! ${rebelName} issues formal demand: "${demandText}".`
          : `FULL COLONY CIVIL WAR! ${rebelLeaderName}'s ${rebelName} builds armed barricades against the Military Defense Corps!`;

  const civilWar: CivilWarState = {
    id: existingWar?.id ?? `conflict-d${day}-${cause}`,
    cause,
    stageNumber: nextStageNum,
    stage: currentStage,
    tension: nextTension,
    incumbentFactionId: primaryIncumbent?.id ?? 'incumbent_regime',
    rebelFactionId: primaryRebel?.id ?? 'rebel_faction',
    rebelLeaderPawnId: rebelLeaderId,
    rebelLeaderName,
    rebelPawnIds,
    loyalistPawnIds,
    barricadeCoords,
    activeDemands: nextStageNum >= 2 ? [demandText] : [],
    startedDay: existingWar?.startedDay ?? day,
    escalatedToCivilWarDay:
      nextStageNum === 3 ? (existingWar?.escalatedToCivilWarDay ?? day) : null,
    resolved: false,
    resolution: null,
    resolvedDay: null,
    summary: stageSummary,
  };

  gov.civilWar = civilWar;

  // Emit dramatic 100% English Chronicle & AiMindFeedPanel headlines at every stage transition!
  if (stageEscalated) {
    if (nextStageNum === 1) {
      const headline = `Heated Debates: ${incumbentName} & ${rebelName} Clash in Public Sermons and Tavern Arguments`;
      chronicle.push({
        day,
        hour,
        severity: 'info',
        category: 'faith',
        headline,
        detail: `${rebelLeaderName} rallied ${rebelName} followers in the square, raising ideological tension to ${nextTension}/100.`,
      });
      mindFeed.push({
        day,
        hour,
        actorId: rebelLeaderId,
        actorName: rebelLeaderName,
        actorRole: 'crew_ai',
        category: 'faith',
        headline,
        situation: `Growing ideological friction between ${incumbentName} and ${rebelName} (Tension ${nextTension}/100).`,
        decision: 'Challenge official doctrine through public sermons and tavern debates.',
        actionTaken: `Staged open-air sermons contesting ${incumbentName}.`,
        outcome: 'Conflict escalated to Stage 1: Heated Debates.',
        optionsConsidered: [
          { label: 'Lead public sermons & tavern debates', score: 82, chosen: true },
          { label: 'Remain silent in private quarters', score: 26, rejectedReason: 'High faction grievance demands public voice' },
        ],
      });
    } else if (nextStageNum === 2) {
      const headline = `SECTARIAN CLASH! Street Brawls Erupt — ${rebelName} Demands "${demandText}"`;
      chronicle.push({
        day,
        hour,
        severity: 'warn',
        category: 'faith',
        headline,
        detail: `Fistfights spilled out of the tavern between ${incumbentName} and ${rebelName}. ${rebelLeaderName} delivered an ultimatum demanding: ${demandText}.`,
      });
      mindFeed.push({
        day,
        hour,
        actorId: rebelLeaderId,
        actorName: rebelLeaderName,
        actorRole: 'crew_ai',
        category: 'faith',
        headline,
        situation: `Tension surged to ${nextTension}/100 with demands unanswered.`,
        decision: `Escalating to street protests and delivering formal ultimatum: "${demandText}".`,
        actionTaken: 'Organized brawls and posted written demands at the Town Square.',
        outcome: 'Conflict escalated to Stage 2: Sectarian Clash. Civil war looms if unresolved.',
        optionsConsidered: [
          { label: 'Press ultimatum through street clashes', score: 89, chosen: true },
          { label: 'Wait passively for council decree', score: 20, rejectedReason: 'Radicalized followers refuse further delay' },
        ],
      });
    } else if (nextStageNum === 3) {
      const guardCount = input.defenseCorps?.guards.length ?? loyalistPawnIds.length;
      const headline = `CIVIL WAR ERUPTS! ${rebelLeaderName}'s ${rebelName} Raises Armed Barricades vs ${guardCount} Military Defenders!`;
      chronicle.push({
        day,
        hour,
        severity: 'danger',
        category: 'defense',
        headline,
        detail: `${rebelName} fortified ${barricadeCoords.length} armed street barricades across the colony. Captain ${input.defenseCorps?.captainName ?? 'of the Guard'} mobilized loyalist defenders!`,
      });
      mindFeed.push({
        day,
        hour,
        actorId: input.defenseCorps?.captainPawnId ?? gov.rulerPawnId ?? 'colony_command',
        actorName: input.defenseCorps?.captainName ?? gov.rulerName ?? 'Colony Command',
        actorRole: 'leader_ai',
        category: 'defense',
        headline,
        situation: `Stage 3 Civil War: ${rebelPawnIds.length} armed rebels behind ${barricadeCoords.length} barricades opposing ${GOVERNMENT_REGIMES[gov.regime].name}.`,
        decision: 'Mobilize Military Defense Corps and evaluate 4 real resolutions (Charter, Exile, Overthrow, Armed Suppression).',
        actionTaken: `Locked down capitol perimeter and deployed ${guardCount} defenders.`,
        outcome: 'Active armed civil war in progress — colony awaits resolution.',
        optionsConsidered: [
          { label: 'Sign Charter of Tolerance', score: 78, chosen: false },
          { label: 'Mobilize Defense Corps to contain barricades', score: 91, chosen: true },
          { label: 'Banish rebel leadership', score: 64, chosen: false },
        ],
      });
    }
  } else if (stageDeescalated && nextStageNum === 0) {
    const headline = `Civic Calm Restored — Tensions Between ${incumbentName} and ${rebelName} Subside`;
    chronicle.push({
      day,
      hour,
      severity: 'good',
      category: 'diplomacy',
      headline,
      detail: 'Cooler heads prevailed across the colony square; public debates returned to peaceful routine.',
    });
  }

  return {
    government: gov,
    factions,
    civilWar,
    previousStage,
    currentStage,
    stageEscalated,
    stageDeescalated,
    chronicle,
    mindFeed,
  };
}

export interface ResolveCivilWarInput {
  government: GovernmentState;
  factions: readonly InternalFaction[];
  resolution: CivilWarResolution;
  day: number;
  hour?: number;
  colonyName?: string;
  defenseCorps?: MilitaryDefenseCorpsState | null;
  /** Optional lookup for pawn names/coords when generating real casualties & unburied records. */
  pawnDirectory?: Readonly<Record<string, { name: string; x: number; y: number; trait?: string; age?: number }>>;
  seed?: number;
}

export interface ResolveCivilWarResult {
  government: GovernmentState;
  factions: InternalFaction[];
  resolution: CivilWarResolution;
  exiledLeaderProfile: ExiledLeaderProfile | null;
  removedPawnIds: string[];
  casualtyReport: CivilWarCasualtyReport;
  newRegime: GovernmentRegimeId;
  newRulerPawnId: string | null;
  newCreedId: ColonyCreedId;
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

function inferWorldPowerArchetype(
  faction: InternalFaction | null
): ExiledLeaderProfile['worldPowerArchetype'] {
  if (!faction) return 'outlaw_syndicate';
  if (faction.creedId === 'church_of_singularity' || faction.creedId === 'archon_logic_creed') {
    return 'spacer_enclave';
  }
  if (faction.kind === 'religious_sect') {
    return 'sacred_citadel';
  }
  if (faction.desiredRegime === 'noble_monarchy') {
    return 'feudal_kingdom';
  }
  return 'outlaw_syndicate';
}

function inferRegimeForRebelVictory(
  rebelFaction: InternalFaction | null,
  previousRegime: GovernmentRegimeId
): GovernmentRegimeId {
  if (rebelFaction?.desiredRegime) return rebelFaction.desiredRegime;
  if (rebelFaction?.creedId === 'church_of_singularity' || rebelFaction?.creedId === 'archon_logic_creed') {
    return 'ai_technocracy';
  }
  if (rebelFaction?.kind === 'religious_sect') {
    return 'theocratic_synod';
  }
  return previousRegime === 'authoritarian_dictatorship'
    ? 'frontier_republic'
    : 'communal_collective';
}

/**
 * Resolves an active sectarian crisis or full colony civil war through one of
 * 4 distinct, consequential resolutions:
 * - `'charter_of_tolerance'`
 * - `'exile_rebel_leader'` (exports `exiledLeaderProfile` for Grand World Map return!)
 * - `'regime_overthrow'`
 * - `'armed_suppression'` (real injury/casualty risk + heavy legitimacy cost!)
 */
export function resolveCivilWar(input: ResolveCivilWarInput): ResolveCivilWarResult {
  const day = Math.max(1, Math.floor(input.day));
  const hour = clampInt(input.hour ?? 16, 0, 23);
  const colonyName = input.colonyName ?? 'RimFront Colony';
  const seed = input.seed ?? day * 6151;
  const chronicle: ChronicleDispatch[] = [];
  const mindFeed: MindFeedHeadline[] = [];

  const gov: GovernmentState = {
    ...input.government,
    activeDecrees: input.government.activeDecrees.map((d) => ({ ...d })),
    civilWar: input.government.civilWar ? { ...input.government.civilWar } : null,
    lastStepDay: day,
  };
  const factions: InternalFaction[] = input.factions.map((f) => ({
    ...f,
    memberPawnIds: [...f.memberPawnIds],
  }));

  const rebelFaction =
    factions.find((f) => f.id === gov.civilWar?.rebelFactionId) ??
    factions.find((f) => f.leaderPawnId === gov.civilWar?.rebelLeaderPawnId) ??
    factions[factions.length - 1] ??
    null;

  const rebelLeaderId = gov.civilWar?.rebelLeaderPawnId ?? rebelFaction?.leaderPawnId ?? 'rebel_leader';
  const rebelLeaderName = gov.civilWar?.rebelLeaderName ?? rebelFaction?.leaderName ?? 'Rebel Leader';
  const barricadesCount = gov.civilWar?.barricadeCoords.length ?? (rebelFaction?.armedBarricadesBuilt ? 2 : 0);

  let exiledLeaderProfile: ExiledLeaderProfile | null = null;
  const removedPawnIds: string[] = [];
  const casualtyReport: CivilWarCasualtyReport = {
    injuredPawnIds: [],
    fallenPawnIds: [],
    barricadesDestroyed: barricadesCount,
    defenseCorpsCasualties: 0,
    rebelCasualties: 0,
    unburiedBodiesCreated: [],
  };

  const prevRegime = gov.regime;

  if (input.resolution === 'charter_of_tolerance') {
    gov.formerRegime = prevRegime !== 'frontier_republic' ? prevRegime : gov.formerRegime;
    gov.regime = 'frontier_republic';
    gov.emergencyPowersActive = false;
    gov.dictatorshipDrift = Math.min(gov.dictatorshipDrift, 12);
    gov.publicLegitimacy = clampInt(gov.publicLegitimacy + 24, 30, 96);
    gov.taxOrRationPolicy = 'balanced_tithe';
    gov.activeDecrees = [];
    gov.undergroundOppositionStrength = clampInt(gov.undergroundOppositionStrength - 45, 0, 100);

    for (const f of factions) {
      f.grievance = clampInt(f.grievance - 55, 0, 100);
      f.radicalization = clampInt(f.radicalization - 50, 0, 100);
      f.armedBarricadesBuilt = false;
    }

    const headline = `Charter of Tolerance Signed — ${colonyName} Transitions to Frontier Republic & Restores Peace`;
    const detail = `Religious freedom and constitutional executive limits healed sectarian wounds (Legitimacy ${gov.publicLegitimacy}/100, Drift ${gov.dictatorshipDrift}/100).`;
    if (gov.civilWar) {
      gov.civilWar.stageNumber = 0;
      gov.civilWar.stage = 'calm';
      gov.civilWar.tension = 10;
      gov.civilWar.barricadeCoords = [];
      gov.civilWar.resolved = true;
      gov.civilWar.resolution = 'charter_of_tolerance';
      gov.civilWar.resolvedDay = day;
      gov.civilWar.summary = detail;
    }
    chronicle.push({ day, hour, severity: 'good', category: 'diplomacy', headline, detail });
    mindFeed.push({
      day,
      hour,
      actorId: gov.rulerPawnId ?? 'colony_council',
      actorName: gov.rulerName ?? 'Colony Council',
      actorRole: 'leader_ai',
      category: 'diplomacy',
      headline,
      situation: 'Colony threatened by sectarian/political civil war.',
      decision: 'Enact Charter of Tolerance guaranteeing faith rights and constitutional limits.',
      actionTaken: 'Transitioned governance to Frontier Republic and dissolved emergency decrees.',
      outcome: `Peace restored without bloodshed; public legitimacy climbed to ${gov.publicLegitimacy}/100.`,
      optionsConsidered: [
        { label: 'Sign Charter of Tolerance', score: 94, chosen: true },
        { label: 'Order Armed Suppression', score: 38, rejectedReason: 'High casualty and legitimacy cost' },
      ],
    });
  } else if (input.resolution === 'exile_rebel_leader') {
    removedPawnIds.push(rebelLeaderId);
    const dirInfo = input.pawnDirectory?.[rebelLeaderId];
    const archetype = inferWorldPowerArchetype(rebelFaction);
    const factionName = rebelFaction?.name ?? 'Exiled Dissidents';
    const creedLabel = rebelFaction?.creedId ? COLONY_CREED_LABELS[rebelFaction.creedId] : 'Free Frontier Cause';
    const titleByArchetype: Record<ExiledLeaderProfile['worldPowerArchetype'], string> = {
      sacred_citadel: 'Exiled Hierophant',
      spacer_enclave: 'Rogue Archon',
      feudal_kingdom: 'Pretender Lord',
      outlaw_syndicate: 'Outlaw Warlord',
    };

    exiledLeaderProfile = {
      pawnId: rebelLeaderId,
      name: dirInfo?.name ?? rebelLeaderName,
      trait: dirInfo?.trait ?? rebelFaction?.leaderTrait ?? 'Ambitious',
      age: dirInfo?.age ?? rebelFaction?.leaderAge ?? 34,
      exiledDay: day,
      formerColonyName: colonyName,
      factionName,
      ...(rebelFaction?.creedId ? { creedId: rebelFaction.creedId } : {}),
      ideologySummary: `Banished leader of ${factionName} (${creedLabel}), vowed to raise a rival frontier power against ${colonyName}.`,
      grievanceScore: clampInt(Math.max(70, rebelFaction?.grievance ?? 75), 0, 100),
      worldPowerArchetype: archetype,
      suggestedRivalFactionName: `${dirInfo?.name ?? rebelLeaderName}'s ${factionName}`,
      suggestedTitle: titleByArchetype[archetype],
      bannerMotto: 'Exiled, Never Silenced',
      initialPlayerStanding: -65,
      canReturnOnGrandWorldMap: true,
    };

    if (rebelFaction) {
      rebelFaction.memberPawnIds = rebelFaction.memberPawnIds.filter((id) => id !== rebelLeaderId);
      rebelFaction.grievance = clampInt(rebelFaction.grievance - 35, 10, 100);
      rebelFaction.radicalization = clampInt(rebelFaction.radicalization - 45, 5, 100);
      rebelFaction.armedBarricadesBuilt = false;
      if (rebelFaction.memberPawnIds.length > 0) {
        rebelFaction.leaderPawnId = rebelFaction.memberPawnIds[0];
        rebelFaction.leaderName =
          input.pawnDirectory?.[rebelFaction.leaderPawnId]?.name ?? `Successor of ${factionName}`;
      }
    }

    gov.publicLegitimacy = clampInt(gov.publicLegitimacy - 8, 5, 100);
    gov.undergroundOppositionStrength = clampInt(gov.undergroundOppositionStrength - 20, 0, 100);

    const headline = `${exiledLeaderProfile.name} Exiled Beyond the Frontier — Vows to Return Leading a Rival World Faction!`;
    const detail = `Guards escorted ${exiledLeaderProfile.name} past the outer gates. Barricades were dismantled, though intelligence warns they may return as "${exiledLeaderProfile.suggestedRivalFactionName}" on the Grand World Map.`;
    if (gov.civilWar) {
      gov.civilWar.stageNumber = 0;
      gov.civilWar.stage = 'calm';
      gov.civilWar.tension = 20;
      gov.civilWar.barricadeCoords = [];
      gov.civilWar.resolved = true;
      gov.civilWar.resolution = 'exile_rebel_leader';
      gov.civilWar.resolvedDay = day;
      gov.civilWar.summary = detail;
    }
    chronicle.push({ day, hour, severity: 'warn', category: 'diplomacy', headline, detail });
    mindFeed.push({
      day,
      hour,
      actorId: gov.rulerPawnId ?? 'colony_command',
      actorName: gov.rulerName ?? 'Colony Command',
      actorRole: 'leader_ai',
      category: 'diplomacy',
      headline,
      situation: `${exiledLeaderProfile.name} spearheaded ${factionName} insurrection.`,
      decision: 'Banish rebel leader to end street violence cleanly without execution.',
      actionTaken: `Exiled ${exiledLeaderProfile.name} and exported rival profile for Grand World Map.`,
      outcome: `Internal fighting ended; legitimacy shifted to ${gov.publicLegitimacy}/100.`,
      optionsConsidered: [
        { label: 'Exile rebel leader beyond perimeter', score: 85, chosen: true },
        { label: 'Storm barricades with live fire', score: 42, rejectedReason: 'Avoided immediate colony deaths at the risk of a future external rival' },
      ],
    });
  } else if (input.resolution === 'regime_overthrow') {
    const newRegime = inferRegimeForRebelVictory(rebelFaction, prevRegime);
    gov.formerRegime = prevRegime;
    gov.regime = newRegime;
    gov.rulerPawnId = rebelLeaderId;
    gov.rulerName = rebelLeaderName;
    gov.emergencyPowersActive = false;
    gov.dictatorshipDrift = 0;
    gov.activeDecrees = [];
    gov.taxOrRationPolicy = GOVERNMENT_REGIMES[newRegime].defaultPolicy;
    gov.publicLegitimacy = 62;
    gov.undergroundOppositionStrength = 12;
    if (rebelFaction?.creedId) {
      gov.officialCreedId = rebelFaction.creedId;
    }

    // Real skirmish injuries during capitol storming (never bloodless magic!)
    const loyalists = gov.civilWar?.loyalistPawnIds ?? input.defenseCorps?.guards.map((g) => g.pawnId) ?? [];
    if (loyalists.length > 0) {
      const injuredLoyalist = loyalists[deterministicGovInt(seed, 0, loyalists.length - 1, 'overthrow-inj')];
      casualtyReport.injuredPawnIds.push(injuredLoyalist);
      casualtyReport.defenseCorpsCasualties = 1;
    }

    for (const f of factions) {
      f.armedBarricadesBuilt = false;
      if (f.id === rebelFaction?.id) {
        f.grievance = 8;
        f.radicalization = 10;
      } else {
        f.grievance = clampInt(f.grievance + 18, 0, 75);
      }
    }

    const creedNote = rebelFaction?.creedId
      ? ` and consecrated ${COLONY_CREED_LABELS[rebelFaction.creedId]} as colony creed`
      : '';
    const headline = `REGIME OVERTHROWN! ${rebelLeaderName} Triumphs & Proclaims ${GOVERNMENT_REGIMES[newRegime].name}!`;
    const detail = `Rebels toppled the ${GOVERNMENT_REGIMES[prevRegime].name}, installed ${rebelLeaderName} as ${GOVERNMENT_REGIMES[newRegime].rulerTitle}${creedNote}, and abolished prior decrees.`;
    if (gov.civilWar) {
      gov.civilWar.stageNumber = 0;
      gov.civilWar.stage = 'calm';
      gov.civilWar.tension = 18;
      gov.civilWar.barricadeCoords = [];
      gov.civilWar.resolved = true;
      gov.civilWar.resolution = 'regime_overthrow';
      gov.civilWar.resolvedDay = day;
      gov.civilWar.summary = detail;
    }
    chronicle.push({ day, hour, severity: 'danger', category: 'diplomacy', headline, detail });
    mindFeed.push({
      day,
      hour,
      actorId: rebelLeaderId,
      actorName: rebelLeaderName,
      actorRole: 'leader_ai',
      category: 'diplomacy',
      headline,
      situation: `Insurgent faction ${rebelFaction?.name ?? 'Rebels'} broke through loyalist defenses.`,
      decision: `Overthrow ${GOVERNMENT_REGIMES[prevRegime].name} and establish ${GOVERNMENT_REGIMES[newRegime].name}.`,
      actionTaken: `Installed ${rebelLeaderName} as ruler and reformed state charter.`,
      outcome: `New regime legitimacy initialized at ${gov.publicLegitimacy}/100; ${casualtyReport.injuredPawnIds.length} defender wounded.`,
      optionsConsidered: [
        { label: `Proclaim ${GOVERNMENT_REGIMES[newRegime].name}`, score: 95, chosen: true },
      ],
    });
  } else {
    // 'armed_suppression' — real injury/casualty risk & heavy legitimacy cost!
    const rebelPool =
      rebelFaction && rebelFaction.memberPawnIds.length > 0
        ? [...rebelFaction.memberPawnIds]
        : gov.civilWar?.rebelPawnIds ?? [];
    const defenderPool =
      input.defenseCorps && input.defenseCorps.guards.length > 0
        ? input.defenseCorps.guards.map((g) => g.pawnId)
        : gov.civilWar?.loyalistPawnIds ?? [];

    // Deterministic real combat casualties: at least 1 injured rebel, plus deterministic fatality risk
    // and real defender injury risk so suppression is never free or bloodless!
    const readiness = input.defenseCorps?.readinessScore ?? 55;
    if (rebelPool.length > 0) {
      const rebelInjuredCount = Math.max(1, Math.min(rebelPool.length, Math.ceil(rebelPool.length * 0.5)));
      for (let i = 0; i < rebelInjuredCount; i++) {
        casualtyReport.injuredPawnIds.push(rebelPool[i]);
      }
      // Fatal casualty risk on armed barricades (higher when revolt is large or barricades fortified)
      const fatalityRoll = deterministicGovFloat(seed, 'suppression-rebel-fatal');
      if (rebelPool.length >= 2 && (fatalityRoll < 0.72 || barricadesCount >= 2)) {
        const fallenId = rebelPool[rebelPool.length - 1];
        if (!casualtyReport.fallenPawnIds.includes(fallenId)) {
          casualtyReport.fallenPawnIds.push(fallenId);
          casualtyReport.injuredPawnIds = casualtyReport.injuredPawnIds.filter((id) => id !== fallenId);
          const pInfo = input.pawnDirectory?.[fallenId];
          const barCoord = gov.civilWar?.barricadeCoords[0] ?? { x: 16, y: 14 };
          casualtyReport.unburiedBodiesCreated.push({
            id: fallenId,
            name: pInfo?.name ?? `Fallen Rebel ${fallenId}`,
            x: pInfo?.x ?? barCoord.x,
            y: pInfo?.y ?? barCoord.y,
            diedDay: day,
            isColonist: true,
            buried: false,
            causeOfDeath: 'Fell during armed civil-war suppression at the barricades',
            roleOrTitle: rebelFaction?.name ?? 'Insurgent',
          });
        }
      }
      casualtyReport.rebelCasualties =
        casualtyReport.injuredPawnIds.filter((id) => rebelPool.includes(id)).length +
        casualtyReport.fallenPawnIds.filter((id) => rebelPool.includes(id)).length;
    }

    if (defenderPool.length > 0) {
      const defRisk = deterministicGovFloat(seed, 'suppression-defender-injury');
      if (defRisk < clamp(0.85 - readiness * 0.003, 0.35, 0.85)) {
        const woundedGuard =
          defenderPool[deterministicGovInt(seed, 0, defenderPool.length - 1, 'wounded-guard')];
        if (
          !casualtyReport.injuredPawnIds.includes(woundedGuard) &&
          !casualtyReport.fallenPawnIds.includes(woundedGuard)
        ) {
          casualtyReport.injuredPawnIds.push(woundedGuard);
          casualtyReport.defenseCorpsCasualties += 1;
        }
      }
    }

    // Heavy legitimacy cost + authoritarian drift shock
    gov.publicLegitimacy = clampInt(gov.publicLegitimacy - 28, 5, 100);
    if (gov.regime !== 'authoritarian_dictatorship') {
      gov.dictatorshipDrift = clampInt(gov.dictatorshipDrift + 18, 0, 100);
    }
    gov.undergroundOppositionStrength = clampInt(gov.undergroundOppositionStrength + 15, 0, 100);

    for (const f of factions) {
      f.armedBarricadesBuilt = false;
      f.memberPawnIds = f.memberPawnIds.filter((id) => !casualtyReport.fallenPawnIds.includes(id));
      if (f.id === rebelFaction?.id) {
        f.radicalization = clampInt(f.radicalization - 35, 15, 100);
        f.grievance = clampInt(f.grievance + 10, 0, 100);
      }
    }

    const headline = `Armed Suppression Quells Revolt — ${casualtyReport.injuredPawnIds.length} Wounded, ${casualtyReport.fallenPawnIds.length} Fallen (Legitimacy ${gov.publicLegitimacy}/100)`;
    const detail = `Military Defense Corps stormed ${barricadesCount} rebel barricades. Order was restored by force at severe human and political cost (Legitimacy -28).`;
    if (gov.civilWar) {
      gov.civilWar.stageNumber = 0;
      gov.civilWar.stage = 'calm';
      gov.civilWar.tension = 22;
      gov.civilWar.barricadeCoords = [];
      gov.civilWar.resolved = true;
      gov.civilWar.resolution = 'armed_suppression';
      gov.civilWar.resolvedDay = day;
      gov.civilWar.summary = detail;
    }
    chronicle.push({ day, hour, severity: 'danger', category: 'defense', headline, detail });
    mindFeed.push({
      day,
      hour,
      actorId: input.defenseCorps?.captainPawnId ?? gov.rulerPawnId ?? 'guard_corps',
      actorName: input.defenseCorps?.captainName ?? gov.rulerName ?? 'Defense Corps',
      actorRole: 'specialist',
      category: 'defense',
      headline,
      situation: `Armed rebels refused to yield ${barricadesCount} barricades.`,
      decision: 'Order Military Defense Corps to suppress revolt by force.',
      actionTaken: `Cleared barricades (${casualtyReport.injuredPawnIds.length} injured needing bed rescue, ${casualtyReport.fallenPawnIds.length} fallen needing burial).`,
      outcome: `Heavy legitimacy shock (-28 -> ${gov.publicLegitimacy}/100); medical rescue & burial teams required.`,
      optionsConsidered: [
        { label: 'Execute armed suppression assault', score: 74, chosen: true },
        { label: 'Grant Charter of Tolerance', score: 68, rejectedReason: 'Incumbent regime refused constitutional concessions' },
      ],
    });
  }

  return {
    government: gov,
    factions,
    resolution: input.resolution,
    exiledLeaderProfile,
    removedPawnIds,
    casualtyReport,
    newRegime: gov.regime,
    newRulerPawnId: gov.rulerPawnId,
    newCreedId: gov.officialCreedId,
    chronicle,
    mindFeed,
  };
}

// ============================================================================
// Aggregate Module State & Compact < 5 KB Serialization
// ============================================================================

export interface GovernmentCivilWarState {
  version: 1;
  government: GovernmentState;
  factions: InternalFaction[];
  defenseCorps: MilitaryDefenseCorpsState;
  rescueTasks: PhysicalRescueTask[];
  prisonBlueprint: PrisonCellBlueprint | null;
  unburiedBodies: UnburiedBodyRecord[];
  burialTasks: CorpseBurialTask[];
  exiledLeaders: ExiledLeaderProfile[];
  chronicle: ChronicleDispatch[];
  mindFeed: MindFeedHeadline[];
}

export function createInitialGovernmentCivilWarState(
  options?: {
    regime?: GovernmentRegimeId;
    rulerPawnId?: string | null;
    rulerName?: string | null;
    officialCreedId?: ColonyCreedId;
    day?: number;
  }
): GovernmentCivilWarState {
  const day = Math.max(1, Math.floor(options?.day ?? 1));
  return {
    version: 1,
    government: createInitialGovernmentState({
      regime: options?.regime ?? 'communal_collective',
      rulerPawnId: options?.rulerPawnId ?? null,
      rulerName: options?.rulerName ?? null,
      officialCreedId: options?.officialCreedId ?? 'church_of_dawn',
      lastStepDay: day,
    }),
    factions: [],
    defenseCorps: {
      captainPawnId: null,
      captainName: null,
      targetGuardCount: 0,
      totalPopulation: 0,
      guards: [],
      alertMode: 'peacetime_patrol',
      readinessScore: 0,
      lastUpdatedDay: day,
    },
    rescueTasks: [],
    prisonBlueprint: null,
    unburiedBodies: [],
    burialTasks: [],
    exiledLeaders: [],
    chronicle: [],
    mindFeed: [],
  };
}

function truncateText(text: string, maxLen: number): string {
  if (text.length <= maxLen) return text;
  return `${text.slice(0, Math.max(0, maxLen - 1))}…`;
}

interface CompactGovCivilWarWire {
  v: 1;
  g: {
    r: GovernmentRegimeId;
    rp: string | null;
    rn: string | null;
    ep: 0 | 1;
    dd: number;
    pl: number;
    tp: TaxOrRationPolicy;
    oc: ColonyCreedId;
    sp: number;
    uo: number;
    sd: number | null;
    fr: GovernmentRegimeId | null;
    ld: number;
    ad: Array<{ id: string; t: string; d: number; lp: number; mp: number }>;
    cw: {
      id: string;
      c: CivilWarState['cause'];
      sn: ConflictStageNumber;
      tn: number;
      ifId: string;
      rfId: string;
      rlId: string;
      rlN: string;
      rpIds: string[];
      lpIds: string[];
      bc: Array<[number, number]>;
      dm: string[];
      sd: number;
      ed: number | null;
      rs: 0 | 1;
      rl: CivilWarResolution | null;
      rd: number | null;
      sm: string;
    } | null;
  };
  f: Array<{
    id: string;
    n: string;
    k: InternalFactionKind;
    cr?: ColonyCreedId;
    dr?: GovernmentRegimeId;
    lp: string;
    ln: string;
    lt?: string;
    la?: number;
    m: string[];
    gv: number;
    rd: number;
    dm: string;
    dk: InternalFaction['demandKind'];
    ab: 0 | 1;
  }>;
  dc: {
    cp: string | null;
    cn: string | null;
    tg: number;
    tp: number;
    am: DefenseAlertMode;
    rs: number;
    ld: number;
    gs: Array<[string, string, 0 | 1, number, DefensePostKind, string]>;
  };
  rt: Array<{
    id: string;
    p: string;
    pn: string;
    r: string;
    rn: string;
    dr: 0 | 1;
    b: string;
    bk: MedicalBedKind;
    bx: number;
    by: number;
    ph: RescueTaskPhase;
    cp: string | null;
    ib: 0 | 1;
    mr: number;
    br: number;
    td: 0 | 1;
    tq: number;
    sm: number;
    sd: number;
    ld: number | null;
  }>;
  pb: {
    id: string;
    ox: number;
    oy: number;
    wm: 'wood' | 'stone';
    bt: number; // bitmask of built tiles (13 bits)
    cd: number;
    ff: 0 | 1;
    sw: number;
    ss: number;
  } | null;
  ub: Array<[string, string, number, number, number, 0 | 1, 0 | 1, number?, number?, number?]>;
  bt: Array<{
    id: string;
    b: string;
    bn: string;
    ic: 0 | 1;
    br: string;
    brn: string;
    rl: string;
    gx: number;
    gy: number;
    gm: 'stone' | 'wood';
    cp: 0 | 1;
    wd: number;
    gb: 0 | 1;
    cb: string | null;
    ph: BurialPhase;
    sd: number;
    cd: number | null;
  }>;
  ex: Array<{
    id: string;
    n: string;
    tr: string;
    ag: number;
    ed: number;
    fc: string;
    fn: string;
    cr?: ColonyCreedId;
    gv: number;
    wa: ExiledLeaderProfile['worldPowerArchetype'];
    rn: string;
    tt: string;
    st: number;
  }>;
  ch: Array<[number, number, GovEventSeverity, AiThoughtCategory, string]>;
}

/**
 * Serializes the complete Wave 44 state into compact JSON strictly < 5 KB
 * (enforced <= GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES = 4,900 bytes via progressive pruning).
 */
export function serializeGovernmentCivilWarState(state: GovernmentCivilWarState): string {
  const buildWire = (
    maxChronicle: number,
    maxFactions: number,
    maxBodies: number,
    maxExiled: number,
    maxHeadlineLen: number,
    maxRescueTasks = 6,
    maxBurialTasks = 6,
    maxGuards = 8
  ): CompactGovCivilWarWire => {
    const g = state.government;
    const cw = g.civilWar;

    let pb: CompactGovCivilWarWire['pb'] = null;
    if (state.prisonBlueprint) {
      let bitmask = 0;
      state.prisonBlueprint.tiles.forEach((t, idx) => {
        if (t.built && idx < 20) bitmask |= 1 << idx;
      });
      pb = {
        id: truncateText(state.prisonBlueprint.id, 32),
        ox: state.prisonBlueprint.originX,
        oy: state.prisonBlueprint.originY,
        wm: state.prisonBlueprint.wallMaterial,
        bt: bitmask,
        cd: state.prisonBlueprint.createdDay,
        ff: state.prisonBlueprint.fullyFunded ? 1 : 0,
        sw: state.prisonBlueprint.shortfall.wood,
        ss: state.prisonBlueprint.shortfall.stone,
      };
    }

    return {
      v: 1,
      g: {
        r: g.regime,
        rp: g.rulerPawnId,
        rn: g.rulerName ? truncateText(g.rulerName, 24) : null,
        ep: g.emergencyPowersActive ? 1 : 0,
        dd: clampInt(g.dictatorshipDrift, 0, 100),
        pl: clampInt(g.publicLegitimacy, 0, 100),
        tp: g.taxOrRationPolicy,
        oc: g.officialCreedId,
        sp: g.secretPolicePurgeCount,
        uo: clampInt(g.undergroundOppositionStrength, 0, 100),
        sd: g.seizedPowerDay,
        fr: g.formerRegime,
        ld: g.lastStepDay,
        ad: g.activeDecrees.slice(0, MAX_ACTIVE_DECREES).map((d) => ({
          id: truncateText(d.id, 28),
          t: truncateText(d.title, 34),
          d: d.issuedDay,
          lp: d.loyaltyPurgeIntensity,
          mp: d.moodPenalty,
        })),
        cw: cw
          ? {
              id: truncateText(cw.id, 32),
              c: cw.cause,
              sn: cw.stageNumber,
              tn: clampInt(cw.tension, 0, 100),
              ifId: truncateText(cw.incumbentFactionId, 24),
              rfId: truncateText(cw.rebelFactionId, 24),
              rlId: truncateText(cw.rebelLeaderPawnId, 24),
              rlN: truncateText(cw.rebelLeaderName, 24),
              rpIds: cw.rebelPawnIds.slice(0, 10),
              lpIds: cw.loyalistPawnIds.slice(0, 10),
              bc: cw.barricadeCoords.slice(0, 4).map((c) => [c.x, c.y]),
              dm: cw.activeDemands.slice(0, 2).map((d) => truncateText(d, 56)),
              sd: cw.startedDay,
              ed: cw.escalatedToCivilWarDay,
              rs: cw.resolved ? 1 : 0,
              rl: cw.resolution,
              rd: cw.resolvedDay,
              sm: truncateText(cw.summary, maxHeadlineLen),
            }
          : null,
      },
      f: state.factions.slice(0, maxFactions).map((f) => ({
        id: truncateText(f.id, 24),
        n: truncateText(f.name, 28),
        k: f.kind,
        ...(f.creedId ? { cr: f.creedId } : {}),
        ...(f.desiredRegime ? { dr: f.desiredRegime } : {}),
        lp: truncateText(f.leaderPawnId, 20),
        ln: truncateText(f.leaderName, 20),
        ...(f.leaderTrait ? { lt: truncateText(f.leaderTrait, 16) } : {}),
        ...(typeof f.leaderAge === 'number' ? { la: f.leaderAge } : {}),
        m: f.memberPawnIds.slice(0, 10),
        gv: clampInt(f.grievance, 0, 100),
        rd: clampInt(f.radicalization, 0, 100),
        dm: truncateText(f.demand, 48),
        dk: f.demandKind,
        ab: f.armedBarricadesBuilt ? 1 : 0,
      })),
      dc: {
        cp: state.defenseCorps.captainPawnId,
        cn: state.defenseCorps.captainName ? truncateText(state.defenseCorps.captainName, 24) : null,
        tg: state.defenseCorps.targetGuardCount,
        tp: state.defenseCorps.totalPopulation,
        am: state.defenseCorps.alertMode,
        rs: state.defenseCorps.readinessScore,
        ld: state.defenseCorps.lastUpdatedDay,
        gs: state.defenseCorps.guards
          .slice(0, maxGuards)
          .map((gd) => [
            gd.pawnId,
            truncateText(gd.pawnName, 20),
            gd.rank === 'captain_of_the_guard' ? 1 : 0,
            Math.round(gd.combatScore),
            gd.postKind,
            truncateText(gd.postLabel, 24),
          ]),
      },
      rt: state.rescueTasks
        .filter((t) => t.phase !== 'healed_discharged')
        .slice(0, maxRescueTasks)
        .map((t) => ({
          id: truncateText(t.id, 28),
          p: t.patientId,
          pn: truncateText(t.patientName, 18),
          r: t.rescuerId,
          rn: truncateText(t.rescuerName, 18),
          dr: t.rescuerWasDoctor ? 1 : 0,
          b: t.bedId,
          bk: t.bedKind,
          bx: t.bedX,
          by: t.bedY,
          ph: t.phase,
          cp: t.carryingPawnId,
          ib: t.inBedForRecovery ? 1 : 0,
          mr: t.mandatoryBedRestDays,
          br: t.bedRestDaysRemaining,
          td: t.tended ? 1 : 0,
          tq: t.tendedQuality,
          sm: t.stepsMoved,
          sd: t.startedDay,
          ld: t.laidInBedDay,
        })),
      pb,
      ub: state.unburiedBodies
        .slice(-maxBodies)
        .map((b): CompactGovCivilWarWire['ub'][number] =>
          b.buried && b.graveX != null && b.graveY != null
            ? [
                b.id,
                truncateText(b.name, 18),
                b.x,
                b.y,
                b.diedDay,
                b.isColonist ? 1 : 0,
                1,
                b.graveX,
                b.graveY,
                b.buriedDay ?? b.diedDay,
              ]
            : [
                b.id,
                truncateText(b.name, 18),
                b.x,
                b.y,
                b.diedDay,
                b.isColonist ? 1 : 0,
                b.buried ? 1 : 0,
              ]
        ),
      bt: state.burialTasks
        .filter((t) => t.phase !== 'buried')
        .slice(0, maxBurialTasks)
        .map((t) => ({
          id: truncateText(t.id, 28),
          b: t.bodyId,
          bn: truncateText(t.bodyName, 18),
          ic: t.isColonist ? 1 : 0,
          br: t.bearerId,
          brn: truncateText(t.bearerName, 18),
          rl: truncateText(t.bearerRole, 14),
          gx: t.graveX,
          gy: t.graveY,
          gm: t.graveMaterial,
          cp: t.graveCostPaid ? 1 : 0,
          wd: t.graveWorkDone,
          gb: t.graveBuilt ? 1 : 0,
          cb: t.carryingBodyId,
          ph: t.phase,
          sd: t.startedDay,
          cd: t.completedDay,
        })),
      ex: state.exiledLeaders.slice(-maxExiled).map((e) => ({
        id: truncateText(e.pawnId, 20),
        n: truncateText(e.name, 20),
        tr: truncateText(e.trait, 16),
        ag: e.age,
        ed: e.exiledDay,
        fc: truncateText(e.formerColonyName, 22),
        fn: truncateText(e.factionName, 24),
        ...(e.creedId ? { cr: e.creedId } : {}),
        gv: e.grievanceScore,
        wa: e.worldPowerArchetype,
        rn: truncateText(e.suggestedRivalFactionName, 28),
        tt: truncateText(e.suggestedTitle, 20),
        st: e.initialPlayerStanding,
      })),
      ch: state.chronicle
        .slice(-maxChronicle)
        .map((c) => [c.day, c.hour, c.severity, c.category, truncateText(c.headline, maxHeadlineLen)]),
    };
  };

  let maxChronicle = Math.min(MAX_CHRONICLE_LOG, state.chronicle.length);
  let maxFactions = Math.min(6, state.factions.length);
  let maxBodies = Math.min(12, state.unburiedBodies.length);
  let maxExiled = Math.min(MAX_EXILED_LEADERS, state.exiledLeaders.length);
  let maxHeadlineLen = 84;
  let maxRescueTasks = 6;
  let maxBurialTasks = 6;
  let maxGuards = 8;

  let json = JSON.stringify(
    buildWire(
      maxChronicle,
      maxFactions,
      maxBodies,
      maxExiled,
      maxHeadlineLen,
      maxRescueTasks,
      maxBurialTasks,
      maxGuards
    )
  );

  // Progressively trim non-critical log tail if over budget until strictly <= 4,900 bytes.
  while (utf8ByteLength(json) > GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES && maxChronicle > 2) {
    maxChronicle = Math.max(2, maxChronicle - 2);
    json = JSON.stringify(
      buildWire(maxChronicle, maxFactions, maxBodies, maxExiled, maxHeadlineLen, maxRescueTasks, maxBurialTasks, maxGuards)
    );
  }
  while (utf8ByteLength(json) > GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES && maxBodies > 4) {
    maxBodies = Math.max(4, maxBodies - 2);
    json = JSON.stringify(
      buildWire(maxChronicle, maxFactions, maxBodies, maxExiled, maxHeadlineLen, maxRescueTasks, maxBurialTasks, maxGuards)
    );
  }
  while (utf8ByteLength(json) > GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES && maxExiled > 2) {
    maxExiled = Math.max(2, maxExiled - 1);
    json = JSON.stringify(
      buildWire(maxChronicle, maxFactions, maxBodies, maxExiled, maxHeadlineLen, maxRescueTasks, maxBurialTasks, maxGuards)
    );
  }
  while (utf8ByteLength(json) > GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES && (maxRescueTasks > 2 || maxBurialTasks > 2)) {
    maxRescueTasks = Math.max(2, maxRescueTasks - 1);
    maxBurialTasks = Math.max(2, maxBurialTasks - 1);
    json = JSON.stringify(
      buildWire(maxChronicle, maxFactions, maxBodies, maxExiled, maxHeadlineLen, maxRescueTasks, maxBurialTasks, maxGuards)
    );
  }
  while (utf8ByteLength(json) > GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES && maxHeadlineLen > 36) {
    maxHeadlineLen = Math.max(36, maxHeadlineLen - 12);
    json = JSON.stringify(
      buildWire(maxChronicle, maxFactions, maxBodies, maxExiled, maxHeadlineLen, maxRescueTasks, maxBurialTasks, maxGuards)
    );
  }
  if (utf8ByteLength(json) > GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES) {
    json = JSON.stringify(
      buildWire(0, Math.min(3, maxFactions), Math.min(3, maxBodies), Math.min(2, maxExiled), 36, 2, 2, 4)
    );
  }

  return json;
}

/**
 * Restores a serialized Wave 44 state safely (with corruption fallback to clean initial state).
 */
export function deserializeGovernmentCivilWarState(raw: string): GovernmentCivilWarState {
  try {
    const parsed = JSON.parse(raw) as Partial<CompactGovCivilWarWire>;
    if (!parsed || parsed.v !== 1 || !parsed.g) {
      return createInitialGovernmentCivilWarState();
    }
    const g = parsed.g;
    const regime: GovernmentRegimeId = GOVERNMENT_REGIME_IDS.includes(g.r)
      ? g.r
      : 'communal_collective';

    const civilWar: CivilWarState | null = g.cw
      ? {
          id: g.cw.id,
          cause: g.cw.c,
          stageNumber: clampInt(g.cw.sn, 0, 3) as ConflictStageNumber,
          stage: CONFLICT_STAGE_BY_LEVEL[clampInt(g.cw.sn, 0, 3) as ConflictStageNumber],
          tension: clampInt(g.cw.tn, 0, 100),
          incumbentFactionId: g.cw.ifId,
          rebelFactionId: g.cw.rfId,
          rebelLeaderPawnId: g.cw.rlId,
          rebelLeaderName: g.cw.rlN,
          rebelPawnIds: Array.isArray(g.cw.rpIds) ? [...g.cw.rpIds] : [],
          loyalistPawnIds: Array.isArray(g.cw.lpIds) ? [...g.cw.lpIds] : [],
          barricadeCoords: Array.isArray(g.cw.bc)
            ? g.cw.bc.map(([x, y]) => ({ x, y }))
            : [],
          activeDemands: Array.isArray(g.cw.dm) ? [...g.cw.dm] : [],
          startedDay: g.cw.sd,
          escalatedToCivilWarDay: g.cw.ed,
          resolved: g.cw.rs === 1,
          resolution: g.cw.rl,
          resolvedDay: g.cw.rd,
          summary: g.cw.sm,
        }
      : null;

    const government: GovernmentState = {
      regime,
      rulerPawnId: g.rp ?? null,
      rulerName: g.rn ?? null,
      emergencyPowersActive: g.ep === 1,
      dictatorshipDrift: clampInt(g.dd ?? 0, 0, 100),
      publicLegitimacy: clampInt(g.pl ?? 70, 0, 100),
      taxOrRationPolicy: g.tp ?? GOVERNMENT_REGIMES[regime].defaultPolicy,
      civilWar,
      officialCreedId: g.oc ?? 'church_of_dawn',
      activeDecrees: Array.isArray(g.ad)
        ? g.ad.map((d) => ({
            id: d.id,
            title: d.t,
            issuedDay: d.d,
            loyaltyPurgeIntensity: d.lp,
            moodPenalty: d.mp,
            summary: d.t,
          }))
        : [],
      secretPolicePurgeCount: g.sp ?? 0,
      undergroundOppositionStrength: clampInt(g.uo ?? 0, 0, 100),
      seizedPowerDay: g.sd ?? null,
      formerRegime: g.fr ?? null,
      lastStepDay: g.ld ?? 1,
    };

    const factions: InternalFaction[] = Array.isArray(parsed.f)
      ? parsed.f.map((f) => ({
          id: f.id,
          name: f.n,
          kind: f.k,
          ...(f.cr ? { creedId: f.cr } : {}),
          ...(f.dr ? { desiredRegime: f.dr } : {}),
          leaderPawnId: f.lp,
          leaderName: f.ln,
          ...(f.lt ? { leaderTrait: f.lt } : {}),
          ...(typeof f.la === 'number' ? { leaderAge: f.la } : {}),
          memberPawnIds: Array.isArray(f.m) ? [...f.m] : [],
          grievance: clampInt(f.gv, 0, 100),
          radicalization: clampInt(f.rd, 0, 100),
          demand: f.dm,
          demandKind: f.dk,
          armedBarricadesBuilt: f.ab === 1,
        }))
      : [];

    const dc = parsed.dc;
    const defenseCorps: MilitaryDefenseCorpsState = dc
      ? {
          captainPawnId: dc.cp,
          captainName: dc.cn,
          targetGuardCount: dc.tg,
          totalPopulation: dc.tp,
          alertMode: dc.am,
          readinessScore: dc.rs,
          lastUpdatedDay: dc.ld,
          guards: Array.isArray(dc.gs)
            ? dc.gs.map(([pawnId, pawnName, isCap, combatScore, postKind, postLabel]) => ({
                pawnId,
                pawnName,
                rank: isCap === 1 ? 'captain_of_the_guard' : 'military_defender',
                combatScore,
                postId: null,
                postKind,
                postLabel,
                dutyOrder: `Assigned to ${postLabel}.`,
                alertMode: dc.am,
                responsePriority: 1,
              }))
            : [],
        }
      : createInitialGovernmentCivilWarState().defenseCorps;

    const rescueTasks: PhysicalRescueTask[] = Array.isArray(parsed.rt)
      ? parsed.rt.map((t) => ({
          id: t.id,
          patientId: t.p,
          patientName: t.pn,
          rescuerId: t.r,
          rescuerName: t.rn,
          rescuerWasDoctor: t.dr === 1,
          bedId: t.b,
          bedKind: t.bk,
          bedX: t.bx,
          bedY: t.by,
          phase: t.ph,
          carryingPawnId: t.cp,
          inBedForRecovery: t.ib === 1,
          mandatoryBedRestDays: t.mr,
          bedRestDaysRemaining: t.br,
          tended: t.td === 1,
          tendedQuality: t.tq,
          stepsMoved: t.sm,
          startedDay: t.sd,
          laidInBedDay: t.ld,
        }))
      : [];

    let prisonBlueprint: PrisonCellBlueprint | null = null;
    if (parsed.pb) {
      const rebuilt = buildPrisonCellBlueprint(
        parsed.pb.ox,
        parsed.pb.oy,
        parsed.pb.wm,
        { wood: parsed.pb.ff ? 200 : 0, stone: parsed.pb.ff ? 200 : 0 },
        parsed.pb.cd
      );
      rebuilt.id = parsed.pb.id;
      rebuilt.fullyFunded = parsed.pb.ff === 1;
      rebuilt.shortfall = { wood: parsed.pb.sw, stone: parsed.pb.ss };
      rebuilt.tiles.forEach((tile, idx) => {
        tile.built = Boolean(parsed.pb!.bt & (1 << idx));
      });
      prisonBlueprint = rebuilt;
    }

    const unburiedBodies: UnburiedBodyRecord[] = Array.isArray(parsed.ub)
      ? parsed.ub.map((row) => ({
          id: row[0],
          name: row[1],
          x: row[2],
          y: row[3],
          diedDay: row[4],
          isColonist: row[5] === 1,
          buried: row[6] === 1,
          ...(typeof row[7] === 'number' ? { graveX: row[7] } : {}),
          ...(typeof row[8] === 'number' ? { graveY: row[8] } : {}),
          ...(typeof row[9] === 'number' ? { buriedDay: row[9] } : {}),
        }))
      : [];

    const burialTasks: CorpseBurialTask[] = Array.isArray(parsed.bt)
      ? parsed.bt.map((t) => {
          const unit =
            t.gm === 'stone'
              ? STRUCTURE_UNIT_COSTS.stone_grave
              : STRUCTURE_UNIT_COSTS.timber_grave;
          return {
            id: t.id,
            bodyId: t.b,
            bodyName: t.bn,
            isColonist: t.ic === 1,
            bearerId: t.br,
            bearerName: t.brn,
            bearerRole: t.rl,
            graveX: t.gx,
            graveY: t.gy,
            graveMaterial: t.gm,
            graveCost: { stone: unit.stone, wood: unit.wood },
            graveCostPaid: t.cp === 1,
            graveWorkRequired: unit.work,
            graveWorkDone: t.wd,
            graveBuilt: t.gb === 1,
            carryingBodyId: t.cb,
            phase: t.ph,
            stepsMoved: 0,
            startedDay: t.sd,
            completedDay: t.cd,
            epitaph: null,
          };
        })
      : [];

    const exiledLeaders: ExiledLeaderProfile[] = Array.isArray(parsed.ex)
      ? parsed.ex.map((e) => ({
          pawnId: e.id,
          name: e.n,
          trait: e.tr,
          age: e.ag,
          exiledDay: e.ed,
          formerColonyName: e.fc,
          factionName: e.fn,
          ...(e.cr ? { creedId: e.cr } : {}),
          ideologySummary: `Exiled leader of ${e.fn}, returning as ${e.rn}.`,
          grievanceScore: e.gv,
          worldPowerArchetype: e.wa,
          suggestedRivalFactionName: e.rn,
          suggestedTitle: e.tt,
          bannerMotto: 'Exiled, Never Silenced',
          initialPlayerStanding: e.st,
          canReturnOnGrandWorldMap: true,
        }))
      : [];

    const chronicle: ChronicleDispatch[] = Array.isArray(parsed.ch)
      ? parsed.ch.map(([day, hour, severity, category, headline]) => ({
          day,
          hour,
          severity,
          category,
          headline,
          detail: headline,
        }))
      : [];

    const mindFeed: MindFeedHeadline[] = chronicle.slice(-MAX_MIND_FEED_HEADLINES).map((c) => ({
      day: c.day,
      hour: c.hour,
      actorId: government.rulerPawnId ?? 'colony_steward',
      actorName: government.rulerName ?? 'Colony Steward',
      actorRole: 'leader_ai',
      category: c.category,
      headline: c.headline,
      situation: c.headline,
      decision: c.headline,
      actionTaken: c.detail,
      optionsConsidered: [{ label: c.headline, score: 85, chosen: true }],
    }));

    return {
      version: 1,
      government,
      factions,
      defenseCorps,
      rescueTasks,
      prisonBlueprint,
      unburiedBodies,
      burialTasks,
      exiledLeaders,
      chronicle,
      mindFeed,
    };
  } catch {
    return createInitialGovernmentCivilWarState();
  }
}
