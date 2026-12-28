import { isAtCamp } from '../character/journey';
import { BASE_UNIT_PRICES, SECONDS_PER_DAY, WEAPONS } from '../constants';
import {
  addAlert,
  addFloatingText,
  applyDamageToPawn,
  canFactionDamage,
  computeCoverBonus,
  computePawnCombatArmor,
  getPawnImpairment,
  hasLineOfSight,
  isWithdrawingUnderTruce,
  movePawnAlongPath,
  spawnParticles,
} from '../engine';
import { createColonist } from '../mapGen';
import {
  findPath,
  findReachableEdgeSpawn,
  isTileWalkable,
  withdrawalRoute,
  type CardinalEdge,
} from '../pathfinding';
import { settleKitchen } from '../recipes';
import { simulationId, simulationRandom } from '../simulation';
import { setSpeechBubble } from '../social/social';
import { sound } from '../sound';
import {
  createInitialThreatDirectorState,
  generateThreatEncounterSpec,
  getActiveDisasterModifiers,
  getThreatDirectorSummary,
  MAX_RECENT_CATEGORIES,
  MAX_RECENT_DISASTERS,
  NATURAL_DISASTER_CATALOG,
  NATURAL_DISASTER_KINDS,
  selectNextDynamicThreat,
  stepActiveDisaster,
  type ActiveDisaster,
  type ActiveDisasterModifiers,
  type DynamicThreatSelectionResult,
  type GenerateEncounterOptions,
  type NaturalDisasterKind,
  type StepActiveDisasterResult,
  type ThreatCategory,
  type ThreatDirectorContext,
  type ThreatDirectorState,
  type ThreatDirectorSummary,
  type ThreatEncounterSpec,
  type ThreatNeighborContext,
  type ThreatTechEra,
} from '../systems/dynamicThreatDirector';
import {
  buildDefenseTrap,
  buildDefenseTurret,
  computeDirectionalCoverPct,
  COVER_LOW_BARRICADE_PCT,
  COVER_OPEN_GROUND_PCT,
  COVER_WALL_CORNER_PEEK_PCT,
  createInitialLayeredDefenseState,
  DEFENSE_TURRET_CATALOG,
  evaluateColonyDefenseArchitecture,
  fireDefenseTurret,
  stepLayeredDefenseEffects,
  triggerDefenseTrap,
  type BuildTrapResult,
  type BuildTurretResult,
  type ColonyDefenseArchitectureReport,
  type DefenseCombatantLike,
  type DefenseGridLike,
  type DefenseResourcePool,
  type DefenseTrapKind,
  type DefenseTurretKind,
  type DirectionalCoverResult,
  type GridPoint,
  type LayeredDefenseState,
  type SpikeTrapMaterial,
} from '../systems/layeredDefense';
import {
  drawCombatInjuryTicket,
  evaluateCombatMoraleRout,
  type CombatInjuryTicketDraw,
  type CombatMoraleRoutResult,
  type InjuryTicketKind,
  type MeleeRoleWeapon,
} from '../systems/norlandCourtCombat';
import type {
  FactionId,
  FactionState,
  GameState,
  Pawn,
  ResourceType,
  WeaponType,
} from '../types';

// ============================================================================
// Wave 24 Track 3 — RimWorld/Norland World Diplomacy:
// Diplomatic Gift Caravans & Allied Frontier Ranger Military Aid
// ============================================================================

export type DiplomaticGiftResource = 'silver' | 'meal' | 'medicine' | 'steel' | 'wood';

export const DIPLOMATIC_GIFT_RESOURCES: readonly DiplomaticGiftResource[] = [
  'silver',
  'meal',
  'medicine',
  'steel',
  'wood',
];

export const DIPLOMATIC_GIFT_COOLDOWN_DAYS = 1;
export const MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN = 25;

export const ALLIED_AID_MIN_GOODWILL = 65;
export const ALLIED_AID_GOODWILL_COST = 18;
export const ALLIED_AID_COOLDOWN_DAYS = 4;
export const ALLIED_RANGER_SQUAD_SIZE = 2;
export const ALLIED_RANGER_MAX_TOUR_SEC = 180;
export const ALLIED_RANGER_DEPART_TIMEOUT_SEC = 45;

const GIFT_RESOURCE_LABELS: Record<DiplomaticGiftResource, { singular: string; plural: string }> = {
  silver: { singular: 'Silver', plural: 'Silver' },
  meal: { singular: 'Meal', plural: 'Meals' },
  medicine: { singular: 'Medicine', plural: 'Medicine' },
  steel: { singular: 'Steel', plural: 'Steel' },
  wood: { singular: 'Wood', plural: 'Wood' },
};

const EDGE_LABELS: Record<CardinalEdge, string> = {
  N: 'North',
  S: 'South',
  E: 'East',
  W: 'West',
};

const CARDINAL_EDGES: readonly CardinalEdge[] = ['N', 'S', 'E', 'W'];

export interface WorldDiplomacyState {
  lastGiftDayByFaction: Record<string, number>;
  lastGiftTimeByFaction: Record<string, number>;
  lastAidDayByFaction: Record<string, number>;
  lastAidTimeByFaction: Record<string, number>;
  lastAidRaidIds?: string[];
  serial: number;
}

type WorldDiplomacyAugmentedState = GameState & {
  worldDiplomacy?: WorldDiplomacyState;
};

export interface DiplomaticGiftResult {
  ok: boolean;
  reason:
    | 'sent'
    | 'game_ended'
    | 'invalid_resource'
    | 'invalid_quantity'
    | 'unknown_faction'
    | 'hostile_faction'
    | 'already_max_goodwill'
    | 'insufficient_stock'
    | 'cooldown';
  factionId: FactionId;
  factionName?: string;
  resource: ResourceType | string;
  quantitySent: number;
  goodwillBefore?: number;
  goodwillAfter?: number;
  goodwillGain: number;
  cooldownRemainingDays?: number;
  message: string;
}

export interface AlliedAidResult {
  ok: boolean;
  reason:
    | 'dispatched'
    | 'game_ended'
    | 'unknown_faction'
    | 'hostile_faction'
    | 'insufficient_goodwill'
    | 'no_active_raid'
    | 'squad_already_active'
    | 'cooldown';
  factionId: FactionId;
  factionName?: string;
  goodwillBefore?: number;
  goodwillAfter?: number;
  goodwillSpent: number;
  spawnedIds: string[];
  entryEdge?: CardinalEdge;
  cooldownRemainingDays?: number;
  message: string;
}

export interface StepAlliedRangersResult {
  active: number;
  engaged: number;
  departing: number;
  exited: number;
}

// ============================================================================
// Pure Helpers
// ============================================================================

function getWorldDiplomacy(state: GameState): WorldDiplomacyState | undefined {
  return (state as WorldDiplomacyAugmentedState).worldDiplomacy;
}

function ensureWorldDiplomacy(state: GameState): WorldDiplomacyState {
  const aug = state as WorldDiplomacyAugmentedState;
  if (!aug.worldDiplomacy) {
    aug.worldDiplomacy = {
      lastGiftDayByFaction: {},
      lastGiftTimeByFaction: {},
      lastAidDayByFaction: {},
      lastAidTimeByFaction: {},
      serial: 0,
    };
  }
  return aug.worldDiplomacy;
}

