import { stockDeliveryChoice } from './stockDelivery';
import { nextForemanReviewAt, takePlayerOrder } from './jobForeman';
import { issue, jobInfo, placeBatch, workshop, workshopChoice, type Product } from './workshop';
import { cropOf, cropPlan, crops, ediblePlant, fieldSoil } from '../fieldCrops';
import { canWorkHere, routeToWork, workSite } from './fieldSense';
import { weighShiftPlan } from './mobilePlan';
import { weighVacancy } from './succession';
import { canHeatStove } from './powerPlan';
import {
  activeCookReservations,
  autoSurplusDish,
  BULK_COOK_BATCH,
  canBulkCookAtStove,
  kitchenPlan,
  mealTarget,
  recipes,
  storyCook,
} from '../recipes';
import { deskStatus, researchOnly, scholarsDesk } from './scholar';
import { quarryRoute } from './quarry';
import { availableWeaponOrder, startWeaponOrder } from './weaponOrders';
import { clothStock, sewingLabel, startTailoring, tailoringOrder, warmth } from '../character/wardrobe';
import { unburiedResident, startBurial } from './burial';
import { petBreak, startGame } from './company';
import { planForage } from './forage';
import { provisionPriority, beginProvision } from './provisions';
import { handsFreeActive } from './living';
import { shiftBonus } from './deliberation';
import { simulationRandom } from '../simulation';
import { diningSpots } from './projectSites';
import { mealHeld, wallReserved } from '../story/campLife';
import { activeMedic, dispatch, findBackupMedic, rankCare, recovering, urgentPatient } from './rescue';
import { projectOnHold } from './projectWork';
import { hasStorage } from '../zones';
import { readyToHarvest } from '../harvest';
import { planRest, restJobLabel } from '../character/rest';
import { isAtCamp } from '../character/journey';
import { getColonyIndex, getRoomAt, isTileEnclosed } from '../colonyIndex';
import { ROLE_LABELS, STRUCTURES, TECH_TREE } from '../constants';
import { getAmbientTemperature, getStationRoomWorkModifiers } from '../engine';
import { canColonyReach, findPath, isTileWalkable } from '../pathfinding';
import { getRelation } from '../social/social';
import { findCompanion } from '../social/bonds';
import { getActiveEdictModifiers } from '../social/societyLegacy16';
import {
  getEffectiveFestivalWorkMultiplier,
  isColonyFestivalDay,
} from '../social/civicPolitics16';
import { findSocialVenueTile } from './roomDynamics';
import {
  BodyPartSlot,
  DecisionTraceEntry,
  GameState,
  GroundItem,
  Pawn,
  PawnJob,
  PawnMemory,
  RoleType,
  SkillKey,
  Tile,
} from '../types';

function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function isDefenseOrPerimeterStructure(type: string | undefined): boolean {
  if (!type) return false;
  const def = STRUCTURES[type as keyof typeof STRUCTURES];
  if (def?.category === 'defense') return true;
  return type === 'wood_wall' || type === 'stone_wall' || type === 'door';
}

function isCriticalCampStructure(type: string | undefined): boolean {
  if (!type) return false;
  if (isDefenseOrPerimeterStructure(type)) return true;
  const def = STRUCTURES[type as keyof typeof STRUCTURES];
  if (def?.category === 'power') return true;
  return (
    type === 'solar_panel' ||
    type === 'battery' ||
    type === 'ship_reactor' ||
    type === 'ship_beam' ||
    type === 'ship_engine' ||
    type === 'ship_ai_core' ||
    type === 'ship_casket'
  );
}

const HYGIENE_CRITICAL_FIXTURES = new Set<string>(['med_bed', 'stove', 'bed', 'table']);

interface FilthPriorityInfo {
  filthLevel: number;
  isIndoor: boolean;
  roomKind: string | null;
  nearHygieneFixture: boolean;
  isVitalRoom: boolean;
  priorityTier: number;
  urgencyBoost: number;
  zoneLabel: string;
}

function isNearFixtureMatch(
  state: GameState,
  tx: number,
  ty: number,
  matcher: (st: string) => boolean
): boolean {
  const minY = Math.max(0, ty - 2);
  const maxY = Math.min(state.height - 1, ty + 2);
  const minX = Math.max(0, tx - 2);
  const maxX = Math.min(state.width - 1, tx + 2);
  for (let y = minY; y <= maxY; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = minX; x <= maxX; x++) {
      const st = row[x]?.structure?.type;
      if (st && matcher(st)) return true;
    }
  }
  return false;
}

function classifyFilthTile(state: GameState, t: Tile): FilthPriorityInfo {
  const filthLevel = Math.max(0, t.filth ?? 0);
  const room = getRoomAt(state, t.x, t.y);
  const isIndoor = room !== null;
  const roomKind = room?.kind ?? null;
  const nearMedBed = isNearFixtureMatch(state, t.x, t.y, (st) => st === 'med_bed');
  const nearStove = isNearFixtureMatch(state, t.x, t.y, (st) => st === 'stove');
  const nearHygieneFixture =
    nearMedBed ||
    nearStove ||
    isNearFixtureMatch(state, t.x, t.y, (st) => HYGIENE_CRITICAL_FIXTURES.has(st));
  const isHospital = roomKind === 'hospital' || (isIndoor && nearMedBed);
  const isKitchen = roomKind === 'kitchen' || (isIndoor && nearStove);
  const isBedroomOrDining =
    roomKind === 'bedroom' || roomKind === 'barracks' || roomKind === 'dining';
  const isVitalRoom = isHospital || isKitchen || isBedroomOrDining || (isIndoor && nearHygieneFixture);

  let priorityTier = 0;
  let urgencyBoost = 0;
  let zoneLabel = 'colony yard';

  if (isVitalRoom) {
    zoneLabel = isHospital
      ? 'hospital'
      : isKitchen
        ? 'kitchen'
        : roomKind === 'dining'
          ? 'dining room'
          : 'bedroom';
    if (filthLevel >= 0.65) {
      priorityTier = isHospital ? 5 : isKitchen ? 4 : 3;
      urgencyBoost = 22;
    } else if (filthLevel >= 0.35) {
      priorityTier = isHospital ? 3 : 2;
      urgencyBoost = 14;
    }
  } else if (isIndoor) {
    zoneLabel = roomKind ? `${roomKind} room` : 'indoor room';
    if (filthLevel >= 0.65) {
      priorityTier = 2;
      urgencyBoost = 18;
    } else if (filthLevel >= 0.35) {
      priorityTier = 1;
      urgencyBoost = 14;
    }
  } else if (nearHygieneFixture) {
    zoneLabel = 'camp living area';
    if (filthLevel >= 0.65) {
      priorityTier = 1;
      urgencyBoost = 6;
    }
  }

  return {
    filthLevel,
    isIndoor,
    roomKind,
    nearHygieneFixture,
    isVitalRoom,
    priorityTier,
    urgencyBoost,
    zoneLabel,
  };
}

function pickPriorityFilthSite(
  state: GameState,
  pawn: Pawn,
  tiles: Tile[],
  allowed: (t: Tile) => boolean
): { tile: Tile | undefined; info: FilthPriorityInfo | undefined; reason: string } {
  const eligible: Array<{ t: Tile; info: FilthPriorityInfo; distSq: number }> = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (!allowed(t)) continue;
    const info = classifyFilthTile(state, t);
    const distSq = (t.x + 0.5 - pawn.x) ** 2 + (t.y + 0.5 - pawn.y) ** 2;
    eligible.push({ t, info, distSq });
  }
  if (eligible.length === 0) return { tile: undefined, info: undefined, reason: '' };

  eligible.sort((a, b) => {
    if (b.info.priorityTier !== a.info.priorityTier) {
      return b.info.priorityTier - a.info.priorityTier;
    }
    const heavyA = a.info.filthLevel >= 0.65 ? 1 : 0;
    const heavyB = b.info.filthLevel >= 0.65 ? 1 : 0;
    if (heavyB !== heavyA) return heavyB - heavyA;
    if (a.distSq !== b.distSq) return a.distSq - b.distSq;
    return a.t.y - b.t.y || a.t.x - b.t.x;
  });

  let blockedBetter = false;
  for (let i = 0; i < eligible.length; i++) {
    const entry = eligible[i];
    if (canWorkHere(state, pawn, entry.t)) {
      return {
        tile: entry.t,
        info: entry.info,
        reason: blockedBetter ? 'another site was blocked, taking an open route' : '',
      };
    }
    blockedBetter = true;
  }
  return { tile: undefined, info: undefined, reason: '' };
}

interface RepairPriorityInfo {
  hpRatio: number;
  isCriticalStruct: boolean;
  priorityTier: number;
  urgencyBoost: number;
}

function classifyRepairTile(t: Tile): RepairPriorityInfo {
  if (!t.structure) {
    return { hpRatio: 1, isCriticalStruct: false, priorityTier: 0, urgencyBoost: 0 };
  }
  const hpRatio = t.structure.hp / Math.max(1, t.structure.maxHp);
  const isCriticalStruct = isCriticalCampStructure(t.structure.type);
  if (hpRatio < 0.5) {
    return {
      hpRatio,
      isCriticalStruct,
      priorityTier: isCriticalStruct ? 4 : 3,
      urgencyBoost: 18,
    };
  }
  if (hpRatio < 0.75) {
    return {
      hpRatio,
      isCriticalStruct,
      priorityTier: isCriticalStruct ? 2 : 1,
      urgencyBoost: isCriticalStruct ? 12 : 8,
    };
  }
  return { hpRatio, isCriticalStruct, priorityTier: 0, urgencyBoost: 0 };
}

function pickPriorityRepairSite(
  state: GameState,
  pawn: Pawn,
  tiles: Tile[],
  allowed: (t: Tile) => boolean
): { tile: Tile | undefined; info: RepairPriorityInfo | undefined; reason: string } {
  const eligible: Array<{ t: Tile; info: RepairPriorityInfo; distSq: number }> = [];
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (!allowed(t)) continue;
    const info = classifyRepairTile(t);
    const distSq = (t.x + 0.5 - pawn.x) ** 2 + (t.y + 0.5 - pawn.y) ** 2;
    eligible.push({ t, info, distSq });
  }
  if (eligible.length === 0) return { tile: undefined, info: undefined, reason: '' };

  eligible.sort((a, b) => {
    if (b.info.priorityTier !== a.info.priorityTier) {
      return b.info.priorityTier - a.info.priorityTier;
    }
    if (a.info.priorityTier > 0 && Math.abs(a.info.hpRatio - b.info.hpRatio) > 0.05) {
      return a.info.hpRatio - b.info.hpRatio;
    }
    if (a.distSq !== b.distSq) return a.distSq - b.distSq;
    return a.t.y - b.t.y || a.t.x - b.t.x;
  });

  let blockedBetter = false;
  for (let i = 0; i < eligible.length; i++) {
    const entry = eligible[i];
    if (canWorkHere(state, pawn, entry.t)) {
      return {
        tile: entry.t,
        info: entry.info,
        reason: blockedBetter ? 'another site was blocked, taking an open route' : '',
      };
    }
    blockedBetter = true;
  }
  return { tile: undefined, info: undefined, reason: '' };
}

const ALL_SKILL_KEYS: SkillKey[] = [
  'shooting',
  'melee',
  'construction',
  'mining',
  'growing',
  'cooking',
  'medical',
  'intellectual',
];

function getActiveGriefMemory(state: GameState, pawn: Pawn): PawnMemory | null {
  const mems = pawn.memories;
  if (!mems || mems.length === 0) return null;
  return (
    mems.find(
      (m) =>
        (m.kind === 'grief' || m.kind === 'witnessed_death') &&
        m.expiresAt > state.gameTime
    ) ?? null
  );
}

function isBrokenPromiseActive(state: GameState, pawn: Pawn): boolean {
  if (
    pawn.promiseBrokenAtDay !== undefined &&
    state.day - pawn.promiseBrokenAtDay >= 0 &&
    state.day - pawn.promiseBrokenAtDay <= 1
  ) {
    return true;
  }
  const mems = pawn.memories;
  if (!mems || mems.length === 0) return false;
  return mems.some(
    (m) =>
      m.kind === 'broken_promise' &&
      m.expiresAt > state.gameTime &&
      state.day - m.day >= 0 &&
      state.day - m.day <= 1
  );
}

function getMentoredBonus(
  state: GameState,
  pawn: Pawn,
  skill: SkillKey
): { bonus: number; note: string } {
  const mems = pawn.memories;
  if (!mems || mems.length === 0) return { bonus: 0, note: '' };
  const skillLower = skill.toLowerCase();
  const specific = mems.find(
    (m) =>
      m.kind === 'mentored' &&
      m.expiresAt > state.gameTime &&
      m.summary.toLowerCase().includes(skillLower)
  );
  if (specific) {
    return { bonus: 8, note: `Inspired by mentor ${specific.otherName ?? 'mentor'}` };
  }
  // Fallback: if a mentored memory doesn't name any specific skill, treat as general pride bonus
  const general = mems.find((m) => {
    if (m.kind !== 'mentored' || m.expiresAt <= state.gameTime) return false;
    const low = m.summary.toLowerCase();
    return !ALL_SKILL_KEYS.some((k) => low.includes(k));
  });
  if (general) {
    return { bonus: 8, note: `Inspired by mentor ${general.otherName ?? 'mentor'}` };
  }
  return { bonus: 0, note: '' };
}

export function isScheduleSleepHour(pawn: Pawn, hour: number): boolean {
  const sched = pawn.schedule ?? (pawn.trait === 'Night Owl' ? 'night_owl' : 'standard');
  if (sched === 'night_owl') return hour >= 10 && hour < 17;
  if (sched === 'workaholic') return hour >= 23 || hour < 4;
  if (sched === 'leisure') return hour >= 21.5 || hour < 6.5;
  return hour >= 22 || hour < 5.5;
}

export function isHearthSocialHour(pawn: Pawn, hour: number): boolean {
  const sched = pawn.schedule ?? (pawn.trait === 'Night Owl' ? 'night_owl' : 'standard');
  if (sched === 'night_owl') return hour >= 6 && hour < 9;
  if (sched === 'leisure') return hour >= 16 && hour < 21.5;
  return hour >= 18 && hour < 21.5;
}

export function getRolePriority(pawn: Pawn, role: RoleType): number {
  if (!pawn.roles[role]) return 0;
  const p = pawn.priorities?.[role];
  if (p !== undefined) return p;
  return 2;
}

function priorityScore(prio: number): number {
  // 1 = highest (75), 2 = high (62), 3 = normal (49), 4 = low (36)
  if (prio <= 0) return 0;
  return 88 - prio * 13;
}

function isTileClaimedByOther(state: GameState, pawnId: string, tx: number, ty: number): boolean {
  for (const p of state.pawns) {
    if (
      p.id === pawnId ||
      p.dead ||
      p.downed ||
      p.mentalBreakUntil > state.gameTime ||
      p.faction !== 'colony' ||
      !isAtCamp(p)
    ) continue;
    if (p.job.targetX === tx && p.job.targetY === ty && p.job.type !== 'idle') return true;
  }
  return false;
}

export function isItemClaimedByOther(state: GameState, itemId: string, pawnId: string): boolean {
  for (const p of state.pawns) {
    if (
      p.id === pawnId ||
      p.dead ||
      p.downed ||
      p.mentalBreakUntil > state.gameTime ||
      p.faction !== 'colony' ||
      !isAtCamp(p)
    ) continue;
    if (p.job.type === 'haul' && p.job.targetId === itemId) return true;
  }
  return false;
}

export function isTargetPawnClaimedByOther(
  state: GameState,
  targetPawnId: string,
  pawnId: string,
  jobTypes: PawnJob['type'][]
): boolean {
  const medicalCheck = jobTypes.includes('rescue') || jobTypes.includes('tend');
  for (const p of state.pawns) {
    if (
      p.id === pawnId ||
      p.dead ||
      p.downed ||
      p.mentalBreakUntil > state.gameTime ||
      (medicalCheck && p.drafted) ||
      p.faction !== 'colony' ||
      !isAtCamp(p)
    ) continue;
    if (p.job.targetId === targetPawnId && jobTypes.includes(p.job.type)) return true;
  }
  return false;
}

function formatSlotName(slot: BodyPartSlot): string {
  return slot.replace('_', ' ');
}

interface LimbImpairment {
  heavyWorkPenalty: number; // negative or 0
  restBoost: number; // positive or 0
  anySevere: boolean;
  injuredLabels: string[];
}

function getLimbImpairment(pawn: Pawn): LimbImpairment {
  if (!pawn.bodyParts) {
    const lowHp = pawn.hp < pawn.maxHp * 0.65 || pawn.bleeding > 0.05;
    return {
      heavyWorkPenalty: lowHp ? -6 : 0,
      restBoost: lowHp ? 10 : 0,
      anySevere: lowHp,
      injuredLabels: lowHp ? ['wounded'] : [],
    };
  }

  let armPenalty = 0;
  let legPenalty = 0;
  let restBoost = 0;
  let anySevere = false;
  const injuredLabels: string[] = [];

  const slots: BodyPartSlot[] = ['head', 'torso', 'left_arm', 'right_arm', 'left_leg', 'right_leg'];
  for (const slot of slots) {
    const part = pawn.bodyParts[slot];
    if (!part) continue;
    const isCritical = part.status === 'critical';
    const isWounded = part.status === 'wounded';
    const isBleeding = part.bleeding > 0.05;
    const isInfected = Boolean(part.infected);

    if (isCritical || isWounded || isBleeding || isInfected) {
      anySevere = true;
      const sevLabel = isCritical ? 'critical' : isInfected ? 'infected' : 'injured';
      injuredLabels.push(`${sevLabel} ${formatSlotName(slot)}`);
      restBoost += isCritical ? 14 : isInfected ? 12 : isWounded ? 7 : 5;
      if (!part.treated && isBleeding) restBoost += 6;

      if (slot === 'left_arm' || slot === 'right_arm') {
        armPenalty -= isCritical ? 14 : isWounded ? 6 : 3;
      } else if (slot === 'left_leg' || slot === 'right_leg') {
        legPenalty -= isCritical ? 12 : isWounded ? 5 : 2;
      }
    }
  }

  return {
    heavyWorkPenalty: Math.max(-24, armPenalty + Math.round(legPenalty * 0.5)),
    restBoost: Math.min(24, restBoost),
    anySevere,
    injuredLabels,
  };
}

const routeReason=(reason:string,access:string)=>access?reason+' — '+access:reason;

function nearestFromList(
  tiles: Tile[],
  x: number,
  y: number,
  filter?: (t: Tile) => boolean
): Tile | null {
  let best: Tile | null = null;
  let bestD = Infinity;
  for (let i = 0; i < tiles.length; i++) {
    const t = tiles[i];
    if (filter && !filter(t)) continue;
    const d = Math.hypot(t.x + 0.5 - x, t.y + 0.5 - y);
    if (d < bestD) {
      bestD = d;
      best = t;
    }
  }
  return best;
}

function nearestGroundItem(
  items: GroundItem[],
  x: number,
  y: number,
  filter: (gi: GroundItem) => boolean
): GroundItem | null {
  let best: GroundItem | null = null;
  let bestD = Infinity;
  for (let i = 0; i < items.length; i++) {
    const gi = items[i];
    if (!filter(gi)) continue;
    const d = Math.hypot(gi.x - x, gi.y - y);
    if (d < bestD) {
      bestD = d;
      best = gi;
    }
  }
  return best;
}

export const SELF_TEND_MEDICINE_LABEL = 'Self-tending wounds';
export const SELF_TEND_BARE_LABEL = 'Staunching bleeding';
const SELF_TEND_BLEED_THRESHOLD = 0.2;
const SELF_TEND_SAFE_RADIUS = 4.0;
const SELF_TEND_BARE_EFFECTIVENESS = 0.6;

interface SelfTendSession {
  elapsed: number;
  duration: number;
  usesMedicine: boolean;
  fromCover: boolean;
  startedAt: number;
}

const selfTendSessions = new WeakMap<GameState, Map<string, SelfTendSession>>();

function getSelfTendMap(state: GameState, create: boolean): Map<string, SelfTendSession> | undefined {
  let map = selfTendSessions.get(state);
  if (!map && create) {
    map = new Map<string, SelfTendSession>();
    selfTendSessions.set(state, map);
  }
  return map;
}

export function isSelfTending(pawn: Pawn): boolean {
  return (
    (pawn.job.type === 'shelter' || pawn.job.type === 'tend' || pawn.job.type === 'idle') &&
    pawn.job.targetId === pawn.id &&
    (pawn.job.label === SELF_TEND_MEDICINE_LABEL || pawn.job.label === SELF_TEND_BARE_LABEL)
  );
}

export function hasActiveSelfTend(state: GameState, pawn: Pawn): boolean {
  return Boolean(getSelfTendMap(state, false)?.has(pawn.id));
}

export function hasImmediateHostileWithin(
  state: GameState,
  pawn: Pawn,
  radius = SELF_TEND_SAFE_RADIUS
): boolean {
  for (const h of state.pawns) {
    if (
      (h.faction !== 'raider' && h.faction !== 'animal') ||
      h.dead ||
      h.downed ||
      h.fleeing ||
      !isAtCamp(h)
    ) {
      continue;
    }
    if (dist(pawn.x, pawn.y, h.x, h.y) <= radius) return true;
  }
  return false;
}

export function computeSelfTendWorkDuration(
  state: GameState,
  pawn: Pawn,
  hasMedicine: boolean
): number {
  const medSkill = Math.max(0, pawn.skills?.medical ?? 0);
  const medRate =
    (0.75 + medSkill * 0.055) * (state.research.unlocked.medicine_craft ? 1.35 : 1);
  // Real medical-skill-scaled duration: medicine field dressing is faster and 100% effective;
  // bare-hand cloth staunching operates at 60% speed/effectiveness with zero free medicine or HP.
  const workUnits = hasMedicine ? 2.8 : 2.8 / SELF_TEND_BARE_EFFECTIVENESS;
  return Number((workUnits / medRate).toFixed(3));
}

