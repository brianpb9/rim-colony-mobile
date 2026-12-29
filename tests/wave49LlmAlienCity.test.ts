import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_ALIEN_FORGE_MIN_SILVER,
  LEADER_ALIEN_FORGE_MIN_STEEL,
  LEADER_EXPAND_AVENUES_MAX_TILES,
  LEADER_EXPAND_AVENUES_MIN_DAY,
  LEADER_EXPAND_AVENUES_MIN_STONE,
  LEADER_EXPAND_AVENUES_MIN_WOOD,
  LEADER_SCHOOLHOUSE_FEST_MEAL_COST,
  LEADER_SCHOOLHOUSE_FEST_MIN_MEAL,
  LEADER_SCHOOLHOUSE_FEST_MIN_SILVER,
  LEADER_SCHOOLHOUSE_FEST_MOOD_BONUS,
  LEADER_SCHOOLHOUSE_FEST_SCHOOL_BOOST_PCT,
  LEADER_SCHOOLHOUSE_FEST_SILVER_COST,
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
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  ALIEN_BLUEPRINT_CATALOG,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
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
import { computeCityMasterplan, isMasterplanAvenueTile } from '../src/game/systems/cityMasterplan';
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
  createInitialStrategicSiegeState,
  launchStrategicRaid,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

interface CompactDynastyFixture {
  v: 1;
  d: number;
  lb: number;
  tw: number;
  tg: number;
  tb: number;
  m: Array<{
    id: string;
    a: string;
    an: string;
    b: string;
    bn: string;
    d: number;
    h: string;
    v: string;
  }>;
  c: Array<{
    id: string;
    n: string;
    pa: string;
    pb: string;
    bd: number;
    st: 0 | 1 | 2 | 3;
    sc: number;
    tr: string;
    gd?: number;
  }>;
  i: Array<{
    id: string;
    pid: string;
    pn: string;
    d: number;
    st: 0 | 1 | 2;
    pr: number;
    fc: number;
    bd?: number;
  }>;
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

function buildEnclosedRoom(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wallType: 'wood_wall' | 'stone_wall' = 'stone_wall',
): void {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const t = s.tiles[y]?.[x];
      if (!t) continue;
      t.terrain = 'wood_floor';
      t.natural = 'none';
      t.naturalHp = 0;
      t.blueprint = null;
      t.structure = null;
      const isEdge = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (isEdge) {
        const isDoor = y === y0 + h - 1 && x === x0 + Math.floor(w / 2);
        placeStructure(s, x, y, isDoor ? 'door' : wallType);
      }
    }
  }
}

function seedAlienAscensionOnState(s: GameState, alien: AlienTechAscensionState): void {
  const payload = JSON.parse(serializeAlienTechAscension(alien)) as Record<string, unknown>;
  const wrapped = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: Math.max(1, Math.floor(alien.day)),
    p: payload,
  };
  const aug = s as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave46AlienAscension?: unknown;
  };
  if (!aug.livingExpansion) aug.livingExpansion = {};
  aug.livingExpansion.alienAscension = wrapped;
  aug.wave46AlienAscension = wrapped;
}

function readAlienAscensionFromState(s: GameState): AlienTechAscensionState {
  const aug = s as GameState & {
    livingExpansion?: { alienAscension?: { p?: Record<string, unknown> } };
    wave46AlienAscension?: { p?: Record<string, unknown> };
  };
  const raw = aug.livingExpansion?.alienAscension?.p ?? aug.wave46AlienAscension?.p;
  if (!raw) return createAlienTechAscensionState(4901, s.day);
  return deserializeAlienTechAscension(JSON.stringify(raw));
}

function setDynasty(s: GameState, data: CompactDynastyFixture): void {
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion) aug.livingExpansion = {};
  aug.livingExpansion.dynastyInnov = data;
}

function getDynasty(s: GameState): CompactDynastyFixture | undefined {
  const aug = s as GameState & { livingExpansion?: { dynastyInnov?: CompactDynastyFixture } };
  return aug.livingExpansion?.dynastyInnov;
}

function makeRichDynasty(s: GameState): CompactDynastyFixture {
  const [p0, p1] = s.pawns;
  return {
    v: 1,
    d: s.day,
    lb: 100,
    tw: 1,
    tg: 1,
    tb: 0,
    m: [
      {
        id: 'm1',
        a: p0.id,
        an: p0.name,
        b: p1.id,
        bn: p1.name,
        d: 9,
        h: 'House Starfall',
        v: 'Civic Square',
      },
    ],
    c: [
      {
        id: 'c1',
        n: 'Sora',
        pa: p0.name,
        pb: p1.name,
        bd: 10,
        st: 1, // active child
        sc: 30,
        tr: 'quick_learner',
      },
      {
        id: 'c2',
        n: 'Taro',
        pa: p0.name,
        pb: p1.name,
        bd: 8,
        st: 2, // active apprentice
        sc: 88,
        tr: 'steady_hands',
      },
      {
        id: 'c3',
        n: 'Mina',
        pa: p0.name,
        pb: p1.name,
        bd: 14,
        st: 0, // infant
        sc: 0,
        tr: 'curious',
      },
      {
        id: 'c4',
        n: 'Kael',
        pa: p0.name,
        pb: p1.name,
        bd: 3,
        st: 3, // graduated young adult
        sc: 100,
        tr: 'iron_will',
        gd: 12,
      },
    ],
    i: [
      {
        id: 'geothermal_greenhouse_dome',
        pid: p0.id,
        pn: p0.name,
        d: 12,
        st: 1,
        pr: 50,
        fc: 1,
      },
    ],
  };
}

