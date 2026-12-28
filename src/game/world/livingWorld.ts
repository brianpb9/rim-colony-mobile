import { simulationRandom, simulationId } from '../simulation';
import { councilBusy, needsWarmShelter } from '../ai/council';
import { electMayor, reviewMandate } from './leadership';
import { availableForAssignment } from '../character/journey';
import {
  BiomeType,
  BodyPartSlot,
  BodyPartState,
  EchoColonyRecord,
  EchoColonyStockpile,
  EdictId,
  Expedition,
  ExtendedResourceType,
  FactionId,
  FactionState,
  GameState,
  Pawn,
  PawnLifeStats,
  ResourceType,
  SeasonType,
  TechId,
  WeaponType,
  WorldNode,
} from '../types';
import {
  BASE_UNIT_PRICES,
  COLONIST_FIRST_NAMES,
  DAYS_PER_SEASON,
  HAIR_COLORS,
  SECONDS_PER_DAY,
  SHIRT_COLORS,
  SKIN_TONES,
  TRAIT_POOL,
  TradeOffer,
} from '../constants';
import {
  addPawnMemory,
  adjustRelation,
  maybeAdvanceOwedLifeArc,
  setSpeechBubble,
} from '../social/social';
import { sound } from '../sound';
import {
  EchoColonyRecordWithCalendar,
  evaluateEchoAidRequest,
  getEchoAidCooldownStatus,
  getWorldDay,
  stampEchoWorldCalendar,
  syncWorldDay,
} from './worldCalendar';
import {
  applyExpeditionReturnLogistics,
  calculateExpeditionProvisionPlan,
  debitExpeditionProvisions,
  ExpeditionProvisionOptions,
  recordExpeditionSiteAction,
  stepWorldSiteEvolution,
} from './expeditionLogistics';
import {
  admitLodgingGuest,
  ensureDynamicHistfigsAndCorridors,
  ensureGeopoliticsLegacy17,
  getAutonomousScoutingState,
  getWorldStateMarketMultipliers,
  isAutonomousScoutCooldownReady,
  recordAutonomousScoutDispatch,
  recordAutonomousScoutResolution,
  recordEyewitnessIntel,
  stepDiplomaticDemandsDay,
  stepDynamicHistfigsDay,
  stepLodgingGuestsDay,
  stepWorldFrontlineEvents,
  triggerGuestReturn,
  type LodgingGuest,
} from './geopoliticsLegacy17';
import { stepFactionCommissionsDay } from './economy';
import { emitLiving, handsFreeActive } from '../ai/living';

var livingWorldDailyHooks: Map<string, (state: GameState) => void> | undefined;

/**
 * Registers an idempotent daily world-step hook (e.g. distant settlements or
 * livestock husbandry) without creating circular imports through `engine.ts`.
 */
export function registerLivingWorldDailyHook(
  id: string,
  hook: (state: GameState) => void
): void {
  if (!livingWorldDailyHooks) {
    livingWorldDailyHooks = new Map<string, (state: GameState) => void>();
  }
  livingWorldDailyHooks.set(id, hook);
}

const MIN_MARKET_MULT = 0.82;
const MAX_MARKET_MULT = 1.30;
const EXPEDITION_RETURN_SEC = 16;

export interface PendingExpeditionCargo {
  resources?: Partial<Record<ResourceType, number>>;
  weapons?: Partial<Record<WeaponType, number>>;
  delivered?: boolean;
}

type ExpeditionWithCargo = Expedition & {
  pendingLoot?: PendingExpeditionCargo;
  claimId?: string;
  autonomous?: boolean;
};

type WorldNodeWithClaims = WorldNode & {
  claimedIds?: string[];
};

export function getExpeditionTravelEstimate(
  distanceDays: number,
  watchBonus = false,
  expeditionSpeedMult = 1
): {
  outboundSec: number;
  returnSec: number;
  roundTripSec: number;
  outboundHours: number;
  returnHours: number;
  roundTripHours: number;
} {
  const safeSpeedMult =
    typeof expeditionSpeedMult === 'number' &&
    Number.isFinite(expeditionSpeedMult) &&
    expeditionSpeedMult > 0
      ? expeditionSpeedMult
      : 1;
  const outboundSec = (Math.max(22, distanceDays * 28) * (watchBonus ? 0.8 : 1)) / safeSpeedMult;
  const returnSec = EXPEDITION_RETURN_SEC / safeSpeedMult;
  const roundTripSec = outboundSec + returnSec;
  const secPerHour = SECONDS_PER_DAY / 24;
  return {
    outboundSec,
    returnSec,
    roundTripSec,
    outboundHours: Number((outboundSec / secPerHour).toFixed(1)),
    returnHours: Number((returnSec / secPerHour).toFixed(1)),
    roundTripHours: Number((roundTripSec / secPerHour).toFixed(1)),
  };
}

export function isRangedWeapon(weapon: WeaponType): boolean {
  return (
    weapon === 'rifle' ||
    weapon === 'pistol' ||
    weapon === 'smg' ||
    weapon === 'charge_rifle' ||
    weapon === 'bow'
  );
}

function getWeaponRangeBonus(weapon: WeaponType): number {
  if (weapon === 'rifle' || weapon === 'charge_rifle' || weapon === 'smg') return 2;
  if (weapon === 'pistol' || weapon === 'bow') return 1;
  return -5;
}

export interface ExpeditionBriefingSummary {
  hasRangedWeapon: boolean;
  equippedWeapons: Array<{
    pawnId: string;
    pawnName: string;
    weapon: WeaponType;
    ranged: boolean;
  }>;
  bestShooting: number;
  bestIntellectual: number;
  bestMedical: number;
  bestMelee: number;
  stayingCount: number;
  stayingNames: string[];
  doctorStayingHome: boolean;
  travelHours: number;
  outboundHours: number;
  returnHours: number;
  mealConsumptionEstimate: number;
  isTurretSite: boolean;
  gearWarning?: string;
}

export function getExpeditionBriefingSummary(
  state: GameState,
  nodeId: string,
  selectedPawnIds: string[]
): ExpeditionBriefingSummary {
  const node = state.worldNodes?.find((n) => n.id === nodeId);
  const arc = state.campLife?.arc;
  const relicMods = getRelicEffectModifiers(state);
  const travel = getExpeditionTravelEstimate(
    node?.distanceDays ?? 1,
    arc?.watchBonus && selectedPawnIds.includes(arc.guard),
    relicMods.expeditionSpeedMult
  );
  const selectedSet = new Set(selectedPawnIds);

  const squad = state.pawns.filter(
    (p) =>
      p.faction === 'colony' &&
      !p.dead &&
      !p.downed &&
      !p.awayOnExpeditionId &&
      selectedSet.has(p.id)
  );
  const staying = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId && !selectedSet.has(p.id)
  );

  const equippedWeapons = squad.map((p) => ({
    pawnId: p.id,
    pawnName: p.name,
    weapon: p.weapon,
    ranged: isRangedWeapon(p.weapon),
  }));
  const hasRangedWeapon = equippedWeapons.some((w) => w.ranged);

  const bestShooting =
    squad.length > 0
      ? Math.max(...squad.map((p) => p.skills.shooting + (p.hasBionic ? 3 : 0)))
      : 0;
  const bestIntellectual =
    squad.length > 0
      ? Math.max(...squad.map((p) => p.skills.intellectual + (p.hasBionic ? 3 : 0)))
      : 0;
  const bestMedical =
    squad.length > 0
      ? Math.max(...squad.map((p) => p.skills.medical + (p.hasBionic ? 3 : 0)))
      : 0;
  const bestMelee =
    squad.length > 0
      ? Math.max(...squad.map((p) => p.skills.melee + (p.hasBionic ? 3 : 0)))
      : 0;

  const stayingNames = staying.map((p) => p.name);
  const doctorStayingHome = staying.some(
    (p) => !p.downed && Boolean(p.roles?.doctor) && (p.priorities?.doctor ?? 2) > 0
  );

  const mealConsumptionEstimate =
    squad.length > 0 ? Math.max(1, Math.ceil((squad.length * travel.roundTripHours * 2) / 24)) : 0;

  const isTurretSite = node?.kind === 'shipwreck' || node?.kind === 'bunker';
  let gearWarning: string | undefined;
  if (squad.length > 0 && !hasRangedWeapon && isTurretSite) {
    gearWarning =
      'Melee-only squad — turret Shooting assault faces heavy range penalty (-5 & -26 HP on fail); Hacking or Distraction recommended.';
  } else if (
    squad.length > 0 &&
    !hasRangedWeapon &&
    (node?.kind === 'pirate_camp' || node?.id === 'owed_life_kin')
  ) {
    gearWarning =
      'Melee-only squad — no ranged weapons equipped; stealth or triage approach recommended over direct gunfights.';
  }

  return {
    hasRangedWeapon,
    equippedWeapons,
    bestShooting,
    bestIntellectual,
    bestMedical,
    bestMelee,
    stayingCount: staying.length,
    stayingNames,
    doctorStayingHome,
    travelHours: travel.roundTripHours,
    outboundHours: travel.outboundHours,
    returnHours: travel.returnHours,
    mealConsumptionEstimate,
    isTurretSite,
    gearWarning,
  };
}

function uid(prefix: string): string {
  const scoped = simulationId(prefix);
  if (scoped) return scoped;
  return `${prefix}_${simulationRandom().toString(36).slice(2, 8)}`;
}

function clampMarketMult(mult: number | undefined): number {
  if (typeof mult !== 'number' || !Number.isFinite(mult)) return 1;
  return Math.max(MIN_MARKET_MULT, Math.min(MAX_MARKET_MULT, mult));
}

function createHealthyParts(maxHp = 100): Record<BodyPartSlot, BodyPartState> {
  const mk = (slot: BodyPartSlot, weight: number): BodyPartState => {
    const partMax = Math.max(15, Math.round(maxHp * weight));
    return {
      slot,
      hp: partMax,
      maxHp: partMax,
      status: 'healthy',
      bleeding: 0,
      treated: true,
    };
  };
  return {
    head: mk('head', 0.28),
    torso: mk('torso', 0.45),
    left_arm: mk('left_arm', 0.22),
    right_arm: mk('right_arm', 0.22),
    left_leg: mk('left_leg', 0.24),
    right_leg: mk('right_leg', 0.24),
  };
}

function applyExpeditionWound(
  pawn: Pawn,
  hpDamage: number,
  injuryLabel: string,
  rng: () => number = simulationRandom
): void {
  const actualDamage = Math.max(1, Math.round(hpDamage));
  pawn.hp = Math.max(15, pawn.hp - actualDamage);
  if (!pawn.bodyParts) {
    pawn.bodyParts = createHealthyParts(pawn.maxHp);
  }
  const slots: BodyPartSlot[] = ['torso', 'left_arm', 'right_arm', 'left_leg', 'right_leg'];
  const slot = slots[Math.floor(rng() * slots.length)] ?? 'torso';
  const part = pawn.bodyParts[slot];
  if (part) {
    const partDamage = Math.max(4, Math.min(part.hp - 1, Math.round(actualDamage * 0.45)));
    part.hp = Math.max(1, part.hp - partDamage);
    const ratio = part.hp / Math.max(1, part.maxHp);
    part.status = ratio <= 0.35 ? 'critical' : ratio <= 0.65 ? 'wounded' : 'bruised';
    part.injuryLabel = injuryLabel;
    part.bleeding = Math.max(part.bleeding, actualDamage >= 20 ? 0.35 : 0.12);
    part.treated = false;
  }
  pawn.bleeding = Math.max(pawn.bleeding ?? 0, actualDamage >= 20 ? 0.3 : 0.1);
}

function createLifeStats(joinedDay: number): PawnLifeStats {
  return {
    joinedDay,
    structuresBuilt: 0,
    mealsCooked: 0,
    raidersDowned: 0,
    alliesRescued: 0,
    patientsTended: 0,
    cropsHarvested: 0,
    tilesMined: 0,
    researchPoints: 0,
    expeditionsReturned: 0,
  };
}

function createRescuedKinPawn(state: GameState, savedName: string, x: number, y: number): Pawn {
  const usedNames = new Set(state.pawns.map((p) => p.name));
  const freeNames = COLONIST_FIRST_NAMES.filter((n) => !usedNames.has(n));
  const name =
    freeNames.length > 0
      ? freeNames[Math.floor(simulationRandom() * freeNames.length)]
      : `Kin-${Math.floor(10 + simulationRandom() * 89)}`;
  const traitPool = TRAIT_POOL.filter((t) => !t.flaw);
  const pickedTrait = traitPool[Math.floor(simulationRandom() * traitPool.length)] ?? TRAIT_POOL[0];
  const maxHp = pickedTrait.name === 'Tough' ? 130 : 100;

  return {
    id: uid('kin'),
    name,
    faction: 'colony',
    x,
    y,
    hp: maxHp,
    maxHp,
    bleeding: 0,
    downed: false,
    dead: false,
    backstory: `${savedName}'s Rescued Kin`,
    age: 22 + Math.floor(simulationRandom() * 14),
    skinColor: SKIN_TONES[Math.floor(simulationRandom() * SKIN_TONES.length)],
    shirtColor: SHIRT_COLORS[Math.floor(simulationRandom() * SHIRT_COLORS.length)],
    hairColor: HAIR_COLORS[Math.floor(simulationRandom() * HAIR_COLORS.length)],
    bodyParts: createHealthyParts(maxHp),
    lifeStats: createLifeStats(state.day),
    food: 75,
    rest: 72,
    joy: 80,
    social: 85,
    comfort: 70,
    mood: 82,
    targetMood: 82,
    thoughts: [
      {
        id: 'reunited_kin',
        label: `Reunited with ${savedName} on Drift-7!`,
        moodDelta: 18,
        expiresAt: state.gameTime + 600,
      },
    ],
    memories: [],
    mentalBreakUntil: 0,
    trait: pickedTrait.name,
    traitDesc: pickedTrait.desc,
    skills: {
      shooting: 4 + Math.floor(simulationRandom() * 5),
      melee: 3 + Math.floor(simulationRandom() * 5),
      construction: 4 + Math.floor(simulationRandom() * 5),
      mining: 3 + Math.floor(simulationRandom() * 5),
      growing: 4 + Math.floor(simulationRandom() * 5),
      cooking: 3 + Math.floor(simulationRandom() * 5),
      medical: 3 + Math.floor(simulationRandom() * 5),
      intellectual: 3 + Math.floor(simulationRandom() * 5),
    },
    roles: {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    },
    priorities: {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 3,
    },
    weapon: 'pistol',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Reunited!' },
    facing: 1,
    bobPhase: simulationRandom() * Math.PI * 2,
  };
}

function pushEchoChronicle(echo: EchoColonyRecord, entry: string) {
  if (!echo.chronicle) echo.chronicle = [];
  echo.chronicle.push(entry);
  if (echo.chronicle.length > 12) {
    echo.chronicle = echo.chronicle.slice(-12);
  }
}

export function ensureEchoStockpile(echo: EchoColonyRecord): EchoColonyStockpile {
  if (echo.stockpile) {
    echo.stockpile.wood = Math.max(0, Math.round(echo.stockpile.wood || 0));
    echo.stockpile.steel = Math.max(0, Math.round(echo.stockpile.steel || 0));
    echo.stockpile.stone = Math.max(0, Math.round(echo.stockpile.stone || 0));
    echo.stockpile.meal = Math.max(0, Math.round(echo.stockpile.meal || 0));
    echo.stockpile.medicine = Math.max(0, Math.round(echo.stockpile.medicine || 0));
    echo.stockpile.silver = Math.max(0, Math.round(echo.stockpile.silver || 0));
    return echo.stockpile;
  }
  // Cleanly migrate legacy saves missing a stockpile snapshot using modest wealth-derived reserves
  const isEmptyAbandoned = (echo.status === 'abandoned' || echo.population <= 0) && Boolean(echo.salvaged);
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
  return echo.stockpile;
}

export function formatStockpileSummary(sp: EchoColonyStockpile): string {
  const parts: string[] = [];
  if (sp.wood > 0) parts.push(`${sp.wood} Wood`);
  if (sp.steel > 0) parts.push(`${sp.steel} Steel`);
  if (sp.stone > 0) parts.push(`${sp.stone} Stone`);
  if (sp.meal > 0) parts.push(`${sp.meal} Meals`);
  if (sp.medicine > 0) parts.push(`${sp.medicine} Medicine`);
  if (sp.silver > 0) parts.push(`${sp.silver} Silver`);
  return parts.length > 0 ? parts.join(', ') : 'Empty storerooms (0 supplies)';
}

export function findEchoForNode(
  state: GameState,
  node: Pick<WorldNode, 'id' | 'name'>
): EchoColonyRecord | undefined {
  const echos = state.echoColonies ?? [];
  return echos.find(
    (e) =>
      `node_${e.id}` === node.id ||
      `node_echo_${e.id}` === node.id ||
      e.name === node.name ||
      `${e.name} (Your Legacy)` === node.name ||
      `${e.name} (Abandoned Outpost)` === node.name ||
      node.name.startsWith(`${e.name} (`)
  );
}

function findFactionForEcho(
  state: GameState,
  echo: EchoColonyRecord
): FactionState | undefined {
  const factions = state.factions ?? [];
  return factions.find(
    (f) =>
      f.id === `echo_${echo.id}` ||
      f.id === echo.id ||
      (Boolean(f.isEchoColony) && (f.name === echo.name || f.name.startsWith(`${echo.name} (`)))
  );
}

function getPrimaryRoleLabel(pawn: Pawn): string {
  const skillRoles: Array<[keyof Pawn['skills'], string]> = [
    ['shooting', 'Guard'],
    ['melee', 'Brawler'],
    ['construction', 'Builder'],
    ['mining', 'Miner'],
    ['growing', 'Farmer'],
    ['cooking', 'Cook'],
    ['medical', 'Medic'],
    ['intellectual', 'Scholar'],
  ];
  let bestLabel = 'Settler';
  let bestVal = -1;
  for (const [key, label] of skillRoles) {
    const val = pawn.skills[key] ?? 0;
    if (val > bestVal) {
      bestVal = val;
      bestLabel = label;
    }
  }
  return bestLabel;
}

function echoDayHash(id: string, day: number): number {
  let hash = day * 37 + 17;
  for (let i = 0; i < id.length; i++) {
    hash = (hash * 31 + id.charCodeAt(i)) % 10000;
  }
  return Math.abs(hash) % 100;
}

function syncEchoColonyWorldLinks(state: GameState, echo: EchoColonyRecord) {
  const isAbandoned = echo.status === 'abandoned' || echo.population <= 0;
  const isDepleted = isAbandoned && Boolean(echo.salvaged);

  const faction = findFactionForEcho(state, echo);
  if (faction) {
    faction.name = isAbandoned ? `${echo.name} (Abandoned Outpost)` : `${echo.name} (Legacy)`;
    faction.color = isAbandoned ? '#94a3b8' : '#34d399';
    faction.goodwill = isAbandoned ? 0 : Math.max(-100, Math.min(100, Math.round(echo.goodwill)));
    faction.strength = isAbandoned ? 0 : Math.max(2, Math.min(10, Math.round(echo.population * 1.1)));
    faction.description = isAbandoned
      ? `Your archived outpost from Day ${echo.dayFounded}–${echo.dayArchived} (${echo.biome}). Uninhabited ghost settlement.`
      : `Autonomous Echo Colony (${echo.biome}). Led by ${echo.leaderName ?? 'Settlers'} · ${echo.population} pop · ${echo.status === 'struggling' ? 'Struggling' : 'Thriving'}.`;
  }

  const node = state.worldNodes?.find(
    (n) =>
      n.kind === 'echo_city' &&
      (`node_${echo.id}` === n.id ||
        `node_echo_${echo.id}` === n.id ||
        n.name === echo.name ||
        n.name.startsWith(`${echo.name} (`))
  );
  if (node) {
    node.name = isAbandoned ? `${echo.name} (Abandoned Outpost)` : `${echo.name} (Your Legacy)`;
    if (isDepleted) {
      node.resolved = true;
      node.clueText = `Empty ruins of ${echo.name}. All leftover supplies have already been salvaged.`;
      node.rewardSummary = 'Site depleted — nothing remains to recover.';
    } else if (isAbandoned) {
      node.clueText = `Silent abandoned outpost (${echo.biome}). No colonists remain — leftover storeroom supplies may still be salvaged.`;
      node.rewardSummary = 'Salvage real leftover storeroom stockpile or raise a Frontier Monument';
    } else {
      node.clueText = `Autonomous settlement led by ${echo.leaderName ?? 'Settlers'} (${echo.population} citizens · ${echo.status === 'struggling' ? 'Struggling' : 'Thriving'} · Goodwill ${echo.goodwill >= 0 ? '+' : ''}${echo.goodwill}).`;
      node.rewardSummary = 'Real Surplus Aid (4d cooldown), Fair Barter, or Diplomatic Alliance';
    }
  }
}

export function createInitialFactions(echoColonies?: EchoColonyRecord[]): FactionState[] {
  const base: FactionState[] = [
    {
      id: 'outlander_union',
      name: 'Outlander Union',
      kind: 'outlander',
      color: '#38bdf8',
      goodwill: 15,
      strength: 5,
      description: 'Independent Drift-7 homesteads. Friendly travelers & trade partners.',
    },
    {
      id: 'starfarer_guild',
      name: 'Starfarer Guild',
      kind: 'guild',
      color: '#eab308',
      goodwill: 22,
      strength: 7,
      description: 'Wealthy Coreworld caravan merchants dealing in steel, medicine & lost tech.',
    },
    {
      id: 'bloodclaw_pirates',
      name: 'Bloodclaw Raiders',
      kind: 'pirate',
      color: '#ef4444',
      goodwill: -65,
      strength: 6,
      description: 'Ruthless adaptive raiders who scout defenses and demand silver tribute.',
    },
    {
      id: 'mechanoid_hive',
      name: 'Drift Automatons',
      kind: 'mech',
      color: '#a855f7',
      goodwill: -100,
      strength: 9,
      description: 'Ancient autonomous Drift-7 warframes awakened by radio relays and orbital reactors.',
    },
  ];
  if (echoColonies && echoColonies.length > 0) {
    for (const ec of echoColonies) {
      const isAbandoned = ec.status === 'abandoned' || ec.population <= 0;
      base.push({
        id: `echo_${ec.id}`,
        name: isAbandoned ? `${ec.name} (Abandoned Outpost)` : `${ec.name} (Legacy)`,
        kind: 'echo_colony',
        color: isAbandoned ? '#94a3b8' : '#34d399',
        goodwill: isAbandoned ? 0 : ec.goodwill,
        strength: isAbandoned ? 0 : Math.max(2, Math.min(10, Math.round(ec.population * 1.1))),
        description: isAbandoned
          ? `Your archived outpost from Day ${ec.dayFounded}–${ec.dayArchived} (${ec.biome}). Uninhabited ghost settlement.`
          : `Autonomous Echo Colony from Day ${ec.dayFounded}–${ec.dayArchived} (${ec.biome}). Led by ${ec.leaderName ?? 'Settlers'} (${ec.population} pop · ${ec.status === 'struggling' ? 'Struggling' : 'Thriving'}).`,
        isEchoColony: true,
      });
    }
  }
  return base;
}

export function createWorldNodes(echoColonies?: EchoColonyRecord[]): WorldNode[] {
  const nodes: WorldNode[] = [
    {
      id: 'node_signal_404',
      name: 'Signal 404 Crater',
      kind: 'signal',
      x: 24,
      y: 26,
      distanceDays: 1,
      risk: 'low',
      mysteryStage: 0,
      clueText: 'A looping distress beacon pulses every dusk from an impact crater north-west.',
      discovered: true,
      resolved: false,
      rewardSummary: 'Steel, Silver, Field Cache or coordinates to Buried Bunker Delta-7',
      nextNodeId: 'node_bunker_d7',
    },
    {
      id: 'node_bunker_d7',
      name: 'Buried Bunker Delta-7',
      kind: 'bunker',
      x: 52,
      y: 18,
      distanceDays: 2,
      risk: 'medium',
      mysteryStage: 0,
      clueText: 'Sealed blast doors stamped with pre-collapse Starfarer insignia and active sentry turrets.',
      discovered: false,
      resolved: false,
      rewardSummary: 'Shooting (Ranged vs Sentries), IFF Hacking (+36 Tech RP + Meds), or Decoy Distraction (Steel + Meds) & Orbital Vault key',
      nextNodeId: 'node_ancient_vault',
    },
    {
      id: 'node_ancient_vault',
      name: 'Archon Orbital Vault',
      kind: 'shipwreck',
      x: 82,
      y: 22,
      distanceDays: 2,
      risk: 'high',
      mysteryStage: 0,
      clueText: 'A fractured ark-ship core defended by automated perimeter turrets and dormant Drift-7 relays.',
      discovered: false,
      resolved: false,
      rewardSummary: 'Shooting (Ranged Req: Bolt Rifle, +145 Silver, +38 Tech RP), IFF Hacking (+36 Tech RP, +95 Silver), or Decoy Distraction (+55 Steel, +85 Silver)',
    },
    {
      id: 'node_dead_town',
      name: 'Ashen Crossing (Ruins)',
      kind: 'ruined_city',
      x: 34,
      y: 66,
      distanceDays: 1,
      risk: 'low',
      mysteryStage: 0,
      clueText: 'An abandoned Drift-7 market town overgrown with wild rice and salvage.',
      discovered: true,
      resolved: false,
      rewardSummary: 'Meals, Wood, Steel & sealed vault salvage',
    },
    {
      id: 'node_smuggler_cove',
      name: 'Black-Market Relay',
      kind: 'smuggler',
      x: 74,
      y: 58,
      distanceDays: 1,
      risk: 'medium',
      mysteryStage: 0,
      clueText: 'Unlicensed trade relay dealing in Coreworld medicine & frontier rifles.',
      discovered: true,
      resolved: false,
      rewardSummary: 'Heavy SMG, Medicine stash or Starfarer supply line',
    },
    {
      id: 'node_shrine',
      name: 'Whispering Monolith',
      kind: 'shrine',
      x: 18,
      y: 78,
      distanceDays: 1,
      risk: 'low',
      mysteryStage: 0,
      clueText: 'An ancient stone obelisk that inspires clarity in visiting colonists.',
      discovered: true,
      resolved: false,
      rewardSummary: '+45 Research RP, Pilgrim Cache or colony-wide Inspiration boost',
    },
    {
      id: 'node_pirate_camp',
      name: 'Bloodclaw Staging Camp',
      kind: 'pirate_camp',
      x: 86,
      y: 78,
      distanceDays: 2,
      risk: 'high',
      mysteryStage: 0,
      clueText: 'Raider outpost hoarding stolen silver and weapons. Striking it delays raids!',
      discovered: true,
      resolved: false,
      rewardSummary: '+185 Silver, Bolt Rifle, +25 Union Goodwill & reduced raid pressure',
    },
    ...createWave13MysteryChainNodes(),
  ];
  if (echoColonies && echoColonies.length > 0) {
    echoColonies.forEach((ec, i) => {
      const isAbandoned = ec.status === 'abandoned' || ec.population <= 0;
      const isDepleted = isAbandoned && Boolean(ec.salvaged);
      nodes.push({
        id: `node_${ec.id}`,
        name: isAbandoned ? `${ec.name} (Abandoned Outpost)` : `${ec.name} (Your Legacy)`,
        kind: 'echo_city',
        x: 48 + (i % 3) * 14,
        y: 80 - Math.floor(i / 3) * 12,
        distanceDays: 1,
        risk: 'low',
        mysteryStage: isDepleted ? 2 : 0,
        clueText: isAbandoned
          ? isDepleted
            ? `Empty ruins of ${ec.name}. All leftover supplies have already been salvaged.`
            : `Silent abandoned outpost (${ec.biome}). No colonists remain — leftover storeroom supplies may still be salvaged.`
          : `Autonomous settlement led by ${ec.leaderName ?? 'Settlers'} (${ec.population} citizens · ${ec.status === 'struggling' ? 'Struggling' : 'Thriving'}).`,
        discovered: true,
        resolved: isDepleted,
        rewardSummary: isAbandoned
          ? isDepleted
            ? 'Site depleted — nothing remains to recover.'
            : 'Salvage real leftover storeroom stockpile or raise a Frontier Monument'
          : 'Real Surplus Aid (4d cooldown), Fair Barter, or Diplomatic Alliance',
      });
    });
  }
  return nodes;
}

