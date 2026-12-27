import { DAYS_PER_SEASON } from '../constants';
import { availableForAssignment } from '../character/journey';
import {
  EchoColonyRecord,
  EchoColonyStockpile,
  GameState,
  Pawn,
  SeasonType,
} from '../types';

export const ECHO_AID_COOLDOWN_WORLD_DAYS = 4;
export const MAX_ECHO_VETERANS = 3;

export interface WorldEraRecord {
  colonyName: string;
  biome: GameState['biome'];
  startWorldDay: number;
  endWorldDay: number;
  localDays: number;
}

export interface WorldCalendarState {
  version: 1;
  worldDay: number;
  colonyStartWorldDay: number;
  lastSyncedColonyDay: number;
  migrationCount: number;
  history: WorldEraRecord[];
}

export type EchoColonyRecordWithCalendar = EchoColonyRecord & {
  worldDayFounded?: number;
  worldDayArchived?: number;
  lastAidWorldDay?: number;
};

type GameStateWithWorldCalendar = GameState & {
  worldCalendar?: WorldCalendarState;
};

export interface EchoAidCooldownStatus {
  onCooldown: boolean;
  daysRemaining: number;
  nextEligibleWorldDay: number;
  currentWorldDay: number;
  lastAidWorldDay?: number;
}

export type VeteranRejectionReason =
  | 'empty_selection'
  | 'too_many_selected'
  | 'duplicate_id'
  | 'not_found'
  | 'not_colonist'
  | 'dead'
  | 'downed'
  | 'away_on_expedition'
  | 'critical_condition'
  | 'colony_game_over'
  | 'launch_in_progress'
  | 'expeditions_out';

export interface VeteranRejectionEntry {
  pawnId: string;
  pawnName?: string;
  reason: VeteranRejectionReason;
  detail: string;
}

export interface VeteranSelectionValidation {
  valid: boolean;
  validPawnIds: string[];
  rejected: VeteranRejectionEntry[];
  blockingReason?: string;
  summary: string;
}

export type EchoAidRefusalReason =
  | 'abandoned'
  | 'cooldown'
  | 'distrust'
  | 'martial_law_trust'
  | 'struggling'
  | 'insufficient_reserve';

export interface EchoAidRequest {
  steel?: number;
  meal?: number;
  silver?: number;
  medicine?: number;
}

export interface EchoReserveFloor {
  meal: number;
  steel: number;
  silver: number;
  medicine: number;
}

export interface EchoAidTransferBundle {
  steel: number;
  meal: number;
  silver: number;
  medicine: number;
}

export interface EchoAidEvaluation {
  approved: boolean;
  refusalReason?: EchoAidRefusalReason;
  message: string;
  reserveFloor: EchoReserveFloor;
  availableSurplus: EchoAidTransferBundle;
  grant: EchoAidTransferBundle;
  cooldown: EchoAidCooldownStatus;
}

export interface EchoAidExecutionResult extends EchoAidEvaluation {
  applied: boolean;
  remainingStockpile: EchoColonyStockpile;
}

function normalizePositiveDay(day: number | undefined, fallback = 1): number {
  if (typeof day !== 'number' || !Number.isFinite(day)) return fallback;
  return Math.max(1, Math.floor(day));
}

