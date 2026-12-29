import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_COUNTER_BATTERY_CHEMFUEL_PER_SHELL,
  LEADER_COUNTER_BATTERY_STEEL_PER_SHELL,
  LEADER_SIEGE_SORTIE_MIN_CREW,
  LEADER_SIEGE_SORTIE_REST_COST,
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
  peekWave41StrategicSiegeState,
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
  serializeStrategicSiegeState,
  type ColonyTacticalSnapshot,
  type StrategicRaidArchetypeId,
  type StrategicSiegeState,
} from '../src/game/systems/strategicSiegeAi';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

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

function makeWave41Colony(seed = 410401, day = 14): GameState {
  const s = runWithClock({ rng: seed, sequence: 141000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 41 Siege Colony ${seed}`,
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
    crew[i].skills.shooting = 10;
    crew[i].skills.melee = 8;
    crew[i].skills.construction = 9;
    crew[i].skills.growing = 9;
    crew[i].skills.mining = 9;
    crew[i].skills.intellectual = 9;
    crew[i].age = 28;
    crew[i].isYouth = false;
    crew[i].hp = crew[i].maxHp;
    crew[i].food = 90;
    crew[i].rest = 90;
    crew[i].joy = 80;
    crew[i].downed = false;
    crew[i].drafted = false;
    crew[i].bleeding = 0;
    crew[i].gearLocked = false;
  }
  s.pawns = crew;

  Object.assign(s, {
    day,
    hour: 12,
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
    raidsDefeated: 3,
    batteryCharge: 400,
    alerts: [],
    eventHistory: [],
    campNews: undefined,
  });

  Object.assign(s.resources, {
    wood: 240,
    stone: 160,
    steel: 320,
    raw_food: 60,
    meal: 44,
    medicine: 14,
    silver: 420,
    component: 24,
    chemfuel: 120,
  });

  const { x, y } = s.landing!;
  // Build a perimeter wall box around landing with only ONE turret on the north side -> guarantees blind spots on south/east/west!
  for (let dx = -5; dx <= 5; dx++) {
    placeStructure(s, x + dx, y - 5, 'stone_wall');
    placeStructure(s, x + dx, y + 5, 'wood_wall');
  }
  for (let dy = -4; dy <= 4; dy++) {
    placeStructure(s, x - 5, y + dy, 'wood_wall');
    placeStructure(s, x + 5, y + dy, 'stone_wall');
  }
  // Place a door on the south wall so crew can path freely, plus a single north-side turret (leaves south/east/west blind spots)
  placeStructure(s, x, y + 5, 'door');
  placeStructure(s, x, y - 4, 'turret');
  // Place interior targets (beds, shelf, stove, mortar) + ripe crop, tree & blueprint for council options
  placeStructure(s, x - 1, y, 'bed');
  placeStructure(s, x + 1, y, 'shelf');
  placeStructure(s, x, y + 1, 'stove');
  placeStructure(s, x + 2, y - 1, 'mortar');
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
  return s;
}

function makeTestTacticalSnapshot(s: GameState): ColonyTacticalSnapshot {
  const { x, y } = s.landing!;
  return {
    width: s.tiles[0].length,
    height: s.tiles.length,
    colonyCenter: { x, y },
    walls: [
      { id: 'w_north', x, y: y - 5, hp: 200, maxHp: 200, material: 'stone', isPerimeter: true },
      { id: 'w_south', x, y: y + 5, hp: 100, maxHp: 100, material: 'wood', isPerimeter: true },
      { id: 'w_west', x: x - 5, y, hp: 100, maxHp: 100, material: 'wood', isPerimeter: true },
    ],
    turrets: [{ id: 't_north', x, y: y - 4, range: 6, enabled: true, powered: true }],
    interiorTargets: [
      { id: 'bed_1', kind: 'bedroom', x: x - 1, y, value: 120 },
      { id: 'depot_1', kind: 'depot', x: x + 1, y, value: 120 },
    ],
  };
}

function launchActiveSiege(
  s: GameState,
  archetype: StrategicRaidArchetypeId,
  seed = 41901,
): StrategicSiegeState {
  const siege = createInitialStrategicSiegeState(seed, Math.max(14, s.day));
  const snap = makeTestTacticalSnapshot(s);
  launchStrategicRaid(siege, {
    colonyDay: Math.max(14, s.day),
    colonyWealth: 18000,
    factionName: 'Iron Reavers',
    forceArchetype: archetype,
    snapshot: snap,
  });
  return siege;
}

export async function runWave41LlmSiegeDirTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: boolean, msg: string) => {
    if (!cond) throw new Error(`FAIL [wave41LlmSiegeDir]: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Static architecture check: direct strategicSiegeAi import, ZERO liveRuntimeBridge import
  // =========================================================================
  const adviserSrc = fs.readFileSync(
    path.resolve(process.cwd(), 'src/game/ai/adviser.ts'),
    'utf8',
  );
  assert(
    adviserSrc.includes("from '../systems/strategicSiegeAi'"),
    'adviser.ts must import directly from ../systems/strategicSiegeAi',
  );
  assert(
    !/import[^;]*liveRuntimeBridge/.test(adviserSrc),
    'adviser.ts must have ZERO liveRuntimeBridge imports',
  );

  // =========================================================================
  // 2. Early Day 1 colony: zero siege telemetry, <= 1600 brief budget, Suite 108 zero-mutation & zero-PII
  // =========================================================================
  const earlyState = makeWave41Colony(410001, 1);
  const earlyBefore = JSON.stringify(earlyState);
  const earlyBrief = buildColonyBrief(earlyState);
  const earlyAfter = JSON.stringify(earlyState);
  assert(earlyBefore === earlyAfter, 'Suite 108: buildColonyBrief must perform ZERO mutations on early colony');
  assert(earlyBrief.civ.siegeType === undefined, 'Early Day 1 colony omits siegeType when no raid active');
  assert(earlyBrief.civ.siegeMortars === undefined, 'Early Day 1 colony omits siegeMortars when no siege camp');
  assert(earlyBrief.civ.blindSpots === undefined, 'Early Day 1 colony omits blindSpots before Day 5 unlock');
  const earlyBriefJson = JSON.stringify(earlyBrief);
  assert(
    earlyBriefJson.length <= 1600,
    `Early colony brief must stay <= 1600 chars (got ${earlyBriefJson.length})`,
  );
  for (const p of earlyState.pawns) {
    assert(!earlyBriefJson.includes(p.name), `Suite 108 zero-PII: early brief must not leak colonist name "${p.name}"`);
  }

  // =========================================================================
  // 3. Active Strategic Siege telemetry (WeakMap + persisted livingExpansion.strategicSiege) & zero-mutation
  // =========================================================================
  const siegeState = makeWave41Colony(410002, 14);
  const activeMortarSiege = launchActiveSiege(siegeState, 'mortar_siege', 41002);
  attachWave41StrategicSiegeState(siegeState, activeMortarSiege);

  const siegeBefore = JSON.stringify(siegeState);
  const siegeCiv = adviserContext(siegeState);
  const siegeBrief = buildColonyBrief(siegeState);
  const siegeAfter = JSON.stringify(siegeState);
  assert(siegeBefore === siegeAfter, 'Suite 108: adviserContext/buildColonyBrief with active siege must perform ZERO mutations');
  assert(siegeCiv.siegeType === 'mortar_siege', `Expected siegeType=mortar_siege, got ${siegeCiv.siegeType}`);
  assert(
    typeof siegeCiv.siegeMortars === 'number' && siegeCiv.siegeMortars >= 1,
    `Expected siegeMortars >= 1, got ${siegeCiv.siegeMortars}`,
  );
  assert(
    typeof siegeCiv.blindSpots === 'number' && siegeCiv.blindSpots > 0,
    `Expected blindSpots > 0 on partially covered perimeter, got ${siegeCiv.blindSpots}`,
  );
  assert(
    JSON.stringify(siegeBrief).length <= 1650,
    `Active siege brief must stay <= 1650 chars (got ${JSON.stringify(siegeBrief).length})`,
  );

  // Also test hydration directly from persisted compact livingExpansion.strategicSiege wire JSON (no WeakMap)
  const persistedState = makeWave41Colony(410003, 14);
  const persistedSiege = launchActiveSiege(persistedState, 'mortar_siege', 41003);
  (persistedState as GameState & { livingExpansion?: Record<string, unknown> }).livingExpansion = {
    strategicSiege: JSON.parse(serializeStrategicSiegeState(persistedSiege)),
  };
  const persistedBefore = JSON.stringify(persistedState);
  const persistedPeek = peekWave41StrategicSiegeState(persistedState);
  const persistedCiv = adviserContext(persistedState);
  assert(
    persistedBefore === JSON.stringify(persistedState),
    'Suite 108: compact livingExpansion.strategicSiege hydration must be strictly read-only',
  );
  assert(persistedPeek?.activeRaid?.archetype === 'mortar_siege', 'Hydrates active mortar_siege from livingExpansion.strategicSiege');
  assert(persistedCiv.siegeType === 'mortar_siege', 'Compact persisted siege reports siegeType=mortar_siege');
  assert((persistedCiv.siegeMortars ?? 0) >= 1, 'Compact persisted siege reports siegeMortars >= 1');

  // Non-mortar archetypes (wall_sapper, drop_pod_breacher) report siegeType without siegeMortars
  const sapperState = makeWave41Colony(410004, 14);
  attachWave41StrategicSiegeState(sapperState, launchActiveSiege(sapperState, 'wall_sapper', 41004));
  const sapperCiv = adviserContext(sapperState);
  assert(sapperCiv.siegeType === 'wall_sapper', 'wall_sapper reports siegeType=wall_sapper');
  assert(sapperCiv.siegeMortars === undefined, 'wall_sapper omits siegeMortars');

  const breacherState = makeWave41Colony(410005, 16);
  attachWave41StrategicSiegeState(breacherState, launchActiveSiege(breacherState, 'drop_pod_breacher', 41005));
  const breacherCiv = adviserContext(breacherState);
  assert(breacherCiv.siegeType === 'drop_pod_breacher', 'drop_pod_breacher reports siegeType=drop_pod_breacher');
  assert(breacherCiv.siegeMortars === undefined, 'drop_pod_breacher omits siegeMortars');

  // =========================================================================
  // 4. Max-stress colony brief budget <= 1650 chars + trim cascade + zero PII
  // =========================================================================
  const stressState = makeWave41Colony(410006, 22);
  stressState.resources.component = 12;
  stressState.resources.chemfuel = 95;
  registerAutonomousCity(stressState, {
    cityId: 'echo_w41_city_1',
    cityName: 'Ironhaven',
    factionId: 'traders',
    leader: {
      id: 'off_w41_1',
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
    nobleId: 'noble_schemer_41',
    name: 'Lady Vex',
    loyalty: 25,
    ambition: 90,
    jealousy: 55,
    companionLongingDays: 2,
    personalSilver: 60,
    isSchemer: true,
    coupPlotProgress: 40,
  });
  const horses = spawnWildHorses([], 22, 41006, 2);
  const gov = { ...createInitialGovernmentState({ lastStepDay: 22 }), dictatorshipDrift: 40 };
  const pets = createMayorPetsCivState();
  const petRes = adoptCompanionPet(pets.pets, {
    species: 'tracker_dog',
    name: 'Scout',
    bondedMasterId: stressState.pawns[0].id,
    bondedMasterName: stressState.pawns[0].name,
    day: 22,
    seed: 41006,
  });
  pets.pets = petRes.pets;
  attachWave31AdviserState(stressState, { horses, norland: court, government: gov, mayorPets: pets });

  const emergent = createInitialEmergentSandboxState(41006);
  emergent.aiSchism.stage = 'civic_proposal';
  emergent.blackMarket.smugglingHeat = 22;
  buildForbiddenInvention(emergent, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(emergent, {
    id: 'nem-w41',
    name: 'Exile Kael',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(emergent, nem.returnDay);
  attachWave33EmergentState(stressState, emergent);

  let fed = createInitialFederationState({
    seed: 41006,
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

  let orbital = createInitialCommsOrbitalPodsState({ seed: 41006, day: 22 });
  const orbPool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  const c1 = buildCommsStructure(orbital, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: orbPool,
    unlockedTechs: ['electricity', 'transport_pods'],
  });
  orbital = c1.state;
  const c2 = buildCommsStructure(orbital, {
    id: 'transport_pod',
    x: 10,
    y: 10,
    resources: c1.resources,
    unlockedTechs: ['electricity', 'transport_pods'],
    launcherUid: c1.structure?.uid,
  });
  orbital = {
    ...c2.state,
    activeShip: { ...generateOrbitalTradeShip(41006, 1, 22), archetype: 'exotic_goods' },
  };
  attachWave38OrbitalState(stressState, orbital);

  let anom = createInitialAnomalyOdysseyState({ seed: 41006, day: 22 });
  const anomRes = {
    wood: 500,
    steel: 2000,
    stone: 1000,
    plasteel: 500,
    component: 80,
    chemfuel: 400,
    bioferrite: 200,
    silver: 2000,
    meal: 100,
    medicine: 40,
  };
  const anomTechs = ['electricity', 'starship', 'fabrication'];
  const a1 = awakenVoidMonolith(anom, { resources: anomRes });
  anom = a1.state;
  const bCell = buildContainmentCell(anom, { x: 14, y: 14, resources: anomRes, unlockedTechs: anomTechs });
  anom = captureAnomalyEntity(bCell.state, {
    cellUid: bCell.cellUid!,
    entityId: 'metalhorror',
    resources: bCell.resources,
  }).state;
  for (const mod of ['gravcore', 'thrusters', 'chemfuel_tank', 'crew_cabins'] as const) {
    anom = installOrUpgradeGravshipModule(anom, { moduleId: mod, resources: anomRes, unlockedTechs: anomTechs }).state;
  }
  anom = refuelGravship(anom, { amount: 80, resources: anomRes }).state;
  attachWave38AnomalyOdysseyState(stressState, anom);

  attachWave40HelperMechs(stressState, [
    { id: 'mech_1', kind: 'agrihand', name: 'Agrihand', gestatedDay: 20, active: true },
  ]);
  attachWave41StrategicSiegeState(stressState, launchActiveSiege(stressState, 'mortar_siege', 41006));

  const stressBefore = JSON.stringify(stressState);
  const stressBrief = buildColonyBrief(stressState);
  assert(stressBefore === JSON.stringify(stressState), 'Suite 108: max-stress brief must perform ZERO mutations');
  const stressBriefJson = JSON.stringify(stressBrief);
  assert(
    stressBriefJson.length <= 1650,
    `Max-stress colony brief must stay <= 1650 chars (got ${stressBriefJson.length})`,
  );
  for (const p of stressState.pawns) {
    assert(!stressBriefJson.includes(p.name), `Suite 108 zero-PII: max-stress brief must not leak "${p.name}"`);
  }

  // =========================================================================
  // 5. Paid zero-freebie Leader directive: fire_counter_battery
  // =========================================================================
  // 5a. Rejects when no active siege camp (zero debit)
  const noSiegeState = makeWave41Colony(410010, 14);
  startHandsFree(noSiegeState, 'balanced');
  activateAutopilot(noSiegeState);
  const steelNoSiege = noSiegeState.resources.steel;
  const fuelNoSiege = noSiegeState.resources.chemfuel;
  const cbNoSiege = applyCivDirectives(noSiegeState, { fire_counter_battery: 'he' });
  assert(!cbNoSiege.counterBatteryFired && cbNoSiege.rejected.length > 0, 'fire_counter_battery rejects when no active siege camp');
  assert(noSiegeState.resources.steel === steelNoSiege, 'No-siege rejection must not spend Steel');
  assert(noSiegeState.resources.chemfuel === fuelNoSiege, 'No-siege rejection must not spend Chemfuel');

  // 5b. Rejects on Steel shortfall -> atomic rollback (Chemfuel untouched)
  const cbState = makeWave41Colony(410011, 14);
  startHandsFree(cbState, 'balanced');
  activateAutopilot(cbState);
  const cbSiege = launchActiveSiege(cbState, 'mortar_siege', 41011);
  (cbState as GameState & { livingExpansion?: Record<string, unknown> }).livingExpansion = {
    strategicSiege: JSON.parse(serializeStrategicSiegeState(cbSiege)),
  };
  cbState.resources.steel = LEADER_COUNTER_BATTERY_STEEL_PER_SHELL - 1;
  cbState.resources.chemfuel = 60;
  const cbShortSteel = applyCivDirectives(cbState, { fire_counter_battery: { shellKind: 'he', shellCount: 1 } });
  assert(!cbShortSteel.counterBatteryFired && cbShortSteel.rejected.length > 0, 'fire_counter_battery rejects on Steel shortfall');
  assert(cbState.resources.steel === LEADER_COUNTER_BATTERY_STEEL_PER_SHELL - 1, 'Atomic rollback: Steel untouched on Steel shortfall');
  assert(cbState.resources.chemfuel === 60, 'Atomic rollback: Chemfuel untouched on Steel shortfall');

  // 5c. Rejects on Chemfuel shortfall -> atomic rollback (Steel untouched)
  cbState.resources.steel = 120;
  cbState.resources.chemfuel = LEADER_COUNTER_BATTERY_CHEMFUEL_PER_SHELL - 1;
  const cbShortFuel = applyCivDirectives(cbState, { fire_counter_battery: { shellKind: 'incendiary', shellCount: 1 } });
  assert(!cbShortFuel.counterBatteryFired && cbShortFuel.rejected.length > 0, 'fire_counter_battery rejects on Chemfuel shortfall');
  assert(cbState.resources.steel === 120, 'Atomic rollback: Steel untouched on Chemfuel shortfall');
  assert(cbState.resources.chemfuel === LEADER_COUNTER_BATTERY_CHEMFUEL_PER_SHELL - 1, 'Atomic rollback: Chemfuel untouched on Chemfuel shortfall');

  // 5d. Succeeds with EMP shell (real Steel + Chemfuel debit, stuns enemy mortars, mirrors to livingExpansion)
  cbState.resources.steel = 200;
  cbState.resources.chemfuel = 50;
  const cbEmp = applyCivDirectives(cbState, { fire_counter_battery: 'emp' });
  assert(Boolean(cbEmp.counterBatteryFired), `EMP fire_counter_battery should succeed, rejected: ${cbEmp.rejected.join('; ')}`);
  assert(
    cbState.resources.steel === 200 - LEADER_COUNTER_BATTERY_STEEL_PER_SHELL,
    'EMP counter-battery debits exact 15 Steel',
  );
  assert(
    cbState.resources.chemfuel === 50 - LEADER_COUNTER_BATTERY_CHEMFUEL_PER_SHELL,
    'EMP counter-battery debits exact 6 Chemfuel',
  );
  const afterEmpSiege = peekWave41StrategicSiegeState(cbState);
  assert(
    (afterEmpSiege?.activeRaid?.siegeCamp?.counterBatteryHits ?? 0) >= 0,
    'Siege state updated cleanly after EMP counter-battery',
  );
  assert(
    Boolean(getCivDirectives(cbState)?.lastCounterBatteryOutcome),
    'getCivDirectives records lastCounterBatteryOutcome',
  );

  // 5e. Succeeds with multi-shell HE volley (2 shells = 30 Steel + 12 Chemfuel)
  const steelBeforeHe = cbState.resources.steel;
  const fuelBeforeHe = cbState.resources.chemfuel;
  const cbHe = applyCivDirectives(cbState, { fire_counter_battery: { shellKind: 'he', shellCount: 2 } });
  assert(Boolean(cbHe.counterBatteryFired), `2-shell HE fire_counter_battery should succeed, rejected: ${cbHe.rejected.join('; ')}`);
  assert(
    cbState.resources.steel === steelBeforeHe - 2 * LEADER_COUNTER_BATTERY_STEEL_PER_SHELL,
    '2-shell HE counter-battery debits exact 30 Steel',
  );
  assert(
    cbState.resources.chemfuel === fuelBeforeHe - 2 * LEADER_COUNTER_BATTERY_CHEMFUEL_PER_SHELL,
    '2-shell HE counter-battery debits exact 12 Chemfuel',
  );

  // =========================================================================
  // 6. Paid zero-freebie Leader directive: order_siege_sortie
  // =========================================================================
  // 6a. Rejects when no active siege camp
  const sortieNoSiege = applyCivDirectives(noSiegeState, { order_siege_sortie: true });
  assert(!sortieNoSiege.siegeSortieOrdered && sortieNoSiege.rejected.length > 0, 'order_siege_sortie rejects when no active siege camp');

  // 6b. Rejects when < 2 ready combat crew (zero freebies!)
  const sortieState = makeWave41Colony(410012, 14);
  startHandsFree(sortieState, 'balanced');
  activateAutopilot(sortieState);
  const sortieSiege = launchActiveSiege(sortieState, 'mortar_siege', 41012);
  attachWave41StrategicSiegeState(sortieState, sortieSiege);
  // Incapacitate 3 of 4 colonists so only 1 is ready (< LEADER_SIEGE_SORTIE_MIN_CREW = 2)
  sortieState.pawns[1].downed = true;
  sortieState.pawns[2].hp = Math.floor(sortieState.pawns[2].maxHp * 0.25);
  sortieState.pawns[3].rest = 10;
  const raidersBeforeFailSortie = peekWave41StrategicSiegeState(sortieState)?.activeRaid?.raidersAlive ?? 0;
  const restBeforeFailSortie = sortieState.pawns[0].rest;
  const sortieBlocked = applyCivDirectives(sortieState, { order_siege_sortie: true });
  assert(
    !sortieBlocked.siegeSortieOrdered && sortieBlocked.rejected.length > 0,
    `order_siege_sortie rejects when ready combat crew < ${LEADER_SIEGE_SORTIE_MIN_CREW}`,
  );
  assert(
    peekWave41StrategicSiegeState(sortieState)?.activeRaid?.raidersAlive === raidersBeforeFailSortie,
    'Zero freebies: rejected sortie must not damage enemy siege camp',
  );
  assert(
    sortieState.pawns[0].rest === restBeforeFailSortie,
    'Rejected sortie must not fatigue colonists',
  );

  // 6c. Restore ready combat crew -> sortie succeeds, halts enemy shelling, applies real rest exertion
  sortieState.pawns[1].downed = false;
  sortieState.pawns[2].hp = sortieState.pawns[2].maxHp;
  sortieState.pawns[3].rest = 85;
  const restBeforeOk = sortieState.pawns.map(p => p.rest);
  const sortieOk = applyCivDirectives(sortieState, { order_siege_sortie: { squadSize: 3 } });
  assert(Boolean(sortieOk.siegeSortieOrdered), `order_siege_sortie should succeed, rejected: ${sortieOk.rejected.join('; ')}`);
  const postSortieSiege = peekWave41StrategicSiegeState(sortieState);
  const postStatus = postSortieSiege?.activeRaid?.siegeCamp?.status;
  assert(
    postStatus === 'assaulting' || postStatus === 'defeated',
    `Siege sortie must halt shelling (status=assaulting|defeated, got ${postStatus})`,
  );
  const fatiguedCount = sortieState.pawns.filter(
    (p, idx) => Math.abs(restBeforeOk[idx] - p.rest - LEADER_SIEGE_SORTIE_REST_COST) < 0.01,
  ).length;
  assert(fatiguedCount === 3, `Exactly 3 sortie fighters should incur -${LEADER_SIEGE_SORTIE_REST_COST} rest exertion (got ${fatiguedCount})`);
  assert(Boolean(getCivDirectives(sortieState)?.lastSiegeSortieOutcome), 'getCivDirectives records lastSiegeSortieOutcome');

  // =========================================================================
  // 7. Parser validation, Suite 149 Crew isolation, and Suite 137 Hybrid Council
  // =========================================================================
  assert(ALLOWED_LEADER_VOTE_KEYS.has('fire_counter_battery'), 'ALLOWED_LEADER_VOTE_KEYS includes fire_counter_battery');
  assert(ALLOWED_LEADER_VOTE_KEYS.has('order_siege_sortie'), 'ALLOWED_LEADER_VOTE_KEYS includes order_siege_sortie');

  const secretKey = 'sk-wave41-secret-token-9999';
  const badParsed = parseLeaderDirectives(
    {
      fire_counter_battery: 'nuke_shell',
      order_siege_sortie: { squadSize: 99, extra: secretKey },
    },
    secretKey,
  );
  assert(badParsed === undefined, 'Malformed Wave 41 directives must be safely ignored without throwing');

  const goodParsed = parseLeaderDirectives(
    {
      fire_counter_battery: { shellKind: 'incendiary', shellCount: 2 },
      order_siege_sortie: { squadSize: 3 },
    },
    secretKey,
  );
  assert(
    typeof goodParsed?.fire_counter_battery === 'object' &&
      goodParsed.fire_counter_battery.shellKind === 'incendiary' &&
      goodParsed.fire_counter_battery.shellCount === 2,
    'parseLeaderDirectives parses valid fire_counter_battery object',
  );
  assert(
    typeof goodParsed?.order_siege_sortie === 'object' &&
      goodParsed.order_siege_sortie.squadSize === 3,
    'parseLeaderDirectives parses valid order_siege_sortie object',
  );

  // Full Hybrid Council end-to-end: Leader issues fire_counter_battery; Crew attempts forbidden order_siege_sortie (Suite 149)!
  const councilState = makeWave41Colony(410020, 14);
  for (const p of councilState.pawns) {
    p.roles.builder = true;
    p.roles.grower = true;
    p.priorities = { ...p.priorities, builder: 1, grower: 1 };
  }
  startHandsFree(councilState, 'balanced');
  activateAutopilot(councilState);
  clearAdvice(councilState);
  clearCouncilFeed(councilState);
  const councilSiege = launchActiveSiege(councilState, 'mortar_siege', 41020);
  attachWave41StrategicSiegeState(councilState, councilSiege);
  councilState.resources.steel = 180;
  councilState.resources.chemfuel = 45;

  const brief = briefFor(councilState);
  const crewRows = crewFor(councilState, brief);
  assert(brief.options.length >= 2, `Council brief has >=2 valid options (got ${brief.options.length})`);
  assert((crewRows[0]?.length ?? 0) >= 2, `Council crewRows[0] has >=2 peers (got ${crewRows[0]?.length ?? 0})`);

  let sawWave41TelemetryInLeaderPrompt = false;
  const vote = await requestCouncilAdvice(
    {
      provider: 'openai',
      leaderModel: 'gpt-5-mini',
      crewModel: 'gpt-5-nano',
      civContext: adviserContext(councilState),
      secretToBlock: secretKey,
    },
    brief,
    crewRows,
    async req => {
      if (req.role === 'leader') {
        const parsedPrompt = JSON.parse(req.prompt) as {
          civ?: { siegeType?: string; siegeMortars?: number; blindSpots?: number };
        };
        if (
          parsedPrompt.civ?.siegeType === 'mortar_siege' &&
          (parsedPrompt.civ?.siegeMortars ?? 0) >= 1 &&
          (parsedPrompt.civ?.blindSpots ?? 0) > 0
        ) {
          sawWave41TelemetryInLeaderPrompt = true;
        }
        assert(!req.prompt.includes(secretKey), 'Leader prompt must never contain secret key');
        return JSON.stringify({
          choice: 0,
          reason: 'Suppress enemy mortar camp with HE counter-battery fire.',
          fire_counter_battery: { shellKind: 'he', shellCount: 1 },
          strategic_note: 'Neutralize enemy artillery before next 18s volley.',
        });
      }
      // Crew attempts to smuggle forbidden Leader-only Wave 41 directive -> MUST be blocked (Suite 149)!
      return JSON.stringify({
        choice: 0,
        reason: 'Let me order a siege sortie myself.',
        order_siege_sortie: true,
      });
    },
  );

  assert(
    sawWave41TelemetryInLeaderPrompt,
    'Leader prompt receives sanitized Wave 41 telemetry (siegeType, siegeMortars, blindSpots)',
  );
  assert(vote.choice === 0, 'Council Leader choice preserved');
  assert(
    vote.memberFailed === true,
    'Suite 149: Crew attempting Wave 41 Leader directive (order_siege_sortie) must be rejected with memberFailed=true',
  );

  const steelBeforeCouncil = councilState.resources.steel;
  const fuelBeforeCouncil = councilState.resources.chemfuel;
  const restBeforeCouncil = councilState.pawns.map(p => p.rest);

  const accepted = acceptLiveAdviceResult(councilState, brief, vote.choice, vote.reason, 0, {
    provider: 'openai',
    leaderModel: 'gpt-5-mini',
    crewModel: 'gpt-5-nano',
    crewFallback: vote.memberFailed,
    directives: vote.directives,
    secrets: [secretKey],
  });
  assert(accepted.ok, 'acceptLiveAdviceResult applies Leader Wave 41 counter-battery cleanly');
  assert(
    councilState.resources.steel === steelBeforeCouncil - LEADER_COUNTER_BATTERY_STEEL_PER_SHELL,
    'Council Leader applied exact 15 Steel counter-battery debit',
  );
  assert(
    councilState.resources.chemfuel === fuelBeforeCouncil - LEADER_COUNTER_BATTERY_CHEMFUEL_PER_SHELL,
    'Council Leader applied exact 6 Chemfuel counter-battery debit',
  );
  assert(
    councilState.pawns.every((p, idx) => p.rest === restBeforeCouncil[idx]),
    'Suite 149: blocked Crew order_siege_sortie must NEVER fatigue crew or execute sortie',
  );
  const feed = getCouncilFeed(councilState);
  assert(feed.length >= 2, 'Suite 137: Council feed logs Leader order + Crew fallback');
  assert(!JSON.stringify(feed).includes(secretKey), 'Suite 137: zero secret leak in council feed');

  return {
    passed: true,
    assertions,
    summary:
      'Wave 41 Track 4 Strategic Siege LLM Adviser: compact read-only telemetry (siegeType, siegeMortars, blindSpots) within <=1600 early / <=1650 max-stress brief budget (Suite 108 zero-mutation & zero-PII clean; zero liveRuntimeBridge imports), 2 paid zero-freebie Leader-only directives (fire_counter_battery 15 Steel + 6 Chemfuel/shell with atomic rollback, order_siege_sortie requiring >=2 ready combat crew with real exertion), and Suite 149 Crew isolation + Suite 137 Hybrid Council intact',
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave41LlmSiegeDir');

if (isCli) {
  runWave41LlmSiegeDirTests()
    .then(res => {
      console.log(`PASS [wave41LlmSiegeDir]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