function createWave13MysteryChainNodes(): WorldNode[] {
  return [
    {
      id: 'node_sunken_observatory',
      name: 'Sunken Observatory',
      kind: 'shrine',
      x: 16,
      y: 42,
      distanceDays: 1,
      risk: 'low',
      mysteryStage: 0,
      clueText: 'A flooded pre-collapse dome with a half-submerged star-tracker pulsing faint telemetry.',
      discovered: false,
      resolved: false,
      rewardSummary: 'Star-Chart Telemetry (+22 Tech RP), Steel & Silver salvage & Orbital Archive coordinates',
      nextNodeId: 'node_orbital_archive',
    },
    {
      id: 'node_orbital_archive',
      name: 'Orbital Archive Spire',
      kind: 'bunker',
      x: 62,
      y: 12,
      distanceDays: 2,
      risk: 'high',
      mysteryStage: 0,
      clueText: 'A fractured orbital telemetry spire behind active laser baffles, holding rare starship & electricity archives.',
      discovered: false,
      resolved: false,
      rewardSummary: 'Rare Starship/Electricity Tech RP (+42 RP) + Steel & Silver salvage packed for return',
    },
    {
      id: 'node_abandoned_sanatorium',
      name: 'Abandoned Sanatorium',
      kind: 'ruined_city',
      x: 42,
      y: 40,
      distanceDays: 1,
      risk: 'medium',
      mysteryStage: 0,
      clueText: 'A mist-shrouded ridge clinic whose quarantine shutters still hum above sealed apothecary vaults.',
      discovered: false,
      resolved: false,
      rewardSummary: 'Apothecary Records (+18 Herbalism/Med RP), Medicine, Meals & Cryo-Conservatory coordinates',
      nextNodeId: 'node_cryo_conservatory',
    },
    {
      id: 'node_cryo_conservatory',
      name: 'Cryo-Conservatory Vault',
      kind: 'bunker',
      x: 88,
      y: 42,
      distanceDays: 2,
      risk: 'medium',
      mysteryStage: 0,
      clueText: 'A frost-sealed alpine seedbank and cryo-dispensary holding sterile botanical cultures and preserved rations.',
      discovered: false,
      resolved: false,
      rewardSummary: 'Herbalism/Medicine Tech RP (+38 RP) + Medicine & Preserved Meals packed for return',
    },
  ];
}

function ensureWave13MysteryNodes(state: GameState): void {
  if (!state.worldNodes) {
    state.worldNodes = createWorldNodes(state.echoColonies);
    return;
  }
  const existingIds = new Set(state.worldNodes.map((n) => n.id));
  for (const node of createWave13MysteryChainNodes()) {
    if (!existingIds.has(node.id)) {
      state.worldNodes.push(node);
    }
  }
}

function isFirstLightActivelyGating(state: GameState): boolean {
  const fl = state.firstLight;
  return Boolean(
    fl &&
      fl.enabled &&
      fl.stage !== 'aftermath_open' &&
      fl.stage !== 'skipped'
  );
}

function stepMysteryChainDiscoveries(
  state: GameState,
  pushAlertFn?: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger',
    fx?: number,
    fy?: number
  ) => void,
  rumorSource?: string
): void {
  ensureWave13MysteryNodes(state);
  if (isFirstLightActivelyGating(state)) return;

  if (state.day >= 5) {
    const obs = state.worldNodes?.find((n) => n.id === 'node_sunken_observatory');
    if (obs && !obs.discovered && !obs.resolved) {
      obs.discovered = true;
      const line = rumorSource
        ? `Day ${state.day}: [Inn Intel] ${rumorSource} shared star-tracker bearings to the Sunken Observatory!`
        : `Day ${state.day}: [Mystery Lead] Faint star-tracker pulses triangulated to the Sunken Observatory.`;
      pushInnWorldNews(state, line);
      if (pushAlertFn) {
        pushAlertFn(
          state,
          'Mystery Lead: Sunken Observatory',
          rumorSource
            ? `${rumorSource} revealed the Sunken Observatory on the World Map — dispatch scouts to trace its orbital coordinates.`
            : 'Telescopic telemetry revealed the Sunken Observatory on the World Map — dispatch scouts to trace its orbital coordinates.',
          'info'
        );
      }
    }
  }

  if (state.day >= 6) {
    const san = state.worldNodes?.find((n) => n.id === 'node_abandoned_sanatorium');
    if (san && !san.discovered && !san.resolved) {
      san.discovered = true;
      const line = rumorSource
        ? `Day ${state.day}: [Inn Intel] ${rumorSource} passed along ridge coordinates to the Abandoned Sanatorium!`
        : `Day ${state.day}: [Mystery Lead] Frontier relay chatter pinpointed the Abandoned Sanatorium along the ridge.`;
      pushInnWorldNews(state, line);
      if (pushAlertFn) {
        pushAlertFn(
          state,
          'Mystery Lead: Abandoned Sanatorium',
          rumorSource
            ? `${rumorSource} uncovered the Abandoned Sanatorium on the World Map — send scouts to recover its cold-storage manifest.`
            : 'Frontier signal intercepts uncovered the Abandoned Sanatorium — send scouts to recover its cold-storage manifest.',
          'info'
        );
      }
    }
  }
}

export function getSeasonForDay(day: number): { season: SeasonType; year: number } {
  const zeroDay = Math.max(0, day - 1);
  const seasonIdx = Math.floor(zeroDay / DAYS_PER_SEASON) % 4;
  const year = Math.floor(zeroDay / (DAYS_PER_SEASON * 4)) + 1;
  const seasons: SeasonType[] = ['spring', 'summer', 'autumn', 'winter'];
  return { season: seasons[seasonIdx], year };
}

export function adjustFactionGoodwill(
  state: GameState,
  factionId: FactionId | undefined,
  delta: number
): FactionState | null {
  if (!factionId || !state.factions) return null;
  const f = state.factions.find((x) => x.id === factionId);
  if (!f) return null;
  f.goodwill = Math.max(-100, Math.min(100, Math.round(f.goodwill + delta)));
  return f;
}

export function captureTimelapseFrame(state: GameState) {
  if (!state.timelapseFrames) state.timelapseFrames = [];
  // Downsample 54x36 -> 27x18 compact single-char grid (486 bytes/day!)
  const w2 = Math.floor(state.width / 2);
  const h2 = Math.floor(state.height / 2);
  let cells = '';
  for (let y = 0; y < h2; y++) {
    for (let x = 0; x < w2; x++) {
      const t = state.tiles[y * 2]?.[x * 2];
      if (!t) {
        cells += 'g';
        continue;
      }
      if (t.structure) {
        const st = t.structure.type;
        if (st === 'wood_wall' || st === 'door') cells += 'W';
        else if (st === 'stone_wall') cells += 'S';
        else if (st === 'solar_panel' || st === 'battery' || st === 'turret') cells += 'E';
        else if (st === 'ship_reactor') cells += 'R';
        else cells += 'B';
      } else if (t.zone === 'grow') {
        cells += 'C';
      } else if (t.terrain === 'water') {
        cells += 'w';
      } else if (t.terrain === 'wood_floor' || t.terrain === 'stone_floor') {
        cells += 'f';
      } else if (t.natural === 'tree') {
        cells += 't';
      } else if (t.natural === 'rock' || t.natural === 'steel_ore') {
        cells += 'r';
      } else {
        cells += 'g';
      }
    }
  }
  state.timelapseFrames.push({ day: state.day, cells });
  if (state.timelapseFrames.length > 45) {
    state.timelapseFrames.shift();
  }
}

export function stepLivingWorldDay(
  state: GameState,
  pushAlertFn: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger',
    fx?: number,
    fy?: number
  ) => void
) {
  if (!state.factions) state.factions = createInitialFactions(state.echoColonies);
  if (!state.worldNodes) state.worldNodes = createWorldNodes(state.echoColonies);
  if (!state.worldNews) state.worldNews = [];
  if (!state.marketMultipliers) state.marketMultipliers = {};

  // Synchronize persistent World Day calendar (RF-026)
  syncWorldDay(state);

  // Update Season & Year
  const prevSeason = state.season ?? 'spring';
  const { season, year } = getSeasonForDay(state.day);
  state.season = season;
  state.year = year;

  if (season !== prevSeason) {
    const seasonTips: Record<SeasonType, string> = {
      spring: 'Spring thaw! Crops grow at full speed and caravans resume.',
      summer: 'Summer heat! Watch for Heatwaves and stock a Cooler to stop spoilage.',
      autumn: 'Autumn harvest! Stockpile Meals & build a Heater before Winter.',
      winter: 'Winter freeze! Outdoor crops halt — keep Heaters & Campfires lit!',
    };
    pushAlertFn(
      state,
      `Season Changed: ${season.toUpperCase()} (Year ${year})`,
      seasonTips[season],
      season === 'winter' ? 'warn' : 'info'
    );
  }

  // Daily Time-Lapse snapshot
  captureTimelapseFrame(state);

  // Advance Owed Life vertical slice arc if bonded
  maybeAdvanceOwedLifeArc(state, pushAlertFn);

  // Wave 17 Track 3: Deterministic Regional Supply/Demand Market Shifts (cycles every 5-7 days)
  stepRegionalMarketCycle(state);

  // Advance autonomous Echo Colonies once per day (idempotent per day)
  tickEchoColonies(state);

  // Evolve visited sites after quiet seasons on persistent World Day (RF-038)
  stepWorldSiteEvolution(state);

  // Wave 8 (W8-E) + Wave 11 + Wave 13 + Wave 17 + Wave 19: Living histfigs, frontline faction events, Frontier Inn, commissions, artisan guild contracts, demands, mysteries & safe Autopilot scouting
  stepDynamicHistfigsDay(state);
  stepWorldFrontlineEvents(state);
  stepFrontierInnDay(state, pushAlertFn);
  stepFactionCommissionsDay(state);
  stepArtisanContractsDay(state);
  stepDiplomaticDemandsDay(state);
  stepMysteryChainDiscoveries(state, pushAlertFn);
  stepAutonomousScouting(state, pushAlertFn);
  if (livingWorldDailyHooks) {
    for (const hook of livingWorldDailyHooks.values()) {
      hook(state);
    }
  }

  // Echo Colony friendly supply drop ONLY from thriving, living, allied Echo Colonies with real surplus!
  if (state.day % 3 === 0 && state.echoColonies && state.echoColonies.length > 0) {
    const donor = state.echoColonies.find((ec) => {
      if (ec.status === 'abandoned' || ec.population <= 0 || ec.status === 'struggling') return false;
      if (ec.goodwill < 35) return false;
      const edicts = (ec.edicts ?? []) as string[];
      if (edicts.includes('martial_law') && ec.goodwill < 50) return false;
      if (getEchoAidCooldownStatus(state, ec).onCooldown) return false;
      const sp = ensureEchoStockpile(ec);
      return sp.silver >= 50 || (sp.meal >= ec.population * 3 + 3 && sp.steel >= 15);
    });
    if (donor) {
      const sp = ensureEchoStockpile(donor);
      const sendSilver = sp.silver >= 50 ? Math.min(35, Math.floor(sp.silver * 0.2)) : 0;
      const sendMeal =
        sp.meal >= donor.population * 3 + 2
          ? Math.min(3, Math.floor((sp.meal - donor.population * 2) * 0.25))
          : 0;
      if (sendSilver > 0 || sendMeal > 0) {
        sp.silver -= sendSilver;
        sp.meal -= sendMeal;
        donor.lastAidDay = state.day;
        (donor as EchoColonyRecordWithCalendar).lastAidWorldDay = getWorldDay(state);
        state.resources.silver += sendSilver;
        state.resources.meal += sendMeal;
        const sentParts: string[] = [];
        if (sendSilver > 0) sentParts.push(`+${sendSilver} Silver`);
        if (sendMeal > 0) sentParts.push(`+${sendMeal} Meals`);
        const deductParts: string[] = [];
        if (sendSilver > 0) deductParts.push(`-${sendSilver} Silver`);
        if (sendMeal > 0) deductParts.push(`-${sendMeal} Meals`);
        pushEchoChronicle(
          donor,
          `Day ${state.day}: ${donor.leaderName ?? donor.name} dispatched allied supply pod (${deductParts.join(', ')} from storeroom) to ${state.colonyName}.`
        );
        syncEchoColonyWorldLinks(state, donor);
        pushAlertFn(
          state,
          `Supply Pod from ${donor.name}!`,
          `${donor.leaderName ?? donor.name} sent ${sentParts.join(' & ')} from their real surplus to support ${state.colonyName}!`,
          'good'
        );
      }
    }
  }

  // Mayor Election once colony hits 4+ colonists
  const colonists = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
  );
  const outcome = reviewMandate(state);
  if (outcome) pushAlertFn(state, 'Mayor’s pledge', outcome, 'info');
  const best = electMayor(state, colonists);
  if (best) {
    pushAlertFn(
      state,
      `Colony Mayor Elected: ${best.name}!`,
      `Colonists elected ${best.name} as Mayor! Open Colony → Politics to enact Frontier Edicts.`,
      'good',
      best.x,
      best.y
    );
  }

  // Proactive Colonist Suggestion ("Boss, I have an idea!")
  if (!state.pendingSuggestion && !councilBusy(state) && colonists.length >= 2) {
    const thinker = [...colonists].sort((a, b) => b.skills.intellectual - a.skills.intellectual)[0];
    const hasHeater = state.tiles.some((r) => r.some((t) => t.structure?.type === 'heater'));
    const hasCooler = state.tiles.some((r) => r.some((t) => t.structure?.type === 'cooler'));
    const hasDesk = state.autonomy?.projects.some(p => p.goal === 'desk') ||
      state.tiles.some((r) => r.some((t) => t.structure?.type === 'research_bench' || t.blueprint?.structure === 'research_bench'));
    if (!hasDesk && state.day >= 2 && !needsWarmShelter(state)) {
      state.pendingSuggestion = {
        id: uid('sug'),
        pawnId: thinker.id,
        pawnName: thinker.name,
        text: `"Boss, if we build a Research Desk now, I can unlock Solar & Batteries!"`,
        actionKind: 'build_desk',
        createdAt: state.gameTime,
      };
    } else if ((season === 'autumn' || season === 'winter') && state.research.unlocked.electricity && !hasHeater) {
      state.pendingSuggestion = {
        id: uid('sug'),
        pawnId: thinker.id,
        pawnName: thinker.name,
        text: `"Winter chill is coming — should we place an Electric Heater inside our rooms?"`,
        actionKind: 'build_heater',
        createdAt: state.gameTime,
      };
    } else if ((season === 'summer' || (state.foodWatch?.lastLoss??-Infinity)>state.gameTime-SECONDS_PER_DAY)
        && state.research.unlocked.electricity && !hasCooler && !state.tiles.some(row=>row.some(t=>t.blueprint?.structure==='cooler'))) {
      state.pendingSuggestion = {
        id: uid('sug'),
        pawnId: thinker.id,
        pawnName: thinker.name,
        text: (state.foodWatch?.lastLoss??-Infinity)>state.gameTime-SECONDS_PER_DAY?
          'We lost food to spoilage. Can we build a cooler? It needs 110 W.' :
          'Could we keep food fresh through the summer with a Freezer Cooler?',
        actionKind: 'build_cooler',
        createdAt: state.gameTime,
      };
    } else if (state.resources.meal < colonists.length * 2) {
      state.pendingSuggestion = {
        id: uid('sug'),
        pawnId: thinker.id,
        pawnName: thinker.name,
        text: `"Meals are running thin — let's expand our Rice Farm zone!"`,
        actionKind: 'expand_farm',
        createdAt: state.gameTime,
      };
    }
  }
}

export function tickEchoColonies(state: GameState): void {
  const echos = state.echoColonies ?? [];
  if (echos.length === 0) return;

  for (const echo of echos) {
    if (echo.lastSimulatedDay === state.day) continue;
    echo.lastSimulatedDay = state.day;

    const sp = ensureEchoStockpile(echo);
    if (!echo.chronicle) echo.chronicle = [];
    if (!echo.edicts) echo.edicts = [];

    // Branch A: Abandoned ghost outpost
    if (echo.status === 'abandoned' || echo.population <= 0) {
      echo.population = 0;
      echo.status = 'abandoned';
      echo.leaderName = null;
      echo.leaderTrait = undefined;
      echo.goodwill = 0;
      echo.legacyBonus = 'Abandoned Outpost (Leftover Stockpile Only)';

      const roll = echoDayHash(echo.id, state.day);
      if (!echo.salvaged && sp.meal > 0 && roll < 22) {
        sp.meal = Math.max(0, sp.meal - 1);
        pushEchoChronicle(
          echo,
          `Day ${state.day}: Weather and wandering scavengers claimed 1 leftover meal from the silent storeroom.`
        );
      }

      syncEchoColonyWorldLinks(state, echo);
      continue;
    }

    // Branch B: Living autonomous Echo Colony
    const edictNames = echo.edicts as string[];
    const hasRationing = edictNames.includes('rationing');
    const hasGenerousRations = edictNames.includes('generous_rations');
    const hasOvertime = edictNames.includes('overtime');
    const hasMartialLaw = edictNames.includes('martial_law');
    const hasFreeMarket = edictNames.includes('free_market') || edictNames.includes('open_hospitality');
    const hasFestivals = edictNames.includes('festivals');

    // Ensure living roster exists for leadership succession on legacy saves
    if (!echo.remainingRoster || echo.remainingRoster.length === 0) {
      const roles = ['Builder', 'Farmer', 'Guard', 'Medic', 'Miner', 'Cook'];
      echo.remainingRoster = [];
      for (let i = 0; i < Math.min(12, echo.population); i++) {
        const name =
          i === 0 && echo.leaderName
            ? echo.leaderName
            : COLONIST_FIRST_NAMES[(i * 7 + echo.name.length) % COLONIST_FIRST_NAMES.length];
        const trait = TRAIT_POOL[(i * 3 + echo.name.length) % TRAIT_POOL.length]?.name ?? 'Steady';
        echo.remainingRoster.push({ name, trait, role: roles[i % roles.length] });
      }
    }
    if (!echo.leaderName) {
      echo.leaderName = echo.remainingRoster[0]?.name ?? 'Settlement Elder';
      echo.leaderTrait = echo.remainingRoster[0]?.trait;
    }

    const pop = echo.population;

    // 1. Daily food production vs consumption based on biome & edicts
    const biomeFoodRate = echo.biome === 'temperate' ? 2.4 : echo.biome === 'desert' ? 1.8 : 1.5;
    const foodProduced = Math.round(pop * biomeFoodRate);
    const eatRate = hasRationing ? 1.2 : hasGenerousRations ? 2.1 : 1.8;
    const foodConsumed = Math.round(pop * eatRate);
    sp.meal = Math.max(0, Math.min(120, sp.meal + foodProduced - foodConsumed));

    // 2. Daily wood / steel / silver real production
    const thrivingFactor = echo.status === 'struggling' ? 0.5 : 1;
    const overtimeMult = hasOvertime ? 1.3 : 1;
    sp.steel = Math.min(999, sp.steel + Math.round(pop * 2 * thrivingFactor * overtimeMult));
    sp.wood = Math.min(999, sp.wood + Math.round(pop * 3 * thrivingFactor * overtimeMult));
    sp.silver = Math.min(
      2500,
      sp.silver + Math.round(pop * 4 * thrivingFactor) + (hasFreeMarket ? 6 : 0)
    );
    if (echo.status !== 'struggling' && state.day % 2 === 0) {
      sp.stone = Math.min(999, sp.stone + Math.max(2, Math.round(pop * 1.2)));
    }
    if (echo.status !== 'struggling' && state.day % 3 === 0) {
      sp.medicine = Math.min(40, sp.medicine + 1);
    }

    // 3. Edict goodwill effects
    let gwDelta = 0;
    if (hasRationing) gwDelta -= 1;
    if (hasOvertime) gwDelta -= 1;
    if (hasMartialLaw) gwDelta -= 2;
    if (hasGenerousRations || hasFreeMarket) gwDelta += 1;
    if (hasFestivals) gwDelta += 2;
    echo.goodwill = Math.max(-100, Math.min(100, Math.round(echo.goodwill + gwDelta)));

    // 4. Deterministic-feeling periodic autonomous events every 3-5 days
    const hash = echoDayHash(echo.id, state.day);
    const cadence = 3 + (echo.name.length % 3); // 3, 4, or 5 days
    if (state.day >= 2 && (state.day + echo.name.length) % cadence === 0) {
      if (hash < 38 && (sp.wood >= 25 || sp.steel >= 18)) {
        // Trade caravan visits: converts real surplus wood/steel into real silver
        const soldWood = sp.wood >= 25 ? Math.min(35, Math.floor(sp.wood * 0.3)) : 0;
        const soldSteel = sp.steel >= 18 ? Math.min(20, Math.floor(sp.steel * 0.25)) : 0;
        const earnedSilver = soldWood * 2 + soldSteel * 4;
        if (earnedSilver > 0) {
          sp.wood -= soldWood;
          sp.steel -= soldSteel;
          sp.silver = Math.min(2500, sp.silver + earnedSilver);
          const goods: string[] = [];
          if (soldWood > 0) goods.push(`${soldWood} Wood`);
          if (soldSteel > 0) goods.push(`${soldSteel} Steel`);
          pushEchoChronicle(
            echo,
            `Day ${state.day}: Trade caravan bought ${goods.join(' & ')} for +${earnedSilver} Silver.`
          );
        }
      } else if (hash < 72) {
        // Raider skirmish! Martial law or steel defenses reduce losses; struggling settlements risk casualties & leadership succession
        const wellDefended = hasMartialLaw || sp.steel >= 55;
        const steelLost = Math.min(sp.steel, wellDefended ? 10 : 18);
        const medLost = Math.min(sp.medicine, wellDefended ? 1 : 2);
        sp.steel -= steelLost;
        sp.medicine -= medLost;

        const suffersCasualty =
          !wellDefended && (echo.status === 'struggling' || sp.meal < pop * 2 || hash >= 58);

        if (suffersCasualty) {
          echo.population = Math.max(0, echo.population - 1);
          const leaderHit = echo.population === 0 || hash % 3 === 0;
          let fallenName = 'a defender';
          if (echo.remainingRoster.length > 0) {
            const fallenIdx = leaderHit
              ? Math.max(
                  0,
                  echo.remainingRoster.findIndex((r) => r.name === echo.leaderName)
                )
              : echo.remainingRoster.length - 1;
            const [fallen] = echo.remainingRoster.splice(fallenIdx, 1);
            fallenName = fallen?.name ?? fallenName;
          }

          if (echo.population <= 0) {
            echo.population = 0;
            echo.remainingRoster = [];
            echo.leaderName = null;
            echo.leaderTrait = undefined;
            echo.status = 'abandoned';
            echo.goodwill = 0;
            echo.salvaged = false;
            echo.legacyBonus = 'Abandoned Outpost (Leftover Stockpile Only)';
            pushEchoChronicle(
              echo,
              `Day ${state.day}: Raider assault claimed ${fallenName}, the last defender. ${echo.name} fell silent and is now abandoned.`
            );
          } else if (fallenName === echo.leaderName || leaderHit) {
            const successor = echo.remainingRoster[0];
            echo.leaderName = successor?.name ?? 'Council Elder';
            echo.leaderTrait = successor?.trait;
            pushEchoChronicle(
              echo,
              `Day ${state.day}: Leader ${fallenName} fell in a raider skirmish (-${steelLost} Steel). ${echo.leaderName} assumed leadership (${echo.population} settlers remain).`
            );
          } else {
            pushEchoChronicle(
              echo,
              `Day ${state.day}: Raider skirmish cost ${fallenName} and ${steelLost} Steel (${echo.population} settlers remain).`
            );
          }
        } else {
          pushEchoChronicle(
            echo,
            `Day ${state.day}: ${hasMartialLaw ? 'Frontier Militia' : 'Settler guards'} repelled a raider probe (-${steelLost} Steel${medLost > 0 ? `, -${medLost} Med` : ''}).`
          );
        }
      } else if (echo.status === 'thriving' && sp.meal >= echo.population * 4 && echo.population < 12) {
        // Thriving settlement attracts a new wanderer (never duplicating active colony identities)
        const existingNames = new Set([
          ...echo.remainingRoster.map((r) => r.name),
          ...state.pawns
            .filter((p) => p.faction === 'colony' && !p.dead)
            .map((p) => p.name),
        ]);
        const freeNames = COLONIST_FIRST_NAMES.filter((n) => !existingNames.has(n));
        const newName =
          freeNames.length > 0
            ? freeNames[hash % freeNames.length]
            : `Settler-${state.day}`;
        const pickedTrait = TRAIT_POOL[hash % TRAIT_POOL.length]?.name ?? 'Hardy';
        const roles = ['Farmer', 'Builder', 'Guard', 'Medic', 'Miner', 'Scholar'];
        const pickedRole = roles[hash % roles.length];
        echo.population += 1;
        echo.remainingRoster.push({ name: newName, trait: pickedTrait, role: pickedRole });
        if (echo.remainingRoster.length > 12) echo.remainingRoster = echo.remainingRoster.slice(0, 12);
        pushEchoChronicle(
          echo,
          `Day ${state.day}: Wanderer ${newName} (${pickedTrait} ${pickedRole}) joined ${echo.name} (pop ${echo.population}).`
        );
      }
    }

    // 5. Recompute status, wealth, and sync factions/nodes
    if (echo.population <= 0) {
      echo.population = 0;
      echo.status = 'abandoned';
      echo.leaderName = null;
      echo.leaderTrait = undefined;
      echo.goodwill = 0;
      echo.legacyBonus = 'Abandoned Outpost (Leftover Stockpile Only)';
    } else {
      echo.status =
        sp.meal >= echo.population * 2 && (sp.steel >= 15 || sp.silver >= 40)
          ? 'thriving'
          : 'struggling';
      echo.wealth = Math.round(
        sp.wood * 2 +
          sp.steel * 6 +
          sp.stone * 3 +
          sp.meal * 8 +
          sp.medicine * 22 +
          sp.silver +
          echo.population * 120
      );
      echo.legacyBonus =
        echo.status === 'thriving'
          ? 'Autonomous Echo Ally · Surplus Aid & Trade'
          : 'Struggling Outpost · Rationing Supplies';
    }

    syncEchoColonyWorldLinks(state, echo);
  }
}