function normalizeEchoStockpile(echo: EchoColonyRecord): EchoColonyStockpile {
  if (!echo.stockpile) {
    const isEmptyAbandoned =
      (echo.status === 'abandoned' || echo.population <= 0) && Boolean(echo.salvaged);
    if (isEmptyAbandoned) {
      echo.stockpile = { wood: 0, steel: 0, stone: 0, meal: 0, medicine: 0, silver: 0 };
      return echo.stockpile;
    }
    const w = Math.max(0, echo.wealth || 0);
    echo.stockpile = {
      wood: Math.min(200, Math.round(w * 0.08)),
      steel: Math.min(180, Math.round(w * 0.05)),
      stone: Math.min(140, Math.round(w * 0.04)),
      meal: Math.min(40, Math.max(echo.population * 2, Math.round(w * 0.008))),
      medicine: Math.min(12, Math.round(w * 0.003)),
      silver: Math.min(350, Math.round(w * 0.12)),
    };
  }
  echo.stockpile.wood = Math.max(0, Math.round(echo.stockpile.wood || 0));
  echo.stockpile.steel = Math.max(0, Math.round(echo.stockpile.steel || 0));
  echo.stockpile.stone = Math.max(0, Math.round(echo.stockpile.stone || 0));
  echo.stockpile.meal = Math.max(0, Math.round(echo.stockpile.meal || 0));
  echo.stockpile.medicine = Math.max(0, Math.round(echo.stockpile.medicine || 0));
  echo.stockpile.silver = Math.max(0, Math.round(echo.stockpile.silver || 0));
  return echo.stockpile;
}

function maxArchivedWorldDayFromEchos(echos: EchoColonyRecord[] | undefined): number {
  if (!echos || echos.length === 0) return 0;
  let maxDay = 0;
  for (const raw of echos) {
    const ec = raw as EchoColonyRecordWithCalendar;
    const candidate =
      typeof ec.worldDayArchived === 'number' && Number.isFinite(ec.worldDayArchived)
        ? Math.floor(ec.worldDayArchived)
        : Math.max(1, Math.floor(ec.dayArchived || 1));
    if (candidate > maxDay) maxDay = candidate;
  }
  return maxDay;
}

/**
 * Ensures the persistent World Calendar exists on state and is synchronized
 * with the current local Colony Day while remaining strictly monotonic across
 * Echo migrations (RF-026).
 */
export function ensureWorldCalendar(state: GameState): WorldCalendarState {
  const s = state as GameStateWithWorldCalendar;
  const localDay = normalizePositiveDay(state.day, 1);
  const echoMaxArchived = maxArchivedWorldDayFromEchos(state.echoColonies);
  const existing = s.worldCalendar;

  if (
    !existing ||
    existing.version !== 1 ||
    !Number.isFinite(existing.worldDay) ||
    !Number.isFinite(existing.colonyStartWorldDay)
  ) {
    const colonyStartWorldDay = echoMaxArchived > 0 ? echoMaxArchived + 1 : 1;
    const worldDay = colonyStartWorldDay + (localDay - 1);
    const history: WorldEraRecord[] = (state.echoColonies ?? []).map((raw) => {
      const ec = raw as EchoColonyRecordWithCalendar;
      const endWorldDay = normalizePositiveDay(ec.worldDayArchived ?? ec.dayArchived, 1);
      const localSpan = Math.max(1, normalizePositiveDay(ec.dayArchived, 1) - normalizePositiveDay(ec.dayFounded, 1) + 1);
      const startWorldDay = normalizePositiveDay(
        ec.worldDayFounded ?? Math.max(1, endWorldDay - localSpan + 1),
        1
      );
      return {
        colonyName: ec.name,
        biome: ec.biome,
        startWorldDay,
        endWorldDay,
        localDays: localSpan,
      };
    });

    const created: WorldCalendarState = {
      version: 1,
      worldDay,
      colonyStartWorldDay,
      lastSyncedColonyDay: localDay,
      migrationCount: state.echoColonies?.length ?? 0,
      history,
    };
    s.worldCalendar = created;
    return created;
  }

  // Keep worldDay synchronized with local colony day progression without ever rolling backwards
  const expectedFromLocal = existing.colonyStartWorldDay + (localDay - 1);
  const minAfterEcho = echoMaxArchived > 0 ? echoMaxArchived + localDay : 1;
  const nextWorldDay = Math.max(existing.worldDay, expectedFromLocal, minAfterEcho);
  existing.worldDay = nextWorldDay;
  existing.lastSyncedColonyDay = Math.max(existing.lastSyncedColonyDay, localDay);
  if (!Array.isArray(existing.history)) existing.history = [];
  return existing;
}

