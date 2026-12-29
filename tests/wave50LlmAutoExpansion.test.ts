import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_FOUND_DAUGHTER_MAX_ACTIVE,
  LEADER_FOUND_DAUGHTER_MIN_ADULTS,
  LEADER_FOUND_DAUGHTER_MIN_DAY,
  LEADER_FOUND_DAUGHTER_MIN_MEAL,
  LEADER_FOUND_DAUGHTER_MIN_SILVER,
  LEADER_FOUND_DAUGHTER_MIN_STEEL,
  LEADER_FOUND_DAUGHTER_MIN_WOOD,
  LEADER_REINFORCE_DAUGHTER_MIN_MEAL,
  LEADER_REINFORCE_DAUGHTER_MIN_SILVER,
  LEADER_REINFORCE_DAUGHTER_MIN_STEEL,
  acceptLiveAdviceResult,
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
  getCouncilFeed,
  parseLeaderDirectives,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_DAUGHTER_AUTOPILOT_MAX_COLONIES,
  AUTO_DAUGHTER_CARE_MIN_DAY,
  AUTO_DAUGHTER_FOUND_COOLDOWN_SEC,
  AUTO_DAUGHTER_FOUND_MIN_ADULTS,
  AUTO_DAUGHTER_FOUND_MIN_DAY,
  AUTO_DAUGHTER_FOUND_MIN_MEAL,
  AUTO_DAUGHTER_FOUND_MIN_SILVER,
  AUTO_DAUGHTER_FOUND_MIN_STEEL,
  AUTO_DAUGHTER_FOUND_MIN_WOOD,
  AUTO_DAUGHTER_REINFORCE_COOLDOWN_SEC,
  AUTO_DAUGHTER_REINFORCE_MIN_MEAL,
  AUTO_DAUGHTER_REINFORCE_MIN_SILVER,
  AUTO_DAUGHTER_REINFORCE_MIN_STEEL,
  releaseIndustry,
  stepAutoIndustry,
  stepAutopilotDaughterColonyCare,
} from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  createAlienTechAscensionState,
  serializeAlienTechAscension,
  type AlienTechAscensionState,
} from '../src/game/systems/alienTechAscension';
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
import { adoptCompanionPet, createMayorPetsCivState } from '../src/game/systems/mayorPetsAndCivDrive';
import { addFederationMember, createInitialFederationState } from '../src/game/systems/multiColonyFederation';
import {
  createInitialNorlandCourtCombatState,
  issueStewardMandate,
} from '../src/game/systems/norlandCourtCombat';
import {
  DAUGHTER_COLONY_CATALOG,
  OFFWORLD_MIGRATION_SAVE_VERSION,
  createColonySupplyPool,
  createOffworldMigrationState,
  deserializeOffworldMigration,
  foundDaughterColony,
  serializeOffworldMigration,
  stepOffworldMigrationDaily,
  type OffworldMigrationState,
} from '../src/game/systems/offworldMigration';
import {
  createInitialStrategicSiegeState,
  launchStrategicRaid,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

type OffworldExpandedState = GameState & {
  livingExpansion?: Record<string, unknown>;
  wave50Offworld?: unknown;
  wave46AlienAscension?: unknown;
};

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

function seedOffworldOnState(
  s: OffworldExpandedState,
  offworld: OffworldMigrationState,
  format: 'wrapped_obj' | 'string' | 'compact_obj' | 'full_obj' = 'wrapped_obj',
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeOffworldMigration(offworld);
  if (format === 'string') {
    s.livingExpansion.offworld = serialized;
  } else if (format === 'compact_obj') {
    s.livingExpansion.offworld = JSON.parse(serialized);
  } else if (format === 'full_obj') {
    s.livingExpansion.offworld = offworld;
  } else {
    s.livingExpansion.offworld = {
      v: OFFWORLD_MIGRATION_SAVE_VERSION,
      d: Math.max(1, Math.floor(offworld.day)),
      p: JSON.parse(serialized),
    };
  }
}

function readOffworldFromState(s: OffworldExpandedState): OffworldMigrationState {
  const raw = s.livingExpansion?.offworld ?? s.wave50Offworld;
  if (!raw) return createOffworldMigrationState(5004, s.day);
  if (typeof raw === 'string') return deserializeOffworldMigration(raw);
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      return deserializeOffworldMigration(typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p));
    }
    if (Array.isArray(obj.dc)) {
      return deserializeOffworldMigration(JSON.stringify(obj));
    }
    if (Array.isArray(obj.daughterColonies)) {
      return obj as unknown as OffworldMigrationState;
    }
  }
  return createOffworldMigrationState(5004, s.day);
}

function seedAlienOnState(s: OffworldExpandedState, alien: AlienTechAscensionState): void {
  const payload = JSON.parse(serializeAlienTechAscension(alien)) as Record<string, unknown>;
  const wrapped = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: Math.max(1, Math.floor(alien.day)),
    p: payload,
  };
  if (!s.livingExpansion) s.livingExpansion = {};
  s.livingExpansion.alienAscension = wrapped;
  s.wave46AlienAscension = wrapped;
}

function buildCompleteModularStarship(s: GameState): void {
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  // Connected cross of ship modules around (lx + 4, ly - 4)
  placeStructure(s, lx + 4, ly - 4, 'ship_reactor');
  placeStructure(s, lx + 5, ly - 4, 'ship_beam');
  placeStructure(s, lx + 3, ly - 4, 'ship_beam');
  placeStructure(s, lx + 5, ly - 5, 'ship_engine');
  placeStructure(s, lx + 3, ly - 5, 'ship_engine');
  placeStructure(s, lx + 4, ly - 5, 'ship_ai_core');
  placeStructure(s, lx + 4, ly - 3, 'ship_casket');
  placeStructure(s, lx + 5, ly - 3, 'ship_casket');
  placeStructure(s, lx + 3, ly - 3, 'ship_casket');
  placeStructure(s, lx + 6, ly - 4, 'ship_casket');
  placeStructure(s, lx + 2, ly - 4, 'ship_casket');
  placeStructure(s, lx + 6, ly - 3, 'ship_casket');
  markGridDirty(s);
}

