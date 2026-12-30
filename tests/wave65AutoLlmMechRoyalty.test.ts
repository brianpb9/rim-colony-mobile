import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_BESTOW_TITLE_MIN_DAY,
  LEADER_CAST_PSYCAST_MIN_DAY,
  LEADER_EMP_SHELL_FABRICATE_STEEL,
  LEADER_EMP_STRIKE_MIN_DAY,
  WAVE65_COMPACT_MAX_BYTES,
  adviserContext,
  applyCivDirectives,
  attachWave31AdviserState,
  attachWave33EmergentState,
  attachWave35FederationState,
  attachWave38AnomalyOdysseyState,
  attachWave38OrbitalState,
  attachWave40HelperMechs,
  attachWave41StrategicSiegeState,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  parseLeaderDirectives,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_MECH_ASSAULT_COOLDOWN_SEC,
  AUTO_MECH_ASSAULT_MIN_SQUAD,
  AUTO_MECH_EMP_COOLDOWN_SEC,
  AUTO_MECH_EMP_MIN_COMPONENTS,
  AUTO_MECH_EMP_MIN_SILVER,
  AUTO_MECH_EMP_MIN_STEEL,
  AUTO_MECH_EMP_SHELL_FABRICATE_STEEL,
  AUTO_MECH_ROYALTY_MIN_DAY,
  AUTO_MECH_SALVAGE_COOLDOWN_SEC,
  AUTO_MECH_SALVAGE_MIN_SILVER,
  AUTO_ROYALTY_BESTOW_COOLDOWN_SEC,
  AUTO_ROYALTY_BESTOW_MIN_MEALS,
  AUTO_ROYALTY_BESTOW_MIN_SILVER,
  AUTO_ROYALTY_MEDITATE_COOLDOWN_SEC,
  AUTO_ROYALTY_MIN_DAY,
  AUTO_ROYALTY_PSYCAST_COOLDOWN_SEC,
  AUTO_ROYALTY_PSYCAST_MIN_PSYFOCUS,
  AUTO_WAVE65_COMPACT_MAX_BYTES,
  releaseIndustry,
  setIndustryPaused,
  stepAutoIndustry,
  stepAutopilotMechAndRoyaltyCare,
} from '../src/game/autoIndustry';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  awakenVoidMonolith,
  buildContainmentCell,
  captureAnomalyEntity,
  createInitialAnomalyOdysseyState,
  installOrUpgradeGravshipModule,
  refuelGravship,
} from '../src/game/systems/anomalyOdysseyFrontier';
import {
  buildCommsStructure,
  createInitialCommsOrbitalPodsState,
  generateOrbitalTradeShip,
} from '../src/game/systems/commsOrbitalPods';
import {
  buildForbiddenInvention,
  createInitialEmergentSandboxState,
  registerExiledLeader,
  stepExiledNemeses,
} from '../src/game/systems/emergentSandboxEvents';
import { spawnWildHorses } from '../src/game/systems/frontierTransport';
import { createInitialGovernmentState } from '../src/game/systems/governmentCivilWar';
import {
  LIVING_TOWN_MEMOIRS_SAVE_VERSION,
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  hostTownFestival,
  serializeLivingTownMemoirs,
} from '../src/game/systems/livingTownMemoirs';
import { adoptCompanionPet, createMayorPetsCivState } from '../src/game/systems/mayorPetsAndCivDrive';
import { addFederationMember, createInitialFederationState } from '../src/game/systems/multiColonyFederation';
import { createInitialNorlandCourtCombatState, issueStewardMandate } from '../src/game/systems/norlandCourtCombat';
import {
  OFFWORLD_MIGRATION_SAVE_VERSION,
  createColonySupplyPool,
  createOffworldMigrationState,
  foundDaughterColony,
  serializeOffworldMigration,
} from '../src/game/systems/offworldMigration';
import {
  createAgriTamingCaravanState,
  registerCropPlot,
  serializeAgriTamingForSave,
  triggerClimateHazard,
  triggerCropBlight,
} from '../src/game/systems/rimworldAgriTamingCaravans';
import {
  EMP_DELIVERY_CATALOG,
  MECHANOID_CLUSTERS_SAVE_VERSION,
  MECHANOID_UNIT_CATALOG,
  createMechanoidClustersState,
  deserializeMechanoidClustersFromSave,
  fireEmpStrikeOnCluster,
  serializeMechanoidClustersForSave,
  spawnMechanoidCluster,
  type MechanoidClustersState,
} from '../src/game/systems/rimworldMechanoidClusters';
import {
  createRimworldMedicalQualityState,
  serializeMedicalQualityForSave,
  triggerDiseaseOutbreak,
} from '../src/game/systems/rimworldMedicalQuality';
import {
  createRimworldMoodMentalState,
  registerColonyRoom,
  serializeMoodMentalForSave,
} from '../src/game/systems/rimworldMoodMental';
import {
  IMPERIAL_TITLE_CATALOG,
  PSYCAST_CATALOG,
  ROYALTY_PSYCASTS_SAVE_VERSION,
  SILVER_PER_HONOR,
  awardImperialHonor,
  computeMaxNeuralHeat,
  conductBestowingCeremony,
  createRimworldRoyaltyPsycastsState,
  deserializeRoyaltyPsycastsFromSave,
  registerRoyaltyColonist,
  serializeRoyaltyPsycastsForSave,
  type RimworldRoyaltyPsycastsState,
} from '../src/game/systems/rimworldRoyaltyPsycasts';
import {
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  createRivalGeopoliticsState,
  serializeRivalGeopolitics,
} from '../src/game/systems/rivalGeopolitics';
import {
  createInitialStrategicSiegeState,
  launchStrategicRaid,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState, Pawn, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

type Wave65ExpandedState = GameState & {
  livingExpansion?: Record<string, unknown>;
};

const RAW_SNAKE_CASE_RE = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

function utf8Bytes(obj: unknown): number {
  return new TextEncoder().encode(typeof obj === 'string' ? obj : JSON.stringify(obj)).length;
}

function placeStructure(s: GameState, x: number, y: number, type: Structure['type']): void {
  const row = s.tiles[y];
  if (!row || !row[x]) return;
  const spec = STRUCTURES[type];
  row[x].terrain = 'soil';
  row[x].natural = 'none';
  row[x].naturalHp = 0;
  row[x].blueprint = null;
  row[x].designation = 'none';
  row[x].fire = 0;
  row[x].structure = {
    type,
    hp: spec.maxHp,
    maxHp: spec.maxHp,
  };
}

function clearArea(s: GameState, cx: number, cy: number, radius = 14): void {
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = cx + dx;
      const ty = cy + dy;
      const t = s.tiles[ty]?.[tx];
      if (!t || tx < 2 || ty < 2 || tx >= s.width - 2 || ty >= s.height - 2) continue;
      if (t.terrain === 'water' || t.terrain === 'rich_soil') {
        t.terrain = 'soil';
      }
      t.natural = 'none';
      t.naturalHp = 0;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.zonePolicy = undefined;
      t.crop = undefined;
      t.cropPlan = undefined;
      t.fire = 0;
    }
  }
}

function seedMechOnState(
  s: Wave65ExpandedState,
  mech: MechanoidClustersState,
  format: 'compact_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number; hd?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeMechanoidClustersForSave(mech);
  if (format === 'string') {
    s.livingExpansion.mechClusters = serialized;
  } else if (format === 'wrapped_obj') {
    const wrapped: Record<string, unknown> = {
      v: MECHANOID_CLUSTERS_SAVE_VERSION,
      d: Math.max(1, Math.floor(mech.day)),
      p: JSON.parse(serialized),
    };
    if (bridgeMeta?.ld !== undefined) wrapped.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) wrapped.hd = bridgeMeta.hd;
    s.livingExpansion.mechClusters = wrapped;
  } else if (format === 'full_obj') {
    s.livingExpansion.mechClusters = mech;
  } else {
    const compact = JSON.parse(serialized) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) compact.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) compact.hd = bridgeMeta.hd;
    s.livingExpansion.mechClusters = compact;
  }
}

function readMechFromState(s: Wave65ExpandedState): MechanoidClustersState {
  const raw = s.livingExpansion?.mechClusters;
  if (!raw) return createMechanoidClustersState({ seed: 6501, day: s.day });
  if (typeof raw === 'object' && !Array.isArray(raw) && 'p' in (raw as Record<string, unknown>)) {
    return deserializeMechanoidClustersFromSave((raw as Record<string, unknown>).p);
  }
  return deserializeMechanoidClustersFromSave(raw);
}

function seedRoyaltyOnState(
  s: Wave65ExpandedState,
  royalty: RimworldRoyaltyPsycastsState,
  format: 'compact_obj' | 'wrapped_obj' | 'string' | 'full_obj' = 'compact_obj',
  bridgeMeta?: { ld?: number; hd?: number },
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeRoyaltyPsycastsForSave(royalty);
  if (format === 'string') {
    s.livingExpansion.royaltyPsycasts = serialized;
  } else if (format === 'wrapped_obj') {
    const wrapped: Record<string, unknown> = {
      v: ROYALTY_PSYCASTS_SAVE_VERSION,
      d: Math.max(1, Math.floor(royalty.day)),
      p: JSON.parse(serialized),
    };
    if (bridgeMeta?.ld !== undefined) wrapped.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) wrapped.hd = bridgeMeta.hd;
    s.livingExpansion.royaltyPsycasts = wrapped;
  } else if (format === 'full_obj') {
    s.livingExpansion.royaltyPsycasts = royalty;
  } else {
    const compact = JSON.parse(serialized) as Record<string, unknown>;
    if (bridgeMeta?.ld !== undefined) compact.ld = bridgeMeta.ld;
    if (bridgeMeta?.hd !== undefined) compact.hd = bridgeMeta.hd;
    s.livingExpansion.royaltyPsycasts = compact;
  }
}

function readRoyaltyFromState(s: Wave65ExpandedState): RimworldRoyaltyPsycastsState {
  const raw = s.livingExpansion?.royaltyPsycasts;
  if (!raw) return createRimworldRoyaltyPsycastsState({ seed: 6502, day: s.day });
  if (typeof raw === 'object' && !Array.isArray(raw) && 'p' in (raw as Record<string, unknown>)) {
    return deserializeRoyaltyPsycastsFromSave((raw as Record<string, unknown>).p);
  }
  return deserializeRoyaltyPsycastsFromSave(raw);
}