function hashDeterministic(text: string): number {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function isDiplomaticGiftResource(resource: string): resource is DiplomaticGiftResource {
  return (DIPLOMATIC_GIFT_RESOURCES as readonly string[]).includes(resource);
}

function isPermanentlyHostileOrDeadFaction(faction: FactionState): boolean {
  if (faction.kind === 'pirate' || faction.kind === 'mech') return true;
  if (faction.isEchoColony && faction.strength <= 0) return true;
  return false;
}

function syncEchoColonyGoodwill(state: GameState, faction: FactionState): void {
  if (!faction.isEchoColony || !state.echoColonies) return;
  const rawId = faction.id.startsWith('echo_') ? faction.id.slice(5) : faction.id;
  const rec = state.echoColonies.find((ec) => ec.id === rawId);
  if (rec) {
    rec.goodwill = faction.goodwill;
  }
}

function getCooldownRemainingDays(
  state: GameState,
  lastDay: number | undefined,
  lastTime: number | undefined,
  cooldownDays: number
): number {
  if (lastDay === undefined || lastTime === undefined) return 0;
  const daysByCalendar = state.day - lastDay;
  const daysByClock = (state.gameTime - lastTime) / SECONDS_PER_DAY;
  const elapsed = Math.max(daysByCalendar, daysByClock);
  if (elapsed >= cooldownDays) return 0;
  return Math.max(0.1, Math.ceil((cooldownDays - elapsed) * 10) / 10);
}

export function isAlliedRanger(pawn: Pawn): boolean {
  return (
    pawn.faction === 'visitor' &&
    (pawn.id.startsWith('ally-ranger-') || pawn.job?.label === 'Allied Ranger')
  );
}

export function getActiveRaidAttackers(state: GameState): Pawn[] {
  return state.pawns.filter(
    (p) =>
      p.faction === 'raider' &&
      !p.dead &&
      !p.downed &&
      isAtCamp(p) &&
      !isWithdrawingUnderTruce(p) &&
      !p.fleeing
  );
}

function getActiveCombatHostiles(state: GameState): Pawn[] {
  return state.pawns.filter(
    (p) =>
      (p.faction === 'raider' || p.faction === 'animal') &&
      !p.dead &&
      !p.downed &&
      isAtCamp(p) &&
      !isWithdrawingUnderTruce(p) &&
      !p.fleeing &&
      canFactionDamage('visitor', p.faction)
  );
}

function isNearMapEdge(state: GameState, pawn: Pawn): boolean {
  return (
    pawn.x <= 2.5 ||
    pawn.x >= state.width - 2.5 ||
    pawn.y <= 2.5 ||
    pawn.y >= state.height - 2.5
  );
}

function findColonyAnchorTile(state: GameState): { x: number; y: number } {
  const living = state.pawns.filter((p) => p.faction === 'colony' && !p.dead && isAtCamp(p));
  if (living.length > 0) {
    const p0 = living[0];
    return {
      x: Math.max(1, Math.min(state.width - 2, Math.floor(p0.x))),
      y: Math.max(1, Math.min(state.height - 2, Math.floor(p0.y))),
    };
  }
  if (state.landing) {
    return {
      x: Math.max(1, Math.min(state.width - 2, Math.floor(state.landing.x))),
      y: Math.max(1, Math.min(state.height - 2, Math.floor(state.landing.y))),
    };
  }
  return {
    x: Math.floor(state.width / 2),
    y: Math.floor(state.height / 2),
  };
}

function findAdjacentWalkableSpawn(
  state: GameState,
  baseX: number,
  baseY: number
): { x: number; y: number } {
  const bx = Math.floor(baseX);
  const by = Math.floor(baseY);
  const offsets: ReadonlyArray<[number, number]> = [
    [1, 0],
    [-1, 0],
    [0, 1],
    [0, -1],
    [1, 1],
    [-1, -1],
  ];
  for (const [dx, dy] of offsets) {
    const nx = bx + dx;
    const ny = by + dy;
    if (nx < 1 || ny < 1 || nx >= state.width - 1 || ny >= state.height - 1) continue;
    const tile = state.tiles[ny]?.[nx];
    if (tile && isTileWalkable(tile, 'colony') && tile.terrain !== 'water') {
      return { x: nx + 0.5, y: ny + 0.5 };
    }
  }
  return { x: baseX, y: baseY };
}

function fireAlliedRangerWeapon(state: GameState, ranger: Pawn, target: Pawn): boolean {
  if (
    ranger.dead ||
    ranger.downed ||
    target.dead ||
    target.downed ||
    isWithdrawingUnderTruce(target) ||
    !canFactionDamage(ranger.faction, target.faction)
  ) {
    return false;
  }

  const w = WEAPONS[ranger.weapon] ?? WEAPONS.rifle;
  const dist = Math.hypot(target.x - ranger.x, target.y - ranger.y);
  if (dist > w.range) return false;
  if (!w.melee && !hasLineOfSight(state, ranger.x, ranger.y, target.x, target.y)) {
    return false;
  }

  const speedMult = ranger.trait === 'Trigger-Happy' ? 0.75 : 1;
  ranger.attackCooldown = w.cooldown * speedMult;
  ranger.facing = Math.atan2(target.y - ranger.y, target.x - ranger.x);

  const impair = getPawnImpairment(ranger);
  const attackerArmor = computePawnCombatArmor(state, ranger);

  if (w.melee) {
    sound.play('hit');
    const exchange = resolveLiveTacticalExchange(state, ranger, target);
    if (!exchange.resolved) {
      addFloatingText(state, target.x, target.y - 0.4, 'Miss', '#94a3b8');
    }
    return true;
  }

  sound.play(ranger.weapon === 'charge_rifle' ? 'charge' : ranger.weapon === 'bow' ? 'bow' : 'shoot');
  const legacyCover = computeCoverBonus(state, target, ranger.x, ranger.y);
  const directionalCover = evaluateLiveDirectionalCover(state, target, ranger);
  const cover = Math.max(legacyCover, directionalCover.coverFraction);
  const skillBonus =
    (ranger.skills.shooting - 5) * 0.025 + attackerArmor.combatAccuracyBonus;
  const baseAcc = w.accuracy + skillBonus - cover * 0.55 - dist * 0.015;
  const hitChance = Math.min(0.94, Math.max(0.18, baseAcc * impair.accuracyMult));
  const willHit = simulationRandom() <= hitChance;
  const isCrit = willHit && ranger.skills.shooting >= 8 && simulationRandom() < 0.18;
  const finalDmg = willHit ? (isCrit ? Math.round(w.damage * 1.6) : w.damage) : 0;

  const jitter = willHit ? 0.12 : 0.95;
  const aimX = target.x + (simulationRandom() - 0.5) * jitter;
  const aimY = target.y + (simulationRandom() - 0.5) * jitter;
  const angle = Math.atan2(aimY - ranger.y, aimX - ranger.x);

  spawnParticles(
    state,
    ranger.x + Math.cos(angle) * 0.4,
    ranger.y + Math.sin(angle) * 0.4,
    '#fef08a',
    3,
    1.5
  );

  state.projectiles.push({
    id: simulationId('proj') ?? `proj_ally_${state.day}_${Math.floor(state.gameTime * 10)}_${state.projectiles.length + 1}`,
    x: ranger.x,
    y: ranger.y,
    prevX: ranger.x,
    prevY: ranger.y,
    vx: Math.cos(angle) * w.projectileSpeed,
    vy: Math.sin(angle) * w.projectileSpeed,
    targetX: aimX,
    targetY: aimY,
    damage: finalDmg,
    ...(isCrit ? { isCrit: true } : {}),
    sourceFaction: ranger.faction,
    sourceId: ranger.id,
    color: isCrit ? '#facc15' : w.color,
    life: Math.min(1.4, (dist + 2) / Math.max(1, w.projectileSpeed)),
  });

  return true;
}

// ============================================================================
// 1. Diplomatic Gift Caravans (`dispatchDiplomaticGift`)
// ============================================================================

/**
 * Dispatches a real diplomatic gift caravan of colony supplies to a neighbor faction.
 * - Allowed resources: `'silver' | 'meal' | 'medicine' | 'steel' | 'wood'`.
 * - Strict integer bounds `qty >= 1` and exact resource deduction (ZERO free gifts).
 * - Refuses permanently hostile pirate/mechanoid factions, insufficient stock, or cooldown (< 1 day).
 * - Raises goodwill proportionally to fair value, strictly capped at `<= 100` and bounded per gift.
 * - Records a clean English Colony Chronicle entry (`state.eventHistory`) and alert (`state.alerts`).
 */
export function dispatchDiplomaticGift(
  state: GameState,
  factionId: FactionId,
  resource: DiplomaticGiftResource,
  qty: number
): DiplomaticGiftResult {
  if (!state || state.gameOver || state.victory) {
    return {
      ok: false,
      reason: 'game_ended',
      factionId,
      resource,
      quantitySent: 0,
      goodwillGain: 0,
      message: 'Cannot dispatch a diplomatic gift after the colony story has ended.',
    };
  }

  if (!isDiplomaticGiftResource(resource)) {
    return {
      ok: false,
      reason: 'invalid_resource',
      factionId,
      resource,
      quantitySent: 0,
      goodwillGain: 0,
      message: 'Selected item cannot be sent as a diplomatic gift.',
    };
  }

  if (typeof qty !== 'number' || !Number.isFinite(qty) || !Number.isInteger(qty) || qty < 1) {
    return {
      ok: false,
      reason: 'invalid_quantity',
      factionId,
      resource,
      quantitySent: 0,
      goodwillGain: 0,
      message: 'Diplomatic gift quantity must be a whole number of at least 1.',
    };
  }

  const faction = (state.factions ?? []).find((f) => f.id === factionId);
  if (!faction) {
    return {
      ok: false,
      reason: 'unknown_faction',
      factionId,
      resource,
      quantitySent: 0,
      goodwillGain: 0,
      message: 'No matching frontier faction was found for that diplomatic gift.',
    };
  }

  if (isPermanentlyHostileOrDeadFaction(faction)) {
    return {
      ok: false,
      reason: 'hostile_faction',
      factionId: faction.id,
      factionName: faction.name,
      resource,
      quantitySent: 0,
      goodwillBefore: faction.goodwill,
      goodwillAfter: faction.goodwill,
      goodwillGain: 0,
      message: `${faction.name} refuses all diplomatic gifts.`,
    };
  }

  if (faction.goodwill >= 100) {
    return {
      ok: false,
      reason: 'already_max_goodwill',
      factionId: faction.id,
      factionName: faction.name,
      resource,
      quantitySent: 0,
      goodwillBefore: faction.goodwill,
      goodwillAfter: faction.goodwill,
      goodwillGain: 0,
      message: `Relations with ${faction.name} are already at maximum goodwill (+100).`,
    };
  }

  const existingDip = getWorldDiplomacy(state);
  const cdRemaining = getCooldownRemainingDays(
    state,
    existingDip?.lastGiftDayByFaction[faction.id],
    existingDip?.lastGiftTimeByFaction[faction.id],
    DIPLOMATIC_GIFT_COOLDOWN_DAYS
  );
  if (cdRemaining > 0) {
    return {
      ok: false,
      reason: 'cooldown',
      factionId: faction.id,
      factionName: faction.name,
      resource,
      quantitySent: 0,
      goodwillBefore: faction.goodwill,
      goodwillAfter: faction.goodwill,
      goodwillGain: 0,
      cooldownRemainingDays: cdRemaining,
      message: `A courier already visited ${faction.name} recently. Wait ${cdRemaining}d before sending another gift.`,
    };
  }

  const available = state.resources[resource] ?? 0;
  if (available < qty) {
    return {
      ok: false,
      reason: 'insufficient_stock',
      factionId: faction.id,
      factionName: faction.name,
      resource,
      quantitySent: 0,
      goodwillBefore: faction.goodwill,
      goodwillAfter: faction.goodwill,
      goodwillGain: 0,
      message: `Insufficient stock to gift ${qty} ${GIFT_RESOURCE_LABELS[resource].plural} (have ${Math.floor(available)}).`,
    };
  }

  // Exact real resource deduction (ZERO free gifts)
  state.resources[resource] = available - qty;
  if (resource === 'meal') {
    settleKitchen(state, 0, qty);
  }

  // Proportional goodwill gain, strictly bounded per gift and capped <= 100
  const unitValue = resource === 'silver' ? 1 : BASE_UNIT_PRICES[resource];
  const silverEquivalent = qty * unitValue;
  const rawGain = Math.max(
    1,
    Math.min(MAX_DIPLOMATIC_GIFT_GOODWILL_GAIN, Math.round(silverEquivalent / 5))
  );
  const goodwillBefore = faction.goodwill;
  const goodwillAfter = Math.min(100, Math.round(goodwillBefore + rawGain));
  const goodwillGain = goodwillAfter - goodwillBefore;
  faction.goodwill = goodwillAfter;
  syncEchoColonyGoodwill(state, faction);

  const dip = ensureWorldDiplomacy(state);
  dip.lastGiftDayByFaction[faction.id] = state.day;
  dip.lastGiftTimeByFaction[faction.id] = state.gameTime;

  const label =
    qty === 1 ? GIFT_RESOURCE_LABELS[resource].singular : GIFT_RESOURCE_LABELS[resource].plural;
  const signedGw = `${goodwillAfter >= 0 ? '+' : ''}${goodwillAfter}`;
  const detail = `Dispatched ${qty} ${label} to ${faction.name} (+${goodwillGain} Goodwill, now ${signedGw}).`;

  // Records clean English entry in both Colony Alerts and Colony Chronicle (eventHistory)
  addAlert(state, 'Diplomatic Gift Sent', detail, 'good');

  return {
    ok: true,
    reason: 'sent',
    factionId: faction.id,
    factionName: faction.name,
    resource,
    quantitySent: qty,
    goodwillBefore,
    goodwillAfter,
    goodwillGain,
    message: detail,
  };
}

// ============================================================================
// 2. Allied Military Aid (`requestAlliedAid`)
// ============================================================================

/**
 * Calls an allied frontier faction (`goodwill >= 65`) to dispatch 2 physical Frontier Rangers
 * during an active non-withdrawing raid.
 * - Spends `18` goodwill (real diplomatic cost, ZERO freebies).
 * - Enforces `>= 4` day per-faction cooldown and blocks double-summoning during the same raid.
 * - Spawns 2 armed visitors (`faction: 'visitor'`, `id: 'ally-ranger-...'`, `weapon: 'rifle' | 'smg'`,
 *   `job: { type: 'attack', label: 'Allied Ranger' }`) at a reachable map edge via `findReachableEdgeSpawn`.
 * - Records arrival cleanly in Colony Chronicle (`state.eventHistory`) and alert (`state.alerts`).
 */
export function requestAlliedAid(state: GameState, factionId: FactionId): AlliedAidResult {
  if (!state || state.gameOver || state.victory) {
    return {
      ok: false,
      reason: 'game_ended',
      factionId,
      goodwillSpent: 0,
      spawnedIds: [],
      message: 'Cannot request allied military aid after the colony story has ended.',
    };
  }

  const faction = (state.factions ?? []).find((f) => f.id === factionId);
  if (!faction) {
    return {
      ok: false,
      reason: 'unknown_faction',
      factionId,
      goodwillSpent: 0,
      spawnedIds: [],
      message: 'No matching frontier faction was found for allied aid.',
    };
  }

  if (isPermanentlyHostileOrDeadFaction(faction)) {
    return {
      ok: false,
      reason: 'hostile_faction',
      factionId: faction.id,
      factionName: faction.name,
      goodwillBefore: faction.goodwill,
      goodwillAfter: faction.goodwill,
      goodwillSpent: 0,
      spawnedIds: [],
      message: `${faction.name} will never send military aid to this colony.`,
    };
  }

  const activeRaiders = getActiveRaidAttackers(state);
  if (activeRaiders.length === 0) {
    return {
      ok: false,
      reason: 'no_active_raid',
      factionId: faction.id,
      factionName: faction.name,
      goodwillBefore: faction.goodwill,
      goodwillAfter: faction.goodwill,
      goodwillSpent: 0,
      spawnedIds: [],
      message: 'Allied military aid can only be called during an active raid.',
    };
  }

  const existingDip = getWorldDiplomacy(state);
  const hasLiveRangers = state.pawns.some((p) => isAlliedRanger(p) && !p.dead);
  const sameRaidAlreadyAided =
    Array.isArray(existingDip?.lastAidRaidIds) &&
    existingDip.lastAidRaidIds.length > 0 &&
    activeRaiders.some((r) => existingDip.lastAidRaidIds!.includes(r.id));

  if (hasLiveRangers || sameRaidAlreadyAided) {
    return {
      ok: false,
      reason: 'squad_already_active',
      factionId: faction.id,
      factionName: faction.name,
      goodwillBefore: faction.goodwill,
      goodwillAfter: faction.goodwill,
      goodwillSpent: 0,
      spawnedIds: [],
      message: 'An Allied Frontier Ranger squad has already responded to this raid.',
    };
  }

  if (faction.goodwill < ALLIED_AID_MIN_GOODWILL) {
    return {
      ok: false,
      reason: 'insufficient_goodwill',
      factionId: faction.id,
      factionName: faction.name,
      goodwillBefore: faction.goodwill,
      goodwillAfter: faction.goodwill,
      goodwillSpent: 0,
      spawnedIds: [],
      message: `${faction.name} requires at least +${ALLIED_AID_MIN_GOODWILL} Goodwill to dispatch Allied Rangers (currently ${faction.goodwill >= 0 ? '+' : ''}${faction.goodwill}).`,
    };
  }

  const cdRemaining = getCooldownRemainingDays(
    state,
    existingDip?.lastAidDayByFaction[faction.id],
    existingDip?.lastAidTimeByFaction[faction.id],
    ALLIED_AID_COOLDOWN_DAYS
  );
  if (cdRemaining > 0) {
    return {
      ok: false,
      reason: 'cooldown',
      factionId: faction.id,
      factionName: faction.name,
      goodwillBefore: faction.goodwill,
      goodwillAfter: faction.goodwill,
      goodwillSpent: 0,
      spawnedIds: [],
      cooldownRemainingDays: cdRemaining,
      message: `${faction.name} rangers are regrouping (${cdRemaining}d cooldown remaining).`,
    };
  }

  // Real diplomatic cost: spend 18 goodwill
  const goodwillBefore = faction.goodwill;
  const goodwillAfter = Math.max(-100, Math.round(goodwillBefore - ALLIED_AID_GOODWILL_COST));
  faction.goodwill = goodwillAfter;
  syncEchoColonyGoodwill(state, faction);

  const dip = ensureWorldDiplomacy(state);
  dip.serial += 1;
  dip.lastAidDayByFaction[faction.id] = state.day;
  dip.lastAidTimeByFaction[faction.id] = state.gameTime;
  dip.lastAidRaidIds = activeRaiders.slice(0, 12).map((r) => r.id);

  // Reachable map edge spawn
  const anchor = findColonyAnchorTile(state);
  const preferredEdge =
    CARDINAL_EDGES[
      hashDeterministic(`ally_edge:${faction.id}:${state.day}:${dip.serial}`) %
        CARDINAL_EDGES.length
    ];
  const spawn = findReachableEdgeSpawn(state, preferredEdge, anchor.x, anchor.y);

  const usedNames = new Set(state.pawns.map((p) => p.name));
  const spawnedIds: string[] = [];

  for (let i = 0; i < ALLIED_RANGER_SQUAD_SIZE; i++) {
    const pos =
      i === 0 ? { x: spawn.x, y: spawn.y } : findAdjacentWalkableSpawn(state, spawn.x, spawn.y);
    const weapon: WeaponType = i % 2 === 0 ? 'rifle' : 'smg';
    const ranger = createColonist(pos.x, pos.y, state.pawns.length + i, weapon, usedNames);

    // Nearest active non-withdrawing raider
    let nearest = activeRaiders[0];
    let bestDist = Infinity;
    for (const r of activeRaiders) {
      const d = Math.hypot(r.x - pos.x, r.y - pos.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = r;
      }
    }

    ranger.id = `ally-ranger-${dip.serial}-${i + 1}`;
    ranger.faction = 'visitor';
    ranger.factionId = faction.id;
    ranger.weapon = weapon;
    ranger.hasArmor = true;
    ranger.skills.shooting = Math.max(ranger.skills.shooting, 8);
    ranger.skills.melee = Math.max(ranger.skills.melee, 6);
    ranger.backstory = `${faction.name} Frontier Ranger`;
    ranger.shirtColor = faction.color || '#10b981';
    ranger.hatColor = '#065f46';
    ranger.drafted = false;
    ranger.fleeing = false;
    ranger.leavesAt = state.gameTime + ALLIED_RANGER_MAX_TOUR_SEC;
    ranger.idleWaitUntil = state.gameTime + 12;
    ranger.repathCooldown = state.gameTime + 1.0;
    ranger.job = {
      type: 'attack',
      targetId: nearest.id,
      targetX: Math.floor(nearest.x),
      targetY: Math.floor(nearest.y),
      label: 'Allied Ranger',
    };
    ranger.path = findPath(
      state,
      ranger.x,
      ranger.y,
      Math.floor(nearest.x),
      Math.floor(nearest.y),
      { faction: 'colony' }
    );
    setSpeechBubble(ranger, '🛡️', state.gameTime, 4.5, `${faction.name} rangers on station!`);
    state.pawns.push(ranger);
    spawnedIds.push(ranger.id);
  }

  const signedGw = `${goodwillAfter >= 0 ? '+' : ''}${goodwillAfter}`;
  const detail = `${faction.name} dispatched 2 Allied Frontier Rangers from the ${EDGE_LABELS[spawn.edge]} edge (-${ALLIED_AID_GOODWILL_COST} Goodwill, now ${signedGw}).`;

  addAlert(state, 'Allied Rangers Arrived', detail, 'good', spawn.x, spawn.y);

  return {
    ok: true,
    reason: 'dispatched',
    factionId: faction.id,
    factionName: faction.name,
    goodwillBefore,
    goodwillAfter,
    goodwillSpent: ALLIED_AID_GOODWILL_COST,
    spawnedIds,
    entryEdge: spawn.edge,
    message: detail,
  };
}

// ============================================================================
// 3. Allied Ranger Combat & Departure Loop (`stepAlliedRangers`)
// ============================================================================

/**
 * Steps all physical `ally-ranger-*` visitors on the map:
 * - Steers toward the nearest active non-withdrawing hostile (`raider`/`animal`).
 * - Strictly honors tribute ceasefire (`isWithdrawingUnderTruce`) — NEVER engages withdrawing tribute raiders.
 * - Engages using existing `canFactionDamage` & weapon combat rules (ZERO raider nerfs).
 * - Marches rangers cleanly back off-map once all hostiles are defeated/downed (or tour expires),
 *   removing them from `state.pawns` at the map edge or after timeout so saves stay `< 120 KB`.
 */
export function stepAlliedRangers(
  state: GameState,
  dt: number,
  opts?: { fromSimulation?: boolean }
): StepAlliedRangersResult {
  if (!state || state.gameOver || state.victory || !Number.isFinite(dt) || dt <= 0) {
    return { active: 0, engaged: 0, departing: 0, exited: 0 };
  }

  // Zero-allocation fast path when no Allied Rangers are present
  let hasRanger = false;
  for (let i = 0; i < state.pawns.length; i++) {
    if (isAlliedRanger(state.pawns[i])) {
      hasRanger = true;
      break;
    }
  }
  if (!hasRanger) {
    const dip = getWorldDiplomacy(state);
    if (dip?.lastAidRaidIds && dip.lastAidRaidIds.length > 0 && getActiveRaidAttackers(state).length === 0) {
      dip.lastAidRaidIds = undefined;
    }
    return { active: 0, engaged: 0, departing: 0, exited: 0 };
  }

  const hostiles = getActiveCombatHostiles(state);
  const fromSim = Boolean(opts?.fromSimulation);

  let active = 0;
  let engaged = 0;
  let departing = 0;
  let exited = 0;

  for (let i = state.pawns.length - 1; i >= 0; i--) {
    const ranger = state.pawns[i];
    if (!isAlliedRanger(ranger)) continue;

    // Clean up fallen or edge-departed rangers once battle ends or timeout hits
    if (ranger.dead) {
      if (
        hostiles.length === 0 ||
        isNearMapEdge(state, ranger) ||
        (ranger.leavesAt !== undefined && state.gameTime >= ranger.leavesAt)
      ) {
        state.pawns.splice(i, 1);
        exited += 1;
      }
      continue;
    }

    if (ranger.downed) {
      if (
        hostiles.length === 0 &&
        ranger.leavesAt !== undefined &&
        state.gameTime >= ranger.leavesAt + ALLIED_RANGER_DEPART_TIMEOUT_SEC
      ) {
        state.pawns.splice(i, 1);
        exited += 1;
      }
      continue;
    }

    if (!fromSim && ranger.attackCooldown > 0) {
      ranger.attackCooldown = Math.max(0, ranger.attackCooldown - dt);
    }

    const tourExpired = ranger.leavesAt !== undefined && state.gameTime >= ranger.leavesAt;

    if (hostiles.length > 0 && !tourExpired) {
      active += 1;
      ranger.idleWaitUntil = state.gameTime + 12;

      // Pick nearest active non-withdrawing hostile (deterministic tie-break by id)
      let target = hostiles[0];
      let bestDist = Math.hypot(target.x - ranger.x, target.y - ranger.y);
      for (let h = 1; h < hostiles.length; h++) {
        const cand = hostiles[h];
        const d = Math.hypot(cand.x - ranger.x, cand.y - ranger.y);
        if (d < bestDist - 1e-6 || (Math.abs(d - bestDist) <= 1e-6 && cand.id < target.id)) {
          bestDist = d;
          target = cand;
        }
      }

      const tx = Math.floor(target.x);
      const ty = Math.floor(target.y);
      ranger.job = {
        type: 'attack',
        targetId: target.id,
        targetX: tx,
        targetY: ty,
        label: 'Allied Ranger',
      };

      const w = WEAPONS[ranger.weapon] ?? WEAPONS.rifle;
      const inRange = bestDist <= w.range;
      const hasLos = w.melee || hasLineOfSight(state, ranger.x, ranger.y, target.x, target.y);

      if (inRange && hasLos) {
        ranger.path = [];
        ranger.facing = Math.atan2(target.y - ranger.y, target.x - ranger.x);
        if (ranger.attackCooldown <= 0) {
          fireAlliedRangerWeapon(state, ranger, target);
        }
        engaged += 1;
      } else {
        const hadPath = ranger.path.length > 0;
        const lastStep = hadPath ? ranger.path[ranger.path.length - 1] : null;
        const targetMoved =
          !lastStep || Math.hypot(lastStep.x - tx, lastStep.y - ty) > 2.5;
        if ((!hadPath || targetMoved) && (ranger.repathCooldown ?? 0) <= state.gameTime) {
          const nextPath = findPath(state, ranger.x, ranger.y, tx, ty, { faction: 'colony' });
          if (nextPath.length > 0) {
            ranger.path = nextPath;
          }
          ranger.repathCooldown = state.gameTime + 1.0;
        }
        if (ranger.path.length > 0) {
          // During stepSimulation, engine.ts already stepped visitors along their path by dt * 0.72
          const moveDt = fromSim ? (hadPath ? dt * 0.35 : dt * 0.9) : dt;
          movePawnAlongPath(state, ranger, moveDt);
        }
      }
      continue;
    }

    // Departure phase: all hostiles neutralized/withdrawing under truce, or tour ended
    if (ranger.leavesAt === undefined || ranger.leavesAt > state.gameTime) {
      ranger.leavesAt = state.gameTime;
      ranger.path = [];
      ranger.repathCooldown = 0;
      setSpeechBubble(ranger, '👋', state.gameTime, 3.5, 'Perimeter clear. Heading out!');
    }
    ranger.job = { type: 'move', label: 'Allied Ranger' };

    const departElapsed = state.gameTime - ranger.leavesAt;
    if (isNearMapEdge(state, ranger) || departElapsed >= ALLIED_RANGER_DEPART_TIMEOUT_SEC) {
      state.pawns.splice(i, 1);
      exited += 1;
      continue;
    }

    departing += 1;
    const hadExitPath = ranger.path.length > 0;
    if (!hadExitPath && (ranger.repathCooldown ?? 0) <= state.gameTime) {
      const route = withdrawalRoute(state, ranger.x, ranger.y, 'colony');
      if (route.path.length > 0) {
        ranger.path = route.path;
      }
      ranger.repathCooldown = state.gameTime + 1.5;
    }
    if (ranger.path.length > 0) {
      const moveDt = fromSim ? (hadExitPath ? dt * 0.2 : dt * 0.85) : dt;
      movePawnAlongPath(state, ranger, moveDt);
      if (isNearMapEdge(state, ranger)) {
        state.pawns.splice(i, 1);
        departing -= 1;
        exited += 1;
      }
    }
  }

  // Clear tracked raid IDs once all rangers have exited and no active raiders remain
  if (active === 0 && departing === 0 && getActiveRaidAttackers(state).length === 0) {
    const dip = getWorldDiplomacy(state);
    if (dip?.lastAidRaidIds) {
      dip.lastAidRaidIds = undefined;
    }
  }

  return { active, engaged, departing, exited };
}

// ============================================================================
// Wave 31 Track 2 — Live RimWorld Dynamic Threat Director, Norland Tactical
// Injury-Ticket Combat & Morale Routing, and Strong Layered Defense
// ============================================================================

export {
  COVER_LOW_BARRICADE_PCT,
  COVER_OPEN_GROUND_PCT,
  COVER_WALL_CORNER_PEEK_PCT,
  NATURAL_DISASTER_CATALOG,
  NATURAL_DISASTER_KINDS,
};

export type {
  ActiveDisaster,
  ActiveDisasterModifiers,
  BuildTrapResult,
  BuildTurretResult,
  ColonyDefenseArchitectureReport,
  CombatInjuryTicketDraw,
  CombatMoraleRoutResult,
  DefenseTrapKind,
  DefenseTurretKind,
  DirectionalCoverResult,
  InjuryTicketKind,
  LayeredDefenseState,
  MeleeRoleWeapon,
  NaturalDisasterKind,
  SpikeTrapMaterial,
  StepActiveDisasterResult,
  ThreatCategory,
  ThreatDirectorContext,
  ThreatDirectorState,
  ThreatDirectorSummary,
  ThreatEncounterSpec,
  ThreatTechEra,
};

type Wave31AugmentedState = GameState & {
  liveThreatDirector?: ThreatDirectorState;
  layeredDefense?: LayeredDefenseState;
  liveCombatSerial?: number;
};

export interface RollLiveColonyThreatOptions extends GenerateEncounterOptions {
  /** Optional explicit context overrides (e.g. for scenario simulation or biome/era testing). */
  contextOverrides?: Partial<ThreatDirectorContext>;
  /** Optional forced threat category (still deterministically updates director state). */
  forcedCategory?: ThreatCategory;
  /** Optional deterministic seed offset. */
  seedOffset?: number;
  /** Record a clean English alert in `state.alerts` / `state.eventHistory` (default true). */
  recordAlert?: boolean;
}

export interface LiveColonyThreatRoll extends DynamicThreatSelectionResult {
  context: ThreatDirectorContext;
  disasterModifiers: ActiveDisasterModifiers;
}

export interface LiveTacticalExchangeOptions {
  /** Override attacker Norland melee role weapon (spear/mace/battle_axe/sword). */
  attackerWeapon?: MeleeRoleWeapon;
  /** Optional defender melee weapon (sword grants +22% parry deflection). */
  defenderWeapon?: MeleeRoleWeapon;
  /** Override defender armor percentage [0..100]. */
  defenderArmorPctOverride?: number;
  /** Override defender shield presence. */
  hasShield?: boolean;
  /** Override defender commander-alive status for morale routing. */
  commanderAlive?: boolean;
  /** Override defender pain level [0..100] before ticket pain delta. */
  painLevelOverride?: number;
  /** Override defender mood score [0..100]. */
  moodScoreOverride?: number;
  /** Optional deterministic seed override. */
  seedOverride?: number;
  /** Evaluate without mutating pawn HP/fleeing state. */
  dryRun?: boolean;
}

export interface LiveTacticalExchangeResult {
  resolved: boolean;
  reason:
    | 'resolved'
    | 'game_ended'
    | 'invalid_combatant'
    | 'truce_ceasefire'
    | 'friendly_fire_blocked';
  attackerId: string;
  defenderId: string;
  attackerWeapon: MeleeRoleWeapon;
  defenderArmorPct: number;
  hasShield: boolean;
  cover: DirectionalCoverResult;
  ticketDraw: CombatInjuryTicketDraw | null;
  damageApplied: number;
  captiveDowned: boolean;
  morale: CombatMoraleRoutResult | null;
  defenderRouted: boolean;
  summary: string;
}

export interface LiveColonyDefenseReport extends ColonyDefenseArchitectureReport {
  bastionReady: boolean;
  activeTurretCount: number;
  armedTrapCount: number;
}

export interface StepLiveRaidDefensesResult {
  activeRaiders: number;
  trapsTriggered: number;
  turretShotsFired: number;
  totalDefenseDamage: number;
  raidersRouted: number;
  protectedColonists: number;
  maxColonistCoverPct: number;
}

const STRUCTURE_WEALTH_VALUES: Readonly<Record<string, number>> = {
  wood_wall: 12,
  stone_wall: 28,
  door: 18,
  sandbag: 14,
  spike_trap: 24,
  turret: 180,
  mortar: 260,
  solar_panel: 120,
  battery: 95,
  wind_turbine: 130,
  geothermal_generator: 280,
  watermill_generator: 150,
  vanometric_cell: 450,
  research_bench: 110,
  forge: 95,
  machining_table: 180,
  fabrication_bench: 320,
  ship_reactor: 900,
  ship_beam: 220,
  ship_engine: 550,
  ship_ai_core: 800,
  ship_casket: 350,
};

const POWER_OUTPUT_BY_STRUCTURE: Readonly<Record<string, number>> = {
  solar_panel: 170,
  wind_turbine: 190,
  wood_generator: 180,
  chemfuel_generator: 260,
  watermill_generator: 220,
  geothermal_generator: 420,
  vanometric_cell: 300,
};

function ensureLiveThreatDirector(state: GameState): ThreatDirectorState {
  const aug = state as Wave31AugmentedState;
  if (!aug.liveThreatDirector) {
    aug.liveThreatDirector = createInitialThreatDirectorState();
  }
  return aug.liveThreatDirector;
}

export function getLiveThreatDirectorState(state: GameState): ThreatDirectorState {
  return ensureLiveThreatDirector(state);
}

export function getLiveThreatDirectorSummary(state: GameState): ThreatDirectorSummary {
  return getThreatDirectorSummary(ensureLiveThreatDirector(state));
}

/**
 * Computes real monotonic colony wealth from stockpiles, built structures,
 * stashed gear, and living colonists (zero arbitrary deflation).
 */
export function computeLiveColonyWealth(state: GameState): number {
  const res = state.resources;
  let resourceWealth =
    Math.max(0, res.silver ?? 0) +
    Math.max(0, res.wood ?? 0) * BASE_UNIT_PRICES.wood +
    Math.max(0, res.stone ?? 0) * BASE_UNIT_PRICES.stone +
    Math.max(0, res.steel ?? 0) * BASE_UNIT_PRICES.steel +
    Math.max(0, res.raw_food ?? 0) * BASE_UNIT_PRICES.raw_food +
    Math.max(0, res.meal ?? 0) * BASE_UNIT_PRICES.meal +
    Math.max(0, res.medicine ?? 0) * BASE_UNIT_PRICES.medicine +
    Math.max(0, res.component ?? 0) * 35 +
    Math.max(0, res.chemfuel ?? 0) * 12;

  if (state.weaponStash) {
    for (const count of Object.values(state.weaponStash)) {
      if (typeof count === 'number' && count > 0) {
        resourceWealth += count * 65;
      }
    }
  }
  if (state.helmetStash) {
    resourceWealth += state.helmetStash.length * 45;
  }

  let structureWealth = 0;
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const s = row[x]?.structure;
      if (!s || s.hp <= 0) continue;
      structureWealth += STRUCTURE_WEALTH_VALUES[s.type] ?? 22;
    }
  }

  const colonistCount = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
  const colonistWealth = colonistCount * 350;

  return Math.max(0, Math.round(resourceWealth + structureWealth + colonistWealth));
}