export function launchExpedition(
  state: GameState,
  nodeId: string,
  pawnIds: string[],
  pushAlertFn: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger'
  ) => void,
  logisticsOptions?: ExpeditionProvisionOptions & { enforceRations?: boolean }
): boolean {
  if (!state.worldNodes) state.worldNodes = createWorldNodes(state.echoColonies);
  if (!state.activeExpeditions) state.activeExpeditions = [];
  const node = state.worldNodes.find((n) => n.id === nodeId);
  if (!node || !node.discovered) {
    pushAlertFn(
      state,
      'Site Unreachable',
      'This sector coordinate has not been discovered yet.',
      'warn'
    );
    return false;
  }
  if (pawnIds.length === 0) return false;

  // Hard reject duplicate expedition to the exact same nodeId
  if (state.activeExpeditions.some((e) => e.nodeId === nodeId)) {
    pushAlertFn(
      state,
      'Expedition Already Active',
      `A squad is already deployed to ${node.name}.`,
      'warn'
    );
    return false;
  }

  // Strict One-Time Site Depletion for all non-echo sites
  if (node.kind !== 'echo_city' && node.resolved) {
    pushAlertFn(
      state,
      'Site Already Depleted',
      `${node.name} has already been explored and cleared${node.resolvedDay ? ` on Day ${node.resolvedDay}` : ''}.`,
      'warn'
    );
    return false;
  }

  // Echo City validation: reject salvaged or permanently closed abandoned outposts
  if (node.kind === 'echo_city') {
    const echo = findEchoForNode(state, node);
    if (echo && echo.status === 'abandoned' && echo.salvaged) {
      node.resolved = true;
      pushAlertFn(
        state,
        'Outpost Already Stripped Clean',
        `${echo.name} has already been salvaged — nothing remains in its storerooms.`,
        'warn'
      );
      return false;
    }
    if (node.resolved && (!echo || echo.status === 'abandoned' || echo.population <= 0)) {
      pushAlertFn(
        state,
        'Site Already Depleted',
        `${node.name} has already been resolved and cannot be raided again.`,
        'warn'
      );
      return false;
    }
  }

  const validPawns = state.pawns.filter(
    (p) => pawnIds.includes(p.id) && availableForAssignment(state,p)
  );
  if (validPawns.length !== pawnIds.length) return false;

  const expId = uid('exp');
  let provisionNote = '';
  if (
    logisticsOptions &&
    (logisticsOptions.enforceRations ||
      logisticsOptions.allowUnprovisioned !== undefined ||
      logisticsOptions.packMedkit !== undefined)
  ) {
    const prov = debitExpeditionProvisions(
      state,
      expId,
      node.id,
      validPawns.map((p) => p.id),
      logisticsOptions
    );
    if (!prov.ok) {
      pushAlertFn(state, 'Expedition Rations Required', prov.summary, 'warn');
      return false;
    }
    provisionNote = ` ${prov.summary}`;
  }

  const arc = state.campLife?.arc;
  const watch = arc?.watchBonus && validPawns.some(p => p.id === arc.guard);
  const relicMods = getRelicEffectModifiers(state);
  const travel = getExpeditionTravelEstimate(node.distanceDays, watch, relicMods.expeditionSpeedMult);
  if (watch) arc.watchBonus = false;
  for (const p of validPawns) {
    p.awayOnExpeditionId = expId;
    p.drafted = false;
    p.path = [];
    p.job = { type: 'idle', label: `Expedition: ${node.name}` };
  }

  state.activeExpeditions.push({
    id: expId,
    nodeId: node.id,
    nodeName: node.name,
    pawnIds: validPawns.map((p) => p.id),
    departedAt: state.gameTime,
    arrivesAt: state.gameTime + travel.outboundSec,
    returnsAt: state.gameTime + travel.roundTripSec,
    status: 'traveling',
  });

  sound.play('click');
  pushAlertFn(
    state,
    `Expedition Departed: ${node.name}`,
    `${validPawns.map((p) => p.name).join(', ')} headed out (~${travel.outboundHours}h outbound · ~${travel.roundTripHours}h round-trip).${provisionNote}`,
    'info'
  );
  return true;
}

function deliverPendingExpeditionCargo(state: GameState, exp: ExpeditionWithCargo): string {
  const cargo = exp.pendingLoot;
  if (!cargo || cargo.delivered) return '';
  const survivors = exp.pawnIds
    .map((pid) => state.pawns.find((p) => p.id === pid))
    .filter((p): p is Pawn => Boolean(p && !p.dead));
  if (survivors.length === 0) {
    // Team lost before returning — physical cargo is NOT credited
    cargo.delivered = true;
    return '';
  }

  const deliveredParts: string[] = [];
  if (cargo.resources) {
    const resKeys: Array<[ResourceType, string]> = [
      ['wood', 'Wood'],
      ['steel', 'Steel'],
      ['stone', 'Stone'],
      ['meal', 'Meals'],
      ['medicine', 'Medicine'],
      ['silver', 'Silver'],
      ['raw_food', 'Raw Food'],
    ];
    for (const [key, label] of resKeys) {
      const amt = Math.max(0, Math.round(cargo.resources[key] ?? 0));
      if (amt > 0) {
        state.resources[key] = (state.resources[key] ?? 0) + amt;
        deliveredParts.push(`+${amt} ${label}`);
      }
    }
  }
  if (cargo.weapons) {
    if (!state.weaponStash) state.weaponStash = {};
    const weaponLabels: Partial<Record<WeaponType, string>> = {
      charge_rifle: 'Arc-Rail Carbine',
      rifle: 'Bolt Rifle',
      smg: 'Heavy SMG',
      pistol: 'Frontier Pistol',
    };
    for (const [wKey, count] of Object.entries(cargo.weapons) as Array<[WeaponType, number]>) {
      const amt = Math.max(0, Math.round(count ?? 0));
      if (amt > 0) {
        state.weaponStash[wKey] = (state.weaponStash[wKey] ?? 0) + amt;
        deliveredParts.push(`${amt}x ${weaponLabels[wKey] ?? wKey}`);
      }
    }
  }

  cargo.delivered = true;
  return deliveredParts.length > 0 ? `Cargo unloaded at camp: ${deliveredParts.join(', ')}.` : '';
}

export function stepExpeditions(
  state: GameState,
  pushAlertFn: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger'
  ) => void
) {
  if (!state.activeExpeditions || state.activeExpeditions.length === 0) return;
  const remaining: Expedition[] = [];

  for (const expRaw of state.activeExpeditions) {
    const exp = expRaw as ExpeditionWithCargo;
    if (exp.status === 'traveling' && state.gameTime >= exp.arrivesAt) {
      const node = state.worldNodes?.find((n) => n.id === exp.nodeId);

      // Guard: if a non-echo site was already depleted before arrival, return empty-handed
      if (node && node.kind !== 'echo_city' && node.resolved) {
        exp.status = 'returning';
        exp.lootLog = 'Site already depleted — nothing left to recover.';
        exp.returnsAt = state.gameTime + EXPEDITION_RETURN_SEC;
        remaining.push(exp);
        continue;
      }

      if (node?.kind === 'echo_city') {
        const echo = findEchoForNode(state, node);
        const isAbandoned = !echo || echo.status === 'abandoned' || echo.population <= 0;
        if (isAbandoned && (echo?.salvaged || node.resolved)) {
          node.resolved = true;
          exp.status = 'returning';
          exp.lootLog = 'Site already depleted — nothing left to recover.';
          exp.returnsAt = state.gameTime + EXPEDITION_RETURN_SEC;
          remaining.push(exp);
          continue;
        }
      }

      exp.status = 'dilemma';
      exp.dilemmaTitle = `Expedition Arrived: ${exp.nodeName}`;

      if (exp.nodeId === 'owed_life_kin') {
        const savedName = state.owedLifeArc?.savedName ?? 'your colonist';
        exp.dilemmaText = `${savedName}'s missing kin is pinned inside a collapsed relay culvert while Bloodclaw scouts sweep the ridge! Choose your extraction plan:`;
        exp.choices = [
          {
            id: 'rescue_assault',
            label: 'Breach Ambush & Extract (Shooting)',
            desc: 'High reward: rescue kin, seize +95 Silver & +25 Steel on return & forge an Unbreakable Bond!',
            skillCheck: 'shooting',
            difficulty: 6,
          },
          {
            id: 'rescue_triage',
            label: 'Smoke Cover & Field Triage (Medical)',
            desc: 'Controlled extraction: rescue kin safely + recover +3 Medicine & +60 Silver on return.',
            skillCheck: 'medical',
            difficulty: 5,
          },
          {
            id: 'rescue_cache',
            label: 'Drop Extraction Beacon & Field Cache',
            desc: 'Guaranteed safe rescue: extract kin cleanly + haul +35 Steel, +4 Meals & +40 Silver home.',
          },
        ];
      } else if (exp.nodeId === 'node_sunken_observatory') {
        exp.dilemmaText =
          'Dark rain-water laps inside a fractured star-dome. A submerged astrolabe console still beams coded orbital bearings through the flooded mirror pit.';
        exp.choices = [
          {
            id: 'calibrate',
            label: 'Calibrate Star-Tracker & Trace Bearings (Intellect)',
            desc: 'Analytical approach (zero wound risk): +22 Starship/Power RP transmitted + haul +35 Steel & +70 Silver + Orbital Archive coordinates.',
            skillCheck: 'intellectual',
            difficulty: 6,
            tacticRole: 'hacking',
            requiresRanged: false,
          },
          {
            id: 'breach_dome',
            label: 'Clear Flooded Perimeter Drones (Shooting)',
            desc: 'Higher salvage (wound risk on fail): +14 Starship/Power RP + haul +55 Steel & +95 Silver + Orbital Archive coordinates.',
            skillCheck: 'shooting',
            difficulty: 6,
            tacticRole: 'shooting',
            requiresRanged: true,
          },
          {
            id: 'skiff_salvage',
            label: 'Skim Outer Lens Casing Safely',
            desc: 'Zero risk: +10 Starship/Power RP + haul +30 Steel & +50 Silver + Orbital Archive coordinates.',
          },
        ];
      } else if (exp.nodeId === 'node_orbital_archive') {
        exp.dilemmaText =
          'Inside the tilted Orbital Archive Spire, cryogenic starship data spindles hum behind active laser baffles and collapsed alloy bulkheads.';
        exp.choices = [
          {
            id: 'decode_spindles',
            label: 'Bypass Laser Baffles & Extract Archive (Intellect)',
            desc: 'No firearm needed: +42 Starship/Power RP transmitted + haul +55 Steel & +120 Silver home.',
            skillCheck: 'intellectual',
            difficulty: 7,
            tacticRole: 'hacking',
            requiresRanged: false,
          },
          {
            id: 'suppress_baffles',
            label: 'Shoot Out Relay Turrets & Strip Core (Shooting)',
            desc: 'Ranged weapon recommended (heavy fire on fail): +36 Starship/Power RP + haul +75 Steel & +150 Silver home.',
            skillCheck: 'shooting',
            difficulty: 7,
            tacticRole: 'shooting',
            requiresRanged: true,
          },
          {
            id: 'strip_outer_spire',
            label: 'Recover Outer Alloy & Telemetry Cache (Safe)',
            desc: 'Zero risk: +24 Starship/Power RP transmitted + haul +45 Steel & +85 Silver home.',
          },
        ];
      } else if (exp.nodeId === 'node_abandoned_sanatorium') {
        exp.dilemmaText =
          'Mist curls around a ridge clinic behind sealed quarantine shutters. Cold-storage manifests point to a hidden alpine Cryo-Conservatory.';
        exp.choices = [
          {
            id: 'triage_vault',
            label: 'Sterilize Lock & Inventory Apothecary (Medical)',
            desc: 'Prudent clinical protocol (zero wound risk): +18 Herbalism/Medicine RP + haul +4 Medicine, +5 Meals & +45 Silver + Cryo-Conservatory coordinates.',
            skillCheck: 'medical',
            difficulty: 5,
            tacticRole: 'hacking',
            requiresRanged: false,
          },
          {
            id: 'decode_manifest',
            label: 'Decrypt Cold-Chain Manifest (Intellect)',
            desc: 'Analytical archive recovery (zero wound risk): +26 Herbalism/Medicine RP + haul +3 Medicine, +4 Meals & +60 Silver + Cryo-Conservatory coordinates.',
            skillCheck: 'intellectual',
            difficulty: 6,
            tacticRole: 'hacking',
            requiresRanged: false,
          },
          {
            id: 'clear_ward',
            label: 'Sweep Outer Quarantine Courtyard (Shooting)',
            desc: 'Higher cargo (wound risk on fail): +12 Herbalism/Medicine RP + haul +5 Medicine, +6 Meals & +75 Silver + Cryo-Conservatory coordinates.',
            skillCheck: 'shooting',
            difficulty: 6,
            tacticRole: 'shooting',
            requiresRanged: true,
          },
        ];
      } else if (exp.nodeId === 'node_cryo_conservatory') {
        exp.dilemmaText =
          'Frost-rimmed glass vaults preserve rare alpine medicinal cultures, vacuum-packed rations, and pre-collapse botanical formulas.';
        exp.choices = [
          {
            id: 'extract_cultures',
            label: 'Thaw Botanical Cultures & Dispensary (Medical)',
            desc: 'Clinical extraction (zero wound risk): +38 Herbalism/Medicine RP + haul +6 Medicine, +8 Meals & +65 Silver home.',
            skillCheck: 'medical',
            difficulty: 6,
            tacticRole: 'hacking',
            requiresRanged: false,
          },
          {
            id: 'download_botany',
            label: 'Download Conservatory Genome Archive (Intellect)',
            desc: 'Deep research download (zero wound risk): +42 Herbalism/Medicine RP + haul +4 Medicine, +6 Meals & +80 Silver home.',
            skillCheck: 'intellectual',
            difficulty: 6,
            tacticRole: 'hacking',
            requiresRanged: false,
          },
          {
            id: 'pack_ration_lockers',
            label: 'Haul Sealed Cryo-Ration Lockers (Safe)',
            desc: 'Zero risk: +22 Herbalism/Medicine RP + haul +4 Medicine & +8 Preserved Meals home.',
          },
        ];
      } else if (node?.kind === 'signal') {
        exp.dilemmaText =
          'Inside the smoking crater lies a humming Starfarer black-box surrounded by unstable cells.';
        exp.choices = [
          {
            id: 'strip',
            label: 'Salvage Safely',
            desc: 'Zero risk: haul +40 Steel & +55 Silver home + transmit Buried Bunker Delta-7 coordinates.',
          },
          {
            id: 'decode',
            label: 'Repair Relay & Decode (Intellect)',
            desc: 'High reward: +18 Tech RP immediately + haul +50 Steel & +95 Silver + Bunker coordinates.',
            skillCheck: 'intellectual',
            difficulty: 6,
          },
          {
            id: 'cache',
            label: 'Establish Field Cache (Construction)',
            desc: 'Waystation: +15 Outlander Goodwill immediately + haul +30 Steel & +6 Meals + Bunker map.',
            skillCheck: 'construction',
            difficulty: 5,
          },
        ];
      } else if (node?.kind === 'bunker') {
        exp.dilemmaText =
          'The blast door opens to a cold vault of cryopods, medical crates, active sentry turrets, and a blinking Archon data terminal.';
        exp.choices = [
          {
            id: 'assault',
            label: 'Suppress Sentries & Clear Armory (Shooting)',
            desc: 'Ranged weapon required vs turrets (+2 Rifle/SMG, +1 Pistol/Bow; melee-only suffers -5 range penalty & -26 HP on fail): +55 Steel, +115 Silver & +4 Meds + Vault key.',
            skillCheck: 'shooting',
            difficulty: 7,
            tacticRole: 'shooting',
            requiresRanged: true,
          },
          {
            id: 'hack',
            label: 'Spoof Sentry IFF & Hack Terminal (Intellect)',
            desc: 'No firearm needed — spoof turret IFF from cover for +36 Tech RP immediately + haul +4 Medicine & +55 Silver + Vault key (zero weapon drop).',
            skillCheck: 'intellectual',
            difficulty: 6,
            tacticRole: 'hacking',
            requiresRanged: false,
          },
          {
            id: 'distraction',
            label: 'Decoy Flare Distraction & Outer Strip (Melee)',
            desc: 'Low wound risk, no firearm needed: lure outer patrol drones away to strip +50 Steel, +65 Silver & +3 Medicine + Vault key (zero weapon drop).',
            skillCheck: 'melee',
            difficulty: 5,
            tacticRole: 'distraction',
            requiresRanged: false,
          },
        ];
      } else if (node?.kind === 'shipwreck') {
        exp.dilemmaText =
          'An ancient Drift Automaton core flickers inside the wrecked ark-ship. Automated Vault turrets sweep the approach corridor!';
        exp.choices = [
          {
            id: 'assault',
            label: 'Suppress Turrets & Breach Core (Shooting)',
            desc: 'Ranged weapon required vs turrets (+2 Rifle/SMG, +1 Pistol/Bow; melee-only suffers -5 penalty & -26 HP on fail): +38 Tech RP, 1x Bolt Rifle, +145 Silver & +25 Steel.',
            skillCheck: 'shooting',
            difficulty: 7,
            tacticRole: 'shooting',
            requiresRanged: true,
          },
          {
            id: 'commune',
            label: 'Spoof Turret IFF & Extract Data (Intellect)',
            desc: 'No firearm needed — spoof turret IFF from cover to extract +36 Tech RP immediately + haul +95 Silver & +2 Medkits (zero firearm drop).',
            skillCheck: 'intellectual',
            difficulty: 6,
            tacticRole: 'hacking',
            requiresRanged: false,
          },
          {
            id: 'salvage',
            label: 'Decoy Flare Distraction & Strip Alloy (Melee)',
            desc: 'Low wound risk, no firearm needed: lure outer drones with flares to strip +55 Steel, +85 Silver & +12 Tech RP (zero weapon drop).',
            skillCheck: 'melee',
            difficulty: 5,
            tacticRole: 'distraction',
            requiresRanged: false,
          },
        ];
      } else if (node?.kind === 'pirate_camp') {
        exp.dilemmaText =
          'Bloodclaw scouts are resting around crates of stolen guild silver, fuel drums, and rifles.';
        exp.choices = [
          {
            id: 'sneak',
            label: 'Stealth Heist (Safe)',
            desc: 'Zero risk: quietly lift +95 Silver & +3 Medicine (delivered on return).',
          },
          {
            id: 'ambush',
            label: 'Night Ambush (Shooting)',
            desc: 'High reward: +25 Outlander Goodwill + haul +185 Silver & 1x Bolt Rifle home!',
            skillCheck: 'shooting',
            difficulty: 7,
          },
          {
            id: 'sabotage',
            label: 'Sabotage Fuel & Establish Cache (Construction)',
            desc: 'Disrupt raiders: +18 Starfarer Goodwill + haul +120 Silver & +40 Steel home!',
            skillCheck: 'construction',
            difficulty: 6,
          },
        ];
      } else if (node?.kind === 'smuggler') {
        exp.dilemmaText =
          'An unlicensed Drift-7 relay operator flashes a landing strobe beside crates of Coreworld contraband.';
        exp.choices = [
          {
            id: 'barter',
            label: 'Salvage & Fair Barter (Safe)',
            desc: 'Guaranteed deal: haul +4 Medicine & +80 Silver home with zero conflict.',
          },
          {
            id: 'hack',
            label: 'Hack Cipher & Crack Vault (Intellect)',
            desc: 'High reward: haul 1x Heavy SMG & +115 Silver home from locked courier pods.',
            skillCheck: 'intellectual',
            difficulty: 6,
          },
          {
            id: 'cache',
            label: 'Establish Smuggler Supply Cache (Cooking)',
            desc: 'Broker standing drop: +15 Guild Goodwill + haul +50 Steel & +6 Meals home.',
            skillCheck: 'cooking',
            difficulty: 5,
          },
        ];
      } else if (node?.kind === 'shrine') {
        exp.dilemmaText =
          'Wind hums across the carved basalt monolith, echoing harmonic pulses across Drift-7.';
        exp.choices = [
          {
            id: 'meditate',
            label: 'Quiet Vigil (Safe)',
            desc: 'Guaranteed clarity: +24 Research RP & colony-wide +10 Inspiration Mood immediately!',
          },
          {
            id: 'study',
            label: 'Decode Monolith Glyphs (Intellect)',
            desc: 'Deep study: +45 Research RP immediately + haul +90 Silver in ancient offerings.',
            skillCheck: 'intellectual',
            difficulty: 6,
          },
          {
            id: 'cache',
            label: 'Build Pilgrim Field Cache (Construction)',
            desc: 'Shelter travelers: +20 Outlander Goodwill + haul +35 Stone & +4 Medicine home.',
            skillCheck: 'construction',
            difficulty: 5,
          },
        ];
      } else if (node?.kind === 'echo_city') {
        const echo = findEchoForNode(state, node);
        if (!echo || echo.status === 'abandoned' || echo.population <= 0) {
          const sp = echo
            ? ensureEchoStockpile(echo)
            : { wood: 0, steel: 0, stone: 0, meal: 0, medicine: 0, silver: 0 };
          const spSummary = formatStockpileSummary(sp);
          exp.dilemmaTitle = `Silent Outpost: ${echo?.name ?? node.name}`;
          exp.dilemmaText = `Wind sweeps through empty cabins. No colonists remain here. Only leftover supplies remain in the storeroom: ${spSummary}.`;
          exp.choices = [
            {
              id: 'salvage_all',
              label: 'Salvage Leftover Storeroom',
              desc: `Pack all real leftover supplies (${spSummary}) for the trip home and permanently close the outpost.`,
            },
            {
              id: 'leave_memorial',
              label: 'Raise Frontier Monument',
              desc: 'Leave the ruins untouched as a memorial (+10 colony-wide Mood, permanently closes site).',
            },
          ];
        } else {
          const sp = ensureEchoStockpile(echo);
          const statusLabel = echo.status === 'struggling' ? 'Struggling' : 'Thriving';
          const edictStr =
            echo.edicts && echo.edicts.length > 0
              ? echo.edicts.map((e) => e.replace(/_/g, ' ')).join(', ')
              : 'Balanced Charter';
          exp.dilemmaTitle = `Echo Settlement: ${echo.name}`;
          exp.dilemmaText = `Led by ${echo.leaderName ?? 'Settlers'} (${echo.population} citizens · ${statusLabel} · Goodwill ${echo.goodwill >= 0 ? '+' : ''}${echo.goodwill} · Policy: ${edictStr}). Storeroom: ${formatStockpileSummary(sp)}.`;
          exp.choices = [
            {
              id: 'aid',
              label: 'Request Emergency Aid',
              desc: 'Request surplus Steel, Meals & Silver drawn strictly from their real storeroom (4d cooldown; refused if struggling or distrustful).',
            },
            {
              id: 'exchange',
              label: 'Fair Barter & Archive Exchange (Intellect)',
              desc: 'Pay 35 Silver to barter for real Medicine/Steel (delivered on return) + Tech RP (if under 35 Silver, blueprint share only).',
              skillCheck: 'intellectual',
              difficulty: 5,
            },
            {
              id: 'diplomacy',
              label: 'Strengthen Alliance & Share Intel',
              desc: 'Raise Echo Goodwill (+12) and exchange scouting telemetry (+12 active Tech RP if not recently shared).',
            },
          ];
        }
      } else {
        exp.dilemmaText =
          'Your scouts found intact market crates, overgrown terraces, and a sealed basement hatch.';
        exp.choices = [
          {
            id: 'quick',
            label: 'Salvage Safely',
            desc: 'Zero risk: haul +4 Meals, +3 Medicine & +55 Silver home.',
          },
          {
            id: 'explore',
            label: 'Breach Sealed Vault (Mining)',
            desc: 'High reward: +24 Tech RP immediately + haul +50 Wood, +55 Steel & +90 Silver home.',
            skillCheck: 'mining',
            difficulty: 6,
          },
          {
            id: 'cache',
            label: 'Establish Field Cache (Construction)',
            desc: 'Fortify ruin depot: haul +40 Wood, +30 Steel, +6 Meals & +65 Silver home.',
            skillCheck: 'construction',
            difficulty: 5,
          },
        ];
      }
      pushAlertFn(
        state,
        `Expedition Ready: ${exp.nodeName}`,
        `Open World Map to choose your team's tactical order!`,
        'good'
      );
      sound.play('alert');
      remaining.push(exp);
    } else if (exp.status === 'returning' && state.gameTime >= exp.returnsAt) {
      // Deliver physical cargo ONLY now that surviving scouts are back home!
      const cargoSummary = deliverPendingExpeditionCargo(state, exp);
      const returnLogistics = applyExpeditionReturnLogistics(state, exp.id);

      // Return pawns to colony center!
      const cx = state.landing?.x ?? Math.floor(state.width / 2);
      const cy = state.landing?.y ?? Math.floor(state.height / 2);
      for (const pid of exp.pawnIds) {
        const p = state.pawns.find((x) => x.id === pid);
        if (p) {
          p.awayOnExpeditionId = null;
          p.x = Math.max(2, Math.min(state.width - 3, cx + (simulationRandom() - 0.5) * 4));
          p.y = Math.max(2, Math.min(state.height - 3, cy + (simulationRandom() - 0.5) * 4));
          p.job = { type: 'idle', label: 'Returned from Expedition!' };
          if (!p.lifeStats) p.lifeStats = createLifeStats(1);
          p.lifeStats.expeditionsReturned += 1;
          setSpeechBubble(p, '🗺️', state.gameTime, 6, 'Home!');
          addPawnMemory(state, p, {
            kind: 'expedition',
            moodDelta: 10,
            opinionDelta: 0,
            summary: `Explored ${exp.nodeName} and returned safely on Day ${state.day}.`,
          });
        }
      }
      state.stats.expeditionsCompleted = (state.stats.expeditionsCompleted ?? 0) + 1;

      // Owed Life Act 3 Resolution when returning from 'owed_life_kin'!
      if (exp.nodeId === 'owed_life_kin') {
        const arc = state.owedLifeArc;
        const saved = arc ? state.pawns.find((x) => x.id === arc.savedId && !x.dead) : undefined;
        const rescuer = arc ? state.pawns.find((x) => x.id === arc.rescuerId && !x.dead) : undefined;
        const savedName = saved?.name ?? arc?.savedName ?? 'our colonist';

        if (arc) {
          arc.stage = 'resolved';
          arc.outcome = `Rescued ${savedName}'s kin and fulfilled the Owed Life bond!`;
        }

        if (saved) {
          addPawnMemory(state, saved, {
            kind: 'owed_life',
            otherId: rescuer?.id,
            otherName: rescuer?.name,
            moodDelta: 20,
            opinionDelta: 30,
            durationSec: 960,
            summary: `The colony brought my missing kin home safe! My loyalty is unbreakable.`,
          });
          saved.thoughts.push({
            id: 'owed_life_fulfilled',
            label: 'Kin rescued — unbreakable loyalty!',
            moodDelta: 20,
            expiresAt: state.gameTime + 600,
          });
          setSpeechBubble(saved, '💖', state.gameTime, 7, 'Reunited!');
        }
        if (rescuer && saved) {
          addPawnMemory(state, rescuer, {
            kind: 'owed_life',
            otherId: saved.id,
            otherName: saved.name,
            moodDelta: 14,
            opinionDelta: 20,
            durationSec: 720,
            summary: `Honored our Owed Life bond and rescued ${saved.name}'s missing kin.`,
          });
        }

        // Potential survivor rescue if colony has room (< 10 living colonists)
        const livingCount = state.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
        let reunionDetail = exp.lootLog || `Brought ${savedName}'s kin back safely!`;
        if (livingCount < 10) {
          const spawnX = Math.max(2, Math.min(state.width - 3, cx + (simulationRandom() - 0.5) * 3));
          const spawnY = Math.max(2, Math.min(state.height - 3, cy + (simulationRandom() - 0.5) * 3));
          const kin = createRescuedKinPawn(state, savedName, spawnX, spawnY);
          state.pawns.push(kin);
          if (saved) {
            (kin.familyIds ??= []).push(saved.id);
            (saved.familyIds ??= []).push(kin.id);
            adjustRelation(state, kin.id, saved.id, 45, true);
          }
          if (rescuer) {
            adjustRelation(state, rescuer.id, kin.id, 27);
          }
          addPawnMemory(state, kin, {
            kind: 'owed_life',
            otherId: rescuer?.id ?? saved?.id,
            otherName: rescuer?.name ?? savedName,
            moodDelta: 20,
            opinionDelta: rescuer ? 25 : 0,
            durationSec: 960,
            summary: `Rescued from the relay canyon and reunited with ${savedName}!`,
          });
          setSpeechBubble(kin, '🙌', state.gameTime, 7, 'Thank you!');
          reunionDetail = `${kin.name} (${savedName}'s rescued kin) joined the colony!${cargoSummary ? ` ${cargoSummary}` : ''}`;
        } else {
          state.resources.silver += 100;
          state.resources.medicine += 4;
          reunionDetail = `${savedName}'s kin reached safety via allied shuttle and gifted +100 Silver & +4 Medicine!${cargoSummary ? ` ${cargoSummary}` : ''}`;
        }

        sound.play('milestone');
        pushAlertFn(state, `Owed Life Fulfilled: ${savedName}'s Kin Rescued!`, reunionDetail, 'good');
      } else {
        sound.play('research');
        const baseDetail = cargoSummary
          ? `${cargoSummary} ${exp.lootLog ?? ''}`.trim()
          : exp.lootLog || 'Your explorers arrived home safely!';
        const returnDetail = returnLogistics.note
          ? `${baseDetail} ${returnLogistics.note}`.trim()
          : baseDetail;
        pushAlertFn(state, `Expedition Returned: ${exp.nodeName}!`, returnDetail, 'good');
      }
    } else {
      remaining.push(exp);
    }
  }

  state.activeExpeditions = remaining;

  // Under active Autopilot, resolve any autonomous scout dilemma safely after arrival
  if (handsFreeActive(state) && state.autopilot?.enabled === true) {
    const scoutState = getAutonomousScoutingState(state);
    for (const expRaw of state.activeExpeditions) {
      const exp = expRaw as ExpeditionWithCargo;
      const isAuto =
        exp.autonomous === true ||
        (Boolean(scoutState?.activeAutonomousExpId) &&
          scoutState?.activeAutonomousExpId === exp.id);
      if (isAuto && exp.status === 'dilemma' && state.gameTime >= exp.arrivesAt + 2) {
        resolveAutonomousExpeditionDilemma(state, exp, pushAlertFn);
      }
    }
  }
}