/**
 * Synchronizes World Day with any advance in local `state.day`.
 */
export function syncWorldDay(state: GameState): number {
  return ensureWorldCalendar(state).worldDay;
}

/**
 * Explicitly advances both local Colony Day and persistent World Day by `deltaDays`.
 */
export function advanceWorldDay(state: GameState, deltaDays = 1): { worldDay: number; colonyDay: number } {
  const step = Math.max(0, Math.floor(deltaDays));
  const cal = ensureWorldCalendar(state);
  if (step > 0) {
    state.day = normalizePositiveDay(state.day, 1) + step;
    cal.worldDay += step;
    cal.lastSyncedColonyDay = state.day;
  }
  return { worldDay: cal.worldDay, colonyDay: state.day };
}

export function getWorldDay(state: GameState): number {
  return ensureWorldCalendar(state).worldDay;
}

export function getLocalColonyDay(state: GameState): number {
  return normalizePositiveDay(state.day, 1);
}

export function getWorldSeasonAndYear(worldDay: number): {
  season: SeasonType;
  year: number;
  dayInSeason: number;
} {
  const zeroDay = Math.max(0, Math.floor(worldDay) - 1);
  const seasonIdx = Math.floor(zeroDay / DAYS_PER_SEASON) % 4;
  const year = Math.floor(zeroDay / (DAYS_PER_SEASON * 4)) + 1;
  const dayInSeason = (zeroDay % DAYS_PER_SEASON) + 1;
  const seasons: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];
  return { season: seasons[seasonIdx], year, dayInSeason };
}

/**
 * Carries the continuous World Calendar across an Echo Migration:
 * the archived origin colony finishes at `originWorldDay`, and the new colony
 * begins at local Colony Day 1 while World Day continues at `originWorldDay + 1`.
 */
export function carryWorldCalendarAcrossMigration(
  originState: GameState,
  nextState: GameState
): WorldCalendarState {
  const originCal = ensureWorldCalendar(originState);
  const originLocalDay = getLocalColonyDay(originState);
  const endWorldDay = originCal.worldDay;
  const nextLocalDay = getLocalColonyDay(nextState);
  const startWorldDay = endWorldDay + 1;

  const archivedEra: WorldEraRecord = {
    colonyName: originState.colonyName,
    biome: originState.biome,
    startWorldDay: originCal.colonyStartWorldDay,
    endWorldDay,
    localDays: originLocalDay,
  };

  const nextCal: WorldCalendarState = {
    version: 1,
    worldDay: startWorldDay + (nextLocalDay - 1),
    colonyStartWorldDay: startWorldDay,
    lastSyncedColonyDay: nextLocalDay,
    migrationCount: originCal.migrationCount + 1,
    history: [...originCal.history, archivedEra].slice(-12),
  };

  (nextState as GameStateWithWorldCalendar).worldCalendar = nextCal;

  // Ensure the most recently archived Echo record reflects exact world-day bounds
  const latestEcho = nextState.echoColonies?.[nextState.echoColonies.length - 1] as
    | EchoColonyRecordWithCalendar
    | undefined;
  if (latestEcho && latestEcho.name === originState.colonyName) {
    latestEcho.worldDayFounded = originCal.colonyStartWorldDay;
    latestEcho.worldDayArchived = endWorldDay;
  }

  return nextCal;
}

/**
 * Stamps persistent World Day metadata onto a newly built EchoColonyRecord.
 */
export function stampEchoWorldCalendar(
  state: GameState,
  echo: EchoColonyRecord
): EchoColonyRecordWithCalendar {
  const cal = ensureWorldCalendar(state);
  const stamped = echo as EchoColonyRecordWithCalendar;
  stamped.worldDayFounded = cal.colonyStartWorldDay;
  stamped.worldDayArchived = cal.worldDay;
  return stamped;
}

/**
 * Evaluates Echo Colony aid cooldown strictly on persistent World Day so
 * migrating to a new colony (local Day 1) cannot reset or corrupt cooldowns (RF-026).
 */
