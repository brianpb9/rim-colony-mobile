import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_CONTAINMENT_INHIBITOR_COMPONENT,
  LEADER_CONTAINMENT_INHIBITOR_STEEL,
  LEADER_CONTAINMENT_REINFORCE_COMPONENT,
  LEADER_CONTAINMENT_REINFORCE_STEEL,
  acceptLiveAdviceResult,
  adviserContext,
  applyCivDirectives,
  attachWave31AdviserState,
  attachWave33EmergentState,
  attachWave35FederationState,
  attachWave38AnomalyOdysseyState,
  attachWave38OrbitalState,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  parseLeaderDirectives,
  peekWave38AnomalyOdysseyState,
  peekWave38OrbitalState,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { craftColonyPowerArmor } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ANOMALY_STRUCTURE_CATALOG,
  CONTAINMENT_REINFORCEMENT_COST,
  GRAVSHIP_MEALS_PER_CREW_PER_DAY,
  ODYSSEY_LANDMARK_CATALOG,
  RESOURCE_SILVER_VALUES,
  awakenVoidMonolith,
  buildContainmentCell,
  calculateCellContainmentMetrics,
  calculateExpeditionTripDays,
  calculateGravshipFuelCost,
  captureAnomalyEntity,
  createInitialAnomalyOdysseyState,
  installOrUpgradeGravshipModule,
  refuelGravship,
  serializeAnomalyOdysseyState,
  type AnomalyOdysseyState,
} from '../src/game/systems/anomalyOdysseyFrontier';
import {
  CHEMFUEL_PER_TILE,
  buildCommsStructure,
  calculatePodFuelCost,
  createInitialCommsOrbitalPodsState,
  generateOrbitalTradeShip,
  serializeCommsOrbitalPodsState,
  type CommsOrbitalPodsState,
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
import { createInitialNorlandCourtCombatState } from '../src/game/systems/norlandCourtCombat';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

function makeWave38Colony(
  seed = 380401,
  opts?: {
    day?: number;
    electricityUnlocked?: boolean;
    blackout?: boolean;
  },
): GameState {
  const s = runWithClock({ rng: seed, sequence: 138000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 38 Colony ${seed}`,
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
  crew[0].weapon = 'rifle';
  crew[0].skills.shooting = 12;
  crew[0].skills.melee = 8;
  crew[0].skills.construction = 11;
  crew[0].skills.intellectual = 12;
  for (let i = 1; i < crew.length; i++) {
    crew[i].weapon = 'rifle';
    crew[i].skills.shooting = 10;
    crew[i].skills.melee = 7;
    crew[i].skills.construction = 9;
    crew[i].skills.intellectual = 10;
  }
  for (const p of crew) {
    p.age = 26;
    p.hp = p.maxHp;
    p.food = 90;
    p.rest = 90;
    p.joy = 80;
    p.downed = false;
    p.drafted = false;
    p.bleeding = 0;
    p.gearLocked = false;
  }
  s.pawns = crew;
  const { x, y } = s.landing!;

  Object.assign(s, {
    day: opts?.day ?? 15,
    hour: 12,
    season: 'spring',
    gameTime: (opts?.day ?? 15) * 120,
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
    batteryCharge: opts?.blackout ? 0 : 400,
    alerts: [],
    eventHistory: [],
    campNews: undefined,
  });

  Object.assign(s.resources, {
    wood: 260,
    stone: 180,
    steel: 360,
    raw_food: 60,
    meal: 48,
    medicine: 16,
    silver: 700,
    component: 28,
    chemfuel: 160,
  });
  s.wardrobe = {
    version: 1,
    fiber: 40,
    cloth: 90,
    shelf: [],
    tools: [],
  };

  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        cropGrowth: 0,
        crop: undefined,
        cropPlan: undefined,
        zone: 'none',
        zonePolicy: undefined,
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        filth: 0,
      });
    }
  }

  const place = (dx: number, dy: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
  };
  place(0, 0, 'campfire');
  place(2, 1, 'table');
  place(-2, 1, 'research_bench');
  place(-4, 0, 'stove');
  place(-6, 0, 'forge');
  if (!opts?.blackout) {
    place(4, 0, 'solar_panel');
    place(5, 0, 'battery');
  }
  s.tiles[y + 3][x - 1].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 3][x + 2 + i].zone = 'grow';
  }
  // Ensure >= 2 safe routine job options (harvest + build) for briefFor / requestCouncilAdvice
  s.tiles[y + 3][x + 2].natural = 'crop_rice';
  s.tiles[y + 3][x + 2].cropGrowth = 1;
  s.tiles[y + 3][x + 2].naturalHp = 30;
  s.tiles[y - 3][x + 3].blueprint = { structure: 'bed', progress: 0, workRequired: 2.5 };

  const isEarly = (opts?.day ?? 15) < 10;
  s.research = {
    unlocked: {
      smithing: true,
      stonecutting: true,
      ...(opts?.electricityUnlocked !== false && !isEarly ? { electricity: true } : {}),
      ...(!isEarly ? { armory: true, starship: true } : {}),
    },
    activeTech: null,
    progress: {},
  };

  markGridDirty(s);
  return s;
}

function makeReadyOrbitalState(seed = 380410, day = 15): CommsOrbitalPodsState {
  let orb = createInitialCommsOrbitalPodsState({ seed, day });
  const pool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  const c1 = buildCommsStructure(orb, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: pool,
    unlockedTechs: ['electricity', 'transport_pods'],
  });
  if (!c1.ok) throw new Error(`Failed to build pod_launcher: ${c1.reason}`);
  orb = c1.state;
  const c2 = buildCommsStructure(orb, {
    id: 'transport_pod',
    x: 10,
    y: 10,
    resources: c1.resources,
    unlockedTechs: ['electricity', 'transport_pods'],
    launcherUid: c1.structure?.uid,
  });
  if (!c2.ok) throw new Error(`Failed to mount transport_pod: ${c2.reason}`);
  orb = c2.state;
  const ship = generateOrbitalTradeShip(seed, 1, day);
  return {
    ...orb,
    activeShip: { ...ship, archetype: 'exotic_goods', name: 'SS SecretNameCarrier' },
  };
}

function makeReadyAnomalyOdysseyState(seed = 380420, day = 15, opts?: { withHighRiskCell?: boolean; withGravship?: boolean }): AnomalyOdysseyState {
  let anom = createInitialAnomalyOdysseyState({ seed, day });
  let res = {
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
  const techs = ['electricity', 'starship', 'fabrication'];

  const a1 = awakenVoidMonolith(anom, { resources: res });
  if (!a1.ok) throw new Error(`awakenVoidMonolith Lv1 failed: ${a1.reason}`);
  anom = a1.state;
  res = { ...res, ...a1.resources };

  if (opts?.withHighRiskCell !== false) {
    anom = {
      ...anom,
      monolith: {
        ...anom.monolith,
        darkResearch: 60,
        totalDarkResearchEarned: 60,
        totalStudiesCompleted: 3,
      },
    };
    const a2 = awakenVoidMonolith(anom, { resources: res });
    if (!a2.ok) throw new Error(`awakenVoidMonolith Lv2 failed: ${a2.reason}`);
    anom = a2.state;
    res = { ...res, ...a2.resources };

    const bCell = buildContainmentCell(anom, { x: 14, y: 14, resources: res, unlockedTechs: techs });
    if (!bCell.ok || !bCell.cellUid) throw new Error(`buildContainmentCell failed: ${bCell.reason}`);
    anom = bCell.state;
    res = { ...res, ...bCell.resources };
    // Metalhorror requires 100 containment vs 65 base -> huge escape risk spike!
    const cap = captureAnomalyEntity(anom, { cellUid: bCell.cellUid, entityId: 'metalhorror', resources: res });
    if (!cap.ok) throw new Error(`captureAnomalyEntity failed: ${cap.reason}`);
    anom = cap.state;
  }

  if (opts?.withGravship !== false) {
    for (const mod of ['gravcore', 'thrusters', 'chemfuel_tank', 'crew_cabins'] as const) {
      const inst = installOrUpgradeGravshipModule(anom, { moduleId: mod, resources: res, unlockedTechs: techs });
      if (!inst.ok) throw new Error(`installOrUpgradeGravshipModule(${mod}) failed: ${inst.reason}`);
      anom = inst.state;
      res = { ...res, ...inst.resources };
    }
    const rf = refuelGravship(anom, { amountChemfuel: 25, resources: res });
    if (!rf.ok) throw new Error(`refuelGravship failed: ${rf.reason}`);
    anom = rf.state;
  }

  return anom;
}

export async function runWave38LlmOrbitalAnomTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`FAIL [wave38LlmOrbitalAnom]: ${msg}`);
    assertions++;
  };

  // -------------------------------------------------------------------------
  // 1. Static architecture check: direct system imports & ZERO liveRuntimeBridge imports
  // -------------------------------------------------------------------------
  const adviserSrc = fs.readFileSync(path.resolve('src/game/ai/adviser.ts'), 'utf8');
  assert(
    !adviserSrc.includes('liveRuntimeBridge'),
    'src/game/ai/adviser.ts must have ZERO liveRuntimeBridge imports/references',
  );
  assert(
    adviserSrc.includes("from '../systems/commsOrbitalPods'"),
    'src/game/ai/adviser.ts must import directly from ../systems/commsOrbitalPods',
  );
  assert(
    adviserSrc.includes("from '../systems/anomalyOdysseyFrontier'"),
    'src/game/ai/adviser.ts must import directly from ../systems/anomalyOdysseyFrontier',
  );

  // -------------------------------------------------------------------------
  // 2. Early-game brief budget <= 1600 & Suite 108 zero-mutation when Wave 38 inactive
  // -------------------------------------------------------------------------
  const earlyState = makeWave38Colony(380401, { day: 3 });
  startHandsFree(earlyState, 'balanced');
  activateAutopilot(earlyState);
  const earlyBeforeJson = JSON.stringify(earlyState);
  const earlyCtx = adviserContext(earlyState);
  const earlyBrief = buildColonyBrief(earlyState);
  const earlyAfterJson = JSON.stringify(earlyState);
  assert(earlyBeforeJson === earlyAfterJson, 'Suite 108: early adviserContext/buildColonyBrief must be 100% zero-mutation');
  assert(earlyCtx.orbitalShip === undefined, 'early colony omits orbitalShip');
  assert(earlyCtx.podsReady === undefined, 'early colony omits podsReady');
  assert(earlyCtx.monolithLv === undefined, 'early colony omits monolithLv');
  assert(earlyCtx.gravshipReady === undefined, 'early colony omits gravshipReady');
  assert(earlyCtx.anomRisk === undefined, 'early colony omits anomRisk');
  const earlyLen = JSON.stringify(earlyBrief).length;
  assert(earlyLen <= 1600, `early colony brief length (${earlyLen}) must be <= 1600`);

  // -------------------------------------------------------------------------
  // 3. Active Wave 38 telemetry (WeakMap AND livingExpansion hydration), zero-mutation & zero-PII
  // -------------------------------------------------------------------------
  const activeState = makeWave38Colony(380402, { day: 15 });
  startHandsFree(activeState, 'balanced');
  activateAutopilot(activeState);
  const orb = makeReadyOrbitalState(380410, 15);
  const anom = makeReadyAnomalyOdysseyState(380420, 15);
  attachWave38OrbitalState(activeState, orb);
  attachWave38AnomalyOdysseyState(activeState, anom);

  const activeBeforeJson = JSON.stringify(activeState);
  const activeCtx = adviserContext(activeState);
  const activeBrief = buildColonyBrief(activeState);
  const activeBriefJson = JSON.stringify(activeBrief);
  const activeAfterJson = JSON.stringify(activeState);

  assert(activeBeforeJson === activeAfterJson, 'Suite 108: active Wave 38 telemetry must be 100% zero-mutation');
  assert(activeCtx.orbitalShip === 'exotic_goods', `orbitalShip should be exotic_goods, got ${activeCtx.orbitalShip}`);
  assert(activeCtx.podsReady === 1, `podsReady should be 1, got ${activeCtx.podsReady}`);
  assert(activeCtx.monolithLv === 2, `monolithLv should be 2, got ${activeCtx.monolithLv}`);
  assert(activeCtx.gravshipReady === true, `gravshipReady should be true, got ${activeCtx.gravshipReady}`);
  assert(typeof activeCtx.anomRisk === 'number' && activeCtx.anomRisk >= 30, `anomRisk should reflect metalhorror spike (>=30), got ${activeCtx.anomRisk}`);
  assert(activeBriefJson.length <= 1650, `active Wave 38 brief length (${activeBriefJson.length}) must be <= 1650`);
  assert(!activeBriefJson.includes('SecretNameCarrier'), 'Zero-PII: orbital ship name must never leak into brief');
  for (const p of activeState.pawns) {
    assert(!activeBriefJson.includes(p.name), `Zero-PII: colonist name ${p.name} must not appear in brief`);
    assert(!activeBriefJson.includes(p.id), `Zero-PII: colonist id ${p.id} must not appear in brief`);
  }

  // Test livingExpansion compact save read-only hydration (no WeakMap attached!)
  const saveState = makeWave38Colony(380403, { day: 15 });
  (saveState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
    commsOrbital: serializeCommsOrbitalPodsState(orb),
    anomalyOdyssey: serializeAnomalyOdysseyState(anom),
  };
  const saveBefore = JSON.stringify(saveState);
  const saveCtx = adviserContext(saveState);
  assert(JSON.stringify(saveState) === saveBefore, 'livingExpansion hydration must be 100% zero-mutation');
  assert(saveCtx.orbitalShip === 'exotic_goods', 'livingExpansion hydration exposes orbitalShip');
  assert(saveCtx.podsReady === 1, 'livingExpansion hydration exposes podsReady');
  assert(saveCtx.monolithLv === 2, 'livingExpansion hydration exposes monolithLv');
  assert(saveCtx.gravshipReady === true, 'livingExpansion hydration exposes gravshipReady');
  assert((saveCtx.anomRisk ?? 0) >= 30, 'livingExpansion hydration exposes anomRisk');

  // -------------------------------------------------------------------------
  // 4. Max-stress brief budget (<= 1650) with ALL Wave 9..38 systems active simultaneously
  // -------------------------------------------------------------------------
  const stressState = makeWave38Colony(380404, { day: 25 });
  startHandsFree(stressState, 'balanced');
  activateAutopilot(stressState);
  for (let i = 1; i <= 2; i++) {
    registerAutonomousCity(stressState, {
      cityId: `echo_w38_city_${i}`,
      cityName: `Grand Citadel ${i}`,
      factionId: 'traders',
      leader: {
        id: `off_w38_${i}`,
        name: `Mayor Sol ${i}`,
        title: 'mayor',
        trait: 'mercantile',
        approval: 80,
        tenureDays: 10,
      },
      council: [],
      policy: 'open_trade',
      isEchoOrigin: true,
      population: 14 + i,
      reserves: { meals: 90, steel: 140, wood: 160, silver: 260 },
      officialRelations: { colony_home: 50 },
      treaties: ['mutual_trade_pact'],
    });
  }
  stepRegionalMarketCycle(stressState);
  generateArtisanContract(stressState, { force: true });
  awardFrontierRelic(stressState, 'archon_solar_lens');
  craftColonyPowerArmor(stressState, 'power_armor_recon');
  craftColonyPowerArmor(stressState, 'shield_belt');
  const mayorPets = createMayorPetsCivState();
  const petRes = adoptCompanionPet(mayorPets.pets, {
    species: 'tracker_dog',
    name: 'Kestrel',
    bondedMasterId: stressState.pawns[0].id,
    bondedMasterName: stressState.pawns[0].name,
    day: 25,
    seed: 380404,
  });
  mayorPets.pets = petRes.pets;
  attachWave31AdviserState(stressState, {
    horses: spawnWildHorses([], 25, 380404, 3),
    norland: createInitialNorlandCourtCombatState(),
    government: { ...createInitialGovernmentState({ lastStepDay: 25 }), dictatorshipDrift: 40 },
    mayorPets,
  });
  const em = createInitialEmergentSandboxState(380404);
  em.aiSchism.stage = 'civic_proposal';
  em.blackMarket.smugglingHeat = 22;
  buildForbiddenInvention(em, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(em, {
    id: 'nem-w38',
    name: 'Exile Vane',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(em, nem.returnDay);
  attachWave33EmergentState(stressState, em);
  let fed = createInitialFederationState({
    seed: 380404,
    day: 25,
    charterName: 'Rimfront Compact',
    homeName: 'Ironhaven',
    homePopulation: 10,
    homeGarrisonPower: 90,
    homeStockpile: { steel: 200, silver: 400, meal: 40 },
  });
  fed = addFederationMember(fed, { id: 'outpost_alpha', name: 'Alpha Ridge', population: 8, garrisonPower: 50, loyalty: 40 }).state;
  attachWave35FederationState(stressState, fed);
  attachWave38OrbitalState(stressState, orb);
  attachWave38AnomalyOdysseyState(stressState, anom);

  const stressBrief = buildColonyBrief(stressState);
  const stressLen = JSON.stringify(stressBrief).length;
  assert(stressLen <= 1650, `max-stress all-waves brief length (${stressLen}) must be <= 1650`);

  // -------------------------------------------------------------------------
  // 5. Directive 1: launch_transport_pod (real Chemfuel & cargo conservation + rollback)
  // -------------------------------------------------------------------------
  const podState = makeWave38Colony(380405, { day: 15 });
  startHandsFree(podState, 'balanced');
  activateAutopilot(podState);
  attachWave38OrbitalState(podState, makeReadyOrbitalState(380411, 15));

  // 5a. Insufficient Chemfuel -> strict rejection, zero mutation
  podState.resources.chemfuel = 2;
  const medBeforeFail = podState.resources.medicine;
  const silverBeforeFail = podState.resources.silver;
  const podFail = applyCivDirectives(podState, {
    launch_transport_pod: {
      kind: 'gift_pod',
      distanceTiles: 20,
      targetId: 'outlander_union',
      cargo: { medicine: 4 },
      silver: 50,
    },
  });
  assert(!podFail.transportPodLaunched && podFail.rejected.length > 0, 'launch_transport_pod must reject when Chemfuel is insufficient');
  assert(podState.resources.chemfuel === 2, 'failed pod launch must not spend Chemfuel');
  assert(podState.resources.medicine === medBeforeFail, 'failed pod launch must not spend cargo medicine');
  assert(podState.resources.silver === silverBeforeFail, 'failed pod launch must not spend Silver');
  assert(adviserContext(podState).podsReady === 1, 'failed pod launch must keep mounted pod intact');

  // 5b. Sufficient Chemfuel & cargo -> exact conservation!
  podState.resources.chemfuel = 100;
  const distTiles = 16;
  const expectedFuel = calculatePodFuelCost(distTiles); // 16 * 2.25 = 36
  assert(expectedFuel === distTiles * CHEMFUEL_PER_TILE, 'fuel formula check');
  const chemBefore = podState.resources.chemfuel;
  const medBefore = podState.resources.medicine;
  const silBefore = podState.resources.silver;
  const podOk = applyCivDirectives(podState, {
    launch_transport_pod: {
      kind: 'gift_pod',
      distanceTiles: distTiles,
      targetId: 'outlander_union',
      cargo: { medicine: 4 },
      silver: 50,
    },
  });
  assert(Boolean(podOk.transportPodLaunched), `launch_transport_pod should succeed, rejected: ${podOk.rejected.join('; ')}`);
  assert(podState.resources.chemfuel === chemBefore - expectedFuel, `exact Chemfuel debit (${chemBefore} - ${expectedFuel} === ${podState.resources.chemfuel})`);
  assert(podState.resources.medicine === medBefore - 4, `exact cargo medicine debit (${medBefore - 4} === ${podState.resources.medicine})`);
  assert(podState.resources.silver === silBefore - 50, `exact Silver debit (${silBefore - 50} === ${podState.resources.silver})`);
  assert(adviserContext(podState).podsReady === undefined, 'podsReady should be omitted (0) after launching the mounted pod');
  assert(Boolean(getCivDirectives(podState)?.lastTransportPodOutcome), 'getCivDirectives records lastTransportPodOutcome');
  assert((peekWave38OrbitalState(podState)?.podMissions.length ?? 0) === 1, 'orbital state records 1 pod mission receipt');

  // -------------------------------------------------------------------------
  // 6. Directive 2: launch_gravship_expedition (real Chemfuel/meal/medicine debits + rollback)
  // -------------------------------------------------------------------------
  const gravState = makeWave38Colony(380406, { day: 15 });
  startHandsFree(gravState, 'balanced');
  activateAutopilot(gravState);
  attachWave38AnomalyOdysseyState(gravState, makeReadyAnomalyOdysseyState(380421, 15));

  const landmarkId = 'sunken_mech_vault' as const;
  const landmarkSpec = ODYSSEY_LANDMARK_CATALOG[landmarkId];
  const gravBefore = peekWave38AnomalyOdysseyState(gravState)!;
  const fuelNeeded = calculateGravshipFuelCost(landmarkSpec.distanceTiles, gravBefore.gravship.modules.thrusters);
  const tankFuelBefore = gravBefore.gravship.fuelChemfuel;
  const fuelShortfall = Math.max(0, Math.ceil((fuelNeeded - tankFuelBefore) * 100) / 100);
  const tripDays = calculateExpeditionTripDays(landmarkId, gravBefore.gravship.modules.thrusters);
  const expectedMeals = landmarkSpec.minCrew * tripDays * GRAVSHIP_MEALS_PER_CREW_PER_DAY;
  const expectedMed = Math.max(1, Math.ceil(landmarkSpec.minCrew / 2));

  // 6a. Insufficient meals -> strict atomic rollback (even if refuel would have run!)
  gravState.resources.meal = 1;
  const chemBeforeGravFail = gravState.resources.chemfuel ?? 0;
  const gravFail = applyCivDirectives(gravState, {
    launch_gravship_expedition: landmarkId,
  });
  assert(!gravFail.gravshipExpeditionLaunched && gravFail.rejected.length > 0, 'launch_gravship_expedition must reject when Meals are insufficient');
  assert(gravState.resources.meal === 1, 'failed gravship launch must not spend Meals');
  assert((gravState.resources.chemfuel ?? 0) === chemBeforeGravFail, 'failed gravship launch must atomically roll back Chemfuel refuel');
  assert(peekWave38AnomalyOdysseyState(gravState)!.gravship.activeExpedition === null, 'failed gravship launch must not start expedition');

  // 6b. Sufficient Chemfuel, Meals & Medicine -> exact debits!
  gravState.resources.meal = 48;
  gravState.resources.medicine = 16;
  gravState.resources.chemfuel = 160;
  const gChem0 = gravState.resources.chemfuel;
  const gMeal0 = gravState.resources.meal;
  const gMed0 = gravState.resources.medicine;
  const gravOk = applyCivDirectives(gravState, {
    launch_gravship_expedition: { landmarkId, crewCount: landmarkSpec.minCrew },
  });
  assert(Boolean(gravOk.gravshipExpeditionLaunched), `launch_gravship_expedition should succeed, rejected: ${gravOk.rejected.join('; ')}`);
  assert(gravState.resources.chemfuel === gChem0 - fuelShortfall, `exact Chemfuel top-up debit (${gChem0} - ${fuelShortfall} === ${gravState.resources.chemfuel})`);
  assert(gravState.resources.meal === gMeal0 - expectedMeals, `exact Meal debit (${gMeal0} - ${expectedMeals} === ${gravState.resources.meal})`);
  assert(gravState.resources.medicine === gMed0 - expectedMed, `exact Medicine debit (${gMed0} - ${expectedMed} === ${gravState.resources.medicine})`);
  assert(peekWave38AnomalyOdysseyState(gravState)!.gravship.activeExpedition !== null, 'activeExpedition should now be in flight');
  assert(adviserContext(gravState).gravshipReady === undefined, 'gravshipReady should be omitted while expedition is in flight');
  assert(Boolean(getCivDirectives(gravState)?.lastGravshipExpeditionOutcome), 'getCivDirectives records lastGravshipExpeditionOutcome');

  // -------------------------------------------------------------------------
  // 7. Directive 3: reinforce_containment (real Steel & Component debits when escape risk spikes)
  // -------------------------------------------------------------------------
  const contState = makeWave38Colony(380407, { day: 15 });
  startHandsFree(contState, 'balanced');
  activateAutopilot(contState);
  attachWave38AnomalyOdysseyState(contState, makeReadyAnomalyOdysseyState(380422, 15));

  const riskBefore = adviserContext(contState).anomRisk ?? 0;
  assert(riskBefore >= 30, `metalhorror cell should start with spiked escape risk (>=30%), got ${riskBefore}%`);

  // 7a. Insufficient Steel/Components -> strict rejection, zero mutation
  contState.resources.steel = 10;
  contState.resources.component = 0;
  const contFail = applyCivDirectives(contState, { reinforce_containment: true });
  assert(!contFail.containmentReinforced && contFail.rejected.length > 0, 'reinforce_containment must reject when Steel/Components insufficient');
  assert(contState.resources.steel === 10, 'failed reinforcement must not spend Steel');
  assert(peekWave38AnomalyOdysseyState(contState)!.cells[0].reinforcementLevel === 0, 'failed reinforcement must not raise reinforcementLevel');

  // 7b. Sufficient Steel & Components (no bioferrite -> full zero-arbitrage component conversion)
  contState.resources.steel = 300;
  contState.resources.component = 20;
  const expectedBioComp = Math.ceil(
    ((CONTAINMENT_REINFORCEMENT_COST.bioferrite ?? 10) * RESOURCE_SILVER_VALUES.bioferrite) /
      RESOURCE_SILVER_VALUES.component,
  );
  const expectedComp1 = LEADER_CONTAINMENT_REINFORCE_COMPONENT + expectedBioComp;
  const reinfOk = applyCivDirectives(contState, { reinforce_containment: true });
  assert(Boolean(reinfOk.containmentReinforced), `reinforce_containment should succeed, rejected: ${reinfOk.rejected.join('; ')}`);
  assert(contState.resources.steel === 300 - LEADER_CONTAINMENT_REINFORCE_STEEL, 'exact Steel debit on reinforcement');
  assert(contState.resources.component === 20 - expectedComp1, `exact Component debit (${20 - expectedComp1} === ${contState.resources.component})`);
  assert(peekWave38AnomalyOdysseyState(contState)!.cells[0].reinforcementLevel === 1, 'cell reinforcementLevel increased to 1');
  const riskAfter1 = adviserContext(contState).anomRisk ?? 99;
  assert(riskAfter1 < riskBefore, `anomRisk must drop after reinforcement (${riskBefore}% -> ${riskAfter1}%)`);
  assert(Boolean(getCivDirectives(contState)?.lastContainmentReinforceOutcome), 'getCivDirectives records lastContainmentReinforceOutcome');

  // 7c. Install Electric Inhibitor with bioferrite held -> exact Steel + Component + Bioferrite debits
  (contState.resources as unknown as Record<string, number>).bioferrite = 12;
  const steelBeforeInh = contState.resources.steel;
  const compBeforeInh = contState.resources.component ?? 0;
  const inhBioCost = ANOMALY_STRUCTURE_CATALOG.electric_inhibitor.buildCost.bioferrite ?? 8;
  const inhOk = applyCivDirectives(contState, { reinforce_containment: 'electric_inhibitor' });
  assert(Boolean(inhOk.containmentReinforced), `electric_inhibitor reinforcement should succeed, rejected: ${inhOk.rejected.join('; ')}`);
  assert(contState.resources.steel === steelBeforeInh - LEADER_CONTAINMENT_INHIBITOR_STEEL, 'exact Steel debit for electric_inhibitor');
  assert(contState.resources.component === compBeforeInh - LEADER_CONTAINMENT_INHIBITOR_COMPONENT, 'exact Component debit for electric_inhibitor');
  assert((contState.resources as unknown as Record<string, number>).bioferrite === 12 - inhBioCost, 'exact Bioferrite debit when held');
  assert(peekWave38AnomalyOdysseyState(contState)!.cells[0].hasInhibitor === true, 'cell now has electric_inhibitor');
  const riskAfter2 = adviserContext(contState).anomRisk ?? 99;
  assert(riskAfter2 < riskAfter1, `anomRisk must drop further after electric_inhibitor (${riskAfter1}% -> ${riskAfter2}%)`);

  // 7d. Stable cell (< 5% risk) -> deferred cleanly without wasting Steel/Components
  const calmCellState = makeWave38Colony(380408, { day: 15 });
  startHandsFree(calmCellState, 'balanced');
  activateAutopilot(calmCellState);
  let calmAnom = makeReadyAnomalyOdysseyState(380423, 15, { withHighRiskCell: false, withGravship: false });
  const cBuild = buildContainmentCell(calmAnom, {
    x: 16,
    y: 16,
    resources: { stone: 100, steel: 100, component: 5 },
    unlockedTechs: ['electricity'],
  });
  calmAnom = captureAnomalyEntity(cBuild.state, {
    cellUid: cBuild.cellUid!,
    entityId: 'sightstealer',
    resources: cBuild.resources,
  }).state;
  const calmMetrics = calculateCellContainmentMetrics(calmAnom, calmAnom.cells[0], { gridPowered: true });
  assert(calmMetrics.dailyEscapeRiskPct < 5, `sightstealer in powered cell should be stable (<5%), got ${calmMetrics.dailyEscapeRiskPct}%`);
  attachWave38AnomalyOdysseyState(calmCellState, calmAnom);
  const calmSteel0 = calmCellState.resources.steel;
  const calmReject = applyCivDirectives(calmCellState, { reinforce_containment: true });
  assert(!calmReject.containmentReinforced && calmReject.rejected.length > 0, 'stable cell must defer reinforcement');
  assert(calmCellState.resources.steel === calmSteel0, 'deferred reinforcement must not spend Steel');

  // -------------------------------------------------------------------------
  // 8. parseLeaderDirectives validation + Suite 149 Crew Isolation + Suite 137 Hybrid Council
  // -------------------------------------------------------------------------
  assert(ALLOWED_LEADER_VOTE_KEYS.has('launch_transport_pod'), 'ALLOWED_LEADER_VOTE_KEYS includes launch_transport_pod');
  assert(ALLOWED_LEADER_VOTE_KEYS.has('launch_gravship_expedition'), 'ALLOWED_LEADER_VOTE_KEYS includes launch_gravship_expedition');
  assert(ALLOWED_LEADER_VOTE_KEYS.has('reinforce_containment'), 'ALLOWED_LEADER_VOTE_KEYS includes reinforce_containment');

  const secretKey = 'sk-test-wave38-secret-999999';
  const badParsed = parseLeaderDirectives(
    {
      launch_transport_pod: { kind: 'gift_pod', distanceTiles: 999, silver: 50 }, // out of range
      launch_gravship_expedition: 'nonexistent_planet',
      reinforce_containment: { cellUid: secretKey, mode: 'auto' }, // leaks secret
    },
    secretKey,
  );
  assert(badParsed === undefined, 'malformed or secret-leaking Wave 38 directives must be safely ignored');

  const goodParsed = parseLeaderDirectives(
    {
      launch_transport_pod: { kind: 'emergency_supply_drop', distanceTiles: 10, cargo: { meal: 6 }, targetId: 'city_a' },
      launch_gravship_expedition: { landmarkId: 'glacial_reliquary', crewCount: 2 },
      reinforce_containment: { cellUid: 'cell_1', mode: 'electric_inhibitor' },
    },
    secretKey,
  );
  assert(goodParsed?.launch_transport_pod?.kind === 'emergency_supply_drop', 'parses valid launch_transport_pod');
  assert(
    typeof goodParsed?.launch_gravship_expedition === 'object' &&
      goodParsed.launch_gravship_expedition.landmarkId === 'glacial_reliquary',
    'parses valid launch_gravship_expedition',
  );
  assert(
    typeof goodParsed?.reinforce_containment === 'object' &&
      goodParsed.reinforce_containment.mode === 'electric_inhibitor',
    'parses valid reinforce_containment',
  );

  // End-to-end Hybrid Council (Leader emits reinforce_containment, Crew attempts forbidden directive -> Crew isolated!)
  const councilState = makeWave38Colony(380409, { day: 15 });
  for (const p of councilState.pawns) {
    p.roles.builder = true;
    p.roles.grower = true;
    p.priorities = { ...p.priorities, builder: 1, grower: 1 };
  }
  startHandsFree(councilState, 'balanced');
  activateAutopilot(councilState);
  clearAdvice(councilState);
  clearCouncilFeed(councilState);
  attachWave38OrbitalState(councilState, makeReadyOrbitalState(380412, 15));
  attachWave38AnomalyOdysseyState(councilState, makeReadyAnomalyOdysseyState(380424, 15));

  const brief = briefFor(councilState);
  const crewRows = crewFor(councilState, brief);
  assert(brief.options.length >= 2, `council brief should have >=2 options, got ${brief.options.length}`);
  assert((crewRows[0]?.length ?? 0) >= 2, `council crewRows[0] should have >=2 peers, got ${crewRows[0]?.length ?? 0}`);

  let sawWave38InLeaderPrompt = false;
  let sawSecretInAnyPrompt = false;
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
      if (req.prompt.includes(secretKey) || req.instructions.includes(secretKey)) {
        sawSecretInAnyPrompt = true;
      }
      if (req.role === 'leader') {
        const parsedPrompt = JSON.parse(req.prompt) as { civ?: Record<string, unknown> };
        if (
          parsedPrompt.civ?.orbitalShip === 'exotic_goods' &&
          parsedPrompt.civ?.podsReady === 1 &&
          parsedPrompt.civ?.monolithLv === 2 &&
          parsedPrompt.civ?.gravshipReady === true &&
          typeof parsedPrompt.civ?.anomRisk === 'number'
        ) {
          sawWave38InLeaderPrompt = true;
        }
        return JSON.stringify({
          choice: 0,
          reason: 'Prioritize harvest while reinforcing high-risk anomaly cell.',
          reinforce_containment: true,
        });
      }
      // Crew attempts to smuggle a forbidden Leader-only Wave 38 directive!
      return JSON.stringify({
        choice: 0,
        reason: 'Assign top harvester.',
        launch_gravship_expedition: 'sunken_mech_vault',
      });
    },
  );

  assert(!sawSecretInAnyPrompt, 'Suite 137: secret key must never leak into prompts');
  assert(sawWave38InLeaderPrompt, 'Leader prompt receives sanitized Wave 38 telemetry');
  assert(vote.directives?.reinforce_containment === true, 'Leader directive preserved');
  assert(vote.memberFailed === true, 'Suite 149: Crew attempting Wave 38 Leader directive must be rejected with memberFailed=true');

  const steelBeforeCouncil = councilState.resources.steel;
  const accepted = acceptLiveAdviceResult(councilState, brief, vote.choice, vote.reason, 0, {
    provider: 'openai',
    leaderModel: 'gpt-5-mini',
    crewModel: 'gpt-5-nano',
    crewFallback: vote.memberFailed,
    directives: vote.directives,
    secrets: [secretKey],
  });
  assert(accepted.ok, `acceptLiveAdviceResult should apply Leader directive cleanly`);
  assert(councilState.resources.steel === steelBeforeCouncil - LEADER_CONTAINMENT_REINFORCE_STEEL, 'Council Leader applied real Steel debit for reinforce_containment');
  assert(peekWave38AnomalyOdysseyState(councilState)!.gravship.activeExpedition === null, 'Suite 149: blocked Crew gravship directive must NEVER execute');
  const feed = getCouncilFeed(councilState);
  assert(feed.length >= 2, 'Suite 137: Council feed logs Leader applied + Crew fallback');
  assert(!JSON.stringify(feed).includes(secretKey), 'Suite 137: zero secret leak in council feed');

  return {
    passed: true,
    assertions,
    summary: `Wave 38 Track 4 Orbital/Pods & Anomaly/Odyssey LLM Adviser: compact read-only telemetry (orbitalShip, podsReady, monolithLv, gravshipReady, anomRisk) within <=1600 early / <=1650 max-stress brief budget (Suite 108 zero-mutation & zero-PII clean), 3 paid zero-freebie Leader-only directives (launch_transport_pod, launch_gravship_expedition, reinforce_containment) with strict resource conservation & atomic rollback, and Suite 149 Crew isolation + Suite 137 Hybrid Council intact`,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave38LlmOrbitalAnom');

if (isCli) {
  runWave38LlmOrbitalAnomTests()
    .then(res => {
      console.log(`PASS [wave38LlmOrbitalAnom]: ${res.assertions} assertions — ${res.summary}`);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
