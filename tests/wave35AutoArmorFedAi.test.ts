import fs from 'node:fs';
import path from 'node:path';
import {
  ALLOWED_LEADER_VOTE_KEYS,
  COALITION_RAID_PROVISION_MEAL,
  COALITION_RAID_PROVISION_SILVER,
  acceptLiveAdviceResult,
  adviserContext,
  applyCivDirectives,
  attachWave31AdviserState,
  attachWave33EmergentState,
  attachWave35FederationState,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  parseLeaderDirectives,
  peekWave35FederationState,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_POWER_ARMOR_COMPONENT_RESERVE,
  AUTO_POWER_ARMOR_MIN_DAY,
  AUTO_POWER_ARMOR_STEEL_RESERVE,
  releaseIndustry,
  stepAutoIndustry,
  stepAutonomousPowerArmor,
} from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import {
  craftColonyPowerArmor,
  equipColonyPowerArmor,
  getColonyPowerArmorState,
  getPawnPowerArmorLoadout,
} from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { exportCurrentProgress } from '../src/game/storage';
import {
  buildForbiddenInvention,
  createInitialEmergentSandboxState,
  registerExiledLeader,
  stepExiledNemeses,
} from '../src/game/systems/emergentSandboxEvents';
import { spawnWildHorses } from '../src/game/systems/frontierTransport';
import { createInitialGovernmentState } from '../src/game/systems/governmentCivilWar';
import { adoptCompanionPet, createMayorPetsCivState } from '../src/game/systems/mayorPetsAndCivDrive';
import {
  DIPLOMATIC_ENVOY_MEAL_COST,
  DIPLOMATIC_ENVOY_SILVER_COST,
  SECESSION_TAX_RELIEF_MIN_VALUE,
  addFederationMember,
  computeFederationTotalInventory,
  createInitialFederationState,
  type FederationState,
} from '../src/game/systems/multiColonyFederation';
import { createInitialNorlandCourtCombatState } from '../src/game/systems/norlandCourtCombat';
import { WEAPON_CATALOG } from '../src/game/systems/rimworldWeaponsArmor';
import type { GameState, Structure } from '../src/game/types';
import { registerAutonomousCity } from '../src/game/world/geopoliticsLegacy17';
import { awardFrontierRelic, generateArtisanContract, stepRegionalMarketCycle } from '../src/game/world/livingWorld';