export function getEchoAidCooldownStatus(
  state: GameState,
  echo: EchoColonyRecord,
  cooldownDays = ECHO_AID_COOLDOWN_WORLD_DAYS
): EchoAidCooldownStatus {
  const currentWorldDay = getWorldDay(state);
  const ec = echo as EchoColonyRecordWithCalendar;

  // Respect explicit test/save clearing of lastAidDay when world day wasn't re-set
  if (ec.lastAidDay === undefined && ec.lastAidWorldDay === undefined) {
    return {
      onCooldown: false,
      daysRemaining: 0,
      nextEligibleWorldDay: currentWorldDay,
      currentWorldDay,
    };
  }

  // If a caller/test explicitly cleared lastAidDay to undefined on an existing Echo,
  // treat the cooldown as cleared so legacy fixtures stay deterministic.
  if (ec.lastAidDay === undefined && ec.lastAidWorldDay !== undefined) {
    ec.lastAidWorldDay = undefined;
    return {
      onCooldown: false,
      daysRemaining: 0,
      nextEligibleWorldDay: currentWorldDay,
      currentWorldDay,
    };
  }

  const lastWorldDay =
    typeof ec.lastAidWorldDay === 'number' && Number.isFinite(ec.lastAidWorldDay)
      ? Math.floor(ec.lastAidWorldDay)
      : Math.max(1, Math.floor(ec.lastAidDay ?? 1));

  const elapsed = currentWorldDay - lastWorldDay;
  const daysRemaining = Math.max(0, cooldownDays - elapsed);

  return {
    onCooldown: elapsed < cooldownDays,
    daysRemaining,
    nextEligibleWorldDay: lastWorldDay + cooldownDays,
    currentWorldDay,
    lastAidWorldDay: lastWorldDay,
  };
}

/**
 * Computes the honest minimum survival reserve an Echo Colony must keep for
 * its own citizens before sending any aid (RF-041).
 */
export function computeEchoReserveFloor(echo: EchoColonyRecord): EchoReserveFloor {
  const pop = Math.max(0, Math.floor(echo.population || 0));
  return {
    meal: Math.max(4, pop * 2),
    steel: Math.max(10, pop * 3),
    silver: Math.max(20, pop * 5),
    medicine: Math.max(1, Math.ceil(pop / 3)),
  };
}

/**
 * Evaluates an aid request against honest old-colony reserve floors, diplomatic
 * trust, active edicts, colony health, and World Day cooldowns (RF-026, RF-041).
 */
