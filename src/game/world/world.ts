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
    const skillBonus =
      (ranger.skills.melee - 5) * 0.025 + attackerArmor.combatAccuracyBonus * 0.5;
    const hitChance = Math.min(
      0.95,
      Math.max(0.35, (w.accuracy + skillBonus) * impair.accuracyMult)
    );
    sound.play('hit');
    if (simulationRandom() <= hitChance) {
      applyDamageToPawn(
        state,
        target,
        w.damage,
        ranger.weapon === 'knife',
        ranger.weapon === 'knife' ? 'Blade laceration' : 'Blunt trauma',
        ranger.id
      );
    } else {
      addFloatingText(state, target.x, target.y - 0.4, 'Miss', '#94a3b8');
    }
    return true;
  }

  sound.play(ranger.weapon === 'charge_rifle' ? 'charge' : ranger.weapon === 'bow' ? 'bow' : 'shoot');
  const cover = computeCoverBonus(state, target, ranger.x, ranger.y);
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
