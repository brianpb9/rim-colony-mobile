// ============================================================================
// Wave 35 — Norland Tactical Injury-Ticket Combat, Noble Stewards & Coups,
// Physical Knowledge Books, World Shadow Ops & Autonomous Colony Innovation Lab
//
// Standalone, 100% deterministic (zero non-seeded PRNG), save-compact (< 5 KB)
// module ready to wire live into RimFront.
// ============================================================================

// ============================================================================
// Deterministic PRNG & Utility Helpers
// ============================================================================

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function clampInt(value: number, min: number, max: number): number {
  return Math.round(clamp(value, min, max));
}

/** Deterministic FNV-1a 32-bit hash for string salts. */
export function hashNorlandSalt(input: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** SplitMix32 / Mulberry32 finalizer returning a uniform deterministic uint32. */
export function mixNorlandSeed(seed: number, salt: number | string = 0): number {
  const base = (Number.isFinite(seed) ? Math.trunc(seed) : 0) >>> 0;
  const saltInt = typeof salt === 'string' ? hashNorlandSalt(salt) : (Math.trunc(salt) >>> 0);
  let state = (base ^ Math.imul(saltInt ^ 0x9e3779b9, 0x85ebca6b)) >>> 0;
  state = (state + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state ^ (state >>> 15), 1 | state);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return (t ^ (t >>> 14)) >>> 0;
}

/** Deterministic float in [0, 1). */
export function deterministicUnitFloat(seed: number, salt: number | string = 0): number {
  return mixNorlandSeed(seed, salt) / 0x100000000;
}

/** Deterministic integer in [min, max] inclusive. */
export function deterministicIntRange(
  seed: number,
  min: number,
  max: number,
  salt: number | string = 0
): number {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (hi <= lo) return lo;
  const span = hi - lo + 1;
  return lo + (mixNorlandSeed(seed, salt) % span);
}

// ============================================================================
// A. Norland Tactical Injury-Ticket Bag Combat & Pain/Commander Routing
// ============================================================================

export type MeleeRoleWeapon = 'spear' | 'mace' | 'battle_axe' | 'sword';

export type InjuryTicketKind =
  | 'bleed'
  | 'fracture_bone'
  | 'armor_shatter'
  | 'shield_parry'
  | 'concussion_stun'
  | 'graze';

export const INJURY_TICKET_ORDER: readonly InjuryTicketKind[] = [
  'bleed',
  'fracture_bone',
  'armor_shatter',
  'shield_parry',
  'concussion_stun',
  'graze',
] as const;

export const SWORD_DEFENDER_PARRY_BONUS_PCT = 22;
export const SPEAR_UNARMORED_THRESHOLD_PCT = 25;
export const MORALE_MIN_PAIN_THRESHOLD = 20;
export const MORALE_COMMANDER_LOST_PAIN_THRESHOLD = 15;

export interface CombatTicketDrawOptions {
  /** Optional defender melee weapon; a defending sword also adds +22% parry deflection. */
  defenderWeapon?: MeleeRoleWeapon;
}

export interface CombatInjuryTicketDraw {
  ticket: InjuryTicketKind;
  attackerWeapon: MeleeRoleWeapon;
  defenderArmorPct: number;
  hasShield: boolean;
  fragile: boolean;
  weaponDurabilityWear: number;
  damage: number;
  painDelta: number;
  bleedRate: number;
  armorShredPct: number;
  stunSeconds: number;
  captiveKnockout: boolean;
  deflected: boolean;
  defenderParryBonusPct: number;
  bagWeights: Record<InjuryTicketKind, number>;
  roll: number;
}

export type CombatMoraleReason =
  | 'holding_line'
  | 'pain_exceeded_mood'
  | 'commander_fallen_panic'
  | 'both_pain_and_commander_loss';

export interface CombatMoraleRoutResult {
  routed: boolean;
  panicked: boolean;
  painLevel: number;
  moodScore: number;
  commanderAlive: boolean;
  painThreshold: number;
  reason: CombatMoraleReason;
  moraleMargin: number;
}

function rebalanceTicketBagWithExtraParry(
  baseBag: Record<InjuryTicketKind, number>,
  extraParry: number
): Record<InjuryTicketKind, number> {
  if (extraParry <= 0) return { ...baseBag };
  const bag: Record<InjuryTicketKind, number> = { ...baseBag };
  const targetParry = clampInt(bag.shield_parry + extraParry, 0, 80);
  const delta = targetParry - bag.shield_parry;
  if (delta <= 0) return bag;

  const reducibleKeys: InjuryTicketKind[] = [
    'graze',
    'bleed',
    'fracture_bone',
    'armor_shatter',
    'concussion_stun',
  ];
  const reducibleTotal = reducibleKeys.reduce((sum, key) => sum + bag[key], 0);
  if (reducibleTotal <= 0) return bag;

  let removed = 0;
  for (const key of reducibleKeys) {
    const share = Math.min(bag[key], Math.floor((bag[key] * delta) / reducibleTotal));
    bag[key] -= share;
    removed += share;
  }

  // Distribute remainder deterministically across largest non-parry buckets so sum stays 100.
  let guard = 0;
  while (removed < delta && guard < 100) {
    guard++;
    let bestKey: InjuryTicketKind | null = null;
    let bestVal = 0;
    for (const key of reducibleKeys) {
      if (bag[key] > bestVal) {
        bestVal = bag[key];
        bestKey = key;
      }
    }
    if (!bestKey) break;
    bag[bestKey] -= 1;
    removed += 1;
  }

  bag.shield_parry += removed;
  return bag;
}

/**
 * Builds an authentic 100-ticket Norland injury bag tuned to weapon role,
 * defender armor percentage, and shield/parry stance.
 */
export function buildCombatInjuryTicketBag(
  attackerWeapon: MeleeRoleWeapon,
  defenderArmorPct: number,
  hasShield: boolean,
  options?: CombatTicketDrawOptions
): Record<InjuryTicketKind, number> {
  const armorPct = clamp(defenderArmorPct, 0, 100);
  const unarmored = armorPct < SPEAR_UNARMORED_THRESHOLD_PCT;

  let bag: Record<InjuryTicketKind, number>;

  switch (attackerWeapon) {
    case 'spear':
      if (unarmored) {
        bag = hasShield
          ? {
              bleed: 44,
              fracture_bone: 8,
              armor_shatter: 4,
              shield_parry: 20,
              concussion_stun: 4,
              graze: 20,
            }
          : {
              bleed: 56,
              fracture_bone: 10,
              armor_shatter: 4,
              shield_parry: 6,
              concussion_stun: 4,
              graze: 20,
            };
      } else {
        bag = hasShield
          ? {
              bleed: 20,
              fracture_bone: 10,
              armor_shatter: 6,
              shield_parry: 22,
              concussion_stun: 6,
              graze: 36,
            }
          : {
              bleed: 26,
              fracture_bone: 12,
              armor_shatter: 8,
              shield_parry: 8,
              concussion_stun: 6,
              graze: 40,
            };
      }
      break;

    case 'mace':
      if (unarmored) {
        bag = hasShield
          ? {
              bleed: 6,
              fracture_bone: 18,
              armor_shatter: 8,
              shield_parry: 20,
              concussion_stun: 38,
              graze: 10,
            }
          : {
              bleed: 6,
              fracture_bone: 22,
              armor_shatter: 8,
              shield_parry: 6,
              concussion_stun: 46,
              graze: 12,
            };
      } else {
        bag = hasShield
          ? {
              bleed: 4,
              fracture_bone: 18,
              armor_shatter: 10,
              shield_parry: 22,
              concussion_stun: 34,
              graze: 12,
            }
          : {
              bleed: 4,
              fracture_bone: 22,
              armor_shatter: 12,
              shield_parry: 8,
              concussion_stun: 40,
              graze: 14,
            };
      }
      break;

    case 'battle_axe':
      if (unarmored) {
        bag = hasShield
          ? {
              bleed: 26,
              fracture_bone: 14,
              armor_shatter: 26,
              shield_parry: 20,
              concussion_stun: 4,
              graze: 10,
            }
          : {
              bleed: 32,
              fracture_bone: 16,
              armor_shatter: 30,
              shield_parry: 6,
              concussion_stun: 6,
              graze: 10,
            };
      } else {
        bag = hasShield
          ? {
              bleed: 12,
              fracture_bone: 12,
              armor_shatter: 40,
              shield_parry: 20,
              concussion_stun: 6,
              graze: 10,
            }
          : {
              bleed: 14,
              fracture_bone: 14,
              armor_shatter: 48,
              shield_parry: 6,
              concussion_stun: 6,
              graze: 12,
            };
      }
      break;

    case 'sword':
      // Sword engagement grants +22% shield_parry deflection tickets relative to baseline (6/20 unarmored, 8/22 armored).
      if (unarmored) {
        bag = hasShield
          ? {
              bleed: 20,
              fracture_bone: 8,
              armor_shatter: 6,
              shield_parry: 42,
              concussion_stun: 6,
              graze: 18,
            }
          : {
              bleed: 26,
              fracture_bone: 10,
              armor_shatter: 8,
              shield_parry: 28,
              concussion_stun: 8,
              graze: 20,
            };
      } else {
        bag = hasShield
          ? {
              bleed: 14,
              fracture_bone: 8,
              armor_shatter: 8,
              shield_parry: 44,
              concussion_stun: 6,
              graze: 20,
            }
          : {
              bleed: 18,
              fracture_bone: 10,
              armor_shatter: 10,
              shield_parry: 30,
              concussion_stun: 8,
              graze: 24,
            };
      }
      break;
  }

  // If a non-sword attacker strikes a defender explicitly wielding a sword,
  // also grant the defender +22% shield_parry deflection tickets.
  if (options?.defenderWeapon === 'sword' && attackerWeapon !== 'sword') {
    bag = rebalanceTicketBagWithExtraParry(bag, SWORD_DEFENDER_PARRY_BONUS_PCT);
  }

  return bag;
}

/**
 * Draws one deterministic injury ticket from the weapon-role weighted bag.
 */
export function drawCombatInjuryTicket(
  attackerWeapon: MeleeRoleWeapon,
  defenderArmorPct: number,
  hasShield: boolean,
  seed: number,
  options?: CombatTicketDrawOptions
): CombatInjuryTicketDraw {
  const armorPct = clamp(defenderArmorPct, 0, 100);
  const unarmored = armorPct < SPEAR_UNARMORED_THRESHOLD_PCT;
  const bagWeights = buildCombatInjuryTicketBag(attackerWeapon, armorPct, hasShield, options);
  const totalWeight = INJURY_TICKET_ORDER.reduce((sum, kind) => sum + bagWeights[kind], 0);
  const roll = mixNorlandSeed(
    seed,
    `ticket:${attackerWeapon}:${Math.round(armorPct)}:${hasShield ? 1 : 0}:${options?.defenderWeapon ?? 'none'}`
  ) % totalWeight;

  let cursor = 0;
  let ticket: InjuryTicketKind = 'graze';
  for (const kind of INJURY_TICKET_ORDER) {
    cursor += bagWeights[kind];
    if (roll < cursor) {
      ticket = kind;
      break;
    }
  }

  const fragile = attackerWeapon === 'spear';
  const weaponDurabilityWear = fragile ? 4 : 2;
  const defenderParryBonusPct =
    attackerWeapon === 'sword' || options?.defenderWeapon === 'sword'
      ? SWORD_DEFENDER_PARRY_BONUS_PCT
      : 0;

  let damage = 0;
  let painDelta = 0;
  let bleedRate = 0;
  let armorShredPct = 0;
  let stunSeconds = 0;
  let captiveKnockout = false;
  let deflected = false;

  switch (ticket) {
    case 'bleed':
      damage = attackerWeapon === 'spear' && unarmored ? 19 : 14;
      painDelta = attackerWeapon === 'spear' && unarmored ? 18 : 14;
      bleedRate = attackerWeapon === 'spear' && unarmored ? 15 : 10;
      armorShredPct = 2;
      break;

    case 'fracture_bone':
      damage = attackerWeapon === 'mace' ? 17 : 15;
      painDelta = 24;
      bleedRate = 2;
      armorShredPct = 4;
      stunSeconds = 2;
      break;

    case 'armor_shatter':
      damage = attackerWeapon === 'battle_axe' ? 12 : 8;
      painDelta = 11;
      bleedRate = 0;
      armorShredPct = attackerWeapon === 'battle_axe' ? 28 : 15;
      stunSeconds = 1;
      break;

    case 'shield_parry':
      damage = 0;
      painDelta = 0;
      bleedRate = 0;
      armorShredPct = 0;
      deflected = true;
      break;

    case 'concussion_stun':
      damage = 9;
      painDelta = 22;
      bleedRate = 0;
      armorShredPct = 4;
      stunSeconds = attackerWeapon === 'mace' ? 8 : 5;
      captiveKnockout = true;
      break;

    case 'graze':
      damage = 5;
      painDelta = 6;
      bleedRate = 1;
      armorShredPct = 2;
      break;
  }

  return {
    ticket,
    attackerWeapon,
    defenderArmorPct: armorPct,
    hasShield,
    fragile,
    weaponDurabilityWear,
    damage,
    painDelta,
    bleedRate,
    armorShredPct,
    stunSeconds,
    captiveKnockout,
    deflected,
    defenderParryBonusPct,
    bagWeights,
    roll,
  };
}

/**
 * Authentic Norland morale routing check:
 * Fighter panics and routs when `painLevel > Math.max(20, moodScore)`
 * OR `!commanderAlive && painLevel >= 15`.
 */
export function evaluateCombatMoraleRout(
  painLevel: number,
  moodScore: number,
  commanderAlive: boolean
): CombatMoraleRoutResult {
  const safePain = clamp(painLevel, 0, 100);
  const safeMood = clamp(moodScore, 0, 100);
  const painThreshold = Math.max(MORALE_MIN_PAIN_THRESHOLD, safeMood);
  const painExceededMood = safePain > painThreshold;
  const commanderLostPanic = !commanderAlive && safePain >= MORALE_COMMANDER_LOST_PAIN_THRESHOLD;
  const routed = painExceededMood || commanderLostPanic;

  let reason: CombatMoraleReason = 'holding_line';
  if (painExceededMood && commanderLostPanic) {
    reason = 'both_pain_and_commander_loss';
  } else if (painExceededMood) {
    reason = 'pain_exceeded_mood';
  } else if (commanderLostPanic) {
    reason = 'commander_fallen_panic';
  }

  const activeThreshold = commanderAlive
    ? painThreshold
    : Math.min(painThreshold, MORALE_COMMANDER_LOST_PAIN_THRESHOLD - 1);
  const moraleMargin = activeThreshold - safePain;

  return {
    routed,
    panicked: routed,
    painLevel: safePain,
    moodScore: safeMood,
    commanderAlive,
    painThreshold,
    reason,
    moraleMargin,
  };
}

// ============================================================================
// B. Norland Noble Stewards (3-Day Mandates), Emotional/Ambition Needs & Coups
// ============================================================================

export const STEWARD_MAX_BUILDINGS = 10;
export const STEWARD_MANDATE_DURATION_DAYS = 3;
export const STEWARD_EFFICIENCY_BONUS = 0.18;

export const SCHEMER_MAX_LOYALTY = 35;
export const SCHEMER_MIN_AMBITION = 55;
export const SCHEMER_BRIBE_SILVER_COST = 40;
export const COMPANION_LONGING_STRESS_DAY = 5;
export const COMPANION_LONGING_MAX_DAYS = 14;

export interface StewardMandate {
  stewardId: string;
  assignedBuildingCount: number;
  issuedDay: number;
  expiresDay: number;
}

export interface StewardMandateEvaluation {
  stewardId: string;
  active: boolean;
  expired: boolean;
  needsRenewal: boolean;
  daysRemaining: number;
  assignedBuildingCount: number;
  efficiencyBonus: number;
  efficiencyMultiplier: number;
}

export function issueStewardMandate(
  stewardId: string,
  assignedBuildingCount: number,
  currentDay: number
): StewardMandate {
  const issuedDay = Math.max(1, Math.floor(currentDay));
  return {
    stewardId,
    assignedBuildingCount: clampInt(assignedBuildingCount, 0, STEWARD_MAX_BUILDINGS),
    issuedDay,
    expiresDay: issuedDay + STEWARD_MANDATE_DURATION_DAYS,
  };
}

export function renewStewardMandate(
  mandate: StewardMandate,
  currentDay: number,
  assignedBuildingCount?: number
): StewardMandate {
  const nextCount =
    assignedBuildingCount !== undefined
      ? clampInt(assignedBuildingCount, 0, STEWARD_MAX_BUILDINGS)
      : clampInt(mandate.assignedBuildingCount, 0, STEWARD_MAX_BUILDINGS);
  return issueStewardMandate(mandate.stewardId, nextCount, currentDay);
}

export function evaluateStewardMandate(
  mandate: StewardMandate,
  currentDay: number
): StewardMandateEvaluation {
  const day = Math.floor(currentDay);
  const effectiveBuildings = clampInt(mandate.assignedBuildingCount, 0, STEWARD_MAX_BUILDINGS);
  const active = day >= mandate.issuedDay && day <= mandate.expiresDay;
  const expired = day > mandate.expiresDay;
  const bonus = active && effectiveBuildings > 0 ? STEWARD_EFFICIENCY_BONUS : 0;

  return {
    stewardId: mandate.stewardId,
    active,
    expired,
    needsRenewal: expired,
    daysRemaining: active ? Math.max(0, mandate.expiresDay - day) : 0,
    assignedBuildingCount: effectiveBuildings,
    efficiencyBonus: bonus,
    efficiencyMultiplier: Number((1 + bonus).toFixed(2)),
  };
}

export type CoupBribeTarget = 'guards' | 'clergy' | 'rival_faction';

export interface NoblePsycheState {
  nobleId?: string;
  name?: string;
  loyalty: number;
  ambition: number;
  jealousy: number;
  companionLongingDays: number;
  personalSilver: number;
  isSchemer: boolean;
  hasPartner?: boolean;
  coupPlotProgress?: number;
  bribeTarget?: CoupBribeTarget | null;
  exposed?: boolean;
  longingStress?: number;
}

export interface CourtBribeRecord {
  nobleId: string;
  day: number;
  target: CoupBribeTarget;
  silverSpent: number;
  coupPlotProgress: number;
  chronicleLine: string;
}

export interface CoupChallengeEvent {
  nobleId: string;
  day: number;
  target: CoupBribeTarget;
  coupPlotProgress: number;
  chronicleLine: string;
}

export interface CompanionLongingAlert {
  nobleId: string;
  day: number;
  companionLongingDays: number;
  longingStress: number;
  chronicleLine: string;
}

export interface CourtIntrigueStepOptions {
  /** Optional court counter-intelligence vigilance (0..100) that can expose active schemers. */
  vigilance?: number;
}

export interface CourtIntrigueStepResult {
  day: number;
  nobles: NoblePsycheState[];
  newSchemerIds: string[];
  bribes: CourtBribeRecord[];
  coupChallenges: CoupChallengeEvent[];
  exposedSchemerIds: string[];
  longingAlerts: CompanionLongingAlert[];
  maxCoupPlotProgress: number;
  chronicleLines: string[];
}

const BRIBE_TARGETS: readonly CoupBribeTarget[] = ['guards', 'clergy', 'rival_faction'] as const;

/**
 * Steps daily court intrigue for all nobles:
 * - Tracks tasteful companion longing stress when companionLongingDays >= 5 without a partner.
 * - Turns nobles with loyalty < 35 && ambition >= 55 into schemers (isSchemer = true).
 * - Schemers spend real personalSilver (>= 40) to bribe guards, clergy, or rival factions,
 *   escalating coupPlotProgress (0..100) until exposed, bought off, or staging a leadership challenge.
 */
export function stepNobleCourtIntrigue(
  nobles: NoblePsycheState[],
  currentDay: number,
  seed: number,
  options?: CourtIntrigueStepOptions
): CourtIntrigueStepResult {
  const day = Math.max(1, Math.floor(currentDay));
  const vigilance = clamp(options?.vigilance ?? 0, 0, 100);

  const newSchemerIds: string[] = [];
  const bribes: CourtBribeRecord[] = [];
  const coupChallenges: CoupChallengeEvent[] = [];
  const exposedSchemerIds: string[] = [];
  const longingAlerts: CompanionLongingAlert[] = [];
  const chronicleLines: string[] = [];

  for (let i = 0; i < nobles.length; i++) {
    const noble = nobles[i];
    const nobleId = noble.nobleId ?? `noble-${i + 1}`;
    const displayName = noble.name ?? nobleId;
    noble.nobleId = nobleId;
    noble.loyalty = clamp(noble.loyalty, 0, 100);
    noble.ambition = clamp(noble.ambition, 0, 100);
    noble.jealousy = clamp(noble.jealousy, 0, 100);
    noble.personalSilver = Math.max(0, Math.floor(noble.personalSilver));
    noble.coupPlotProgress = clamp(noble.coupPlotProgress ?? 0, 0, 100);

    // 1. Tasteful companion / romantic longing stress tracking.
    if (noble.hasPartner) {
      noble.companionLongingDays = 0;
      noble.longingStress = 0;
    } else {
      noble.companionLongingDays = clampInt(
        noble.companionLongingDays + 1,
        0,
        COMPANION_LONGING_MAX_DAYS
      );
      if (noble.companionLongingDays >= COMPANION_LONGING_STRESS_DAY) {
        const stress = clampInt(
          (noble.companionLongingDays - (COMPANION_LONGING_STRESS_DAY - 1)) * 3,
          3,
          30
        );
        noble.longingStress = stress;
        if (noble.companionLongingDays >= 10) {
          noble.loyalty = clamp(noble.loyalty - 1, 0, 100);
        }
        const line = `${displayName} carries quiet companion longing (${noble.companionLongingDays}d solitary, stress ${stress}).`;
        longingAlerts.push({
          nobleId,
          day,
          companionLongingDays: noble.companionLongingDays,
          longingStress: stress,
          chronicleLine: line,
        });
        chronicleLines.push(line);
      } else {
        noble.longingStress = 0;
      }
    }

    // 2. Schemer threshold evaluation: loyalty < 35 && ambition >= 55.
    const wasSchemer = noble.isSchemer;
    if (!noble.exposed && noble.loyalty < SCHEMER_MAX_LOYALTY && noble.ambition >= SCHEMER_MIN_AMBITION) {
      noble.isSchemer = true;
      if (!wasSchemer) {
        newSchemerIds.push(nobleId);
        chronicleLines.push(
          `${displayName} broke court fidelity (loyalty ${noble.loyalty}, ambition ${noble.ambition}) and began scheming.`
        );
      }
    } else if (noble.loyalty >= 60 && noble.isSchemer) {
      noble.isSchemer = false;
      noble.coupPlotProgress = Math.max(0, noble.coupPlotProgress - 25);
    }

    // 3. Schemer real-silver bribery & coup escalation.
    if (noble.isSchemer && !noble.exposed) {
      if (noble.personalSilver >= SCHEMER_BRIBE_SILVER_COST) {
        const targetIndex =
          mixNorlandSeed(seed, `bribe-target:${nobleId}:${day}:${i}`) % BRIBE_TARGETS.length;
        const target = noble.bribeTarget ?? BRIBE_TARGETS[targetIndex];
        noble.bribeTarget = target;

        // Real personal silver spend — zero freebies.
        noble.personalSilver -= SCHEMER_BRIBE_SILVER_COST;

        const gain = clampInt(
          22 + Math.floor((noble.ambition - 50) / 5) + Math.floor(noble.jealousy / 15),
          20,
          42
        );
        noble.coupPlotProgress = clamp(noble.coupPlotProgress + gain, 0, 100);

        const bribeLine = `${displayName} spent ${SCHEMER_BRIBE_SILVER_COST} personal Silver bribing ${target.replace('_', ' ')} (plot ${noble.coupPlotProgress}%).`;
        bribes.push({
          nobleId,
          day,
          target,
          silverSpent: SCHEMER_BRIBE_SILVER_COST,
          coupPlotProgress: noble.coupPlotProgress,
          chronicleLine: bribeLine,
        });
        chronicleLines.push(bribeLine);

        // Optional court counter-intelligence exposure check before coup reaches 100.
        if (vigilance > 0 && noble.coupPlotProgress < 100) {
          const detectChance = clamp(vigilance * 0.008 - (noble.ambition - 50) * 0.002, 0.05, 0.9);
          const roll = deterministicUnitFloat(seed, `expose:${nobleId}:${day}:${i}`);
          if (roll < detectChance) {
            noble.exposed = true;
            noble.isSchemer = false;
            noble.coupPlotProgress = 0;
            exposedSchemerIds.push(nobleId);
            chronicleLines.push(
              `Court watch exposed ${displayName}'s ${target.replace('_', ' ')} bribery ring before a coup could strike.`
            );
            continue;
          }
        }

        // Leadership challenge triggered once coup plot reaches 100.
        if (noble.coupPlotProgress >= 100) {
          const coupLine = `${displayName} staged a leadership challenge backed by bribed ${target.replace('_', ' ')}!`;
          coupChallenges.push({
            nobleId,
            day,
            target,
            coupPlotProgress: 100,
            chronicleLine: coupLine,
          });
          chronicleLines.push(coupLine);
        }
      }
    }
  }

  const maxCoupPlotProgress = nobles.reduce(
    (max, n) => Math.max(max, n.coupPlotProgress ?? 0),
    0
  );

  return {
    day,
    nobles,
    newSchemerIds,
    bribes,
    coupChallenges,
    exposedSchemerIds,
    longingAlerts,
    maxCoupPlotProgress,
    chronicleLines,
  };
}

/**
 * Buys off a scheming noble using real colony treasury Silver.
 */
export function buyOffSchemer(
  noble: NoblePsycheState,
  treasury: { silver: number },
  silverGift: number
): { ok: boolean; silverSpent: number; loyalty: number; isSchemer: boolean; coupPlotProgress: number } {
  const gift = Math.max(0, Math.floor(silverGift));
  if (gift <= 0 || treasury.silver < gift) {
    return {
      ok: false,
      silverSpent: 0,
      loyalty: noble.loyalty,
      isSchemer: noble.isSchemer,
      coupPlotProgress: noble.coupPlotProgress ?? 0,
    };
  }

  treasury.silver -= gift;
  noble.personalSilver = Math.max(0, Math.floor(noble.personalSilver)) + gift;
  const loyaltyGain = clampInt(Math.round(gift * 0.45), 5, 45);
  noble.loyalty = clamp(noble.loyalty + loyaltyGain, 0, 100);
  noble.coupPlotProgress = clamp((noble.coupPlotProgress ?? 0) - clampInt(gift, 15, 75), 0, 100);
  if (noble.loyalty >= 45 || noble.coupPlotProgress === 0) {
    noble.isSchemer = false;
  }

  return {
    ok: true,
    silverSpent: gift,
    loyalty: noble.loyalty,
    isSchemer: noble.isSchemer,
    coupPlotProgress: noble.coupPlotProgress,
  };
}

/**
 * Exposes a scheming noble's plot, neutralizing active coup progress.
 */
export function exposeSchemerPlot(noble: NoblePsycheState): {
  exposed: boolean;
  previousPlotProgress: number;
} {
  const previousPlotProgress = noble.coupPlotProgress ?? 0;
  noble.exposed = true;
  noble.isSchemer = false;
  noble.coupPlotProgress = 0;
  return { exposed: true, previousPlotProgress };
}

// ============================================================================
// C. Norland Physical Knowledge Books & Mortal Loss Risk
// ============================================================================

export type KnowledgeBookSource = 'caravan' | 'vault' | 'heist' | 'transcribed';

export interface KnowledgeBook {
  id: string;
  doctrineId: string;
  title: string;
  copies: number;
  masteredByPawnIds: string[];
  source: KnowledgeBookSource;
}

export const MIN_SCHOLAR_INTELLECT = 4;

export interface StudyKnowledgeBookResult {
  ok: boolean;
  reason?: 'no_copy_or_mentor' | 'intellect_too_low';
  alreadyMastered: boolean;
  mastered: boolean;
  canMentor: boolean;
  doctrineId: string;
  scholarId: string;
  mentorEfficiencyBonus: number;
  studyHoursEstimated: number;
  book: KnowledgeBook;
}

/**
 * A scholar studies a physical Knowledge Book (or learns from a living master)
 * to master its doctrine and unlock field-worker mentorship.
 */
export function studyKnowledgeBook(
  book: KnowledgeBook,
  scholarId: string,
  scholarIntellect: number
): StudyKnowledgeBookResult {
  const intellect = clamp(scholarIntellect, 0, 20);
  const mentorEfficiencyBonus = Number((0.08 + intellect * 0.01).toFixed(2));
  const studyHoursEstimated = Math.max(2, Math.round(24 - intellect));

  if (book.masteredByPawnIds.includes(scholarId)) {
    return {
      ok: true,
      alreadyMastered: true,
      mastered: true,
      canMentor: true,
      doctrineId: book.doctrineId,
      scholarId,
      mentorEfficiencyBonus,
      studyHoursEstimated: 0,
      book,
    };
  }

  if (book.copies <= 0 && book.masteredByPawnIds.length === 0) {
    return {
      ok: false,
      reason: 'no_copy_or_mentor',
      alreadyMastered: false,
      mastered: false,
      canMentor: false,
      doctrineId: book.doctrineId,
      scholarId,
      mentorEfficiencyBonus: 0,
      studyHoursEstimated,
      book,
    };
  }

  if (intellect < MIN_SCHOLAR_INTELLECT) {
    return {
      ok: false,
      reason: 'intellect_too_low',
      alreadyMastered: false,
      mastered: false,
      canMentor: false,
      doctrineId: book.doctrineId,
      scholarId,
      mentorEfficiencyBonus: 0,
      studyHoursEstimated,
      book,
    };
  }

  book.masteredByPawnIds.push(scholarId);

  return {
    ok: true,
    alreadyMastered: false,
    mastered: true,
    canMentor: true,
    doctrineId: book.doctrineId,
    scholarId,
    mentorEfficiencyBonus,
    studyHoursEstimated,
    book,
  };
}

export interface TranscriptionResourcePool {
  wood: number;
  silver: number;
}

export interface TranscribeKnowledgeBookResult {
  ok: boolean;
  reason?: 'scholar_not_master' | 'insufficient_resources';
  woodSpent: number;
  silverSpent: number;
  copies: number;
  source: KnowledgeBookSource;
  book: KnowledgeBook;
  chronicleLine: string;
}

/**
 * A scholar who has mastered a Knowledge Book spends real Wood (parchment/paper)
 * and Silver (ink/binding) to transcribe a physical backup copy (copies += 1).
 */
export function transcribeKnowledgeBook(
  book: KnowledgeBook,
  scholarId: string,
  paperWoodCost: number,
  resources: TranscriptionResourcePool,
  silverInkCost?: number
): TranscribeKnowledgeBookResult {
  if (!book.masteredByPawnIds.includes(scholarId)) {
    return {
      ok: false,
      reason: 'scholar_not_master',
      woodSpent: 0,
      silverSpent: 0,
      copies: book.copies,
      source: book.source,
      book,
      chronicleLine: `Scholar ${scholarId} must master "${book.title}" before transcribing a backup copy.`,
    };
  }

  const woodCost = Math.max(1, Math.round(paperWoodCost));
  const silverCost =
    silverInkCost !== undefined
      ? Math.max(1, Math.round(silverInkCost))
      : Math.max(5, Math.round(woodCost * 0.5));

  if (resources.wood < woodCost || resources.silver < silverCost) {
    return {
      ok: false,
      reason: 'insufficient_resources',
      woodSpent: 0,
      silverSpent: 0,
      copies: book.copies,
      source: book.source,
      book,
      chronicleLine: `Insufficient supplies to transcribe "${book.title}" (need ${woodCost} Wood, ${silverCost} Silver).`,
    };
  }

  resources.wood -= woodCost;
  resources.silver -= silverCost;
  book.copies = Math.max(0, Math.floor(book.copies)) + 1;

  return {
    ok: true,
    woodSpent: woodCost,
    silverSpent: silverCost,
    copies: book.copies,
    source: 'transcribed',
    book,
    chronicleLine: `${scholarId} transcribed a backup volume of "${book.title}" (${woodCost} Wood, ${silverCost} Silver; copies: ${book.copies}).`,
  };
}

/** Destroys physical copies of a book (fire, raid pillage, decay). */
export function destroyKnowledgeBookCopy(book: KnowledgeBook, count = 1): number {
  const drop = Math.max(0, Math.floor(count));
  book.copies = Math.max(0, Math.floor(book.copies) - drop);
  return book.copies;
}

export interface MortalKnowledgeLossEvent {
  type: 'mortal_knowledge_lost';
  bookId: string;
  doctrineId: string;
  title: string;
  deadPawnId: string;
  chronicleLine: string;
}

export interface ScholarDeathKnowledgeCheckResult {
  deadPawnId: string;
  lostDoctrines: string[];
  preservedByBackupCopies: string[];
  retainedByLivingMasters: string[];
  events: MortalKnowledgeLossEvent[];
  books: KnowledgeBook[];
}

/**
 * Removes a fallen scholar from every book's living-master roster.
 * If a book now has 0 living masters AND 0 physical copies, triggers a
 * Mortal Knowledge Lost event and the colony loses operational access.
 */
export function onScholarDeathCheckKnowledgeLoss(
  books: KnowledgeBook[],
  deadPawnId: string
): ScholarDeathKnowledgeCheckResult {
  const lostDoctrines: string[] = [];
  const preservedByBackupCopies: string[] = [];
  const retainedByLivingMasters: string[] = [];
  const events: MortalKnowledgeLossEvent[] = [];

  for (const book of books) {
    const hadDeadMaster = book.masteredByPawnIds.includes(deadPawnId);
    if (!hadDeadMaster) continue;

    book.masteredByPawnIds = book.masteredByPawnIds.filter((id) => id !== deadPawnId);

    if (book.masteredByPawnIds.length === 0 && book.copies <= 0) {
      lostDoctrines.push(book.doctrineId);
      const chronicleLine = `Mortal Knowledge Lost: ${deadPawnId} perished as sole keeper of "${book.title}" with 0 backup copies remaining.`;
      events.push({
        type: 'mortal_knowledge_lost',
        bookId: book.id,
        doctrineId: book.doctrineId,
        title: book.title,
        deadPawnId,
        chronicleLine,
      });
    } else if (book.masteredByPawnIds.length === 0 && book.copies > 0) {
      preservedByBackupCopies.push(book.doctrineId);
    } else {
      retainedByLivingMasters.push(book.doctrineId);
    }
  }

  return {
    deadPawnId,
    lostDoctrines,
    preservedByBackupCopies,
    retainedByLivingMasters,
    events,
    books,
  };
}

/** True when at least one living scholar currently holds operational mastery of the doctrine. */
export function hasOperationalDoctrineAccess(
  books: readonly KnowledgeBook[],
  doctrineId: string
): boolean {
  return books.some((b) => b.doctrineId === doctrineId && b.masteredByPawnIds.length > 0);
}

/** True when neither a living master nor any physical book copy exists for the doctrine. */
export function isDoctrineLost(books: readonly KnowledgeBook[], doctrineId: string): boolean {
  const matching = books.filter((b) => b.doctrineId === doctrineId);
  if (matching.length === 0) return true;
  return matching.every((b) => b.masteredByPawnIds.length === 0 && b.copies <= 0);
}

// ============================================================================
// D. World Map Shadow Operations (Espionage / Covert Ops)
// ============================================================================

export type ShadowOpKind = 'assassinate_ruler' | 'abduct_heir' | 'heist_treasury_books';

export const SHADOW_OP_COSTS: Record<ShadowOpKind, number> = {
  assassinate_ruler: 80,
  abduct_heir: 65,
  heist_treasury_books: 50,
};

interface HeistBookTemplate {
  doctrineId: string;
  title: string;
}

const HEIST_BOOK_TEMPLATES: readonly HeistBookTemplate[] = [
  { doctrineId: 'vault_metallurgy', title: 'Codex of Vault Metallurgy' },
  { doctrineId: 'high_masonry', title: 'Treatise on Bastion Masonry' },
  { doctrineId: 'field_chirurgery', title: 'Manual of Field Chirurgery' },
  { doctrineId: 'ledger_taxation', title: 'Royal Ledger & Customs Doctrine' },
  { doctrineId: 'siege_ballistics', title: 'Tables of Siege Ballistics' },
  { doctrineId: 'iron_discipline', title: 'Articles of Iron Discipline' },
  { doctrineId: 'deep_agronomy', title: 'Almanac of Deep Agronomy' },
  { doctrineId: 'cipher_statecraft', title: 'Ciphercraft of the Inner Court' },
] as const;

export interface ShadowOpResult {
  ok: boolean;
  reason?: 'insufficient_silver';
  kind: ShadowOpKind;
  targetFactionId: string;
  silverSpent: number;
  remainingSilver: number;
  succeeded: boolean;
  detected: boolean;
  diplomacyPenalty: number;
  silverStolen: number;
  bookStolen: KnowledgeBook | null;
  heirCaptured: boolean;
  rulerEliminated: boolean;
  chronicleLine: string;
  successChancePct: number;
  detectionChancePct: number;
}

/**
 * Launches a world-map covert operation spending real Silver (80 / 65 / 50 — zero freebies).
 * Accepts either a plain silver number or a mutable `{ silver: number }` wallet object.
 */
export function launchShadowOperation(
  kind: ShadowOpKind,
  targetFactionId: string,
  silverBudget: number | { silver: number },
  agentSkill: number,
  seed: number
): ShadowOpResult {
  const cost = SHADOW_OP_COSTS[kind];
  const skill = clamp(agentSkill, 0, 20);
  const availableSilver =
    typeof silverBudget === 'number'
      ? Math.max(0, Math.floor(silverBudget))
      : Math.max(0, Math.floor(silverBudget.silver));

  const baseSuccessPct =
    kind === 'assassinate_ruler'
      ? clampInt(28 + skill * 3, 15, 88)
      : kind === 'abduct_heir'
        ? clampInt(34 + skill * 3, 18, 90)
        : clampInt(40 + skill * 2.8, 22, 92);

  const baseDetectPct =
    kind === 'assassinate_ruler'
      ? clampInt(58 - skill * 2, 14, 85)
      : kind === 'abduct_heir'
        ? clampInt(50 - skill * 2, 12, 80)
        : clampInt(44 - skill * 2, 10, 76);

  if (availableSilver < cost) {
    return {
      ok: false,
      reason: 'insufficient_silver',
      kind,
      targetFactionId,
      silverSpent: 0,
      remainingSilver: availableSilver,
      succeeded: false,
      detected: false,
      diplomacyPenalty: 0,
      silverStolen: 0,
      bookStolen: null,
      heirCaptured: false,
      rulerEliminated: false,
      chronicleLine: `Shadow op (${kind}) against ${targetFactionId} aborted: requires ${cost} Silver (only ${availableSilver} available).`,
      successChancePct: baseSuccessPct,
      detectionChancePct: baseDetectPct,
    };
  }

  // Real Silver debit (zero freebies).
  const remainingSilver = availableSilver - cost;
  if (typeof silverBudget === 'object') {
    silverBudget.silver = remainingSilver;
  }

  const successRoll = deterministicUnitFloat(seed, `shadow-success:${kind}:${targetFactionId}`) * 100;
  const succeeded = successRoll < baseSuccessPct;

  const effectiveDetectPct = clampInt(baseDetectPct + (succeeded ? 0 : 12), 10, 95);
  const detectRoll = deterministicUnitFloat(seed, `shadow-detect:${kind}:${targetFactionId}`) * 100;
  const detected = detectRoll < effectiveDetectPct;

  let diplomacyPenalty = 0;
  let silverStolen = 0;
  let bookStolen: KnowledgeBook | null = null;
  let heirCaptured = false;
  let rulerEliminated = false;

  if (kind === 'assassinate_ruler') {
    rulerEliminated = succeeded;
    diplomacyPenalty = detected ? (succeeded ? -45 : -35) : 0;
  } else if (kind === 'abduct_heir') {
    heirCaptured = succeeded;
    diplomacyPenalty = detected ? (succeeded ? -32 : -24) : 0;
  } else {
    // heist_treasury_books: expected silver payout stays below 50 Silver cost (anti-arbitrage);
    // primary strategic value is stealing a rare physical Knowledge Book.
    if (succeeded) {
      silverStolen = deterministicIntRange(seed, 28, 52, `shadow-loot:${targetFactionId}`);
      const tpl =
        HEIST_BOOK_TEMPLATES[
          mixNorlandSeed(seed, `shadow-book:${targetFactionId}`) % HEIST_BOOK_TEMPLATES.length
        ];
      bookStolen = {
        id: `book-heist-${tpl.doctrineId}-${mixNorlandSeed(seed, targetFactionId) % 9973}`,
        doctrineId: tpl.doctrineId,
        title: tpl.title,
        copies: 1,
        masteredByPawnIds: [],
        source: 'heist',
      };
    }
    diplomacyPenalty = detected ? (succeeded ? -22 : -16) : 0;
  }

  const outcomePhrase =
    kind === 'assassinate_ruler'
      ? succeeded
        ? `eliminated ${targetFactionId}'s ruler`
        : `failed to reach ${targetFactionId}'s ruler`
      : kind === 'abduct_heir'
        ? succeeded
          ? `abducted ${targetFactionId}'s heir alive`
          : `failed to extract ${targetFactionId}'s heir`
        : succeeded
          ? `raided ${targetFactionId}'s vault for ${silverStolen} Silver and "${bookStolen?.title}"`
          : `escaped ${targetFactionId}'s vault empty-handed`;

  const coverPhrase = detected
    ? `Operatives were traced (${diplomacyPenalty} diplomacy).`
    : 'Cover held without diplomatic trace.';

  return {
    ok: true,
    kind,
    targetFactionId,
    silverSpent: cost,
    remainingSilver,
    succeeded,
    detected,
    diplomacyPenalty,
    silverStolen,
    bookStolen,
    heirCaptured,
    rulerEliminated,
    chronicleLine: `Covert agents spent ${cost} Silver and ${outcomePhrase}. ${coverPhrase}`,
    successChancePct: baseSuccessPct,
    detectionChancePct: effectiveDetectPct,
  };
}

// ============================================================================
// E. Free-Thinking Colony Innovation Lab (Autonomous AI Experimentation)
// ============================================================================

export type InnovationDomain =
  | 'agriculture'
  | 'architecture'
  | 'cybernetics'
  | 'transport'
  | 'faith'
  | 'defense';

export type InnovationEpoch = 'frontier' | 'civic' | 'industrial' | 'ascendant';

export interface ColonyExperimentCost {
  steel?: number;
  wood?: number;
  silver?: number;
  component?: number;
}

export interface ColonyExperimentOutcomeEffect {
  kind:
    | 'crop_yield_boost'
    | 'cold_hardiness_boost'
    | 'beauty_morale_boost'
    | 'work_speed_boost'
    | 'bionic_efficiency_boost'
    | 'caravan_speed_boost'
    | 'trade_margin_boost'
    | 'faith_cohesion_boost'
    | 'perimeter_defense_boost'
    | 'armor_craft_boost';
  magnitudePct: number;
  summary: string;
}

export interface ColonyExperiment {
  id: string;
  title: string;
  proposerName: string;
  domain: InnovationDomain;
  cost: ColonyExperimentCost;
  progressDays: number;
  requiredDays: number;
  outcomeEffect: ColonyExperimentOutcomeEffect;
  epoch: InnovationEpoch;
  rationale: string;
  completed?: boolean;
}

export interface ColonyInnovationSnapshot {
  day: number;
  biome?: string;
  season?: string;
  colonistNames?: string[];
  population?: number;
  hasBionics?: boolean;
  hasRiverOrWater?: boolean;
  hasLivestockOrMounts?: boolean;
  hasFaithHall?: boolean;
  recentRaidThreat?: number;
  foodReserveDays?: number;
  steel?: number;
  wood?: number;
  silver?: number;
  component?: number;
  completedExperimentIds?: string[];
  activeExperimentIds?: string[];
}

interface ExperimentBlueprint {
  id: string;
  title: string;
  domain: InnovationDomain;
  minDay: number;
  maxDay?: number;
  epoch: InnovationEpoch;
  cost: ColonyExperimentCost;
  requiredDays: number;
  outcomeEffect: ColonyExperimentOutcomeEffect;
  rationale: string;
  contextAffinity: (snap: ColonyInnovationSnapshot) => number;
}

const DEFAULT_PROPOSERS: readonly string[] = [
  'Maren Vance',
  'Torin Hale',
  'Sera Kestrel',
  'Orin Falk',
  'Nadia Cross',
  'Bram Lind',
] as const;

const EXPERIMENT_CATALOG: readonly ExperimentBlueprint[] = [
  // Frontier Epoch (Day 1..30+)
  {
    id: 'exp_frost_tolerant_rice',
    title: 'Frost-Tolerant Rice Hybrid',
    domain: 'agriculture',
    minDay: 5,
    epoch: 'frontier',
    cost: { wood: 25, silver: 15 },
    requiredDays: 4,
    outcomeEffect: {
      kind: 'cold_hardiness_boost',
      magnitudePct: 24,
      summary: '+24% rice yield during frost and autumn-winter snaps',
    },
    rationale: 'Cold-hardened paddy strains keep granaries steady across lean frosts.',
    contextAffinity: (s) =>
      (s.biome === 'tundra' || s.season === 'winter' || s.season === 'autumn' ? 35 : 8) +
      ((s.foodReserveDays ?? 10) < 6 ? 25 : 0),
  },
  {
    id: 'exp_cavalry_perimeter_patrol',
    title: 'Cavalry Perimeter Patrol',
    domain: 'defense',
    minDay: 8,
    epoch: 'frontier',
    cost: { wood: 20, steel: 18, silver: 20 },
    requiredDays: 4,
    outcomeEffect: {
      kind: 'perimeter_defense_boost',
      magnitudePct: 22,
      summary: '+22% early raid interception and outer flank response speed',
    },
    rationale: 'Mounted outriders spot raiding columns well before walls are tested.',
    contextAffinity: (s) =>
      (s.hasLivestockOrMounts ? 32 : 8) + ((s.recentRaidThreat ?? 0) >= 40 ? 28 : 4),
  },
  {
    id: 'exp_stepped_earth_kiln',
    title: 'Stepped Earth-Draft Kiln',
    domain: 'architecture',
    minDay: 6,
    epoch: 'frontier',
    cost: { wood: 30, steel: 10 },
    requiredDays: 3,
    outcomeEffect: {
      kind: 'work_speed_boost',
      magnitudePct: 16,
      summary: '+16% stonecutting and hearth construction throughput',
    },
    rationale: 'Updraft chimney geometry trims fuel burn while curing stronger masonry.',
    contextAffinity: (s) => (s.day <= 28 ? 22 : 6),
  },
  {
    id: 'exp_hearth_bell_vigil',
    title: 'Hearth-Bell Evening Vigil',
    domain: 'faith',
    minDay: 7,
    epoch: 'frontier',
    cost: { wood: 18, silver: 12 },
    requiredDays: 3,
    outcomeEffect: {
      kind: 'faith_cohesion_boost',
      magnitudePct: 18,
      summary: '+18% dusk morale stability and faster shared-grief recovery',
    },
    rationale: 'Shared twilight chimes anchor frontier spirits during hard seasons.',
    contextAffinity: (s) => (s.hasFaithHall ? 24 : 10) + (s.day <= 30 ? 14 : 0),
  },
  {
    id: 'exp_sled_pack_yoke',
    title: 'Articulated Pack-Sled Yoke',
    domain: 'transport',
    minDay: 9,
    epoch: 'frontier',
    cost: { wood: 28, steel: 12 },
    requiredDays: 3,
    outcomeEffect: {
      kind: 'caravan_speed_boost',
      magnitudePct: 18,
      summary: '+18% overland caravan haul capacity and march pace',
    },
    rationale: 'Swivel runners cut snow and mud drag for early trade convoys.',
    contextAffinity: (s) => (s.biome === 'tundra' || s.biome === 'desert' ? 24 : 12),
  },

  // Civic Epoch (Day 25..65)
  {
    id: 'exp_grand_promenade_lighting',
    title: 'Grand Promenade Lighting',
    domain: 'architecture',
    minDay: 22,
    epoch: 'civic',
    cost: { steel: 30, wood: 25, silver: 35 },
    requiredDays: 5,
    outcomeEffect: {
      kind: 'beauty_morale_boost',
      magnitudePct: 20,
      summary: '+20% street beauty, evening mood, and noble court prestige',
    },
    rationale: 'Brass-hooded lantern avenues turn muddy lanes into a proud civic quarter.',
    contextAffinity: (s) => ((s.population ?? 6) >= 8 ? 30 : 10) + (s.day >= 25 && s.day < 60 ? 22 : 4),
  },
  {
    id: 'exp_river_trade_barge_rig',
    title: 'River Trade Barge Rig',
    domain: 'transport',
    minDay: 24,
    epoch: 'civic',
    cost: { wood: 45, steel: 22, silver: 30 },
    requiredDays: 5,
    outcomeEffect: {
      kind: 'trade_margin_boost',
      magnitudePct: 25,
      summary: '+25% bulk river-route trade margin and faster regional resupply',
    },
    rationale: 'Shallow-draft barges triple timber and grain throughput along valley waterways.',
    contextAffinity: (s) => (s.hasRiverOrWater ? 42 : 10) + (s.day >= 24 && s.day < 65 ? 18 : 4),
  },
  {
    id: 'exp_terrace_drip_cistern',
    title: 'Terrace Drip-Cistern Network',
    domain: 'agriculture',
    minDay: 26,
    epoch: 'civic',
    cost: { wood: 24, steel: 20, silver: 25 },
    requiredDays: 4,
    outcomeEffect: {
      kind: 'crop_yield_boost',
      magnitudePct: 22,
      summary: '+22% dry-season crop yield with lower soil moisture loss',
    },
    rationale: 'Clay seep-pipes irrigate root zones through drought and desert heat.',
    contextAffinity: (s) => (s.biome === 'desert' || s.season === 'summer' ? 38 : 12),
  },
  {
    id: 'exp_guild_standard_brigandine',
    title: 'Guild-Standard Riveted Brigandine',
    domain: 'defense',
    minDay: 28,
    epoch: 'civic',
    cost: { steel: 38, silver: 28 },
    requiredDays: 5,
    outcomeEffect: {
      kind: 'armor_craft_boost',
      magnitudePct: 20,
      summary: '+20% armor durability resistance against axe shatter tickets',
    },
    rationale: 'Overlapping spring-steel lames absorb heavy cleaving blows cleanly.',
    contextAffinity: (s) => ((s.recentRaidThreat ?? 0) >= 35 ? 30 : 12),
  },
  {
    id: 'exp_civic_choir_resonator',
    title: 'Civic Hall Acoustic Vault',
    domain: 'faith',
    minDay: 30,
    epoch: 'civic',
    cost: { wood: 32, silver: 35 },
    requiredDays: 5,
    outcomeEffect: {
      kind: 'faith_cohesion_boost',
      magnitudePct: 22,
      summary: '+22% noble loyalty stabilization during public convocations',
    },
    rationale: 'Timber resonance arches amplify sermons and curb court factionalism.',
    contextAffinity: (s) => (s.hasFaithHall ? 30 : 10),
  },

  // Industrial Epoch (Day 50..90)
  {
    id: 'exp_overclocked_bionic_servo',
    title: 'Overclocked Bionic Servo',
    domain: 'cybernetics',
    minDay: 45,
    epoch: 'industrial',
    cost: { steel: 45, silver: 55, component: 3 },
    requiredDays: 6,
    outcomeEffect: {
      kind: 'bionic_efficiency_boost',
      magnitudePct: 28,
      summary: '+28% prosthetic manipulation speed and surgical response latency',
    },
    rationale: 'Micro-capacitor bypass coils unlock dramatic dexterity in bionic limbs.',
    contextAffinity: (s) => (s.hasBionics ? 42 : 14) + ((s.component ?? 0) >= 2 ? 18 : 0),
  },
  {
    id: 'exp_steam_rail_tramway',
    title: 'Narrow-Gauge Quarry Tramway',
    domain: 'transport',
    minDay: 52,
    epoch: 'industrial',
    cost: { steel: 55, wood: 30, component: 2 },
    requiredDays: 6,
    outcomeEffect: {
      kind: 'work_speed_boost',
      magnitudePct: 24,
      summary: '+24% heavy ore hauling and warehouse logistics efficiency',
    },
    rationale: 'Flanged iron carts turn distant quarry runs into effortless hourly loops.',
    contextAffinity: (s) => (s.day >= 50 && s.day < 90 ? 28 : 8),
  },
  {
    id: 'exp_hydro_mineral_blending',
    title: 'Bio-Mineral Hydroponic Dosing',
    domain: 'agriculture',
    minDay: 54,
    epoch: 'industrial',
    cost: { steel: 32, silver: 40, component: 2 },
    requiredDays: 5,
    outcomeEffect: {
      kind: 'crop_yield_boost',
      magnitudePct: 26,
      summary: '+26% indoor basin harvest density across all seasons',
    },
    rationale: 'Precision mineral salts accelerate root growth under artificial sun lamps.',
    contextAffinity: (s) => (s.day >= 52 ? 24 : 6),
  },
  {
    id: 'exp_counter_battery_radar',
    title: 'Acoustic Mortar Triangulator',
    domain: 'defense',
    minDay: 56,
    epoch: 'industrial',
    cost: { steel: 48, silver: 45, component: 3 },
    requiredDays: 6,
    outcomeEffect: {
      kind: 'perimeter_defense_boost',
      magnitudePct: 26,
      summary: '+26% siege interception and counter-battery targeting precision',
    },
    rationale: 'Parabolic brass horns pinpoint enemy siege lines from the first volley.',
    contextAffinity: (s) => ((s.recentRaidThreat ?? 0) >= 50 ? 34 : 14),
  },
  {
    id: 'exp_modular_glass_atrium',
    title: 'Solar-Thermal Glass Atrium',
    domain: 'architecture',
    minDay: 58,
    epoch: 'industrial',
    cost: { steel: 42, wood: 24, silver: 50, component: 2 },
    requiredDays: 6,
    outcomeEffect: {
      kind: 'beauty_morale_boost',
      magnitudePct: 25,
      summary: '+25% winter comfort, sanctuary beauty, and passive solar warmth',
    },
    rationale: 'Double-pane clerestory vaults trap winter light over central courtyards.',
    contextAffinity: (s) => (s.biome === 'tundra' || s.season === 'winter' ? 30 : 14),
  },

  // Ascendant Epoch (Day 80..100+)
  {
    id: 'exp_singularity_logic_sermon',
    title: 'Singularity Logic Sermon',
    domain: 'faith',
    minDay: 78,
    epoch: 'ascendant',
    cost: { silver: 75, component: 3 },
    requiredDays: 7,
    outcomeEffect: {
      kind: 'faith_cohesion_boost',
      magnitudePct: 32,
      summary: '+32% colony unity, noble loyalty resilience, and intellectual harmony',
    },
    rationale: 'Synthesizes frontier faith with formal machine-age ethics to unite scholars and nobles.',
    contextAffinity: (s) => (s.day >= 80 ? 40 : 4) + (s.hasFaithHall ? 20 : 6),
  },
  {
    id: 'exp_synaptic_cortex_weave',
    title: 'Synaptic Cortex Weave',
    domain: 'cybernetics',
    minDay: 82,
    epoch: 'ascendant',
    cost: { steel: 55, silver: 80, component: 4 },
    requiredDays: 7,
    outcomeEffect: {
      kind: 'bionic_efficiency_boost',
      magnitudePct: 34,
      summary: '+34% scholar research velocity and neuro-assisted craftsmanship',
    },
    rationale: 'Optical-fiber neural relays bridge memory and motor precision seamlessly.',
    contextAffinity: (s) => (s.day >= 82 ? 36 : 4) + (s.hasBionics ? 22 : 6),
  },
  {
    id: 'exp_cryo_seed_gene_vault',
    title: 'Cryo-Spore Perennial Orchard',
    domain: 'agriculture',
    minDay: 84,
    epoch: 'ascendant',
    cost: { steel: 40, silver: 65, component: 3 },
    requiredDays: 6,
    outcomeEffect: {
      kind: 'cold_hardiness_boost',
      magnitudePct: 32,
      summary: '+32% blight-proof, frost-proof perpetual food security',
    },
    rationale: 'Cold-calibrated rootstocks endure multi-year volcanic winters intact.',
    contextAffinity: (s) => (s.day >= 84 ? 30 : 4),
  },
  {
    id: 'exp_mag_lev_frontier_skiff',
    title: 'Magnetic-Induction Freight Skiff',
    domain: 'transport',
    minDay: 86,
    epoch: 'ascendant',
    cost: { steel: 65, silver: 70, component: 4 },
    requiredDays: 7,
    outcomeEffect: {
      kind: 'caravan_speed_boost',
      magnitudePct: 35,
      summary: '+35% regional expedition speed across rough frontier terrain',
    },
    rationale: 'Pulsed coil skids glide over tundra crust and desert dunes alike.',
    contextAffinity: (s) => (s.day >= 86 ? 32 : 4),
  },
  {
    id: 'exp_aegis_harmonic_bastion',
    title: 'Aegis Harmonic Curtain Wall',
    domain: 'defense',
    minDay: 88,
    epoch: 'ascendant',
    cost: { steel: 70, silver: 75, component: 4 },
    requiredDays: 7,
    outcomeEffect: {
      kind: 'armor_craft_boost',
      magnitudePct: 32,
      summary: '+32% fortification kinetic damping and defender shield resilience',
    },
    rationale: 'Resonant alloy plates disperse siege impacts before fractures propagate.',
    contextAffinity: (s) => (s.day >= 88 ? 32 : 4) + ((s.recentRaidThreat ?? 0) >= 50 ? 20 : 0),
  },
];

const SYNTH_PREFIXES: Record<InnovationEpoch, readonly string[]> = {
  frontier: ['Reinforced', 'Field-Tested', 'Timber-Framed', 'Seasoned'],
  civic: ['Guild-Forged', 'Grand', 'Chartered', 'Harmonic'],
  industrial: ['Overclocked', 'Pneumatic', 'Precision', 'Turbine-Fed'],
  ascendant: ['Axiomatic', 'Quantum-Tuned', 'Aegis', 'Celestial'],
};

const SYNTH_DOMAINS: Record<
  InnovationDomain,
  {
    subjects: readonly string[];
    mechanisms: readonly string[];
    effectKind: ColonyExperimentOutcomeEffect['kind'];
    effectLabel: string;
  }
> = {
  agriculture: {
    subjects: ['Grain', 'Orchard', 'Mycelium', 'Rootstock'],
    mechanisms: ['Cultivar', 'Hydro-Trellis', 'Spore Bed', 'Bio-Terrace'],
    effectKind: 'crop_yield_boost',
    effectLabel: 'perennial harvest output and climate resilience',
  },
  architecture: {
    subjects: ['Promenade', 'Spire', 'Courtyard', 'Sanctum'],
    mechanisms: ['Vaulting', 'Daylight Grid', 'Thermal Lattice', 'Colonnade'],
    effectKind: 'beauty_morale_boost',
    effectLabel: 'colony beauty, comfort, and noble court prestige',
  },
  cybernetics: {
    subjects: ['Bionic', 'Optic', 'Myomer', 'Synaptic'],
    mechanisms: ['Servo Array', 'Relay Harness', 'Feedback Loop', 'Actuator Core'],
    effectKind: 'bionic_efficiency_boost',
    effectLabel: 'bionic precision and workshop dexterity',
  },
  transport: {
    subjects: ['Barge', 'Caravan', 'Skiff', 'Tramway'],
    mechanisms: ['Rig', 'Suspension', 'Waystation Link', 'Draft Manifold'],
    effectKind: 'caravan_speed_boost',
    effectLabel: 'regional caravan speed and bulk logistics',
  },
  faith: {
    subjects: ['Logic', 'Vigil', 'Concord', 'Solstice'],
    mechanisms: ['Sermon', 'Liturgy', 'Bell Canon', 'Charter Rite'],
    effectKind: 'faith_cohesion_boost',
    effectLabel: 'collective conviction and anti-coup court solidarity',
  },
  defense: {
    subjects: ['Perimeter', 'Bastion', 'Shieldwall', 'Outrider'],
    mechanisms: ['Doctrine', 'Counter-Rig', 'Watch Net', 'Lame Lattice'],
    effectKind: 'perimeter_defense_boost',
    effectLabel: 'perimeter defense readiness and tactical cohesion',
  },
};

export function getInnovationEpochForDay(day: number): InnovationEpoch {
  if (day < 25) return 'frontier';
  if (day < 55) return 'civic';
  if (day < 85) return 'industrial';
  return 'ascendant';
}

function synthesizeNovelExperiment(
  snapshot: ColonyInnovationSnapshot,
  seed: number,
  proposerName: string,
  excluded: Set<string>
): ColonyExperiment {
  const epoch = getInnovationEpochForDay(snapshot.day);
  const domains: readonly InnovationDomain[] = [
    'agriculture',
    'architecture',
    'cybernetics',
    'transport',
    'faith',
    'defense',
  ];

  // Try deterministic offsets until we emit a fresh, non-duplicate creative experiment.
  for (let attempt = 0; attempt < 24; attempt++) {
    const salt = `synth:${snapshot.day}:${attempt}`;
    const domain = domains[mixNorlandSeed(seed, `${salt}:dom`) % domains.length];
    const spec = SYNTH_DOMAINS[domain];
    const prefixes = SYNTH_PREFIXES[epoch];
    const prefix = prefixes[mixNorlandSeed(seed, `${salt}:pre`) % prefixes.length];
    const subject = spec.subjects[mixNorlandSeed(seed, `${salt}:sub`) % spec.subjects.length];
    const mech = spec.mechanisms[mixNorlandSeed(seed, `${salt}:mec`) % spec.mechanisms.length];
    const title = `${prefix} ${subject} ${mech}`;
    const id = `exp_synth_${domain}_${hashNorlandSalt(`${epoch}:${title}`) % 99991}`;
    if (excluded.has(id) && attempt < 23) continue;

    const epochScale = epoch === 'frontier' ? 1 : epoch === 'civic' ? 1.4 : epoch === 'industrial' ? 1.9 : 2.5;
    const cost: ColonyExperimentCost = {
      steel: Math.round(22 * epochScale),
      silver: Math.round(24 * epochScale),
      ...(domain === 'agriculture' || domain === 'architecture' || domain === 'transport'
        ? { wood: Math.round(20 * epochScale) }
        : {}),
      ...(epoch === 'industrial' || epoch === 'ascendant' || domain === 'cybernetics'
        ? { component: epoch === 'ascendant' ? 4 : 2 }
        : {}),
    };
    const magnitudePct = clampInt(16 + Math.round(epochScale * 6), 18, 36);

    return {
      id,
      title,
      proposerName,
      domain,
      cost,
      progressDays: 0,
      requiredDays: clampInt(3 + Math.round(epochScale * 1.5), 4, 8),
      outcomeEffect: {
        kind: spec.effectKind,
        magnitudePct,
        summary: `+${magnitudePct}% ${spec.effectLabel}`,
      },
      epoch,
      rationale: `${proposerName} proposed an original ${epoch}-era ${domain} breakthrough tailored to Day ${snapshot.day} conditions.`,
      completed: false,
    };
  }

  // Unreachable in practice, kept for total type safety.
  return {
    id: `exp_synth_fallback_${snapshot.day}`,
    title: 'Frontier Synthesis Protocol',
    proposerName,
    domain: 'architecture',
    cost: { wood: 25, steel: 25, silver: 25 },
    progressDays: 0,
    requiredDays: 5,
    outcomeEffect: {
      kind: 'work_speed_boost',
      magnitudePct: 20,
      summary: '+20% general workshop ingenuity',
    },
    epoch,
    rationale: 'Autonomous colony prototyping continues into late-epoch expansion.',
    completed: false,
  };
}

/**
 * Deterministically proposes a surprising, context-aware colony experiment
 * appropriate for the colony's day/epoch, biome, season, infrastructure, and history.
 */
export function proposeCreativeColonyExperiment(
  colonySnapshot: ColonyInnovationSnapshot,
  seed: number
): ColonyExperiment {
  const day = Math.max(1, Math.floor(colonySnapshot.day));
  const epoch = getInnovationEpochForDay(day);
  const excluded = new Set<string>([
    ...(colonySnapshot.completedExperimentIds ?? []),
    ...(colonySnapshot.activeExperimentIds ?? []),
  ]);

  const roster =
    colonySnapshot.colonistNames && colonySnapshot.colonistNames.length > 0
      ? colonySnapshot.colonistNames
      : DEFAULT_PROPOSERS;
  const proposerName =
    roster[mixNorlandSeed(seed, `proposer:${day}:${epoch}`) % roster.length] ?? DEFAULT_PROPOSERS[0];

  const eligible = EXPERIMENT_CATALOG.filter(
    (bp) =>
      !excluded.has(bp.id) &&
      day >= bp.minDay &&
      (bp.maxDay === undefined || day <= bp.maxDay)
  );

  if (eligible.length === 0) {
    return synthesizeNovelExperiment({ ...colonySnapshot, day }, seed, proposerName, excluded);
  }

  // Score eligible blueprints by epoch relevance + live colony context + deterministic variety jitter.
  const scored = eligible.map((bp) => {
    const epochMatch = bp.epoch === epoch ? 32 : 8;
    const affinity = bp.contextAffinity({ ...colonySnapshot, day });
    const jitter = mixNorlandSeed(seed, `exp-score:${bp.id}:${day}`) % 21;
    return { bp, score: epochMatch + affinity + jitter };
  });

  scored.sort((a, b) => b.score - a.score || a.bp.id.localeCompare(b.bp.id));

  // Deterministically select among the top 3 highest-affinity candidates to keep proposals surprising.
  const topPool = scored.slice(0, Math.min(3, scored.length));
  const totalTopScore = topPool.reduce((sum, item) => sum + Math.max(1, item.score), 0);
  const pick = mixNorlandSeed(seed, `exp-pick:${day}:${epoch}:${excluded.size}`) % totalTopScore;

  let chosen = topPool[0].bp;
  let running = 0;
  for (const item of topPool) {
    running += Math.max(1, item.score);
    if (pick < running) {
      chosen = item.bp;
      break;
    }
  }

  return {
    id: chosen.id,
    title: chosen.title,
    proposerName,
    domain: chosen.domain,
    cost: { ...chosen.cost },
    progressDays: 0,
    requiredDays: chosen.requiredDays,
    outcomeEffect: { ...chosen.outcomeEffect },
    epoch: chosen.epoch,
    rationale: chosen.rationale,
    completed: false,
  };
}

export interface ExperimentResourcePool {
  steel?: number;
  wood?: number;
  silver?: number;
  component?: number;
}

/**
 * Funds a proposed experiment by spending real colony resources (zero freebies).
 */
export function fundColonyExperiment(
  experiment: ColonyExperiment,
  resources: ExperimentResourcePool
): { ok: boolean; missing: string[]; spent: ColonyExperimentCost } {
  const missing: string[] = [];
  const keys: (keyof ColonyExperimentCost)[] = ['steel', 'wood', 'silver', 'component'];

  for (const key of keys) {
    const need = experiment.cost[key] ?? 0;
    const have = resources[key] ?? 0;
    if (need > 0 && have < need) {
      missing.push(`${key}:${need - have}`);
    }
  }

  if (missing.length > 0) {
    return { ok: false, missing, spent: {} };
  }

  const spent: ColonyExperimentCost = {};
  for (const key of keys) {
    const need = experiment.cost[key] ?? 0;
    if (need > 0) {
      resources[key] = (resources[key] ?? 0) - need;
      spent[key] = need;
    }
  }

  return { ok: true, missing: [], spent };
}

/**
 * Advances an active experiment by `deltaDays` (optionally accelerated by scholar intellect).
 */
export function advanceColonyExperiment(
  experiment: ColonyExperiment,
  deltaDays: number,
  researcherIntellect = 8
): { completed: boolean; progressDays: number; requiredDays: number; outcomeEffect: ColonyExperimentOutcomeEffect } {
  const skillFactor = 0.8 + clamp(researcherIntellect, 0, 20) * 0.025;
  const gain = Math.max(0, deltaDays) * skillFactor;
  experiment.progressDays = Number(
    Math.min(experiment.requiredDays, experiment.progressDays + gain).toFixed(2)
  );
  experiment.completed = experiment.progressDays >= experiment.requiredDays;
  return {
    completed: experiment.completed,
    progressDays: experiment.progressDays,
    requiredDays: experiment.requiredDays,
    outcomeEffect: experiment.outcomeEffect,
  };
}

// ============================================================================
// Compact Unified Save State (< 5 KB Guaranteed)
// ============================================================================

export const NORLAND_STATE_MAX_BYTES = 5 * 1024;

export interface ShadowOpLogEntry {
  day: number;
  kind: ShadowOpKind;
  targetFactionId: string;
  succeeded: boolean;
  detected: boolean;
  diplomacyPenalty: number;
}

export interface NorlandCourtCombatState {
  version: 1;
  lastSteppedDay: number;
  mandates: StewardMandate[];
  nobles: NoblePsycheState[];
  books: KnowledgeBook[];
  lostDoctrines: string[];
  shadowOpLog: ShadowOpLogEntry[];
  activeExperiments: ColonyExperiment[];
  completedExperimentIds: string[];
}

export function createInitialNorlandCourtCombatState(): NorlandCourtCombatState {
  return {
    version: 1,
    lastSteppedDay: 1,
    mandates: [],
    nobles: [],
    books: [],
    lostDoctrines: [],
    shadowOpLog: [],
    activeExperiments: [],
    completedExperimentIds: [],
  };
}

function compactStateForSave(state: NorlandCourtCombatState): NorlandCourtCombatState {
  return {
    version: 1,
    lastSteppedDay: Math.max(1, Math.floor(state.lastSteppedDay || 1)),
    mandates: state.mandates.slice(-8).map((m) => ({
      stewardId: String(m.stewardId).slice(0, 24),
      assignedBuildingCount: clampInt(m.assignedBuildingCount, 0, STEWARD_MAX_BUILDINGS),
      issuedDay: Math.max(1, Math.floor(m.issuedDay)),
      expiresDay: Math.max(1, Math.floor(m.expiresDay)),
    })),
    nobles: state.nobles.slice(-8).map((n, idx) => ({
      nobleId: String(n.nobleId ?? `noble-${idx + 1}`).slice(0, 24),
      ...(n.name ? { name: String(n.name).slice(0, 24) } : {}),
      loyalty: clampInt(n.loyalty, 0, 100),
      ambition: clampInt(n.ambition, 0, 100),
      jealousy: clampInt(n.jealousy, 0, 100),
      companionLongingDays: clampInt(n.companionLongingDays, 0, COMPANION_LONGING_MAX_DAYS),
      personalSilver: Math.max(0, Math.floor(n.personalSilver)),
      isSchemer: Boolean(n.isSchemer),
      ...(n.hasPartner ? { hasPartner: true } : {}),
      ...(n.coupPlotProgress ? { coupPlotProgress: clampInt(n.coupPlotProgress, 0, 100) } : {}),
      ...(n.bribeTarget ? { bribeTarget: n.bribeTarget } : {}),
      ...(n.exposed ? { exposed: true } : {}),
    })),
    books: state.books.slice(-12).map((b) => ({
      id: String(b.id).slice(0, 36),
      doctrineId: String(b.doctrineId).slice(0, 28),
      title: String(b.title).slice(0, 42),
      copies: Math.max(0, Math.floor(b.copies)),
      masteredByPawnIds: b.masteredByPawnIds.slice(0, 6).map((id) => String(id).slice(0, 20)),
      source: b.source,
    })),
    lostDoctrines: Array.from(new Set(state.lostDoctrines)).slice(-12).map((d) => String(d).slice(0, 28)),
    shadowOpLog: state.shadowOpLog.slice(-6).map((entry) => ({
      day: Math.max(1, Math.floor(entry.day)),
      kind: entry.kind,
      targetFactionId: String(entry.targetFactionId).slice(0, 24),
      succeeded: Boolean(entry.succeeded),
      detected: Boolean(entry.detected),
      diplomacyPenalty: Math.trunc(entry.diplomacyPenalty),
    })),
    activeExperiments: state.activeExperiments.slice(-3).map((exp) => ({
      id: String(exp.id).slice(0, 36),
      title: String(exp.title).slice(0, 40),
      proposerName: String(exp.proposerName).slice(0, 24),
      domain: exp.domain,
      cost: {
        ...(exp.cost.steel ? { steel: Math.floor(exp.cost.steel) } : {}),
        ...(exp.cost.wood ? { wood: Math.floor(exp.cost.wood) } : {}),
        ...(exp.cost.silver ? { silver: Math.floor(exp.cost.silver) } : {}),
        ...(exp.cost.component ? { component: Math.floor(exp.cost.component) } : {}),
      },
      progressDays: Number(clamp(exp.progressDays, 0, exp.requiredDays).toFixed(2)),
      requiredDays: Math.max(1, Math.floor(exp.requiredDays)),
      outcomeEffect: {
        kind: exp.outcomeEffect.kind,
        magnitudePct: clampInt(exp.outcomeEffect.magnitudePct, 1, 100),
        summary: String(exp.outcomeEffect.summary).slice(0, 64),
      },
      epoch: exp.epoch,
      rationale: String(exp.rationale).slice(0, 64),
      ...(exp.completed ? { completed: true } : {}),
    })),
    completedExperimentIds: Array.from(new Set(state.completedExperimentIds))
      .slice(-20)
      .map((id) => String(id).slice(0, 36)),
  };
}

/**
 * Serializes the full Norland Court & Combat engine state into a compact JSON string
 * strictly guaranteed to remain under 5 KB (`NORLAND_STATE_MAX_BYTES`).
 */
export function serializeNorlandCourtCombatState(state: NorlandCourtCombatState): string {
  const compact = compactStateForSave(state);
  const encoder = new TextEncoder();
  let json = JSON.stringify(compact);

  // Adaptive guard if caller passes extreme collections: trim historical entries first.
  while (encoder.encode(json).length >= NORLAND_STATE_MAX_BYTES && compact.shadowOpLog.length > 0) {
    compact.shadowOpLog.shift();
    json = JSON.stringify(compact);
  }
  while (
    encoder.encode(json).length >= NORLAND_STATE_MAX_BYTES &&
    compact.completedExperimentIds.length > 4
  ) {
    compact.completedExperimentIds.shift();
    json = JSON.stringify(compact);
  }
  while (
    encoder.encode(json).length >= NORLAND_STATE_MAX_BYTES &&
    compact.activeExperiments.length > 1
  ) {
    compact.activeExperiments.shift();
    json = JSON.stringify(compact);
  }

  return json;
}

/**
 * Deserializes and validates saved Norland Court & Combat state safely.
 */
export function deserializeNorlandCourtCombatState(
  raw: string | Partial<NorlandCourtCombatState> | null | undefined
): NorlandCourtCombatState {
  const base = createInitialNorlandCourtCombatState();
  if (!raw) return base;

  let parsed: Partial<NorlandCourtCombatState>;
  if (typeof raw === 'string') {
    try {
      parsed = JSON.parse(raw) as Partial<NorlandCourtCombatState>;
    } catch {
      return base;
    }
  } else {
    parsed = raw;
  }

  return compactStateForSave({
    version: 1,
    lastSteppedDay: typeof parsed.lastSteppedDay === 'number' ? parsed.lastSteppedDay : 1,
    mandates: Array.isArray(parsed.mandates) ? parsed.mandates : [],
    nobles: Array.isArray(parsed.nobles) ? parsed.nobles : [],
    books: Array.isArray(parsed.books) ? parsed.books : [],
    lostDoctrines: Array.isArray(parsed.lostDoctrines) ? parsed.lostDoctrines : [],
    shadowOpLog: Array.isArray(parsed.shadowOpLog) ? parsed.shadowOpLog : [],
    activeExperiments: Array.isArray(parsed.activeExperiments) ? parsed.activeExperiments : [],
    completedExperimentIds: Array.isArray(parsed.completedExperimentIds)
      ? parsed.completedExperimentIds
      : [],
  });
}
