import * as fs from 'node:fs';
import * as path from 'node:path';
import {
  getColonyIndex,
  getRoomAt,
  isTileEnclosed,
  isTileIndoors,
  markGridDirty,
} from '../src/game/colonyIndex';
import {
  BUILD_MENU_ORDER,
  SECONDS_PER_DAY,
  STRUCTURES,
  TRADE_OFFERS,
} from '../src/game/constants';
import {
  BIO_ALLOY_SELF_HEAL_HP_PER_SEC,
  applyToolAtTile,
  computeCoverBonus,
  getAlienPhysicalGridSummary,
  getColonyPower,
  getColonyPowerBreakdown,
  getDragTiles,
  getLiveRoomTemperatureAt,
  getWorkshopLinkBonus,
  isElectricMachineStructure,
  isWallTile,
  repairBrokenMachine,
  runAndroidCradleAscension,
  runSynthKitchenBatch,
  runXenoForgeCraft,
  stepBioAlloyWallSelfHeal,
  stepFuelGenerators,
  stepSimulation,
  triggerMachineBreakdown,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import {
  ALIEN_ASCENSION_SAVE_VERSION,
  ALIEN_BLUEPRINT_CATALOG,
  ALIEN_EQUIPMENT_IDS,
  computeMaterialReplacementValue,
  createAlienTechAscensionState,
  deserializeAlienTechAscension,
  serializeAlienTechAscension,
  type AlienTechAscensionState,
} from '../src/game/systems/alienTechAscension';
import type { GameState, ScenarioType, StructureType } from '../src/game/types';

function makeFixture(seed = 48101, scenario: ScenarioType = 'crashlanded'): GameState {
  const s = runWithClock({ rng: seed, sequence: 48, remainder: 0 }, () =>
    createInitialGameState(
      `Wave48AlienBuild-${seed}`,
      'temperate',
      'chill',
      scenario,
      generateStartingCrew(scenario, true),
      [],
      false,
      false,
      true,
      false,
      seed
    )
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  s.day = 14;
  s.hour = 12;
  s.season = 'spring';
  s.gameTime = SECONDS_PER_DAY * 13.5;
  s.speed = 1;
  s.nextEventAt = 1e6;
  s.crashPods = [];
  s.groundItems = [];
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.autonomy!.policy.mode = 'manual';
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  s.research.unlocked.electricity = true;
  s.research.unlocked.armory = true;

  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y]?.[x];
      if (!t) continue;
      t.zone = 'none';
      t.designation = 'none';
      t.blueprint = null;
      t.structure = null;
      t.fire = 0;
      t.filth = 0;
      if (x >= 6 && x <= 44 && y >= 6 && y <= 38) {
        t.terrain = 'grass';
        t.natural = 'none';
      }
    }
  }

  for (const [i, p] of s.pawns.entries()) {
    p.x = 20.5 + i;
    p.y = 20.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.drafted = false;
    p.isYouth = false;
    p.food = 95;
    p.rest = 95;
    p.joy = 90;
    p.social = 85;
    p.mood = 85;
    p.mentalBreakUntil = 0;
    p.path = [];
    p.job = { type: 'idle', label: 'Idle' };
  }
  markGridDirty(s);
  return s;
}

function placeStructure(
  state: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const def = STRUCTURES[type];
  const t = state.tiles[y][x];
  t.terrain = 'grass';
  t.natural = 'none';
  t.blueprint = null;
  t.designation = 'none';
  t.fire = 0;
  t.structure = {
    type,
    hp: def.maxHp,
    maxHp: def.maxHp,
  };
  markGridDirty(state);
}

function seedAlienAscensionOnState(state: GameState, alien: AlienTechAscensionState): void {
  const payloadObj = JSON.parse(serializeAlienTechAscension(alien)) as Record<string, unknown>;
  const wrapped = {
    v: ALIEN_ASCENSION_SAVE_VERSION,
    d: alien.day,
    p: payloadObj,
  };
  const aug = state as GameState & {
    livingExpansion?: Record<string, unknown>;
    wave46AlienAscension?: unknown;
  };
  if (!aug.livingExpansion) aug.livingExpansion = {};
  aug.livingExpansion.alienAscension = wrapped;
  aug.wave46AlienAscension = wrapped;
}

function readAlienAscensionFromState(state: GameState): AlienTechAscensionState {
  const aug = state as GameState & {
    livingExpansion?: { alienAscension?: { p?: Record<string, unknown> } };
  };
  const p = aug.livingExpansion?.alienAscension?.p;
  if (!p) return createAlienTechAscensionState(4801, state.day);
  return deserializeAlienTechAscension(JSON.stringify(p));
}

function isCleanEnglish(text: string): boolean {
  return (
    typeof text === 'string' &&
    text.trim().length > 0 &&
    !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text) &&
    !/\b(xeno_lab|xeno_forge|android_cradle|synth_kitchen|zero_point_gen|bio_alloy_wall|dream_dome|grav_pad|phase_gate|school_desk)\b/.test(
      text
    )
  );
}

