import {
  acceptLiveAdviceResult,
  adviserContext,
  ALLOWED_LEADER_VOTE_KEYS,
  applyCivDirectives,
  briefFor,
  buildColonyBrief,
  clearAdvice,
  clearCouncilFeed,
  crewFor,
  getCivDirectives,
  getCouncilFeed,
  LEADER_FABRICATE_POST_STEEL_FLOOR,
  LEADER_FABRICATE_STEEL_COST,
  parseLeaderDirectives,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { hasIndoorSupplyDepot, stepCivilizationArchitect } from '../src/game/ai/neighborhood';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_FABRICATE_COMPONENT_TARGET,
  AUTO_FABRICATE_STEEL_MIN,
  AUTO_MACHINE_CRAFT_COOLDOWN_SEC,
  AUTO_REFINE_CHEMFUEL_TARGET,
  AUTO_REFINE_WOOD_MIN,
  releaseIndustry,
  stepAutoIndustry,
} from '../src/game/autoIndustry';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { DEFAULT_TRADER_STOCK, ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import {
  getColonyPower,
  getWorkshopLinkBonus,
  triggerMachineBreakdown,
} from '../src/game/engine';
import { stepAutopilotLeaderTrading } from '../src/game/liveRuntimeBridge';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, Structure, StructureType } from '../src/game/types';
import { registerAutonomousCity, type CityOfficial } from '../src/game/world/geopoliticsLegacy17';
import {
  awardFrontierRelic,
  generateArtisanContract,
  stepRegionalMarketCycle,
} from '../src/game/world/livingWorld';

function makeMayorOfficial(id: string, name: string): CityOfficial {
  return {
    id,
    name,
    title: 'mayor',
    trait: 'mercantile',
    approval: 78,
    tenureDays: 14,
  };
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor',
): void {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        const hp = STRUCTURES[type].maxHp;
        t.structure = { type, hp, maxHp: hp };
      } else {
        t.terrain = floor;
      }
    }
  }
}