/**
 * Infers the colony's monotonic ThreatTechEra from unlocked research.
 */
export function inferLiveTechEra(state: GameState): ThreatTechEra {
  const u = state.research?.unlocked;
  if (!u) return 'frontier';
  const unlockedCount = Object.values(u).filter(Boolean).length;
  if (u.starship) return 'orbital';
  if (u.precision_turrets && u.electricity && unlockedCount >= 9) return 'cybernetic';
  if (u.precision_turrets && u.electricity) return 'mechanized';
  if (u.electricity || u.metallurgy) return 'industrial';
  if (u.stonecutting || u.armory || u.milling || unlockedCount >= 2) return 'masonry';
  return 'frontier';
}

function mapFactionsToThreatNeighbors(state: GameState): ThreatNeighborContext[] {
  const factions = state.factions ?? [];
  const neighbors: ThreatNeighborContext[] = [];
  for (const f of factions) {
    if (f.isEchoColony && f.strength <= 0) continue;
    let archetype: ThreatNeighborContext['archetype'];
    if (f.kind === 'mech') {
      archetype = 'mechanoid_hive';
    } else if (f.kind === 'pirate') {
      archetype = 'outlaw_syndicate';
    } else if (f.kind === 'guild') {
      archetype = 'spacer_enclave';
    } else if (f.goodwill <= -25) {
      archetype = 'feudal_kingdom';
    } else {
      archetype = 'viking_clan';
    }
    neighbors.push({
      factionId: f.id,
      factionName: f.name,
      archetype,
      relation: f.goodwill,
      atWar: f.kind === 'pirate' || f.kind === 'mech' || f.goodwill <= -50,
      strength: f.strength,
    });
  }
  return neighbors;
}

