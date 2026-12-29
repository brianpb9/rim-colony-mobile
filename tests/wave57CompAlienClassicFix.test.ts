import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_COMP_FAB_CRAFT_COOLDOWN_SEC,
  AUTO_COMP_FAB_ELECTRIC_EXPANSION_MIN_DAY,
  AUTO_COMP_FAB_EXPANSION_MIN_DAY,
  AUTO_COMP_FAB_EXPANSION_TARGET,
  AUTO_COMP_FAB_STEEL_COST,
  AUTO_COMP_FAB_TARGET,
  AUTO_COMP_FAB_TRADE_COOLDOWN_SEC,
  AUTO_COMP_FAB_TRADE_SILVER_COST,
  AUTO_COMP_FAB_TRADE_TARGET,
  AUTO_COMP_FAB_WOOD_COST,
  AUTO_FABRICATE_ALIEN_COMPONENT_TARGET,
  AUTO_FABRICATE_COMPONENT_TARGET,
  AUTO_FABRICATE_STEEL_MIN,
  AUTO_MACHINE_CRAFT_COOLDOWN_SEC,
  ensureAutoSupplyQuotas,
  getAutonomousComponentTarget,
  hasAutonomousAlienComponentDemand,
  planSpareWardrobeOrder,
  releaseIndustry,
  stepAutoIndustry,
  stepAutonomousCivilizationMission,
  stepAutonomousMachineMaintenance,
  stepAutopilotComponentFabrication,
  stepEarlySurvivalDefenseResearch,
} from '../src/game/autoIndustry';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES, TECH_TREE } from '../src/game/constants';
import { getAmbientTemperature, getColonyPowerArmorState } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  createAlienTechAscensionState,
  serializeAlienTechAscension,
  type AlienTechAscensionState,
} from '../src/game/systems/alienTechAscension';
import type { BiomeType, DifficultyType, GameState, Structure, WeaponType } from '../src/game/types';

type Wave57AugmentedState = GameState & {
  livingExpansion?: Record<string, unknown>;
};

function placeStruct(s: GameState, x: number, y: number, type: Structure['type']): void {
  const row = s.tiles[y];
  if (!row || !row[x]) return;
  const spec = STRUCTURES[type];
  row[x].terrain = s.biome === 'desert' ? 'sand' : s.biome === 'tundra' ? 'dirt' : 'grass';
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
  const baseTerrain = s.biome === 'desert' ? 'sand' : s.biome === 'tundra' ? 'dirt' : 'grass';
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      const tx = cx + dx;
      const ty = cy + dy;
      const t = s.tiles[ty]?.[tx];
      if (!t || tx < 2 || ty < 2 || tx >= s.width - 2 || ty >= s.height - 2) continue;
      t.terrain = baseTerrain;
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

function buildShelterDorm(s: GameState, ox: number, oy: number, count = 2): void {
  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  for (let d = 0; d < count; d++) {
    for (const c of dorm.cells) {
      placeStruct(s, ox + d * 6 + c.dx, oy + c.dy, c.structure as Structure['type']);
    }
  }
}

function seedAlienState(s: Wave57AugmentedState, alien: AlienTechAscensionState): void {
  if (!s.livingExpansion) s.livingExpansion = {};
  s.livingExpansion.alienAscension = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: Math.max(1, Math.floor(alien.day)),
    p: JSON.parse(serializeAlienTechAscension(alien)),
  };
}

