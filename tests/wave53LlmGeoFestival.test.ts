import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_COUNTER_BOOK_WOOD_COST,
  LEADER_COUNTER_ENVOY_MIN_DAY,
  LEADER_COUNTER_ENVOY_MIN_SILVER,
  LEADER_COUNTER_ENVOY_MIN_STEEL,
  LEADER_PEACE_SUMMIT_MIN_DAY,
  LEADER_PEACE_SUMMIT_MIN_MEAL,
  LEADER_PEACE_SUMMIT_MIN_SILVER,
  LEADER_TOWN_FESTIVAL_MIN_DAY,
  LEADER_TOWN_FESTIVAL_MIN_MEAL,
  LEADER_TOWN_FESTIVAL_MIN_SILVER,
  LEADER_TOWN_FESTIVAL_MIN_WOOD,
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
  AUTO_GEO_BOOK_WOOD_COST,
  AUTO_GEO_DIPLOMACY_COOLDOWN_SEC,
  AUTO_GEO_FESTIVAL_MIN_DAY,
  AUTO_GEO_MISSIONARY_MIN_SILVER,
  AUTO_GEO_SUMMIT_MIN_MEAL,
  AUTO_GEO_SUMMIT_MIN_SILVER,
  AUTO_TOWN_FESTIVAL_COOLDOWN_SEC,
  AUTO_TOWN_FESTIVAL_MIN_MEAL,
  AUTO_TOWN_FESTIVAL_MIN_SILVER,
  AUTO_TOWN_FESTIVAL_MIN_WOOD,
  AUTO_TOWN_FESTIVAL_MOOD_THRESHOLD,
  releaseIndustry,
  stepAutoIndustry,
  stepAutopilotGeopoliticsAndFestivals,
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
import {
  LIVING_TOWN_MEMOIRS_SAVE_VERSION,
  MAX_FESTIVAL_MORALE_BOOST,
  TOWN_FESTIVAL_CATALOG,
  createLivingTownMemoirsState,
  createTownFestivalSupplyPool,
  deserializeLivingTownMemoirs,
  hostTownFestival,
  recordColonistMemoirMilestone,
  serializeLivingTownMemoirs,
  type LivingTownMemoirsState,
} from '../src/game/systems/livingTownMemoirs';
import { adoptCompanionPet, createMayorPetsCivState } from '../src/game/systems/mayorPetsAndCivDrive';
import { addFederationMember, createInitialFederationState } from '../src/game/systems/multiColonyFederation';
import {
  createInitialNorlandCourtCombatState,
  issueStewardMandate,
} from '../src/game/systems/norlandCourtCombat';
import {
  OFFWORLD_MIGRATION_SAVE_VERSION,
  createColonySupplyPool,
  createOffworldMigrationState,
  foundDaughterColony,
  serializeOffworldMigration,
  stepOffworldMigrationDaily,
  type OffworldMigrationState,
} from '../src/game/systems/offworldMigration';
import {
  COUNTER_COALITION_BLOC_ID,
  RIVAL_GEOPOLITICS_SAVE_VERSION,
  computeCounterCoalitionCost,
  computePeaceSummitCost,
  createGeopoliticsSupplyPool,
  createRivalGeopoliticsState,
  deserializeRivalGeopolitics,
  forgeCounterCoalition,
  serializeRivalGeopolitics,
  type RivalEmpireId,
  type RivalGeopoliticsState,
} from '../src/game/systems/rivalGeopolitics';
import {
  createInitialStrategicSiegeState,
  launchStrategicRaid,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState, SeasonType, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import {
  awardFrontierRelic,
  generateArtisanContract,
  stepRegionalMarketCycle,
} from '../src/game/world/livingWorld';

type GeoFestivalExpandedState = GameState & {
  livingExpansion?: Record<string, unknown>;
  wave53RivalGeopolitics?: unknown;
  wave53TownMemoirs?: unknown;
  wave46AlienAscension?: unknown;
};

const RAW_SNAKE_CASE_RE = /\b[a-z][a-z0-9]*_[a-z0-9_]+\b/;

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

function seedGeopoliticsOnState(
  s: GeoFestivalExpandedState,
  geo: RivalGeopoliticsState,
  format: 'wrapped_obj' | 'string' | 'compact_obj' | 'full_obj' = 'wrapped_obj',
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeRivalGeopolitics(geo);
  if (format === 'string') {
    s.livingExpansion.rivalGeopolitics = serialized;
  } else if (format === 'compact_obj') {
    s.livingExpansion.rivalGeopolitics = JSON.parse(serialized);
  } else if (format === 'full_obj') {
    s.livingExpansion.rivalGeopolitics = geo;
  } else {
    s.livingExpansion.rivalGeopolitics = {
      v: RIVAL_GEOPOLITICS_SAVE_VERSION,
      d: Math.max(1, Math.floor(geo.day)),
      p: JSON.parse(serialized),
    };
  }
}

function readGeopoliticsFromState(s: GeoFestivalExpandedState): RivalGeopoliticsState {
  const raw = s.livingExpansion?.rivalGeopolitics ?? s.wave53RivalGeopolitics;
  if (!raw) return createRivalGeopoliticsState(5301, s.day);
  if (typeof raw === 'string') return deserializeRivalGeopolitics(raw);
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      return deserializeRivalGeopolitics(
        typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p),
      );
    }
    if (Array.isArray(obj.e)) {
      return deserializeRivalGeopolitics(JSON.stringify(obj));
    }
    if (Array.isArray(obj.empires)) {
      return obj as unknown as RivalGeopoliticsState;
    }
  }
  return createRivalGeopoliticsState(5301, s.day);
}

function seedTownMemoirsOnState(
  s: GeoFestivalExpandedState,
  town: LivingTownMemoirsState,
  format: 'wrapped_obj' | 'string' | 'compact_obj' | 'full_obj' = 'wrapped_obj',
): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  const serialized = serializeLivingTownMemoirs(town);
  if (format === 'string') {
    s.livingExpansion.townMemoirs = serialized;
  } else if (format === 'compact_obj') {
    s.livingExpansion.townMemoirs = JSON.parse(serialized);
  } else if (format === 'full_obj') {
    s.livingExpansion.townMemoirs = town;
  } else {
    s.livingExpansion.townMemoirs = {
      v: LIVING_TOWN_MEMOIRS_SAVE_VERSION,
      d: Math.max(1, Math.floor(town.day)),
      p: JSON.parse(serialized),
    };
  }
}

function readTownMemoirsFromState(s: GeoFestivalExpandedState): LivingTownMemoirsState {
  const raw = s.livingExpansion?.townMemoirs ?? s.wave53TownMemoirs;
  if (!raw) return createLivingTownMemoirsState(5302, s.day, s.season);
  if (typeof raw === 'string') return deserializeLivingTownMemoirs(raw);
  if (typeof raw === 'object' && !Array.isArray(raw)) {
    const obj = raw as Record<string, unknown>;
    if ('p' in obj && obj.p !== undefined) {
      return deserializeLivingTownMemoirs(
        typeof obj.p === 'string' ? obj.p : JSON.stringify(obj.p),
      );
    }
    if (Array.isArray(obj.st)) {
      return deserializeLivingTownMemoirs(JSON.stringify(obj));
    }
    if (Array.isArray(obj.livingMemoirs)) {
      return obj as unknown as LivingTownMemoirsState;
    }
  }
  return createLivingTownMemoirsState(5302, s.day, s.season);
}

function makeSeededGeopolitics(
  day = 16,
  opts: {
    withUltimatum?: boolean;
    ultimatumDaysLeft?: number;
    ultimatumEmpire?: RivalEmpireId;
    withHostileOnly?: boolean;
    withMissionary?: boolean;
    missionaryIntensity?: 1 | 2 | 3;
    missionaryEmpire?: RivalEmpireId;
    withCounterPact?: boolean;
    coalitionThreat?: number;
  } = {},
): RivalGeopoliticsState {
  const geo = createRivalGeopoliticsState(5304, day);
  if (opts.withUltimatum) {
    const empId = opts.ultimatumEmpire ?? 'iron_crown_dominion';
    const emp = geo.empires.find(e => e.id === empId)!;
    emp.relation = -55;
    emp.stance = 'crusade';
    const daysLeft = opts.ultimatumDaysLeft ?? 1;
    const deadlineDay = day + daysLeft;
    emp.crusadeActiveUntilDay = deadlineDay;
    geo.activeUltimatums.push({
      id: 'ult-1',
      empireId: emp.id,
      empireName: emp.name,
      ethos: emp.ethos,
      ethosLabel: emp.ethosLabel,
      issuedDay: Math.max(1, deadlineDay - 3),
      deadlineDay,
      reason: 'Demands tribute to curb your expanding frontier dominion.',
      reasonIndex: 0,
      tributeCost: { silver: 185, steel: 60, meal: 18 },
      summitCost: {
        silver: 145 + emp.territoryCount * 15,
        meal: 22 + emp.territoryCount * 2,
      },
      projectedRaidStrength: 78,
      projectedRaiderMultiplier: 1.42,
      valorPrestigeOnSurvival: 50,
    });
    geo.coalitionThreat = opts.coalitionThreat ?? 42;
  } else if (opts.withHostileOnly) {
    const emp = geo.empires.find(e => e.id === 'cyber_archon_cult')!;
    emp.relation = -48;
    emp.stance = 'hostile';
    geo.coalitionThreat = opts.coalitionThreat ?? 15;
  }
  if (opts.withMissionary) {
    const empId = opts.missionaryEmpire ?? 'solstice_synod';
    const emp = geo.empires.find(e => e.id === empId)!;
    const intensity = opts.missionaryIntensity ?? 1;
    geo.activeMissionaries.push({
      id: 'mis-1',
      empireId: emp.id,
      empireName: emp.name,
      ethos: emp.ethos,
      ethosLabel: emp.ethosLabel,
      doctrineTheme: 'Solar Orthodoxy vs Colony Tolerance',
      themeIndex: 1,
      arrivedDay: day,
      expiresDay: day + 4,
      intensity,
      counterCost: {
        silver: 45 + intensity * 20,
        books: intensity,
      },
    });
  }
  if (opts.withCounterPact) {
    const pactPool = createGeopoliticsSupplyPool({ silver: 400, steel: 200, meal: 80, books: 5 });
    forgeCounterCoalition(geo, 'ashen_freehold', pactPool, day);
  }
  if (opts.coalitionThreat !== undefined && !opts.withUltimatum && !opts.withHostileOnly) {
    geo.coalitionThreat = opts.coalitionThreat;
  }
  return geo;
}