function hasHealthierActiveMedic(state: GameState, pawn: Pawn): boolean {
  const medic = activeMedic(state, pawn);
  if (!medic) return false;
  return medic.hp >= pawn.hp || medic.bleeding < pawn.bleeding;
}

export function canEmergencySelfTend(
  state: GameState,
  pawn: Pawn,
  options?: { allowDrafted?: boolean; safeRadius?: number }
): boolean {
  if (
    pawn.faction !== 'colony' ||
    pawn.dead ||
    pawn.downed ||
    !isAtCamp(pawn) ||
    pawn.carrying ||
    pawn.mentalBreakUntil > state.gameTime
  ) {
    return false;
  }
  if (!options?.allowDrafted && pawn.drafted) return false;
  if (!(pawn.bleeding > SELF_TEND_BLEED_THRESHOLD)) return false;
  if (hasImmediateHostileWithin(state, pawn, options?.safeRadius ?? SELF_TEND_SAFE_RADIUS)) {
    return false;
  }
  if (hasHealthierActiveMedic(state, pawn)) return false;
  return true;
}

export function cancelEmergencySelfTend(state: GameState, pawn: Pawn): void {
  getSelfTendMap(state, false)?.delete(pawn.id);
  if (isSelfTending(pawn)) {
    pawn.path = [];
    pawn.job = { type: 'idle', label: 'Idle' };
  }
}

export function startEmergencySelfTend(
  state: GameState,
  pawn: Pawn,
  options?: { fromCover?: boolean }
): boolean {
  const fromCover = Boolean(options?.fromCover);
  if (!canEmergencySelfTend(state, pawn, { allowDrafted: fromCover })) return false;
  const map = getSelfTendMap(state, true)!;
  const existing = map.get(pawn.id);
  if (existing) {
    const label = existing.usesMedicine ? SELF_TEND_MEDICINE_LABEL : SELF_TEND_BARE_LABEL;
    if (!fromCover && !isSelfTending(pawn)) {
      pawn.path = [];
      pawn.job = {
        type: 'shelter',
        targetId: pawn.id,
        progress: Number(existing.elapsed.toFixed(3)),
        progressMax: existing.duration,
        label,
      };
    }
    return true;
  }
  // During an active raid (fromCover), keep at least 1 medicine in emergency reserve;
  // outside combat, a bleeding survivor may use the final medicine in stock.
  const usesMedicine = fromCover ? state.resources.medicine >= 2 : state.resources.medicine >= 1;
  const duration = computeSelfTendWorkDuration(state, pawn, usesMedicine);
  map.set(pawn.id, {
    elapsed: 0,
    duration,
    usesMedicine,
    fromCover,
    startedAt: state.gameTime,
  });
  pawn.path = [];
  pawn.job = {
    type: fromCover ? 'idle' : 'shelter',
    targetId: pawn.id,
    progress: 0,
    progressMax: duration,
    label: usesMedicine ? SELF_TEND_MEDICINE_LABEL : SELF_TEND_BARE_LABEL,
  };
  return true;
}

function completeEmergencySelfTend(
  state: GameState,
  pawn: Pawn,
  session: SelfTendSession
): void {
  const canSpendMed =
    session.usesMedicine &&
    (session.fromCover ? state.resources.medicine >= 2 : state.resources.medicine >= 1);
  if (canSpendMed) {
    state.resources.medicine -= 1;
    pawn.bleeding = 0;
    if (pawn.bodyParts) {
      for (const part of Object.values(pawn.bodyParts)) {
        part.bleeding = 0;
        if (part.status !== 'healthy') {
          part.treated = true;
          part.treatedBy = pawn.name;
        }
      }
    }
    pawn.medicalRecoveryUntil = state.gameTime + 10;
    pawn.job = { type: 'idle', label: 'Wounds bandaged' };
  } else {
    // Bare-hand cloth staunching at 60% effectiveness: realistically reduces bleeding with
    // ZERO free medicine and ZERO free HP. Clots cleanly once reduced below 0.18/s.
    const remaining = pawn.bleeding * (1 - SELF_TEND_BARE_EFFECTIVENESS);
    if (remaining <= 0.18) {
      pawn.bleeding = 0;
      if (pawn.bodyParts) {
        for (const part of Object.values(pawn.bodyParts)) {
          part.bleeding = 0;
        }
      }
      pawn.medicalRecoveryUntil = state.gameTime + 6;
    } else {
      pawn.bleeding = Number(remaining.toFixed(3));
      if (pawn.bodyParts) {
        for (const part of Object.values(pawn.bodyParts)) {
          if (part.bleeding > 0) {
            part.bleeding = Number((part.bleeding * (1 - SELF_TEND_BARE_EFFECTIVENESS)).toFixed(3));
          }
        }
      }
    }
    pawn.job = {
      type: 'idle',
      label: pawn.bleeding > 0 ? 'Bleeding slowed' : 'Bleeding staunched',
    };
  }
  pawn.lastAiEval = 0;
  pawn.idleWaitUntil = 0;
}

export function stepEmergencySelfTend(state: GameState, dt: number): void {
  if (!(dt > 0) || state.gameOver || state.victory) return;
  const map = getSelfTendMap(state, false);
  if (!map || map.size === 0) return;
  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony' || pawn.dead || !isAtCamp(pawn)) {
      map.delete(pawn.id);
      continue;
    }

    const session = map.get(pawn.id);
    if (!session) continue;

    if (
      pawn.downed ||
      pawn.bleeding <= 0.01 ||
      pawn.carrying ||
      pawn.mentalBreakUntil > state.gameTime ||
      (!session.fromCover && pawn.drafted) ||
      (session.fromCover && !pawn.drafted && pawn.path.length > 0) ||
      hasImmediateHostileWithin(state, pawn, SELF_TEND_SAFE_RADIUS) ||
      hasHealthierActiveMedic(state, pawn)
    ) {
      cancelEmergencySelfTend(state, pawn);
      continue;
    }

    const isFleeingSelfDefenseFlicker =
      pawn.job.type === 'attack' &&
      pawn.job.label === 'Self-defense!' &&
      (() => {
        const target = state.pawns.find((h) => h.id === pawn.job.targetId);
        return !target || target.dead || target.downed || Boolean(target.fleeing);
      })();
    const isHandsFreeBinding =
      pawn.job.type === 'idle' && pawn.job.label === 'Binding own wounds';
    const isCoverIdle =
      session.fromCover &&
      pawn.drafted &&
      pawn.path.length === 0 &&
      (pawn.job.type === 'idle' || isSelfTending(pawn));

    if (
      !isSelfTending(pawn) &&
      !isCoverIdle &&
      !isHandsFreeBinding &&
      !isFleeingSelfDefenseFlicker
    ) {
      getSelfTendMap(state, false)?.delete(pawn.id);
      continue;
    }

    session.elapsed += dt;
    if (session.elapsed >= session.duration) {
      getSelfTendMap(state, false)?.delete(pawn.id);
      completeEmergencySelfTend(state, pawn, session);
      continue;
    }

    const label = session.usesMedicine ? SELF_TEND_MEDICINE_LABEL : SELF_TEND_BARE_LABEL;
    if (isSelfTending(pawn) || isFleeingSelfDefenseFlicker) {
      pawn.path = [];
      pawn.job = {
        type: session.fromCover ? 'idle' : 'shelter',
        targetId: pawn.id,
        progress: Math.max(0, Number((session.elapsed - dt).toFixed(3))),
        progressMax: session.duration,
        label,
      };
    } else if (isCoverIdle) {
      pawn.job = {
        type: 'idle',
        targetId: pawn.id,
        progress: Number(session.elapsed.toFixed(3)),
        progressMax: session.duration,
        label,
      };
    }
  }
}

// Picking a job that the next needs check will cancel resets its progress
// every 0.6 s. Apply the same limits to new and ongoing work.
function urgentJob(job: PawnJob['type']) {
  return job === 'firefight' || job === 'rescue' || job === 'tend' || job === 'eat';
}

function needsInterrupt(state: GameState, pawn: Pawn, job: PawnJob['type']) {
  if (urgentJob(job) || isSelfTending(pawn)) return false;
  if (pawn.food <= 14 && (state.resources.meal > mealHeld(state) || state.resources.raw_food > 0)) return true;
  return job !== 'sleep' && (pawn.rest <= 10 ||
    (pawn.rest < 42 && (pawn.mourning?.until ?? 0) > state.gameTime && job !== 'warm_up'));
}

export function shouldPreemptJob(state: GameState, pawn: Pawn): boolean {
  if (pawn.drafted || pawn.downed || pawn.dead || pawn.mentalBreakUntil > state.gameTime) {
    return false;
  }
  if (isSelfTending(pawn) || hasActiveSelfTend(state, pawn)) {
    return false;
  }
  const j = pawn.job.type;
  if (j === 'idle' || urgentJob(j)) {
    return false;
  }
  // Preempt non-urgent work immediately when life-threatening bleeding can be self-tended.
  if (
    (pawn.bleeding >= 0.45 || (pawn.bleeding > SELF_TEND_BLEED_THRESHOLD && pawn.hp < pawn.maxHp * 0.5)) &&
    canEmergencySelfTend(state, pawn)
  ) {
    return true;
  }
  const idx = getColonyIndex(state);
  // Interrupt immediately if an unclaimed fire is within 9.5 tiles!
  if (idx.fireTiles.length > 0) {
    const {tile:fire} = workSite(state,pawn,idx.fireTiles,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    if (fire && dist(pawn.x, pawn.y, fire.x + 0.5, fire.y + 0.5) < 9.5) {
      return true;
    }
  }
  return needsInterrupt(state, pawn, j);
}

export type SevereWeatherKind = 'storm' | 'cold_snap' | 'heat_wave';

function classifySevereWeather(state: GameState): SevereWeatherKind | null {
  const wt = String(state.weather?.type ?? 'clear');
  if (wt === 'storm') return 'storm';
  if (wt === 'cold_snap') return 'cold_snap';
  if (wt === 'heat_wave' || wt === 'heatwave') return 'heat_wave';
  return null;
}

/**
 * Pure read-only deterministic check: returns true when severe weather
 * (`storm`, `cold_snap`, `heat_wave`/`heatwave`) makes seeking indoor shelter
 * recommended for an undrafted outdoor colonist, while NEVER overriding
 * life-saving emergencies (fire, triage/rescue, self-bleeding, starvation, drafted combat).
 */
export function isSevereWeatherShelterRecommended(state: GameState, pawn: Pawn): boolean {
  if (!pawn || pawn.faction !== 'colony' || pawn.dead || pawn.downed || pawn.drafted) {
    return false;
  }
  if (!isAtCamp(pawn) || pawn.mentalBreakUntil > state.gameTime) {
    return false;
  }
  const severe = classifySevereWeather(state);
  if (!severe) return false;
  if (isTileEnclosed(state, pawn.x, pawn.y)) return false;

  const idx = getColonyIndex(state);
  if (idx.fireTiles.length > 0) return false;
  if (pawn.food <= 18) return false;
  if (pawn.bleeding > 0.15 || isSelfTending(pawn) || hasActiveSelfTend(state, pawn)) return false;
  if (getRolePriority(pawn, 'doctor') > 0) {
    const hasMedicalEmergency = state.pawns.some(
      (p) =>
        p.faction === 'colony' &&
        !p.dead &&
        p.id !== pawn.id &&
        isAtCamp(p) &&
        !recovering(state, p) &&
        (p.downed || p.bleeding > 0.15)
    );
    if (hasMedicalEmergency) return false;
  }
  return true;
}

/**
 * Pure read-only deterministic urgency bonus for harvesting mature crops in autumn
 * before winter frost arrives (0 outside autumn or when no mature crops stand in field).
 * Scales authentically with winter pantry readiness and standing field size so
 * lean-pantry or multi-tile autumn harvests lift decisively (+6..+10) while a
 * well-stocked colony with only 1-3 stray ripe tiles gets a gentle nudge (+2)
 * that never overrides explicit council district_focus directives.
 */
export function getAutumnHarvestUrgencyBonus(state: GameState): number {
  if (state.season !== 'autumn') return 0;
  const idx = getColonyIndex(state);
  let matureCount = 0;
  for (let i = 0; i < idx.harvestTiles.length; i++) {
    const t = idx.harvestTiles[i];
    if (t.natural === 'crop_rice' && t.cropGrowth >= 1) matureCount++;
  }
  for (let i = 0; i < idx.designations.harvest.length; i++) {
    if (readyToHarvest(idx.designations.harvest[i])) matureCount++;
  }
  if (matureCount <= 0) return 0;

  const colonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p)).length;
  const winterPantryTarget = Math.max(10, colonists * 5);
  const mealEquiv = state.resources.meal + Math.floor(state.resources.raw_food / 2);
  if (mealEquiv >= winterPantryTarget && matureCount < 4) {
    return 2;
  }
  return Math.min(10, 6 + Math.floor(matureCount / 4));
}

interface ShelterSpotResult {
  tile: Tile;
  hasClimateFixture: boolean;
  fixtureName: string | null;
}

function findSevereWeatherShelterSpot(
  state: GameState,
  pawn: Pawn,
  severe: SevereWeatherKind,
  isPowered: boolean
): ShelterSpotResult | null {
  const idx = getColonyIndex(state);
  if (idx.rooms.size === 0) return null;

  const isOperationalIndoor = (t: Tile): boolean =>
    Boolean(
      t.structure &&
        t.structure.hp > 0 &&
        !t.fire &&
        t.designation !== 'deconstruct' &&
        isTileEnclosed(state, t.x, t.y) &&
        canColonyReach(state, pawn.x, pawn.y, t.x, t.y, true)
    );

  // Tier 1: Climate-matched indoor fixture (warm hearth/heater for cold_snap/storm; powered cooler for heat_wave)
  if (severe === 'cold_snap' || severe === 'storm') {
    const warmPool = isPowered
      ? [
          ...(idx.structureTiles.heater ?? []),
          ...(idx.structureTiles.hearth_cafe ?? []),
          ...(idx.structureTiles.campfire ?? []),
        ]
      : [...(idx.structureTiles.hearth_cafe ?? []), ...(idx.structureTiles.campfire ?? [])];
    const warmTile = nearestFromList(warmPool, pawn.x, pawn.y, isOperationalIndoor);
    if (warmTile && warmTile.structure) {
      const st = warmTile.structure.type;
      const fixtureName =
        st === 'heater' ? 'heater' : st === 'hearth_cafe' ? 'hearth' : 'campfire';
      return { tile: warmTile, hasClimateFixture: true, fixtureName };
    }
  } else if (severe === 'heat_wave') {
    const coolPool = isPowered ? (idx.structureTiles.cooler ?? []) : [];
    const coolTile = nearestFromList(coolPool, pawn.x, pawn.y, isOperationalIndoor);
    if (coolTile) {
      return { tile: coolTile, hasClimateFixture: true, fixtureName: 'cooler' };
    }
  }

  // Tier 2: Indoor comfort furniture inside any enclosed room
  const indoorComfortPool = [
    ...(idx.structureTiles.table ?? []),
    ...(idx.structureTiles.bed ?? []),
    ...(idx.structureTiles.tavern_bar ?? []),
    ...(idx.structureTiles.hearth_cafe ?? []),
    ...(idx.structureTiles.game_hall ?? []),
    ...(idx.structureTiles.campfire ?? []),
    ...(idx.structureTiles.heater ?? []),
    ...(idx.structureTiles.cooler ?? []),
    ...(idx.structureTiles.shelf ?? []),
  ];
  const comfortTile = nearestFromList(indoorComfortPool, pawn.x, pawn.y, isOperationalIndoor);
  if (comfortTile) {
    return { tile: comfortTile, hasClimateFixture: false, fixtureName: null };
  }

  // Tier 3: Any reachable walkable floor tile inside an enclosed room
  let bestTile: Tile | null = null;
  let bestDist = Infinity;
  const w = idx.width;
  const h = idx.height;
  for (let y = 1; y < h - 1; y++) {
    const row = state.tiles[y];
    const rowOff = y * w;
    for (let x = 1; x < w - 1; x++) {
      if (idx.roomGrid[rowOff + x] <= 0) continue;
      const t = row[x];
      if (t.fire || !isTileWalkable(t, 'colony')) continue;
      const d = dist(pawn.x, pawn.y, x + 0.5, y + 0.5);
      if (d >= bestDist) continue;
      if (!canColonyReach(state, pawn.x, pawn.y, x, y, false)) continue;
      bestDist = d;
      bestTile = t;
    }
  }
  if (bestTile) {
    return { tile: bestTile, hasClimateFixture: false, fixtureName: null };
  }
  return null;
}

function pickIndoorLandingTile(
  state: GameState,
  pawn: Pawn,
  target: Tile
): { x: number; y: number; adjacentOk: boolean } {
  if (isTileWalkable(target, 'colony') && isTileEnclosed(state, target.x, target.y)) {
    return { x: target.x, y: target.y, adjacentOk: false };
  }
  const dirs: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
  ];
  let best: { x: number; y: number } | null = null;
  let bestD = Infinity;
  for (const [dx, dy] of dirs) {
    const nx = target.x + dx;
    const ny = target.y + dy;
    if (nx < 0 || ny < 0 || nx >= state.width || ny >= state.height) continue;
    const nt = state.tiles[ny][nx];
    if (!nt || nt.fire || !isTileWalkable(nt, 'colony') || !isTileEnclosed(state, nx, ny)) continue;
    if (!canColonyReach(state, pawn.x, pawn.y, nx, ny, false)) continue;
    const d = dist(pawn.x, pawn.y, nx + 0.5, ny + 0.5);
    if (d < bestD) {
      bestD = d;
      best = { x: nx, y: ny };
    }
  }
  if (best) return { x: best.x, y: best.y, adjacentOk: false };
  return { x: target.x, y: target.y, adjacentOk: true };
}

interface CandidateAction {
  adviserSite?: Tile;
  jobType: PawnJob['type'];
  label: string;
  score: number;
  reason: string;
  apply: () => boolean;
}

function recordDecisionTrace(
  state: GameState,
  pawn: Pawn,
  sortedCandidates: CandidateAction[],
  chosenIdx: number
): void {
  if (sortedCandidates.length === 0 || chosenIdx < 0) {
    pawn.lastDecisionTrace = sortedCandidates.slice(0, 3).map((c) => ({
      jobType: c.jobType,
      label: c.label,
      score: Math.round(c.score),
      reason: `${c.reason} (unreachable)`,
      chosen: false,
    }));
    const reasons = explainWhyNotWorking(state, pawn);
    pawn.lastWorkReason = reasons[0] ?? 'Idle: no reachable tasks match enabled priorities.';
    return;
  }

  const winner = sortedCandidates[chosenIdx];
  const topThree: CandidateAction[] = [];
  if (chosenIdx < 3) {
    for (let i = 0; i < Math.min(3, sortedCandidates.length); i++) {
      topThree.push(sortedCandidates[i]);
    }
  } else {
    topThree.push(winner);
    for (let i = 0; i < sortedCandidates.length && topThree.length < 3; i++) {
      if (i !== chosenIdx) topThree.push(sortedCandidates[i]);
    }
  }

  pawn.lastDecisionTrace = topThree.map((c) => ({
    jobType: c.jobType,
    label: c.label,
    score: Math.round(c.score),
    reason: c.reason,
    chosen: c === winner,
  }));

  const runnerUp = sortedCandidates.find((_, idx) => idx !== chosenIdx);
  if (runnerUp) {
    pawn.lastWorkReason = `Chose ${winner.label} (score ${Math.round(winner.score)}) over ${runnerUp.label} (score ${Math.round(runnerUp.score)}): ${winner.reason}.`;
  } else {
    pawn.lastWorkReason = `${winner.label} (score ${Math.round(winner.score)}): ${winner.reason}.`;
  }
}

