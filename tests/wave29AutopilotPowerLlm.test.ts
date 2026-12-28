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
  LEADER_REFUEL_CHEMFUEL_MIN,
  LEADER_REFUEL_THRESHOLD,
  LEADER_REFUEL_WOOD_MIN,
  parseLeaderDirectives,
  requestCouncilAdvice,
} from '../src/game/ai/adviser';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { stepCivilizationArchitect } from '../src/game/ai/neighborhood';
import {
  AUTO_LOAD_SHED_COOLDOWN_SEC,
  AUTO_LOAD_SHED_DEFICIT_NET_W,
  AUTO_LOAD_SHED_DEFICIT_STORED_WH,
  AUTO_LOAD_SHED_RECOVER_NET_W,
  AUTO_LOAD_SHED_RECOVER_STORED_WH,
  AUTO_REFUEL_CHEMFUEL_MIN,
  AUTO_REFUEL_GENERATOR_COOLDOWN_SEC,
  AUTO_REFUEL_THRESHOLD,
  AUTO_REFUEL_WOOD_MIN,
  releaseIndustry,
  stepAutoIndustry,
  stepAutonomousMachineMaintenance,
} from '../src/game/autoIndustry';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import {
  getColonyPower,
  getColonyPowerBreakdown,
  getSteamGeysers,
  getWindTurbineOutput,
  isColonyLoadShedActive,
  isSteamGeyserTile,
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
          ...(st === 'wood_generator' || st === 'chemfuel_generator' ? { fuelLevel: 0.5 } : {}),
          history: { id: `w29-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function makeWave29Colony(
  seed = 290301,
  opts?: {
    day?: number;
    hour?: number;
    withCoreDistricts?: boolean;
    withFullWorkshopsAndVenues?: boolean;
    solarPanels?: number;
    batteries?: number;
    turrets?: number;
    electricity?: boolean;
  },
): GameState {
  const s = runWithClock({ rng: seed, sequence: 99000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 29 Power ${seed}`,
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
    day: opts?.day ?? 8,
    hour: opts?.hour ?? 12,
    season: 'spring',
    gameTime: (opts?.day ?? 8) * 120,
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
    batteryCharge: 600,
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
    steel: 240,
    raw_food: 42,
    meal: 36,
    medicine: 12,
    silver: 220,
    component: 10,
    chemfuel: 16,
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
  const solarCount = opts?.solarPanels ?? 1;
  for (let i = 0; i < solarCount; i++) {
    place(-5 + i * 2, -4, 'solar_panel');
  }
  const batteryCount = opts?.batteries ?? 2;
  for (let i = 0; i < batteryCount; i++) {
    place(3 + i * 2, -2, 'battery');
  }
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
    // Spacious Production Hall (9x5)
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
      buildBoxRoom(s, x + 1, y - 10, 4, 4, 'wood_wall', 'wood_floor');
      place(2, -9, 'med_bed');
      buildBoxRoom(s, x + 6, y - 10, 4, 4, 'stone_wall', 'stone_floor');
      place(7, -9, 'cooler');
      place(8, -9, 'shelf');
      const turretCount = opts?.turrets ?? 2;
      for (let i = 0; i < turretCount; i++) {
        place(6, -2 + i * 2, 'turret');
      }
      place(6, 2, 'sandbag');
      place(6, 3, 'sandbag');
      place(6, 4, 'sandbag');
      place(6, 5, 'sandbag');
    }
  }

  const names = ['MayorTalia', 'EngineerBram', 'GridTechSera', 'BuilderNolan'];
  const ids = ['w29-mayor-talia', 'w29-eng-bram', 'w29-grid-sera', 'w29-build-nolan'];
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

  s.research.unlocked.electricity = opts?.electricity ?? true;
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