function makeSeededTownMemoirs(
  day = 16,
  season: SeasonType = 'summer',
  opts: { withActiveFestival?: boolean; withMemoirs?: boolean } = {},
): LivingTownMemoirsState {
  const town = createLivingTownMemoirsState(5305, day, season);
  if (opts.withMemoirs) {
    recordColonistMemoirMilestone(
      town,
      'p_1',
      'Elena Vance',
      'arrival',
      'Landed with the original frontier crew.',
      1,
    );
    recordColonistMemoirMilestone(
      town,
      'p_2',
      'Marcus Hale',
      'battle_valor',
      'Held the eastern barricade during a midnight raid.',
      9,
    );
  }
  if (opts.withActiveFestival) {
    const festId =
      season === 'spring'
        ? 'spring_blossom_fair'
        : season === 'summer'
          ? 'midsummer_harvest_revel'
          : season === 'autumn'
            ? 'autumn_lantern_parade'
            : 'winter_hearth_solstice';
    hostTownFestival(
      town,
      festId,
      createTownFestivalSupplyPool({ meal: 100, wood: 200, silver: 200 }),
      {
        day,
        season,
        participants: ['Elena Vance', 'Marcus Hale', 'Sera Lin', 'Toby Reed'],
        colonyPopulation: 4,
      },
    );
  }
  return town;
}