function finishBlueprints(s: GameState, builderId: string): StructureType[] {
  const built: StructureType[] = [];
  for (const row of s.tiles) {
    for (const t of row) {
      if (!t.blueprint) continue;
      const st = t.blueprint.structure;
      t.blueprint = null;
      if (st === 'wood_floor' || st === 'stone_floor') {
        t.terrain = st;
      } else {
        const hp = STRUCTURES[st].maxHp;
        t.structure = {
          type: st,
          hp,
          maxHp: hp,
          history: { id: `w27-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function makeIndustrialColony(
  seed = 270301,
  opts?: { day?: number; withCoreDistricts?: boolean; withFullWorkshopsAndVenues?: boolean },
): GameState {
  const s = runWithClock({ rng: seed, sequence: 99000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 27 Industry ${seed}`,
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
  s.pawns = crew;
  const { x, y } = s.landing!;

  Object.assign(s, {
    day: opts?.day ?? 9,
    hour: 12,
    season: 'spring',
    gameTime: (opts?.day ?? 9) * 120,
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
    batteryCharge: 1200,
    alerts: [],
    eventHistory: [],
    campNews: undefined,
  });
  if (s.stats) s.stats.raidersDefeated = 2;
  s.relationships = {};
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  Object.assign(s.resources, {
    wood: 220,
    stone: 140,
    steel: 220,
    raw_food: 24,
    meal: 36,
    medicine: 12,
    silver: 220,
    component: 6,
    chemfuel: 0,
  });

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
  place(-3, -2, 'solar_panel');
  place(-1, -2, 'solar_panel');
  place(1, -2, 'battery');
  place(3, -2, 'battery');
  s.tiles[y + 3][x - 1].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 3][x + 2 + i].zone = 'grow';
  }

  // Sheltered dorms for all 4 colonists
  const dorm = ROOM_PREFABS.find(p => p.id === 'dorm_3bed')!;
  for (let d = 0; d < 2; d++) {
    const ox = -14 + d * 6;
    const oy = -10;
    for (const c of dorm.cells) {
      const tx = x + ox + c.dx;
      const ty = y + oy + c.dy;
      const hp = STRUCTURES[c.structure].maxHp;
      s.tiles[ty][tx].structure = { type: c.structure as Structure['type'], hp, maxHp: hp };
    }
  }

  const withCoreDistricts = opts?.withCoreDistricts ?? true;
  if (withCoreDistricts) {
    // Core Production Hall (7x5 with workstations & open aisle for Tool Cabinet)
    buildBoxRoom(s, x - 14, y - 3, 7, 5, 'wood_wall', 'wood_floor');
    place(-13, -2, 'forge');
    place(-11, -2, 'mill');
    place(-9, -2, 'stove');

    // Core Social Venues (Frontier Tavern 5x4)
    buildBoxRoom(s, x - 14, y + 3, 5, 4, 'wood_wall', 'wood_floor');
    place(-12, 4, 'tavern_bar');

    // Core Indoor Supply & Armory Depot (5x4 with 2 shelves + indoor stockpile)
    buildBoxRoom(s, x - 8, y + 3, 5, 4, 'wood_wall', 'wood_floor');
    place(-7, 4, 'shelf');
    place(-6, 4, 'shelf');
    s.tiles[y + 5][x - 7].zone = 'stockpile';

    if (opts?.withFullWorkshopsAndVenues) {
      place(-13, 0, 'loom');
      place(-11, 0, 'sewing_table');
      place(-9, 0, 'herb_bench');
      place(-11, 4, 'hearth_cafe');
      place(-13, 4, 'game_hall');
      // Enclosed 4x4 Infirmary Clinic with Med Bed (sheltered!)
      buildBoxRoom(s, x + 1, y - 10, 4, 4, 'wood_wall', 'wood_floor');
      place(2, -9, 'med_bed');
      // Enclosed 4x4 Stone Cold Cellar with Freezer Cooler (clear of dorms!)
      buildBoxRoom(s, x + 6, y - 10, 4, 4, 'stone_wall', 'stone_floor');
      place(7, -9, 'cooler');
      place(8, -9, 'shelf');
      place(6, -2, 'turret');
      place(6, 0, 'turret');
      place(6, 2, 'sandbag');
      place(6, 3, 'sandbag');
      place(6, 4, 'sandbag');
      place(6, 5, 'sandbag');
    }
  }

  const names = ['MayorRhea', 'MachinistBram', 'RefinerNora', 'TechTaro'];
  const ids = ['w27-mayor-rhea', 'w27-machinist-bram', 'w27-refiner-nora', 'w27-tech-taro'];
  for (let i = 0; i < 4; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      age: 25 + i * 2,
      isYouth: false,
      x: x + (i % 2) + 0.5,
      y: y + Math.floor(i / 2) + 1.5,
      mood: 82,
      joy: 80,
      social: 78,
      food: 94,
      rest: 94,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      carrying: null,
      awayOnExpeditionId: undefined,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      mentalBreakUntil: 0,
      speechBubble: null,
      isMayor: i === 0,
      weapon: 'rifle',
      hasArmor: true,
      worn: undefined,
      workGear: undefined,
      helmet: undefined,
      memories: [],
    });
    p.roles = {
      doctor: i === 3,
      builder: true,
      hauler: true,
      researcher: true,
      grower: true,
      cook: true,
      miner: true,
    };
    p.priorities = {
      doctor: i === 3 ? 1 : 0,
      builder: 2,
      hauler: 2,
      researcher: 2,
      grower: 2,
      cook: 2,
      miner: 2,
    };
    p.skills.construction = 8;
    p.skills.cooking = 6;
    p.skills.growing = 6;
    p.skills.intellectual = 7;
    delete p.aim;
  }
  s.mayorId = ids[0];

  s.research.unlocked.electricity = true;
  s.research.unlocked.stonecutting = true;
  s.research.unlocked.armory = true;
  s.research.unlocked.milling = true;
  s.research.unlocked.herbalism = true;
  s.research.unlocked.weaving = true;
  s.research.unlocked.metallurgy = true;
  s.research.unlocked.medicine_craft = true;
  markGridDirty(s);
  return s;
}

export async function runWave27AutopilotIndustryLlmTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave27AutopilotIndustryLlm] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Autonomous Breakdown Repair (Hands-Free + Autopilot Only, 1 Real Component)
  // =========================================================================
  {
    const s = makeIndustrialColony(270301);
    const { x, y } = s.landing!;
    const mx = x + 4;
    const my = y;
    s.tiles[my][mx].structure = {
      type: 'machining_table',
      hp: STRUCTURES.machining_table.maxHp,
      maxHp: STRUCTURES.machining_table.maxHp,
    };
    markGridDirty(s);

    check(triggerMachineBreakdown(s, mx, my), 'Triggered electrical breakdown on machining_table');
    check(s.tiles[my][mx].structure?.brokenDown === true, 'machining_table is brokenDown');

    // 1A. Manual mode (Autopilot OFF) -> ZERO repair, ZERO debit
    s.resources.component = 3;
    stepAutoIndustry(s);
    check(
      s.tiles[my][mx].structure?.brokenDown === true && s.resources.component === 3,
      'Autopilot OFF leaves broken machine untouched with zero Component debit',
    );

    // 1B. Autopilot ON with 0 Components -> ZERO freebie repair
    activateAutopilot(s);
    s.resources.component = 0;
    s.gameTime += 5;
    stepAutoIndustry(s);
    check(
      s.tiles[my][mx].structure?.brokenDown === true && s.resources.component === 0,
      'Autopilot with 0 Components refuses freebie repair',
    );

    // 1C. Active raid blocks autonomous repair
    s.resources.component = 3;
    s.defense = { active: true, startedAt: s.gameTime, raidersTotal: 2, edge: 'north' } as GameState['defense'];
    s.gameTime += 5;
    stepAutoIndustry(s);
    check(
      s.tiles[my][mx].structure?.brokenDown === true && s.resources.component === 3,
      'Active raid blocks autonomous machine repair with zero debit',
    );
    s.defense = undefined;

    // 1D. Safe camp + Autopilot ON + 3 Components -> auto-repairs and debits exact 1 Component!
    s.gameTime += 5;
    stepAutoIndustry(s);
    check(
      s.tiles[my][mx].structure?.brokenDown === false && s.resources.component === 2,
      `Autopilot auto-repairs broken machining_table spending 1 real Component (comp=${s.resources.component})`,
    );
    releaseIndustry(s);
    stopAutopilot(s);
  }

  // =========================================================================
  // 2. Auto-Fabrication (with Suite 110 weaponQueue Shield) & Auto-Refining + Cooldowns
  // =========================================================================
  {
    const s = makeIndustrialColony(270305);
    const { x, y } = s.landing!;
    const fx = x + 4;
    const fy = y - 1;
    const rx = x + 4;
    const ry = y + 1;
    s.tiles[fy][fx].structure = {
      type: 'fabrication_bench',
      hp: STRUCTURES.fabrication_bench.maxHp,
      maxHp: STRUCTURES.fabrication_bench.maxHp,
    };
    s.tiles[ry][rx].structure = {
      type: 'biofuel_refinery',
      hp: STRUCTURES.biofuel_refinery.maxHp,
      maxHp: STRUCTURES.biofuel_refinery.maxHp,
    };
    markGridDirty(s);
    activateAutopilot(s);
    // Isolate refinery wood accounting from unrelated expert-manual authoring quota (which spends 2 wood at wood >= 100)
    s.autoIndustry = { version: 1, quotas: { manual: { paused: true } } };
    check(getColonyPower(s).powered, 'Colony grid is powered for fabrication_bench & biofuel_refinery');

    // 2A. Below steel threshold (< 85) -> does NOT auto-fabricate
    s.resources.steel = AUTO_FABRICATE_STEEL_MIN - 1; // 84
    s.resources.component = 1;
    s.resources.wood = 70; // below refinery threshold (95) so refinery doesn't act either
    s.resources.chemfuel = 12;
    s.gameTime += 5;
    stepAutoIndustry(s);
    check(
      s.resources.steel === 84 && s.resources.component === 1,
      'Auto-fabrication stays idle when steel < 85',
    );

    // 2B. Suite 110 Steel Shield: weaponQueue(s).length > 0 strictly blocks auto-fabrication!
    s.resources.steel = 120;
    s.resources.component = 1;
    check(queueWeapon(s, 'rifle', false), 'Queued real rifle weapon order');
    check(weaponQueue(s).length === 1, 'weaponQueue has 1 pending order');
    s.gameTime += 5;
    stepAutoIndustry(s);
    check(
      s.resources.steel === 120 && s.resources.component === 1,
      'Suite 110 shield: pending weaponQueue order strictly blocks auto-fabrication (zero steel debit)',
    );
    s.weaponOrders = undefined;

    // 2C. Clear weaponQueue + steel >= 85 + component < 4 -> fabricates 1 Component (-10 real Steel)
    s.resources.steel = 95;
    s.resources.component = 2;
    s.gameTime += 5;
    stepAutoIndustry(s);
    check(
      s.resources.steel === 85 && s.resources.component === 3,
      `Auto-fabrication crafts 1 Component spending 10 real Steel (steel=${s.resources.steel}, comp=${s.resources.component})`,
    );

    // 2D. Bounded cooldown prevents immediate repeat fabrication
    s.resources.steel = 120;
    s.gameTime += 3;
    stepAutoIndustry(s);
    check(
      s.resources.steel === 120 && s.resources.component === 3,
      'Bounded cooldown blocks repeat auto-fabrication before cooldown elapses',
    );

    // 2E. After cooldown elapses -> fabricates to target 4, then stops at component === 4
    s.gameTime += AUTO_MACHINE_CRAFT_COOLDOWN_SEC + 1;
    stepAutoIndustry(s);
    check(
      s.resources.steel === 110 && s.resources.component === AUTO_FABRICATE_COMPONENT_TARGET,
      `After cooldown, auto-fabrication reaches target ${AUTO_FABRICATE_COMPONENT_TARGET} (steel=${s.resources.steel}, comp=${s.resources.component})`,
    );
    s.gameTime += AUTO_MACHINE_CRAFT_COOLDOWN_SEC + 5;
    stepAutoIndustry(s);
    check(
      s.resources.steel === 110 && s.resources.component === AUTO_FABRICATE_COMPONENT_TARGET,
      'Auto-fabrication stops once component reaches target 4',
    );

    // 2F. Biofuel Refinery: wood < 95 blocks; wood >= 95 & chemfuel < 12 crafts +8 Chemfuel (-12 real Wood) on cooldown
    s.resources.wood = AUTO_REFINE_WOOD_MIN - 1; // 94
    s.resources.chemfuel = 2;
    s.gameTime += 5;
    stepAutoIndustry(s);
    check(
      s.resources.wood === 94 && s.resources.chemfuel === 2,
      'Auto-refining stays idle when wood < 95',
    );

    s.resources.wood = 110;
    s.resources.chemfuel = 2;
    s.gameTime += 5;
    stepAutoIndustry(s);
    check(
      s.resources.wood === 98 && s.resources.chemfuel === 10,
      `Auto-refining crafts 8 Chemfuel spending 12 real Wood (wood=${s.resources.wood}, chemfuel=${s.resources.chemfuel})`,
    );

    // Bounded cooldown blocks immediate second refine
    s.resources.wood = 120;
    s.gameTime += 3;
    stepAutoIndustry(s);
    check(
      s.resources.wood === 120 && s.resources.chemfuel === 10,
      'Bounded cooldown blocks repeat auto-refining before cooldown elapses',
    );

    // After cooldown -> refines to >= 12, then stops
    s.gameTime += AUTO_MACHINE_CRAFT_COOLDOWN_SEC + 1;
    stepAutoIndustry(s);
    check(
      s.resources.wood === 108 && s.resources.chemfuel === 18 && (s.resources.chemfuel ?? 0) >= AUTO_REFINE_CHEMFUEL_TARGET,
      `After cooldown, auto-refining tops up Chemfuel (${s.resources.chemfuel}) and spends 12 Wood`,
    );
    s.resources.wood = 140;
    s.gameTime += AUTO_MACHINE_CRAFT_COOLDOWN_SEC + 5;
    stepAutoIndustry(s);
    check(
      s.resources.wood === 140 && s.resources.chemfuel === 18,
      'Auto-refining stops once chemfuel >= 12',
    );

    releaseIndustry(s);
    stopAutopilot(s);
  }

  // =========================================================================
  // 3. Day 1-7 District Isolation & Day 8+ / Day 12+ Workshop Upgrade Blueprints
  // =========================================================================
  {
    const upgradeTypes: StructureType[] = [
      'tool_cabinet',
      'multi_analyzer',
      'biofuel_refinery',
      'fabrication_bench',
    ];

    // 3A. Day 7 (Day 1-7 strict isolation) -> ZERO workshop upgrade blueprints!
    const day7 = makeIndustrialColony(270310, {
      day: 7,
      withCoreDistricts: true,
      withFullWorkshopsAndVenues: true,
    });
    day7.resources.steel = 260;
    day7.resources.wood = 240;
    day7.resources.silver = 180;
    day7.resources.component = 8;
    activateAutopilot(day7);
    for (let i = 0; i < 4; i++) {
      day7.gameTime += 5;
      stepCivilizationArchitect(day7);
      const upgradeBps = getColonyIndex(day7).blueprints.filter(t =>
        upgradeTypes.includes(t.blueprint!.structure),
      );
      check(upgradeBps.length === 0, `Day 7 step ${i + 1} places ZERO Wave 27 workshop upgrade blueprints`);
      finishBlueprints(day7, day7.pawns[0].id);
      stepCivilizationArchitect(day7);
    }
    stopAutopilot(day7);

    // 3B. Day 8 without Indoor Supply Depot / core districts -> ZERO workshop upgrade blueprints
    const noDepot = makeIndustrialColony(270311, {
      day: 8,
      withCoreDistricts: false,
      withFullWorkshopsAndVenues: false,
    });
    noDepot.resources.steel = 260;
    noDepot.resources.wood = 240;
    noDepot.resources.component = 8;
    activateAutopilot(noDepot);
    stepCivilizationArchitect(noDepot);
    const noDepotUpgrades = getColonyIndex(noDepot).blueprints.filter(t =>
      upgradeTypes.includes(t.blueprint!.structure),
    );
    check(
      !hasIndoorSupplyDepot(noDepot) && noDepotUpgrades.length === 0,
      'Without core Production Hall + Social Venues + Indoor Supply Depot, Day 8 places ZERO workshop upgrades',
    );
    stopAutopilot(noDepot);

    // 3C. Day 8 low-reserve gates (steel < 75, wood < 60, component < 2) block upgrades with zero debit
    for (const [label, patch] of [
      ['steel < 75', { steel: 74, wood: 140, component: 4 }],
      ['wood < 60', { steel: 140, wood: 59, component: 4 }],
      ['component < 2', { steel: 140, wood: 140, component: 1 }],
    ] as const) {
      const low = makeIndustrialColony(270312, {
        day: 8,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
      });
      Object.assign(low.resources, patch);
      activateAutopilot(low);
      stepCivilizationArchitect(low);
      const lowUpgrades = getColonyIndex(low).blueprints.filter(t =>
        upgradeTypes.includes(t.blueprint!.structure),
      );
      check(lowUpgrades.length === 0, `Day 8 reserve gate blocks workshop upgrades when ${label}`);
      stopAutopilot(low);
    }

    // 3D. Day 8 mature colony with core districts & healthy reserves:
    //     places 1 tool_cabinet near Production Hall (+12% link) & 1 multi_analyzer near research_bench (+20% link),
    //     and ZERO biofuel_refinery / fabrication_bench until day >= 12!
    const day8 = makeIndustrialColony(270315, {
      day: 8,
      withCoreDistricts: true,
      withFullWorkshopsAndVenues: true,
    });
    day8.resources.steel = 220;
    day8.resources.wood = 160;
    day8.resources.silver = 140;
    day8.resources.component = 6;
    activateAutopilot(day8);
    const builderId = day8.pawns[0].id;

    // Step 1: Tool Cabinet blueprint with exact real cost (-30 steel, -10 wood)
    const steelBeforeCab = day8.resources.steel;
    const woodBeforeCab = day8.resources.wood;
    const actedCab = stepCivilizationArchitect(day8);
    const cabBp = getColonyIndex(day8).blueprints.find(t => t.blueprint?.structure === 'tool_cabinet');
    check(
      actedCab &&
        Boolean(cabBp) &&
        steelBeforeCab - day8.resources.steel === (STRUCTURES.tool_cabinet.cost.steel ?? 0) &&
        woodBeforeCab - day8.resources.wood === (STRUCTURES.tool_cabinet.cost.wood ?? 0),
      `Day 8 Autopilot places Tool Cabinet blueprint spending exact real cost (bp=${Boolean(cabBp)})`,
    );
    finishBlueprints(day8, builderId);
    day8.gameTime += 1;
    stepCivilizationArchitect(day8);

    // Verify Tool Cabinet actually links (+12%) to Production Hall forge!
    const forgeTile = getColonyIndex(day8).structureTiles.forge![0];
    const cabBonus = getWorkshopLinkBonus(day8, forgeTile.x, forgeTile.y);
    check(
      cabBonus.toolCabinetCount === 1 && cabBonus.workSpeedMultiplier === 1.12,
      `Autopilot-placed Tool Cabinet links to Production Hall forge (+12%, got ${cabBonus.workSpeedMultiplier}x)`,
    );

    // Step 2: Multi-Analyzer blueprint with exact real cost (-40 steel, -35 silver, -2 component)
    const steelBeforeMa = day8.resources.steel;
    const silverBeforeMa = day8.resources.silver;
    const compBeforeMa = day8.resources.component ?? 0;
    day8.gameTime += 5;
    const actedMa = stepCivilizationArchitect(day8);
    const maBp = getColonyIndex(day8).blueprints.find(t => t.blueprint?.structure === 'multi_analyzer');
    check(
      actedMa &&
        Boolean(maBp) &&
        steelBeforeMa - day8.resources.steel === (STRUCTURES.multi_analyzer.cost.steel ?? 0) &&
        silverBeforeMa - day8.resources.silver === (STRUCTURES.multi_analyzer.cost.silver ?? 0) &&
        compBeforeMa - (day8.resources.component ?? 0) === (STRUCTURES.multi_analyzer.cost.component ?? 0),
      `Day 8 Autopilot places Multi-Analyzer blueprint spending exact real cost (bp=${Boolean(maBp)})`,
    );
    finishBlueprints(day8, builderId);
    day8.gameTime += 1;
    stepCivilizationArchitect(day8);

    // Verify Multi-Analyzer actually links (+20% research) to research_bench!
    const benchTile = getColonyIndex(day8).structureTiles.research_bench![0];
    const maBonus = getWorkshopLinkBonus(day8, benchTile.x, benchTile.y);
    check(
      maBonus.multiAnalyzerLinked && maBonus.researchSpeedMultiplier === 1.2,
      `Autopilot-placed Multi-Analyzer links to Research Desk (+20%, got ${maBonus.researchSpeedMultiplier}x)`,
    );

    // Still Day 8 (< 12): must NOT place biofuel_refinery or fabrication_bench yet!
    day8.resources.steel = 260;
    day8.resources.wood = 200;
    day8.resources.silver = 160;
    day8.resources.component = 8;
    day8.gameTime += 5;
    stepCivilizationArchitect(day8);
    const day8MatureBps = getColonyIndex(day8).blueprints.filter(
      t => t.blueprint?.structure === 'biofuel_refinery' || t.blueprint?.structure === 'fabrication_bench',
    );
    check(day8MatureBps.length === 0, 'Day 8 (< 12) places ZERO biofuel_refinery or fabrication_bench blueprints');
    finishBlueprints(day8, builderId);
    day8.gameTime += 1;
    stepCivilizationArchitect(day8);

    // 3E. Advance to Day 12 with 3 solar panels (1260W headroom) -> places 1 biofuel_refinery & 1 fabrication_bench!
    day8.day = 12;
    day8.tiles[day8.landing!.y - 2][day8.landing!.x - 5].structure = {
      type: 'solar_panel',
      hp: STRUCTURES.solar_panel.maxHp,
      maxHp: STRUCTURES.solar_panel.maxHp,
    };
    markGridDirty(day8);
    day8.resources.steel = 260;
    day8.resources.wood = 180;
    day8.resources.silver = 160;
    day8.resources.component = 8;

    const steelBeforeRef = day8.resources.steel;
    const woodBeforeRef = day8.resources.wood;
    const compBeforeRef = day8.resources.component ?? 0;
    day8.gameTime += 5;
    const actedRef = stepCivilizationArchitect(day8);
    const refBp = getColonyIndex(day8).blueprints.find(t => t.blueprint?.structure === 'biofuel_refinery');
    check(
      actedRef &&
        Boolean(refBp) &&
        steelBeforeRef - day8.resources.steel === (STRUCTURES.biofuel_refinery.cost.steel ?? 0) &&
        woodBeforeRef - day8.resources.wood === (STRUCTURES.biofuel_refinery.cost.wood ?? 0) &&
        compBeforeRef - (day8.resources.component ?? 0) === (STRUCTURES.biofuel_refinery.cost.component ?? 0),
      `Day 12 Autopilot places Biofuel Refinery blueprint spending exact real cost (bp=${Boolean(refBp)})`,
    );
    finishBlueprints(day8, builderId);
    day8.gameTime += 1;
    stepCivilizationArchitect(day8);

    const steelBeforeFab = day8.resources.steel;
    const silverBeforeFab = day8.resources.silver;
    const compBeforeFab = day8.resources.component ?? 0;
    day8.gameTime += 5;
    const actedFab = stepCivilizationArchitect(day8);
    const fabBp = getColonyIndex(day8).blueprints.find(t => t.blueprint?.structure === 'fabrication_bench');
    check(
      actedFab &&
        Boolean(fabBp) &&
        steelBeforeFab - day8.resources.steel === (STRUCTURES.fabrication_bench.cost.steel ?? 0) &&
        silverBeforeFab - day8.resources.silver === (STRUCTURES.fabrication_bench.cost.silver ?? 0) &&
        compBeforeFab - (day8.resources.component ?? 0) === (STRUCTURES.fabrication_bench.cost.component ?? 0),
      `Day 12 Autopilot places Fabrication Bench blueprint spending exact real cost (bp=${Boolean(fabBp)})`,
    );
    finishBlueprints(day8, builderId);
    day8.gameTime += 1;
    stepCivilizationArchitect(day8);

    const counts12 = getColonyIndex(day8).structureCounts;
    check(
      (counts12.tool_cabinet ?? 0) === 1 &&
        (counts12.multi_analyzer ?? 0) === 1 &&
        (counts12.biofuel_refinery ?? 0) === 1 &&
        (counts12.fabrication_bench ?? 0) === 1,
      'Mature Day 12 colony built exactly 1 each of Tool Cabinet, Multi-Analyzer, Biofuel Refinery, and Fabrication Bench',
    );
    stopAutopilot(day8);
  }

  // =========================================================================
  // 4. Compact Read-Only LLM Industrial Telemetry (<= 1600 early / <= 1650 max-stress, zero PII/mutation)
  // =========================================================================
  {
    // 4A. Early pre-electric Day 3 camp: omits components, chemfuel, brokenMachines; <= 1600 chars
    const early = makeIndustrialColony(270320, { day: 3, withCoreDistricts: false });
    early.research.unlocked.electricity = false;
    early.research.unlocked.armory = false;
    // Remove solar_panel & battery so camp is truly pre-electric
    for (const row of early.tiles) {
      for (const t of row) {
        if (t.structure?.type === 'solar_panel' || t.structure?.type === 'battery') {
          t.structure = null;
        }
      }
    }
    early.resources.component = 6;
    early.resources.chemfuel = 0;
    markGridDirty(early);
    startHandsFree(early);
    early.autonomy!.nextCheck = 1e6;

    const snapEarlyBefore = exportCurrentProgress(early);
    const earlyCtx = adviserContext(early);
    const earlyBrief = buildColonyBrief(early);
    check(
      exportCurrentProgress(early) === snapEarlyBefore,
      'adviserContext & buildColonyBrief are strictly read-only (zero save mutation)',
    );
    check(
      earlyCtx.components === undefined &&
        earlyCtx.chemfuel === undefined &&
        earlyCtx.brokenMachines === undefined,
      'Early pre-electric camp omits components, chemfuel, and brokenMachines',
    );
    const earlyJson = JSON.stringify(earlyBrief);
    check(earlyJson.length <= 1600, `Early buildColonyBrief stays <= 1600 chars (${earlyJson.length} chars)`);
    for (const p of early.pawns) {
      check(!earlyJson.includes(p.name) && !earlyJson.includes(p.id), `Early brief leaks ZERO PII (${p.name})`);
    }

    // 4B. Mature electric camp with 0 components, 0 chemfuel, 0 broken -> reports components=0 only
    const mature = makeIndustrialColony(270321, { day: 12, withCoreDistricts: true });
    mature.resources.component = 0;
    mature.resources.chemfuel = 0;
    markGridDirty(mature);
    startHandsFree(mature);
    mature.autonomy!.nextCheck = 1e6;

    const zeroCtx = adviserContext(mature);
    check(
      zeroCtx.components === 0 && zeroCtx.chemfuel === undefined && zeroCtx.brokenMachines === undefined,
      `Mature electric camp reports components=0 while omitting 0 chemfuel & 0 brokenMachines (${JSON.stringify({ c: zeroCtx.components, cf: zeroCtx.chemfuel, bm: zeroCtx.brokenMachines })})`,
    );

    // 4C. Add chemfuel=16, component=5, 1 broken electric machine + MAX-STRESS (3 Echo cities + market + contract + relic + shipHull + tatteredGear + allies)
    mature.resources.component = 5;
    mature.resources.chemfuel = 16;
    const { x, y } = mature.landing!;
    mature.tiles[y][x + 4].structure = {
      type: 'fabrication_bench',
      hp: STRUCTURES.fabrication_bench.maxHp,
      maxHp: STRUCTURES.fabrication_bench.maxHp,
    };
    markGridDirty(mature);
    check(triggerMachineBreakdown(mature, x + 4, y), 'Triggered breakdown on fabrication_bench for max-stress telemetry');

    mature.pawns[0].worn = { id: 'c-w27', maker: 'x', madeFor: 'x', tint: '#555', condition: 35, pattern: 'coat' };
    const outlander = mature.factions!.find(f => f.id === 'outlander_union')!;
    const guild = mature.factions!.find(f => f.id === 'starfarer_guild')!;
    outlander.goodwill = 82;
    guild.goodwill = 74;
    mature.research.unlocked.starship = true;
    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(mature, {
        cityId: `echo_w27_city_${i}`,
        cityName: `Forge Citadel ${i}`,
        factionId: 'traders',
        leader: makeMayorOfficial(`off_w27_${i}`, `Mayor Sol ${i}`),
        council: [],
        policy: 'open_trade',
        isEchoOrigin: true,
        population: 10 + i,
        reserves: { meals: 75, steel: 115, wood: 150, silver: 240 },
        officialRelations: { colony_home: 45 },
        treaties: ['mutual_trade_pact'],
      });
    }
    stepRegionalMarketCycle(mature);
    generateArtisanContract(mature, { force: true });
    awardFrontierRelic(mature, 'archon_solar_lens');

    const stressSnapBefore = exportCurrentProgress(mature);
    const stressCtx = adviserContext(mature);
    const stressBrief = buildColonyBrief(mature);
    check(exportCurrentProgress(mature) === stressSnapBefore, 'Max-stress adviserContext & buildColonyBrief cause ZERO mutation');
    check(
      stressCtx.components === 5 && stressCtx.chemfuel === 16 && stressCtx.brokenMachines === 1,
      `adviserContext surfaces exact components=5, chemfuel=16, brokenMachines=1 (got ${JSON.stringify({ c: stressCtx.components, cf: stressCtx.chemfuel, bm: stressCtx.brokenMachines })})`,
    );
    const stressJson = JSON.stringify(stressBrief);
    check(
      stressJson.length <= 1650,
      `MAX-STRESS buildColonyBrief stays strictly <= 1650 chars (${stressJson.length} chars)`,
    );
    check(
      stressBrief.civ.components === 5 &&
        stressBrief.civ.chemfuel === 16 &&
        stressBrief.civ.brokenMachines === 1,
      'Compacted max-stress brief preserves components, chemfuel, and brokenMachines telemetry',
    );
    for (const p of mature.pawns) {
      check(!stressJson.includes(p.name) && !stressJson.includes(p.id), `Max-stress brief leaks ZERO PII (${p.name})`);
    }
  }

  // =========================================================================
  // 5. Leader-Only Directives `repair_machines` & `fabricate_component`
  // =========================================================================
  {
    check(
      ALLOWED_LEADER_VOTE_KEYS.has('repair_machines') && ALLOWED_LEADER_VOTE_KEYS.has('fabricate_component'),
      'ALLOWED_LEADER_VOTE_KEYS includes repair_machines and fabricate_component',
    );
    check(
      LEADER_FABRICATE_POST_STEEL_FLOOR === 60 && LEADER_FABRICATE_STEEL_COST === 10,
      'Leader fabrication steel floor (60) and cost (10) match spec',
    );

    const parsedValid = parseLeaderDirectives({ repair_machines: true, fabricate_component: true });
    check(
      parsedValid?.repair_machines === true && parsedValid?.fabricate_component === true,
      'parseLeaderDirectives accepts boolean true for repair_machines and fabricate_component',
    );
    const secret = 'sk-proj-w27IndustrialSecret777888';
    for (const [label, payload] of [
      ['false booleans', { repair_machines: false, fabricate_component: false }],
      ['string payload', { repair_machines: 'all', fabricate_component: 'free' }],
      ['numeric payload', { repair_machines: 5, fabricate_component: 10 }],
      ['object payload', { repair_machines: { free: true }, fabricate_component: { qty: 99 } }],
      ['secret string', { repair_machines: secret, fabricate_component: secret }],
    ] as Array<[string, Record<string, unknown>]>) {
      const p = parseLeaderDirectives(payload, secret);
      check(
        p?.repair_machines === undefined && p?.fabricate_component === undefined,
        `parseLeaderDirectives ignores/rejects invalid payload: ${label}`,
      );
    }

    const s = makeIndustrialColony(270330, { day: 12, withCoreDistricts: true });
    const { x, y } = s.landing!;
    const mx = x + 4;
    const my = y;
    const fx = x + 4;
    const fy = y + 2;
    s.tiles[my][mx].structure = {
      type: 'machining_table',
      hp: STRUCTURES.machining_table.maxHp,
      maxHp: STRUCTURES.machining_table.maxHp,
    };
    s.tiles[fy][fx].structure = {
      type: 'fabrication_bench',
      hp: STRUCTURES.fabrication_bench.maxHp,
      maxHp: STRUCTURES.fabrication_bench.maxHp,
    };
    markGridDirty(s);
    startHandsFree(s);
    s.autonomy!.nextCheck = 1e6;

    // 5A. repair_machines with 0 broken machines -> rejected, zero debit
    s.resources.component = 3;
    const noBrokenOut = applyCivDirectives(s, { repair_machines: true });
    check(
      !noBrokenOut.ok && s.resources.component === 3,
      'repair_machines rejected when no broken electric machines exist (zero debit)',
    );

    // 5B. repair_machines with broken machine & 0 Components -> rejected, zero freebie
    check(triggerMachineBreakdown(s, mx, my), 'Broke machining_table');
    s.resources.component = 0;
    const noCompOut = applyCivDirectives(s, { repair_machines: true });
    check(
      !noCompOut.ok && s.tiles[my][mx].structure?.brokenDown === true && s.resources.component === 0,
      'repair_machines rejected at 0 Components (ZERO freebies)',
    );

    // 5C. repair_machines with 3 Components -> repairs machine & spends exact 1 real Component!
    s.resources.component = 3;
    const okRepair = applyCivDirectives(s, { repair_machines: true });
    check(
      okRepair.ok &&
        Boolean(okRepair.machineRepaired?.startsWith('machining_table@')) &&
        okRepair.applied.includes('repair_machines:machining_table') &&
        s.tiles[my][mx].structure?.brokenDown === false &&
        s.resources.component === 2,
      `repair_machines repaired machining_table and debited 1 real Component (comp=${s.resources.component})`,
    );
    check(
      Boolean(getCivDirectives(s)?.lastRepairOutcome?.includes('Machining Table')),
      'getCivDirectives records clean human lastRepairOutcome',
    );

    // 5D. fabricate_component with steel = 69 (post-craft 59 < 60) -> strictly rejected with ZERO debit!
    s.resources.steel = 69;
    s.resources.component = 2;
    const lowSteelFab = applyCivDirectives(s, { fabricate_component: true });
    check(
      !lowSteelFab.ok && s.resources.steel === 69 && s.resources.component === 2,
      'fabricate_component strictly rejected when post-craft steel < 60 (69 - 10 = 59 < 60, ZERO debit)',
    );

    // 5E. fabricate_component at exact boundary steel = 70 (post-craft 60 >= 60) -> succeeds honestly!
    s.resources.steel = 70;
    const okFab = applyCivDirectives(s, { fabricate_component: true });
    check(
      okFab.ok &&
        okFab.componentFabricated === 1 &&
        okFab.applied.includes('fabricate_component:1') &&
        s.resources.steel === 60 &&
        s.resources.component === 3,
      `fabricate_component at steel=70 debits 10 Steel (70->60) and crafts +1 Component (2->3)`,
    );
    check(
      Boolean(getCivDirectives(s)?.lastFabricateOutcome?.includes('Component')),
      'getCivDirectives records clean human lastFabricateOutcome',
    );

    // 5F. Manual mode (hands-free inactive) blocks both directives
    s.living = undefined;
    s.resources.steel = 150;
    const manualOut = applyCivDirectives(s, { fabricate_component: true });
    check(
      !manualOut.ok && s.resources.steel === 150 && s.resources.component === 3,
      'Manual mode strictly blocks fabricate_component with zero debit',
    );
  }

  // =========================================================================
  // 6. Full Council Flow: Crew Isolation (Suite 149), Suite 108 Zero Mutation & Zero Secret Leaks
  // =========================================================================
  {
    const s = makeIndustrialColony(270340, { day: 12, withCoreDistricts: true });
    const { x, y } = s.landing!;
    s.tiles[y][x + 4].structure = {
      type: 'machining_table',
      hp: STRUCTURES.machining_table.maxHp,
      maxHp: STRUCTURES.machining_table.maxHp,
    };
    s.tiles[y + 2][x + 4].structure = {
      type: 'fabrication_bench',
      hp: STRUCTURES.fabrication_bench.maxHp,
      maxHp: STRUCTURES.fabrication_bench.maxHp,
    };
    s.tiles[y + 3][x + 2].natural = 'crop_rice';
    s.tiles[y + 3][x + 2].cropGrowth = 1;
    s.tiles[y + 3][x + 2].naturalHp = 30;
    s.tiles[y + 4][x + 4].blueprint = {
      structure: 'bed',
      progress: 0,
      workRequired: 2.5,
    };
    s.resources.steel = 120;
    s.resources.component = 2;
    s.resources.chemfuel = 8;
    markGridDirty(s);
    check(triggerMachineBreakdown(s, x + 4, y), 'Broke machining_table for council flow');
    startHandsFree(s);
    s.autonomy!.nextCheck = 1e6;

    const workBrief = briefFor(s);
    const crewProfiles = crewFor(s, workBrief);
    check(workBrief.options.length >= 2 && crewProfiles.length >= 2, 'Council brief has >= 2 work options & crew profiles');

    const secret = 'sk-proj-w27CouncilSecret999111222';
    const ctx = adviserContext(s);

    for (const [dirName, badCrew] of [
      ['repair_machines', { choice: 0, reason: 'Ready for shift.', repair_machines: true }],
      ['fabricate_component', { choice: 0, reason: 'Ready for shift.', fabricate_component: true }],
    ] as const) {
      const saveBefore = exportCurrentProgress(s);
      let leaderPrompt = '';
      let leaderInstr = '';
      let crewInstr = '';

      const vote = await requestCouncilAdvice(
        {
          provider: 'openai',
          leaderModel: 'gpt-5.4-mini',
          crewModel: 'gpt-4o-mini',
          civContext: ctx,
          secretToBlock: secret,
        },
        workBrief,
        crewProfiles,
        async req => {
          if (req.role === 'leader') {
            leaderPrompt = req.prompt;
            leaderInstr = req.instructions;
            return JSON.stringify({
              choice: 0,
              reason: 'Repair broken electric machine and fabricate reserve component.',
              repair_machines: true,
              fabricate_component: true,
              strategic_note: 'Keep workshops operational and components stocked.',
            });
          }
          crewInstr = req.instructions;
          return JSON.stringify(badCrew);
        },
      );

      check(
        leaderPrompt.includes('"components":2') &&
          leaderPrompt.includes('"chemfuel":8') &&
          leaderPrompt.includes('"brokenMachines":1') &&
          !leaderPrompt.includes(secret),
        `Leader prompt surfaces sanitized industrial telemetry with zero secrets (${dirName})`,
      );
      check(
        leaderInstr.includes('"repair_machines"') && leaderInstr.includes('"fabricate_component"'),
        `Leader instructions advertise repair_machines & fabricate_component (${dirName})`,
      );
      check(
        crewInstr.includes('never emit colony-wide district or quota directives'),
        `Crew instructions preserve exact Suite 149 isolation substring (${dirName})`,
      );
      check(
        vote.directives?.repair_machines === true &&
          vote.directives?.fabricate_component === true &&
          vote.memberFailed === true,
        `Leader industrial directives parsed cleanly while Crew attempt to emit ${dirName} is strictly rejected`,
      );
      check(
        exportCurrentProgress(s) === saveBefore,
        `Suite 108 invariant: unexecuted council advice (${dirName}) causes ZERO state mutation`,
      );
    }

    // Execute via acceptLiveAdviceResult and verify both real debits + zero secret leaks!
    const res = acceptLiveAdviceResult(s, workBrief, 0, 'Restore machine and craft component.', 0, {
      provider: 'openai',
      leaderModel: 'gpt-5.4-mini',
      crewModel: 'gpt-4o-mini',
      crewFallback: true,
      directives: { repair_machines: true, fabricate_component: true },
      secrets: [secret],
    });
    check(
      res.ok &&
        s.tiles[y][x + 4].structure?.brokenDown === false &&
        s.resources.steel === 110 &&
        s.resources.component === 2, // 2 - 1 (repair) + 1 (fabricate) = 2
      `acceptLiveAdviceResult executes repair_machines (-1 Comp) and fabricate_component (-10 Steel, +1 Comp) cleanly (steel=${s.resources.steel}, comp=${s.resources.component})`,
    );

    const feedJson = JSON.stringify(getCouncilFeed(s));
    const saveJson = exportCurrentProgress(s);
    const saveBytes = new TextEncoder().encode(saveJson).length;
    check(!feedJson.includes(secret) && !saveJson.includes(secret), 'Zero secret leaks in council feed or save');
    check(saveBytes < 120 * 1024, `Colony save payload stays strictly < 120 KB (${(saveBytes / 1024).toFixed(1)} KB)`);

    // Round-trip save verification with chemfuel + new machines
    const parsed = JSON.parse(saveJson);
    const tiles = decodeTiles(parsed.encodedTiles);
    const loaded = migrateGameState({ ...parsed, tiles } as GameState);
    check(
      loaded.resources.chemfuel === 8 &&
        loaded.resources.component === 2 &&
        loaded.tiles[y + 2][x + 4].structure?.type === 'fabrication_bench',
      'Save round-trip preserves chemfuel, components, and fabrication_bench',
    );

    // Quick caravan trade sanity with ExtendedResourceType chemfuel label intact
    activateAutopilot(s);
    s.trader = {
      available: true,
      leavesAt: s.gameTime + 600,
      name: 'Frontier Fuel Caravan',
      factionId: 'starfarer_guild',
      stock: { ...DEFAULT_TRADER_STOCK, chemfuel: 10 },
      traderSilver: 500,
      visitId: 'w27-caravan-1',
    };
    const tradeRes = stepAutopilotLeaderTrading(s);
    check(
      tradeRes.reason !== 'game_ended',
      `stepAutopilotLeaderTrading runs cleanly with widened ExtendedResourceType (reason=${tradeRes.reason})`,
    );

    clearAdvice(s);
    clearCouncilFeed(s);
    stopAutopilot(s);
  }

  return {
    assertions,
    detail:
      'Wave 27 Track 3 Autopilot Industry & Leader LLM Directives: autonomous 1-Component electric repair, auto-fabrication with Suite 110 weaponQueue steel shield & bounded cooldown, auto-refining with bounded cooldown, Day 1-7 strict district isolation, Day 8+ Tool Cabinet (+12%) & Multi-Analyzer (+20%) + Day 12+ Biofuel Refinery & Fabrication Bench real-cost blueprints, read-only components/chemfuel/brokenMachines telemetry <=1600/<=1650, Leader repair_machines & fabricate_component (>=60 post-craft steel floor), Crew Suite 149 isolation, Suite 108 zero unexecuted mutation, zero secret leaks, and <120 KB save',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave27AutopilotIndustryLlm')) {
  runWave27AutopilotIndustryLlmTests().then(res => {
    console.log(`PASS [wave27AutopilotIndustryLlm]: ${res.assertions} assertions — ${res.detail}`);
  });
}
