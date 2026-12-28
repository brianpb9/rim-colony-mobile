import {
  getColonyIndex,
  getSteamGeysers,
  isNearWaterTile,
  isSteamGeyserTile,
  markGridDirty,
} from '../src/game/colonyIndex';
import { BUILD_MENU_ORDER, SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import {
  CHEMFUEL_GENERATOR_FUEL_PER_DAY,
  WOOD_GENERATOR_FUEL_PER_DAY,
  applyToolAtTile,
  craftChemfuelAtRefinery,
  extractDeepDrillVein,
  fabricateComponentAtBench,
  getColonyPower,
  getColonyPowerBreakdown,
  getDeepDrillYieldPerDay,
  getWatermillOutput,
  getWindTurbineOutput,
  grantVanometricPowerCell,
  hasSunLampNear,
  installVanometricCell,
  isColonyLoadShedActive,
  isElectricMachineStructure,
  refuelPowerGenerator,
  repairBrokenMachine,
  smeltSlagAtSmelter,
  stepElectricBreakdowns,
  stepFuelGenerators,
  stepSimulation,
  togglePowerSwitch,
  triggerMachineBreakdown,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock, simulationRandom } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { GameState, ScenarioType, StructureType } from '../src/game/types';

function makeFixture(seed = 29101, scenario: ScenarioType = 'crashlanded'): GameState {
  const s = runWithClock({ rng: seed, sequence: 29, remainder: 0 }, () =>
    createInitialGameState(
      `Wave29PowerGrid-${seed}`,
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
  s.day = 6;
  s.hour = 12;
  s.season = 'spring';
  s.gameTime = SECONDS_PER_DAY * 5.2;
  s.speed = 1;
  s.nextEventAt = 1e6;
  s.crashPods = [];
  s.groundItems = [];
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.autonomy!.policy.mode = 'manual';
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };
  s.research.unlocked.electricity = true;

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
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
  opts?: { fuelLevel?: number; switchOff?: boolean }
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
    ...(opts?.fuelLevel !== undefined ? { fuelLevel: opts.fuelLevel } : {}),
    ...(opts?.switchOff !== undefined ? { switchOff: opts.switchOff } : {}),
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

export async function runWave29PowerGridCoreTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) {
      throw new Error(`[wave29PowerGridCore] Assertion failed: ${label}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. All 7 Power Structure Definitions, Tech Gates & BUILD_MENU_ORDER
  // =========================================================================
  {
    const buildableSix: StructureType[] = [
      'wood_generator',
      'chemfuel_generator',
      'wind_turbine',
      'watermill_generator',
      'geothermal_generator',
      'power_switch',
    ];
    const allSeven: StructureType[] = [...buildableSix, 'vanometric_cell'];

    for (const st of allSeven) {
      const def = STRUCTURES[st];
      check(Boolean(def), `STRUCTURES defines ${st}`);
      check(def.category === 'power', `${st} has category === 'power'`);
      check(isCleanEnglish(def.name), `${st} name is clean English`);
      check(isCleanEnglish(def.description), `${st} description is clean English`);
    }
    for (const st of buildableSix) {
      check(BUILD_MENU_ORDER.includes(st), `BUILD_MENU_ORDER includes buildable ${st}`);
      check(STRUCTURES[st].requiresTech === 'electricity', `${st} requires electricity tech`);
    }
    check(
      !BUILD_MENU_ORDER.includes('vanometric_cell'),
      'BUILD_MENU_ORDER strictly excludes uncraftable vanometric_cell'
    );

    check(STRUCTURES.wood_generator.powerGen === 1000, 'wood_generator powerGen === 1000');
    check(
      STRUCTURES.wood_generator.cost.steel === 65 && STRUCTURES.wood_generator.cost.component === 2,
      'wood_generator cost { steel: 65, component: 2 }'
    );
    check(WOOD_GENERATOR_FUEL_PER_DAY === 22, 'wood_generator burns 22 wood/day');

    check(STRUCTURES.chemfuel_generator.powerGen === 1000, 'chemfuel_generator powerGen === 1000');
    check(
      STRUCTURES.chemfuel_generator.cost.steel === 65 && STRUCTURES.chemfuel_generator.cost.component === 3,
      'chemfuel_generator cost { steel: 65, component: 3 }'
    );
    check(CHEMFUEL_GENERATOR_FUEL_PER_DAY === 4.5, 'chemfuel_generator burns 4.5 chemfuel/day');

    check(STRUCTURES.wind_turbine.powerGen === 2300, 'wind_turbine powerGen === 2300');
    check(
      STRUCTURES.wind_turbine.cost.steel === 80 && STRUCTURES.wind_turbine.cost.component === 2,
      'wind_turbine cost { steel: 80, component: 2 }'
    );

    check(STRUCTURES.watermill_generator.powerGen === 1100, 'watermill_generator powerGen === 1100');
    check(
      STRUCTURES.watermill_generator.cost.wood === 60 &&
        STRUCTURES.watermill_generator.cost.steel === 55 &&
        STRUCTURES.watermill_generator.cost.component === 3,
      'watermill_generator cost { wood: 60, steel: 55, component: 3 }'
    );

    check(STRUCTURES.geothermal_generator.powerGen === 3600, 'geothermal_generator powerGen === 3600');
    check(
      STRUCTURES.geothermal_generator.cost.steel === 180 && STRUCTURES.geothermal_generator.cost.component === 6,
      'geothermal_generator cost { steel: 180, component: 6 }'
    );

    check(STRUCTURES.vanometric_cell.powerGen === 1000, 'vanometric_cell powerGen === 1000');
    check(Object.keys(STRUCTURES.vanometric_cell.cost).length === 0, 'vanometric_cell has empty craft cost {}');

    check((STRUCTURES.power_switch.powerDraw ?? 0) === 0, 'power_switch powerDraw === 0');
    check(
      STRUCTURES.power_switch.cost.steel === 15 && STRUCTURES.power_switch.cost.component === 1,
      'power_switch cost { steel: 15, component: 1 }'
    );

    // Tech gate & real resource spend in applyToolAtTile
    const s = makeFixture(29102);
    s.research.unlocked.electricity = false;
    s.resources.wood = 200;
    s.resources.steel = 500;
    s.resources.component = 20;

    check(
      !applyToolAtTile(s, 15, 15, { category: 'build', structure: 'wood_generator' }, true),
      'wood_generator blocked before electricity tech'
    );
    check(
      !applyToolAtTile(s, 16, 15, { category: 'build', structure: 'power_switch' }, true),
      'power_switch blocked before electricity tech'
    );

    s.research.unlocked.electricity = true;
    check(
      applyToolAtTile(s, 15, 15, { category: 'build', structure: 'wood_generator' }, true),
      'wood_generator places once electricity unlocked'
    );
    check(
      s.resources.steel === 435 && s.resources.component === 18,
      'wood_generator deducts exact 65 steel + 2 component'
    );
    check(
      applyToolAtTile(s, 16, 15, { category: 'build', structure: 'chemfuel_generator' }, true),
      'chemfuel_generator places once electricity unlocked'
    );
    check(
      s.resources.steel === 370 && s.resources.component === 15,
      'chemfuel_generator deducts exact 65 steel + 3 component'
    );
    check(
      applyToolAtTile(s, 17, 15, { category: 'build', structure: 'wind_turbine' }, true),
      'wind_turbine places once electricity unlocked'
    );
    check(
      s.resources.steel === 290 && s.resources.component === 13,
      'wind_turbine deducts exact 80 steel + 2 component'
    );
    check(
      applyToolAtTile(s, 18, 15, { category: 'build', structure: 'power_switch' }, true),
      'power_switch places once electricity unlocked'
    );
    check(
      s.resources.steel === 275 && s.resources.component === 12,
      'power_switch deducts exact 15 steel + 1 component'
    );
  }

  // =========================================================================
  // 2. Wood & Chemfuel Fuel Burn, Empty Shutdown, Paid Refuel & Zero Freebies
  // =========================================================================
  {
    const s = makeFixture(29110);
    s.hour = 2; // nighttime — solar would be 0W
    placeStructure(s, 14, 14, 'wood_generator'); // undefined fuelLevel initializes to 0.5
    placeStructure(s, 16, 14, 'chemfuel_generator');

    const bd0 = getColonyPowerBreakdown(s);
    check(bd0.woodGenW === 1000 && bd0.chemfuelGenW === 1000, 'Fueled wood & chemfuel generators output 1,000W each at night');
    check(bd0.totalGeneratedW === 2000 && bd0.fuelGeneratorsOffline === 0, 'Combined night output is 2,000W with 0 dry');

    // Drain 0.25 day -> fuelLevel initializes to 0.5 and drains to 0.25
    stepFuelGenerators(s, SECONDS_PER_DAY * 0.25);
    const woodFuel1 = s.tiles[14][14].structure?.fuelLevel ?? -1;
    const chemFuel1 = s.tiles[14][16].structure?.fuelLevel ?? -1;
    check(Math.abs(woodFuel1 - 0.25) < 1e-4, `wood_generator drained from 0.5 to ~0.25 (got ${woodFuel1})`);
    check(Math.abs(chemFuel1 - 0.25) < 1e-4, `chemfuel_generator drained from 0.5 to ~0.25 (got ${chemFuel1})`);
    check(getColonyPowerBreakdown(s).totalGeneratedW === 2000, 'Still generating 2,000W at 25% fuel');

    // Drain another 0.3 day -> both hit 0 and shut down cleanly
    stepFuelGenerators(s, SECONDS_PER_DAY * 0.3);
    check(s.tiles[14][14].structure?.fuelLevel === 0, 'wood_generator reaches 0 fuel when dry');
    check(s.tiles[14][16].structure?.fuelLevel === 0, 'chemfuel_generator reaches 0 fuel when dry');
    const bdDry = getColonyPowerBreakdown(s);
    check(bdDry.woodGenW === 0 && bdDry.chemfuelGenW === 0, 'Dry fuel generators output 0W');
    check(bdDry.fuelGeneratorsOffline === 2, `fuelGeneratorsOffline === 2 when both dry (got ${bdDry.fuelGeneratorsOffline})`);
    check(!getColonyPower(s).powered, 'Colony loses power when fuel generators run dry');

    // Strictly ZERO free fuel when lacking resources
    s.resources.wood = 3; // below min 4 wood
    s.resources.chemfuel = 0;
    const failWood = refuelPowerGenerator(s, 14, 14);
    check(!failWood.ok && failWood.amountSpent === 0 && failWood.fuelAdded === 0, 'Wood refuel fails with <4 wood (zero free fuel)');
    check(s.resources.wood === 3 && s.tiles[14][14].structure?.fuelLevel === 0, 'Failed wood refuel mutates nothing');

    const failChem = refuelPowerGenerator(s, 16, 14);
    check(!failChem.ok && failChem.amountSpent === 0 && failChem.fuelAdded === 0, 'Chemfuel refuel fails with 0 chemfuel (zero free fuel)');
    check((s.resources.chemfuel ?? 0) === 0 && s.tiles[14][16].structure?.fuelLevel === 0, 'Failed chemfuel refuel mutates nothing');

    // Full paid refuel from 0 -> 1 spends exact 22 wood and 5 chemfuel
    s.resources.wood = 50;
    s.resources.chemfuel = 12;
    const okWood = refuelPowerGenerator(s, 14, 14);
    check(
      okWood.ok && okWood.resourceSpent === 'wood' && okWood.amountSpent === 22 && okWood.fuelAdded === 1,
      `Wood full refuel spends exact 22 wood (got spent=${okWood.amountSpent}, added=${okWood.fuelAdded})`
    );
    check(s.resources.wood === 28 && s.tiles[14][14].structure?.fuelLevel === 1, 'Wood balance and fuelLevel=1 updated');

    const okChem = refuelPowerGenerator(s, 16, 14);
    check(
      okChem.ok && okChem.resourceSpent === 'chemfuel' && okChem.amountSpent === 5 && okChem.fuelAdded === 1,
      `Chemfuel full refuel spends exact 5 chemfuel (got spent=${okChem.amountSpent}, added=${okChem.fuelAdded})`
    );
    check(s.resources.chemfuel === 7 && s.tiles[14][16].structure?.fuelLevel === 1, 'Chemfuel balance and fuelLevel=1 updated');

    // Already full (>= 0.98) refuses refuel cleanly
    const fullRefuse = refuelPowerGenerator(s, 14, 14);
    check(!fullRefuse.ok && s.resources.wood === 28, 'Refuel refused when tank is already full');

    // Proportional refuel at 0.5 -> spends 11 wood / 3 chemfuel
    s.tiles[14][14].structure!.fuelLevel = 0.5;
    s.tiles[14][16].structure!.fuelLevel = 0.5;
    const halfWood = refuelPowerGenerator(s, 14, 14);
    check(halfWood.ok && halfWood.amountSpent === 11 && s.tiles[14][14].structure?.fuelLevel === 1, 'Half-empty wood refuel spends 11 wood');
    const halfChem = refuelPowerGenerator(s, 16, 14);
    check(halfChem.ok && halfChem.amountSpent === 3 && s.tiles[14][16].structure?.fuelLevel === 1, 'Half-empty chemfuel refuel spends 3 chemfuel');

    // Minimum cost (4 wood / 1 chemfuel) on tiny deficit (0.95 -> 1.0)
    s.tiles[14][14].structure!.fuelLevel = 0.95;
    const minWood = refuelPowerGenerator(s, 14, 14);
    check(minWood.ok && minWood.amountSpent === 4, `Small wood top-up spends minimum 4 wood (got ${minWood.amountSpent})`);

    // Partial refuel when resource is between minCost and fullNeeded (e.g. 4 chemfuel when empty -> 0.8 fuel)
    s.tiles[14][16].structure!.fuelLevel = 0;
    s.resources.chemfuel = 4;
    const partChem = refuelPowerGenerator(s, 16, 14);
    check(
      partChem.ok && partChem.amountSpent === 4 && s.resources.chemfuel === 0 && (s.tiles[14][16].structure?.fuelLevel ?? 0) === 0.8,
      'Partial chemfuel refuel spends available 4 chemfuel cleanly for 80% tank'
    );

    // Verify 1 full game day drains 1.0 -> 0.0
    s.tiles[14][14].structure!.fuelLevel = 1;
    stepFuelGenerators(s, SECONDS_PER_DAY);
    check(s.tiles[14][14].structure?.fuelLevel === 0, 'Full day (SECONDS_PER_DAY) drains 1.0 tank completely to 0');

    // Verify colonist completing a wood_generator blueprint sets fuelLevel = 0.5
    const sb = makeFixture(29111);
    sb.resources.steel = 100;
    sb.resources.component = 5;
    check(applyToolAtTile(sb, 20, 18, { category: 'build', structure: 'wood_generator' }, true), 'Placed wood_generator blueprint');
    const builder = sb.pawns[0];
    builder.x = 20.5;
    builder.y = 19.5;
    builder.job = { type: 'build', targetX: 20, targetY: 18, label: 'Building Wood Gen', progress: 0 };
    sb.tiles[18][20].blueprint!.progress = sb.tiles[18][20].blueprint!.workRequired - 0.01;
    runWithClock({ rng: 29111, sequence: 0, remainder: 0 }, () => {
      for (let i = 0; i < 6; i++) stepSimulation(sb, 0.2);
    });
    check(
      sb.tiles[18][20].structure?.type === 'wood_generator' &&
        (sb.tiles[18][20].structure?.fuelLevel ?? 0) > 0.45 &&
        (sb.tiles[18][20].structure?.fuelLevel ?? 0) <= 0.5,
      `Newly completed wood_generator starts at ~0.5 fuelLevel (got ${sb.tiles[18][20].structure?.fuelLevel})`
    );
  }

  // =========================================================================
  // 3. Wind Turbine Clearance (-15% each, min 20%) & Weather Curve
  // =========================================================================
  {
    const s = makeFixture(29120);
    s.hour = 12; // peak clear wind = 1.0
    s.weather = { type: 'clear', endsAt: 1e6 };
    placeStructure(s, 22, 22, 'wind_turbine');

    const clean = getWindTurbineOutput(s, 22, 22);
    check(clean.obstructions === 0 && clean.clearancePct === 100, 'Clear 6x3 zone gives 100% clearance');
    check(clean.watts === 2300, `Clear noon wind turbine generates 2,300W peak (got ${clean.watts}W)`);

    // Obstruction OUTSIDE 6x3 zone (dx = 4, dy = 0 and dx = 0, dy = 2) does NOT affect clearance
    s.tiles[22][26].natural = 'tree';
    s.tiles[24][22].natural = 'rock';
    const outsideCheck = getWindTurbineOutput(s, 22, 22);
    check(outsideCheck.obstructions === 0 && outsideCheck.clearancePct === 100, 'Tiles outside 6x3 zone do not obstruct');

    // Add 1 tree inside 6x3 zone -> 85% clearance
    s.tiles[22][25].natural = 'tree';
    const obs1 = getWindTurbineOutput(s, 22, 22);
    check(obs1.obstructions === 1 && obs1.clearancePct === 85, `1 tree reduces clearance to 85% (got ${obs1.clearancePct}%)`);
    check(obs1.watts === Math.round(2300 * 0.85), `1 obstruction noon watts = 1955W (got ${obs1.watts}W)`);

    // Add rock, steel_ore, wood_wall, stone_wall, and table (6 total obstructions -> clamped min 20%)
    s.tiles[21][24].natural = 'rock';
    s.tiles[23][24].natural = 'steel_ore';
    placeStructure(s, 19, 22, 'wood_wall');
    placeStructure(s, 20, 21, 'stone_wall');
    placeStructure(s, 20, 23, 'table');
    const obs6 = getWindTurbineOutput(s, 22, 22);
    check(obs6.obstructions === 6 && obs6.clearancePct === 20, `6 obstructions clamp clearance to min 20% (got ${obs6.clearancePct}%)`);
    check(obs6.watts === Math.round(2300 * 0.2), `20% clearance noon watts = 460W (got ${obs6.watts}W)`);

    // Weather curve checks on 1-obstruction turbine (85% clearance -> clearly differentiates 1.0, 1.1, 1.25, 0.75)
    s.tiles[21][24].natural = 'none';
    s.tiles[23][24].natural = 'none';
    s.tiles[22][19].structure = null;
    s.tiles[21][20].structure = null;
    s.tiles[23][20].structure = null;
    markGridDirty(s);

    const wClearNoon = getWindTurbineOutput(s, 22, 22).watts;
    s.hour = 0; // midnight clear wind = 0.85
    const wClearNight = getWindTurbineOutput(s, 22, 22).watts;
    check(wClearNight > 0 && wClearNight < wClearNoon, `Clear wind smoothly cycles with hour (night=${wClearNight}W < noon=${wClearNoon}W)`);

    s.hour = 12;
    s.weather = { type: 'rain', endsAt: 1e6 };
    const wRain = getWindTurbineOutput(s, 22, 22).watts;
    check(wRain > wClearNoon && wRain <= 2300, `Rain boosts wind (1.1x): ${wRain}W > ${wClearNoon}W`);

    s.weather = { type: 'storm' as GameState['weather']['type'], endsAt: 1e6 };
    const wStorm = getWindTurbineOutput(s, 22, 22).watts;
    check(wStorm > wRain && wStorm <= 2300, `Storm boosts wind (1.25x, clamped <=2300W): ${wStorm}W > ${wRain}W`);

    s.weather = { type: 'cold_snap', endsAt: 1e6 };
    const wCold = getWindTurbineOutput(s, 22, 22).watts;
    check(wCold < wClearNoon && wCold === Math.round(2300 * 0.85 * 0.75), `Cold Snap reduces wind to 0.75x (${wCold}W)`);

    s.weather = { type: 'heatwave', endsAt: 1e6 };
    const wHeat = getWindTurbineOutput(s, 22, 22).watts;
    check(wHeat === wCold, `Heatwave reduces wind to 0.75x (${wHeat}W)`);

    s.weather = { type: 'eclipse', endsAt: 1e6 };
    const wEclipse = getWindTurbineOutput(s, 22, 22).watts;
    check(wEclipse === wClearNoon, 'Wind Turbine keeps full output during Eclipse');

    const bdWind = getColonyPowerBreakdown(s);
    check(bdWind.windW === wEclipse && bdWind.avgWindClearancePct === 85, 'Power breakdown reports live windW and avgWindClearancePct');
  }

  // =========================================================================
  // 4. Watermill Riverbank Placement & -33% Overlap Penalty
  // =========================================================================
  {
    const s = makeFixture(29130);
    s.resources.wood = 400;
    s.resources.steel = 400;
    s.resources.component = 20;

    // Paint a river strip at y = 12, x = 10..26
    for (let x = 10; x <= 26; x++) {
      s.tiles[12][x].terrain = 'water';
    }
    markGridDirty(s);

    // Dry land at y = 16 (distance 4 from river) -> rejected
    check(!isNearWaterTile(s, 14, 16), 'Tile 4 away from river is not near water');
    check(
      !applyToolAtTile(s, 14, 16, { category: 'build', structure: 'watermill_generator' }, false),
      'Watermill placement rejected far from river'
    );
    check(s.resources.steel === 400, 'Rejected watermill placement spends zero resources');

    // Riverbank at y = 14 (Chebyshev distance 2) -> accepted!
    check(isNearWaterTile(s, 14, 14), 'Tile at Chebyshev distance 2 from water is valid riverbank');
    check(
      applyToolAtTile(s, 14, 14, { category: 'build', structure: 'watermill_generator' }, true),
      'Watermill places cleanly on riverbank within 2 tiles of water'
    );
    check(
      s.resources.wood === 340 && s.resources.steel === 345 && s.resources.component === 17,
      'Watermill spends exact 60 wood + 55 steel + 3 component'
    );

    // Solo watermill outputs 1,100W day & night
    s.hour = 3;
    placeStructure(s, 14, 14, 'watermill_generator');
    const solo = getWatermillOutput(s, 14, 14);
    check(solo.watts === 1100 && solo.overlapCount === 0, `Solo riverbank watermill outputs 1,100W (got ${solo.watts}W)`);

    // Second watermill spaced > 3 tiles away (x = 18, dist = 4) -> zero overlap!
    placeStructure(s, 18, 14, 'watermill_generator');
    check(
      getWatermillOutput(s, 14, 14).watts === 1100 && getWatermillOutput(s, 18, 14).watts === 1100,
      'Watermills >3 tiles apart incur zero overlap penalty (2,200W total)'
    );
    check(getColonyPowerBreakdown(s).watermillW === 2200, 'Breakdown sums 2 non-overlapping watermills to 2,200W');

    // Overlapping watermill at x = 16 (dist = 2 from both 14 and 18) -> overlapCount = 2!
    placeStructure(s, 16, 14, 'watermill_generator');
    const ov1 = getWatermillOutput(s, 14, 14);
    const ovMid = getWatermillOutput(s, 16, 14);
    check(ov1.overlapCount === 1 && ov1.watts === Math.round(1100 * 0.67), `1 overlap reduces watermill by 33% to 737W (got ${ov1.watts}W)`);
    check(ovMid.overlapCount === 2 && ovMid.watts === Math.round(1100 * 0.34), `2 overlaps reduce middle watermill to 374W (got ${ovMid.watts}W)`);

    // 3rd overlap clamps at minimum 33% (363W)
    placeStructure(s, 16, 13, 'watermill_generator');
    const ov3 = getWatermillOutput(s, 16, 14);
    check(ov3.overlapCount === 3 && ov3.watts === Math.round(1100 * 0.33), `3+ overlaps clamp watermill to min 33% = 363W (got ${ov3.watts}W)`);
  }

  // =========================================================================
  // 5. Deterministic Steam Geysers & Geothermal Generator (3,600W Steady)
  // =========================================================================
  {
    const s1 = makeFixture(29140);
    const s2 = makeFixture(29140);
    const geysers1 = getSteamGeysers(s1);
    const geysers2 = getSteamGeysers(s2);

    check(geysers1.length === 3, `getSteamGeysers returns 3 geysers (got ${geysers1.length})`);
    check(
      JSON.stringify(geysers1) === JSON.stringify(geysers2),
      'getSteamGeysers is 100% deterministic for identical mapSeed'
    );

    const cx = Math.floor(s1.width / 2);
    const cy = Math.floor(s1.height / 2);
    const uniqueKeys = new Set<string>();
    for (const g of geysers1) {
      const dist = Math.hypot(g.x - cx, g.y - cy);
      check(dist >= 9 - 1e-6 && dist <= 17 + 1e-6, `Geyser (${g.x},${g.y}) is at radius ${dist.toFixed(2)} within [9,17]`);
      const t = s1.tiles[g.y][g.x];
      check(t.terrain !== 'water' && t.natural !== 'rock' && t.natural !== 'steel_ore', 'Geyser is on walkable non-water tile');
      check(isSteamGeyserTile(s1, g.x, g.y), `isSteamGeyserTile(${g.x},${g.y}) === true`);
      uniqueKeys.add(`${g.x},${g.y}`);
    }
    check(uniqueKeys.size === 3, 'All 3 Steam Geysers are distinct coordinates');

    // Placement guard: non-geyser tile rejected cleanly
    s1.resources.steel = 400;
    s1.resources.component = 15;
    let nonGeyserX = 18;
    let nonGeyserY = 18;
    while (isSteamGeyserTile(s1, nonGeyserX, nonGeyserY)) nonGeyserX += 1;
    check(
      !applyToolAtTile(s1, nonGeyserX, nonGeyserY, { category: 'build', structure: 'geothermal_generator' }, false),
      'Geothermal Generator rejected off Steam Geyser'
    );
    check(
      s1.floatingTexts.some((ft) => ft.text.includes('Steam Geyser')),
      'Rejected off-geyser Geothermal placement emits clear English Steam Geyser message'
    );
    check(s1.resources.steel === 400 && s1.resources.component === 15, 'Rejected Geothermal placement spends zero resources');

    // Valid geyser placement spends 180 steel + 6 component
    const g0 = geysers1[0];
    check(
      applyToolAtTile(s1, g0.x, g0.y, { category: 'build', structure: 'geothermal_generator' }, true),
      'Geothermal Generator places cleanly on Steam Geyser'
    );
    check(s1.resources.steel === 220 && s1.resources.component === 9, 'Geothermal spends exact 180 steel + 6 component');

    // Complete geothermal on g0 -> geyser stays anchored, tapped count = 1, outputs 3,600W day & night
    placeStructure(s1, g0.x, g0.y, 'geothermal_generator');
    check(isSteamGeyserTile(s1, g0.x, g0.y), 'Building geothermal_generator keeps geyser anchored on exact tile');
    check(JSON.stringify(getSteamGeysers(s1)) === JSON.stringify(geysers1), 'All 3 geysers stay invariant after tapping geyser #1');

    s1.hour = 13;
    const geoDay = getColonyPowerBreakdown(s1);
    check(geoDay.geothermalW === 3600 && geoDay.geysersTotal === 3 && geoDay.geysersTapped === 1, 'Geothermal outputs 3,600W daytime (1/3 tapped)');

    s1.hour = 2;
    s1.weather = { type: 'eclipse', endsAt: 1e6 };
    const geoNight = getColonyPowerBreakdown(s1);
    check(geoNight.geothermalW === 3600, 'Geothermal outputs steady 3,600W during night + eclipse');
  }

  // =========================================================================
  // 6. Vanometric Power Cell: Uncraftable Guard, Grant/Install & Zero Breakdown
  // =========================================================================
  {
    const s = makeFixture(29150);
    s.floatingTexts = [];
    check(
      !applyToolAtTile(s, 18, 18, { category: 'build', structure: 'vanometric_cell' }, false),
      'applyToolAtTile strictly rejects crafting vanometric_cell'
    );
    check(
      s.floatingTexts.some(
        (ft) => ft.text === 'Vanometric Power Cells cannot be crafted — earn one from Frontier Quests & Relics'
      ),
      'Rejected vanometric_cell emits exact uncraftable quest-relic message'
    );

    const noCellInstall = installVanometricCell(s, 18, 18);
    check(!noCellInstall.ok && noCellInstall.remaining === 0, 'installVanometricCell refuses when 0 cells available');

    const count1 = grantVanometricPowerCell(s, 'Cleared Orbital Vault');
    check(count1 === 1 && s.vanometricCellsAvailable === 1, 'grantVanometricPowerCell increments vanometricCellsAvailable to 1');

    const inst = installVanometricCell(s, 18, 18);
    check(inst.ok && inst.remaining === 0 && s.vanometricCellsAvailable === 0, 'installVanometricCell consumes 1 cell cleanly');
    check(s.tiles[18][18].structure?.type === 'vanometric_cell', 'vanometric_cell installed directly onto tile');

    s.hour = 1;
    check(getColonyPowerBreakdown(s).vanometricW === 1000, 'Vanometric Power Cell outputs steady 1,000W at night');
    check(!isElectricMachineStructure('vanometric_cell'), 'vanometric_cell is NEVER classified as breakable');
    check(!triggerMachineBreakdown(s, 18, 18), 'triggerMachineBreakdown strictly returns false for vanometric_cell');
    check(!s.tiles[18][18].structure?.brokenDown, 'vanometric_cell NEVER gets brokenDown flag');
  }

  // =========================================================================
  // 7. Power Switch Load Shedding & Non-Breakable Guarantee
  // =========================================================================
  {
    const s = makeFixture(29160);
    s.hour = 12;
    placeStructure(s, 12, 12, 'wood_generator', { fuelLevel: 1 }); // +1,000W
    placeStructure(s, 13, 12, 'power_switch');

    // Critical loads: turret (150) + stove (140) + heater (90) + cooler (110) = 490W
    placeStructure(s, 14, 14, 'turret');
    placeStructure(s, 15, 14, 'stove');
    placeStructure(s, 16, 14, 'heater');
    placeStructure(s, 17, 14, 'cooler');

    // Non-essential industrial loads: sun_lamp (350) + electric_smelter (175) + deep_drill (200) +
    // fabrication_bench (250) + biofuel_refinery (170) = 1,145W
    placeStructure(s, 14, 16, 'sun_lamp');
    placeStructure(s, 15, 16, 'electric_smelter');
    placeStructure(s, 16, 16, 'deep_drill');
    placeStructure(s, 17, 16, 'fabrication_bench');
    placeStructure(s, 18, 16, 'biofuel_refinery');

    check(!isElectricMachineStructure('power_switch'), 'power_switch NEVER breaks down');
    check(!triggerMachineBreakdown(s, 13, 12), 'triggerMachineBreakdown returns false for power_switch');

    check(!isColonyLoadShedActive(s), 'Load shedding starts OFF');
    const beforeShed = getColonyPowerBreakdown(s);
    check(beforeShed.demandW === 1635, `Full grid demand is 490 + 1145 = 1635W (got ${beforeShed.demandW}W)`);
    check(beforeShed.netW === -635 && !getColonyPower(s).powered, 'Colony is in -635W deficit before flipping Power Switch');

    const flippedOn = togglePowerSwitch(s, 13, 12);
    check(flippedOn.ok && flippedOn.switchOff === true && flippedOn.loadShedActive === true, 'togglePowerSwitch activates Load Shedding');
    check(isColonyLoadShedActive(s), 'isColonyLoadShedActive === true');

    const duringShed = getColonyPowerBreakdown(s);
    check(duringShed.demandW === 490, `Load shedding drops demand by 1145W to exact 490W critical load (got ${duringShed.demandW}W)`);
    check(duringShed.netW === 510 && getColonyPower(s).powered, 'Critical turrets/stove/heater/cooler stay powered (+510W surplus)');

    // Shed industrial machines pause while shed (zero free output during 0W shed)
    s.resources.stone = 100;
    s.resources.wood = 100;
    s.resources.steel = 100;
    check(!hasSunLampNear(s, 14, 16), 'Sun Lamp paused during Load Shedding');
    check(getDeepDrillYieldPerDay(s).activeCount === 0, 'Deep Drill passive extraction paused during Load Shedding');
    check(!extractDeepDrillVein(s).ok, 'Deep Drill manual extraction refused during Load Shedding');
    check(!smeltSlagAtSmelter(s).ok, 'Electric Smelter refused during Load Shedding');
    check(!fabricateComponentAtBench(s).ok, 'Fabrication Bench refused during Load Shedding');
    check(!craftChemfuelAtRefinery(s).ok, 'Biofuel Refinery refused during Load Shedding');

    // Flip switch back OFF -> full industrial grid restored
    const flippedOff = togglePowerSwitch(s, 13, 12);
    check(flippedOff.ok && flippedOff.switchOff === false && !flippedOff.loadShedActive, 'togglePowerSwitch restores full industrial grid');
    check(getColonyPowerBreakdown(s).demandW === 1635, 'Full 1,635W demand restored after un-shedding');
  }

  // =========================================================================
  // 8. Electric Breakdown Rule on All 5 Breakable Generators & 1-Component Repair
  // =========================================================================
  {
    const s = makeFixture(29170);
    s.hour = 12;
    s.tiles[12][15].terrain = 'water';
    const g0 = getSteamGeysers(s)[0];

    placeStructure(s, 10, 14, 'wood_generator', { fuelLevel: 1 });
    placeStructure(s, 12, 14, 'chemfuel_generator', { fuelLevel: 1 });
    placeStructure(s, 22, 22, 'wind_turbine');
    placeStructure(s, 15, 14, 'watermill_generator');
    placeStructure(s, g0.x, g0.y, 'geothermal_generator');

    const coords: Array<[number, number, StructureType]> = [
      [10, 14, 'wood_generator'],
      [12, 14, 'chemfuel_generator'],
      [22, 22, 'wind_turbine'],
      [15, 14, 'watermill_generator'],
      [g0.x, g0.y, 'geothermal_generator'],
    ];

    const fullTotal = getColonyPowerBreakdown(s).totalGeneratedW;
    check(fullTotal === 1000 + 1000 + 2300 + 1100 + 3600, `All 5 generators sum to 9,000W (got ${fullTotal}W)`);

    for (const [x, y, st] of coords) {
      check(isElectricMachineStructure(st), `isElectricMachineStructure('${st}') === true`);
      check(triggerMachineBreakdown(s, x, y), `${st} can suffer electrical breakdown`);
    }
    check(getColonyPowerBreakdown(s).totalGeneratedW === 0, 'All 5 broken-down generators output 0W');

    // Zero free repairs
    s.resources.component = 0;
    check(!repairBrokenMachine(s, 10, 14), 'Broken generator refuses repair with 0 components');

    // Spend 5 real components to repair all 5 generators
    s.resources.component = 5;
    for (const [x, y, st] of coords) {
      check(repairBrokenMachine(s, x, y), `Repaired ${st} for 1 real Component`);
    }
    check(s.resources.component === 0, '5 generator repairs spent exact 5 real Components');
    check(getColonyPowerBreakdown(s).totalGeneratedW === 9000, 'All 5 repaired generators restored to exact 9,000W');

    // stepElectricBreakdowns never breaks vanometric_cell or power_switch
    const sSafe = makeFixture(29171);
    sSafe.day = 12;
    sSafe.gameTime = SECONDS_PER_DAY * 12;
    grantVanometricPowerCell(sSafe);
    installVanometricCell(sSafe, 15, 15);
    placeStructure(sSafe, 16, 15, 'power_switch');
    let brokeImmune = false;
    runWithClock({ rng: 29171, sequence: 0, remainder: 0 }, () => {
      for (let i = 0; i < 400; i++) {
        sSafe.gameTime += 10;
        if (stepElectricBreakdowns(sSafe, 10)) brokeImmune = true;
      }
    });
    check(!brokeImmune, 'stepElectricBreakdowns NEVER breaks vanometric_cell or power_switch');
  }

  // =========================================================================
  // 9. Night Battery Charging from Non-Solar Generators, Solar Flare & Backward Compat
  // =========================================================================
  {
    const s = makeFixture(29180);
    s.gameTime = SECONDS_PER_DAY * 5 + SECONDS_PER_DAY * (18.5 / 24); // ~02:00 AM night!
    s.hour = 2;
    s.batteryCharge = 50;
    placeStructure(s, 14, 14, 'battery');
    placeStructure(s, 15, 14, 'wood_generator', { fuelLevel: 1 });
    placeStructure(s, 16, 14, 'turret'); // 150W demand; net = +850W overnight!

    runWithClock({ rng: 29180, sequence: 0, remainder: 0 }, () => {
      for (let i = 0; i < 20; i++) {
        stepSimulation(s, 0.1); // 2.0s = 0.4 game hours -> 50 + 850 * 0.4 = 390Wh
      }
    });
    check(
      s.hour < 6 && Math.abs((s.batteryCharge ?? 0) - 390) < 5,
      `Wood generator charged battery overnight from 50Wh to ~390Wh (got ${Math.round(s.batteryCharge ?? 0)}Wh at hour ${s.hour.toFixed(2)})`
    );
    runWithClock({ rng: 29180, sequence: 100, remainder: 0 }, () => {
      for (let i = 0; i < 25; i++) {
        stepSimulation(s, 0.1); // +2.5s = 0.5h -> +425Wh capped at 600Wh
      }
    });
    check(
      s.hour < 6 && Math.round(s.batteryCharge ?? 0) === 600,
      `Wood generator filled battery overnight to exact 600Wh cap (got ${Math.round(s.batteryCharge ?? 0)}Wh)`
    );

    // Solar flare outage disables ALL power generators including Vanometric & Geothermal
    grantVanometricPowerCell(s);
    installVanometricCell(s, 18, 14);
    const g0 = getSteamGeysers(s)[0];
    placeStructure(s, g0.x, g0.y, 'geothermal_generator');
    const fuelBeforeFlare = s.tiles[14][15].structure?.fuelLevel ?? 0;
    s.weather = { type: 'solar_flare', endsAt: 1e6 };
    const flarePower = getColonyPower(s);
    const flareBd = getColonyPowerBreakdown(s);
    check(
      !flarePower.powered && flarePower.generated === 0 && flareBd.totalGeneratedW === 0,
      'Solar Flare forces 0W and powered=false across all generators including Geothermal & Vanometric'
    );
    stepFuelGenerators(s, 30);
    check(
      s.tiles[14][15].structure?.fuelLevel === fuelBeforeFlare,
      'Fuel generators do not burn fuel while stalled by Solar Flare'
    );

    // 100% Backward compatibility check with legacy Solar + Battery only
    const legacy = makeFixture(29181);
    legacy.hour = 12;
    legacy.batteryCharge = 250;
    placeStructure(legacy, 14, 14, 'solar_panel');
    placeStructure(legacy, 15, 14, 'battery');
    placeStructure(legacy, 16, 14, 'turret'); // 150W
    const legDay = getColonyPower(legacy);
    check(
      legDay.generated === 420 && legDay.demand === 150 && legDay.powered === true && legDay.storedWh === 250 && legDay.maxWh === 600,
      `Legacy solar daytime parity exact: gen=${legDay.generated}, demand=${legDay.demand}, stored=${legDay.storedWh}`
    );
    legacy.hour = 2;
    const legNight = getColonyPower(legacy);
    check(
      legNight.generated === 150 && legNight.demand === 150 && legNight.powered === true,
      `Legacy solar nighttime battery discharge parity exact: gen=${legNight.generated}, powered=${legNight.powered}`
    );
  }

  // =========================================================================
  // 10. Zero MapGen/Simulation RNG Drift & < 120 KB Save Round-Trip
  // =========================================================================
  {
    const rngCheck = (seed: number) => {
      let nextVal = 0;
      const st = runWithClock({ rng: seed, sequence: 99, remainder: 0 }, () => {
        const g = createInitialGameState(
          `RngParity-${seed}`,
          'temperate',
          'classic',
          'crashlanded',
          generateStartingCrew('crashlanded', true),
          [],
          false,
          false,
          true,
          false,
          seed
        );
        // Query Wave 29 pure helpers & stepFuelGenerators — MUST NOT touch simulationRandom()!
        getSteamGeysers(g);
        getColonyPowerBreakdown(g);
        stepFuelGenerators(g, 10);
        nextVal = simulationRandom();
        return g;
      });
      return { nextVal, rng: st.simulation?.rng ?? 0 };
    };
    const a = rngCheck(29190);
    const b = rngCheck(29190);
    check(a.nextVal === b.nextVal && a.rng === b.rng, 'Zero RNG drift across Steam Geyser / PowerBreakdown / stepFuelGenerators');

    // Full save round-trip < 120 KB preserving all 7 structures + fuelLevel + switchOff + vanometricCellsAvailable
    const s = makeFixture(29195);
    s.tiles[12][15].terrain = 'water';
    const g0 = getSteamGeysers(s)[0];
    grantVanometricPowerCell(s, 'Quest Relic 1');
    grantVanometricPowerCell(s, 'Quest Relic 2');
    grantVanometricPowerCell(s, 'Quest Relic 3');
    installVanometricCell(s, 19, 14);
    placeStructure(s, 10, 14, 'wood_generator', { fuelLevel: 0.72 });
    placeStructure(s, 12, 14, 'chemfuel_generator', { fuelLevel: 0.41 });
    placeStructure(s, 22, 22, 'wind_turbine');
    placeStructure(s, 15, 14, 'watermill_generator');
    placeStructure(s, g0.x, g0.y, 'geothermal_generator');
    placeStructure(s, 17, 14, 'power_switch', { switchOff: true });
    triggerMachineBreakdown(s, 12, 14);

    const bdBefore = getColonyPowerBreakdown(s);
    const rawJson = exportCurrentProgress(s);
    const byteSize = new TextEncoder().encode(rawJson).length;
    check(byteSize < 120 * 1024, `Exported save size ${byteSize} bytes is strictly < 120 KB`);

    const parsed = JSON.parse(rawJson);
    const decodedTiles = decodeTiles(parsed.encodedTiles ?? parsed.tiles);
    const restored = migrateGameState({ ...parsed, tiles: decodedTiles } as GameState);

    check(restored.vanometricCellsAvailable === 2, `Restored vanometricCellsAvailable === 2 (got ${restored.vanometricCellsAvailable})`);
    check(restored.tiles[14][10].structure?.type === 'wood_generator' && restored.tiles[14][10].structure?.fuelLevel === 0.72, 'wood_generator + fuelLevel survived save round-trip');
    check(
      restored.tiles[14][12].structure?.type === 'chemfuel_generator' &&
        restored.tiles[14][12].structure?.fuelLevel === 0.41 &&
        restored.tiles[14][12].structure?.brokenDown === true,
      'chemfuel_generator + fuelLevel + brokenDown survived save round-trip'
    );
    check(restored.tiles[22][22].structure?.type === 'wind_turbine', 'wind_turbine survived save round-trip');
    check(restored.tiles[14][15].structure?.type === 'watermill_generator', 'watermill_generator survived save round-trip');
    check(restored.tiles[g0.y][g0.x].structure?.type === 'geothermal_generator', 'geothermal_generator survived save round-trip');
    check(restored.tiles[14][19].structure?.type === 'vanometric_cell', 'vanometric_cell survived save round-trip');
    check(
      restored.tiles[14][17].structure?.type === 'power_switch' && restored.tiles[14][17].structure?.switchOff === true,
      'power_switch + switchOff survived save round-trip'
    );
    check(isColonyLoadShedActive(restored), 'Colony Load Shedding state survived save round-trip');
    check(
      JSON.stringify(getColonyPowerBreakdown(restored)) === JSON.stringify(bdBefore),
      'getColonyPowerBreakdown matches byte-for-byte after save round-trip'
    );
    check(
      getColonyIndex(restored).brokenMachineTiles.length === 1,
      'ColonyIndex tracks broken generator after save round-trip'
    );
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 29 Power Grid Depth I Core Engine verified (${assertions} assertions passed).`,
  };
}
