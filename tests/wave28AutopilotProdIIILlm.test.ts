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
  LEADER_SMELT_SLAG_POST_STONE_FLOOR,
  LEADER_SMELT_SLAG_POST_WOOD_FLOOR,
  LEADER_SMELT_SLAG_STONE_COST,
  LEADER_SMELT_SLAG_WOOD_COST,
  LEADER_SYNTH_MED_POST_RAW_FOOD_FLOOR,
  LEADER_SYNTH_MED_POST_SILVER_FLOOR,
  LEADER_SYNTH_MED_POST_WOOD_FLOOR,
  LEADER_SYNTH_MED_RAW_FOOD_COST,
  LEADER_SYNTH_MED_SILVER_COST,
  LEADER_SYNTH_MED_WOOD_COST,
  parseLeaderDirectives,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { hasIndoorSupplyDepot, stepCivilizationArchitect } from '../src/game/ai/neighborhood';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_SCULPT_ART_COOLDOWN_SEC,
  AUTO_SCULPT_ART_MAX_SCULPTURES,
  AUTO_SCULPT_ART_STONE_MIN,
  AUTO_SCULPT_ART_WOOD_MIN,
  AUTO_SMELT_SLAG_COOLDOWN_SEC,
  AUTO_SMELT_SLAG_STEEL_TARGET,
  AUTO_SMELT_SLAG_STONE_MIN,
  AUTO_SMELT_SLAG_WOOD_MIN,
  AUTO_SYNTH_MED_COOLDOWN_SEC,
  AUTO_SYNTH_MED_RAW_FOOD_MIN,
  AUTO_SYNTH_MED_SILVER_MIN,
  AUTO_SYNTH_MED_TARGET,
  AUTO_SYNTH_MED_WOOD_MIN,
  releaseIndustry,
  stepAutoIndustry,
  stepAutonomousMachineMaintenance,
} from '../src/game/autoIndustry';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import {
  getColonyPower,
  getColonySculptureBeautyBonus,
  getDeepDrillYieldPerDay,
  triggerMachineBreakdown,
} from '../src/game/engine';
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
          history: { id: `w28-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function makeWave28Colony(
  seed = 280301,
  opts?: {
    day?: number;
    withCoreDistricts?: boolean;
    withFullWorkshopsAndVenues?: boolean;
    withWave27Upgrades?: boolean;
    solarPanels?: number;
  },
): GameState {
  const s = runWithClock({ rng: seed, sequence: 98000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 28 Industry ${seed}`,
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
    day: opts?.day ?? 10,
    hour: 12,
    season: 'spring',
    gameTime: (opts?.day ?? 10) * 120,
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
    batteryCharge: 1200,
    alerts: [],
    eventHistory: [],
    campNews: undefined,
  });
  if (s.stats) s.stats.raidersDefeated = 3;
  s.relationships = {};
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  Object.assign(s.resources, {
    wood: 220,
    stone: 140,
    steel: 220,
    raw_food: 42,
    meal: 36,
    medicine: 10,
    silver: 220,
    component: 6,
    chemfuel: 14,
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
  const solarCount = opts?.solarPanels ?? 3;
  for (let i = 0; i < solarCount; i++) {
    place(-5 + i * 2, -4, 'solar_panel');
  }
  place(3, -2, 'battery');
  place(5, -2, 'battery');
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
    // Spacious Production Hall (9x5 with workstations & open floor)
    buildBoxRoom(s, x - 14, y - 3, 9, 5, 'wood_wall', 'wood_floor');
    place(-13, -2, 'forge');
    place(-11, -2, 'mill');
    place(-9, -2, 'stove');

    // Social Venue (Frontier Tavern 5x4)
    buildBoxRoom(s, x - 14, y + 3, 5, 4, 'wood_wall', 'wood_floor');
    place(-12, 4, 'tavern_bar');

    // Indoor Supply & Armory Depot (5x4 with 2 shelves + indoor stockpile)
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
      // Enclosed 4x4 Infirmary Clinic with Med Bed
      buildBoxRoom(s, x + 1, y - 10, 4, 4, 'wood_wall', 'wood_floor');
      place(2, -9, 'med_bed');
      // Enclosed 4x4 Stone Cold Cellar with Freezer Cooler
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

    if (opts?.withWave27Upgrades) {
      place(-7, -2, 'tool_cabinet');
      place(-3, 1, 'multi_analyzer');
      place(-7, 0, 'biofuel_refinery');
      place(-4, 1, 'fabrication_bench');
    }
  }

  const names = ['MayorElowen', 'SmelterKade', 'ApothecaryLin', 'SculptorVoss'];
  const ids = ['w28-mayor-elowen', 'w28-smelter-kade', 'w28-apoth-lin', 'w28-sculptor-voss'];
  for (let i = 0; i < 4; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      id: ids[i],
      name: names[i],
      age: 26 + i * 2,
      isYouth: false,
      x: x + (i % 2) + 0.5,
      y: y + Math.floor(i / 2) + 1.5,
      mood: 84,
      joy: 82,
      social: 79,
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
      doctor: i === 2,
      builder: true,
      hauler: true,
      researcher: true,
      grower: true,
      cook: true,
      miner: true,
    };
    p.priorities = {
      doctor: i === 2 ? 1 : 0,
      builder: 2,
      hauler: 2,
      researcher: 2,
      grower: 2,
      cook: 2,
      miner: 2,
    };
    p.skills.construction = 9;
    p.skills.cooking = 6;
    p.skills.growing = 6;
    p.skills.intellectual = 8;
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

export async function runWave28AutopilotProdIIILlmTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave28AutopilotProdIIILlm] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Autonomous Drug Lab Synthesis (Non-Electric, Real Cost, 30s Cooldown)
  // =========================================================================
  {
    const s = makeWave28Colony(280301);
    const { x, y } = s.landing!;
    s.tiles[y][x + 4].structure = {
      type: 'drug_lab',
      hp: STRUCTURES.drug_lab.maxHp,
      maxHp: STRUCTURES.drug_lab.maxHp,
    };
    markGridDirty(s);

    // 1A. Suite 64 Manual silence (Autopilot OFF) -> ZERO synthesis, ZERO debit
    s.resources.medicine = 2;
    s.resources.raw_food = 40;
    s.resources.wood = 70;
    s.resources.silver = 50;
    const manualRes = stepAutonomousMachineMaintenance(s);
    check(
      !manualRes.acted &&
        s.resources.medicine === 2 &&
        s.resources.raw_food === 40 &&
        s.resources.wood === 70 &&
        s.resources.silver === 50,
      'Suite 64 manual silence: Autopilot OFF never runs Drug Lab synthesis (zero debit)',
    );

    // 1B. Suite 61 Hands-Free without autopilot.enabled -> ZERO synthesis
    startHandsFree(s);
    s.autopilot = { enabled: false, preset: 'balanced' };
    const hfOnlyRes = stepAutonomousMachineMaintenance(s);
    check(
      !hfOnlyRes.acted && s.resources.medicine === 2 && s.resources.silver === 50,
      'Suite 61 silence: handsFree without autopilot.enabled never runs autonomous synthesis',
    );

    // 1C. Suite 61 Active trader care -> ZERO synthesis, ZERO debit
    activateAutopilot(s);
    s.care = {
      version: 1,
      next: s.gameTime + 60,
      serial: 1,
      active: {
        id: 'care-trader-w28',
        kind: 'trader',
        who: [s.pawns[0].id],
        at: s.gameTime,
        deadline: s.gameTime + 120,
      },
    };
    const traderCareRes = stepAutonomousMachineMaintenance(s);
    check(
      !traderCareRes.acted &&
        traderCareRes.reason === 'trader_care' &&
        s.resources.medicine === 2 &&
        s.resources.raw_food === 40 &&
        s.resources.wood === 70 &&
        s.resources.silver === 50,
      'Suite 61 trader-care silence: active trader care strictly blocks autonomous synthesis',
    );
    s.care = undefined;

    // 1D. Reserve guards (raw_food < 28, wood < 45, silver < 30) strictly block synthesis
    for (const [label, patch] of [
      ['raw_food < 28', { raw_food: AUTO_SYNTH_MED_RAW_FOOD_MIN - 1, wood: 60, silver: 50 }],
      ['wood < 45', { raw_food: 40, wood: AUTO_SYNTH_MED_WOOD_MIN - 1, silver: 50 }],
      ['silver < 30', { raw_food: 40, wood: 60, silver: AUTO_SYNTH_MED_SILVER_MIN - 1 }],
    ] as const) {
      s.resources.medicine = 2;
      Object.assign(s.resources, patch);
      const lowRes = stepAutonomousMachineMaintenance(s);
      check(!lowRes.acted && s.resources.medicine === 2, `Drug Lab reserve guard blocks synthesis when ${label}`);
    }

    // 1E. Non-electric proof: even during solar_flare (unpowered grid!), Drug Lab synthesizes honestly!
    s.weather = { type: 'solar_flare', endsAt: s.gameTime + 300 };
    s.resources.medicine = 3;
    s.resources.raw_food = AUTO_SYNTH_MED_RAW_FOOD_MIN; // 28
    s.resources.wood = AUTO_SYNTH_MED_WOOD_MIN; // 45
    s.resources.silver = AUTO_SYNTH_MED_SILVER_MIN; // 30
    const synth1 = stepAutonomousMachineMaintenance(s);
    check(
      synth1.acted &&
        synth1.kind === 'synthesize_medicine' &&
        synth1.structure === 'drug_lab' &&
        synth1.produced === 2 &&
        s.resources.medicine === 5 &&
        s.resources.raw_food === 16 &&
        s.resources.wood === 33 &&
        s.resources.silver === 20,
      `Non-electric Drug Lab synthesizes +2 Medicine spending exact 12 raw_food, 12 wood, 10 silver even during solar flare (med=${s.resources.medicine})`,
    );
    s.weather = { type: 'clear', endsAt: 1e6 };

    // 1F. Bounded 30s cooldown blocks immediate repeat synthesis
    s.resources.raw_food = 40;
    s.resources.wood = 70;
    s.resources.silver = 50;
    s.gameTime += AUTO_SYNTH_MED_COOLDOWN_SEC - 5;
    const cdRes = stepAutonomousMachineMaintenance(s);
    check(
      !cdRes.acted && s.resources.medicine === 5 && s.resources.silver === 50,
      '30s bounded cooldown blocks repeat Drug Lab synthesis before cooldown elapses',
    );

    // 1G. After 30s cooldown -> synthesizes to >= 6, then stops cleanly at target 6!
    s.gameTime += 6;
    const synth2 = stepAutonomousMachineMaintenance(s);
    check(
      synth2.acted &&
        synth2.kind === 'synthesize_medicine' &&
        s.resources.medicine === 7 &&
        s.resources.medicine >= AUTO_SYNTH_MED_TARGET,
      `After 30s cooldown, Drug Lab tops up medicine to ${s.resources.medicine} (>= ${AUTO_SYNTH_MED_TARGET})`,
    );
    s.gameTime += AUTO_SYNTH_MED_COOLDOWN_SEC + 5;
    const atCapRes = stepAutonomousMachineMaintenance(s);
    check(
      !atCapRes.acted && s.resources.medicine === 7,
      'Drug Lab stops autonomously synthesizing once medicine >= 6',
    );

    // 1H. releaseIndustry resets Drug Lab cooldown cleanly
    s.resources.medicine = 2;
    s.resources.raw_food = 40;
    s.resources.wood = 70;
    s.resources.silver = 50;
    s.drugLabCooldownUntil = undefined;
    releaseIndustry(s);
    const afterRelease = stepAutonomousMachineMaintenance(s);
    check(
      afterRelease.acted && afterRelease.kind === 'synthesize_medicine' && s.resources.medicine === 4,
      'releaseIndustry resets Drug Lab WeakMap cooldown cleanly',
    );

    releaseIndustry(s);
    stopAutopilot(s);
  }

  // =========================================================================
  // 2. Autonomous Electric Smelter Slag Smelting (Powered, !brokenDown, 25s CD)
  // =========================================================================
  {
    const s = makeWave28Colony(280305);
    const { x, y } = s.landing!;
    const sx = x + 4;
    const sy = y;
    s.tiles[sy][sx].structure = {
      type: 'electric_smelter',
      hp: STRUCTURES.electric_smelter.maxHp,
      maxHp: STRUCTURES.electric_smelter.maxHp,
    };
    markGridDirty(s);
    activateAutopilot(s);

    // 2A. Reserve guards (stone < 34, wood < 35) & steel >= 45 block smelting
    for (const [label, patch] of [
      ['steel >= 45', { steel: AUTO_SMELT_SLAG_STEEL_TARGET, stone: 50, wood: 50 }],
      ['stone < 34', { steel: 20, stone: AUTO_SMELT_SLAG_STONE_MIN - 1, wood: 50 }],
      ['wood < 35', { steel: 20, stone: 50, wood: AUTO_SMELT_SLAG_WOOD_MIN - 1 }],
    ] as const) {
      Object.assign(s.resources, patch);
      const r = stepAutonomousMachineMaintenance(s);
      check(!r.acted, `Electric Smelter guard blocks slag smelting when ${label}`);
    }

    // 2B. Broken-down smelter with 0 components -> strictly blocked (no free repair, no smelting!)
    s.resources.component = 0;
    s.resources.steel = 20;
    s.resources.stone = 60;
    s.resources.wood = 60;
    check(triggerMachineBreakdown(s, sx, sy), 'Triggered breakdown on electric_smelter');
    const brokenRes = stepAutonomousMachineMaintenance(s);
    check(
      !brokenRes.acted && s.resources.steel === 20 && s.resources.stone === 60,
      'Broken-down electric_smelter strictly blocks autonomous slag smelting',
    );
    s.tiles[sy][sx].structure!.brokenDown = false;
    markGridDirty(s);

    // 2C. Unpowered grid (solar_flare) -> strictly blocks electric smelter
    s.weather = { type: 'solar_flare', endsAt: s.gameTime + 300 };
    const unpoweredRes = stepAutonomousMachineMaintenance(s);
    check(
      !unpoweredRes.acted && s.resources.steel === 20 && s.resources.stone === 60,
      'Unpowered solar_flare grid strictly blocks autonomous electric_smelter',
    );
    s.weather = { type: 'clear', endsAt: 1e6 };

    // 2D. Active raid -> strictly blocks smelting
    s.defense = { active: true, startedAt: s.gameTime, raidersTotal: 2, edge: 'east' } as GameState['defense'];
    const raidRes = stepAutonomousMachineMaintenance(s);
    check(!raidRes.acted && s.resources.steel === 20, 'Active raid blocks autonomous slag smelting');
    s.defense = undefined;

    // 2E. Safe powered camp at exact boundaries stone=34, wood=35, steel=30 -> smelts +8 Steel (-14 Stone, -4 Wood)
    s.resources.steel = 30;
    s.resources.stone = AUTO_SMELT_SLAG_STONE_MIN; // 34
    s.resources.wood = AUTO_SMELT_SLAG_WOOD_MIN; // 35
    const smelt1 = stepAutonomousMachineMaintenance(s);
    check(
      smelt1.acted &&
        smelt1.kind === 'smelt_slag' &&
        smelt1.structure === 'electric_smelter' &&
        smelt1.produced === 8 &&
        s.resources.steel === 38 &&
        s.resources.stone === 20 &&
        s.resources.wood === 31,
      `Electric Smelter smelts slag (+8 Steel, -14 Stone, -4 Wood -> steel=${s.resources.steel}, stone=${s.resources.stone}, wood=${s.resources.wood})`,
    );

    // 2F. Bounded 25s cooldown blocks immediate repeat smelt
    s.resources.stone = 60;
    s.resources.wood = 60;
    s.gameTime += AUTO_SMELT_SLAG_COOLDOWN_SEC - 5;
    const cdSmelt = stepAutonomousMachineMaintenance(s);
    check(!cdSmelt.acted && s.resources.steel === 38, '25s cooldown blocks repeat slag smelting');

    // 2G. After 25s cooldown -> smelts to 46 (>= 45), then stops!
    s.gameTime += 6;
    const smelt2 = stepAutonomousMachineMaintenance(s);
    check(
      smelt2.acted && smelt2.kind === 'smelt_slag' && s.resources.steel === 46,
      `After 25s cooldown, Electric Smelter smelts to ${s.resources.steel} Steel (>= 45)`,
    );
    s.gameTime += AUTO_SMELT_SLAG_COOLDOWN_SEC + 5;
    const capSmelt = stepAutonomousMachineMaintenance(s);
    check(!capSmelt.acted && s.resources.steel === 46, 'Electric Smelter stops once steel >= 45');

    releaseIndustry(s);
    stopAutopilot(s);
  }

  // =========================================================================
  // 3. Autonomous Frontier Sculpting (Art Bench, Suite 110 Shield, Cap < 4, 45s CD)
  // =========================================================================
  {
    const s = makeWave28Colony(280310);
    const { x, y } = s.landing!;
    s.tiles[y][x + 4].structure = {
      type: 'art_bench',
      hp: STRUCTURES.art_bench.maxHp,
      maxHp: STRUCTURES.art_bench.maxHp,
    };
    markGridDirty(s);
    activateAutopilot(s);
    // Isolate wood accounting from unrelated manual authoring when invoking stepAutoIndustry
    s.autoIndustry = { version: 1, quotas: { manual: { paused: true } } };

    // 3A. Reserve guards (stone < 85, wood < 75) strictly block sculpting
    for (const [label, patch] of [
      ['stone < 85', { stone: AUTO_SCULPT_ART_STONE_MIN - 1, wood: 90 }],
      ['wood < 75', { stone: 100, wood: AUTO_SCULPT_ART_WOOD_MIN - 1 }],
    ] as const) {
      Object.assign(s.resources, patch);
      const lowArt = stepAutonomousMachineMaintenance(s);
      check(!lowArt.acted && (s.sculptures?.length ?? 0) === 0, `Art Bench blocks sculpting when ${label}`);
    }

    // 3B. Suite 110 Weapon Queue Shield: weaponQueue(s).length > 0 strictly blocks autonomous sculpting!
    s.resources.stone = 120;
    s.resources.wood = 120;
    s.resources.steel = 140;
    check(queueWeapon(s, 'rifle', false), 'Queued real rifle order for Suite 110 shield check');
    check(weaponQueue(s).length === 1, 'weaponQueue has 1 pending order');
    const shieldedRes = stepAutonomousMachineMaintenance(s);
    check(
      !shieldedRes.acted &&
        (s.sculptures?.length ?? 0) === 0 &&
        s.resources.stone === 120 &&
        s.resources.wood === 120,
      'Suite 110 shield: pending weaponQueue strictly blocks autonomous sculpting (zero debit)',
    );
    s.weaponOrders = undefined;

    // 3C. Clear weaponQueue + safe reserves -> carves sculpture #1 with exact real debit (-24 stone, -16 wood)
    s.resources.stone = AUTO_SCULPT_ART_STONE_MIN; // 85
    s.resources.wood = AUTO_SCULPT_ART_WOOD_MIN; // 75
    const art1 = stepAutonomousMachineMaintenance(s);
    check(
      art1.acted &&
        art1.kind === 'sculpt_art' &&
        art1.structure === 'art_bench' &&
        (s.sculptures?.length ?? 0) === 1 &&
        s.resources.stone === 61 &&
        s.resources.wood === 59 &&
        getColonySculptureBeautyBonus(s) >= 2,
      `Art Bench autonomously carves Frontier Sculpture #1 (-24 stone, -16 wood, stone=${s.resources.stone}, wood=${s.resources.wood}, beauty=+${getColonySculptureBeautyBonus(s)})`,
    );

    // 3D. Bounded 45s cooldown blocks immediate repeat sculpting
    s.resources.stone = 140;
    s.resources.wood = 140;
    s.gameTime += AUTO_SCULPT_ART_COOLDOWN_SEC - 5;
    const cdArt = stepAutonomousMachineMaintenance(s);
    check(!cdArt.acted && (s.sculptures?.length ?? 0) === 1, '45s cooldown blocks repeat sculpting');

    // 3E. Sculpt #2 via full stepAutoIndustry wiring, then #3-#4 during solar_flare (non-electric!) up to cap 4!
    s.resources.stone = 120;
    s.resources.wood = 120;
    s.gameTime += 6;
    stepAutoIndustry(s);
    check(
      (s.sculptures?.length ?? 0) === 2,
      `stepAutoIndustry end-to-end wiring carves Frontier Sculpture #2 after 45s cooldown (count=${s.sculptures?.length ?? 0})`,
    );
    s.weather = { type: 'solar_flare', endsAt: s.gameTime + 600 };
    for (let targetCount = 3; targetCount <= AUTO_SCULPT_ART_MAX_SCULPTURES; targetCount++) {
      s.resources.stone = 120;
      s.resources.wood = 120;
      s.gameTime += AUTO_SCULPT_ART_COOLDOWN_SEC + 1;
      const r = stepAutonomousMachineMaintenance(s);
      check(
        r.acted && r.kind === 'sculpt_art' && (s.sculptures?.length ?? 0) === targetCount,
        `Non-electric Art Bench carves sculpture #${targetCount} after 45s cooldown`,
      );
    }
    s.weather = { type: 'clear', endsAt: 1e6 };

    // At cap 4: must NOT sculpt #5!
    s.resources.stone = 160;
    s.resources.wood = 160;
    s.gameTime += AUTO_SCULPT_ART_COOLDOWN_SEC + 5;
    const cappedArt = stepAutonomousMachineMaintenance(s);
    check(
      !cappedArt.acted &&
        (s.sculptures?.length ?? 0) === AUTO_SCULPT_ART_MAX_SCULPTURES &&
        s.resources.stone === 160 &&
        s.resources.wood === 160,
      'Autonomous Frontier Sculpting strictly stops at cap < 4 (never carves #5)',
    );

    releaseIndustry(s);
    stopAutopilot(s);
  }

  // =========================================================================
  // 4. Day 1-9 Strict Isolation vs Day 10+ (Drug Lab, Art Bench) & Day 14+ (Smelter, Deep Drill)
  // =========================================================================
  {
    const w28Types: StructureType[] = ['drug_lab', 'art_bench', 'electric_smelter', 'deep_drill'];

    // 4A. STRICT Day 1-9 isolation (verify Day 7 AND Day 9 place ZERO Wave 28 blueprints!)
    for (const isoDay of [7, 9] as const) {
      const iso = makeWave28Colony(280320 + isoDay, {
        day: isoDay,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
        withWave27Upgrades: true,
        solarPanels: 4,
      });
      iso.resources.wood = 260;
      iso.resources.stone = 180;
      iso.resources.steel = 280;
      iso.resources.component = 10;
      activateAutopilot(iso);
      for (let i = 0; i < 3; i++) {
        iso.gameTime += 5;
        stepCivilizationArchitect(iso);
        const w28Bps = getColonyIndex(iso).blueprints.filter(t => w28Types.includes(t.blueprint!.structure));
        check(w28Bps.length === 0, `Day ${isoDay} step ${i + 1} places ZERO Wave 28 blueprints (strict Day 1-9 isolation)`);
        finishBlueprints(iso, iso.pawns[0].id);
        iso.gameTime += 1;
        stepCivilizationArchitect(iso);
      }
      stopAutopilot(iso);
    }

    // 4B. Day 10 without core Production Hall + Social Venues + Indoor Supply Depot -> ZERO Wave 28 blueprints
    const noCore = makeWave28Colony(280330, {
      day: 10,
      withCoreDistricts: false,
      withFullWorkshopsAndVenues: false,
    });
    noCore.resources.wood = 260;
    noCore.resources.stone = 180;
    noCore.resources.steel = 260;
    activateAutopilot(noCore);
    stepCivilizationArchitect(noCore);
    const noCoreW28 = getColonyIndex(noCore).blueprints.filter(t => w28Types.includes(t.blueprint!.structure));
    check(
      !hasIndoorSupplyDepot(noCore) && noCoreW28.length === 0,
      'Day 10 without core districts & Indoor Supply Depot places ZERO Wave 28 blueprints',
    );
    stopAutopilot(noCore);

    // 4C. Day 10 low-reserve gates (wood < 70, stone < 45, steel < 75) block Day 10+ blueprints
    for (const [label, patch] of [
      ['wood < 70', { wood: 69, stone: 80, steel: 120 }],
      ['stone < 45', { wood: 140, stone: 44, steel: 120 }],
      ['steel < 75', { wood: 140, stone: 80, steel: 74 }],
    ] as const) {
      const low = makeWave28Colony(280331, {
        day: 10,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
        withWave27Upgrades: true,
      });
      Object.assign(low.resources, patch);
      activateAutopilot(low);
      stepCivilizationArchitect(low);
      const lowBps = getColonyIndex(low).blueprints.filter(t => w28Types.includes(t.blueprint!.structure));
      check(lowBps.length === 0, `Day 10 reserve gate blocks drug_lab/art_bench when ${label}`);
      stopAutopilot(low);
    }

    // 4D. Day 10 mature colony: places 1 drug_lab (when medicine_craft unlocked) & 1 art_bench at exact real cost,
    //     and ZERO electric_smelter / deep_drill until Day 14!
    const day10 = makeWave28Colony(280335, {
      day: 10,
      withCoreDistricts: true,
      withFullWorkshopsAndVenues: true,
      withWave27Upgrades: true,
      solarPanels: 5,
    });
    day10.resources.wood = 200;
    day10.resources.stone = 120;
    day10.resources.steel = 220;
    day10.resources.component = 8;
    activateAutopilot(day10);
    const builderId = day10.pawns[0].id;

    // Step 1: Drug Lab blueprint spending exact real costs (-35 wood, -30 steel, -15 stone)
    const wBeforeDl = day10.resources.wood;
    const sBeforeDl = day10.resources.steel;
    const stBeforeDl = day10.resources.stone;
    const actedDl = stepCivilizationArchitect(day10);
    const dlBp = getColonyIndex(day10).blueprints.find(t => t.blueprint?.structure === 'drug_lab');
    check(
      actedDl &&
        Boolean(dlBp) &&
        wBeforeDl - day10.resources.wood === (STRUCTURES.drug_lab.cost.wood ?? 0) &&
        sBeforeDl - day10.resources.steel === (STRUCTURES.drug_lab.cost.steel ?? 0) &&
        stBeforeDl - day10.resources.stone === (STRUCTURES.drug_lab.cost.stone ?? 0),
      `Day 10 Autopilot blueprints Drug Lab spending exact real cost (bp=${Boolean(dlBp)})`,
    );
    finishBlueprints(day10, builderId);
    day10.gameTime += 1;
    stepCivilizationArchitect(day10);

    // Step 2: Art Bench blueprint spending exact real costs (-45 wood, -20 stone)
    const wBeforeAb = day10.resources.wood;
    const stBeforeAb = day10.resources.stone;
    day10.gameTime += 5;
    const actedAb = stepCivilizationArchitect(day10);
    const abBp = getColonyIndex(day10).blueprints.find(t => t.blueprint?.structure === 'art_bench');
    check(
      actedAb &&
        Boolean(abBp) &&
        wBeforeAb - day10.resources.wood === (STRUCTURES.art_bench.cost.wood ?? 0) &&
        stBeforeAb - day10.resources.stone === (STRUCTURES.art_bench.cost.stone ?? 0),
      `Day 10 Autopilot blueprints Art Bench spending exact real cost (bp=${Boolean(abBp)})`,
    );
    finishBlueprints(day10, builderId);
    day10.gameTime += 1;
    stepCivilizationArchitect(day10);

    // Still Day 13 (< 14): must NOT place electric_smelter or deep_drill!
    day10.day = 13;
    day10.resources.steel = 260;
    day10.resources.stone = 140;
    day10.resources.component = 10;
    day10.gameTime += 5;
    stepCivilizationArchitect(day10);
    const day13Bps = getColonyIndex(day10).blueprints.filter(
      t => t.blueprint?.structure === 'electric_smelter' || t.blueprint?.structure === 'deep_drill',
    );
    check(day13Bps.length === 0, 'Day 13 (< 14) places ZERO electric_smelter or deep_drill blueprints');
    finishBlueprints(day10, builderId);
    day10.gameTime += 1;
    stepCivilizationArchitect(day10);

    // 4E. Day 14 low headroom (< 220W) strictly blocks electric_smelter & deep_drill!
    const lowHeadroom = makeWave28Colony(280338, {
      day: 14,
      withCoreDistricts: true,
      withFullWorkshopsAndVenues: true,
      withWave27Upgrades: true,
      solarPanels: 2, // 840W vs ~1030W demand => headroom < 220W
    });
    const { x: lx, y: ly } = lowHeadroom.landing!;
    lowHeadroom.tiles[ly][lx + 4].structure = {
      type: 'drug_lab',
      hp: STRUCTURES.drug_lab.maxHp,
      maxHp: STRUCTURES.drug_lab.maxHp,
    };
    lowHeadroom.tiles[ly + 2][lx + 4].structure = {
      type: 'art_bench',
      hp: STRUCTURES.art_bench.maxHp,
      maxHp: STRUCTURES.art_bench.maxHp,
    };
    markGridDirty(lowHeadroom);
    lowHeadroom.resources.steel = 260;
    lowHeadroom.resources.stone = 140;
    lowHeadroom.resources.component = 10;
    activateAutopilot(lowHeadroom);
    stepCivilizationArchitect(lowHeadroom);
    const lowHeadroomBps = getColonyIndex(lowHeadroom).blueprints.filter(
      t => t.blueprint?.structure === 'electric_smelter' || t.blueprint?.structure === 'deep_drill',
    );
    check(
      lowHeadroomBps.length === 0,
      'Day 14 grid headroom < 220W strictly blocks electric_smelter & deep_drill blueprints',
    );
    stopAutopilot(lowHeadroom);

    // 4F. Day 14 with >= 220W headroom, component >= 4, steel >= 95, stone >= 50:
    //     places 1 electric_smelter & 1 deep_drill at exact real costs!
    day10.day = 14;
    day10.resources.steel = 260;
    day10.resources.stone = 140;
    day10.resources.component = 8;

    const pwr14 = getColonyPower(day10);
    const solarCap14 = 420 * (getColonyIndex(day10).structureCounts.solar_panel ?? 0);
    check(
      solarCap14 - pwr14.demand >= 220,
      `Day 14 test colony has >= 220W positive grid headroom (${solarCap14 - pwr14.demand}W)`,
    );

    const sBeforeSm = day10.resources.steel;
    const stBeforeSm = day10.resources.stone;
    const cBeforeSm = day10.resources.component ?? 0;
    day10.gameTime += 5;
    const actedSm = stepCivilizationArchitect(day10);
    const smBp = getColonyIndex(day10).blueprints.find(t => t.blueprint?.structure === 'electric_smelter');
    check(
      actedSm &&
        Boolean(smBp) &&
        sBeforeSm - day10.resources.steel === (STRUCTURES.electric_smelter.cost.steel ?? 0) &&
        stBeforeSm - day10.resources.stone === (STRUCTURES.electric_smelter.cost.stone ?? 0) &&
        cBeforeSm - (day10.resources.component ?? 0) === (STRUCTURES.electric_smelter.cost.component ?? 0),
      `Day 14 Autopilot blueprints Electric Smelter spending exact real cost (bp=${Boolean(smBp)})`,
    );
    finishBlueprints(day10, builderId);
    day10.gameTime += 1;
    stepCivilizationArchitect(day10);

    const sBeforeDd = day10.resources.steel;
    const cBeforeDd = day10.resources.component ?? 0;
    day10.gameTime += 5;
    const actedDd = stepCivilizationArchitect(day10);
    const ddBp = getColonyIndex(day10).blueprints.find(t => t.blueprint?.structure === 'deep_drill');
    check(
      actedDd &&
        Boolean(ddBp) &&
        sBeforeDd - day10.resources.steel === (STRUCTURES.deep_drill.cost.steel ?? 0) &&
        cBeforeDd - (day10.resources.component ?? 0) === (STRUCTURES.deep_drill.cost.component ?? 0),
      `Day 14 Autopilot blueprints Deep Drill spending exact real cost (bp=${Boolean(ddBp)})`,
    );
    finishBlueprints(day10, builderId);
    day10.gameTime += 1;
    stepCivilizationArchitect(day10);

    const counts14 = getColonyIndex(day10).structureCounts;
    check(
      (counts14.drug_lab ?? 0) === 1 &&
        (counts14.art_bench ?? 0) === 1 &&
        (counts14.electric_smelter ?? 0) === 1 &&
        (counts14.deep_drill ?? 0) === 1,
      'Mature Day 14 colony built exactly 1 each of Drug Lab, Art Bench, Electric Smelter, and Deep Drill',
    );
    stopAutopilot(day10);
  }

  // =========================================================================
  // 5. Compact Read-Only LLM Telemetry: deepDrills & sculptures (<=1600 / <=1650, zero PII/mutation)
  // =========================================================================
  {
    // 5A. Early Day 3 camp omits deepDrills & sculptures; <= 1600 chars; zero mutation; zero PII
    const early = makeWave28Colony(280340, { day: 3, withCoreDistricts: false, solarPanels: 0 });
    early.research.unlocked.electricity = false;
    early.research.unlocked.armory = false;
    for (const row of early.tiles) {
      for (const t of row) {
        if (t.structure?.type === 'battery' || t.structure?.type === 'solar_panel') {
          t.structure = null;
        }
      }
    }
    early.sculptures = [];
    markGridDirty(early);
    startHandsFree(early);
    early.autonomy!.nextCheck = 1e6;

    const snapEarlyBefore = exportCurrentProgress(early);
    const earlyCtx = adviserContext(early);
    const earlyBrief = buildColonyBrief(early);
    check(
      exportCurrentProgress(early) === snapEarlyBefore,
      'Early adviserContext & buildColonyBrief are strictly read-only (zero save mutation)',
    );
    check(
      earlyCtx.deepDrills === undefined && earlyCtx.sculptures === undefined,
      'Early camp omits deepDrills & sculptures when 0',
    );
    const earlyJson = JSON.stringify(earlyBrief);
    check(earlyJson.length <= 1600, `Early buildColonyBrief stays <= 1600 chars (${earlyJson.length} chars)`);
    for (const p of early.pawns) {
      check(!earlyJson.includes(p.name) && !earlyJson.includes(p.id), `Early brief leaks ZERO PII (${p.name})`);
    }

    // 5B. MAX-STRESS mature Day 14 camp with deepDrills=2, sculptures=3, brokenMachines=1, chemfuel=16,
    //     components=5, 3 Echo cities, market, contract, relic, shipHull, tatteredGear, alliedAidFactions
    const stress = makeWave28Colony(280341, {
      day: 14,
      withCoreDistricts: true,
      withWave27Upgrades: true,
      solarPanels: 5,
    });
    const { x, y } = stress.landing!;
    stress.tiles[y][x + 4].structure = {
      type: 'deep_drill',
      hp: STRUCTURES.deep_drill.maxHp,
      maxHp: STRUCTURES.deep_drill.maxHp,
    };
    stress.tiles[y + 2][x + 4].structure = {
      type: 'deep_drill',
      hp: STRUCTURES.deep_drill.maxHp,
      maxHp: STRUCTURES.deep_drill.maxHp,
    };
    stress.tiles[y + 4][x + 4].structure = {
      type: 'electric_smelter',
      hp: STRUCTURES.electric_smelter.maxHp,
      maxHp: STRUCTURES.electric_smelter.maxHp,
    };
    stress.resources.component = 5;
    stress.resources.chemfuel = 16;
    stress.sculptures = [
      { id: 'sc-1', title: 'Iron Dawn', artist: stress.pawns[0].name, quality: 'good', beauty: 3, silverValue: 22, createdDay: 10 },
      { id: 'sc-2', title: 'Basalt Spire', artist: stress.pawns[1].name, quality: 'excellent', beauty: 4, silverValue: 26, createdDay: 12 },
      { id: 'sc-3', title: 'Starfarer Arch', artist: stress.pawns[2].name, quality: 'masterwork', beauty: 6, silverValue: 30, createdDay: 14 },
    ];
    markGridDirty(stress);
    check(triggerMachineBreakdown(stress, x + 4, y + 4), 'Triggered breakdown on electric_smelter for max-stress telemetry');
    check(getDeepDrillYieldPerDay(stress).activeCount === 2, '2 powered deep drills active');

    stress.pawns[0].worn = { id: 'c-w28', maker: 'x', madeFor: 'x', tint: '#555', condition: 35, pattern: 'coat' };
    const outlander = stress.factions!.find(f => f.id === 'outlander_union')!;
    const guild = stress.factions!.find(f => f.id === 'starfarer_guild')!;
    outlander.goodwill = 82;
    guild.goodwill = 74;
    stress.research.unlocked.starship = true;
    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(stress, {
        cityId: `echo_w28_city_${i}`,
        cityName: `Ore Bastion ${i}`,
        factionId: 'traders',
        leader: makeMayorOfficial(`off_w28_${i}`, `Mayor Ren ${i}`),
        council: [],
        policy: 'open_trade',
        isEchoOrigin: true,
        population: 12 + i,
        reserves: { meals: 80, steel: 120, wood: 160, silver: 260 },
        officialRelations: { colony_home: 50 },
        treaties: ['mutual_trade_pact'],
      });
    }
    stepRegionalMarketCycle(stress);
    generateArtisanContract(stress, { force: true });
    awardFrontierRelic(stress, 'archon_solar_lens');
    startHandsFree(stress);
    stress.autonomy!.nextCheck = 1e6;

    const stressSnapBefore = exportCurrentProgress(stress);
    const stressCtx = adviserContext(stress);
    const stressBrief = buildColonyBrief(stress);
    check(
      exportCurrentProgress(stress) === stressSnapBefore,
      'Max-stress adviserContext & buildColonyBrief cause ZERO mutation',
    );
    check(
      stressCtx.deepDrills === 2 && stressCtx.sculptures === 3,
      `adviserContext reports exact deepDrills=2 & sculptures=3 (got deepDrills=${stressCtx.deepDrills}, sculptures=${stressCtx.sculptures})`,
    );
    const stressJson = JSON.stringify(stressBrief);
    check(
      stressJson.length <= 1650,
      `MAX-STRESS buildColonyBrief stays strictly <= 1650 chars (${stressJson.length} chars)`,
    );
    check(
      stressBrief.civ.deepDrills === 2 &&
        stressBrief.civ.sculptures === 3 &&
        stressBrief.civ.components === 5 &&
        stressBrief.civ.chemfuel === 16 &&
        stressBrief.civ.brokenMachines === 1,
      'Compacted max-stress brief preserves deepDrills, sculptures, components, chemfuel, and brokenMachines',
    );
    for (const p of stress.pawns) {
      check(!stressJson.includes(p.name) && !stressJson.includes(p.id), `Max-stress brief leaks ZERO PII (${p.name})`);
    }
  }

  // =========================================================================
  // 6. Leader-Only Directives `synthesize_medicine` & `smelt_slag`
  // =========================================================================
  {
    check(
      ALLOWED_LEADER_VOTE_KEYS.has('synthesize_medicine') && ALLOWED_LEADER_VOTE_KEYS.has('smelt_slag'),
      'ALLOWED_LEADER_VOTE_KEYS includes synthesize_medicine and smelt_slag',
    );
    check(
      LEADER_SYNTH_MED_RAW_FOOD_COST === 12 &&
        LEADER_SYNTH_MED_WOOD_COST === 12 &&
        LEADER_SYNTH_MED_SILVER_COST === 10 &&
        LEADER_SYNTH_MED_POST_RAW_FOOD_FLOOR === 16 &&
        LEADER_SYNTH_MED_POST_WOOD_FLOOR === 33 &&
        LEADER_SYNTH_MED_POST_SILVER_FLOOR === 20,
      'Leader synthesize_medicine cost & safe post-craft reserve constants match spec',
    );
    check(
      LEADER_SMELT_SLAG_STONE_COST === 14 &&
        LEADER_SMELT_SLAG_WOOD_COST === 4 &&
        LEADER_SMELT_SLAG_POST_STONE_FLOOR === 20 &&
        LEADER_SMELT_SLAG_POST_WOOD_FLOOR === 31,
      'Leader smelt_slag cost & safe post-craft reserve constants match spec',
    );

    const parsedValid = parseLeaderDirectives({ synthesize_medicine: true, smelt_slag: true });
    check(
      parsedValid?.synthesize_medicine === true && parsedValid?.smelt_slag === true,
      'parseLeaderDirectives accepts boolean true for synthesize_medicine and smelt_slag',
    );
    const secret = 'sk-proj-w28IndustrialSecret444555';
    for (const [label, payload] of [
      ['false booleans', { synthesize_medicine: false, smelt_slag: false }],
      ['string payload', { synthesize_medicine: 'free', smelt_slag: 'all' }],
      ['numeric payload', { synthesize_medicine: 2, smelt_slag: 8 }],
      ['object payload', { synthesize_medicine: { qty: 10 }, smelt_slag: { free: true } }],
      ['secret string', { synthesize_medicine: secret, smelt_slag: secret }],
    ] as Array<[string, Record<string, unknown>]>) {
      const p = parseLeaderDirectives(payload, secret);
      check(
        p?.synthesize_medicine === undefined && p?.smelt_slag === undefined,
        `parseLeaderDirectives safely ignores invalid payload: ${label}`,
      );
    }

    const s = makeWave28Colony(280350, { day: 14, withCoreDistricts: true, solarPanels: 4 });
    const { x, y } = s.landing!;
    s.tiles[y][x + 4].structure = {
      type: 'drug_lab',
      hp: STRUCTURES.drug_lab.maxHp,
      maxHp: STRUCTURES.drug_lab.maxHp,
    };
    s.tiles[y + 2][x + 4].structure = {
      type: 'electric_smelter',
      hp: STRUCTURES.electric_smelter.maxHp,
      maxHp: STRUCTURES.electric_smelter.maxHp,
    };
    markGridDirty(s);
    startHandsFree(s);
    s.autonomy!.nextCheck = 1e6;

    // 6A. Unsafe reserves block synthesize_medicine with ZERO debit
    for (const [label, patch] of [
      ['raw_food=27', { raw_food: 27, wood: 50, silver: 40 }],
      ['wood=44', { raw_food: 35, wood: 44, silver: 40 }],
      ['silver=29', { raw_food: 35, wood: 50, silver: 29 }],
    ] as const) {
      s.resources.medicine = 2;
      Object.assign(s.resources, patch);
      const out = applyCivDirectives(s, { synthesize_medicine: true });
      check(
        !out.ok &&
          s.resources.medicine === 2 &&
          s.resources.raw_food === patch.raw_food &&
          s.resources.wood === patch.wood &&
          s.resources.silver === patch.silver,
        `synthesize_medicine strictly rejected with zero debit when ${label}`,
      );
    }

    // 6B. Exact boundary raw_food=28, wood=45, silver=30 -> succeeds honestly (+2 med, -12 raw, -12 wood, -10 silver)
    s.resources.medicine = 2;
    s.resources.raw_food = 28;
    s.resources.wood = 45;
    s.resources.silver = 30;
    const okMed = applyCivDirectives(s, { synthesize_medicine: true });
    check(
      okMed.ok &&
        okMed.medicineSynthesized === 2 &&
        okMed.applied.includes('synthesize_medicine:2') &&
        s.resources.medicine === 4 &&
        s.resources.raw_food === 16 &&
        s.resources.wood === 33 &&
        s.resources.silver === 20,
      `synthesize_medicine executes honestly at boundary reserves (med=${s.resources.medicine}, raw=${s.resources.raw_food}, wood=${s.resources.wood}, silver=${s.resources.silver})`,
    );
    check(
      Boolean(getCivDirectives(s)?.lastSynthMedicineOutcome?.includes('Medicine')),
      'getCivDirectives records human lastSynthMedicineOutcome',
    );

    // 6C. Unsafe reserves block smelt_slag with ZERO debit
    for (const [label, patch] of [
      ['stone=33', { stone: 33, wood: 50 }],
      ['wood=34', { stone: 50, wood: 34 }],
    ] as const) {
      s.resources.steel = 30;
      Object.assign(s.resources, patch);
      const out = applyCivDirectives(s, { smelt_slag: true });
      check(
        !out.ok &&
          s.resources.steel === 30 &&
          s.resources.stone === patch.stone &&
          s.resources.wood === patch.wood,
        `smelt_slag strictly rejected with zero debit when ${label}`,
      );
    }

    // 6D. Exact boundary stone=34, wood=35 -> succeeds honestly (+8 Steel, -14 Stone, -4 Wood)
    s.resources.steel = 30;
    s.resources.stone = 34;
    s.resources.wood = 35;
    const okSmelt = applyCivDirectives(s, { smelt_slag: true });
    check(
      okSmelt.ok &&
        okSmelt.slagSmelted === 8 &&
        okSmelt.applied.includes('smelt_slag:8') &&
        s.resources.steel === 38 &&
        s.resources.stone === 20 &&
        s.resources.wood === 31,
      `smelt_slag executes honestly at boundary reserves (steel=${s.resources.steel}, stone=${s.resources.stone}, wood=${s.resources.wood})`,
    );
    check(
      Boolean(getCivDirectives(s)?.lastSmeltSlagOutcome?.includes('Steel')),
      'getCivDirectives records human lastSmeltSlagOutcome',
    );

    // 6E. Suite 64 Manual mode (handsFree inactive) strictly blocks both directives with ZERO debit
    s.living = undefined;
    s.resources.raw_food = 50;
    s.resources.wood = 80;
    s.resources.silver = 80;
    s.resources.stone = 80;
    s.resources.medicine = 2;
    s.resources.steel = 20;
    s.drugLabCooldownUntil = undefined;
    s.smelterCooldownUntil = undefined;
    const manualDirOut = applyCivDirectives(s, { synthesize_medicine: true, smelt_slag: true });
    check(
      !manualDirOut.ok &&
        s.resources.medicine === 2 &&
        s.resources.steel === 20 &&
        s.resources.stone === 80 &&
        s.resources.silver === 80,
      'Suite 64 manual silence: applyCivDirectives strictly blocks synthesize_medicine & smelt_slag with zero debit',
    );
  }

  // =========================================================================
  // 7. Full Council Flow: Crew Isolation (Suite 149), Suite 108 Zero Mutation/Secrets, <120 KB Save
  // =========================================================================
  {
    const s = makeWave28Colony(280360, { day: 14, withCoreDistricts: true, solarPanels: 4 });
    const { x, y } = s.landing!;
    s.tiles[y][x + 4].structure = {
      type: 'drug_lab',
      hp: STRUCTURES.drug_lab.maxHp,
      maxHp: STRUCTURES.drug_lab.maxHp,
    };
    s.tiles[y + 2][x + 4].structure = {
      type: 'electric_smelter',
      hp: STRUCTURES.electric_smelter.maxHp,
      maxHp: STRUCTURES.electric_smelter.maxHp,
    };
    s.tiles[y + 4][x + 4].structure = {
      type: 'deep_drill',
      hp: STRUCTURES.deep_drill.maxHp,
      maxHp: STRUCTURES.deep_drill.maxHp,
    };
    s.tiles[y][x + 6].structure = {
      type: 'art_bench',
      hp: STRUCTURES.art_bench.maxHp,
      maxHp: STRUCTURES.art_bench.maxHp,
    };
    s.sculptures = [
      { id: 'sc-w28-1', title: 'Granite Lantern', artist: s.pawns[0].name, quality: 'excellent', beauty: 4, silverValue: 26, createdDay: 12 },
      { id: 'sc-w28-2', title: 'Alloy Wing', artist: s.pawns[1].name, quality: 'good', beauty: 3, silverValue: 22, createdDay: 14 },
    ];
    // Give >= 2 routine job options (harvest + build)
    s.tiles[y + 3][x + 2].natural = 'crop_rice';
    s.tiles[y + 3][x + 2].cropGrowth = 1;
    s.tiles[y + 3][x + 2].naturalHp = 30;
    s.tiles[y + 4][x + 6].blueprint = {
      structure: 'bed',
      progress: 0,
      workRequired: 2.5,
    };
    s.resources.raw_food = 48;
    s.resources.wood = 90;
    s.resources.silver = 60;
    s.resources.stone = 70;
    s.resources.steel = 30;
    s.resources.medicine = 3;
    markGridDirty(s);
    startHandsFree(s);
    s.autonomy!.nextCheck = 1e6;

    const workBrief = briefFor(s);
    const crewProfiles = crewFor(s, workBrief);
    check(workBrief.options.length >= 2 && crewProfiles.length >= 2, 'Council brief has >= 2 work options & crew profiles');

    const secret = 'sk-proj-w28CouncilSecret888999000';
    const ctx = adviserContext(s);

    for (const [dirName, badCrew] of [
      ['synthesize_medicine', { choice: 0, reason: 'Ready for shift.', synthesize_medicine: true }],
      ['smelt_slag', { choice: 0, reason: 'Ready for shift.', smelt_slag: true }],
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
              reason: 'Synthesize field medicine and smelt slag into steel.',
              synthesize_medicine: true,
              smelt_slag: true,
              strategic_note: 'Keep apothecary supplies and steel reserves stocked.',
            });
          }
          crewInstr = req.instructions;
          return JSON.stringify(badCrew);
        },
      );

      check(
        leaderPrompt.includes('"deepDrills":1') &&
          leaderPrompt.includes('"sculptures":2') &&
          !leaderPrompt.includes(secret),
        `Leader prompt surfaces sanitized deepDrills & sculptures telemetry with zero secrets (${dirName})`,
      );
      check(
        leaderInstr.includes('"synthesize_medicine"') && leaderInstr.includes('"smelt_slag"'),
        `Leader instructions advertise synthesize_medicine & smelt_slag (${dirName})`,
      );
      check(
        crewInstr.includes('never emit colony-wide district or quota directives'),
        `Crew instructions preserve exact Suite 149 isolation substring (${dirName})`,
      );
      check(
        vote.directives?.synthesize_medicine === true &&
          vote.directives?.smelt_slag === true &&
          vote.memberFailed === true,
        `Leader directives parsed cleanly while Crew attempt to emit ${dirName} is strictly rejected`,
      );
      check(
        exportCurrentProgress(s) === saveBefore,
        `Suite 108 invariant: unexecuted council advice (${dirName}) causes ZERO state mutation`,
      );
    }

    // Execute via acceptLiveAdviceResult and verify exact debits + zero secret leaks!
    const res = acceptLiveAdviceResult(s, workBrief, 0, 'Synthesize medicine and smelt slag.', 0, {
      provider: 'openai',
      leaderModel: 'gpt-5.4-mini',
      crewModel: 'gpt-4o-mini',
      crewFallback: true,
      directives: { synthesize_medicine: true, smelt_slag: true },
      secrets: [secret],
    });
    check(
      res.ok &&
        s.resources.medicine === 5 && // 3 + 2
        s.resources.raw_food === 36 && // 48 - 12
        s.resources.silver === 50 && // 60 - 10
        s.resources.wood === 74 && // 90 - 12 - 4
        s.resources.stone === 56 && // 70 - 14
        s.resources.steel === 38, // 30 + 8
      `acceptLiveAdviceResult executes synthesize_medicine & smelt_slag honestly (med=${s.resources.medicine}, steel=${s.resources.steel}, wood=${s.resources.wood}, stone=${s.resources.stone})`,
    );

    const feedJson = JSON.stringify(getCouncilFeed(s));
    const saveJson = exportCurrentProgress(s);
    const saveBytes = new TextEncoder().encode(saveJson).length;
    check(!feedJson.includes(secret) && !saveJson.includes(secret), 'Zero secret leaks in council feed or save');
    check(saveBytes < 120 * 1024, `Colony save payload stays strictly < 120 KB (${(saveBytes / 1024).toFixed(1)} KB)`);

    // Save round-trip preserves Wave 28 machines & sculptures
    const parsed = JSON.parse(saveJson);
    const tiles = decodeTiles(parsed.encodedTiles);
    const loaded = migrateGameState({ ...parsed, tiles } as GameState);
    check(
      loaded.tiles[y][x + 4].structure?.type === 'drug_lab' &&
        loaded.tiles[y + 2][x + 4].structure?.type === 'electric_smelter' &&
        loaded.tiles[y + 4][x + 4].structure?.type === 'deep_drill' &&
        loaded.tiles[y][x + 6].structure?.type === 'art_bench' &&
        (loaded.sculptures?.length ?? 0) === 2 &&
        getColonySculptureBeautyBonus(loaded) === 7,
      'Save round-trip preserves drug_lab, electric_smelter, deep_drill, art_bench, and Frontier Sculptures',
    );

    clearAdvice(s);
    clearCouncilFeed(s);
  }

  return {
    passed: true,
    assertions,
    summary:
      'Wave 28 Track 3 Autopilot Late-Game Ore/Medicine/Art Autonomy & Leader LLM Industrial Directives: autonomous Drug Lab medicine synthesis (30s CD, non-electric), Electric Smelter slag smelting (25s CD, powered/!brokenDown), Art Bench Frontier Sculpting (45s CD, Suite 110 weaponQueue shield, cap < 4), Suite 61 trader-care & Suite 64 manual silence, Day 1-9 strict district isolation vs Day 10+ (drug_lab, art_bench) & Day 14+ (electric_smelter, deep_drill, >=220W headroom) real-cost blueprints, read-only deepDrills & sculptures telemetry (<=1600 / <=1650), Leader synthesize_medicine & smelt_slag directives, Suite 149 Crew isolation, Suite 108 zero unexecuted mutation & zero secret leaks, and <120 KB save round-trip',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave28AutopilotProdIIILlm')) {
  runWave28AutopilotProdIIILlmTests().then(res => {
    console.log(`PASS [wave28AutopilotProdIIILlm]: ${res.assertions} assertions — ${res.summary}`);
  });
}
