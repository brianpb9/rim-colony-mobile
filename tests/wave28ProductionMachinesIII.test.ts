import { getColonyIndex, getRoomAt, markGridDirty } from '../src/game/colonyIndex';
import {
  BASE_UNIT_PRICES,
  BUILD_MENU_ORDER,
  SECONDS_PER_DAY,
  STRUCTURES,
  TRADE_OFFERS,
  WEAPONS,
} from '../src/game/constants';
import {
  ART_BENCH_COOLDOWN_SEC,
  DEEP_DRILL_MANUAL_COOLDOWN_SEC,
  DEEP_DRILL_STEEL_PER_DAY,
  DEEP_DRILL_STONE_PER_DAY,
  DRUG_LAB_COOLDOWN_SEC,
  HYDROPONICS_RAW_FOOD_PER_BASIN_DAY,
  MAX_COLONY_SCULPTURES,
  MAX_COUNTING_DEEP_DRILLS,
  MAX_SCULPTURE_BEAUTY_BONUS,
  SMELTER_SLAG_COOLDOWN_SEC,
  applyToolAtTile,
  extractDeepDrillVein,
  getColonyPower,
  getColonySculptureBeautyBonus,
  getDeepDrillYieldPerDay,
  getHydroponicsYieldPerDay,
  getSmelterWeaponSteelYield,
  getWorkshopLinkBonus,
  hasSunLampNear,
  isElectricMachineStructure,
  isSunLampActiveHour,
  repairBrokenMachine,
  sculptArtAtBench,
  sellSculptureForSilver,
  smeltSlagAtSmelter,
  smeltSurplusWeaponAtSmelter,
  stepDeepDrills,
  stepElectricBreakdowns,
  stepHydroponicsBasins,
  stepSimulation,
  synthesizeMedicineAtDrugLab,
  triggerMachineBreakdown,
} from '../src/game/engine';
import { computeWeaponSalvageRefund } from '../src/game/ai/weaponOrders';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, ScenarioType, StructureType, WeaponId } from '../src/game/types';
import { getOfferEffectivePrice } from '../src/game/world/livingWorld';

function makeFixture(seed = 28101, scenario: ScenarioType = 'crashlanded'): GameState {
  const s = runWithClock({ rng: seed, sequence: 28, remainder: 0 }, () =>
    createInitialGameState(
      `Wave28MachinesIII-${seed}`,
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
  s.day = 5;
  s.hour = 12;
  s.season = 'spring';
  s.gameTime = SECONDS_PER_DAY * 4.5;
  s.speed = 1;
  s.nextEventAt = 1e6;
  s.crashPods = [];
  s.groundItems = [];
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.autonomy!.policy.mode = 'manual';
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };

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
      if (x >= 8 && x <= 36 && y >= 8 && y <= 30) {
        t.terrain = 'grass';
        t.natural = 'none';
      }
    }
  }

  for (const [i, p] of s.pawns.entries()) {
    p.x = 18.5 + i;
    p.y = 18.5;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.downed = false;
    p.dead = false;
    p.drafted = false;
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

function isCleanEnglish(text: string): boolean {
  return (
    typeof text === 'string' &&
    text.trim().length > 0 &&
    !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text)
  );
}

