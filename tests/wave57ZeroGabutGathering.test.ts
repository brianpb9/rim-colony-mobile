import fs from 'node:fs';
import path from 'node:path';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { getColonyPowerBreakdown } from '../src/game/engine';
import { createColonist, createDeer, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { queueWeapon } from '../src/game/ai/weaponOrders';
import {
  PROACTIVE_GATHERING_MIN_DAY,
  buildCompactChildrenSchoolhouseCells,
  hasChildrenSchoolhouse,
  stepCivilizationArchitect,
  stepProactiveResourceGathering,
} from '../src/game/ai/neighborhood';
import {
  STEWARD_HEALTHY_STEEL_TARGET,
  STEWARD_HEALTHY_STONE_TARGET,
  STEWARD_HEALTHY_WOOD_TARGET,
  STEWARD_IDLE_TRIGGER_COUNT,
  STEWARD_LOW_STOCK_IDLE_TRIGGER_COUNT,
  computeColonyInitiativeReport,
  isColonySafeForProactiveSteward,
  resetProactiveStewardRuntime,
  stepProactiveChopping,
  stepProactiveColonySteward,
  stepProactiveMining,
} from '../src/game/systems/proactiveColonySteward';
import type { BiomeType, GameState, Pawn, Structure, StructureType } from '../src/game/types';

export interface Wave57ZeroGabutGatheringReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number, biome: BiomeType): void {
  const baseTerrain = biome === 'desert' ? 'sand' : biome === 'tundra' ? 'dirt' : 'grass';
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = baseTerrain;
      t.natural = 'none';
      t.naturalHp = 0;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.zonePolicy = undefined;
      t.cropPlan = undefined;
      t.crop = undefined;
      t.fire = 0;
      t.filth = 0;
    }
  }
}