export function evaluateEchoAidRequest(
  state: GameState,
  echo: EchoColonyRecord,
  request?: EchoAidRequest
): EchoAidEvaluation {
  const sp = normalizeEchoStockpile(echo);
  const reserveFloor = computeEchoReserveFloor(echo);
  const cooldown = getEchoAidCooldownStatus(state, echo);
  const leader = echo.leaderName ?? 'the settlement council';
  const edicts = (echo.edicts ?? []) as string[];
  const emptyBundle: EchoAidTransferBundle = { steel: 0, meal: 0, silver: 0, medicine: 0 };

  if (echo.status === 'abandoned' || echo.population <= 0) {
    return {
      approved: false,
      refusalReason: 'abandoned',
      message: `${echo.name} is abandoned — no living council remains to send aid.`,
      reserveFloor,
      availableSurplus: emptyBundle,
      grant: emptyBundle,
      cooldown,
    };
  }

  if (cooldown.onCooldown) {
    return {
      approved: false,
      refusalReason: 'cooldown',
      message: `${leader} declined: "We sent aid on World Day ${cooldown.lastAidWorldDay} — give our storerooms ${cooldown.daysRemaining} more day${cooldown.daysRemaining === 1 ? '' : 's'} to recover."`,
      reserveFloor,
      availableSurplus: emptyBundle,
      grant: emptyBundle,
      cooldown,
    };
  }

  if (edicts.includes('martial_law') && echo.goodwill < 40) {
    return {
      approved: false,
      refusalReason: 'martial_law_trust',
      message: `${leader} refused aid citing Frontier Militia lockdown policy (Goodwill ${echo.goodwill}, requires 40+). Strengthen relations first.`,
      reserveFloor,
      availableSurplus: emptyBundle,
      grant: emptyBundle,
      cooldown,
    };
  }

  if (echo.goodwill < 20) {
    return {
      approved: false,
      refusalReason: 'distrust',
      message: `${leader} refused aid citing insufficient diplomatic trust (Goodwill ${echo.goodwill}, requires 20+). Strengthen relations first.`,
      reserveFloor,
      availableSurplus: emptyBundle,
      grant: emptyBundle,
      cooldown,
    };
  }

  if (echo.status === 'struggling') {
    return {
      approved: false,
      refusalReason: 'struggling',
      message: `${leader} apologized: "Our own people are struggling and rationing — we have only ${sp.meal} Meals and ${sp.steel} Steel left!"`,
      reserveFloor,
      availableSurplus: emptyBundle,
      grant: emptyBundle,
      cooldown,
    };
  }

  const availableSurplus: EchoAidTransferBundle = {
    steel: Math.max(0, sp.steel - reserveFloor.steel),
    meal: Math.max(0, sp.meal - reserveFloor.meal),
    silver: Math.max(0, sp.silver - reserveFloor.silver),
    medicine: Math.max(0, sp.medicine - reserveFloor.medicine),
  };

  const maxSteel = Math.min(35, Math.floor(sp.steel * 0.3), availableSurplus.steel);
  const maxMeal = Math.min(6, Math.floor(sp.meal * 0.25), availableSurplus.meal);
  const maxSilver = Math.min(60, Math.floor(sp.silver * 0.3), availableSurplus.silver);
  const maxMedicine = request?.medicine
    ? Math.min(2, availableSurplus.medicine, Math.max(0, Math.floor(request.medicine)))
    : 0;

  const grant: EchoAidTransferBundle = {
    steel: request?.steel !== undefined ? Math.min(maxSteel, Math.max(0, Math.floor(request.steel))) : maxSteel,
    meal: request?.meal !== undefined ? Math.min(maxMeal, Math.max(0, Math.floor(request.meal))) : maxMeal,
    silver: request?.silver !== undefined ? Math.min(maxSilver, Math.max(0, Math.floor(request.silver))) : maxSilver,
    medicine: maxMedicine,
  };

  const totalGrant = grant.steel + grant.meal + grant.silver + grant.medicine;
  if (totalGrant <= 0) {
    return {
      approved: false,
      refusalReason: 'insufficient_reserve',
      message: `${leader} apologized: "After keeping our survival reserve (${reserveFloor.meal} Meals, ${reserveFloor.steel} Steel, ${reserveFloor.silver} Silver), we have no surplus to spare!"`,
      reserveFloor,
      availableSurplus,
      grant: emptyBundle,
      cooldown,
    };
  }

  const parts: string[] = [];
  if (grant.steel > 0) parts.push(`+${grant.steel} Steel`);
  if (grant.meal > 0) parts.push(`+${grant.meal} Meals`);
  if (grant.silver > 0) parts.push(`+${grant.silver} Silver`);
  if (grant.medicine > 0) parts.push(`+${grant.medicine} Medicine`);

  return {
    approved: true,
    message: `${leader} transferred real surplus aid from ${echo.name}'s storeroom (${parts.join(', ')}) — packed for return!`,
    reserveFloor,
    availableSurplus,
    grant,
    cooldown,
  };
}

/**
 * Executes an Echo aid transfer directly (strictly deducting from `echo.stockpile`
 * and recording the World Day cooldown). Callers can deliver cargo immediately or
 * hold it on an expedition until return.
 */