function creditMysteryTechRp(
  state: GameState,
  preferredTechs: TechId[],
  amount: number
): TechId | null {
  const clean = Math.max(0, Math.round(amount));
  if (clean <= 0 || !state.research) return null;
  let target: TechId | null = null;
  if (state.research.activeTech && preferredTechs.includes(state.research.activeTech)) {
    target = state.research.activeTech;
  } else {
    target =
      preferredTechs.find((t) => !state.research.unlocked?.[t]) ??
      state.research.activeTech ??
      preferredTechs[0] ??
      null;
  }
  if (!target) return null;
  state.research.progress[target] = (state.research.progress[target] ?? 0) + clean;
  return target;
}

export function resolveExpeditionChoice(
  state: GameState,
  expeditionId: string,
  choiceId: string,
  rng: () => number = simulationRandom
): string {
  const exp = state.activeExpeditions?.find((e) => e.id === expeditionId) as
    | ExpeditionWithCargo
    | undefined;
  if (!exp || exp.status !== 'dilemma') return '';
  if (exp.claimId) return ''; // Persistent claim guard: choice already processed

  const node = state.worldNodes?.find((n) => n.id === exp.nodeId) as WorldNodeWithClaims | undefined;

  // Strict Idempotency Guard: never grant rewards twice for any depleted site
  if (node && node.kind !== 'echo_city') {
    const siteClaimKey = `claim_${node.id}`;
    if (node.resolved || node.claimedIds?.includes(siteClaimKey)) {
      const depletedMsg = 'Site already depleted — nothing left to recover.';
      node.resolved = true;
      exp.status = 'returning';
      exp.lootLog = depletedMsg;
      exp.returnsAt = state.gameTime + EXPEDITION_RETURN_SEC;
      return depletedMsg;
    }
  }

  if (node && node.kind === 'echo_city') {
    const echoCheck = findEchoForNode(state, node);
    const isAbandoned = !echoCheck || echoCheck.status === 'abandoned' || echoCheck.population <= 0;
    if (isAbandoned && (echoCheck?.salvaged || node.resolved)) {
      const depletedMsg = 'Site already depleted — nothing left to recover.';
      node.resolved = true;
      exp.status = 'returning';
      exp.lootLog = depletedMsg;
      exp.returnsAt = state.gameTime + EXPEDITION_RETURN_SEC;
      return depletedMsg;
    }
  }

  const team = state.pawns.filter((p) => exp.pawnIds.includes(p.id));
  const choice = exp.choices?.find((c) => c.id === choiceId);
  const squadHasRanged = team.some((p) => isRangedWeapon(p.weapon));

  let passed = true;
  if (choice?.skillCheck && choice.difficulty) {
    let bestEffectiveSkill = 0;
    if (team.length > 0) {
      if (choice.requiresRanged) {
        bestEffectiveSkill = Math.max(
          ...team.map((p) => {
            const base = p.skills[choice.skillCheck!] + (p.hasBionic ? 3 : 0);
            return base + getWeaponRangeBonus(p.weapon);
          })
        );
      } else {
        bestEffectiveSkill = Math.max(
          ...team.map((p) => p.skills[choice.skillCheck!] + (p.hasBionic ? 3 : 0))
        );
      }
    }
    passed = bestEffectiveSkill + Math.floor(rng() * 4) >= choice.difficulty;
  }

  // Physical cargo is packed on the expedition and ONLY credited when scouts arrive home!
  const cargoResources: Partial<Record<ResourceType, number>> = {};
  const cargoWeapons: Partial<Record<WeaponType, number>> = {};
  const addCargoRes = (res: ResourceType, amount: number) => {
    const clean = Math.max(0, Math.round(amount));
    if (clean > 0) cargoResources[res] = (cargoResources[res] ?? 0) + clean;
  };
  const addCargoWeapon = (weapon: WeaponType, count = 1) => {
    const clean = Math.max(0, Math.round(count));
    if (clean > 0) cargoWeapons[weapon] = (cargoWeapons[weapon] ?? 0) + clean;
  };

  let lootMsg = '';
  let markEchoResolved = false;

  if (exp.nodeId === 'owed_life_kin') {
    if (choiceId === 'rescue_assault') {
      if (passed) {
        addCargoRes('silver', 95);
        addCargoRes('steel', 25);
        lootMsg = 'Clean breach! Extracted missing kin and packed +95 Silver & +25 Steel for return.';
      } else {
        addCargoRes('silver', 50);
        team.forEach((p) => (p.hp = Math.max(30, p.hp - 12)));
        lootMsg = 'Scraped past Bloodclaw fire — kin extracted safely with +50 Silver packed for return.';
      }
    } else if (choiceId === 'rescue_triage') {
      addCargoRes('medicine', passed ? 3 : 2);
      addCargoRes('silver', passed ? 60 : 35);
      lootMsg = passed
        ? 'Flawless field triage under smoke cover! Kin stabilized (+3 Meds, +60 Silver packed for return).'
        : 'Extracted kin safely through smoke cover (+2 Meds, +35 Silver packed for return).';
    } else {
      addCargoRes('steel', 35);
      addCargoRes('meal', 4);
      addCargoRes('silver', 40);
      lootMsg = 'Extraction beacon worked! Kin rescued cleanly (+35 Steel, +4 Meals, +40 Silver packed for return).';
    }
  } else if (exp.nodeId === 'node_sunken_observatory') {
    if (choiceId === 'calibrate') {
      const rp = passed ? 22 : 12;
      const tech = creditMysteryTechRp(state, ['electricity', 'starship'], rp);
      addCargoRes('steel', passed ? 35 : 22);
      addCargoRes('silver', passed ? 70 : 40);
      lootMsg = passed
        ? `Calibrated sunken star-tracker! +${rp} ${tech ?? 'Tech'} RP transmitted; +35 Steel & +70 Silver packed for return.`
        : `Recovered partial star-tracker bearings: +${rp} ${tech ?? 'Tech'} RP transmitted; +22 Steel & +40 Silver packed for return.`;
    } else if (choiceId === 'breach_dome') {
      const rp = passed ? 14 : 8;
      const tech = creditMysteryTechRp(state, ['electricity', 'starship'], rp);
      if (passed) {
        addCargoRes('steel', 55);
        addCargoRes('silver', 95);
        lootMsg = `Cleared dome perimeter drones! +${rp} ${tech ?? 'Tech'} RP transmitted; +55 Steel & +95 Silver packed for return.`;
      } else {
        addCargoRes('steel', 25);
        addCargoRes('silver', 45);
        team.forEach((p) => applyExpeditionWound(p, squadHasRanged ? 12 : 18, 'Observatory drone graze', rng));
        lootMsg = `Dome drones grazed your scouts during salvage; withdrew with +${rp} ${tech ?? 'Tech'} RP, +25 Steel & +45 Silver.`;
      }
    } else {
      // skiff_salvage (safe zero-casualty option)
      const tech = creditMysteryTechRp(state, ['electricity', 'starship'], 10);
      addCargoRes('steel', 30);
      addCargoRes('silver', 50);
      lootMsg = `Skimmed outer lens casing safely: +10 ${tech ?? 'Tech'} RP transmitted; +30 Steel & +50 Silver packed for return.`;
    }
  } else if (exp.nodeId === 'node_orbital_archive') {
    if (choiceId === 'decode_spindles') {
      const rp = passed ? 42 : 22;
      const tech = creditMysteryTechRp(state, ['starship', 'electricity'], rp);
      addCargoRes('steel', passed ? 55 : 30);
      addCargoRes('silver', passed ? 120 : 65);
      if (!passed && team[0]) {
        applyExpeditionWound(team[0], 5, 'Archive baffle feedback', rng);
      }
      lootMsg = passed
        ? `Bypassed laser baffles & extracted Orbital Archive! +${rp} ${tech ?? 'Tech'} RP transmitted; +55 Steel & +120 Silver packed for return.`
        : `Partial orbital spindle dump before baffle lockout: +${rp} ${tech ?? 'Tech'} RP transmitted; +30 Steel & +65 Silver packed for return.`;
    } else if (choiceId === 'suppress_baffles') {
      const rp = passed ? 36 : 16;
      const tech = creditMysteryTechRp(state, ['starship', 'electricity'], rp);
      if (passed) {
        addCargoRes('steel', 75);
        addCargoRes('silver', 150);
        lootMsg = `Suppressed Archive spire turrets! +${rp} ${tech ?? 'Tech'} RP transmitted; +75 Steel & +150 Silver packed for return.`;
      } else {
        addCargoRes('steel', 35);
        addCargoRes('silver', 60);
        team.forEach((p) => applyExpeditionWound(p, squadHasRanged ? 14 : 24, 'Archive turret fire', rng));
        lootMsg = `Orbital spire turrets pinned your team; withdrew with +${rp} ${tech ?? 'Tech'} RP, +35 Steel & +60 Silver.`;
      }
    } else {
      // strip_outer_spire (safe zero-casualty option)
      const tech = creditMysteryTechRp(state, ['starship', 'electricity'], 24);
      addCargoRes('steel', 45);
      addCargoRes('silver', 85);
      lootMsg = `Recovered outer spire alloy & telemetry cache safely: +24 ${tech ?? 'Tech'} RP transmitted; +45 Steel & +85 Silver packed for return.`;
    }
  } else if (exp.nodeId === 'node_abandoned_sanatorium') {
    if (choiceId === 'triage_vault') {
      const rp = passed ? 18 : 10;
      const tech = creditMysteryTechRp(state, ['herbalism', 'medicine_craft'], rp);
      addCargoRes('medicine', passed ? 4 : 2);
      addCargoRes('meal', passed ? 5 : 3);
      addCargoRes('silver', passed ? 45 : 25);
      lootMsg = passed
        ? `Sterilized quarantine lock & inventoried apothecary! +${rp} ${tech ?? 'Tech'} RP transmitted; +4 Medicine, +5 Meals & +45 Silver packed for return.`
        : `Recovered intact outer ward kits: +${rp} ${tech ?? 'Tech'} RP transmitted; +2 Medicine, +3 Meals & +25 Silver packed for return.`;
    } else if (choiceId === 'decode_manifest') {
      const rp = passed ? 26 : 14;
      const tech = creditMysteryTechRp(state, ['herbalism', 'medicine_craft'], rp);
      addCargoRes('medicine', passed ? 3 : 2);
      addCargoRes('meal', passed ? 4 : 2);
      addCargoRes('silver', passed ? 60 : 30);
      lootMsg = passed
        ? `Decrypted Sanatorium cold-chain manifest! +${rp} ${tech ?? 'Tech'} RP transmitted; +3 Medicine, +4 Meals & +60 Silver packed for return.`
        : `Recovered partial cold-chain ledger: +${rp} ${tech ?? 'Tech'} RP transmitted; +2 Medicine, +2 Meals & +30 Silver packed for return.`;
    } else {
      // clear_ward
      const rp = passed ? 12 : 6;
      const tech = creditMysteryTechRp(state, ['herbalism', 'medicine_craft'], rp);
      if (passed) {
        addCargoRes('medicine', 5);
        addCargoRes('meal', 6);
        addCargoRes('silver', 75);
        lootMsg = `Cleared quarantine courtyard cleanly! +${rp} ${tech ?? 'Tech'} RP transmitted; +5 Medicine, +6 Meals & +75 Silver packed for return.`;
      } else {
        addCargoRes('medicine', 2);
        addCargoRes('meal', 3);
        team.forEach((p) => applyExpeditionWound(p, squadHasRanged ? 12 : 18, 'Quarantine shutter snap', rng));
        lootMsg = `Quarantine traps wounded scouts during courtyard sweep; withdrew with +${rp} ${tech ?? 'Tech'} RP, +2 Medicine & +3 Meals.`;
      }
    }
  } else if (exp.nodeId === 'node_cryo_conservatory') {
    if (choiceId === 'extract_cultures') {
      const rp = passed ? 38 : 20;
      const tech = creditMysteryTechRp(state, ['herbalism', 'medicine_craft'], rp);
      addCargoRes('medicine', passed ? 6 : 3);
      addCargoRes('meal', passed ? 8 : 4);
      addCargoRes('silver', passed ? 65 : 35);
      lootMsg = passed
        ? `Thawed alpine botanical cultures & dispensary! +${rp} ${tech ?? 'Tech'} RP transmitted; +6 Medicine, +8 Preserved Meals & +65 Silver packed for return.`
        : `Stabilized outer cryo-dispensary vials: +${rp} ${tech ?? 'Tech'} RP transmitted; +3 Medicine, +4 Preserved Meals & +35 Silver packed for return.`;
    } else if (choiceId === 'download_botany') {
      const rp = passed ? 42 : 22;
      const tech = creditMysteryTechRp(state, ['herbalism', 'medicine_craft'], rp);
      addCargoRes('medicine', passed ? 4 : 2);
      addCargoRes('meal', passed ? 6 : 4);
      addCargoRes('silver', passed ? 80 : 40);
      lootMsg = passed
        ? `Downloaded Cryo-Conservatory genome archive! +${rp} ${tech ?? 'Tech'} RP transmitted; +4 Medicine, +6 Preserved Meals & +80 Silver packed for return.`
        : `Copied partial botanical formula logs: +${rp} ${tech ?? 'Tech'} RP transmitted; +2 Medicine, +4 Preserved Meals & +40 Silver packed for return.`;
    } else {
      // pack_ration_lockers (safe zero-casualty option)
      const tech = creditMysteryTechRp(state, ['herbalism', 'medicine_craft'], 22);
      addCargoRes('medicine', 4);
      addCargoRes('meal', 8);
      lootMsg = `Hauled sealed cryo-ration lockers safely: +22 ${tech ?? 'Tech'} RP transmitted; +4 Medicine & +8 Preserved Meals packed for return.`;
    }
  } else if (node?.kind === 'signal') {
    if (choiceId === 'decode') {
      addCargoRes('steel', passed ? 50 : 28);
      addCargoRes('silver', passed ? 95 : 48);
      if (passed && state.research.activeTech) {
        state.research.progress[state.research.activeTech] += 18;
      }
      lootMsg = passed
        ? 'Repaired relay & decoded Signal 404! +18 Tech RP transmitted; +50 Steel & +95 Silver packed for return.'
        : 'Partial relay decode: +28 Steel & +48 Silver packed for return.';
    } else if (choiceId === 'cache') {
      addCargoRes('steel', passed ? 30 : 20);
      addCargoRes('meal', passed ? 6 : 3);
      adjustFactionGoodwill(state, 'outlander_union', passed ? 15 : 8);
      lootMsg = passed
        ? 'Established crater Field Cache! +15 Outlander Goodwill; +30 Steel & +6 Meals packed for return.'
        : 'Built basic waystation: +8 Outlander Goodwill; +20 Steel & +3 Meals packed for return.';
    } else {
      addCargoRes('steel', 40);
      addCargoRes('silver', 55);
      lootMsg = 'Salvaged crater safely: +40 Steel & +55 Silver packed for return.';
    }
  } else if (node?.kind === 'bunker') {
    if (choiceId === 'assault') {
      if (passed) {
        addCargoRes('steel', 55);
        addCargoRes('silver', 115);
        addCargoRes('medicine', 4);
        lootMsg =
          'Suppressed bunker sentry turrets from range! Packed +55 Steel, +115 Silver & +4 Medicine for return.';
      } else if (!squadHasRanged) {
        addCargoRes('steel', 20);
        addCargoRes('medicine', 1);
        team.forEach((p) => applyExpeditionWound(p, 26, 'Sentry turret burst wound', rng));
        lootMsg =
          'Melee-only scouts (-5 range penalty) took heavy bunker turret fire trying to close distance (-26 HP limb wounds); withdrew with +20 Steel & +1 Medicine.';
      } else {
        addCargoRes('steel', 35);
        addCargoRes('silver', 55);
        addCargoRes('medicine', 2);
        team.forEach((p) => applyExpeditionWound(p, 14, 'Sentry turret graze', rng));
        lootMsg =
          'Bunker sentry turrets pinned your ranged team behind cover (-14 HP wounds); extracted +35 Steel, +55 Silver & +2 Medicine.';
      }
    } else if (choiceId === 'hack') {
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += passed ? 36 : 18;
      }
      addCargoRes('medicine', passed ? 4 : 2);
      addCargoRes('silver', passed ? 55 : 25);
      lootMsg = passed
        ? 'Spoofed bunker sentry IFF & hacked Archon terminal (no firearm needed): +36 Tech RP transmitted; +4 Medicine & +55 Silver packed for return.'
        : 'Partial IFF bypass before lockout (no firearm needed): +18 Tech RP transmitted; +2 Medicine & +25 Silver packed for return.';
    } else if (choiceId === 'cache') {
      addCargoRes('steel', passed ? 45 : 30);
      addCargoRes('silver', passed ? 120 : 65);
      addCargoRes('medicine', 4);
      lootMsg = passed
        ? 'Converted bunker into Supply Cache: +45 Steel, +120 Silver & +4 Meds packed for return.'
        : 'Secured forward depot: +30 Steel, +65 Silver & +4 Meds packed for return.';
    } else {
      // distraction (or legacy 'loot')
      if (passed) {
        addCargoRes('steel', 50);
        addCargoRes('silver', 65);
        addCargoRes('medicine', 3);
        lootMsg =
          'Decoy flare lured outer bunker drones off-axis! Stripped exterior crates safely (+50 Steel, +65 Silver & +3 Medicine packed for return).';
      } else {
        addCargoRes('steel', 30);
        addCargoRes('silver', 40);
        addCargoRes('medicine', 2);
        if (team[0]) applyExpeditionWound(team[0], 6, 'Patrol drone scrape', rng);
        lootMsg =
          'Decoy flare drew most drones away (1 scout grazed -6 HP); recovered +30 Steel, +40 Silver & +2 Medicine safely.';
      }
    }
  } else if (node?.kind === 'shipwreck') {
    if (choiceId === 'assault') {
      if (passed) {
        addCargoWeapon('rifle', 1);
        addCargoRes('silver', 145);
        addCargoRes('steel', 25);
        if (state.research.activeTech) state.research.progress[state.research.activeTech] += 38;
        lootMsg =
          'Vault turrets suppressed from range! +38 Tech RP transmitted; 1x Bolt Rifle, +145 Silver & +25 Steel packed for return.';
      } else if (!squadHasRanged) {
        addCargoRes('silver', 40);
        team.forEach((p) => applyExpeditionWound(p, 26, 'Vault turret burst wound', rng));
        lootMsg =
          'Melee-only scouts (-5 range penalty) took heavy Vault turret fire trying to close distance (-26 HP limb wounds); retreated with only +40 Silver.';
      } else {
        addCargoRes('silver', 75);
        addCargoRes('steel', 20);
        team.forEach((p) => applyExpeditionWound(p, 14, 'Vault turret graze', rng));
        lootMsg =
          'Automated Vault turrets forced your ranged squad behind cover (-14 HP wounds); withdrew with +75 Silver & +20 Steel.';
      }
    } else if (choiceId === 'commune') {
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += passed ? 36 : 18;
      }
      addCargoRes('silver', passed ? 95 : 50);
      addCargoRes('medicine', passed ? 2 : 1);
      if (!passed && team[0]) {
        applyExpeditionWound(team[0], 4, 'Relay feedback shock', rng);
      }
      lootMsg = passed
        ? 'Spoofed Vault turret IFF from cover (no firearm needed): +36 Tech RP transmitted; +95 Silver & +2 Medkits packed for return (zero weapon drop).'
        : 'Partial IFF spoof before Vault lockout (no firearm needed): +18 Tech RP transmitted; +50 Silver & +1 Medicine packed for return.';
    } else {
      // salvage / distraction
      if (passed) {
        addCargoRes('steel', 55);
        addCargoRes('silver', 85);
        if (state.research.activeTech) state.research.progress[state.research.activeTech] += 12;
        lootMsg =
          'Decoy flare lured outer Vault drones off-axis! Stripped exterior alloy plates cleanly (+12 Tech RP, +55 Steel & +85 Silver packed for return).';
      } else {
        addCargoRes('steel', 35);
        addCargoRes('silver', 55);
        if (state.research.activeTech) state.research.progress[state.research.activeTech] += 6;
        if (team[0]) applyExpeditionWound(team[0], 6, 'Outer drone scrape', rng);
        lootMsg =
          'Outer patrol drone grazed a scout (-6 HP) during decoy withdrawal; stripped +35 Steel & +55 Silver safely.';
      }
    }
  } else if (node?.kind === 'pirate_camp') {
    if (choiceId === 'ambush') {
      if (passed) {
        addCargoRes('silver', 185);
        addCargoWeapon('rifle', 1);
        adjustFactionGoodwill(state, 'outlander_union', 25);
        lootMsg = 'Crushed Bloodclaw camp! +25 Outlander Goodwill; +185 Silver & 1x Bolt Rifle packed for return!';
      } else {
        addCargoRes('silver', 80);
        team.forEach((p) => (p.hp = Math.max(30, p.hp - 14)));
        lootMsg = 'Skirmished with Bloodclaw guards and withdrew with +80 Silver packed for return.';
      }
      recordExpeditionSiteAction(state, node.id, 'raid', passed, true, lootMsg);
    } else if (choiceId === 'sabotage') {
      addCargoRes('silver', passed ? 120 : 70);
      addCargoRes('steel', passed ? 40 : 25);
      adjustFactionGoodwill(state, 'starfarer_guild', passed ? 18 : 10);
      lootMsg = passed
        ? 'Sabotaged raider fuel depot! +18 Guild Goodwill; +120 Silver & +40 Steel packed for return.'
        : 'Damaged raider supplies: +10 Guild Goodwill; +70 Silver & +25 Steel packed for return.';
      recordExpeditionSiteAction(state, node.id, 'sabotage', passed, !passed, lootMsg);
    } else {
      addCargoRes('silver', 95);
      addCargoRes('medicine', 3);
      lootMsg = 'Clean stealth heist! +95 Silver & +3 Medicine packed for return without a scratch.';
      recordExpeditionSiteAction(state, node.id, 'stealth_steal', true, false, lootMsg);
    }
  } else if (node?.kind === 'smuggler') {
    if (choiceId === 'hack') {
      if (passed) {
        addCargoWeapon('smg', 1);
        addCargoRes('silver', 115);
        lootMsg = 'Cracked smuggler vault! 1x Heavy SMG & +115 Silver packed for return!';
      } else {
        addCargoRes('silver', 65);
        lootMsg = 'Cipher tripped an alarm — team escaped with +65 Silver packed for return.';
      }
    } else if (choiceId === 'cache') {
      addCargoRes('steel', passed ? 50 : 30);
      addCargoRes('meal', passed ? 6 : 3);
      adjustFactionGoodwill(state, 'starfarer_guild', passed ? 15 : 8);
      lootMsg = passed
        ? 'Brokered smuggler supply cache: +15 Starfarer Goodwill; +50 Steel & +6 Meals packed for return.'
        : 'Secured small cache: +8 Starfarer Goodwill; +30 Steel & +3 Meals packed for return.';
    } else {
      addCargoRes('medicine', 4);
      addCargoRes('silver', 80);
      lootMsg = 'Fair relay barter complete: +4 Medicine & +80 Silver packed for return.';
    }
  } else if (node?.kind === 'shrine') {
    if (choiceId === 'study') {
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += passed ? 45 : 25;
      }
      addCargoRes('silver', passed ? 90 : 45);
      lootMsg = passed
        ? 'Decoded Monolith glyphs! +45 Research RP transmitted; +90 Silver packed for return.'
        : 'Sketched partial glyphs: +25 Research RP transmitted; +45 Silver packed for return.';
    } else if (choiceId === 'cache') {
      addCargoRes('stone', passed ? 35 : 20);
      addCargoRes('medicine', passed ? 4 : 2);
      adjustFactionGoodwill(state, 'outlander_union', passed ? 20 : 10);
      lootMsg = passed
        ? 'Built Pilgrim Field Cache! +20 Outlander Goodwill; +35 Stone & +4 Medicine packed for return.'
        : 'Left pilgrim supplies: +10 Outlander Goodwill; +20 Stone & +2 Medicine packed for return.';
    } else {
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += 24;
      }
      for (const p of state.pawns) {
        if (p.faction === 'colony' && !p.dead) {
          p.thoughts.push({
            id: 'monolith_clarity',
            label: 'Whispering Monolith clarity',
            moodDelta: 10,
            expiresAt: state.gameTime + 260,
          });
        }
      }
      lootMsg = 'Quiet vigil complete: +24 Research RP & colony-wide +10 Inspiration Mood!';
    }
  } else if (node?.kind === 'echo_city') {
    const echo = findEchoForNode(state, node);
    const isAbandoned = !echo || echo.status === 'abandoned' || echo.population <= 0;

    if (isAbandoned) {
      if (choiceId === 'leave_memorial') {
        for (const p of state.pawns) {
          if (p.faction === 'colony' && !p.dead) {
            p.thoughts.push({
              id: 'echo_memorial',
              label: `Honored ${echo?.name ?? 'legacy outpost'} monument`,
              moodDelta: 10,
              expiresAt: state.gameTime + 320,
            });
          }
        }
        if (echo) {
          pushEchoChronicle(
            echo,
            `Day ${state.day}: Scouts raised a frontier monument and left the silent ruins untouched.`
          );
          syncEchoColonyWorldLinks(state, echo);
        }
        markEchoResolved = true;
        lootMsg = `Raised a frontier monument at ${echo?.name ?? node.name}. Colony inspired (+10 Mood) and site permanently honored.`;
      } else {
        // salvage_all: recover strictly whatever REAL leftover supplies exist in echo.stockpile
        const sp = echo
          ? ensureEchoStockpile(echo)
          : { wood: 0, steel: 0, stone: 0, meal: 0, medicine: 0, silver: 0 };
        const total = sp.wood + sp.steel + sp.stone + sp.meal + sp.medicine + sp.silver;
        if (total <= 0) {
          lootMsg = `Searched ${echo?.name ?? node.name}'s empty storeroom — nothing remains to recover.`;
        } else {
          const recoveredText = formatStockpileSummary(sp);
          addCargoRes('wood', sp.wood);
          addCargoRes('steel', sp.steel);
          addCargoRes('stone', sp.stone);
          addCargoRes('meal', sp.meal);
          addCargoRes('medicine', sp.medicine);
          addCargoRes('silver', sp.silver);
          if (echo) {
            echo.stockpile = { wood: 0, steel: 0, stone: 0, meal: 0, medicine: 0, silver: 0 };
          }
          lootMsg = `Packed all leftover storeroom supplies from ${echo?.name ?? node.name} (${recoveredText}) for return. Outpost stripped clean.`;
        }
        if (echo) {
          echo.salvaged = true;
          pushEchoChronicle(
            echo,
            `Day ${state.day}: Expedition salvaged all remaining storeroom supplies from ${echo.name}.`
          );
          syncEchoColonyWorldLinks(state, echo);
        }
        markEchoResolved = true;
      }
    } else {
      // Living autonomous Echo Colony — ZERO conjured resources!
      const sp = ensureEchoStockpile(echo);
      const leader = echo.leaderName ?? 'the settlement council';

      if (choiceId === 'aid') {
        const aidEval = evaluateEchoAidRequest(state, echo);
        const worldDay = getWorldDay(state);
        if (!aidEval.approved) {
          lootMsg = aidEval.message;
          pushEchoChronicle(
            echo,
            `World Day ${worldDay} (Day ${state.day}): ${leader} declined aid request from ${state.colonyName} (${aidEval.refusalReason ?? 'refused'}).`
          );
        } else {
          const { steel: giveSteel, meal: giveMeal, silver: giveSilver } = aidEval.grant;
          sp.steel -= giveSteel;
          sp.meal -= giveMeal;
          sp.silver -= giveSilver;
          addCargoRes('steel', giveSteel);
          addCargoRes('meal', giveMeal);
          addCargoRes('silver', giveSilver);
          echo.lastAidDay = state.day;
          (echo as EchoColonyRecordWithCalendar).lastAidWorldDay = worldDay;

          const parts: string[] = [];
          if (giveSteel > 0) parts.push(`+${giveSteel} Steel`);
          if (giveMeal > 0) parts.push(`+${giveMeal} Meals`);
          if (giveSilver > 0) parts.push(`+${giveSilver} Silver`);

          if (sp.meal < echo.population * 2) {
            echo.status = 'struggling';
          }
          lootMsg = aidEval.message;
          pushEchoChronicle(
            echo,
            `World Day ${worldDay} (Day ${state.day}): ${leader} transferred surplus aid (${parts.join(', ')}) to ${state.colonyName}.`
          );
        }
      } else if (choiceId === 'exchange') {
        if (state.resources.silver >= 35) {
          state.resources.silver -= 35;
          sp.silver = Math.min(2500, sp.silver + 35);

          const medTransfer = Math.min(passed ? 3 : 2, sp.medicine);
          const steelTransfer = Math.min(passed ? 25 : 15, sp.steel);
          sp.medicine -= medTransfer;
          sp.steel -= steelTransfer;
          addCargoRes('medicine', medTransfer);
          addCargoRes('steel', steelTransfer);

          const rp = passed ? 28 : 16;
          if (state.research.activeTech) {
            state.research.progress[state.research.activeTech] += rp;
          }
          echo.goodwill = Math.min(100, echo.goodwill + 4);

          const tradedGoods: string[] = [];
          if (medTransfer > 0) tradedGoods.push(`+${medTransfer} Medicine`);
          if (steelTransfer > 0) tradedGoods.push(`+${steelTransfer} Steel`);
          const goodsNote =
            tradedGoods.length > 0
              ? `${tradedGoods.join(' & ')} packed for return`
              : 'storeroom had no spare Meds/Steel';
          lootMsg = `Fair barter with ${echo.name}: paid 35 Silver, received +${rp} Tech RP immediately (${goodsNote}).`;
          pushEchoChronicle(
            echo,
            `Day ${state.day}: Fair barter with ${state.colonyName} (+35 Silver received; traded ${tradedGoods.length > 0 ? tradedGoods.join(', ') : 'blueprints only'}).`
          );
        } else {
          const rp = passed ? 18 : 10;
          if (state.research.activeTech) {
            state.research.progress[state.research.activeTech] += rp;
          }
          lootMsg = `Insufficient Silver (need 35 for goods barter) — ${leader} shared technical notes instead (+${rp} Tech RP).`;
          pushEchoChronicle(
            echo,
            `Day ${state.day}: Exchanged frontier blueprints with ${state.colonyName} (no goods traded).`
          );
        }
      } else {
        // diplomacy: Strengthen Alliance & Share Intel
        echo.goodwill = Math.min(100, echo.goodwill + 12);
        const recentlySharedIntel = (echo.chronicle ?? []).some((line) => {
          const m = line.match(/^Day (\d+): Shared scouting intel/);
          return m ? state.day - Number(m[1]) < 3 : false;
        });
        if (!recentlySharedIntel) {
          if (state.research.activeTech) {
            state.research.progress[state.research.activeTech] += 12;
          }
          lootMsg = `Strengthened alliance with ${echo.name} (+12 Goodwill -> ${echo.goodwill}) and shared scouting intel (+12 Tech RP)!`;
          pushEchoChronicle(
            echo,
            `Day ${state.day}: Shared scouting intel & strengthened alliance with ${state.colonyName} (+12 Goodwill).`
          );
        } else {
          lootMsg = `Strengthened alliance with ${echo.name} (+12 Goodwill -> ${echo.goodwill}). Sector intel was already up to date.`;
          pushEchoChronicle(
            echo,
            `Day ${state.day}: Diplomatic delegation from ${state.colonyName} improved relations (+12 Goodwill).`
          );
        }
      }

      syncEchoColonyWorldLinks(state, echo);
    }
  } else {
    if (choiceId === 'explore') {
      addCargoRes('wood', passed ? 50 : 30);
      addCargoRes('steel', passed ? 55 : 28);
      addCargoRes('silver', passed ? 90 : 45);
      if (state.research.activeTech) {
        state.research.progress[state.research.activeTech] += passed ? 24 : 12;
      }
      lootMsg = passed
        ? 'Breached sealed market vault: +24 Tech RP transmitted; +50 Wood, +55 Steel & +90 Silver packed for return!'
        : 'Cleared collapsed doorway: +12 Tech RP transmitted; +30 Wood, +28 Steel & +45 Silver packed for return.';
    } else if (choiceId === 'cache') {
      addCargoRes('wood', 40);
      addCargoRes('steel', 30);
      addCargoRes('meal', 6);
      addCargoRes('silver', 65);
      lootMsg = 'Established ruins Field Cache: +40 Wood, +30 Steel, +6 Meals & +65 Silver packed for return.';
    } else {
      addCargoRes('meal', 4);
      addCargoRes('medicine', 3);
      addCargoRes('silver', 55);
      lootMsg = 'Safe surface salvage: +4 Meals, +3 Medicine & +55 Silver packed for return.';
    }
  }

  // Record persistent claim ID, visits, and one-time chain unlock!
  if (node) {
    const isEcho = node.kind === 'echo_city';
    if (!node.claimedIds) node.claimedIds = [];
    const claimId = isEcho
      ? `claim_${node.id}_d${state.day}_v${(node.visits ?? 0) + 1}`
      : `claim_${node.id}`;
    if (!node.claimedIds.includes(claimId)) {
      node.claimedIds.push(claimId);
    }
    exp.claimId = claimId;

    if (!isEcho) {
      node.resolved = true;
    } else if (markEchoResolved) {
      node.resolved = true;
    }

    node.mysteryStage = 2;
    node.visits = (node.visits ?? 0) + 1;

    // One-time chain unlock: never repeat unlock notifications!
    if (node.nextNodeId && !node.unlockedNext) {
      const next = state.worldNodes?.find((n) => n.id === node.nextNodeId);
      if (next) {
        next.discovered = true;
        node.unlockedNext = true;
        lootMsg = `${lootMsg} Unlocked ${next.name}!`;
      }
    }

    // Wave 19/21: 1-of-1 Final Mystery Chain Vault Frontier Relic discovery (Stage-3 Signal 404 & Stage-2 Observatory/Sanatorium, strictly once per world)
    const vaultRelicId = MYSTERY_VAULT_RELIC_BY_NODE[node.id];
    if (vaultRelicId) {
      const award = awardFrontierRelic(state, vaultRelicId);
      if (award.ok && award.relic) {
        lootMsg = `${lootMsg} Recovered unique Frontier Relic: ${award.relic.name} (${award.relic.effectLabel})!`;
      }
    }

    node.resolvedDay = state.day;
    node.resolvedOutcome = lootMsg;
  } else {
    exp.claimId = `claim_${exp.id}`;
  }

  // Attach physical cargo for delivery ONLY when team returns home
  const hasResCargo = Object.keys(cargoResources).length > 0;
  const hasWeaponCargo = Object.keys(cargoWeapons).length > 0;
  if (hasResCargo || hasWeaponCargo) {
    exp.pendingLoot = {
      resources: hasResCargo ? cargoResources : undefined,
      weapons: hasWeaponCargo ? cargoWeapons : undefined,
      delivered: false,
    };
  }

  const returnSpeedMult = getRelicEffectModifiers(state).expeditionSpeedMult;
  exp.status = 'returning';
  exp.lootLog = lootMsg;
  exp.returnsAt = state.gameTime + EXPEDITION_RETURN_SEC / returnSpeedMult;
  sound.play('trade');
  return lootMsg;
}