/**
 * Builds a live `ThreatDirectorContext` snapshot from `GameState`.
 */
export function buildLiveThreatDirectorContext(
  state: GameState,
  overrides?: Partial<ThreatDirectorContext>
): ThreatDirectorContext {
  let wallCount = 0;
  let defenseStructureCount = 0;
  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const s = row[x]?.structure;
      if (!s || s.hp <= 0) continue;
      if (s.type === 'wood_wall' || s.type === 'stone_wall') wallCount += 1;
      if (s.type === 'turret' || s.type === 'mortar' || s.type === 'spike_trap' || s.type === 'sandbag') {
        defenseStructureCount += 1;
      }
    }
  }

  const colonistCount = Math.max(
    1,
    state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length
  );

  const base: ThreatDirectorContext = {
    day: Math.max(1, Math.floor(state.day || 1)),
    colonyWealth: computeLiveColonyWealth(state),
    colonistCount,
    techEra: inferLiveTechEra(state),
    biome: state.biome,
    season: state.season,
    difficulty: state.difficulty,
    directorId: state.directorId,
    hasRiverOrCoast: true,
    hasWalledPerimeter: wallCount >= 8,
    colonyDefenseScore: Math.min(100, defenseStructureCount * 10),
    neighbors: mapFactionsToThreatNeighbors(state),
  };

  return overrides ? { ...base, ...overrides } : base;
}