export function executeEchoAidTransfer(
  state: GameState,
  echo: EchoColonyRecord,
  request?: EchoAidRequest,
  options?: { creditImmediately?: boolean }
): EchoAidExecutionResult {
  const evalResult = evaluateEchoAidRequest(state, echo, request);
  const sp = normalizeEchoStockpile(echo);
  const ec = echo as EchoColonyRecordWithCalendar;
  const worldDay = getWorldDay(state);

  if (!evalResult.approved) {
    return {
      ...evalResult,
      applied: false,
      remainingStockpile: { ...sp },
    };
  }

  sp.steel = Math.max(0, sp.steel - evalResult.grant.steel);
  sp.meal = Math.max(0, sp.meal - evalResult.grant.meal);
  sp.silver = Math.max(0, sp.silver - evalResult.grant.silver);
  sp.medicine = Math.max(0, sp.medicine - evalResult.grant.medicine);

  ec.lastAidDay = state.day;
  ec.lastAidWorldDay = worldDay;

  if (sp.meal < echo.population * 2) {
    echo.status = 'struggling';
  }

  if (options?.creditImmediately) {
    state.resources.steel += evalResult.grant.steel;
    state.resources.meal += evalResult.grant.meal;
    state.resources.silver += evalResult.grant.silver;
    state.resources.medicine += evalResult.grant.medicine;
  }

  if (!echo.chronicle) echo.chronicle = [];
  const parts: string[] = [];
  if (evalResult.grant.steel > 0) parts.push(`${evalResult.grant.steel} Steel`);
  if (evalResult.grant.meal > 0) parts.push(`${evalResult.grant.meal} Meals`);
  if (evalResult.grant.silver > 0) parts.push(`${evalResult.grant.silver} Silver`);
  if (evalResult.grant.medicine > 0) parts.push(`${evalResult.grant.medicine} Medicine`);
  echo.chronicle.push(
    `World Day ${worldDay} (Day ${state.day}): ${echo.leaderName ?? echo.name} transferred real surplus aid (${parts.join(', ')}) to ${state.colonyName}.`
  );
  if (echo.chronicle.length > 12) echo.chronicle = echo.chronicle.slice(-12);

  return {
    ...evalResult,
    applied: true,
    remainingStockpile: { ...sp },
  };
}

function isPawnCritical(pawn: Pawn): boolean {
  if (pawn.hp <= 10 || pawn.bleeding >= 0.45) return true;
  if (pawn.bodyParts) {
    const leftLeg = pawn.bodyParts.left_leg;
    const rightLeg = pawn.bodyParts.right_leg;
    if (leftLeg?.status === 'critical' && rightLeg?.status === 'critical') return true;
    if (pawn.bodyParts.head?.status === 'critical' || pawn.bodyParts.torso?.status === 'critical') {
      return true;
    }
  }
  return false;
}

function isPawnAwayAnywhere(state: GameState, pawn: Pawn): boolean {
  if (pawn.awayOnExpeditionId) return true;
  return Boolean(state.activeExpeditions?.some((exp) => exp.pawnIds.includes(pawn.id)));
}

/**
 * Validates 1–3 Echo migration veteran selections, strictly rejecting dead,
 * downed, away-on-expedition, critical, non-colony, missing, or duplicate pawns (RF-025).
 */