export function buildEchoRecordFromState(
  state: GameState,
  wealth: number,
  migratingPawnIds: string[] = []
): EchoColonyRecord {
  const migratingIdSet = new Set(migratingPawnIds);
  const seenRemainingIds = new Set<string>();
  const remainingPawns: Pawn[] = [];
  for (const p of state.pawns) {
    if (p.faction !== 'colony' || p.dead) continue;
    if (migratingIdSet.has(p.id)) continue;
    if (seenRemainingIds.has(p.id)) continue;
    seenRemainingIds.add(p.id);
    remainingPawns.push(p);
  }
  const remainingPop = remainingPawns.length;

  const campLabel = state.firstLight?.campLabel?.trim() || undefined;
  const campBannerColor = state.firstLight?.campBannerColor?.trim() || undefined;

  // Snapshot REAL leftover stockpile (clamped >= 0 rounded integers, NEVER conjured!)
  const stockpile: EchoColonyStockpile = {
    wood: Math.max(0, Math.round(state.resources.wood ?? 0)),
    steel: Math.max(0, Math.round(state.resources.steel ?? 0)),
    stone: Math.max(0, Math.round(state.resources.stone ?? 0)),
    meal: Math.max(0, Math.round(state.resources.meal ?? 0)),
    medicine: Math.max(0, Math.round(state.resources.medicine ?? 0)),
    silver: Math.max(0, Math.round(state.resources.silver ?? 0)),
  };

  const edicts: EdictId[] = state.activeEdict ? [state.activeEdict] : [];

  if (remainingPop === 0) {
    return stampEchoWorldCalendar(state, {
      id: uid('echo'),
      name: state.colonyName,
      biome: state.biome,
      dayFounded: 1,
      dayArchived: state.day,
      population: 0,
      wealth: Math.max(0, Math.round(wealth)),
      goodwill: 0,
      legacyBonus: 'Abandoned Outpost (Leftover Stockpile Only)',
      status: 'abandoned',
      leaderName: null,
      leaderTrait: undefined,
      remainingRoster: [],
      stockpile,
      edicts,
      salvaged: false,
      ...(campLabel ? { campLabel } : {}),
      ...(campBannerColor ? { campBannerColor } : {}),
      chronicle: [
        `Day ${state.day}: All residents departed during Echo Migration. Settlement stands silent.`,
      ],
    });
  }

  // Pick REAL leader among remainingPawns: keep mayor if staying, else highest intellectual + social
  let leader = remainingPawns.find((p) => p.id === state.mayorId);
  if (!leader) {
    leader = [...remainingPawns].sort((a, b) => {
      const scoreA =
        a.skills.intellectual * 5 +
        (a.social ?? 50) * 0.5 +
        (a.trait === 'Kind' || a.trait === 'Socialite' ? 15 : 0);
      const scoreB =
        b.skills.intellectual * 5 +
        (b.social ?? 50) * 0.5 +
        (b.trait === 'Kind' || b.trait === 'Socialite' ? 15 : 0);
      return scoreB - scoreA;
    })[0];
  }

  const avgMood = remainingPawns.reduce((sum, p) => sum + p.mood, 0) / remainingPop;
  const status: 'thriving' | 'struggling' =
    avgMood >= 50 && stockpile.meal >= remainingPop * 2 ? 'thriving' : 'struggling';

  const orderedRemaining = [
    leader,
    ...remainingPawns.filter((p) => p.id !== leader.id && !migratingIdSet.has(p.id)),
  ];
  const remainingRoster = orderedRemaining.slice(0, 12).map((p) => ({
    name: p.name,
    trait: p.trait,
    role: getPrimaryRoleLabel(p),
  }));

  const baseGoodwill = status === 'thriving' ? (avgMood >= 65 ? 65 : 50) : 30;
  const goodwill = Math.max(
    10,
    Math.min(100, baseGoodwill - (edicts.includes('martial_law') ? 10 : 0))
  );

  return stampEchoWorldCalendar(state, {
    id: uid('echo'),
    name: state.colonyName,
    biome: state.biome,
    dayFounded: 1,
    dayArchived: state.day,
    population: remainingPop,
    wealth: Math.max(0, Math.round(wealth)),
    goodwill,
    legacyBonus:
      status === 'thriving'
        ? 'Autonomous Echo Ally · Surplus Aid & Trade'
        : 'Struggling Outpost · Rationing Supplies',
    status,
    leaderName: leader.name,
    leaderTrait: leader.trait,
    remainingRoster,
    stockpile,
    edicts,
    salvaged: false,
    ...(campLabel ? { campLabel } : {}),
    ...(campBannerColor ? { campBannerColor } : {}),
    chronicle: [
      `Day ${state.day}: ${leader.name} assumed leadership of ${remainingPop} remaining settler${remainingPop > 1 ? 's' : ''} after Echo Migration.`,
    ],
  });
}

/**
 * P0-02 Arbitrage-Proof Market Pricing:
 * Market multipliers ONLY scale the Silver leg (never item quantity!), clamped to [0.82, 1.25].
 * Enforces canonical spread bounds relative to BASE_UNIT_PRICES so for every resource R:
 *   sellUnitPrice <= 0.88 * base * mult
 *   buyUnitPrice  >= 1.25 * base * mult
 * Guaranteeing buyUnitPrice >= 1.42 * sellUnitPrice (> 1.35x) — ZERO arbitrage possible.
 */
export function bluntTrade(state: GameState) {
  const traders = state.pawns.filter(p => availableForAssignment(state, p));
  return traders.length > 0 && traders.every(p => p.origin?.socialSkill === 0);
}

export function getOfferEffectivePrice(
  offer: TradeOffer,
  marketMultipliers?: Partial<Record<ExtendedResourceType, number>>,
  state?: GameState
): { giveAmount: number; receiveAmount: number; unitPrice: number } {
  const resolvedMults: Partial<Record<ExtendedResourceType, number>> | undefined =
    marketMultipliers ??
    state?.marketMultipliers ??
    (state ? getRegionalMarketModifiers(state).effectiveMultipliers : undefined);
  const mult = clampMarketMult(resolvedMults?.[offer.resource]);
  const rawBaseUnit = BASE_UNIT_PRICES[offer.resource];
  const baseUnit =
    typeof rawBaseUnit === 'number' && Number.isFinite(rawBaseUnit) && rawBaseUnit > 0
      ? rawBaseUnit
      : 1;
  const fairUnit = baseUnit * mult;
  const blunt = Boolean(state && bluntTrade(state));

  if (offer.side === 'sell') {
    const giveAmount = Math.max(1, Math.round(offer.give.amount)); // Item quantity is NEVER scaled
    const scaledSilver = Math.max(1, Math.round(offer.receive.amount * mult));
    const maxAllowedSilver = Math.max(1, Math.floor(giveAmount * fairUnit * 0.88));
    const receiveAmount = Math.max(
      1,
      Math.floor(Math.min(scaledSilver, maxAllowedSilver) * (blunt ? 0.9 : 1))
    );
    const unitPrice = Number((receiveAmount / Math.max(1, giveAmount)).toFixed(2));
    return { giveAmount, receiveAmount, unitPrice };
  }

  // Buy offer: give silver, receive fixed item quantity
  const receiveAmount = Math.max(1, Math.round(offer.receive.amount)); // Item quantity is NEVER scaled
  const scaledSilver = Math.max(1, Math.round(offer.give.amount * mult));
  const minAllowedSilver = Math.max(1, Math.ceil(receiveAmount * fairUnit * 1.25));
  // Strict zero-arbitrage invariant across EVERY commodity and EVERY bundle size (Q >= 1):
  // Guarantee effectiveBuyPrice > effectiveSellPrice with >= 20% spread (buy >= sell * 1.25 and buy >= sell + 1).
  const maxMirrorSellSilver = Math.max(1, Math.floor(receiveAmount * fairUnit * 0.88));
  const minSpreadSilver = Math.max(
    minAllowedSilver,
    Math.ceil(maxMirrorSellSilver * 1.25),
    maxMirrorSellSilver + 1
  );
  const giveAmount = Math.ceil(Math.max(scaledSilver, minSpreadSilver) * (blunt ? 1.1 : 1));
  const unitPrice = Number((giveAmount / Math.max(1, receiveAmount)).toFixed(2));
  return { giveAmount, receiveAmount, unitPrice };
}

/**
 * Legacy wrapper kept for backwards compatibility: NEVER scales non-silver item quantities,
 * and clamps any silver multiplier to [0.82, 1.25]. Prefer getOfferEffectivePrice(offer, mults).
 */
export function getDynamicTradeAmount(
  state: GameState,
  resType: ResourceType,
  baseAmount: number
): number {
  if (resType !== 'silver') {
    return Math.max(1, Math.round(baseAmount));
  }
  const mult = clampMarketMult(state.marketMultipliers?.silver);
  return Math.max(1, Math.round(baseAmount * mult));
}

export function getNextBiome(current: BiomeType): BiomeType {
  if (current === 'temperate') return 'tundra';
  if (current === 'tundra') return 'desert';
  return 'temperate';
}

export type VaultLoadoutProfile = 'knife_only' | 'ranged_rifle' | 'mixed_squad';
export type VaultApproachId = 'assault' | 'commune' | 'salvage';

export interface VaultApproachMetrics {
  loadout: VaultLoadoutProfile;
  approach: VaultApproachId;
  seeds: number;
  passRate: number;
  avgWounds: number;
  avgTravelHours: number;
  avgMealsConsumed: number;
  campRiskCount: number;
  techRpAvg: number;
  weaponDrops: number;
}

export interface Vault30SeedComparisonResult {
  seeds: number;
  profiles: Record<VaultLoadoutProfile, Record<VaultApproachId, VaultApproachMetrics>>;
  rows: VaultApproachMetrics[];
}

function createSeededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) | 0;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r = (r + Math.imul(r ^ (r >>> 7), 61 | r)) ^ r;
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Deterministic 30-seed comparison runner evaluating knife_only, ranged_rifle,
 * and mixed_squad across the 3 Archon Orbital Vault approaches (assault, commune, salvage).
 */
export function runVault30SeedComparison(
  createStateFn: () => GameState
): Vault30SeedComparisonResult {
  const SEEDS = 30;
  const loadouts: VaultLoadoutProfile[] = ['knife_only', 'ranged_rifle', 'mixed_squad'];
  const approaches: VaultApproachId[] = ['assault', 'commune', 'salvage'];
  const noopAlert = () => {};

  const profiles = {} as Record<VaultLoadoutProfile, Record<VaultApproachId, VaultApproachMetrics>>;
  const rows: VaultApproachMetrics[] = [];

  loadouts.forEach((loadout, loadoutIdx) => {
    profiles[loadout] = {} as Record<VaultApproachId, VaultApproachMetrics>;

    approaches.forEach((approach, approachIdx) => {
      let passes = 0;
      let totalWounds = 0;
      let totalTravelHours = 0;
      let totalMeals = 0;
      let campRiskCount = 0;
      let totalTechRp = 0;
      let weaponDrops = 0;

      for (let seed = 1; seed <= SEEDS; seed++) {
        const rng = createSeededRng(seed * 7919 + loadoutIdx * 353 + approachIdx * 97 + 13);
        const state = createStateFn();
        if (!state.worldNodes) state.worldNodes = createWorldNodes(state.echoColonies);
        const vault = state.worldNodes.find((n) => n.id === 'node_ancient_vault');
        if (vault) {
          vault.discovered = true;
          vault.resolved = false;
          vault.visits = 0;
          (vault as WorldNodeWithClaims).claimedIds = [];
        }
        state.activeExpeditions = [];
        const activeTech = state.research.activeTech ?? 'electricity';
        state.research.activeTech = activeTech;
        state.research.progress[activeTech] = 0;

        const living = state.pawns.filter(
          (p) => p.faction === 'colony' && !p.dead && !p.downed
        );
        const squad = living.slice(0, Math.min(2, living.length));
        const squadIds = squad.map((p) => p.id);

        const jitterA = Math.floor(rng() * 3); // 0..2
        const jitterB = Math.floor(rng() * 2); // 0..1

        squad.forEach((p, idx) => {
          p.hp = p.maxHp;
          p.bleeding = 0;
          p.hasBionic = false;
          p.bodyParts = createHealthyParts(p.maxHp);
          if (loadout === 'knife_only') {
            p.weapon = idx === 0 ? 'knife' : 'fists';
            p.skills.shooting = (idx === 0 ? 4 : 3) + jitterA;
            p.skills.intellectual = 4 + (idx === 0 ? jitterA : jitterB);
            p.skills.melee = 4 + (idx === 0 ? jitterA : jitterB);
          } else if (loadout === 'ranged_rifle') {
            p.weapon = idx === 0 ? 'rifle' : 'pistol';
            p.skills.shooting = 4 + (idx === 0 ? jitterA : jitterB);
            p.skills.intellectual = 4 + (idx === 0 ? jitterB : jitterA);
            p.skills.melee = 3 + jitterB;
          } else {
            // mixed_squad: 1 ranged point scout (pistol) + 1 melee/intellect specialist (knife)
            if (idx === 0) {
              p.weapon = 'pistol';
              p.skills.shooting = 4 + jitterA;
              p.skills.intellectual = 4 + jitterB;
              p.skills.melee = 3 + jitterB;
            } else {
              p.weapon = 'knife';
              p.skills.shooting = 3 + jitterB;
              p.skills.intellectual = 5 + jitterA;
              p.skills.melee = 5 + jitterA;
            }
          }
        });

        const briefing = getExpeditionBriefingSummary(state, 'node_ancient_vault', squadIds);
        totalTravelHours += briefing.travelHours;
        totalMeals += briefing.mealConsumptionEstimate;
        if (!briefing.doctorStayingHome || briefing.stayingCount === 0) {
          campRiskCount += 1;
        }

        const hpBefore = squad.map((p) => p.hp);
        const weaponsBefore = Object.values(state.weaponStash ?? {}).reduce(
          (sum, n) => sum + (n ?? 0),
          0
        );

        const launched = launchExpedition(state, 'node_ancient_vault', squadIds, noopAlert);
        if (!launched) continue;

        const exp = state.activeExpeditions[0];
        if (!exp) continue;
        state.gameTime = exp.arrivesAt + 0.1;
        stepExpeditions(state, noopAlert);

        resolveExpeditionChoice(state, exp.id, approach, rng);

        state.gameTime = exp.returnsAt + 0.1;
        stepExpeditions(state, noopAlert);

        const woundsPerScout =
          squad.reduce((sum, p, idx) => sum + Math.max(0, hpBefore[idx] - p.hp), 0) /
          Math.max(1, squad.length);
        const techGain = state.research.progress[activeTech] ?? 0;
        const weaponsAfter = Object.values(state.weaponStash ?? {}).reduce(
          (sum, n) => sum + (n ?? 0),
          0
        );
        const gotWeapon = weaponsAfter > weaponsBefore;

        const didPass =
          approach === 'assault'
            ? gotWeapon
            : approach === 'commune'
              ? techGain >= 30
              : woundsPerScout === 0;

        if (didPass) passes += 1;
        if (gotWeapon) weaponDrops += 1;
        totalWounds += woundsPerScout;
        totalTechRp += techGain;
      }

      const metrics: VaultApproachMetrics = {
        loadout,
        approach,
        seeds: SEEDS,
        passRate: Number((passes / SEEDS).toFixed(3)),
        avgWounds: Number((totalWounds / SEEDS).toFixed(2)),
        avgTravelHours: Number((totalTravelHours / SEEDS).toFixed(1)),
        avgMealsConsumed: Number((totalMeals / SEEDS).toFixed(2)),
        campRiskCount,
        techRpAvg: Number((totalTechRp / SEEDS).toFixed(2)),
        weaponDrops,
      };
      profiles[loadout][approach] = metrics;
      rows.push(metrics);
    });
  });

  return {
    seeds: SEEDS,
    profiles,
    rows,
  };
}

// ============================================================================
// Wave 8 (W8-E): Clanfolk Inn, Travellers & Seasonal Workers (Live Daily Loop)
// ============================================================================

export interface ColonyInnCapacity {
  totalBeds: number;
  residentCount: number;
  activeGuests: number;
  spareBeds: number;
  spareMeals: number;
  bedComfortScore: number; // 0..100
  hasVacancy: boolean;
}

export interface FrontierInnDayResult {
  capacity: ColonyInnCapacity;
  arrivedGuest: LodgingGuest | null;
  silverEarned: number;
  workHoursGained: number;
  seasonalHarvestBonus: number;
  gossipSharedCount: number;
  departedIds: string[];
  returnedGuestEvents: Array<{ guestId: string; status: string }>;
}

const INN_GUEST_NAMES = [
  'Bram Kell',
  'Orla Fen',
  'Dax Corwin',
  'Soraia Vale',
  'Hollis Reed',
  'Yara Moss',
  'Tamsin Crow',
  'Niko Harrow',
];

const INN_GUEST_SKILLS = ['growing', 'construction', 'cooking', 'mining', 'medical'] as const;

function innHash32(str: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Pure read-only audit of colony lodging readiness (spare beds, meal cushion,
 * and room comfort from built floors/lamps/heaters/tables).
 */
export function evaluateColonyInnCapacity(state: GameState): ColonyInnCapacity {
  const residents = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
  );
  const mod = ensureGeopoliticsLegacy17(state);
  const activeGuests = mod.lodgingGuests.filter((g) => g.status === 'staying').length;

  let totalBeds = 0;
  let comfortPoints = 45;
  let hasTable = false;
  let hasWarmth = false;
  let pavedBedTiles = 0;

  for (const row of state.tiles ?? []) {
    for (const tile of row) {
      const st = tile.structure?.type;
      if (st === 'bed') {
        totalBeds += 1;
        if (tile.terrain === 'wood_floor' || tile.terrain === 'stone_floor') {
          pavedBedTiles += 1;
        }
      } else if (st === 'table') {
        hasTable = true;
      } else if (st === 'heater' || st === 'campfire' || st === 'torch') {
        hasWarmth = true;
      }
    }
  }

  if (pavedBedTiles > 0) comfortPoints += Math.min(20, pavedBedTiles * 5);
  if (hasTable) comfortPoints += 12;
  if (hasWarmth) comfortPoints += 10;
  if ((state.resources.meal ?? 0) >= residents.length * 2 + 4) comfortPoints += 8;
  const bedComfortScore = Math.max(25, Math.min(100, comfortPoints));

  const residentMealReserve = (residents.length + 1) * 6;
  const spareBeds = Math.max(0, totalBeds - residents.length - activeGuests);
  const spareMeals = Math.max(0, (state.resources.meal ?? 0) - residentMealReserve);
  const hasVacancy = spareBeds >= 1 && spareMeals >= 4;

  return {
    totalBeds,
    residentCount: residents.length,
    activeGuests,
    spareBeds,
    spareMeals,
    bedComfortScore,
    hasVacancy,
  };
}

/**
 * Admits a paying Clanfolk Traveller or Seasonal Worker when the colony has
 * spare beds and surplus meals (honest fee + seasonal labor, zero free exploits).
 */