function syncDisasterToLiveWeather(state: GameState, disaster: ActiveDisaster | null): void {
  if (!disaster || !state.weather) return;
  const endsAt = state.gameTime + Math.max(1, disaster.durationDays) * SECONDS_PER_DAY;
  if (disaster.kind === 'eclipse') {
    state.weather = { type: 'eclipse', endsAt };
  } else if (disaster.kind === 'volcanic_winter') {
    state.weather = { type: 'cold_snap', endsAt };
  } else if (disaster.kind === 'flash_wildfire') {
    state.weather = { type: 'heatwave', endsAt };
  }
}

/**
 * Deterministic live RimWorld Dynamic Threat Director roll.
 * Varies organically without back-to-back repetition across:
 * - early manhunter wildlife packs
 * - 7 natural disasters (Toxic Fallout, Volcanic Winter / Cold Snap, Total Eclipse,
 *   Crop Blight, Flash Wildfire / Heatwave, Seismic Tremor, Frontier Pox)
 * - Outlaw gangs, Viking Longship riverbank raids, Rival Kingdom armies/tribute demands,
 *   and High-Tech Spacer Drop-Pods & Mechanoid clusters
 * with strictly monotonic zero-nerf wealth/era scaling.
 */
export function rollLiveColonyThreat(
  state: GameState,
  options?: RollLiveColonyThreatOptions
): LiveColonyThreatRoll {
  const prevDirector = ensureLiveThreatDirector(state);
  const context = buildLiveThreatDirectorContext(state, options?.contextOverrides);
  const seq = prevDirector.totalThreatsDispatched ?? 0;
  const seed = hashDeterministic(
    `live_threat:${state.mapSeed ?? 1337}:d${context.day}:t${Math.floor(state.gameTime * 10)}:r${state.raidsDefeated}:s${seq}:o${options?.seedOffset ?? 0}`
  );

  let selection: DynamicThreatSelectionResult;

  if (options?.forcedCategory) {
    const forcedCat = options.forcedCategory;
    const encounter = generateThreatEncounterSpec(forcedCat, context, seed, prevDirector, {
      forcedDisasterKind: options.forcedDisasterKind,
      forcedWildlifeArchetype: options.forcedWildlifeArchetype,
      forcedSpacerOrMechVariant: options.forcedSpacerOrMechVariant,
      forcedEntryEdge: options.forcedEntryEdge,
    });
    const nextRecentCategories = [...prevDirector.recentCategories, forcedCat].slice(
      -MAX_RECENT_CATEGORIES
    );
    const prevDisasters = prevDirector.recentDisasters ?? [];
    const nextRecentDisasters = encounter.disaster
      ? [...prevDisasters, encounter.disaster.kind].slice(-MAX_RECENT_DISASTERS)
      : [...prevDisasters];
    const nextState: ThreatDirectorState = {
      recentCategories: nextRecentCategories,
      activeDisaster: encounter.disaster
        ? { ...encounter.disaster }
        : prevDirector.activeDisaster
        ? { ...prevDirector.activeDisaster }
        : null,
      threatEscalationPoints: encounter.threatPoints,
      vikingRaidCount:
        prevDirector.vikingRaidCount + (forcedCat === 'viking_longship' ? 1 : 0),
      kingdomInvasionCount:
        prevDirector.kingdomInvasionCount + (forcedCat === 'kingdom_army' ? 1 : 0),
      spacerRaidCount:
        prevDirector.spacerRaidCount + (forcedCat === 'hightech_spacer_or_mech' ? 1 : 0),
      recentDisasters: nextRecentDisasters,
      totalThreatsDispatched: seq + 1,
      lastThreatDay: context.day,
      lastEntryEdge: encounter.entryEdge,
      spacerDropPodCount:
        (prevDirector.spacerDropPodCount ?? 0) +
        (encounter.archetype === 'spacer_drop_pod_strike' ? 1 : 0),
      mechanoidClusterCount:
        (prevDirector.mechanoidClusterCount ?? 0) +
        (encounter.archetype === 'rogue_mechanoid_cluster' ? 1 : 0),
    };
    selection = {
      state: nextState,
      category: forcedCat,
      encounter,
      selectionReason: 'forced_category_override',
      avoidedCategories: [],
    };
  } else {
    selection = selectNextDynamicThreat(prevDirector, context, seed);
  }

  (state as Wave31AugmentedState).liveThreatDirector = selection.state;

  if (selection.encounter.disaster) {
    syncDisasterToLiveWeather(state, selection.encounter.disaster);
  }

  if (options?.recordAlert !== false) {
    addAlert(
      state,
      selection.encounter.archetypeLabel,
      selection.encounter.chronicleHeadline,
      selection.encounter.isEnvironmental ? 'warn' : 'danger'
    );
  }

  return {
    ...selection,
    context,
    disasterModifiers: getActiveDisasterModifiers(selection.state.activeDisaster),
  };
}