export async function runWave28ProductionMachinesIIITests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) {
      throw new Error(`[wave28ProductionMachinesIII] Assertion failed: ${label}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. All 5 Wave 28 Machine Definitions, Tech Gates, Menu & ColonyIndex
  // =========================================================================
  {
    const fiveMachines: StructureType[] = [
      'electric_smelter',
      'deep_drill',
      'drug_lab',
      'art_bench',
      'sun_lamp',
    ];
    for (const st of fiveMachines) {
      const def = STRUCTURES[st];
      check(Boolean(def), `STRUCTURES defines ${st}`);
      check(def.category === 'production', `${st} category === 'production'`);
      check(BUILD_MENU_ORDER.includes(st), `BUILD_MENU_ORDER includes ${st}`);
      check(isCleanEnglish(def.name), `${st} name is clean English`);
      check(isCleanEnglish(def.description), `${st} description is clean English`);
    }

    check(STRUCTURES.electric_smelter.powerDraw === 175, 'electric_smelter powerDraw === 175');
    check(STRUCTURES.electric_smelter.requiresTech === 'electricity', 'electric_smelter requires electricity');
    check(
      STRUCTURES.electric_smelter.cost.steel === 65 &&
        STRUCTURES.electric_smelter.cost.stone === 25 &&
        STRUCTURES.electric_smelter.cost.component === 2,
      'electric_smelter cost { steel: 65, stone: 25, component: 2 }'
    );

    check(STRUCTURES.deep_drill.powerDraw === 200, 'deep_drill powerDraw === 200');
    check(STRUCTURES.deep_drill.requiresTech === 'stonecutting', 'deep_drill requires stonecutting');
    check(
      STRUCTURES.deep_drill.cost.steel === 75 && STRUCTURES.deep_drill.cost.component === 3,
      'deep_drill cost { steel: 75, component: 3 }'
    );

    check((STRUCTURES.drug_lab.powerDraw ?? 0) === 0, 'drug_lab powerDraw === 0 (non-electric)');
    check(STRUCTURES.drug_lab.requiresTech === 'medicine_craft', 'drug_lab requires medicine_craft');
    check(
      STRUCTURES.drug_lab.cost.wood === 35 &&
        STRUCTURES.drug_lab.cost.steel === 30 &&
        STRUCTURES.drug_lab.cost.stone === 15,
      'drug_lab cost { wood: 35, steel: 30, stone: 15 }'
    );

    check((STRUCTURES.art_bench.powerDraw ?? 0) === 0, 'art_bench powerDraw === 0 (non-electric)');
    check(STRUCTURES.art_bench.requiresTech === undefined, 'art_bench has no requiresTech');
    check(
      STRUCTURES.art_bench.cost.wood === 45 && STRUCTURES.art_bench.cost.stone === 20,
      'art_bench cost { wood: 45, stone: 20 }'
    );

    check(STRUCTURES.sun_lamp.powerDraw === 350, 'sun_lamp powerDraw === 350');
    check(STRUCTURES.sun_lamp.requiresTech === 'electricity', 'sun_lamp requires electricity');
    check(
      STRUCTURES.sun_lamp.cost.steel === 35 && STRUCTURES.sun_lamp.cost.component === 1,
      'sun_lamp cost { steel: 35, component: 1 }'
    );

    // Real paid placement & tech gates via applyToolAtTile
    const s = makeFixture(28102);
    s.resources.wood = 200;
    s.resources.steel = 300;
    s.resources.stone = 200;
    s.resources.component = 10;
    s.research.unlocked.electricity = false;
    s.research.unlocked.stonecutting = false;
    s.research.unlocked.medicine_craft = false;

    check(
      applyToolAtTile(s, 14, 14, { category: 'build', structure: 'art_bench' }, true),
      'art_bench places with zero tech unlocked'
    );
    check(s.resources.wood === 155 && s.resources.stone === 180, 'art_bench spends exact 45 wood + 20 stone');

    check(
      !applyToolAtTile(s, 15, 14, { category: 'build', structure: 'drug_lab' }, true),
      'drug_lab blocked before medicine_craft'
    );
    s.research.unlocked.medicine_craft = true;
    check(
      applyToolAtTile(s, 15, 14, { category: 'build', structure: 'drug_lab' }, true),
      'drug_lab places once medicine_craft unlocked'
    );
    check(
      s.resources.wood === 120 && s.resources.steel === 270 && s.resources.stone === 165,
      'drug_lab spends exact 35 wood + 30 steel + 15 stone'
    );

    check(
      !applyToolAtTile(s, 16, 14, { category: 'build', structure: 'electric_smelter' }, true),
      'electric_smelter blocked before electricity'
    );
    check(
      !applyToolAtTile(s, 17, 14, { category: 'build', structure: 'sun_lamp' }, true),
      'sun_lamp blocked before electricity'
    );
    check(
      !applyToolAtTile(s, 18, 14, { category: 'build', structure: 'deep_drill' }, true),
      'deep_drill blocked before stonecutting'
    );

    s.research.unlocked.electricity = true;
    s.research.unlocked.stonecutting = true;
    check(
      applyToolAtTile(s, 16, 14, { category: 'build', structure: 'electric_smelter' }, true),
      'electric_smelter places with electricity'
    );
    check(
      applyToolAtTile(s, 17, 14, { category: 'build', structure: 'sun_lamp' }, true),
      'sun_lamp places with electricity'
    );
    check(
      applyToolAtTile(s, 18, 14, { category: 'build', structure: 'deep_drill' }, true),
      'deep_drill places with stonecutting'
    );
    check(
      s.resources.component === 4 && s.resources.steel === 95 && s.resources.stone === 140,
      `Paid electric_smelter + sun_lamp + deep_drill deducted exact components/steel/stone (comp=${s.resources.component}, steel=${s.resources.steel}, stone=${s.resources.stone})`
    );

    // ColonyIndex tracking & enclosed workshop classification
    const sIdx = makeFixture(28103);
    placeStructure(sIdx, 14, 14, 'electric_smelter');
    placeStructure(sIdx, 15, 14, 'deep_drill');
    placeStructure(sIdx, 16, 14, 'drug_lab');
    placeStructure(sIdx, 17, 14, 'art_bench');
    placeStructure(sIdx, 18, 14, 'sun_lamp');
    const idx = getColonyIndex(sIdx);
    check(idx.productionStationCount === 5, `ColonyIndex tracks 5 Wave 28 production stations (got ${idx.productionStationCount})`);
    check(idx.workshopCount === 5, `ColonyIndex tracks 5 workshop tiles (got ${idx.workshopCount})`);
    for (const st of fiveMachines) {
      check(idx.structureCounts[st] === 1, `ColonyIndex.structureCounts.${st} === 1`);
    }

    for (let x = 22; x <= 26; x++) {
      placeStructure(sIdx, x, 20, 'wood_wall');
      placeStructure(sIdx, x, 24, x === 24 ? 'door' : 'wood_wall');
    }
    for (let y = 21; y <= 23; y++) {
      placeStructure(sIdx, 22, y, 'wood_wall');
      placeStructure(sIdx, 26, y, 'wood_wall');
    }
    placeStructure(sIdx, 24, 22, 'art_bench');
    const room = getRoomAt(sIdx, 24, 22);
    check(room !== null && room.kind === 'workshop', `Enclosed room with art_bench classifies as workshop (got ${room?.kind})`);
  }

  // =========================================================================
  // 2. Daytime Sun Lamp 350W / 0W Night Power & +35% Hydroponics Boost
  // =========================================================================
  {
    const s = makeFixture(28110);
    // Active hour boundary checks: [6, 20)
    for (const [hr, expected] of [
      [0, false],
      [5.99, false],
      [6, true],
      [12, true],
      [19.99, true],
      [20, false],
      [23.5, false],
    ] as const) {
      s.hour = hr;
      check(isSunLampActiveHour(s) === expected, `isSunLampActiveHour(hour=${hr}) === ${expected}`);
    }

    // Power draw: 350W daytime vs 0W nighttime
    placeStructure(s, 15, 15, 'sun_lamp');
    placeStructure(s, 17, 15, 'hydroponics_basin'); // dist 2.0 <= 4
    placeStructure(s, 23, 15, 'hydroponics_basin'); // dist 8.0 > 4
    placeStructure(s, 10, 10, 'solar_panel');
    placeStructure(s, 11, 10, 'solar_panel'); // 840W solar
    placeStructure(s, 12, 10, 'battery');
    s.batteryCharge = 500;

    // Daytime 12:00: demand = 350 (sun_lamp) + 140 (2 basins) = 490W
    s.hour = 12;
    const pwrDay = getColonyPower(s);
    check(pwrDay.demand === 490 && pwrDay.powered, `Daytime power demand is 490W (got ${pwrDay.demand})`);
    check(hasSunLampNear(s, 17, 15), 'hasSunLampNear true for basin at dist 2 during daytime');
    check(hasSunLampNear(s, 19, 15), 'hasSunLampNear true at exact dist 4 boundary');
    check(!hasSunLampNear(s, 23, 15), 'hasSunLampNear false for basin at dist 8');

    // Hydroponics yield: 1 boosted basin (4 * 1.35 = 5.4) + 1 unboosted basin (4) = 9.4
    const dayYield = getHydroponicsYieldPerDay(s);
    check(dayYield === 9.4, `Daytime hydroponics yield = 9.4 (5.4 boosted + 4.0 unboosted, got ${dayYield})`);

    // Adding a 2nd sun_lamp next to the same basin caps boost at 1 sun lamp (+35%, NOT +70%!)
    placeStructure(s, 16, 15, 'sun_lamp'); // dist 1 from basin (17,15), dist 7 from (23,15)
    placeStructure(s, 13, 10, 'solar_panel'); // 1260W solar to cover 2 sun lamps (700W) + 2 basins (140W) = 840W
    check(getColonyPower(s).demand === 840, `2 daytime sun lamps + 2 basins draw 840W (got ${getColonyPower(s).demand})`);
    check(
      getHydroponicsYieldPerDay(s) === 9.4,
      `2 Sun Lamps on 1 basin strictly cap at +35% (still 9.4, got ${getHydroponicsYieldPerDay(s)})`
    );

    // Nighttime 22:00: BOTH sun lamps sleep at 0W; demand drops to 140W (2 basins on battery); yield drops to 8.0
    s.hour = 22;
    const pwrNight = getColonyPower(s);
    check(pwrNight.demand === 140 && pwrNight.powered, `Nighttime sun lamps draw 0W (demand=${pwrNight.demand}W)`);
    check(!hasSunLampNear(s, 17, 15), 'hasSunLampNear false at night (22:00)');
    check(getHydroponicsYieldPerDay(s) === 8, `Nighttime hydroponics yield reverts to 8.0 (got ${getHydroponicsYieldPerDay(s)})`);

    // Solar flare disables Sun Lamp & hydroponics
    s.hour = 12;
    s.weather = { type: 'solar_flare', endsAt: 1e6 };
    check(!hasSunLampNear(s, 17, 15), 'Solar flare disables hasSunLampNear');
    check(getHydroponicsYieldPerDay(s) === 0, 'Solar flare drops hydroponics yield to 0');
    s.weather = { type: 'clear', endsAt: 1e6 };

    // Broken Sun Lamp draws 0W and grants NO boost
    check(triggerMachineBreakdown(s, 15, 15), 'Sun Lamp #1 breaks down');
    check(triggerMachineBreakdown(s, 16, 15), 'Sun Lamp #2 breaks down');
    check(getColonyPower(s).demand === 140, `Broken Sun Lamps draw 0W (demand=${getColonyPower(s).demand}W)`);
    check(!hasSunLampNear(s, 17, 15), 'Broken Sun Lamps disable hasSunLampNear');
    check(getHydroponicsYieldPerDay(s) === 8, 'Broken Sun Lamps drop hydroponics yield back to 8.0');

    // Live harvest comparison over 1 full daytime equivalent
    const sBase = makeFixture(28111);
    const sBoost = makeFixture(28111);
    for (const st of [sBase, sBoost]) {
      st.hour = 12;
      st.resources.raw_food = 0;
      placeStructure(st, 10, 10, 'solar_panel');
      placeStructure(st, 11, 10, 'solar_panel');
      placeStructure(st, 16, 16, 'hydroponics_basin');
    }
    placeStructure(sBoost, 15, 16, 'sun_lamp');
    const hBase = stepHydroponicsBasins(sBase, SECONDS_PER_DAY);
    const hBoost = stepHydroponicsBasins(sBoost, SECONDS_PER_DAY);
    check(
      hBase === HYDROPONICS_RAW_FOOD_PER_BASIN_DAY && hBoost === 5,
      `1-day harvest increases with Sun Lamp (base=${hBase}, boosted=${hBoost})`
    );
  }

  // =========================================================================
  // 3. Electric-Only Breakdown Rule & 1-Component Repair
  // =========================================================================
  {
    for (const et of ['electric_smelter', 'deep_drill', 'sun_lamp'] as const) {
      check(isElectricMachineStructure(et), `isElectricMachineStructure('${et}') === true`);
    }
    for (const nt of ['drug_lab', 'art_bench'] as const) {
      check(!isElectricMachineStructure(nt), `isElectricMachineStructure('${nt}') === false`);
    }

    const s = makeFixture(28120);
    s.day = 10;
    s.gameTime = SECONDS_PER_DAY * 10;
    s.hour = 12;
    placeStructure(s, 10, 10, 'solar_panel');
    placeStructure(s, 11, 10, 'solar_panel');
    placeStructure(s, 14, 14, 'drug_lab');
    placeStructure(s, 15, 14, 'art_bench');

    // Non-electric benches strictly NEVER break down
    check(!triggerMachineBreakdown(s, 14, 14), 'triggerMachineBreakdown refuses non-electric drug_lab');
    check(!triggerMachineBreakdown(s, 15, 14), 'triggerMachineBreakdown refuses non-electric art_bench');
    check(!s.tiles[14][14].structure?.brokenDown, 'drug_lab never flagged brokenDown');
    check(!s.tiles[14][15].structure?.brokenDown, 'art_bench never flagged brokenDown');

    let manualBroke = false;
    runWithClock({ rng: 28120, sequence: 0, remainder: 0 }, () => {
      for (let i = 0; i < 400; i++) {
        s.gameTime += 10;
        if (stepElectricBreakdowns(s, 10)) manualBroke = true;
      }
    });
    check(!manualBroke, 'stepElectricBreakdowns NEVER breaks drug_lab or art_bench even on day 10+');

    // Electric machines break down & repair with 1 real Component (ZERO free repairs)
    placeStructure(s, 16, 14, 'electric_smelter');
    placeStructure(s, 17, 14, 'deep_drill');
    placeStructure(s, 18, 14, 'sun_lamp');
    check(getColonyPower(s).demand === 725, `Smelter(175)+Drill(200)+SunLamp(350) = 725W (got ${getColonyPower(s).demand})`);

    check(triggerMachineBreakdown(s, 16, 14), 'electric_smelter breaks down');
    check(triggerMachineBreakdown(s, 17, 14), 'deep_drill breaks down');
    check(triggerMachineBreakdown(s, 18, 14), 'sun_lamp breaks down');
    check(getColonyPower(s).demand === 0, 'All 3 broken electric machines draw 0W');

    s.resources.component = 0;
    check(!repairBrokenMachine(s, 16, 14), 'Repair fails with 0 components');
    s.resources.component = 3;
    check(repairBrokenMachine(s, 16, 14), 'Repaired electric_smelter (-1 component)');
    check(repairBrokenMachine(s, 17, 14), 'Repaired deep_drill (-1 component)');
    check(repairBrokenMachine(s, 18, 14), 'Repaired sun_lamp (-1 component)');
    check(s.resources.component === 0, '3 repairs spent exact 3 real Components');
    check(getColonyPower(s).demand === 725, 'Repaired electric machines restore exact 725W draw');
  }

  // =========================================================================
  // 4. Tool Cabinet Link Bonus (+12% / +24%) on Smelter, Drug Lab & Art Bench
  // =========================================================================
  {
    const s = makeFixture(28130);
    s.hour = 12;
    placeStructure(s, 10, 10, 'solar_panel');
    placeStructure(s, 15, 15, 'electric_smelter');
    placeStructure(s, 16, 15, 'drug_lab');
    placeStructure(s, 17, 15, 'art_bench');

    for (const [x, name] of [
      [15, 'electric_smelter'],
      [16, 'drug_lab'],
      [17, 'art_bench'],
    ] as const) {
      check(getWorkshopLinkBonus(s, x, 15).workSpeedMultiplier === 1.0, `${name} starts at 1.00x with 0 cabinets`);
    }

    placeStructure(s, 16, 16, 'tool_cabinet');
    for (const [x, name] of [
      [15, 'electric_smelter'],
      [16, 'drug_lab'],
      [17, 'art_bench'],
    ] as const) {
      check(getWorkshopLinkBonus(s, x, 15).workSpeedMultiplier === 1.12, `${name} gets 1.12x with 1 Tool Cabinet`);
    }

    placeStructure(s, 16, 14, 'tool_cabinet');
    placeStructure(s, 15, 16, 'tool_cabinet'); // 3rd cabinet capped at 2 (+24%)
    for (const [x, name] of [
      [15, 'electric_smelter'],
      [16, 'drug_lab'],
      [17, 'art_bench'],
    ] as const) {
      const bonus = getWorkshopLinkBonus(s, x, 15);
      check(
        bonus.toolCabinetCount === 2 && bonus.workSpeedMultiplier === 1.24,
        `${name} caps at 2 Tool Cabinets => 1.24x`
      );
    }

    // Cooldown speedup actually applies to smelter, drug lab, and art bench!
    s.resources.stone = 200;
    s.resources.wood = 200;
    s.resources.raw_food = 100;
    s.resources.silver = 100;
    const t0 = s.gameTime;
    check(smeltSlagAtSmelter(s).ok, 'Linked smelter runs slag smelt');
    check(
      s.smelterCooldownUntil !== undefined && s.smelterCooldownUntil < t0 + SMELTER_SLAG_COOLDOWN_SEC,
      `Linked smelter cooldown shortened by Tool Cabinets (${(s.smelterCooldownUntil! - t0).toFixed(2)}s < ${SMELTER_SLAG_COOLDOWN_SEC}s)`
    );
    check(synthesizeMedicineAtDrugLab(s).ok, 'Linked drug_lab synthesizes medicine');
    check(
      s.drugLabCooldownUntil !== undefined && s.drugLabCooldownUntil < t0 + DRUG_LAB_COOLDOWN_SEC,
      `Linked drug_lab cooldown shortened by Tool Cabinets (${(s.drugLabCooldownUntil! - t0).toFixed(2)}s < ${DRUG_LAB_COOLDOWN_SEC}s)`
    );
    check(sculptArtAtBench(s).ok, 'Linked art_bench carves sculpture');
    check(
      s.artBenchCooldownUntil !== undefined && s.artBenchCooldownUntil < t0 + ART_BENCH_COOLDOWN_SEC,
      `Linked art_bench cooldown shortened by Tool Cabinets (${(s.artBenchCooldownUntil! - t0).toFixed(2)}s < ${ART_BENCH_COOLDOWN_SEC}s)`
    );
  }

  // =========================================================================
  // 5. Electric Smelter: smeltSlagAtSmelter & smeltSurplusWeaponAtSmelter
  // =========================================================================
  {
    const s = makeFixture(28140);
    s.hour = 12;
    s.resources.stone = 30;
    s.resources.wood = 10;
    s.resources.steel = 10;

    // Missing smelter
    check(!smeltSlagAtSmelter(s).ok, 'smeltSlagAtSmelter fails without electric_smelter');
    check(s.resources.stone === 30 && s.resources.wood === 10 && s.resources.steel === 10, 'Failed slag smelt mutates nothing');

    // Unpowered smelter
    placeStructure(s, 15, 15, 'electric_smelter');
    check(!smeltSlagAtSmelter(s).ok, 'smeltSlagAtSmelter fails when unpowered');

    // Powered smelter -> 14 stone + 4 wood -> +8 steel + 25s cooldown
    placeStructure(s, 10, 10, 'solar_panel');
    const t0 = s.gameTime;
    const smeltOk = smeltSlagAtSmelter(s);
    check(smeltOk.ok && smeltOk.steelGained === 8, 'Powered slag smelt grants +8 Steel');
    check(
      s.resources.stone === 16 && s.resources.wood === 6 && s.resources.steel === 18,
      'Slag smelt spent exact 14 Stone + 4 Wood and added +8 Steel'
    );
    check(
      s.smelterCooldownUntil === t0 + SMELTER_SLAG_COOLDOWN_SEC,
      `Unlinked smelter cooldown is exact ${SMELTER_SLAG_COOLDOWN_SEC}s`
    );

    // Cooldown rejection
    check(!smeltSlagAtSmelter(s).ok, 'Immediate repeat slag smelt rejected by 25s cooldown');
    check(s.resources.stone === 16 && s.resources.steel === 18, 'Cooldown-rejected slag smelt mutates nothing');

    // After cooldown, broken smelter rejects
    s.gameTime += SMELTER_SLAG_COOLDOWN_SEC + 1;
    check(triggerMachineBreakdown(s, 15, 15), 'Break electric_smelter');
    check(!smeltSlagAtSmelter(s).ok, 'Broken electric_smelter rejects slag smelt');
    s.resources.component = 1;
    check(repairBrokenMachine(s, 15, 15), 'Repair electric_smelter');

    // Insufficient stone/wood rejected
    s.resources.stone = 13;
    check(!smeltSlagAtSmelter(s).ok, 'Slag smelt rejects stone < 14');
    s.resources.stone = 20;
    s.resources.wood = 3;
    check(!smeltSlagAtSmelter(s).ok, 'Slag smelt rejects wood < 4');

    // Surplus weapon smelting
    s.pawns[0].weapon = 'rifle';
    s.weaponStash = { rifle: 0, pistol: 2, club: 1 };
    check(!smeltSurplusWeaponAtSmelter(s, 'fists').ok, 'Never smelts fists');
    check(
      !smeltSurplusWeaponAtSmelter(s, 'rifle').ok && s.pawns[0].weapon === 'rifle',
      'Never smelts equipped weapon when weaponStash copy count is 0'
    );

    const pistolBenchSteel = computeWeaponSalvageRefund('pistol')?.steel ?? 0;
    const pistolSmeltYield = getSmelterWeaponSteelYield('pistol');
    check(
      pistolSmeltYield === pistolBenchSteel + 2 && pistolSmeltYield < (WEAPONS.pistol.craftCost?.steel ?? 0),
      `Pistol smelter yield (${pistolSmeltYield}) === bench salvage + 2 (${pistolBenchSteel + 2}) < craft steel`
    );

    const steelBefore = s.resources.steel;
    const wSmelt = smeltSurplusWeaponAtSmelter(s, 'pistol');
    check(
      wSmelt.ok && wSmelt.steelGained === pistolSmeltYield && wSmelt.remainingStock === 1,
      `Smelted 1 surplus pistol (+${wSmelt.steelGained} Steel, remaining=${wSmelt.remainingStock})`
    );
    check(s.weaponStash.pistol === 1 && s.resources.steel === steelBefore + pistolSmeltYield, 'Exact weaponStash decrement & steel credit');

    // Broken smelter refuses weapon smelting
    check(triggerMachineBreakdown(s, 15, 15), 'Break smelter before weapon smelt');
    check(!smeltSurplusWeaponAtSmelter(s, 'pistol').ok && s.weaponStash.pistol === 1, 'Broken smelter refuses weapon smelting');
  }

  // =========================================================================
  // 6. Deep Drill: Passive Accumulator (Cap 3), Live Step & Manual Extraction
  // =========================================================================
  {
    const s = makeFixture(28150);
    s.hour = 12;
    s.resources.steel = 0;
    s.resources.stone = 0;

    // 0 drills -> 0 yield
    const y0 = getDeepDrillYieldPerDay(s);
    check(y0.activeCount === 0 && y0.steelPerDay === 0 && y0.stonePerDay === 0, '0 drills => 0 yield');

    // 1 unpowered drill -> 0 yield & stepDeepDrills no-op
    placeStructure(s, 14, 15, 'deep_drill');
    check(getDeepDrillYieldPerDay(s).activeCount === 0, 'Unpowered deep_drill yields 0');
    const unp = stepDeepDrills(s, SECONDS_PER_DAY);
    check(unp.steel === 0 && unp.stone === 0 && s.resources.steel === 0, 'Unpowered stepDeepDrills adds nothing');
    check(!extractDeepDrillVein(s, 14, 15).ok, 'Unpowered extractDeepDrillVein fails');

    // Power 1 drill -> 8 Steel + 6 Stone per day
    placeStructure(s, 10, 10, 'solar_panel');
    const y1 = getDeepDrillYieldPerDay(s);
    check(
      y1.activeCount === 1 &&
        y1.steelPerDay === DEEP_DRILL_STEEL_PER_DAY &&
        y1.stonePerDay === DEEP_DRILL_STONE_PER_DAY,
      `1 powered deep_drill yields ${DEEP_DRILL_STEEL_PER_DAY} Steel & ${DEEP_DRILL_STONE_PER_DAY} Stone/day`
    );

    // Tick-rate invariance: 3600 ticks of 1/30s (120s = 1 full day) emits exact 8 Steel & 6 Stone
    let accSteel = 0;
    let accStone = 0;
    for (let i = 0; i < SECONDS_PER_DAY * 30; i++) {
      const r = stepDeepDrills(s, 1 / 30);
      accSteel += r.steel;
      accStone += r.stone;
    }
    check(
      accSteel === 8 && accStone === 6 && s.resources.steel === 8 && s.resources.stone === 6,
      `3600x(1/30s) ticks emit exact 8 Steel & 6 Stone (got ${accSteel} Steel, ${accStone} Stone)`
    );

    // Cap at max 3 counting drills (even with 5 drills built & powered)
    placeStructure(s, 11, 10, 'solar_panel');
    placeStructure(s, 12, 10, 'solar_panel');
    placeStructure(s, 13, 10, 'solar_panel'); // 1680W solar > 5*200W
    for (let i = 1; i < 5; i++) placeStructure(s, 14 + i, 15, 'deep_drill');
    const y5 = getDeepDrillYieldPerDay(s);
    check(
      y5.activeCount === MAX_COUNTING_DEEP_DRILLS && y5.steelPerDay === 24 && y5.stonePerDay === 18,
      `5 drills capped at ${MAX_COUNTING_DEEP_DRILLS} counting drills (24 Steel, 18 Stone/day; got ${y5.activeCount}/${y5.steelPerDay}/${y5.stonePerDay})`
    );
    const fullDay3 = stepDeepDrills(s, SECONDS_PER_DAY);
    check(fullDay3.steel === 24 && fullDay3.stone === 18, `1 day with 5 drills emits capped 24 Steel & 18 Stone`);

    // Manual extraction: +4 Steel, +3 Stone on 45s cooldown
    const stBefore = s.resources.steel;
    const snBefore = s.resources.stone;
    const ext1 = extractDeepDrillVein(s, 14, 15);
    check(ext1.ok && ext1.steelGained === 4 && ext1.stoneGained === 3, 'extractDeepDrillVein grants +4 Steel, +3 Stone');
    check(s.resources.steel === stBefore + 4 && s.resources.stone === snBefore + 3, 'Manual extraction credited exact steel & stone');
    check(!extractDeepDrillVein(s, 14, 15).ok, 'Repeat extractDeepDrillVein blocked by 45s cooldown');
    s.gameTime += DEEP_DRILL_MANUAL_COOLDOWN_SEC + 1;
    check(triggerMachineBreakdown(s, 14, 15), 'Break deep_drill at (14, 15)');
    check(!extractDeepDrillVein(s, 14, 15).ok, 'Broken deep_drill at (14, 15) rejects manual extraction');
    check(extractDeepDrillVein(s).ok, 'Fallback extractDeepDrillVein finds another operational powered deep_drill');

    // Wired cleanly in live stepSimulation (Day 2 06:00 -> 18:00 = 60s full daytime solar = 0.5 day -> exact +4 Steel, +3 Stone)
    const sLive = makeFixture(28151);
    sLive.day = 2;
    sLive.gameTime = 112.5; // 7.5 + (112.5/120)*24 = 30.0 -> Day 2 06:00 AM
    sLive.hour = 6;
    sLive.resources.steel = 0;
    sLive.resources.stone = 0;
    placeStructure(sLive, 10, 10, 'solar_panel');
    placeStructure(sLive, 15, 15, 'deep_drill');
    for (let i = 0; i < 600; i++) stepSimulation(sLive, 0.1);
    check(
      sLive.resources.steel === 4 && sLive.resources.stone === 3,
      `Live stepSimulation runs stepDeepDrills cleanly (steel=${sLive.resources.steel}, stone=${sLive.resources.stone})`
    );
  }

  // =========================================================================
  // 7. Drug Lab: Non-Electric synthesizeMedicineAtDrugLab (0W, 30s Cooldown)
  // =========================================================================
  {
    const s = makeFixture(28160);
    s.resources.raw_food = 30;
    s.resources.wood = 30;
    s.resources.silver = 25;
    s.resources.medicine = 1;

    check(!synthesizeMedicineAtDrugLab(s).ok, 'synthesizeMedicineAtDrugLab fails without drug_lab');

    // Works unpowered AND during solar flare!
    placeStructure(s, 15, 15, 'drug_lab');
    s.weather = { type: 'solar_flare', endsAt: 1e6 };
    check(!getColonyPower(s).powered, 'Colony has zero power during solar flare');

    const t0 = s.gameTime;
    const med1 = synthesizeMedicineAtDrugLab(s);
    check(med1.ok && med1.medicineProduced === 2, 'Non-electric drug_lab synthesizes +2 Medicine without power/in solar flare');
    check(
      s.resources.raw_food === 18 &&
        s.resources.wood === 18 &&
        s.resources.silver === 15 &&
        s.resources.medicine === 3,
      'Drug Lab spent exact 12 Raw Food + 12 Wood + 10 Silver -> +2 Medicine'
    );
    check(s.drugLabCooldownUntil === t0 + DRUG_LAB_COOLDOWN_SEC, `Drug Lab cooldown set to exact ${DRUG_LAB_COOLDOWN_SEC}s`);

    // Cooldown blocks spam
    check(!synthesizeMedicineAtDrugLab(s).ok, 'Immediate repeat synthesis blocked by 30s cooldown');

    // Insufficient resource check after cooldown
    s.gameTime += DRUG_LAB_COOLDOWN_SEC + 1;
    s.resources.silver = 9;
    check(!synthesizeMedicineAtDrugLab(s).ok, 'Drug Lab rejects silver < 10');
    check(s.resources.raw_food === 18 && s.resources.wood === 18 && s.resources.silver === 9 && s.resources.medicine === 3, 'Rejected synthesis mutates nothing');
  }

  // =========================================================================
  // 8. Art Bench: sculptArtAtBench, Beauty Bonus (+12 Cap), Mood & Selling
  // =========================================================================
  {
    const s = makeFixture(28170);
    s.resources.stone = 400;
    s.resources.wood = 300;
    s.resources.silver = 50;

    check(getColonySculptureBeautyBonus(s) === 0, 'Undefined sculptures => 0 beauty bonus');
    check(!sculptArtAtBench(s).ok, 'sculptArtAtBench fails without art_bench');

    // Non-electric 0W -> works unpowered!
    placeStructure(s, 15, 15, 'art_bench');
    s.pawns[0].skills.construction = 14;
    s.pawns[0].name = 'Elena';
    if (s.pawns[1]) s.pawns[1].skills.construction = 3;

    const sc1 = sculptArtAtBench(s);
    check(sc1.ok && sc1.sculpture !== null, 'Art Bench carves Frontier Sculpture without power');
    check(sc1.sculpture!.artist === 'Elena', `Deterministically picks highest-skill artist Elena (got ${sc1.sculpture!.artist})`);
    check(
      sc1.sculpture!.quality === 'masterwork' &&
        sc1.sculpture!.beauty === 6 &&
        sc1.sculpture!.silverValue === 30,
      `High-skill artist carves masterwork (quality=${sc1.sculpture!.quality}, beauty=${sc1.sculpture!.beauty}, silver=${sc1.sculpture!.silverValue})`
    );
    check(isCleanEnglish(sc1.sculpture!.title), 'Sculpture title is clean English');
    check(s.resources.stone === 376 && s.resources.wood === 284, 'Sculpting spent exact 24 Stone + 16 Wood');
    check(getColonySculptureBeautyBonus(s) === 6, 'Beauty bonus reflects +6 from 1 masterwork sculpture');

    // Immediate repeat blocked by 40s cooldown
    check(!sculptArtAtBench(s).ok, 'Repeat sculpting blocked by 40s cooldown');

    // Verify live moodTarget increases with sculpture beauty bonus
    const sNoArt = makeFixture(28171);
    const sWithArt = makeFixture(28171);
    placeStructure(sWithArt, 15, 15, 'art_bench');
    sWithArt.resources.stone = 200;
    sWithArt.resources.wood = 200;
    sWithArt.pawns[0].skills.construction = 14;
    check(sculptArtAtBench(sWithArt).ok, 'Carved sculpture for mood probe');
    stepSimulation(sNoArt, 0.1);
    stepSimulation(sWithArt, 0.1);
    check(
      sWithArt.pawns[0].targetMood - sNoArt.pawns[0].targetMood === 6,
      `Sculpture beauty boosts colonist targetMood by exact +6 (${sNoArt.pawns[0].targetMood} -> ${sWithArt.pawns[0].targetMood})`
    );

    // Fill gallery up to MAX_COLONY_SCULPTURES (12) and verify +12 beauty cap & 13th refusal
    s.pawns[0].skills.construction = 2; // test normal quality too
    for (let i = 1; i < MAX_COLONY_SCULPTURES; i++) {
      s.gameTime += ART_BENCH_COOLDOWN_SEC + 1;
      const res = sculptArtAtBench(s);
      check(res.ok && res.sculpture !== null, `Carved sculpture #${i + 1}`);
      check(
        res.sculpture!.beauty >= 2 && res.sculpture!.beauty <= 6,
        `Sculpture #${i + 1} beauty in 2..6 (got ${res.sculpture!.beauty})`
      );
    }
    check(s.sculptures?.length === MAX_COLONY_SCULPTURES, `Gallery holds ${MAX_COLONY_SCULPTURES} sculptures`);
    check(
      getColonySculptureBeautyBonus(s) === MAX_SCULPTURE_BEAUTY_BONUS,
      `Colony sculpture beauty bonus strictly caps at +${MAX_SCULPTURE_BEAUTY_BONUS} (got ${getColonySculptureBeautyBonus(s)})`
    );

    // 13th sculpture refused with zero resource deduction
    s.gameTime += ART_BENCH_COOLDOWN_SEC + 1;
    const stoneAtCap = s.resources.stone;
    const woodAtCap = s.resources.wood;
    check(!sculptArtAtBench(s).ok, 'Refuses 13th sculpture when gallery cap (12) reached');
    check(s.resources.stone === stoneAtCap && s.resources.wood === woodAtCap, 'Cap refusal mutates zero resources');

    // Selling a sculpture credits exact silverValue and removes it cleanly
    const targetSculpt = s.sculptures![0];
    const agBefore = s.resources.silver;
    const sellOk = sellSculptureForSilver(s, targetSculpt.id);
    check(
      sellOk.ok && sellOk.silverGained === targetSculpt.silverValue && s.resources.silver === agBefore + targetSculpt.silverValue,
      `sellSculptureForSilver credited exact +${targetSculpt.silverValue} Silver`
    );
    check(s.sculptures!.length === MAX_COLONY_SCULPTURES - 1, 'Sold sculpture removed from gallery');
    check(!sellSculptureForSilver(s, targetSculpt.id).ok, 'Selling already-sold sculpture fails cleanly');
  }

  // =========================================================================
  // 9. Mathematical ZERO Craft-Sell Arbitrage Proofs Across ALL Wave 28 Recipes
  // =========================================================================
  {
    const sellComp = TRADE_OFFERS.find((o) => o.id === 'sell_components')!;
    const sellStone = TRADE_OFFERS.find((o) => o.id === 'sell_stone')!;
    const sellWood = TRADE_OFFERS.find((o) => o.id === 'sell_wood')!;
    const buySteel = TRADE_OFFERS.find((o) => o.id === 'buy_steel')!;

    for (const mult of [0.82, 1.0, 1.25]) {
      // Min buy unit prices per pricing rule (buy >= 1.25 * fairUnit)
      const stoneBuyUnit = BASE_UNIT_PRICES.stone * mult * 1.25;
      const woodBuyUnit = BASE_UNIT_PRICES.wood * mult * 1.25;
      const rawFoodBuyUnit = BASE_UNIT_PRICES.raw_food * mult * 1.25;
      const steelSellUnit = BASE_UNIT_PRICES.steel * mult * 0.72;
      const medSellUnit = BASE_UNIT_PRICES.medicine * mult * 0.72;

      // (a) Slag smelt: 14 Stone + 4 Wood -> 8 Steel
      const slagInputBuy = 14 * stoneBuyUnit + 4 * woodBuyUnit;
      const slagInputSell =
        14 * getOfferEffectivePrice(sellStone, { stone: mult }).unitPrice +
        4 * getOfferEffectivePrice(sellWood, { wood: mult }).unitPrice;
      const slagOutputSell = 8 * steelSellUnit;
      const slagViaFabCompSell = (8 / 10) * getOfferEffectivePrice(sellComp, { component: mult }).unitPrice;
      check(
        slagOutputSell <= slagInputBuy && slagViaFabCompSell <= slagInputBuy && slagOutputSell <= slagInputSell,
        `Zero arbitrage on slag smelt at mult=${mult}: out(${slagOutputSell.toFixed(2)}/${slagViaFabCompSell.toFixed(2)}) <= buy(${slagInputBuy.toFixed(2)})`
      );

      // (b) Weapon smelt: for EVERY craftable weapon, smelted Steel value < craft input buy cost AND < craft steel!
      const steelBuyUnit = getOfferEffectivePrice(buySteel, { steel: mult }).unitPrice;
      for (const wId of Object.keys(WEAPONS) as WeaponId[]) {
        if (wId === 'fists') continue;
        const cost = WEAPONS[wId].craftCost;
        if (!cost) continue;
        const yieldSteel = getSmelterWeaponSteelYield(wId);
        const craftBuyCost =
          (cost.steel ?? 0) * steelBuyUnit + (cost.wood ?? 0) * woodBuyUnit;
        const smeltOutMaxVal = yieldSteel * Math.max(steelSellUnit, getOfferEffectivePrice(sellComp, { component: mult }).unitPrice / 10);
        check(
          yieldSteel > 0 &&
            (cost.steel ? yieldSteel < cost.steel : true) &&
            smeltOutMaxVal < craftBuyCost,
          `Zero arbitrage smelting ${wId} at mult=${mult}: out(${smeltOutMaxVal.toFixed(2)}) < craft(${craftBuyCost.toFixed(2)})`
        );
      }

      // (c) Drug Lab: 12 Raw Food + 12 Wood + 10 Silver -> 2 Medicine
      const drugInputBuy = 12 * rawFoodBuyUnit + 12 * woodBuyUnit + 10;
      const drugOutputSell = 2 * medSellUnit;
      check(
        drugOutputSell <= drugInputBuy,
        `Zero arbitrage on Drug Lab at mult=${mult}: 2 Med sell (${drugOutputSell.toFixed(2)}) <= input buy (${drugInputBuy.toFixed(2)})`
      );

      // (d) Art Bench: 24 Stone + 16 Wood -> Sculpture (max masterwork silverValue = 30 <= half input buy cost!)
      const artInputBuy = 24 * stoneBuyUnit + 16 * woodBuyUnit;
      check(
        30 <= artInputBuy * 0.5,
        `Zero arbitrage on Art Bench at mult=${mult}: max sculpture 30 Ag <= half input buy (${(artInputBuy * 0.5).toFixed(2)} Ag)`
      );
    }
  }

  // =========================================================================
  // 10. Strict ZERO RNG Drift & Deterministic Parity
  // =========================================================================
  {
    const s = makeFixture(28180);
    s.hour = 12;
    s.resources.stone = 200;
    s.resources.wood = 200;
    s.resources.steel = 100;
    s.resources.raw_food = 100;
    s.resources.silver = 100;
    s.weaponStash = { pistol: 2, rifle: 1 };
    placeStructure(s, 10, 10, 'solar_panel');
    placeStructure(s, 11, 10, 'solar_panel');
    placeStructure(s, 12, 10, 'solar_panel');
    placeStructure(s, 14, 15, 'electric_smelter');
    placeStructure(s, 15, 15, 'deep_drill');
    placeStructure(s, 16, 15, 'drug_lab');
    placeStructure(s, 17, 15, 'art_bench');
    placeStructure(s, 18, 15, 'sun_lamp');
    placeStructure(s, 19, 15, 'hydroponics_basin');

    const clock = { rng: 987654321, sequence: 77, remainder: 0 };
    runWithClock(clock, () => {
      check(isSunLampActiveHour(s), 'RNG probe: isSunLampActiveHour');
      check(hasSunLampNear(s, 19, 15), 'RNG probe: hasSunLampNear');
      check(getHydroponicsYieldPerDay(s) === 5.4, 'RNG probe: getHydroponicsYieldPerDay');
      check(smeltSlagAtSmelter(s).ok, 'RNG probe: smeltSlagAtSmelter');
      check(smeltSurplusWeaponAtSmelter(s, 'pistol').ok, 'RNG probe: smeltSurplusWeaponAtSmelter');
      check(stepDeepDrills(s, SECONDS_PER_DAY).steel === 8, 'RNG probe: stepDeepDrills');
      check(extractDeepDrillVein(s, 15, 15).ok, 'RNG probe: extractDeepDrillVein');
      check(synthesizeMedicineAtDrugLab(s).ok, 'RNG probe: synthesizeMedicineAtDrugLab');
      const sc = sculptArtAtBench(s);
      check(sc.ok && sc.sculpture !== null, 'RNG probe: sculptArtAtBench');
      check(getColonySculptureBeautyBonus(s) > 0, 'RNG probe: getColonySculptureBeautyBonus');
      check(sellSculptureForSilver(s, sc.sculpture!.id).ok, 'RNG probe: sellSculptureForSilver');
    });
    check(
      clock.rng === 987654321 && clock.sequence === 77,
      `ZERO RNG & sequence drift across all Wave 28 actions (rng=${clock.rng}, seq=${clock.sequence})`
    );
  }

  // =========================================================================
  // 11. < 120 KB Save Round-Trip Preserving All Wave 28 Machines & State
  // =========================================================================
  {
    const s = makeFixture(28190);
    s.hour = 12;
    s.resources.stone = 200;
    s.resources.wood = 200;
    s.resources.raw_food = 100;
    s.resources.silver = 100;
    placeStructure(s, 10, 10, 'solar_panel');
    placeStructure(s, 11, 10, 'solar_panel');
    placeStructure(s, 12, 10, 'solar_panel');
    placeStructure(s, 14, 14, 'electric_smelter');
    placeStructure(s, 15, 14, 'deep_drill');
    placeStructure(s, 16, 14, 'drug_lab');
    placeStructure(s, 17, 14, 'art_bench');
    placeStructure(s, 18, 14, 'sun_lamp');

    check(smeltSlagAtSmelter(s).ok, 'Set smelterCooldownUntil before save');
    check(synthesizeMedicineAtDrugLab(s).ok, 'Set drugLabCooldownUntil before save');
    check(extractDeepDrillVein(s, 15, 14).ok, 'Set deepDrillManualCooldownUntil before save');
    check(sculptArtAtBench(s).ok, 'Create sculpture & artBenchCooldownUntil before save');
    stepDeepDrills(s, 10); // partial accumulator
    check(triggerMachineBreakdown(s, 18, 14), 'Break sun_lamp before save');

    const json = exportCurrentProgress(s);
    const bytes = new TextEncoder().encode(json).length;
    check(bytes < 120 * 1024, `Save payload strictly < 120 KB (got ${(bytes / 1024).toFixed(1)} KB)`);

    const parsed = JSON.parse(json);
    const tiles = decodeTiles(parsed.encodedTiles);
    const loaded = migrateGameState({ ...parsed, tiles } as GameState);

    check(loaded.tiles[14][14].structure?.type === 'electric_smelter', 'Round-trip preserved electric_smelter');
    check(loaded.tiles[14][15].structure?.type === 'deep_drill', 'Round-trip preserved deep_drill');
    check(loaded.tiles[14][16].structure?.type === 'drug_lab', 'Round-trip preserved drug_lab');
    check(loaded.tiles[14][17].structure?.type === 'art_bench', 'Round-trip preserved art_bench');
    check(loaded.tiles[14][18].structure?.type === 'sun_lamp', 'Round-trip preserved sun_lamp');
    check(loaded.tiles[14][18].structure?.brokenDown === true, 'Round-trip preserved sun_lamp brokenDown=true');
    check(
      Array.isArray(loaded.sculptures) &&
        loaded.sculptures.length === 1 &&
        loaded.sculptures[0].id === s.sculptures![0].id &&
        loaded.sculptures[0].title === s.sculptures![0].title,
      'Round-trip preserved FrontierSculpture cleanly'
    );
    check(
      loaded.deepDrillAccumulator === s.deepDrillAccumulator &&
        loaded.smelterCooldownUntil === s.smelterCooldownUntil &&
        loaded.drugLabCooldownUntil === s.drugLabCooldownUntil &&
        loaded.artBenchCooldownUntil === s.artBenchCooldownUntil &&
        loaded.deepDrillManualCooldownUntil === s.deepDrillManualCooldownUntil,
      'Round-trip preserved deepDrillAccumulator and all Wave 28 cooldowns'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `${assertions} assertions passed (5 Wave 28 RimWorld production machines, daytime Sun Lamp 350W/0W +35% hydroponics boost, electric-only breakdown & 1-Component repair, Tool Cabinet +12%/+24% links, Smelter/Deep Drill/Drug Lab/Art Bench & Sculptures, mathematical zero-arbitrage proofs, zero RNG drift, <120KB round-trip)`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave28ProductionMachinesIII')) {
  runWave28ProductionMachinesIIITests()
    .then((res) => {
      console.log(`PASS [wave28ProductionMachinesIII]: ${res.summary}`);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