export function attractInnTraveller(
  state: GameState,
  options?: { force?: boolean; customName?: string }
): LodgingGuest | null {
  const cap = evaluateColonyInnCapacity(state);
  if (!cap.hasVacancy && !options?.force) return null;
  if (cap.spareBeds < 1) return null;

  const mod = ensureGeopoliticsLegacy17(state);
  const friendlyFactions = (state.factions ?? []).filter(
    (f) => f.kind !== 'pirate' && f.goodwill >= -10
  );
  const originFaction =
    friendlyFactions[
      innHash32(`fac:${state.mapSeed ?? 1}:${state.day}:${mod.lodgingGuests.length}`) %
        Math.max(1, friendlyFactions.length)
    ];
  const originFactionId: FactionId = originFaction?.id ?? 'outlander';

  const h = innHash32(`guest:${state.mapSeed ?? 1}:${state.day}:${mod.lodgingGuests.length}`);
  const guestName =
    options?.customName?.trim() || INN_GUEST_NAMES[h % INN_GUEST_NAMES.length];
  const skill = INN_GUEST_SKILLS[(h >>> 4) % INN_GUEST_SKILLS.length];
  const skillLevel = 4 + ((h >>> 8) % 6); // 4..9 honest seasonal hand
  const comfortTier = cap.bedComfortScore >= 75 ? 2 : cap.bedComfortScore >= 55 ? 1 : 0;
  const dailyBedFeeSilver = 3 + comfortTier; // 3..5 silver/day
  const dailyMealFeeSilver = 2 + (cap.bedComfortScore >= 80 ? 1 : 0); // 2..3 silver/day
  const seasonLengthDays = 5 + ((h >>> 12) % 4); // 5..8 days

  const res = admitLodgingGuest(state, {
    name: guestName,
    originFactionId,
    skill,
    skillLevel,
    dailyBedFeeSilver,
    dailyMealFeeSilver,
    seasonLengthDays,
    availableGuestBeds: cap.activeGuests + cap.spareBeds,
  });
  return res.ok ? res.guest ?? null : null;
}

function pushInnWorldNews(state: GameState, line: string): void {
  if (!Array.isArray(state.worldNews)) state.worldNews = [];
  const trimmed = line.trim();
  if (!trimmed || state.worldNews[0] === trimmed) return;
  state.worldNews.unshift(trimmed);
  if (state.worldNews.length > 8) state.worldNews.length = 8;
}

/**
 * Daily Clanfolk Inn & Seasonal Workers tick wired directly into `stepLivingWorldDay`:
 * 1) Steps staying guests (silver for bed/meals, seasonal labor, hospitality, departures)
 * 2) Applies honest bounded seasonal labor help (farm harvest or wood haul)
 * 3) Spreads regional gossip about active `histfigs` / corridors into worldNews & eyewitnessIntel
 * 4) Attracts a new paying traveller when spare beds + safe 3-day meal surplus + calm camp align
 * 5) Lets past departed guests return later as trusted partners or soured rivals!
 */
export function stepFrontierInnDay(
  state: GameState,
  pushAlertFn?: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger',
    fx?: number,
    fy?: number
  ) => void
): FrontierInnDayResult {
  const mod = ensureGeopoliticsLegacy17(state);
  const cap = evaluateColonyInnCapacity(state);

  let silverEarned = 0;
  let workHoursGained = 0;
  let seasonalHarvestBonus = 0;
  let gossipSharedCount = 0;
  let departedIds: string[] = [];
  const returnedGuestEvents: Array<{ guestId: string; status: string }> = [];

  // 1. Step existing staying guests
  const stayingBefore = mod.lodgingGuests.filter((g) => g.status === 'staying');
  if (stayingBefore.length > 0) {
    const stepRes = stepLodgingGuestsDay(state, {
      mealsProvidedPerGuest: 2,
      bedComfortScore: cap.bedComfortScore,
    });
    silverEarned = stepRes.silverEarned;
    workHoursGained = stepRes.workHoursGained;
    departedIds = stepRes.departedIds;

    // 2. Honest bounded seasonal labor contribution (only if farm zones exist for harvest)
    const hasGrowZone = (state.tiles ?? []).some((row) =>
      row.some((t) => t.zone === 'grow')
    );
    if (workHoursGained >= 4 && hasGrowZone) {
      const harvestHands = stayingBefore.filter(
        (g) => g.skill === 'growing' || g.skill === 'cooking'
      ).length;
      if (harvestHands > 0) {
        seasonalHarvestBonus = Math.min(3, harvestHands);
        state.resources.raw_food = (state.resources.raw_food ?? 0) + seasonalHarvestBonus;
      }
    }

    // 3. Regional gossip from staying travellers about histfigs/corridors into worldNews & eyewitnessIntel
    const { histfigs, corridors } = ensureDynamicHistfigsAndCorridors(state);
    const gossiper = stayingBefore[0];
    if (gossiper && corridors.length > 0) {
      const cor = corridors[(state.day + innHash32(gossiper.id)) % corridors.length];
      const fig = histfigs.find((f) => f.homeCorridorId === cor.corridorId) ?? histfigs[0];
      const gossipLine = fig
        ? `${fig.title} ${fig.name} (${fig.status}) holds sway near ${cor.name} (safety ${cor.safetyScore}, prices ${cor.priceIndexMultiplier}x).`
        : `Caravans on ${cor.name} report safety ${cor.safetyScore} and ${cor.priceIndexMultiplier}x prices.`;
      const originFacName =
        state.factions?.find((f) => f.id === gossiper.originFactionId)?.name ??
        gossiper.originFactionId;
      const gossipListener = state.pawns.find(
        (p) => p.faction === 'colony' && !p.dead && !p.awayOnExpeditionId
      );
      if (gossipListener) {
        emitLiving(state, {
          kind: 'effect',
          action: 'marketGossip',
          plan: `inn-gossip-${state.day}`,
          actor: gossipListener.id,
          x: gossipListener.x,
          y: gossipListener.y,
          text: `${gossiper.name} (${originFacName}) shared road gossip: ${gossipLine}`,
          target: originFacName,
          knownBy: [gossipListener.id],
        });
      }
      if (gossiper.daysStayed <= 1 || gossiper.daysStayed % 3 === 0) {
        recordEyewitnessIntel(state, {
          witnessName: gossiper.name,
          sourceLocationId: cor.corridorId,
          subjectFactionId: gossiper.originFactionId,
          claimKind: cor.crimeIndex >= 50 ? 'imminent_invasion' : 'smuggling_ring',
          credibility: 68,
        });
        pushInnWorldNews(
          state,
          `Day ${state.day}: [Inn Intel] ${gossiper.name} (${originFacName}) reported ${gossipLine}`
        );
        if (state.day >= 5) {
          stepMysteryChainDiscoveries(state, pushAlertFn, `${gossiper.name} (${originFacName})`);
        }
      }
      gossipSharedCount = 1;
    }
  }

  // 4. Departed guests return organically after >= 6 days as partners or rivals
  const today = getWorldDay(state);
  for (const g of mod.lodgingGuests) {
    if (
      (g.status === 'departed_amicable' || g.status === 'departed_soured') &&
      typeof g.departedWorldDay === 'number' &&
      today - g.departedWorldDay >= 6
    ) {
      const ret = triggerGuestReturn(state, g.id, 'partner');
      if (ret.ok && ret.status) {
        returnedGuestEvents.push({ guestId: g.id, status: ret.status });
        if (pushAlertFn) {
          pushAlertFn(
            state,
            ret.status === 'returned_rival'
              ? `Former Guest Turned Rival: ${g.name}`
              : `Former Guest Returned as Partner: ${g.name}`,
            g.returnOutcomeNote ?? `${g.name} returned after staying at your inn.`,
            ret.status === 'returned_rival' ? 'warn' : 'good'
          );
        }
      }
    }
  }

  // 5. Attract a new paying traveller / seasonal hand when colony has spare beds & safe 3-day meal surplus
  const campCalm =
    !state.defense &&
    !state.pendingRaidNegotiation &&
    !state.pawns.some((p) => !p.dead && !p.downed && !p.fleeing && p.faction === 'raider');
  let arrivedGuest: LodgingGuest | null = null;
  const refreshedCap = evaluateColonyInnCapacity(state);
  // Protect the 3-day resident meal buffer: cap concurrent auto-guests to 1 unless spareMeals >= 20
  const maxConcurrentGuests = refreshedCap.spareMeals >= 20 ? 2 : 1;
  const firstArrivalReady = mod.lodgingGuests.length === 0 && state.day >= 5;
  const scheduledArrivalDay = (state.day + Math.floor(state.mapSeed ?? 0)) % 3 === 0;
  if (
    campCalm &&
    state.day >= 3 &&
    refreshedCap.hasVacancy &&
    refreshedCap.activeGuests < Math.min(maxConcurrentGuests, refreshedCap.activeGuests + refreshedCap.spareBeds) &&
    (firstArrivalReady || scheduledArrivalDay)
  ) {
    arrivedGuest = attractInnTraveller(state);
    if (arrivedGuest) {
      const rate = arrivedGuest.dailyBedFeeSilver + arrivedGuest.dailyMealFeeSilver;
      pushInnWorldNews(
        state,
        `Day ${state.day}: [Frontier Inn] ${arrivedGuest.name} checked in (${arrivedGuest.skill} Lv.${arrivedGuest.skillLevel}, ${rate}s/day).`
      );
      if (pushAlertFn) {
        pushAlertFn(
          state,
          `Seasonal Guest Arrived: ${arrivedGuest.name}`,
          `Paying ${rate} silver/day for a spare bed & meals while lending ${arrivedGuest.skill} hands.`,
          'info'
        );
      }
    }
  }

  return {
    capacity: refreshedCap,
    arrivedGuest,
    silverEarned,
    workHoursGained,
    seasonalHarvestBonus,
    gossipSharedCount,
    departedIds,
    returnedGuestEvents,
  };
}

// ============================================================================
// Wave 8 (W8-E): Wealth-Scaled Storyteller Sine Wave Pressure Curve
// ============================================================================

export type StorytellerSinePhase =
  | 'recovery_valley'
  | 'rising_tension'
  | 'crisis_peak'
  | 'cooling_aftermath';

export interface StorytellerSinePressureOptions {
  day?: number;
  periodDays?: number;
  recentLosses?: number;
  daysSinceLastCrisis?: number;
}

export interface StorytellerSinePressureReport {
  day: number;
  periodDays: number;
  storytellerWealth: number;
  wealthBreakdown: {
    itemWealth: number;
    pawnWealth: number;
    buildingWealth: number;
  };
  sineValue: number; // -1.0 (calm valley) .. +1.0 (crisis peak)
  phase: StorytellerSinePhase;
  startingFactor: number;
  difficultyFactor: number;
  adaptationFactor: number;
  raidPoints: number;
  pressureScore: number; // 0..100
  recommendedBeat: 'opportunity_recovery' | 'minor_friction' | 'dramatic_peak';
  antiSpamCooldownActive: boolean;
  summary: string;
}

/**
 * Computes RimFront's smooth Wealth-Scaled Storyteller Sine Wave:
 * - StorytellerWealth = ItemWealth + PawnWealth + 0.5 * BuildingWealth
 * - Smooth sinusoidal wave starting in a calm Day-1 recovery valley (`sine = -1`),
 *   peaking cleanly mid-cycle (`sine = +1`), and dipping back to recovery — zero flat spam!
 * - Post-loss Adaptation relief (`recentLosses`) softens upcoming raid points.
 */
export function computeStorytellerSinePressure(
  state: GameState,
  options?: StorytellerSinePressureOptions
): StorytellerSinePressureReport {
  const day = Math.max(1, Math.floor(options?.day ?? state.day ?? 1));
  const periodDays = Math.max(8, Math.min(28, Math.round(options?.periodDays ?? 14)));
  const recentLosses = Math.max(0, Math.floor(options?.recentLosses ?? 0));
  const daysSinceLastCrisis = Math.max(0, Math.floor(options?.daysSinceLastCrisis ?? 5));

  // 1. RimWorld-style Storyteller Wealth = Items + Pawns + 0.5 * Buildings
  const r = state.resources;
  const itemWealth = Math.round(
    (r.silver ?? 0) * 1 +
      (r.wood ?? 0) * BASE_UNIT_PRICES.wood +
      (r.stone ?? 0) * BASE_UNIT_PRICES.stone +
      (r.steel ?? 0) * BASE_UNIT_PRICES.steel +
      (r.raw_food ?? 0) * BASE_UNIT_PRICES.raw_food +
      (r.meal ?? 0) * BASE_UNIT_PRICES.meal +
      (r.medicine ?? 0) * BASE_UNIT_PRICES.medicine
  );

  const livingColonists = state.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  let pawnWealth = 0;
  for (const p of livingColonists) {
    const skillAvg =
      Object.values(p.skills).reduce((sum, v) => sum + (v ?? 0), 0) /
      Math.max(1, Object.keys(p.skills).length);
    pawnWealth += Math.round(280 + skillAvg * 24 + (p.weapon && p.weapon !== 'fists' ? 85 : 0));
  }

  let rawBuildingValue = 0;
  for (const row of state.tiles ?? []) {
    for (const tile of row) {
      if (!tile.structure) continue;
      const st = tile.structure.type;
      if (st === 'turret' || st === 'solar_panel' || st === 'battery' || st === 'ship_reactor') {
        rawBuildingValue += 180;
      } else if (st === 'stone_wall' || st === 'forge' || st === 'research_bench') {
        rawBuildingValue += 70;
      } else {
        rawBuildingValue += 30;
      }
    }
  }
  const buildingWealth = Math.round(rawBuildingValue * 0.5);
  const storytellerWealth = Math.max(100, itemWealth + pawnWealth + buildingWealth);

  // 2. Smooth sinusoidal wave starting at Day 1 valley (-1.0) -> mid-cycle peak (+1.0) -> recovery valley
  const cyclePos = ((day - 1) % periodDays) / periodDays; // [0, 1)
  const angle = cyclePos * Math.PI * 2 - Math.PI / 2;
  const sineValue = Number(Math.sin(angle).toFixed(4));

  let phase: StorytellerSinePhase;
  if (sineValue <= -0.35) {
    phase = 'recovery_valley';
  } else if (sineValue >= 0.45) {
    phase = 'crisis_peak';
  } else if (cyclePos < 0.5) {
    phase = 'rising_tension';
  } else {
    phase = 'cooling_aftermath';
  }

  // 3. Modifiers: starting grace ramp, difficulty, and post-loss Adaptation relief
  const startingFactor = Number(Math.min(1.0, 0.35 + (day - 1) * 0.075).toFixed(3));
  const difficultyFactor =
    state.difficulty === 'chill' ? 0.72 : state.difficulty === 'merciless' ? 1.32 : 1.0;
  const directorBias =
    state.directorId === 'kestrel' ? 1.12 : state.directorId === 'zero_signal' ? 0.92 : 1.0;

  const lossRelief = recentLosses * 0.18;
  const calmRamp = Math.min(0.25, Math.max(0, daysSinceLastCrisis - 4) * 0.03);
  const adaptationFactor = Number(
    Math.max(0.55, Math.min(1.35, 1.0 - lossRelief + calmRamp)).toFixed(3)
  );

  // 4. Compute RaidPoints & normalized 0..100 pressure score
  const waveNorm = (sineValue + 1) / 2; // 0..1
  const waveScale = 0.45 + waveNorm * 0.85; // 0.45 in valley .. 1.30 at peak
  const baseWealthPoints = Math.pow(storytellerWealth / 450, 0.78) * 95;
  const antiSpamCooldownActive = daysSinceLastCrisis < 3;
  const cooldownMult = antiSpamCooldownActive ? 0.45 : 1.0;

  const raidPoints = Math.max(
    25,
    Math.round(
      baseWealthPoints *
        waveScale *
        startingFactor *
        difficultyFactor *
        directorBias *
        adaptationFactor *
        cooldownMult
    )
  );

  const pressureScore = Math.max(
    0,
    Math.min(
      100,
      Math.round(
        (waveNorm * 62 + Math.min(38, Math.log10(storytellerWealth / 200 + 1) * 24)) *
          adaptationFactor *
          cooldownMult
      )
    )
  );

  const recommendedBeat: StorytellerSinePressureReport['recommendedBeat'] =
    antiSpamCooldownActive || phase === 'recovery_valley' || pressureScore < 36
      ? 'opportunity_recovery'
      : phase === 'crisis_peak' && pressureScore >= 62
        ? 'dramatic_peak'
        : 'minor_friction';

  const summary = `Day ${day} (${phase.replace(/_/g, ' ')}, sine ${sineValue >= 0 ? '+' : ''}${sineValue.toFixed(2)}): wealth ${storytellerWealth}, adaptation ${adaptationFactor}x, raid points ${raidPoints} -> ${recommendedBeat.replace(/_/g, ' ')}.`;

  return {
    day,
    periodDays,
    storytellerWealth,
    wealthBreakdown: {
      itemWealth,
      pawnWealth,
      buildingWealth,
    },
    sineValue,
    phase,
    startingFactor,
    difficultyFactor,
    adaptationFactor,
    raidPoints,
    pressureScore,
    recommendedBeat,
    antiSpamCooldownActive,
    summary,
  };
}

// ============================================================================
// Wave 13 (Track 3): Safe Surplus Autopilot Scouting
// ============================================================================

export interface AutonomousScoutingResult {
  action: 'dispatched' | 'resolved_dilemma' | 'skipped';
  reason?: string;
  expeditionId?: string;
  nodeId?: string;
  scoutPawnId?: string;
  choiceId?: string;
  outcome?: string;
}

const WAVE13_MYSTERY_CHAIN_NODE_IDS = new Set<string>([
  'node_sunken_observatory',
  'node_orbital_archive',
  'node_abandoned_sanatorium',
  'node_cryo_conservatory',
  'node_signal_404',
  'node_bunker_d7',
  'node_ancient_vault',
]);

/**
 * Selects the prudent low-casualty analytical or salvage choice for an
 * Autopilot scout based on the scout's real skills (never suicidally assaulting
 * fortified turrets).
 */
function selectSafeAutonomousChoice(
  state: GameState,
  exp: ExpeditionWithCargo
): string {
  const choices = exp.choices ?? [];
  if (choices.length === 0) return 'strip';

  const team = state.pawns.filter((p) => exp.pawnIds.includes(p.id) && !p.dead);
  const bestSkill = (skill: keyof Pawn['skills']): number =>
    team.length > 0
      ? Math.max(...team.map((p) => (p.skills[skill] ?? 0) + (p.hasBionic ? 3 : 0)))
      : 0;

  const bestIntel = bestSkill('intellectual');
  const bestMed = bestSkill('medical');

  // Explicit node-tailored low-casualty analytical/salvage preferences
  if (exp.nodeId === 'node_sunken_observatory') {
    return bestIntel >= 5 ? 'calibrate' : 'skiff_salvage';
  }
  if (exp.nodeId === 'node_orbital_archive') {
    return bestIntel >= 7 ? 'decode_spindles' : 'strip_outer_spire';
  }
  if (exp.nodeId === 'node_abandoned_sanatorium') {
    if (bestIntel >= 6 && bestIntel > bestMed) return 'decode_manifest';
    return 'triage_vault';
  }
  if (exp.nodeId === 'node_cryo_conservatory') {
    if (bestIntel >= 6 && bestIntel > bestMed) return 'download_botany';
    if (bestMed >= 5) return 'extract_cultures';
    return 'pack_ration_lockers';
  }

  // Generic safe selector for existing world nodes (Signal 404, Bunker, Vault, Ruins, Shrine, Smuggler, Pirate Camp)
  const riskyAssaultIds = new Set([
    'assault',
    'ambush',
    'suppress_baffles',
    'breach_dome',
    'clear_ward',
    'rescue_assault',
  ]);
  const safeAnalytical = choices.find((c) => {
    if (riskyAssaultIds.has(c.id) || c.requiresRanged) return false;
    if (!c.skillCheck || !c.difficulty) return false;
    if (c.skillCheck !== 'intellectual' && c.skillCheck !== 'medical') return false;
    return bestSkill(c.skillCheck) >= c.difficulty - 1;
  });
  if (safeAnalytical) return safeAnalytical.id;

  const guaranteedSafe = choices.find(
    (c) => !c.skillCheck && !riskyAssaultIds.has(c.id) && !c.requiresRanged
  );
  if (guaranteedSafe) return guaranteedSafe.id;

  const lowRiskFallback = choices.find(
    (c) => !riskyAssaultIds.has(c.id) && !c.requiresRanged
  );
  return (lowRiskFallback ?? choices[0]).id;
}

function resolveAutonomousExpeditionDilemma(
  state: GameState,
  exp: ExpeditionWithCargo,
  pushAlertFn?: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger'
  ) => void
): AutonomousScoutingResult {
  const choiceId = selectSafeAutonomousChoice(state, exp);
  const nodeBefore = state.worldNodes?.find((n) => n.id === exp.nodeId);
  const nextWasLocked = Boolean(
    nodeBefore?.nextNodeId &&
      !state.worldNodes?.find((n) => n.id === nodeBefore.nextNodeId)?.discovered
  );

  const outcome = resolveExpeditionChoice(state, exp.id, choiceId);
  if (!outcome) {
    return { action: 'skipped', reason: 'resolution_failed', expeditionId: exp.id };
  }

  const scout = state.pawns.find((p) => p.id === exp.pawnIds[0]);
  const unlockedNextId =
    nextWasLocked && nodeBefore?.nextNodeId ? nodeBefore.nextNodeId : undefined;

  recordAutonomousScoutResolution(state, {
    expeditionId: exp.id,
    nodeId: exp.nodeId,
    nodeName: exp.nodeName,
    scoutPawnId: scout?.id,
    scoutName: scout?.name,
    unlockedNextId,
    hazardNote: outcome,
  });

  if (scout) {
    emitLiving(state, {
      kind: 'effect',
      action: 'autonomousScoutResolve',
      plan: `auto-scout-resolve-${exp.nodeId}`,
      actor: scout.id,
      x: scout.x,
      y: scout.y,
      text: `${scout.name} safely resolved ${exp.nodeName} (${choiceId}): ${outcome}`,
      target: exp.nodeName,
      knownBy: [scout.id],
    });
  }

  if (pushAlertFn) {
    pushAlertFn(
      state,
      `Autopilot Scout Report: ${exp.nodeName}`,
      outcome,
      'good'
    );
  }

  return {
    action: 'resolved_dilemma',
    expeditionId: exp.id,
    nodeId: exp.nodeId,
    scoutPawnId: scout?.id,
    choiceId,
    outcome,
  };
}

/**
 * Wave 13 Safe Surplus Autopilot Scouting:
 * When Autopilot + Hands-Free are active AND strict colony safety & surplus
 * gates pass, dispatches a single healthy non-leader volunteer scout (paying
 * real food rations via `launchExpedition`) to the nearest discovered unresolved
 * non-echo mystery node, and resolves autonomous dilemmas safely via
 * `resolveExpeditionChoice` so physical cargo & chain unlocks return home.
 */
export function stepAutonomousScouting(
  state: GameState,
  pushAlertFn?: (
    s: GameState,
    title: string,
    detail: string,
    sev: 'info' | 'good' | 'warn' | 'danger'
  ) => void
): AutonomousScoutingResult {
  const alertFn = pushAlertFn ?? (() => {});

  // Gate 1: Requires active Hands-Free + Autopilot enabled (never runs in manual play!)
  if (!handsFreeActive(state) || state.autopilot?.enabled !== true) {
    return { action: 'skipped', reason: 'autopilot_inactive' };
  }
  if (state.gameOver || state.victory) {
    return { action: 'skipped', reason: 'campaign_ended' };
  }

  // Phase 1: If an autonomous expedition is currently at a dilemma, resolve it safely!
  const scoutState = getAutonomousScoutingState(state);
  const activeExps = state.activeExpeditions ?? [];
  const pendingAutoDilemma = activeExps.find((e) => {
    const ext = e as ExpeditionWithCargo;
    const isAuto =
      ext.autonomous === true ||
      (Boolean(scoutState?.activeAutonomousExpId) &&
        scoutState?.activeAutonomousExpId === ext.id);
    return isAuto && ext.status === 'dilemma';
  }) as ExpeditionWithCargo | undefined;

  if (pendingAutoDilemma) {
    return resolveAutonomousExpeditionDilemma(state, pendingAutoDilemma, alertFn);
  }

  // Gate 2: Zero already-active expeditions
  if (activeExps.length > 0) {
    return { action: 'skipped', reason: 'expedition_already_active' };
  }

  // Gate 3: Day >= 6 and First Light not actively gating
  if ((state.day ?? 1) < 6) {
    return { action: 'skipped', reason: 'day_below_6' };
  }
  if (isFirstLightActivelyGating(state)) {
    return { action: 'skipped', reason: 'first_light_gating' };
  }

  // Gate 4: Cooldown >= 4 days since last autonomous dispatch
  if (!isAutonomousScoutCooldownReady(state, 4)) {
    return { action: 'skipped', reason: 'cooldown_active' };
  }

  // Gate 5: Zero active raids, manhunters, fires, downed, or bleeding colonists
  if (state.defense || state.pendingRaidNegotiation) {
    return { action: 'skipped', reason: 'active_raid_defense' };
  }
  const hasHostiles = state.pawns.some(
    (p) =>
      !p.dead &&
      !p.downed &&
      !p.fleeing &&
      (p.faction === 'raider' || p.faction === 'animal')
  );
  if (hasHostiles) {
    return { action: 'skipped', reason: 'active_hostiles' };
  }
  const hasActiveFire = (state.tiles ?? []).some((row) =>
    row.some((t) => (t.fire ?? 0) > 0)
  );
  if (hasActiveFire) {
    return { action: 'skipped', reason: 'active_fire' };
  }

  const livingColonists = state.pawns.filter(
    (p) => p.faction === 'colony' && !p.dead
  );
  const anyDownedOrBleeding = livingColonists.some(
    (p) => p.downed || (p.bleeding ?? 0) > 0 || p.hp < p.maxHp * 0.7
  );
  if (anyDownedOrBleeding) {
    return { action: 'skipped', reason: 'colonist_downed_or_bleeding' };
  }

  // Gate 6: Population >= 4 living healthy colonists at camp (leaves >= 3 defenders home!)
  const healthyAtCamp = livingColonists.filter(
    (p) =>
      !p.awayOnExpeditionId &&
      !p.downed &&
      (p.bleeding ?? 0) <= 0 &&
      p.hp >= p.maxHp * 0.85 &&
      (p.food ?? 100) >= 35 &&
      (p.mood ?? 100) >= 35
  );
  if (healthyAtCamp.length < 4) {
    return { action: 'skipped', reason: 'population_below_4' };
  }

  // Gate 7: Surplus meals >= pop * 4 + 4 (plenty of food for rations + home buffer!)
  const pop = livingColonists.length;
  const requiredMeals = pop * 4 + 4;
  if ((state.resources.meal ?? 0) < requiredMeals) {
    return { action: 'skipped', reason: 'insufficient_surplus_meals' };
  }

  // Pick the highest-intellect/shooting healthy non-leader idle/available volunteer
  const nonLeaderAvailable = healthyAtCamp.filter(
    (p) =>
      p.id !== state.mayorId &&
      availableForAssignment(state, p) &&
      (p.mentalBreakUntil ?? 0) <= state.gameTime
  );
  if (nonLeaderAvailable.length === 0) {
    return { action: 'skipped', reason: 'no_available_volunteer' };
  }

  // Preserve at least 1 camp doctor when the colony has a designated medic
  const campMedics = healthyAtCamp.filter(
    (p) => Boolean(p.roles?.doctor) && (p.skills.medical ?? 0) >= 4
  );
  const soleMedicId = campMedics.length === 1 ? campMedics[0].id : undefined;
  const safePool =
    soleMedicId && nonLeaderAvailable.length > 1
      ? nonLeaderAvailable.filter((p) => p.id !== soleMedicId)
      : nonLeaderAvailable;

  const idlePreferred = safePool.filter(
    (p) => p.job.type === 'idle' || p.job.type === 'haul' || p.job.type === 'research'
  );
  const candidatePool = idlePreferred.length > 0 ? idlePreferred : safePool;

  const scout = [...candidatePool].sort((a, b) => {
    const scoreOf = (p: Pawn): number =>
      (p.skills.intellectual + p.skills.shooting) * 10 +
      (isRangedWeapon(p.weapon) ? 6 : 0) +
      (p.job.type === 'idle' ? 5 : 0);
    const diff = scoreOf(b) - scoreOf(a);
    return diff !== 0 ? diff : a.id.localeCompare(b.id);
  })[0];

  if (!scout) {
    return { action: 'skipped', reason: 'no_available_volunteer' };
  }

  // Pick nearest discovered unresolved non-echo mystery node
  ensureWave13MysteryNodes(state);
  const riskRank = (risk: WorldNode['risk']): number =>
    risk === 'low' ? 0 : risk === 'medium' ? 1 : 2;
  const campDistSq = (n: WorldNode): number => (n.x - 50) ** 2 + (n.y - 50) ** 2;

  const eligibleNodes = (state.worldNodes ?? []).filter(
    (n) =>
      n.discovered &&
      !n.resolved &&
      n.kind !== 'echo_city' &&
      n.id !== 'owed_life_kin'
  );
  if (eligibleNodes.length === 0) {
    return { action: 'skipped', reason: 'no_unresolved_mystery_nodes' };
  }

  const orderedNodes = [...eligibleNodes].sort((a, b) => {
    if (a.distanceDays !== b.distanceDays) return a.distanceDays - b.distanceDays;
    const aMystery = WAVE13_MYSTERY_CHAIN_NODE_IDS.has(a.id) ? 0 : 1;
    const bMystery = WAVE13_MYSTERY_CHAIN_NODE_IDS.has(b.id) ? 0 : 1;
    if (aMystery !== bMystery) return aMystery - bMystery;
    if (riskRank(a.risk) !== riskRank(b.risk)) return riskRank(a.risk) - riskRank(b.risk);
    return campDistSq(a) - campDistSq(b);
  });

  // Verify the chosen node is fully provisionable while preserving the pop * 4 home meal buffer
  const targetNode = orderedNodes.find((n) => {
    const plan = calculateExpeditionProvisionPlan(state, n.id, [scout.id]);
    return (
      plan.canFullyProvision &&
      (state.resources.meal ?? 0) - plan.mealsRequired >= pop * 4
    );
  });
  if (!targetNode) {
    return { action: 'skipped', reason: 'insufficient_rations_for_target' };
  }

  // Dispatch via the REAL launchExpedition paying REAL food rations!
  const launched = launchExpedition(state, targetNode.id, [scout.id], alertFn, {
    enforceRations: true,
    allowUnprovisioned: false,
  });
  if (!launched) {
    return { action: 'skipped', reason: 'launch_rejected', nodeId: targetNode.id };
  }

  const exp = (state.activeExpeditions ?? []).find(
    (e) => e.nodeId === targetNode.id && e.pawnIds.includes(scout.id)
  ) as ExpeditionWithCargo | undefined;

  if (exp) {
    exp.autonomous = true;
    recordAutonomousScoutDispatch(state, exp.id, targetNode.id);
    emitLiving(state, {
      kind: 'effect',
      action: 'autonomousScoutDispatch',
      plan: `auto-scout-${targetNode.id}`,
      actor: scout.id,
      x: scout.x,
      y: scout.y,
      text: `${scout.name} volunteered for Autopilot scouting to ${targetNode.name} (leaving ${healthyAtCamp.length - 1} defenders at camp).`,
      target: targetNode.name,
      knownBy: [scout.id],
    });
  }

  return {
    action: 'dispatched',
    expeditionId: exp?.id,
    nodeId: targetNode.id,
    scoutPawnId: scout.id,
  };
}