/**
 * Advances any active natural disaster on `state.liveThreatDirector` by `dtDays`.
 */
export function stepLiveColonyDisaster(
  state: GameState,
  dtDays: number
): StepActiveDisasterResult {
  const prev = ensureLiveThreatDirector(state);
  const res = stepActiveDisaster(prev, dtDays);
  (state as Wave31AugmentedState).liveThreatDirector = res.state;
  return res;
}

// ============================================================================
// Live Norland Injury-Ticket Combat & Morale Routing
// ============================================================================

export function mapWeaponToNorlandMeleeRole(
  weapon: WeaponType | MeleeRoleWeapon
): MeleeRoleWeapon {
  if (weapon === 'spear' || weapon === 'mace' || weapon === 'battle_axe' || weapon === 'sword') {
    return weapon;
  }
  if (weapon === 'club' || weapon === 'fists') return 'mace';
  if (weapon === 'knife') return 'spear';
  return 'sword';
}

/**
 * Checks whether the subject's faction still has an active living commander on the map.
 * For raiders, a leader/commander is either the highest-shooting/melee veteran or a pawn
 * whose backstory/label indicates command; if no other living leader remains, commander is fallen.
 */
export function hasLivingFactionCommander(state: GameState, subject: Pawn): boolean {
  if (subject.faction === 'colony') {
    if (state.mayorId) {
      const mayor = state.pawns.find((p) => p.id === state.mayorId);
      if (mayor) return !mayor.dead && !mayor.downed;
    }
    return state.pawns.some((p) => p.faction === 'colony' && !p.dead && !p.downed);
  }

  const sameFaction = state.pawns.filter(
    (p) =>
      p.faction === subject.faction &&
      (subject.factionId ? p.factionId === subject.factionId : true) &&
      isAtCamp(p)
  );
  const explicitCommanders = sameFaction.filter(
    (p) =>
      /commander|captain|chief|jarl|lord|warlord|leader/i.test(p.backstory ?? '') ||
      /commander|captain|chief|jarl|lord|warlord|leader/i.test(p.name ?? '')
  );
  if (explicitCommanders.length > 0) {
    return explicitCommanders.some((c) => !c.dead && !c.downed);
  }
  // If no explicit commander exists, treat any living standing ally as keeping unit cohesion.
  return sameFaction.some((p) => p.id !== subject.id && !p.dead && !p.downed);
}

/**
 * Evaluates live Norland Pain-vs-Mood and Commander-Death morale routing for a pawn.
 */
export function evaluateLiveRaidMorale(
  state: GameState,
  target: Pawn,
  options?: {
    painLevelOverride?: number;
    painDelta?: number;
    moodScoreOverride?: number;
    commanderAlive?: boolean;
  }
): CombatMoraleRoutResult {
  const missingHpPct =
    target.maxHp > 0 ? Math.max(0, ((target.maxHp - target.hp) / target.maxHp) * 100) : 0;
  const bleedPain = Math.max(0, target.bleeding ?? 0) * 1.5;
  const basePain =
    options?.painLevelOverride !== undefined
      ? options.painLevelOverride
      : missingHpPct * 0.85 + bleedPain;
  const painLevel = Math.min(100, Math.max(0, basePain + (options?.painDelta ?? 0)));
  const moodScore =
    options?.moodScoreOverride !== undefined ? options.moodScoreOverride : target.mood ?? 50;
  const commanderAlive =
    options?.commanderAlive !== undefined
      ? options.commanderAlive
      : hasLivingFactionCommander(state, target);

  return evaluateCombatMoraleRout(painLevel, moodScore, commanderAlive);
}

function routRaiderOffMap(state: GameState, raider: Pawn, reason: string): void {
  if (raider.faction !== 'raider' || raider.dead || raider.downed || raider.fleeing) return;
  raider.fleeing = true;
  const route = withdrawalRoute(state, raider.x, raider.y, 'raider');
  if (route.path.length > 0) {
    raider.path = route.path;
  }
  raider.job = { type: 'move', label: 'Fleeing' };
  addFloatingText(state, raider.x, raider.y - 0.5, 'Routed!', '#fbbf24');
  setSpeechBubble(raider, '🏃', state.gameTime, 3.0, reason);
}

/**
 * Resolves a live deterministic Norland Injury-Ticket tactical combat exchange between
 * `attacker` and `defender`, integrating:
 * - Weapon-role injury ticket bags (Spear anti-unarmored bleed, Mace stun-for-capture,
 *   Battle Axe armor-shatter, Sword +22% parry deflection)
 * - Layered Defense directional cover evaluation (0% / 55% / 75%)
 * - Pain-vs-Mood and Commander-Death morale routing
 * - Strict Suite 13 truce ceasefire & faction protection invariants
 */