export function chooseUtilityJob(
  state: GameState,
  pawn: Pawn,
  ambientTemp: number,
  isPowered: boolean
): boolean {
  if (!isAtCamp(pawn)) return false;
  if (takePlayerOrder(state,pawn)) {
    recordIdleEvaluation(state, pawn, true, ambientTemp, isPowered);
    return true;
  }
  const idx = getColonyIndex(state);
  const candidates: CandidateAction[] = [];
  const limbInfo = getLimbImpairment(pawn);
  const griefMem = getActiveGriefMemory(state, pawn);
  const mourning = pawn.mourning && pawn.mourning.until > state.gameTime ? pawn.mourning : undefined;
  const griefName = (mourning && state.pawns.find(c => c.id === mourning.otherId)?.name) ??
    griefMem?.otherName ?? 'a fallen ally';
  const protestingPromise = isBrokenPromiseActive(state, pawn);
  const protestLaborPenalty = protestingPromise ? -22 : 0;

  // 1. EMERGENCY FIREFIGHTING (Tile-reserved so colonists spread across flames)
  if (idx.fireTiles.length > 0) {
    const {tile:fireTile,reason:fireTileAccess} = workSite(state,pawn,
      idx.fireTiles,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    if (fireTile) {
      const d = dist(pawn.x, pawn.y, fireTile.x + 0.5, fireTile.y + 0.5);
      candidates.push({
        jobType: 'firefight',
        label: 'Firefighting',
        score: 108 - d * 0.4,
        reason: routeReason(`active fire ${Math.round(d)} tiles away threatens the colony`, fireTileAccess),
        apply: () => {
          const path = routeToWork(state,pawn,fireTile);
          if (!path) return false;
          pawn.path = path;
          pawn.job = {
            type: 'firefight',
            targetX: fireTile.x,
            targetY: fireTile.y,
            progress: 0,
            progressMax: 1.4,
            label: 'Extinguishing fire!',
          };
          return true;
        },
      });
    }
  }

  // 2. RESCUE / TEND. Social motivation may raise the job score, never override triage.
  const docPrio = getRolePriority(pawn, 'doctor');
  if (docPrio > 0) {
    const patients = state.pawns.filter(
      (p) =>
        p.faction === 'colony' &&
        !p.dead &&
        p.id !== pawn.id &&
        isAtCamp(p) &&
        !recovering(state, p) && (p.downed || p.bleeding > 0.05 || (p.illness && p.illness.severity > 0.15)) &&
        !isTargetPawnClaimedByOther(state, p.id, pawn.id, ['rescue', 'tend'])
    );
    const urgent = patients.some(urgentPatient);
    // Emergency dispatch and the banner see all capable responders. Never
    // let the first actor in the frame steal another doctor's assignment.
    const care = rankCare(state, patients, urgent ? state.pawns : [pawn])[0];
    const downedAlly = care?.candidate?.medic === pawn ? care.patient : undefined;
    if (downedAlly) {
      const rel = getRelation(state, pawn.id, downedAlly.id);
      const isOwedSavior = pawn.owedLifeTo === downedAlly.id;
      const isDeepBond = rel.opinion >= 45;
      const bondBonus =
        isOwedSavior || isDeepBond
          ? 25
          : rel.opinion > 25
            ? 16
            : pawn.trait === 'Brave'
              ? 12
              : 0;
      const mentorMed = getMentoredBonus(state, pawn, 'medical');
      const isUrgent = urgentPatient(downedAlly);
      const urgent = isUrgent
        ? (downedAlly.downed || downedAlly.bleeding >= 1.5 || downedAlly.hp <= downedAlly.maxHp * 0.25 ? 132 : 122)
        : downedAlly.bleeding > 0.15
          ? 96
          : 78;
      const jobType: PawnJob['type'] = downedAlly.downed ? 'rescue' : 'tend';
      const baseMedReason = downedAlly.downed
        ? `${downedAlly.name} is downed (Doctor priority ${docPrio})`
        : downedAlly.bleeding > 0.05
          ? `${downedAlly.name} is bleeding (Doctor priority ${docPrio})`
          : `${downedAlly.name} needs illness care (Doctor priority ${docPrio})`;
      const medParts = [baseMedReason, care.reason];
      if (isOwedSavior || isDeepBond) {
        medParts.unshift(`Saving bonded ally / savior ${downedAlly.name}`);
      }
      if (mentorMed.note) medParts.push(mentorMed.note);
      candidates.push({
        jobType,
        label: downedAlly.downed ? `Rescue ${downedAlly.name}` : `Tend ${downedAlly.name}`,
        score: urgent + bondBonus + mentorMed.bonus + (4 - docPrio) * 3,
        reason: medParts.join(' — '),
        apply: () => dispatch(state, downedAlly, true, pawn, false, care.reason),
      });
    }
  }

  // 2b. EMERGENCY FIELD SELF-TEND (RimWorld-style self-bandaging for bleeding survivors)
  // Triggers ONLY for standing colonists with active bleeding (> 0.20), no immediate hostile
  // within 4 tiles, and no healthier medic already tending them. Healthy colonists untouched.
  const selfTendLifeThreatening = pawn.bleeding >= 0.45 || pawn.hp < pawn.maxHp * 0.5;
  const continuingBareStaunch = pawn.job.label === 'Bleeding slowed';
  if (
    canEmergencySelfTend(state, pawn) &&
    (handsFreeActive(state) || selfTendLifeThreatening || continuingBareStaunch)
  ) {
    const usesMed = state.resources.medicine >= 1;
    const estSec = computeSelfTendWorkDuration(state, pawn, usesMed);
    const lifeThreatening = selfTendLifeThreatening;
    const critical = pawn.bleeding >= 0.8 || pawn.hp < pawn.maxHp * 0.35;
    const selfTendScore = critical ? 105 : lifeThreatening ? 96 : 84;
    const supplyNote = usesMed
      ? `using 1 medicine (~${estSec.toFixed(1)}s, medical ${pawn.skills.medical})`
      : `bare-hand cloth staunching at 60% effectiveness (~${estSec.toFixed(1)}s, medical ${pawn.skills.medical})`;
    candidates.push({
      jobType: 'tend',
      label: 'Emergency Self-Tend',
      score: selfTendScore,
      reason: `active bleeding (${pawn.bleeding.toFixed(2)}/s, ${Math.round(pawn.hp)}/${pawn.maxHp} HP) with no medic tending — ${supplyNote}`,
      apply: () => startEmergencySelfTend(state, pawn),
    });
  }

  // 3. EAT (Urgent hunger OR shared dinner window)
  const hasFood = state.resources.meal > mealHeld(state) || state.resources.raw_food > 0;
  const isMealWindow =
    (state.hour >= 7 && state.hour <= 8.8) || (state.hour >= 18 && state.hour <= 19.6);
  if (hasFood && (pawn.food < 36 || (isMealWindow && pawn.food < 62))) {
    const eatScore = pawn.food < 16 ? 98 : pawn.food < 36 ? 84 : 52;
    const eatReason =
      pawn.food < 16
        ? `starving (${Math.round(pawn.food)}% food)`
        : pawn.food < 36
          ? `hungry (${Math.round(pawn.food)}% food)`
          : `colony mealtime (${Math.round(pawn.food)}% food)`;
    candidates.push({
      jobType: 'eat',
      label: 'Eating',
      score: eatScore,
      reason: eatReason,
      apply: () => {
        // Claim distinct places using the actual destination. Empty paths
        // are valid only when already seated, never for a sealed dining room.
        const claimed=new Set(state.pawns.filter(c=>c!==pawn&&isAtCamp(c)&&!c.dead&&c.job.type==='eat').map(c=>{
          const dest=c.path.at(-1)??c;
          return Math.floor(dest.y)*state.width+Math.floor(dest.x);
        }));
        const distance=(t:Tile)=>dist(pawn.x,pawn.y,t.x+.5,t.y+.5);
        const tables=(idx.structureTiles.table??[]).slice().sort((a,b)=>distance(a)-distance(b));
        for (const table of tables) {
          if(state.pawns.some(p=>!p.dead&&isAtCamp(p)&&(p.job.type==='craft_weapon'||p.job.type==='tailor')&&
            p.job.targetX===table.x&&p.job.targetY===table.y))continue;
          const seats=diningSpots(state,table).sort((a,b)=>distance(a)-distance(b));
          for (const seat of seats) {
            if (claimed.has(seat.y*state.width+seat.x)) continue;
            const path=findPath(state,pawn.x,pawn.y,seat.x,seat.y,{faction:'colony'});
            if (!path.length && distance(seat)>.74) continue;
            pawn.path=path;
            pawn.job={type:'eat',targetX:table.x,targetY:table.y,progress:0,progressMax:1.5,label:'Eating at table'};
            return true;
          }
        }
        const spot = nearestFromList(idx.structureTiles.campfire ?? [], pawn.x, pawn.y);
        if (spot) {
          pawn.path = findPath(state, pawn.x, pawn.y, spot.x, spot.y, {
            adjacentOk: true,
            faction: 'colony',
          });
          pawn.job = {
            type: 'eat',
            targetX: spot.x,
            targetY: spot.y,
            progress: 0,
            progressMax: 1.6,
            label: 'Eating meal',
          };
        } else {
          pawn.path = [];
          pawn.job = {
            type: 'eat',
            progress: 0,
            progressMax: 1.4,
            label: 'Eating meal',
          };
        }
        return true;
      },
    });
  }

  // 4. SLEEP / MEDICAL REST (Tired, injured limbs, illness, or scheduled sleep hour)
  const sleepHour = isScheduleSleepHour(pawn, state.hour);
  const needsMedicalRest =
    pawn.hp < pawn.maxHp * 0.65 ||
    limbInfo.anySevere ||
    Boolean(pawn.illness && pawn.illness.severity > 0.25);
  if (
    pawn.rest < 26 || (mourning && pawn.rest < 50) ||
    (sleepHour && pawn.rest < 86) ||
    (needsMedicalRest && pawn.rest < 84)
  ) {
    const baseSleepScore =
      pawn.rest < 14 ? 95 : pawn.rest < 26 ? 82 : sleepHour ? 68 : 60;
    const sleepScore = Math.max(baseSleepScore, mourning ? 80 : 0) + limbInfo.restBoost;
    const restParts: string[] = [];
    if (mourning) restParts.push(`recovering after losing ${griefName}`);
    if (pawn.rest < 30) restParts.push(`low energy (${Math.round(pawn.rest)}%)`);
    else if (sleepHour) restParts.push('scheduled sleep hours');
    if (limbInfo.injuredLabels.length > 0) {
      restParts.push(limbInfo.injuredLabels.slice(0, 2).join(' & '));
    } else if (pawn.illness) {
      restParts.push(`recovering from ${pawn.illness.name}`);
    }
    const sleepReason =
      restParts.length > 0 ? restParts.join(' and ') : `energy at ${Math.round(pawn.rest)}%`;

    candidates.push({
      jobType: 'sleep',
      label: needsMedicalRest ? 'Medical Rest' : 'Resting',
      score: sleepScore,
      reason: sleepReason,
      apply: () => {
        const needMed = pawn.hp < pawn.maxHp * 0.85 || limbInfo.anySevere || Boolean(pawn.illness);
        planRest(state, pawn, needMed);
        return true;
      },
    });
  }

  // 5. SELF-PRESERVATION: WARM UP IN COLD (O(H) heat check via idx.heatTiles!)
  const indoors = isTileEnclosed(state, pawn.x, pawn.y);
  if (ambientTemp + warmth(pawn) <= (pawn.origin?.limitation === 'frost_sensitive' ? 7 : 3) && !indoors && idx.heatTiles.length > 0) {
    let nearHeat = false;
    let closestHeat = idx.heatTiles[0];
    let closestHeatDist = Infinity;
    let closestIndoorHeat: (typeof idx.heatTiles)[number] | null = null;
    let closestIndoorHeatDist = Infinity;
    for (let i = 0; i < idx.heatTiles.length; i++) {
      const ht = idx.heatTiles[i];
      const d = dist(pawn.x, pawn.y, ht.x + 0.5, ht.y + 0.5);
      if (d <= ht.radius * 0.55) {
        nearHeat = true;
        break;
      }
      if (d < closestHeatDist) {
        closestHeatDist = d;
        closestHeat = ht;
      }
      if (
        isTileEnclosed(state, ht.x, ht.y) &&
        d < closestIndoorHeatDist &&
        canColonyReach(state, pawn.x, pawn.y, ht.x, ht.y, true)
      ) {
        closestIndoorHeatDist = d;
        closestIndoorHeat = ht;
      }
    }
    const chosenHeat = closestIndoorHeat ?? closestHeat;
    const chosenHeatDist = closestIndoorHeat ? closestIndoorHeatDist : closestHeatDist;
    if (!nearHeat && chosenHeat && chosenHeatDist > 2.8) {
      candidates.push({
        jobType: 'warm_up',
        label: 'Warming Up',
        score: 72,
        reason: closestIndoorHeat
          ? `freezing outdoors (${Math.round(ambientTemp)}°C) — seeking warm indoor shelter`
          : `freezing outdoors (${Math.round(ambientTemp)}°C)`,
        apply: () => {
          const path = findPath(state, pawn.x, pawn.y, chosenHeat.x, chosenHeat.y, {
            adjacentOk: true,
            faction: 'colony',
          });
          if (path.length === 0) return false;
          pawn.path = path;
          pawn.job = {
            type: 'warm_up',
            targetX: chosenHeat.x,
            targetY: chosenHeat.y,
            progress: 0,
            progressMax: 3.5,
            label: closestIndoorHeat ? 'Warming indoors' : 'Warming by fire',
          };
          return true;
        },
      });
    }
  }

  // Reserve only when the job wins. Search for a reachable marker before
  // considering a new plot, even if a closer grave is inaccessible.
  if (state.pawns.some(unburiedResident) && (handsFreeActive(state) || idx.structureTiles.grave?.length)) {
    candidates.push({
      jobType: 'bury',
      label: 'Burial',
      // A prepared marker and the physical burden of decay outweigh
      // routine work. Emergency food, treatment and safety still win.
      score: pawn.rest<26 || pawn.food<36 ? 70 : 88,
      reason: 'laying a fallen colonist to rest',
      apply: () => startBurial(state, pawn),
    });
  }

  // 7. WORK TASKS (Scored by Priority 1-4 + Skill Affinity + Limb Impairment + Memories + Distance Decay)
  const hearthTime = isHearthSocialHour(pawn, state.hour);
  const workSchedMod = hearthTime ? -14 : 0;
  const heavyPenalty = limbInfo.heavyWorkPenalty;
  const joinReason = (base: string, ...notes: string[]) => {
    const clean = notes.filter(Boolean);
    return clean.length > 0 ? `${base} — ${clean.join('; ')}` : base;
  };
  const mentorBuild = getMentoredBonus(state, pawn, 'construction');
  const mentorCook = getMentoredBonus(state, pawn, 'cooking');
  const mentorMine = getMentoredBonus(state, pawn, 'mining');
  const mentorGrow = getMentoredBonus(state, pawn, 'growing');
  const mentorShoot = getMentoredBonus(state, pawn, 'shooting');
  const mentorResearch = getMentoredBonus(state, pawn, 'intellectual');

  // Wave 14: Live Colony Edicts & Active Festival Day Utility Modifiers
  // CRITICAL SAFETY INVARIANT: survival emergencies ALWAYS suppress leisure/non-urgent edict boosts.
  const edictMods = getActiveEdictModifiers(state);
  const rawFestivalWorkMult = getEffectiveFestivalWorkMultiplier(state);
  const festivalWorkMult = Number.isFinite(rawFestivalWorkMult) ? rawFestivalWorkMult : 1.0;
  const isFestivalDay = isColonyFestivalDay(state) || festivalWorkMult < 1;
  const hasOpenHearth = edictMods.activeEdicts.includes('open_hearth_hospitality');
  const hasDoubleWatch = edictMods.activeEdicts.includes('double_watch_shifts');
  const hasGuildCraft = edictMods.activeEdicts.includes('guild_craft_standards');
  const hasFestivalCharter = edictMods.activeEdicts.includes('festival_charter');

  const colonistCount = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
  const hasActiveFire = idx.fireTiles.length > 0;
  const hasActiveThreat = campHasActiveThreat(state);
  const hasColonyMedicalEmergency = state.pawns.some(
    (p) => p.faction === 'colony' && !p.dead && isAtCamp(p) && (p.downed || p.bleeding > 0.15)
  );
  const pawnFreezingOutdoors =
    !indoors &&
    ambientTemp + warmth(pawn) <= (pawn.origin?.limitation === 'frost_sensitive' ? 7 : 3);
  const pawnSurvivalEmergency =
    pawn.food < 36 ||
    pawn.rest < 26 ||
    pawn.bleeding > 0.05 ||
    pawn.hp < pawn.maxHp * 0.65 ||
    limbInfo.anySevere ||
    Boolean(pawn.illness && pawn.illness.severity > 0.25) ||
    pawnFreezingOutdoors;
  const anyEmergencyForLeisure =
    hasActiveFire || hasActiveThreat || hasColonyMedicalEmergency || pawnSurvivalEmergency;

  const effectiveFoodUnits = state.resources.meal + Math.floor(state.resources.raw_food * 0.5);
  const foodStable = effectiveFoodUnits >= Math.max(4, colonistCount * 2);
  const shelterStable = colonistCount > 0 && idx.shelteredBeds >= colonistCount;
  const guildCraftStable = hasGuildCraft && foodStable && shelterStable && !anyEmergencyForLeisure;
  const hasPerimeterRisk =
    hasActiveThreat ||
    idx.damagedStructures.some((t) => isDefenseOrPerimeterStructure(t.structure?.type)) ||
    idx.blueprints.some((t) => isDefenseOrPerimeterStructure(t.blueprint?.structure)) ||
    Boolean(state.weaponOrders?.items?.length) ||
    (state.factions ?? []).some((f) => f.goodwill <= -40);
  const festivalWorkMod = !anyEmergencyForLeisure && festivalWorkMult < 1 ? -5 : 0;

  // 7a. BUILD / DECONSTRUCT / REPAIR
  const buildPrio = getRolePriority(pawn, 'builder');
  if (buildPrio > 0) {
    const available = (t: Tile) => !(t.blueprint?.playerOrder && handsFreeActive(state)) && !projectOnHold(state, t) &&
      !isTileClaimedByOther(state, pawn.id, t.x, t.y);
    const work = mourning?.work;
    const remembered = work && pawn.rest >= 55 && idx.blueprints.find(t =>
      t.x === work.x && t.y === work.y && t.blueprint?.structure === work.structure &&
      t.blueprint.projectId === work.projectId && available(t));
    const {tile:bp,reason:bpAccess} = workSite(state,pawn,idx.blueprints,available,remembered||undefined);
    if (bp && bp.blueprint) {
      const d = dist(pawn.x, pawn.y, bp.x + 0.5, bp.y + 0.5);
      const bpName = STRUCTURES[bp.blueprint.structure].shortName;
      const isDefenseBp = isDefenseOrPerimeterStructure(bp.blueprint.structure);
      const watchBuildBoost =
        hasDoubleWatch && !pawnSurvivalEmergency && !hasActiveFire && isDefenseBp
          ? hasPerimeterRisk
            ? 8
            : 5
          : 0;
      const bpFestivalMod = isDefenseBp ? 0 : festivalWorkMod;
      candidates.push({
        jobType: 'build', adviserSite: bp,
        label: 'Build',
        score: shiftBonus(state,pawn,bp,'build') +
          priorityScore(buildPrio) +
          pawn.skills.construction * 1.1 +
          mentorBuild.bonus + (remembered===bp ? 9 : 0) +
          watchBuildBoost +
          heavyPenalty -
          d * 0.25 +
          workSchedMod +
          bpFestivalMod,
        reason: routeReason(joinReason(remembered===bp ? `finishing ${griefName}’s ${bpName}` :
          `${bpName} blueprint waiting and Build priority is ${buildPrio}`,
          mentorBuild.note,
          watchBuildBoost > 0 ? `Double Watch Shifts defense build (+${watchBuildBoost})` : '',
          bpFestivalMod < 0 ? `Festival Charter day (-5)` : ''), bpAccess),
        apply: () => {
          const path = routeToWork(state,pawn,bp);
          if (!path) return false;
          pawn.path = path;
          pawn.job = {
            type: 'build',
            targetX: bp.x,
            targetY: bp.y,
            label: `Building ${bpName}`,
          };
          return true;
        },
      });
    }

    const {tile:decon,reason:deconAccess} = workSite(state,pawn,
      idx.designations.deconstruct,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    if (decon) {
      const d = dist(pawn.x, pawn.y, decon.x + 0.5, decon.y + 0.5);
      candidates.push({
        jobType: 'deconstruct',
        label: 'Deconstruct',
        score:
          priorityScore(buildPrio) -
          2 +
          pawn.skills.construction * 0.8 +
          mentorBuild.bonus +
          heavyPenalty -
          d * 0.25 +
          workSchedMod +
          festivalWorkMod,
        reason: routeReason(joinReason(`deconstruct order queued and Build priority is ${buildPrio}`, mentorBuild.note), deconAccess),
        apply: () => {
          const path = routeToWork(state,pawn,decon);
          if (!path) return false;
          pawn.path = path;
          pawn.job = {
            type: 'deconstruct',
            targetX: decon.x,
            targetY: decon.y,
            progress: 0,
            progressMax: 2.0,
            label: 'Deconstructing',
          };
          return true;
        },
      });
    }

    const {
      tile: damaged,
      info: repairInfo,
      reason: damagedAccess,
    } = pickPriorityRepairSite(
      state,
      pawn,
      idx.damagedStructures,
      (t) => !wallReserved(state, t) && !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    if (damaged && damaged.structure && repairInfo) {
      const d = dist(pawn.x, pawn.y, damaged.x + 0.5, damaged.y + 0.5);
      const stName = STRUCTURES[damaged.structure.type].shortName;
      const isDefenseRepair = isDefenseOrPerimeterStructure(damaged.structure.type);
      const watchRepairBoost =
        hasDoubleWatch && !pawnSurvivalEmergency && !hasActiveFire
          ? isDefenseRepair || hasActiveThreat
            ? 9
            : 5
          : 0;
      const isCriticalBreach = repairInfo.hpRatio < 0.5;
      const repairSchedMod = isCriticalBreach ? 0 : workSchedMod;
      const repairFestivalMod =
        isDefenseRepair || hasDoubleWatch || isCriticalBreach ? 0 : festivalWorkMod;
      const repairShiftBonus = shiftBonus(state, pawn, damaged, 'repair');
      const rawRepairScore =
        repairShiftBonus +
        priorityScore(buildPrio) -
        5 +
        pawn.skills.construction * 0.6 +
        mentorBuild.bonus +
        watchRepairBoost +
        repairInfo.urgencyBoost +
        heavyPenalty -
        d * 0.25 +
        repairSchedMod +
        repairFestivalMod;
      const repairScore =
        repairInfo.urgencyBoost > 0 && repairShiftBonus <= 0
          ? Math.min(83, rawRepairScore)
          : rawRepairScore;
      const hpPct = Math.round(repairInfo.hpRatio * 100);
      candidates.push({
        jobType: 'repair',
        label: 'Repair',
        score: repairScore,
        reason: routeReason(
          joinReason(
            `damaged ${stName} needs repair (Build priority ${buildPrio})`,
            isCriticalBreach
              ? `critical breach (${hpPct}% HP, +${repairInfo.urgencyBoost})`
              : repairInfo.urgencyBoost > 0
                ? `damaged structure (${hpPct}% HP, +${repairInfo.urgencyBoost})`
                : '',
            mentorBuild.note,
            watchRepairBoost > 0 ? `Double Watch Shifts repair readiness (+${watchRepairBoost})` : ''
          ),
          damagedAccess
        ),
        apply: () => {
          const path = routeToWork(state, pawn, damaged);
          if (!path) return false;
          pawn.path = path;
          pawn.job = {
            type: 'repair',
            targetX: damaged.x,
            targetY: damaged.y,
            progress: 0,
            progressMax: 1.6,
            label: `Repairing ${stName}`,
          };
          return true;
        },
      });
    }
  }

  const sewing = tailoringOrder(state,pawn,ambientTemp);
  if (sewing && (sewing.automatic || !handsFreeActive(state))) {
    const guildTailorBoost = guildCraftStable ? 5 : 0;
    candidates.push({
      jobType:'tailor',
      label:sewingLabel(sewing),
      score:(sewing.automatic ? (ambientTemp<=9?70:57) : 75) + guildTailorBoost,
      reason:joinReason(
        !sewing.automatic?'player sewing order':sewing.pattern==='store'?'too warm for a coat':
          sewing.pattern==='mend'?'repair worn clothing':'a warmer layer for cold weather',
        guildTailorBoost > 0 ? 'Guild Craft Standards (+5)' : ''
      ),
      apply:()=>startTailoring(state,pawn,sewing),
    });
  }

  // 7b. COOK (Only powered stoves or campfires!)
  const cookPrio = getRolePriority(pawn, 'cook');
  const ordered=cookPrio>0 && state.kitchen?.order && !storyCook(state,pawn) ? kitchenPlan(state):null;
  const dynamicMealTarget = mealTarget(state);
  const cookReservations = cookPrio > 0 && !ordered ? activeCookReservations(state, pawn.id) : { reservedRaw: 0, incomingMeals: 0 };
  if (cookPrio > 0 && (ordered ? ordered.dish :
      state.resources.raw_food - cookReservations.reservedRaw >= (handsFreeActive(state) ? 2 : 3) &&
      state.resources.meal + cookReservations.incomingMeals < dynamicMealTarget)) {
    const poweredStoves = isPowered ? (idx.structureTiles.stove ?? []) : [];
    const campfires = idx.structureTiles.campfire ?? [];
    // Up to three extra walking steps can pay for themselves during
    // stove cooking. If the stove is occupied or offline, keep the fire.
    const freeKitchen=(t:Tile)=>!t.fire && t.designation!=='deconstruct' &&
      !isTileClaimedByOther(state,pawn.id,t.x,t.y);
    const hasFire=()=>campfires.some(t=>freeKitchen(t) &&
      canColonyReach(state,pawn.x,pawn.y,t.x,t.y,true));
    const kitchens=[...poweredStoves,...campfires].filter(t=>freeKitchen(t) &&
      (t.structure?.type!=='stove' || canHeatStove(state,t,hasFire)));
    const kitchenModScore = (t: Tile) =>
      (getStationRoomWorkModifiers(state, t.x, t.y, t.structure?.type).speedMultiplier - 1) * 10;
    const cost = (t: Tile) =>
      dist(pawn.x, pawn.y, t.x + 0.5, t.y + 0.5) -
      (t.structure?.type === 'stove' ? 3 : 0) -
      kitchenModScore(t) * 0.6;
    const kitchen = kitchens.sort((a,b)=>cost(a)-cost(b)).find(t=>canColonyReach(state,pawn.x,pawn.y,t.x,t.y,true));
    if (kitchen && kitchen.structure) {
      const lowFood = state.resources.meal < colonistCount * 2;
      const lowFoodBoost = lowFood ? 14 : 0;
      const kitchenRoomBonus = Math.round(kitchenModScore(kitchen) * 0.5);
      const bulkCook = canBulkCookAtStove(state, kitchen, pawn);
      const chosenDish = bulkCook
        ? undefined
        : ordered?.dish ?? (handsFreeActive(state) && !storyCook(state, pawn) ? autoSurplusDish(state) : undefined);
      candidates.push({
        jobType: 'cook', adviserSite: kitchen,
        label: bulkCook ? 'Bulk cooking 4 meals' : 'Cooking',
        score:
          priorityScore(cookPrio) +
          pawn.skills.cooking * 1.2 +
          mentorCook.bonus +
          lowFoodBoost + provisionPriority(state,pawn,'cook') +
          kitchenRoomBonus +
          (bulkCook ? 2 : 0) +
          workSchedMod,
        reason: joinReason(
          bulkCook
            ? `bulk cooking 4 meals (${Math.floor(state.resources.meal)}/${ordered?.target ?? dynamicMealTarget}) at Cook priority ${cookPrio}`
            : lowFood
              ? `meals are low (${Math.floor(state.resources.meal)}) and Cook priority is ${cookPrio}`
              : `stocking meals (${Math.floor(state.resources.meal)}) at Cook priority ${cookPrio}`,
          mentorCook.note
        ),
        apply: () => {
          const path = findPath(state, pawn.x, pawn.y, kitchen.x, kitchen.y, {
            adjacentOk: true,
            faction: 'colony',
          });
          const d = dist(pawn.x, pawn.y, kitchen.x + 0.5, kitchen.y + 0.5);
          if (path.length === 0 && d > 1.8) return false;
          const isStove = kitchen.structure!.type === 'stove';
          pawn.path = path;
          pawn.job = bulkCook
            ? {
                type: 'cook',
                targetX: kitchen.x,
                targetY: kitchen.y,
                progress: 0,
                progressMax: recipes.standard.work,
                batch: BULK_COOK_BATCH,
                label: 'Bulk cooking 4 meals',
              }
            : {
                type: 'cook',
                targetX: kitchen.x,
                targetY: kitchen.y,
                progress: 0,
                progressMax: chosenDish ? recipes[chosenDish].work : isStove ? 1.8 : 3.2,
                label: chosenDish ? 'Cooking '+recipes[chosenDish].name : isStove ? 'Cooking Fine Meal' : 'Cooking Simple Meal',
                ...(chosenDish ? {dish:chosenDish} : {}),
              };
          beginProvision(state,pawn,'cook',kitchen);
          return true;
        },
      });
    }
  }

  const batch=workshopChoice(state,pawn);
  if (batch) {
    if (guildCraftStable) {
      candidates.push({
        ...batch,
        score: batch.score + 6,
        reason: joinReason(batch.reason, 'Guild Craft Standards (+6)'),
      });
    } else {
      candidates.push(batch);
    }
  } else if (
    idx.blueprints.length === 0 &&
    !sleepHour &&
    !needsMedicalRest &&
    !protestingPromise &&
    !pawn.carrying &&
    pawn.food >= 42 &&
    pawn.rest >= 40 &&
    pawn.bleeding <= 0 &&
    !state.pendingRaidNegotiation &&
    !state.defense &&
    idx.fireTiles.length === 0 &&
    !state.pawns.some(
      (v) =>
        !v.dead &&
        isAtCamp(v) &&
        (v.faction === 'colony'
          ? v.downed || v.bleeding > 0
          : (v.faction === 'raider' || v.faction === 'animal') && !v.downed && !v.fleeing)
    )
  ) {
    // DF/Clanfolk Autonomous Surplus Work Awareness: when blueprints & queue are
    // clear and basic survival needs are met, idle colonists pick up auto-supply
    // workshop jobs from genuine surplus instead of pacing idle on the boardwalk.
    const q = workshop(state);
    if (q.orders.length === 0) {
      const autoSurplus =
        state.autopilot?.enabled === true &&
        handsFreeActive(state) &&
        idx.shelteredBeds >= colonistCount;
      const fiber = clothStock(state).fiber;
      const wood = state.resources.wood;
      const steel = state.resources.steel;
      const rawFood = state.resources.raw_food;
      const meals = state.resources.meal;
      const med = state.resources.medicine;
      const mealFloor = Math.max(4, Math.ceil(colonistCount * 1.5));
      const surplusMealCap = rawFood >= 36 ? Math.max(dynamicMealTarget, Math.min(45, colonistCount * 10)) : Math.max(10, colonistCount * 4);
      const surplusFlourCap = rawFood >= 36 ? Math.max(8, colonistCount * 3) : 6;

      const surplusQueuePlan: Array<{ product: Product; needed: boolean; why: string }> = [
        {
          product: 'biscuits',
          needed: q.flour >= 3 && meals < surplusMealCap && rawFood >= (autoSurplus ? 4 : 12),
          why: 'auto-supply travel biscuits from surplus flour',
        },
        {
          product: 'bread',
          needed: q.flour >= 2 && meals < surplusMealCap && wood >= (autoSurplus ? 35 : 180),
          why: 'auto-supply hearth bread from surplus flour',
        },
        {
          product: 'flour',
          needed: q.flour < surplusFlourCap && rawFood >= (autoSurplus ? 10 : 20),
          why: 'auto-supply milling surplus grain into flour',
        },
        {
          product: 'picks',
          needed:
            meals >= mealFloor &&
            q.picks < 24 &&
            steel >= (autoSurplus ? 45 : 80) &&
            wood >= (autoSurplus ? 100 : 180),
          why: 'auto-supply tempered picks from surplus steel',
        },
        {
          product: 'tools',
          needed:
            meals >= mealFloor &&
            q.tools < 12 &&
            steel >= (autoSurplus ? 40 : 80) &&
            wood >= (autoSurplus ? 100 : 180),
          why: 'auto-supply carpenter tools from surplus steel & timber',
        },
        {
          product: 'tincture',
          needed:
            meals >= mealFloor &&
            med < Math.max(5, colonistCount + 1) &&
            fiber >= (autoSurplus ? 6 : 12) &&
            rawFood >= 10 &&
            wood >= (autoSurplus ? 80 : 180),
          why: 'auto-supply herbal tinctures for the infirmary',
        },
        {
          product: 'dressing',
          needed:
            meals >= mealFloor &&
            med < Math.max(5, colonistCount + 1) &&
            fiber >= (autoSurplus ? 6 : 12) &&
            wood >= (autoSurplus ? 80 : 180),
          why: 'auto-supply boiled dressings from surplus fiber',
        },
      ];

      for (const plan of surplusQueuePlan) {
        if (!plan.needed) continue;
        if (q.orders.some((o) => o.product === plan.product)) continue;
        const recipe = jobInfo(plan.product);
        const rolePrio = getRolePriority(pawn, recipe.role);
        if (rolePrio <= 0) continue;
        if (issue(state, plan.product, q)) continue;
        const stationTiles = (idx.structureTiles[recipe.bench] ?? []).filter(
          (t) =>
            t.structure?.type === recipe.bench &&
            t.structure.hp > 0 &&
            !t.fire &&
            t.designation !== 'deconstruct' &&
            !isTileClaimedByOther(state, pawn.id, t.x, t.y) &&
            canColonyReach(state, pawn.x, pawn.y, t.x, t.y, true)
        );
        if (stationTiles.length === 0) continue;
        const bestStation = stationTiles
          .slice()
          .sort(
            (a, b) =>
              getStationRoomWorkModifiers(state, b.x, b.y, recipe.bench).speedMultiplier -
                getStationRoomWorkModifiers(state, a.x, a.y, recipe.bench).speedMultiplier ||
              dist(pawn.x, pawn.y, a.x + 0.5, a.y + 0.5) - dist(pawn.x, pawn.y, b.x + 0.5, b.y + 0.5)
          )[0];
        const roomMod = getStationRoomWorkModifiers(state, bestStation.x, bestStation.y, recipe.bench);
        const roomBonus = Math.round((roomMod.speedMultiplier - 1) * 16);
        const surplusFoodBoost =
          rawFood >= 60 && (plan.product === 'flour' || plan.product === 'bread' || plan.product === 'biscuits')
            ? 4
            : 0;
        const guildAutoCraftBoost = guildCraftStable
          ? plan.product === 'picks' || plan.product === 'tools'
            ? 8
            : 6
          : 0;
        const autoCraftFestivalMod = guildAutoCraftBoost > 0 ? 0 : festivalWorkMod;
        candidates.push({
          jobType: 'workshop',
          adviserSite: bestStation,
          label: `Auto-supply: ${recipe.name}`,
          score:
            48 +
            surplusFoodBoost +
            (4 - rolePrio) * 2 +
            roomBonus +
            guildAutoCraftBoost +
            workSchedMod +
            autoCraftFestivalMod,
          reason: joinReason(
            `${plan.why} (${roomMod.summary})`,
            guildAutoCraftBoost > 0 ? `Guild Craft Standards (+${guildAutoCraftBoost})` : ''
          ),
          apply: () => {
            if (!placeBatch(state, plan.product)) return false;
            const started = workshopChoice(state, pawn);
            return started ? started.apply() : false;
          },
        });
        break;
      }
    }
  }
  if (state.weaponOrders?.items?.length && buildPrio > 0 && !handsFreeActive(state)) {
    const order = availableWeaponOrder(state, pawn);
    if (order) {
      const watchArmoryBoost =
        hasDoubleWatch && !pawnSurvivalEmergency && !hasActiveFire && !hasColonyMedicalEmergency
          ? 6
          : 0;
      const guildArmoryBoost = guildCraftStable ? 6 : 0;
      candidates.push({
        jobType: 'craft_weapon',
        label: 'Crafting at the table',
        score: 82 - buildPrio + watchArmoryBoost + guildArmoryBoost,
        reason: joinReason(
          'player armory order',
          watchArmoryBoost > 0 ? 'Double Watch Shifts armory readiness (+6)' : '',
          guildArmoryBoost > 0 ? 'Guild Craft Standards (+6)' : ''
        ),
        apply: () => startWeaponOrder(state, pawn, order.id),
      });
    }
  }

  // 7c. MINE & CHOP
  const quarry=handsFreeActive(state)?state.living?.readiness?.quarry:undefined;
  const minePrio = getRolePriority(pawn, 'miner');
  if (minePrio > 0) {
    const assigned = quarry?.worker===pawn.id ? state.tiles[quarry.y]?.[quarry.x] : undefined;
    const {tile:mineT,reason:mineTAccess} = workSite(state,pawn,
      assigned ? [assigned] : idx.designations.mine,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y) &&
        (!!assigned || !quarry || t.x!==quarry.x || t.y!==quarry.y)
    );
    if (mineT) {
      const d = dist(pawn.x, pawn.y, mineT.x + 0.5, mineT.y + 0.5);
      candidates.push({
        jobType: 'mine', adviserSite: mineT,
        label: 'Mining',
        score: assigned ? 87 :
          priorityScore(minePrio) +
          pawn.skills.mining * 1.0 +
          mentorMine.bonus +
          protestLaborPenalty +
          heavyPenalty -
          d * 0.25 +
          workSchedMod +
          festivalWorkMod,
        reason: routeReason(assigned ? 'the sandbag crew needs stone for cover' : joinReason(
          `mining order marked and Mine priority is ${minePrio}`,
          mentorMine.note,
          protestingPromise ? 'Protesting broken promise (-22)' : '',
          festivalWorkMod < 0 ? 'Festival Charter day (-5)' : ''
        ), mineTAccess),
        apply: () => {
          const path = assigned ? quarryRoute(state,pawn,mineT) : routeToWork(state,pawn,mineT);
          if (!path) return false;
          pawn.path = path;
          pawn.job = {
            type: 'mine', shiftPlan:assigned?quarry?.plan:undefined,
            targetX: mineT.x,
            targetY: mineT.y,
            label: mineT.natural === 'steel_ore' ? 'Mining Steel' : 'Mining Stone',
          };
          return true;
        },
      });
    }
  }

  const growPrio = getRolePriority(pawn, 'grower');
  if (growPrio > 0) {
    // Empty stores can strand an entire shift beside the hearth. Only an
    // authorized delivery may take priority over routine social time.
    const shortage = handsFreeActive(state) && state.resources.wood <= (state.autonomy?.policy.reserve ?? 0) &&
      pawn.food > 30 && pawn.rest > 30 && pawn.bleeding <= 0 && !protestingPromise &&
      !state.pawns.some(c=>c.faction==='colony' && !c.dead && !c.downed && c.job.type==='chop');
    const delivery = shortage && state.autonomy?.projects.find(p => p.status==='gathering' &&
      !p.blocked && p.permissionId && p.decision==='delegate');
    const assigned = delivery && idx.designations.chop.filter(t => t.natural==='tree' &&
      delivery.trees.some(pt=>pt.x===t.x && pt.y===t.y) && !isTileClaimedByOther(state,pawn.id,t.x,t.y));
    const restock = !!assigned && assigned.length > 0;
    const {tile:chopT,reason:chopTAccess} = workSite(state,pawn,
      restock ? assigned : idx.designations.chop,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    if (chopT) {
      const d = dist(pawn.x, pawn.y, chopT.x + 0.5, chopT.y + 0.5);
      candidates.push({
        jobType: 'chop', adviserSite: chopT,
        label: 'Chopping',
        score: restock ? 86 : shiftBonus(state,pawn,chopT,'chop') +
          priorityScore(growPrio) +
          pawn.skills.growing * 0.9 +
          mentorGrow.bonus +
          protestLaborPenalty +
          heavyPenalty -
          d * 0.25 +
          workSchedMod +
          festivalWorkMod,
        reason: routeReason(joinReason(
          restock ? `only ${Math.floor(state.resources.wood)} wood left, replenishing the reserve` :
          `timber marked for chopping (Grow priority ${growPrio})`,
          mentorGrow.note,
          protestingPromise ? 'Protesting broken promise (-22)' : '',
          !restock && festivalWorkMod < 0 ? 'Festival Charter day (-5)' : ''
        ), chopTAccess),
        apply: () => {
          const path = routeToWork(state,pawn,chopT);
          if (!path) return false;
          pawn.path = path;
          pawn.job = { type: 'chop', targetX: chopT.x, targetY: chopT.y, label: 'Chopping Wood' };
          return true;
        },
      });
    }

    // A ready crop gets first refusal over a wild trip when the pantry is
    // empty. Keep a reachable backup if the best crop is behind a wall.
    const emptyPantry = handsFreeActive(state) && state.resources.raw_food < 2 &&
      state.resources.meal <= mealHeld(state);
    const ripe=[...idx.designations.harvest.filter(readyToHarvest),
      ...idx.harvestTiles.filter((t) => t.natural === 'crop_rice' && t.cropGrowth >= 1)];
    const autumnHarvestBonus = getAutumnHarvestUrgencyBonus(state);
    const available=(t:Tile)=>!isTileClaimedByOther(state,pawn.id,t.x,t.y);
    const hungry=emptyPantry?workSite(state,pawn,ripe,t=>ediblePlant(t)&&available(t)):undefined;
    const {tile:harvT,reason:harvTAccess}=hungry?.tile?hungry:workSite(state,pawn,ripe,available);
    if (harvT) {
      const edible=ediblePlant(harvT);
      const harvestLabel=harvT.crop?'Harvesting '+crops[cropOf(harvT)].name:'Harvesting';
      const d = dist(pawn.x, pawn.y, harvT.x + 0.5, harvT.y + 0.5);
      const baseHarvestScore =
        priorityScore(growPrio) +
        3 +
        (edible ? provisionPriority(state, pawn, 'harvest') : 0) +
        pawn.skills.growing * 1.1 +
        mentorGrow.bonus -
        d * 0.25 +
        workSchedMod;
      const harvestScore =
        emptyPantry && edible
          ? 93
          : autumnHarvestBonus > 0
            ? Math.max(baseHarvestScore, Math.min(92, baseHarvestScore + autumnHarvestBonus))
            : baseHarvestScore;
      candidates.push({
        jobType: 'harvest', adviserSite: harvT,
        label: harvestLabel,
        score: harvestScore,
        reason: routeReason(
          joinReason(
            `ripe crops or berries ready (Grow priority ${growPrio})`,
            autumnHarvestBonus > 0
              ? `autumn harvest urgency before winter frost (+${autumnHarvestBonus})`
              : '',
            mentorGrow.note
          ),
          harvTAccess
        ),
        apply: () => {
          const path = routeToWork(state,pawn,harvT);
          if (!path) return false;
          pawn.path = path;
          pawn.job = { type: 'harvest', targetX: harvT.x, targetY: harvT.y, label: harvestLabel };
          if(edible)beginProvision(state,pawn,'harvest',harvT);
          return true;
        },
      });
    }

    // Sow empty grow tiles (skip during Winter freeze!)
    if (state.season !== 'winter' && ambientTemp > 0) {
      const {tile:sowT,reason:sowTAccess} = workSite(state,pawn,
        idx.growTiles,
        (t) => t.natural === 'none' && !t.structure && !t.blueprint && fieldSoil(t.terrain,cropPlan(t)) && !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      );
      if (sowT) {
        const d = dist(pawn.x, pawn.y, sowT.x + 0.5, sowT.y + 0.5);
        candidates.push({
          jobType: 'sow',
          label: 'Sowing',
          score: shiftBonus(state,pawn,sowT,'sow') +
            priorityScore(growPrio) -
            1 +
            pawn.skills.growing * 1.0 +
            mentorGrow.bonus -
            d * 0.25 +
            workSchedMod +
            festivalWorkMod,
          reason: routeReason(joinReason(`open farm zone ready for ${crops[cropPlan(sowT)].name.toLowerCase()} (Grow priority ${growPrio})`, mentorGrow.note), sowTAccess),
          apply: () => {
            const path = routeToWork(state,pawn,sowT);
            if (!path) return false;
            pawn.path = path;
            pawn.job = {
              type: 'sow',
              targetX: sowT.x,
              targetY: sowT.y,
              progress: 0,
              progressMax: 1.5,
              label: 'Sowing '+crops[cropPlan(sowT)].name,
            };
            return true;
          },
        });
      }
    }

    const autumnForageBonus = state.season === 'autumn' ? 4 : 0;
    if (handsFreeActive(state)) {
      const trip = (!harvT || emptyPantry) && idx.berryTiles.length ? planForage(state,pawn) : undefined;
      if (trip) {
        const {tile,path,urgent,target}=trip;
        const baseForageScore =
          priorityScore(growPrio) + 8 + mentorGrow.bonus - path.length * 0.25 + workSchedMod;
        candidates.push({
          jobType:'harvest',
          label:'Picking wild berries',
          score: urgent
            ? 92
            : autumnForageBonus > 0
              ? Math.max(baseForageScore, Math.min(90, baseForageScore + autumnForageBonus))
              : baseForageScore,
          reason: joinReason(
            urgent
              ? 'too few meals for the crew'
              : `ripe berries in sight · ${state.resources.raw_food}/${target} raw food in reserve`,
            !urgent && autumnForageBonus > 0 ? 'autumn gathering before winter frost (+4)' : '',
            mentorGrow.note
          ),
          apply:()=>{
            pawn.path=path;
            pawn.job={type:'harvest',targetX:tile.x,targetY:tile.y,label:'Picking wild berries',
              progress:0,progressMax:1.2,shiftPlan:'forage-'+state.day};
            beginProvision(state,pawn,'forage',tile);
            return true;
          },
        });
      }
    } else if (state.resources.raw_food + state.resources.meal * 2 < 14 && idx.berryTiles.length > 0) {
      const { tile: berry, reason: berryAccess } = workSite(
        state,
        pawn,
        idx.berryTiles,
        (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      );
      if (berry) {
        const d = dist(pawn.x, pawn.y, berry.x + 0.5, berry.y + 0.5);
        const baseForageScore = priorityScore(growPrio) + 8 + mentorGrow.bonus - d * 0.25;
        candidates.push({
          jobType: 'harvest',
          label: 'Foraging',
          score:
            autumnForageBonus > 0
              ? Math.max(baseForageScore, Math.min(90, baseForageScore + autumnForageBonus))
              : baseForageScore,
          reason: routeReason(
            joinReason(
              'colony food reserves are low — foraging wild berries',
              autumnForageBonus > 0 ? 'autumn gathering before winter frost (+4)' : '',
              mentorGrow.note
            ),
            berryAccess
          ),
          apply: () => {
            const path = routeToWork(state, pawn, berry);
            if (!path) return false;
            pawn.path = path;
            pawn.job = { type: 'harvest', targetX: berry.x, targetY: berry.y, label: 'Foraging Berries' };
            beginProvision(state,pawn,'harvest',berry);
            return true;
          },
        });
      }
    }
  }

  // 7d. HUNT MARKED WILDLIFE (Target-reserved & reachability checked!)
  const huntTarget = state.pawns.find(
    (p) =>
      p.faction === 'wildlife' &&
      !p.dead &&
      p.markedForHunt &&
      !isTargetPawnClaimedByOther(state, p.id, pawn.id, ['hunt']) &&
      canColonyReach(state, pawn.x, pawn.y, p.x, p.y, true)
  );
  if (huntTarget && pawn.skills.shooting >= 3) {
    candidates.push({
      jobType: 'hunt',
      label: 'Hunting',
      score: 64 + pawn.skills.shooting * 1.2 + mentorShoot.bonus + workSchedMod,
      reason: joinReason(`marked ${huntTarget.name} nearby (Shooting ${pawn.skills.shooting})`, mentorShoot.note),
      apply: () => {
        const path = findPath(state, pawn.x, pawn.y, huntTarget.x, huntTarget.y, {
          adjacentOk: true,
          faction: 'colony',
        });
        if (path.length === 0 && dist(pawn.x, pawn.y, huntTarget.x, huntTarget.y) > 1.8) return false;
        pawn.path = path;
        pawn.job = { type: 'hunt', targetId: huntTarget.id, label: `Hunting ${huntTarget.name}` };
        return true;
      },
    });
  }

  // 7e. RESEARCH (Never sit at desk with activeTech === null or all techs unlocked; yield during critical camp upkeep!)
  const resPrio = getRolePriority(pawn, 'researcher');
  const desks = idx.structureTiles.research_bench ?? [];
  const allTechsUnlocked = TECH_TREE.every((t) => Boolean(state.research.unlocked[t.id]));
  const activeTechId = state.research.activeTech;
  const activeTechDef = activeTechId ? TECH_TREE.find((t) => t.id === activeTechId) : undefined;
  const hasValidActiveTech = Boolean(
    !allTechsUnlocked &&
      activeTechDef &&
      !state.research.unlocked[activeTechDef.id] &&
      (activeTechDef.requires ?? []).every((pre) => Boolean(state.research.unlocked[pre]))
  );
  const haulPrioPreview = getRolePriority(pawn, 'hauler');
  if (resPrio > 0 && desks.length > 0 && hasValidActiveTech && activeTechDef) {
    const claim = scholarsDesk(state, pawn);
    if (claim) {
      const { desk, path, owner } = claim;
      const focused = researchOnly(pawn);
      const techName = activeTechDef.name;
      const primeDayWork = state.hour >= 8 && state.hour < 17;
      const hasWaitingBlueprints =
        buildPrio > 0 &&
        idx.blueprints.some(
          (t) =>
            !(t.blueprint?.playerOrder && handsFreeActive(state)) &&
            !projectOnHold(state, t) &&
            !isTileClaimedByOther(state, pawn.id, t.x, t.y)
        );
      const hasCriticalBlueprints =
        buildPrio > 0 &&
        idx.blueprints.some(
          (t) =>
            Boolean(t.blueprint && isCriticalCampStructure(t.blueprint.structure)) &&
            !(t.blueprint?.playerOrder && handsFreeActive(state)) &&
            !projectOnHold(state, t) &&
            !isTileClaimedByOther(state, pawn.id, t.x, t.y)
        );
      const hasUrgentDamagedStructures =
        buildPrio > 0 &&
        idx.damagedStructures.some(
          (t) =>
            Boolean(t.structure && t.structure.hp < t.structure.maxHp * 0.75) &&
            !wallReserved(state, t) &&
            !isTileClaimedByOther(state, pawn.id, t.x, t.y)
        );
      const hasUrgentWoodOrders =
        growPrio > 0 &&
        state.resources.wood < 25 &&
        idx.designations.chop.some((t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y));
      const hasUrgentSteelOrders =
        minePrio > 0 &&
        state.resources.steel < 30 &&
        idx.designations.mine.some((t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y));
      const hasHeavyIndoorBlood = idx.filthTiles.some(
        (t) =>
          (t.filth ?? 0) >= 0.65 &&
          isTileEnclosed(state, t.x, t.y) &&
          !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      );
      const hasReadyCrops =
        growPrio > 0 &&
        (idx.designations.harvest.some(
          (t) => readyToHarvest(t) && !isTileClaimedByOther(state, pawn.id, t.x, t.y)
        ) ||
          idx.harvestTiles.some(
            (t) =>
              t.natural === 'crop_rice' &&
              t.cropGrowth >= 1 &&
              !isTileClaimedByOther(state, pawn.id, t.x, t.y)
          ));
      const hasLooseItems =
        haulPrioPreview > 0 &&
        idx.stockpileTiles.length > 0 &&
        state.groundItems.some((gi) => {
          const t = state.tiles[Math.floor(gi.y)]?.[Math.floor(gi.x)];
          return Boolean(
            t &&
              t.zone !== 'stockpile' &&
              !isItemClaimedByOther(state, gi.id, pawn.id) &&
              hasStorage(state, gi)
          );
        });
      const hasActiveWorkshopOrders = Boolean(batch) || workshop(state).orders.length > 0;
      const criticalCampUpkeepWaiting =
        hasUrgentDamagedStructures ||
        hasCriticalBlueprints ||
        hasUrgentWoodOrders ||
        hasUrgentSteelOrders ||
        hasHeavyIndoorBlood;
      const villageWorkSoftener =
        !focused &&
        resPrio >= 2 &&
        primeDayWork &&
        (hasWaitingBlueprints || hasReadyCrops || hasLooseItems || hasActiveWorkshopOrders)
          ? -8
          : 0;
      const researchYieldPenalty =
        !focused && criticalCampUpkeepWaiting ? -12 : villageWorkSoftener;
      const guildResearchBoost = guildCraftStable ? 6 : 0;
      const resFestivalMod = guildResearchBoost > 0 || focused ? 0 : festivalWorkMod;
      candidates.push({
        jobType: 'research',
        adviserSite: desk,
        label: 'Research',
        score: Math.max(
          focused ? 81 : 0,
          priorityScore(resPrio) +
            pawn.skills.intellectual * 1.3 +
            mentorResearch.bonus +
            workSchedMod +
            researchYieldPenalty +
            guildResearchBoost +
            resFestivalMod
        ),
        reason: joinReason(
          focused
            ? 'Research is my only assigned work. Studying ' + techName
            : `researching ${techName} (Tech priority ${resPrio}, Intellect ${pawn.skills.intellectual})`,
          mentorResearch.note,
          researchYieldPenalty === -12
            ? 'yielding to critical camp upkeep (-12)'
            : researchYieldPenalty < 0
              ? 'yielding to daytime village work (-8)'
              : '',
          guildResearchBoost > 0 ? 'Guild Craft Standards (+6)' : '',
          resFestivalMod < 0 ? 'Festival Charter day (-5)' : ''
        ),
        apply: () => {
          if (owner) {
            owner.path = [];
            owner.job = { type: 'idle', label: 'Handing over the desk' };
            owner.idleWaitUntil = 0;
          }
          pawn.path = path;
          pawn.job = { type: 'research', targetX: desk.x, targetY: desk.y, label: 'Researching' };
          return true;
        },
      });
    }
  }

  // 7f. HAULING (Ground-item reserved & reachability checked!) & CLEANING FILTH
  const haulPrio = haulPrioPreview;
  if (haulPrio > 0) {
    const delivery=stockDeliveryChoice(state,pawn);
    if (delivery) candidates.push({...delivery,score:(delivery.orderedWeapon?88-haulPrio:priorityScore(haulPrio)+6)+
      protestLaborPenalty+heavyPenalty+workSchedMod});
    const looseItem =
      idx.stockpileTiles.length > 0
        ? nearestGroundItem(state.groundItems, pawn.x, pawn.y, (gi) => {
            const t = state.tiles[Math.floor(gi.y)]?.[Math.floor(gi.x)];
            return Boolean(
              t &&
                t.zone !== 'stockpile' &&
                !isItemClaimedByOther(state, gi.id, pawn.id) &&
                hasStorage(state, gi) &&
                canColonyReach(state, pawn.x, pawn.y, gi.x, gi.y, true)
            );
          })
        : null;
    if (looseItem) {
      const d = dist(pawn.x, pawn.y, looseItem.x, looseItem.y);
      candidates.push({
        jobType: 'haul',
        label: 'Hauling',
        score: priorityScore(haulPrio) + protestLaborPenalty + heavyPenalty - d * 0.2 + workSchedMod + festivalWorkMod,
        reason: joinReason(
          `loose ${looseItem.type.replace('_', ' ')} outside stockpile (Haul priority ${haulPrio})`,
          protestingPromise ? 'Protesting broken promise (-22)' : '',
          festivalWorkMod < 0 ? 'Festival Charter day (-5)' : ''
        ),
        apply: () => {
          const path = findPath(state, pawn.x, pawn.y, looseItem.x, looseItem.y, {
            adjacentOk: true,
            faction: 'colony',
          });
          if (path.length === 0 && d > 1.8) return false;
          pawn.path = path;
          pawn.job = {
            type: 'haul',
            targetId: looseItem.id,
            targetX: Math.floor(looseItem.x),
            targetY: Math.floor(looseItem.y),
            label: `Hauling ${looseItem.type.replace(/_/g, ' ')}`,
          };
          return true;
        },
      });
    }

    if (idx.filthTiles.length > 0) {
      const {
        tile: filth,
        info: filthInfo,
        reason: filthAccess,
      } = pickPriorityFilthSite(
        state,
        pawn,
        idx.filthTiles,
        (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      );
      if (filth && filthInfo) {
        const isHeavyIndoorBlood = filthInfo.isIndoor && filthInfo.filthLevel >= 0.65;
        const cleanSchedMod = isHeavyIndoorBlood ? 0 : workSchedMod;
        const cleanFestivalMod =
          filthInfo.isVitalRoom && filthInfo.filthLevel >= 0.65 ? 0 : festivalWorkMod;
        const cleanScore = Math.min(
          80,
          priorityScore(haulPrio) -
            10 +
            filthInfo.urgencyBoost +
            protestLaborPenalty +
            cleanSchedMod +
            cleanFestivalMod
        );
        const filthPct = Math.round(filthInfo.filthLevel * 100);
        const cleanHeadline =
          filthInfo.isVitalRoom && filthInfo.filthLevel >= 0.65
            ? `heavy blood & filth (${filthPct}%) in ${filthInfo.zoneLabel} (+${filthInfo.urgencyBoost})`
            : filthInfo.urgencyBoost > 0
              ? `indoor filth (${filthPct}%) in ${filthInfo.zoneLabel} (+${filthInfo.urgencyBoost})`
              : `colony floors need cleaning (Haul priority ${haulPrio})`;
        candidates.push({
          jobType: 'clean',
          label: 'Cleaning',
          score: cleanScore,
          reason: routeReason(
            joinReason(
              cleanHeadline,
              protestingPromise ? 'Protesting broken promise (-22)' : '',
              cleanFestivalMod < 0 ? 'Festival Charter day (-5)' : ''
            ),
            filthAccess
          ),
          apply: () => {
            const path = routeToWork(state, pawn, filth);
            if (!path) return false;
            pawn.path = path;
            pawn.job = {
              type: 'clean',
              targetX: filth.x,
              targetY: filth.y,
              progress: 0,
              progressMax: 1.5,
              label: isHeavyIndoorBlood
                ? `Scrubbing ${filthInfo.zoneLabel}`
                : 'Cleaning floor',
            };
            return true;
          },
        });
      }
    }
  } else if (idx.filthTiles.length > 0 && !researchOnly(pawn)) {
    const hasAnyEnabledWorkRole =
      buildPrio > 0 ||
      minePrio > 0 ||
      growPrio > 0 ||
      cookPrio > 0 ||
      docPrio > 0 ||
      resPrio > 0;
    const hasUrgentCoreJob = candidates.some(
      (c) =>
        c.jobType === 'firefight' ||
        c.jobType === 'rescue' ||
        c.jobType === 'tend' ||
        c.jobType === 'build' ||
        c.jobType === 'repair' ||
        c.jobType === 'deconstruct' ||
        c.jobType === 'cook' ||
        c.jobType === 'harvest' ||
        c.jobType === 'sow' ||
        c.jobType === 'chop' ||
        c.jobType === 'mine' ||
        c.jobType === 'craft_weapon' ||
        c.jobType === 'tailor' ||
        c.jobType === 'workshop'
    );
    if (hasAnyEnabledWorkRole && !hasUrgentCoreJob) {
      const {
        tile: bloodTile,
        info: bloodInfo,
        reason: bloodAccess,
      } = pickPriorityFilthSite(
        state,
        pawn,
        idx.filthTiles,
        (t) =>
          !isTileClaimedByOther(state, pawn.id, t.x, t.y) &&
          (t.filth ?? 0) >= 0.65 &&
          isTileEnclosed(state, t.x, t.y)
      );
      if (bloodTile && bloodInfo) {
        const bloodPct = Math.round(bloodInfo.filthLevel * 100);
        const emergencyCleanScore = Math.min(
          71,
          (sleepHour ? 60 : bloodInfo.isVitalRoom ? 70 : 62) +
            protestLaborPenalty +
            (bloodInfo.isVitalRoom ? 0 : festivalWorkMod)
        );
        candidates.push({
          jobType: 'clean',
          label: 'Cleaning',
          score: emergencyCleanScore,
          reason: routeReason(
            joinReason(
              `heavy indoor blood (${bloodPct}%) in ${bloodInfo.zoneLabel} — scrubbing while free from core work`,
              protestingPromise ? 'Protesting broken promise (-22)' : ''
            ),
            bloodAccess
          ),
          apply: () => {
            const path = routeToWork(state, pawn, bloodTile);
            if (!path) return false;
            pawn.path = path;
            pawn.job = {
              type: 'clean',
              targetX: bloodTile.x,
              targetY: bloodTile.y,
              progress: 0,
              progressMax: 1.5,
              label: `Scrubbing ${bloodInfo.zoneLabel}`,
            };
            return true;
          },
        });
      }
    }
  }

  // 7g. DOUBLE WATCH SHIFTS: Perimeter Watch Patrol when raiders or perimeter risks exist
  if (
    hasDoubleWatch &&
    hasPerimeterRisk &&
    !hasActiveFire &&
    !hasColonyMedicalEmergency &&
    !pawnSurvivalEmergency &&
    !sleepHour &&
    !pawn.isYouth &&
    (pawn.age ?? 25) >= 18 &&
    pawn.hp >= pawn.maxHp * 0.75
  ) {
    const watchPosts = [
      ...(idx.structureTiles.turret ?? []),
      ...(idx.structureTiles.sandbag ?? []),
      ...(idx.structureTiles.spike_trap ?? []),
      ...(idx.structureTiles.mortar ?? []),
      ...(idx.structureTiles.door ?? []),
    ].filter(
      (t) =>
        Boolean(t.structure && t.structure.hp > 0 && !t.fire && t.designation !== 'deconstruct') &&
        dist(pawn.x, pawn.y, t.x + 0.5, t.y + 0.5) > 2.2 &&
        !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    );
    const patrolPost = nearestFromList(watchPosts, pawn.x, pawn.y, (t) =>
      canColonyReach(state, pawn.x, pawn.y, t.x, t.y, true)
    );
    if (patrolPost) {
      const watchScore =
        56 + (hasActiveThreat ? 8 : 0) + Math.min(6, Math.round(pawn.skills.shooting * 0.5));
      candidates.push({
        jobType: 'move',
        label: 'Perimeter Watch',
        score: watchScore,
        reason: hasActiveThreat
          ? 'Double Watch Shifts — patrolling perimeter defenses during active threat'
          : 'Double Watch Shifts — patrolling perimeter defenses amid threat risk',
        apply: () => {
          const path = findPath(state, pawn.x, pawn.y, patrolPost.x, patrolPost.y, {
            adjacentOk: true,
            faction: 'colony',
          });
          if (path.length === 0) return false;
          pawn.path = path;
          pawn.job = {
            type: 'move',
            targetX: patrolPost.x,
            targetY: patrolPost.y,
            label: 'Patrolling perimeter watch',
          };
          return true;
        },
      });
    }
  }

  // 8. LIVING COLONY AUTONOMY ("ANT-FARM WATCHABILITY"!)
  const joyNeed = 100 - (pawn.joy ?? 75);
  const socialNeed = 100 - (pawn.social ?? 75);
  const griefBoost = griefMem ? 14 : 0;
  const griefNote = griefMem ? `Grieving loss of ${griefName}` : '';
  const protestLeisureBoost = protestingPromise ? 22 : 0;
  const protestNote = protestingPromise ? 'Protesting broken promise' : '';
  const calmWorkday = !hearthTime && !griefMem && !protestingPromise;

  const festivalCelebrationActive = isFestivalDay && !anyEmergencyForLeisure;
  const civicVenueParts: string[] = [];
  const civicSocialParts: string[] = [];
  let civicVenueBoost = 0;
  let civicSocialBoost = 0;
  if (!anyEmergencyForLeisure) {
    if (hasOpenHearth) {
      civicVenueBoost += 6;
      civicSocialBoost += 4;
      civicVenueParts.push('Open Hearth Hospitality (+6)');
      civicSocialParts.push('Open Hearth Hospitality (+4)');
    }
    if (festivalCelebrationActive) {
      const festVenuePts = festivalWorkMult < 1 ? 18 : 14;
      const festSocialPts = festivalWorkMult < 1 ? 14 : 10;
      civicVenueBoost += festVenuePts;
      civicSocialBoost += festSocialPts;
      civicVenueParts.push(
        festivalWorkMult < 1
          ? `Festival Day & Charter (+${festVenuePts})`
          : `Festival Day celebration (+${festVenuePts})`
      );
      civicSocialParts.push(
        festivalWorkMult < 1
          ? `Festival Day & Charter (+${festSocialPts})`
          : `Festival Day celebration (+${festSocialPts})`
      );
    } else if (hasFestivalCharter) {
      civicVenueBoost += 3;
      civicSocialBoost += 3;
      civicVenueParts.push('Festival Charter (+3)');
      civicSocialParts.push('Festival Charter (+3)');
    }
  }
  const civicVenueNote = civicVenueParts.join(', ');
  const civicSocialNote = civicSocialParts.join(', ');

  // 8a. Seek a friend / colonist to socialize with!
  const wantsCompany =
    socialNeed > (hasOpenHearth && !anyEmergencyForLeisure ? 18 : 28) ||
    hearthTime ||
    Boolean(griefMem) ||
    festivalCelebrationActive;
  const otherCol = wantsCompany && findCompanion(state, pawn, 16, !!griefMem);
  if (otherCol) {
    const rel = getRelation(state, pawn.id, otherCol.id);
    const rawSocScore =
      34 +
      socialNeed * 0.45 +
      (hearthTime ? 16 : 0) +
      (rel.opinion > 15 ? 8 : 0) +
      griefBoost +
      civicSocialBoost +
      (pawn.trait === 'Socialite' ? 10 : pawn.trait === 'Loner' ? -15 : 0);
    const socScore = festivalCelebrationActive
      ? Math.min(sleepHour ? 60 : 66, Math.max(sleepHour ? 50 : 58, rawSocScore))
      : calmWorkday && (pawn.social ?? 75) >= 60
        ? Math.min(rawSocScore, 34 + civicSocialBoost)
        : civicSocialBoost > 0 && !griefMem
          ? Math.min(68, rawSocScore)
          : rawSocScore;
    candidates.push({
      jobType: 'socialize',
      label: 'Socializing',
      score: socScore,
      reason: joinReason(
        festivalCelebrationActive
          ? `celebrating festival day with ${otherCol.name}`
          : hearthTime
            ? `evening hearth hour — catching up with ${otherCol.name}`
            : `seeking companionship with ${otherCol.name} (social ${Math.round(pawn.social ?? 75)}%)`,
        griefNote,
        civicSocialNote
      ),
      apply: () => {
        const path = findPath(state, pawn.x, pawn.y, otherCol.x, otherCol.y, {
          adjacentOk: true,
          faction: 'colony',
        });
        if (!path.length && dist(pawn.x, pawn.y, otherCol.x, otherCol.y) > 2.2) return false;
        pawn.path = path;
        pawn.job = {
          type: 'socialize',
          targetId: otherCol.id,
          targetX: Math.floor(otherCol.x),
          targetY: Math.floor(otherCol.y),
          progress: 0,
          progressMax: 2.4,
          label: `Chatting with ${otherCol.name}`,
        };
        return true;
      },
    });
  }

  // 8b. Evening Hearthside Gathering around Campfire / Dining Table!
  const severeWeather = classifySevereWeather(state);
  const hearthSpot = nearestFromList(
    [...(idx.structureTiles.campfire ?? []), ...(idx.structureTiles.table ?? [])],
    pawn.x,
    pawn.y
  );
  if (
    hearthSpot &&
    (hearthTime ||
      joyNeed > (hasOpenHearth && !anyEmergencyForLeisure ? 18 : 30) ||
      Boolean(griefMem) ||
      protestingPromise ||
      festivalCelebrationActive)
  ) {
    const outdoorSeverePenalty =
      severeWeather &&
      !isTileEnclosed(state, hearthSpot.x, hearthSpot.y) &&
      !griefMem &&
      !protestingPromise &&
      !festivalCelebrationActive
        ? -16
        : 0;
    const rawHearthScore =
      36 +
      joyNeed * 0.35 +
      (hearthTime ? 18 : 0) +
      griefBoost +
      protestLeisureBoost +
      civicSocialBoost +
      outdoorSeverePenalty;
    const hearthScore = festivalCelebrationActive
      ? Math.min(sleepHour ? 60 : 66, Math.max(sleepHour ? 50 : 58, rawHearthScore))
      : calmWorkday && (pawn.joy ?? 75) >= 60
        ? Math.min(rawHearthScore, 34 + civicSocialBoost)
        : civicSocialBoost > 0 && !griefMem && !protestingPromise
          ? Math.min(68, rawHearthScore)
          : rawHearthScore;
    candidates.push({
      jobType: 'hearth',
      label: protestingPromise ? 'Hearthside Protest' : 'Hearthside',
      score: hearthScore,
      reason: joinReason(
        protestingPromise
          ? 'Protesting broken promise'
          : festivalCelebrationActive
            ? 'gathering at the hearth for festival celebrations'
            : hearthTime
              ? 'evening hearthside leisure window'
              : `seeking comfort & joy (${Math.round(pawn.joy ?? 75)}%)`,
        griefNote,
        protestingPromise ? '' : civicSocialNote
      ),
      apply: () => {
        const path = findPath(state, pawn.x, pawn.y, hearthSpot.x, hearthSpot.y, {
          adjacentOk: true,
          faction: 'colony',
        });
        pawn.path = path;
        pawn.job = {
          type: 'hearth',
          targetX: hearthSpot.x,
          targetY: hearthSpot.y,
          progress: 0,
          progressMax: 4.5,
          label: protestingPromise ? 'Protesting broken promise' :
            hearthSpot.structure?.type==='table'?'Relaxing at the table':'Relaxing by hearth',
        };
        return true;
      },
    });
  }

  // 8c. Social & Entertainment Venues (Frontier Tavern, Hearth Cafe, Entertainment Hall, Horseshoes)
  const socialVenue = findSocialVenueTile(state, pawn);
  const recTile =
    socialVenue && socialVenue.venueKind !== 'table'
      ? socialVenue.tile
      : nearestFromList(idx.structureTiles.horseshoe_pin ?? [], pawn.x, pawn.y);
  const recKind = recTile?.structure?.type;
  const isRealSocialVenue =
    recKind === 'tavern_bar' || recKind === 'hearth_cafe' || recKind === 'game_hall';
  const hasRealSocialVenue =
    (idx.structureCounts.tavern_bar ?? 0) > 0 ||
    (idx.structureCounts.hearth_cafe ?? 0) > 0 ||
    (idx.structureCounts.game_hall ?? 0) > 0;
  const pawnStress = (pawn as Pawn & { psychology?: { stress?: number } }).psychology?.stress ?? 0;
  const venueStressBonus =
    recKind === 'tavern_bar' ? 8 : recKind === 'hearth_cafe' || recKind === 'game_hall' ? 6 : 0;
  const venueEveningWindow = hearthTime || state.hour >= 17 || state.hour < 7;
  const recentlyVisitedVenue = pawn.thoughts.some(
    (t) =>
      (t.id === 'visited_tavern' || t.id === 'visited_cafe' || t.id === 'visited_game_hall') &&
      t.expiresAt > state.gameTime
  );
  const recEligible = isRealSocialVenue
    ? venueEveningWindow ||
      joyNeed > (hasOpenHearth && !anyEmergencyForLeisure ? 5 : 12) ||
      festivalCelebrationActive ||
      pawnStress >= 35 ||
      protestingPromise
    : joyNeed > 20 || hearthTime || festivalCelebrationActive || protestingPromise || pawnStress >= 65;

  const pushVenueCandidate = (
    targetTile: Tile,
    kind: string | undefined,
    score: number,
    customReason?: string
  ) => {
    const venueActionLabel =
      kind === 'tavern_bar'
        ? 'Unwinding at Frontier Tavern'
        : kind === 'hearth_cafe'
          ? 'Relaxing at Hearth Cafe'
          : kind === 'game_hall'
            ? 'Playing at Entertainment Hall'
            : 'Playing Horseshoes';
    const venueReason =
      customReason ??
      (kind === 'tavern_bar'
        ? `unwinding at the Frontier Tavern (joy ${Math.round(pawn.joy ?? 75)}%)`
        : kind === 'hearth_cafe'
          ? `warming up at the Hearth Cafe (joy ${Math.round(pawn.joy ?? 75)}%)`
          : kind === 'game_hall'
            ? `enjoying games & music at the Entertainment Hall (joy ${Math.round(pawn.joy ?? 75)}%)`
            : `joy is at ${Math.round(pawn.joy ?? 75)}% — playing horseshoes`);
    candidates.push({
      jobType: 'recreation',
      label:
        kind === 'tavern_bar'
          ? 'Tavern'
          : kind === 'hearth_cafe'
            ? 'Cafe'
            : kind === 'game_hall'
              ? 'Game Hall'
              : 'Recreation',
      score,
      reason: joinReason(
        protestingPromise ? 'Protesting broken promise' : venueReason,
        protestingPromise ? 'refusing routine chores for recreation' : '',
        protestingPromise ? '' : isRealSocialVenue ? civicVenueNote : civicSocialNote
      ),
      apply: () => {
        const path = findPath(state, pawn.x, pawn.y, targetTile.x, targetTile.y, {
          adjacentOk: true,
          faction: 'colony',
        });
        if (!path.length && dist(pawn.x, pawn.y, targetTile.x + 0.5, targetTile.y + 0.5) > 1.8) {
          return false;
        }
        pawn.path = path;
        pawn.job = {
          type: 'recreation',
          targetX: targetTile.x,
          targetY: targetTile.y,
          progress: 0,
          progressMax: 4.0,
          label: protestingPromise ? 'Protesting broken promise' : venueActionLabel,
        };
        return true;
      },
    });
  };

  if (recTile && recEligible) {
    let recScore: number;
    if (isRealSocialVenue) {
      const highPriorityVenueNeed =
        venueEveningWindow ||
        festivalCelebrationActive ||
        pawnStress >= 45 ||
        (pawn.joy ?? 75) < 70 ||
        protestingPromise;
      const alreadyRefreshed =
        recentlyVisitedVenue &&
        (pawn.joy ?? 75) >= 88 &&
        pawnStress < 25 &&
        !protestingPromise &&
        !festivalCelebrationActive;
      const rawVenueScore =
        42 +
        Math.min(18, joyNeed * 0.42) +
        (hearthTime ? 12 : venueEveningWindow ? 8 : 0) +
        venueStressBonus +
        (pawnStress >= 65 ? 10 : pawnStress >= 45 ? 7 : pawnStress >= 35 ? 3 : 0) +
        protestLeisureBoost +
        civicVenueBoost;
      if (highPriorityVenueNeed && !alreadyRefreshed) {
        if (protestingPromise) {
          recScore = Math.min(78, Math.max(58, rawVenueScore));
        } else if (sleepHour) {
          // Keep below scheduled sleep (68) for tired colonists while staying decisive for rested/Night Owls
          recScore = Math.min(62, Math.max(54, rawVenueScore));
        } else if (festivalCelebrationActive) {
          // Festival Day celebration: beats routine chores (~50-65) while staying strictly below emergencies (warm_up 72, hungry 84, fire 100+)
          recScore = Math.min(70, Math.max(62, rawVenueScore));
        } else if (!venueEveningWindow) {
          // Daytime stressed/low-joy break: decisive over routine chores while letting urgent work + morale directives coordinate
          recScore = Math.min(civicVenueBoost > 0 ? 69 : 66, Math.max(54, rawVenueScore));
        } else {
          // Evening/morning social hour: decisive 54..72 (capped at 71 when edict-boosted so warm_up 72 always wins)
          recScore = Math.min(civicVenueBoost > 0 ? 71 : 72, Math.max(54, rawVenueScore));
        }
      } else if (pawnStress >= 35 && !alreadyRefreshed) {
        recScore = Math.min(46 + civicVenueBoost, rawVenueScore);
      } else {
        recScore = Math.min(35 + civicVenueBoost, rawVenueScore);
      }
    } else {
      const rawRecScore =
        35 +
        joyNeed * 0.45 +
        (hearthTime ? 12 : 0) +
        venueStressBonus +
        (pawnStress >= 65 ? 10 : 0) +
        protestLeisureBoost +
        civicSocialBoost;
      recScore = festivalCelebrationActive
        ? Math.min(sleepHour ? 58 : 64, Math.max(sleepHour ? 48 : 54, rawRecScore))
        : calmWorkday && (pawn.joy ?? 75) >= 60 && pawnStress < 65
          ? Math.min(rawRecScore, 34 + civicSocialBoost)
          : rawRecScore;
    }

    if (
      severeWeather &&
      !isTileEnclosed(state, recTile.x, recTile.y) &&
      !protestingPromise &&
      !festivalCelebrationActive
    ) {
      recScore = Math.max(12, recScore - 16);
    }

    pushVenueCandidate(recTile, recKind, recScore);

    // Expose alternate built social venues at -4 so council morale directives & fallback routing can target any built hall
    if (isRealSocialVenue) {
      const altKinds: Array<'tavern_bar' | 'hearth_cafe' | 'game_hall'> = [
        'tavern_bar',
        'hearth_cafe',
        'game_hall',
      ];
      for (const altKind of altKinds) {
        if (altKind === recKind) continue;
        const altTile = nearestFromList(
          idx.structureTiles[altKind] ?? [],
          pawn.x,
          pawn.y,
          (t) =>
            Boolean(t.structure && t.structure.hp > 0 && !t.fire && t.designation !== 'deconstruct') &&
            canColonyReach(state, pawn.x, pawn.y, t.x, t.y, true)
        );
        if (altTile) {
          pushVenueCandidate(altTile, altKind, Math.max(30, recScore - 4));
        }
      }
    }
  }

  // Fallback protest vigil when no campfire/table/venue is built yet
  if (protestingPromise && !hearthSpot && !recTile) {
    candidates.push({
      jobType: 'hearth',
      label: 'Protest Vigil',
      score: 36 + joyNeed * 0.35 + protestLeisureBoost + griefBoost,
      reason: joinReason(protestNote, griefNote),
      apply: () => {
        pawn.path = [];
        pawn.job = {
          type: 'hearth',
          progress: 0,
          progressMax: 3.5,
          label: 'Protesting broken promise',
        };
        return true;
      },
    });
  }

  // 8d. Play with Pet (Rex)
  const pet = state.pawns.find((p) => p.faction === 'pet' && !p.dead);
  const opportunity = pet && petBreak(state, pawn, pet);
  const productiveWorkHours = !hearthTime && !sleepHour && state.hour >= 7 && state.hour < 17;
  const allowCasualPetRoll = !hasRealSocialVenue && !productiveWorkHours;
  if (
    pet &&
    (joyNeed > 20 ||
      (allowCasualPetRoll && simulationRandom() < 0.18) ||
      (opportunity?.busy && joyNeed > 4))
  ) {
    const rawPetScore = 32 + joyNeed * 0.32 + (opportunity?.busy ? 16 : 0) + (opportunity?.preferred ? 5 : 0);
    const outdoorPetPenalty = severeWeather && !isTileEnclosed(state, pet.x, pet.y) ? -10 : 0;
    const petScore =
      (calmWorkday && !opportunity?.busy && (pawn.joy ?? 75) >= 60
        ? Math.min(rawPetScore, 33)
        : rawPetScore) + outdoorPetPenalty;
    candidates.push({
      jobType: 'play_pet',
      label: `Play with ${pet.name}`,
      score: petScore,
      reason: `lifting spirits with colony pet ${pet.name}`,
      apply: () => {
        const path = findPath(state, pawn.x, pawn.y, pet.x, pet.y, {
          adjacentOk: true,
          faction: 'colony',
        });
        pawn.path = path;
        pawn.job = {
          type: 'play_pet',
          targetId: pet.id,
          progress: 0,
          progressMax: 2.5,
          label: `Playing with ${pet.name}`,
        };
        startGame(state, pawn, pet, opportunity);
        return true;
      },
    });
  }

  // 8e. Visit a Fallen Colonist's Grave
  const filledGrave = nearestFromList(
    idx.structureTiles.grave ?? [],
    pawn.x,
    pawn.y,
    (t) => Boolean(t.structure?.buriedName)
  );
  const recentVisit = pawn.thoughts.some(t=>t.id==='paid_respects'&&t.expiresAt>state.gameTime);
  if (filledGrave && !recentVisit && (Boolean(griefMem) || simulationRandom() < 0.22) &&
      canColonyReach(state,pawn.x,pawn.y,filledGrave.x,filledGrave.y,true)) {
    candidates.push({
      jobType: 'visit_grave',
      label: 'Visit Grave',
      score: 34 + griefBoost,
      reason: joinReason(`paying respects to ${filledGrave.structure?.buriedName}`, griefNote),
      apply: () => {
        const path = findPath(state, pawn.x, pawn.y, filledGrave.x, filledGrave.y, {
          adjacentOk: true,
          faction: 'colony',
        });
        if(!path.length&&Math.hypot(pawn.x-filledGrave.x-.5,pawn.y-filledGrave.y-.5)>1.6)return false;
        pawn.path = path;
        pawn.job = {
          type: 'visit_grave',
          targetX: filledGrave.x,
          targetY: filledGrave.y,
          progress: 0,
          progressMax: 3.5,
          label: `Visiting ${filledGrave.structure?.buriedName}'s grave`,
        };
        return true;
      },
    });
  }

  // 8f. Shelter indoors during severe weather (storm / cold_snap / heat_wave) or heavy rain!
  if (severeWeather && isSevereWeatherShelterRecommended(state, pawn) && idx.rooms.size > 0) {
    const shelterSpot = findSevereWeatherShelterSpot(state, pawn, severeWeather, isPowered);
    if (shelterSpot) {
      const d = dist(pawn.x, pawn.y, shelterSpot.tile.x + 0.5, shelterSpot.tile.y + 0.5);
      const shelterScore = (shelterSpot.hasClimateFixture ? 62 : 56) - Math.min(4, d * 0.15);
      const weatherLabel =
        severeWeather === 'cold_snap'
          ? 'cold snap'
          : severeWeather === 'heat_wave'
            ? 'heat wave'
            : 'storm';
      const climateDetail =
        shelterSpot.hasClimateFixture && shelterSpot.fixtureName
          ? severeWeather === 'heat_wave'
            ? `seeking cool indoor shelter near ${shelterSpot.fixtureName}`
            : `seeking warm indoor shelter near ${shelterSpot.fixtureName}`
          : 'taking shelter inside an enclosed room';
      candidates.push({
        jobType: 'shelter',
        label: 'Indoor Shelter',
        score: shelterScore,
        reason: `severe ${weatherLabel} outside — ${climateDetail}`,
        apply: () => {
          const landing = pickIndoorLandingTile(state, pawn, shelterSpot.tile);
          const path = findPath(state, pawn.x, pawn.y, landing.x, landing.y, {
            adjacentOk: landing.adjacentOk,
            faction: 'colony',
          });
          if (!path.length && dist(pawn.x, pawn.y, landing.x + 0.5, landing.y + 0.5) > 1.8) {
            return false;
          }
          pawn.path = path;
          pawn.job = {
            type: 'shelter',
            targetX: landing.x,
            targetY: landing.y,
            progress: 0,
            progressMax: 4.5,
            label: `Sheltering from ${weatherLabel}`,
          };
          return true;
        },
      });
    }
  } else if (state.weather.type === 'rain' && !indoors && idx.rooms.size > 0) {
    const indoorBedOrTable = nearestFromList(
      [...(idx.structureTiles.table ?? []), ...(idx.structureTiles.bed ?? [])],
      pawn.x,
      pawn.y,
      (t) => isTileEnclosed(state, t.x, t.y)
    );
    if (indoorBedOrTable) {
      candidates.push({
        jobType: 'shelter',
        label: 'Shelter',
        score: 38,
        reason: 'heavy rain outside — moving into an enclosed room',
        apply: () => {
          const path = findPath(state, pawn.x, pawn.y, indoorBedOrTable.x, indoorBedOrTable.y, {
            adjacentOk: true,
            faction: 'colony',
          });
          pawn.path = path;
          pawn.job = {
            type: 'shelter',
            targetX: indoorBedOrTable.x,
            targetY: indoorBedOrTable.y,
            progress: 0,
            progressMax: 4.0,
            label: 'Sheltering from rain',
          };
          return true;
        },
      });
    }
  }

  // During a simultaneous shortage protect the first food run, and
  // leave the next two capable workers to recover building materials.
  if(quarry && quarry.food && state.resources.meal===0 && state.resources.raw_food<2) {
    const food=state.pawns.find(c=>c.id===quarry.food && !c.dead && !c.downed && !c.drafted);
    if(food && (food.job.type==='idle' || food.job.type==='harvest')){
      for(const c of candidates)if(c.jobType==='harvest' && pawn!==food &&
        (quarry.worker===pawn.id || quarry.wood===pawn.id))c.score=Math.min(c.score,80);
    }
  }
  // Keep emergency care and fire response eligible. The decision trace
  // should also exclude work that cannot run until the colonist recovers.
  for (let i = candidates.length - 1; i >= 0; i--) {
    if (needsInterrupt(state, pawn, candidates[i].jobType)) candidates.splice(i, 1);
  }
  const confirmShift = weighVacancy(state,pawn,candidates);
  const confirmAdvice = !confirmShift ? weighShiftPlan(state,pawn,candidates) : undefined;
  candidates.sort((a, b) => b.score - a.score);
  for (let i = 0; i < candidates.length; i++) {
    if (candidates[i].apply()) {
      confirmShift?.(candidates[i]);
      confirmAdvice?.(candidates[i]);
      recordDecisionTrace(state, pawn, candidates, i);
      recordIdleEvaluation(state, pawn, true, ambientTemp, isPowered);
      return true;
    }
  }

  // 8g. Proactive Camp Upkeep Fallback (avoid dumb idle when rested & fed, strictly respecting work-priority locks)
  if (
    !researchOnly(pawn) &&
    pawn.rest >= 30 &&
    pawn.food >= 36 &&
    (!sleepHour || pawn.rest >= 86) &&
    (!needsMedicalRest || pawn.rest >= 84) &&
    pawn.bleeding <= 0 &&
    !campHasActiveThreat(state)
  ) {
    const upkeepCandidates: CandidateAction[] = [];
    const canDoPhysicalUpkeep = !needsMedicalRest && pawn.rest > 45 && pawn.food > 45;

    if (canDoPhysicalUpkeep && haulPrio > 0 && idx.filthTiles.length > 0) {
      const { tile: upkeepFilth, info: upkeepFilthInfo } = pickPriorityFilthSite(
        state,
        pawn,
        idx.filthTiles,
        (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      );
      if (upkeepFilth) {
        upkeepCandidates.push({
          jobType: 'clean',
          label: 'Proactive Cleaning',
          score: 24 + (upkeepFilthInfo?.isIndoor ? 4 : 0),
          reason: upkeepFilthInfo?.isIndoor
            ? `proactive camp upkeep — tidying ${upkeepFilthInfo.zoneLabel} instead of idling`
            : 'proactive camp upkeep — tidying colony floors instead of idling',
          apply: () => {
            const path = routeToWork(state, pawn, upkeepFilth);
            if (!path) return false;
            pawn.path = path;
            pawn.job = {
              type: 'clean',
              targetX: upkeepFilth.x,
              targetY: upkeepFilth.y,
              progress: 0,
              progressMax: 1.5,
              label:
                upkeepFilthInfo?.isIndoor && upkeepFilthInfo.filthLevel >= 0.65
                  ? `Scrubbing ${upkeepFilthInfo.zoneLabel}`
                  : 'Cleaning floor',
            };
            return true;
          },
        });
      }
    }

    if (canDoPhysicalUpkeep && haulPrio > 0 && idx.stockpileTiles.length > 0) {
      const upkeepItem = nearestGroundItem(state.groundItems, pawn.x, pawn.y, (gi) => {
        const t = state.tiles[Math.floor(gi.y)]?.[Math.floor(gi.x)];
        return Boolean(
          t &&
            t.zone !== 'stockpile' &&
            !isItemClaimedByOther(state, gi.id, pawn.id) &&
            hasStorage(state, gi) &&
            canColonyReach(state, pawn.x, pawn.y, gi.x, gi.y, true)
        );
      });
      if (upkeepItem) {
        const d = dist(pawn.x, pawn.y, upkeepItem.x, upkeepItem.y);
        upkeepCandidates.push({
          jobType: 'haul',
          label: 'Proactive Hauling',
          score: 23,
          reason: `proactive camp upkeep — storing loose ${upkeepItem.type.replace(/_/g, ' ')}`,
          apply: () => {
            const path = findPath(state, pawn.x, pawn.y, upkeepItem.x, upkeepItem.y, {
              adjacentOk: true,
              faction: 'colony',
            });
            if (!path.length && d > 1.8) return false;
            pawn.path = path;
            pawn.job = {
              type: 'haul',
              targetId: upkeepItem.id,
              targetX: Math.floor(upkeepItem.x),
              targetY: Math.floor(upkeepItem.y),
              label: `Hauling ${upkeepItem.type.replace(/_/g, ' ')}`,
            };
            return true;
          },
        });
      }
    }

    if (canDoPhysicalUpkeep && buildPrio > 0 && idx.damagedStructures.length > 0) {
      const { tile: upkeepDamaged } = pickPriorityRepairSite(
        state,
        pawn,
        idx.damagedStructures,
        (t) => !wallReserved(state, t) && !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      );
      if (upkeepDamaged && upkeepDamaged.structure) {
        const stName = STRUCTURES[upkeepDamaged.structure.type].shortName;
        const watchUpkeepBoost = hasDoubleWatch ? 4 : 0;
        upkeepCandidates.push({
          jobType: 'repair',
          label: 'Proactive Repair',
          score: 22 + watchUpkeepBoost,
          reason: joinReason(
            `proactive camp upkeep — maintaining worn ${stName}`,
            watchUpkeepBoost > 0 ? 'Double Watch Shifts (+4)' : ''
          ),
          apply: () => {
            const path = routeToWork(state, pawn, upkeepDamaged);
            if (!path) return false;
            pawn.path = path;
            pawn.job = {
              type: 'repair',
              targetX: upkeepDamaged.x,
              targetY: upkeepDamaged.y,
              progress: 0,
              progressMax: 1.6,
              label: `Repairing ${stName}`,
            };
            return true;
          },
        });
      }
    }

    if (isRealSocialVenue && recTile) {
      const venueActionLabel =
        recKind === 'tavern_bar'
          ? 'Unwinding at Frontier Tavern'
          : recKind === 'hearth_cafe'
            ? 'Relaxing at Hearth Cafe'
            : 'Playing at Entertainment Hall';
      const upkeepVenueBoost = Math.min(8, civicVenueBoost);
      upkeepCandidates.push({
        jobType: 'recreation',
        label: recKind === 'tavern_bar' ? 'Tavern' : recKind === 'hearth_cafe' ? 'Cafe' : 'Game Hall',
        score: 20 + upkeepVenueBoost,
        reason: joinReason(
          `proactive camp break at the ${socialVenue?.venueName ?? 'social hall'} instead of idling`,
          upkeepVenueBoost > 0 ? civicVenueNote : ''
        ),
        apply: () => {
          const path = findPath(state, pawn.x, pawn.y, recTile.x, recTile.y, {
            adjacentOk: true,
            faction: 'colony',
          });
          if (!path.length && dist(pawn.x, pawn.y, recTile.x + 0.5, recTile.y + 0.5) > 1.8) {
            return false;
          }
          pawn.path = path;
          pawn.job = {
            type: 'recreation',
            targetX: recTile.x,
            targetY: recTile.y,
            progress: 0,
            progressMax: 4.0,
            label: venueActionLabel,
          };
          return true;
        },
      });
    }

    if (pawn.trait !== 'Loner') {
      const upkeepFriend = findCompanion(state, pawn, 16, false);
      if (upkeepFriend) {
        upkeepCandidates.push({
          jobType: 'socialize',
          label: 'Camp Camaraderie',
          score: 18,
          reason: `proactive camp camaraderie — checking in with ${upkeepFriend.name}`,
          apply: () => {
            const path = findPath(state, pawn.x, pawn.y, upkeepFriend.x, upkeepFriend.y, {
              adjacentOk: true,
              faction: 'colony',
            });
            if (!path.length && dist(pawn.x, pawn.y, upkeepFriend.x, upkeepFriend.y) > 2.2) return false;
            pawn.path = path;
            pawn.job = {
              type: 'socialize',
              targetId: upkeepFriend.id,
              targetX: Math.floor(upkeepFriend.x),
              targetY: Math.floor(upkeepFriend.y),
              progress: 0,
              progressMax: 3.4,
              label: `Chatting with ${upkeepFriend.name}`,
            };
            return true;
          },
        });
      }
    }

    if (hearthSpot && canColonyReach(state, pawn.x, pawn.y, hearthSpot.x, hearthSpot.y, true)) {
      upkeepCandidates.push({
        jobType: 'hearth',
        label: 'Hearthside Break',
        score: 16,
        reason: 'taking a warm hearthside breather between shifts',
        apply: () => {
          const path = findPath(state, pawn.x, pawn.y, hearthSpot.x, hearthSpot.y, {
            adjacentOk: true,
            faction: 'colony',
          });
          if (!path.length && dist(pawn.x, pawn.y, hearthSpot.x + 0.5, hearthSpot.y + 0.5) > 2.0) {
            return false;
          }
          pawn.path = path;
          pawn.job = {
            type: 'hearth',
            targetX: hearthSpot.x,
            targetY: hearthSpot.y,
            progress: 0,
            progressMax: 4.0,
            label: hearthSpot.structure?.type === 'table' ? 'Relaxing at the table' : 'Relaxing by hearth',
          };
          return true;
        },
      });
    }

    for (let i = upkeepCandidates.length - 1; i >= 0; i--) {
      if (needsInterrupt(state, pawn, upkeepCandidates[i].jobType)) upkeepCandidates.splice(i, 1);
    }
    upkeepCandidates.sort((a, b) => b.score - a.score);
    for (let i = 0; i < upkeepCandidates.length; i++) {
      if (upkeepCandidates[i].apply()) {
        recordDecisionTrace(state, pawn, upkeepCandidates, i);
        recordIdleEvaluation(state, pawn, true, ambientTemp, isPowered);
        return true;
      }
    }
  }

  recordDecisionTrace(state, pawn, candidates, -1);
  recordIdleEvaluation(state, pawn, false, ambientTemp, isPowered);
  return false;
}

export const pickBestUtilityJob = chooseUtilityJob;

export function explainWhyNotWorking(state: GameState, pawn: Pawn): string[] {
  const reasons: string[] = [];

  if (pawn.dead) return ['Colonist has fallen.'];
  if (pawn.downed) return ['Incapacitated — needs rescue and tending by a colony doctor.'];
  if (!isAtCamp(pawn)) return ['Currently away on a World Map expedition.'];
  if (pawn.drafted) {
    reasons.push('Under combat orders (drafted). Choose Back to Work to release this fighter.');
  }
  if (pawn.mentalBreakUntil > state.gameTime) {
    reasons.push(`Experiencing a mental break (${(pawn.mentalBreakType ?? 'stress').replace('_', ' ')}).`);
  }
  if (isBrokenPromiseActive(state, pawn)) {
    reasons.push('Protesting broken promise — non-essential labor penalized (-22) while decompressing.');
  }
  const activeGrief = getActiveGriefMemory(state, pawn);
  if (activeGrief) {
    reasons.push(`Grieving loss of ${activeGrief.otherName ?? 'a fallen ally'} — drawn to graves, hearth, and companions.`);
  }

  const idx = getColonyIndex(state);
  const limbInfo = getLimbImpairment(pawn);

  // Survival & medical blockers
  const hasFood = state.resources.meal > mealHeld(state) || state.resources.raw_food > 0;
  if (pawn.food < 30) {
    reasons.push(
      hasFood
        ? `Very hungry (${Math.round(pawn.food)}% food) — prioritizing eating.`
        : `Hungry (${Math.round(pawn.food)}% food), but the colony has no Meals or Raw Food.`
    );
  }
  if (pawn.rest < 26) {
    reasons.push(`Low energy (${Math.round(pawn.rest)}%) — prioritizing sleep.`);
  } else if (isScheduleSleepHour(pawn, state.hour) && pawn.rest < 86) {
    reasons.push(`In scheduled sleep hours (${(pawn.schedule ?? 'standard').replace('_', ' ')} schedule).`);
  }
  if (limbInfo.injuredLabels.length > 0) {
    reasons.push(
      `Impaired by ${limbInfo.injuredLabels.slice(0, 2).join(' and ')} — heavy work penalized and medical rest boosted.`
    );
  } else if (pawn.bleeding > 0.05 || pawn.hp < pawn.maxHp * 0.65) {
    reasons.push(`Wounded (${Math.round(pawn.hp)}/${pawn.maxHp} HP) — prioritizing recovery.`);
  }
  if (pawn.illness) {
    reasons.push(
      `Recovering from ${pawn.illness.name} (${Math.round(pawn.illness.immunity * 100)}% immunity).`
    );
  }

  // Emergency overrides
  if (idx.fireTiles.length > 0) {
    if(!idx.fireTiles.some(t=>canWorkHere(state,pawn,t)))reasons.push('Fire access is blocked. Open a route to the flames.');
    else reasons.push(`Active fire (${idx.fireTiles.length} tile${idx.fireTiles.length > 1 ? 's' : ''}) overrides routine work.`);
  }
  const downedFriend = state.pawns.find(
    (p) =>
      p.faction === 'colony' &&
      !p.dead &&
      p.id !== pawn.id &&
      isAtCamp(p) &&
      (p.downed || p.bleeding > 0.05)
  );
  if (downedFriend && getRolePriority(pawn, 'doctor') > 0) {
    reasons.push(`Injured ally (${downedFriend.name}) takes priority over routine tasks.`);
  }

  // Role & material checks
  const allRoles: RoleType[] = ['builder', 'miner', 'grower', 'cook', 'doctor', 'hauler', 'researcher'];
  if(researchOnly(pawn)) reasons.push(deskStatus(state,pawn));
  const enabledRoles = allRoles.filter((r) => getRolePriority(pawn, r) > 0);
  if (enabledRoles.length === 0) {
    reasons.push('All work roles are turned off in Work Priorities.');
    return reasons;
  }

  const blocked=(tiles:Tile[])=>tiles.length>0&&!tiles.some(t=>canWorkHere(state,pawn,t));
  if(enabledRoles.includes('grower')){
    if(blocked(idx.designations.chop))reasons.push('Access to marked trees is blocked. Open a route or mark another tree.');
    if(blocked(idx.harvestTiles.filter(readyToHarvest)))reasons.push('Access to ripe crops is blocked. Check the field entrance.');
  }
  if(enabledRoles.includes('builder')&&blocked(idx.blueprints))reasons.push('Access to every blueprint is blocked. Open a route to a work site.');
  if(enabledRoles.includes('miner')&&blocked(idx.designations.mine))reasons.push('Mining access is blocked. Mark an exposed edge first.');

  if (idx.blueprints.length > 0 && getRolePriority(pawn, 'builder') === 0) {
    reasons.push(`${idx.blueprints.length} blueprint(s) queued, but Builder role is disabled.`);
  }
  if (getRolePriority(pawn, 'cook') > 0) {
    const colonistCount = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    const hasKitchen =
      (idx.structureCounts.campfire ?? 0) > 0 || (idx.structureCounts.stove ?? 0) > 0;
    if (!hasKitchen) {
      reasons.push('Cooking paused: no Campfire or Electric Stove built.');
    } else if (state.kitchen?.order) {
      const why=kitchenPlan(state).why;
      if (why) reasons.push(why);
    } else if (state.resources.raw_food < 3) {
      reasons.push(`Cooking paused: need 3 Raw Food (have ${Math.floor(state.resources.raw_food)}).`);
    } else if (state.resources.meal >= Math.max(8, colonistCount * 5)) {
      reasons.push(`Cooking paused: Meal stockpile is full (${Math.floor(state.resources.meal)} Meals).`);
    }
  }
  if (getRolePriority(pawn, 'researcher') > 0 && (idx.structureCounts.research_bench ?? 0) === 0) {
    reasons.push('Research paused: no Research Desk built yet.');
  }
  if (getRolePriority(pawn, 'grower') > 0 && idx.growTiles.length > 0 && state.season === 'winter') {
    reasons.push('Sowing paused: outdoor crops cannot be planted during Winter freeze.');
  }
  if (getRolePriority(pawn, 'hauler') > 0 && state.groundItems.length > 0 && idx.stockpileTiles.length === 0) {
    reasons.push('Hauling paused: mark a Stockpile Zone so items have somewhere to go.');
  }

  // Check if any active orders match enabled roles
  const hasBuildOrders =
    getRolePriority(pawn, 'builder') > 0 &&
    (idx.blueprints.length > 0 || idx.designations.deconstruct.length > 0 || idx.damagedStructures.length > 0);
  const hasMineOrders = getRolePriority(pawn, 'miner') > 0 && idx.designations.mine.length > 0;
  const hasGrowOrders =
    getRolePriority(pawn, 'grower') > 0 &&
    (idx.designations.chop.length > 0 ||
      idx.designations.harvest.some(readyToHarvest) ||
      (state.season !== 'winter' && idx.growTiles.some((t) => t.natural === 'none' && !t.structure && !t.blueprint)) ||
      idx.harvestTiles.some((t) => t.natural === 'crop_rice' && t.cropGrowth >= 1));
  const hasHaulOrders =
    getRolePriority(pawn, 'hauler') > 0 &&
    ((idx.stockpileTiles.length > 0 &&
      state.groundItems.some((gi) => state.tiles[Math.floor(gi.y)]?.[Math.floor(gi.x)]?.zone !== 'stockpile')) ||
      idx.filthTiles.length > 0);
  const hasResearchOrder =
    getRolePriority(pawn, 'researcher') > 0 &&
    (idx.structureCounts.research_bench ?? 0) > 0 &&
    Boolean(state.research.activeTech && !state.research.unlocked[state.research.activeTech]);

  if (!hasBuildOrders && !hasMineOrders && !hasGrowOrders && !hasHaulOrders && !hasResearchOrder && reasons.length === 0) {
    const roleNames = enabledRoles.map((r) => ROLE_LABELS[r].short).join(', ');
    reasons.push(`No pending orders match enabled roles (${roleNames}).`);
  }

  if (reasons.length === 0) {
    if (pawn.lastWorkReason) {
      reasons.push(pawn.lastWorkReason);
    } else if (pawn.job.type !== 'idle') {
      reasons.push(pawn.job.type === 'sleep' ? `${restJobLabel(pawn)}.` : `Actively working: ${pawn.job.label}.`);
    } else {
      reasons.push('Between tasks — evaluating next colony priority.');
    }
  }

  const nextReviewAt = computeNextReviewAt(state, pawn);
  const backup = findBackupWorker(state, pawn);
  const needsCover =
    pawn.downed ||
    !isAtCamp(pawn) ||
    pawn.drafted ||
    pawn.mentalBreakUntil > state.gameTime ||
    pawn.rest < 26 ||
    pawn.hp < pawn.maxHp * 0.65 ||
    Boolean(pawn.illness && pawn.illness.severity > 0.25);
  if (needsCover && backup) {
    reasons.push(
      `Backup available: ${backup.name} (${ROLE_LABELS[backup.role].short} skill ${backup.skill}). Next review at ${nextReviewAt.toFixed(1)}s.`
    );
  } else {
    reasons.push(`Next review at ${nextReviewAt.toFixed(1)}s.`);
  }

  return reasons;
}

// ============================================================================
// RF-208: Per-Colonist Activity & Two-Cycle Avoidable Idle Telemetry
// RF-077 / RF-247: Explainable Decision, Backup Worker & Next Review Time
// ============================================================================

export type ActivityBucket =
  | 'work'
  | 'travel'
  | 'recovery'
  | 'learn'
  | 'social'
  | 'goal'
  | 'idle';

export interface SafeJobOpportunity {
  jobType: PawnJob['type'];
  role: RoleType;
  label: string;
  targetX?: number;
  targetY?: number;
  reason: string;
}

export interface ColonistIdleMetrics {
  pawnId: string;
  name: string;
  healthy: boolean;
  currentBucket: ActivityBucket;
  currentJob: PawnJob['type'];
  workSec: number;
  travelSec: number;
  recoverySec: number;
  learnSec: number;
  socialSec: number;
  goalSec: number;
  idleSec: number;
  avoidableIdleSec: number;
  consecutiveMissedEvalCount: number;
  avoidableIdleFlagged: boolean;
  availableSafeJobCount: number;
  availableSafeJobs: string[];
  blockerReason: string;
  nextReviewAt: number;
}

export interface ColonyIdleReport {
  measuredAt: number;
  colonists: ColonistIdleMetrics[];
  totalAvoidableIdleSec: number;
  flaggedColonistIds: string[];
  healthyIdleWithWorkCount: number;
}

export interface ColonistBackupSummary {
  pawnId: string;
  name: string;
  role: RoleType;
  skill: number;
  reason: string;
}

export interface ColonistDecisionReport {
  pawnId: string;
  pawnName: string;
  chosenTask: {
    jobType: PawnJob['type'];
    label: string;
    score: number;
    reason: string;
  } | null;
  alternatives: Array<{
    jobType: PawnJob['type'];
    label: string;
    score: number;
    reason: string;
  }>;
  blockerReason: string | null;
  allBlockers: string[];
  backupWorker: ColonistBackupSummary | null;
  nextReviewAt: number;
  healthy: boolean;
  consecutiveMissedEvalCount: number;
  avoidableIdleSec: number;
}

interface PawnTelemetryRecord {
  workSec: number;
  travelSec: number;
  recoverySec: number;
  learnSec: number;
  socialSec: number;
  goalSec: number;
  idleSec: number;
  avoidableIdleSec: number;
  consecutiveMissedEvalCount: number;
  idleSinceMissedEvalSec: number;
  lastEvalAt: number;
  lastMissedJobs: string[];
}

const EVAL_CYCLE_SEC = 0.55;
const PREEMPT_CYCLE_SEC = 0.6;
const ROLE_SKILL_MAP: Record<RoleType, SkillKey> = {
  builder: 'construction',
  miner: 'mining',
  grower: 'growing',
  cook: 'cooking',
  doctor: 'medical',
  hauler: 'construction',
  researcher: 'intellectual',
};

const JOB_ROLE_MAP: Partial<Record<PawnJob['type'], RoleType>> = {
  build: 'builder',
  repair: 'builder',
  deconstruct: 'builder',
  craft_weapon: 'builder',
  workshop: 'builder',
  mine: 'miner',
  chop: 'grower',
  harvest: 'grower',
  sow: 'grower',
  cook: 'cook',
  rescue: 'doctor',
  tend: 'doctor',
  haul: 'hauler',
  clean: 'hauler',
  research: 'researcher',
  tailor: 'builder',
};

const idleTelemetryStore = new WeakMap<GameState, Map<string, PawnTelemetryRecord>>();

function getPawnTelemetry(
  state: GameState,
  pawnId: string,
  create: boolean
): PawnTelemetryRecord | undefined {
  let map = idleTelemetryStore.get(state);
  if (!map) {
    if (!create) return undefined;
    map = new Map<string, PawnTelemetryRecord>();
    idleTelemetryStore.set(state, map);
  }
  let rec = map.get(pawnId);
  if (!rec && create) {
    rec = {
      workSec: 0,
      travelSec: 0,
      recoverySec: 0,
      learnSec: 0,
      socialSec: 0,
      goalSec: 0,
      idleSec: 0,
      avoidableIdleSec: 0,
      consecutiveMissedEvalCount: 0,
      idleSinceMissedEvalSec: 0,
      lastEvalAt: -1,
      lastMissedJobs: [],
    };
    map.set(pawnId, rec);
  }
  return rec;
}

export function resetColonyIdleTelemetry(state: GameState): void {
  idleTelemetryStore.delete(state);
}

export function classifyPawnActivity(pawn: Pawn): ActivityBucket {
  const j = pawn.job;
  if (isSelfTending(pawn)) return 'recovery';
  if (j.type === 'idle' || j.type === 'wander_break') return 'idle';
  if (j.type === 'eat' || j.type === 'sleep' || j.type === 'warm_up' || j.type === 'shelter') {
    return 'recovery';
  }
  if (j.type === 'move') return 'travel';
  if (j.type === 'research' || (j.type === 'socialize' && Boolean(j.lesson))) {
    return 'learn';
  }
  if (
    j.type === 'socialize' ||
    j.type === 'hearth' ||
    j.type === 'recreation' ||
    j.type === 'play_pet' ||
    j.type === 'visit_grave' ||
    j.type === 'social_fight'
  ) {
    return 'social';
  }
  if (j.shiftPlan || j.provision || j.burialPlan || Boolean(pawn.aim?.guided)) {
    return 'goal';
  }
  if (pawn.path.length > 0) return 'travel';
  return 'work';
}

export function isHealthyForWork(state: GameState, pawn: Pawn): boolean {
  if (
    pawn.faction !== 'colony' ||
    pawn.dead ||
    pawn.downed ||
    !isAtCamp(pawn) ||
    pawn.drafted ||
    pawn.mentalBreakUntil > state.gameTime ||
    recovering(state, pawn)
  ) {
    return false;
  }
  if (pawn.bleeding > 0.05 || pawn.hp < pawn.maxHp * 0.65) return false;
  if (pawn.food < 30 || pawn.rest < 26) return false;
  if (pawn.illness && pawn.illness.severity > 0.25) return false;
  if (isScheduleSleepHour(pawn, state.hour) && pawn.rest < 86) return false;
  if (pawn.mourning && pawn.mourning.until > state.gameTime && pawn.rest < 50) return false;
  return true;
}

function campHasActiveThreat(state: GameState): boolean {
  return Boolean(
    state.defense ||
      state.pendingRaidNegotiation ||
      state.pawns.some(
        (p) =>
          (p.faction === 'raider' || p.faction === 'animal') &&
          !p.dead &&
          !p.downed &&
          !p.fleeing &&
          isAtCamp(p)
      )
  );
}

/**
 * Pure diagnostic check: lists valid, safe, affordable, unclaimed jobs available
 * for a healthy colonist right now without mutating GameState.
 */
export function findAvailableSafeJobs(
  state: GameState,
  pawn: Pawn,
  ambientTemp = getAmbientTemperature(state),
  isPowered = true
): SafeJobOpportunity[] {
  if (!isAtCamp(pawn) || pawn.dead || pawn.downed || pawn.drafted) return [];
  const idx = getColonyIndex(state);
  const jobs: SafeJobOpportunity[] = [];
  const threatened = campHasActiveThreat(state);

  // Reachable unclaimed fire is always a valid urgent job
  if (idx.fireTiles.length > 0) {
    const fire = workSite(
      state,
      pawn,
      idx.fireTiles,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    ).tile;
    if (fire) {
      jobs.push({
        jobType: 'firefight',
        role: 'builder',
        label: 'Firefighting',
        targetX: fire.x,
        targetY: fire.y,
        reason: 'Active reachable fire',
      });
    }
  }

  // Doctor: reachable unclaimed patient
  if (getRolePriority(pawn, 'doctor') > 0) {
    const patients = state.pawns.filter(
      (p) =>
        p.faction === 'colony' &&
        !p.dead &&
        p.id !== pawn.id &&
        isAtCamp(p) &&
        !recovering(state, p) &&
        (p.downed || p.bleeding > 0.05 || (p.illness && p.illness.severity > 0.15)) &&
        !isTargetPawnClaimedByOther(state, p.id, pawn.id, ['rescue', 'tend'])
    );
    const topCare = rankCare(state, patients, [pawn])[0];
    if (topCare?.candidate?.medic === pawn) {
      jobs.push({
        jobType: topCare.patient.downed ? 'rescue' : 'tend',
        role: 'doctor',
        label: topCare.patient.downed ? `Rescue ${topCare.patient.name}` : `Tend ${topCare.patient.name}`,
        targetX: Math.floor(topCare.patient.x),
        targetY: Math.floor(topCare.patient.y),
        reason: topCare.reason || 'Patient needs medical care',
      });
    }
  }

  if (threatened) return jobs;

  // Builder: blueprints, deconstruct, repair, weapon orders
  if (getRolePriority(pawn, 'builder') > 0) {
    const bp = workSite(
      state,
      pawn,
      idx.blueprints,
      (t) => !projectOnHold(state, t) && !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    ).tile;
    if (bp?.blueprint) {
      jobs.push({
        jobType: 'build',
        role: 'builder',
        label: `Build ${STRUCTURES[bp.blueprint.structure].shortName}`,
        targetX: bp.x,
        targetY: bp.y,
        reason: 'Reachable unclaimed blueprint',
      });
    }

    const decon = workSite(
      state,
      pawn,
      idx.designations.deconstruct,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    ).tile;
    if (decon) {
      jobs.push({
        jobType: 'deconstruct',
        role: 'builder',
        label: 'Deconstruct',
        targetX: decon.x,
        targetY: decon.y,
        reason: 'Reachable deconstruct order',
      });
    }

    const damaged = pickPriorityRepairSite(
      state,
      pawn,
      idx.damagedStructures,
      (t) => !wallReserved(state, t) && !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    ).tile;
    if (damaged?.structure) {
      jobs.push({
        jobType: 'repair',
        role: 'builder',
        label: `Repair ${STRUCTURES[damaged.structure.type].shortName}`,
        targetX: damaged.x,
        targetY: damaged.y,
        reason: 'Reachable damaged structure',
      });
    }

    if (state.weaponOrders?.items?.length) {
      const probePawn: Pawn = pawn.job.type === 'idle' ? pawn : { ...pawn, job: { type: 'idle', label: 'Idle' } };
      const order = availableWeaponOrder(state, probePawn);
      if (order) {
        jobs.push({
          jobType: 'craft_weapon',
          role: 'builder',
          label: `Craft ${order.weapon}`,
          reason: 'Affordable queued weapon order',
        });
      }
    }
  }

  // Cook
  if (getRolePriority(pawn, 'cook') > 0) {
    const rawThreshold = handsFreeActive(state) ? 2 : 3;
    const ordered = state.kitchen?.order && !storyCook(state, pawn) ? kitchenPlan(state) : null;
    if (
      ordered?.dish ||
      (state.resources.raw_food >= rawThreshold &&
        state.resources.meal < mealTarget(state))
    ) {
      const freeKitchen = (t: Tile) =>
        !t.fire &&
        t.designation !== 'deconstruct' &&
        !isTileClaimedByOther(state, pawn.id, t.x, t.y) &&
        canColonyReach(state, pawn.x, pawn.y, t.x, t.y, true);
      const kitchens = [
        ...(isPowered ? (idx.structureTiles.stove ?? []) : []),
        ...(idx.structureTiles.campfire ?? []),
      ].filter(freeKitchen);
      if (kitchens.length > 0) {
        jobs.push({
          jobType: 'cook',
          role: 'cook',
          label: 'Cooking',
          targetX: kitchens[0].x,
          targetY: kitchens[0].y,
          reason: 'Reachable kitchen and available raw food',
        });
      }
    }
  }

  // Miner
  if (getRolePriority(pawn, 'miner') > 0) {
    const mineT = workSite(
      state,
      pawn,
      idx.designations.mine,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    ).tile;
    if (mineT) {
      jobs.push({
        jobType: 'mine',
        role: 'miner',
        label: mineT.natural === 'steel_ore' ? 'Mining Steel' : 'Mining Stone',
        targetX: mineT.x,
        targetY: mineT.y,
        reason: 'Reachable mining designation',
      });
    }
  }

  // Grower
  if (getRolePriority(pawn, 'grower') > 0) {
    const chopT = workSite(
      state,
      pawn,
      idx.designations.chop,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    ).tile;
    if (chopT) {
      jobs.push({
        jobType: 'chop',
        role: 'grower',
        label: 'Chopping',
        targetX: chopT.x,
        targetY: chopT.y,
        reason: 'Reachable chop designation',
      });
    }

    const ripe = [
      ...idx.designations.harvest.filter(readyToHarvest),
      ...idx.harvestTiles.filter((t) => t.natural === 'crop_rice' && t.cropGrowth >= 1),
    ];
    const harvT = workSite(
      state,
      pawn,
      ripe,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    ).tile;
    if (harvT) {
      jobs.push({
        jobType: 'harvest',
        role: 'grower',
        label: 'Harvesting',
        targetX: harvT.x,
        targetY: harvT.y,
        reason: 'Reachable ripe crop',
      });
    }

    if (state.season !== 'winter' && ambientTemp > 0) {
      const sowT = workSite(
        state,
        pawn,
        idx.growTiles,
        (t) =>
          t.natural === 'none' &&
          !t.structure &&
          !t.blueprint &&
          fieldSoil(t.terrain, cropPlan(t)) &&
          !isTileClaimedByOther(state, pawn.id, t.x, t.y)
      ).tile;
      if (sowT) {
        jobs.push({
          jobType: 'sow',
          role: 'grower',
          label: 'Sowing',
          targetX: sowT.x,
          targetY: sowT.y,
          reason: 'Reachable open farm plot',
        });
      }
    }
  }

  // Researcher
  if (getRolePriority(pawn, 'researcher') > 0 && (idx.structureTiles.research_bench?.length ?? 0) > 0) {
    const allTechsUnlocked = TECH_TREE.every((t) => Boolean(state.research.unlocked[t.id]));
    const activeTechId = state.research.activeTech;
    const activeTechDef = activeTechId ? TECH_TREE.find((t) => t.id === activeTechId) : undefined;
    const hasOpenTech = Boolean(
      !allTechsUnlocked &&
        activeTechDef &&
        !state.research.unlocked[activeTechDef.id] &&
        (activeTechDef.requires ?? []).every((pre) => Boolean(state.research.unlocked[pre]))
    );
    if (hasOpenTech) {
      const claim = scholarsDesk(state, pawn);
      if (claim) {
        jobs.push({
          jobType: 'research',
          role: 'researcher',
          label: 'Research',
          targetX: claim.desk.x,
          targetY: claim.desk.y,
          reason: 'Reachable research desk and available tech',
        });
      }
    }
  }

  // Hauler
  if (getRolePriority(pawn, 'hauler') > 0) {
    if (idx.stockpileTiles.length > 0) {
      const loose = nearestGroundItem(state.groundItems, pawn.x, pawn.y, (gi) => {
        const t = state.tiles[Math.floor(gi.y)]?.[Math.floor(gi.x)];
        return Boolean(
          t &&
            t.zone !== 'stockpile' &&
            !isItemClaimedByOther(state, gi.id, pawn.id) &&
            hasStorage(state, gi) &&
            canColonyReach(state, pawn.x, pawn.y, gi.x, gi.y, true)
        );
      });
      if (loose) {
        jobs.push({
          jobType: 'haul',
          role: 'hauler',
          label: `Haul ${loose.type.replace(/_/g, ' ')}`,
          targetX: Math.floor(loose.x),
          targetY: Math.floor(loose.y),
          reason: 'Reachable loose item with stockpile storage',
        });
      }
    }
    const filth = pickPriorityFilthSite(
      state,
      pawn,
      idx.filthTiles,
      (t) => !isTileClaimedByOther(state, pawn.id, t.x, t.y)
    ).tile;
    if (filth) {
      jobs.push({
        jobType: 'clean',
        role: 'hauler',
        label: 'Cleaning',
        targetX: filth.x,
        targetY: filth.y,
        reason: 'Reachable filth tile',
      });
    }
  }

  return jobs;
}

function recordIdleEvaluation(
  state: GameState,
  pawn: Pawn,
  assigned: boolean,
  ambientTemp: number,
  isPowered: boolean
): void {
  if (pawn.faction !== 'colony' || pawn.dead) return;
  const rec = getPawnTelemetry(state, pawn.id, true)!;
  const prevEval = rec.lastEvalAt;
  rec.lastEvalAt = state.gameTime;

  if (assigned) {
    rec.consecutiveMissedEvalCount = 0;
    rec.idleSinceMissedEvalSec = 0;
    rec.lastMissedJobs = [];
    return;
  }

  if (!isHealthyForWork(state, pawn)) {
    rec.consecutiveMissedEvalCount = 0;
    rec.idleSinceMissedEvalSec = 0;
    rec.lastMissedJobs = [];
    return;
  }

  const safeJobs = findAvailableSafeJobs(state, pawn, ambientTemp, isPowered);
  if (safeJobs.length === 0) {
    rec.consecutiveMissedEvalCount = 0;
    rec.idleSinceMissedEvalSec = 0;
    rec.lastMissedJobs = [];
    return;
  }

  rec.consecutiveMissedEvalCount += 1;
  rec.lastMissedJobs = safeJobs.slice(0, 3).map((j) => j.label);
  if (rec.consecutiveMissedEvalCount >= 2) {
    const dt =
      prevEval >= 0 && state.gameTime > prevEval
        ? Math.min(10, state.gameTime - prevEval)
        : EVAL_CYCLE_SEC;
    rec.avoidableIdleSec = Number((rec.avoidableIdleSec + dt).toFixed(3));
  }
}

/**
 * Samples per-colonist activity time (work, travel, recovery, learn, social,
 * goal, idle) and two-cycle avoidable idle seconds over a simulation step `dt`.
 */
export function sampleColonyActivity(state: GameState, dt: number): void {
  if (!(dt > 0)) return;
  stepEmergencySelfTend(state, dt);
  const ambientTemp = getAmbientTemperature(state);
  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony' || pawn.dead || !isAtCamp(pawn)) continue;
    const rec = getPawnTelemetry(state, pawn.id, true)!;
    const bucket = classifyPawnActivity(pawn);
    switch (bucket) {
      case 'work':
        rec.workSec += dt;
        break;
      case 'travel':
        rec.travelSec += dt;
        break;
      case 'recovery':
        rec.recoverySec += dt;
        break;
      case 'learn':
        rec.learnSec += dt;
        break;
      case 'social':
        rec.socialSec += dt;
        break;
      case 'goal':
        rec.goalSec += dt;
        break;
      case 'idle':
        rec.idleSec += dt;
        break;
    }

    if (bucket === 'idle' && isHealthyForWork(state, pawn)) {
      const safeJobs = findAvailableSafeJobs(state, pawn, ambientTemp, true);
      if (safeJobs.length > 0) {
        rec.lastMissedJobs = safeJobs.slice(0, 3).map((j) => j.label);
        rec.idleSinceMissedEvalSec += dt;
        while (rec.idleSinceMissedEvalSec >= EVAL_CYCLE_SEC) {
          rec.idleSinceMissedEvalSec -= EVAL_CYCLE_SEC;
          rec.consecutiveMissedEvalCount += 1;
        }
        if (rec.consecutiveMissedEvalCount >= 2) {
          rec.avoidableIdleSec = Number((rec.avoidableIdleSec + dt).toFixed(3));
        }
      } else {
        rec.consecutiveMissedEvalCount = 0;
        rec.idleSinceMissedEvalSec = 0;
        rec.lastMissedJobs = [];
      }
    } else {
      rec.consecutiveMissedEvalCount = 0;
      rec.idleSinceMissedEvalSec = 0;
      rec.lastMissedJobs = [];
    }
  }
}

export function computeNextReviewAt(state: GameState, pawn: Pawn): number {
  if (pawn.dead) return state.gameTime;
  if (pawn.mentalBreakUntil > state.gameTime) {
    return Number(pawn.mentalBreakUntil.toFixed(3));
  }
  const lastEval = pawn.lastAiEval ?? state.gameTime;
  if (pawn.job.type === 'idle') {
    const idx = getColonyIndex(state);
    const hasUrgent =
      idx.burningTiles.length > 0 ||
      idx.blueprints.length > 0 ||
      idx.damagedStructures.some((t) => Boolean(t.structure && t.structure.hp < t.structure.maxHp * 0.75)) ||
      idx.filthTiles.some((t) => (t.filth ?? 0) >= 0.65 && isTileEnclosed(state, t.x, t.y)) ||
      idx.designations.chop.length > 0 ||
      idx.designations.mine.length > 0 ||
      idx.designations.harvest.some(readyToHarvest) ||
      idx.designations.deconstruct.length > 0 ||
      Boolean(
        handsFreeActive(state) &&
          (state.weaponOrders?.items?.length ||
            state.stockDelivery?.items?.length ||
            pawn.sewingRequest)
      );
    const evalReadyAt = Math.max(state.gameTime, lastEval + EVAL_CYCLE_SEC);
    const waitAt = Math.max(state.gameTime, pawn.idleWaitUntil ?? evalReadyAt);
    const baseNext = hasUrgent ? evalReadyAt : Math.min(waitAt, Math.max(evalReadyAt, waitAt));
    if (handsFreeActive(state) && (state.weaponOrders?.items?.length || idx.blueprints.some((t) => t.blueprint?.playerOrder))) {
      return Number(Math.min(baseNext, nextForemanReviewAt(state)).toFixed(3));
    }
    return Number(baseNext.toFixed(3));
  }
  return Number(Math.max(state.gameTime, lastEval + PREEMPT_CYCLE_SEC).toFixed(3));
}

export function findBackupWorker(
  state: GameState,
  pawn: Pawn,
  roleOverride?: RoleType
): ColonistBackupSummary | null {
  const allRoles: RoleType[] = [
    'builder',
    'miner',
    'grower',
    'cook',
    'doctor',
    'hauler',
    'researcher',
  ];
  const role: RoleType | undefined =
    roleOverride ??
    JOB_ROLE_MAP[pawn.job.type] ??
    allRoles
      .filter((r) => getRolePriority(pawn, r) > 0)
      .sort(
        (a, b) =>
          getRolePriority(pawn, a) - getRolePriority(pawn, b) ||
          pawn.skills[ROLE_SKILL_MAP[b]] - pawn.skills[ROLE_SKILL_MAP[a]]
      )[0];

  if (!role) return null;

  if (role === 'doctor' && (pawn.job.type === 'rescue' || pawn.job.type === 'tend') && pawn.job.targetId) {
    const patient = state.pawns.find((p) => p.id === pawn.job.targetId);
    if (patient) {
      const backupMed = findBackupMedic(state, patient, pawn.id);
      if (backupMed) {
        return {
          pawnId: backupMed.medic.id,
          name: backupMed.medic.name,
          role: 'doctor',
          skill: backupMed.medic.skills.medical,
          reason: `Safe backup medic (~${backupMed.etaSec}s)`,
        };
      }
    }
  }

  const skillKey = ROLE_SKILL_MAP[role];
  const candidates = state.pawns
    .filter(
      (other) =>
        other.id !== pawn.id &&
        isHealthyForWork(state, other) &&
        getRolePriority(other, role) > 0
    )
    .sort(
      (a, b) =>
        Number(a.job.type !== 'idle') - Number(b.job.type !== 'idle') ||
        b.skills[skillKey] - a.skills[skillKey] ||
        getRolePriority(a, role) - getRolePriority(b, role) ||
        b.rest - a.rest ||
        a.id.localeCompare(b.id)
    );

  const pick = candidates[0];
  if (!pick) return null;
  return {
    pawnId: pick.id,
    name: pick.name,
    role,
    skill: pick.skills[skillKey],
    reason:
      pick.job.type === 'idle'
        ? `Ready ${ROLE_LABELS[role].short} backup (skill ${pick.skills[skillKey]})`
        : `Standby ${ROLE_LABELS[role].short} backup (skill ${pick.skills[skillKey]}, currently ${pick.job.label})`,
  };
}

/**
 * RF-077 & RF-247: Pure structured explanation for a colonist exposing chosen
 * task, top alternatives, blocker reason, valid backup worker, and nextReviewAt.
 */
export function explainColonistDecision(state: GameState, pawn: Pawn): ColonistDecisionReport {
  const trace = pawn.lastDecisionTrace ?? [];
  const chosenEntry = trace.find((e) => e.chosen) ?? null;
  const chosenTask = chosenEntry
    ? {
        jobType: chosenEntry.jobType,
        label: chosenEntry.label,
        score: chosenEntry.score,
        reason: chosenEntry.reason,
      }
    : pawn.job.type !== 'idle'
      ? {
          jobType: pawn.job.type,
          label: pawn.job.label,
          score: 0,
          reason: pawn.lastWorkReason ?? pawn.job.label,
        }
      : null;

  const alternatives = trace
    .filter((e) => !e.chosen)
    .slice(0, 3)
    .map((e) => ({
      jobType: e.jobType,
      label: e.label,
      score: e.score,
      reason: e.reason,
    }));

  const allBlockers = explainWhyNotWorking(state, pawn);
  const blockerReason =
    pawn.job.type === 'idle' || pawn.downed || pawn.drafted || pawn.mentalBreakUntil > state.gameTime
      ? allBlockers[0] ?? null
      : null;
  const rec = getPawnTelemetry(state, pawn.id, false);

  return {
    pawnId: pawn.id,
    pawnName: pawn.name,
    chosenTask,
    alternatives,
    blockerReason,
    allBlockers,
    backupWorker: findBackupWorker(state, pawn),
    nextReviewAt: computeNextReviewAt(state, pawn),
    healthy: isHealthyForWork(state, pawn),
    consecutiveMissedEvalCount: rec?.consecutiveMissedEvalCount ?? 0,
    avoidableIdleSec: Number((rec?.avoidableIdleSec ?? 0).toFixed(3)),
  };
}

/**
 * RF-208: Pure diagnostic helper returning per-colonist activity breakdown,
 * two-cycle avoidable idle counters, available safe jobs, blocker reasons,
 * and next review timestamps. Never mutates GameState.
 */
export function measureColonyIdleReport(state: GameState): ColonyIdleReport {
  const ambientTemp = getAmbientTemperature(state);
  const colonists: ColonistIdleMetrics[] = [];
  const flaggedColonistIds: string[] = [];
  let totalAvoidableIdleSec = 0;
  let healthyIdleWithWorkCount = 0;

  for (const pawn of state.pawns) {
    if (pawn.faction !== 'colony' || pawn.dead || !isAtCamp(pawn)) continue;
    const rec = getPawnTelemetry(state, pawn.id, false);
    const healthy = isHealthyForWork(state, pawn);
    const currentBucket = classifyPawnActivity(pawn);
    const safeJobs = findAvailableSafeJobs(state, pawn, ambientTemp, true);
    const consecutiveMissedEvalCount = rec?.consecutiveMissedEvalCount ?? 0;
    const avoidableIdleSec = Number((rec?.avoidableIdleSec ?? 0).toFixed(3));
    const avoidableIdleFlagged = consecutiveMissedEvalCount >= 2 || avoidableIdleSec > 0;

    if (avoidableIdleFlagged) flaggedColonistIds.push(pawn.id);
    if (healthy && currentBucket === 'idle' && safeJobs.length > 0) {
      healthyIdleWithWorkCount++;
    }
    totalAvoidableIdleSec += avoidableIdleSec;

    const blockerReason =
      currentBucket === 'idle'
        ? explainWhyNotWorking(state, pawn)[0] ?? 'Idle'
        : pawn.job.label || pawn.job.type;

    colonists.push({
      pawnId: pawn.id,
      name: pawn.name,
      healthy,
      currentBucket,
      currentJob: pawn.job.type,
      workSec: Number((rec?.workSec ?? 0).toFixed(3)),
      travelSec: Number((rec?.travelSec ?? 0).toFixed(3)),
      recoverySec: Number((rec?.recoverySec ?? 0).toFixed(3)),
      learnSec: Number((rec?.learnSec ?? 0).toFixed(3)),
      socialSec: Number((rec?.socialSec ?? 0).toFixed(3)),
      goalSec: Number((rec?.goalSec ?? 0).toFixed(3)),
      idleSec: Number((rec?.idleSec ?? 0).toFixed(3)),
      avoidableIdleSec,
      consecutiveMissedEvalCount,
      avoidableIdleFlagged,
      availableSafeJobCount: safeJobs.length,
      availableSafeJobs: safeJobs.slice(0, 5).map((j) => j.label),
      blockerReason,
      nextReviewAt: computeNextReviewAt(state, pawn),
    });
  }

  return {
    measuredAt: state.gameTime,
    colonists,
    totalAvoidableIdleSec: Number(totalAvoidableIdleSec.toFixed(3)),
    flaggedColonistIds,
    healthyIdleWithWorkCount,
  };
}