// ============================================================================
// Wave 17 Track 3: Deterministic Regional Supply/Demand Market Shifts
// & Artisan Guild Production Contracts
// ============================================================================

export type RegionalMarketCommodity = Exclude<ResourceType, 'silver'>;

export const REGIONAL_MARKET_COMMODITIES: readonly RegionalMarketCommodity[] = [
  'wood',
  'stone',
  'steel',
  'raw_food',
  'meal',
  'medicine',
] as const;

export type RegionalMarketEventId =
  | 'winter_hearth_fuel_crunch'
  | 'spring_timber_glut'
  | 'iron_frontier_shortage'
  | 'bountiful_harvest'
  | 'outbreak_medicine_surge'
  | 'summer_masonry_boom'
  | 'autumn_caravan_rush'
  | 'frost_ration_tightening';

export interface RegionalMarketEventDef {
  id: RegionalMarketEventId;
  name: string;
  headline: string;
  seasons: readonly SeasonType[];
  highlightedCommodity: RegionalMarketCommodity;
  highlightedDeltaPct: number;
  modifiers: Record<RegionalMarketCommodity, number>;
}

export const REGIONAL_MARKET_EVENTS: readonly RegionalMarketEventDef[] = [
  {
    id: 'winter_hearth_fuel_crunch',
    name: 'Winter Hearth Fuel Crunch',
    headline: 'Regional Market: Winter Hearth Fuel Crunch (Wood +25%)',
    seasons: ['winter'],
    highlightedCommodity: 'wood',
    highlightedDeltaPct: 25,
    modifiers: {
      wood: 1.25,
      stone: 1.0,
      steel: 1.05,
      raw_food: 1.1,
      meal: 1.15,
      medicine: 1.05,
    },
  },
  {
    id: 'spring_timber_glut',
    name: 'Spring Timber Glut',
    headline: 'Regional Market: Spring Timber Glut (Wood -15%)',
    seasons: ['spring'],
    highlightedCommodity: 'wood',
    highlightedDeltaPct: -15,
    modifiers: {
      wood: 0.85,
      stone: 1.0,
      steel: 1.05,
      raw_food: 0.95,
      meal: 0.95,
      medicine: 1.0,
    },
  },
  {
    id: 'iron_frontier_shortage',
    name: 'Iron Frontier Shortage',
    headline: 'Regional Market: Iron Frontier Shortage (Steel +30%)',
    seasons: ['spring', 'summer', 'autumn', 'winter'],
    highlightedCommodity: 'steel',
    highlightedDeltaPct: 30,
    modifiers: {
      wood: 1.0,
      stone: 1.08,
      steel: 1.3,
      raw_food: 1.0,
      meal: 1.0,
      medicine: 1.05,
    },
  },
  {
    id: 'bountiful_harvest',
    name: 'Bountiful Harvest',
    headline: 'Regional Market: Bountiful Harvest (Meals/Raw Food -15%)',
    seasons: ['summer', 'autumn'],
    highlightedCommodity: 'meal',
    highlightedDeltaPct: -15,
    modifiers: {
      wood: 1.0,
      stone: 1.0,
      steel: 1.0,
      raw_food: 0.85,
      meal: 0.85,
      medicine: 0.95,
    },
  },
  {
    id: 'outbreak_medicine_surge',
    name: 'Outbreak Medicine Surge',
    headline: 'Regional Market: Outbreak Medicine Surge (Medicine +25%)',
    seasons: ['spring', 'summer', 'autumn', 'winter'],
    highlightedCommodity: 'medicine',
    highlightedDeltaPct: 25,
    modifiers: {
      wood: 1.0,
      stone: 0.95,
      steel: 1.0,
      raw_food: 1.05,
      meal: 1.08,
      medicine: 1.25,
    },
  },
  {
    id: 'summer_masonry_boom',
    name: 'Summer Masonry Boom',
    headline: 'Regional Market: Summer Masonry Boom (Stone +22%)',
    seasons: ['summer'],
    highlightedCommodity: 'stone',
    highlightedDeltaPct: 22,
    modifiers: {
      wood: 1.05,
      stone: 1.22,
      steel: 1.12,
      raw_food: 0.92,
      meal: 0.94,
      medicine: 1.0,
    },
  },
  {
    id: 'autumn_caravan_rush',
    name: 'Autumn Caravan Rush',
    headline: 'Regional Market: Autumn Caravan Rush (Steel +15%)',
    seasons: ['autumn'],
    highlightedCommodity: 'steel',
    highlightedDeltaPct: 15,
    modifiers: {
      wood: 1.12,
      stone: 1.08,
      steel: 1.15,
      raw_food: 0.88,
      meal: 0.9,
      medicine: 1.1,
    },
  },
  {
    id: 'frost_ration_tightening',
    name: 'Frost Ration Tightening',
    headline: 'Regional Market: Frost Ration Tightening (Meals +22%)',
    seasons: ['winter'],
    highlightedCommodity: 'meal',
    highlightedDeltaPct: 22,
    modifiers: {
      wood: 1.18,
      stone: 0.92,
      steel: 1.0,
      raw_food: 1.2,
      meal: 1.22,
      medicine: 1.15,
    },
  },
] as const;

export interface RegionalMarketCycleState {
  eventId: RegionalMarketEventId;
  name: string;
  headline: string;
  season: SeasonType;
  startedDay: number;
  expiresDay: number;
  cycleIndex: number;
  modifiers: Record<RegionalMarketCommodity, number>;
}

export interface RegionalMarketModifiersView {
  eventId: RegionalMarketEventId;
  name: string;
  headline: string;
  season: SeasonType;
  startedDay: number;
  expiresDay: number;
  daysRemaining: number;
  cycleIndex: number;
  modifiers: Record<RegionalMarketCommodity, number>;
  effectiveMultipliers: Record<RegionalMarketCommodity, number>;
  highlightedCommodity: RegionalMarketCommodity;
  highlightedDeltaPct: number;
}

export interface CommodityEffectiveQuote {
  resource: RegionalMarketCommodity;
  bundleSize: number;
  multiplier: number;
  effectiveBuyPrice: number;
  effectiveSellPrice: number;
  buyUnitPrice: number;
  sellUnitPrice: number;
  spreadPct: number;
}

export type ArtisanContractInventoryKind = 'resource' | 'workshop' | 'weapon';
export type ArtisanContractItemKey = 'meal' | 'tools' | 'bow' | 'wood' | 'steel' | 'medicine';
export type ArtisanContractStatus = 'open' | 'completed' | 'expired';

export interface ArtisanGuildContract {
  id: string;
  factionId: FactionId;
  factionName: string;
  title: string;
  inventoryKind: ArtisanContractInventoryKind;
  itemKey: ArtisanContractItemKey;
  itemLabel: string;
  quantityRequired: number;
  silverPayout: number;
  trustGain: number;
  issuedDay: number;
  expiresDay: number;
  status: ArtisanContractStatus;
  completedDay?: number;
}

export interface ArtisanContractFulfillmentResult {
  ok: boolean;
  reason?:
    | 'contract_not_found'
    | 'already_completed'
    | 'contract_expired'
    | 'insufficient_inventory';
  contractId: string;
  itemKey?: ArtisanContractItemKey;
  quantityDeducted: number;
  silverPaid: number;
  trustGain: number;
  factionId?: FactionId;
  availableQuantity?: number;
  requiredQuantity?: number;
}

declare module '../types' {
  interface GameState {
    regionalMarket?: RegionalMarketCycleState;
    artisanContracts?: ArtisanGuildContract[];
  }
}

const MAX_STORED_ARTISAN_CONTRACTS = 4;

export interface ArtisanContractTemplate {
  itemKey: ArtisanContractItemKey;
  inventoryKind: ArtisanContractInventoryKind;
  itemLabel: string;
  quantityRequired: number;
  silverPayout: number;
  trustGain: number;
  title: string;
}

/**
 * Fair zero-arbitrage Artisan Guild contracts:
 * - Resource payouts sit strictly above normal caravan sell rates and strictly
 *   below the lowest possible (0.82x) trader buy rate -> 0 buy-to-fulfill loops!
 * - Crafted-item contracts deduct real workshop (`productionQueue.tools`) or
 *   weapon (`weaponStash.bow`) stock atomically.
 */
export const ARTISAN_CONTRACT_TEMPLATES: readonly ArtisanContractTemplate[] = [
  {
    itemKey: 'meal',
    inventoryKind: 'resource',
    itemLabel: 'Meals',
    quantityRequired: 6,
    silverPayout: 64,
    trustGain: 7,
    title: 'Trail Ration Supply Crate',
  },
  {
    itemKey: 'tools',
    inventoryKind: 'workshop',
    itemLabel: 'Tools',
    quantityRequired: 4,
    silverPayout: 16,
    trustGain: 8,
    title: 'Forged Carpenter Toolkits',
  },
  {
    itemKey: 'bow',
    inventoryKind: 'weapon',
    itemLabel: 'Bows',
    quantityRequired: 2,
    silverPayout: 50,
    trustGain: 9,
    title: 'Frontier Hunter Recurve Bows',
  },
  {
    itemKey: 'wood',
    inventoryKind: 'resource',
    itemLabel: 'Wood',
    quantityRequired: 12,
    silverPayout: 13,
    trustGain: 6,
    title: 'Seasoned Wagon Timber',
  },
  {
    itemKey: 'steel',
    inventoryKind: 'resource',
    itemLabel: 'Steel',
    quantityRequired: 8,
    silverPayout: 15,
    trustGain: 8,
    title: 'Refined Forging Steel',
  },
  {
    itemKey: 'medicine',
    inventoryKind: 'resource',
    itemLabel: 'Medicine',
    quantityRequired: 3,
    silverPayout: 54,
    trustGain: 10,
    title: 'Outpost Field Medicine Kit',
  },
] as const;