export function resolveLiveTacticalExchange(
  state: GameState,
  attacker: Pawn,
  defender: Pawn,
  options?: LiveTacticalExchangeOptions
): LiveTacticalExchangeResult {
  const attackerWeapon =
    options?.attackerWeapon ?? mapWeaponToNorlandMeleeRole(attacker.weapon);
  const cover = evaluateLiveDirectionalCover(state, defender, attacker);
  const defenderArmorPct =
    options?.defenderArmorPctOverride !== undefined
      ? Math.max(0, Math.min(100, options.defenderArmorPctOverride))
      : computePawnCombatArmor(state, defender).totalArmorPct;
  const hasShield =
    options?.hasShield !== undefined
      ? options.hasShield
      : Boolean(defender.hasArmor && defender.skills.melee >= 6);

  if (!state || state.gameOver || state.victory) {
    return {
      resolved: false,
      reason: 'game_ended',
      attackerId: attacker.id,
      defenderId: defender.id,
      attackerWeapon,
      defenderArmorPct,
      hasShield,
      cover,
      ticketDraw: null,
      damageApplied: 0,
      captiveDowned: false,
      morale: null,
      defenderRouted: false,
      summary: 'Cannot resolve combat exchange after the game has ended.',
    };
  }

  if (attacker.dead || attacker.downed || defender.dead || defender.downed) {
    return {
      resolved: false,
      reason: 'invalid_combatant',
      attackerId: attacker.id,
      defenderId: defender.id,
      attackerWeapon,
      defenderArmorPct,
      hasShield,
      cover,
      ticketDraw: null,
      damageApplied: 0,
      captiveDowned: false,
      morale: null,
      defenderRouted: false,
      summary: 'Combatant is incapacitated or dead.',
    };
  }

  if (isWithdrawingUnderTruce(attacker) || isWithdrawingUnderTruce(defender)) {
    return {
      resolved: false,
      reason: 'truce_ceasefire',
      attackerId: attacker.id,
      defenderId: defender.id,
      attackerWeapon,
      defenderArmorPct,
      hasShield,
      cover,
      ticketDraw: null,
      damageApplied: 0,
      captiveDowned: false,
      morale: null,
      defenderRouted: false,
      summary: 'Exchange blocked: truce ceasefire protects withdrawing raiders.',
    };
  }

  if (!canFactionDamage(attacker.faction, defender.faction)) {
    return {
      resolved: false,
      reason: 'friendly_fire_blocked',
      attackerId: attacker.id,
      defenderId: defender.id,
      attackerWeapon,
      defenderArmorPct,
      hasShield,
      cover,
      ticketDraw: null,
      damageApplied: 0,
      captiveDowned: false,
      morale: null,
      defenderRouted: false,
      summary: 'Exchange blocked by faction rules.',
    };
  }

  const aug = state as Wave31AugmentedState;
  const combatSerial = (aug.liveCombatSerial ?? 0) + 1;
  if (!options?.dryRun) {
    aug.liveCombatSerial = combatSerial;
  }

  const seed =
    options?.seedOverride !== undefined
      ? options.seedOverride
      : hashDeterministic(
          `norland_exchange:${state.mapSeed ?? 1337}:${attacker.id}:${defender.id}:${state.day}:${Math.floor(state.gameTime * 10)}:${combatSerial}`
        );

  const ticketDraw = drawCombatInjuryTicket(attackerWeapon, defenderArmorPct, hasShield, seed, {
    defenderWeapon: options?.defenderWeapon,
  });

  let damageApplied = 0;
  let captiveDowned = false;

  if (!options?.dryRun) {
    if (ticketDraw.deflected) {
      addFloatingText(state, defender.x, defender.y - 0.45, 'Parried!', '#38bdf8');
    } else {
      const ticketLabel =
        ticketDraw.ticket === 'bleed'
          ? 'Deep spear thrust'
          : ticketDraw.ticket === 'concussion_stun'
          ? 'Mace concussion'
          : ticketDraw.ticket === 'armor_shatter'
          ? 'Axe armor-shatter'
          : ticketDraw.ticket === 'fracture_bone'
          ? 'Fractured bone'
          : 'Glancing graze';

      // Non-lethal mace stun-for-capture: downs the target cleanly instead of killing when near collapse.
      if (ticketDraw.captiveKnockout && defender.hp - ticketDraw.damage <= 0) {
        const nonLethalDmg = Math.max(1, defender.hp - 5);
        applyDamageToPawn(state, defender, nonLethalDmg, false, ticketLabel, attacker.id);
        defender.hp = Math.max(1, Math.min(defender.hp, 12));
        defender.downed = true;
        defender.dead = false;
        defender.bleeding = Math.max(0, defender.bleeding - 5);
        damageApplied = nonLethalDmg;
        captiveDowned = true;
        addFloatingText(state, defender.x, defender.y - 0.5, 'Stunned (Captive)!', '#a78bfa');
      } else {
        damageApplied = ticketDraw.damage;
        applyDamageToPawn(
          state,
          defender,
          ticketDraw.damage,
          ticketDraw.bleedRate > 0,
          ticketLabel,
          attacker.id
        );
        if (ticketDraw.bleedRate > 0 && !defender.dead) {
          defender.bleeding = Math.min(100, (defender.bleeding ?? 0) + ticketDraw.bleedRate * 0.25);
        }
        if (ticketDraw.stunSeconds > 0 && !defender.dead) {
          defender.attackCooldown = Math.max(
            defender.attackCooldown,
            ticketDraw.stunSeconds * 0.5
          );
          if (ticketDraw.captiveKnockout && defender.hp <= defender.maxHp * 0.35 && !defender.downed) {
            defender.downed = true;
            captiveDowned = true;
            addFloatingText(state, defender.x, defender.y - 0.5, 'Knocked Out!', '#a78bfa');
          }
        }
      }
    }
  } else {
    damageApplied = ticketDraw.deflected ? 0 : ticketDraw.damage;
  }

  const morale = evaluateLiveRaidMorale(state, defender, {
    painLevelOverride: options?.painLevelOverride,
    painDelta: ticketDraw.painDelta,
    moodScoreOverride: options?.moodScoreOverride,
    commanderAlive: options?.commanderAlive,
  });

  let defenderRouted = false;
  if (morale.routed && !defender.dead && !defender.downed) {
    defenderRouted = true;
    if (!options?.dryRun && defender.faction === 'raider') {
      const routText =
        morale.reason === 'commander_fallen_panic' ||
        morale.reason === 'both_pain_and_commander_loss'
          ? 'Our commander fell — fall back!'
          : 'Too much pain — retreat!';
      routRaiderOffMap(state, defender, routText);
    }
  }

  const summary = ticketDraw.deflected
    ? `${defender.name} parried ${attacker.name}'s ${attackerWeapon} strike.`
    : `${attacker.name} (${attackerWeapon}) struck ${defender.name} with ${ticketDraw.ticket} for ${damageApplied} dmg${defenderRouted ? ' — target routed!' : ''}.`;

  return {
    resolved: true,
    reason: 'resolved',
    attackerId: attacker.id,
    defenderId: defender.id,
    attackerWeapon,
    defenderArmorPct,
    hasShield,
    cover,
    ticketDraw,
    damageApplied,
    captiveDowned,
    morale,
    defenderRouted,
    summary,
  };
}

// ============================================================================
// Live Strong Layered Defense (Cover 55%/75%/0%, Turrets, IEDs & Readiness)
// ============================================================================

function toGridPoint(pos: GridPoint | Pawn): GridPoint {
  return { x: pos.x, y: pos.y };
}

function asDefenseGrid(state: GameState): DefenseGridLike {
  return {
    width: state.width,
    height: state.height,
    tiles: state.tiles,
  };
}

function ensureLiveLayeredDefense(state: GameState): LayeredDefenseState {
  const aug = state as Wave31AugmentedState;
  if (!aug.layeredDefense) {
    aug.layeredDefense = createInitialLayeredDefenseState();
  }
  return aug.layeredDefense;
}

export function getLiveLayeredDefenseState(state: GameState): LayeredDefenseState {
  return ensureLiveLayeredDefense(state);
}

/**
 * Evaluates authentic RimWorld directional cover for a defender against an attacker:
 * - `55%` sandbag or barricade (non-LoS-blocking)
 * - `75%` wall corner-peek adjacent to an open firing tile
 * - `0%` open ground or flanked cover
 */
export function evaluateLiveDirectionalCover(
  state: GameState,
  defender: GridPoint | Pawn,
  attacker: GridPoint | Pawn
): DirectionalCoverResult {
  return computeDirectionalCoverPct(
    asDefenseGrid(state),
    toGridPoint(defender),
    toGridPoint(attacker)
  );
}

function readDefenseResourcePool(state: GameState): DefenseResourcePool {
  return {
    wood: Math.floor(state.resources.wood ?? 0),
    steel: Math.floor(state.resources.steel ?? 0),
    stone: Math.floor(state.resources.stone ?? 0),
    chemfuel: Math.floor(state.resources.chemfuel ?? 0),
    component: Math.floor(state.resources.component ?? 0),
    silver: Math.floor(state.resources.silver ?? 0),
  };
}

function applyDefenseResourceSpend(state: GameState, remaining: DefenseResourcePool): void {
  if (remaining.wood !== undefined) state.resources.wood = remaining.wood;
  if (remaining.steel !== undefined) state.resources.steel = remaining.steel;
  if (remaining.stone !== undefined) state.resources.stone = remaining.stone;
  if (remaining.chemfuel !== undefined) state.resources.chemfuel = remaining.chemfuel;
  if (remaining.component !== undefined) state.resources.component = remaining.component;
  if (remaining.silver !== undefined) state.resources.silver = remaining.silver;
}

/**
 * Builds a layered defense turret at `(x, y)` using strict real resource deduction (zero freebies).
 */
export function buildLiveDefenseTurret(
  state: GameState,
  kind: DefenseTurretKind,
  x: number,
  y: number
): BuildTurretResult {
  const defenseState = ensureLiveLayeredDefense(state);
  const pool = readDefenseResourcePool(state);
  const res = buildDefenseTurret(defenseState, kind, x, y, pool);
  if (res.ok) {
    applyDefenseResourceSpend(state, res.remainingResources);
  }
  return res;
}

/**
 * Builds a Spike Trap or IED mine at `(x, y)` using strict real resource deduction (zero freebies).
 */
export function buildLiveDefenseTrap(
  state: GameState,
  kind: DefenseTrapKind,
  x: number,
  y: number,
  material?: SpikeTrapMaterial
): BuildTrapResult {
  const defenseState = ensureLiveLayeredDefense(state);
  const pool = readDefenseResourcePool(state);
  const res = buildDefenseTrap(defenseState, kind, x, y, pool, material);
  if (res.ok) {
    applyDefenseResourceSpend(state, res.remainingResources);
  }
  return res;
}

