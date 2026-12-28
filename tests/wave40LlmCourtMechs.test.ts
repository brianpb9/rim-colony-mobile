import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST,
  LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST,
  LEADER_HELPER_MECH_CAP,
  LEADER_HELPER_MECH_COMPONENT_COST,
  LEADER_HELPER_MECH_STEEL_COST,
  LEADER_STEWARD_RENEWAL_SILVER_COST,
  acceptLiveAdviceResult,
  adviserContext,
  applyCivDirectives,
  attachWave31AdviserState,
  attachWave33EmergentState,
  attachWave35FederationState,
  attachWave38AnomalyOdysseyState,
  attachWave38OrbitalState,
  attachWave40HelperMechs,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  parseLeaderDirectives,
  peekWave40HelperMechs,
  peekWave40NorlandCourtState,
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
  awakenVoidMonolith,
  buildContainmentCell,
  captureAnomalyEntity,
  createInitialAnomalyOdysseyState,
  installOrUpgradeGravshipModule,
  refuelGravship,
  type AnomalyOdysseyState,
} from '../src/game/systems/anomalyOdysseyFrontier';
import {
  buildCommsStructure,
  createInitialCommsOrbitalPodsState,
  generateOrbitalTradeShip,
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
import {
  STEWARD_MANDATE_DURATION_DAYS,
  createInitialNorlandCourtCombatState,
  issueStewardMandate,
  type NorlandCourtCombatState,
} from '../src/game/systems/norlandCourtCombat';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

function makeWave40Colony(
  seed = 400201,
  opts?: {
    day?: number;
    biotechUnlocked?: boolean;
  },
): GameState {
  const s = runWithClock({ rng: seed, sequence: 140000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 40 Colony ${seed}`,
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
  for (let i = 0; i < crew.length; i++) {
    crew[i].weapon = 'rifle';
    crew[i].skills.shooting = 10 + (i === 0 ? 2 : 0);
    crew[i].skills.melee = 8;
    crew[i].skills.construction = 10;
    crew[i].skills.intellectual = 11;
    crew[i].age = 27;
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
  const { x, y } = s.landing!;
  const day = opts?.day ?? 18;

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
    wood: 260,
    stone: 180,
    steel: 420,
    raw_food: 60,
    meal: 48,
    medicine: 16,
    silver: 500,
    component: 32,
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
  place(4, 0, 'solar_panel');
  place(5, 0, 'battery');

  s.tiles[y + 3][x - 1].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 3][x + 2 + i].zone = 'grow';
  }
  s.tiles[y + 3][x + 2].natural = 'crop_rice';
  s.tiles[y + 3][x + 2].cropGrowth = 1;
  s.tiles[y + 3][x + 2].naturalHp = 30;
  s.tiles[y - 3][x + 3].blueprint = { structure: 'bed', progress: 0, workRequired: 2.5 };

  const isEarly = day < 10;
  const unlockedRecord: Record<string, boolean> = {
    smithing: true,
    stonecutting: true,
    ...(!isEarly ? { electricity: true, armory: true } : {}),
    ...(opts?.biotechUnlocked ? { biotech_gestation: true, fabrication: true, mechanized_farming: true, medicine_craft: true } : {}),
  };
  s.research = {
    unlocked: unlockedRecord,
    activeTech: null,
    progress: {},
  };

  markGridDirty(s);
  return s;
}

function makeReadyNorlandCourtState(day = 18): NorlandCourtCombatState {
  const court = createInitialNorlandCourtCombatState();
  court.lastSteppedDay = day;
  // 2 mandates: 1 expired (due for renewal), 1 still active
  court.mandates = [
    issueStewardMandate('steward_alpha', 6, Math.max(1, day - 6)), // expiresDay = day - 3 -> expired!
    issueStewardMandate('steward_beta', 5, day), // expiresDay = day + 3 -> active
  ];
  // 2 active schemers + 1 loyal noble
  court.nobles = [
    {
      nobleId: 'noble_krell',
      name: 'Lord SecretKrell',
      loyalty: 20,
      ambition: 78,
      jealousy: 55,
      companionLongingDays: 2,
      personalSilver: 90,
      isSchemer: true,
      coupPlotProgress: 68,
      bribeTarget: 'guards',
    },
    {
      nobleId: 'noble_vera',
      name: 'Lady SecretVera',
      loyalty: 28,
      ambition: 64,
      jealousy: 40,
      companionLongingDays: 1,
      personalSilver: 60,
      isSchemer: true,
      coupPlotProgress: 34,
      bribeTarget: 'clergy',
    },
    {
      nobleId: 'steward_alpha',
      name: 'Steward SecretAlden',
      loyalty: 74,
      ambition: 42,
      jealousy: 12,
      companionLongingDays: 0,
      personalSilver: 20,
      isSchemer: false,
      hasPartner: true,
    },
  ];
  // 2 sole-risk books (1 with 0 copies + 1 master, 1 with 1 copy + 0 masters) + 1 safe backed-up book
  court.books = [
    {
      id: 'book_sole_master',
      doctrineId: 'vault_metallurgy',
      title: 'SecretCodex of Vault Metallurgy',
      copies: 0,
      masteredByPawnIds: ['pawn_scholar_1'],
      source: 'vault',
    },
    {
      id: 'book_sole_copy',
      doctrineId: 'high_masonry',
      title: 'SecretTreatise of Masonry',
      copies: 1,
      masteredByPawnIds: [],
      source: 'caravan',
    },
    {
      id: 'book_safe',
      doctrineId: 'deep_agronomy',
      title: 'Almanac of Deep Agronomy',
      copies: 2,
      masteredByPawnIds: ['pawn_scholar_1'],
      source: 'transcribed',
    },
  ];
  return court;
}

function makeReadyOrbitalForStress(seed = 400290, day = 25): CommsOrbitalPodsState {
  let orb = createInitialCommsOrbitalPodsState({ seed, day });
  const pool = { steel: 500, component: 30, chemfuel: 200, silver: 500 };
  const c1 = buildCommsStructure(orb, {
    id: 'pod_launcher',
    x: 10,
    y: 10,
    resources: pool,
    unlockedTechs: ['electricity', 'transport_pods'],
  });
  orb = c1.state;
  const c2 = buildCommsStructure(orb, {
    id: 'transport_pod',
    x: 10,
    y: 10,
    resources: c1.resources,
    unlockedTechs: ['electricity', 'transport_pods'],
    launcherUid: c1.structure?.uid,
  });
  orb = c2.state;
  return {
    ...orb,
    activeShip: { ...generateOrbitalTradeShip(seed, 1, day), archetype: 'exotic_goods' },
  };
}

function makeReadyAnomForStress(seed = 400291, day = 25): AnomalyOdysseyState {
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
  anom = {
    ...a1.state,
    monolith: {
      ...a1.state.monolith,
      darkResearch: 60,
      totalDarkResearchEarned: 60,
      totalStudiesCompleted: 3,
    },
  };
  res = { ...res, ...a1.resources };
  const a2 = awakenVoidMonolith(anom, { resources: res });
  anom = a2.state;
  res = { ...res, ...a2.resources };
  const bCell = buildContainmentCell(anom, { x: 14, y: 14, resources: res, unlockedTechs: techs });
  anom = captureAnomalyEntity(bCell.state, {
    cellUid: bCell.cellUid!,
    entityId: 'metalhorror',
    resources: bCell.resources,
  }).state;
  for (const mod of ['gravcore', 'thrusters', 'chemfuel_tank', 'crew_cabins'] as const) {
    const inst = installOrUpgradeGravshipModule(anom, { moduleId: mod, resources: res, unlockedTechs: techs });
    anom = inst.state;
    res = { ...res, ...inst.resources };
  }
  anom = refuelGravship(anom, { amountChemfuel: 25, resources: res }).state;
  return anom;
}

export async function runWave40LlmCourtMechsTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const assert = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`FAIL [wave40LlmCourtMechs]: ${msg}`);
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
    adviserSrc.includes("from '../systems/norlandCourtCombat'"),
    'src/game/ai/adviser.ts must import directly from ../systems/norlandCourtCombat',
  );
  assert(
    adviserSrc.includes("from '../systems/deepTechTree'"),
    'src/game/ai/adviser.ts must import directly from ../systems/deepTechTree',
  );

  // -------------------------------------------------------------------------
  // 2. Early-game brief budget <= 1600 & Suite 108 zero-mutation when Wave 40 inactive
  // -------------------------------------------------------------------------
  const earlyState = makeWave40Colony(400201, { day: 3 });
  startHandsFree(earlyState, 'balanced');
  activateAutopilot(earlyState);
  const earlyBefore = JSON.stringify(earlyState);
  const earlyCtx = adviserContext(earlyState);
  const earlyBrief = buildColonyBrief(earlyState);
  const earlyAfter = JSON.stringify(earlyState);

  assert(earlyBefore === earlyAfter, 'Suite 108: early adviserContext/buildColonyBrief must be 100% zero-mutation');
  assert(earlyCtx.stewardsDue === undefined, 'early colony omits stewardsDue');
  assert(earlyCtx.schemers === undefined, 'early colony omits schemers');
  assert(earlyCtx.soleBooks === undefined, 'early colony omits soleBooks');
  assert(earlyCtx.helperMechs === undefined, 'early colony omits helperMechs');
  const earlyLen = JSON.stringify(earlyBrief).length;
  assert(earlyLen <= 1600, `early colony brief length (${earlyLen}) must be <= 1600`);

  // -------------------------------------------------------------------------
  // 3. Active Wave 40 telemetry (WeakMap AND compact livingExpansion.norlandCourt hydration),
  //    Suite 108 zero-mutation & zero-PII
  // -------------------------------------------------------------------------
  const activeState = makeWave40Colony(400202, { day: 18, biotechUnlocked: true });
  startHandsFree(activeState, 'balanced');
  activateAutopilot(activeState);
  attachWave31AdviserState(activeState, { norland: makeReadyNorlandCourtState(18) });
  attachWave40HelperMechs(activeState, [
    { id: 'mech_agri_1', kind: 'agrihand', name: 'Agrihand', gestatedDay: 14, active: true },
    { id: 'mech_lift_1', kind: 'lifter', name: 'Lifter', gestatedDay: 16, active: true },
  ]);

  const activeBefore = JSON.stringify(activeState);
  const activeCtx = adviserContext(activeState);
  const activeBrief = buildColonyBrief(activeState);
  const activeBriefJson = JSON.stringify(activeBrief);
  const activeAfter = JSON.stringify(activeState);

  assert(activeBefore === activeAfter, 'Suite 108: active Wave 40 telemetry must be 100% zero-mutation');
  assert(activeCtx.stewardsDue === 1, `stewardsDue should be 1, got ${activeCtx.stewardsDue}`);
  assert(activeCtx.schemers === 2, `schemers should be 2, got ${activeCtx.schemers}`);
  assert(activeCtx.soleBooks === 2, `soleBooks should be 2, got ${activeCtx.soleBooks}`);
  assert(activeCtx.helperMechs === 2, `helperMechs should be 2, got ${activeCtx.helperMechs}`);
  assert(activeBriefJson.length <= 1650, `active Wave 40 brief length (${activeBriefJson.length}) must be <= 1650`);
  assert(!activeBriefJson.includes('SecretKrell'), 'Zero-PII: noble name SecretKrell must never leak into brief');
  assert(!activeBriefJson.includes('SecretVera'), 'Zero-PII: noble name SecretVera must never leak into brief');
  assert(!activeBriefJson.includes('SecretAlden'), 'Zero-PII: steward name SecretAlden must never leak into brief');
  assert(!activeBriefJson.includes('SecretCodex'), 'Zero-PII: book title must never leak into brief');
  for (const p of activeState.pawns) {
    assert(!activeBriefJson.includes(p.name), `Zero-PII: colonist name ${p.name} must not appear in brief`);
    assert(!activeBriefJson.includes(p.id), `Zero-PII: colonist id ${p.id} must not appear in brief`);
  }

  // Test compact Wave 39 livingExpansion.norlandCourt read-only hydration (zero WeakMap attached)
  const saveState = makeWave40Colony(400203, { day: 18, biotechUnlocked: true });
  (saveState as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
    norlandCourt: {
      v: 1,
      d: 18,
      sd: 400203,
      m: [
        { i: 'st_due_1', c: 5, s: 10, e: 13 }, // expired on day 18
        { i: 'st_ok_1', c: 4, s: 17, e: 20 }, // active on day 18
      ],
      n: [
        { i: 'n_plot_1', n: 'Count SecretShadow', l: 22, a: 80, j: 60, cl: 3, ps: 100, sc: 1, cp: 55 },
      ],
      b: [
        { i: 'b1', d: 'vault_metallurgy', t: 'Secret Tome', c: 0, m: ['scholar_x'], s: 'vault' },
      ],
      hm: [
        { i: 'hm_1', k: 'agrihand', g: 15, c: 95 },
        { i: 'hm_2', k: 'constructoid', g: 17, c: 88 },
        { i: 'hm_3', k: 'lifter', g: 17, c: 100, a: 0 }, // inactive mech must not count as active
      ],
    },
  };
  const saveBefore = JSON.stringify(saveState);
  const saveCtx = adviserContext(saveState);
  assert(JSON.stringify(saveState) === saveBefore, 'livingExpansion.norlandCourt hydration must be 100% zero-mutation');
  assert(saveCtx.stewardsDue === 1, `compact hydration exposes stewardsDue=1, got ${saveCtx.stewardsDue}`);
  assert(saveCtx.schemers === 1, `compact hydration exposes schemers=1, got ${saveCtx.schemers}`);
  assert(saveCtx.soleBooks === 1, `compact hydration exposes soleBooks=1, got ${saveCtx.soleBooks}`);
  assert(saveCtx.helperMechs === 2, `compact hydration exposes active helperMechs=2, got ${saveCtx.helperMechs}`);

  // -------------------------------------------------------------------------
  // 4. Max-stress brief budget (<= 1650) with ALL Wave 9..40 systems active simultaneously
  // -------------------------------------------------------------------------
  const stressState = makeWave40Colony(400204, { day: 25, biotechUnlocked: true });
  startHandsFree(stressState, 'balanced');
  activateAutopilot(stressState);
  for (let i = 1; i <= 2; i++) {
    registerAutonomousCity(stressState, {
      cityId: `echo_w40_city_${i}`,
      cityName: `Grand Citadel ${i}`,
      factionId: 'traders',
      leader: {
        id: `off_w40_${i}`,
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
    seed: 400204,
  });
  mayorPets.pets = petRes.pets;
  attachWave31AdviserState(stressState, {
    horses: spawnWildHorses([], 25, 400204, 3),
    norland: makeReadyNorlandCourtState(25),
    government: { ...createInitialGovernmentState({ lastStepDay: 25 }), dictatorshipDrift: 40 },
    mayorPets,
  });
  attachWave40HelperMechs(stressState, [
    { id: 'stress_m1', kind: 'agrihand', name: 'Agrihand', gestatedDay: 20, active: true },
    { id: 'stress_m2', kind: 'lifter', name: 'Lifter', gestatedDay: 22, active: true },
    { id: 'stress_m3', kind: 'constructoid', name: 'Constructoid', gestatedDay: 24, active: true },
  ]);
  const em = createInitialEmergentSandboxState(400204);
  em.aiSchism.stage = 'civic_proposal';
  em.blackMarket.smugglingHeat = 22;
  buildForbiddenInvention(em, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
  const nem = registerExiledLeader(em, {
    id: 'nem-w40',
    name: 'Exile Vane',
    formerRole: 'Captain',
    cause: 'coup_ousted',
    exileDay: 3,
    preferredArc: 'vendetta',
  });
  stepExiledNemeses(em, nem.returnDay);
  attachWave33EmergentState(stressState, em);
  let fed = createInitialFederationState({
    seed: 400204,
    day: 25,
    charterName: 'Rimfront Compact',
    homeName: 'Ironhaven',
    homePopulation: 10,
    homeGarrisonPower: 90,
    homeStockpile: { steel: 200, silver: 400, meal: 40 },
  });
  fed = addFederationMember(fed, { id: 'outpost_alpha', name: 'Alpha Ridge', population: 8, garrisonPower: 50, loyalty: 40 }).state;
  attachWave35FederationState(stressState, fed);
  attachWave38OrbitalState(stressState, makeReadyOrbitalForStress(400290, 25));
  attachWave38AnomalyOdysseyState(stressState, makeReadyAnomForStress(400291, 25));

  const stressBrief = buildColonyBrief(stressState);
  const stressLen = JSON.stringify(stressBrief).length;
  assert(stressLen <= 1650, `max-stress all-waves brief length (${stressLen}) must be <= 1650`);

  // -------------------------------------------------------------------------
  // 5. Directive 1: renew_steward_mandate (real 15 Silver, zero freebies)
  // -------------------------------------------------------------------------
  const renewState = makeWave40Colony(400205, { day: 18 });
  startHandsFree(renewState, 'balanced');
  activateAutopilot(renewState);
  attachWave31AdviserState(renewState, { norland: makeReadyNorlandCourtState(18) });

  // 5a. Insufficient Silver (< 15) -> strict rejection, zero mutation
  renewState.resources.silver = LEADER_STEWARD_RENEWAL_SILVER_COST - 1;
  const renewFail = applyCivDirectives(renewState, { renew_steward_mandate: true });
  assert(!renewFail.stewardMandateRenewed && renewFail.rejected.length > 0, 'renew_steward_mandate must reject when Silver < 15');
  assert(renewState.resources.silver === LEADER_STEWARD_RENEWAL_SILVER_COST - 1, 'failed mandate renewal must not spend Silver');
  assert(adviserContext(renewState).stewardsDue === 1, 'failed mandate renewal leaves stewardsDue === 1');

  // 5b. Sufficient Silver -> exact 15 Silver debit, mandate renewed for 3 days, stewardsDue drops to 0
  renewState.resources.silver = 100;
  const renewOk = applyCivDirectives(renewState, { renew_steward_mandate: true });
  assert(Boolean(renewOk.stewardMandateRenewed), `renew_steward_mandate should succeed, rejected: ${renewOk.rejected.join('; ')}`);
  assert(
    renewState.resources.silver === 100 - LEADER_STEWARD_RENEWAL_SILVER_COST,
    `exact 15 Silver debit (${100 - LEADER_STEWARD_RENEWAL_SILVER_COST} === ${renewState.resources.silver})`,
  );
  assert(adviserContext(renewState).stewardsDue === undefined, 'stewardsDue should be omitted (0) after renewing expired mandate');
  const updatedMandate = peekWave40NorlandCourtState(renewState)?.mandates.find(m => m.stewardId === 'steward_alpha');
  assert(
    updatedMandate?.expiresDay === 18 + STEWARD_MANDATE_DURATION_DAYS,
    `renewed mandate expiresDay should be ${18 + STEWARD_MANDATE_DURATION_DAYS}, got ${updatedMandate?.expiresDay}`,
  );
  assert(Boolean(getCivDirectives(renewState)?.lastStewardMandateOutcome), 'getCivDirectives records lastStewardMandateOutcome');

  // 5c. Repeating renew_steward_mandate: true when 0 mandates are due -> deferred without wasting Silver
  const silverAfterRenew = renewState.resources.silver;
  const renewNoneDue = applyCivDirectives(renewState, { renew_steward_mandate: true });
  assert(!renewNoneDue.stewardMandateRenewed && renewNoneDue.rejected.length > 0, 'auto renewal defers when no mandates are due');
  assert(renewState.resources.silver === silverAfterRenew, 'deferred auto renewal must not spend Silver');

  // -------------------------------------------------------------------------
  // 6. Directive 2: counter_schemer_plot (real 25 Silver expose / 40 Silver buy-off)
  // -------------------------------------------------------------------------
  const schemerState = makeWave40Colony(400206, { day: 18 });
  startHandsFree(schemerState, 'balanced');
  activateAutopilot(schemerState);
  attachWave31AdviserState(schemerState, { norland: makeReadyNorlandCourtState(18) });

  assert(adviserContext(schemerState).schemers === 2, 'schemerState starts with 2 active schemers');

  // 6a. Expose shortfall (< 25 Silver) -> rejected, zero mutation
  schemerState.resources.silver = LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST - 1;
  const exposeFail = applyCivDirectives(schemerState, { counter_schemer_plot: 'expose' });
  assert(!exposeFail.schemerPlotCountered && exposeFail.rejected.length > 0, 'expose must reject when Silver < 25');
  assert(schemerState.resources.silver === LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST - 1, 'failed expose must not spend Silver');
  assert(adviserContext(schemerState).schemers === 2, 'failed expose leaves schemers === 2');

  // 6b. Expose success (25 Silver) -> neutralizes highest-threat schemer (noble_krell, plot 68 -> 0)
  schemerState.resources.silver = 120;
  const exposeOk = applyCivDirectives(schemerState, { counter_schemer_plot: 'expose' });
  assert(Boolean(exposeOk.schemerPlotCountered), `expose should succeed, rejected: ${exposeOk.rejected.join('; ')}`);
  assert(
    schemerState.resources.silver === 120 - LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST,
    `exact 25 Silver debit on expose (${120 - LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST} === ${schemerState.resources.silver})`,
  );
  const krellAfter = peekWave40NorlandCourtState(schemerState)?.nobles.find(n => n.nobleId === 'noble_krell');
  assert(krellAfter?.exposed === true && krellAfter?.isSchemer === false && (krellAfter?.coupPlotProgress ?? 1) === 0, 'noble_krell exposed and plot cleared to 0');
  assert(adviserContext(schemerState).schemers === 1, 'schemers drops from 2 to 1 after expose');
  assert(Boolean(getCivDirectives(schemerState)?.lastSchemerPlotOutcome), 'getCivDirectives records lastSchemerPlotOutcome');

  // 6c. Buy-off shortfall (< 40 Silver) -> rejected, zero mutation
  schemerState.resources.silver = LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST - 1;
  const buyFail = applyCivDirectives(schemerState, { counter_schemer_plot: 'buy_off' });
  assert(!buyFail.schemerPlotCountered && buyFail.rejected.length > 0, 'buy_off must reject when Silver < 40');
  assert(schemerState.resources.silver === LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST - 1, 'failed buy_off must not spend Silver');
  assert(adviserContext(schemerState).schemers === 1, 'failed buy_off leaves schemers === 1');

  // 6d. Buy-off success (40 Silver) -> pacifies noble_vera (loyalty rises, plot drops to 0, isSchemer=false)
  schemerState.resources.silver = 100;
  const buyOk = applyCivDirectives(schemerState, { counter_schemer_plot: { schemerId: 'noble_vera', method: 'buy_off' } });
  assert(Boolean(buyOk.schemerPlotCountered), `buy_off should succeed, rejected: ${buyOk.rejected.join('; ')}`);
  assert(
    schemerState.resources.silver === 100 - LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST,
    `exact 40 Silver debit on buy_off (${100 - LEADER_COUNTER_SCHEMER_BUY_OFF_SILVER_COST} === ${schemerState.resources.silver})`,
  );
  const veraAfter = peekWave40NorlandCourtState(schemerState)?.nobles.find(n => n.nobleId === 'noble_vera');
  assert(veraAfter && veraAfter.loyalty > 28 && !veraAfter.isSchemer && (veraAfter.coupPlotProgress ?? 1) === 0, 'noble_vera pacified by buy-off');
  assert(adviserContext(schemerState).schemers === undefined, 'schemers omitted (0) once all plots are neutralized');

  // 6e. No active schemers left -> rejected cleanly without spending Silver
  const silNoSchemer = schemerState.resources.silver;
  const noSchemerRes = applyCivDirectives(schemerState, { counter_schemer_plot: true });
  assert(!noSchemerRes.schemerPlotCountered && noSchemerRes.rejected.length > 0, 'counter_schemer_plot rejects cleanly when no schemers remain');
  assert(schemerState.resources.silver === silNoSchemer, 'no Silver spent when no schemers remain');

  // -------------------------------------------------------------------------
  // 7. Directive 3: gestate_helper_mech (real 55 Steel + 4 Components,
  //    biotech_gestation tech gate, cap 6, atomic rollback on shortfall)
  // -------------------------------------------------------------------------
  const mechState = makeWave40Colony(400207, { day: 18, biotechUnlocked: false });
  startHandsFree(mechState, 'balanced');
  activateAutopilot(mechState);

  // 7a. Missing biotech_gestation tech gate -> strict rejection, zero mutation
  const steel0 = mechState.resources.steel;
  const comp0 = mechState.resources.component ?? 0;
  const mechNoTech = applyCivDirectives(mechState, { gestate_helper_mech: 'agrihand' });
  assert(!mechNoTech.helperMechGestated && mechNoTech.rejected.length > 0, 'gestate_helper_mech must reject without biotech_gestation tech');
  assert(mechState.resources.steel === steel0 && (mechState.resources.component ?? 0) === comp0, 'tech-gated rejection spends zero Steel/Components');
  assert(peekWave40HelperMechs(mechState).length === 0, 'tech-gated rejection spawns zero mechs');

  // Unlock biotech_gestation
  (mechState.research.unlocked as Record<string, boolean>).biotech_gestation = true;

  // 7b. Steel shortfall (< 55 Steel, plenty of Components) -> atomic zero-mutation rollback
  mechState.resources.steel = LEADER_HELPER_MECH_STEEL_COST - 1;
  mechState.resources.component = 20;
  const mechShortSteel = applyCivDirectives(mechState, { gestate_helper_mech: 'agrihand' });
  assert(!mechShortSteel.helperMechGestated && mechShortSteel.rejected.length > 0, 'gestate_helper_mech rejects when Steel < 55');
  assert(mechState.resources.steel === LEADER_HELPER_MECH_STEEL_COST - 1, 'Steel untouched on Steel shortfall');
  assert(mechState.resources.component === 20, 'Components untouched on Steel shortfall (atomic rollback)');
  assert(peekWave40HelperMechs(mechState).length === 0, 'no mech created on Steel shortfall');

  // 7c. Component shortfall (plenty of Steel, < 4 Components) -> atomic zero-mutation rollback
  mechState.resources.steel = 300;
  mechState.resources.component = LEADER_HELPER_MECH_COMPONENT_COST - 1;
  const mechShortComp = applyCivDirectives(mechState, { gestate_helper_mech: 'lifter' });
  assert(!mechShortComp.helperMechGestated && mechShortComp.rejected.length > 0, 'gestate_helper_mech rejects when Components < 4');
  assert(mechState.resources.steel === 300, 'Steel untouched on Component shortfall (atomic rollback)');
  assert(mechState.resources.component === LEADER_HELPER_MECH_COMPONENT_COST - 1, 'Components untouched on Component shortfall');
  assert(peekWave40HelperMechs(mechState).length === 0, 'no mech created on Component shortfall');

  // 7d. Sufficient Steel + Components -> exact debits & helperMechs telemetry increments
  mechState.resources.steel = 500;
  mechState.resources.component = 30;
  const mechOk = applyCivDirectives(mechState, { gestate_helper_mech: 'agrihand' });
  assert(Boolean(mechOk.helperMechGestated), `gestate_helper_mech should succeed, rejected: ${mechOk.rejected.join('; ')}`);
  assert(
    mechState.resources.steel === 500 - LEADER_HELPER_MECH_STEEL_COST,
    `exact 55 Steel debit (${500 - LEADER_HELPER_MECH_STEEL_COST} === ${mechState.resources.steel})`,
  );
  assert(
    mechState.resources.component === 30 - LEADER_HELPER_MECH_COMPONENT_COST,
    `exact 4 Component debit (${30 - LEADER_HELPER_MECH_COMPONENT_COST} === ${mechState.resources.component})`,
  );
  assert(adviserContext(mechState).helperMechs === 1, 'helperMechs telemetry increments to 1');
  assert(peekWave40HelperMechs(mechState)[0]?.kind === 'agrihand', 'peekWave40HelperMechs records Agrihand');
  assert(Boolean(getCivDirectives(mechState)?.lastHelperMechOutcome), 'getCivDirectives records lastHelperMechOutcome');

  // 7e. Cap 6 enforcement -> gestating 5 more reaches 6, 7th is rejected cleanly with zero debits
  const kinds = ['lifter', 'constructoid', 'agrihand', 'lifter', 'constructoid'] as const;
  for (let i = 0; i < kinds.length; i++) {
    const r = applyCivDirectives(mechState, { gestate_helper_mech: { kind: kinds[i] } });
    assert(Boolean(r.helperMechGestated), `mech #${i + 2} (${kinds[i]}) should succeed`);
  }
  assert(peekWave40HelperMechs(mechState).length === LEADER_HELPER_MECH_CAP, `total mechs must equal cap ${LEADER_HELPER_MECH_CAP}`);
  assert(adviserContext(mechState).helperMechs === LEADER_HELPER_MECH_CAP, `helperMechs telemetry equals ${LEADER_HELPER_MECH_CAP}`);

  const steelAtCap = mechState.resources.steel;
  const compAtCap = mechState.resources.component ?? 0;
  const mechOverCap = applyCivDirectives(mechState, { gestate_helper_mech: 'agrihand' });
  assert(!mechOverCap.helperMechGestated && mechOverCap.rejected.length > 0, '7th helper mech must be rejected at cap 6');
  assert(mechState.resources.steel === steelAtCap && (mechState.resources.component ?? 0) === compAtCap, 'cap rejection spends zero Steel/Components');

  // -------------------------------------------------------------------------
  // 8. parseLeaderDirectives validation + Suite 149 Crew Isolation + Suite 137 Hybrid Council
  // -------------------------------------------------------------------------
  assert(ALLOWED_LEADER_VOTE_KEYS.has('renew_steward_mandate'), 'ALLOWED_LEADER_VOTE_KEYS includes renew_steward_mandate');
  assert(ALLOWED_LEADER_VOTE_KEYS.has('counter_schemer_plot'), 'ALLOWED_LEADER_VOTE_KEYS includes counter_schemer_plot');
  assert(ALLOWED_LEADER_VOTE_KEYS.has('gestate_helper_mech'), 'ALLOWED_LEADER_VOTE_KEYS includes gestate_helper_mech');

  const secretKey = 'sk-test-wave40-secret-888888';
  const badParsed = parseLeaderDirectives(
    {
      renew_steward_mandate: { stewardId: secretKey, assignedBuildingCount: 4 }, // secret leak
      counter_schemer_plot: { method: 'assassinate' }, // invalid method
      gestate_helper_mech: 'titan_warmech', // invalid mech kind
    },
    secretKey,
  );
  assert(badParsed === undefined, 'malformed or secret-leaking Wave 40 directives must be safely ignored');

  const goodParsed = parseLeaderDirectives(
    {
      renew_steward_mandate: { stewardId: 'steward_alpha', assignedBuildingCount: 6 },
      counter_schemer_plot: { schemerId: 'noble_krell', method: 'buy_off', silverGift: 50 },
      gestate_helper_mech: 'constructoid',
    },
    secretKey,
  );
  assert(
    typeof goodParsed?.renew_steward_mandate === 'object' &&
      goodParsed.renew_steward_mandate.stewardId === 'steward_alpha' &&
      goodParsed.renew_steward_mandate.assignedBuildingCount === 6,
    'parses valid renew_steward_mandate',
  );
  assert(
    typeof goodParsed?.counter_schemer_plot === 'object' &&
      goodParsed.counter_schemer_plot.method === 'buy_off' &&
      goodParsed.counter_schemer_plot.silverGift === 50,
    'parses valid counter_schemer_plot',
  );
  assert(goodParsed?.gestate_helper_mech === 'constructoid', 'parses valid gestate_helper_mech');

  // End-to-end Hybrid Council: Leader emits renew_steward_mandate + counter_schemer_plot,
  // Crew attempts forbidden Leader-only gestate_helper_mech -> Crew isolated (Suite 149)!
  const councilState = makeWave40Colony(400208, { day: 18, biotechUnlocked: true });
  for (const p of councilState.pawns) {
    p.roles.builder = true;
    p.roles.grower = true;
    p.priorities = { ...p.priorities, builder: 1, grower: 1 };
  }
  startHandsFree(councilState, 'balanced');
  activateAutopilot(councilState);
  clearAdvice(councilState);
  clearCouncilFeed(councilState);
  attachWave31AdviserState(councilState, { norland: makeReadyNorlandCourtState(18) });
  attachWave40HelperMechs(councilState, [
    { id: 'c_mech_1', kind: 'agrihand', name: 'Agrihand', gestatedDay: 15, active: true },
  ]);

  const brief = briefFor(councilState);
  const crewRows = crewFor(councilState, brief);
  assert(brief.options.length >= 2, `council brief should have >=2 options, got ${brief.options.length}`);
  assert((crewRows[0]?.length ?? 0) >= 2, `council crewRows[0] should have >=2 peers, got ${crewRows[0]?.length ?? 0}`);

  let sawWave40InLeaderPrompt = false;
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
          parsedPrompt.civ?.stewardsDue === 1 &&
          parsedPrompt.civ?.schemers === 2 &&
          parsedPrompt.civ?.soleBooks === 2 &&
          parsedPrompt.civ?.helperMechs === 1
        ) {
          sawWave40InLeaderPrompt = true;
        }
        return JSON.stringify({
          choice: 0,
          reason: 'Prioritize harvest while renewing expired steward mandate and exposing schemer.',
          renew_steward_mandate: true,
          counter_schemer_plot: 'expose',
        });
      }
      // Crew attempts to smuggle forbidden Leader-only Wave 40 directive!
      return JSON.stringify({
        choice: 0,
        reason: 'Assign top harvester.',
        gestate_helper_mech: 'constructoid',
      });
    },
  );

  assert(!sawSecretInAnyPrompt, 'Suite 137: secret key must never leak into prompts');
  assert(sawWave40InLeaderPrompt, 'Leader prompt receives sanitized Wave 40 telemetry (stewardsDue, schemers, soleBooks, helperMechs)');
  assert(vote.directives?.renew_steward_mandate === true, 'Leader renew_steward_mandate directive preserved');
  assert(vote.directives?.counter_schemer_plot === 'expose', 'Leader counter_schemer_plot directive preserved');
  assert(vote.memberFailed === true, 'Suite 149: Crew attempting Wave 40 Leader directive must be rejected with memberFailed=true');

  const silverBeforeCouncil = councilState.resources.silver;
  const steelBeforeCouncil = councilState.resources.steel;
  const accepted = acceptLiveAdviceResult(councilState, brief, vote.choice, vote.reason, 0, {
    provider: 'openai',
    leaderModel: 'gpt-5-mini',
    crewModel: 'gpt-5-nano',
    crewFallback: vote.memberFailed,
    directives: vote.directives,
    secrets: [secretKey],
  });
  assert(accepted.ok, 'acceptLiveAdviceResult should apply Leader Wave 40 directives cleanly');
  assert(
    councilState.resources.silver ===
      silverBeforeCouncil - LEADER_STEWARD_RENEWAL_SILVER_COST - LEADER_COUNTER_SCHEMER_EXPOSE_SILVER_COST,
    'Council Leader applied exact 15 + 25 Silver debits',
  );
  assert(councilState.resources.steel === steelBeforeCouncil, 'Suite 149: blocked Crew gestate_helper_mech must NEVER spend Steel');
  assert(peekWave40HelperMechs(councilState).length === 1, 'Suite 149: blocked Crew gestate_helper_mech must NEVER create a mech');
  const feed = getCouncilFeed(councilState);
  assert(feed.length >= 2, 'Suite 137: Council feed logs Leader applied + Crew fallback');
  assert(!JSON.stringify(feed).includes(secretKey), 'Suite 137: zero secret leak in council feed');

  return {
    passed: true,
    assertions,
    summary: `Wave 40 Track 2 Norland Noble Court & Biotech Helper Mech LLM Adviser: compact read-only telemetry (stewardsDue, schemers, soleBooks, helperMechs) within <=1600 early / <=1650 max-stress brief budget (Suite 108 zero-mutation & zero-PII clean; zero liveRuntimeBridge imports), 3 paid zero-freebie Leader-only directives (renew_steward_mandate 15 Silver, counter_schemer_plot 25 Silver expose / 40 Silver buy-off, gestate_helper_mech 55 Steel + 4 Comp with biotech_gestation gate, cap 6 & atomic rollback), and Suite 149 Crew isolation + Suite 137 Hybrid Council intact`,
  };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  path.basename(process.argv[1]).startsWith('wave40LlmCourtMechs');

if (isCli) {
  runWave40LlmCourtMechsTests()
    .then(res => {
      console.log(`PASS [wave40LlmCourtMechs]: ${res.assertions} assertions — ${res.summary}`);
      process.exit(0);
    })
    .catch(err => {
      console.error(err);
      process.exit(1);
    });
}