function deterministicMarketHash(seed: number, salt: number): number {
  let h = ((seed | 0) ^ Math.imul(salt | 0, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  return (h ^ (h >>> 16)) >>> 0;
}

function getRegionalEventById(id: RegionalMarketEventId): RegionalMarketEventDef {
  return REGIONAL_MARKET_EVENTS.find((e) => e.id === id) ?? REGIONAL_MARKET_EVENTS[0];
}

function readWorldStateMarketMultipliersPure(
  state: GameState
): Partial<Record<RegionalMarketCommodity, number>> {
  const rawFlags = (
    state as {
      geopoliticsLegacy17?: {
        worldStateFlags?: Record<
          string,
          { active?: boolean; priceModifiers?: Partial<Record<ResourceType, number>> }
        >;
      };
    }
  ).geopoliticsLegacy17?.worldStateFlags;
  const accum: Partial<Record<RegionalMarketCommodity, number>> = {};
  if (!rawFlags || typeof rawFlags !== 'object') return accum;
  for (const flag of Object.values(rawFlags)) {
    if (!flag || !flag.active || !flag.priceModifiers) continue;
    for (const k of REGIONAL_MARKET_COMMODITIES) {
      const delta = flag.priceModifiers[k];
      if (typeof delta === 'number' && Number.isFinite(delta)) {
        const next = (accum[k] ?? 1) + delta;
        accum[k] = Number(Math.max(0.82, Math.min(1.25, next)).toFixed(2));
      }
    }
  }
  return accum;
}

function buildDeterministicRegionalCycle(
  state: GameState,
  cycleIndex: number,
  previousEventId?: RegionalMarketEventId,
  forcedEventId?: RegionalMarketEventId
): RegionalMarketCycleState {
  const day = Math.max(1, Math.floor(state.day ?? 1));
  const season: SeasonType = state.season ?? getSeasonForDay(day).season;
  const seed = Math.max(1, Math.floor(state.mapSeed ?? 17001));
  const hash = deterministicMarketHash(seed, cycleIndex * 131 + day * 17 + season.charCodeAt(0));

  let picked: RegionalMarketEventDef;
  if (forcedEventId) {
    picked = getRegionalEventById(forcedEventId);
  } else {
    const seasonalPool = REGIONAL_MARKET_EVENTS.filter((e) => e.seasons.includes(season));
    const nonRepeatPool =
      previousEventId && seasonalPool.length > 1
        ? seasonalPool.filter((e) => e.id !== previousEventId)
        : seasonalPool;
    const pool = nonRepeatPool.length > 0 ? nonRepeatPool : REGIONAL_MARKET_EVENTS;
    picked = pool[hash % pool.length] ?? REGIONAL_MARKET_EVENTS[0];
  }

  // Deterministic 5..7 day cycle cadence
  const durationDays = 5 + ((hash >>> 4) % 3);
  const modifiers = {} as Record<RegionalMarketCommodity, number>;
  for (const k of REGIONAL_MARKET_COMMODITIES) {
    modifiers[k] = Number(clampMarketMult(picked.modifiers[k]).toFixed(2));
  }

  return {
    eventId: picked.id,
    name: picked.name,
    headline: picked.headline,
    season,
    startedDay: day,
    expiresDay: day + durationDays,
    cycleIndex,
    modifiers,
  };
}

function blendRegionalAndWorldMultipliers(
  baseModifiers: Record<RegionalMarketCommodity, number>,
  wsMarket: Partial<Record<ResourceType, number>>
): Record<RegionalMarketCommodity, number> {
  const effective = {} as Record<RegionalMarketCommodity, number>;
  for (const k of REGIONAL_MARKET_COMMODITIES) {
    const baseMult = clampMarketMult(baseModifiers[k]);
    const wsMult = typeof wsMarket[k] === 'number' && Number.isFinite(wsMarket[k]) ? wsMarket[k]! : 1;
    const blended = wsMult === 1 ? baseMult : baseMult + (wsMult - 1);
    effective[k] = Number(clampMarketMult(blended).toFixed(2));
  }
  return effective;
}

/**
 * Pure read-only accessor for the active Regional Supply/Demand Market modifiers.
 * Performs ZERO mutations on `state` (safe for AI planning and UI selectors).
 */
export function getRegionalMarketModifiers(state: GameState): RegionalMarketModifiersView {
  const day = Math.max(1, Math.floor(state.day ?? 1));
  const stored = state.regionalMarket;
  const active: RegionalMarketCycleState =
    stored && typeof stored.eventId === 'string' && stored.modifiers
      ? stored
      : buildDeterministicRegionalCycle(state, 0);
  const def = getRegionalEventById(active.eventId);
  const wsMarket = readWorldStateMarketMultipliersPure(state);
  const modifiers = {} as Record<RegionalMarketCommodity, number>;
  for (const k of REGIONAL_MARKET_COMMODITIES) {
    modifiers[k] = Number(clampMarketMult(active.modifiers[k] ?? def.modifiers[k]).toFixed(2));
  }
  const effectiveMultipliers = blendRegionalAndWorldMultipliers(modifiers, wsMarket);

  return {
    eventId: active.eventId,
    name: active.name || def.name,
    headline: active.headline || def.headline,
    season: active.season,
    startedDay: active.startedDay,
    expiresDay: active.expiresDay,
    daysRemaining: Math.max(0, active.expiresDay - day),
    cycleIndex: active.cycleIndex,
    modifiers,
    effectiveMultipliers,
    highlightedCommodity: def.highlightedCommodity,
    highlightedDeltaPct: def.highlightedDeltaPct,
  };
}

/**
 * Advances or initializes the deterministic 5-7 day Regional Supply/Demand Market Cycle,
 * blends active world-state shifts within strict zero-arbitrage bounds [0.82, 1.30],
 * updates `state.marketMultipliers`, and posts a crisp English headline into `state.worldNews`.
 * Idempotent when called multiple times on the same day.
 */
export function stepRegionalMarketCycle(
  state: GameState,
  options?: { forceRotate?: boolean; eventId?: RegionalMarketEventId }
): { rotated: boolean; market: RegionalMarketModifiersView } {
  const day = Math.max(1, Math.floor(state.day ?? 1));
  const prev = state.regionalMarket;
  const shouldRotate =
    Boolean(options?.forceRotate) ||
    Boolean(options?.eventId) ||
    !prev ||
    day >= prev.expiresDay;

  if (shouldRotate) {
    const nextIndex = prev ? prev.cycleIndex + 1 : 1;
    state.regionalMarket = buildDeterministicRegionalCycle(
      state,
      nextIndex,
      prev?.eventId,
      options?.eventId
    );
  }

  const active = state.regionalMarket!;
  const wsMarket = getWorldStateMarketMultipliers(state);
  const effectiveMultipliers = blendRegionalAndWorldMultipliers(active.modifiers, wsMarket);

  if (!state.marketMultipliers) state.marketMultipliers = {};
  for (const k of REGIONAL_MARKET_COMMODITIES) {
    state.marketMultipliers[k] = effectiveMultipliers[k];
  }

  if (shouldRotate) {
    if (!Array.isArray(state.worldNews)) state.worldNews = [];
    const newsEntry = `Day ${day}: ${active.headline}`;
    if (state.worldNews[0] !== newsEntry) {
      state.worldNews.unshift(newsEntry);
      if (state.worldNews.length > 8) state.worldNews.length = 8;
    }
  }

  return {
    rotated: shouldRotate,
    market: getRegionalMarketModifiers(state),
  };
}

/**
 * Pure quote evaluator returning effective anti-arbitrage buy/sell prices and spread %
 * for any commodity and any bundle size (Q >= 1).
 */
export function getCommodityEffectiveQuotes(
  state: GameState,
  resource: RegionalMarketCommodity,
  bundleSize = 1,
  overrideMultipliers?: Partial<Record<ResourceType, number>>
): CommodityEffectiveQuote {
  const qty = Math.max(1, Math.floor(bundleSize));
  const mults =
    overrideMultipliers ??
    (state.marketMultipliers && typeof state.marketMultipliers[resource] === 'number'
      ? state.marketMultipliers
      : getRegionalMarketModifiers(state).effectiveMultipliers);
  const mult = clampMarketMult(mults?.[resource]);
  const baseUnit = BASE_UNIT_PRICES[resource];

  const buyOffer: TradeOffer = {
    id: `quote_buy_${resource}_${qty}`,
    label: `Buy ${qty} ${resource}`,
    side: 'buy',
    resource,
    quantity: qty,
    give: { type: 'silver', amount: Math.max(1, Math.ceil(qty * baseUnit * 1.35)) },
    receive: { type: resource, amount: qty },
  };
  const sellOffer: TradeOffer = {
    id: `quote_sell_${resource}_${qty}`,
    label: `Sell ${qty} ${resource}`,
    side: 'sell',
    resource,
    quantity: qty,
    give: { type: resource, amount: qty },
    receive: { type: 'silver', amount: Math.max(1, Math.floor(qty * baseUnit * 0.72)) },
  };

  const buyEff = getOfferEffectivePrice(buyOffer, mults, state);
  const sellEff = getOfferEffectivePrice(sellOffer, mults, state);
  const spreadPct = Number(
    (((buyEff.giveAmount - sellEff.receiveAmount) / Math.max(1, buyEff.giveAmount)) * 100).toFixed(2)
  );

  return {
    resource,
    bundleSize: qty,
    multiplier: Number(mult.toFixed(2)),
    effectiveBuyPrice: buyEff.giveAmount,
    effectiveSellPrice: sellEff.receiveAmount,
    buyUnitPrice: buyEff.unitPrice,
    sellUnitPrice: sellEff.unitPrice,
    spreadPct,
  };
}

/**
 * Pure read-only lookup of the real colony inventory available for an Artisan Guild contract.
 */
export function getArtisanContractInventoryCount(
  state: GameState,
  spec: Pick<ArtisanGuildContract, 'inventoryKind' | 'itemKey'>
): number {
  if (spec.inventoryKind === 'resource') {
    return Math.max(0, Math.floor(state.resources?.[spec.itemKey as ResourceType] ?? 0));
  }
  if (spec.inventoryKind === 'workshop') {
    return Math.max(0, Math.floor(state.productionQueue?.[spec.itemKey as 'tools'] ?? 0));
  }
  return Math.max(0, Math.floor(state.weaponStash?.[spec.itemKey as WeaponType] ?? 0));
}

/**
 * Pure read-only list of currently open, unexpired Artisan Guild contracts.
 */
export function getOpenArtisanContracts(state: GameState): ArtisanGuildContract[] {
  const day = Math.max(1, Math.floor(state.day ?? 1));
  return (state.artisanContracts ?? []).filter(
    (c) => c && c.status === 'open' && day <= c.expiresDay
  );
}

function pruneArtisanContracts(state: GameState, protectId?: string): void {
  const list = state.artisanContracts;
  if (!Array.isArray(list)) return;
  if (list.length <= MAX_STORED_ARTISAN_CONTRACTS) return;

  const open = list.filter((c) => c.status === 'open');
  const completed = list.filter((c) => c.status === 'completed');
  const expired = list.filter((c) => c.status === 'expired');

  const kept: ArtisanGuildContract[] = [];
  const addUnique = (c: ArtisanGuildContract | undefined) => {
    if (!c || kept.some((k) => k.id === c.id)) return;
    if (kept.length < MAX_STORED_ARTISAN_CONTRACTS) {
      kept.push(c);
    }
  };

  if (protectId) {
    addUnique(list.find((c) => c.id === protectId));
  }
  // Prefer newest open contracts first, then newest completed, then newest expired
  for (let i = open.length - 1; i >= 0; i--) addUnique(open[i]);
  for (let i = completed.length - 1; i >= 0; i--) addUnique(completed[i]);
  for (let i = expired.length - 1; i >= 0; i--) addUnique(expired[i]);

  // Preserve chronological insertion order
  const keptIds = new Set(kept.map((c) => c.id));
  state.artisanContracts = list.filter((c) => keptIds.has(c.id)).slice(-MAX_STORED_ARTISAN_CONTRACTS);
}

function nextArtisanContractId(
  state: GameState,
  factionId: FactionId,
  itemKey: ArtisanContractItemKey
): string {
  const day = Math.max(1, Math.floor(state.day ?? 1));
  const list = state.artisanContracts ?? [];
  let maxSeq = 0;
  for (const c of list) {
    const match = /_(\d+)$/.exec(c.id);
    if (match) {
      const n = Number(match[1]);
      if (Number.isFinite(n) && n > maxSeq) maxSeq = n;
    }
  }
  return `artisan_d${day}_${factionId}_${itemKey}_${maxSeq + 1}`;
}

/**
 * Generates a deterministic Artisan Guild Production Contract posted by a neighboring
 * friendly/neutral faction. Stored contracts are strictly capped to <= 4 total.
 */
export function generateArtisanContract(
  state: GameState,
  options?: {
    factionId?: FactionId;
    itemKey?: ArtisanContractItemKey;
    force?: boolean;
  }
): ArtisanGuildContract | null {
  if (!state.factions || state.factions.length === 0) {
    state.factions = createInitialFactions(state.echoColonies);
  }
  if (!Array.isArray(state.artisanContracts)) {
    state.artisanContracts = [];
  }

  const day = Math.max(1, Math.floor(state.day ?? 1));
  for (const c of state.artisanContracts) {
    if (c.status === 'open' && day > c.expiresDay) {
      c.status = 'expired';
    }
  }

  const openContracts = state.artisanContracts.filter((c) => c.status === 'open');
  if (openContracts.length >= MAX_STORED_ARTISAN_CONTRACTS && !options?.force) {
    pruneArtisanContracts(state);
    return null;
  }

  const eligibleFactions = state.factions.filter(
    (f) =>
      f.kind !== 'pirate' &&
      f.kind !== 'mech' &&
      f.goodwill >= -20 &&
      (!f.isEchoColony || f.strength > 0)
  );
  if (eligibleFactions.length === 0) return null;

  const seed = Math.max(1, Math.floor(state.mapSeed ?? 17001));
  const salt = day * 37 + state.artisanContracts.length * 19 + openContracts.length * 7;
  const hash = deterministicMarketHash(seed, salt);

  const chosenFaction =
    (options?.factionId
      ? eligibleFactions.find((f) => f.id === options.factionId)
      : undefined) ?? eligibleFactions[hash % eligibleFactions.length];
  if (!chosenFaction) return null;

  const openKeys = new Set(openContracts.map((c) => c.itemKey));
  let template: ArtisanContractTemplate | undefined;
  if (options?.itemKey) {
    template = ARTISAN_CONTRACT_TEMPLATES.find((t) => t.itemKey === options.itemKey);
  } else {
    const varied = ARTISAN_CONTRACT_TEMPLATES.filter((t) => !openKeys.has(t.itemKey));
    const pool = varied.length > 0 ? varied : ARTISAN_CONTRACT_TEMPLATES;
    template = pool[(hash >>> 3) % pool.length];
  }
  if (!template) return null;

  const contract: ArtisanGuildContract = {
    id: nextArtisanContractId(state, chosenFaction.id, template.itemKey),
    factionId: chosenFaction.id,
    factionName: chosenFaction.name,
    title: template.title,
    inventoryKind: template.inventoryKind,
    itemKey: template.itemKey,
    itemLabel: template.itemLabel,
    quantityRequired: template.quantityRequired,
    silverPayout: template.silverPayout,
    trustGain: template.trustGain,
    issuedDay: day,
    expiresDay: day + 7,
    status: 'open',
  };

  state.artisanContracts.push(contract);
  pruneArtisanContracts(state, contract.id);
  return contract;
}

/**
 * Atomically fulfills an open Artisan Guild contract:
 * - Verifies contract is open and unexpired
 * - Verifies colony holds the real required resources/tools/weapons
 * - Atomically deducts exact inventory, pays fair Silver, grants +6..+10 faction trust,
 *   and marks the contract permanently `completed` (zero double-claims possible).
 */
export function fulfillArtisanContract(
  state: GameState,
  contractId: string
): ArtisanContractFulfillmentResult {
  const list = state.artisanContracts ?? [];
  const contract = list.find((c) => c.id === contractId);
  if (!contract) {
    return {
      ok: false,
      reason: 'contract_not_found',
      contractId,
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
    };
  }

  if (contract.status === 'completed') {
    return {
      ok: false,
      reason: 'already_completed',
      contractId,
      itemKey: contract.itemKey,
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
      factionId: contract.factionId,
    };
  }

  const day = Math.max(1, Math.floor(state.day ?? 1));
  if (contract.status === 'expired' || day > contract.expiresDay) {
    contract.status = 'expired';
    return {
      ok: false,
      reason: 'contract_expired',
      contractId,
      itemKey: contract.itemKey,
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
      factionId: contract.factionId,
    };
  }

  const available = getArtisanContractInventoryCount(state, contract);
  if (available < contract.quantityRequired) {
    return {
      ok: false,
      reason: 'insufficient_inventory',
      contractId,
      itemKey: contract.itemKey,
      quantityDeducted: 0,
      silverPaid: 0,
      trustGain: 0,
      factionId: contract.factionId,
      availableQuantity: available,
      requiredQuantity: contract.quantityRequired,
    };
  }

  // Atomic deduction from the exact real inventory container
  if (contract.inventoryKind === 'resource') {
    const key = contract.itemKey as ResourceType;
    state.resources[key] = Math.max(0, available - contract.quantityRequired);
  } else if (contract.inventoryKind === 'workshop') {
    const key = contract.itemKey as 'tools';
    if (!state.productionQueue) {
      return {
        ok: false,
        reason: 'insufficient_inventory',
        contractId,
        itemKey: contract.itemKey,
        quantityDeducted: 0,
        silverPaid: 0,
        trustGain: 0,
        factionId: contract.factionId,
        availableQuantity: 0,
        requiredQuantity: contract.quantityRequired,
      };
    }
    state.productionQueue[key] = Math.max(0, available - contract.quantityRequired);
  } else {
    const key = contract.itemKey as WeaponType;
    if (!state.weaponStash) {
      return {
        ok: false,
        reason: 'insufficient_inventory',
        contractId,
        itemKey: contract.itemKey,
        quantityDeducted: 0,
        silverPaid: 0,
        trustGain: 0,
        factionId: contract.factionId,
        availableQuantity: 0,
        requiredQuantity: contract.quantityRequired,
      };
    }
    state.weaponStash[key] = Math.max(0, available - contract.quantityRequired);
  }

  // Credit fair Silver payout & faction trust gain (+6..+10)
  state.resources.silver = (state.resources.silver ?? 0) + contract.silverPayout;
  const targetFaction = state.factions?.find((f) => f.id === contract.factionId);
  const goodwillBefore = targetFaction?.goodwill ?? 0;
  const updatedFaction = adjustFactionGoodwill(state, contract.factionId, contract.trustGain);
  const actualTrustDelta = updatedFaction
    ? Math.max(0, updatedFaction.goodwill - goodwillBefore)
    : contract.trustGain;

  contract.status = 'completed';
  contract.completedDay = day;
  pruneArtisanContracts(state, contract.id);

  if (!Array.isArray(state.worldNews)) state.worldNews = [];
  const headline = `Day ${day}: Artisan Guild contract fulfilled for ${contract.factionName} (${contract.quantityRequired} ${contract.itemLabel} -> +${contract.silverPayout} Silver, +${actualTrustDelta} Trust).`;
  if (state.worldNews[0] !== headline) {
    state.worldNews.unshift(headline);
    if (state.worldNews.length > 8) state.worldNews.length = 8;
  }

  return {
    ok: true,
    contractId: contract.id,
    itemKey: contract.itemKey,
    quantityDeducted: contract.quantityRequired,
    silverPaid: contract.silverPayout,
    trustGain: actualTrustDelta,
    factionId: contract.factionId,
  };
}

/**
 * Organically posts bounded Artisan Guild contracts on Day 3+ every ~5 days
 * while open contracts < 2, always keeping stored contracts <= 4.
 */
export function stepArtisanContractsDay(state: GameState): ArtisanGuildContract | null {
  if (state.gameOver || state.victory) return null;
  const day = Math.max(1, Math.floor(state.day ?? 1));
  if (!Array.isArray(state.artisanContracts)) state.artisanContracts = [];
  for (const c of state.artisanContracts) {
    if (c.status === 'open' && day > c.expiresDay) {
      c.status = 'expired';
    }
  }
  pruneArtisanContracts(state);

  if (day < 3) return null;
  const open = state.artisanContracts.filter((c) => c.status === 'open');
  if (open.length >= 2) return null;

  const lastIssued = state.artisanContracts.reduce((m, c) => Math.max(m, c.issuedDay ?? 0), 0);
  if (lastIssued > 0 && day - lastIssued < 5) return null;

  return generateArtisanContract(state);
}

// ============================================================================
// Wave 19 (Track 2): 1-of-1 Discoverable Ancient Frontier Relics
// ============================================================================

export type FrontierRelicId =
  | 'archon_solar_lens'
  | 'orbital_star_compass'
  | 'cryo_seed_vault';

export interface FrontierRelicInstallCost {
  steel: number;
  stone: number;
}

export interface FrontierRelicModifiers {
  solarMult: number;
  expeditionSpeedMult: number;
  expeditionTravelTimeMult: number;
  coldCropResilienceMult: number;
}

export interface FrontierRelicDefinition {
  id: FrontierRelicId;
  name: string;
  sourceNodeId: 'node_ancient_vault' | 'node_orbital_archive' | 'node_cryo_conservatory';
  sourceNodeName: string;
  sourceStage: 2 | 3;
  sourceChainTitle: string;
  effectLabel: string;
  description: string;
  installCost: FrontierRelicInstallCost;
  modifiers: Partial<FrontierRelicModifiers>;
}

export interface FrontierRelicRecord {
  id: FrontierRelicId;
  discoveredDay: number;
  discoveredWorldDay: number;
  sourceNodeId: string;
  installed: boolean;
  installedDay?: number;
}

export interface FrontierRelicsState {
  discovered: FrontierRelicId[];
  installed: FrontierRelicId[];
  records: Partial<Record<FrontierRelicId, FrontierRelicRecord>>;
}

type GameStateWithFrontierRelics = GameState & {
  frontierRelics?: FrontierRelicsState;
};

export const FRONTIER_RELIC_IDS: readonly FrontierRelicId[] = [
  'archon_solar_lens',
  'orbital_star_compass',
  'cryo_seed_vault',
] as const;

export const FRONTIER_RELIC_CATALOG: Readonly<Record<FrontierRelicId, FrontierRelicDefinition>> = {
  archon_solar_lens: {
    id: 'archon_solar_lens',
    name: 'Archon Solar Lens',
    sourceNodeId: 'node_ancient_vault',
    sourceNodeName: 'Archon Orbital Vault',
    sourceStage: 3,
    sourceChainTitle: 'Signal 404 Relay',
    effectLabel: '+15% Solar Efficiency',
    description:
      'A faceted pre-collapse focusing prism recovered from the Archon Orbital Vault. Mounted on a stone town pedestal, it boosts colony solar array efficiency by +15%.',
    installCost: { steel: 10, stone: 8 },
    modifiers: { solarMult: 1.15 },
  },
  orbital_star_compass: {
    id: 'orbital_star_compass',
    name: 'Orbital Star Compass',
    sourceNodeId: 'node_orbital_archive',
    sourceNodeName: 'Orbital Archive Spire',
    sourceStage: 2,
    sourceChainTitle: 'Sunken Star-Chart',
    effectLabel: '-20% Expedition Travel Time',
    description:
      'A gyroscopic brass astrolabe salvaged from the Orbital Archive Spire. Charts ridge shortcuts across Drift-7, cutting expedition travel time by 20%.',
    installCost: { steel: 10, stone: 8 },
    modifiers: { expeditionSpeedMult: 1.25, expeditionTravelTimeMult: 0.8 },
  },
  cryo_seed_vault: {
    id: 'cryo_seed_vault',
    name: 'Cryo Seed Vault',
    sourceNodeId: 'node_cryo_conservatory',
    sourceNodeName: 'Cryo-Conservatory Vault',
    sourceStage: 2,
    sourceChainTitle: 'Ridge Quarantine',
    effectLabel: '+18% Cold & Winter Crop Resilience',
    description:
      'A frost-sealed alpine biosphere capsule from the Cryo-Conservatory Vault. Preserves hardy heirloom strains for +18% cold and winter crop resilience.',
    installCost: { steel: 10, stone: 8 },
    modifiers: { coldCropResilienceMult: 1.18 },
  },
};

const MYSTERY_VAULT_RELIC_BY_NODE: Readonly<Record<string, FrontierRelicId>> = {
  node_ancient_vault: 'archon_solar_lens',
  node_orbital_archive: 'orbital_star_compass',
  node_cryo_conservatory: 'cryo_seed_vault',
};

function isValidFrontierRelicId(id: unknown): id is FrontierRelicId {
  return (
    id === 'archon_solar_lens' ||
    id === 'orbital_star_compass' ||
    id === 'cryo_seed_vault'
  );
}

function readNormalizedFrontierRelicsReadOnly(state: GameState): {
  discoveredSet: Set<FrontierRelicId>;
  installedSet: Set<FrontierRelicId>;
  records: Partial<Record<FrontierRelicId, FrontierRelicRecord>>;
} {
  const raw = (state as GameStateWithFrontierRelics).frontierRelics;
  const discoveredSet = new Set<FrontierRelicId>();
  const installedSet = new Set<FrontierRelicId>();
  const records: Partial<Record<FrontierRelicId, FrontierRelicRecord>> = {};

  if (!raw || typeof raw !== 'object') {
    return { discoveredSet, installedSet, records };
  }

  if (Array.isArray(raw.discovered)) {
    for (const id of raw.discovered) {
      if (isValidFrontierRelicId(id)) discoveredSet.add(id);
    }
  }
  if (Array.isArray(raw.installed)) {
    for (const id of raw.installed) {
      if (isValidFrontierRelicId(id)) {
        discoveredSet.add(id);
        installedSet.add(id);
      }
    }
  }
  if (raw.records && typeof raw.records === 'object') {
    for (const id of FRONTIER_RELIC_IDS) {
      const rec = raw.records[id];
      if (rec && typeof rec === 'object') {
        discoveredSet.add(id);
        if (rec.installed === true) installedSet.add(id);
        records[id] = rec;
      }
    }
  }

  return { discoveredSet, installedSet, records };
}

function ensureFrontierRelicsState(state: GameState): FrontierRelicsState {
  const s = state as GameStateWithFrontierRelics;
  const { discoveredSet, installedSet, records } = readNormalizedFrontierRelicsReadOnly(state);
  const discovered = FRONTIER_RELIC_IDS.filter((id) => discoveredSet.has(id));
  const installed = FRONTIER_RELIC_IDS.filter((id) => installedSet.has(id));

  const normalizedRecords: Partial<Record<FrontierRelicId, FrontierRelicRecord>> = {};
  for (const id of discovered) {
    const prev = records[id];
    const def = FRONTIER_RELIC_CATALOG[id];
    const isInstalled = installedSet.has(id);
    normalizedRecords[id] = {
      id,
      discoveredDay:
        typeof prev?.discoveredDay === 'number' && Number.isFinite(prev.discoveredDay)
          ? Math.max(1, Math.floor(prev.discoveredDay))
          : Math.max(1, Math.floor(state.day ?? 1)),
      discoveredWorldDay:
        typeof prev?.discoveredWorldDay === 'number' && Number.isFinite(prev.discoveredWorldDay)
          ? Math.max(1, Math.floor(prev.discoveredWorldDay))
          : getWorldDay(state),
      sourceNodeId:
        typeof prev?.sourceNodeId === 'string' && prev.sourceNodeId.length > 0
          ? prev.sourceNodeId
          : def.sourceNodeId,
      installed: isInstalled,
      ...(isInstalled &&
      typeof prev?.installedDay === 'number' &&
      Number.isFinite(prev.installedDay)
        ? { installedDay: Math.max(1, Math.floor(prev.installedDay)) }
        : {}),
    };
  }

  const next: FrontierRelicsState = {
    discovered,
    installed,
    records: normalizedRecords,
  };
  s.frontierRelics = next;
  return next;
}

export interface FrontierRelicAwardResult {
  ok: boolean;
  alreadyAwarded: boolean;
  relicId: FrontierRelicId | string;
  relic?: FrontierRelicDefinition;
  reason?: 'invalid_relic' | 'already_discovered';
  message: string;
}

/**
 * Awards a unique 1-of-1 Frontier Relic ONCE per world.
 * Strictly anti-farming: re-visiting a depleted vault or calling this again
 * NEVER duplicates a relic or resets an installed pedestal.
 */
export function awardFrontierRelic(
  state: GameState,
  relicId: FrontierRelicId
): FrontierRelicAwardResult {
  if (!isValidFrontierRelicId(relicId)) {
    return {
      ok: false,
      alreadyAwarded: false,
      relicId,
      reason: 'invalid_relic',
      message: 'Unknown frontier relic.',
    };
  }

  const def = FRONTIER_RELIC_CATALOG[relicId];
  const fr = ensureFrontierRelicsState(state);
  if (fr.discovered.includes(relicId) || Boolean(fr.records[relicId])) {
    return {
      ok: false,
      alreadyAwarded: true,
      relicId,
      relic: def,
      reason: 'already_discovered',
      message: `${def.name} has already been recovered in this world.`,
    };
  }

  const day = Math.max(1, Math.floor(state.day ?? 1));
  const worldDay = getWorldDay(state);
  fr.discovered.push(relicId);
  fr.records[relicId] = {
    id: relicId,
    discoveredDay: day,
    discoveredWorldDay: worldDay,
    sourceNodeId: def.sourceNodeId,
    installed: false,
  };

  if (!Array.isArray(state.worldNews)) state.worldNews = [];
  const headline = `Day ${day}: Relic Recovered — Scouts brought back the ${def.name} from ${def.sourceNodeName} (${def.effectLabel} once installed).`;
  if (state.worldNews[0] !== headline) {
    state.worldNews.unshift(headline);
    if (state.worldNews.length > 8) state.worldNews.length = 8;
  }

  return {
    ok: true,
    alreadyAwarded: false,
    relicId,
    relic: def,
    message: `Recovered unique Frontier Relic: ${def.name} (${def.effectLabel}).`,
  };
}

export interface FrontierRelicInstallResult {
  ok: boolean;
  relicId: FrontierRelicId | string;
  relic?: FrontierRelicDefinition;
  reason?: 'invalid_relic' | 'not_discovered' | 'already_installed' | 'insufficient_resources';
  costDeducted: FrontierRelicInstallCost;
  missing?: Partial<FrontierRelicInstallCost>;
  modifiers: FrontierRelicModifiers;
  message: string;
}

/**
 * Installs a discovered Frontier Relic onto a colony town pedestal,
 * atomically deducting its real Steel & Stone construction cost (10 Steel, 8 Stone).
 * If resources are short, fails cleanly with ZERO mutations.
 */
export function installFrontierRelic(
  state: GameState,
  relicId: FrontierRelicId
): FrontierRelicInstallResult {
  if (!isValidFrontierRelicId(relicId)) {
    return {
      ok: false,
      relicId,
      reason: 'invalid_relic',
      costDeducted: { steel: 0, stone: 0 },
      modifiers: getRelicEffectModifiers(state),
      message: 'Unknown frontier relic.',
    };
  }

  const def = FRONTIER_RELIC_CATALOG[relicId];
  const { discoveredSet, installedSet } = readNormalizedFrontierRelicsReadOnly(state);

  if (!discoveredSet.has(relicId)) {
    return {
      ok: false,
      relicId,
      relic: def,
      reason: 'not_discovered',
      costDeducted: { steel: 0, stone: 0 },
      modifiers: getRelicEffectModifiers(state),
      message: `${def.name} has not been discovered yet — explore ${def.sourceNodeName} first.`,
    };
  }

  if (installedSet.has(relicId)) {
    return {
      ok: false,
      relicId,
      relic: def,
      reason: 'already_installed',
      costDeducted: { steel: 0, stone: 0 },
      modifiers: getRelicEffectModifiers(state),
      message: `${def.name} is already mounted on its colony pedestal.`,
    };
  }

  const needSteel = def.installCost.steel;
  const needStone = def.installCost.stone;
  const haveSteel = Math.max(0, Math.floor(state.resources.steel ?? 0));
  const haveStone = Math.max(0, Math.floor(state.resources.stone ?? 0));

  if (haveSteel < needSteel || haveStone < needStone) {
    const missing: Partial<FrontierRelicInstallCost> = {};
    if (haveSteel < needSteel) missing.steel = needSteel - haveSteel;
    if (haveStone < needStone) missing.stone = needStone - haveStone;
    return {
      ok: false,
      relicId,
      relic: def,
      reason: 'insufficient_resources',
      costDeducted: { steel: 0, stone: 0 },
      missing,
      modifiers: getRelicEffectModifiers(state),
      message: `Need ${needSteel} Steel and ${needStone} Stone to mount ${def.name}.`,
    };
  }

  // Atomic deduction + permanent installation
  state.resources.steel = haveSteel - needSteel;
  state.resources.stone = haveStone - needStone;

  const fr = ensureFrontierRelicsState(state);
  const day = Math.max(1, Math.floor(state.day ?? 1));
  if (!fr.installed.includes(relicId)) {
    fr.installed.push(relicId);
  }
  const rec = fr.records[relicId] ?? {
    id: relicId,
    discoveredDay: day,
    discoveredWorldDay: getWorldDay(state),
    sourceNodeId: def.sourceNodeId,
    installed: true,
  };
  rec.installed = true;
  rec.installedDay = day;
  fr.records[relicId] = rec;

  if (!Array.isArray(state.worldNews)) state.worldNews = [];
  const headline = `Day ${day}: Monument Raised — ${state.colonyName} mounted the ${def.name} (${def.effectLabel}).`;
  if (state.worldNews[0] !== headline) {
    state.worldNews.unshift(headline);
    if (state.worldNews.length > 8) state.worldNews.length = 8;
  }

  return {
    ok: true,
    relicId,
    relic: def,
    costDeducted: { steel: needSteel, stone: needStone },
    modifiers: getRelicEffectModifiers(state),
    message: `Installed ${def.name} (-${needSteel} Steel, -${needStone} Stone): ${def.effectLabel} now active!`,
  };
}

/**
 * Pure read-only modifier calculation for installed Frontier Relics (zero mutations).
 * Uninstalled relics grant no bonus until mounted on a pedestal.
 */
export function getRelicEffectModifiers(state: GameState): FrontierRelicModifiers {
  const { installedSet } = readNormalizedFrontierRelicsReadOnly(state);
  const hasSolarLens = installedSet.has('archon_solar_lens');
  const hasStarCompass = installedSet.has('orbital_star_compass');
  const hasCryoVault = installedSet.has('cryo_seed_vault');

  return {
    solarMult: hasSolarLens ? 1.15 : 1,
    expeditionSpeedMult: hasStarCompass ? 1.25 : 1,
    expeditionTravelTimeMult: hasStarCompass ? 0.8 : 1,
    coldCropResilienceMult: hasCryoVault ? 1.18 : 1,
  };
}

export interface FrontierRelicSummaryItem {
  id: FrontierRelicId;
  name: string;
  sourceNodeId: string;
  sourceNodeName: string;
  sourceStage: 2 | 3;
  sourceChainTitle: string;
  effectLabel: string;
  description: string;
  installCost: FrontierRelicInstallCost;
  discovered: boolean;
  installed: boolean;
  discoveredDay: number | null;
  installedDay: number | null;
  canInstallNow: boolean;
}

export interface InstalledRelicsSummary {
  discoveredCount: number;
  installedCount: number;
  totalCatalogCount: number;
  discoveredIds: FrontierRelicId[];
  installedIds: FrontierRelicId[];
  pendingInstallIds: FrontierRelicId[];
  modifiers: FrontierRelicModifiers;
  relics: FrontierRelicSummaryItem[];
  summaryLine: string;
}

/**
 * Pure read-only Frontier Relic summary for HUD, World Modal, and AI inspection.
 * Guaranteed ZERO mutations on fresh or mid-game state.
 */
export function getInstalledRelicsSummary(state: GameState): InstalledRelicsSummary {
  const { discoveredSet, installedSet, records } = readNormalizedFrontierRelicsReadOnly(state);
  const modifiers = getRelicEffectModifiers(state);
  const haveSteel = Math.max(0, Math.floor(state.resources?.steel ?? 0));
  const haveStone = Math.max(0, Math.floor(state.resources?.stone ?? 0));

  const discoveredIds: FrontierRelicId[] = [];
  const installedIds: FrontierRelicId[] = [];
  const pendingInstallIds: FrontierRelicId[] = [];
  const relics: FrontierRelicSummaryItem[] = [];

  for (const id of FRONTIER_RELIC_IDS) {
    const def = FRONTIER_RELIC_CATALOG[id];
    const discovered = discoveredSet.has(id);
    const installed = installedSet.has(id);
    const rec = records[id];

    if (discovered) discoveredIds.push(id);
    if (installed) installedIds.push(id);
    if (discovered && !installed) pendingInstallIds.push(id);

    const canInstallNow =
      discovered &&
      !installed &&
      haveSteel >= def.installCost.steel &&
      haveStone >= def.installCost.stone;

    relics.push({
      id,
      name: def.name,
      sourceNodeId: def.sourceNodeId,
      sourceNodeName: def.sourceNodeName,
      sourceStage: def.sourceStage,
      sourceChainTitle: def.sourceChainTitle,
      effectLabel: def.effectLabel,
      description: def.description,
      installCost: { ...def.installCost },
      discovered,
      installed,
      discoveredDay:
        discovered && typeof rec?.discoveredDay === 'number' && Number.isFinite(rec.discoveredDay)
          ? Math.floor(rec.discoveredDay)
          : null,
      installedDay:
        installed && typeof rec?.installedDay === 'number' && Number.isFinite(rec.installedDay)
          ? Math.floor(rec.installedDay)
          : null,
      canInstallNow,
    });
  }

  let summaryLine: string;
  if (installedIds.length > 0) {
    const activeLabels = installedIds.map(
      (id) => `${FRONTIER_RELIC_CATALOG[id].name} (${FRONTIER_RELIC_CATALOG[id].effectLabel})`
    );
    summaryLine = `Installed Relics (${installedIds.length}/${FRONTIER_RELIC_IDS.length}): ${activeLabels.join(', ')}.`;
  } else if (discoveredIds.length > 0) {
    const waiting = discoveredIds.map((id) => FRONTIER_RELIC_CATALOG[id].name);
    summaryLine = `Recovered ${waiting.join(', ')} — awaiting pedestal installation (10 Steel, 8 Stone each).`;
  } else {
    summaryLine =
      'No Frontier Relics recovered yet — resolve final Mystery Chain vaults to uncover ancient relics.';
  }

  return {
    discoveredCount: discoveredIds.length,
    installedCount: installedIds.length,
    totalCatalogCount: FRONTIER_RELIC_IDS.length,
    discoveredIds,
    installedIds,
    pendingInstallIds,
    modifiers,
    relics,
    summaryLine,
  };
}

export interface FrontierRelicChronicleEntry {
  id: FrontierRelicId;
  name: string;
  sourceNodeName: string;
  sourceChainTitle: string;
  sourceStage: 2 | 3;
  stageLabel: string;
  status: 'recovered' | 'installed';
  discoveredDay: number | null;
  discoveredWorldDay: number | null;
  installedDay: number | null;
  provenanceLine: string;
  chronicleEntry: string;
}

export interface FrontierRelicLoreChronicle {
  discoveredCount: number;
  installedCount: number;
  totalCount: number;
  entries: FrontierRelicChronicleEntry[];
  headline: string;
}

/**
 * Pure read-only chronicle of discovered & installed Frontier Relic provenance
 * (source vault, mystery chain stage, recovery day, install day, and crisp English narrative).
 * Guaranteed ZERO mutations on fresh, sparse, legacy, recovered, or installed saves.
 */
export function getRelicLoreChronicle(state: GameState): FrontierRelicLoreChronicle {
  const safeState = (state && typeof state === 'object' ? state : {}) as GameState;
  const { discoveredSet, installedSet, records } = readNormalizedFrontierRelicsReadOnly(safeState);

  const entries: FrontierRelicChronicleEntry[] = [];
  for (const id of FRONTIER_RELIC_IDS) {
    if (!discoveredSet.has(id)) continue;
    const def = FRONTIER_RELIC_CATALOG[id];
    const rec = records[id];
    const installed = installedSet.has(id);
    const status: 'recovered' | 'installed' = installed ? 'installed' : 'recovered';
    const stageLabel = `Stage-${def.sourceStage} Vault`;

    const discoveredDay =
      typeof rec?.discoveredDay === 'number' && Number.isFinite(rec.discoveredDay)
        ? Math.max(1, Math.floor(rec.discoveredDay))
        : null;
    const discoveredWorldDay =
      typeof rec?.discoveredWorldDay === 'number' && Number.isFinite(rec.discoveredWorldDay)
        ? Math.max(1, Math.floor(rec.discoveredWorldDay))
        : null;
    const installedDay =
      installed && typeof rec?.installedDay === 'number' && Number.isFinite(rec.installedDay)
        ? Math.max(1, Math.floor(rec.installedDay))
        : null;

    const recoveredPart =
      discoveredDay !== null ? `Recovered Day ${discoveredDay}` : 'Recovered';
    const mountedPart =
      installed
        ? installedDay !== null
          ? `Mounted Day ${installedDay}`
          : 'Mounted on Pedestal'
        : 'Awaiting Pedestal';
    const provenanceLine = `${recoveredPart} · ${mountedPart} · ${stageLabel}: ${def.sourceNodeName}`;

    const discoveryPhrase =
      discoveredDay !== null
        ? `recovered on Day ${discoveredDay} from ${stageLabel} ${def.sourceNodeName} (${def.sourceChainTitle})`
        : `recovered from ${stageLabel} ${def.sourceNodeName} (${def.sourceChainTitle})`;
    const statusPhrase = installed
      ? installedDay !== null
        ? `and mounted on the town square pedestal on Day ${installedDay} (${def.effectLabel})`
        : `and mounted on the town square pedestal (${def.effectLabel})`
      : `and awaits town pedestal mounting (${def.effectLabel} once installed)`;
    const chronicleEntry = `${def.name} was ${discoveryPhrase} ${statusPhrase}.`;

    entries.push({
      id,
      name: def.name,
      sourceNodeName: def.sourceNodeName,
      sourceChainTitle: def.sourceChainTitle,
      sourceStage: def.sourceStage,
      stageLabel,
      status,
      discoveredDay,
      discoveredWorldDay,
      installedDay,
      provenanceLine,
      chronicleEntry,
    });
  }

  const discoveredCount = entries.length;
  const installedCount = entries.filter((e) => e.status === 'installed').length;
  const totalCount = FRONTIER_RELIC_IDS.length;

  let headline: string;
  if (installedCount > 0) {
    headline = `Relic Chronicle: ${installedCount}/${totalCount} ancient relics mounted (${discoveredCount} recovered across Drift-7).`;
  } else if (discoveredCount > 0) {
    headline = `Relic Chronicle: ${discoveredCount}/${totalCount} ancient relics recovered and awaiting town pedestal mounting.`;
  } else {
    headline =
      'Relic Chronicle: No ancient relics logged yet — clear final Mystery Chain vaults across Drift-7 to recover pre-collapse relics.';
  }

  return {
    discoveredCount,
    installedCount,
    totalCount,
    entries,
    headline,
  };
}