function syncGridStructuresIntoLayeredDefense(state: GameState): {
  defenseState: LayeredDefenseState;
  availablePowerW: number;
  gridPowered: boolean;
} {
  const defenseState = ensureLiveLayeredDefense(state);
  let availablePowerW = 0;

  for (let y = 0; y < state.height; y++) {
    const row = state.tiles[y];
    if (!row) continue;
    for (let x = 0; x < state.width; x++) {
      const s = row[x]?.structure;
      if (!s || s.hp <= 0) continue;

      const powerOut = POWER_OUTPUT_BY_STRUCTURE[s.type];
      if (powerOut) {
        const isSolar = s.type === 'solar_panel';
        const isEclipse = state.weather?.type === 'eclipse';
        availablePowerW += isSolar && isEclipse ? 0 : powerOut;
      }

      if (s.type === 'turret' || s.type === 'mortar') {
        const alreadyTracked = defenseState.turrets.some(
          (t) => !t.destroyed && t.x === x && t.y === y
        );
        if (!alreadyTracked) {
          const kind: DefenseTurretKind = s.type === 'mortar' ? 'mortar_battery' : 'mini_turret';
          const spec = DEFENSE_TURRET_CATALOG[kind];
          defenseState.turrets.push({
            id: `grid_t_${x}_${y}`,
            kind,
            x,
            y,
            hp: Math.min(spec.maxHp, s.hp),
            maxHp: spec.maxHp,
            ammoRemaining: spec.barrelCapacity,
            cooldownRemaining: 0,
            needsManualReload: false,
            enabled: true,
            destroyed: false,
            kills: 0,
          });
        }
      } else if (s.type === 'spike_trap') {
        const alreadyTracked = defenseState.traps.some((tr) => tr.x === x && tr.y === y);
        if (!alreadyTracked) {
          defenseState.traps.push({
            id: `grid_p_${x}_${y}`,
            kind: 'spike_trap',
            material: 'steel',
            x,
            y,
            armed: true,
            triggeredCount: 0,
          });
        }
      }
    }
  }

  if ((state.batteryCharge ?? 0) > 5) {
    availablePowerW += 120;
  }

  const solarFlare = state.weather?.type === 'solar_flare';
  const gridPowered = !solarFlare && availablePowerW > 0;
  return { defenseState, availablePowerW, gridPowered };
}

/**
 * Evaluates live colony bastion/turret/IED/cover readiness using `layeredDefense`.
 */
export function evaluateLiveColonyDefense(
  state: GameState,
  options?: { availablePowerW?: number; gridPowered?: boolean }
): LiveColonyDefenseReport {
  const synced = syncGridStructuresIntoLayeredDefense(state);
  const availablePowerW = options?.availablePowerW ?? synced.availablePowerW;
  const gridPowered = options?.gridPowered ?? synced.gridPowered;
  const colonistCount = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;

  const report = evaluateColonyDefenseArchitecture({
    defenseState: synced.defenseState,
    grid: asDefenseGrid(state),
    availablePowerW,
    gridPowered,
    colonistCount,
  });

  const activeTurretCount = synced.defenseState.turrets.filter(
    (t) => !t.destroyed && t.hp > 0
  ).length;
  const armedTrapCount = synced.defenseState.traps.filter((tr) => tr.armed).length;

  return {
    ...report,
    bastionReady: report.overallScore >= 60 && report.unsafeTurretPairs.length === 0,
    activeTurretCount,
    armedTrapCount,
  };
}

/**
 * Steps live layered defense traps, turrets, smoke/firefoam clouds, and colonist cover
 * during active raids — strictly honoring Suite 13 truce ceasefire (`isWithdrawingUnderTruce`).
 */
export function stepLiveRaidDefenses(
  state: GameState,
  dt: number
): StepLiveRaidDefensesResult {
  if (!state || state.gameOver || state.victory || !Number.isFinite(dt) || dt <= 0) {
    return {
      activeRaiders: 0,
      trapsTriggered: 0,
      turretShotsFired: 0,
      totalDefenseDamage: 0,
      raidersRouted: 0,
      protectedColonists: 0,
      maxColonistCoverPct: 0,
    };
  }

  const synced = syncGridStructuresIntoLayeredDefense(state);
  const { defenseState, gridPowered } = synced;
  stepLayeredDefenseEffects(defenseState, dt);

  const raiders = getActiveRaidAttackers(state);
  if (raiders.length === 0) {
    return {
      activeRaiders: 0,
      trapsTriggered: 0,
      turretShotsFired: 0,
      totalDefenseDamage: 0,
      raidersRouted: 0,
      protectedColonists: 0,
      maxColonistCoverPct: 0,
    };
  }

  const grid = asDefenseGrid(state);
  let trapsTriggered = 0;
  let turretShotsFired = 0;
  let totalDefenseDamage = 0;
  let raidersRouted = 0;

  // Build combatant adapters for active non-withdrawing raiders
  const combatantById = new Map<string, { pawn: Pawn; adapter: DefenseCombatantLike }>();
  const combatants: DefenseCombatantLike[] = [];
  for (const r of raiders) {
    const armorPct = computePawnCombatArmor(state, r).totalArmorPct;
    const adapter: DefenseCombatantLike = {
      id: r.id,
      name: r.name,
      x: r.x,
      y: r.y,
      hp: r.hp,
      maxHp: r.maxHp,
      armorRating: Math.min(0.95, Math.max(0, armorPct / 100)),
      isMechanoid: r.factionId === 'mechanoid_hive',
    };
    combatantById.set(r.id, { pawn: r, adapter });
    combatants.push(adapter);
  }

  const syncDamageAndMorale = (
    targetId: string,
    damageDealt: number,
    empStunSeconds: number,
    staggerSeconds: number,
    sourceLabel: string
  ): void => {
    const entry = combatantById.get(targetId);
    if (!entry) return;
    const { pawn, adapter } = entry;
    if (pawn.dead || pawn.downed || isWithdrawingUnderTruce(pawn)) return;

    if (damageDealt > 0) {
      applyDamageToPawn(state, pawn, damageDealt, false, sourceLabel);
      adapter.hp = pawn.hp;
      totalDefenseDamage += damageDealt;
    }
    if ((empStunSeconds > 0 || staggerSeconds > 0) && !pawn.dead) {
      pawn.attackCooldown = Math.max(
        pawn.attackCooldown,
        Math.max(empStunSeconds, staggerSeconds) * 0.5
      );
    }
    if (!pawn.dead && !pawn.downed && !pawn.fleeing) {
      const morale = evaluateLiveRaidMorale(state, pawn, { painDelta: damageDealt * 0.6 });
      if (morale.routed) {
        routRaiderOffMap(state, pawn, 'Defenses broke our line — retreat!');
        raidersRouted += 1;
      }
    }
  };

  // 1. Trigger armed Spike Traps & IED mines when active raiders step onto them
  for (const trap of defenseState.traps) {
    if (!trap.armed) continue;
    const stepper = raiders.find(
      (r) =>
        !r.dead &&
        !r.downed &&
        !r.fleeing &&
        !isWithdrawingUnderTruce(r) &&
        Math.hypot(r.x - (trap.x + 0.5), r.y - (trap.y + 0.5)) <= 1.25
    );
    if (!stepper) continue;
    const trig = triggerDefenseTrap(defenseState, trap.id, combatants);
    if (trig.ok) {
      trapsTriggered += 1;
      for (const hit of trig.hits) {
        syncDamageAndMorale(
          hit.targetId,
          hit.damageDealt,
          hit.empStunSeconds,
          hit.staggerSeconds,
          `Defense ${trap.kind.replace('_', ' ')}`
        );
      }
    }
  }

  // 2. Fire ready layered defense turrets at in-range active raiders
  const solarFlareActive = state.weather?.type === 'solar_flare';
  const hasOperator = state.pawns.some(
    (p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
  );
  for (const turret of defenseState.turrets) {
    if (turret.destroyed || turret.hp <= 0 || turret.cooldownRemaining > 0) continue;
    const fireSeed = hashDeterministic(
      `live_turret:${turret.id}:${state.day}:${Math.floor(state.gameTime * 10)}`
    );
    const res = fireDefenseTurret(defenseState, turret.id, {
      grid,
      targets: combatants.filter((c) => c.hp > 0),
      gridPowered,
      solarFlareActive,
      operatorAvailable: hasOperator,
      seed: fireSeed,
    });
    if (res.ok && res.shotsFired > 0) {
      turretShotsFired += res.shotsFired;
      for (const hit of res.hits) {
        syncDamageAndMorale(
          hit.targetId,
          hit.damageDealt,
          hit.empStunSeconds,
          hit.staggerSeconds,
          `${DEFENSE_TURRET_CATALOG[turret.kind].name} fire`
        );
      }
    }
  }

  // 3. Evaluate directional cover actively shielding defending colonists
  let protectedColonists = 0;
  let maxColonistCoverPct = 0;
  const defenders = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.downed && isAtCamp(p)
  );
  for (const col of defenders) {
    let nearest = raiders[0];
    let bestDist = Infinity;
    for (const r of raiders) {
      if (r.dead || r.downed) continue;
      const d = Math.hypot(r.x - col.x, r.y - col.y);
      if (d < bestDist) {
        bestDist = d;
        nearest = r;
      }
    }
    if (!nearest) continue;
    const cover = evaluateLiveDirectionalCover(state, col, nearest);
    if (cover.coverPct > 0) {
      protectedColonists += 1;
      if (cover.coverPct > maxColonistCoverPct) {
        maxColonistCoverPct = cover.coverPct;
      }
    }
  }

  return {
    activeRaiders: raiders.length,
    trapsTriggered,
    turretShotsFired,
    totalDefenseDamage,
    raidersRouted,
    protectedColonists,
    maxColonistCoverPct,
  };
}