function makeWave50Colony(
  seed = 500401,
  opts: {
    day?: number;
    adults?: number;
    wood?: number;
    steel?: number;
    meal?: number;
    silver?: number;
    raw_food?: number;
    chemfuel?: number;
    component?: number;
    stone?: number;
    enableAutopilot?: boolean;
    bareEarly?: boolean;
  } = {},
): OffworldExpandedState {
  const s = runWithClock({ rng: seed, sequence: 150000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 50 Expansion ${seed}`,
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
  ) as OffworldExpandedState;

  const targetAdults = opts.adults ?? 5;
  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, targetAdults);
  while (crew.length < targetAdults) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(28 + crew.length, 21, crew.length, 'rifle', used));
  }
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 14);

  for (let i = 0; i < crew.length; i++) {
    crew[i].x = lx - 3 + (i % 5);
    crew[i].y = ly + 3 + Math.floor(i / 5);
    crew[i].weapon = 'rifle';
    crew[i].age = 26 + i;
    crew[i].isYouth = false;
    crew[i].hp = crew[i].maxHp;
    crew[i].food = 90;
    crew[i].rest = 90;
    crew[i].joy = 82;
    crew[i].mood = 76;
    crew[i].thoughts = [];
    crew[i].downed = false;
    crew[i].drafted = false;
    crew[i].bleeding = 0;
    crew[i].mentalBreakUntil = 0;
    crew[i].gearLocked = false;
    crew[i].job = { type: 'idle', label: 'Idle' };
    crew[i].skills.shooting = 8;
    crew[i].skills.melee = 7;
    crew[i].skills.construction = 10;
    crew[i].skills.growing = 9;
    crew[i].skills.mining = 9;
    crew[i].skills.intellectual = 10;
    crew[i].roles = {
      builder: true,
      cook: true,
      grower: true,
      hauler: true,
      miner: true,
      doctor: true,
      researcher: true,
      warden: true,
    };
    crew[i].priorities = {
      builder: 1,
      cook: 2,
      grower: 1,
      miner: 1,
      researcher: 2,
      doctor: 2,
      hauler: 2,
      hunter: 3,
    };
  }
  s.pawns = crew;

  s.day = opts.day ?? 16;
  s.hour = 12;
  s.gameTime = s.day * 600;
  s.weather = { type: 'clear', endsAt: s.gameTime + 10000 };
  s.season = 'summer';
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = undefined;
  s.shipLaunch = { ...s.shipLaunch, active: false };
  s.resources.wood = opts.wood ?? 280;
  s.resources.steel = opts.steel ?? 200;
  s.resources.stone = opts.stone ?? 90;
  s.resources.raw_food = opts.raw_food ?? 60;
  s.resources.meal = opts.meal ?? 70;
  s.resources.silver = opts.silver ?? 300;
  s.resources.medicine = 10;
  s.resources.component = opts.component ?? 12;
  s.resources.chemfuel = opts.chemfuel ?? 20;

  if (!opts.bareEarly) {
    // Provide basic work options (2+ sites each) so briefFor + crewFor expose >= 2 safe options & >= 2 crew candidates
    placeStructure(s, lx - 2, ly - 1, 'stove');
    placeStructure(s, lx + 2, ly - 1, 'research_bench');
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
  }

  // Ensure zero blueprints & zero fires on start
  for (let y = 0; y < s.tiles.length; y++) {
    for (let x = 0; x < s.tiles[y].length; x++) {
      s.tiles[y][x].blueprint = null;
      s.tiles[y][x].fire = 0;
    }
  }

  markGridDirty(s);
  if (opts.enableAutopilot !== false) {
    activateAutopilot(s, 'balanced');
    startHandsFree(s);
  }
  return s;
}

function makeSeededRaidedOffworld(day = 16, seed = 5004): OffworldMigrationState {
  const offworld = createOffworldMigrationState(seed, 12);
  const pool = createColonySupplyPool({
    wood: 600,
    steel: 400,
    meal: 120,
    silver: 600,
  });
  const founded = foundDaughterColony(offworld, {
    day: 12,
    specialization: 'mining_outpost',
    founders: [{ id: 'p_founder_1', name: 'Rowan Vance', isAdult: true }],
    supplies: pool,
  });
  if (!founded.ok || !founded.colony) {
    throw new Error(`Failed to seed Daughter Colony: ${founded.reason}`);
  }
  stepOffworldMigrationDaily(offworld, {
    day,
    forceRaidColonyId: founded.colony.id,
  });
  if (!founded.colony.activeRaid) {
    throw new Error('Expected forced activeRaid on seeded Daughter Colony');
  }
  return offworld;
}

export async function runWave50LlmAutoExpansionTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave50LlmAutoExpansion]: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Static Architecture & Guardrail Audit
  // =========================================================================
  const adviserSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/game/ai/adviser.ts'),
    'utf8',
  );
  const autoIndustrySrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
    'utf8',
  );
  const testSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'tests/wave50LlmAutoExpansion.test.ts'),
    'utf8',
  );

  assert(
    adviserSrc.includes("from '../systems/offworldMigration'"),
    'adviser.ts imports directly from ../systems/offworldMigration',
  );
  assert(
    autoIndustrySrc.includes("from './systems/offworldMigration'"),
    'autoIndustry.ts imports directly from ./systems/offworldMigration',
  );
  assert(
    !/import[^;]*liveRuntimeBridge/.test(adviserSrc),
    'adviser.ts has ZERO liveRuntimeBridge imports',
  );
  assert(
    !/import[^;]*liveRuntimeBridge/.test(autoIndustrySrc),
    'autoIndustry.ts has ZERO liveRuntimeBridge imports',
  );
  assert(
    !/Math\.random\s*\(/.test(adviserSrc),
    'adviser.ts has ZERO Math.random() calls',
  );
  assert(
    !/Math\.random\s*\(/.test(autoIndustrySrc),
    'autoIndustry.ts has ZERO Math.random() calls',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('found_daughter_colony'),
    'ALLOWED_LEADER_VOTE_KEYS includes found_daughter_colony',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('reinforce_daughter_colony'),
    'ALLOWED_LEADER_VOTE_KEYS includes reinforce_daughter_colony',
  );
  assert(
    adviserSrc.includes(
      'Crew model may only return tactical choice, reason, and optional crew_speech. Local AI continues.',
    ),
    'Suite 149 exact Crew isolation error substring preserved',
  );
  assert(
    adviserSrc.includes('never emit colony-wide district or quota directives'),
    'Suite 149 exact Crew instruction substring preserved',
  );
  assert(
    !testSrc.includes('fileURLTo' + 'Path('),
    'wave50LlmAutoExpansion.test.ts avoids fileURLToPath',
  );

  // =========================================================================
  // 2. Read-Only Leader Telemetry (expansion) & <=1600 / <=1650 Brief Budget
  // =========================================================================
  // 2A. Day 1-11 strictly omits expansion even if offworld data exists
  const day11 = makeWave50Colony(500410, { day: 11, bareEarly: true });
  seedOffworldOnState(day11, makeSeededRaidedOffworld(12, 5004), 'wrapped_obj');
  const day11Before = JSON.stringify(day11);
  const day11Brief = buildColonyBrief(day11);
  const day11After = JSON.stringify(day11);
  const day11Json = JSON.stringify(day11Brief);
  assert(day11Brief.civ.expansion === undefined, 'Day 1-11 omits civ.expansion completely');
  assert(day11Json.length <= 1600, `Day 11 brief stays <= 1600 chars (got ${day11Json.length})`);
  assert(day11Before === day11After, 'Suite 108: buildColonyBrief on Day 11 causes ZERO mutation');
  for (const p of day11.pawns) {
    assert(!day11Json.includes(p.name), `Zero PII: Day 11 brief never leaks colonist name "${p.name}"`);
  }

  // 2B. Day 12+ bare colony (0 daughters, 0 raided, 0 worlds, not offworldReady) omits expansion
  const day14Bare = makeWave50Colony(500411, { day: 14, bareEarly: true });
  const day14Before = JSON.stringify(day14Bare);
  const day14Brief = buildColonyBrief(day14Bare);
  const day14Json = JSON.stringify(day14Brief);
  assert(day14Brief.civ.expansion === undefined, 'Day 14 bare colony omits all-zero civ.expansion');
  assert(day14Json.length <= 1600, `Day 14 bare brief stays <= 1600 chars (got ${day14Json.length})`);
  assert(day14Before === JSON.stringify(day14Bare), 'Suite 108: Day 14 bare brief performs ZERO mutation');

  // 2C. Day 16+ rich offworld telemetry across all 4 wire formats + Modular Starship vs Xeno-Drive Gravship
  const richOffworld = makeSeededRaidedOffworld(16, 5004);
  const secondPool = createColonySupplyPool({ wood: 400, steel: 200, meal: 80, silver: 400 });
  foundDaughterColony(richOffworld, {
    day: 14,
    specialization: 'agrarian_breadbasket',
    founders: [{ id: 'p_founder_2', name: 'Maren Solis', isAdult: true }],
    supplies: secondPool,
  });
  richOffworld.totalMigrationsCompleted = 1;
  richOffworld.worldNumber = 2;

  for (const fmt of ['wrapped_obj', 'string', 'compact_obj', 'full_obj'] as const) {
    const st = makeWave50Colony(500412, { day: 16, chemfuel: 180, meal: 60 });
    seedOffworldOnState(st, richOffworld, fmt);
    const alien = createAlienTechAscensionState(5004, 16);
    alien.builtTransports.xeno_drive_gravship = 1;
    seedAlienOnState(st, alien);

    const before = JSON.stringify(st);
    const ctx = adviserContext(st);
    assert(before === JSON.stringify(st), `Suite 108: read-only expansion decode (${fmt}) performs ZERO mutation`);
    assert(
      ctx.expansion?.daughters === 2 &&
        ctx.expansion?.raided === 1 &&
        ctx.expansion?.worlds === 1 &&
        ctx.expansion?.offworldReady === true,
      `Wire format "${fmt}" decodes exact expansion telemetry (${JSON.stringify(ctx.expansion)})`,
    );
  }

  // 2D. Modular Starship readiness vs insufficient launch Chemfuel
  const shipState = makeWave50Colony(500413, { day: 16, chemfuel: 180, meal: 55 });
  buildCompleteModularStarship(shipState);
  const shipCtxReady = adviserContext(shipState);
  assert(
    shipCtxReady.expansion?.offworldReady === true && shipCtxReady.expansion?.daughters === 0,
    'Complete Modular Starship + fuel triggers civ.expansion.offworldReady = true',
  );
  shipState.resources.chemfuel = 40; // below 160 Chemfuel required for Verdant Gaia-IV
  const shipCtxLowFuel = adviserContext(shipState);
  assert(
    shipCtxLowFuel.expansion === undefined,
    'Insufficient launch Chemfuel sets offworldReady=false and omits all-zero expansion',
  );

  // 2E. Max-Stress Colony Brief <= 1650 chars, zero mutation, zero secret leak
  const stressSecret = 'sk-proj-Wave50SecretExpansionToken9912345';
  const stress = makeWave50Colony(500414, { day: 24, wood: 400, steel: 360, meal: 90, silver: 500, chemfuel: 220 });
  stress.colonyName = `Bastion ${stressSecret}`;
  seedOffworldOnState(stress, richOffworld, 'wrapped_obj');
  buildCompleteModularStarship(stress);
  const stressAlien = createAlienTechAscensionState(5004, 24);
  stressAlien.builtTransports.xeno_drive_gravship = 1;
  stressAlien.unlockedTechs.push('phase_lance_rifle', 'xeno_drive_gravship');
  seedAlienOnState(stress, stressAlien);
  const lx = stress.landing?.x ?? 24;
  const ly = stress.landing?.y ?? 24;
  placeStructure(stress, lx + 1, ly + 1, 'xeno_forge');
  placeStructure(stress, lx + 2, ly + 1, 'zero_point_gen');
  placeStructure(stress, lx + 3, ly + 1, 'school_desk');
  markGridDirty(stress);

  registerAutonomousCity(stress, {
    cityId: 'echo_w50_city_1',
    cityName: 'Starwatch',
    factionId: 'traders',
    leader: {
      id: 'off_w50_1',
      name: 'Mayor Rhea',
      title: 'mayor',
      trait: 'mercantile',
      approval: 84,
      tenureDays: 12,
    },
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
  const w31Horses = spawnWildHorses([], 24, 5004, 2);
  const w31Gov = { ...createInitialGovernmentState({ lastStepDay: 24 }), dictatorshipDrift: 38 };
  const w31Pets = createMayorPetsCivState();
  const petRes = adoptCompanionPet(w31Pets.pets, {
    species: 'tracker_dog',
    name: 'Fang',
    bondedMasterId: stress.pawns[0].id,
    bondedMasterName: stress.pawns[0].name,
    day: 24,
    seed: 5004,
  });
  w31Pets.pets = petRes.pets;
  attachWave31AdviserState(stress, {
    horses: w31Horses,
    norland: w31Court,
    government: w31Gov,
    mayorPets: w31Pets,
  });

  const w33 = createInitialEmergentSandboxState(5004);
  w33.aiSchism.stage = 'civic_proposal';
  w33.blackMarket.smugglingHeat = 24;
  buildForbiddenInvention(w33, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(w33, {
    id: 'nem-w50',
    name: 'Exile Drax',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(w33, nem.returnDay);
  attachWave33EmergentState(stress, w33);

  let w35 = createInitialFederationState({
    seed: 5004,
    day: 24,
    charterName: 'Frontier Pact',
    homeName: 'Home',
    homePopulation: 6,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  w35 = addFederationMember(w35, {
    id: 'outpost_gamma',
    name: 'Outpost Gamma',
    population: 5,
    garrisonPower: 50,
    loyalty: 40,
  }).state;
  attachWave35FederationState(stress, w35);

  let w38Orb = createInitialCommsOrbitalPodsState({ seed: 5004, day: 24 });
  const orbPool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  w38Orb = buildCommsStructure(w38Orb, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: orbPool,
    unlockedTechs: ['electricity', 'transport_pods'],
  }).state;
  w38Orb = generateOrbitalTradeShip(w38Orb, 24).state;
  attachWave38OrbitalState(stress, w38Orb);

  let w38Anom = createInitialAnomalyOdysseyState({ seed: 5004, day: 24 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500 };
  w38Anom = awakenVoidMonolith(w38Anom, { day: 24, resources: anomPool }).state;
  w38Anom = buildContainmentCell(w38Anom, { x: 12, y: 12, resources: anomPool }).state;
  w38Anom = captureAnomalyEntity(w38Anom, { entityId: 'sightstealer', cellId: w38Anom.cells[0].id, day: 24, resources: anomPool }).state;
  w38Anom = installOrUpgradeGravshipModule(w38Anom, { moduleId: 'gravcore', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  w38Anom = installOrUpgradeGravshipModule(w38Anom, { moduleId: 'thrusters', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  w38Anom = refuelGravship(w38Anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stress, w38Anom);
  attachWave40HelperMechs(stress, [{ id: 'mech_1', kind: 'agrihand', active: true, builtDay: 18 }]);

  const w41 = createInitialStrategicSiegeState(5004, 24);
  launchStrategicRaid(w41, {
    colonyDay: 24,
    colonyWealth: 20000,
    factionName: 'Iron Reavers',
    forceArchetype: 'mortar_siege',
    snapshot: {
      width: stress.width,
      height: stress.height,
      colonyCenter: { x: Math.floor(stress.width / 2), y: Math.floor(stress.height / 2) },
      walls: [],
      turrets: [],
      interiorTargets: [],
    },
  });
  attachWave41StrategicSiegeState(stress, w41);

  const stressBefore = JSON.stringify(stress);
  const stressBrief = buildColonyBrief(stress);
  const stressBriefJson = JSON.stringify(stressBrief);
  assert(
    stressBriefJson.length <= 1650,
    `Max-stress brief strictly <= 1650 chars (got ${stressBriefJson.length})`,
  );
  assert(stressBefore === JSON.stringify(stress), 'Suite 108: max-stress brief performs ZERO mutation');
  assert(!stressBriefJson.includes(stressSecret), 'Zero secret leak in max-stress brief');
  for (const p of stress.pawns) {
    assert(!stressBriefJson.includes(p.name), `Zero PII: max-stress brief omits "${p.name}"`);
  }

  // 2F. Prompt sanitization clamps poisoned civ.expansion & leaderInstructions documents both Wave 50 directives
  const poisonedBrief = briefFor(stress);
  const poisonedCiv = {
    ...adviserContext(stress),
    expansion: { daughters: 99, raided: 42, worlds: 999, offworldReady: true },
  };
  let capturedPrompt = '';
  let capturedInstructions = '';
  await requestCouncilAdvice(
    {
      provider: 'openai',
      leaderModel: 'gpt-4o-mini',
      civContext: poisonedCiv,
      secretToBlock: stressSecret,
    },
    poisonedBrief,
    undefined,
    async req => {
      capturedPrompt = req.prompt;
      capturedInstructions = req.instructions;
      return JSON.stringify({ choice: 0, reason: 'Steady frontier council review.' });
    },
  );
  const parsedPrompt = JSON.parse(capturedPrompt);
  assert(
    parsedPrompt.civ.expansion?.daughters === 3 &&
      parsedPrompt.civ.expansion?.raided === 3 &&
      parsedPrompt.civ.expansion?.worlds === 99 &&
      parsedPrompt.civ.expansion?.offworldReady === true,
    `sanitizeCivContextForPrompt clamps civ.expansion cleanly (${JSON.stringify(parsedPrompt.civ.expansion)})`,
  );
  assert(
    capturedInstructions.includes('"found_daughter_colony"') &&
      capturedInstructions.includes('"reinforce_daughter_colony"'),
    'leaderInstructions documents both Wave 50 directives',
  );

  // =========================================================================
  // 3. Strict parseLeaderDirectives Validation (Wave 50 Directives)
  // =========================================================================
  const parsedFoundBool = parseLeaderDirectives({ found_daughter_colony: true });
  assert(parsedFoundBool?.found_daughter_colony === true, 'parseLeaderDirectives accepts found_daughter_colony: true');
  const parsedFoundStr = parseLeaderDirectives({ found_daughter_colony: 'xeno_research_citadel' });
  assert(
    parsedFoundStr?.found_daughter_colony === 'xeno_research_citadel',
    'parseLeaderDirectives accepts valid specialization string',
  );
  const parsedFoundObj = parseLeaderDirectives({
    found_daughter_colony: { specialization: 'agrarian_breadbasket' },
  });
  assert(
    typeof parsedFoundObj?.found_daughter_colony === 'object' &&
      parsedFoundObj.found_daughter_colony.specialization === 'agrarian_breadbasket',
    'parseLeaderDirectives accepts valid { specialization } object',
  );
  assert(
    parseLeaderDirectives({ found_daughter_colony: 'invalid_spec' }) === undefined,
    'parseLeaderDirectives ignores invalid found_daughter_colony specialization',
  );
  assert(
    parseLeaderDirectives({
      found_daughter_colony: { specialization: 'mining_outpost', extra: 1 },
    }) === undefined,
    'parseLeaderDirectives ignores extra keys on found_daughter_colony',
  );
  assert(
    parseLeaderDirectives({ found_daughter_colony: false }) === undefined,
    'parseLeaderDirectives ignores found_daughter_colony: false',
  );

  const parsedReinfBool = parseLeaderDirectives({ reinforce_daughter_colony: true });
  assert(
    parsedReinfBool?.reinforce_daughter_colony === true,
    'parseLeaderDirectives accepts reinforce_daughter_colony: true',
  );
  const parsedReinfId = parseLeaderDirectives({ reinforce_daughter_colony: 'dc-1' });
  assert(
    parsedReinfId?.reinforce_daughter_colony === 'dc-1',
    'parseLeaderDirectives accepts valid colonyId string',
  );
  const parsedReinfObj = parseLeaderDirectives({ reinforce_daughter_colony: { colonyId: 'dc-2' } });
  assert(
    typeof parsedReinfObj?.reinforce_daughter_colony === 'object' &&
      parsedReinfObj.reinforce_daughter_colony.colonyId === 'dc-2',
    'parseLeaderDirectives accepts valid { colonyId } object',
  );
  assert(
    parseLeaderDirectives({ reinforce_daughter_colony: '<script>alert(1)</script>' }) === undefined,
    'parseLeaderDirectives blocks unsafe HTML payload in reinforce_daughter_colony',
  );
  assert(
    parseLeaderDirectives(
      { reinforce_daughter_colony: { colonyId: 'secret_token_99' } },
      'secret_token_99',
    ) === undefined,
    'parseLeaderDirectives blocks secret-bearing colonyId',
  );

  // =========================================================================
  // 4. Leader Directive 1: found_daughter_colony (Paid, Zero-Freebie, Atomic Rollback)
  // =========================================================================
  // 4A. Reject Day < 12
  const earlyFound = makeWave50Colony(500420, { day: LEADER_FOUND_DAUGHTER_MIN_DAY - 1, wood: 300, steel: 220, meal: 80, silver: 300 });
  const earlyFoundRes = applyCivDirectives(earlyFound, { found_daughter_colony: true });
  assert(
    earlyFoundRes.rejected.length > 0 &&
      !earlyFoundRes.daughterColonyFounded &&
      earlyFound.resources.wood === 300 &&
      earlyFound.resources.steel === 220 &&
      earlyFound.resources.meal === 80 &&
      earlyFound.resources.silver === 300 &&
      earlyFound.livingExpansion?.offworld === undefined,
    'Leader found_daughter_colony rejects Day 11 with 0 resource deduction & 0 state write',
  );

  // 4B. Reject manual mode
  const manualFound = makeWave50Colony(500421, { day: 14, wood: 300, steel: 220, meal: 80, silver: 300 });
  if (manualFound.autonomy) manualFound.autonomy.policy.mode = 'manual';
  const manualFoundRes = applyCivDirectives(manualFound, { found_daughter_colony: true });
  assert(
    manualFoundRes.rejected.length > 0 &&
      !manualFoundRes.daughterColonyFounded &&
      manualFound.resources.wood === 300 &&
      manualFound.resources.silver === 300,
    'Leader found_daughter_colony rejects manual mode with 0 resource deduction',
  );

  // 4C. Reject < 4 awake adult colonists (3 awake + 1 sleeping + 1 youth)
  const smallCrew = makeWave50Colony(500422, { day: 14, adults: 5, wood: 300, steel: 220, meal: 80, silver: 300 });
  smallCrew.pawns[3].job = { type: 'sleep', label: 'Sleeping' };
  smallCrew.pawns[4].isYouth = true;
  smallCrew.pawns[4].age = 12;
  const smallCrewRes = applyCivDirectives(smallCrew, { found_daughter_colony: true });
  assert(
    smallCrewRes.rejected.length > 0 &&
      !smallCrewRes.daughterColonyFounded &&
      smallCrew.resources.wood === 300 &&
      smallCrew.resources.steel === 220,
    `Leader found_daughter_colony rejects < ${LEADER_FOUND_DAUGHTER_MIN_ADULTS} awake adults with 0 deduction`,
  );

  // 4D. Reject each safe reserve shortfall (wood, steel, meal, silver)
  const shortfalls: Array<{ name: string; overrides: Partial<Parameters<typeof makeWave50Colony>[1]> }> = [
    { name: 'wood', overrides: { wood: LEADER_FOUND_DAUGHTER_MIN_WOOD - 1 } },
    { name: 'steel', overrides: { steel: LEADER_FOUND_DAUGHTER_MIN_STEEL - 1 } },
    { name: 'meal', overrides: { meal: LEADER_FOUND_DAUGHTER_MIN_MEAL - 1 } },
    { name: 'silver', overrides: { silver: LEADER_FOUND_DAUGHTER_MIN_SILVER - 1 } },
  ];
  for (const sf of shortfalls) {
    const sfState = makeWave50Colony(500423, {
      day: 14,
      adults: 4,
      wood: 250,
      steel: 180,
      meal: 60,
      silver: 250,
      ...sf.overrides,
    });
    const snapBefore = JSON.stringify(sfState.resources);
    const r = applyCivDirectives(sfState, { found_daughter_colony: true });
    assert(
      r.rejected.length > 0 && !r.daughterColonyFounded && JSON.stringify(sfState.resources) === snapBefore,
      `Leader found_daughter_colony rejects ${sf.name} reserve shortfall with 0 deduction`,
    );
  }

  // 4E. Atomic rollback when explicit xeno_research_citadel requires 240 Silver but only 190 Silver available
  const xenoShort = makeWave50Colony(500424, {
    day: 14,
    adults: 4,
    wood: 250,
    steel: 180,
    meal: 60,
    silver: 190,
  });
  const xenoShortRes = applyCivDirectives(xenoShort, { found_daughter_colony: 'xeno_research_citadel' });
  assert(
    xenoShortRes.rejected.length > 0 &&
      !xenoShortRes.daughterColonyFounded &&
      xenoShort.resources.wood === 250 &&
      xenoShort.resources.steel === 180 &&
      xenoShort.resources.meal === 60 &&
      xenoShort.resources.silver === 190 &&
      xenoShort.livingExpansion?.offworld === undefined,
    'Leader found_daughter_colony atomically rolls back explicit xeno_research_citadel Silver shortfall',
  );

  // 4F. Smart auto-specialization: mining_outpost (low steel), agrarian_breadbasket (low raw_food), xeno_research_citadel (electricity/alien unlocked) + max-3 cap
  const expandCol = makeWave50Colony(500425, {
    day: 14,
    adults: 5,
    wood: 260,
    steel: 140, // low steel (< 180) -> mining_outpost
    raw_food: 75,
    meal: 55,
    silver: 220,
  });
  const miningCost = DAUGHTER_COLONY_CATALOG.mining_outpost.foundingCost;
  const rMine = applyCivDirectives(expandCol, { found_daughter_colony: true });
  assert(
    Boolean(rMine.daughterColonyFounded) && rMine.rejected.length === 0,
    `Leader charters first outpost (mining_outpost): ${JSON.stringify(rMine)}`,
  );
  assert(
    expandCol.resources.wood === 260 - (miningCost.wood ?? 0) &&
      expandCol.resources.steel === 140 - (miningCost.steel ?? 0) &&
      expandCol.resources.meal === 55 - (miningCost.meal ?? 0) &&
      expandCol.resources.silver === 220 - (miningCost.silver ?? 0),
    'Leader mining_outpost deducts exact real founding costs',
  );
  let offSnap = readOffworldFromState(expandCol);
  assert(
    offSnap.daughterColonies.length === 1 && offSnap.daughterColonies[0].specialization === 'mining_outpost',
    'Auto-selected mining_outpost when steel is low and persisted to livingExpansion.offworld',
  );
  assert(
    !rMine.daughterColonyFounded!.includes('mining_outpost'),
    'Leader outcome label is plain English (zero raw snake_case)',
  );

  // Second outpost: healthy steel, low raw_food -> agrarian_breadbasket
  expandCol.resources.wood = 260;
  expandCol.resources.steel = 220;
  expandCol.resources.raw_food = 18;
  expandCol.resources.meal = 60;
  expandCol.resources.silver = 260;
  const agriCost = DAUGHTER_COLONY_CATALOG.agrarian_breadbasket.foundingCost;
  const rAgri = applyCivDirectives(expandCol, { found_daughter_colony: true });
  assert(Boolean(rAgri.daughterColonyFounded), 'Leader charters second outpost (agrarian_breadbasket)');
  assert(
    expandCol.resources.wood === 260 - (agriCost.wood ?? 0) &&
      expandCol.resources.steel === 220 - (agriCost.steel ?? 0) &&
      expandCol.resources.meal === 60 - (agriCost.meal ?? 0) &&
      expandCol.resources.silver === 260 - (agriCost.silver ?? 0),
    'Leader agrarian_breadbasket deducts exact real founding costs',
  );
  offSnap = readOffworldFromState(expandCol);
  assert(
    offSnap.daughterColonies.length === 2 &&
      offSnap.daughterColonies[1].specialization === 'agrarian_breadbasket',
    'Auto-selected agrarian_breadbasket when raw_food is low',
  );

  // Third outpost: healthy steel & raw_food + electricity unlocked -> xeno_research_citadel
  expandCol.research.unlocked.electricity = true;
  expandCol.resources.wood = 260;
  expandCol.resources.steel = 220;
  expandCol.resources.raw_food = 75;
  expandCol.resources.meal = 60;
  expandCol.resources.silver = 300;
  const xenoCost = DAUGHTER_COLONY_CATALOG.xeno_research_citadel.foundingCost;
  const rXeno = applyCivDirectives(expandCol, { found_daughter_colony: true });
  assert(Boolean(rXeno.daughterColonyFounded), 'Leader charters third outpost (xeno_research_citadel)');
  assert(
    expandCol.resources.wood === 260 - (xenoCost.wood ?? 0) &&
      expandCol.resources.steel === 220 - (xenoCost.steel ?? 0) &&
      expandCol.resources.meal === 60 - (xenoCost.meal ?? 0) &&
      expandCol.resources.silver === 300 - (xenoCost.silver ?? 0),
    'Leader xeno_research_citadel deducts exact real founding costs',
  );
  offSnap = readOffworldFromState(expandCol);
  assert(
    offSnap.daughterColonies.length === LEADER_FOUND_DAUGHTER_MAX_ACTIVE &&
      offSnap.daughterColonies[2].specialization === 'xeno_research_citadel',
    'Auto-selected xeno_research_citadel when electricity unlocked and reached cap 3',
  );
  const compactBytes = new TextEncoder().encode(
    JSON.stringify(expandCol.livingExpansion?.offworld),
  ).length;
  assert(compactBytes < 1400, `Compact livingExpansion.offworld stays < 1.4 KB (got ${compactBytes}B)`);

  // Fourth outpost strictly rejected at max-3 cap with 0 deduction
  expandCol.resources.wood = 300;
  expandCol.resources.steel = 300;
  expandCol.resources.meal = 80;
  expandCol.resources.silver = 400;
  const rCap = applyCivDirectives(expandCol, { found_daughter_colony: true });
  assert(
    rCap.rejected.length > 0 &&
      !rCap.daughterColonyFounded &&
      expandCol.resources.wood === 300 &&
      expandCol.resources.steel === 300 &&
      expandCol.resources.silver === 400 &&
      readOffworldFromState(expandCol).daughterColonies.length === 3,
    'Leader found_daughter_colony enforces max-3 cap with 0 deduction',
  );

  // =========================================================================
  // 5. Leader Directive 2: reinforce_daughter_colony (Paid Relief, Atomic Rollback)
  // =========================================================================
  // 5A. Reject when no Daughter Colony is under active raid
  const calmCol = makeWave50Colony(500430, { day: 16, steel: 150, silver: 200, meal: 40 });
  const calmOff = createOffworldMigrationState(5004, 12);
  foundDaughterColony(calmOff, {
    day: 12,
    specialization: 'mining_outpost',
    founders: [{ id: 'p_f1', name: 'Rowan', isAdult: true }],
    supplies: createColonySupplyPool({ wood: 300, steel: 200, meal: 60, silver: 300 }),
  });
  seedOffworldOnState(calmCol, calmOff);
  const rCalm = applyCivDirectives(calmCol, { reinforce_daughter_colony: true });
  assert(
    rCalm.rejected.length > 0 &&
      !rCalm.daughterColonyReinforced &&
      calmCol.resources.steel === 150 &&
      calmCol.resources.silver === 200 &&
      calmCol.resources.meal === 40,
    'Leader reinforce_daughter_colony rejects when no Daughter Colony is actively raided (0 deduction)',
  );

  // 5B. Reject safe reserve shortfalls (steel < 60, silver < 80, meal < 15) & actual raid-cost shortfall with 0 deduction
  for (const sf of [
    { name: 'steel', steel: LEADER_REINFORCE_DAUGHTER_MIN_STEEL - 1, silver: 200, meal: 30 },
    { name: 'silver', steel: 150, silver: LEADER_REINFORCE_DAUGHTER_MIN_SILVER - 1, meal: 30 },
    { name: 'meal', steel: 150, silver: 200, meal: LEADER_REINFORCE_DAUGHTER_MIN_MEAL - 1 },
  ]) {
    const st = makeWave50Colony(500431, { day: 16, steel: sf.steel, silver: sf.silver, meal: sf.meal });
    seedOffworldOnState(st, makeSeededRaidedOffworld(16, 5004));
    const rSf = applyCivDirectives(st, { reinforce_daughter_colony: true });
    assert(
      rSf.rejected.length > 0 &&
        !rSf.daughterColonyReinforced &&
        st.resources.steel === sf.steel &&
        st.resources.silver === sf.silver &&
        st.resources.meal === sf.meal &&
        Boolean(readOffworldFromState(st).daughterColonies[0].activeRaid),
      `Leader reinforce_daughter_colony rejects ${sf.name} reserve shortfall with 0 deduction & raid intact`,
    );
  }

  // 5C. Atomic rollback when reserves pass 60/80/15 floor but fall short of actual raid reinforceCost
  const raidCostShort = makeWave50Colony(500432, { day: 16, steel: 65, silver: 82, meal: 20 });
  const raidedForShort = makeSeededRaidedOffworld(16, 5004);
  const actualRaidCost = raidedForShort.daughterColonies[0].activeRaid!.reinforceCost;
  // Ensure actual raid silver cost > 82 (Tier 1 min is 95 Silver!)
  assert((actualRaidCost.silver ?? 0) > 82, `Seeded raid silver cost (${actualRaidCost.silver}) > 82`);
  seedOffworldOnState(raidCostShort, raidedForShort);
  const rCostShort = applyCivDirectives(raidCostShort, { reinforce_daughter_colony: true });
  assert(
    rCostShort.rejected.length > 0 &&
      !rCostShort.daughterColonyReinforced &&
      raidCostShort.resources.steel === 65 &&
      raidCostShort.resources.silver === 82 &&
      raidCostShort.resources.meal === 20 &&
      Boolean(readOffworldFromState(raidCostShort).daughterColonies[0].activeRaid),
    'Leader reinforce_daughter_colony atomically rolls back when actual raid reinforceCost exceeds funds',
  );

  // 5D. Funded reinforcement succeeds with exact real deductions, clears raid, and logs plain-English outcome
  const raidFunded = makeWave50Colony(500433, { day: 16, steel: 150, silver: 220, meal: 40 });
  const raidedOff = makeSeededRaidedOffworld(16, 5004);
  const expectedCost = { ...raidedOff.daughterColonies[0].activeRaid!.reinforceCost };
  const raidedId = raidedOff.daughterColonies[0].id;
  seedOffworldOnState(raidFunded, raidedOff);
  const rFunded = applyCivDirectives(raidFunded, { reinforce_daughter_colony: raidedId });
  assert(
    Boolean(rFunded.daughterColonyReinforced) && rFunded.rejected.length === 0,
    `Leader reinforce_daughter_colony succeeds: ${JSON.stringify(rFunded)}`,
  );
  assert(
    raidFunded.resources.steel === 150 - (expectedCost.steel ?? 0) &&
      raidFunded.resources.silver === 220 - (expectedCost.silver ?? 0) &&
      raidFunded.resources.meal === 40 - (expectedCost.meal ?? 0),
    'Leader reinforce_daughter_colony deducts exact real relief costs',
  );
  const postRaidOff = readOffworldFromState(raidFunded);
  assert(
    postRaidOff.daughterColonies[0].activeRaid === null &&
      postRaidOff.daughterColonies[0].status === 'active' &&
      postRaidOff.daughterColonies[0].raidsRepelled >= 1,
    'Leader reinforce_daughter_colony clears activeRaid and records repelled raid',
  );
  assert(
    !rFunded.daughterColonyReinforced!.includes('reinforce_daughter') &&
      !rFunded.daughterColonyReinforced!.includes('mining_outpost'),
    'Leader reinforcement Chronicle/outcome text is plain English',
  );

  // =========================================================================
  // 6. Hybrid Council End-to-End (Suite 137, Suite 149 Crew Isolation, Suite 108)
  // =========================================================================
  const councilState = makeWave50Colony(500440, {
    day: 16,
    adults: 5,
    wood: 340,
    steel: 320,
    raw_food: 25,
    meal: 95,
    silver: 420,
  });
  const councilOff = makeSeededRaidedOffworld(16, 5004);
  const councilRaidCost = { ...councilOff.daughterColonies[0].activeRaid!.reinforceCost };
  seedOffworldOnState(councilState, councilOff);
  clearAdvice(councilState);
  clearCouncilFeed(councilState);

  const councilBrief = briefFor(councilState);
  const councilCrewOpts = crewFor(councilState, councilBrief);
  const councilCiv = adviserContext(councilState);
  assert(
    councilBrief.options.length >= 2 && (councilCrewOpts[0]?.length ?? 0) >= 2,
    `Hybrid Council exposes >=2 safe options & >=2 crew candidates (opts=${JSON.stringify(councilBrief.options)}, crew=${JSON.stringify(councilCrewOpts)})`,
  );
  assert(
    councilCiv.expansion?.daughters === 1 && councilCiv.expansion?.raided === 1,
    'Council civContext surfaces active raided Daughter Colony before vote',
  );

  const councilSecret = 'sk-proj-Wave50CouncilSecretKey887766';
  const unexecBefore = JSON.stringify({
    resources: councilState.resources,
    offworld: councilState.livingExpansion?.offworld,
  });

  // Suite 149: Crew model attempting EITHER Wave 50 Leader directive MUST be blocked
  for (const smuggled of ['found_daughter_colony', 'reinforce_daughter_colony'] as const) {
    const rogueVote = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-5-mini',
        crewModel: 'gpt-5-nano',
        civContext: councilCiv,
        secretToBlock: councilSecret,
      },
      councilBrief,
      councilCrewOpts,
      async req => {
        if (req.role === 'leader') {
          return JSON.stringify({
            choice: 0,
            reason: 'Defend our raided frontier outpost and charter an agrarian breadbasket.',
            reinforce_daughter_colony: true,
            found_daughter_colony: 'agrarian_breadbasket',
            leader_speech: 'Our frontier outposts hold strong and expand!',
          });
        }
        return JSON.stringify({
          choice: 0,
          reason: `Crew attempting forbidden ${smuggled}.`,
          [smuggled]: true,
        });
      },
    );
    assert(
      rogueVote.memberFailed === true && rogueVote.worker === undefined,
      `Suite 149: Crew attempting ${smuggled} is strictly rejected (got ${JSON.stringify(rogueVote)})`,
    );
    assert(
      rogueVote.directives?.reinforce_daughter_colony === true &&
        rogueVote.directives?.found_daughter_colony === 'agrarian_breadbasket',
      `Leader vote preserves both Wave 50 directives despite blocked Crew (${smuggled})`,
    );
  }

  // Suite 108: Unexecuted Council advice causes ZERO resource or offworld mutation
  assert(
    JSON.stringify({
      resources: councilState.resources,
      offworld: councilState.livingExpansion?.offworld,
    }) === unexecBefore,
    'Suite 108: unexecuted Council votes cause ZERO state or resource mutation',
  );

  // Execute combined Leader directives via acceptLiveAdviceResult
  const accepted = acceptLiveAdviceResult(
    councilState,
    councilBrief,
    0,
    'Defend our raided outpost and expand into the river valley.',
    0,
    {
      provider: 'openai',
      leaderModel: 'gpt-5-mini',
      crewModel: 'gpt-5-nano',
      crewFallback: true,
      directives: {
        reinforce_daughter_colony: true,
        found_daughter_colony: 'agrarian_breadbasket',
      },
      secrets: [councilSecret],
    },
  );
  assert(accepted.ok, `acceptLiveAdviceResult applies both Wave 50 directives cleanly (${JSON.stringify(accepted)})`);
  const councilAgriCost = DAUGHTER_COLONY_CATALOG.agrarian_breadbasket.foundingCost;
  assert(
    councilState.resources.wood === 340 - (councilAgriCost.wood ?? 0) &&
      councilState.resources.steel === 320 - (councilRaidCost.steel ?? 0) - (councilAgriCost.steel ?? 0) &&
      councilState.resources.meal === 95 - (councilRaidCost.meal ?? 0) - (councilAgriCost.meal ?? 0) &&
      councilState.resources.silver === 420 - (councilRaidCost.silver ?? 0) - (councilAgriCost.silver ?? 0),
    'Combined Council execution deducted exact real relief + charter costs',
  );
  const councilPostOff = readOffworldFromState(councilState);
  assert(
    councilPostOff.daughterColonies.length === 2 &&
      councilPostOff.daughterColonies[0].activeRaid === null &&
      councilPostOff.daughterColonies[1].specialization === 'agrarian_breadbasket',
    'Combined Council execution repelled raid AND chartered second Daughter Colony',
  );
  const councilDir = getCivDirectives(councilState);
  assert(
    Boolean(councilDir?.lastDaughterColonyReinforcedOutcome) &&
      Boolean(councilDir?.lastDaughterColonyFoundedOutcome),
    'getCivDirectives records both Wave 50 outcomes',
  );
  const feed = getCouncilFeed(councilState);
  assert(feed.length >= 2 && !JSON.stringify(feed).includes(councilSecret), 'Suite 137: Council feed logged with zero secret leak');

  // =========================================================================
  // 7. Autopilot stepAutopilotDaughterColonyCare & stepAutoIndustry Guards
  // =========================================================================
  // 7A. Day 1-15 strictly untouched (zero mutation even with raided outpost + huge surplus!)
  for (const earlyDay of [1, 11, AUTO_DAUGHTER_CARE_MIN_DAY - 1]) {
    const earlyAuto = makeWave50Colony(500450 + earlyDay, {
      day: earlyDay,
      adults: 6,
      wood: 500,
      steel: 400,
      meal: 120,
      silver: 500,
    });
    seedOffworldOnState(earlyAuto, makeSeededRaidedOffworld(12, 5004));
    const snap = JSON.stringify({
      resources: earlyAuto.resources,
      offworld: earlyAuto.livingExpansion?.offworld,
    });
    const resEarly = stepAutopilotDaughterColonyCare(earlyAuto);
    assert(
      !resEarly.acted &&
        resEarly.reason === 'day_gate' &&
        JSON.stringify({
          resources: earlyAuto.resources,
          offworld: earlyAuto.livingExpansion?.offworld,
        }) === snap,
      `Day ${earlyDay} strictly gated out (Day 1-15 100% untouched)`,
    );
  }

  // 7B. Suite 61 silence: Hands-Free without autopilot.enabled NEVER acts
  const hfOnly = makeWave50Colony(500455, {
    day: 18,
    adults: 6,
    wood: 400,
    steel: 300,
    meal: 90,
    silver: 400,
    enableAutopilot: false,
  });
  startHandsFree(hfOnly);
  const rHf = stepAutopilotDaughterColonyCare(hfOnly);
  assert(
    !rHf.acted && rHf.reason === 'not_permitted' && hfOnly.resources.wood === 400,
    'Suite 61: Hands-Free without autopilot.enabled strictly blocked',
  );

  // 7C. Active home raid (unsafe) & active trader care strictly block Autopilot daughter care
  const homeRaidState = makeWave50Colony(500456, { day: 18, adults: 6, wood: 400, steel: 300, meal: 90, silver: 400 });
  seedOffworldOnState(homeRaidState, makeSeededRaidedOffworld(18, 5004));
  homeRaidState.defense = { active: true } as unknown as GameState['defense'];
  const rHomeRaid = stepAutopilotDaughterColonyCare(homeRaidState);
  assert(
    !rHomeRaid.acted && rHomeRaid.reason === 'unsafe' && homeRaidState.resources.steel === 300,
    'Active home raid strictly blocks Autopilot Daughter Colony spending',
  );

  const traderState = makeWave50Colony(500457, { day: 18, adults: 6, wood: 400, steel: 300, meal: 90, silver: 400 });
  seedOffworldOnState(traderState, makeSeededRaidedOffworld(18, 5004));
  traderState.care = {
    active: { kind: 'trader', startedAt: traderState.gameTime, note: 'Trader' },
  } as unknown as GameState['care'];
  const rTrader = stepAutopilotDaughterColonyCare(traderState);
  assert(
    !rTrader.acted && rTrader.reason === 'trader_care' && traderState.resources.silver === 400,
    'Active trader care strictly blocks Autopilot Daughter Colony spending',
  );

  // 7D. Suite 110 weaponQueue steel shield strictly blocks BOTH Priority 1 & Priority 2
  const wqState = makeWave50Colony(500458, { day: 18, adults: 6, wood: 400, steel: 300, meal: 90, silver: 400 });
  if (wqState.landing) {
    placeStructure(wqState, wqState.landing.x + 1, wqState.landing.y, 'forge');
    markGridDirty(wqState);
  }
  const queued = queueWeapon(wqState, 'bow');
  assert(queued && weaponQueue(wqState).length > 0, 'Queued weapon for Suite 110 weaponQueue steel shield check');
  seedOffworldOnState(wqState, makeSeededRaidedOffworld(18, 5004));
  const rWq = stepAutopilotDaughterColonyCare(wqState);
  assert(
    !rWq.acted && rWq.reason === 'weapon_queue_shield' && wqState.resources.steel === 300,
    'Suite 110 weaponQueue steel shield blocks Autopilot Daughter Colony relief/founding',
  );

  // =========================================================================
  // 8. Autopilot Priority 1 (Day 16+ Autonomous Raided Outpost Relief)
  // =========================================================================
  // 8A. Reserve shortfalls blocked cleanly without falling through to founding
  for (const sf of [
    { name: 'steel', steel: AUTO_DAUGHTER_REINFORCE_MIN_STEEL - 1, silver: 220, meal: 40 },
    { name: 'silver', steel: 150, silver: AUTO_DAUGHTER_REINFORCE_MIN_SILVER - 1, meal: 40 },
    { name: 'meal', steel: 150, silver: 220, meal: AUTO_DAUGHTER_REINFORCE_MIN_MEAL - 1 },
  ]) {
    const st = makeWave50Colony(500460, {
      day: 18,
      adults: 6,
      wood: 350,
      steel: sf.steel,
      silver: sf.silver,
      meal: sf.meal,
    });
    seedOffworldOnState(st, makeSeededRaidedOffworld(18, 5004));
    const r = stepAutopilotDaughterColonyCare(st);
    assert(
      !r.acted &&
        r.reason === 'reinforce_reserve_shortfall' &&
        st.resources.steel === sf.steel &&
        st.resources.silver === sf.silver &&
        st.resources.meal === sf.meal,
      `Autopilot Priority 1 respects ${sf.name} reserve threshold and never founds while outpost is raided`,
    );
  }

  // 8B. Day 16 autonomous relief via stepAutoIndustry(s) + cooldown + releaseIndustry reset
  const autoRelief = makeWave50Colony(500461, {
    day: AUTO_DAUGHTER_CARE_MIN_DAY,
    adults: 5,
    wood: 220,
    steel: 140,
    meal: 35,
    silver: 220,
  });
  const autoRaidOff = makeSeededRaidedOffworld(16, 5004);
  const autoRaidCost = { ...autoRaidOff.daughterColonies[0].activeRaid!.reinforceCost };
  seedOffworldOnState(autoRelief, autoRaidOff);

  stepAutoIndustry(autoRelief);
  const afterAutoRelief = readOffworldFromState(autoRelief);
  assert(
    afterAutoRelief.daughterColonies[0].activeRaid === null &&
      afterAutoRelief.daughterColonies[0].status === 'active' &&
      afterAutoRelief.daughterColonies[0].raidsRepelled >= 1,
    'stepAutoIndustry on Day 16 autonomously dispatches paid relief for raided Daughter Colony',
  );
  assert(
    autoRelief.resources.steel === 140 - (autoRaidCost.steel ?? 0) &&
      autoRelief.resources.silver === 220 - (autoRaidCost.silver ?? 0) &&
      autoRelief.resources.meal === 35 - (autoRaidCost.meal ?? 0),
    'Autopilot relief deducts exact real relief costs via stepAutoIndustry',
  );

  // Cooldown prevents immediate second relief; releaseIndustry clears cooldown cleanly
  const secondRaidOff = makeSeededRaidedOffworld(16, 5005);
  seedOffworldOnState(autoRelief, secondRaidOff);
  autoRelief.resources.steel = 150;
  autoRelief.resources.silver = 220;
  autoRelief.resources.meal = 40;
  const rCd = stepAutopilotDaughterColonyCare(autoRelief);
  assert(!rCd.acted && rCd.reason === 'cooldown', `Autopilot relief enforces ${AUTO_DAUGHTER_REINFORCE_COOLDOWN_SEC}s cooldown`);
  releaseIndustry(autoRelief);
  const rAfterRelease = stepAutopilotDaughterColonyCare(autoRelief);
  assert(
    rAfterRelease.acted && rAfterRelease.kind === 'reinforce_daughter_colony',
    'releaseIndustry clears Autopilot Daughter Colony relief cooldown cleanly',
  );
  assert(
    Boolean(rAfterRelease.note) && !rAfterRelease.note!.includes('reinforce_daughter'),
    'Autopilot relief emits plain-English note (zero snake_case)',
  );

  // =========================================================================
  // 9. Autopilot Priority 2 (Day 18+ Autonomous Daughter Colony Founding)
  // =========================================================================
  // 9A. Day 17 (no raid) gated out
  const day17 = makeWave50Colony(500470, {
    day: AUTO_DAUGHTER_FOUND_MIN_DAY - 1,
    adults: 6,
    wood: 320,
    steel: 220,
    meal: 75,
    silver: 320,
  });
  const r17 = stepAutopilotDaughterColonyCare(day17);
  assert(
    !r17.acted && r17.reason === 'found_day_gate' && day17.resources.wood === 320,
    'Day 17 strictly gated out from autonomous Daughter Colony founding',
  );

  // 9B. Day 18 with < 5 awake adults gated out
  const day18Small = makeWave50Colony(500471, {
    day: AUTO_DAUGHTER_FOUND_MIN_DAY,
    adults: AUTO_DAUGHTER_FOUND_MIN_ADULTS - 1,
    wood: 320,
    steel: 220,
    meal: 75,
    silver: 320,
  });
  const r18Small = stepAutopilotDaughterColonyCare(day18Small);
  assert(
    !r18Small.acted && r18Small.reason === 'insufficient_adults' && day18Small.resources.wood === 320,
    `Autopilot founding requires >= ${AUTO_DAUGHTER_FOUND_MIN_ADULTS} awake adults`,
  );

  // 9C. Day 18 reserve shortfalls strictly blocked (wood < 240, steel < 160, meal < 55, silver < 240)
  for (const sf of [
    { name: 'wood', wood: AUTO_DAUGHTER_FOUND_MIN_WOOD - 1, steel: 220, meal: 75, silver: 300 },
    { name: 'steel', wood: 300, steel: AUTO_DAUGHTER_FOUND_MIN_STEEL - 1, meal: 75, silver: 300 },
    { name: 'meal', wood: 300, steel: 220, meal: AUTO_DAUGHTER_FOUND_MIN_MEAL - 1, silver: 300 },
    { name: 'silver', wood: 300, steel: 220, meal: 75, silver: AUTO_DAUGHTER_FOUND_MIN_SILVER - 1 },
  ]) {
    const st = makeWave50Colony(500472, {
      day: AUTO_DAUGHTER_FOUND_MIN_DAY,
      adults: 5,
      wood: sf.wood,
      steel: sf.steel,
      meal: sf.meal,
      silver: sf.silver,
    });
    const r = stepAutopilotDaughterColonyCare(st);
    assert(
      !r.acted &&
        r.reason === 'reserve_shortfall' &&
        st.resources.wood === sf.wood &&
        st.resources.steel === sf.steel &&
        st.resources.meal === sf.meal &&
        st.resources.silver === sf.silver,
      `Autopilot founding respects ${sf.name} surplus shield with 0 deduction`,
    );
  }

  // 9C2. Suite 105 housing recovery, heavy blueprint backlog, and Starship priority shields
  const housingCol = makeWave50Colony(500473, {
    day: AUTO_DAUGHTER_FOUND_MIN_DAY,
    adults: 5,
    wood: 320,
    steel: 220,
    meal: 75,
    silver: 320,
  });
  if (housingCol.autonomy) {
    housingCol.autonomy.projects = [
      { id: 'proj_dorm', goal: 'dorm', status: 'building' },
    ] as unknown as NonNullable<GameState['autonomy']>['projects'];
  }
  const rHousing = stepAutopilotDaughterColonyCare(housingCol);
  assert(
    !rHousing.acted && rHousing.reason === 'housing_recovery_active' && housingCol.resources.wood === 320,
    'Suite 105: active dorm housing recovery blocks autonomous Daughter Colony founding',
  );

  const starshipCol = makeWave50Colony(500474, {
    day: AUTO_DAUGHTER_FOUND_MIN_DAY,
    adults: 5,
    wood: 320,
    steel: 220,
    meal: 75,
    silver: 320,
  });
  starshipCol.research.unlocked.starship = true;
  const rShipPri = stepAutopilotDaughterColonyCare(starshipCol);
  assert(
    !rShipPri.acted && rShipPri.reason === 'starship_priority' && starshipCol.resources.steel === 220,
    'Unlocked Starship without Ship Reactor blocks autonomous Daughter Colony founding',
  );

  // 9D. Day 18 autonomous founding via stepAutoIndustry -> complementary 2nd founding -> cap at 2!
  const autoFound = makeWave50Colony(500475, {
    day: AUTO_DAUGHTER_FOUND_MIN_DAY,
    adults: 5,
    wood: 280,
    steel: 185,
    raw_food: 65,
    meal: 68,
    silver: 280,
    bareEarly: true,
  });
  // Clear distant ruin walls so stepAutonomousSiegeResponse does not independently spend sandbag wood on the same tick
  for (let y = 0; y < autoFound.tiles.length; y++) {
    for (let x = 0; x < autoFound.tiles[y].length; x++) {
      const st = autoFound.tiles[y][x].structure;
      if (st && (st.type === 'stone_wall' || st.type === 'wood_wall')) {
        autoFound.tiles[y][x].structure = null;
      }
    }
  }
  markGridDirty(autoFound);
  const firstMineCost = DAUGHTER_COLONY_CATALOG.mining_outpost.foundingCost;
  stepAutoIndustry(autoFound);
  const afterFirstFound = readOffworldFromState(autoFound);
  assert(
    afterFirstFound.daughterColonies.length === 1 &&
      afterFirstFound.daughterColonies[0].specialization === 'mining_outpost',
    `stepAutoIndustry on Day 18 autonomously charters first Daughter Colony (mining_outpost) — got daughters=${afterFirstFound.daughterColonies.length}`,
  );
  assert(
    autoFound.resources.wood === 280 - (firstMineCost.wood ?? 0) &&
      autoFound.resources.steel === 185 - (firstMineCost.steel ?? 0) &&
      autoFound.resources.meal === 68 - (firstMineCost.meal ?? 0) &&
      autoFound.resources.silver === 280 - (firstMineCost.silver ?? 0),
    `Autopilot first founding deducted exact real costs and preserved safe reserves (res=${JSON.stringify(autoFound.resources)})`,
  );

  // Immediate second attempt blocked by cooldown; advancing past cooldown charters complementary agrarian_breadbasket
  autoFound.resources.wood = 300;
  autoFound.resources.steel = 220;
  autoFound.resources.meal = 70;
  autoFound.resources.silver = 300;
  const rFoundCd = stepAutopilotDaughterColonyCare(autoFound);
  assert(
    !rFoundCd.acted && rFoundCd.reason === 'cooldown',
    `Autopilot founding enforces ${AUTO_DAUGHTER_FOUND_COOLDOWN_SEC}s cooldown`,
  );

  autoFound.gameTime += AUTO_DAUGHTER_FOUND_COOLDOWN_SEC + 5;
  const secondAgriCost = DAUGHTER_COLONY_CATALOG.agrarian_breadbasket.foundingCost;
  const rSecond = stepAutopilotDaughterColonyCare(autoFound);
  assert(
    rSecond.acted &&
      rSecond.kind === 'found_daughter_colony' &&
      rSecond.specialization === 'agrarian_breadbasket',
    'Autopilot charters complementary agrarian_breadbasket as 2nd Daughter Colony after cooldown',
  );
  assert(
    autoFound.resources.wood === 300 - (secondAgriCost.wood ?? 0) &&
      autoFound.resources.steel === 220 - (secondAgriCost.steel ?? 0) &&
      autoFound.resources.meal === 70 - (secondAgriCost.meal ?? 0) &&
      autoFound.resources.silver === 300 - (secondAgriCost.silver ?? 0),
    'Autopilot second founding deducted exact real costs',
  );
  assert(
    Boolean(rSecond.note) && !rSecond.note!.includes('agrarian_breadbasket'),
    'Autopilot founding emits plain-English note (zero snake_case)',
  );

  // Third autonomous founding strictly blocked by Autopilot cap 2
  autoFound.gameTime += AUTO_DAUGHTER_FOUND_COOLDOWN_SEC + 5;
  autoFound.resources.wood = 400;
  autoFound.resources.steel = 300;
  autoFound.resources.meal = 90;
  autoFound.resources.silver = 400;
  const rThirdCap = stepAutopilotDaughterColonyCare(autoFound);
  assert(
    !rThirdCap.acted &&
      rThirdCap.reason === 'autopilot_daughter_cap' &&
      readOffworldFromState(autoFound).daughterColonies.length === AUTO_DAUGHTER_AUTOPILOT_MAX_COLONIES &&
      autoFound.resources.wood === 400,
    `Autopilot strictly stops at ${AUTO_DAUGHTER_AUTOPILOT_MAX_COLONIES} Daughter Colonies with 0 deduction`,
  );

  // Verify releaseIndustry also clears founding cooldown cleanly
  const cdClearCol = makeWave50Colony(500476, {
    day: 19,
    adults: 5,
    wood: 300,
    steel: 220,
    raw_food: 20, // low raw food -> agrarian_breadbasket first
    meal: 70,
    silver: 300,
  });
  const firstAgri = stepAutopilotDaughterColonyCare(cdClearCol);
  assert(
    firstAgri.acted && firstAgri.specialization === 'agrarian_breadbasket',
    'Autopilot picks agrarian_breadbasket first when raw_food is low and steel is ample',
  );
  cdClearCol.resources.wood = 300;
  cdClearCol.resources.steel = 220;
  cdClearCol.resources.meal = 70;
  cdClearCol.resources.silver = 300;
  assert(
    !stepAutopilotDaughterColonyCare(cdClearCol).acted,
    'Autopilot founding cooldown active immediately after founding',
  );
  releaseIndustry(cdClearCol);
  const secondAfterClear = stepAutopilotDaughterColonyCare(cdClearCol);
  assert(
    secondAfterClear.acted && secondAfterClear.specialization === 'mining_outpost',
    'releaseIndustry clears Autopilot founding cooldown so complementary mining_outpost can charter',
  );

  return {
    passed: true,
    assertions,
    summary:
      'Wave 50 Track 4 Leader LLM & Autopilot Territory Expansion / Daughter Colony Defense Strategy: compact read-only civ.expansion telemetry (daughters, raided, worlds, offworldReady; omitted Day 1-11 & when all zero; <=1600 early / <=1650 max-stress; Suite 108 zero-mutation & zero-PII/secret clean; direct offworldMigration imports, zero liveRuntimeBridge & zero Math.random), 2 paid Leader-only directives (found_daughter_colony & reinforce_daughter_colony with real deductions, smart specialization, max-3 cap, atomic rollback, Suite 149 Crew isolation & Suite 137 Hybrid Council), and Autopilot stepAutopilotDaughterColonyCare wired into stepAutoIndustry (Day 1-15 untouched, Suite 61 & Suite 110 weaponQueue & trader-care/home-raid shields, Day 16+ autonomous raided-outpost relief, Day 18+ autonomous specialized Daughter Colony founding cap 2 with bounded cooldowns cleared in releaseIndustry)',
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave50LlmAutoExpansion');

if (isCli) {
  runWave50LlmAutoExpansionTests()
    .then(res => {
      console.log(`PASS [wave50LlmAutoExpansion]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