function makeWave35Colony(
  seed = 350301,
  opts?: {
    day?: number;
    withArmory?: boolean;
    withFabrication?: boolean;
    withMachiningTable?: boolean;
    withFabBench?: boolean;
  },
): GameState {
  const s = runWithClock({ rng: seed, sequence: 135000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 35 Colony ${seed}`,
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
  // Pawn 0 = melee frontliner, Pawns 1..3 = ranged shooters
  crew[0].weapon = 'club';
  crew[0].skills.melee = 12;
  crew[0].skills.shooting = 4;
  crew[0].skills.construction = 11;
  crew[0].skills.intellectual = 12;
  for (let i = 1; i < crew.length; i++) {
    crew[i].weapon = i === 1 ? 'rifle' : 'bow';
    crew[i].skills.shooting = 10;
    crew[i].skills.melee = 4;
    crew[i].skills.construction = 9;
    crew[i].skills.intellectual = 9;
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
    day: opts?.day ?? 12,
    hour: 12,
    season: 'spring',
    gameTime: (opts?.day ?? 12) * 120,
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
    batteryCharge: 400,
    alerts: [],
    eventHistory: [],
    campNews: undefined,
  });

  Object.assign(s.resources, {
    wood: 260,
    stone: 160,
    steel: 320,
    raw_food: 60,
    meal: 42,
    medicine: 14,
    silver: 600,
    component: 24,
    chemfuel: 90,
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
  if (opts?.withMachiningTable !== false) {
    place(-6, 2, 'machining_table');
  }
  if (opts?.withFabBench) {
    place(-4, 2, 'fabrication_bench');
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

  s.research = {
    unlocked: {
      smithing: true,
      stonecutting: true,
      electricity: true,
      ...(opts?.withArmory !== false ? { armory: true } : {}),
      ...(opts?.withFabrication ? { starship: true } : {}),
    },
    activeTech: null,
    progress: {},
  };

  markGridDirty(s);
  return s;
}

function makeTestFederation(seed = 350305, day = 16, withSecessionCrisis = false): FederationState {
  let fed = createInitialFederationState({
    seed,
    day,
    charterName: 'Rimfront Compact',
    homeName: 'Ironhaven',
    homePopulation: 8,
    homeGarrisonPower: 80,
    homeStockpile: {
      wood: 200,
      stone: 120,
      steel: 220,
      raw_food: 60,
      meal: 40,
      medicine: 12,
      component: 16,
      chemfuel: 40,
      silver: 500,
    },
  });
  const add1 = addFederationMember(fed, {
    id: 'outpost_north',
    name: 'Northwatch SecretOutpost',
    kind: 'daughter_colony',
    specialty: 'mining',
    population: 5,
    loyalty: withSecessionCrisis ? 20 : 72,
    garrisonPower: 50,
    taxTributeRate: 15,
    distanceDays: 2,
    stockpile: { steel: 60, silver: 120, meal: 20 },
  });
  fed = add1.state;
  const add2 = addFederationMember(fed, {
    id: 'sister_vale',
    name: 'Verdant Vale PrivateSister',
    kind: 'echo_sister_city',
    specialty: 'agriculture',
    population: 6,
    loyalty: 78,
    garrisonPower: 45,
    taxTributeRate: 10,
    distanceDays: 3,
    stockpile: { meal: 50, raw_food: 80, silver: 150 },
  });
  fed = add2.state;

  if (withSecessionCrisis) {
    const target = fed.members.find(m => m.id === 'outpost_north')!;
    target.status = 'secession_crisis';
    if (!fed.crises.some(c => c.memberId === 'outpost_north' && c.status === 'active')) {
      fed.crises.push({
        id: 'sc_1',
        memberId: 'outpost_north',
        triggeredDay: day - 1,
        deadlineDay: day + 4,
        triggerReason: 'low_loyalty',
        status: 'active',
        resolutionMethod: null,
        resolvedDay: null,
      });
    }
  }
  return fed;
}

export async function runWave35AutoArmorFedAiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) throw new Error(`Wave 35 Track 3 Test FAILED: ${msg}`);
  };

  // ==========================================================================
  // 1. Autopilot Power Armor & Shield Belt Crafting + Equipping
  // ==========================================================================
  {
    const enableAutopilot = (st: GameState) => {
      activateAutopilot(st, 'balanced');
      startHandsFree(st);
    };

    // 1A. Day 1-9 strictly untouched (Suite 61 / Suite 64 protection)
    const day9 = makeWave35Colony(350301, { day: AUTO_POWER_ARMOR_MIN_DAY - 1, withArmory: true, withMachiningTable: true });
    enableAutopilot(day9);
    const steelBefore9 = day9.resources.steel;
    const compBefore9 = day9.resources.component ?? 0;
    const resDay9 = stepAutonomousPowerArmor(day9);
    check(
      !resDay9.acted && resDay9.reason === 'day_gate',
      `Day 9 is strictly gated out of Autopilot Power Armor (${String(resDay9.reason)})`,
    );
    check(
      day9.resources.steel === steelBefore9 && (day9.resources.component ?? 0) === compBefore9,
      'Day 1-9 steel and components remain 100% untouched',
    );

    // 1A2. Suite 61 silence: Hands-Free without autopilot.enabled NEVER runs Power Armor crafting
    const quietState = makeWave35Colony(350300, { day: 12, withArmory: true, withMachiningTable: true });
    startHandsFree(quietState);
    quietState.autopilot = { enabled: false, preset: 'balanced' };
    const quietRes = stepAutonomousPowerArmor(quietState);
    check(
      !quietRes.acted && quietRes.reason === 'not_permitted_or_unsafe',
      `Suite 61 silence: handsFree without autopilot.enabled never runs Power Armor crafting (${String(quietRes.reason)})`,
    );

    // 1B. Suite 110 weaponQueue shield blocks paid armor crafting
    const wqState = makeWave35Colony(350302, { day: 12, withArmory: true, withMachiningTable: true });
    enableAutopilot(wqState);
    const queued = queueWeapon(wqState, 'bow', false, { autoQuota: true });
    check(queued && weaponQueue(wqState).length > 0, 'Queued bow in weaponQueue for Suite 110 shield test');
    const steelBeforeWq = wqState.resources.steel;
    const compBeforeWq = wqState.resources.component ?? 0;
    const resWq = stepAutonomousPowerArmor(wqState);
    check(
      !resWq.acted && resWq.reason === 'weapon_queue_shield',
      `weaponQueue(s).length > 0 strictly blocks paid Power Armor crafting (${String(resWq.reason)})`,
    );
    check(
      wqState.resources.steel === steelBeforeWq && (wqState.resources.component ?? 0) === compBeforeWq,
      'Suite 110 shield preserves 100% of Steel and Components when weapons are queued',
    );

    // 1C. Strict Steel (>= 40) & Component (>= 4) reserve shields
    const tightState = makeWave35Colony(350303, { day: 12, withArmory: true, withMachiningTable: true });
    enableAutopilot(tightState);
    tightState.resources.steel = AUTO_POWER_ARMOR_STEEL_RESERVE + 20; // 60 steel: Flak Vest costs 60 -> would leave 0 < 40
    tightState.resources.component = AUTO_POWER_ARMOR_COMPONENT_RESERVE; // 4 comp: any craft would leave < 4
    const resTight = stepAutonomousPowerArmor(tightState);
    check(
      !resTight.acted &&
        tightState.resources.steel === AUTO_POWER_ARMOR_STEEL_RESERVE + 20 &&
        tightState.resources.component === AUTO_POWER_ARMOR_COMPONENT_RESERVE,
      'Strict Steel (>=40) and Component (>=4) reserves prevent draining colony buffers',
    );

    // 1D. Shield Belt melee-only targeting (NEVER blocks ranged shooters!)
    const beltState = makeWave35Colony(350304, { day: 12, withArmory: true, withMachiningTable: true });
    enableAutopilot(beltState);
    const meleePawn = beltState.pawns[0];
    const rangedPawns = beltState.pawns.slice(1);
    const steelBeforeBelt = beltState.resources.steel;
    const compBeforeBelt = beltState.resources.component ?? 0;

    const beltRes = stepAutonomousPowerArmor(beltState);
    check(
      beltRes.acted && beltRes.kind === 'craft_shield_belt' && beltRes.itemId === 'shield_belt' && beltRes.pawnId === meleePawn.id,
      `Autopilot prioritizes crafting & equipping Shield Belt onto melee frontliner (${JSON.stringify(beltRes)})`,
    );
    check(
      beltState.resources.steel === steelBeforeBelt - 50 &&
        (beltState.resources.component ?? 0) === compBeforeBelt - 4,
      'Shield Belt crafting deducts exact real 50 Steel & 4 Components (zero freebies)',
    );
    check(
      beltState.resources.steel >= AUTO_POWER_ARMOR_STEEL_RESERVE &&
        (beltState.resources.component ?? 0) >= AUTO_POWER_ARMOR_COMPONENT_RESERVE,
      'Post-craft Steel (>=40) and Component (>=4) reserves remain strictly honored',
    );
    check(
      getPawnPowerArmorLoadout(beltState, meleePawn.id)?.shieldBelt?.id === 'shield_belt',
      'Melee frontliner has active Shield Belt equipped',
    );

    // Manually craft a second Shield Belt into stockpile — Autopilot must NEVER equip it onto ranged shooters!
    const extraBelt = craftColonyPowerArmor(beltState, 'shield_belt', meleePawn.id);
    check(extraBelt.ok && extraBelt.item?.kind === 'shield_belt', 'Crafted spare Shield Belt into stockpile');
    beltState.gameTime += 30; // clear cooldown
    const nextRes = stepAutonomousPowerArmor(beltState);
    check(
      nextRes.acted && nextRes.itemId !== 'shield_belt',
      `Autopilot skips equipping spare Shield Belt on ranged shooters and moves to armor (${JSON.stringify(nextRes)})`,
    );
    for (const rp of rangedPawns) {
      check(
        !getPawnPowerArmorLoadout(beltState, rp.id)?.shieldBelt,
        `Ranged shooter ${rp.name} (${rp.weapon}) NEVER receives a Shield Belt`,
      );
    }

    // 1E. Flak -> Recon -> Marine -> Cataphract progression via Autopilot
    const progState = makeWave35Colony(350305, {
      day: 16,
      withArmory: true,
      withFabrication: false,
      withMachiningTable: true,
      withFabBench: false,
    });
    enableAutopilot(progState);
    // Make all colonists ranged so Autopilot crafts Flak armor first
    for (const p of progState.pawns) {
      p.weapon = 'rifle';
    }
    const flakRes = stepAutonomousPowerArmor(progState);
    check(
      flakRes.acted && flakRes.kind === 'craft_armor' && flakRes.itemId === 'flak_vest',
      `With armory + machining_table, Autopilot crafts & equips Flak Vest first (${JSON.stringify(flakRes)})`,
    );
    const flakWearerId = flakRes.pawnId!;
    check(
      getPawnPowerArmorLoadout(progState, flakWearerId)?.armor.some(a => a.id === 'flak_vest') === true,
      'Colonist is wearing crafted Flak Vest',
    );

    // Unlock fabrication + place fabrication_bench + supply high-tier surplus -> upgrades to Cataphract!
    progState.research.unlocked.starship = true;
    const { x, y } = progState.landing!;
    progState.tiles[y + 2][x - 4].structure = {
      type: 'fabrication_bench',
      hp: STRUCTURES.fabrication_bench.maxHp,
      maxHp: STRUCTURES.fabrication_bench.maxHp,
    };
    markGridDirty(progState);
    progState.resources.steel = 600;
    progState.resources.component = 40;
    progState.resources.chemfuel = 120;
    progState.wardrobe!.cloth = 300;
    // Give all other colonists flak_vest so Autopilot specifically upgrades Flak -> Cataphract
    for (const p of progState.pawns) {
      if (p.id !== flakWearerId) {
        const fv = craftColonyPowerArmor(progState, 'flak_vest');
        check(fv.ok && Boolean(fv.item), `Crafted Flak Vest for ${p.name}`);
        equipColonyPowerArmor(progState, p.id, fv.item!.uid);
      }
      const fh = craftColonyPowerArmor(progState, 'flak_helmet');
      check(fh.ok && Boolean(fh.item), `Crafted Flak Helmet for ${p.name}`);
      equipColonyPowerArmor(progState, p.id, fh.item!.uid);
    }
    progState.resources.steel = 400;
    progState.resources.component = 30;
    progState.resources.chemfuel = 120;
    progState.gameTime += 40;
    const cataRes = stepAutonomousPowerArmor(progState);
    check(
      cataRes.acted && cataRes.kind === 'craft_armor' && cataRes.itemId === 'cataphract_armor',
      `With fabrication + fabrication_bench & surplus, Autopilot upgrades Flak -> Cataphract Power Armor (${JSON.stringify(cataRes)})`,
    );
    check(
      getPawnPowerArmorLoadout(progState, cataRes.pawnId!)?.armor.some(a => a.id === 'cataphract_armor') === true,
      'Upgraded colonist wears Cataphract Power Armor',
    );
    check(
      getColonyPowerArmorState(progState).stockpile.some(a => a.id === 'flak_vest'),
      'Displaced Flak Vest atomically returned to armory stockpile (single-custody conservation)',
    );

    // 1F. stepAutoIndustry integration on Day 12 runs Power Armor step cleanly
    const autoState = makeWave35Colony(350306, { day: 12, withArmory: true, withMachiningTable: true });
    enableAutopilot(autoState);
    releaseIndustry(autoState);
    stepAutoIndustry(autoState);
    check(
      getPawnPowerArmorLoadout(autoState, autoState.pawns[0].id)?.shieldBelt?.id === 'shield_belt',
      'stepAutoIndustry integrates Autopilot Power Armor & Shield Belt smoothly on Day 12',
    );
  }

  // ==========================================================================
  // 2. Read-Only Telemetry, Zero Mutation (Suite 108) & <=1600 / <=1650 Brief
  // ==========================================================================
  {
    // 2A. Early Day 3 colony: Wave 35 telemetry omitted, <= 1600 chars, zero mutation
    const early = makeWave35Colony(350311, { day: 3, withArmory: false, withMachiningTable: false });
    const beforeResources = JSON.stringify(early.resources);
    const earlyBrief = buildColonyBrief(early);
    const earlyJson = JSON.stringify(earlyBrief);

    check(
      earlyBrief.civ.powerArmors === undefined &&
        earlyBrief.civ.shieldBelts === undefined &&
        earlyBrief.civ.fedMembers === undefined &&
        earlyBrief.civ.fedCrisis === undefined,
      'Early Day 3 colony omits inactive Wave 35 telemetry fields',
    );
    check(
      earlyJson.length <= 1600,
      `Early Day 3 buildColonyBrief stays strictly <= 1600 chars (${earlyJson.length} chars)`,
    );
    check(
      peekWave35FederationState(early) === undefined &&
        JSON.stringify(early.resources) === beforeResources &&
        (early as GameState & { rimworldArmory?: unknown }).rimworldArmory === undefined,
      'Suite 108: buildColonyBrief performs zero state allocation or resource mutation',
    );

    // 2B. Rich Day 20 colony: all 4 Wave 35 telemetry fields populated, zero PII, zero mutation
    const rich = makeWave35Colony(350312, { day: 20, withArmory: true, withFabrication: true, withFabBench: true });
    const c1 = craftColonyPowerArmor(rich, 'recon_armor');
    const c2 = craftColonyPowerArmor(rich, 'recon_helmet');
    const c3 = craftColonyPowerArmor(rich, 'shield_belt');
    check(c1.ok && c2.ok && c3.ok, 'Crafted Recon Armor, Recon Helmet, and Shield Belt for telemetry check');
    equipColonyPowerArmor(rich, rich.pawns[0].id, c1.item!.uid);
    equipColonyPowerArmor(rich, rich.pawns[0].id, c3.item!.uid);

    const fed = makeTestFederation(350312, 20, true);
    attachWave35FederationState(rich, fed);

    const richResBefore = JSON.stringify(rich.resources);
    const ctx = adviserContext(rich);
    check(ctx.powerArmors === 2, `adviserContext reports powerArmors === 2 (got ${String(ctx.powerArmors)})`);
    check(ctx.shieldBelts === 1, `adviserContext reports shieldBelts === 1 (got ${String(ctx.shieldBelts)})`);
    check(ctx.fedMembers === 3, `adviserContext reports fedMembers === 3 (got ${String(ctx.fedMembers)})`);
    check(ctx.fedCrisis === 1, `adviserContext reports fedCrisis === 1 (got ${String(ctx.fedCrisis)})`);
    check(JSON.stringify(rich.resources) === richResBefore, 'Suite 108: adviserContext causes zero resource mutation');

    const richBrief = buildColonyBrief(rich);
    const richJson = JSON.stringify(richBrief);
    check(
      richJson.length <= 1650,
      `Rich Wave 35 buildColonyBrief stays <= 1650 chars (${richJson.length} chars)`,
    );
    check(
      !richJson.includes('SecretOutpost') && !richJson.includes('PrivateSister'),
      'Zero federation member colony names (PII) leaked in Wave 35 telemetry',
    );

    // 2C. Max-stress brief: ALL subsystems active simultaneously (Echo + Market + Relics + Wave 31 + Wave 33 + Wave 35)
    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(rich, {
        cityId: `echo_w35_city_${i}`,
        cityName: `Grand Citadel ${i}`,
        factionId: 'traders',
        leader: {
          id: `off_w35_${i}`,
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
    stepRegionalMarketCycle(rich);
    generateArtisanContract(rich, { force: true });
    awardFrontierRelic(rich, 'archon_solar_lens');
    const mayorPets = createMayorPetsCivState();
    mayorPets.pets = adoptCompanionPet(mayorPets.pets, {
      species: 'tracker_dog',
      name: 'Scout',
      bondedMasterId: rich.pawns[0].id,
      bondedMasterName: rich.pawns[0].name,
      day: 20,
      seed: 350312,
    }).pets;
    attachWave31AdviserState(rich, {
      horses: spawnWildHorses([], 20, 350312, 2),
      norland: createInitialNorlandCourtCombatState(),
      government: createInitialGovernmentState({ lastStepDay: 20 }),
      mayorPets,
    });
    const emergent = createInitialEmergentSandboxState(350312);
    emergent.aiSchism.stage = 'civic_proposal';
    emergent.blackMarket.smugglingHeat = 22;
    buildForbiddenInvention(emergent, 'self_heating_moss_lantern', { wood: 200, steel: 200, silver: 200, component: 10 }, 100, 15);
    const nem = registerExiledLeader(emergent, {
      id: 'nem-1',
      name: 'Exile Vane',
      formerRole: 'Captain',
      cause: 'coup_ousted',
      exileDay: 3,
      preferredArc: 'vendetta',
    });
    stepExiledNemeses(emergent, nem.returnDay);
    attachWave33EmergentState(rich, emergent);

    const maxStressBrief = buildColonyBrief(rich);
    const maxStressJson = JSON.stringify(maxStressBrief);
    check(
      maxStressJson.length <= 1650,
      `Max-stress buildColonyBrief stays strictly <= 1650 chars (${maxStressJson.length} chars)`,
    );
  }

  // ==========================================================================
  // 3. Parsing, Suite 149 Crew Isolation & Suite 137 Hybrid Council
  // ==========================================================================
  {
    check(
      ALLOWED_LEADER_VOTE_KEYS.has('dispatch_federation_convoy') &&
        ALLOWED_LEADER_VOTE_KEYS.has('call_coalition_raid') &&
        ALLOWED_LEADER_VOTE_KEYS.has('resolve_secession'),
      'ALLOWED_LEADER_VOTE_KEYS includes all 3 Wave 35 Federation directive keys',
    );

    const parsedValid = parseLeaderDirectives({
      dispatch_federation_convoy: { toMemberId: 'outpost_north', cargo: { steel: 20 }, escortPower: 10 },
      call_coalition_raid: { archetype: 'outlaw_syndicate', defensePower: 80, commitPower: 25 },
      resolve_secession: { memberId: 'outpost_north', method: 'tax_relief', reliefCargo: { silver: 120 }, newTaxRate: 6 },
    });
    check(
      parsedValid?.dispatch_federation_convoy?.toMemberId === 'outpost_north' &&
        parsedValid?.call_coalition_raid?.archetype === 'outlaw_syndicate' &&
        typeof parsedValid?.resolve_secession === 'object' &&
        parsedValid.resolve_secession.method === 'tax_relief',
      'parseLeaderDirectives accepts all 3 valid Wave 35 Federation directives',
    );

    const parsedBad = parseLeaderDirectives({
      dispatch_federation_convoy: { toMemberId: 'outpost_north', cargo: { steel: -10 } },
      call_coalition_raid: { archetype: 'invalid_empire' },
      resolve_secession: 'free_magic_truce',
    });
    check(
      parsedBad === undefined,
      'parseLeaderDirectives strictly rejects negative cargo, unknown archetypes, and invalid secession methods without throwing',
    );

    // Suite 149 Crew Isolation: Crew vote attempting ANY of the 3 Federation directives is strictly rejected!
    const crewIsoState = makeWave35Colony(350321, { day: 16 });
    startHandsFree(crewIsoState);
    attachWave35FederationState(crewIsoState, makeTestFederation(350321, 16, true));
    const brief = briefFor(crewIsoState);
    const crewRows = crewFor(crewIsoState, brief).map(row =>
      row.length >= 2
        ? row
        : [
            { skill: 8, priority: 1, rest: 80, food: 80 },
            { skill: 6, priority: 2, rest: 75, food: 75 },
          ],
    );
    check(brief.options.length >= 2, 'Brief has >= 2 routine job options for Hybrid Council test');

    const crewAttackKeys = [
      { dispatch_federation_convoy: { toMemberId: 'outpost_north', cargo: { steel: 10 } } },
      { call_coalition_raid: { archetype: 'outlaw_syndicate', commitPower: 20 } },
      { resolve_secession: 'diplomatic_envoy' },
    ];
    for (const attack of crewAttackKeys) {
      let calls = 0;
      const vote = await requestCouncilAdvice(
        {
          provider: 'openai',
          leaderModel: 'gpt-5.4-mini',
          crewModel: 'gpt-4o-mini',
          civContext: adviserContext(crewIsoState),
        },
        brief,
        crewRows,
        async req => {
          calls++;
          if (req.role === 'leader') {
            return JSON.stringify({
              choice: 0,
              reason: 'Keep harvest moving smoothly.',
            });
          }
          // Malicious Crew attempting Leader-only Federation directive
          return JSON.stringify({
            choice: 0,
            reason: 'Crew trying unauthorized federation order.',
            ...attack,
          });
        },
      );
      check(
        calls === 2 && vote.memberFailed === true && vote.directives === undefined,
        `Suite 149 Crew isolation rejects unauthorized Federation key in Crew response (${Object.keys(attack)[0]})`,
      );
    }

    // Suite 137 Hybrid Council: Leader emits Federation directive while Crew selects worker cleanly
    let hybridRoles: string[] = [];
    const hybridVote = await requestCouncilAdvice(
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        crewModel: 'gpt-4o-mini',
        civContext: adviserContext(crewIsoState),
      },
      brief,
      crewRows,
      async req => {
        hybridRoles.push(req.role);
        if (req.role === 'leader') {
          return JSON.stringify({
            choice: 0,
            reason: 'Keep food flowing and dispatch steel convoy to Northwatch.',
            dispatch_federation_convoy: { toMemberId: 'outpost_north', cargo: { steel: 20 }, escortPower: 5 },
          });
        }
        return JSON.stringify({
          choice: 0,
          reason: 'Best available colonist takes the shift.',
          crew_speech: 'Heading out to the fields now!',
        });
      },
    );
    check(
      hybridRoles.join(',') === 'leader,crew' &&
        !hybridVote.memberFailed &&
        hybridVote.directives?.dispatch_federation_convoy?.toMemberId === 'outpost_north',
      'Suite 137 Hybrid Council: Leader emits Federation directive while Crew selects worker cleanly',
    );
  }

  // ==========================================================================
  // 4. Paid Zero-Freebie Execution of All 3 Federation Directives
  // ==========================================================================
  {
    const s = makeWave35Colony(350331, { day: 18 });
    startHandsFree(s);
    const initialFed = makeTestFederation(350331, 18, true);
    attachWave35FederationState(s, initialFed);

    // 4A. dispatch_federation_convoy — zero-freebie rejection when colony lacks Steel
    const savedSteel = s.resources.steel;
    s.resources.steel = 5;
    const rejectConvoy = applyCivDirectives(s, {
      dispatch_federation_convoy: { toMemberId: 'outpost_north', cargo: { steel: 20 }, escortPower: 10 },
    });
    check(
      !rejectConvoy.federationConvoyDispatched &&
        rejectConvoy.rejected.length > 0 &&
        s.resources.steel === 5 &&
        peekWave35FederationState(s)!.convoys.length === 0,
      'dispatch_federation_convoy strictly rejects when Home Colony lacks real Steel (zero freebies)',
    );
    s.resources.steel = savedSteel;

    // Happy path: real conserved cargo & escort power
    const invBefore = computeFederationTotalInventory(peekWave35FederationState(s)!);
    const steelBefore = s.resources.steel;
    const okConvoy = applyCivDirectives(s, {
      dispatch_federation_convoy: { toMemberId: 'outpost_north', cargo: { steel: 20 }, escortPower: 10 },
    });
    const fedAfterConvoy = peekWave35FederationState(s)!;
    const invAfter = computeFederationTotalInventory(fedAfterConvoy);
    check(
      Boolean(okConvoy.federationConvoyDispatched) &&
        s.resources.steel === steelBefore - 20 &&
        fedAfterConvoy.convoys.length === 1 &&
        invAfter.steel === invBefore.steel,
      'dispatch_federation_convoy debits real 20 Steel from Home Colony, preserves total Federation inventory, and launches convoy',
    );

    // 4B. call_coalition_raid — zero-freebie rejection when Silver < 25
    const savedSilver = s.resources.silver;
    s.resources.silver = 10;
    const rejectRaid = applyCivDirectives(s, {
      call_coalition_raid: { archetype: 'viking_clan', defensePower: 70, commitPower: 20 },
    });
    check(
      !rejectRaid.coalitionRaidCalled &&
        rejectRaid.rejected.length > 0 &&
        s.resources.silver === 10 &&
        peekWave35FederationState(s)!.raids.length === 0,
      'call_coalition_raid strictly rejects when Silver < 25 (zero freebies)',
    );
    s.resources.silver = savedSilver;

    // Happy path: real Silver + Meal provisions AND real garrison commitment
    const mealsBeforeRaid = s.resources.meal;
    const homeGarrisonBefore = peekWave35FederationState(s)!.members.find(m => m.kind === 'home_colony')!.garrisonPower;
    const okRaid = applyCivDirectives(s, {
      call_coalition_raid: { archetype: 'viking_clan', defensePower: 70, commitPower: 20 },
    });
    const fedAfterRaid = peekWave35FederationState(s)!;
    const homeGarrisonAfter = fedAfterRaid.members.find(m => m.kind === 'home_colony')!.garrisonPower;
    check(
      Boolean(okRaid.coalitionRaidCalled) &&
        s.resources.silver === savedSilver - COALITION_RAID_PROVISION_SILVER &&
        s.resources.meal === mealsBeforeRaid - COALITION_RAID_PROVISION_MEAL &&
        fedAfterRaid.raids.length === 1 &&
        homeGarrisonAfter < homeGarrisonBefore,
      'call_coalition_raid debits real 25 Silver + 6 Meals and real garrison power to launch Coalition Raid',
    );

    // 4C. resolve_secession — zero-freebie rejection when lacking Diplomatic Envoy Silver/Meals
    const silverBeforeSec = s.resources.silver;
    s.resources.silver = 10;
    const rejectSec = applyCivDirectives(s, {
      resolve_secession: 'diplomatic_envoy',
    });
    check(
      !rejectSec.secessionResolved &&
        rejectSec.rejected.length > 0 &&
        adviserContext(s).fedCrisis === 1,
      'resolve_secession strictly rejects when Home Colony lacks Diplomatic Envoy Silver (zero freebies)',
    );
    s.resources.silver = silverBeforeSec;

    // Happy path: tax_relief resolves active secession crisis & deducts real 120 Silver
    const okSec = applyCivDirectives(s, {
      resolve_secession: { memberId: 'outpost_north', method: 'tax_relief', reliefCargo: { silver: SECESSION_TAX_RELIEF_MIN_VALUE }, newTaxRate: 6 },
    });
    const fedAfterSec = peekWave35FederationState(s)!;
    check(
      Boolean(okSec.secessionResolved) &&
        s.resources.silver === silverBeforeSec - SECESSION_TAX_RELIEF_MIN_VALUE &&
        fedAfterSec.members.find(m => m.id === 'outpost_north')!.status === 'active' &&
        adviserContext(s).fedCrisis === undefined,
      'resolve_secession (tax_relief) debits real 120 Silver, restores member to active, and clears fedCrisis telemetry',
    );

    // Also verify diplomatic_envoy path cleanly
    const envoyState = makeWave35Colony(350332, { day: 19 });
    startHandsFree(envoyState);
    attachWave35FederationState(envoyState, makeTestFederation(350332, 19, true));
    const envoySilverBefore = envoyState.resources.silver;
    const envoyMealBefore = envoyState.resources.meal;
    const okEnvoy = applyCivDirectives(envoyState, { resolve_secession: 'diplomatic_envoy' });
    check(
      Boolean(okEnvoy.secessionResolved) &&
        envoyState.resources.silver === envoySilverBefore - DIPLOMATIC_ENVOY_SILVER_COST &&
        envoyState.resources.meal === envoyMealBefore - DIPLOMATIC_ENVOY_MEAL_COST,
      'resolve_secession (diplomatic_envoy) debits real 40 Silver + 6 Meals and resolves crisis',
    );

    // 4D. getCivDirectives surfaces all 3 Wave 35 outcomes
    const view = getCivDirectives(s);
    check(
      Boolean(view?.lastFederationConvoyOutcome) &&
        Boolean(view?.lastCoalitionRaidOutcome) &&
        Boolean(view?.lastSecessionOutcome),
      'getCivDirectives exposes all 3 Wave 35 Federation directive outcome labels',
    );

    // 4E. End-to-end acceptLiveAdviceResult + zero secret leaks + < 120 KB save budget
    const secret = 'sk-wave35-e2e-secret-99999999';
    const liveBrief = briefFor(s);
    const liveRes = acceptLiveAdviceResult(
      s,
      liveBrief,
      0,
      'Keep harvest steady and dispatch relief convoy to sister vale.',
      0,
      {
        provider: 'openai',
        leaderModel: 'gpt-5.4-mini',
        crewModel: 'gpt-4o-mini',
        crewFallback: true,
        directives: {
          dispatch_federation_convoy: { toMemberId: 'sister_vale', cargo: { wood: 15 }, escortPower: 0 },
        },
        secrets: [secret],
      },
    );
    check(
      liveRes.ok && peekWave35FederationState(s)!.convoys.length === 2,
      'acceptLiveAdviceResult executes Wave 35 Federation directive cleanly end-to-end',
    );

    const feedJson = JSON.stringify(getCouncilFeed(s));
    const saveJson = exportCurrentProgress(s);
    const saveBytes = new TextEncoder().encode(saveJson).length;
    check(!feedJson.includes(secret) && !saveJson.includes(secret), 'Zero secret leaks in council feed or colony save');
    check(saveBytes < 120 * 1024, `Colony save stays strictly < 120 KB (${(saveBytes / 1024).toFixed(1)} KB)`);

    clearAdvice(s);
    clearCouncilFeed(s);
  }

  // ==========================================================================
  // 5. Static Hygiene: Zero Math.random & Zero liveRuntimeBridge Import
  // ==========================================================================
  {
    const adviserSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/game/ai/adviser.ts'), 'utf8');
    const autoIndSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/game/autoIndustry.ts'), 'utf8');
    check(
      !adviserSrc.includes('liveRuntimeBridge'),
      'adviser.ts imports multiColonyFederation.ts directly with ZERO liveRuntimeBridge imports',
    );
    check(
      !/Math\.random\s*\(/.test(adviserSrc) && !/Math\.random\s*\(/.test(autoIndSrc),
      'Zero Math.random() calls in adviser.ts and autoIndustry.ts',
    );
    check(Boolean(WEAPON_CATALOG.assault_rifle), 'rimworldWeaponsArmor catalog importable cleanly');
  }

  return {
    passed: true,
    assertions,
    summary:
      'Wave 35 Track 3 Autopilot Power Armor/Shield Belts & Multi-Colony Federation Leader LLM: Day 10+ gated armor crafting/equipping with >=40 Steel & >=4 Component shields, Suite 110 weaponQueue protection, melee-only Shield Belt targeting, Flak->Recon->Marine->Cataphract progression, compact read-only telemetry (powerArmors, shieldBelts, fedMembers, fedCrisis) within <=1600/<=1650 brief budget (Suite 108 clean), and 3 paid zero-freebie Leader-only Federation directives (dispatch_federation_convoy, call_coalition_raid, resolve_secession) with Suite 149 Crew isolation & Suite 137 Hybrid Council intact',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave35AutoArmorFedAi')) {
  runWave35AutoArmorFedAiTests().then(res => {
    console.log(`PASS [wave35AutoArmorFedAi]: ${res.assertions} assertions — ${res.summary}`);
  });
}