function makeWave53Colony(
  seed = 530401,
  opts: {
    day?: number;
    season?: SeasonType;
    adults?: number;
    mood?: number;
    wood?: number;
    steel?: number;
    meal?: number;
    silver?: number;
    raw_food?: number;
    enableAutopilot?: boolean;
    bareEarly?: boolean;
  } = {},
): GeoFestivalExpandedState {
  const s = runWithClock({ rng: seed, sequence: 153000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 53 Frontier ${seed}`,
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
  ) as GeoFestivalExpandedState;

  const targetAdults = opts.adults ?? 4;
  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, targetAdults);
  while (crew.length < targetAdults) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(28 + crew.length, 21, crew.length, 'rifle', used));
  }
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 14);

  const moodVal = opts.mood ?? 76;
  for (let i = 0; i < crew.length; i++) {
    crew[i].x = lx - 3 + (i % 5);
    crew[i].y = ly + 3 + Math.floor(i / 5);
    crew[i].weapon = 'rifle';
    crew[i].age = 26 + i;
    crew[i].isYouth = false;
    crew[i].hp = crew[i].maxHp;
    crew[i].food = 90;
    crew[i].rest = 90;
    crew[i].joy = 78;
    crew[i].mood = moodVal;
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
  s.season = opts.season ?? 'summer';
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = undefined;
  s.shipLaunch = { ...s.shipLaunch, active: false };
  s.resources.wood = opts.wood ?? 220;
  s.resources.steel = opts.steel ?? 140;
  s.resources.stone = 80;
  s.resources.raw_food = opts.raw_food ?? 50;
  s.resources.meal = opts.meal ?? 60;
  s.resources.silver = opts.silver ?? 300;
  s.resources.medicine = 10;
  s.resources.component = 10;
  s.resources.chemfuel = 20;

  if (!opts.bareEarly) {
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

export async function runWave53LlmGeoFestivalTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave53LlmGeoFestival]: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Static Architecture, Purity & Guardrail Audit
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
    path.resolve(process.cwd(), 'tests/wave53LlmGeoFestival.test.ts'),
    'utf8',
  );

  const mathRandomRe = new RegExp('Math\\.' + 'random\\s*\\(');
  const bridgeImportRe = new RegExp('import[^;]*liveRuntime' + 'Bridge');

  assert(
    adviserSrc.includes("from '../systems/rivalGeopolitics'") &&
      adviserSrc.includes("from '../systems/livingTownMemoirs'"),
    'adviser.ts imports directly from ../systems/rivalGeopolitics & ../systems/livingTownMemoirs',
  );
  assert(
    autoIndustrySrc.includes("from './systems/rivalGeopolitics'") &&
      autoIndustrySrc.includes("from './systems/livingTownMemoirs'"),
    'autoIndustry.ts imports directly from ./systems/rivalGeopolitics & ./systems/livingTownMemoirs',
  );
  assert(!bridgeImportRe.test(adviserSrc), 'adviser.ts has ZERO liveRuntimeBridge imports');
  assert(!bridgeImportRe.test(autoIndustrySrc), 'autoIndustry.ts has ZERO liveRuntimeBridge imports');
  assert(!mathRandomRe.test(adviserSrc), 'adviser.ts has ZERO non-seeded RNG calls');
  assert(!mathRandomRe.test(autoIndustrySrc), 'autoIndustry.ts has ZERO non-seeded RNG calls');
  assert(!mathRandomRe.test(testSrc), 'wave53LlmGeoFestival.test.ts has ZERO non-seeded RNG calls');
  assert(
    !testSrc.includes('fileURLTo' + 'Path('),
    'wave53LlmGeoFestival.test.ts avoids fileURLToPath',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('convene_peace_summit') &&
      ALLOWED_LEADER_VOTE_KEYS.has('counter_crusade_envoy') &&
      ALLOWED_LEADER_VOTE_KEYS.has('host_town_festival'),
    'ALLOWED_LEADER_VOTE_KEYS includes all 3 Wave 53 Leader-only directives',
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

  // =========================================================================
  // 2. Read-Only Telemetry (geopolitics & festival) + <=1600 / <=1650 Budgets
  // =========================================================================
  // 2A. Day 1-7 strictly omits BOTH civ.geopolitics and civ.festival even if seeded
  const day7 = makeWave53Colony(530410, { day: 7, bareEarly: true });
  seedGeopoliticsOnState(day7, makeSeededGeopolitics(7, { withUltimatum: true, withMissionary: true }));
  seedTownMemoirsOnState(day7, makeSeededTownMemoirs(7, 'summer', { withActiveFestival: true, withMemoirs: true }));
  const day7Before = JSON.stringify(day7);
  const day7Brief = buildColonyBrief(day7);
  const day7Json = JSON.stringify(day7Brief);
  assert(day7Brief.civ.geopolitics === undefined, 'Day 1-7 strictly omits civ.geopolitics');
  assert(day7Brief.civ.festival === undefined, 'Day 1-7 strictly omits civ.festival');
  assert(day7Json.length <= 1600, `Day 7 brief stays <= 1600 chars (got ${day7Json.length})`);
  assert(day7Before === JSON.stringify(day7), 'Suite 108: Day 7 brief causes ZERO state mutation');
  for (const p of day7.pawns) {
    assert(!day7Json.includes(p.name), `Zero PII: Day 7 brief never leaks colonist name "${p.name}"`);
  }

  // 2B. Day 8-13 omits civ.geopolitics, omits all-zero civ.festival, surfaces active civ.festival
  const day10Zero = makeWave53Colony(530411, { day: 10, bareEarly: true });
  seedGeopoliticsOnState(day10Zero, makeSeededGeopolitics(10, { withUltimatum: true }));
  seedTownMemoirsOnState(day10Zero, createLivingTownMemoirsState(5305, 10, 'summer'));
  const day10ZeroBrief = buildColonyBrief(day10Zero);
  assert(day10ZeroBrief.civ.geopolitics === undefined, 'Day 10 strictly omits civ.geopolitics');
  assert(day10ZeroBrief.civ.festival === undefined, 'Day 10 omits all-zero civ.festival');
  assert(
    JSON.stringify(day10ZeroBrief).length <= 1600,
    `Day 10 all-zero brief stays <= 1600 chars (got ${JSON.stringify(day10ZeroBrief).length})`,
  );

  const day10Fest = makeWave53Colony(530412, { day: 10, bareEarly: true });
  seedTownMemoirsOnState(
    day10Fest,
    makeSeededTownMemoirs(10, 'summer', { withActiveFestival: true, withMemoirs: true }),
  );
  const day10FestBefore = JSON.stringify(day10Fest);
  const day10FestCtx = adviserContext(day10Fest);
  assert(day10FestBefore === JSON.stringify(day10Fest), 'Suite 108: Day 10 festival decode causes ZERO mutation');
  assert(
    day10FestCtx.festival?.active === true &&
      (day10FestCtx.festival?.moodAura ?? 0) >= 6 &&
      day10FestCtx.festival?.memoirs === 2,
    `Day 10 active festival telemetry surfaces exact fields (${JSON.stringify(day10FestCtx.festival)})`,
  );

  // 2C. Day 14+ omits all-zero geopolitics & decodes all 4 wire formats cleanly with zero mutation
  const day14Bare = makeWave53Colony(530413, { day: 14, bareEarly: true });
  seedGeopoliticsOnState(day14Bare, createRivalGeopoliticsState(5301, 14));
  const day14BareCtx = adviserContext(day14Bare);
  assert(day14BareCtx.geopolitics === undefined, 'Day 14 all-zero geopolitics state is omitted');

  const richGeo = makeSeededGeopolitics(16, {
    withUltimatum: true,
    ultimatumDaysLeft: 1,
    withMissionary: true,
    withCounterPact: true,
    coalitionThreat: 44,
  });
  const richTown = makeSeededTownMemoirs(16, 'summer', { withActiveFestival: true, withMemoirs: true });
  for (const fmt of ['wrapped_obj', 'string', 'compact_obj', 'full_obj'] as const) {
    const st = makeWave53Colony(530414, { day: 16 });
    seedGeopoliticsOnState(st, richGeo, fmt);
    seedTownMemoirsOnState(st, richTown, fmt);
    const snap = JSON.stringify(st);
    const ctx = adviserContext(st);
    assert(snap === JSON.stringify(st), `Suite 108: read-only decode (${fmt}) performs ZERO mutation`);
    assert(
      ctx.geopolitics?.ultimatums === 1 &&
        ctx.geopolitics?.missionaries === 1 &&
        ctx.geopolitics?.coalitionThreat > 0 &&
        ctx.geopolitics?.pacts === 1,
      `Wire format "${fmt}" decodes exact civ.geopolitics (${JSON.stringify(ctx.geopolitics)})`,
    );
    assert(
      ctx.festival?.active === true &&
        ctx.festival?.moodAura >= 6 &&
        ctx.festival?.memoirs === 2,
      `Wire format "${fmt}" decodes exact civ.festival (${JSON.stringify(ctx.festival)})`,
    );
  }

  // 2D. Max-Stress Colony Brief <= 1650 chars, zero mutation, zero secret/PII leak
  const stressSecret = 'sk-proj-Wave53SecretGeoFestivalToken774411';
  const stress = makeWave53Colony(530415, { day: 24, wood: 400, steel: 360, meal: 90, silver: 500 });
  stress.colonyName = `Citadel ${stressSecret}`;
  seedGeopoliticsOnState(stress, richGeo, 'wrapped_obj');
  seedTownMemoirsOnState(stress, richTown, 'wrapped_obj');

  const stressOff: OffworldMigrationState = createOffworldMigrationState(5304, 12);
  foundDaughterColony(stressOff, {
    day: 12,
    specialization: 'mining_outpost',
    founders: [{ id: 'p_f1', name: 'Rowan Vance', isAdult: true }],
    supplies: createColonySupplyPool({ wood: 500, steel: 300, meal: 100, silver: 500 }),
  });
  stepOffworldMigrationDaily(stressOff, { day: 24, forceRaidColonyId: stressOff.daughterColonies[0].id });
  stress.livingExpansion!.offworld = {
    v: OFFWORLD_MIGRATION_SAVE_VERSION,
    d: 24,
    p: JSON.parse(serializeOffworldMigration(stressOff)),
  };

  const stressAlien: AlienTechAscensionState = createAlienTechAscensionState(5304, 24);
  stressAlien.builtTransports.xeno_drive_gravship = 1;
  stressAlien.unlockedTechs.push('phase_lance_rifle', 'xeno_drive_gravship');
  const alienWrap = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: 24,
    p: JSON.parse(serializeAlienTechAscension(stressAlien)),
  };
  stress.livingExpansion!.alienAscension = alienWrap;
  stress.wave46AlienAscension = alienWrap;

  const lx = stress.landing?.x ?? 24;
  const ly = stress.landing?.y ?? 24;
  placeStructure(stress, lx + 1, ly + 1, 'xeno_forge');
  placeStructure(stress, lx + 2, ly + 1, 'zero_point_gen');
  placeStructure(stress, lx + 3, ly + 1, 'school_desk');
  markGridDirty(stress);

  registerAutonomousCity(stress, {
    cityId: 'echo_w53_city_1',
    cityName: 'Dawnwatch',
    factionId: 'traders',
    leader: {
      id: 'off_w53_1',
      name: 'Mayor Lin',
      title: 'mayor',
      trait: 'mercantile',
      approval: 86,
      tenureDays: 14,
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
  const w31Horses = spawnWildHorses([], 24, 5304, 2);
  const w31Gov = { ...createInitialGovernmentState({ lastStepDay: 24 }), dictatorshipDrift: 38 };
  const w31Pets = createMayorPetsCivState();
  w31Pets.pets = adoptCompanionPet(w31Pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stress.pawns[0].id,
    bondedMasterName: stress.pawns[0].name,
    day: 24,
    seed: 5304,
  }).pets;
  attachWave31AdviserState(stress, {
    horses: w31Horses,
    norland: w31Court,
    government: w31Gov,
    mayorPets: w31Pets,
  });

  const w33 = createInitialEmergentSandboxState(5304);
  w33.aiSchism.stage = 'civic_proposal';
  w33.blackMarket.smugglingHeat = 24;
  buildForbiddenInvention(w33, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(w33, {
    id: 'nem-w53',
    name: 'Exile Vane',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(w33, nem.returnDay);
  attachWave33EmergentState(stress, w33);

  let w35 = createInitialFederationState({
    seed: 5304,
    day: 24,
    charterName: 'Frontier Pact',
    homeName: 'Home',
    homePopulation: 6,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  w35 = addFederationMember(w35, {
    id: 'outpost_delta',
    name: 'Outpost Delta',
    population: 5,
    garrisonPower: 50,
    loyalty: 40,
  }).state;
  attachWave35FederationState(stress, w35);

  let w38Orb = createInitialCommsOrbitalPodsState({ seed: 5304, day: 24 });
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

  let w38Anom = createInitialAnomalyOdysseyState({ seed: 5304, day: 24 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500 };
  w38Anom = awakenVoidMonolith(w38Anom, { day: 24, resources: anomPool }).state;
  w38Anom = buildContainmentCell(w38Anom, { x: 12, y: 12, resources: anomPool }).state;
  w38Anom = captureAnomalyEntity(w38Anom, { entityId: 'sightstealer', cellId: w38Anom.cells[0].id, day: 24, resources: anomPool }).state;
  w38Anom = installOrUpgradeGravshipModule(w38Anom, { moduleId: 'gravcore', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  w38Anom = installOrUpgradeGravshipModule(w38Anom, { moduleId: 'thrusters', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  w38Anom = refuelGravship(w38Anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stress, w38Anom);
  attachWave40HelperMechs(stress, [{ id: 'mech_1', kind: 'agrihand', active: true, builtDay: 18 }]);

  const w41 = createInitialStrategicSiegeState(5304, 24);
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
  const stressJson = JSON.stringify(stressBrief);
  assert(
    stressJson.length <= 1650,
    `Max-stress brief strictly <= 1650 chars (got ${stressJson.length})`,
  );
  assert(stressBefore === JSON.stringify(stress), 'Suite 108: max-stress brief causes ZERO mutation');
  assert(!stressJson.includes(stressSecret), 'Zero secret leak in max-stress brief');
  for (const p of stress.pawns) {
    assert(!stressJson.includes(p.name), `Zero PII: max-stress brief omits "${p.name}"`);
  }

  // 2E. Prompt sanitization clamps poisoned geopolitics/festival & leaderInstructions documents all 3 directives
  const poisonedBrief = briefFor(stress);
  const poisonedCiv = {
    ...adviserContext(stress),
    geopolitics: { ultimatums: 99, missionaries: 99, coalitionThreat: 999, pacts: 42 },
    festival: { active: true, moodAura: 99, memoirs: 999 },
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
      return JSON.stringify({ choice: 0, reason: 'Steady frontier diplomacy and town spirit review.' });
    },
  );
  const parsedPrompt = JSON.parse(capturedPrompt);
  assert(
    parsedPrompt.civ.geopolitics?.ultimatums === 2 &&
      parsedPrompt.civ.geopolitics?.missionaries === 2 &&
      parsedPrompt.civ.geopolitics?.coalitionThreat === 100 &&
      parsedPrompt.civ.geopolitics?.pacts === 5,
    `sanitizeCivContextForPrompt clamps civ.geopolitics cleanly (${JSON.stringify(parsedPrompt.civ.geopolitics)})`,
  );
  assert(
    parsedPrompt.civ.festival?.active === true &&
      parsedPrompt.civ.festival?.moodAura === MAX_FESTIVAL_MORALE_BOOST &&
      parsedPrompt.civ.festival?.memoirs === 28,
    `sanitizeCivContextForPrompt clamps civ.festival cleanly (${JSON.stringify(parsedPrompt.civ.festival)})`,
  );
  assert(
    capturedInstructions.includes('"convene_peace_summit"') &&
      capturedInstructions.includes('"counter_crusade_envoy"') &&
      capturedInstructions.includes('"host_town_festival"'),
    'leaderInstructions documents all 3 Wave 53 Leader directives',
  );

  // =========================================================================
  // 3. Strict parseLeaderDirectives Validation (All 3 Wave 53 Directives)
  // =========================================================================
  assert(
    parseLeaderDirectives({ convene_peace_summit: true })?.convene_peace_summit === true,
    'parseLeaderDirectives accepts convene_peace_summit: true',
  );
  assert(
    parseLeaderDirectives({ convene_peace_summit: 'iron_crown_dominion' })?.convene_peace_summit ===
      'iron_crown_dominion',
    'parseLeaderDirectives accepts valid RivalEmpireId string for convene_peace_summit',
  );
  assert(
    typeof parseLeaderDirectives({ convene_peace_summit: { empireId: 'cyber_archon_cult' } })
      ?.convene_peace_summit === 'object',
    'parseLeaderDirectives accepts valid { empireId } object for convene_peace_summit',
  );
  assert(
    parseLeaderDirectives({ convene_peace_summit: 'unknown_empire' }) === undefined &&
      parseLeaderDirectives({ convene_peace_summit: false }) === undefined &&
      parseLeaderDirectives({ convene_peace_summit: { empireId: 'iron_crown_dominion', extra: 1 } }) ===
        undefined,
    'parseLeaderDirectives safely ignores invalid convene_peace_summit payloads',
  );

  assert(
    parseLeaderDirectives({ counter_crusade_envoy: true })?.counter_crusade_envoy === true &&
      parseLeaderDirectives({ counter_crusade_envoy: 'missionary' })?.counter_crusade_envoy ===
        'missionary' &&
      parseLeaderDirectives({ counter_crusade_envoy: 'coalition' })?.counter_crusade_envoy ===
        'coalition' &&
      parseLeaderDirectives({ counter_crusade_envoy: 'ashen_freehold' })?.counter_crusade_envoy ===
        'ashen_freehold',
    'parseLeaderDirectives accepts valid counter_crusade_envoy booleans, modes, and empire IDs',
  );
  const parsedEnvoyObj = parseLeaderDirectives({
    counter_crusade_envoy: {
      mode: 'missionary',
      empireId: 'solstice_synod',
      approach: 'tolerate_integrate',
    },
  });
  assert(
    typeof parsedEnvoyObj?.counter_crusade_envoy === 'object' &&
      parsedEnvoyObj.counter_crusade_envoy.approach === 'tolerate_integrate',
    'parseLeaderDirectives accepts valid counter_crusade_envoy object',
  );
  assert(
    parseLeaderDirectives({ counter_crusade_envoy: { mode: 'hack' } }) === undefined &&
      parseLeaderDirectives({ counter_crusade_envoy: '<script>1</script>' }) === undefined &&
      parseLeaderDirectives({ counter_crusade_envoy: false }) === undefined,
    'parseLeaderDirectives safely ignores invalid/HTML counter_crusade_envoy payloads',
  );

  assert(
    parseLeaderDirectives({ host_town_festival: true })?.host_town_festival === true &&
      parseLeaderDirectives({ host_town_festival: 'autumn_lantern_parade' })?.host_town_festival ===
        'autumn_lantern_parade' &&
      typeof parseLeaderDirectives({ host_town_festival: { festivalId: 'grand_wedding_banquet' } })
        ?.host_town_festival === 'object',
    'parseLeaderDirectives accepts valid host_town_festival payloads',
  );
  assert(
    parseLeaderDirectives({ host_town_festival: 'not_a_festival' }) === undefined &&
      parseLeaderDirectives({ host_town_festival: false }) === undefined &&
      parseLeaderDirectives({ host_town_festival: { festivalId: 'spring_blossom_fair', bad: 1 } }) ===
        undefined,
    'parseLeaderDirectives safely ignores invalid host_town_festival payloads',
  );

  // =========================================================================
  // 4. Leader Directive 1: convene_peace_summit (Paid, Zero-Freebie, Atomic Rollback)
  // =========================================================================
  // 4A. Reject Day < 14
  const earlySummit = makeWave53Colony(530420, {
    day: LEADER_PEACE_SUMMIT_MIN_DAY - 1,
    silver: 300,
    meal: 60,
  });
  seedGeopoliticsOnState(earlySummit, makeSeededGeopolitics(13, { withUltimatum: true }));
  const rEarlySummit = applyCivDirectives(earlySummit, { convene_peace_summit: true });
  assert(
    rEarlySummit.rejected.length > 0 &&
      !rEarlySummit.peaceSummitConvened &&
      earlySummit.resources.silver === 300 &&
      earlySummit.resources.meal === 60 &&
      readGeopoliticsFromState(earlySummit).activeUltimatums.length === 1,
    'Leader convene_peace_summit rejects Day 13 with 0 deduction & ultimatum intact',
  );

  // 4B. Reject when no active ultimatum or hostile empire exists
  const peacefulSummit = makeWave53Colony(530421, { day: 16, silver: 300, meal: 60 });
  seedGeopoliticsOnState(peacefulSummit, createRivalGeopoliticsState(5304, 16));
  const rPeaceful = applyCivDirectives(peacefulSummit, { convene_peace_summit: true });
  assert(
    rPeaceful.rejected.length > 0 &&
      !rPeaceful.peaceSummitConvened &&
      peacefulSummit.resources.silver === 300 &&
      peacefulSummit.resources.meal === 60,
    'Leader convene_peace_summit rejects when no ultimatum or hostile rival exists (0 deduction)',
  );

  // 4C. Reject safe reserve shortfalls (silver < 90, meal < 18)
  for (const sf of [
    { name: 'silver', silver: LEADER_PEACE_SUMMIT_MIN_SILVER - 1, meal: 40 },
    { name: 'meal', silver: 250, meal: LEADER_PEACE_SUMMIT_MIN_MEAL - 1 },
  ]) {
    const st = makeWave53Colony(530422, { day: 16, silver: sf.silver, meal: sf.meal });
    seedGeopoliticsOnState(st, makeSeededGeopolitics(16, { withUltimatum: true }));
    const r = applyCivDirectives(st, { convene_peace_summit: true });
    assert(
      r.rejected.length > 0 &&
        !r.peaceSummitConvened &&
        st.resources.silver === sf.silver &&
        st.resources.meal === sf.meal &&
        readGeopoliticsFromState(st).activeUltimatums.length === 1,
      `Leader convene_peace_summit rejects ${sf.name} reserve shortfall with 0 deduction`,
    );
  }

  // 4D. Atomic rollback when reserves pass 90/18 floor but fall short of actual ultimatum summitCost (190 Silver / 28 Meal)
  const summitCostShort = makeWave53Colony(530423, { day: 16, silver: 110, meal: 22 });
  const shortGeo = makeSeededGeopolitics(16, { withUltimatum: true });
  const actualSummitCost = computePeaceSummitCost(shortGeo, 'iron_crown_dominion');
  assert(
    (actualSummitCost.silver ?? 0) > 110,
    `Ultimatum summit silver cost (${actualSummitCost.silver}) > 110`,
  );
  seedGeopoliticsOnState(summitCostShort, shortGeo);
  const rSummitShort = applyCivDirectives(summitCostShort, { convene_peace_summit: true });
  assert(
    rSummitShort.rejected.length > 0 &&
      !rSummitShort.peaceSummitConvened &&
      summitCostShort.resources.silver === 110 &&
      summitCostShort.resources.meal === 22 &&
      readGeopoliticsFromState(summitCostShort).activeUltimatums.length === 1,
    'Leader convene_peace_summit atomically rolls back actual summitCost shortfall',
  );

  // 4E. Funded Peace Summit succeeds with exact debits, clears ultimatum, persists { v: 1, d, p }, plain English
  const summitFunded = makeWave53Colony(530424, { day: 16, silver: 300, meal: 60 });
  const ultGeo = makeSeededGeopolitics(16, { withUltimatum: true });
  const expectedUltCost = computePeaceSummitCost(ultGeo, 'iron_crown_dominion');
  seedGeopoliticsOnState(summitFunded, ultGeo);
  const rSummitOk = applyCivDirectives(summitFunded, { convene_peace_summit: true });
  assert(
    Boolean(rSummitOk.peaceSummitConvened) && rSummitOk.rejected.length === 0,
    `Leader convene_peace_summit succeeds (${JSON.stringify(rSummitOk)})`,
  );
  assert(
    summitFunded.resources.silver === 300 - (expectedUltCost.silver ?? 0) &&
      summitFunded.resources.meal === 60 - (expectedUltCost.meal ?? 0),
    'Leader convene_peace_summit deducts exact real Silver & Meals',
  );
  const postSummitGeo = readGeopoliticsFromState(summitFunded);
  const postSummitEnv = summitFunded.livingExpansion?.rivalGeopolitics as Record<string, unknown>;
  assert(
    postSummitGeo.activeUltimatums.length === 0 &&
      postSummitGeo.totalSummitsConvened === 1 &&
      postSummitEnv?.v === RIVAL_GEOPOLITICS_SAVE_VERSION &&
      typeof postSummitEnv?.d === 'number' &&
      typeof postSummitEnv?.p === 'object',
    'Leader convene_peace_summit clears ultimatum and persists compact { v: 1, d, p }',
  );
  assert(
    new TextEncoder().encode(JSON.stringify(postSummitEnv)).length < 1400,
    'Persisted livingExpansion.rivalGeopolitics stays < 1.4 KB',
  );
  assert(
    !RAW_SNAKE_CASE_RE.test(rSummitOk.peaceSummitConvened!),
    `Peace Summit outcome is plain English (got "${rSummitOk.peaceSummitConvened}")`,
  );

  // 4F. Funded Peace Summit against a hostile empire (without ultimatum) also succeeds
  const hostileSummit = makeWave53Colony(530425, { day: 16, silver: 260, meal: 50 });
  const hostileGeo = makeSeededGeopolitics(16, { withHostileOnly: true });
  const hostileCost = computePeaceSummitCost(hostileGeo, 'cyber_archon_cult');
  seedGeopoliticsOnState(hostileSummit, hostileGeo);
  const rHostileOk = applyCivDirectives(hostileSummit, { convene_peace_summit: 'cyber_archon_cult' });
  assert(
    Boolean(rHostileOk.peaceSummitConvened) &&
      hostileSummit.resources.silver === 260 - (hostileCost.silver ?? 0) &&
      hostileSummit.resources.meal === 50 - (hostileCost.meal ?? 0),
    'Leader convene_peace_summit pacifies hostile Rival Empire with exact real deductions',
  );

  // =========================================================================
  // 5. Leader Directive 2: counter_crusade_envoy (Missionary + Counter-Coalition)
  // =========================================================================
  // 5A. Reject Day < 14
  const earlyEnvoy = makeWave53Colony(530430, {
    day: LEADER_COUNTER_ENVOY_MIN_DAY - 1,
    silver: 250,
    steel: 120,
    wood: 100,
  });
  seedGeopoliticsOnState(earlyEnvoy, makeSeededGeopolitics(13, { withMissionary: true }));
  const rEarlyEnvoy = applyCivDirectives(earlyEnvoy, { counter_crusade_envoy: true });
  assert(
    rEarlyEnvoy.rejected.length > 0 &&
      !rEarlyEnvoy.counterEnvoyDispatched &&
      earlyEnvoy.resources.silver === 250 &&
      earlyEnvoy.resources.steel === 120,
    'Leader counter_crusade_envoy rejects Day 13 with 0 deduction',
  );

  // 5B. Reject safe reserve shortfalls (silver < 75, steel < 40)
  for (const sf of [
    { name: 'silver', silver: LEADER_COUNTER_ENVOY_MIN_SILVER - 1, steel: 100 },
    { name: 'steel', silver: 200, steel: LEADER_COUNTER_ENVOY_MIN_STEEL - 1 },
  ]) {
    const st = makeWave53Colony(530431, { day: 16, silver: sf.silver, steel: sf.steel, wood: 100 });
    seedGeopoliticsOnState(st, makeSeededGeopolitics(16, { withMissionary: true }));
    const r = applyCivDirectives(st, { counter_crusade_envoy: true });
    assert(
      r.rejected.length > 0 &&
        !r.counterEnvoyDispatched &&
        st.resources.silver === sf.silver &&
        st.resources.steel === sf.steel &&
        st.resources.wood === 100,
      `Leader counter_crusade_envoy rejects ${sf.name} reserve shortfall with 0 deduction`,
    );
  }

  // 5C. Atomic rollback on actual missionary Silver shortfall (intensity 2 = 85 Silver vs 78 Silver) & Book Wood shortfall
  const misSilverShort = makeWave53Colony(530432, { day: 16, silver: 78, steel: 60, wood: 100 });
  seedGeopoliticsOnState(
    misSilverShort,
    makeSeededGeopolitics(16, { withMissionary: true, missionaryIntensity: 2 }),
  );
  const rMisSilverShort = applyCivDirectives(misSilverShort, { counter_crusade_envoy: true });
  assert(
    rMisSilverShort.rejected.length > 0 &&
      !rMisSilverShort.counterEnvoyDispatched &&
      misSilverShort.resources.silver === 78 &&
      misSilverShort.resources.wood === 100 &&
      readGeopoliticsFromState(misSilverShort).activeMissionaries.length === 1,
    'Leader counter_crusade_envoy atomically rolls back intensity-2 missionary Silver shortfall',
  );

  const misBookShort = makeWave53Colony(530433, { day: 16, silver: 150, steel: 60, wood: 5 });
  seedGeopoliticsOnState(
    misBookShort,
    makeSeededGeopolitics(16, { withMissionary: true, missionaryIntensity: 1 }),
  );
  const rMisBookShort = applyCivDirectives(misBookShort, { counter_crusade_envoy: true });
  assert(
    rMisBookShort.rejected.length > 0 &&
      !rMisBookShort.counterEnvoyDispatched &&
      misBookShort.resources.silver === 150 &&
      misBookShort.resources.wood === 5 &&
      readGeopoliticsFromState(misBookShort).activeMissionaries.length === 1,
    'Leader counter_crusade_envoy atomically rolls back Book Wood shortfall with 0 deduction',
  );

  // 5D. Funded missionary counter-debate succeeds with exact Silver + Book Wood debit & clears wave
  const misFunded = makeWave53Colony(530434, { day: 16, silver: 150, steel: 80, wood: 100 });
  seedGeopoliticsOnState(
    misFunded,
    makeSeededGeopolitics(16, { withMissionary: true, missionaryIntensity: 2 }),
  );
  const rMisOk = applyCivDirectives(misFunded, { counter_crusade_envoy: true });
  assert(
    Boolean(rMisOk.counterEnvoyDispatched) &&
      rMisOk.rejected.length === 0 &&
      misFunded.resources.silver === 150 - 85 &&
      misFunded.resources.wood === 100 - 2 * LEADER_COUNTER_BOOK_WOOD_COST &&
      readGeopoliticsFromState(misFunded).activeMissionaries.length === 0 &&
      readGeopoliticsFromState(misFunded).totalMissionariesResolved === 1,
    `Leader counter_crusade_envoy resolves missionary wave with exact debits (${JSON.stringify(rMisOk)})`,
  );
  assert(
    !RAW_SNAKE_CASE_RE.test(rMisOk.counterEnvoyDispatched!),
    `Missionary envoy outcome is plain English (got "${rMisOk.counterEnvoyDispatched}")`,
  );

  // 5E. Counter-Coalition Pact atomic rollback on cost shortfall (100 Silver / 50 Steel vs 146 Silver / 65 Steel) & funded success
  const coalShort = makeWave53Colony(530435, { day: 16, silver: 100, steel: 50, wood: 100 });
  seedGeopoliticsOnState(coalShort, createRivalGeopoliticsState(5304, 16));
  const rCoalShort = applyCivDirectives(coalShort, { counter_crusade_envoy: true });
  assert(
    rCoalShort.rejected.length > 0 &&
      !rCoalShort.counterEnvoyDispatched &&
      coalShort.resources.silver === 100 &&
      coalShort.resources.steel === 50 &&
      readGeopoliticsFromState(coalShort).blocs.length === 0,
    'Leader counter_crusade_envoy atomically rolls back Counter-Coalition cost shortfall',
  );

  const coalFunded = makeWave53Colony(530436, { day: 16, silver: 240, steel: 120, wood: 100 });
  const coalGeo = createRivalGeopoliticsState(5304, 16);
  const ashenEmp = coalGeo.empires.find(e => e.id === 'ashen_freehold')!;
  const coalCost = computeCounterCoalitionCost(ashenEmp);
  seedGeopoliticsOnState(coalFunded, coalGeo);
  const rCoalOk = applyCivDirectives(coalFunded, { counter_crusade_envoy: true });
  assert(
    Boolean(rCoalOk.counterEnvoyDispatched) &&
      rCoalOk.rejected.length === 0 &&
      coalFunded.resources.silver === 240 - (coalCost.silver ?? 0) &&
      coalFunded.resources.steel === 120 - (coalCost.steel ?? 0),
    `Leader counter_crusade_envoy forges Counter-Coalition Pact with exact real debits (${JSON.stringify(rCoalOk)})`,
  );
  const postCoalGeo = readGeopoliticsFromState(coalFunded);
  assert(
    postCoalGeo.blocs.some(
      b => b.id === COUNTER_COALITION_BLOC_ID && b.memberIds.includes('ashen_freehold'),
    ) && postCoalGeo.counterCoalitionDeterrence > 0,
    'Counter-Coalition Pact persisted cleanly with positive deterrence',
  );
  assert(
    !RAW_SNAKE_CASE_RE.test(rCoalOk.counterEnvoyDispatched!),
    `Counter-Coalition outcome is plain English (got "${rCoalOk.counterEnvoyDispatched}")`,
  );

  // =========================================================================
  // 6. Leader Directive 3: host_town_festival (Paid, Zero-Freebie, Atomic Rollback)
  // =========================================================================
  // 6A. Reject Day < 8
  const earlyFest = makeWave53Colony(530440, {
    day: LEADER_TOWN_FESTIVAL_MIN_DAY - 1,
    meal: 50,
    wood: 120,
    silver: 120,
  });
  const rEarlyFest = applyCivDirectives(earlyFest, { host_town_festival: true });
  assert(
    rEarlyFest.rejected.length > 0 &&
      !rEarlyFest.townFestivalHosted &&
      earlyFest.resources.meal === 50 &&
      earlyFest.resources.wood === 120 &&
      earlyFest.resources.silver === 120 &&
      earlyFest.livingExpansion?.townMemoirs === undefined,
    'Leader host_town_festival rejects Day 7 with 0 deduction & 0 state write',
  );

  // 6B. Reject safe surplus shortfalls (meal < 24, wood < 60, silver < 65)
  for (const sf of [
    { name: 'meal', meal: LEADER_TOWN_FESTIVAL_MIN_MEAL - 1, wood: 100, silver: 100 },
    { name: 'wood', meal: 40, wood: LEADER_TOWN_FESTIVAL_MIN_WOOD - 1, silver: 100 },
    { name: 'silver', meal: 40, wood: 100, silver: LEADER_TOWN_FESTIVAL_MIN_SILVER - 1 },
  ]) {
    const st = makeWave53Colony(530441, { day: 10, meal: sf.meal, wood: sf.wood, silver: sf.silver });
    const r = applyCivDirectives(st, { host_town_festival: true });
    assert(
      r.rejected.length > 0 &&
        !r.townFestivalHosted &&
        st.resources.meal === sf.meal &&
        st.resources.wood === sf.wood &&
        st.resources.silver === sf.silver &&
        st.livingExpansion?.townMemoirs === undefined,
      `Leader host_town_festival rejects ${sf.name} surplus shortfall with 0 deduction`,
    );
  }

  // 6C. Atomic rollback on explicit alien_tech_exhibition Silver shortfall (70 < 95) & wrong-season rejection
  const alienFestShort = makeWave53Colony(530442, {
    day: 10,
    season: 'summer',
    meal: 40,
    wood: 100,
    silver: 70,
  });
  const rAlienShort = applyCivDirectives(alienFestShort, {
    host_town_festival: 'alien_tech_exhibition',
  });
  assert(
    rAlienShort.rejected.length > 0 &&
      !rAlienShort.townFestivalHosted &&
      alienFestShort.resources.meal === 40 &&
      alienFestShort.resources.wood === 100 &&
      alienFestShort.resources.silver === 70 &&
      alienFestShort.livingExpansion?.townMemoirs === undefined,
    'Leader host_town_festival atomically rolls back explicit milestone Silver shortfall',
  );

  const wrongSeasonFest = makeWave53Colony(530443, {
    day: 10,
    season: 'summer',
    meal: 50,
    wood: 120,
    silver: 140,
  });
  const rWrongSeason = applyCivDirectives(wrongSeasonFest, {
    host_town_festival: 'winter_hearth_solstice',
  });
  assert(
    rWrongSeason.rejected.length > 0 &&
      !rWrongSeason.townFestivalHosted &&
      wrongSeasonFest.resources.silver === 140,
    'Leader host_town_festival rejects wrong-season seasonal festival with 0 deduction',
  );

  // 6D. Funded seasonal Grand Festival succeeds, deducts exact costs, lifts mood, blocks double-host same day, falls back to milestone next day
  const festFunded = makeWave53Colony(530444, {
    day: 10,
    season: 'autumn',
    mood: 60,
    meal: 50,
    wood: 120,
    silver: 140,
  });
  const autumnCost = TOWN_FESTIVAL_CATALOG.autumn_lantern_parade.cost;
  const rFestOk = applyCivDirectives(festFunded, { host_town_festival: true });
  assert(
    Boolean(rFestOk.townFestivalHosted) &&
      rFestOk.rejected.length === 0 &&
      festFunded.resources.meal === 50 - autumnCost.meal &&
      festFunded.resources.wood === 120 - autumnCost.wood &&
      festFunded.resources.silver === 140 - autumnCost.silver,
    `Leader host_town_festival hosts Autumn Lantern Parade with exact debits (${JSON.stringify(rFestOk)})`,
  );
  const postTown = readTownMemoirsFromState(festFunded);
  const postTownEnv = festFunded.livingExpansion?.townMemoirs as Record<string, unknown>;
  assert(
    postTown.activeFestival?.id === 'autumn_lantern_parade' &&
      postTown.activeMoraleCapBonus >= 6 &&
      festFunded.pawns.every(p => p.mood > 60) &&
      postTownEnv?.v === LIVING_TOWN_MEMOIRS_SAVE_VERSION &&
      typeof postTownEnv?.d === 'number' &&
      typeof postTownEnv?.p === 'object',
    'Leader host_town_festival sets activeFestival, boosts awake colonist mood, and persists { v: 1, d, p }',
  );
  assert(
    new TextEncoder().encode(JSON.stringify(postTownEnv)).length < 1400,
    'Persisted livingExpansion.townMemoirs stays < 1.4 KB',
  );
  assert(
    !RAW_SNAKE_CASE_RE.test(rFestOk.townFestivalHosted!),
    `Town Festival outcome is plain English (got "${rFestOk.townFestivalHosted}")`,
  );

  // Same-day duplicate strictly blocked
  festFunded.resources.meal = 60;
  festFunded.resources.wood = 140;
  festFunded.resources.silver = 180;
  const rFestDup = applyCivDirectives(festFunded, { host_town_festival: true });
  assert(
    rFestDup.rejected.length > 0 &&
      !rFestDup.townFestivalHosted &&
      festFunded.resources.meal === 60 &&
      festFunded.resources.silver === 180,
    'Leader host_town_festival rejects second festival on the same day with 0 deduction',
  );

  // Next day (still autumn, seasonal festival on cooldown) auto-selects a Milestone Ceremony
  festFunded.day = 11;
  festFunded.gameTime = 11 * 600;
  const rMilestone = applyCivDirectives(festFunded, { host_town_festival: true });
  assert(
    Boolean(rMilestone.townFestivalHosted) &&
      readTownMemoirsFromState(festFunded).activeFestival?.category === 'milestone',
    `Leader host_town_festival selects eligible milestone ceremony while seasonal festival is on cooldown (${rMilestone.townFestivalHosted})`,
  );

  // =========================================================================
  // 7. Hybrid Council End-to-End (Suite 137, Suite 149 Crew Isolation, Suite 108)
  // =========================================================================
  const councilState = makeWave53Colony(530450, {
    day: 16,
    season: 'spring',
    mood: 58,
    wood: 220,
    steel: 180,
    meal: 90,
    silver: 550,
  });
  const councilGeo = makeSeededGeopolitics(16, {
    withUltimatum: true,
    ultimatumDaysLeft: 1,
    withMissionary: true,
    missionaryIntensity: 1,
  });
  const councilSummitCost = computePeaceSummitCost(councilGeo, 'iron_crown_dominion');
  const springCost = TOWN_FESTIVAL_CATALOG.spring_blossom_fair.cost;
  seedGeopoliticsOnState(councilState, councilGeo);
  clearAdvice(councilState);
  clearCouncilFeed(councilState);

  const councilBrief = briefFor(councilState);
  const councilCrewOpts = crewFor(councilState, councilBrief);
  const councilCiv = adviserContext(councilState);
  assert(
    councilBrief.options.length >= 2 && (councilCrewOpts[0]?.length ?? 0) >= 2,
    'Hybrid Council exposes >= 2 safe options & >= 2 crew candidates',
  );
  assert(
    councilCiv.geopolitics?.ultimatums === 1 && councilCiv.geopolitics?.missionaries === 1,
    'Council civContext surfaces active ultimatum & missionary wave before vote',
  );

  const councilSecret = 'sk-proj-Wave53CouncilSecretKey559933';
  const unexecSnap = JSON.stringify({
    resources: councilState.resources,
    geo: councilState.livingExpansion?.rivalGeopolitics,
    town: councilState.livingExpansion?.townMemoirs,
  });

  // Suite 149: Crew model attempting ANY of the 3 Wave 53 Leader directives MUST be blocked
  for (const smuggled of [
    'convene_peace_summit',
    'counter_crusade_envoy',
    'host_town_festival',
  ] as const) {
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
            reason: 'Secure peace, debate missionaries, and lift town spirits.',
            convene_peace_summit: true,
            counter_crusade_envoy: true,
            host_town_festival: true,
            leader_speech: 'Diplomacy and celebration keep our frontier united!',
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
      `Suite 149: Crew attempting ${smuggled} is strictly rejected`,
    );
    assert(
      rogueVote.directives?.convene_peace_summit === true &&
        rogueVote.directives?.counter_crusade_envoy === true &&
        rogueVote.directives?.host_town_festival === true,
      `Leader vote preserves all 3 Wave 53 directives despite blocked Crew (${smuggled})`,
    );
  }

  // Suite 108: Unexecuted Council votes cause ZERO state/resource mutation
  assert(
    JSON.stringify({
      resources: councilState.resources,
      geo: councilState.livingExpansion?.rivalGeopolitics,
      town: councilState.livingExpansion?.townMemoirs,
    }) === unexecSnap,
    'Suite 108: unexecuted Council votes cause ZERO mutation',
  );

  // Execute all 3 Leader directives together via acceptLiveAdviceResult
  const accepted = acceptLiveAdviceResult(
    councilState,
    councilBrief,
    0,
    'Resolve frontier crisis through summit, debate, and spring celebration.',
    0,
    {
      provider: 'openai',
      leaderModel: 'gpt-5-mini',
      crewModel: 'gpt-5-nano',
      crewFallback: true,
      directives: {
        convene_peace_summit: true,
        counter_crusade_envoy: true,
        host_town_festival: true,
      },
      secrets: [councilSecret],
    },
  );
  assert(accepted.ok, `acceptLiveAdviceResult applies all 3 Wave 53 directives cleanly (${JSON.stringify(accepted)})`);
  assert(
    councilState.resources.silver ===
      550 - (councilSummitCost.silver ?? 0) - 65 - springCost.silver &&
      councilState.resources.meal === 90 - (councilSummitCost.meal ?? 0) - springCost.meal &&
      councilState.resources.wood === 220 - LEADER_COUNTER_BOOK_WOOD_COST - springCost.wood,
    'Combined Council execution deducted exact real summit + missionary + festival costs',
  );
  const councilDirs = getCivDirectives(councilState);
  assert(
    Boolean(councilDirs?.lastPeaceSummitOutcome) &&
      Boolean(councilDirs?.lastCounterEnvoyOutcome) &&
      Boolean(councilDirs?.lastTownFestivalOutcome),
    'getCivDirectives records all 3 Wave 53 outcomes',
  );
  const feed = getCouncilFeed(councilState);
  assert(
    feed.length >= 2 && !JSON.stringify(feed).includes(councilSecret),
    'Suite 137: Council feed logged cleanly with zero secret leak',
  );

  // =========================================================================
  // 8. Autopilot stepAutopilotGeopoliticsAndFestivals & stepAutoIndustry Guards
  // =========================================================================
  // 8A. Strict Day 1-17 shield (zero mutation even with expiring ultimatum, missionary, & low mood!)
  for (const earlyDay of [1, 8, 14, AUTO_GEO_FESTIVAL_MIN_DAY - 1]) {
    const earlyAuto = makeWave53Colony(530460 + earlyDay, {
      day: earlyDay,
      mood: 48,
      wood: 300,
      steel: 140,
      meal: 80,
      silver: 400,
    });
    seedGeopoliticsOnState(
      earlyAuto,
      makeSeededGeopolitics(earlyDay, { withUltimatum: true, ultimatumDaysLeft: 0, withMissionary: true }),
    );
    const snap = JSON.stringify({
      resources: earlyAuto.resources,
      geo: earlyAuto.livingExpansion?.rivalGeopolitics,
      town: earlyAuto.livingExpansion?.townMemoirs,
    });
    const r = stepAutopilotGeopoliticsAndFestivals(earlyAuto);
    assert(
      !r.acted &&
        r.reason === 'day_gate' &&
        JSON.stringify({
          resources: earlyAuto.resources,
          geo: earlyAuto.livingExpansion?.rivalGeopolitics,
          town: earlyAuto.livingExpansion?.townMemoirs,
        }) === snap,
      `Day ${earlyDay} strictly gated out (Day 1-17 100% untouched)`,
    );
  }

  // 8B. Suite 61 silence: Hands-Free without autopilot.enabled strictly blocked
  const hfOnly = makeWave53Colony(530465, {
    day: 18,
    mood: 50,
    wood: 250,
    meal: 80,
    silver: 350,
    enableAutopilot: false,
  });
  startHandsFree(hfOnly);
  const rHf = stepAutopilotGeopoliticsAndFestivals(hfOnly);
  assert(!rHf.acted && rHf.reason === 'not_permitted' && hfOnly.resources.silver === 350, 'Suite 61: Hands-Free without autopilot.enabled blocked');

  // 8C. unsafe(s), s.care.active, and Suite 110 weaponQueue shields
  const raidBlocked = makeWave53Colony(530466, { day: 18, mood: 50, wood: 250, meal: 80, silver: 350 });
  raidBlocked.defense = { active: true } as unknown as GameState['defense'];
  assert(stepAutopilotGeopoliticsAndFestivals(raidBlocked).reason === 'unsafe', 'Active home raid blocks Autopilot geopolitics/festival spending');

  const careBlocked = makeWave53Colony(530467, { day: 18, mood: 50, wood: 250, meal: 80, silver: 350 });
  careBlocked.care = {
    active: { kind: 'trader', startedAt: careBlocked.gameTime, note: 'Trader' },
  } as unknown as GameState['care'];
  assert(stepAutopilotGeopoliticsAndFestivals(careBlocked).reason === 'care_active', 'Active care strictly blocks Autopilot geopolitics/festival spending');

  const wqBlocked = makeWave53Colony(530468, { day: 18, mood: 50, wood: 250, meal: 80, silver: 350 });
  if (wqBlocked.landing) {
    placeStructure(wqBlocked, wqBlocked.landing.x + 1, wqBlocked.landing.y, 'forge');
    markGridDirty(wqBlocked);
  }
  const queued = queueWeapon(wqBlocked, 'bow');
  assert(queued && weaponQueue(wqBlocked).length > 0, 'Weapon queued for Suite 110 weaponQueue check');
  assert(
    stepAutopilotGeopoliticsAndFestivals(wqBlocked).reason === 'weapon_queue_shield',
    'Suite 110 weaponQueue steel shield blocks Autopilot geopolitics/festival spending',
  );

  // =========================================================================
  // 9. Autopilot Priority 1 (Day 18+ Crisis Peace Summit & Missionary Counter)
  // =========================================================================
  // 9A. Ultimatum with 2 days left does NOT jump the gun
  const nonUrgent = makeWave53Colony(530470, { day: 18, mood: 78, wood: 250, meal: 80, silver: 350 });
  seedGeopoliticsOnState(nonUrgent, makeSeededGeopolitics(18, { withUltimatum: true, ultimatumDaysLeft: 2 }));
  const rNonUrgent = stepAutopilotGeopoliticsAndFestivals(nonUrgent);
  assert(
    !rNonUrgent.acted &&
      nonUrgent.resources.silver === 350 &&
      readGeopoliticsFromState(nonUrgent).activeUltimatums.length === 1,
    'Autopilot does not preemptively convene Peace Summit when ultimatum has > 1 day remaining',
  );

  // 9B. Urgent ultimatum (<= 1d left) reserve shortfalls & actual cost shortfall atomic rollback
  for (const sf of [
    { name: 'silver', silver: AUTO_GEO_SUMMIT_MIN_SILVER - 1, meal: 40 },
    { name: 'meal', silver: 260, meal: AUTO_GEO_SUMMIT_MIN_MEAL - 1 },
  ]) {
    const st = makeWave53Colony(530471, { day: 18, mood: 55, wood: 250, meal: sf.meal, silver: sf.silver });
    seedGeopoliticsOnState(st, makeSeededGeopolitics(18, { withUltimatum: true, ultimatumDaysLeft: 1 }));
    const r = stepAutopilotGeopoliticsAndFestivals(st);
    assert(
      !r.acted &&
        r.reason === 'summit_reserve_shortfall' &&
        st.resources.silver === sf.silver &&
        st.resources.meal === sf.meal,
      `Autopilot urgent ultimatum respects ${sf.name} reserve threshold with 0 deduction`,
    );
  }

  const autoSummitCostShort = makeWave53Colony(530472, { day: 18, mood: 78, wood: 250, meal: 30, silver: 145 });
  seedGeopoliticsOnState(
    autoSummitCostShort,
    makeSeededGeopolitics(18, { withUltimatum: true, ultimatumDaysLeft: 1 }),
  );
  const rAutoCostShort = stepAutopilotGeopoliticsAndFestivals(autoSummitCostShort);
  assert(
    !rAutoCostShort.acted &&
      rAutoCostShort.reason === 'summit_cost_shortfall' &&
      autoSummitCostShort.resources.silver === 145 &&
      autoSummitCostShort.resources.meal === 30 &&
      readGeopoliticsFromState(autoSummitCostShort).activeUltimatums.length === 1,
    'Autopilot urgent Peace Summit atomically rolls back actual summitCost shortfall',
  );

  // 9C. Urgent ultimatum via stepAutoIndustry(s) convenes Peace Summit, enforces 60s cooldown, cleared in releaseIndustry
  const autoSummit = makeWave53Colony(530473, {
    day: 18,
    adults: 4,
    mood: 76,
    wood: 180,
    steel: 110,
    meal: 55,
    silver: 280,
    bareEarly: true,
  });
  const autoUltGeo = makeSeededGeopolitics(18, { withUltimatum: true, ultimatumDaysLeft: 1 });
  const autoUltCost = computePeaceSummitCost(autoUltGeo, 'iron_crown_dominion');
  seedGeopoliticsOnState(autoSummit, autoUltGeo);
  stepAutoIndustry(autoSummit);
  assert(
    readGeopoliticsFromState(autoSummit).activeUltimatums.length === 0 &&
      autoSummit.resources.silver === 280 - (autoUltCost.silver ?? 0) &&
      autoSummit.resources.meal === 55 - (autoUltCost.meal ?? 0),
    'stepAutoIndustry on Day 18 autonomously convenes emergency Peace Summit with exact debits',
  );

  // Cooldown active immediately for diplomacy; releaseIndustry clears it
  seedGeopoliticsOnState(
    autoSummit,
    makeSeededGeopolitics(18, { withMissionary: true, missionaryIntensity: 1 }),
  );
  autoSummit.resources.silver = 180;
  autoSummit.resources.wood = 140;
  const rDipCd = stepAutopilotGeopoliticsAndFestivals(autoSummit);
  assert(
    !rDipCd.acted && rDipCd.reason === 'cooldown',
    `Autopilot diplomacy enforces ${AUTO_GEO_DIPLOMACY_COOLDOWN_SEC}s cooldown`,
  );
  releaseIndustry(autoSummit);
  const rMisAuto = stepAutopilotGeopoliticsAndFestivals(autoSummit);
  assert(
    rMisAuto.acted &&
      rMisAuto.kind === 'counter_missionary' &&
      autoSummit.resources.silver === 180 - 65 &&
      autoSummit.resources.wood === 140 - AUTO_GEO_BOOK_WOOD_COST &&
      readGeopoliticsFromState(autoSummit).activeMissionaries.length === 0,
    'releaseIndustry clears 60s diplomacy cooldown and Autopilot resolves active Missionary wave with exact debits',
  );
  assert(
    Boolean(rMisAuto.note) && !RAW_SNAKE_CASE_RE.test(rMisAuto.note!),
    `Autopilot missionary note is plain English (got "${rMisAuto.note}")`,
  );

  // 9D. Missionary reserve shortfall (< 100 Silver) blocked with 0 deduction
  const autoMisShort = makeWave53Colony(530474, {
    day: 18,
    mood: 76,
    wood: 150,
    meal: 50,
    silver: AUTO_GEO_MISSIONARY_MIN_SILVER - 1,
  });
  seedGeopoliticsOnState(autoMisShort, makeSeededGeopolitics(18, { withMissionary: true }));
  const rAutoMisShort = stepAutopilotGeopoliticsAndFestivals(autoMisShort);
  assert(
    !rAutoMisShort.acted &&
      rAutoMisShort.reason === 'missionary_reserve_shortfall' &&
      autoMisShort.resources.silver === AUTO_GEO_MISSIONARY_MIN_SILVER - 1,
    'Autopilot missionary counter respects silver >= 100 threshold with 0 deduction',
  );

  // =========================================================================
  // 10. Autopilot Priority 2 (Day 18+ Seasonal Grand Festival Morale Care)
  // =========================================================================
  // 10A. Healthy mood (>= 62) does NOT host festival
  const healthyCol = makeWave53Colony(530480, {
    day: 18,
    season: 'winter',
    mood: AUTO_TOWN_FESTIVAL_MOOD_THRESHOLD,
    meal: 60,
    wood: 160,
    silver: 180,
  });
  const rHealthy = stepAutopilotGeopoliticsAndFestivals(healthyCol);
  assert(
    !rHealthy.acted &&
      rHealthy.reason === 'mood_healthy' &&
      healthyCol.resources.silver === 180,
    `Autopilot skips festival when avg awake mood >= ${AUTO_TOWN_FESTIVAL_MOOD_THRESHOLD}`,
  );

  // 10B. Low mood (< 62) surplus shortfalls blocked cleanly
  for (const sf of [
    { name: 'meal', meal: AUTO_TOWN_FESTIVAL_MIN_MEAL - 1, wood: 140, silver: 140 },
    { name: 'wood', meal: 50, wood: AUTO_TOWN_FESTIVAL_MIN_WOOD - 1, silver: 140 },
    { name: 'silver', meal: 50, wood: 140, silver: AUTO_TOWN_FESTIVAL_MIN_SILVER - 1 },
  ]) {
    const st = makeWave53Colony(530481, {
      day: 18,
      season: 'winter',
      mood: 54,
      meal: sf.meal,
      wood: sf.wood,
      silver: sf.silver,
    });
    const r = stepAutopilotGeopoliticsAndFestivals(st);
    assert(
      !r.acted &&
        r.reason === 'festival_reserve_shortfall' &&
        st.resources.meal === sf.meal &&
        st.resources.wood === sf.wood &&
        st.resources.silver === sf.silver,
      `Autopilot seasonal festival respects ${sf.name} surplus shield with 0 deduction`,
    );
  }

  // 10C. Low mood (< 62) + comfortable surplus via stepAutoIndustry(s) hosts seasonal Grand Festival, lifts mood, enforces 120s cooldown, cleared in releaseIndustry
  const autoFest = makeWave53Colony(530482, {
    day: 18,
    season: 'winter',
    adults: 4,
    mood: 52,
    meal: 60,
    wood: 150,
    steel: 110,
    silver: 150,
    bareEarly: true,
  });
  const winterCost = TOWN_FESTIVAL_CATALOG.winter_hearth_solstice.cost;
  stepAutoIndustry(autoFest);
  const afterAutoTown = readTownMemoirsFromState(autoFest);
  assert(
    afterAutoTown.activeFestival?.id === 'winter_hearth_solstice' &&
      autoFest.resources.meal === 60 - winterCost.meal &&
      autoFest.resources.wood === 150 - winterCost.wood &&
      autoFest.resources.silver === 150 - winterCost.silver &&
      autoFest.pawns.every(p => p.mood >= 62),
    'stepAutoIndustry on Day 18 autonomously hosts Winter Hearth Solstice on low mood, deducting exact supplies and lifting mood',
  );

  // Cooldown enforced next day (even after festival ends & season rotates); releaseIndustry clears 120s cooldown
  autoFest.day = 19;
  autoFest.season = 'spring';
  autoFest.resources.meal = 60;
  autoFest.resources.wood = 150;
  autoFest.resources.silver = 150;
  for (const p of autoFest.pawns) p.mood = 50;
  const rFestCd = stepAutopilotGeopoliticsAndFestivals(autoFest);
  assert(
    !rFestCd.acted && rFestCd.reason === 'cooldown',
    `Autopilot seasonal festival enforces ${AUTO_TOWN_FESTIVAL_COOLDOWN_SEC}s cooldown`,
  );

  releaseIndustry(autoFest);
  const rSpringAfterRelease = stepAutopilotGeopoliticsAndFestivals(autoFest);
  assert(
    rSpringAfterRelease.acted &&
      rSpringAfterRelease.kind === 'town_festival' &&
      rSpringAfterRelease.festivalId === 'spring_blossom_fair' &&
      Boolean(rSpringAfterRelease.note) &&
      !RAW_SNAKE_CASE_RE.test(rSpringAfterRelease.note!),
    'releaseIndustry clears 120s festival cooldown and Autopilot hosts Spring Blossom Fair in plain English',
  );

  return {
    passed: true,
    assertions,
    summary:
      'Wave 53 Track 4 Leader LLM & Autopilot Proactive Geopolitics Diplomacy & Seasonal Town Festivals: compact read-only civ.geopolitics & civ.festival telemetry (omitted Day 1-13 / Day 1-7 & all-zero; <=1600 early / <=1650 max-stress; Suite 108 zero-mutation & zero-PII/secret clean; direct rivalGeopolitics & livingTownMemoirs imports, zero liveRuntimeBridge & zero non-seeded RNG), 3 paid Leader-only directives (convene_peace_summit, counter_crusade_envoy, host_town_festival with exact real deductions, atomic rollbacks, compact { v: 1, d, p } persistence, plain-English Chronicle/AI Mind, Suite 149 Crew isolation & Suite 137 Hybrid Council), and Autopilot stepAutopilotGeopoliticsAndFestivals wired into stepAutoIndustry (Day 1-17 untouched, Suite 61 & Suite 110 weaponQueue/care/unsafe shields, Day 18+ urgent Peace Summit & Missionary counter with 60s cooldown, Day 18+ low-mood seasonal Grand Festival care with 120s cooldown cleared in releaseIndustry)',
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave53LlmGeoFestival');

if (isCli) {
  runWave53LlmGeoFestivalTests()
    .then(res => {
      console.log(`PASS [wave53LlmGeoFestival]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