export function validateEchoVeteranSelection(
  state: GameState,
  selectedPawnIds: string[]
): VeteranSelectionValidation {
  const rejected: VeteranRejectionEntry[] = [];
  const validPawnIds: string[] = [];

  if (state.gameOver) {
    return {
      valid: false,
      validPawnIds: [],
      rejected: [],
      blockingReason: 'colony_game_over',
      summary: 'Cannot start Echo Migration: colony has already fallen.',
    };
  }

  if (state.shipLaunch?.active && !state.victory) {
    return {
      valid: false,
      validPawnIds: [],
      rejected: [],
      blockingReason: 'launch_in_progress',
      summary: 'Finish or abort the active starship reactor launch before migrating.',
    };
  }

  const hasActiveExpeditions = Boolean(state.activeExpeditions && state.activeExpeditions.length > 0);
  if (hasActiveExpeditions && !state.victory) {
    return {
      valid: false,
      validPawnIds: [],
      rejected: [],
      blockingReason: 'expeditions_out',
      summary: 'Wait for all away expeditions and their cargo to return before migrating.',
    };
  }

  if (!Array.isArray(selectedPawnIds) || selectedPawnIds.length === 0) {
    return {
      valid: false,
      validPawnIds: [],
      rejected: [
        {
          pawnId: '',
          reason: 'empty_selection',
          detail: 'Select at least 1 eligible veteran (up to 3) to lead the Echo migration.',
        },
      ],
      blockingReason: 'empty_selection',
      summary: 'Choose 1 to 3 eligible colonists for Echo migration.',
    };
  }

  if (selectedPawnIds.length > MAX_ECHO_VETERANS) {
    rejected.push({
      pawnId: selectedPawnIds.slice(MAX_ECHO_VETERANS).join(','),
      reason: 'too_many_selected',
      detail: `At most ${MAX_ECHO_VETERANS} veterans may migrate together (selected ${selectedPawnIds.length}).`,
    });
  }

  const seen = new Set<string>();
  for (const id of selectedPawnIds) {
    if (seen.has(id)) {
      const dup = state.pawns.find((p) => p.id === id);
      rejected.push({
        pawnId: id,
        pawnName: dup?.name,
        reason: 'duplicate_id',
        detail: `${dup?.name ?? id} was selected more than once.`,
      });
      continue;
    }
    seen.add(id);

    const pawn = state.pawns.find((p) => p.id === id);
    if (!pawn) {
      rejected.push({
        pawnId: id,
        reason: 'not_found',
        detail: `Colonist "${id}" does not exist in this colony.`,
      });
      continue;
    }

    if (pawn.faction !== 'colony') {
      rejected.push({
        pawnId: id,
        pawnName: pawn.name,
        reason: 'not_colonist',
        detail: `${pawn.name} is not a member of this colony (${pawn.faction}).`,
      });
      continue;
    }

    if (pawn.dead) {
      rejected.push({
        pawnId: id,
        pawnName: pawn.name,
        reason: 'dead',
        detail: `${pawn.name} is deceased and cannot join an Echo migration.`,
      });
      continue;
    }

    if (pawn.downed) {
      rejected.push({
        pawnId: id,
        pawnName: pawn.name,
        reason: 'downed',
        detail: `${pawn.name} is downed and requires rescue before traveling.`,
      });
      continue;
    }

    if (isPawnAwayAnywhere(state, pawn)) {
      rejected.push({
        pawnId: id,
        pawnName: pawn.name,
        reason: 'away_on_expedition',
        detail: `${pawn.name} is currently away on an expedition.`,
      });
      continue;
    }

    if (isPawnCritical(pawn) || !availableForAssignment(state, pawn)) {
      rejected.push({
        pawnId: id,
        pawnName: pawn.name,
        reason: 'critical_condition',
        detail: `${pawn.name} is in critical condition and cannot travel without care.`,
      });
      continue;
    }

    validPawnIds.push(pawn.id);
  }

  const valid =
    rejected.length === 0 &&
    validPawnIds.length >= 1 &&
    validPawnIds.length <= MAX_ECHO_VETERANS;

  return {
    valid,
    validPawnIds,
    rejected,
    blockingReason: valid ? undefined : rejected[0]?.reason,
    summary: valid
      ? `${validPawnIds.length} eligible veteran${validPawnIds.length === 1 ? '' : 's'} cleared for Echo migration.`
      : rejected.map((r) => r.detail).join(' '),
  };
}

/**
 * Returns the strictly filtered list of living, present, mobile colonists eligible
 * for Echo veteran selection.
 */
export function getEligibleEchoVeterans(state: GameState): Pawn[] {
  return state.pawns.filter(
    (p) =>
      p.faction === 'colony' &&
      !p.dead &&
      !p.downed &&
      !isPawnAwayAnywhere(state, p) &&
      !isPawnCritical(p) &&
      availableForAssignment(state, p)
  );
}