export async function runWave29AutopilotPowerLlmTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`[wave29AutopilotPowerLlm] Assertion failed: ${msg}`);
  };

  // =========================================================================
  // 1. Autonomous Wood & Chemfuel Generator Refueling (20s CD, Real Cost, Suites 61 & 64)
  // =========================================================================
  {
    check(
      AUTO_REFUEL_GENERATOR_COOLDOWN_SEC === 20 &&
        AUTO_REFUEL_THRESHOLD === 0.35 &&
        AUTO_REFUEL_WOOD_MIN === 55 &&
        AUTO_REFUEL_CHEMFUEL_MIN === 4,
      'Exported autonomous generator refuel constants match exact Wave 29 thresholds',
    );

    const s = makeWave29Colony(290301, { solarPanels: 0, batteries: 0 });
    const { x, y } = s.landing!;
    const wx = x + 4;
    const wy = y;
    const cx = x + 6;
    const cy = y;
    s.tiles[wy][wx].structure = {
      type: 'wood_generator',
      hp: STRUCTURES.wood_generator.maxHp,
      maxHp: STRUCTURES.wood_generator.maxHp,
      fuelLevel: 0,
    };
    s.tiles[cy][cx].structure = {
      type: 'chemfuel_generator',
      hp: STRUCTURES.chemfuel_generator.maxHp,
      maxHp: STRUCTURES.chemfuel_generator.maxHp,
      fuelLevel: 0.2,
    };
    s.resources.wood = 70;
    s.resources.chemfuel = 6;
    markGridDirty(s);

    // 1A. Suite 64 Manual silence (Autopilot OFF) -> ZERO refuel, ZERO debit
    const manualRes = stepAutonomousMachineMaintenance(s);
    check(
      !manualRes.acted &&
        s.tiles[wy][wx].structure!.fuelLevel === 0 &&
        s.tiles[cy][cx].structure!.fuelLevel === 0.2 &&
        s.resources.wood === 70 &&
        s.resources.chemfuel === 6,
      'Suite 64 manual silence: Autopilot OFF never refuels generators (zero debit)',
    );

    // 1B. Suite 61 Hands-Free without autopilot.enabled -> ZERO refuel
    startHandsFree(s);
    activateAutopilot(s);
    s.autopilot!.enabled = false;
    const hfOnlyRes = stepAutonomousMachineMaintenance(s);
    check(
      !hfOnlyRes.acted &&
        s.tiles[wy][wx].structure!.fuelLevel === 0 &&
        s.resources.wood === 70 &&
        s.resources.chemfuel === 6,
      'Suite 61 silence: handsFree without autopilot.enabled never refuels generators',
    );

    // 1C. Suite 61 active trader care -> strictly blocked
    activateAutopilot(s);
    s.care = {
      version: 1,
      next: s.gameTime + 60,
      serial: 1,
      active: {
        id: 'care-trader-w29',
        plan: 'care-trader-w29-plan',
        kind: 'trader',
        actor: s.pawns[0].id,
        start: s.gameTime,
        at: { x, y },
      },
    };
    const traderCareRes = stepAutonomousMachineMaintenance(s);
    check(
      !traderCareRes.acted &&
        traderCareRes.reason === 'trader_care' &&
        s.tiles[wy][wx].structure!.fuelLevel === 0 &&
        s.resources.wood === 70 &&
        s.resources.chemfuel === 6,
      'Suite 61 trader-care silence: active trader care strictly blocks autonomous refueling',
    );
    s.care = undefined;

    // 1D. Active raid -> strictly blocked
    s.defense = { active: true, startedAt: s.gameTime, raidersTotal: 2, edge: 'east' } as unknown as GameState['defense'];
    const raidRes = stepAutonomousMachineMaintenance(s);
    check(!raidRes.acted && s.resources.wood === 70 && s.resources.chemfuel === 6, 'Active raid blocks autonomous refueling');
    s.defense = undefined;

    // 1E. Reserve guards block refueling when wood < 55 & chemfuel < 4 (zero debit!)
    s.resources.wood = AUTO_REFUEL_WOOD_MIN - 1; // 54
    s.resources.chemfuel = AUTO_REFUEL_CHEMFUEL_MIN - 1; // 3
    const lowFuelRes = stepAutonomousMachineMaintenance(s);
    check(
      !lowFuelRes.acted &&
        s.tiles[wy][wx].structure!.fuelLevel === 0 &&
        s.tiles[cy][cx].structure!.fuelLevel === 0.2 &&
        s.resources.wood === 54 &&
        s.resources.chemfuel === 3,
      'Reserve guards (wood < 55 and chemfuel < 4) strictly block autonomous refueling',
    );

    // 1F. Broken-down wood_generator with 0 components is skipped (no free repair, no refueling broken machine)
    s.resources.component = 0;
    s.resources.wood = 80;
    s.resources.chemfuel = 0;
    check(triggerMachineBreakdown(s, wx, wy), 'Triggered breakdown on wood_generator');
    const brokenGenRes = stepAutonomousMachineMaintenance(s);
    check(
      !brokenGenRes.acted && s.tiles[wy][wx].structure!.fuelLevel === 0 && s.resources.wood === 80,
      'Broken-down wood_generator is not refueled while offline with 0 components',
    );
    s.tiles[wy][wx].structure!.brokenDown = false;
    markGridDirty(s);

    // 1G. Exact boundary wood=55 -> refuels driest wood_generator (fuelLevel 0 -> 1, exact -22 wood!)
    s.resources.wood = AUTO_REFUEL_WOOD_MIN; // 55
    s.resources.chemfuel = AUTO_REFUEL_CHEMFUEL_MIN; // 4
    const refuelWood = stepAutonomousMachineMaintenance(s);
    check(
      refuelWood.acted &&
        refuelWood.kind === 'refuel_generator' &&
        refuelWood.structure === 'wood_generator' &&
        s.tiles[wy][wx].structure!.fuelLevel === 1 &&
        s.resources.wood === 33 && // 55 - 22
        getColonyPowerBreakdown(s).woodGenW === 1000,
      `Autopilot refuels dry wood_generator at exact boundary (wood=${s.resources.wood}, fuel=${s.tiles[wy][wx].structure!.fuelLevel}, W=${getColonyPowerBreakdown(s).woodGenW})`,
    );

    // 1H. Bounded 20s cooldown blocks immediate refuel of second dry generator (chemfuel_generator)
    s.gameTime += AUTO_REFUEL_GENERATOR_COOLDOWN_SEC - 5;
    const cdRes = stepAutonomousMachineMaintenance(s);
    check(
      !cdRes.acted &&
        s.tiles[cy][cx].structure!.fuelLevel === 0.2 &&
        s.resources.chemfuel === 4,
      '20s bounded cooldown blocks repeat refueling before cooldown elapses',
    );

    // 1I. After 20s cooldown, stepAutoIndustry end-to-end refuels chemfuel_generator (fuel 0.2 -> 1, exact -4 chemfuel!)
    s.autoIndustry = { version: 1, quotas: { manual: { paused: true } } };
    s.gameTime += 6;
    stepAutoIndustry(s);
    check(
      s.tiles[cy][cx].structure!.fuelLevel === 1 &&
        s.resources.chemfuel === 0 && // 4 - ceil(0.8 * 5) = 0
        getColonyPowerBreakdown(s).chemfuelGenW === 1000,
      `stepAutoIndustry end-to-end refuels dry chemfuel_generator after 20s CD (chemfuel=${s.resources.chemfuel}, fuel=${s.tiles[cy][cx].structure!.fuelLevel})`,
    );

    // 1J. Healthy fuelLevel >= 0.35 (e.g. 0.35) does NOT trigger refueling
    s.tiles[wy][wx].structure!.fuelLevel = AUTO_REFUEL_THRESHOLD; // 0.35
    s.resources.wood = 120;
    s.gameTime += AUTO_REFUEL_GENERATOR_COOLDOWN_SEC + 5;
    const healthyRes = stepAutonomousMachineMaintenance(s);
    check(
      !healthyRes.acted &&
        s.tiles[wy][wx].structure!.fuelLevel === 0.35 &&
        s.resources.wood === 120,
      'Generator with fuelLevel === 0.35 (>= 0.35) is not refueled early',
    );

    // 1K. releaseIndustry resets generatorRefuelCooldown WeakMap cleanly
    s.tiles[wy][wx].structure!.fuelLevel = 0.1;
    const refuelBeforeRelease = stepAutonomousMachineMaintenance(s);
    check(refuelBeforeRelease.acted && refuelBeforeRelease.kind === 'refuel_generator', 'Refueled generator prior to release check');
    s.tiles[wy][wx].structure!.fuelLevel = 0.1;
    s.resources.wood = 100;
    releaseIndustry(s);
    const refuelAfterRelease = stepAutonomousMachineMaintenance(s);
    check(
      refuelAfterRelease.acted &&
        refuelAfterRelease.kind === 'refuel_generator' &&
        s.tiles[wy][wx].structure!.fuelLevel === 1,
      'releaseIndustry resets generatorRefuelCooldown WeakMap cleanly',
    );

    releaseIndustry(s);
    stopAutopilot(s);
  }

  // =========================================================================
  // 2. Autonomous Emergency Load Shedding Toggle & Recovery (power_switch, 25s CD)
  // =========================================================================
  {
    check(
      AUTO_LOAD_SHED_COOLDOWN_SEC === 25 &&
        AUTO_LOAD_SHED_DEFICIT_NET_W === -60 &&
        AUTO_LOAD_SHED_DEFICIT_STORED_WH === 60 &&
        AUTO_LOAD_SHED_RECOVER_NET_W === 250 &&
        AUTO_LOAD_SHED_RECOVER_STORED_WH === 300,
      'Exported autonomous load-shedding constants match exact Wave 29 thresholds',
    );

    const s = makeWave29Colony(290305, {
      solarPanels: 1, // 420 W
      batteries: 1, // 600 Wh max
      withCoreDistricts: false,
    });
    const { x, y } = s.landing!;
    // Demand: research_bench (80W) + turret (150W) + fabrication_bench (250W) + electric_smelter (175W) = 655W
    // Generated: 420W -> netW = -235W (< -60W)!
    // When shed ON: fabrication_bench & electric_smelter drop to 0W -> demand = 230W -> netW = +190W (powered, < 250W!)
    s.tiles[y][x + 4].structure = { type: 'turret', hp: STRUCTURES.turret.maxHp, maxHp: STRUCTURES.turret.maxHp };
    s.tiles[y + 2][x + 4].structure = {
      type: 'fabrication_bench',
      hp: STRUCTURES.fabrication_bench.maxHp,
      maxHp: STRUCTURES.fabrication_bench.maxHp,
    };
    s.tiles[y + 4][x + 4].structure = {
      type: 'electric_smelter',
      hp: STRUCTURES.electric_smelter.maxHp,
      maxHp: STRUCTURES.electric_smelter.maxHp,
    };
    s.tiles[y][x + 6].structure = {
      type: 'power_switch',
      hp: STRUCTURES.power_switch.maxHp,
      maxHp: STRUCTURES.power_switch.maxHp,
      switchOff: false,
    };
    s.batteryCharge = 40; // < 60 Wh
    markGridDirty(s);

    const beforeBreakdown = getColonyPowerBreakdown(s);
    check(
      beforeBreakdown.netW < AUTO_LOAD_SHED_DEFICIT_NET_W &&
        beforeBreakdown.storedWh < AUTO_LOAD_SHED_DEFICIT_STORED_WH &&
        !isColonyLoadShedActive(s),
      `Deficit setup verified (netW=${beforeBreakdown.netW}, storedWh=${beforeBreakdown.storedWh})`,
    );

    // 2A. Suite 64 Manual silence -> never flips switch!
    const manualShed = stepAutonomousMachineMaintenance(s);
    check(!manualShed.acted && !isColonyLoadShedActive(s), 'Suite 64 manual silence: Autopilot OFF never toggles power_switch');

    // 2B. Stored battery >= 60 Wh -> holds off emergency load shedding
    activateAutopilot(s);
    s.batteryCharge = 80;
    const bufferedShed = stepAutonomousMachineMaintenance(s);
    check(!bufferedShed.acted && !isColonyLoadShedActive(s), 'Battery storedWh >= 60 prevents premature emergency load shedding');

    // 2C. Deficit (netW < -60 && storedWh < 60) -> flips power_switch ON, protecting critical defenses!
    s.batteryCharge = 40;
    const shedOn = stepAutonomousMachineMaintenance(s);
    const afterShedOn = getColonyPowerBreakdown(s);
    check(
      shedOn.acted &&
        shedOn.kind === 'toggle_load_shed' &&
        shedOn.structure === 'power_switch' &&
        shedOn.loadShedActive === true &&
        isColonyLoadShedActive(s) &&
        getColonyPower(s).powered &&
        afterShedOn.demandW < beforeBreakdown.demandW,
      `Emergency load shedding flips switch ON during deficit (demand ${beforeBreakdown.demandW}W -> ${afterShedOn.demandW}W, netW=${afterShedOn.netW}W)`,
    );

    // 2D. Bounded 25s cooldown blocks immediate flip back OFF even with high battery charge
    s.batteryCharge = 500;
    s.gameTime += AUTO_LOAD_SHED_COOLDOWN_SEC - 5;
    const cdShed = stepAutonomousMachineMaintenance(s);
    check(!cdShed.acted && isColonyLoadShedActive(s), '25s bounded cooldown blocks immediate load-shed flip back OFF');

    // 2E. After 25s cooldown, if netW < 250 AND storedWh < 300, stay ON!
    s.batteryCharge = 120; // storedWh < 300, netW = +190 < 250
    s.gameTime += 6;
    const stayShed = stepAutonomousMachineMaintenance(s);
    check(!stayShed.acted && isColonyLoadShedActive(s), 'Load shedding stays ON while netW < 250 and storedWh < 300');

    // 2F. Once battery recovers to storedWh >= 300 -> flips switch back OFF cleanly!
    s.batteryCharge = 320;
    const shedOffByBattery = stepAutonomousMachineMaintenance(s);
    check(
      shedOffByBattery.acted &&
        shedOffByBattery.kind === 'toggle_load_shed' &&
        shedOffByBattery.loadShedActive === false &&
        !isColonyLoadShedActive(s),
      'Emergency load shedding flips back OFF once storedWh >= 300',
    );

    // 2G. Verify recovery via netW >= 250 (even with low storedWh) + releaseIndustry cooldown reset!
    s.batteryCharge = 25;
    releaseIndustry(s);
    const shedOn2 = stepAutonomousMachineMaintenance(s);
    check(shedOn2.acted && isColonyLoadShedActive(s), 'releaseIndustry resets powerLoadShedCooldown WeakMap cleanly');
    // Add a wood_generator (+1000W) so netW >= 250 while storedWh remains 25 (< 300)
    s.tiles[y - 2][x + 6].structure = {
      type: 'wood_generator',
      hp: STRUCTURES.wood_generator.maxHp,
      maxHp: STRUCTURES.wood_generator.maxHp,
      fuelLevel: 1,
    };
    markGridDirty(s);
    s.gameTime += AUTO_LOAD_SHED_COOLDOWN_SEC + 1;
    const shedOffByNetW = stepAutonomousMachineMaintenance(s);
    check(
      shedOffByNetW.acted &&
        shedOffByNetW.kind === 'toggle_load_shed' &&
        shedOffByNetW.loadShedActive === false &&
        !isColonyLoadShedActive(s),
      `Load shedding flips back OFF once netW >= 250 even with low storedWh (netW=${getColonyPowerBreakdown(s).netW}W)`,
    );

    releaseIndustry(s);
    stopAutopilot(s);
  }

  // =========================================================================
  // 3. Day 1-7 Strict Isolation vs Day 8+ Real-Cost Power Grid Scaling
  // =========================================================================
  {
    const w29GenTypes: StructureType[] = [
      'geothermal_generator',
      'wind_turbine',
      'chemfuel_generator',
      'wood_generator',
    ];

    // 3A. STRICT Day 1-7 isolation (Day 5 & Day 7 with tight power + huge resources -> ZERO Wave 29 generators!)
    for (const isoDay of [5, 7] as const) {
      const iso = makeWave29Colony(290320 + isoDay, {
        day: isoDay,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
        solarPanels: 0,
        batteries: 1,
      });
      iso.resources.steel = 400;
      iso.resources.wood = 350;
      iso.resources.component = 16;
      iso.resources.chemfuel = 30;
      activateAutopilot(iso);
      for (let i = 0; i < 3; i++) {
        iso.gameTime += 5;
        stepCivilizationArchitect(iso);
        const w29Bps = getColonyIndex(iso).blueprints.filter(t => w29GenTypes.includes(t.blueprint!.structure));
        check(
          w29Bps.length === 0,
          `Day ${isoDay} step ${i + 1} places ZERO Wave 29 power generator blueprints (strict Day 1-7 isolation)`,
        );
        finishBlueprints(iso, iso.pawns[0].id);
        iso.gameTime += 1;
        stepCivilizationArchitect(iso);
      }
      stopAutopilot(iso);
    }

    // 3B. Day 8 without electricity unlocked, without core districts, or with ample netW >= 180 -> ZERO Wave 29 generators
    {
      const noTech = makeWave29Colony(290330, {
        day: 8,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
        solarPanels: 0,
        electricity: false,
      });
      activateAutopilot(noTech);
      stepCivilizationArchitect(noTech);
      const bps = getColonyIndex(noTech).blueprints.filter(t => w29GenTypes.includes(t.blueprint!.structure));
      check(bps.length === 0, 'Day 8 without electricity unlocked places ZERO Wave 29 generators');
      stopAutopilot(noTech);
    }
    {
      const noCore = makeWave29Colony(290331, {
        day: 8,
        withCoreDistricts: false,
        solarPanels: 0,
      });
      activateAutopilot(noCore);
      stepCivilizationArchitect(noCore);
      const bps = getColonyIndex(noCore).blueprints.filter(t => w29GenTypes.includes(t.blueprint!.structure));
      check(bps.length === 0, 'Day 8 without core Production Hall + Social Venues places ZERO Wave 29 generators');
      stopAutopilot(noCore);
    }
    {
      const ampleGrid = makeWave29Colony(290332, {
        day: 8,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
        solarPanels: 4, // 1680W vs ~490W demand => netW > 1100W >= 180W
      });
      activateAutopilot(ampleGrid);
      stepCivilizationArchitect(ampleGrid);
      const bps = getColonyIndex(ampleGrid).blueprints.filter(t => w29GenTypes.includes(t.blueprint!.structure));
      check(
        getColonyPowerBreakdown(ampleGrid).netW >= 180 && bps.length === 0,
        `Day 8 with comfortable power headroom (netW=${getColonyPowerBreakdown(ampleGrid).netW}W) places ZERO extra generators`,
      );
      stopAutopilot(ampleGrid);
    }

    // 3C. Day 8 tight headroom + untapped Steam Geyser + steel >= 200, component >= 7 -> blueprints Geothermal Generator at exact real cost!
    {
      const geo = makeWave29Colony(290335, {
        day: 8,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
        solarPanels: 2, // 840W vs 490W + 2*350W sun_lamps = 1190W demand => netW = -350W < 180W
      });
      const { x, y } = geo.landing!;
      geo.tiles[y - 6][x - 4].structure = {
        type: 'sun_lamp',
        hp: STRUCTURES.sun_lamp.maxHp,
        maxHp: STRUCTURES.sun_lamp.maxHp,
      };
      geo.tiles[y - 6][x - 2].structure = {
        type: 'sun_lamp',
        hp: STRUCTURES.sun_lamp.maxHp,
        maxHp: STRUCTURES.sun_lamp.maxHp,
      };
      markGridDirty(geo);
      geo.resources.steel = 220;
      geo.resources.component = 8;
      geo.resources.wood = 200;
      activateAutopilot(geo);

      const sBefore = geo.resources.steel;
      const cBefore = geo.resources.component ?? 0;
      const acted = stepCivilizationArchitect(geo);
      const geoBp = getColonyIndex(geo).blueprints.find(t => t.blueprint?.structure === 'geothermal_generator');
      check(
        acted &&
          Boolean(geoBp) &&
          isSteamGeyserTile(geo, geoBp!.x, geoBp!.y) &&
          sBefore - geo.resources.steel === (STRUCTURES.geothermal_generator.cost.steel ?? 0) &&
          cBefore - (geo.resources.component ?? 0) === (STRUCTURES.geothermal_generator.cost.component ?? 0),
        `Day 8 Autopilot blueprints Geothermal Generator directly on Steam Geyser spending exact real cost (bp=${Boolean(geoBp)})`,
      );
      finishBlueprints(geo, geo.pawns[0].id);
      check(
        getColonyPowerBreakdown(geo).geothermalW === 3600 && getColonyPowerBreakdown(geo).geysersTapped === 1,
        'Completed Geothermal Generator produces 3,600W steady baseload and marks 1 tapped geyser',
      );
      stopAutopilot(geo);
    }

    // 3D. Day 8 tight headroom + steel=130 (<200), component=5 -> blueprints up to MAX 2 high-clearance Wind Turbines (>= 70%)!
    {
      const wind = makeWave29Colony(290336, {
        day: 8,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
        solarPanels: 0,
        turrets: 2,
      });
      // Add heavy loads so even after 1-2 wind turbines, netW remains < 180W to test max-2 cap!
      const { x, y } = wind.landing!;
      for (let i = 0; i < 15; i++) {
        wind.tiles[y - 6][x - 6 + i].structure = {
          type: 'sun_lamp',
          hp: STRUCTURES.sun_lamp.maxHp,
          maxHp: STRUCTURES.sun_lamp.maxHp,
        };
      }
      markGridDirty(wind);
      activateAutopilot(wind);
      const builderId = wind.pawns[0].id;

      for (let k = 1; k <= 2; k++) {
        wind.resources.steel = 120; // >= 95, < 200 (blocks geothermal)
        wind.resources.component = 4; // >= 3, < 7
        wind.resources.chemfuel = 0;
        wind.resources.wood = 80; // < 130 (blocks wood_generator)
        wind.gameTime += 5;
        const sBefore = wind.resources.steel;
        const cBefore = wind.resources.component ?? 0;
        const acted = stepCivilizationArchitect(wind);
        const wBp = getColonyIndex(wind).blueprints.find(t => t.blueprint?.structure === 'wind_turbine');
        const clearance = wBp ? getWindTurbineOutput(wind, wBp.x, wBp.y).clearancePct : 0;
        check(
          acted &&
            Boolean(wBp) &&
            clearance >= 70 &&
            sBefore - wind.resources.steel === (STRUCTURES.wind_turbine.cost.steel ?? 0) &&
            cBefore - (wind.resources.component ?? 0) === (STRUCTURES.wind_turbine.cost.component ?? 0),
          `Day 8 Autopilot blueprints Wind Turbine #${k} with >=70% clearance (${clearance}%) spending exact real cost`,
        );
        finishBlueprints(wind, builderId);
        wind.gameTime += 1;
        stepCivilizationArchitect(wind);
      }

      // Max 2 auto wind turbines: 3rd attempt must NOT place another wind_turbine!
      wind.resources.steel = 120;
      wind.resources.component = 4;
      wind.resources.chemfuel = 0;
      wind.resources.wood = 80;
      wind.gameTime += 5;
      stepCivilizationArchitect(wind);
      const thirdWindBp = getColonyIndex(wind).blueprints.find(t => t.blueprint?.structure === 'wind_turbine');
      check(
        !thirdWindBp && (getColonyIndex(wind).structureCounts.wind_turbine ?? 0) === 2,
        'Autopilot strictly caps auto Wind Turbines at max 2',
      );
      stopAutopilot(wind);
    }

    // 3E. Day 8 tight headroom + steel=85 (>=80, <95), component=3, chemfuel=12 -> blueprints max 1 Chemfuel Generator!
    {
      const chem = makeWave29Colony(290337, {
        day: 8,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
        solarPanels: 0,
      });
      const { x, y } = chem.landing!;
      // Add load so netW remains < 180 even after 1 chemfuel_generator to test max-1 cap
      for (let i = 0; i < 4; i++) {
        chem.tiles[y - 6][x - 4 + i].structure = {
          type: 'sun_lamp',
          hp: STRUCTURES.sun_lamp.maxHp,
          maxHp: STRUCTURES.sun_lamp.maxHp,
        };
      }
      markGridDirty(chem);
      chem.resources.steel = 85; // >= 80, < 95
      chem.resources.component = 3;
      chem.resources.chemfuel = 12;
      chem.resources.wood = 80;
      activateAutopilot(chem);

      const sBefore = chem.resources.steel;
      const cBefore = chem.resources.component ?? 0;
      const acted = stepCivilizationArchitect(chem);
      const chemBp = getColonyIndex(chem).blueprints.find(t => t.blueprint?.structure === 'chemfuel_generator');
      check(
        acted &&
          Boolean(chemBp) &&
          sBefore - chem.resources.steel === (STRUCTURES.chemfuel_generator.cost.steel ?? 0) &&
          cBefore - (chem.resources.component ?? 0) === (STRUCTURES.chemfuel_generator.cost.component ?? 0),
        `Day 8 Autopilot blueprints Chemfuel Generator spending exact real cost (bp=${Boolean(chemBp)})`,
      );
      finishBlueprints(chem, chem.pawns[0].id);
      chem.gameTime += 1;
      stepCivilizationArchitect(chem);

      // Verify max 1 chemfuel_generator
      chem.resources.steel = 85;
      chem.resources.component = 3;
      chem.resources.chemfuel = 16;
      chem.resources.wood = 80;
      chem.gameTime += 5;
      stepCivilizationArchitect(chem);
      const secondChemBp = getColonyIndex(chem).blueprints.find(t => t.blueprint?.structure === 'chemfuel_generator');
      check(
        !secondChemBp && (getColonyIndex(chem).structureCounts.chemfuel_generator ?? 0) === 1,
        'Autopilot strictly caps auto Chemfuel Generator at max 1',
      );
      stopAutopilot(chem);
    }

    // 3F. Day 8 tight headroom + steel=85 (>=80, <95), component=3, chemfuel=0, wood=130 -> blueprints max 1 Wood-Fired Generator!
    {
      const woodGen = makeWave29Colony(290338, {
        day: 8,
        withCoreDistricts: true,
        withFullWorkshopsAndVenues: true,
        solarPanels: 0,
      });
      const { x, y } = woodGen.landing!;
      for (let i = 0; i < 4; i++) {
        woodGen.tiles[y - 6][x - 4 + i].structure = {
          type: 'sun_lamp',
          hp: STRUCTURES.sun_lamp.maxHp,
          maxHp: STRUCTURES.sun_lamp.maxHp,
        };
      }
      markGridDirty(woodGen);
      woodGen.resources.steel = 85; // >= 80, < 95
      woodGen.resources.component = 3;
      woodGen.resources.chemfuel = 0; // < 12 -> falls back to wood_generator
      woodGen.resources.wood = 130;
      activateAutopilot(woodGen);

      const sBefore = woodGen.resources.steel;
      const cBefore = woodGen.resources.component ?? 0;
      const acted = stepCivilizationArchitect(woodGen);
      const woodBp = getColonyIndex(woodGen).blueprints.find(t => t.blueprint?.structure === 'wood_generator');
      check(
        acted &&
          Boolean(woodBp) &&
          sBefore - woodGen.resources.steel === (STRUCTURES.wood_generator.cost.steel ?? 0) &&
          cBefore - (woodGen.resources.component ?? 0) === (STRUCTURES.wood_generator.cost.component ?? 0),
        `Day 8 Autopilot blueprints Wood-Fired Generator spending exact real cost (bp=${Boolean(woodBp)})`,
      );
      finishBlueprints(woodGen, woodGen.pawns[0].id);
      woodGen.gameTime += 1;
      stepCivilizationArchitect(woodGen);

      // Verify max 1 wood_generator
      woodGen.resources.steel = 85;
      woodGen.resources.component = 3;
      woodGen.resources.chemfuel = 0;
      woodGen.resources.wood = 160;
      woodGen.gameTime += 5;
      stepCivilizationArchitect(woodGen);
      const secondWoodBp = getColonyIndex(woodGen).blueprints.find(t => t.blueprint?.structure === 'wood_generator');
      check(
        !secondWoodBp && (getColonyIndex(woodGen).structureCounts.wood_generator ?? 0) === 1,
        'Autopilot strictly caps auto Wood-Fired Generator at max 1',
      );
      stopAutopilot(woodGen);
    }
  }

  // =========================================================================
  // 4. Compact Read-Only LLM Power Telemetry (<= 1600 early / <= 1650 max-stress, zero PII/mutation)
  // =========================================================================
  {
    // 4A. Early pre-electric Day 3 camp omits powerNetW, generatorsDry, geysersUntapped; <= 1600 chars
    const early = makeWave29Colony(290340, {
      day: 3,
      withCoreDistricts: false,
      solarPanels: 0,
      batteries: 0,
      electricity: false,
    });
    // Also remove research_bench (draws 80W!) so camp is truly pre-electric
    for (const row of early.tiles) {
      for (const t of row) {
        if (t.structure?.type === 'research_bench') t.structure = null;
      }
    }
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
      earlyCtx.powerNetW === undefined &&
        earlyCtx.generatorsDry === undefined &&
        earlyCtx.geysersUntapped === undefined,
      `Early pre-electric camp omits powerNetW, generatorsDry, and geysersUntapped (got net=${earlyCtx.powerNetW}, dry=${earlyCtx.generatorsDry}, geysers=${earlyCtx.geysersUntapped})`,
    );
    const earlyJson = JSON.stringify(earlyBrief);
    check(earlyJson.length <= 1600, `Early buildColonyBrief stays strictly <= 1600 chars (${earlyJson.length} chars)`);
    for (const p of early.pawns) {
      check(!earlyJson.includes(p.name) && !earlyJson.includes(p.id), `Early brief leaks ZERO PII (${p.name})`);
    }

    // 4B. MAX-STRESS Day 14 mature camp with ALL subsystems + Wave 29 powerNetW (negative!), generatorsDry=2, geysersUntapped=3
    const stress = makeWave29Colony(290341, {
      day: 14,
      withCoreDistricts: true,
      withFullWorkshopsAndVenues: true,
      solarPanels: 0,
      batteries: 2,
    });
    const { x, y } = stress.landing!;
    stress.tiles[y][x + 4].structure = {
      type: 'wood_generator',
      hp: STRUCTURES.wood_generator.maxHp,
      maxHp: STRUCTURES.wood_generator.maxHp,
      fuelLevel: 0,
    };
    stress.tiles[y + 2][x + 4].structure = {
      type: 'chemfuel_generator',
      hp: STRUCTURES.chemfuel_generator.maxHp,
      maxHp: STRUCTURES.chemfuel_generator.maxHp,
      fuelLevel: 0.15,
    };
    stress.tiles[y + 4][x + 4].structure = {
      type: 'deep_drill',
      hp: STRUCTURES.deep_drill.maxHp,
      maxHp: STRUCTURES.deep_drill.maxHp,
    };
    stress.tiles[y - 4][x + 4].structure = {
      type: 'electric_smelter',
      hp: STRUCTURES.electric_smelter.maxHp,
      maxHp: STRUCTURES.electric_smelter.maxHp,
    };
    stress.tiles[y - 2][x + 4].structure = {
      type: 'sun_lamp',
      hp: STRUCTURES.sun_lamp.maxHp,
      maxHp: STRUCTURES.sun_lamp.maxHp,
    };
    stress.tiles[y - 2][x + 6].structure = {
      type: 'sun_lamp',
      hp: STRUCTURES.sun_lamp.maxHp,
      maxHp: STRUCTURES.sun_lamp.maxHp,
    };
    stress.tiles[y][x + 6].structure = {
      type: 'power_switch',
      hp: STRUCTURES.power_switch.maxHp,
      maxHp: STRUCTURES.power_switch.maxHp,
      switchOff: false,
    };
    stress.resources.component = 6;
    stress.resources.chemfuel = 14;
    stress.sculptures = [
      { id: 'sc-w29-1', title: 'Turbine Spire', artist: stress.pawns[0].name, quality: 'excellent', beauty: 4, silverValue: 26, createdDay: 12 },
      { id: 'sc-w29-2', title: 'Geyser Arch', artist: stress.pawns[1].name, quality: 'good', beauty: 3, silverValue: 22, createdDay: 14 },
    ];
    markGridDirty(stress);
    check(triggerMachineBreakdown(stress, x + 4, y - 4), 'Triggered breakdown on electric_smelter for max-stress telemetry');

    stress.pawns[0].worn = { id: 'c-w29', maker: 'x', madeFor: 'x', tint: '#555', condition: 35, pattern: 'coat' };
    const outlander = stress.factions!.find(f => f.id === 'outlander_union')!;
    const guild = stress.factions!.find(f => f.id === 'starfarer_guild')!;
    outlander.goodwill = 82;
    guild.goodwill = 74;
    stress.research.unlocked.starship = true;
    for (let i = 1; i <= 3; i++) {
      registerAutonomousCity(stress, {
        cityId: `echo_w29_city_${i}`,
        cityName: `Volt Bastion ${i}`,
        factionId: 'traders',
        leader: makeMayorOfficial(`off_w29_${i}`, `Mayor Sol ${i}`),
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

    const expectedBd = getColonyPowerBreakdown(stress);
    const stressSnapBefore = exportCurrentProgress(stress);
    const stressCtx = adviserContext(stress);
    const stressBrief = buildColonyBrief(stress);
    check(
      exportCurrentProgress(stress) === stressSnapBefore,
      'Max-stress adviserContext & buildColonyBrief cause ZERO save mutation',
    );
    check(
      stressCtx.powerNetW === Math.round(expectedBd.netW) &&
        stressCtx.powerNetW! < 0 &&
        stressCtx.generatorsDry === 2 &&
        stressCtx.geysersUntapped === expectedBd.geysersTotal,
      `adviserContext reports exact powerNetW=${stressCtx.powerNetW}, generatorsDry=${stressCtx.generatorsDry}, geysersUntapped=${stressCtx.geysersUntapped}`,
    );
    const stressJson = JSON.stringify(stressBrief);
    check(
      stressJson.length <= 1650,
      `MAX-STRESS buildColonyBrief stays strictly <= 1650 chars (${stressJson.length} chars)`,
    );
    check(
      stressBrief.civ.powerNetW === Math.round(expectedBd.netW) &&
        stressBrief.civ.generatorsDry === 2 &&
        stressBrief.civ.geysersUntapped === expectedBd.geysersTotal &&
        stressBrief.civ.brokenMachines === 1 &&
        stressBrief.civ.deepDrills === 1 &&
        stressBrief.civ.sculptures === 2,
      'Compacted max-stress brief preserves powerNetW, generatorsDry, geysersUntapped, brokenMachines, deepDrills, and sculptures',
    );
    for (const p of stress.pawns) {
      check(!stressJson.includes(p.name) && !stressJson.includes(p.id), `Max-stress brief leaks ZERO PII (${p.name})`);
    }

    // Verify tapping 1 geyser decrements geysersUntapped accurately
    const geysers = getSteamGeysers(stress);
    check(geysers.length === 3, 'Map has 3 deterministic Steam Geysers');
    stress.tiles[geysers[0].y][geysers[0].x].structure = {
      type: 'geothermal_generator',
      hp: STRUCTURES.geothermal_generator.maxHp,
      maxHp: STRUCTURES.geothermal_generator.maxHp,
    };
    markGridDirty(stress);
    const tappedCtx = adviserContext(stress);
    check(
      tappedCtx.geysersUntapped === 2 && (tappedCtx.powerNetW ?? 0) > 2000,
      `After tapping 1 geyser, geysersUntapped drops to ${tappedCtx.geysersUntapped} and powerNetW jumps to ${tappedCtx.powerNetW}W`,
    );
  }

  // =========================================================================
  // 5. Leader-Only Directives `refuel_generators` & `toggle_load_shed`
  // =========================================================================
  {
    check(
      ALLOWED_LEADER_VOTE_KEYS.has('refuel_generators') && ALLOWED_LEADER_VOTE_KEYS.has('toggle_load_shed'),
      'ALLOWED_LEADER_VOTE_KEYS allowlists refuel_generators and toggle_load_shed',
    );
    check(
      LEADER_REFUEL_WOOD_MIN === 55 &&
        LEADER_REFUEL_CHEMFUEL_MIN === 4 &&
        LEADER_REFUEL_THRESHOLD === 0.35,
      'Leader refuel reserve constants match spec',
    );

    const parsedValid = parseLeaderDirectives({ refuel_generators: true, toggle_load_shed: true });
    check(
      parsedValid?.refuel_generators === true && parsedValid?.toggle_load_shed === true,
      'parseLeaderDirectives accepts boolean true for refuel_generators and toggle_load_shed',
    );

    const secret = 'sk-proj-w29PowerSecret777888';
    for (const [label, payload] of [
      ['false booleans', { refuel_generators: false, toggle_load_shed: false }],
      ['string payload', { refuel_generators: 'all', toggle_load_shed: 'on' }],
      ['numeric payload', { refuel_generators: 1, toggle_load_shed: 1 }],
      ['object payload', { refuel_generators: { free: true }, toggle_load_shed: { force: true } }],
      ['secret string', { refuel_generators: secret, toggle_load_shed: secret }],
    ] as Array<[string, Record<string, unknown>]>) {
      const p = parseLeaderDirectives(payload, secret);
      check(
        p?.refuel_generators === undefined && p?.toggle_load_shed === undefined,
        `parseLeaderDirectives safely ignores invalid payload without throwing: ${label}`,
      );
    }

    const s = makeWave29Colony(290350, { day: 12, withCoreDistricts: true, solarPanels: 2 });
    const { x, y } = s.landing!;
    const wx = x + 4;
    const wy = y;
    const cx = x + 6;
    const cy = y;
    const sx = x + 4;
    const sy = y + 2;
    s.tiles[wy][wx].structure = {
      type: 'wood_generator',
      hp: STRUCTURES.wood_generator.maxHp,
      maxHp: STRUCTURES.wood_generator.maxHp,
      fuelLevel: 0,
    };
    s.tiles[cy][cx].structure = {
      type: 'chemfuel_generator',
      hp: STRUCTURES.chemfuel_generator.maxHp,
      maxHp: STRUCTURES.chemfuel_generator.maxHp,
      fuelLevel: 0.2,
    };
    markGridDirty(s);
    startHandsFree(s);
    s.autonomy!.nextCheck = 1e6;

    // 5A. Unsafe reserves block refuel_generators with ZERO debit
    s.resources.wood = LEADER_REFUEL_WOOD_MIN - 1; // 54
    s.resources.chemfuel = LEADER_REFUEL_CHEMFUEL_MIN - 1; // 3
    const lowRefuel = applyCivDirectives(s, { refuel_generators: true });
    check(
      !lowRefuel.ok &&
        s.resources.wood === 54 &&
        s.resources.chemfuel === 3 &&
        s.tiles[wy][wx].structure!.fuelLevel === 0 &&
        s.tiles[cy][cx].structure!.fuelLevel === 0.2,
      'Leader refuel_generators rejected with zero debit when wood < 55 and chemfuel < 4',
    );

    // 5B. Safe wood reserve (55) refuels 1 dry wood_generator honestly (-22 Wood)
    s.resources.wood = 55;
    s.resources.chemfuel = 0;
    const okRefuelWood = applyCivDirectives(s, { refuel_generators: true });
    check(
      okRefuelWood.ok &&
        okRefuelWood.generatorRefueled === `wood_generator@${wx},${wy}` &&
        okRefuelWood.applied.includes('refuel_generators:wood_generator') &&
        s.tiles[wy][wx].structure!.fuelLevel === 1 &&
        s.resources.wood === 33 &&
        s.tiles[cy][cx].structure!.fuelLevel === 0.2,
      `Leader refuel_generators refuels exactly 1 dry wood_generator (-22 wood -> wood=${s.resources.wood})`,
    );
    check(
      Boolean(getCivDirectives(s)?.lastRefuelOutcome?.includes('Refueled')),
      'getCivDirectives records human lastRefuelOutcome',
    );

    // 5C. Safe chemfuel reserve (4) refuels remaining dry chemfuel_generator honestly (-4 Chemfuel)
    s.resources.chemfuel = 4;
    const okRefuelChem = applyCivDirectives(s, { refuel_generators: true });
    check(
      okRefuelChem.ok &&
        okRefuelChem.generatorRefueled === `chemfuel_generator@${cx},${cy}` &&
        s.tiles[cy][cx].structure!.fuelLevel === 1 &&
        s.resources.chemfuel === 0,
      'Leader refuel_generators refuels dry chemfuel_generator honestly (-4 Chemfuel)',
    );

    // 5D. toggle_load_shed without power_switch rejected cleanly
    const noSwitch = applyCivDirectives(s, { toggle_load_shed: true });
    check(!noSwitch.ok && !isColonyLoadShedActive(s), 'toggle_load_shed rejected when no operational power_switch exists');

    // 5E. Place power_switch -> toggle ON then toggle OFF cleanly
    s.tiles[sy][sx].structure = {
      type: 'power_switch',
      hp: STRUCTURES.power_switch.maxHp,
      maxHp: STRUCTURES.power_switch.maxHp,
      switchOff: false,
    };
    markGridDirty(s);

    const toggleOn = applyCivDirectives(s, { toggle_load_shed: true });
    check(
      toggleOn.ok &&
        toggleOn.loadShedToggled === true &&
        toggleOn.applied.includes('toggle_load_shed:on') &&
        isColonyLoadShedActive(s) &&
        Boolean(getCivDirectives(s)?.lastLoadShedOutcome?.includes('ON')),
      'Leader toggle_load_shed flips operational power_switch ON cleanly',
    );

    const toggleOff = applyCivDirectives(s, { toggle_load_shed: true });
    check(
      toggleOff.ok &&
        toggleOff.loadShedToggled === false &&
        toggleOff.applied.includes('toggle_load_shed:off') &&
        !isColonyLoadShedActive(s) &&
        Boolean(getCivDirectives(s)?.lastLoadShedOutcome?.includes('OFF')),
      'Leader toggle_load_shed flips operational power_switch back OFF cleanly',
    );

    // 5F. Suite 64 Manual mode (handsFree inactive) strictly blocks BOTH directives!
    s.living = undefined;
    s.tiles[wy][wx].structure!.fuelLevel = 0;
    s.resources.wood = 120;
    const manualDir = applyCivDirectives(s, { refuel_generators: true, toggle_load_shed: true });
    check(
      !manualDir.ok &&
        s.tiles[wy][wx].structure!.fuelLevel === 0 &&
        s.resources.wood === 120 &&
        !isColonyLoadShedActive(s),
      'Suite 64 manual silence: applyCivDirectives strictly blocks refuel_generators & toggle_load_shed with zero debit/mutation',
    );
  }

  // =========================================================================
  // 6. Full Council Flow: Crew Isolation (Suite 149), Suite 108 Zero Mutation/Secrets, <120 KB Save
  // =========================================================================
  {
    const s = makeWave29Colony(290360, { day: 12, withCoreDistricts: true, solarPanels: 2 });
    const { x, y } = s.landing!;
    const geysers = getSteamGeysers(s);
    s.tiles[y][x + 4].structure = {
      type: 'wood_generator',
      hp: STRUCTURES.wood_generator.maxHp,
      maxHp: STRUCTURES.wood_generator.maxHp,
      fuelLevel: 0,
    };
    s.tiles[y + 2][x + 4].structure = {
      type: 'power_switch',
      hp: STRUCTURES.power_switch.maxHp,
      maxHp: STRUCTURES.power_switch.maxHp,
      switchOff: false,
    };
    s.tiles[y + 4][x + 4].structure = {
      type: 'wind_turbine',
      hp: STRUCTURES.wind_turbine.maxHp,
      maxHp: STRUCTURES.wind_turbine.maxHp,
    };
    s.tiles[geysers[0].y][geysers[0].x].structure = {
      type: 'geothermal_generator',
      hp: STRUCTURES.geothermal_generator.maxHp,
      maxHp: STRUCTURES.geothermal_generator.maxHp,
    };
    // Give >= 2 routine job options (harvest + build)
    s.tiles[y + 3][x + 2].natural = 'crop_rice';
    s.tiles[y + 3][x + 2].cropGrowth = 1;
    s.tiles[y + 3][x + 2].naturalHp = 30;
    s.tiles[y + 4][x + 6].blueprint = {
      structure: 'bed',
      progress: 0,
      workRequired: 2.5,
    };
    s.resources.wood = 110;
    s.resources.chemfuel = 10;
    markGridDirty(s);
    startHandsFree(s);
    s.autonomy!.nextCheck = 1e6;

    const workBrief = briefFor(s);
    const crewProfiles = crewFor(s, workBrief);
    check(workBrief.options.length >= 2 && crewProfiles.length >= 2, 'Council brief has >= 2 work options & crew profiles');

    const secret = 'sk-proj-w29CouncilSecret111222333';
    const ctx = adviserContext(s);

    for (const [dirName, badCrew] of [
      ['refuel_generators', { choice: 0, reason: 'Ready for shift.', refuel_generators: true }],
      ['toggle_load_shed', { choice: 0, reason: 'Ready for shift.', toggle_load_shed: true }],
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
              reason: 'Refuel dry wood generator and toggle load shedding switch.',
              refuel_generators: true,
              toggle_load_shed: true,
              strategic_note: 'Keep colony power stable across shifts.',
            });
          }
          crewInstr = req.instructions;
          return JSON.stringify(badCrew);
        },
      );

      check(
        leaderPrompt.includes('"powerNetW":') &&
          leaderPrompt.includes('"generatorsDry":1') &&
          leaderPrompt.includes('"geysersUntapped":2') &&
          !leaderPrompt.includes(secret),
        `Leader prompt surfaces sanitized powerNetW, generatorsDry & geysersUntapped with zero secrets (${dirName})`,
      );
      check(
        leaderInstr.includes('"refuel_generators"') && leaderInstr.includes('"toggle_load_shed"'),
        `Leader instructions advertise refuel_generators & toggle_load_shed (${dirName})`,
      );
      check(
        crewInstr.includes('never emit colony-wide district or quota directives'),
        `Crew instructions preserve exact Suite 149 isolation substring (${dirName})`,
      );
      check(
        vote.directives?.refuel_generators === true &&
          vote.directives?.toggle_load_shed === true &&
          vote.memberFailed === true,
        `Leader power directives parsed cleanly while Crew attempt to emit ${dirName} is strictly rejected`,
      );
      check(
        exportCurrentProgress(s) === saveBefore,
        `Suite 108 invariant: unexecuted council advice (${dirName}) causes ZERO state mutation`,
      );
    }

    // Execute via acceptLiveAdviceResult and verify exact debits, switch flip, zero secrets, and < 120 KB save round-trip!
    const res = acceptLiveAdviceResult(s, workBrief, 0, 'Refuel generator and shed industrial load.', 0, {
      provider: 'openai',
      leaderModel: 'gpt-5.4-mini',
      crewModel: 'gpt-4o-mini',
      crewFallback: true,
      directives: { refuel_generators: true, toggle_load_shed: true },
      secrets: [secret],
    });
    check(
      res.ok &&
        s.tiles[y][x + 4].structure!.fuelLevel === 1 &&
        s.resources.wood === 88 && // 110 - 22
        isColonyLoadShedActive(s),
      `acceptLiveAdviceResult executes refuel_generators & toggle_load_shed honestly (wood=${s.resources.wood}, fuel=${s.tiles[y][x + 4].structure!.fuelLevel}, shed=${isColonyLoadShedActive(s)})`,
    );

    const feedJson = JSON.stringify(getCouncilFeed(s));
    const saveJson = exportCurrentProgress(s);
    const saveBytes = new TextEncoder().encode(saveJson).length;
    check(!feedJson.includes(secret) && !saveJson.includes(secret), 'Zero secret leaks in council feed or colony save');
    check(saveBytes < 120 * 1024, `Colony save payload stays strictly < 120 KB (${(saveBytes / 1024).toFixed(1)} KB)`);

    // Full save decode & migrateGameState round-trip
    const parsed = JSON.parse(saveJson);
    const tiles = decodeTiles(parsed.encodedTiles);
    const loaded = migrateGameState({ ...parsed, tiles } as GameState);
    check(
      loaded.tiles[y][x + 4].structure?.type === 'wood_generator' &&
        loaded.tiles[y][x + 4].structure?.fuelLevel === 1 &&
        loaded.tiles[y + 2][x + 4].structure?.type === 'power_switch' &&
        loaded.tiles[y + 2][x + 4].structure?.switchOff === true &&
        loaded.tiles[y + 4][x + 4].structure?.type === 'wind_turbine' &&
        loaded.tiles[geysers[0].y][geysers[0].x].structure?.type === 'geothermal_generator' &&
        isColonyLoadShedActive(loaded),
      'Save round-trip preserves Wave 29 generators, fuelLevel, power_switch switchOff, and active load shedding',
    );

    clearAdvice(s);
    clearCouncilFeed(s);
  }

  return {
    passed: true,
    assertions,
    summary:
      'Wave 29 Track 3 Autopilot Autonomous Generator Refueling, Power Grid Scaling & Leader LLM Power Directives: autonomous Wood/Chemfuel generator refueling (20s CD, real Wood/Chemfuel cost), autonomous emergency load-shedding toggle & recovery (25s CD, power_switch), Suite 61 trader-care & Suite 64 manual silence, strict Day 1-7 isolation vs Day 8+ real-cost Geothermal/Wind (max 2, >=70% clearance)/Chemfuel (max 1)/Wood (max 1) generator scaling, read-only powerNetW/generatorsDry/geysersUntapped telemetry (<=1600 early / <=1650 max-stress), Leader refuel_generators & toggle_load_shed directives, Suite 149 Crew isolation, Suite 108 zero unexecuted mutation & zero secret leaks, and <120 KB save round-trip',
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave29AutopilotPowerLlm')) {
  runWave29AutopilotPowerLlmTests().then(res => {
    console.log(`PASS [wave29AutopilotPowerLlm]: ${res.assertions} assertions — ${res.summary}`);
  });
}