function placeStruct(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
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
          history: { id: `w57-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function makeWave57Colony(opts: {
  biome?: BiomeType;
  seed: number;
  day?: number;
  hour?: number;
  crewCount?: number;
  withCoreDistricts?: boolean;
  withPower?: boolean;
  solarCount?: number;
}): GameState {
  const biome = opts.biome ?? 'temperate';
  const day = opts.day ?? 19;
  const hour = opts.hour ?? 11;
  const crewCount = opts.crewCount ?? 5;
  const withCoreDistricts = opts.withCoreDistricts ?? true;
  const withPower = opts.withPower ?? true;
  const solarCount = opts.solarCount ?? 4;

  const s = runWithClock({ rng: opts.seed, sequence: 57000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave57-${biome}-${opts.seed}`,
      biome,
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      opts.seed
    )
  );

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  s.landing = { x: cx, y: cy };
  clearArea(s, 1, 1, s.width - 2, s.height - 2, biome);
  s.groundItems = [];
  s.crashPods = [];

  const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
  while (crew.length < crewCount) {
    const used = new Set(crew.map((p) => p.name));
    crew.push(createColonist(cx + (crew.length % 3), cy + 2, crew.length, 'rifle', used));
  }
  s.pawns = crew.slice(0, crewCount);

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.isYouth = false;
    p.awayOnExpeditionId = undefined;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 92;
    p.rest = 92;
    p.joy = 88;
    p.mood = 84;
    p.mentalBreakUntil = 0;
    p.idleWaitUntil = 0;
    p.weapon = 'charge_rifle';
    p.hasArmor = true;
    p.x = cx - 2 + (i % 4) + 0.5;
    p.y = cy + 1 + Math.floor(i / 4) + 0.5;
    p.job = { type: 'idle', label: 'Idle' };
    p.path = [];
    p.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: i === 0,
    };
    p.priorities = {
      builder: 1,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: i === 0 ? 1 : 0,
    };
    p.skills.construction = 9;
    p.skills.mining = 8;
    p.skills.growing = 8;
    p.skills.intellectual = 8;
  }

  placeStruct(s, cx, cy, 'campfire');
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      s.tiles[cy + 3 + dy][cx + 9 + dx].zone = 'stockpile';
    }
  }

  // Enclosed dorm with 6 beds
  buildBoxRoom(s, cx - 9, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 8, cy - 4, 'bed');
  placeStruct(s, cx - 7, cy - 4, 'bed');
  placeStruct(s, cx - 6, cy - 4, 'bed');
  placeStruct(s, cx - 5, cy - 4, 'bed');
  placeStruct(s, cx - 8, cy - 3, 'bed');
  placeStruct(s, cx - 7, cy - 3, 'bed');
  placeStruct(s, cx - 5, cy - 3, 'lamp');
  placeStruct(s, cx - 6, cy - 3, 'shelf');
  placeStruct(s, cx - 8, cy - 2, 'table');

  if (withCoreDistricts) {
    // Production Hall
    buildBoxRoom(s, cx + 2, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
    placeStruct(s, cx + 3, cy - 4, 'research_bench');
    placeStruct(s, cx + 4, cy - 4, 'forge');
    placeStruct(s, cx + 5, cy - 4, 'mill');
    placeStruct(s, cx + 6, cy - 4, 'sewing_table');
    placeStruct(s, cx + 3, cy - 3, 'herb_bench');
    placeStruct(s, cx + 6, cy - 3, 'loom');
    placeStruct(s, cx + 3, cy - 2, 'tool_cabinet');
    placeStruct(s, cx + 6, cy - 2, 'multi_analyzer');

    // Civic Social Hall (Tavern + Cafe + Game Hall + Dining Table)
    buildBoxRoom(s, cx - 9, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
    placeStruct(s, cx - 8, cy + 5, 'tavern_bar');
    placeStruct(s, cx - 7, cy + 5, 'hearth_cafe');
    placeStruct(s, cx - 6, cy + 5, 'game_hall');
    placeStruct(s, cx - 5, cy + 5, 'table');
    placeStruct(s, cx - 8, cy + 6, 'drug_lab');
    placeStruct(s, cx - 5, cy + 6, 'art_bench');

    // Indoor Supply Depot
    buildBoxRoom(s, cx + 2, cy + 5, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(s, cx + 3, cy + 6, 'shelf');
    placeStruct(s, cx + 4, cy + 6, 'shelf');
    placeStruct(s, cx + 5, cy + 6, 'cooler');
    s.tiles[cy + 7][cx + 3].zone = 'stockpile';

    // Clinic
    buildBoxRoom(s, cx - 12, cy + 5, 3, 4, 'stone_wall', 'stone_floor');
    placeStruct(s, cx - 11, cy + 6, 'med_bed');
  } else {
    placeStruct(s, cx - 2, cy + 1, 'research_bench');
    placeStruct(s, cx + 2, cy + 1, 'table');
  }

  if (withPower) {
    for (let i = 0; i < solarCount; i++) placeStruct(s, cx - 15, cy - 3 + i, 'solar_panel');
    for (let i = 0; i < 3; i++) placeStruct(s, cx - 16, cy - 3 + i, 'battery');
    s.batteryCharge = 1400;
  }

  s.day = day;
  s.hour = hour;
  s.season = biome === 'tundra' ? 'winter' : biome === 'desert' ? 'summer' : 'spring';
  s.gameTime = day * 600;
  s.speed = 1;
  s.nextEventAt = 1e7;
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.raidsDefeated = 2;
  if (s.stats) s.stats.raidersDefeated = 2;
  s.weaponStash = {};

  Object.assign(s.resources, {
    wood: 420,
    stone: 320,
    steel: 350,
    meal: crewCount * 6,
    raw_food: 45,
    medicine: 10,
    silver: 420,
    component: 12,
    chemfuel: 20,
  });

  s.research.unlocked.electricity = true;
  s.research.unlocked.armory = true;
  s.research.unlocked.precision_turrets = true;
  s.research.unlocked.stonecutting = true;
  s.research.unlocked.medicine_craft = true;
  s.research.unlocked.milling = true;
  s.research.unlocked.herbalism = true;
  s.research.unlocked.weaving = true;
  s.research.unlocked.metallurgy = true;

  markGridDirty(s);
  return s;
}

function attachAlienSalvage(s: GameState, sv = [2, 1, 1, 0], u = [0, 4]): void {
  (s as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
    alienAscension: {
      v: 1,
      d: s.day,
      p: {
        v: 1,
        s: 5757,
        d: s.day,
        sv,
        u,
        ad: null,
        eq: [0, 0, 0, 0],
        an: [],
        tr: [0, 0, 0],
        cv: [0, 0, 0, 0, 0, 0],
        pr: [],
        ch: [],
        st: [1, 0, 0, 0],
      },
    },
  };
}

function prepMatureColonyForAlien(s: GameState): void {
  const cx = s.landing!.x;
  const cy = s.landing!.y;
  // Pre-satisfy Schoolhouse, Storage Vaults, Layered Defenses & Wave 27/28/31 items so Alien step runs cleanly
  buildBoxRoom(s, cx - 6, cy - 13, 5, 4, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 4, cy - 12, 'school_desk');
  buildBoxRoom(s, cx + 8, cy + 5, 5, 4, 'stone_wall', 'stone_floor');
  placeStruct(s, cx + 9, cy + 6, 'shelf');
  placeStruct(s, cx + 10, cy + 6, 'shelf');
  placeStruct(s, cx + 11, cy + 6, 'shelf');
  buildBoxRoom(s, cx + 2, cy + 2, 6, 3, 'stone_wall', 'stone_floor');
  for (let dx = 1; dx <= 4; dx++) s.tiles[cy + 3][cx + 2 + dx].zone = 'stockpile';
  placeStruct(s, cx + 3, cy + 3, 'shelf');
  buildBoxRoom(s, cx + 14, cy + 5, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx + 15, cy + 6, 'shelf');
  for (let dx = 16; dx <= 18; dx++) {
    s.tiles[cy + 6][cx + dx].zone = 'stockpile';
    s.tiles[cy + 7][cx + dx].zone = 'stockpile';
  }
  placeStruct(s, cx - 14, cy + 11, 'mortar');
  for (let i = 0; i < 6; i++) placeStruct(s, cx - 10 + i * 2, cy + 12, 'sandbag');
  for (let i = 0; i < 4; i++) placeStruct(s, cx - 8 + i * 2, cy + 13, 'spike_trap');
  for (let i = 0; i < 2; i++) placeStruct(s, cx - 6 + i * 5, cy + 11, 'turret');
  placeStruct(s, cx + 4, cy - 3, 'biofuel_refinery');
  placeStruct(s, cx + 5, cy - 3, 'fabrication_bench');
  placeStruct(s, cx + 4, cy - 2, 'electric_smelter');
  placeStruct(s, cx + 12, cy - 3, 'deep_drill');
  for (let x = cx - 4; x <= cx + 4; x++) {
    if (!s.tiles[cy + 1][x].structure) s.tiles[cy + 1][x].terrain = 'stone_floor';
  }
  s.raidsDefeated = 0;
  if (s.stats) s.stats.raidersDefeated = 0;
  markGridDirty(s);
}

export async function runWave57ZeroGabutGatheringTests(): Promise<Wave57ZeroGabutGatheringReport> {
  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: unknown, msg: string): void => {
    assertions++;
    if (!cond) failures.push(`Assertion #${assertions}: ${msg}`);
  };

  // =========================================================================
  // 1. DAY-4+ PROACTIVE GATHERING RUNS WHILE ledger.active BLUEPRINT IS PENDING
  //    (Cures Day-19 `chop=0% / mine=0%` starvation!)
  // =========================================================================
  {
    check(
      PROACTIVE_GATHERING_MIN_DAY === 4,
      `PROACTIVE_GATHERING_MIN_DAY is 4 (got ${PROACTIVE_GATHERING_MIN_DAY})`
    );

    // 1A. Day 3 (< 4) still stays gated out (zero Day 1-3 side effects)
    const day3 = makeWave57Colony({ biome: 'temperate', seed: 570101, day: 3, crewCount: 4 });
    const c3x = day3.landing!.x;
    const c3y = day3.landing!.y;
    for (let i = 0; i < 4; i++) {
      day3.tiles[c3y - 10][c3x - 2 + i * 2].natural = 'steel_ore';
      day3.tiles[c3y + 10][c3x - 2 + i * 2].natural = 'rock';
      day3.tiles[c3y + 12][c3x - 2 + i * 2].natural = 'tree';
    }
    day3.resources.wood = 40;
    day3.resources.steel = 35;
    day3.resources.stone = 25;
    markGridDirty(day3);
    activateAutopilot(day3);
    const d3Res = stepProactiveResourceGathering(day3);
    check(
      d3Res.mineSteel === 0 && d3Res.mineStone === 0 && d3Res.chopWood === 0,
      'Day 3 (< 4) stays isolated from proactive gathering'
    );
    stopAutopilot(day3);
    endHandsFree(day3);

    // 1B. Day 4+ AND Day 19 Tundra: while `ledger.active` has a pending blueprint,
    //     `stepCivilizationArchitect` MUST STILL run proactive chopping & mining!
    for (const cfg of [
      { label: 'Day 4 Temperate', biome: 'temperate' as const, day: 4, seed: 570102 },
      { label: 'Day 19 Tundra', biome: 'tundra' as const, day: 19, seed: 570103 },
    ]) {
      const col = makeWave57Colony({ biome: cfg.biome, seed: cfg.seed, day: cfg.day, crewCount: 5 });
      const cx = col.landing!.x;
      const cy = col.landing!.y;
      if (cfg.biome === 'tundra') {
        placeStruct(col, cx - 6, cy - 2, 'heater');
      }
      // First let architect create a real pending `ledger.active` blueprint while resources are plentiful
      col.resources.wood = 450;
      col.resources.steel = 320;
      col.resources.stone = 320;
      markGridDirty(col);
      setPolicy(col, { mode: 'delegate', woodTarget: 160, radius: 18 });
      activateAutopilot(col);

      const placedInitial = stepCivilizationArchitect(col);
      const pendingCount = getColonyIndex(col).blueprints.length;
      check(
        placedInitial && pendingCount > 0,
        `[${cfg.label}] Architect placed an active pending blueprint (count=${pendingCount})`
      );

      // Now simulate colony spending down supplies while `ledger.active` is STILL unfinished,
      // and place reachable steel_ore, rock, and trees around camp!
      for (let i = 0; i < 4; i++) {
        col.tiles[cy - 10][cx + 10 + i].natural = 'steel_ore';
        col.tiles[cy - 10][cx + 10 + i].naturalHp = 80;
        col.tiles[cy + 10][cx + 10 + i].natural = 'rock';
        col.tiles[cy + 10][cx + 10 + i].naturalHp = 80;
        col.tiles[cy + 12][cx + 10 + i].natural = 'tree';
        col.tiles[cy + 12][cx + 10 + i].naturalHp = 40;
      }
      col.resources.wood = 35;
      col.resources.steel = 30;
      col.resources.stone = 25;
      markGridDirty(col);

      // Advance past 12s gather cooldown while pending blueprint is STILL unfinished
      col.gameTime += 15;
      const resourcesBefore = JSON.stringify(col.resources);
      const secondReturn = stepCivilizationArchitect(col);
      const idxAfter = getColonyIndex(col);
      check(
        secondReturn === false &&
          idxAfter.blueprints.length === pendingCount &&
          idxAfter.designations.mine.filter((t) => t.natural === 'steel_ore').length >= 3 &&
          idxAfter.designations.mine.filter((t) => t.natural === 'rock').length >= 3 &&
          idxAfter.designations.chop.length >= 3,
        `[${cfg.label}] With pending ledger.active blueprint, stepCivilizationArchitect STILL marked mine(steel=${idxAfter.designations.mine.filter((t) => t.natural === 'steel_ore').length}, rock=${idxAfter.designations.mine.filter((t) => t.natural === 'rock').length}) & chop(${idxAfter.designations.chop.length})!`
      );
      check(
        JSON.stringify(col.resources) === resourcesBefore,
        `[${cfg.label}] Proactive gathering granted ZERO free resources`
      );
      stopAutopilot(col);
      endHandsFree(col);
    }
  }

  // =========================================================================
  // 2. CATCH-22 CURED: shelteredBeds < residents STILL GATHERS WOOD/STEEL/STONE
  // =========================================================================
  {
    const col = makeWave57Colony({ biome: 'tundra', seed: 570201, day: 19, crewCount: 6 });
    const cx = col.landing!.x;
    const cy = col.landing!.y;
    // Breach dorm wall AND remove 2 beds -> shelteredBeds === 0 < residents (6)!
    col.tiles[cy - 5][cx - 7].structure = null;
    col.tiles[cy - 3][cx - 8].structure = null;
    col.tiles[cy - 3][cx - 7].structure = null;
    for (let i = 0; i < 4; i++) {
      col.tiles[cy - 10][cx + 10 + i].natural = 'steel_ore';
      col.tiles[cy + 10][cx + 10 + i].natural = 'rock';
      col.tiles[cy + 12][cx + 10 + i].natural = 'tree';
    }
    col.resources.wood = 8; // Critically low wood needed to rebuild wall & beds!
    col.resources.steel = 15;
    col.resources.stone = 10;
    markGridDirty(col);

    check(
      getColonyIndex(col).shelteredBeds < col.pawns.length,
      `Setup confirmed shelteredBeds (${getColonyIndex(col).shelteredBeds}) < residents (${col.pawns.length})`
    );
    setPolicy(col, { mode: 'delegate', woodTarget: 160, radius: 18 });
    activateAutopilot(col);

    const gRes = stepProactiveResourceGathering(col);
    check(
      gRes.chopWood >= 3 && gRes.mineSteel >= 3 && gRes.mineStone >= 3,
      `Catch-22 cured: shelteredBeds < residents STILL marks chop(${gRes.chopWood}), steel(${gRes.mineSteel}), stone(${gRes.mineStone})`
    );

    // Suite 61 silence still preserved even in Catch-22 recovery
    stopAutopilot(col);
    endHandsFree(col);
    const manualCol = makeWave57Colony({ biome: 'temperate', seed: 570202, day: 19, crewCount: 5 });
    manualCol.tiles[manualCol.landing!.y - 5][manualCol.landing!.x - 7].structure = null;
    manualCol.tiles[manualCol.landing!.y + 10][manualCol.landing!.x + 10].natural = 'tree';
    manualCol.resources.wood = 5;
    markGridDirty(manualCol);
    startHandsFree(manualCol); // Hands-free without autopilot.enabled
    const quietRes = stepProactiveResourceGathering(manualCol);
    check(
      quietRes.chopWood === 0 && quietRes.mineSteel === 0 && quietRes.mineStone === 0,
      'Suite 61 silence preserved: hands-free without autopilot.enabled marks 0 orders'
    );
    endHandsFree(manualCol);
  }

  // =========================================================================
  // 3. PEACEFUL WILDLIFE & NON-HOSTILE ANIMALS NEVER BLOCK GATHERING,
  //    WHILE REAL HOSTILE PREDATORS & RAIDERS STILL BLOCK WITHIN 6.5 TILES
  // =========================================================================
  {
    const col = makeWave57Colony({ biome: 'temperate', seed: 570301, day: 19, crewCount: 4 });
    const cx = col.landing!.x;
    const cy = col.landing!.y;
    // Place trees & ore right next to peaceful grazing wildlife + peaceful animal (hostile: false & docile grazer)
    for (let i = 0; i < 3; i++) {
      col.tiles[cy + 9][cx + 10 + i].natural = 'tree';
      col.tiles[cy - 9][cx + 10 + i].natural = 'steel_ore';
      col.tiles[cy + 11][cx + 10 + i].natural = 'rock';
    }
    const deer = createDeer(cx + 10.5, cy + 9.2); // faction: 'wildlife', right next to trees!
    const peacefulAnimal = {
      ...structuredClone(deer),
      id: 'peaceful-alpaca-1',
      name: 'Grazing Alpaca',
      faction: 'animal' as const,
      hostile: false,
      x: cx + 10.5,
      y: cy - 8.8, // 0.2 tiles from steel_ore!
      job: { type: 'idle' as const, label: 'Grazing' },
    } as Pawn;
    const docileAnimalNoFlag = {
      ...structuredClone(deer),
      id: 'docile-ibex-2',
      name: 'Mountain Ibex',
      faction: 'animal' as const,
      trait: 'Docile',
      x: cx + 10.5,
      y: cy + 10.8, // 0.2 tiles from rock!
      job: { type: 'idle' as const, label: 'Grazing' },
    } as Pawn;
    col.pawns.push(deer, peacefulAnimal, docileAnimalNoFlag);
    col.resources.wood = 20;
    col.resources.steel = 20;
    col.resources.stone = 20;
    markGridDirty(col);
    setPolicy(col, { mode: 'delegate', woodTarget: 160, radius: 18 });
    activateAutopilot(col);

    check(
      isColonySafeForProactiveSteward(col) === true,
      'Peaceful wildlife & non-hostile grazing animals keep colony safe for Proactive Steward'
    );
    const peacefulRes = stepProactiveResourceGathering(col);
    check(
      peacefulRes.chopWood === 3 && peacefulRes.mineSteel === 3 && peacefulRes.mineStone === 3,
      `Peaceful wildlife & grazing animals within 1 tile do NOT block chopping (${peacefulRes.chopWood}) or mining (${peacefulRes.mineSteel}/${peacefulRes.mineStone})`
    );

    // Now test a REAL hostile Manhunter wolf right next to a distant tree/ore vein -> MUST block within 6.5 tiles!
    const hostileCol = makeWave57Colony({ biome: 'temperate', seed: 570302, day: 19, crewCount: 4 });
    const hx = hostileCol.landing!.x;
    const hy = hostileCol.landing!.y;
    hostileCol.tiles[hy + 9][hx + 10].natural = 'tree'; // Near hostile wolf
    hostileCol.tiles[hy - 9][hx - 14].natural = 'tree'; // Safe far tree
    hostileCol.tiles[hy + 9][hx + 11].natural = 'steel_ore'; // Near hostile wolf
    hostileCol.tiles[hy - 9][hx - 15].natural = 'steel_ore'; // Safe far ore
    const madWolf = {
      ...structuredClone(createDeer(hx + 10.5, hy + 9.5)),
      id: 'wolf-manhunter-1',
      name: 'Mad Wolf',
      faction: 'animal' as const,
      trait: 'Manhunter',
      job: { type: 'attack' as const, label: 'Hunting colony' },
    } as Pawn;
    hostileCol.pawns.push(madWolf);
    hostileCol.resources.wood = 20;
    hostileCol.resources.steel = 20;
    markGridDirty(hostileCol);
    setPolicy(hostileCol, { mode: 'delegate', woodTarget: 160, radius: 22 });
    activateAutopilot(hostileCol);

    check(
      isColonySafeForProactiveSteward(hostileCol) === false,
      'Hostile Manhunter wolf still marks colony unsafe for Steward AI'
    );
    const hostileRes = stepProactiveResourceGathering(hostileCol);
    check(
      hostileCol.tiles[hy + 9][hx + 10].designation === 'none' &&
        hostileCol.tiles[hy + 9][hx + 11].designation === 'none' &&
        hostileCol.tiles[hy - 9][hx - 14].designation === 'chop' &&
        hostileCol.tiles[hy - 9][hx - 15].designation === 'mine' &&
        hostileRes.chopWood === 1 &&
        hostileRes.mineSteel === 1,
      'Hostile Manhunter wolf strictly blocks tiles within 6.5 tiles while safe distant tiles still get marked'
    );

    stopAutopilot(col);
    endHandsFree(col);
    stopAutopilot(hostileCol);
    endHandsFree(hostileCol);
  }

  // =========================================================================
  // 4. PROACTIVE COLONY STEWARD: 1 HEALTHY IDLE ADULT TRIGGER (06:00-20:00)
  //    INCLUDING 'Taking a breather' & 'Strolling colony'
  // =========================================================================
  {
    check(
      STEWARD_IDLE_TRIGGER_COUNT === 2 && STEWARD_LOW_STOCK_IDLE_TRIGGER_COUNT === 1,
      `Preserved STEWARD_IDLE_TRIGGER_COUNT=2 and added STEWARD_LOW_STOCK_IDLE_TRIGGER_COUNT=1`
    );

    for (const idleLabel of ['Idle', 'Taking a breather', 'Strolling colony'] as const) {
      const s = makeWave57Colony({ biome: 'temperate', seed: 570400 + idleLabel.length, day: 19, hour: 13, crewCount: 3 });
      const cx = s.landing!.x;
      const cy = s.landing!.y;
      s.tiles[cy][cx + 12].natural = 'steel_ore';
      s.tiles[cy + 1][cx + 12].natural = 'rock';
      s.tiles[cy][cx - 12].natural = 'tree';
      s.tiles[cy + 1][cx - 12].natural = 'tree';
      // Stocks ABOVE old crisis thresholds (95/85/110) but BELOW healthy targets (180/160/220)!
      s.resources.steel = STEWARD_HEALTHY_STEEL_TARGET - 30; // 150
      s.resources.stone = STEWARD_HEALTHY_STONE_TARGET - 20; // 140
      s.resources.wood = STEWARD_HEALTHY_WOOD_TARGET - 40; // 180
      // Only 1 healthy idle adult (other 2 are busy cooking & researching!)
      s.pawns[0].job = { type: 'idle', label: idleLabel };
      s.pawns[0].idleWaitUntil = s.gameTime + 25;
      s.pawns[0].path = idleLabel === 'Strolling colony' ? [{ x: cx + 1, y: cy + 1 }] : [];
      s.pawns[1].job = { type: 'cook', label: 'Cooking meal' };
      s.pawns[2].job = { type: 'research', label: 'Researching' };
      markGridDirty(s);
      activateAutopilot(s);
      resetProactiveStewardRuntime(s);

      // Nighttime (23:00): MUST NOT disturb colonists when stocks are above emergency thresholds!
      s.hour = 23;
      const nightM = stepProactiveMining(s);
      const nightC = stepProactiveChopping(s);
      check(
        nightM.marked === 0 && nightC.marked === 0,
        `[${idleLabel}] Nighttime 23:00 does NOT trigger single-idle gathering`
      );

      // Work hours (13:00): 1 healthy idle adult MUST trigger BOTH mining & chopping AND wake up!
      s.hour = 13;
      const reportPre = computeColonyInitiativeReport(s);
      check(
        reportPre.idleHealthyAdults === 1,
        `[${idleLabel}] Initiative report detects 1 healthy idle adult (got ${reportPre.idleHealthyAdults})`
      );
      const stepRes = stepProactiveColonySteward(s, { force: true });
      check(
        stepRes.ran && stepRes.minedMarked >= 2 && stepRes.choppedMarked >= 2,
        `[${idleLabel}] Single healthy idle adult during 06:00-20:00 triggers proactive mining (${stepRes.minedMarked}) & chopping (${stepRes.choppedMarked})`
      );
      check(
        s.pawns[0].idleWaitUntil === 0 && s.pawns[0].path.length === 0,
        `[${idleLabel}] Idle/gabut colonist woken immediately with idleWaitUntil=0 and cleared stroll path`
      );
      stopAutopilot(s);
      endHandsFree(s);
    }

    // When stocks are ALREADY above ALL healthy targets (>=220 wood, >=180 steel, >=160 stone),
    // 1 single idle adult does NOT over-queue (still requires STEWARD_IDLE_TRIGGER_COUNT === 2)!
    const abundant = makeWave57Colony({ biome: 'temperate', seed: 570410, day: 19, hour: 13, crewCount: 3 });
    abundant.tiles[abundant.landing!.y][abundant.landing!.x + 12].natural = 'steel_ore';
    abundant.tiles[abundant.landing!.y][abundant.landing!.x - 12].natural = 'tree';
    abundant.resources.steel = STEWARD_HEALTHY_STEEL_TARGET + 20;
    abundant.resources.stone = STEWARD_HEALTHY_STONE_TARGET + 20;
    abundant.resources.wood = STEWARD_HEALTHY_WOOD_TARGET + 20;
    abundant.pawns[0].job = { type: 'idle', label: 'Taking a breather' };
    abundant.pawns[1].job = { type: 'cook', label: 'Cooking' };
    abundant.pawns[2].job = { type: 'research', label: 'Researching' };
    markGridDirty(abundant);
    activateAutopilot(abundant);
    check(
      stepProactiveMining(abundant).marked === 0 && stepProactiveChopping(abundant).marked === 0,
      'With abundant stocks above all healthy targets, 1 idle adult stays quiet (requires STEWARD_IDLE_TRIGGER_COUNT=2)'
    );
    stopAutopilot(abundant);
    endHandsFree(abundant);
  }

  // =========================================================================
  // 5. 3-TIER INDOOR SCHOOLHOUSE BUILDER:
  //    Tier 2 Compact 4x4 on crowded/rocky maps + Tier 3 Day 10+ Indoor Hall Fallback
  // =========================================================================
  {
    // 5A. Unit check on buildCompactChildrenSchoolhouseCells (16 cells, door at dx=1, dy=3, enclosed school_desk)
    const compactCells = buildCompactChildrenSchoolhouseCells({ x: 10, y: 10 }, true, false);
    check(
      compactCells.length === 16 &&
        compactCells.some((c) => c.structure === 'door' && c.x === 11 && c.y === 13) &&
        compactCells.some((c) => c.structure === 'school_desk' && c.x === 11 && c.y === 11) &&
        compactCells.some((c) => c.structure === 'torch' && c.x === 12 && c.y === 11) &&
        compactCells.filter((c) => c.structure === 'stone_wall').length === 11,
      `buildCompactChildrenSchoolhouseCells builds valid 4x4 enclosed 16-cell layout with aligned door & school_desk`
    );

    // 5B. Crowded/rocky map where NO 5x4 fits ANYWHERE, ONLY ONE 4x4 pocket fits -> builds Tier 2 Compact 4x4!
    const rocky4x4 = makeWave57Colony({ biome: 'tundra', seed: 570501, day: 8, crewCount: 5 });
    const rcx = rocky4x4.landing!.x;
    const rcy = rocky4x4.landing!.y;
    // Pre-place survival defenses (2 turrets, 3 spike traps, heater) so Schoolhouse triggers immediately!
    placeStruct(rocky4x4, rcx - 6, rcy - 2, 'heater');
    placeStruct(rocky4x4, rcx - 10, rcy + 11, 'turret');
    placeStruct(rocky4x4, rcx - 5, rcy + 11, 'turret');
    for (let i = 0; i < 3; i++) placeStruct(rocky4x4, rcx - 8 + i * 2, rcy + 13, 'spike_trap');
    // Fill every free tile outside existing structures/avenues with rock EXCEPT one 4x4 pocket at (rcx - 6, rcy - 13) + its south entry tile + path!
    const pocketX = rcx - 6;
    const pocketY = rcy - 13;
    const isProtectedOpen = (x: number, y: number): boolean => {
      // Exact 4x4 pocket (width 4, height 4) + south entry tile (pocketX+1, pocketY+4)
      if (x >= pocketX && x <= pocketX + 3 && y >= pocketY && y <= pocketY + 3) return true;
      if (x === pocketX + 1 && y === pocketY + 4) return true;
      // Keep main NS & EW corridors open for builder reachability
      if (Math.abs(x - rcx) <= 1 || Math.abs(y - rcy) <= 1) return true;
      if (y === pocketY + 4 && x >= pocketX + 1 && x <= rcx) return true;
      return false;
    };
    for (let y = 2; y < rocky4x4.height - 2; y++) {
      for (let x = 2; x < rocky4x4.width - 2; x++) {
        const t = rocky4x4.tiles[y][x];
        if (t.structure || t.zone !== 'none' || isTileEnclosed(rocky4x4, x, y) || isProtectedOpen(x, y)) continue;
        // Checker-rock every 3rd tile so NO 5x4 plot fits anywhere while keeping paths walkable!
        if ((x - pocketX + 200) % 3 === 0 || (y - pocketY + 200) % 3 === 0) {
          t.natural = 'rock';
          t.naturalHp = 80;
        }
      }
    }
    // Place rocks right next to the east/west edges of the 4x4 pocket so it CANNOT fit a 5x4 plot!
    rocky4x4.tiles[pocketY + 1][pocketX + 4].natural = 'rock';
    rocky4x4.tiles[pocketY + 1][pocketX + 4].naturalHp = 80;
    rocky4x4.tiles[pocketY + 1][pocketX - 1].natural = 'rock';
    rocky4x4.tiles[pocketY + 1][pocketX - 1].naturalHp = 80;
    rocky4x4.resources.wood = 240;
    rocky4x4.resources.stone = 150;
    rocky4x4.resources.steel = 120;
    markGridDirty(rocky4x4);

    activateAutopilot(rocky4x4);
    let schoolBps4x4Len = 0;
    let exact4x4Debit = false;
    let has4x4DeskAndDoor = false;
    for (let step = 0; step < 6 && !hasChildrenSchoolhouse(rocky4x4); step++) {
      rocky4x4.gameTime += 5;
      const w0 = rocky4x4.resources.wood;
      const st0 = rocky4x4.resources.stone;
      const stl0 = rocky4x4.resources.steel;
      stepCivilizationArchitect(rocky4x4);
      const bpsNow = getColonyIndex(rocky4x4).blueprints;
      const schBps = bpsNow.filter((b) => b.blueprint?.projectId?.includes('children_schoolhouse'));
      if (schBps.length > 0) {
        schoolBps4x4Len = schBps.length;
        const expW4 = schBps.reduce((sum, b) => sum + (STRUCTURES[b.blueprint!.structure].cost.wood ?? 0), 0);
        const expSt4 = schBps.reduce((sum, b) => sum + (STRUCTURES[b.blueprint!.structure].cost.stone ?? 0), 0);
        const expStl4 = schBps.reduce((sum, b) => sum + (STRUCTURES[b.blueprint!.structure].cost.steel ?? 0), 0);
        exact4x4Debit =
          w0 - rocky4x4.resources.wood === expW4 &&
          st0 - rocky4x4.resources.stone === expSt4 &&
          stl0 - rocky4x4.resources.steel === expStl4;
        has4x4DeskAndDoor =
          schBps.some((b) => b.blueprint?.structure === 'school_desk') &&
          schBps.some((b) => b.blueprint?.structure === 'door');
      }
      if (bpsNow.length > 0) {
        finishBlueprints(rocky4x4, rocky4x4.pawns[0].id);
        rocky4x4.gameTime += 1;
        stepCivilizationArchitect(rocky4x4);
      }
    }
    check(
      schoolBps4x4Len === 16 && has4x4DeskAndDoor && exact4x4Debit,
      `Crowded rocky map builds Tier 2 Compact 4x4 Schoolhouse (16 cells) with exact real debits (got ${schoolBps4x4Len} cells, exactDebit=${exact4x4Debit})`
    );
    const desk4x4 = getColonyIndex(rocky4x4).structureTiles.school_desk?.[0];
    check(
      hasChildrenSchoolhouse(rocky4x4) && Boolean(desk4x4) && isTileEnclosed(rocky4x4, desk4x4!.x, desk4x4!.y),
      'Completed Tier 2 Compact 4x4 Schoolhouse has an operational enclosed school_desk'
    );
    stopAutopilot(rocky4x4);
    endHandsFree(rocky4x4);

    // 5C. Ultra-crowded Day 10+ map where NEITHER 5x4 nor 4x4 fits anywhere -> Tier 3 places real-cost
    //     school_desk (24 wood, 4 steel, 0W) inside existing enclosed Civic Tavern/Cafe/Dining hall!
    const ultraCrowded = makeWave57Colony({ biome: 'desert', seed: 570502, day: 12, crewCount: 5 });
    const ucx = ultraCrowded.landing!.x;
    const ucy = ultraCrowded.landing!.y;
    // Pre-place 2 desert coolers & biofuel/fab/turrets so Schoolhouse runs cleanly
    placeStruct(ultraCrowded, ucx - 6, ucy - 2, 'cooler');
    placeStruct(ultraCrowded, ucx - 10, ucy + 11, 'turret');
    placeStruct(ultraCrowded, ucx - 5, ucy + 11, 'turret');
    for (let i = 0; i < 3; i++) placeStruct(ultraCrowded, ucx - 8 + i * 2, ucy + 13, 'spike_trap');
    placeStruct(ultraCrowded, ucx + 4, ucy - 3, 'biofuel_refinery');
    placeStruct(ultraCrowded, ucx + 5, ucy - 3, 'fabrication_bench');
    // Rock-lattice every (even, even) exterior tile so all odd rows/cols stay 4-connected walkable to the
    // Tavern door while NEITHER 5x4 NOR 4x4 plots can fit anywhere on the map!
    for (let y = 2; y < ultraCrowded.height - 2; y++) {
      for (let x = 2; x < ultraCrowded.width - 2; x++) {
        const t = ultraCrowded.tiles[y][x];
        if (t.structure || t.zone !== 'none' || isTileEnclosed(ultraCrowded, x, y)) continue;
        if (Math.abs(x - ucx) <= 1 || Math.abs(y - ucy) <= 1) continue;
        if (y === ucy + 9 && x === ucx - 7) continue;
        if (x % 2 === 0 && y % 2 === 0) {
          t.natural = 'rock';
          t.naturalHp = 80;
        }
      }
    }
    // Tight resources (80 wood, 18 steel, 0 stone — cannot afford any 4x4/5x4 room, plenty for 24W+4Stl desk!)
    ultraCrowded.resources.wood = 80;
    ultraCrowded.resources.steel = 18;
    ultraCrowded.resources.stone = 0;
    markGridDirty(ultraCrowded);

    activateAutopilot(ultraCrowded);
    let tier3DeskPlaced = false;
    let tier3Enclosed = false;
    let tier3ExactDebit = false;
    let tier3DW = 0;
    let tier3DStl = 0;
    for (let step = 0; step < 6 && !hasChildrenSchoolhouse(ultraCrowded); step++) {
      ultraCrowded.gameTime += 5;
      const wBefore3 = ultraCrowded.resources.wood;
      const sBefore3 = ultraCrowded.resources.steel;
      stepCivilizationArchitect(ultraCrowded);
      const bpsNow = getColonyIndex(ultraCrowded).blueprints;
      const bp3 = bpsNow.find((b) => b.blueprint?.structure === 'school_desk');
      if (bp3) {
        tier3DeskPlaced = true;
        tier3Enclosed = isTileEnclosed(ultraCrowded, bp3.x, bp3.y);
        tier3DW = wBefore3 - ultraCrowded.resources.wood;
        tier3DStl = sBefore3 - ultraCrowded.resources.steel;
        tier3ExactDebit = tier3DW === 24 && tier3DStl === 4 && bpsNow.length === 1;
      }
      if (bpsNow.length > 0) {
        finishBlueprints(ultraCrowded, ultraCrowded.pawns[0].id);
        ultraCrowded.gameTime += 1;
        stepCivilizationArchitect(ultraCrowded);
      }
    }
    check(
      tier3DeskPlaced && tier3Enclosed && tier3ExactDebit,
      `Day 10+ ultra-crowded map places Tier 3 indoor school_desk inside enclosed civic hall with exact -24 wood / -4 steel debit (placed=${tier3DeskPlaced}, enclosed=${tier3Enclosed}, dW=${tier3DW}, dStl=${tier3DStl})`
    );
    const desk3Tile = getColonyIndex(ultraCrowded).structureTiles.school_desk?.[0];
    const desk3RoomId = desk3Tile ? getColonyIndex(ultraCrowded).roomGrid[desk3Tile.y * ultraCrowded.width + desk3Tile.x] : 0;
    const desk3Room = getColonyIndex(ultraCrowded).rooms.get(desk3RoomId);
    check(
      hasChildrenSchoolhouse(ultraCrowded) &&
        Boolean(desk3Tile) &&
        isTileEnclosed(ultraCrowded, desk3Tile!.x, desk3Tile!.y) &&
        desk3Room?.kind !== 'workshop' &&
        desk3Room?.kind !== 'storage',
      `Tier 3 Indoor Schoolhouse active inside enclosed civic hall (roomKind=${desk3Room?.kind}) without corrupting workshop/storage`
    );
    stopAutopilot(ultraCrowded);
    endHandsFree(ultraCrowded);
  }

  // =========================================================================
  // 6. PHYSICAL ALIEN FACILITIES: EXACT 4/6 COMPONENT COSTS, MODEST STEEL/SILVER
  //    BUFFERS, 300W HEADROOM PRIORITY SPLIT & findCivicBuildSite FALLBACK
  // =========================================================================
  {
    // 6A. Headroom >= 300W + EXACT 4 components + modest steel (85 + 12 = 97) + modest silver (60 + 10 = 70)
    //     MUST build `xeno_lab` immediately!
    const labCol = makeWave57Colony({ biome: 'temperate', seed: 570601, day: 18, crewCount: 5, solarCount: 5 });
    prepMatureColonyForAlien(labCol);
    attachAlienSalvage(labCol, [2, 1, 0, 0], [0]);
    const pwrLab = getColonyPowerBreakdown(labCol);
    const labHeadroom = Math.max(pwrLab.totalGeneratedW, 420 * 5) - pwrLab.demandW;
    check(labHeadroom >= 300, `Setup verified headroom >= 300W (${labHeadroom}W)`);

    // Set EXACT 4 components (old code demanded 4 + 2 = 6!), modest steel (85 + 12 = 97), modest silver (60 + 10 = 70)!
    labCol.resources.component = 4;
    labCol.resources.steel = (STRUCTURES.xeno_lab.cost.steel ?? 85) + 12; // 97 (old code demanded 85 + 25 + 20 = 130!)
    labCol.resources.silver = (STRUCTURES.xeno_lab.cost.silver ?? 60) + 10; // 70 (old code demanded 60 + 35 = 95!)
    markGridDirty(labCol);

    activateAutopilot(labCol);
    const labSt0 = labCol.resources.steel;
    const labSv0 = labCol.resources.silver;
    const labCp0 = labCol.resources.component ?? 0;
    const actedLab = stepCivilizationArchitect(labCol);
    const labBp = getColonyIndex(labCol).blueprints.find((b) => b.blueprint?.structure === 'xeno_lab');
    check(
      actedLab &&
        Boolean(labBp) &&
        labSt0 - labCol.resources.steel === (STRUCTURES.xeno_lab.cost.steel ?? 85) &&
        labSv0 - labCol.resources.silver === (STRUCTURES.xeno_lab.cost.silver ?? 60) &&
        labCp0 - (labCol.resources.component ?? 0) === 4 &&
        (labCol.resources.component ?? -1) === 0,
      `xeno_lab built at EXACT 4 components & modest steel/silver buffers (bp=${Boolean(labBp)}, comp=${labCp0}->${labCol.resources.component}, steel=${labSt0}->${labCol.resources.steel}, silver=${labSv0}->${labCol.resources.silver})`
    );
    stopAutopilot(labCol);
    endHandsFree(labCol);

    // 6B. Headroom < 300W + EXACT 6 components + modest steel (140 + 12 = 152) + modest silver (120 + 10 = 130)
    //     MUST build `zero_point_gen` FIRST before `xeno_lab` (and Wave 29 must NOT steal its 6 components)!
    const zpCol = makeWave57Colony({ biome: 'temperate', seed: 570602, day: 18, crewCount: 5, solarCount: 4 });
    prepMatureColonyForAlien(zpCol);
    attachAlienSalvage(zpCol, [2, 2, 1, 0], [0, 4]);
    const pwrZp = getColonyPowerBreakdown(zpCol);
    const zpHeadroom = Math.max(pwrZp.totalGeneratedW, 420 * 4) - pwrZp.demandW;
    check(zpHeadroom < 300, `Setup verified headroom < 300W (${zpHeadroom}W)`);

    zpCol.resources.component = 6; // Exact costComp = 6 (old code demanded 6 + 2 = 8!)
    zpCol.resources.steel = (STRUCTURES.zero_point_gen.cost.steel ?? 140) + 12; // 152
    zpCol.resources.silver = (STRUCTURES.zero_point_gen.cost.silver ?? 120) + 10; // 130
    markGridDirty(zpCol);

    activateAutopilot(zpCol);
    const zpSt0 = zpCol.resources.steel;
    const zpSv0 = zpCol.resources.silver;
    const zpCp0 = zpCol.resources.component ?? 0;
    const actedZp = stepCivilizationArchitect(zpCol);
    const zpBp = getColonyIndex(zpCol).blueprints.find((b) => b.blueprint?.structure === 'zero_point_gen');
    check(
      actedZp &&
        Boolean(zpBp) &&
        zpSt0 - zpCol.resources.steel === (STRUCTURES.zero_point_gen.cost.steel ?? 140) &&
        zpSv0 - zpCol.resources.silver === (STRUCTURES.zero_point_gen.cost.silver ?? 120) &&
        zpCp0 - (zpCol.resources.component ?? 0) === 6 &&
        (zpCol.resources.component ?? -1) === 0,
      `With headroom < 300W, zero_point_gen built FIRST at EXACT 6 components & modest steel/silver buffers (bp=${Boolean(zpBp)}, comp=${zpCp0}->${zpCol.resources.component})`
    );
    stopAutopilot(zpCol);
    endHandsFree(zpCol);

    // 6C. Tight netW < 180W (solarCount=2) with 6 components & Alien salvage: Wave 29 yields so
    //     +5,000W zero_point_gen builds instead of spending 2 components on a Wind Turbine!
    const zpLowPwr = makeWave57Colony({ biome: 'temperate', seed: 570605, day: 18, crewCount: 5, solarCount: 2 });
    prepMatureColonyForAlien(zpLowPwr);
    attachAlienSalvage(zpLowPwr, [2, 2, 1, 0], [0, 4]);
    zpLowPwr.resources.component = 6;
    zpLowPwr.resources.steel = (STRUCTURES.zero_point_gen.cost.steel ?? 140) + 12;
    zpLowPwr.resources.silver = (STRUCTURES.zero_point_gen.cost.silver ?? 120) + 10;
    markGridDirty(zpLowPwr);
    activateAutopilot(zpLowPwr);
    const actedZpLow = stepCivilizationArchitect(zpLowPwr);
    const zpLowBp = getColonyIndex(zpLowPwr).blueprints.find((b) => b.blueprint?.structure === 'zero_point_gen');
    check(
      actedZpLow && Boolean(zpLowBp) && (zpLowPwr.resources.component ?? -1) === 0,
      `When netW < 180W and colony holds 6 components + Alien salvage, Wave 29 yields to +5,000W zero_point_gen (bp=${zpLowBp?.blueprint?.structure}, compLeft=${zpLowPwr.resources.component})`
    );
    stopAutopilot(zpLowPwr);
    endHandsFree(zpLowPwr);

    // 6D. Crowded workshop & paved industrial yard -> falls back cleanly and places xeno_lab!
    const crowdedAlien = makeWave57Colony({ biome: 'temperate', seed: 570603, day: 20, crewCount: 5, solarCount: 5 });
    prepMatureColonyForAlien(crowdedAlien);
    attachAlienSalvage(crowdedAlien, [3, 1, 1, 0], [0, 4]);
    const acx = crowdedAlien.landing!.x;
    const acy = crowdedAlien.landing!.y;
    // Fill every remaining open indoor tile in the Production Hall with shelves AND pave all open exterior grass
    // inside radius so standard unpaved slots are crowded, exercising our paved/civic fallback!
    for (let y = acy - 4; y <= acy - 2; y++) {
      for (let x = acx + 3; x <= acx + 6; x++) {
        if (!crowdedAlien.tiles[y][x].structure) {
          placeStruct(crowdedAlien, x, y, 'shelf');
        }
      }
    }
    for (let y = 2; y < crowdedAlien.height - 2; y++) {
      for (let x = 2; x < crowdedAlien.width - 2; x++) {
        const t = crowdedAlien.tiles[y][x];
        if (!t.structure && t.zone === 'none' && !isTileEnclosed(crowdedAlien, x, y)) {
          t.terrain = 'stone_floor';
        }
      }
    }
    crowdedAlien.resources.component = 4;
    crowdedAlien.resources.steel = 120;
    crowdedAlien.resources.silver = 90;
    markGridDirty(crowdedAlien);

    activateAutopilot(crowdedAlien);
    const actedFallback = stepCivilizationArchitect(crowdedAlien);
    const fallbackBp = getColonyIndex(crowdedAlien).blueprints.find((b) => b.blueprint?.structure === 'xeno_lab');
    check(
      actedFallback && Boolean(fallbackBp),
      `Crowded enclosed workshop + paved yard falls back cleanly and places xeno_lab (${fallbackBp?.x},${fallbackBp?.y})`
    );

    // Suite 110 weaponQueue steel shield STILL strictly blocks Alien facilities!
    const wqAlien = makeWave57Colony({ biome: 'temperate', seed: 570604, day: 20, crewCount: 5, solarCount: 5 });
    prepMatureColonyForAlien(wqAlien);
    attachAlienSalvage(wqAlien, [3, 2, 1, 0], [0, 4]);
    wqAlien.resources.component = 12;
    wqAlien.resources.steel = 400;
    wqAlien.resources.silver = 400;
    markGridDirty(wqAlien);
    activateAutopilot(wqAlien);
    queueWeapon(wqAlien, 'rifle', false);
    stepCivilizationArchitect(wqAlien);
    const wqAlienBps = getColonyIndex(wqAlien).blueprints.filter((b) =>
      ['xeno_lab', 'zero_point_gen', 'xeno_forge', 'synth_kitchen', 'android_cradle', 'dream_dome'].includes(
        b.blueprint?.structure ?? ''
      )
    );
    check(
      wqAlienBps.length === 0,
      'Suite 110 weaponQueue defense shield still strictly blocks Alien facilities'
    );
    stopAutopilot(crowdedAlien);
    endHandsFree(crowdedAlien);
    stopAutopilot(wqAlien);
    endHandsFree(wqAlien);
  }

  // =========================================================================
  // 7. STATIC ARCHITECTURE & HYGIENE INVARIANTS
  // =========================================================================
  {
    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenFileUrl = ['fileURL', 'ToPath'].join('');
    const stewardSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/systems/proactiveColonySteward.ts'),
      'utf8'
    );
    const neighSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/ai/neighborhood.ts'),
      'utf8'
    );
    const testSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'tests/wave57ZeroGabutGathering.test.ts'),
      'utf8'
    );

    const stewardImports = stewardSrc
      .split('\n')
      .map((l) => l.trim())
      .filter((l) => l.startsWith('import '));
    check(
      stewardImports.length === 2 &&
        stewardImports.every((l) => l.includes("from '../constants'") || l.includes("from '../types'")),
      `proactiveColonySteward.ts preserves exact 2 pure imports (got ${stewardImports.length})`
    );
    check(!stewardSrc.includes(forbiddenRng), 'Zero non-deterministic RNG in proactiveColonySteward.ts');
    check(!neighSrc.includes(forbiddenRng), 'Zero non-deterministic RNG in neighborhood.ts');
    check(!neighSrc.includes(forbiddenBridge), 'Zero liveRuntimeBridge import in neighborhood.ts');
    check(!testSrc.includes(forbiddenRng), 'Zero non-deterministic RNG in wave57ZeroGabutGathering.test.ts');
    check(!testSrc.includes(forbiddenFileUrl), 'Zero forbidden URL-path helper in wave57ZeroGabutGathering.test.ts');
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `Wave 57 Track 3 Zero-Gabut Proactive Gathering, 3-Tier Indoor Schoolhouse & Physical Alien Facility Builder PASS (${assertions} assertions): Day 4+ proactive woodcutting/mining runs while ledger.active blueprints are pending and when shelteredBeds < residents (Catch-22 cured), ignores peaceful wildlife/grazing animals while respecting hostile Manhunter predators, single healthy idle adult (including Taking a breather / Strolling colony) triggers work-hour mining & chopping below healthy targets, 3-tier Schoolhouse builds 5x4 -> 4x4 compact -> Day 10+ indoor hall school_desk with exact real costs, and physical Alien facilities build at exact 4/6 component costs with 300W headroom priority split & findCivicBuildSite fallback.`
    : `Wave 57 Track 3 FAIL (${failures.length} failure(s) / ${assertions} assertions): ${failures.join(' | ')}`;

  return { passed, assertions, summary };
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave57ZeroGabutGathering'));

if (isMain) {
  runWave57ZeroGabutGatheringTests()
    .then((res) => {
      console.log(res.summary);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