function makeWave49Colony(seed = 490101, day = 16, opts?: { bareEarly?: boolean }): GameState {
  const s = runWithClock({ rng: seed, sequence: 149000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 49 Alien City ${seed}`,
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
  );

  const crew = s.pawns.filter(p => p.faction === 'colony' && !p.dead).slice(0, 4);
  while (crew.length < 4) {
    const used = new Set(crew.map(p => p.name));
    crew.push(createColonist(30 + crew.length, 21, crew.length, 'rifle', used));
  }
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 15);

  for (let i = 0; i < crew.length; i++) {
    crew[i].x = lx - 4 + i;
    crew[i].y = ly + 3;
    crew[i].weapon = 'rifle';
    crew[i].skills.shooting = 8;
    crew[i].skills.melee = 7;
    crew[i].skills.construction = 10;
    crew[i].skills.growing = 9;
    crew[i].skills.mining = 9;
    crew[i].skills.intellectual = 10;
    crew[i].age = 26;
    crew[i].isYouth = false;
    crew[i].hp = crew[i].maxHp;
    crew[i].food = 90;
    crew[i].rest = 90;
    crew[i].joy = 82;
    crew[i].mood = i === 0 ? 70 : i === 1 ? 98 : 74;
    crew[i].thoughts = [];
    crew[i].downed = false;
    crew[i].drafted = false;
    crew[i].bleeding = 0;
    crew[i].gearLocked = false;
    crew[i].roles = {
      builder: true,
      cook: true,
      grower: true,
      miner: true,
      researcher: true,
      doctor: true,
      hauler: true,
      hunter: true,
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

  Object.assign(s, {
    day,
    hour: 11,
    season: 'spring',
    gameTime: day * 120,
    speed: 1,
    groundItems: [],
    crashPods: [],
    projectiles: [],
    nextEventAt: 1e6,
    pendingEvent: null,
    pendingRaidNegotiation: null,
    postRaidProposal: null,
    defense: undefined,
    weather: { type: 'clear', endsAt: 1e6 },
    raidsDefeated: 2,
    batteryCharge: 300,
    alerts: [],
    eventHistory: [],
    campNews: undefined,
  });

  Object.assign(s.resources, {
    wood: 200,
    stone: 140,
    steel: 280,
    raw_food: 40,
    meal: 36,
    medicine: 12,
    silver: 360,
    component: 24,
    chemfuel: 90,
  });

  // Anchor campfire at (lx, ly)
  placeStructure(s, lx, ly, 'campfire');

  if (!opts?.bareEarly) {
    // Reachable routine jobs outside reserved 2-tile avenues so briefFor + crewFor always expose >=2 safe options
    const bp1 = s.tiles[ly + 4]?.[lx - 5];
    if (bp1) {
      bp1.terrain = 'soil';
      bp1.natural = 'none';
      bp1.structure = null;
      bp1.blueprint = { structure: 'bed', progress: 0, workRequired: 2.5 };
    }
    const bp2 = s.tiles[ly + 4]?.[lx - 6];
    if (bp2) {
      bp2.terrain = 'soil';
      bp2.natural = 'none';
      bp2.structure = null;
      bp2.blueprint = { structure: 'bed', progress: 0, workRequired: 2.5 };
    }
    const tree1 = s.tiles[ly + 5]?.[lx - 5];
    if (tree1) {
      tree1.terrain = 'soil';
      tree1.structure = null;
      tree1.natural = 'tree';
      tree1.naturalHp = 30;
      tree1.designation = 'chop';
    }
    const rock1 = s.tiles[ly + 5]?.[lx - 6];
    if (rock1) {
      rock1.terrain = 'soil';
      rock1.structure = null;
      rock1.natural = 'rock';
      rock1.naturalHp = 40;
      rock1.designation = 'mine';
    }
  }

  markGridDirty(s);
  activateAutopilot(s);
  return s;
}

export async function runWave49LlmAlienCityTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave49LlmAlienCity]: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Static Architecture & Guardrail Audit (ZERO liveRuntimeBridge, ZERO Math.random, direct pure imports)
  // =========================================================================
  const adviserSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/game/ai/adviser.ts'),
    'utf8',
  );
  assert(
    adviserSrc.includes("from '../systems/cityMasterplan'"),
    'adviser.ts imports directly from ../systems/cityMasterplan',
  );
  assert(
    adviserSrc.includes("from '../systems/civilizationMissionDirector'"),
    'adviser.ts imports directly from ../systems/civilizationMissionDirector',
  );
  assert(
    adviserSrc.includes("from '../systems/alienTechAscension'"),
    'adviser.ts imports directly from ../systems/alienTechAscension',
  );
  assert(
    adviserSrc.includes('getAlienPhysicalGridSummary') &&
      adviserSrc.includes('runXenoForgeCraft') &&
      adviserSrc.includes('applyToolAtTile'),
    'adviser.ts imports pure helpers from ../engine',
  );
  assert(
    !/import[^;]*liveRuntimeBridge/.test(adviserSrc),
    'adviser.ts has ZERO liveRuntimeBridge imports',
  );
  assert(
    !/Math\.random\s*\(/.test(adviserSrc),
    'adviser.ts has ZERO Math.random() calls',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('commission_alien_forge'),
    'ALLOWED_LEADER_VOTE_KEYS includes commission_alien_forge',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('expand_city_avenues'),
    'ALLOWED_LEADER_VOTE_KEYS includes expand_city_avenues',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('sponsor_schoolhouse_fest'),
    'ALLOWED_LEADER_VOTE_KEYS includes sponsor_schoolhouse_fest',
  );
  assert(
    adviserSrc.includes('Crew model may only return tactical choice, reason, and optional crew_speech. Local AI continues.'),
    'Suite 149 exact Crew isolation error substring preserved',
  );
  assert(
    adviserSrc.includes('never emit colony-wide district or quota directives'),
    'Suite 149 exact Crew instruction substring preserved',
  );
  assert(
    LEADER_ALIEN_FORGE_MIN_STEEL === 70 &&
      LEADER_ALIEN_FORGE_MIN_SILVER === 60 &&
      LEADER_EXPAND_AVENUES_MIN_DAY === 10 &&
      LEADER_EXPAND_AVENUES_MAX_TILES === 4 &&
      LEADER_EXPAND_AVENUES_MIN_WOOD === 85 &&
      LEADER_EXPAND_AVENUES_MIN_STONE === 45 &&
      LEADER_SCHOOLHOUSE_FEST_SILVER_COST === 20 &&
      LEADER_SCHOOLHOUSE_FEST_MEAL_COST === 4 &&
      LEADER_SCHOOLHOUSE_FEST_MIN_SILVER === 45 &&
      LEADER_SCHOOLHOUSE_FEST_MIN_MEAL === 12 &&
      LEADER_SCHOOLHOUSE_FEST_MOOD_BONUS === 4,
    'Exported Wave 49 cost/reserve constants match exact contract',
  );

  // =========================================================================
  // 2. Early Day 1 Read-Only Telemetry, <= 1600 Brief Budget, Suite 108 Zero Mutation & Zero PII
  // =========================================================================
  const earlyState = makeWave49Colony(490001, 1, { bareEarly: true });
  const earlyBefore = JSON.stringify(earlyState);
  const earlyCiv = adviserContext(earlyState);
  const earlyBrief = buildColonyBrief(earlyState);
  const earlyAfter = JSON.stringify(earlyState);
  assert(
    earlyBefore === earlyAfter,
    'Suite 108: adviserContext & buildColonyBrief perform ZERO mutations on early Day 1 colony',
  );
  assert(
    earlyCiv.civStage?.stage === 1 &&
      typeof earlyCiv.civStage.next === 'string' &&
      earlyCiv.civStage.next.length > 0 &&
      earlyCiv.civStage.next.length <= 28,
    `Early Day 1 colony exposes compact civStage (got ${JSON.stringify(earlyCiv.civStage)})`,
  );
  assert(
    !earlyCiv.civStage!.next!.includes('_'),
    'civStage.next is plain English with zero snake_case',
  );
  assert(earlyCiv.cityGrid === undefined, 'Early Day 1 colony with 0 rooms/avenues/schoolDesks omits cityGrid');
  assert(earlyCiv.alienGrid === undefined, 'Early Day 1 colony with 0 Alien machines omits alienGrid');
  const earlyJson = JSON.stringify(earlyBrief);
  assert(
    earlyJson.length <= 1600,
    `Early Day 1 buildColonyBrief strictly <= 1600 chars (got ${earlyJson.length})`,
  );
  for (const p of earlyState.pawns) {
    assert(
      !earlyJson.includes(p.name) && !earlyJson.includes(p.id),
      `Suite 108 zero-PII: early brief must not leak "${p.name}" / "${p.id}"`,
    );
  }

  // =========================================================================
  // 3. Active Wave 46-48 Telemetry (civStage, cityGrid, alienGrid + Zero-Point +5000W) & Sanitization
  // =========================================================================
  const richState = makeWave49Colony(490002, 16);
  const rPlan = computeCityMasterplan(richState);
  const rcx = rPlan.anchor.x;
  const rcy = rPlan.anchor.y;

  // Enclosed Residential Dorm (Stage 1 shelter) + Indoor Schoolhouse with 2 school_desks + Alien Facility
  buildEnclosedRoom(richState, rcx - 6, rcy - 5, 5, 5, 'stone_wall');
  placeStructure(richState, rcx - 5, rcy - 4, 'bed');
  placeStructure(richState, rcx - 4, rcy - 4, 'bed');
  placeStructure(richState, rcx - 3, rcy - 4, 'bed');
  placeStructure(richState, rcx - 5, rcy - 3, 'bed');

  buildEnclosedRoom(richState, rcx - 6, rcy - 13, 5, 4, 'stone_wall');
  placeStructure(richState, rcx - 5, rcy - 12, 'school_desk');
  placeStructure(richState, rcx - 3, rcy - 12, 'school_desk');

  // 3 operational Alien facilities including +5000W Zero-Point Reactor
  placeStructure(richState, rcx + 3, rcy - 4, 'xeno_lab');
  placeStructure(richState, rcx + 5, rcy - 4, 'xeno_forge');
  placeStructure(richState, rcx + 7, rcy - 4, 'zero_point_gen');
  markGridDirty(richState);

  const richBefore = JSON.stringify(richState);
  const richCiv = adviserContext(richState);
  const richBrief = buildColonyBrief(richState);
  const richAfter = JSON.stringify(richState);
  assert(
    richBefore === richAfter,
    'Suite 108: adviserContext & buildColonyBrief perform ZERO mutations on active Alien/City/School colony',
  );
  assert(
    richCiv.civStage !== undefined && richCiv.civStage.stage >= 1 && richCiv.civStage.stage <= 7,
    `Active colony reports bounded civStage 1..7 (got ${richCiv.civStage?.stage})`,
  );
  assert(
    richCiv.cityGrid !== undefined &&
      richCiv.cityGrid.score > 0 &&
      richCiv.cityGrid.score <= 100 &&
      richCiv.cityGrid.schoolDesks === 2,
    `Active colony reports cityGrid score 0..100 & schoolDesks=2 (got ${JSON.stringify(richCiv.cityGrid)})`,
  );
  assert(
    richCiv.alienGrid !== undefined &&
      richCiv.alienGrid.operational === 3 &&
      richCiv.alienGrid.zeroPointW === 5000,
    `Active colony reports alienGrid operational=3 & zeroPointW=5000 (got ${JSON.stringify(richCiv.alienGrid)})`,
  );
  const richJson = JSON.stringify(richBrief);
  assert(
    richJson.length <= 1650,
    `Active Wave 49 brief stays strictly <= 1650 chars (got ${richJson.length})`,
  );
  assert(
    richBrief.civ.alienGrid?.zeroPointW === 5000 && richBrief.civ.cityGrid?.schoolDesks === 2,
    'Active Wave 49 brief preserves alienGrid (+5000W) and cityGrid (schoolDesks)',
  );

  // Solar flare suppresses Zero-Point output to 0W cleanly in read-only telemetry
  richState.weather = { type: 'solar_flare', endsAt: 1e6 };
  const flareBefore = JSON.stringify(richState);
  const flareCiv = adviserContext(richState);
  assert(JSON.stringify(richState) === flareBefore, 'Solar flare telemetry read causes ZERO mutation');
  assert(
    flareCiv.alienGrid?.operational === 3 && flareCiv.alienGrid?.zeroPointW === 0,
    `Solar flare reports zeroPointW=0 while operational=3 (got ${JSON.stringify(flareCiv.alienGrid)})`,
  );
  richState.weather = { type: 'clear', endsAt: 1e6 };

  // Prompt sanitization check: XSS & secret blocked in poisoned Wave 49 telemetry
  const secretLeak = 'sk-proj-wave49secret9876';
  const poisonedCiv = {
    ...richCiv,
    civStage: { stage: 99 as 7, next: `<script>${secretLeak}</script>` },
    cityGrid: { score: 250, schoolDesks: -5 },
    alienGrid: { operational: 200, zeroPointW: 999999 },
  };
  let capturedPrompt = '';
  let capturedInstructions = '';
  const sanitizeBrief = briefFor(richState);
  assert(sanitizeBrief.options.length >= 2, `richState exposes >=2 brief options (got ${sanitizeBrief.options.length})`);
  await requestCouncilAdvice(
    {
      provider: 'openai',
      leaderModel: 'gpt-4o-mini',
      civContext: poisonedCiv,
      secretToBlock: secretLeak,
    },
    sanitizeBrief,
    undefined,
    async req => {
      capturedPrompt = req.prompt;
      capturedInstructions = req.instructions;
      return JSON.stringify({ choice: 0, reason: 'Steady frontier council guidance.' });
    },
  );
  assert(!capturedPrompt.includes(secretLeak), 'sanitizeCivContextForPrompt strips secret from civStage.next');
  assert(!capturedPrompt.includes('<script>'), 'sanitizeCivContextForPrompt strips HTML tags from civStage.next');
  const parsedPrompt = JSON.parse(capturedPrompt);
  assert(parsedPrompt.civ.civStage?.stage === 7, `civStage.stage clamped to 7 (got ${parsedPrompt.civ.civStage?.stage})`);
  assert(parsedPrompt.civ.civStage?.next === undefined, 'Unsafe poisoned civStage.next is dropped cleanly');
  assert(
    parsedPrompt.civ.cityGrid?.score === 100 && parsedPrompt.civ.cityGrid?.schoolDesks === 0,
    `cityGrid clamped cleanly to score=100, schoolDesks=0 (got ${JSON.stringify(parsedPrompt.civ.cityGrid)})`,
  );
  assert(
    parsedPrompt.civ.alienGrid?.operational === 99 && parsedPrompt.civ.alienGrid?.zeroPointW === 50000,
    `alienGrid clamped cleanly to operational=99, zeroPointW=50000 (got ${JSON.stringify(parsedPrompt.civ.alienGrid)})`,
  );
  assert(
    capturedInstructions.includes('"commission_alien_forge"') &&
      capturedInstructions.includes('"expand_city_avenues"') &&
      capturedInstructions.includes('"sponsor_schoolhouse_fest"'),
    'leaderInstructions documents all 3 Wave 49 Leader directives',
  );

  // =========================================================================
  // 4. Max-Stress Brief Budget <= 1650 with ALL Wave 9..49 Systems Active Simultaneously
  // =========================================================================
  const stressState = makeWave49Colony(490003, 24);
  const sPlan = computeCityMasterplan(stressState);
  buildEnclosedRoom(stressState, sPlan.anchor.x - 6, sPlan.anchor.y - 13, 5, 4, 'stone_wall');
  placeStructure(stressState, sPlan.anchor.x - 5, sPlan.anchor.y - 12, 'school_desk');
  placeStructure(stressState, sPlan.anchor.x + 3, sPlan.anchor.y - 4, 'xeno_lab');
  placeStructure(stressState, sPlan.anchor.x + 5, sPlan.anchor.y - 4, 'xeno_forge');
  placeStructure(stressState, sPlan.anchor.x + 7, sPlan.anchor.y - 4, 'zero_point_gen');
  markGridDirty(stressState);

  registerAutonomousCity(stressState, {
    cityId: 'echo_w49_city_1',
    cityName: 'Starwatch',
    factionId: 'traders',
    leader: {
      id: 'off_w49_1',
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
  stepRegionalMarketCycle(stressState);
  generateArtisanContract(stressState, { force: true });
  awardFrontierRelic(stressState, 'archon_solar_lens');

  const court = createInitialNorlandCourtCombatState();
  court.mandates.push(issueStewardMandate(stressState.pawns[0].id, 3, 20));
  court.nobles.push({
    nobleId: 'noble_schemer_49',
    name: 'Lord Vex',
    loyalty: 22,
    ambition: 92,
    jealousy: 55,
    companionLongingDays: 2,
    personalSilver: 60,
    isSchemer: true,
    coupPlotProgress: 45,
  });
  const horses = spawnWildHorses([], 24, 49003, 2);
  const gov = { ...createInitialGovernmentState({ lastStepDay: 24 }), dictatorshipDrift: 38 };
  const pets = createMayorPetsCivState();
  const petRes = adoptCompanionPet(pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stressState.pawns[0].id,
    bondedMasterName: stressState.pawns[0].name,
    day: 24,
    seed: 49003,
  });
  pets.pets = petRes.pets;
  attachWave31AdviserState(stressState, { horses, norland: court, government: gov, mayorPets: pets });

  const emergent = createInitialEmergentSandboxState(49003);
  emergent.aiSchism.stage = 'civic_proposal';
  emergent.blackMarket.smugglingHeat = 24;
  buildForbiddenInvention(emergent, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(emergent, {
    id: 'nem-w49',
    name: 'Exile Drax',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(emergent, nem.returnDay);
  attachWave33EmergentState(stressState, emergent);

  let fed = createInitialFederationState({
    seed: 49003,
    day: 24,
    charterName: 'Frontier Pact',
    homeName: 'Home',
    homePopulation: 6,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  fed = addFederationMember(fed, {
    id: 'outpost_gamma',
    name: 'Outpost Gamma',
    population: 5,
    garrisonPower: 50,
    loyalty: 40,
  }).state;
  attachWave35FederationState(stressState, fed);

  let orbital = createInitialCommsOrbitalPodsState({ seed: 49003, day: 24 });
  const orbPool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  orbital = buildCommsStructure(orbital, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: orbPool,
    unlockedTechs: ['electricity', 'transport_pods'],
  }).state;
  orbital = generateOrbitalTradeShip(orbital, 24).state;
  attachWave38OrbitalState(stressState, orbital);

  let anom = createInitialAnomalyOdysseyState({ seed: 49003, day: 24 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500 };
  anom = awakenVoidMonolith(anom, { day: 24, resources: anomPool }).state;
  anom = buildContainmentCell(anom, { x: 12, y: 12, resources: anomPool }).state;
  anom = captureAnomalyEntity(anom, { entityId: 'sightstealer', cellId: anom.cells[0].id, day: 24, resources: anomPool }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'gravcore', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'thrusters', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = refuelGravship(anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stressState, anom);
  attachWave40HelperMechs(stressState, [{ id: 'mech_1', kind: 'agrihand', active: true, builtDay: 18 }]);

  const siege = createInitialStrategicSiegeState(49003, 24);
  launchStrategicRaid(siege, {
    colonyDay: 24,
    colonyWealth: 20000,
    factionName: 'Iron Reavers',
    forceArchetype: 'mortar_siege',
    snapshot: {
      width: stressState.width,
      height: stressState.height,
      colonyCenter: { x: Math.floor(stressState.width / 2), y: Math.floor(stressState.height / 2) },
      walls: [],
      turrets: [],
      interiorTargets: [],
    },
  });
  attachWave41StrategicSiegeState(stressState, siege);
  setDynasty(stressState, makeRichDynasty(stressState));

  const stressBefore = JSON.stringify(stressState);
  const stressBrief = buildColonyBrief(stressState);
  const stressAfter = JSON.stringify(stressState);
  assert(stressBefore === stressAfter, 'Max-stress buildColonyBrief performs ZERO mutations');
  const stressJson = JSON.stringify(stressBrief);
  assert(
    stressJson.length <= 1650,
    `Max-stress colony brief with ALL Wave 9..49 systems stays strictly <= 1650 chars (got ${stressJson.length})`,
  );
  for (const forbidden of ['Sora', 'Taro', 'Mina', 'Kael', 'House Starfall', ...stressState.pawns.map(p => p.name)]) {
    assert(
      !stressJson.includes(forbidden),
      `Max-stress brief leaks ZERO PII ("${forbidden}")`,
    );
  }

  // =========================================================================
  // 5. Directive 1: commission_alien_forge (Paid Zero-Freebie, Physical Machine, Power, Safe Reserves & Atomic Rollback)
  // =========================================================================
  const forgeState = makeWave49Colony(490004, 16);
  const fPlan = computeCityMasterplan(forgeState);
  const fAlien = createAlienTechAscensionState(490004, 16);
  fAlien.salvage.phase_alloy = 2;
  fAlien.salvage.xeno_core = 2;
  seedAlienAscensionOnState(forgeState, fAlien);
  forgeState.resources.steel = 300;
  forgeState.resources.silver = 400;
  forgeState.resources.component = 20;

  // 5a. Missing physical machine -> rejected with 0 resource delta
  const noMachRes = applyCivDirectives(forgeState, { commission_alien_forge: 'phase_lance_rifle' });
  assert(!noMachRes.ok && noMachRes.rejected.length > 0, 'commission_alien_forge rejects when no xeno_forge/xeno_lab built');
  assert(
    forgeState.resources.steel === 300 && forgeState.resources.silver === 400 && forgeState.resources.component === 20,
    'Missing physical machine leaves all resources untouched',
  );

  // 5b. Built xeno_forge without power -> rejected with 0 delta
  placeStructure(forgeState, fPlan.anchor.x + 4, fPlan.anchor.y - 4, 'xeno_forge');
  markGridDirty(forgeState);
  const unpowRes = applyCivDirectives(forgeState, { commission_alien_forge: 'phase_lance_rifle' });
  assert(!unpowRes.ok && unpowRes.rejected.length > 0, 'commission_alien_forge rejects when unpowered');
  assert(forgeState.resources.steel === 300 && forgeState.resources.silver === 400, 'Unpowered rejection deducts zero resources');

  // 5c. Powered via Zero-Point Reactor (+5000W), but xeno_forge is broken down -> rejected with 0 delta
  placeStructure(forgeState, fPlan.anchor.x + 6, fPlan.anchor.y - 4, 'zero_point_gen');
  forgeState.tiles[fPlan.anchor.y - 4][fPlan.anchor.x + 4].structure!.brokenDown = true;
  markGridDirty(forgeState);
  const brokenRes = applyCivDirectives(forgeState, { commission_alien_forge: 'phase_lance_rifle' });
  assert(!brokenRes.ok && brokenRes.rejected.length > 0, 'commission_alien_forge rejects when xeno_forge is broken down');
  assert(forgeState.resources.steel === 300 && forgeState.resources.silver === 400, 'Broken forge deducts zero resources');

  // Repair xeno_forge
  forgeState.tiles[fPlan.anchor.y - 4][fPlan.anchor.x + 4].structure!.brokenDown = false;
  markGridDirty(forgeState);

  // 5d. Safe-reserve guards (steel < 70 OR silver < 60) -> rejected with 0 delta
  forgeState.resources.steel = LEADER_ALIEN_FORGE_MIN_STEEL - 1;
  forgeState.resources.silver = 400;
  const lowSteelRes = applyCivDirectives(forgeState, { commission_alien_forge: true });
  assert(!lowSteelRes.ok && lowSteelRes.rejected.length > 0, 'commission_alien_forge rejects when Steel < 70');
  assert(forgeState.resources.steel === LEADER_ALIEN_FORGE_MIN_STEEL - 1 && forgeState.resources.silver === 400, 'Steel shortfall deducts zero');

  forgeState.resources.steel = 300;
  forgeState.resources.silver = LEADER_ALIEN_FORGE_MIN_SILVER - 1;
  const lowSilverRes = applyCivDirectives(forgeState, { commission_alien_forge: true });
  assert(!lowSilverRes.ok && lowSilverRes.rejected.length > 0, 'commission_alien_forge rejects when Silver < 60');
  assert(forgeState.resources.steel === 300 && forgeState.resources.silver === LEADER_ALIEN_FORGE_MIN_SILVER - 1, 'Silver shortfall deducts zero');

  // 5e. Undecoded blueprint -> rejected with 0 delta
  forgeState.resources.steel = 300;
  forgeState.resources.silver = 400;
  const lockedBpRes = applyCivDirectives(forgeState, { commission_alien_forge: true });
  assert(!lockedBpRes.ok && lockedBpRes.rejected.length > 0, 'commission_alien_forge rejects when no Alien gear decoded yet');
  assert(forgeState.resources.steel === 300 && forgeState.resources.silver === 400, 'Undecoded blueprint deducts zero');

  // 5f. Decoded phase_lance_rifle but missing xeno_core salvage -> atomic rollback, 0 delta
  fAlien.unlockedTechs.push('phase_lance_rifle');
  fAlien.salvage.xeno_core = 0;
  seedAlienAscensionOnState(forgeState, fAlien);
  const noSalvRes = applyCivDirectives(forgeState, { commission_alien_forge: 'phase_lance_rifle' });
  assert(!noSalvRes.ok && noSalvRes.rejected.length > 0, 'commission_alien_forge rejects when required Alien salvage missing');
  const postNoSalvAlien = readAlienAscensionFromState(forgeState);
  assert(
    forgeState.resources.steel === 300 &&
      forgeState.resources.silver === 400 &&
      forgeState.resources.component === 20 &&
      postNoSalvAlien.salvage.phase_alloy === 2 &&
      postNoSalvAlien.craftedEquipment.phase_lance_rifle === 0,
    'Salvage shortfall rolls back 100% atomically with 0 delta across materials & salvage',
  );

  // 5g. Full paid craft at operational powered xeno_forge via runXenoForgeCraft -> exact costs deducted
  fAlien.salvage.xeno_core = 2;
  seedAlienAscensionOnState(forgeState, fAlien);
  const rifleCost = ALIEN_BLUEPRINT_CATALOG.phase_lance_rifle.buildMaterials;
  const forgeOk = applyCivDirectives(forgeState, { commission_alien_forge: true });
  assert(forgeOk.ok && Boolean(forgeOk.alienForgeCommissioned), `commission_alien_forge succeeds at powered xeno_forge (got ${JSON.stringify(forgeOk)})`);
  const postCraftAlien = readAlienAscensionFromState(forgeState);
  assert(
    forgeState.resources.steel === 300 - (rifleCost.steel ?? 0) &&
      forgeState.resources.silver === 400 - (rifleCost.silver ?? 0) &&
      forgeState.resources.component === 20 - (rifleCost.component ?? 0),
    `commission_alien_forge deducts exact Steel/Silver/Component (${forgeState.resources.steel}/${forgeState.resources.silver}/${forgeState.resources.component})`,
  );
  assert(
    postCraftAlien.craftedEquipment.phase_lance_rifle === 1 &&
      postCraftAlien.salvage.phase_alloy === 1 &&
      postCraftAlien.salvage.xeno_core === 1,
    'commission_alien_forge persists crafted Phase-Lance Rifle & deducts exact Alien salvage',
  );
  assert(
    !forgeOk.alienForgeCommissioned!.includes('_'),
    `commission_alien_forge Chronicle label is plain English without snake_case ("${forgeOk.alienForgeCommissioned}")`,
  );

  // 5h. Operational powered xeno_lab fallback (without xeno_forge) crafts decoded plasma_edge_glaive with exact real costs
  const labState = makeWave49Colony(490005, 16);
  const lPlan = computeCityMasterplan(labState);
  placeStructure(labState, lPlan.anchor.x + 4, lPlan.anchor.y - 4, 'xeno_lab');
  placeStructure(labState, lPlan.anchor.x + 6, lPlan.anchor.y - 4, 'zero_point_gen');
  markGridDirty(labState);
  const lAlien = createAlienTechAscensionState(490005, 16);
  lAlien.salvage.phase_alloy = 2;
  lAlien.unlockedTechs.push('plasma_edge_glaive');
  seedAlienAscensionOnState(labState, lAlien);
  labState.resources.steel = 200;
  labState.resources.silver = 250;
  labState.resources.component = 15;
  const glaiveCost = ALIEN_BLUEPRINT_CATALOG.plasma_edge_glaive.buildMaterials;
  const labOk = applyCivDirectives(labState, { commission_alien_forge: 'plasma_edge_glaive' });
  const postLabAlien = readAlienAscensionFromState(labState);
  assert(
    labOk.ok &&
      labState.resources.steel === 200 - (glaiveCost.steel ?? 0) &&
      labState.resources.silver === 250 - (glaiveCost.silver ?? 0) &&
      labState.resources.component === 15 - (glaiveCost.component ?? 0) &&
      postLabAlien.craftedEquipment.plasma_edge_glaive === 1 &&
      postLabAlien.salvage.phase_alloy === 1,
    'commission_alien_forge works via operational powered xeno_lab with exact real costs',
  );

  // 5i. Manual mode rejection -> 0 delta
  stopAutopilot(labState);
  const steelPreManualForge = labState.resources.steel;
  const manualForgeRes = applyCivDirectives(labState, { commission_alien_forge: 'plasma_edge_glaive' });
  assert(
    !manualForgeRes.ok && labState.resources.steel === steelPreManualForge,
    'commission_alien_forge strictly rejected in manual mode with 0 delta',
  );

  // =========================================================================
  // 6. Directive 2: expand_city_avenues (Day >= 10, Delegated Mode, Safe Reserves & Bounded <= 4 Real-Cost Batch)
  // =========================================================================
  const aveState = makeWave49Colony(490006, 9);
  aveState.research.unlocked.stonecutting = true;
  aveState.resources.wood = 200;
  aveState.resources.stone = 120;

  // 6a. Day 9 (< 10) -> rejected with 0 delta & 0 blueprints
  const bpsBeforeDay9 = getColonyIndex(aveState).blueprints.length;
  const day9Res = applyCivDirectives(aveState, { expand_city_avenues: true });
  assert(!day9Res.ok && day9Res.rejected.length > 0, 'expand_city_avenues rejects on Day 9 (< 10)');
  assert(
    aveState.resources.wood === 200 &&
      aveState.resources.stone === 120 &&
      getColonyIndex(aveState).blueprints.length === bpsBeforeDay9,
    'Day 9 rejection leaves wood, stone, and blueprints untouched',
  );

  // 6b. Day 12 but manual mode (both stopAutopilot and policy.mode='manual') -> rejected with 0 delta
  aveState.day = 12;
  stopAutopilot(aveState);
  const manualAve1 = applyCivDirectives(aveState, { expand_city_avenues: true });
  assert(!manualAve1.ok && aveState.resources.stone === 120 && aveState.resources.wood === 200, 'expand_city_avenues rejects when Autopilot stopped');

  activateAutopilot(aveState);
  aveState.autonomy!.policy.mode = 'manual';
  const manualAve2 = applyCivDirectives(aveState, { expand_city_avenues: true });
  assert(!manualAve2.ok && aveState.resources.stone === 120 && aveState.resources.wood === 200, 'expand_city_avenues rejects when autonomy policy is manual');
  aveState.autonomy!.policy.mode = 'delegate';

  // 6c. Safe-reserve shortfall (wood < 85 AND stone < 45) -> rejected with 0 delta
  aveState.resources.wood = LEADER_EXPAND_AVENUES_MIN_WOOD - 1;
  aveState.resources.stone = LEADER_EXPAND_AVENUES_MIN_STONE - 1;
  const shortAve = applyCivDirectives(aveState, { expand_city_avenues: true });
  assert(!shortAve.ok && shortAve.rejected.length > 0, 'expand_city_avenues rejects when wood < 85 and stone < 45');
  assert(
    aveState.resources.wood === LEADER_EXPAND_AVENUES_MIN_WOOD - 1 &&
      aveState.resources.stone === LEADER_EXPAND_AVENUES_MIN_STONE - 1 &&
      getColonyIndex(aveState).blueprints.length === bpsBeforeDay9,
    'Reserve shortfall deducts zero wood/stone and places zero blueprints',
  );

  // 6d. Stone-funded Day 12 batch (stone=60 >= 45, wood=30 < 85) -> places exact 4 stone_floor blueprints on Masterplan avenues, -8 Stone, 0 Wood
  aveState.resources.wood = 30;
  aveState.resources.stone = 60;
  const avePlan = computeCityMasterplan(aveState);
  const stoneAveOk = applyCivDirectives(aveState, { expand_city_avenues: true });
  assert(stoneAveOk.ok && Boolean(stoneAveOk.cityAvenuesExpanded), `expand_city_avenues succeeds with stone>=45 (got ${JSON.stringify(stoneAveOk)})`);
  const stoneFloorBps = getColonyIndex(aveState).blueprints.filter(t => t.blueprint?.structure === 'stone_floor');
  assert(
    stoneFloorBps.length === 4 &&
      stoneFloorBps.every(t => isMasterplanAvenueTile(avePlan, t.x, t.y)),
    `expand_city_avenues places exact 4 stone_floor blueprints strictly on Masterplan avenues (got ${stoneFloorBps.length})`,
  );
  assert(
    aveState.resources.stone === 60 - 8 && aveState.resources.wood === 30,
    `expand_city_avenues deducts exact -8 Stone (2/tile) and 0 Wood (stone=${aveState.resources.stone}, wood=${aveState.resources.wood})`,
  );

  // 6e. Wood-only funded batch (wood=100 >= 85, stone=25 < 45, maxTiles=3) -> places exact 3 wood_floor blueprints, -6 Wood, scarce stone untouched!
  aveState.resources.wood = 100;
  aveState.resources.stone = 25;
  const woodAveOk = applyCivDirectives(aveState, { expand_city_avenues: { maxTiles: 3 } });
  assert(woodAveOk.ok && Boolean(woodAveOk.cityAvenuesExpanded), 'expand_city_avenues falls back cleanly to wood_floor when wood>=85 and stone<45');
  const woodFloorBps = getColonyIndex(aveState).blueprints.filter(t => t.blueprint?.structure === 'wood_floor');
  assert(
    woodFloorBps.length === 3 &&
      woodFloorBps.every(t => isMasterplanAvenueTile(avePlan, t.x, t.y)),
    `expand_city_avenues respects bounded maxTiles=3 on Masterplan avenues (got ${woodFloorBps.length})`,
  );
  assert(
    aveState.resources.wood === 100 - 6 && aveState.resources.stone === 25,
    `Wood-only batch deducts exact -6 Wood and leaves scarce stone=25 untouched (wood=${aveState.resources.wood}, stone=${aveState.resources.stone})`,
  );

  // =========================================================================
  // 7. Directive 3: sponsor_schoolhouse_fest (Built school_desk + Safe Reserves + Active Children -> -20 Silver, -4 Meals, +20% Schooling, +4 Bounded Mood)
  // =========================================================================
  const festState = makeWave49Colony(490007, 16);
  const schPlan = computeCityMasterplan(festState);
  setDynasty(festState, makeRichDynasty(festState));
  festState.resources.silver = 80;
  festState.resources.meal = 20;

  // 7a. Missing built school_desk -> rejected with 0 delta
  const noDeskRes = applyCivDirectives(festState, { sponsor_schoolhouse_fest: true });
  assert(!noDeskRes.ok && noDeskRes.rejected.length > 0, 'sponsor_schoolhouse_fest rejects when no school_desk is built');
  assert(
    festState.resources.silver === 80 &&
      festState.resources.meal === 20 &&
      getDynasty(festState)!.c[0].sc === 30 &&
      festState.pawns[0].mood === 70,
    'Missing school_desk leaves Silver, Meals, schooling, and mood untouched',
  );

  // Build indoor Schoolhouse desk
  buildEnclosedRoom(festState, schPlan.anchor.x - 6, schPlan.anchor.y - 13, 5, 4, 'stone_wall');
  placeStructure(festState, schPlan.anchor.x - 5, schPlan.anchor.y - 12, 'school_desk');
  markGridDirty(festState);

  // 7b. Safe-reserve shortfalls (silver < 45 OR meal < 12) -> rejected with 0 delta
  festState.resources.silver = LEADER_SCHOOLHOUSE_FEST_MIN_SILVER - 1;
  festState.resources.meal = 20;
  const lowSilverFest = applyCivDirectives(festState, { sponsor_schoolhouse_fest: true });
  assert(!lowSilverFest.ok && lowSilverFest.rejected.length > 0, 'sponsor_schoolhouse_fest rejects when Silver < 45');
  assert(
    festState.resources.silver === LEADER_SCHOOLHOUSE_FEST_MIN_SILVER - 1 &&
      festState.resources.meal === 20 &&
      getDynasty(festState)!.c[0].sc === 30,
    'Silver shortfall leaves Silver, Meals & schooling untouched',
  );

  festState.resources.silver = 80;
  festState.resources.meal = LEADER_SCHOOLHOUSE_FEST_MIN_MEAL - 1;
  const lowMealFest = applyCivDirectives(festState, { sponsor_schoolhouse_fest: true });
  assert(!lowMealFest.ok && lowMealFest.rejected.length > 0, 'sponsor_schoolhouse_fest rejects when Meals < 12');
  assert(
    festState.resources.silver === 80 &&
      festState.resources.meal === LEADER_SCHOOLHOUSE_FEST_MIN_MEAL - 1 &&
      getDynasty(festState)!.c[0].sc === 30,
    'Meal shortfall leaves Silver, Meals & schooling untouched',
  );

  // 7c. No active colony children (only infant st=0 & young adult st=3) -> rejected with 0 delta
  const noActiveKidsState = makeWave49Colony(490008, 16);
  const nkPlan = computeCityMasterplan(noActiveKidsState);
  placeStructure(noActiveKidsState, nkPlan.anchor.x - 5, nkPlan.anchor.y - 12, 'school_desk');
  markGridDirty(noActiveKidsState);
  const onlyInactive = makeRichDynasty(noActiveKidsState);
  onlyInactive.c = onlyInactive.c.filter(c => c.st === 0 || c.st === 3);
  setDynasty(noActiveKidsState, onlyInactive);
  noActiveKidsState.resources.silver = 80;
  noActiveKidsState.resources.meal = 20;
  const noKidsRes = applyCivDirectives(noActiveKidsState, { sponsor_schoolhouse_fest: true });
  assert(!noKidsRes.ok && noKidsRes.rejected.length > 0, 'sponsor_schoolhouse_fest rejects when no active children exist');
  assert(
    noActiveKidsState.resources.silver === 80 && noActiveKidsState.resources.meal === 20,
    'No active children leaves Silver & Meals untouched',
  );

  // 7d. Valid funded Schoolhouse Festival -> exact -20 Silver, -4 Meals, +20% schooling (capped 100), +4 bounded mood, plain-English Chronicle
  festState.resources.silver = 60;
  festState.resources.meal = 15;
  const festOk = applyCivDirectives(festState, { sponsor_schoolhouse_fest: true });
  assert(festOk.ok && Boolean(festOk.schoolhouseFestSponsored), `sponsor_schoolhouse_fest succeeds (got ${JSON.stringify(festOk)})`);
  assert(
    festState.resources.silver === 60 - LEADER_SCHOOLHOUSE_FEST_SILVER_COST &&
      festState.resources.meal === 15 - LEADER_SCHOOLHOUSE_FEST_MEAL_COST,
    `Exact -20 Silver & -4 Meals deducted (silver=${festState.resources.silver}, meal=${festState.resources.meal})`,
  );
  const festKids = getDynasty(festState)!.c;
  assert(
    festKids[0].sc === 30 + LEADER_SCHOOLHOUSE_FEST_SCHOOL_BOOST_PCT,
    `Active child Sora schooling boosted +20% (30 -> 50, got ${festKids[0].sc})`,
  );
  assert(festKids[1].sc === 100, `Active apprentice Taro schooling caps cleanly at 100% (88 -> 100, got ${festKids[1].sc})`);
  assert(festKids[2].sc === 0, 'Infant Mina (st=0) untouched by sponsor_schoolhouse_fest');
  assert(festKids[3].sc === 100, 'Graduated Kael (st=3) remains 100');
  assert(
    festState.pawns[0].mood === 70 + LEADER_SCHOOLHOUSE_FEST_MOOD_BONUS &&
      festState.pawns[1].mood === 100,
    `Colony mood boosted +4 and strictly bounded <= 100 (p0=${festState.pawns[0].mood}, p1=${festState.pawns[1].mood})`,
  );
  assert(
    festState.pawns.every(p => p.thoughts.some(th => th.id === 'schoolhouse_fest' && th.moodDelta === 4)),
    'Every living local colonist receives bounded +4 Schoolhouse Festival thought',
  );
  assert(
    !festOk.schoolhouseFestSponsored!.includes('_'),
    `Schoolhouse Festival Chronicle label is plain English with zero snake_case ("${festOk.schoolhouseFestSponsored}")`,
  );

  // 7e. Manual mode rejection -> 0 delta
  stopAutopilot(festState);
  const silverPreManualFest = festState.resources.silver;
  const mealPreManualFest = festState.resources.meal;
  const manualFestRes = applyCivDirectives(festState, { sponsor_schoolhouse_fest: true });
  assert(
    !manualFestRes.ok &&
      festState.resources.silver === silverPreManualFest &&
      festState.resources.meal === mealPreManualFest,
    'sponsor_schoolhouse_fest strictly rejected in manual mode with 0 delta',
  );

  // =========================================================================
  // 8. Parser Security, Suite 149 Crew Isolation, Suite 137 Hybrid Council & Suite 312 Coexistence
  // =========================================================================
  const badParsed = parseLeaderDirectives(
    {
      commission_alien_forge: `invalid_${secretLeak}`,
      expand_city_avenues: { maxTiles: 99 },
      sponsor_schoolhouse_fest: { childId: '<img src=x>' },
    },
    secretLeak,
  );
  assert(badParsed === undefined, 'parseLeaderDirectives safely ignores invalid/secret Wave 49 payloads');

  const goodParsed = parseLeaderDirectives({
    commission_alien_forge: 'phase_lance_rifle',
    expand_city_avenues: { maxTiles: 3 },
    sponsor_schoolhouse_fest: true,
  });
  assert(
    goodParsed?.commission_alien_forge === 'phase_lance_rifle' &&
      typeof goodParsed?.expand_city_avenues === 'object' &&
      goodParsed.expand_city_avenues.maxTiles === 3 &&
      goodParsed?.sponsor_schoolhouse_fest === true,
    'parseLeaderDirectives parses all 3 valid Wave 49 Leader directives',
  );

  // Suite 312 coexistence check: Wave 44 keys remain intact
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('fund_innovation') &&
      ALLOWED_LEADER_VOTE_KEYS.has('sponsor_schooling') &&
      ALLOWED_LEADER_VOTE_KEYS.has('propose_frontier_doctrine'),
    'Suite 312 coexistence: all 3 Wave 44 keys remain in ALLOWED_LEADER_VOTE_KEYS',
  );

  // End-to-end Hybrid Council (Suite 137 + Suite 149 Crew isolation for ALL 3 Wave 49 directives)
  const councilState = makeWave49Colony(490009, 18);
  const cPlan = computeCityMasterplan(councilState);
  councilState.research.unlocked.stonecutting = true;
  buildEnclosedRoom(councilState, cPlan.anchor.x - 6, cPlan.anchor.y - 13, 5, 4, 'stone_wall');
  placeStructure(councilState, cPlan.anchor.x - 5, cPlan.anchor.y - 12, 'school_desk');
  placeStructure(councilState, cPlan.anchor.x + 4, cPlan.anchor.y - 4, 'xeno_forge');
  placeStructure(councilState, cPlan.anchor.x + 6, cPlan.anchor.y - 4, 'zero_point_gen');
  markGridDirty(councilState);

  const cAlien = createAlienTechAscensionState(490009, 18);
  cAlien.salvage.phase_alloy = 2;
  cAlien.salvage.xeno_core = 2;
  cAlien.unlockedTechs.push('phase_lance_rifle');
  seedAlienAscensionOnState(councilState, cAlien);
  setDynasty(councilState, makeRichDynasty(councilState));

  councilState.resources.steel = 300;
  councilState.resources.silver = 400;
  councilState.resources.component = 20;
  councilState.resources.stone = 100;
  councilState.resources.meal = 30;

  activateAutopilot(councilState);
  startHandsFree(councilState);
  clearAdvice(councilState);
  clearCouncilFeed(councilState);

  const councilBrief = briefFor(councilState);
  const councilCrewOpts = crewFor(councilState, councilBrief);
  const councilCiv = adviserContext(councilState);
  assert(
    councilBrief.options.length >= 2 && (councilCrewOpts[0]?.length ?? 0) >= 2,
    `Hybrid Council exposes >=2 safe options & >=2 crew candidates (opts=${councilBrief.options.length}, crew=${councilCrewOpts[0]?.length})`,
  );

  // Verify Crew smuggling EACH of the 3 Wave 49 Leader directives is rejected by Suite 149!
  for (const smuggledKey of [
    'commission_alien_forge',
    'expand_city_avenues',
    'sponsor_schoolhouse_fest',
  ] as const) {
    const rogueVote = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-5-mini',
        crewModel: 'gpt-5-nano',
        civContext: councilCiv,
        secretToBlock: secretLeak,
      },
      councilBrief,
      councilCrewOpts,
      async req => {
        if (req.role === 'leader') {
          return JSON.stringify({
            choice: 0,
            reason: 'Commission Alien Forge, pave Masterplan avenues, and celebrate our students.',
            commission_alien_forge: 'phase_lance_rifle',
            expand_city_avenues: { maxTiles: 2 },
            sponsor_schoolhouse_fest: true,
            leader_speech: 'Our city, schoolhouse, and Xeno-Forge rise together!',
          });
        }
        return JSON.stringify({
          choice: 0,
          reason: `Crew attempting forbidden ${smuggledKey}.`,
          [smuggledKey]: true,
        });
      },
    );
    assert(
      rogueVote.memberFailed === true && rogueVote.worker === undefined,
      `Suite 149: Crew model attempting ${smuggledKey} is strictly rejected`,
    );
  }

  // Now run the final Council vote & apply all 3 Leader directives atomically via acceptLiveAdviceResult
  const finalVote = await requestCouncilAdvice(
    {
      provider: 'openai',
      leaderModel: 'gpt-5-mini',
      crewModel: 'gpt-5-nano',
      civContext: councilCiv,
      secretToBlock: secretLeak,
    },
    councilBrief,
    councilCrewOpts,
    async req => {
      if (req.role === 'leader') {
        return JSON.stringify({
          choice: 0,
          reason: 'Forge alien gear, expand Masterplan stone avenues, and host a Schoolhouse Festival.',
          commission_alien_forge: 'phase_lance_rifle',
          expand_city_avenues: { maxTiles: 2 },
          sponsor_schoolhouse_fest: true,
          leader_speech: 'Avenues, scholars, and Xeno-Forge lead our frontier!',
        });
      }
      return JSON.stringify({
        choice: 0,
        reason: 'Crew trying to sneak expand_city_avenues.',
        expand_city_avenues: true,
      });
    },
  );

  assert(
    finalVote.directives?.commission_alien_forge === 'phase_lance_rifle' &&
      typeof finalVote.directives?.expand_city_avenues === 'object' &&
      finalVote.directives.expand_city_avenues.maxTiles === 2 &&
      finalVote.directives?.sponsor_schoolhouse_fest === true,
    'Leader vote preserves all 3 validated Wave 49 directives',
  );

  const accepted = acceptLiveAdviceResult(
    councilState,
    councilBrief,
    finalVote.choice,
    finalVote.reason,
    0,
    {
      provider: 'openai',
      leaderModel: 'gpt-5-mini',
      crewModel: 'gpt-5-nano',
      crewFallback: finalVote.memberFailed,
      directives: finalVote.directives,
      secrets: [secretLeak],
    },
  );
  assert(
    accepted.ok,
    `acceptLiveAdviceResult applies all 3 Leader Wave 49 directives cleanly (got ${JSON.stringify(accepted)})`,
  );
  assert(
    councilState.resources.steel === 300 - (rifleCost.steel ?? 0) &&
      councilState.resources.silver === 400 - (rifleCost.silver ?? 0) - LEADER_SCHOOLHOUSE_FEST_SILVER_COST &&
      councilState.resources.component === 20 - (rifleCost.component ?? 0) &&
      councilState.resources.stone === 100 - 4 &&
      councilState.resources.meal === 30 - LEADER_SCHOOLHOUSE_FEST_MEAL_COST,
    `Council Leader debited exact combined costs (steel=${councilState.resources.steel}, silver=${councilState.resources.silver}, comp=${councilState.resources.component}, stone=${councilState.resources.stone}, meal=${councilState.resources.meal})`,
  );

  const snapDir = getCivDirectives(councilState);
  assert(Boolean(snapDir?.lastAlienForgeOutcome), 'getCivDirectives records lastAlienForgeOutcome');
  assert(Boolean(snapDir?.lastCityAvenuesOutcome), 'getCivDirectives records lastCityAvenuesOutcome');
  assert(Boolean(snapDir?.lastSchoolhouseFestOutcome), 'getCivDirectives records lastSchoolhouseFestOutcome');

  const feed = getCouncilFeed(councilState);
  assert(feed.length >= 2, 'Suite 137: Council feed logs Leader applied + Crew fallback');
  assert(!JSON.stringify(feed).includes(secretLeak), 'Suite 137: zero secret leak in council feed');

  return {
    passed: true,
    assertions,
    summary:
      'Wave 49 Track 1 Leader LLM Alien Forge, Masterplan City & Schoolhouse Directives: compact read-only telemetry (civStage, cityGrid, alienGrid +5000W Zero-Point) within <=1600 early / <=1650 max-stress brief budget (Suite 108 zero-mutation & zero-PII/secret clean; direct engine/cityMasterplan/civilizationMissionDirector/alienTechAscension imports; zero liveRuntimeBridge & zero Math.random), 3 paid zero-freebie Leader-only directives (commission_alien_forge via powered xeno_forge/xeno_lab, expand_city_avenues Day 10+ delegated <=4 real-cost Masterplan tiles, sponsor_schoolhouse_fest built school_desk -20 Silver/-4 Meals +20% schooling/+4 bounded mood) with atomic rollback, and Suite 149 Crew isolation + Suite 137 Hybrid Council + Suite 312 intact',
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave49LlmAlienCity');

if (isCli) {
  runWave49LlmAlienCityTests()
    .then(res => {
      console.log(`PASS [wave49LlmAlienCity]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