export function runWave48AlienBuildMachinesTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) {
      throw new Error(`[wave48AlienBuildMachines] Assertion failed: ${label}`);
    }
    assertions += 1;
  };

  const ALL_NEW_STRUCTS: Exclude<StructureType, 'wood_floor' | 'stone_floor'>[] = [
    'xeno_lab',
    'xeno_forge',
    'android_cradle',
    'synth_kitchen',
    'zero_point_gen',
    'bio_alloy_wall',
    'dream_dome',
    'grav_pad',
    'phase_gate',
    'school_desk',
  ];

  // =========================================================================
  // 1. All 10 Physical Structures in STRUCTURES & BUILD_MENU_ORDER
  // =========================================================================
  {
    for (const st of ALL_NEW_STRUCTS) {
      const def = STRUCTURES[st];
      check(Boolean(def), `STRUCTURES defines ${st}`);
      check(BUILD_MENU_ORDER.includes(st), `BUILD_MENU_ORDER includes ${st}`);
      check(isCleanEnglish(def.name), `${st} name is clean English`);
      check(isCleanEnglish(def.shortName), `${st} shortName is clean English`);
      check(isCleanEnglish(def.description), `${st} description is clean English`);
      check(isCleanEnglish(def.helpTip ?? ''), `${st} helpTip is clean English`);
    }

    // Exact spec verification for all 10 structures
    check(
      STRUCTURES.xeno_lab.name === 'Xeno-Decoding Lab' &&
        STRUCTURES.xeno_lab.shortName === 'Xeno Lab' &&
        STRUCTURES.xeno_lab.category === 'production' &&
        STRUCTURES.xeno_lab.powerDraw === 300 &&
        STRUCTURES.xeno_lab.requiresTech === 'electricity' &&
        STRUCTURES.xeno_lab.cost.steel === 85 &&
        STRUCTURES.xeno_lab.cost.silver === 60 &&
        STRUCTURES.xeno_lab.cost.component === 4 &&
        STRUCTURES.xeno_lab.maxHp === 190,
      'xeno_lab matches exact spec'
    );
    check(
      STRUCTURES.xeno_forge.name === 'Xeno-Forge Foundry' &&
        STRUCTURES.xeno_forge.shortName === 'Xeno Forge' &&
        STRUCTURES.xeno_forge.category === 'production' &&
        STRUCTURES.xeno_forge.powerDraw === 420 &&
        STRUCTURES.xeno_forge.requiresTech === 'armory' &&
        STRUCTURES.xeno_forge.cost.steel === 110 &&
        STRUCTURES.xeno_forge.cost.silver === 80 &&
        STRUCTURES.xeno_forge.cost.component === 5 &&
        STRUCTURES.xeno_forge.maxHp === 210,
      'xeno_forge matches exact spec'
    );
    check(
      STRUCTURES.android_cradle.name === 'Android Ascension Cradle' &&
        STRUCTURES.android_cradle.shortName === 'Android Bay' &&
        STRUCTURES.android_cradle.category === 'production' &&
        STRUCTURES.android_cradle.powerDraw === 480 &&
        STRUCTURES.android_cradle.requiresTech === 'armory' &&
        STRUCTURES.android_cradle.cost.steel === 120 &&
        STRUCTURES.android_cradle.cost.silver === 100 &&
        STRUCTURES.android_cradle.cost.component === 6 &&
        STRUCTURES.android_cradle.maxHp === 220,
      'android_cradle matches exact spec'
    );
    check(
      STRUCTURES.synth_kitchen.name === 'Molecular Synth-Kitchen' &&
        STRUCTURES.synth_kitchen.shortName === 'Synth Cook' &&
        STRUCTURES.synth_kitchen.category === 'production' &&
        STRUCTURES.synth_kitchen.powerDraw === 260 &&
        STRUCTURES.synth_kitchen.requiresTech === 'electricity' &&
        STRUCTURES.synth_kitchen.cost.steel === 75 &&
        STRUCTURES.synth_kitchen.cost.silver === 55 &&
        STRUCTURES.synth_kitchen.cost.component === 3 &&
        STRUCTURES.synth_kitchen.maxHp === 175,
      'synth_kitchen matches exact spec'
    );
    check(
      STRUCTURES.zero_point_gen.name === 'Zero-Point Reactor' &&
        STRUCTURES.zero_point_gen.shortName === 'Zero-Point' &&
        STRUCTURES.zero_point_gen.category === 'power' &&
        STRUCTURES.zero_point_gen.powerGen === 5000 &&
        STRUCTURES.zero_point_gen.powerDraw === 0 &&
        STRUCTURES.zero_point_gen.requiresTech === 'electricity' &&
        STRUCTURES.zero_point_gen.cost.steel === 140 &&
        STRUCTURES.zero_point_gen.cost.silver === 120 &&
        STRUCTURES.zero_point_gen.cost.component === 6 &&
        STRUCTURES.zero_point_gen.maxHp === 260,
      'zero_point_gen matches exact spec'
    );
    check(
      STRUCTURES.bio_alloy_wall.name === 'Bio-Alloy Citadel Wall' &&
        STRUCTURES.bio_alloy_wall.shortName === 'Bio-Alloy' &&
        STRUCTURES.bio_alloy_wall.category === 'structure' &&
        STRUCTURES.bio_alloy_wall.powerDraw === 0 &&
        STRUCTURES.bio_alloy_wall.requiresTech === 'armory' &&
        STRUCTURES.bio_alloy_wall.cost.steel === 28 &&
        STRUCTURES.bio_alloy_wall.cost.stone === 14 &&
        STRUCTURES.bio_alloy_wall.cost.component === 1 &&
        STRUCTURES.bio_alloy_wall.maxHp === 560 &&
        STRUCTURES.bio_alloy_wall.cover === 0.75,
      'bio_alloy_wall matches exact spec'
    );
    check(
      STRUCTURES.dream_dome.name === 'Holographic Dream-Dome' &&
        STRUCTURES.dream_dome.shortName === 'Dream-Dome' &&
        STRUCTURES.dream_dome.category === 'furniture' &&
        STRUCTURES.dream_dome.powerDraw === 320 &&
        STRUCTURES.dream_dome.requiresTech === 'electricity' &&
        STRUCTURES.dream_dome.cost.steel === 80 &&
        STRUCTURES.dream_dome.cost.silver === 75 &&
        STRUCTURES.dream_dome.cost.component === 3 &&
        STRUCTURES.dream_dome.maxHp === 185,
      'dream_dome matches exact spec'
    );
    check(
      STRUCTURES.grav_pad.name === 'Anti-Grav Skimmer Pad' &&
        STRUCTURES.grav_pad.shortName === 'Grav-Pad' &&
        STRUCTURES.grav_pad.category === 'special' &&
        STRUCTURES.grav_pad.powerDraw === 250 &&
        STRUCTURES.grav_pad.walkable === true &&
        STRUCTURES.grav_pad.requiresTech === 'electricity' &&
        STRUCTURES.grav_pad.cost.steel === 95 &&
        STRUCTURES.grav_pad.cost.silver === 70 &&
        STRUCTURES.grav_pad.cost.component === 4 &&
        STRUCTURES.grav_pad.maxHp === 220,
      'grav_pad matches exact spec'
    );
    check(
      STRUCTURES.phase_gate.name === 'Phase-Gate Teleporter' &&
        STRUCTURES.phase_gate.shortName === 'Phase-Gate' &&
        STRUCTURES.phase_gate.category === 'special' &&
        STRUCTURES.phase_gate.powerDraw === 400 &&
        STRUCTURES.phase_gate.walkable === true &&
        STRUCTURES.phase_gate.requiresTech === 'armory' &&
        STRUCTURES.phase_gate.cost.steel === 115 &&
        STRUCTURES.phase_gate.cost.silver === 95 &&
        STRUCTURES.phase_gate.cost.component === 5 &&
        STRUCTURES.phase_gate.maxHp === 230,
      'phase_gate matches exact spec'
    );
    check(
      STRUCTURES.school_desk.name === "Children's School & Play Desk" &&
        STRUCTURES.school_desk.shortName === 'School Desk' &&
        STRUCTURES.school_desk.category === 'furniture' &&
        STRUCTURES.school_desk.powerDraw === 0 &&
        STRUCTURES.school_desk.requiresTech === undefined &&
        STRUCTURES.school_desk.cost.wood === 24 &&
        STRUCTURES.school_desk.cost.steel === 4 &&
        STRUCTURES.school_desk.maxHp === 110,
      'school_desk matches exact spec with NO requiresTech'
    );

    // Day 1 early-game buildability check for school_desk (no tech) vs tech-gated Alien machine
    const early = makeFixture(48102);
    early.day = 1;
    early.research.unlocked.electricity = false;
    early.research.unlocked.armory = false;
    early.resources.wood = 40;
    early.resources.steel = 100;
    early.resources.silver = 100;
    early.resources.component = 10;

    const placedSchool = applyToolAtTile(early, 12, 12, { category: 'build', structure: 'school_desk' }, true);
    check(placedSchool === true, 'school_desk can be placed on Day 1 without any tech unlocked');
    check(
      early.resources.wood === 16 && early.resources.steel === 96,
      'Placing school_desk deducts exact 24 Wood and 4 Steel'
    );
    const blockedXeno = applyToolAtTile(early, 14, 12, { category: 'build', structure: 'xeno_lab' }, true);
    check(blockedXeno === false, 'xeno_lab is blocked before electricity is unlocked');
    check(early.resources.steel === 96 && early.resources.component === 10, 'Blocked xeno_lab deducts 0 resources');
  }

  // =========================================================================
  // 2. Zero-Point Reactor (+5,000W Fuel-Free Power) & Day 1-13 Legacy Parity
  // =========================================================================
  {
    // Legacy Day 1-13 colony without any new Alien structures is 100% unchanged
    const legacy = makeFixture(48105);
    legacy.day = 5;
    legacy.hour = 12;
    placeStructure(legacy, 10, 10, 'solar_panel');
    placeStructure(legacy, 11, 10, 'battery');
    placeStructure(legacy, 12, 10, 'turret');
    legacy.batteryCharge = 400;
    const legPower = getColonyPower(legacy);
    const legBd = getColonyPowerBreakdown(legacy);
    check(
      legPower.generated === 420 &&
        legPower.demand === 150 &&
        legPower.powered === true &&
        legBd.zeroPointW === 0 &&
        legBd.totalGeneratedW === 420,
      `Day 1-13 colony power without Alien buildings is 100% unchanged (gen=${legPower.generated}, dem=${legPower.demand})`
    );

    // Zero-Point Reactor produces +5,000W clean fuel-free power day AND night
    const zp = makeFixture(48106);
    zp.resources.wood = 0;
    zp.resources.chemfuel = 0;
    placeStructure(zp, 14, 14, 'zero_point_gen');
    zp.hour = 12;
    const dayPwr = getColonyPower(zp);
    const dayBd = getColonyPowerBreakdown(zp);
    check(
      dayPwr.generated === 5000 && dayBd.zeroPointW === 5000 && dayPwr.powered === true,
      `Zero-Point Reactor outputs exact +5,000W in daytime (got ${dayPwr.generated})`
    );
    zp.hour = 2;
    stepFuelGenerators(zp, SECONDS_PER_DAY);
    const nightPwr = getColonyPower(zp);
    const nightBd = getColonyPowerBreakdown(zp);
    check(
      nightPwr.generated === 5000 &&
        nightBd.zeroPointW === 5000 &&
        nightPwr.powered === true &&
        zp.resources.wood === 0 &&
        zp.resources.chemfuel === 0,
      `Zero-Point Reactor outputs exact +5,000W at night with 0 fuel consumed (got ${nightPwr.generated})`
    );

    // Second Zero-Point Reactor scales cleanly to +10,000W
    placeStructure(zp, 16, 14, 'zero_point_gen');
    check(
      getColonyPowerBreakdown(zp).zeroPointW === 10000,
      'Two Zero-Point Reactors output exact +10,000W'
    );

    // Solar flare silences power grid cleanly
    zp.weather = { type: 'solar_flare', endsAt: zp.gameTime + 60 };
    const flarePwr = getColonyPower(zp);
    check(
      flarePwr.generated === 0 && flarePwr.powered === false && getColonyPowerBreakdown(zp).zeroPointW === 0,
      'Zero-Point Reactor respects Solar Flare grid outage cleanly'
    );
    zp.weather = { type: 'clear', endsAt: 1e6 };

    // Breakdown drops one Zero-Point Reactor to 0W; 1-Component repair restores full +10,000W
    check(triggerMachineBreakdown(zp, 14, 14) === true, 'Zero-Point Reactor is eligible for electric breakdown');
    check(
      getColonyPowerBreakdown(zp).zeroPointW === 5000,
      'Broken Zero-Point Reactor drops output to 0W while healthy sibling yields +5,000W'
    );
    zp.resources.component = 0;
    check(repairBrokenMachine(zp, 14, 14) === false, 'Zero-Point Reactor refuses repair with 0 Components');
    zp.resources.component = 2;
    check(repairBrokenMachine(zp, 14, 14) === true, 'Zero-Point Reactor repairs cleanly with 1 Component');
    check(
      zp.resources.component === 1 && getColonyPowerBreakdown(zp).zeroPointW === 10000,
      'Repaired Zero-Point Reactor spends 1 Component and restores +10,000W'
    );
  }

  // =========================================================================
  // 3. Exact Wattage Draws, Electric Breakdowns & Non-Electric Immunity
  // =========================================================================
  {
    const s = makeFixture(48110);
    placeStructure(s, 10, 10, 'zero_point_gen');

    const electricSpecs: Array<{
      type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>;
      watts: number;
      x: number;
      y: number;
    }> = [
      { type: 'xeno_lab', watts: 300, x: 12, y: 10 },
      { type: 'xeno_forge', watts: 420, x: 14, y: 10 },
      { type: 'android_cradle', watts: 480, x: 16, y: 10 },
      { type: 'synth_kitchen', watts: 260, x: 18, y: 10 },
      { type: 'dream_dome', watts: 320, x: 20, y: 10 },
      { type: 'grav_pad', watts: 250, x: 22, y: 10 },
      { type: 'phase_gate', watts: 400, x: 24, y: 10 },
    ];

    let runningDemand = 0;
    for (const spec of electricSpecs) {
      placeStructure(s, spec.x, spec.y, spec.type);
      runningDemand += spec.watts;
      check(
        getColonyPower(s).demand === runningDemand,
        `${spec.type} draws exact ${spec.watts}W (cumulative demand=${getColonyPower(s).demand})`
      );
      check(isElectricMachineStructure(spec.type) === true, `isElectricMachineStructure(${spec.type}) is true`);
    }
    check(runningDemand === 2430, 'All 7 electric Alien machines total exact 2,430W');

    // Breakdown + 1-Component repair across electric Alien machines
    s.resources.component = 10;
    for (const spec of electricSpecs) {
      const beforeDem = getColonyPower(s).demand;
      check(triggerMachineBreakdown(s, spec.x, spec.y) === true, `${spec.type} can break down`);
      check(
        getColonyPower(s).demand === beforeDem - spec.watts,
        `Broken ${spec.type} drops demand by ${spec.watts}W`
      );
      const compBefore = s.resources.component ?? 0;
      check(repairBrokenMachine(s, spec.x, spec.y) === true, `${spec.type} repairs cleanly with 1 Component`);
      check(
        (s.resources.component ?? 0) === compBefore - 1 && getColonyPower(s).demand === beforeDem,
        `Repaired ${spec.type} spends 1 Component and restores ${spec.watts}W draw`
      );
    }

    // Non-electric school_desk & bio_alloy_wall draw 0W and NEVER break down
    placeStructure(s, 12, 14, 'school_desk');
    placeStructure(s, 14, 14, 'bio_alloy_wall');
    check(getColonyPower(s).demand === 2430, 'school_desk and bio_alloy_wall draw exact 0W');
    check(isElectricMachineStructure('school_desk') === false, 'school_desk is NOT an electric machine');
    check(isElectricMachineStructure('bio_alloy_wall') === false, 'bio_alloy_wall is NOT an electric machine');
    check(triggerMachineBreakdown(s, 12, 14) === false, 'school_desk NEVER breaks down');
    check(triggerMachineBreakdown(s, 14, 14) === false, 'bio_alloy_wall NEVER breaks down');

    // Xeno-Lab workshop & Multi-Analyzer link bonus
    placeStructure(s, 12, 11, 'tool_cabinet');
    placeStructure(s, 13, 11, 'multi_analyzer');
    const link = getWorkshopLinkBonus(s, 12, 10);
    check(
      link.toolCabinetCount === 1 &&
        link.workSpeedMultiplier === 1.12 &&
        link.multiAnalyzerLinked === true &&
        link.researchSpeedMultiplier === 1.2,
      `xeno_lab links cleanly with Tool Cabinet (+12%) & Multi-Analyzer (+20%)`
    );
  }

  // =========================================================================
  // 4. ColonyIndex Classification, Bio-Alloy Room Enclosure & Self-Healing
  // =========================================================================
  {
    const s = makeFixture(48120);
    // Build a 5x5 enclosed room out of Bio-Alloy Citadel Walls + 1 Door
    // Perimeter x=10..14, y=10..14, interior x=11..13, y=11..13
    for (let x = 10; x <= 14; x++) {
      placeStructure(s, x, 10, 'bio_alloy_wall');
      placeStructure(s, x, 14, 'bio_alloy_wall');
    }
    for (let y = 11; y <= 13; y++) {
      placeStructure(s, 10, y, 'bio_alloy_wall');
      placeStructure(s, 14, y, 'bio_alloy_wall');
    }
    placeStructure(s, 12, 14, 'door');
    placeStructure(s, 12, 12, 'school_desk');

    check(isTileEnclosed(s, 12, 12) === true, 'Bio-Alloy Citadel Wall encloses indoor room');
    check(isTileIndoors(s, 12, 12) === true, 'Interior tile inside Bio-Alloy Citadel room is indoors');
    const room = getRoomAt(s, 12, 12);
    check(Boolean(room) && room!.size === 9, `Bio-Alloy 5x5 room has exact 9 interior tiles (got ${room?.size})`);
    check(room!.hasLight === true, 'Room with school_desk has hasLight === true');
    check(room!.kind === 'entertainment', `Room with school_desk classifies as entertainment/civic (got ${room?.kind})`);
    check(
      (room!.insulation ?? 0) >= 0.95,
      `Bio-Alloy Citadel room insulation >= 0.95 in ColonyIndex (got ${room?.insulation})`
    );
    const thermal = getLiveRoomTemperatureAt(s, 12, 12);
    check(
      thermal.enclosed === true && thermal.insulation >= 0.95,
      `Bio-Alloy Citadel room thermal insulation >= 0.95 in engine (got ${thermal.insulation})`
    );

    // Bio-Alloy wall combat cover (75%), LOS blocking, and hollow drag
    check(isWallTile(s.tiles[10][10]) === true, 'bio_alloy_wall blocks line of sight via isWallTile');
    const cover = computeCoverBonus(s, { x: 10.5, y: 9.5 }, 10.5, 13.5);
    check(cover === 0.75, `bio_alloy_wall provides exact 75% combat cover (got ${cover})`);
    const dragHollow = getDragTiles(10, 10, 13, 13, { category: 'build', structure: 'bio_alloy_wall' });
    check(dragHollow.length === 12, `Dragging 4x4 bio_alloy_wall creates hollow 12-tile perimeter (got ${dragHollow.length})`);

    // ColonyIndex classification of Alien production, Dream-Dome, and power utility rooms
    for (let x = 20; x <= 25; x++) {
      placeStructure(s, x, 10, 'stone_wall');
      placeStructure(s, x, 14, 'stone_wall');
    }
    for (let y = 11; y <= 13; y++) {
      placeStructure(s, 20, y, 'stone_wall');
      placeStructure(s, 25, y, 'stone_wall');
    }
    placeStructure(s, 22, 14, 'door');
    placeStructure(s, 21, 11, 'xeno_lab');
    placeStructure(s, 22, 11, 'xeno_forge');
    placeStructure(s, 23, 11, 'android_cradle');
    placeStructure(s, 24, 11, 'synth_kitchen');

    // Power utility room
    for (let x = 28; x <= 32; x++) {
      placeStructure(s, x, 10, 'stone_wall');
      placeStructure(s, x, 14, 'stone_wall');
    }
    for (let y = 11; y <= 13; y++) {
      placeStructure(s, 28, y, 'stone_wall');
      placeStructure(s, 32, y, 'stone_wall');
    }
    placeStructure(s, 30, 14, 'door');
    placeStructure(s, 29, 12, 'zero_point_gen');
    placeStructure(s, 30, 12, 'grav_pad');
    placeStructure(s, 31, 12, 'phase_gate');

    // Dream-Dome civic hall
    placeStructure(s, 13, 12, 'dream_dome');

    const idx = getColonyIndex(s);
    check(
      idx.productionStationCount === 4 && idx.workshopTiles.length === 4,
      `ColonyIndex classifies xeno_lab/xeno_forge/android_cradle/synth_kitchen as production stations (got ${idx.productionStationCount})`
    );
    check(
      idx.entertainmentCount === 2 && idx.socialVenueTiles.length === 2,
      `ColonyIndex classifies dream_dome & school_desk as social/entertainment tiles (got ent=${idx.entertainmentCount})`
    );
    const xenoRoom = getRoomAt(s, 22, 12);
    const utilRoom = getRoomAt(s, 30, 12);
    check(
      Boolean(xenoRoom) && xenoRoom!.kind === 'workshop' && xenoRoom!.hasLight === true,
      'Alien production room classifies as lit workshop'
    );
    check(
      Boolean(utilRoom) && utilRoom!.kind === 'workshop' && utilRoom!.hasLight === true,
      'Zero-Point / Grav-Pad / Phase-Gate room classifies as lit powerUtility workshop'
    );

    // Bio-Alloy Wall self-healing tick (+3 HP/sec, pauses while on fire, 0-cost no-op without walls)
    const emptyState = makeFixture(48121);
    check(stepBioAlloyWallSelfHeal(emptyState, 5) === 0, 'stepBioAlloyWallSelfHeal is 0-cost no-op without bio_alloy_wall');

    const wallTile = s.tiles[10][11];
    wallTile.structure!.hp = 400;
    const healed1 = stepBioAlloyWallSelfHeal(s, 10);
    check(
      healed1 === 1 && wallTile.structure!.hp === 400 + BIO_ALLOY_SELF_HEAL_HP_PER_SEC * 10,
      `Damaged bio_alloy_wall heals exact +30 HP in 10s (got ${wallTile.structure!.hp})`
    );

    // Pause healing while on fire!
    wallTile.fire = 0.8;
    const healedOnFire = stepBioAlloyWallSelfHeal(s, 10);
    check(
      healedOnFire === 0 && wallTile.structure!.hp === 430,
      `bio_alloy_wall strictly pauses self-healing while on fire (hp=${wallTile.structure!.hp})`
    );

    // Extinguish fire and heal up to exact maxHp cap (560)
    wallTile.fire = 0;
    stepBioAlloyWallSelfHeal(s, 100);
    check(wallTile.structure!.hp === 560, `bio_alloy_wall caps self-healing cleanly at maxHp=560 (got ${wallTile.structure!.hp})`);
  }

  // =========================================================================
  // 5. Paid Atomic Machine Actions (Synth-Kitchen, Xeno-Forge, Android Cradle)
  // =========================================================================
  {
    // A) Molecular Synth-Kitchen
    const sk = makeFixture(48130);
    sk.resources.raw_food = 25;
    sk.resources.meal = 2;
    const noBench = runSynthKitchenBatch(sk);
    check(!noBench.ok && sk.resources.raw_food === 25 && sk.resources.meal === 2, 'runSynthKitchenBatch rejects when no synth_kitchen built');

    placeStructure(sk, 14, 14, 'synth_kitchen');
    const unpowered = runSynthKitchenBatch(sk);
    check(!unpowered.ok && sk.resources.raw_food === 25, 'runSynthKitchenBatch rejects when unpowered');

    placeStructure(sk, 16, 14, 'zero_point_gen');
    triggerMachineBreakdown(sk, 14, 14);
    const broken = runSynthKitchenBatch(sk);
    check(!broken.ok && sk.resources.raw_food === 25, 'runSynthKitchenBatch rejects when broken down');

    sk.resources.component = 2;
    repairBrokenMachine(sk, 14, 14);
    sk.resources.raw_food = 9;
    const shortfall = runSynthKitchenBatch(sk);
    check(
      !shortfall.ok && sk.resources.raw_food === 9 && sk.resources.meal === 2,
      'runSynthKitchenBatch rejects raw_food < 10 with 0 deducted'
    );

    sk.resources.raw_food = 25;
    const mealsCookedBefore = sk.stats.mealsCooked;
    const okBatch = runSynthKitchenBatch(sk);
    check(
      okBatch.ok &&
        okBatch.rawFoodSpent === 10 &&
        okBatch.mealsProduced === 14 &&
        sk.resources.raw_food === 15 &&
        sk.resources.meal === 16 &&
        sk.stats.mealsCooked === mealsCookedBefore + 14,
      `runSynthKitchenBatch atomically converts 10 raw_food -> +14 meal (raw=${sk.resources.raw_food}, meal=${sk.resources.meal})`
    );

    // Zero trade arbitrage check: raw_food is not buyable from traders
    const buysRawFood = TRADE_OFFERS.some((o) => o.side === 'buy' && o.resource === 'raw_food');
    check(buysRawFood === false, 'Zero Synth-Kitchen trade arbitrage (raw_food cannot be bought from traders)');

    // B) Xeno-Forge Foundry
    const xf = makeFixture(48135);
    xf.resources.steel = 500;
    xf.resources.silver = 500;
    xf.resources.component = 30;
    const alien = createAlienTechAscensionState(48135, 14);
    alien.salvage.phase_alloy = 2;
    alien.salvage.xeno_core = 2;
    alien.salvage.bio_circuit = 2;
    alien.salvage.zero_point_cell = 2;
    seedAlienAscensionOnState(xf, alien);

    check(!runXenoForgeCraft(xf, 'phase_lance_rifle').ok, 'runXenoForgeCraft rejects when no xeno_forge built');
    placeStructure(xf, 14, 14, 'xeno_forge');
    check(!runXenoForgeCraft(xf, 'phase_lance_rifle').ok, 'runXenoForgeCraft rejects when unpowered');

    placeStructure(xf, 16, 14, 'zero_point_gen');
    // Still locked blueprint!
    const lockedRes = runXenoForgeCraft(xf, 'phase_lance_rifle');
    check(
      !lockedRes.ok && xf.resources.steel === 500 && xf.resources.component === 30,
      'runXenoForgeCraft rejects undecoded blueprint with 0 deducted'
    );

    // Unlock blueprint, test shortfall
    alien.unlockedTechs.push('phase_lance_rifle');
    seedAlienAscensionOnState(xf, alien);
    xf.resources.steel = 50; // needs 90
    const shortForge = runXenoForgeCraft(xf, 'phase_lance_rifle');
    check(
      !shortForge.ok && xf.resources.steel === 50 && Boolean(shortForge.missingMaterials?.steel),
      'runXenoForgeCraft enforces strict material shortfall guard with 0 deducted'
    );

    // Full resources -> atomic craft + salvage deduction + persistence
    xf.resources.steel = 200;
    xf.resources.silver = 300;
    xf.resources.component = 20;
    const forgeOk = runXenoForgeCraft(xf, 'phase_lance_rifle');
    const alienAfterForge = readAlienAscensionFromState(xf);
    check(
      forgeOk.ok &&
        forgeOk.craftedCount === 1 &&
        xf.resources.steel === 110 &&
        xf.resources.silver === 150 &&
        xf.resources.component === 12 &&
        alienAfterForge.salvage.phase_alloy === 1 &&
        alienAfterForge.salvage.xeno_core === 1 &&
        alienAfterForge.craftedEquipment.phase_lance_rifle === 1,
      'runXenoForgeCraft atomically deducts Steel/Silver/Components + Alien Salvage and persists crafted Phase-Lance Rifle'
    );

    // Zero arbitrage across all alien equipment
    for (const eqId of ALIEN_EQUIPMENT_IDS) {
      const def = ALIEN_BLUEPRINT_CATALOG[eqId];
      const replacementVal = computeMaterialReplacementValue(def.buildMaterials, def.buildSalvage);
      check(
        def.sellValue < replacementVal,
        `${eqId} sellValue (${def.sellValue}) < replacement value (${replacementVal}) — zero arbitrage`
      );
    }

    // C) Android Ascension Cradle
    const ac = makeFixture(48140);
    const adult = ac.pawns[0];
    const youth = ac.pawns[1];
    youth.isYouth = true;
    ac.resources.steel = 300;
    ac.resources.silver = 300;
    ac.resources.component = 20;

    const acAlien = createAlienTechAscensionState(48140, 14);
    acAlien.salvage.bio_circuit = 2;
    acAlien.salvage.xeno_core = 2;
    seedAlienAscensionOnState(ac, acAlien);

    check(!runAndroidCradleAscension(ac, adult.id).ok, 'runAndroidCradleAscension rejects when no android_cradle built');
    placeStructure(ac, 14, 14, 'android_cradle');
    check(!runAndroidCradleAscension(ac, adult.id).ok, 'runAndroidCradleAscension rejects when unpowered');

    placeStructure(ac, 16, 14, 'zero_point_gen');
    check(!runAndroidCradleAscension(ac, youth.id).ok, 'runAndroidCradleAscension refuses youth colonists');
    check(!runAndroidCradleAscension(ac, adult.id).ok, 'runAndroidCradleAscension refuses undecoded chassis');

    acAlien.unlockedTechs.push('xeno_android_chassis');
    seedAlienAscensionOnState(ac, acAlien);

    // Shortfall check (0 salvage)
    ac.resources.component = 2; // needs 10
    const acShort = runAndroidCradleAscension(ac, adult.id);
    check(
      !acShort.ok && ac.resources.component === 2 && ac.resources.steel === 300,
      'runAndroidCradleAscension enforces strict shortfall guard with 0 deducted'
    );

    // Full paid ascension
    ac.resources.component = 20;
    adult.bleeding = 0.25;
    const acOk = runAndroidCradleAscension(ac, adult.id);
    const acAfter = readAlienAscensionFromState(ac);
    check(
      acOk.ok &&
        acOk.android !== null &&
        acOk.android.bleedingImmunity === true &&
        acOk.android.workEfficiencyBonusPct === 28 &&
        ac.resources.steel === 160 &&
        ac.resources.silver === 120 &&
        ac.resources.component === 10 &&
        acAfter.salvage.bio_circuit === 1 &&
        acAfter.salvage.xeno_core === 1 &&
        acAfter.androids.length === 1 &&
        adult.bleeding === 0 &&
        adult.hasBionic === true,
      'runAndroidCradleAscension atomically deducts costs, ascends colonist, clears bleeding, and persists Xeno-Android'
    );

    // Duplicate ascension strictly refused
    const acDup = runAndroidCradleAscension(ac, adult.id);
    check(
      !acDup.ok && ac.resources.steel === 160 && ac.resources.component === 10,
      'runAndroidCradleAscension refuses re-ascending already ascended colonist'
    );
  }

  // =========================================================================
  // 6. Pure Read-Only getAlienPhysicalGridSummary, Save/Load (< 120 KB) & 30Hz/60Hz Parity
  // =========================================================================
  {
    const s = makeFixture(48150);
    placeStructure(s, 10, 10, 'xeno_lab');
    placeStructure(s, 12, 10, 'xeno_forge');
    placeStructure(s, 14, 10, 'android_cradle');
    placeStructure(s, 16, 10, 'synth_kitchen');
    placeStructure(s, 18, 10, 'zero_point_gen');
    placeStructure(s, 20, 10, 'bio_alloy_wall');
    placeStructure(s, 22, 10, 'dream_dome');
    placeStructure(s, 24, 10, 'grav_pad');
    placeStructure(s, 26, 10, 'phase_gate');
    placeStructure(s, 28, 10, 'school_desk');

    const snapshotBefore = JSON.stringify(s);
    const summary = getAlienPhysicalGridSummary(s);
    const snapshotAfter = JSON.stringify(s);
    check(snapshotBefore === snapshotAfter, 'getAlienPhysicalGridSummary performs ZERO state mutation');
    check(
      summary.totalAlienMachinesBuilt === 8 &&
        summary.totalAlienMachinesOperational === 8 &&
        summary.zeroPointPowerW === 5000 &&
        summary.alienElectricDemandW === 2430 &&
        summary.bioAlloyWallCount === 1 &&
        summary.schoolDeskCount === 1 &&
        summary.gridPowered === true &&
        summary.solarFlare === false,
      `getAlienPhysicalGridSummary reports exact built/operational counts & power (${summary.zeroPointPowerW}W / ${summary.alienElectricDemandW}W)`
    );

    // Save/load round-trip (< 120 KB) preserving all 10 physical structures
    const bdBefore = getColonyPowerBreakdown(s);
    const rawSave = exportCurrentProgress(s);
    const saveBytes = new TextEncoder().encode(rawSave).length;
    check(saveBytes < 120 * 1024, `Save payload with all 10 physical Alien/School structures is ${saveBytes} bytes (< 120 KB)`);

    const parsed = JSON.parse(rawSave);
    const restored = migrateGameState({
      ...parsed,
      tiles: decodeTiles(parsed.encodedTiles ?? parsed.tiles),
    } as GameState);

    const coords: Array<[number, number, Exclude<StructureType, 'wood_floor' | 'stone_floor'>]> = [
      [10, 10, 'xeno_lab'],
      [12, 10, 'xeno_forge'],
      [14, 10, 'android_cradle'],
      [16, 10, 'synth_kitchen'],
      [18, 10, 'zero_point_gen'],
      [20, 10, 'bio_alloy_wall'],
      [22, 10, 'dream_dome'],
      [24, 10, 'grav_pad'],
      [26, 10, 'phase_gate'],
      [28, 10, 'school_desk'],
    ];
    for (const [x, y, st] of coords) {
      check(
        restored.tiles[y][x].structure?.type === st,
        `Placed ${st} survived save/load round-trip`
      );
    }
    check(
      JSON.stringify(getColonyPowerBreakdown(restored)) === JSON.stringify(bdBefore),
      'getColonyPowerBreakdown matches byte-for-byte after save/load round-trip'
    );
    check(
      JSON.stringify(getAlienPhysicalGridSummary(restored)) === JSON.stringify(summary),
      'getAlienPhysicalGridSummary matches byte-for-byte after save/load round-trip'
    );

    // 30Hz vs 60Hz deterministic simulation parity with damaged Bio-Alloy wall & Alien grid
    const makeParity = () => {
      const g = makeFixture(48160);
      placeStructure(g, 10, 10, 'zero_point_gen');
      placeStructure(g, 12, 10, 'xeno_lab');
      placeStructure(g, 14, 10, 'bio_alloy_wall');
      placeStructure(g, 16, 10, 'school_desk');
      g.tiles[10][14].structure!.hp = 420;
      return g;
    };
    const sim30 = makeParity();
    const sim60 = makeParity();
    for (let i = 0; i < 300; i++) {
      stepSimulation(sim30, 1 / 30);
    }
    for (let i = 0; i < 600; i++) {
      stepSimulation(sim60, 1 / 60);
    }
    check(
      sim30.tiles[10][14].structure!.hp === sim60.tiles[10][14].structure!.hp &&
        sim30.tiles[10][14].structure!.hp > 420,
      `30Hz === 60Hz deterministic parity on Bio-Alloy self-healing (30Hz=${sim30.tiles[10][14].structure!.hp}, 60Hz=${sim60.tiles[10][14].structure!.hp})`
    );
    check(
      JSON.stringify(getColonyPowerBreakdown(sim30)) === JSON.stringify(getColonyPowerBreakdown(sim60)) &&
        JSON.stringify(getAlienPhysicalGridSummary(sim30)) === JSON.stringify(getAlienPhysicalGridSummary(sim60)),
      '30Hz === 60Hz deterministic parity on Alien power grid & physical summary'
    );
  }

  // =========================================================================
  // 7. Source Hygiene Checks (Zero liveRuntimeBridge imports, Zero Math.random in Wave 48 code)
  // =========================================================================
  {
    const engineSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/game/engine.ts'), 'utf8');
    const colonyIdxSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/game/colonyIndex.ts'), 'utf8');
    const constantsSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/game/constants.ts'), 'utf8');
    const typesSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/game/types.ts'), 'utf8');

    check(!colonyIdxSrc.includes('liveRuntimeBridge'), 'colonyIndex.ts has zero liveRuntimeBridge imports');
    check(!constantsSrc.includes('liveRuntimeBridge'), 'constants.ts has zero liveRuntimeBridge imports');
    check(!typesSrc.includes('liveRuntimeBridge'), 'types.ts has zero liveRuntimeBridge imports');

    const w48Start = engineSrc.indexOf('// ── WAVE 48: PHYSICAL ALIEN PRODUCTION MACHINES');
    const w48End = engineSrc.indexOf('export function getAmbientTemperature(', w48Start);
    const w48Slice = w48Start >= 0 && w48End > w48Start ? engineSrc.slice(w48Start, w48End) : '';
    check(w48Slice.length > 500, 'Located Wave 48 engine section cleanly');
    check(!w48Slice.includes('liveRuntimeBridge'), 'Wave 48 engine section has zero liveRuntimeBridge calls/imports');
    check(!w48Slice.includes('Math.random'), 'Wave 48 engine section contains zero Math.random() calls');
    check(!colonyIdxSrc.includes('Math.random'), 'colonyIndex.ts contains zero Math.random() calls');
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 48 Physical Alien Production, Power & Children's Schoolhouse Machines verified (${assertions} assertions passed).`,
  };
}

if (
  typeof process !== 'undefined' &&
  process.argv[1] &&
  process.argv[1].includes('wave48AlienBuildMachines')
) {
  const res = runWave48AlienBuildMachinesTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
