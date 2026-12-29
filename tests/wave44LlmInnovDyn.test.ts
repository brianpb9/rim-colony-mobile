import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_FUND_INNOVATION_COMPONENT_COST,
  LEADER_FUND_INNOVATION_SILVER_COST,
  LEADER_FUND_INNOVATION_STEEL_COST,
  LEADER_PROPOSE_DOCTRINE_MAX_ACTIVE,
  LEADER_PROPOSE_DOCTRINE_SILVER_COST,
  LEADER_SPONSOR_SCHOOLING_BOOST_PCT,
  LEADER_SPONSOR_SCHOOLING_MEAL_COST,
  LEADER_SPONSOR_SCHOOLING_SILVER_COST,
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
import { markGridDirty } from '../src/game/colonyIndex';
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
import {
  FRONTIER_DOMAINS,
  getExperimentalInnovationDef,
} from '../src/game/systems/experimentalInnovation';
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

interface CompactDynastyInnovFixture {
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
    m?: string;
    mn?: string;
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
  row[x].structure = {
    type,
    hp: spec.hp,
    maxHp: spec.hp,
  };
}

function makeWave44Colony(seed = 440401, day = 16): GameState {
  const s = runWithClock({ rng: seed, sequence: 144000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 44 InnovDyn Colony ${seed}`,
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
  const { x: lx, y: ly } = s.landing!;
  for (let i = 0; i < crew.length; i++) {
    crew[i].x = lx - 2 + i;
    crew[i].y = ly + 2;
    crew[i].weapon = 'rifle';
    crew[i].skills.shooting = 8;
    crew[i].skills.melee = 7;
    crew[i].skills.construction = 9;
    crew[i].skills.growing = 9;
    crew[i].skills.mining = 8;
    crew[i].skills.intellectual = 10;
    crew[i].age = 27;
    crew[i].isYouth = false;
    crew[i].hp = crew[i].maxHp;
    crew[i].food = 90;
    crew[i].rest = 90;
    crew[i].joy = 85;
    crew[i].downed = false;
    crew[i].drafted = false;
    crew[i].bleeding = 0;
    crew[i].gearLocked = false;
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
    batteryCharge: 350,
    alerts: [],
    eventHistory: [],
    campNews: undefined,
  });

  Object.assign(s.resources, {
    wood: 220,
    stone: 140,
    steel: 260,
    raw_food: 50,
    meal: 36,
    medicine: 12,
    silver: 320,
    component: 12,
    chemfuel: 90,
  });

  const { x, y } = s.landing!;
  placeStructure(s, x - 1, y, 'bed');
  placeStructure(s, x + 1, y, 'shelf');
  placeStructure(s, x, y + 1, 'stove');
  placeStructure(s, x + 2, y - 1, 'research_bench');
  if (s.tiles[y + 3]?.[x + 2]) {
    s.tiles[y + 3][x + 2].terrain = 'soil';
    s.tiles[y + 3][x + 2].natural = 'none';
    s.tiles[y + 3][x + 2].zone = 'grow';
    s.tiles[y + 3][x + 2].crop = 'rice';
    s.tiles[y + 3][x + 2].cropGrowth = 1;
    s.tiles[y + 3][x + 2].naturalHp = 30;
  }
  if (s.tiles[y - 3]?.[x + 3]) {
    s.tiles[y - 3][x + 3].terrain = 'soil';
    s.tiles[y - 3][x + 3].natural = 'none';
    s.tiles[y - 3][x + 3].structure = null;
    s.tiles[y - 3][x + 3].blueprint = { structure: 'bed', progress: 0, workRequired: 2.5 };
  }
  if (s.tiles[y + 2]?.[x - 3]) {
    s.tiles[y + 2][x - 3].terrain = 'soil';
    s.tiles[y + 2][x - 3].structure = null;
    s.tiles[y + 2][x - 3].natural = 'tree';
    s.tiles[y + 2][x - 3].naturalHp = 30;
    s.tiles[y + 2][x - 3].designation = 'chop';
  }
  markGridDirty(s);
  activateAutopilot(s);
  return s;
}

function setDynastyInnov(s: GameState, data: CompactDynastyInnovFixture): void {
  const aug = s as GameState & { livingExpansion?: Record<string, unknown> };
  if (!aug.livingExpansion) aug.livingExpansion = {};
  aug.livingExpansion.dynastyInnov = data;
}

function getDynastyInnov(s: GameState): CompactDynastyInnovFixture | undefined {
  const aug = s as GameState & { livingExpansion?: { dynastyInnov?: CompactDynastyInnovFixture } };
  return aug.livingExpansion?.dynastyInnov;
}

function makeRichDynastyInnovFixture(s: GameState): CompactDynastyInnovFixture {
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
        d: 12,
        h: 'House Hearthstone',
        v: 'Town Hearth',
      },
    ],
    c: [
      {
        id: 'c1',
        n: 'Sora',
        pa: p0.name,
        pb: p1.name,
        bd: 13,
        st: 1, // child
        sc: 32,
        tr: 'quick_learner',
      },
      {
        id: 'c2',
        n: 'Taro',
        pa: p0.name,
        pb: p1.name,
        bd: 12,
        st: 2, // apprentice
        sc: 70,
        tr: 'steady_hands',
      },
      {
        id: 'c3',
        n: 'Mina',
        pa: p0.name,
        pb: p1.name,
        bd: 16,
        st: 0, // infant (not school age)
        sc: 0,
        tr: 'curious',
      },
      {
        id: 'c4',
        n: 'Kael',
        pa: p0.name,
        pb: p1.name,
        bd: 6,
        st: 3, // young_adult (already graduated)
        sc: 100,
        tr: 'iron_will',
        gd: 15,
      },
    ],
    i: [
      {
        id: 'geothermal_greenhouse_dome',
        pid: p0.id,
        pn: p0.name,
        d: 14,
        st: 1, // active in_progress
        pr: 50,
        fc: 1,
      },
      {
        id: 'acoustic_peace_bell',
        pid: p1.id,
        pn: p1.name,
        d: 15,
        st: 0, // proposed ready
        pr: 0,
        fc: 0,
      },
    ],
  };
}

export async function runWave44LlmInnovDynTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave44LlmInnovDyn]: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Static architecture hygiene: direct experimentalInnovation import, ZERO liveRuntimeBridge
  // =========================================================================
  const adviserSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/game/ai/adviser.ts'),
    'utf8',
  );
  assert(
    adviserSrc.includes("from '../systems/experimentalInnovation'"),
    'adviser.ts must import directly from ../systems/experimentalInnovation',
  );
  assert(
    !/import[^;]*liveRuntimeBridge/.test(adviserSrc),
    'adviser.ts must have ZERO liveRuntimeBridge imports',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('fund_innovation'),
    'ALLOWED_LEADER_VOTE_KEYS must include fund_innovation',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('sponsor_schooling'),
    'ALLOWED_LEADER_VOTE_KEYS must include sponsor_schooling',
  );
  assert(
    ALLOWED_LEADER_VOTE_KEYS.has('propose_frontier_doctrine'),
    'ALLOWED_LEADER_VOTE_KEYS must include propose_frontier_doctrine',
  );

  // =========================================================================
  // 2. Early Day 1 colony: zero Wave 44 telemetry, <= 1600 brief budget, Suite 108 zero-mutation & zero-PII
  // =========================================================================
  const earlyState = makeWave44Colony(440001, 1);
  const earlyBefore = JSON.stringify(earlyState);
  const earlyBrief = buildColonyBrief(earlyState);
  const earlyAfter = JSON.stringify(earlyState);
  assert(earlyBefore === earlyAfter, 'Suite 108: buildColonyBrief must perform ZERO mutations on early colony');
  assert(earlyBrief.civ.innovActive === undefined, 'Early Day 1 colony omits innovActive');
  assert(earlyBrief.civ.innovReady === undefined, 'Early Day 1 colony omits innovReady');
  assert(earlyBrief.civ.marriages === undefined, 'Early Day 1 colony omits marriages');
  assert(earlyBrief.civ.schoolKids === undefined, 'Early Day 1 colony omits schoolKids');
  const earlyJson = JSON.stringify(earlyBrief);
  assert(
    earlyJson.length <= 1600,
    `Early colony brief must stay strictly <= 1600 chars (got ${earlyJson.length})`,
  );
  for (const p of earlyState.pawns) {
    assert(!earlyJson.includes(p.name), `Suite 108 zero-PII: early brief must not leak "${p.name}"`);
  }

  // =========================================================================
  // 3. Read-only telemetry from livingExpansion.dynastyInnov + zero-mutation + zero-PII + sanitization
  // =========================================================================
  const telState = makeWave44Colony(440002, 16);
  setDynastyInnov(telState, makeRichDynastyInnovFixture(telState));
  const telBefore = JSON.stringify(telState);
  const telCiv = adviserContext(telState);
  const telBrief = buildColonyBrief(telState);
  const telAfter = JSON.stringify(telState);
  assert(telBefore === telAfter, 'Suite 108: adviserContext/buildColonyBrief must perform ZERO mutations on dynastyInnov');
  assert(
    telCiv.innovActive === 'geothermal_greenhouse_dome',
    `Expected innovActive=geothermal_greenhouse_dome, got ${telCiv.innovActive}`,
  );
  assert(telCiv.innovReady === 1, `Expected innovReady=1, got ${telCiv.innovReady}`);
  assert(telCiv.marriages === 1, `Expected marriages=1, got ${telCiv.marriages}`);
  assert(
    telCiv.schoolKids === 2,
    `Expected schoolKids=2 (child+apprentice only, excluding infant & young_adult), got ${telCiv.schoolKids}`,
  );
  const telBriefJson = JSON.stringify(telBrief);
  assert(
    telBriefJson.length <= 1650,
    `Active dynasty/innovation brief must stay <= 1650 chars (got ${telBriefJson.length})`,
  );
  for (const forbidden of ['Sora', 'Taro', 'Mina', 'Kael', 'House Hearthstone', ...telState.pawns.map(p => p.name)]) {
    assert(
      !telBriefJson.includes(forbidden),
      `Suite 108 zero-PII: brief must not leak dynasty name/house "${forbidden}"`,
    );
  }

  // Sanitization check via requestCouncilAdvice prompt inspection (XSS/secret blocked in innovActive)
  let capturedPrompt = '';
  let capturedInstructions = '';
  const secretLeak = 'sk-proj-wave44secret9999';
  const poisonedCiv = {
    ...telCiv,
    innovActive: `<script>${secretLeak}</script>`,
    innovReady: 999,
    marriages: 500,
    schoolKids: -4,
  };
  const rawSanitizeBrief = briefFor(telState);
  const sanitizeBrief =
    rawSanitizeBrief.options.length >= 2
      ? rawSanitizeBrief
      : {
          ...rawSanitizeBrief,
          options: [
            { id: 0, job: 'build', label: 'Build frontier workshop', score: 82 },
            { id: 1, job: 'harvest', label: 'Harvest colony crops', score: 74 },
          ] as typeof rawSanitizeBrief.options,
        };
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
      return JSON.stringify({ choice: 0, reason: 'Steady frontier leadership.' });
    },
  );
  assert(!capturedPrompt.includes(secretLeak), 'sanitizeCivContextForPrompt strips secret from innovActive');
  assert(!capturedPrompt.includes('<script>'), 'sanitizeCivContextForPrompt strips unsafe HTML from innovActive');
  const parsedPrompt = JSON.parse(capturedPrompt);
  assert(parsedPrompt.civ.innovActive === undefined, 'Unsafe innovActive is dropped during prompt sanitization');
  assert(parsedPrompt.civ.innovReady === 9, `innovReady clamped to 9, got ${parsedPrompt.civ.innovReady}`);
  assert(parsedPrompt.civ.marriages === 99, `marriages clamped to 99, got ${parsedPrompt.civ.marriages}`);
  assert(parsedPrompt.civ.schoolKids === undefined, 'Negative schoolKids sanitized to 0 and omitted');
  assert(
    capturedInstructions.includes('"fund_innovation"') &&
      capturedInstructions.includes('"sponsor_schooling"') &&
      capturedInstructions.includes('"propose_frontier_doctrine"'),
    'leaderInstructions must document all 3 Wave 44 Innovation & Dynasty directives',
  );

  // =========================================================================
  // 4. Max-stress brief budget <= 1650 chars with ALL systems + Wave 44 active
  // =========================================================================
  const stressState = makeWave44Colony(440003, 22);
  stressState.resources.component = 14;
  stressState.resources.chemfuel = 95;
  registerAutonomousCity(stressState, {
    cityId: 'echo_w44_city_1',
    cityName: 'Ironhaven',
    factionId: 'traders',
    leader: {
      id: 'off_w44_1',
      name: 'Mayor Sol',
      title: 'mayor',
      trait: 'mercantile',
      approval: 80,
      tenureDays: 10,
    },
    council: [],
    policy: 'open_trade',
    isEchoOrigin: true,
    population: 16,
    reserves: { meals: 90, steel: 140, wood: 160, silver: 260 },
    officialRelations: { colony_home: 50 },
    treaties: ['mutual_trade_pact'],
  });
  stepRegionalMarketCycle(stressState);
  generateArtisanContract(stressState, { force: true });
  awardFrontierRelic(stressState, 'archon_solar_lens');

  const court = createInitialNorlandCourtCombatState();
  court.mandates.push(issueStewardMandate(stressState.pawns[0].id, 3, 18));
  court.nobles.push({
    nobleId: 'noble_schemer_44',
    name: 'Lady Vex',
    loyalty: 25,
    ambition: 90,
    jealousy: 55,
    companionLongingDays: 2,
    personalSilver: 60,
    isSchemer: true,
    coupPlotProgress: 40,
  });
  const horses = spawnWildHorses([], 22, 44003, 2);
  const gov = { ...createInitialGovernmentState({ lastStepDay: 22 }), dictatorshipDrift: 40 };
  const pets = createMayorPetsCivState();
  const petRes = adoptCompanionPet(pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stressState.pawns[0].id,
    bondedMasterName: stressState.pawns[0].name,
    day: 22,
    seed: 44003,
  });
  pets.pets = petRes.pets;
  attachWave31AdviserState(stressState, { horses, norland: court, government: gov, mayorPets: pets });

  const emergent = createInitialEmergentSandboxState(44003);
  emergent.aiSchism.stage = 'civic_proposal';
  emergent.blackMarket.smugglingHeat = 22;
  buildForbiddenInvention(emergent, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(emergent, {
    id: 'nem-w44',
    name: 'Exile Kael',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(emergent, nem.returnDay);
  attachWave33EmergentState(stressState, emergent);

  let fed = createInitialFederationState({
    seed: 44003,
    day: 22,
    charterName: 'Frontier Pact',
    homeName: 'Home',
    homePopulation: 6,
    homeGarrisonPower: 80,
    homeStockpile: { steel: 200, meal: 50, silver: 200 },
  });
  fed = addFederationMember(fed, {
    id: 'outpost_beta',
    name: 'Outpost Beta',
    population: 5,
    garrisonPower: 50,
    loyalty: 40,
  }).state;
  attachWave35FederationState(stressState, fed);

  let orbital = createInitialCommsOrbitalPodsState({ seed: 44003, day: 22 });
  const orbPool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  const c1 = buildCommsStructure(orbital, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: orbPool,
    unlockedTechs: ['electricity', 'transport_pods'],
  });
  orbital = c1.state;
  orbital = generateOrbitalTradeShip(orbital, 22).state;
  attachWave38OrbitalState(stressState, orbital);

  let anom = createInitialAnomalyOdysseyState({ seed: 44003, day: 22 });
  const anomPool = { wood: 400, stone: 400, steel: 800, component: 40, chemfuel: 300, silver: 500 };
  anom = awakenVoidMonolith(anom, { day: 22, resources: anomPool }).state;
  anom = buildContainmentCell(anom, { x: 12, y: 12, resources: anomPool }).state;
  anom = captureAnomalyEntity(anom, { entityId: 'sightstealer', cellId: anom.cells[0].id, day: 22, resources: anomPool }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'gravcore', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = installOrUpgradeGravshipModule(anom, { moduleId: 'thrusters', resources: anomPool, unlockedTechs: ['electricity', 'gravship_propulsion'] }).state;
  anom = refuelGravship(anom, { amount: 120, resources: anomPool }).state;
  attachWave38AnomalyOdysseyState(stressState, anom);
  attachWave40HelperMechs(stressState, [
    { id: 'mech_1', kind: 'agrihand', active: true, builtDay: 18 },
  ]);

  const siege = createInitialStrategicSiegeState(44003, 22);
  launchStrategicRaid(siege, {
    colonyDay: 22,
    colonyWealth: 18000,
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
  setDynastyInnov(stressState, makeRichDynastyInnovFixture(stressState));

  const stressBrief = buildColonyBrief(stressState);
  const stressJson = JSON.stringify(stressBrief);
  assert(
    stressJson.length <= 1650,
    `Max-stress colony brief with ALL systems + Wave 44 must stay <= 1650 chars (got ${stressJson.length})`,
  );
  for (const p of stressState.pawns) {
    assert(!stressJson.includes(p.name), `Max-stress brief must not leak colonist name "${p.name}"`);
  }

  // =========================================================================
  // 5. Directive 1: fund_innovation (real Steel/Silver/Component debit + atomic rollback)
  // =========================================================================
  const fundState = makeWave44Colony(440004, 16);
  setDynastyInnov(fundState, makeRichDynastyInnovFixture(fundState));

  // 5a. Shortfall on Component alone -> atomic zero-mutation rollback
  fundState.resources.steel = 120;
  fundState.resources.silver = 150;
  fundState.resources.component = 0;
  const fundShortSnap = JSON.stringify(getDynastyInnov(fundState));
  const fundShortRes = applyCivDirectives(fundState, { fund_innovation: 'acoustic_peace_bell' });
  assert(!fundShortRes.ok && fundShortRes.rejected.length > 0, 'fund_innovation rejects on Component shortfall');
  assert(fundState.resources.steel === 120, 'Component shortfall leaves Steel untouched');
  assert(fundState.resources.silver === 150, 'Component shortfall leaves Silver untouched');
  assert(fundState.resources.component === 0, 'Component shortfall leaves Component untouched');
  assert(JSON.stringify(getDynastyInnov(fundState)) === fundShortSnap, 'Shortfall leaves dynastyInnov untouched');

  // 5b. Shortfall on Steel alone -> atomic zero-mutation rollback
  fundState.resources.steel = LEADER_FUND_INNOVATION_STEEL_COST - 1;
  fundState.resources.silver = 150;
  fundState.resources.component = 5;
  const fundSteelShort = applyCivDirectives(fundState, { fund_innovation: 'acoustic_peace_bell' });
  assert(!fundSteelShort.ok && fundSteelShort.rejected.length > 0, 'fund_innovation rejects on Steel shortfall');
  assert(fundState.resources.steel === LEADER_FUND_INNOVATION_STEEL_COST - 1, 'Steel shortfall leaves Steel untouched');
  assert(fundState.resources.silver === 150, 'Steel shortfall leaves Silver untouched');
  assert(fundState.resources.component === 5, 'Steel shortfall leaves Component untouched');

  // 5c. Valid funding of proposed innovation (0% -> 50%, st=1, exact resource debit)
  fundState.resources.steel = 200;
  fundState.resources.silver = 200;
  fundState.resources.component = 6;
  const fundOk1 = applyCivDirectives(fundState, { fund_innovation: 'acoustic_peace_bell' });
  assert(fundOk1.ok && Boolean(fundOk1.innovationFunded), 'fund_innovation succeeds on proposed innovation');
  assert(
    fundState.resources.steel === 200 - LEADER_FUND_INNOVATION_STEEL_COST,
    `Expected Steel=${200 - LEADER_FUND_INNOVATION_STEEL_COST}, got ${fundState.resources.steel}`,
  );
  assert(
    fundState.resources.silver === 200 - LEADER_FUND_INNOVATION_SILVER_COST,
    `Expected Silver=${200 - LEADER_FUND_INNOVATION_SILVER_COST}, got ${fundState.resources.silver}`,
  );
  assert(
    fundState.resources.component === 6 - LEADER_FUND_INNOVATION_COMPONENT_COST,
    `Expected Component=${6 - LEADER_FUND_INNOVATION_COMPONENT_COST}, got ${fundState.resources.component}`,
  );
  const bellAfter1 = getDynastyInnov(fundState)!.i.find(x => x.id === 'acoustic_peace_bell')!;
  assert(bellAfter1.st === 1 && bellAfter1.pr === 50 && bellAfter1.fc === 1, 'Proposed innovation advances to active 50% (fc=1)');

  // 5d. Second funding reaches 100% breakthrough (st=2, tb+=1)
  const fundOk2 = applyCivDirectives(fundState, { fund_innovation: 'acoustic_peace_bell' });
  assert(fundOk2.ok && Boolean(fundOk2.innovationFunded), 'Second fund_innovation reaches 100% breakthrough');
  const bellAfter2 = getDynastyInnov(fundState)!.i.find(x => x.id === 'acoustic_peace_bell')!;
  assert(bellAfter2.st === 2 && bellAfter2.pr === 100 && bellAfter2.bd === 16, 'Breakthrough sets st=2, pr=100, bd=day');
  assert(getDynastyInnov(fundState)!.tb === 1, 'Breakthrough increments totalBreakthroughs');

  // 5e. Already completed innovation rejected with zero deduction
  const steelPreDup = fundState.resources.steel;
  const silverPreDup = fundState.resources.silver;
  const compPreDup = fundState.resources.component;
  const fundDoneRes = applyCivDirectives(fundState, { fund_innovation: 'acoustic_peace_bell' });
  assert(!fundDoneRes.ok && fundDoneRes.rejected.length > 0, 'Already-completed innovation is rejected');
  assert(
    fundState.resources.steel === steelPreDup &&
      fundState.resources.silver === silverPreDup &&
      fundState.resources.component === compPreDup,
    'Rejected completed innovation deducts zero resources',
  );

  // =========================================================================
  // 6. Directive 2: sponsor_schooling (real 15 Silver + 2 Meals debit + atomic rollback -> +18% schooling)
  // =========================================================================
  const schoolState = makeWave44Colony(440005, 16);
  setDynastyInnov(schoolState, makeRichDynastyInnovFixture(schoolState));

  // 6a. Shortfall on Meals alone -> atomic zero-mutation rollback
  schoolState.resources.silver = 100;
  schoolState.resources.meal = 1;
  const schoolMealShort = applyCivDirectives(schoolState, { sponsor_schooling: true });
  assert(!schoolMealShort.ok && schoolMealShort.rejected.length > 0, 'sponsor_schooling rejects when Meals < 2');
  assert(schoolState.resources.silver === 100 && schoolState.resources.meal === 1, 'Meal shortfall leaves Silver & Meals untouched');
  assert(getDynastyInnov(schoolState)!.c[0].sc === 32, 'Meal shortfall leaves child schooling unchanged');

  // 6b. Shortfall on Silver alone -> atomic zero-mutation rollback
  schoolState.resources.silver = LEADER_SPONSOR_SCHOOLING_SILVER_COST - 1;
  schoolState.resources.meal = 10;
  const schoolSilverShort = applyCivDirectives(schoolState, { sponsor_schooling: true });
  assert(!schoolSilverShort.ok && schoolSilverShort.rejected.length > 0, 'sponsor_schooling rejects when Silver < 15');
  assert(
    schoolState.resources.silver === LEADER_SPONSOR_SCHOOLING_SILVER_COST - 1 &&
      schoolState.resources.meal === 10,
    'Silver shortfall leaves Silver & Meals untouched',
  );

  // 6c. Valid sponsor_schooling: true -> debits 15 Silver + 2 Meals, boosts child + apprentice by +18%, ignores infant & young_adult
  schoolState.resources.silver = 100;
  schoolState.resources.meal = 10;
  const schoolOk = applyCivDirectives(schoolState, { sponsor_schooling: true });
  assert(schoolOk.ok && Boolean(schoolOk.schoolingSponsored), 'sponsor_schooling succeeds with valid reserves');
  assert(
    schoolState.resources.silver === 100 - LEADER_SPONSOR_SCHOOLING_SILVER_COST,
    `Expected Silver=${100 - LEADER_SPONSOR_SCHOOLING_SILVER_COST}, got ${schoolState.resources.silver}`,
  );
  assert(
    schoolState.resources.meal === 10 - LEADER_SPONSOR_SCHOOLING_MEAL_COST,
    `Expected Meals=${10 - LEADER_SPONSOR_SCHOOLING_MEAL_COST}, got ${schoolState.resources.meal}`,
  );
  const kidsAfter = getDynastyInnov(schoolState)!.c;
  assert(
    kidsAfter[0].sc === 32 + LEADER_SPONSOR_SCHOOLING_BOOST_PCT,
    `Child schooling boosted +18% (32 -> 50), got ${kidsAfter[0].sc}`,
  );
  assert(
    kidsAfter[1].sc === 70 + LEADER_SPONSOR_SCHOOLING_BOOST_PCT,
    `Apprentice schooling boosted +18% (70 -> 88), got ${kidsAfter[1].sc}`,
  );
  assert(kidsAfter[2].sc === 0, 'Infant (st=0) is untouched by sponsor_schooling');
  assert(kidsAfter[3].sc === 100, 'Graduated young_adult (st=3) remains 100');

  // 6d. Targeted { childId: 'c2' } caps cleanly at 100% and leaves c1 unchanged
  const schoolTarget = applyCivDirectives(schoolState, { sponsor_schooling: { childId: 'c2' } });
  assert(schoolTarget.ok, 'Targeted sponsor_schooling({ childId }) succeeds');
  assert(getDynastyInnov(schoolState)!.c[1].sc === 100, 'Apprentice schooling caps cleanly at 100%');
  assert(getDynastyInnov(schoolState)!.c[0].sc === 50, 'Non-targeted child remains unchanged');

  // =========================================================================
  // 7. Directive 3: propose_frontier_doctrine (real 20 Silver debit across 6 Frontier Domains when < 2 active)
  // =========================================================================
  const propState = makeWave44Colony(440006, 16);
  propState.resources.silver = 10;

  // 7a. Shortfall on Silver (< 20) -> zero deduction, zero livingExpansion created
  const propShort = applyCivDirectives(propState, { propose_frontier_doctrine: 'cybernetics' });
  assert(!propShort.ok && propShort.rejected.length > 0, 'propose_frontier_doctrine rejects when Silver < 20');
  assert(propState.resources.silver === 10, 'Silver shortfall leaves Silver untouched');
  assert(getDynastyInnov(propState) === undefined, 'Rejected proposal never creates livingExpansion.dynastyInnov');

  // 7b. Valid proposal #1 (domain: cybernetics) -> deducts 20 Silver, adds 1st open proposal
  propState.resources.silver = 100;
  const prop1 = applyCivDirectives(propState, { propose_frontier_doctrine: 'cybernetics' });
  assert(prop1.ok && Boolean(prop1.frontierDoctrineProposed), '1st propose_frontier_doctrine succeeds');
  assert(
    propState.resources.silver === 100 - LEADER_PROPOSE_DOCTRINE_SILVER_COST,
    `Expected Silver=${100 - LEADER_PROPOSE_DOCTRINE_SILVER_COST}, got ${propState.resources.silver}`,
  );
  const prop1Item = getDynastyInnov(propState)!.i[0];
  const prop1Def = getExperimentalInnovationDef(prop1Item.id);
  assert(
    Boolean(prop1Def) && prop1Def!.domain === 'cybernetics' && prop1Item.st === 0,
    '1st proposed innovation belongs to requested cybernetics Frontier Domain with st=0',
  );

  // 7c. Valid proposal #2 (domain: defense) -> deducts 20 Silver, brings open proposals to 2
  const prop2 = applyCivDirectives(propState, { propose_frontier_doctrine: 'defense' });
  assert(prop2.ok && Boolean(prop2.frontierDoctrineProposed), '2nd propose_frontier_doctrine succeeds');
  assert(
    propState.resources.silver === 100 - LEADER_PROPOSE_DOCTRINE_SILVER_COST * 2,
    '2nd proposal deducts exact 20 Silver',
  );
  assert(
    getDynastyInnov(propState)!.i.length === LEADER_PROPOSE_DOCTRINE_MAX_ACTIVE,
    'Open proposals count reaches cap of 2',
  );

  // 7d. 3rd proposal blocked by < 2 active proposals cap -> ZERO Silver deduction
  const silverBeforeCap = propState.resources.silver;
  const propCap = applyCivDirectives(propState, { propose_frontier_doctrine: 'logistics' });
  assert(!propCap.ok && propCap.rejected.length > 0, '3rd proposal rejected when 2 active proposals already exist');
  assert(propState.resources.silver === silverBeforeCap, 'Cap rejection deducts zero Silver');
  assert(getDynastyInnov(propState)!.i.length === 2, 'Cap rejection leaves proposal list length at 2');
  assert(FRONTIER_DOMAINS.length === 6, 'Experimental Innovation catalog spans all 6 Frontier Domains');

  // =========================================================================
  // 8. Parser security & Suite 149 Crew isolation + Suite 137 Hybrid Council end-to-end
  // =========================================================================
  const badParsed = parseLeaderDirectives(
    {
      fund_innovation: `bad_secret_${secretLeak}`,
      sponsor_schooling: { childId: '<img src=x>' },
      propose_frontier_doctrine: 'not_a_domain',
    },
    secretLeak,
  );
  assert(badParsed === undefined, 'parseLeaderDirectives ignores invalid/secret Wave 44 payloads safely');

  const goodParsed = parseLeaderDirectives({
    fund_innovation: true,
    sponsor_schooling: true,
    propose_frontier_doctrine: 'agronomy',
  });
  assert(goodParsed?.fund_innovation === true, 'parseLeaderDirectives parses fund_innovation=true');
  assert(goodParsed?.sponsor_schooling === true, 'parseLeaderDirectives parses sponsor_schooling=true');
  assert(
    goodParsed?.propose_frontier_doctrine === 'agronomy',
    'parseLeaderDirectives parses propose_frontier_doctrine domain',
  );

  // End-to-end Hybrid Council: Leader sends valid directives, Crew tries to smuggle sponsor_schooling -> Crew blocked!
  const councilState = makeWave44Colony(440007, 16);
  const councilDyn = makeRichDynastyInnovFixture(councilState);
  // Keep only 1 open proposal so propose_frontier_doctrine can also succeed in the same council turn
  councilDyn.i = [councilDyn.i[0]];
  setDynastyInnov(councilState, councilDyn);
  activateAutopilot(councilState, true);
  startHandsFree(councilState);
  clearAdvice(councilState);
  clearCouncilFeed(councilState);

  const rawBrief = briefFor(councilState);
  const brief = rawBrief.options.length >= 2
    ? rawBrief
    : {
        ...rawBrief,
        options: [
          { job: 'build', label: 'Expand workshop & quarters', priority: 1 },
          { job: 'research', label: 'Advance colony research', priority: 2 },
        ],
      };
  const rawCrewOpts = crewFor(councilState);
  const crewOpts = (rawCrewOpts[0]?.length ?? 0) >= 2
    ? rawCrewOpts
    : brief.options.map(() => [
        { name: councilState.pawns[0]?.name ?? 'Ada', skill: 9, rest: 82, food: 84 },
        { name: councilState.pawns[1]?.name ?? 'Bram', skill: 8, rest: 78, food: 81 },
      ]);
  const civCtx = adviserContext(councilState);

  const vote = await requestCouncilAdvice(
    {
      provider: 'openai',
      leaderModel: 'gpt-5-mini',
      crewModel: 'gpt-5-nano',
      civContext: civCtx,
      secretToBlock: secretLeak,
    },
    brief,
    crewOpts,
    async req => {
      if (req.role === 'leader') {
        return JSON.stringify({
          choice: 0,
          reason: 'Fund breakthrough, sponsor youth, and chart a new frontier doctrine.',
          fund_innovation: true,
          sponsor_schooling: true,
          propose_frontier_doctrine: 'logistics',
          leader_speech: 'Knowledge and youth build our future!',
        });
      }
      // Crew attempts to smuggle Leader-only directive -> must be rejected by Suite 149!
      return JSON.stringify({
        choice: 0,
        reason: 'Crew trying to sneak schooling decree.',
        sponsor_schooling: true,
      });
    },
  );

  assert(vote.memberFailed === true, 'Suite 149: Crew model attempting sponsor_schooling is strictly rejected');
  assert(vote.directives?.fund_innovation === true, 'Leader vote preserves fund_innovation');
  assert(vote.directives?.sponsor_schooling === true, 'Leader vote preserves sponsor_schooling');
  assert(
    vote.directives?.propose_frontier_doctrine === 'logistics',
    'Leader vote preserves propose_frontier_doctrine',
  );

  const steelBeforeCouncil = councilState.resources.steel;
  const silverBeforeCouncil = councilState.resources.silver;
  const compBeforeCouncil = councilState.resources.component;
  const mealBeforeCouncil = councilState.resources.meal;

  const accepted = acceptLiveAdviceResult(
    councilState,
    brief,
    vote.choice,
    vote.reason,
    0,
    {
      provider: 'openai',
      leaderModel: 'gpt-5-mini',
      crewModel: 'gpt-5-nano',
      crewFallback: vote.memberFailed,
      directives: vote.directives,
      secrets: [secretLeak],
    },
  );
  assert(accepted.ok, `acceptLiveAdviceResult applies all 3 Leader Wave 44 directives cleanly (got ${JSON.stringify(accepted)})`);
  assert(
    councilState.resources.steel === steelBeforeCouncil - LEADER_FUND_INNOVATION_STEEL_COST,
    'Council Leader debited exact 30 Steel for fund_innovation',
  );
  assert(
    councilState.resources.component === compBeforeCouncil - LEADER_FUND_INNOVATION_COMPONENT_COST,
    'Council Leader debited exact 1 Component for fund_innovation',
  );
  assert(
    councilState.resources.meal === mealBeforeCouncil - LEADER_SPONSOR_SCHOOLING_MEAL_COST,
    'Council Leader debited exact 2 Meals for sponsor_schooling',
  );
  assert(
    councilState.resources.silver ===
      silverBeforeCouncil -
        LEADER_FUND_INNOVATION_SILVER_COST -
        LEADER_SPONSOR_SCHOOLING_SILVER_COST -
        LEADER_PROPOSE_DOCTRINE_SILVER_COST,
    'Council Leader debited exact combined 75 Silver (40 + 15 + 20)',
  );

  const snapDir = getCivDirectives(councilState);
  assert(Boolean(snapDir?.lastInnovationFundedOutcome), 'getCivDirectives records lastInnovationFundedOutcome');
  assert(Boolean(snapDir?.lastSchoolingSponsoredOutcome), 'getCivDirectives records lastSchoolingSponsoredOutcome');
  assert(Boolean(snapDir?.lastFrontierDoctrineOutcome), 'getCivDirectives records lastFrontierDoctrineOutcome');

  const feed = getCouncilFeed(councilState);
  assert(feed.length >= 2, 'Suite 137: Council feed logs Leader applied + Crew fallback');
  assert(!JSON.stringify(feed).includes(secretLeak), 'Suite 137: zero secret leak in council feed');

  return {
    passed: true,
    assertions,
    summary:
      'Wave 44 Track 1 Leader LLM Innovation & Dynasty Directives: compact read-only telemetry (innovActive, innovReady, marriages, schoolKids) within <=1600 early / <=1650 max-stress brief budget (Suite 108 zero-mutation & zero-PII clean; direct experimentalInnovation import & zero liveRuntimeBridge imports), 3 paid zero-freebie Leader-only directives (fund_innovation 30 Steel + 40 Silver + 1 Component, sponsor_schooling 15 Silver + 2 Meals -> +18%, propose_frontier_doctrine 20 Silver across 6 Frontier Domains when <2 active) with atomic rollback, and Suite 149 Crew isolation + Suite 137 Hybrid Council intact',
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave44LlmInnovDyn');

if (isCli) {
  runWave44LlmInnovDynTests()
    .then(res => {
      console.log(`PASS [wave44LlmInnovDyn]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