function makeWave57Colony(
  seed: number,
  opts: {
    biome?: BiomeType;
    difficulty?: DifficultyType;
    day?: number;
    hour?: number;
    season?: GameState['season'];
    adults?: number;
    weapon?: WeaponType;
    armoredCount?: number;
    wood?: number;
    steel?: number;
    stone?: number;
    meal?: number;
    raw_food?: number;
    medicine?: number;
    silver?: number;
    component?: number;
    cloth?: number;
    fiber?: number;
    withForge?: boolean;
    withResearchBench?: boolean;
    withFabBench?: boolean;
    withMachiningTable?: boolean;
    withSewingTable?: boolean;
    withLoom?: boolean;
    withArtBench?: boolean;
    withShelf?: boolean;
    withSolarBattery?: boolean;
    withShelter?: boolean;
    withHeater?: boolean;
    unlockElectricity?: boolean;
    unlockArmory?: boolean;
    unlockWeaving?: boolean;
    wornPattern?: 'coat' | 'parka' | 'wrap' | 'none';
    enableAutopilot?: boolean;
  } = {}
): Wave57AugmentedState {
  const biome = opts.biome ?? 'temperate';
  const difficulty = opts.difficulty ?? 'classic';
  const s = runWithClock({ rng: seed, sequence: 157000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave57-${biome}-${seed}`,
      biome,
      difficulty,
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  ) as Wave57AugmentedState;

  const targetAdults = opts.adults ?? 4;
  const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).slice(0, targetAdults);
  while (crew.length < targetAdults) {
    const used = new Set(crew.map((p) => p.name));
    crew.push(createColonist(28 + crew.length, 21, crew.length, 'rifle', used));
  }
  const lx = s.landing?.x ?? Math.floor(s.width / 2);
  const ly = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, lx, ly, 16);

  const defaultWeapon: WeaponType = opts.weapon ?? 'rifle';
  const armoredQuota = opts.armoredCount ?? 0;

  for (let i = 0; i < crew.length; i++) {
    const p = crew[i];
    p.x = lx - 2 + (i % 4) + 0.5;
    p.y = ly + 2 + Math.floor(i / 4) + 0.5;
    p.weapon = defaultWeapon;
    p.hasArmor = i < armoredQuota;
    p.helmet = undefined;
    p.age = 24 + i;
    p.isYouth = false;
    p.hp = p.maxHp;
    p.food = 90;
    p.rest = 90;
    p.joy = 85;
    p.mood = 80;
    p.thoughts = [];
    p.downed = false;
    p.drafted = false;
    p.bleeding = 0;
    p.mentalBreakUntil = 0;
    p.gearLocked = false;
    p.layerLocked = false;
    p.storedWeapon = undefined;
    p.workGear = undefined;
    if (opts.wornPattern === 'none') {
      p.worn = undefined;
    } else {
      const pat = opts.wornPattern ?? (biome === 'tundra' ? 'parka' : biome === 'desert' ? 'wrap' : 'coat');
      p.worn = {
        id: `w57-coat-${i}`,
        maker: p.id,
        madeFor: p.id,
        tint: '#64748b',
        condition: 95,
        pattern: pat,
      };
    }
    p.job = { type: 'idle', label: 'Idle' };
    p.path = [];
    p.carrying = null;
    p.skills.shooting = 8;
    p.skills.melee = 6;
    p.skills.construction = 9;
    p.skills.growing = 8;
    p.skills.mining = 8;
    p.skills.intellectual = 9;
    p.skills.cooking = 7;
    p.roles = {
      builder: true,
      cook: true,
      grower: true,
      hauler: true,
      miner: true,
      doctor: true,
      researcher: true,
    };
    p.priorities = {
      builder: 1,
      cook: 2,
      grower: 2,
      miner: 2,
      researcher: 1,
      doctor: 2,
      hauler: 2,
    };
  }
  s.pawns = crew;

  for (const tech of TECH_TREE) {
    s.research.unlocked[tech.id] = false;
    s.research.progress[tech.id] = 0;
  }
  s.research.activeTech = null;
  delete s.research.study;
  if (opts.unlockElectricity) s.research.unlocked.electricity = true;
  if (opts.unlockArmory) {
    s.research.unlocked.electricity = true;
    s.research.unlocked.armory = true;
  }
  if (opts.unlockWeaving) s.research.unlocked.weaving = true;

  s.day = opts.day ?? 12;
  s.hour = opts.hour ?? 13;
  s.gameTime = s.day * 600;
  s.season = opts.season ?? (biome === 'tundra' ? 'winter' : biome === 'desert' ? 'summer' : 'spring');
  s.weather = { type: 'clear', endsAt: s.gameTime + 10000 };
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = undefined;
  s.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  s.weaponStash = {};
  s.helmetStash = [];
  s.weaponOrders = undefined;
  s.stockDelivery = undefined;
  s.wardrobe = {
    version: 1,
    fiber: opts.fiber ?? 0,
    cloth: opts.cloth ?? 0,
    serial: 0,
    shelf: [],
    tools: [],
    orders: [],
  };

  s.resources.wood = opts.wood ?? 180;
  s.resources.steel = opts.steel ?? 200;
  s.resources.stone = opts.stone ?? 90;
  s.resources.raw_food = opts.raw_food ?? 40;
  s.resources.meal = opts.meal ?? 40;
  s.resources.medicine = opts.medicine ?? 10;
  s.resources.silver = opts.silver ?? 300;
  s.resources.component = opts.component ?? 4;
  s.resources.chemfuel = 20;

  if (opts.withShelter !== false) {
    buildShelterDorm(s, lx - 10, ly - 7, Math.max(2, Math.ceil(targetAdults / 3)));
    placeStruct(s, lx, ly, 'campfire');
    if (biome === 'tundra' && opts.withHeater) {
      placeStruct(s, lx - 8, ly - 5, 'heater');
    }
  }
  s.tiles[ly + 3][lx - 1].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[ly + 3][lx + 2 + i].zone = 'grow';
  }
  if (opts.withForge) placeStruct(s, lx + 2, ly, 'forge');
  if (opts.withResearchBench) placeStruct(s, lx + 4, ly, 'research_bench');
  if (opts.withFabBench) placeStruct(s, lx + 2, ly - 2, 'fabrication_bench');
  if (opts.withMachiningTable) placeStruct(s, lx + 4, ly - 2, 'machining_table');
  if (opts.withSewingTable) placeStruct(s, lx - 2, ly + 1, 'sewing_table');
  if (opts.withLoom) placeStruct(s, lx - 3, ly + 1, 'loom');
  if (opts.withArtBench) placeStruct(s, lx + 5, ly - 2, 'art_bench');
  if (opts.withShelf) placeStruct(s, lx - 1, ly + 3, 'shelf');
  if (opts.withSolarBattery) {
    placeStruct(s, lx - 4, ly - 2, 'solar_panel');
    placeStruct(s, lx - 5, ly - 2, 'battery');
    placeStruct(s, lx - 3, ly - 2, 'solar_panel');
    s.batteryCharge = 800;
  }

  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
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

export async function runWave57CompAlienClassicFixTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: unknown, msg: string) => {
    assertions++;
    if (!cond) failures.push(String(msg));
  };

  // =========================================================================
  // 1. DAY 1-11 BASELINE STAYS AT 4; DAY 12+ ALIEN/CARRYOVER & DAY 14+ ELECTRICITY RAISE TARGET TO 8
  // =========================================================================
  {
    check(
      AUTO_FABRICATE_COMPONENT_TARGET === 4 &&
        AUTO_FABRICATE_ALIEN_COMPONENT_TARGET === 8 &&
        AUTO_COMP_FAB_TARGET === 4 &&
        AUTO_COMP_FAB_EXPANSION_TARGET === 8 &&
        AUTO_COMP_FAB_EXPANSION_MIN_DAY === 12 &&
        AUTO_COMP_FAB_ELECTRIC_EXPANSION_MIN_DAY === 14,
      'Component baseline (4) and Day 12+/14+ expansion (8) constants match exact contract'
    );

    // 1A. Day 1-11 baseline strictly capped at 4 even WITH Alien salvage + electricity unlocked
    for (const earlyDay of [8, 10, 11]) {
      const early = makeWave57Colony(570100 + earlyDay, {
        day: earlyDay,
        steel: 220,
        wood: 140,
        silver: 600,
        component: 4,
        withFabBench: true,
        withMachiningTable: true,
        withSolarBattery: true,
        unlockElectricity: true,
      });
      const alien = createAlienTechAscensionState(570100 + earlyDay, earlyDay);
      alien.salvage.xeno_core = 2;
      seedAlienState(early, alien);

      check(
        !hasAutonomousAlienComponentDemand(early) && getAutonomousComponentTarget(early) === 4,
        `Day ${earlyDay} keeps baseline autonomous component target at 4`
      );
      const bm = stepAutonomousMachineMaintenance(early);
      const cf = stepAutopilotComponentFabrication(early);
      check(
        !bm.acted && !cf.acted && early.resources.component === 4 && early.resources.steel === 220,
        `Day ${earlyDay} stops both bench & workshop fabrication at 4 components (0 extra spend)`
      );
    }

    // 1B. Day 12-13 WITHOUT Alien salvage/carryover keeps target at 4 (and trade target at 3)
    const nonAlien12 = makeWave57Colony(570120, {
      day: 12,
      steel: 180,
      wood: 120,
      silver: 500,
      component: 4,
      withFabBench: true,
      withSolarBattery: true,
      unlockElectricity: true,
    });
    check(
      !hasAutonomousAlienComponentDemand(nonAlien12) && getAutonomousComponentTarget(nonAlien12) === 4,
      'Day 12 non-Alien colony stays at 4-component baseline'
    );
    check(
      !stepAutonomousMachineMaintenance(nonAlien12).acted &&
        !stepAutopilotComponentFabrication(nonAlien12).acted &&
        nonAlien12.resources.component === 4,
      'Day 12 non-Alien colony does not craft or buy past 4 components'
    );

    // 1C. Day 12+ WITH Alien salvage in livingExpansion.alienAscension -> powered fabrication_bench crafts 4 -> 8!
    const alienBench = makeWave57Colony(570130, {
      day: 12,
      steel: 220,
      wood: 120,
      component: 4,
      withFabBench: true,
      withSolarBattery: true,
      unlockElectricity: true,
    });
    const alienSt = createAlienTechAscensionState(570130, 12);
    alienSt.salvage.xeno_core = 1;
    seedAlienState(alienBench, alienSt);
    check(
      hasAutonomousAlienComponentDemand(alienBench) && getAutonomousComponentTarget(alienBench) === 8,
      'Day 12 Alien-active colony raises autonomous component target from 4 -> 8'
    );

    const steelStartBench = alienBench.resources.steel;
    for (let i = 0; i < 4; i++) {
      const r = stepAutonomousMachineMaintenance(alienBench);
      check(
        r.acted && r.kind === 'fabricate' && r.produced === 1,
        `Bench step ${i + 1}/4 fabricates +1 component on Day 12 Alien colony (comp=${alienBench.resources.component})`
      );
      alienBench.gameTime += AUTO_MACHINE_CRAFT_COOLDOWN_SEC + 1;
    }
    check(
      alienBench.resources.component === 8 && alienBench.resources.steel === steelStartBench - 40,
      `Powered fabrication_bench reached 8 components with exact -40 real Steel (comp=${alienBench.resources.component}, steel=${alienBench.resources.steel})`
    );
    check(
      (alienBench.resources.component ?? 0) >= (STRUCTURES.xeno_lab.cost.component ?? 4) &&
        (alienBench.resources.component ?? 0) >= (STRUCTURES.xeno_forge.cost.component ?? 5) &&
        (alienBench.resources.component ?? 0) >= (STRUCTURES.zero_point_gen.cost.component ?? 6),
      '8-component stockpile fully enables physical xeno_lab (4), xeno_forge (5), and zero_point_gen (6)'
    );
    const stopBench = stepAutonomousMachineMaintenance(alienBench);
    check(
      !stopBench.acted && alienBench.resources.component === 8,
      'Powered fabrication_bench stops cleanly at 8 components'
    );

    // 1D. Day 12+ WITH World #2 exoplanetCarryover.decodedBlueprints -> workshop fallback crafts 4 -> 8 (-18 steel, -4 wood each)!
    const carryWs = makeWave57Colony(570140, {
      day: 12,
      steel: 180,
      wood: 100,
      silver: 100,
      component: 4,
      withMachiningTable: true,
      unlockElectricity: false,
    });
    carryWs.livingExpansion = {
      exoplanetCarryover: {
        decodedBlueprints: ['zero_point_generator', 'phase_lance_rifle'],
      },
    };
    check(
      hasAutonomousAlienComponentDemand(carryWs) && getAutonomousComponentTarget(carryWs) === 8,
      'Day 12 World #2 exoplanetCarryover.decodedBlueprints raises target to 8'
    );
    const wsSteel0 = carryWs.resources.steel;
    const wsWood0 = carryWs.resources.wood;
    for (let i = 0; i < 4; i++) {
      const r = stepAutopilotComponentFabrication(carryWs);
      check(
        r.acted &&
          r.kind === 'craft_component' &&
          r.steelSpent === AUTO_COMP_FAB_STEEL_COST &&
          r.woodSpent === AUTO_COMP_FAB_WOOD_COST,
        `Workshop fallback step ${i + 1}/4 crafts +1 component for exact -18 steel / -4 wood`
      );
      carryWs.gameTime += AUTO_COMP_FAB_CRAFT_COOLDOWN_SEC + 1;
    }
    check(
      carryWs.resources.component === 8 &&
        carryWs.resources.steel === wsSteel0 - 4 * AUTO_COMP_FAB_STEEL_COST &&
        carryWs.resources.wood === wsWood0 - 4 * AUTO_COMP_FAB_WOOD_COST,
      `Workshop fallback reached 8 components with exact -72 steel / -16 wood (comp=${carryWs.resources.component})`
    );
    const wsStop = stepAutopilotComponentFabrication(carryWs);
    check(
      !wsStop.acted && wsStop.reason === 'components_sufficient' && carryWs.resources.component === 8,
      'Workshop fallback stops cleanly at 8 components'
    );

    // 1E. Day 14+ WITH electricity unlocked (even without Alien salvage) -> silver trade fallback buys 3 -> 8 (-45 silver each, 0 arbitrage)!
    const elecTrade = makeWave57Colony(570150, {
      day: 14,
      steel: 30,
      wood: 30,
      silver: 900,
      component: 3,
      unlockElectricity: true,
    });
    check(
      hasAutonomousAlienComponentDemand(elecTrade) && getAutonomousComponentTarget(elecTrade) === 8,
      'Day 14+ with electricity unlocked raises autonomous component target to 8'
    );
    const silver0 = elecTrade.resources.silver;
    for (let i = 0; i < 5; i++) {
      const r = stepAutopilotComponentFabrication(elecTrade);
      check(
        r.acted && r.kind === 'buy_component' && r.silverSpent === AUTO_COMP_FAB_TRADE_SILVER_COST,
        `Day 14+ silver fallback step ${i + 1}/5 buys +1 component for exact -45 silver`
      );
      elecTrade.gameTime += AUTO_COMP_FAB_TRADE_COOLDOWN_SEC + 1;
    }
    check(
      elecTrade.resources.component === 8 &&
        elecTrade.resources.silver === silver0 - 5 * AUTO_COMP_FAB_TRADE_SILVER_COST,
      `Day 14+ silver fallback reached 8 components with exact -225 silver (comp=${elecTrade.resources.component}, silver=${elecTrade.resources.silver})`
    );
    check(
      !stepAutopilotComponentFabrication(elecTrade).acted && elecTrade.resources.component === 8,
      'Silver trade fallback stops cleanly at 8 components'
    );
    check(
      AUTO_COMP_FAB_TRADE_SILVER_COST >= 45,
      'Zero trade arbitrage: component purchase price (45 silver) exceeds base sell value (35 silver)'
    );

    // 1F. End-to-end stepAutoIndustry reaches 8 components on Day 14+ electrified Alien colony via powered bench!
    const e2eFab = makeWave57Colony(570160, {
      day: 14,
      steel: 200,
      wood: 100,
      component: 5,
      withFabBench: true,
      withSolarBattery: true,
      unlockElectricity: true,
    });
    stepAutoIndustry(e2eFab);
    check(
      e2eFab.resources.component === 6 && e2eFab.resources.steel === 190,
      `stepAutoIndustry end-to-end fabricates past 4 toward 8 components on Day 14+ (comp=${e2eFab.resources.component}, steel=${e2eFab.resources.steel})`
    );
    // Low-steel (< 85) Day 14+ powered-bench colony with high silver falls back cleanly to silver trade!
    e2eFab.resources.steel = 40;
    e2eFab.resources.silver = 500;
    e2eFab.gameTime += 5;
    stepAutoIndustry(e2eFab);
    check(
      e2eFab.resources.component === 7 && e2eFab.resources.silver === 500 - AUTO_COMP_FAB_TRADE_SILVER_COST,
      `stepAutoIndustry falls back to real-cost silver trade when powered bench lacks >= ${AUTO_FABRICATE_STEEL_MIN} steel (comp=${e2eFab.resources.component})`
    );
  }

  // =========================================================================
  // 2. CLASSIC DESERT & CLASSIC TUNDRA DAY 2-12 SURVIVAL RESEARCH SPINE (electricity -> armory -> precision_turrets)
  // =========================================================================
  {
    for (const biome of ['desert', 'tundra'] as const) {
      const col = makeWave57Colony(570200 + biome.length, {
        biome,
        difficulty: 'classic',
        day: 4,
        hour: 14, // Hot 49°C Desert summer afternoon OR freezing -19°C Tundra winter!
        season: biome === 'desert' ? 'summer' : 'winter',
        withResearchBench: true,
        withShelter: true,
        withHeater: biome === 'tundra',
        unlockElectricity: false,
      });
      const ambient = getAmbientTemperature(col);
      check(
        biome === 'desert' ? ambient >= 40 : ambient <= 4,
        `[${biome}] Verified harsh Day 4 ambient temperature (${ambient}°C)`
      );

      // Fresh AI discretionary study (stonecutting, progress 8) pivots directly to electricity!
      col.research.activeTech = 'stonecutting';
      col.research.progress.stonecutting = 8;
      col.research.study = { tech: 'stonecutting', decision: 'ai-auto' };
      const r1 = stepEarlySurvivalDefenseResearch(col);
      check(
        r1.acted && r1.selectedTechId === 'electricity' && col.research.activeTech === 'electricity',
        `[${biome}] Day 4 harsh-weather spine pivots fresh AI study directly to electricity (got ${col.research.activeTech})`
      );

      // Suite 106 guard: player-selected activeTech (no study lock) is NEVER overwritten!
      col.research.unlocked.electricity = true;
      col.research.activeTech = 'horticulture';
      delete col.research.study;
      col.gameTime += 15;
      const rPlayer = stepEarlySurvivalDefenseResearch(col);
      check(
        !rPlayer.acted && rPlayer.reason === 'active_tech_in_progress' && col.research.activeTech === 'horticulture',
        `[${biome}] Suite 106: Early defense spine NEVER overwrites player-selected activeTech`
      );

      // Clear activeTech -> immediately queues armory, then precision_turrets!
      col.research.activeTech = null;
      col.gameTime += 15;
      const r2 = stepEarlySurvivalDefenseResearch(col);
      check(
        r2.acted && r2.selectedTechId === 'armory' && col.research.activeTech === 'armory',
        `[${biome}] Day 4 spine advances electricity -> armory (got ${col.research.activeTech})`
      );

      col.research.unlocked.armory = true;
      col.research.activeTech = null;
      col.gameTime += 15;
      const r3 = stepEarlySurvivalDefenseResearch(col);
      check(
        r3.acted &&
          r3.selectedTechId === 'precision_turrets' &&
          col.research.activeTech === 'precision_turrets',
        `[${biome}] Day 4 spine advances armory -> precision_turrets before Day 10 raids (got ${col.research.activeTech})`
      );

      // Day 10+ via stepAutonomousCivilizationMission also pivots fresh AI study onto electricity if still unlocked!
      col.day = 10;
      col.research.unlocked.electricity = false;
      col.research.unlocked.armory = false;
      col.research.unlocked.precision_turrets = false;
      col.research.activeTech = 'weaving';
      col.research.progress.weaving = 5;
      col.research.study = { tech: 'weaving', decision: 'ai-auto' };
      col.gameTime += 15;
      const r10 = stepAutonomousCivilizationMission(col);
      check(
        r10.acted && col.research.activeTech === 'electricity',
        `[${biome}] Day 10+ mission strategist pivots fresh AI study onto electricity (got ${col.research.activeTech})`
      );
    }
  }

  // =========================================================================
  // 3. CLASSIC DESERT & CLASSIC TUNDRA DAY 3+ FULL-SQUAD ARMING (RIFLES/SMGS + FLAK VESTS)
  // =========================================================================
  {
    // 3A. Classic Desert Day 3 hot afternoon (>=40°C) with forge, steel=42, powerShield ACTIVE (electricity active)
    //     -> proactively arms melee/starter-pistol colonists with real Bolt Rifle!
    const desertArm = makeWave57Colony(570301, {
      biome: 'desert',
      difficulty: 'classic',
      day: 3,
      hour: 14,
      season: 'summer',
      adults: 4,
      weapon: 'pistol',
      wood: 28,
      steel: 42,
      withForge: true,
      withSolarBattery: false,
      unlockElectricity: false,
      unlockArmory: false,
    });
    desertArm.research.activeTech = 'electricity'; // Activates powerShield (+55 steel)!
    desertArm.pawns[0].weapon = 'rifle';
    desertArm.pawns[1].weapon = 'pistol';
    desertArm.pawns[2].weapon = 'knife';
    desertArm.pawns[3].weapon = 'club';
    const armRes1 = ensureAutoSupplyQuotas(desertArm);
    check(
      armRes1.queued.includes('weapon:rifle') && weaponQueue(desertArm)[0]?.weapon === 'rifle',
      `Classic Desert Day 3 (hot ${getAmbientTemperature(desertArm)}°C, steel=42, powerShield active) queues real Bolt Rifle (${armRes1.queued.join(',')})`
    );

    // 3B. Classic Desert Day 4 with armory unlocked & scarce wood (wood=10, steel=40) -> queues Heavy SMG (36s, 0w)!
    const desertSmg = makeWave57Colony(570302, {
      biome: 'desert',
      difficulty: 'classic',
      day: 4,
      hour: 14,
      season: 'summer',
      adults: 4,
      weapon: 'pistol',
      wood: 10,
      steel: 40,
      withForge: true,
      withSolarBattery: false,
      unlockArmory: true,
    });
    const smgRes = ensureAutoSupplyQuotas(desertSmg);
    check(
      smgRes.queued.includes('weapon:smg') && weaponQueue(desertSmg)[0]?.weapon === 'smg',
      `Classic Desert Day 4 with armory & scarce wood=10, steel=40 queues zero-wood Heavy SMG (${smgRes.queued.join(',')})`
    );

    // 3C. Classic Desert & Classic Tundra Day 3 with armory & steel=85 (even with powerShield active!)
    //     -> equips real Composite Flak Vest (-15 steel each) on ALL 5 living adults!
    for (const biome of ['desert', 'tundra'] as const) {
      const flakCol = makeWave57Colony(570310 + biome.length, {
        biome,
        difficulty: 'classic',
        day: 3,
        hour: 14,
        season: biome === 'desert' ? 'summer' : 'winter',
        adults: 5,
        weapon: 'rifle',
        armoredCount: 0,
        wood: 50,
        steel: 85,
        withForge: true,
        withSolarBattery: false, // powerShield = 55!
        withHeater: biome === 'tundra',
        unlockArmory: true,
      });
      const stBefore = flakCol.resources.steel;
      const flakRes = ensureAutoSupplyQuotas(flakCol);
      const armoredNow = flakCol.pawns.filter((p) => p.hasArmor).length;
      check(
        armoredNow === 5 &&
          flakRes.queued.filter((q) => q === 'armor:flak_vest').length === 5 &&
          flakCol.resources.steel === stBefore - 5 * 15,
        `[${biome}] Classic Day 3 with forge + armory + steel=85 equips Flak Vests on all 5 adults for exact -75 steel (armored=${armoredNow}, steel=${flakCol.resources.steel})`
      );
    }

    // 3D. Sheltered Tundra Day 4 (-19°C) auto-equips stockpiled rifle onto unarmed adult via stepAutoIndustry!
    const tundraEquip = makeWave57Colony(570320, {
      biome: 'tundra',
      difficulty: 'classic',
      day: 4,
      hour: 12,
      season: 'winter',
      adults: 3,
      weapon: 'rifle',
      armoredCount: 3,
      withShelter: true,
      withHeater: true,
    });
    tundraEquip.pawns[0].weapon = 'fists';
    tundraEquip.weaponStash = { rifle: 1 };
    stepAutoIndustry(tundraEquip);
    check(
      tundraEquip.pawns[0].weapon === 'rifle' || tundraEquip.pawns[0].job.pickup?.id === 'rifle',
      `Sheltered Tundra Day 4 (${getAmbientTemperature(tundraEquip)}°C) auto-equips stockpiled rifle instead of freezing on cold temp`
    );
  }

  // =========================================================================
  // 4. DESERT HEAT PROTECTION (WRAP / DUSTER / CLOTH HOOD) & TUNDRA PARKA DO NOT STALL BEHIND LUXURY CRAFTS
  // =========================================================================
  {
    // 4A. Desert Day 5: Cloth Duster (outer layer, -80 cloth) + Reinforced Cloth Hood (-2 cloth each) + Sun Wrap priority over luxury kits/manuals/sculptures!
    const desertThermal = makeWave57Colony(570401, {
      biome: 'desert',
      difficulty: 'classic',
      day: 5,
      hour: 14,
      season: 'summer',
      adults: 3,
      weapon: 'rifle',
      armoredCount: 3,
      wood: 100,
      steel: 100,
      stone: 80,
      cloth: 88,
      fiber: 4,
      withForge: true,
      withSewingTable: true,
      withResearchBench: true,
      withShelf: true,
      withArtBench: true,
      unlockWeaving: true,
      wornPattern: 'none',
    });
    const clothStart = desertThermal.wardrobe!.cloth;
    const quotaRes = ensureAutoSupplyQuotas(desertThermal);
    const armoryAfter = getColonyPowerArmorState(desertThermal);
    const dusterWearers = desertThermal.pawns.filter((p) =>
      (armoryAfter.colonistLoadouts[p.id]?.armor ?? []).some((a) => a.id === 'cloth_duster')
    ).length;
    const hoodWearers = desertThermal.pawns.filter((p) => p.helmet?.kind === 'cloth_hood').length;
    check(
      dusterWearers === 1 &&
        hoodWearers === 3 &&
        desertThermal.wardrobe!.cloth === clothStart - 80 - 3 * 2,
      `Desert Day 5 crafts & equips real Cloth Duster (-80 cloth) + 3 Reinforced Cloth Hoods (-6 cloth) with exact debits (dusters=${dusterWearers}, hoods=${hoodWearers}, cloth=${desertThermal.wardrobe!.cloth})`
    );
    check(
      !quotaRes.queued.some((q) => q.startsWith('frontier_manual:') || q.startsWith('sculpture:')),
      `Desert thermal deficit blocks luxury Frontier Manuals & Carved Sculptures (queued=${quotaRes.queued.join(',')})`
    );
    // Art bench luxury sculpting also yields while Desert colonists lack Sun Wraps!
    const artMaint = stepAutonomousMachineMaintenance(desertThermal);
    check(
      !(artMaint.acted && artMaint.kind === 'sculpt_art'),
      'Art Bench luxury sculpting yields while Desert colonists still lack Sun Wraps'
    );
    // Sewing priority: assigns Sun Wrap ('wrap') strictly ahead of luxury work kits ('gloves'/'belt'/'apron')!
    const planDes = planSpareWardrobeOrder(desertThermal);
    check(
      planDes !== null && planDes.pattern === 'wrap',
      `Desert thermal planner prioritizes Sun Wrap ahead of luxury work kits (got ${planDes?.pattern})`
    );
    stepAutoIndustry(desertThermal);
    const desTailor = desertThermal.pawns.find((p) => p.job.type === 'tailor');
    check(
      Boolean(desTailor && desTailor.job.tailoring?.pattern === 'wrap'),
      `stepAutoIndustry assigns Desert tailor to Sun Wrap strictly ahead of work kits (got ${desTailor?.job.tailoring?.pattern})`
    );

    // 4B. Tundra Day 5 (-19°C with shelter+campfire): Parka prioritizes strictly ahead of work kits, manuals, and sculptures!
    const tundraThermal = makeWave57Colony(570402, {
      biome: 'tundra',
      difficulty: 'classic',
      day: 5,
      hour: 12,
      season: 'winter',
      adults: 3,
      weapon: 'rifle',
      armoredCount: 3,
      wood: 100,
      steel: 100,
      stone: 80,
      cloth: 6,
      fiber: 4,
      withSewingTable: true,
      withResearchBench: true,
      withShelf: true,
      withArtBench: true,
      withShelter: true,
      unlockWeaving: true,
      wornPattern: 'coat', // Only basic coat (+7°C), needs Parka (+13°C)!
    });
    const tunQuota = ensureAutoSupplyQuotas(tundraThermal);
    check(
      !tunQuota.queued.some((q) => q.startsWith('frontier_manual:') || q.startsWith('sculpture:')),
      `Tundra cold-protection deficit yields luxury manuals & sculptures (queued=${tunQuota.queued.join(',')})`
    );
    const planTun = planSpareWardrobeOrder(tundraThermal);
    check(
      planTun !== null && planTun.pattern === 'parka',
      `Tundra thermal planner prioritizes Quilted Parka ahead of luxury work kits (got ${planTun?.pattern})`
    );
    stepAutoIndustry(tundraThermal);
    const tunTailor = tundraThermal.pawns.find((p) => p.job.type === 'tailor');
    check(
      Boolean(tunTailor && tunTailor.job.tailoring?.pattern === 'parka'),
      `stepAutoIndustry assigns Tundra tailor to Quilted Parka strictly ahead of work kits (got ${tunTailor?.job.tailoring?.pattern})`
    );
  }

  // =========================================================================
  // 5. SUITE 61 & SUITE 110 EXACT SHIELDS + STATIC HYGIENE (0 FREEBIES, 0 BRIDGE, 0 Math.random)
  // =========================================================================
  {
    // 5A. Suite 61 silence: Hands-Free WITHOUT autopilot.enabled NEVER acts!
    const quiet = makeWave57Colony(570501, {
      biome: 'desert',
      difficulty: 'classic',
      day: 14,
      steel: 220,
      wood: 140,
      silver: 600,
      cloth: 90,
      component: 4,
      withForge: true,
      withFabBench: true,
      withResearchBench: true,
      withSolarBattery: true,
      unlockArmory: true,
      enableAutopilot: false,
    });
    startHandsFree(quiet);
    const quietSnap = JSON.stringify({
      res: quiet.resources,
      cloth: quiet.wardrobe?.cloth,
      tech: quiet.research.activeTech,
      arm: quiet.pawns.map((p) => [p.hasArmor, p.helmet?.id ?? null]),
    });
    check(
      !stepAutonomousMachineMaintenance(quiet).acted &&
        !stepAutopilotComponentFabrication(quiet).acted &&
        !stepEarlySurvivalDefenseResearch(quiet).acted &&
        ensureAutoSupplyQuotas(quiet).queued.length === 0,
      'Suite 61: Hands-free without autopilot.enabled blocks all Wave 57 autonomous actions'
    );
    stepAutoIndustry(quiet);
    check(
      JSON.stringify({
        res: quiet.resources,
        cloth: quiet.wardrobe?.cloth,
        tech: quiet.research.activeTech,
        arm: quiet.pawns.map((p) => [p.hasArmor, p.helmet?.id ?? null]),
      }) === quietSnap,
      'Suite 61: Zero resource, tech, armor, or helmet mutation without autopilot.enabled'
    );

    // 5B. Suite 110 weaponQueue steel shield & autonomyPausedForTest exact shields!
    const wqCol = makeWave57Colony(570502, {
      biome: 'desert',
      difficulty: 'classic',
      day: 14,
      steel: 200,
      wood: 120,
      silver: 600,
      cloth: 90,
      component: 4,
      withForge: true,
      withFabBench: true,
      withResearchBench: true,
      withSolarBattery: true,
      unlockArmory: true,
    });
    wqCol.autoIndustry = { version: 1, quotas: { manual: { paused: true } } };
    check(queueWeapon(wqCol, 'rifle', false) && weaponQueue(wqCol).length === 1, 'Queued weapon for Suite 110 shield');
    const wqSnap = JSON.stringify({
      res: wqCol.resources,
      cloth: wqCol.wardrobe?.cloth,
      arm: wqCol.pawns.map((p) => [p.hasArmor, p.helmet?.id ?? null]),
      armoryStock: getColonyPowerArmorState(wqCol).stockpile.length,
    });
    check(
      !stepAutonomousMachineMaintenance(wqCol).acted &&
        !stepAutopilotComponentFabrication(wqCol).acted &&
        !stepEarlySurvivalDefenseResearch(wqCol).acted,
      'Suite 110: Active weaponQueue strictly blocks bench fab, workshop/silver comp fab, and early research'
    );
    ensureAutoSupplyQuotas(wqCol);
    check(
      JSON.stringify({
        res: wqCol.resources,
        cloth: wqCol.wardrobe?.cloth,
        arm: wqCol.pawns.map((p) => [p.hasArmor, p.helmet?.id ?? null]),
        armoryStock: getColonyPowerArmorState(wqCol).stockpile.length,
      }) === wqSnap,
      'Suite 110: Active weaponQueue prevents Flak Vest, Cloth Duster, and Cloth Hood debits'
    );

    // 5C. autonomyPausedForTest (nextCheck > gameTime + 1000) strictly shields direct Flak/Duster/Hood debits!
    const pausedTest = makeWave57Colony(570503, {
      biome: 'desert',
      difficulty: 'classic',
      day: 5,
      steel: 140,
      wood: 120,
      cloth: 90,
      withForge: true,
      unlockArmory: true,
    });
    pausedTest.autonomy!.nextCheck = pausedTest.gameTime + 1e6;
    ensureAutoSupplyQuotas(pausedTest);
    check(
      pausedTest.resources.steel === 140 &&
        pausedTest.wardrobe!.cloth === 90 &&
        pausedTest.pawns.every((p) => !p.hasArmor && !p.helmet),
      'autonomyPausedForTest shield strictly blocks direct Flak Vest / Duster / Hood debits'
    );

    // 5D. Static source hygiene (0 liveRuntimeBridge, 0 Math.random)
    const autoIndSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
      'utf8'
    );
    const forbiddenBridge = 'live' + 'RuntimeBridge';
    check(
      !autoIndSrc.includes(forbiddenBridge),
      'src/game/autoIndustry.ts has ZERO liveRuntimeBridge imports or references'
    );
    check(
      !/Math\.random\s*\(/.test(autoIndSrc),
      'src/game/autoIndustry.ts has ZERO Math.random() calls'
    );

    releaseIndustry(pausedTest);
    stopAutopilot(pausedTest);
    endHandsFree(pausedTest);
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `Wave 57 Track 4 Day 12+ 8-Component Self-Sufficiency & Classic Desert/Tundra Survival Hardening: ${assertions} assertions passed (Day 1-11 baseline=4, Day 12+ Alien/exoplanetCarryover & Day 14+ electricity target=8 across powered fabrication_bench, workshop fallback -18s/-4w, and silver trade -45ag; Classic Desert/Tundra Day 2-12 electricity->armory->precision_turrets spine; Day 3+ full-squad Rifle/SMG & Flak Vest arming; Desert Cloth Duster, Cloth Hood & Sun Wrap + Tundra Parka thermal priority ahead of luxury crafts; Suite 61/106/110 shields; 0 freebies, 0 bridge imports, 0 Math.random).`
    : `Wave 57 Track 4 FAILED (${failures.length} failure(s)): ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('wave57CompAlienClassicFix.test.ts');

if (isCli) {
  runWave57CompAlienClassicFixTests()
    .then((r) => {
      console.log(r.passed ? `PASS: ${r.summary}` : `FAIL: ${r.summary}`);
      process.exit(r.passed ? 0 : 1);
    })
    .catch((err) => {
      console.error('FATAL:', err);
      process.exit(1);
    });
}