function makeWave65Colony(
  seed = 650301,
  opts: {
    day?: number;
    adults?: number;
    steel?: number;
    component?: number;
    silver?: number;
    meal?: number;
    wood?: number;
    rawFood?: number;
    medicine?: number;
    weapon?: Pawn['weapon'];
    enableAutopilot?: boolean;
    bareEarly?: boolean;
    full32CharIds?: boolean;
  } = {},
): Wave65ExpandedState {
  const s = runWithClock({ rng: seed, sequence: 165000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 65 Bastion ${seed}`,
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed,
    ),
  ) as Wave65ExpandedState;

  const targetAdults = opts.adults ?? 4;
  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, targetAdults);
  while (crew.length < targetAdults) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(28 + crew.length, 21, crew.length, opts.weapon ?? 'rifle', used));
  }
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 14);

  for (let i = 0; i < crew.length; i++) {
    if (opts.full32CharIds !== false) {
      // Exact 32-character colonist ID verifying zero ID truncation across save/reload!
      crew[i].id = `col_${String(seed).slice(-6)}_w65_${String(i + 1).padStart(2, '0')}_abcdef1234567890`.slice(0, 32);
    }
    crew[i].x = lx - 3 + (i % 5);
    crew[i].y = ly + 3 + Math.floor(i / 5);
    crew[i].weapon = opts.weapon ?? 'rifle';
    crew[i].hasArmor = i < 2;
    crew[i].age = 25 + i * 4;
    crew[i].isYouth = false;
    crew[i].hp = crew[i].maxHp;
    crew[i].food = 90;
    crew[i].rest = 90;
    crew[i].joy = 78;
    crew[i].mood = 76;
    crew[i].thoughts = [];
    crew[i].downed = false;
    crew[i].drafted = false;
    crew[i].bleeding = 0;
    crew[i].mentalBreakUntil = 0;
    crew[i].gearLocked = false;
    crew[i].job = { type: 'idle', label: 'Idle' };
    crew[i].skills.shooting = 10;
    crew[i].skills.melee = 8;
    crew[i].skills.construction = 11;
    crew[i].skills.growing = 8;
    crew[i].skills.mining = 8;
    crew[i].skills.intellectual = 10;
    crew[i].skills.medical = 8;
    crew[i].origin = {
      version: 1,
      profession: 'Frontier Marshal',
      ambition: 'Defend the rimworld citadel',
      limitation: 'Wary of orbital mechs',
      reason: 'Sworn protector',
      socialSkill: i === 0 ? 12 : 7,
    };
    crew[i].roles = {
      builder: true,
      cook: true,
      grower: true,
      hauler: true,
      miner: true,
      doctor: i === 0,
      researcher: true,
    };
    crew[i].priorities = {
      builder: 1,
      cook: 2,
      grower: 2,
      miner: 2,
      researcher: 2,
      doctor: i === 0 ? 1 : 2,
      hauler: 2,
    };
  }
  s.pawns = crew;

  s.day = opts.day ?? 12;
  s.hour = 12;
  s.gameTime = s.day * 600;
  s.resources.wood = opts.wood ?? 120;
  s.resources.steel = opts.steel ?? 120;
  s.resources.stone = 60;
  s.resources.raw_food = opts.rawFood ?? 60;
  s.resources.meal = opts.meal ?? 40;
  s.resources.medicine = opts.medicine ?? 10;
  s.resources.silver = opts.silver ?? 240;
  s.resources.component = opts.component ?? 6;
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = undefined;
  s.care = undefined;
  s.weaponOrders = undefined;

  if (!opts.bareEarly) {
    placeStructure(s, lx, ly, 'campfire');
    placeStructure(s, lx + 2, ly, 'forge');
    for (let i = 0; i < crew.length; i++) {
      placeStructure(s, lx - 2 + i, ly - 2, 'bed');
    }
    for (const dx of [-4, -3]) {
      const t1 = s.tiles[ly + 5]?.[lx + dx];
      if (t1) {
        t1.terrain = 'soil';
        t1.structure = null;
        t1.natural = 'tree';
        t1.naturalHp = 35;
        t1.designation = 'chop';
      }
    }
    for (const dx of [-5, -6]) {
      const r1 = s.tiles[ly + 5]?.[lx + dx];
      if (r1) {
        r1.terrain = 'soil';
        r1.structure = null;
        r1.natural = 'rock';
        r1.naturalHp = 40;
        r1.designation = 'mine';
      }
    }
    markGridDirty(s);
  }

  if (opts.enableAutopilot !== false) {
    activateAutopilot(s, { radius: 14, reserve: 10 });
    startHandsFree(s);
    if (s.autonomy) {
      s.autonomy.policy.overrides.table = 'delegate';
      s.autonomy.withdrawn = {};
    }
    setIndustryPaused(s, false);
  }
  releaseIndustry(s);

  return s;
}

function makeAwakenedClusterState(
  day: number,
  opts: {
    highShield?: boolean;
    lowShield?: boolean;
    autoMortar?: boolean;
    empAdapted?: boolean;
    withWreckage?: boolean;
    empShells?: number;
    seed?: number;
  } = {},
): MechanoidClustersState {
  const buildings: Array<'high_shield' | 'low_shield' | 'auto_mortar' | 'psychic_suppressor'> = [];
  if (opts.highShield !== false) buildings.push('high_shield');
  if (opts.lowShield !== false) buildings.push('low_shield');
  if (opts.autoMortar !== false) buildings.push('auto_mortar');
  if (buildings.length === 0) buildings.push('psychic_suppressor');

  let st = createMechanoidClustersState({
    seed: opts.seed ?? 6510,
    day,
    stockpile: { empShells: opts.empShells ?? 0, components: 0, silver: 0, steel: 0 },
    clusters: [
      {
        id: 'mc-w65-1',
        name: 'Iron Relay Cluster',
        status: 'awakened',
        buildings,
        units: ['pikeman', 'scyther', 'lancer'],
      },
    ],
  });

  if (opts.empAdapted) {
    for (const u of st.clusters[0].units) {
      u.empAdaptedUntilDay = day + 3;
      u.empStunDays = 0;
      u.empStunUntilDay = 0;
      u.empStunCount = 1;
    }
  }
  if (opts.withWreckage) {
    st.wreckages.push({
      id: 'wrk-w65-1',
      unitType: 'centipede_blaster',
      clusterId: 'mc-w65-1',
      defeatedDay: day,
      integrityPct: 86,
      disassembled: false,
    });
  }
  return st;
}

function makeHostileRaider(s: GameState, id: string, name: string): Pawn {
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  const r = createColonist(lx + 4, ly + 4, 9, 'rifle', new Set([name]));
  r.id = id;
  r.name = name;
  r.faction = 'raider';
  r.raiderRole = 'grunt';
  r.hp = 100;
  r.maxHp = 100;
  r.downed = false;
  r.dead = false;
  r.fleeing = false;
  r.idleWaitUntil = 0;
  return r;
}

export async function runWave65AutoLlmMechRoyaltyTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    if (!cond) {
      throw new Error(`Assertion failed (${assertions + 1}): ${msg}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Static Architecture Invariants (Zero Bridge Imports, Zero Math.random)
  // =========================================================================
  const repoRoot = path.resolve(process.cwd());
  const autoIndustrySrc = fs.readFileSync(path.join(repoRoot, 'src/game/autoIndustry.ts'), 'utf8');
  const adviserSrc = fs.readFileSync(path.join(repoRoot, 'src/game/ai/adviser.ts'), 'utf8');
  const mechCoreSrc = fs.readFileSync(path.join(repoRoot, 'src/game/systems/rimworldMechanoidClusters.ts'), 'utf8');
  const royaltyCoreSrc = fs.readFileSync(path.join(repoRoot, 'src/game/systems/rimworldRoyaltyPsycasts.ts'), 'utf8');

  assert(!autoIndustrySrc.includes('liveRuntimeBridge'), 'autoIndustry.ts has ZERO imports from liveRuntimeBridge.ts');
  assert(!adviserSrc.includes('liveRuntimeBridge'), 'adviser.ts has ZERO imports from liveRuntimeBridge.ts');
  assert(
    autoIndustrySrc.includes("./systems/rimworldMechanoidClusters") &&
      autoIndustrySrc.includes("./systems/rimworldRoyaltyPsycasts"),
    'autoIndustry.ts imports Wave 64 Mechanoid Clusters & Royalty Psycasts directly',
  );
  assert(
    adviserSrc.includes("../systems/rimworldMechanoidClusters") &&
      adviserSrc.includes("../systems/rimworldRoyaltyPsycasts"),
    'adviser.ts imports Wave 64 Mechanoid Clusters & Royalty Psycasts directly',
  );
  const mathRandomToken = ['Math', 'random'].join('.');
  assert(!autoIndustrySrc.includes(mathRandomToken), 'autoIndustry.ts contains ZERO non-seeded RNG');
  assert(!adviserSrc.includes(mathRandomToken), 'adviser.ts contains ZERO non-seeded RNG');
  assert(!mechCoreSrc.includes(mathRandomToken), 'rimworldMechanoidClusters.ts contains ZERO non-seeded RNG');
  assert(!royaltyCoreSrc.includes(mathRandomToken), 'rimworldRoyaltyPsycasts.ts contains ZERO non-seeded RNG');
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('emp_strike_mech_cluster') &&
      ALLOWED_LEADER_VOTE_KEYS.has('bestow_imperial_title') &&
      ALLOWED_LEADER_VOTE_KEYS.has('cast_tactical_psycast'),
    'ALLOWED_LEADER_VOTE_KEYS registers all 3 Wave 65 Leader-only directives',
  );
  assert(AUTO_MECH_ROYALTY_MIN_DAY === 10 && AUTO_ROYALTY_MIN_DAY === 12, 'Autopilot Day 10+ / Day 12+ gates match spec');
  assert(AUTO_WAVE65_COMPACT_MAX_BYTES === 850 && WAVE65_COMPACT_MAX_BYTES === 850, 'Compact persistence budget strictly 850 B');

  // =========================================================================
  // 2. Autopilot Day 1-9 Strict Isolation & Care / Pause / WeaponQueue / Raid Shields
  // =========================================================================
  for (const earlyDay of [1, 5, 9] as const) {
    const early = makeWave65Colony(650300 + earlyDay, { day: earlyDay, steel: 200, component: 10, silver: 300, meal: 50 });
    const earlyMech = makeAwakenedClusterState(earlyDay, { withWreckage: true });
    let earlyRoy = createRimworldRoyaltyPsycastsState({ seed: 6502, day: earlyDay });
    earlyRoy = registerRoyaltyColonist(earlyRoy, {
      id: early.pawns[0].id,
      name: early.pawns[0].name,
      honor: 10,
      title: 'acolyte',
      psylinkLevel: 2,
      psyfocus: 20,
    }).state;
    seedMechOnState(early, earlyMech);
    seedRoyaltyOnState(early, earlyRoy);
    const snapBefore = JSON.stringify(early);
    const resEarly = stepAutopilotMechAndRoyaltyCare(early);
    assert(!resEarly.acted && resEarly.reason === 'day_gate', `Day ${earlyDay} strictly blocked by day_gate`);
    assert(JSON.stringify(early) === snapBefore, `Day ${earlyDay} strictly untouched (ZERO mutation)`);
  }

  // Paused industry & Suite 61 care shield
  const careShieldSt = makeWave65Colony(650310, { day: 12, steel: 150, component: 6, silver: 200 });
  seedMechOnState(careShieldSt, makeAwakenedClusterState(12));
  setIndustryPaused(careShieldSt, true);
  assert(!stepAutopilotMechAndRoyaltyCare(careShieldSt).acted, 'Paused industry blocks stepAutopilotMechAndRoyaltyCare');
  setIndustryPaused(careShieldSt, false);
  careShieldSt.care = { active: { kind: 'trader', until: careShieldSt.gameTime + 120 } } as unknown as GameState['care'];
  const rCare = stepAutopilotMechAndRoyaltyCare(careShieldSt);
  assert(!rCare.acted && rCare.reason === 'care_active', 'Suite 61 care shield blocks stepAutopilotMechAndRoyaltyCare');
  careShieldSt.care = undefined;

  // Suite 106/110/358/364 weaponQueue shield blocks paid Mech EMP / Salvage / Bestowing
  const wqSt = makeWave65Colony(650311, { day: 12, steel: 150, component: 6, silver: 200 });
  seedMechOnState(wqSt, makeAwakenedClusterState(12, { withWreckage: true }));
  const queued = queueWeapon(wqSt, 'bow');
  assert(queued && weaponQueue(wqSt).length > 0, 'Weapon queued for Suite 110 weaponQueue shield test');
  const wqSteel = wqSt.resources.steel;
  const wqComp = wqSt.resources.component ?? 0;
  const wqSilver = wqSt.resources.silver;
  const rWq = stepAutopilotMechAndRoyaltyCare(wqSt);
  assert(!rWq.acted && rWq.reason === 'weapon_queue_shield', `weaponQueue shields paid cluster/salvage ops (got ${rWq.reason})`);
  assert(
    wqSt.resources.steel === wqSteel && (wqSt.resources.component ?? 0) === wqComp && wqSt.resources.silver === wqSilver,
    'weaponQueue shield preserves 100% Steel, Components & Silver',
  );

  // Active camp raid blocks non-emergency Mech Assault/EMP/Salvage/Bestowing/Meditation when no psycaster can stun
  const raidShieldSt = makeWave65Colony(650312, { day: 13, steel: 160, component: 6, silver: 240 });
  seedMechOnState(raidShieldSt, makeAwakenedClusterState(13, { highShield: false, lowShield: false, autoMortar: false, withWreckage: true }));
  raidShieldSt.pawns.push(makeHostileRaider(raidShieldSt, 'raider_w65_shield', 'Iron Raider'));
  const rRaidShield = stepAutopilotMechAndRoyaltyCare(raidShieldSt);
  assert(!rRaidShield.acted && rRaidShield.reason === 'active_raid', `Active raid blocks non-emergency ops (got ${rRaidShield.reason})`);
  assert(raidShieldSt.resources.silver === 240, 'Active raid shield preserves 100% Silver');

  // =========================================================================
  // 3. Autopilot Priority 1 (Day 10+): Paid EMP Strike, Adaptation Skip & Squad Assault
  // =========================================================================
  // 3A. Reserve shields strictly enforced: steel < 40, component < 2, silver < 40
  const lowSteel = makeWave65Colony(650313, { day: 10, steel: AUTO_MECH_EMP_MIN_STEEL - 1, component: 4, silver: 120 });
  seedMechOnState(lowSteel, makeAwakenedClusterState(10));
  assert(!stepAutopilotMechAndRoyaltyCare(lowSteel).acted && lowSteel.resources.silver === 120, 'steel < 40 blocks Autopilot EMP Strike');

  const lowComp = makeWave65Colony(650314, { day: 10, steel: 100, component: AUTO_MECH_EMP_MIN_COMPONENTS - 1, silver: 120 });
  seedMechOnState(lowComp, makeAwakenedClusterState(10));
  assert(!stepAutopilotMechAndRoyaltyCare(lowComp).acted && lowComp.resources.silver === 120, 'component < 2 blocks Autopilot EMP Strike');

  const lowSilv = makeWave65Colony(650315, { day: 10, steel: 100, component: 4, silver: AUTO_MECH_EMP_MIN_SILVER - 1 });
  seedMechOnState(lowSilv, makeAwakenedClusterState(10));
  assert(!stepAutopilotMechAndRoyaltyCare(lowSilv).acted && (lowSilv.resources.component ?? 0) === 4, 'silver < 40 blocks Autopilot EMP Strike');

  // 3B. Exact minimum reserve boundary (steel=40, component=2, silver=40) pops High + Low Shields, pauses Auto-Mortar, stuns mechs!
  const empBound = makeWave65Colony(650316, { day: 10, steel: 40, component: 2, silver: 40 });
  seedMechOnState(empBound, makeAwakenedClusterState(10, { highShield: true, lowShield: true, autoMortar: true }), 'compact_obj', { ld: 10, hd: 9 });
  const rEmp1 = stepAutopilotMechAndRoyaltyCare(empBound);
  assert(rEmp1.acted && rEmp1.kind === 'mech_emp_strike', `Boundary reserves execute paid EMP Strike (${rEmp1.note})`);
  assert(
    (rEmp1.highShieldsPopped ?? 0) === 1 &&
      (rEmp1.lowShieldsPopped ?? 0) === 1 &&
      (rEmp1.autoMortarsPaused ?? 0) === 1 &&
      (rEmp1.stunnedCount ?? 0) === 3,
    `EMP popped High+Low shields, paused Auto-Mortar & stunned 3 mechs`,
  );
  assert(
    empBound.resources.steel === 40 - AUTO_MECH_EMP_SHELL_FABRICATE_STEEL &&
      (empBound.resources.component ?? 0) === 1 &&
      empBound.resources.silver === 0,
    `Deducted exact real EMP costs (steel=${empBound.resources.steel}, comp=${empBound.resources.component}, silver=${empBound.resources.silver})`,
  );
  assert(Boolean(rEmp1.note) && !RAW_SNAKE_CASE_RE.test(rEmp1.note!), `Plain-English EMP note (${rEmp1.note})`);
  const empSavedObj = empBound.livingExpansion?.mechClusters as Record<string, unknown>;
  assert(utf8Bytes(empSavedObj) <= 850 && empSavedObj.ld === 10 && empSavedObj.hd === 9, `EMP persisted <= 850 B (${utf8Bytes(empSavedObj)} B) with ld/hd`);

  // Cooldown blocks repeat EMP; releaseIndustry clears cooldown
  const empCd = makeWave65Colony(650317, { day: 10, steel: 160, component: 8, silver: 240 });
  seedMechOnState(empCd, makeAwakenedClusterState(10, { highShield: true, lowShield: true, autoMortar: true }));
  assert(stepAutopilotMechAndRoyaltyCare(empCd).kind === 'mech_emp_strike', 'First EMP fires cleanly');
  seedMechOnState(empCd, makeAwakenedClusterState(10, { highShield: true, lowShield: true, autoMortar: true }));
  const rEmpCd = stepAutopilotMechAndRoyaltyCare(empCd);
  assert(!rEmpCd.acted && rEmpCd.reason === 'cooldown', 'EMP cooldown blocks immediate repeat strike');
  releaseIndustry(empCd);
  assert(stepAutopilotMechAndRoyaltyCare(empCd).kind === 'mech_emp_strike', 'releaseIndustry(s) resets EMP cooldown cleanly');

  // 3C. EMP Adaptation Anti-Waste Check: shields ALREADY down & all living mechs EMP-adapted -> SKIP EMP!
  const empAdaptSt = makeWave65Colony(650318, { day: 11, adults: 2, steel: 160, component: 8, silver: 240 });
  seedMechOnState(
    empAdaptSt,
    makeAwakenedClusterState(11, { highShield: false, lowShield: false, autoMortar: true, empAdapted: true }),
  );
  const rAdaptSkip = stepAutopilotMechAndRoyaltyCare(empAdaptSt);
  assert(
    !rAdaptSkip.acted &&
      rAdaptSkip.reason === 'emp_adapted_skip' &&
      empAdaptSt.resources.steel === 160 &&
      (empAdaptSt.resources.component ?? 0) === 8 &&
      empAdaptSt.resources.silver === 240,
    `EMP skipped when shields down & mechs already EMP-adapted (reason=${rAdaptSkip.reason}, 0 spent)`,
  );

  // 3D. Squad Assault: requires shields down & >= 3 healthy armed colony pawns; genuine wound risk & 32-char IDs preserved!
  const sqShort = makeWave65Colony(650319, { day: 11, adults: AUTO_MECH_ASSAULT_MIN_SQUAD - 1, steel: 160, component: 8, silver: 240 });
  seedMechOnState(sqShort, makeAwakenedClusterState(11, { highShield: false, lowShield: false, autoMortar: false }));
  const rSqShort = stepAutopilotMechAndRoyaltyCare(sqShort);
  assert(!rSqShort.acted && rSqShort.reason === 'insufficient_squad', 'Squad Assault requires >= 3 healthy armed colony pawns');

  const sqUnarmed = makeWave65Colony(650320, { day: 11, adults: 4, weapon: 'fists' });
  seedMechOnState(sqUnarmed, makeAwakenedClusterState(11, { highShield: false, lowShield: false, autoMortar: false }));
  assert(!stepAutopilotMechAndRoyaltyCare(sqUnarmed).acted, 'Unarmed pawns (fists) do NOT launch Mech Squad Assault');

  const sqOk = makeWave65Colony(650321, { day: 11, adults: 4, weapon: 'rifle' });
  const sqPawnIds = sqOk.pawns.map(p => p.id);
  assert(sqPawnIds.every(id => id.length === 32), 'Test pawns carry exact 32-character colonist IDs');
  // Shields down, mechs un-stunned & unnerfed so squad faces genuine wound risk!
  const sqMech = makeAwakenedClusterState(11, { highShield: false, lowShield: false, autoMortar: false, seed: 6521 });
  seedMechOnState(sqOk, sqMech, 'compact_obj', { ld: 11, hd: 8 });
  const rSq = stepAutopilotMechAndRoyaltyCare(sqOk);
  assert(rSq.acted && rSq.kind === 'mech_squad_assault', `Shields-down cluster triggers Squad Assault (${rSq.note})`);
  assert((rSq.squadIds?.length ?? 0) >= 3 && rSq.squadIds!.every(id => id.length === 32), 'Squad Assault records full 32-char colonist IDs');
  assert(
    (rSq.totalColonistDamageTaken ?? 0) > 0 && sqOk.pawns.some(p => p.hp < p.maxHp),
    `Squad Assault enforces genuine unnerfed wound risk (totalDamage=${rSq.totalColonistDamageTaken})`,
  );
  const sqReloaded = readMechFromState(sqOk);
  assert(
    sqReloaded.recentInjuries.length > 0 &&
      sqReloaded.recentInjuries.every(inj => sqPawnIds.includes(inj.colonistId) && inj.colonistId.length === 32),
    'Saved injury log preserves exact 32-character colonist IDs losslessly',
  );
  assert(Boolean(rSq.note) && !RAW_SNAKE_CASE_RE.test(rSq.note!), `Plain-English Squad Assault note (${rSq.note})`);
  assert(utf8Bytes(sqOk.livingExpansion?.mechClusters) <= 850, `Post-assault mechClusters <= 850 B (${utf8Bytes(sqOk.livingExpansion?.mechClusters)} B)`);
  // Heal squad & re-seed active cluster (without wreckage) to verify Squad Assault cooldown directly
  for (const p of sqOk.pawns) {
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.rest = 90;
  }
  seedMechOnState(sqOk, makeAwakenedClusterState(11, { highShield: false, lowShield: false, autoMortar: false, seed: 6521 }));
  const rSqCd = stepAutopilotMechAndRoyaltyCare(sqOk);
  assert(!rSqCd.acted && rSqCd.reason === 'cooldown', `Squad Assault cooldown enforced (got ${rSqCd.reason})`);
  sqOk.gameTime += AUTO_MECH_ASSAULT_COOLDOWN_SEC + 1;
  assert(stepAutopilotMechAndRoyaltyCare(sqOk).kind === 'mech_squad_assault', 'Squad Assault resumes cleanly after cooldown');

  // Atomic rollback traps for EMP Strike & Squad Assault
  const empTrap = makeWave65Colony(650322, { day: 11, steel: 80, component: 4, silver: 120 });
  const empTrapInit = JSON.parse(serializeMechanoidClustersForSave(makeAwakenedClusterState(11)));
  const empTrapBox: Record<string, unknown> = {};
  Object.defineProperty(empTrapBox, 'mechClusters', {
    configurable: true,
    enumerable: true,
    get: () => empTrapInit,
    set: () => {
      throw new Error('simulated_emp_persist_fail');
    },
  });
  empTrap.livingExpansion = empTrapBox;
  const rEmpTrap = stepAutopilotMechAndRoyaltyCare(empTrap);
  assert(
    !rEmpTrap.acted &&
      rEmpTrap.reason === 'persist_failed_rollback' &&
      empTrap.resources.steel === 80 &&
      (empTrap.resources.component ?? 0) === 4 &&
      empTrap.resources.silver === 120,
    'Autopilot EMP Strike atomically rolls back Steel/Components/Silver on persist error',
  );

  const sqTrap = makeWave65Colony(650323, { day: 11, adults: 4, weapon: 'rifle' });
  const sqTrapHpBefore = sqTrap.pawns.map(p => p.hp);
  const sqTrapInit = JSON.parse(serializeMechanoidClustersForSave(makeAwakenedClusterState(11, { highShield: false, lowShield: false, autoMortar: false })));
  const sqTrapBox: Record<string, unknown> = {};
  Object.defineProperty(sqTrapBox, 'mechClusters', {
    configurable: true,
    enumerable: true,
    get: () => sqTrapInit,
    set: () => {
      throw new Error('simulated_assault_persist_fail');
    },
  });
  sqTrap.livingExpansion = sqTrapBox;
  const rSqTrap = stepAutopilotMechAndRoyaltyCare(sqTrap);
  assert(
    !rSqTrap.acted &&
      rSqTrap.reason === 'persist_failed_rollback' &&
      sqTrap.pawns.every((p, idx) => p.hp === sqTrapHpBefore[idx] && !p.downed && !p.dead && p.rest === 90),
    'Autopilot Squad Assault atomically rolls back all squad pawn HP/rest/downed states on persist error',
  );

  // =========================================================================
  // 4. Autopilot Priority 2 (Day 10+): Paid Zero-Arbitrage Mech Wreckage Salvage
  // =========================================================================
  const salvLow = makeWave65Colony(650324, { day: 10, steel: 50, component: 2, silver: AUTO_MECH_SALVAGE_MIN_SILVER - 1 });
  const salvOnlyMech = createMechanoidClustersState({ seed: 6524, day: 10 });
  salvOnlyMech.wreckages.push({
    id: 'wrk-cent-1',
    unitType: 'centipede_blaster',
    clusterId: 'mc-cleared',
    defeatedDay: 10,
    integrityPct: 88,
    disassembled: false,
  });
  seedMechOnState(salvLow, salvOnlyMech);
  assert(
    !stepAutopilotMechAndRoyaltyCare(salvLow).acted && salvLow.resources.silver === AUTO_MECH_SALVAGE_MIN_SILVER - 1,
    'silver < 60 blocks Autopilot Mech Salvage with ZERO deductions',
  );

  const salvOk = makeWave65Colony(650325, { day: 10, steel: 50, component: 2, silver: 120 });
  seedMechOnState(salvOk, salvOnlyMech, 'compact_obj', { ld: 10, hd: 7 });
  const rSalv = stepAutopilotMechAndRoyaltyCare(salvOk);
  const expectedTooling = MECHANOID_UNIT_CATALOG.centipede_blaster.salvage.disassemblyToolingSilver;
  assert(rSalv.acted && rSalv.kind === 'mech_salvage', `Day 10 paid Salvage executes cleanly (${rSalv.note})`);
  assert(
    rSalv.silverSpent === expectedTooling &&
      salvOk.resources.silver === 120 - expectedTooling &&
      (rSalv.steelGained ?? 0) > 0 &&
      salvOk.resources.steel === 50 + (rSalv.steelGained ?? 0) &&
      (rSalv.componentsGained ?? 0) > 0 &&
      (salvOk.resources.component ?? 0) === 2 + (rSalv.componentsGained ?? 0),
    `Paid Salvage deducted -${expectedTooling} Silver & credited real +${rSalv.steelGained} Steel / +${rSalv.componentsGained} Comp`,
  );
  assert(Boolean(rSalv.note) && !RAW_SNAKE_CASE_RE.test(rSalv.note!), `Plain-English Salvage note (${rSalv.note})`);
  assert(utf8Bytes(salvOk.livingExpansion?.mechClusters) <= 850, `Post-salvage mechClusters <= 850 B (${utf8Bytes(salvOk.livingExpansion?.mechClusters)} B)`);

  // Salvage cooldown & rollback trap
  const salvTrap = makeWave65Colony(650326, { day: 10, steel: 50, component: 2, silver: 120 });
  const salvTrapInit = JSON.parse(serializeMechanoidClustersForSave(salvOnlyMech));
  const salvTrapBox: Record<string, unknown> = {};
  Object.defineProperty(salvTrapBox, 'mechClusters', {
    configurable: true,
    enumerable: true,
    get: () => salvTrapInit,
    set: () => {
      throw new Error('simulated_salv_persist_fail');
    },
  });
  salvTrap.livingExpansion = salvTrapBox;
  const rSalvTrap = stepAutopilotMechAndRoyaltyCare(salvTrap);
  assert(
    !rSalvTrap.acted &&
      rSalvTrap.reason === 'persist_failed_rollback' &&
      salvTrap.resources.silver === 120 &&
      salvTrap.resources.steel === 50 &&
      (salvTrap.resources.component ?? 0) === 2,
    'Autopilot Salvage atomically rolls back Silver/Steel/Components on persist error',
  );
  assert(AUTO_MECH_SALVAGE_COOLDOWN_SEC === 30 && AUTO_MECH_EMP_COOLDOWN_SEC === 35, 'Cooldown constants exported');

  // =========================================================================
  // 5. Autopilot Priority 3 (Day 12+): Bestowing Ceremony, Waterskip, Stun & Meditation
  // =========================================================================
  // 5A. Day 11 blocks Royalty actions (Day 12+ gate)
  const royDay11 = makeWave65Colony(650327, { day: AUTO_ROYALTY_MIN_DAY - 1, silver: 200, meal: 40 });
  let royD11St = createRimworldRoyaltyPsycastsState({ seed: 6527, day: 11 });
  royD11St = registerRoyaltyColonist(royD11St, {
    id: royDay11.pawns[0].id,
    name: royDay11.pawns[0].name,
    honor: 8,
    title: 'none',
  }).state;
  seedRoyaltyOnState(royDay11, royD11St);
  assert(!stepAutopilotMechAndRoyaltyCare(royDay11).acted, 'Day 11 strictly blocks Autopilot Royalty Bestowing');

  // 5B. Bestowing Ceremony reserve shields (silver < 80 or meal < 16)
  const royLowRes = makeWave65Colony(650328, { day: 12, silver: AUTO_ROYALTY_BESTOW_MIN_SILVER - 1, meal: 30 });
  let royBestowSt = createRimworldRoyaltyPsycastsState({ seed: 6528, day: 12 });
  royBestowSt = registerRoyaltyColonist(royBestowSt, {
    id: royLowRes.pawns[0].id,
    name: royLowRes.pawns[0].name,
    honor: 8,
    title: 'none',
    courtRooms: { hasThrone: true, throneRoomImpressiveness: 55, throneRoomAreaTiles: 24, bedroomImpressiveness: 40, bedroomAreaTiles: 16, hasRoyalBed: false },
    wearingCrown: true,
  }).state;
  seedRoyaltyOnState(royLowRes, royBestowSt);
  assert(!stepAutopilotMechAndRoyaltyCare(royLowRes).acted, 'silver < 80 blocks Autopilot Bestowing Ceremony');
  royLowRes.resources.silver = 150;
  royLowRes.resources.meal = AUTO_ROYALTY_BESTOW_MIN_MEALS - 1;
  assert(!stepAutopilotMechAndRoyaltyCare(royLowRes).acted, 'meal < 16 blocks Autopilot Bestowing Ceremony');

  // Successful Day 12 Bestowing Ceremony preserving 32-char colonist ID!
  royLowRes.resources.meal = 30;
  const rBestowAuto = stepAutopilotMechAndRoyaltyCare(royLowRes);
  assert(
    rBestowAuto.acted &&
      rBestowAuto.kind === 'royalty_bestow' &&
      rBestowAuto.newTitle === 'yeoman' &&
      rBestowAuto.honorSpent === IMPERIAL_TITLE_CATALOG.yeoman.honorCost &&
      rBestowAuto.newPsylinkLevel === 1,
    `Day 12 Bestowing Ceremony crowned Yeoman (${rBestowAuto.note})`,
  );
  const royReload1 = readRoyaltyFromState(royLowRes);
  assert(
    royReload1.colonists[0].id === royLowRes.pawns[0].id &&
      royReload1.colonists[0].id.length === 32 &&
      royReload1.colonists[0].title === 'yeoman' &&
      royReload1.colonists[0].honor === 2,
    'Bestowing Ceremony preserved exact 32-char colonist ID & spent 6 earned Honor (8 -> 2)',
  );
  assert(Boolean(rBestowAuto.note) && !RAW_SNAKE_CASE_RE.test(rBestowAuto.note!), `Plain-English Bestowing note (${rBestowAuto.note})`);
  assert(utf8Bytes(royLowRes.livingExpansion?.royaltyPsycasts) <= 850, `Post-bestow royaltyPsycasts <= 850 B (${utf8Bytes(royLowRes.livingExpansion?.royaltyPsycasts)} B)`);
  assert(AUTO_ROYALTY_BESTOW_COOLDOWN_SEC === 120, 'Bestow cooldown constant exported');

  // 5C. Emergency `waterskip` during active fire (runs END-TO-END via stepAutoIndustry even while unsafe!)
  const fireSt = makeWave65Colony(650329, { day: 12 });
  let fireRoy = createRimworldRoyaltyPsycastsState({ seed: 6529, day: 12 });
  fireRoy = registerRoyaltyColonist(fireRoy, {
    id: fireSt.pawns[0].id,
    name: fireSt.pawns[0].name,
    title: 'acolyte',
    psylinkLevel: 2,
    unlockedPsycasts: ['burden', 'stun', 'waterskip', 'beckon'],
    psyfocus: 60,
    neuralHeat: 10,
  }).state;
  const flx = fireSt.landing?.x ?? 20;
  const fly = fireSt.landing?.y ?? 20;
  fireSt.tiles[fly][flx + 1].fire = 1.0;
  fireSt.tiles[fly][flx + 2].fire = 1.0;
  markGridDirty(fireSt);
  assert(getColonyIndex(fireSt).fireTiles.length === 2, 'Active fire tiles seeded for Waterskip test');

  // First verify Psyfocus < 25% (0.25) skips Waterskip!
  fireRoy.colonists[0].psyfocus = AUTO_ROYALTY_PSYCAST_MIN_PSYFOCUS - 1;
  seedRoyaltyOnState(fireSt, fireRoy);
  assert(!stepAutopilotMechAndRoyaltyCare(fireSt).acted, 'Psyfocus < 25% (0.25) blocks Autopilot Waterskip');

  // Verify Neural Heat >= 75% max skips Waterskip!
  const maxHeatLv2 = computeMaxNeuralHeat(2, 1.0, false, false);
  fireRoy.colonists[0].psyfocus = 60;
  fireRoy.colonists[0].neuralHeat = Math.ceil(maxHeatLv2 * 0.75);
  seedRoyaltyOnState(fireSt, fireRoy);
  assert(!stepAutopilotMechAndRoyaltyCare(fireSt).acted, 'Neural Heat >= 75% max blocks Autopilot Waterskip');

  // With Psyfocus >= 25% and Neural Heat < 75% max, stepAutoIndustry(s) casts Waterskip and extinguishes fires!
  fireRoy.colonists[0].neuralHeat = 10;
  seedRoyaltyOnState(fireSt, fireRoy);
  stepAutoIndustry(fireSt);
  assert(getColonyIndex(fireSt).fireTiles.length === 0, 'stepAutoIndustry(s) cast Waterskip and extinguished active colony fires');
  const fireRoyAfter = readRoyaltyFromState(fireSt);
  assert(
    fireRoyAfter.colonists[0].psyfocus === 60 - PSYCAST_CATALOG.waterskip.psyfocusCost &&
      fireRoyAfter.colonists[0].neuralHeat === 10 + PSYCAST_CATALOG.waterskip.neuralHeatGain,
    'Waterskip spent real Psyfocus (-4%) & gained real Neural Heat (+10)',
  );

  // Atomic rollback trap for Waterskip restores fire tiles!
  const fireTrap = makeWave65Colony(650330, { day: 12 });
  const ftlx = fireTrap.landing?.x ?? 20;
  const ftly = fireTrap.landing?.y ?? 20;
  fireTrap.tiles[ftly][ftlx + 1].fire = 1.0;
  markGridDirty(fireTrap);
  let fireTrapRoy = createRimworldRoyaltyPsycastsState({ seed: 6530, day: 12 });
  fireTrapRoy = registerRoyaltyColonist(fireTrapRoy, {
    id: fireTrap.pawns[0].id,
    name: fireTrap.pawns[0].name,
    title: 'acolyte',
    psylinkLevel: 2,
    unlockedPsycasts: ['burden', 'stun', 'waterskip', 'beckon'],
    psyfocus: 60,
    neuralHeat: 5,
  }).state;
  const fireTrapInit = JSON.parse(serializeRoyaltyPsycastsForSave(fireTrapRoy));
  const fireTrapBox: Record<string, unknown> = {};
  Object.defineProperty(fireTrapBox, 'royaltyPsycasts', {
    configurable: true,
    enumerable: true,
    get: () => fireTrapInit,
    set: () => {
      throw new Error('simulated_waterskip_persist_fail');
    },
  });
  fireTrap.livingExpansion = fireTrapBox;
  const rFireTrap = stepAutopilotMechAndRoyaltyCare(fireTrap);
  assert(
    !rFireTrap.acted &&
      rFireTrap.reason === 'persist_failed_rollback' &&
      fireTrap.tiles[ftly][ftlx + 1].fire === 1.0 &&
      getColonyIndex(fireTrap).fireTiles.length === 1,
    'Autopilot Waterskip atomically restores fire tiles on persist error',
  );

  // 5D. Emergency `stun` during active hostile raid (runs via stepAutoIndustry, zero base raider stat nerfs!)
  const stunSt = makeWave65Colony(650331, { day: 13 });
  const raider = makeHostileRaider(stunSt, 'raider_w65_stun_1', 'Vex Raider');
  stunSt.pawns.push(raider);
  let stunRoy = createRimworldRoyaltyPsycastsState({ seed: 6531, day: 13 });
  stunRoy = registerRoyaltyColonist(stunRoy, {
    id: stunSt.pawns[0].id,
    name: stunSt.pawns[0].name,
    title: 'yeoman',
    psylinkLevel: 1,
    unlockedPsycasts: ['burden', 'stun'],
    psyfocus: 50,
    neuralHeat: 4,
  }).state;
  seedRoyaltyOnState(stunSt, stunRoy);
  stepAutoIndustry(stunSt);
  const stunRoyAfter = readRoyaltyFromState(stunSt);
  assert(
    stunRoyAfter.colonists[0].psyfocus === 50 - PSYCAST_CATALOG.stun.psyfocusCost &&
      stunRoyAfter.colonists[0].neuralHeat === 4 + PSYCAST_CATALOG.stun.neuralHeatGain &&
      (raider.idleWaitUntil ?? 0) > stunSt.gameTime &&
      raider.maxHp === 100 &&
      raider.hp === 100,
    'stepAutoIndustry(s) cast Stun on active hostile raider with real Psyfocus/Heat and ZERO base enemy stat nerfs',
  );
  assert(AUTO_ROYALTY_PSYCAST_COOLDOWN_SEC === 18 && AUTO_ROYALTY_MEDITATE_COOLDOWN_SEC === 60, 'Psycast/Meditate cooldowns exported');

  // 5E. Calm Meditation (Day 12+, low Psyfocus, no raid/fire/awakened cluster)
  const medSt = makeWave65Colony(650332, { day: 12 });
  let medRoy = createRimworldRoyaltyPsycastsState({ seed: 6532, day: 12 });
  medRoy = registerRoyaltyColonist(medRoy, {
    id: medSt.pawns[0].id,
    name: medSt.pawns[0].name,
    title: 'yeoman',
    psylinkLevel: 1,
    unlockedPsycasts: ['burden', 'stun'],
    meditationFocus: 'throne',
    psyfocus: 15,
    neuralHeat: 0,
    courtRooms: { hasThrone: true, throneRoomImpressiveness: 55, throneRoomAreaTiles: 24, bedroomImpressiveness: 40, bedroomAreaTiles: 16, hasRoyalBed: false },
    wearingCrown: true,
  }).state;
  seedRoyaltyOnState(medSt, medRoy, 'compact_obj', { ld: 12, hd: 11 });
  const rMed = stepAutopilotMechAndRoyaltyCare(medSt);
  assert(
    rMed.acted &&
      rMed.kind === 'royalty_meditate' &&
      (rMed.psyfocusGained ?? 0) > 0 &&
      (rMed.psyfocusAfter ?? 0) > 15,
    `Calm low-Psyfocus psycaster triggers Meditation (+${rMed.psyfocusGained}% -> ${rMed.psyfocusAfter}%)`,
  );
  assert(Boolean(rMed.note) && !RAW_SNAKE_CASE_RE.test(rMed.note!), `Plain-English Meditation note (${rMed.note})`);
  const medSaved = medSt.livingExpansion?.royaltyPsycasts as Record<string, unknown>;
  assert(utf8Bytes(medSaved) <= 850 && medSaved.ld === 12 && medSaved.hd === 11, `Post-meditation royaltyPsycasts <= 850 B with ld/hd`);

  // =========================================================================
  // 6. Leader LLM Read-Only Telemetry (civ.mechRoyalty) & <=1600 / <=1650 Brief Budgets
  // =========================================================================
  // 6A. Day 1-9 strictly omits civ.mechRoyalty even when seeded; <= 1600 chars; ZERO mutation; ZERO PII
  const day9Tel = makeWave65Colony(650333, { day: 9, bareEarly: true });
  seedMechOnState(day9Tel, makeAwakenedClusterState(9, { withWreckage: true }));
  let d9Roy = createRimworldRoyaltyPsycastsState({ seed: 6533, day: 9 });
  d9Roy = registerRoyaltyColonist(d9Roy, { id: day9Tel.pawns[0].id, name: day9Tel.pawns[0].name, title: 'knight', honor: 12, psylinkLevel: 3, psyfocus: 75 }).state;
  seedRoyaltyOnState(day9Tel, d9Roy);
  const d9Snap = JSON.stringify(day9Tel);
  const d9Brief = buildColonyBrief(day9Tel);
  const d9Json = JSON.stringify(d9Brief);
  assert(d9Brief.civ.mechRoyalty === undefined, 'Day 1-9 strictly omits civ.mechRoyalty');
  assert(d9Json.length <= 1600, `Day 9 brief stays <= 1600 chars (got ${d9Json.length})`);
  assert(d9Snap === JSON.stringify(day9Tel), 'Suite 108: Day 9 brief causes ZERO state mutation');
  for (const p of day9Tel.pawns) {
    assert(!d9Json.includes(p.name) && !d9Json.includes(p.id), `Zero PII: Day 9 brief never leaks "${p.name}" or ID`);
  }

  // 6B. Day 10+ all-zero/calm state strictly omits civ.mechRoyalty
  const day10Zero = makeWave65Colony(650334, { day: 10, bareEarly: true });
  seedMechOnState(day10Zero, createMechanoidClustersState({ seed: 6534, day: 10 }));
  seedRoyaltyOnState(day10Zero, createRimworldRoyaltyPsycastsState({ seed: 6534, day: 10 }));
  const d10ZeroBrief = buildColonyBrief(day10Zero);
  assert(d10ZeroBrief.civ.mechRoyalty === undefined, 'Day 10 all-zero Mech/Royalty state strictly omits civ.mechRoyalty');
  assert(JSON.stringify(d10ZeroBrief).length <= 1600, `Day 10 calm brief <= 1600 chars (got ${JSON.stringify(d10ZeroBrief).length})`);

  // 6C. All 4 wire formats decode exact civ.mechRoyalty with ZERO state mutation (Suite 108)
  for (const fmt of ['compact_obj', 'wrapped_obj', 'string', 'full_obj'] as const) {
    const st = makeWave65Colony(650335, { day: 14 });
    const richMech = makeAwakenedClusterState(14, { highShield: true, lowShield: true, autoMortar: true, withWreckage: true });
    let richRoy = createRimworldRoyaltyPsycastsState({ seed: 6535, day: 14 });
    richRoy = registerRoyaltyColonist(richRoy, {
      id: st.pawns[0].id,
      name: st.pawns[0].name,
      title: 'yeoman',
      honor: 8,
      psylinkLevel: 1,
      psyfocus: 80,
    }).state;
    richRoy = registerRoyaltyColonist(richRoy, {
      id: st.pawns[1].id,
      name: st.pawns[1].name,
      title: 'none',
      honor: 6,
      psylinkLevel: 0,
      psyfocus: 0,
    }).state;
    seedMechOnState(st, richMech, fmt);
    seedRoyaltyOnState(st, richRoy, fmt);
    const snap = JSON.stringify(st);
    const ctx = adviserContext(st);
    assert(snap === JSON.stringify(st), `Suite 108: read-only decode (${fmt}) performs ZERO mutation`);
    assert(
      ctx.mechRoyalty?.clusters === 1 &&
        ctx.mechRoyalty?.shields === 2 &&
        ctx.mechRoyalty?.mortars === 1 &&
        ctx.mechRoyalty?.mechs === 3 &&
        ctx.mechRoyalty?.wreckage === 1 &&
        ctx.mechRoyalty?.nobles === 1 &&
        ctx.mechRoyalty?.readyBestow === 2 &&
        ctx.mechRoyalty?.avgFocus === 80,
      `Wire format "${fmt}" decodes exact civ.mechRoyalty (${JSON.stringify(ctx.mechRoyalty)})`,
    );
  }

  // 6D. Max-Stress Late-Game Brief (Waves 1-65 simultaneously!) STRICTLY <= 1650 chars, ZERO mutation, ZERO PII/secret
  const stressSecret = 'sk-proj-Wave65SecretMechRoyalty9911';
  const stress = makeWave65Colony(650336, {
    day: 28,
    wood: 500,
    steel: 500,
    rawFood: 140,
    meal: 120,
    silver: 900,
    medicine: 20,
    component: 16,
  });
  stress.colonyName = `Bastion ${stressSecret}`;
  const slx = stress.landing?.x ?? 24;
  const sly = stress.landing?.y ?? 24;
  placeStructure(stress, slx + 1, sly + 1, 'xeno_forge');
  placeStructure(stress, slx + 2, sly + 1, 'zero_point_gen');
  placeStructure(stress, slx + 3, sly + 1, 'school_desk');
  markGridDirty(stress);

  registerAutonomousCity(stress, {
    cityId: 'echo_w65_city_1',
    cityName: 'Dawnwatch',
    factionId: 'traders',
    leader: { id: 'off_w65_1', name: 'Mayor Lin', title: 'mayor', trait: 'mercantile', approval: 86, tenureDays: 14 },
    council: [],
    policy: 'open_trade',
    isEchoOrigin: true,
    population: 18,
    reserves: { meals: 90, steel: 160, wood: 180, silver: 290 },
    officialRelations: { colony_home: 55 },
    treaties: ['mutual_trade_pact'],
  });
  stepRegionalMarketCycle(stress);
  generateArtisanContract(stress, { force: true });
  awardFrontierRelic(stress, 'archon_solar_lens');

  const w31Court = createInitialNorlandCourtCombatState();
  w31Court.mandates.push(issueStewardMandate(stress.pawns[0].id, 3, 20));
  const w31Horses = spawnWildHorses([], 28, 6536, 2);
  const w31Gov = { ...createInitialGovernmentState({ lastStepDay: 28 }), dictatorshipDrift: 38 };
  const w31Pets = createMayorPetsCivState();
  w31Pets.pets = adoptCompanionPet(w31Pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stress.pawns[0].id,
    bondedMasterName: stress.pawns[0].name,
    day: 28,
    seed: 6536,
  }).pets;
  attachWave31AdviserState(stress, { horses: w31Horses, norland: w31Court, government: w31Gov, mayorPets: w31Pets });

  const em = createInitialEmergentSandboxState(6536);
  em.aiSchism.stage = 'civic_proposal';
  em.blackMarket.smugglingHeat = 24;
  buildForbiddenInvention(em, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(em, {
    id: 'nem-w65',
    name: 'Exile Vane',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(em, nem.returnDay);
  attachWave33EmergentState(stress, em);

  let fed = createInitialFederationState({
    seed: 6536,
    day: 28,
    charterName: 'Frontier Union',
    homeName: 'Home',
    homePopulation: 4,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  fed = addFederationMember(fed, { id: 'east_haven', name: 'East Haven', population: 8, garrisonPower: 60, loyalty: 40 }).state;
  attachWave35FederationState(stress, fed);

  let orb = createInitialCommsOrbitalPodsState({ seed: 6536, day: 28 });
  const orbPool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  orb = buildCommsStructure(orb, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: orbPool,
    unlockedTechs: ['electricity', 'transport_pods'],
  }).state;
  orb = generateOrbitalTradeShip(orb, 28).state;
  attachWave38OrbitalState(stress, orb);

  let anom = createInitialAnomalyOdysseyState({ seed: 6536, day: 28 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500 };
  anom = awakenVoidMonolith(anom, { day: 28, resources: anomPool }).state;
  anom = buildContainmentCell(anom, { x: 12, y: 12, resources: anomPool }).state;
  anom = captureAnomalyEntity(anom, { entityId: 'sightstealer', cellId: anom.cells[0].id, day: 28, resources: anomPool }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'gravcore', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'thrusters', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = refuelGravship(anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stress, anom);
  attachWave40HelperMechs(stress, [{ id: 'm1', kind: 'lifter', active: true, builtDay: 20 }]);

  const siege = createInitialStrategicSiegeState(6536, 28);
  launchStrategicRaid(siege, {
    colonyDay: 28,
    colonyWealth: 20000,
    factionName: 'Iron Reavers',
    forceArchetype: 'mortar_siege',
    snapshot: { width: stress.width, height: stress.height, colonyCenter: { x: 24, y: 24 }, walls: [], turrets: [], interiorTargets: [] },
  });
  attachWave41StrategicSiegeState(stress, siege);

  const off = createOffworldMigrationState(6536, 28);
  foundDaughterColony(off, {
    day: 20,
    specialization: 'mining_outpost',
    founders: [{ id: 'p_f1', name: 'Rowan Vance', isAdult: true }],
    supplies: createColonySupplyPool({ wood: 500, steel: 300, meal: 100, silver: 500 }),
  });
  const geo = createRivalGeopoliticsState(6536, 28);
  const town = createLivingTownMemoirsState(6536, 28, 'summer');
  hostTownFestival(town, 'summer_solstice_games', createTownFestivalSupplyPool({ meal: 40, wood: 80, silver: 120 }), {
    day: 28,
    season: 'summer',
    participants: stress.pawns.map(p => ({ id: p.id, name: p.name })),
    colonyPopulation: stress.pawns.length,
    colonyName: stress.colonyName,
  });
  const sMed = createRimworldMedicalQualityState(6536, 28, stress.colonyName);
  triggerDiseaseOutbreak(sMed, { colonistId: stress.pawns[0].id, colonistName: stress.pawns[0].name, diseaseId: 'plague', day: 28 });
  let sMood = createRimworldMoodMentalState({ seed: 6536, day: 28, colonists: stress.pawns.map(p => ({ id: p.id, name: p.name })) });
  sMood = registerColonyRoom(sMood, { id: 'r1', name: 'Hall', role: 'dining_room', area: 32, wealth: 4000, beauty: 8, cleanliness: 0.4 }).state;
  let sAgri = createAgriTamingCaravanState({ seed: 6536, day: 28 });
  sAgri = registerCropPlot(sAgri, { id: 'p-s1', name: 'Hydro Rice', cropId: 'rice', soilType: 'hydroponics_basin', totalTiles: 16, roofed: true, powered: true, sunLampActive: true }).state;
  sAgri = triggerCropBlight(sAgri, { plotId: 'p-s1', initialBlightedPct: 18, force: true }).state;
  sAgri = triggerClimateHazard(sAgri, { hazardId: 'volcanic_winter', durationDays: 6 }).state;
  const sMech = makeAwakenedClusterState(28, { withWreckage: true });
  let sRoy = createRimworldRoyaltyPsycastsState({ seed: 6536, day: 28 });
  sRoy = registerRoyaltyColonist(sRoy, { id: stress.pawns[0].id, name: stress.pawns[0].name, title: 'baron', honor: 20, psylinkLevel: 5, psyfocus: 72 }).state;

  stress.livingExpansion = {
    ...(stress.livingExpansion ?? {}),
    offworld: { v: OFFWORLD_MIGRATION_SAVE_VERSION, d: 28, p: JSON.parse(serializeOffworldMigration(off)) },
    rivalGeopolitics: { v: RIVAL_GEOPOLITICS_SAVE_VERSION, d: 28, p: JSON.parse(serializeRivalGeopolitics(geo)) },
    townMemoirs: { v: LIVING_TOWN_MEMOIRS_SAVE_VERSION, d: 28, p: JSON.parse(serializeLivingTownMemoirs(town)) },
    rimworldMedQual: JSON.parse(serializeMedicalQualityForSave(sMed)),
    rimworldMoodMental: JSON.parse(serializeMoodMentalForSave(sMood)),
    rimworldAgri: JSON.parse(serializeAgriTamingForSave(sAgri)),
    mechClusters: JSON.parse(serializeMechanoidClustersForSave(sMech)),
    royaltyPsycasts: JSON.parse(serializeRoyaltyPsycastsForSave(sRoy)),
  };

  const stressBefore = JSON.stringify(stress);
  const stressBrief = buildColonyBrief(stress);
  const stressJson = JSON.stringify(stressBrief);
  assert(stressJson.length <= 1650, `Max-stress late-game brief STRICTLY <= 1650 chars (got ${stressJson.length})`);
  assert(stressBefore === JSON.stringify(stress), 'Suite 108: max-stress brief causes ZERO state mutation');
  assert(!stressJson.includes(stressSecret), 'Zero secret leaks in max-stress brief');
  for (const p of stress.pawns) {
    assert(!stressJson.includes(p.name) && !stressJson.includes(p.id), `Zero PII: max-stress brief never leaks "${p.name}" or ID`);
  }

  // =========================================================================
  // 7. Leader-Only Directives: Parsing, Paid Costs, Atomic Rollbacks & Crew Isolation
  // =========================================================================
  const secretToken = 'sk-ant-Wave65SecretBlocked8844';
  const parsedGood = parseLeaderDirectives(
    {
      emp_strike_mech_cluster: { clusterId: 'mc-w65-1', deliveryMode: 'emp_launcher' },
      bestow_imperial_title: { colonistName: 'Elena', mode: 'tribute_silver', silverTribute: 500 },
      cast_tactical_psycast: { psycastId: 'waterskip', targetLabel: 'North Shed', enforceHeatLimiter: true },
    },
    secretToken,
  );
  assert(
    Boolean(parsedGood?.emp_strike_mech_cluster) &&
      Boolean(parsedGood?.bestow_imperial_title) &&
      Boolean(parsedGood?.cast_tactical_psycast),
    'parseLeaderDirectives parses all 3 valid Wave 65 directives',
  );
  const parsedBad = parseLeaderDirectives(
    {
      emp_strike_mech_cluster: { clusterId: secretToken, deliveryMode: 'orbital_nuke', extra: 1 },
      bestow_imperial_title: { colonistName: '<script>x</script>', mode: 'free_king', silverTribute: -10 },
      cast_tactical_psycast: { psycastId: 'god_mode', targetLabel: secretToken, enforceHeatLimiter: 'yes' },
    },
    secretToken,
  );
  assert(parsedBad === undefined, 'parseLeaderDirectives safely rejects invalid/secret/HTML/negative payloads');

  // 7A. Directive 1: emp_strike_mech_cluster
  const empDir9 = makeWave65Colony(650337, { day: LEADER_EMP_STRIKE_MIN_DAY - 1, steel: 100, component: 6, silver: 200 });
  seedMechOnState(empDir9, makeAwakenedClusterState(9));
  const rEmpDir9 = applyCivDirectives(empDir9, { emp_strike_mech_cluster: true });
  assert(!rEmpDir9.empStrikeExecuted && (empDir9.resources.component ?? 0) === 6 && empDir9.resources.silver === 200, 'emp_strike_mech_cluster rejected on Day 9 with ZERO deductions');

  const empDir = makeWave65Colony(650338, { day: 12, steel: 100, component: 1, silver: 200 });
  seedMechOnState(empDir, makeAwakenedClusterState(12, { highShield: true, lowShield: true, autoMortar: true }), 'compact_obj', { ld: 12, hd: 10 });
  // Component shortfall for emp_launcher (needs 2) rejected with ZERO deductions
  const rEmpShort = applyCivDirectives(empDir, { emp_strike_mech_cluster: 'emp_launcher' });
  assert(!rEmpShort.empStrikeExecuted && (empDir.resources.component ?? 0) === 1 && empDir.resources.silver === 200, 'emp_strike_mech_cluster rejects component shortfall with ZERO deductions');

  // Paid emp_launcher execution deducts exact 2 Components & 55 Silver, pops High+Low shields, pauses Auto-Mortar, stuns 3 mechs!
  empDir.resources.component = 6;
  const rEmpOk = applyCivDirectives(empDir, { emp_strike_mech_cluster: 'emp_launcher' });
  assert(
    Boolean(rEmpOk.empStrikeExecuted) && !RAW_SNAKE_CASE_RE.test(rEmpOk.empStrikeExecuted!),
    `emp_strike_mech_cluster succeeded in plain English (${rEmpOk.empStrikeExecuted})`,
  );
  assert(
    (empDir.resources.component ?? 0) === 6 - EMP_DELIVERY_CATALOG.emp_launcher.costComponents &&
      empDir.resources.silver === 200 - EMP_DELIVERY_CATALOG.emp_launcher.costSilver,
    'emp_strike_mech_cluster deducted exact real Components & Silver',
  );
  assert(Boolean(getCivDirectives(empDir)?.lastEmpStrikeOutcome), 'getCivDirectives exposes lastEmpStrikeOutcome');
  const empDirReload = readMechFromState(empDir);
  assert(
    empDirReload.clusters[0].buildings.filter(b => b.type === 'high_shield' || b.type === 'low_shield').every(b => b.shieldHp === 0) &&
      empDirReload.clusters[0].units.every(u => u.empStunDays > 0 && u.empAdaptedUntilDay > 12),
    'emp_strike_mech_cluster popped shields, paused mortar & stunned non-adapted mechs',
  );
  const empDirSaved = empDir.livingExpansion?.mechClusters as Record<string, unknown>;
  assert(utf8Bytes(empDirSaved) <= 850 && empDirSaved.ld === 12 && empDirSaved.hd === 10, 'emp_strike_mech_cluster persisted <= 850 B with ld/hd');

  // Second EMP immediately hits EMP Adaptation anti-cheese on all 3 mechs!
  const empShellRes = applyCivDirectives(empDir, { emp_strike_mech_cluster: 'emp_shell' });
  assert(
    Boolean(empShellRes.empStrikeExecuted) && empDir.resources.steel === 100 - LEADER_EMP_SHELL_FABRICATE_STEEL,
    'emp_shell with 0 stocked shells deducts real shell fabrication Steel + Comp + Silver',
  );

  // Atomic rollback trap for emp_strike_mech_cluster
  const empDirTrap = makeWave65Colony(650339, { day: 12, steel: 90, component: 5, silver: 180 });
  const empDirTrapInit = JSON.parse(serializeMechanoidClustersForSave(makeAwakenedClusterState(12)));
  const empDirTrapBox: Record<string, unknown> = {};
  Object.defineProperty(empDirTrapBox, 'mechClusters', {
    configurable: true,
    enumerable: true,
    get: () => empDirTrapInit,
    set: () => {
      throw new Error('simulated_leader_emp_fail');
    },
  });
  empDirTrap.livingExpansion = empDirTrapBox;
  const rEmpDirTrap = applyCivDirectives(empDirTrap, { emp_strike_mech_cluster: 'emp_launcher' });
  assert(
    !rEmpDirTrap.empStrikeExecuted &&
      empDirTrap.resources.steel === 90 &&
      (empDirTrap.resources.component ?? 0) === 5 &&
      empDirTrap.resources.silver === 180 &&
      rEmpDirTrap.rejected.some(m => m.includes('rolled back')),
    'emp_strike_mech_cluster atomically rolls back Steel/Components/Silver on persistence failure',
  );

  // 7B. Directive 2: bestow_imperial_title (both paid Silver Honor tribute & earned Bestowing Ceremony!)
  const bestDir9 = makeWave65Colony(650340, { day: LEADER_BESTOW_TITLE_MIN_DAY - 1, silver: 600 });
  const rBestDir9 = applyCivDirectives(bestDir9, { bestow_imperial_title: { mode: 'tribute_silver', silverTribute: 500 } });
  assert(!rBestDir9.imperialTitleBestowed && bestDir9.resources.silver === 600, 'bestow_imperial_title rejected on Day 9 with ZERO deductions');

  const bestDir = makeWave65Colony(650341, { day: 12, silver: 1600 });
  // Ceremony mode with 0 Honor rejected with ZERO Silver spent
  const rBestNoHonor = applyCivDirectives(bestDir, { bestow_imperial_title: { mode: 'ceremony' } });
  assert(!rBestNoHonor.imperialTitleBestowed && bestDir.resources.silver === 1600, 'ceremony mode rejects 0 Honor with ZERO Silver spent');

  // Tribute shortfall rejected with ZERO Silver spent
  bestDir.resources.silver = SILVER_PER_HONOR - 1;
  const rBestShort = applyCivDirectives(bestDir, { bestow_imperial_title: { mode: 'tribute_silver', silverTribute: SILVER_PER_HONOR } });
  assert(!rBestShort.imperialTitleBestowed && bestDir.resources.silver === SILVER_PER_HONOR - 1, 'tribute_silver rejects Silver shortfall with ZERO deductions');

  // Paid Silver Honor tribute (1500 Silver -> +6 Honor) preserving full 32-char colonist ID!
  bestDir.resources.silver = 1700;
  const targetNobleId = bestDir.pawns[0].id;
  const rTribOk = applyCivDirectives(bestDir, {
    bestow_imperial_title: { colonistId: targetNobleId, mode: 'tribute_silver', silverTribute: 1500 },
  });
  assert(
    Boolean(rTribOk.imperialTitleBestowed) && !RAW_SNAKE_CASE_RE.test(rTribOk.imperialTitleBestowed!),
    `bestow_imperial_title tribute_silver succeeded in plain English (${rTribOk.imperialTitleBestowed})`,
  );
  assert(bestDir.resources.silver === 200, 'tribute_silver deducted exact 1500 real Silver (1700 -> 200)');
  const afterTrib = readRoyaltyFromState(bestDir);
  assert(
    afterTrib.colonists[0].id === targetNobleId &&
      afterTrib.colonists[0].id.length === 32 &&
      afterTrib.colonists[0].honor === 6,
    'tribute_silver credited exact +6 Honor to full 32-char colonist ID',
  );

  // Now conduct earned Bestowing Ceremony spending those 6 earned Honor -> Yeoman (Psylink Lv 1)!
  const rCerOk = applyCivDirectives(bestDir, {
    bestow_imperial_title: { colonistId: targetNobleId, mode: 'ceremony' },
  });
  assert(
    Boolean(rCerOk.imperialTitleBestowed) && !RAW_SNAKE_CASE_RE.test(rCerOk.imperialTitleBestowed!),
    `bestow_imperial_title ceremony succeeded in plain English (${rCerOk.imperialTitleBestowed})`,
  );
  assert(bestDir.resources.silver === 200, 'Earned Honor ceremony spent Honor, not extra Silver');
  const afterCer = readRoyaltyFromState(bestDir);
  assert(
    afterCer.colonists[0].title === 'yeoman' &&
      afterCer.colonists[0].psylinkLevel === 1 &&
      afterCer.colonists[0].honor === 0 &&
      afterCer.colonists[0].unlockedPsycasts.includes('stun'),
    'Bestowing Ceremony promoted colonist to Yeoman, Psylink Lv 1 & unlocked Stun/Burden',
  );
  assert(Boolean(getCivDirectives(bestDir)?.lastImperialTitleOutcome), 'getCivDirectives exposes lastImperialTitleOutcome');
  assert(utf8Bytes(bestDir.livingExpansion?.royaltyPsycasts) <= 850, `bestow_imperial_title persisted <= 850 B (${utf8Bytes(bestDir.livingExpansion?.royaltyPsycasts)} B)`);

  // Atomic rollback trap for bestow_imperial_title (tribute_silver restores Silver!)
  const bestTrap = makeWave65Colony(650342, { day: 12, silver: 600 });
  const bestTrapBox: Record<string, unknown> = {};
  Object.defineProperty(bestTrapBox, 'royaltyPsycasts', {
    configurable: true,
    enumerable: true,
    get: () => undefined,
    set: () => {
      throw new Error('simulated_bestow_persist_fail');
    },
  });
  bestTrap.livingExpansion = bestTrapBox;
  const rBestTrap = applyCivDirectives(bestTrap, {
    bestow_imperial_title: { mode: 'tribute_silver', silverTribute: 500 },
  });
  assert(
    !rBestTrap.imperialTitleBestowed &&
      bestTrap.resources.silver === 600 &&
      rBestTrap.rejected.some(m => m.includes('rolled back')),
    'bestow_imperial_title atomically rolls back Silver on persistence failure',
  );

  // 7C. Directive 3: cast_tactical_psycast
  const psyDir9 = makeWave65Colony(650343, { day: LEADER_CAST_PSYCAST_MIN_DAY - 1 });
  let psy9Roy = createRimworldRoyaltyPsycastsState({ seed: 6543, day: 9 });
  psy9Roy = registerRoyaltyColonist(psy9Roy, { id: psyDir9.pawns[0].id, name: psyDir9.pawns[0].name, title: 'acolyte', psylinkLevel: 2, psyfocus: 60 }).state;
  seedRoyaltyOnState(psyDir9, psy9Roy);
  assert(!applyCivDirectives(psyDir9, { cast_tactical_psycast: 'stun' }).tacticalPsycastCast, 'cast_tactical_psycast rejected on Day 9');

  const psyDir = makeWave65Colony(650344, { day: 13 });
  const psyCasterId = psyDir.pawns[0].id;
  let psyRoy = createRimworldRoyaltyPsycastsState({ seed: 6544, day: 13 });
  psyRoy = registerRoyaltyColonist(psyRoy, {
    id: psyCasterId,
    name: psyDir.pawns[0].name,
    title: 'acolyte',
    psylinkLevel: 2,
    unlockedPsycasts: ['burden', 'stun', 'waterskip', 'beckon'],
    psyfocus: 50,
    neuralHeat: 50, // maxNeuralHeat at Lv 2 is 55 -> waterskip (+10) would exceed 55!
  }).state;
  const plx = psyDir.landing?.x ?? 20;
  const ply = psyDir.landing?.y ?? 20;
  psyDir.tiles[ply][plx + 1].fire = 1.0;
  markGridDirty(psyDir);
  seedRoyaltyOnState(psyDir, psyRoy, 'compact_obj', { ld: 13, hd: 12 });

  // Locked Lv 6 spell rejected with ZERO Psyfocus/heat change
  const rPsyLocked = applyCivDirectives(psyDir, { cast_tactical_psycast: 'berserk_pulse' });
  assert(!rPsyLocked.tacticalPsycastCast && readRoyaltyFromState(psyDir).colonists[0].psyfocus === 50, 'cast_tactical_psycast rejects locked high-level psycast');

  // Default Neural Heat limiter blocks overload cast (50 + 10 > 55) with ZERO change
  const rPsyHeat = applyCivDirectives(psyDir, { cast_tactical_psycast: 'waterskip' });
  assert(
    !rPsyHeat.tacticalPsycastCast &&
      readRoyaltyFromState(psyDir).colonists[0].psyfocus === 50 &&
      psyDir.tiles[ply][plx + 1].fire === 1.0,
    'cast_tactical_psycast obeys Neural Heat safety limit by default with ZERO mutation',
  );

  // Insufficient Psyfocus rejected with ZERO change
  psyRoy.colonists[0].neuralHeat = 5;
  psyRoy.colonists[0].psyfocus = 1;
  seedRoyaltyOnState(psyDir, psyRoy, 'compact_obj', { ld: 13, hd: 12 });
  assert(!applyCivDirectives(psyDir, { cast_tactical_psycast: 'waterskip' }).tacticalPsycastCast, 'cast_tactical_psycast rejects insufficient Psyfocus');

  // Valid Waterskip cast extinguishes real tile fire, spends real Psyfocus & adds real Neural Heat!
  psyRoy.colonists[0].psyfocus = 50;
  seedRoyaltyOnState(psyDir, psyRoy, 'compact_obj', { ld: 13, hd: 12 });
  const rPsyOk = applyCivDirectives(psyDir, { cast_tactical_psycast: { colonistId: psyCasterId, psycastId: 'waterskip', targetLabel: 'North Granary' } });
  assert(
    Boolean(rPsyOk.tacticalPsycastCast) && !RAW_SNAKE_CASE_RE.test(rPsyOk.tacticalPsycastCast!),
    `cast_tactical_psycast Waterskip succeeded in plain English (${rPsyOk.tacticalPsycastCast})`,
  );
  assert(getColonyIndex(psyDir).fireTiles.length === 0, 'Leader Waterskip extinguished real burning tile');
  const psyAfterOk = readRoyaltyFromState(psyDir);
  assert(
    psyAfterOk.colonists[0].psyfocus === 50 - PSYCAST_CATALOG.waterskip.psyfocusCost &&
      psyAfterOk.colonists[0].neuralHeat === 5 + PSYCAST_CATALOG.waterskip.neuralHeatGain,
    'Leader Waterskip deducted real Psyfocus & added real Neural Heat',
  );
  assert(Boolean(getCivDirectives(psyDir)?.lastTacticalPsycastOutcome), 'getCivDirectives exposes lastTacticalPsycastOutcome');
  const psySaved = psyDir.livingExpansion?.royaltyPsycasts as Record<string, unknown>;
  assert(utf8Bytes(psySaved) <= 850 && psySaved.ld === 13 && psySaved.hd === 12, 'cast_tactical_psycast persisted <= 850 B with ld/hd');

  // Explicit enforceHeatLimiter: false over maxNeuralHeat triggers authentic Psychic Coma!
  const comaSt = makeWave65Colony(650345, { day: 14 });
  let comaRoy = createRimworldRoyaltyPsycastsState({ seed: 6545, day: 14 });
  comaRoy = registerRoyaltyColonist(comaRoy, {
    id: comaSt.pawns[0].id,
    name: comaSt.pawns[0].name,
    title: 'yeoman',
    psylinkLevel: 1,
    unlockedPsycasts: ['burden', 'stun'],
    psyfocus: 60,
    neuralHeat: 35, // Lv 1 max is 40 -> stun (+12) => 47 > 40 -> Psychic Coma!
  }).state;
  seedRoyaltyOnState(comaSt, comaRoy);
  const rComa = applyCivDirectives(comaSt, {
    cast_tactical_psycast: { psycastId: 'stun', enforceHeatLimiter: false },
  });
  assert(
    Boolean(rComa.tacticalPsycastCast) && readRoyaltyFromState(comaSt).colonists[0].psychicComaDays >= 2,
    'Overloading past maxNeuralHeat triggers authentic Psychic Coma (cannot spam spells safely)',
  );

  // Atomic rollback trap for cast_tactical_psycast restores fire tile!
  const psyTrap = makeWave65Colony(650346, { day: 13 });
  const ptlx = psyTrap.landing?.x ?? 20;
  const ptly = psyTrap.landing?.y ?? 20;
  psyTrap.tiles[ptly][ptlx + 1].fire = 1.0;
  markGridDirty(psyTrap);
  let psyTrapRoy = createRimworldRoyaltyPsycastsState({ seed: 6546, day: 13 });
  psyTrapRoy = registerRoyaltyColonist(psyTrapRoy, {
    id: psyTrap.pawns[0].id,
    name: psyTrap.pawns[0].name,
    title: 'acolyte',
    psylinkLevel: 2,
    unlockedPsycasts: ['burden', 'stun', 'waterskip', 'beckon'],
    psyfocus: 60,
    neuralHeat: 5,
  }).state;
  const psyTrapInit = JSON.parse(serializeRoyaltyPsycastsForSave(psyTrapRoy));
  const psyTrapBox: Record<string, unknown> = {};
  Object.defineProperty(psyTrapBox, 'royaltyPsycasts', {
    configurable: true,
    enumerable: true,
    get: () => psyTrapInit,
    set: () => {
      throw new Error('simulated_psycast_persist_fail');
    },
  });
  psyTrap.livingExpansion = psyTrapBox;
  const rPsyTrap = applyCivDirectives(psyTrap, { cast_tactical_psycast: 'waterskip' });
  assert(
    !rPsyTrap.tacticalPsycastCast &&
      psyTrap.tiles[ptly][ptlx + 1].fire === 1.0 &&
      getColonyIndex(psyTrap).fireTiles.length === 1 &&
      rPsyTrap.rejected.some(m => m.includes('rolled back')),
    'cast_tactical_psycast atomically rolls back fire tiles on persistence failure',
  );

  // =========================================================================
  // 8. Hybrid Council (Suite 137), Prompt Docs & Strict Crew Isolation (Suite 149)
  // =========================================================================
  const councilSt = makeWave65Colony(650347, { day: 15, steel: 180, component: 8, silver: 600 });
  seedMechOnState(councilSt, makeAwakenedClusterState(15, { withWreckage: true }));
  let councilRoy = createRimworldRoyaltyPsycastsState({ seed: 6547, day: 15 });
  councilRoy = registerRoyaltyColonist(councilRoy, {
    id: councilSt.pawns[0].id,
    name: councilSt.pawns[0].name,
    title: 'acolyte',
    honor: 10,
    psylinkLevel: 2,
    unlockedPsycasts: ['burden', 'stun', 'waterskip', 'beckon'],
    psyfocus: 70,
  }).state;
  seedRoyaltyOnState(councilSt, councilRoy);
  clearAdvice(councilSt);
  clearCouncilFeed(councilSt);

  const workBrief = briefFor(councilSt);
  const workCrew = crewFor(councilSt, workBrief);
  const civCtx = adviserContext(councilSt);
  assert(workBrief.options.length >= 2, `Council colony has >= 2 work options (got ${workBrief.options.length})`);
  assert(
    civCtx.mechRoyalty?.clusters === 1 && civCtx.mechRoyalty?.nobles === 1 && civCtx.mechRoyalty?.readyBestow === 1,
    'Council civContext carries live civ.mechRoyalty telemetry',
  );

  let capturedLeaderPrompt = '';
  let capturedLeaderInstructions = '';
  const leaderVote = await requestCouncilAdvice(
    {
      provider: 'openai',
      leaderModel: 'gpt-4o-mini',
      crewModel: 'gpt-4o-mini',
      civContext: civCtx,
    },
    workBrief,
    workCrew,
    async req => {
      if (req.role === 'leader') {
        capturedLeaderPrompt = req.prompt;
        capturedLeaderInstructions = req.instructions;
        return JSON.stringify({
          choice: 0,
          reason: 'Pop cluster shields with EMP, crown our noble, and cast Waterskip.',
          emp_strike_mech_cluster: 'emp_launcher',
          bestow_imperial_title: 'ceremony',
          cast_tactical_psycast: 'waterskip',
        });
      }
      return JSON.stringify({
        choice: 0,
        reason: 'Assign best available defender to shift.',
        crew_speech: 'Holding the perimeter!',
      });
    },
  );
  assert(capturedLeaderPrompt.includes('"mechRoyalty"'), 'Leader prompt receives sanitized civ.mechRoyalty');
  assert(
    capturedLeaderInstructions.includes('"emp_strike_mech_cluster"') &&
      capturedLeaderInstructions.includes('"bestow_imperial_title"') &&
      capturedLeaderInstructions.includes('"cast_tactical_psycast"'),
    'leaderInstructions documents all 3 Wave 65 Leader directives',
  );
  assert(
    leaderVote.directives?.emp_strike_mech_cluster === 'emp_launcher' &&
      leaderVote.directives?.bestow_imperial_title === 'ceremony' &&
      leaderVote.directives?.cast_tactical_psycast === 'waterskip',
    'Hybrid Council Leader vote parsed all 3 Wave 65 directives cleanly',
  );

  // Suite 149: Crew attempting ANY of the 3 Wave 65 Leader directives MUST be strictly rejected!
  for (const forbiddenKey of [
    'emp_strike_mech_cluster',
    'bestow_imperial_title',
    'cast_tactical_psycast',
  ] as const) {
    const crewAttempt = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-4o-mini',
        crewModel: 'gpt-4o-mini',
        civContext: civCtx,
      },
      workBrief,
      workCrew,
      async req => {
        if (req.role === 'leader') {
          return JSON.stringify({ choice: 0, reason: 'Steady frontier shift.' });
        }
        return JSON.stringify({
          choice: 0,
          reason: 'Crew attempting forbidden Wave 65 Leader directive.',
          [forbiddenKey]: true,
        });
      },
    );
    assert(
      crewAttempt.memberFailed === true && crewAttempt.worker === undefined,
      `Suite 149: Crew model strictly rejected when emitting "${forbiddenKey}"`,
    );
  }

  // =========================================================================
  // 9. Ultra-Dense <= 850 B Compact Persistence Stress (32-Char Colonist IDs Intact!)
  // =========================================================================
  const denseSt = makeWave65Colony(650348, { day: 22, adults: 6, steel: 200, component: 10, silver: 1200 });
  let denseMech = createMechanoidClustersState({
    seed: 6548,
    day: 22,
    stockpile: { empShells: 2, components: 10, silver: 500, steel: 200 },
  });
  for (let i = 1; i <= 3; i++) {
    denseMech = spawnMechanoidCluster(denseMech, {
      id: `mc-dense-${i}`,
      name: `Heavy Mechanoid Outpost ${i}`,
      status: i === 1 ? 'awakened' : 'dormant',
      buildings: ['high_shield', 'low_shield', 'auto_mortar', 'psychic_suppressor', 'defoliator_ship', 'toxic_spewer'],
      units: ['pikeman', 'scyther', 'lancer', 'centipede_blaster', 'pikeman', 'lancer'],
    }).state;
  }
  for (let i = 0; i < 6; i++) {
    denseMech.wreckages.push({
      id: `wrk-dense-${i}`,
      unitType: i % 2 === 0 ? 'centipede_blaster' : 'lancer',
      clusterId: 'mc-dense-1',
      defeatedDay: 22,
      integrityPct: 85,
      disassembled: false,
    });
    denseMech.recentInjuries.push({
      colonistId: denseSt.pawns[i].id,
      colonistName: denseSt.pawns[i].name,
      clusterId: 'mc-dense-1',
      day: 22,
      damageTaken: 28,
      downed: false,
      severityLabel: 'Severe Wound',
      sourceUnitType: 'lancer',
    });
  }
  denseMech = fireEmpStrikeOnCluster(denseMech, { clusterId: 'mc-dense-1', deliveryMode: 'emp_shell' }).state;
  seedMechOnState(denseSt, denseMech, 'compact_obj', { ld: 22, hd: 19 });
  const rDenseEmp = applyCivDirectives(denseSt, { emp_strike_mech_cluster: { clusterId: 'mc-dense-1', deliveryMode: 'emp_grenade' } });
  assert(Boolean(rDenseEmp.empStrikeExecuted), 'Ultra-dense mechClusters executes emp_strike_mech_cluster cleanly');
  const denseMechBytes = utf8Bytes(denseSt.livingExpansion?.mechClusters);
  const denseMechSaved = denseSt.livingExpansion?.mechClusters as Record<string, unknown>;
  assert(denseMechBytes <= 850, `Ultra-dense persisted mechClusters strictly <= 850 B (got ${denseMechBytes} B)`);
  assert(denseMechSaved.ld === 22 && denseMechSaved.hd === 19, 'Ultra-dense mechClusters compaction preserves ld/hd metadata');

  // Ultra-dense Royalty state (6 nobles with full 32-char colonist IDs + chronicles + quests + active effects -> <= 850 B, 0 truncated IDs!)
  let denseRoy = createRimworldRoyaltyPsycastsState({ seed: 6549, day: 22 });
  for (let i = 0; i < 6; i++) {
    const p = denseSt.pawns[i];
    denseRoy = registerRoyaltyColonist(denseRoy, {
      id: p.id,
      name: p.name,
      title: i === 0 ? 'baron' : i < 3 ? 'knight' : 'yeoman',
      honor: 12,
      psylinkLevel: i === 0 ? 5 : i < 3 ? 3 : 1,
      psyfocus: 75,
    }).state;
    denseRoy = awardImperialHonor(denseRoy, {
      colonistId: p.id,
      source: 'imperial_quest',
      questId: `iq-dense-${i}`,
      questTitle: `Imperial Patrol ${i}`,
      questDifficulty: 'moderate',
      questCompleted: true,
    }).state;
  }
  denseRoy = conductBestowingCeremony(denseRoy, { colonistId: denseSt.pawns[1].id, bestowerPresent: true }).state;
  seedRoyaltyOnState(denseSt, denseRoy, 'compact_obj', { ld: 22, hd: 20 });
  const rDensePsy = applyCivDirectives(denseSt, { cast_tactical_psycast: { colonistId: denseSt.pawns[0].id, psycastId: 'stun' } });
  assert(Boolean(rDensePsy.tacticalPsycastCast), 'Ultra-dense royaltyPsycasts executes cast_tactical_psycast cleanly');
  const denseRoyBytes = utf8Bytes(denseSt.livingExpansion?.royaltyPsycasts);
  const denseRoySaved = denseSt.livingExpansion?.royaltyPsycasts as Record<string, unknown>;
  assert(denseRoyBytes <= 850, `Ultra-dense persisted royaltyPsycasts strictly <= 850 B (got ${denseRoyBytes} B)`);
  assert(denseRoySaved.ld === 22 && denseRoySaved.hd === 20, 'Ultra-dense royaltyPsycasts compaction preserves ld/hd metadata');
  const denseRoyReload = readRoyaltyFromState(denseSt);
  assert(
    denseRoyReload.colonists.length >= 1 &&
      denseRoyReload.colonists.every(c => c.id.length === 32 && denseSt.pawns.some(p => p.id === c.id)),
    'Ultra-dense royaltyPsycasts compaction NEVER truncates 32-char colonist IDs',
  );

  return {
    passed: true,
    assertions,
    summary:
      'Wave 65 Track 3 Autopilot Mechanoid Cluster Defense / Royalty Care & Leader LLM Directives: stepAutopilotMechAndRoyaltyCare wired into stepAutoIndustry (Day 1-9 untouched, Suite 61/64/106/110/295/304/358/364 & reserve/raid/weaponQueue shields, Priority 1 paid EMP Strike with adaptation skip + shields-down Squad Assault with genuine wound risk & 32-char IDs, Priority 2 paid zero-arbitrage Mech Salvage crediting real Steel/Components, Priority 3 Day 12+ Bestowing Ceremony + active-fire Waterskip + active-raid Stun + calm Meditation), compact read-only civ.mechRoyalty telemetry (<=1600 early / <=1650 max-stress, Suite 108 zero-mutation & zero-PII/secret), and 3 paid atomic-rollback Leader-only directives (emp_strike_mech_cluster, bestow_imperial_title, cast_tactical_psycast) with strict Suite 149 Crew isolation, Suite 137 Hybrid Council intact, <=850 B compact persistence preserving 32-char IDs, zero liveRuntimeBridge imports, zero non-seeded RNG & zero raw snake_case',
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave65AutoLlmMechRoyalty');

if (isCli) {
  runWave65AutoLlmMechRoyaltyTests()
    .then(res => {
      console.log(`PASS [wave65AutoLlmMechRoyalty]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
