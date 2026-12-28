import { RESOURCE_META } from '../src/components/ResourceIcon';
import { getColonyIndex, getRoomAt, markGridDirty } from '../src/game/colonyIndex';
import {
  BASE_UNIT_PRICES,
  BUILD_MENU_ORDER,
  DEFAULT_TRADER_STOCK,
  SECONDS_PER_DAY,
  STRUCTURES,
  TRADE_OFFERS,
} from '../src/game/constants';
import {
  ALE_BREW_COOLDOWN_SEC,
  HYDROPONICS_RAW_FOOD_PER_BASIN_DAY,
  MAX_HYDROPONICS_YIELD_PER_DAY,
  applyToolAtTile,
  brewFrontierAleAtBrewery,
  canAfford,
  craftChemfuelAtRefinery,
  dispenseNutrientPasteMeal,
  executeTrade,
  fabricateComponentAtBench,
  getButcherWildlifeYield,
  getColonyPower,
  getHydroponicsYieldPerDay,
  getWorkshopLinkBonus,
  hasOperationalButcherTable,
  isElectricMachineStructure,
  repairBrokenMachine,
  stepElectricBreakdowns,
  stepHydroponicsBasins,
  stepSimulation,
  triggerMachineBreakdown,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { decodeTiles, exportCurrentProgress, migrateGameState } from '../src/game/storage';
import type { BiomeType, GameState, Pawn, ScenarioType, StructureType } from '../src/game/types';
import { getOfferEffectivePrice } from '../src/game/world/livingWorld';

function makeFixture(
  seed = 27101,
  biome: BiomeType = 'temperate',
  scenario: ScenarioType = 'crashlanded'
): GameState {
  const s = runWithClock({ rng: seed, sequence: 27, remainder: 0 }, () =>
    createInitialGameState(
      `Wave27MachinesII-${seed}`,
      biome,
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
      if (x >= 10 && x <= 34 && y >= 10 && y <= 28) {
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

function makeWildlifePrey(id: string, x: number, y: number): Pawn {
  return {
    id,
    name: 'Frontier Deer',
    faction: 'wildlife',
    x,
    y,
    hp: 6,
    maxHp: 45,
    bleeding: 0,
    downed: false,
    dead: false,
    markedForHunt: true,
    skinColor: '#a16207',
    shirtColor: '#854d0e',
    hairColor: '#713f12',
    food: 80,
    rest: 80,
    mood: 70,
    targetMood: 70,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: 'Wild',
    traitDesc: 'Wild herbivore',
    skills: {
      shooting: 0,
      melee: 2,
      construction: 0,
      mining: 0,
      growing: 0,
      cooking: 0,
      medical: 0,
      intellectual: 0,
    },
    roles: {
      builder: false,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: false,
    },
    weapon: 'fists',
    hasArmor: false,
    drafted: false,
    attackCooldown: 99,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Grazing' },
    facing: 1,
    bobPhase: 0,
  };
}

function isCleanEnglish(text: string): boolean {
  return (
    typeof text === 'string' &&
    text.trim().length > 0 &&
    !/[\u4e00-\u9fff\u3040-\u30ff\uac00-\ud7af]/.test(text)
  );
}

export function runWave27ProductionMachinesIITests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, label: string) => {
    if (!cond) {
      throw new Error(`[wave27ProductionMachinesII] Assertion failed: ${label}`);
    }
    assertions += 1;
  };

  // =========================================================================
  // 1. Chemfuel Resource Metadata, Legacy Save Safety & Zero-Arbitrage Trade
  // =========================================================================
  {
    check(BASE_UNIT_PRICES.chemfuel === 14, `BASE_UNIT_PRICES.chemfuel === 14 (got ${BASE_UNIT_PRICES.chemfuel})`);
    check(
      DEFAULT_TRADER_STOCK.chemfuel === 10,
      `DEFAULT_TRADER_STOCK.chemfuel === 10 (got ${DEFAULT_TRADER_STOCK.chemfuel})`
    );
    check(
      RESOURCE_META.chemfuel?.label === 'Chemfuel' && isCleanEnglish(RESOURCE_META.chemfuel.shortLabel),
      'RESOURCE_META defines clean English Chemfuel metadata'
    );

    const buyChem = TRADE_OFFERS.find((o) => o.resource === 'chemfuel' && o.side === 'buy');
    const sellChem = TRADE_OFFERS.find((o) => o.resource === 'chemfuel' && o.side === 'sell');
    check(Boolean(buyChem), 'TRADE_OFFERS defines buy_chemfuel');
    check(Boolean(sellChem), 'TRADE_OFFERS defines sell_chemfuel');

    for (const mult of [0.82, 1.0, 1.25, 1.3]) {
      const buyEff = getOfferEffectivePrice(buyChem!, { chemfuel: mult });
      const sellEff = getOfferEffectivePrice(sellChem!, { chemfuel: mult });
      check(
        buyEff.receiveAmount === buyChem!.receive.amount,
        `buy_chemfuel item quantity stays fixed at mult=${mult}`
      );
      check(
        sellEff.giveAmount === sellChem!.give.amount,
        `sell_chemfuel item quantity stays fixed at mult=${mult}`
      );
      check(
        buyEff.unitPrice > sellEff.unitPrice * 1.35,
        `Chemfuel buy (${buyEff.unitPrice}) strictly > 1.35x sell (${sellEff.unitPrice}) at mult=${mult}`
      );

      // Live executeTrade round-trip: buy then sell net 0 chemfuel -> strict negative Silver delta
      const s = makeFixture(27105);
      s.marketMultipliers = { chemfuel: mult };
      s.resources.silver = 1000;
      s.resources.chemfuel = 0;
      s.trader = {
        available: true,
        leavesAt: s.gameTime + 999,
        name: 'Orbital Fuel Guild',
        factionId: 'starfarer_guild',
        stock: { ...DEFAULT_TRADER_STOCK, chemfuel: 20 },
        traderSilver: 1000,
        visitId: `chem_rt_${mult}`,
      };
      const startSilver = s.resources.silver;
      check(executeTrade(s, buyChem!.id), `buy_chemfuel succeeds at mult=${mult}`);
      check((s.resources.chemfuel ?? 0) === buyChem!.quantity, `Received exact chemfuel qty at mult=${mult}`);
      check(executeTrade(s, sellChem!.id), `sell_chemfuel succeeds at mult=${mult}`);
      check((s.resources.chemfuel ?? 0) === 0, `Round-trip net chemfuel is 0 at mult=${mult}`);
      check(
        s.resources.silver < startSilver,
        `Round-trip chemfuel trade yields strict negative Silver delta (${s.resources.silver - startSilver}) at mult=${mult}`
      );
    }

    // Legacy save with omitted chemfuel defaults safely to 0
    const sLegacy = makeFixture(27106);
    delete sLegacy.resources.chemfuel;
    check(!canAfford(sLegacy, { chemfuel: 1 }), 'Legacy undefined chemfuel safely fails canAfford({ chemfuel: 1 })');
    check(canAfford(sLegacy, { wood: 10 }), 'Legacy undefined chemfuel still passes core resource affordability');
  }

  // =========================================================================
  // 2. All 6 New RimWorld Production Machines: Specs, Costs, Tech, Menu & Index
  // =========================================================================
  {
    const sixMachines: StructureType[] = [
      'butcher_table',
      'nutrient_paste',
      'brewery',
      'hydroponics_basin',
      'biofuel_refinery',
      'fabrication_bench',
    ];
    for (const st of sixMachines) {
      check(Boolean(STRUCTURES[st]), `STRUCTURES defines ${st}`);
      check(BUILD_MENU_ORDER.includes(st), `BUILD_MENU_ORDER includes ${st}`);
      check(isCleanEnglish(STRUCTURES[st].name), `${st} name is clean English`);
      check(isCleanEnglish(STRUCTURES[st].description), `${st} description is clean English`);
    }

    check(STRUCTURES.butcher_table.name === 'Butcher Table', 'butcher_table exact name');
    check((STRUCTURES.butcher_table.powerDraw ?? 0) === 0, 'butcher_table powerDraw is 0');
    check(
      STRUCTURES.butcher_table.cost.wood === 35 && STRUCTURES.butcher_table.cost.steel === 8,
      'butcher_table cost { wood: 35, steel: 8 }'
    );

    check(STRUCTURES.nutrient_paste.name === 'Nutrient Paste Dispenser', 'nutrient_paste exact name');
    check(STRUCTURES.nutrient_paste.powerDraw === 200, 'nutrient_paste powerDraw is 200');
    check(STRUCTURES.nutrient_paste.requiresTech === 'electricity', 'nutrient_paste requires electricity');
    check(
      STRUCTURES.nutrient_paste.cost.steel === 45 && STRUCTURES.nutrient_paste.cost.component === 2,
      'nutrient_paste cost { steel: 45, component: 2 }'
    );

    check(STRUCTURES.brewery.name === 'Brewery & Barrel', 'brewery exact name');
    check((STRUCTURES.brewery.powerDraw ?? 0) === 0, 'brewery powerDraw is 0');
    check(
      STRUCTURES.brewery.cost.wood === 30 && STRUCTURES.brewery.cost.steel === 10,
      'brewery cost { wood: 30, steel: 10 }'
    );

    check(STRUCTURES.hydroponics_basin.name === 'Hydroponics Basin', 'hydroponics_basin exact name');
    check(STRUCTURES.hydroponics_basin.powerDraw === 70, 'hydroponics_basin powerDraw is 70');
    check(STRUCTURES.hydroponics_basin.requiresTech === 'electricity', 'hydroponics_basin requires electricity');
    check(
      STRUCTURES.hydroponics_basin.cost.steel === 35 && STRUCTURES.hydroponics_basin.cost.component === 1,
      'hydroponics_basin cost { steel: 35, component: 1 }'
    );

    check(STRUCTURES.biofuel_refinery.name === 'Biofuel Refinery', 'biofuel_refinery exact name');
    check(STRUCTURES.biofuel_refinery.powerDraw === 170, 'biofuel_refinery powerDraw is 170');
    check(STRUCTURES.biofuel_refinery.requiresTech === 'electricity', 'biofuel_refinery requires electricity');
    check(
      STRUCTURES.biofuel_refinery.cost.steel === 45 &&
        STRUCTURES.biofuel_refinery.cost.wood === 10 &&
        STRUCTURES.biofuel_refinery.cost.component === 2,
      'biofuel_refinery cost { steel: 45, wood: 10, component: 2 }'
    );

    check(STRUCTURES.fabrication_bench.name === 'Fabrication Bench', 'fabrication_bench exact name');
    check(STRUCTURES.fabrication_bench.powerDraw === 250, 'fabrication_bench powerDraw is 250');
    check(STRUCTURES.fabrication_bench.requiresTech === 'armory', 'fabrication_bench requires armory');
    check(
      STRUCTURES.fabrication_bench.cost.steel === 70 &&
        STRUCTURES.fabrication_bench.cost.silver === 40 &&
        STRUCTURES.fabrication_bench.cost.component === 3,
      'fabrication_bench cost { steel: 70, silver: 40, component: 3 }'
    );

    // Real paid blueprint placement & tech gate checks
    const s = makeFixture(27110);
    s.resources.wood = 200;
    s.resources.steel = 300;
    s.resources.silver = 100;
    s.resources.component = 8;
    s.research.unlocked.electricity = false;
    s.research.unlocked.armory = false;

    check(
      !applyToolAtTile(s, 14, 14, { category: 'build', structure: 'nutrient_paste' }, true),
      'nutrient_paste blocked before electricity tech'
    );
    check(
      applyToolAtTile(s, 14, 14, { category: 'build', structure: 'butcher_table' }, true),
      'butcher_table builds without electricity tech'
    );
    check(s.resources.wood === 165 && s.resources.steel === 292, 'butcher_table spends exact 35 wood + 8 steel');

    s.research.unlocked.electricity = true;
    check(
      !applyToolAtTile(s, 16, 14, { category: 'build', structure: 'fabrication_bench' }, true),
      'fabrication_bench blocked before armory tech'
    );
    s.research.unlocked.armory = true;
    check(
      applyToolAtTile(s, 16, 14, { category: 'build', structure: 'fabrication_bench' }, true),
      'fabrication_bench builds once armory unlocked'
    );
    check(
      s.resources.steel === 222 && s.resources.silver === 60 && s.resources.component === 5,
      'fabrication_bench spends exact 70 steel + 40 silver + 3 components'
    );

    // ColonyIndex tracking, power demand & enclosed workshop classification
    const sIdx = makeFixture(27111);
    placeStructure(sIdx, 14, 14, 'butcher_table');
    placeStructure(sIdx, 15, 14, 'nutrient_paste');
    placeStructure(sIdx, 16, 14, 'brewery');
    placeStructure(sIdx, 17, 14, 'hydroponics_basin');
    placeStructure(sIdx, 18, 14, 'biofuel_refinery');
    placeStructure(sIdx, 19, 14, 'fabrication_bench');
    const idx = getColonyIndex(sIdx);
    check(idx.productionStationCount === 6, `ColonyIndex counts all 6 production stations (got ${idx.productionStationCount})`);
    check(idx.workshopCount === 6, `ColonyIndex tracks all 6 workshop tiles (got ${idx.workshopCount})`);
    for (const st of sixMachines) {
      check(idx.structureCounts[st] === 1, `ColonyIndex.structureCounts.${st} === 1`);
    }

    // Total demand = 200 + 70 + 170 + 250 = 690W (butcher_table & brewery add 0W!)
    const pwr = getColonyPower(sIdx);
    check(pwr.demand === 690, `Power grid sums exact electric machine demand 690W (got ${pwr.demand})`);

    // Enclosed room with fabrication_bench classifies as workshop and links with Tool Cabinet
    for (let x = 22; x <= 26; x++) {
      placeStructure(sIdx, x, 20, 'wood_wall');
      placeStructure(sIdx, x, 24, x === 24 ? 'door' : 'wood_wall');
    }
    for (let y = 21; y <= 23; y++) {
      placeStructure(sIdx, 22, y, 'wood_wall');
      placeStructure(sIdx, 26, y, 'wood_wall');
    }
    placeStructure(sIdx, 24, 22, 'fabrication_bench');
    placeStructure(sIdx, 23, 22, 'tool_cabinet');
    const room = getRoomAt(sIdx, 24, 22);
    check(room !== null && room.kind === 'workshop', `Enclosed room with fabrication_bench classifies as workshop (got ${room?.kind})`);
    const link = getWorkshopLinkBonus(sIdx, 24, 22);
    check(link.toolCabinetCount === 1 && link.workSpeedMultiplier === 1.12, 'Tool Cabinet links to Wave 27 machines (+12%)');
  }

  // =========================================================================
  // 3. Action 1: dispenseNutrientPasteMeal (4 raw_food -> 4 meals, 2x efficiency)
  // =========================================================================
  {
    const s = makeFixture(27120);
    s.resources.raw_food = 10;
    s.resources.meal = 2;

    // Missing machine
    const noMachine = dispenseNutrientPasteMeal(s);
    check(!noMachine.ok && noMachine.mealsProduced === 0, 'Paste fails when no nutrient_paste built');
    check(s.resources.raw_food === 10 && s.resources.meal === 2, 'Failed paste mutates zero resources');

    // Unpowered machine
    placeStructure(s, 15, 15, 'nutrient_paste');
    const unpowered = dispenseNutrientPasteMeal(s);
    check(!unpowered.ok && unpowered.mealsProduced === 0, 'Paste fails when unpowered');
    check(s.resources.raw_food === 10 && s.resources.meal === 2, 'Unpowered paste mutates zero resources');

    // Powered & operational -> 4 raw_food -> 4 meals
    placeStructure(s, 12, 12, 'solar_panel');
    s.hour = 12;
    const okRes = dispenseNutrientPasteMeal(s);
    check(okRes.ok && okRes.mealsProduced === 4, `Powered paste produces 4 meals (got ${okRes.mealsProduced})`);
    check(s.resources.raw_food === 6, `Paste deducted exact 4 raw_food (10 -> ${s.resources.raw_food})`);
    check(s.resources.meal === 6, `Paste added exact 4 meals (2 -> ${s.resources.meal})`);
    check(isCleanEnglish(okRes.reason), 'Paste success reason is clean English');

    // Broken down machine rejects
    check(triggerMachineBreakdown(s, 15, 15), 'nutrient_paste can break down');
    const broken = dispenseNutrientPasteMeal(s);
    check(!broken.ok && broken.mealsProduced === 0, 'Broken nutrient_paste refuses dispensing');
    check(s.resources.raw_food === 6 && s.resources.meal === 6, 'Broken paste mutates zero resources');

    // Repair with 1 real Component -> works again, then rejects insufficient raw_food < 4
    s.resources.component = 1;
    check(repairBrokenMachine(s, 15, 15), 'Repaired nutrient_paste with 1 Component');
    s.resources.raw_food = 3;
    const lowRaw = dispenseNutrientPasteMeal(s);
    check(!lowRaw.ok && lowRaw.mealsProduced === 0, 'Paste rejects raw_food < 4');
    check(s.resources.raw_food === 3 && s.resources.meal === 6, 'Insufficient stock paste mutates zero resources');
  }

  // =========================================================================
  // 4. Action 2: brewFrontierAleAtBrewery (non-electric, bounded cooldown, no spam)
  // =========================================================================
  {
    const s = makeFixture(27130);
    s.resources.raw_food = 20;
    s.resources.wood = 20;
    s.resources.silver = 50;

    const noBrewery = brewFrontierAleAtBrewery(s);
    check(!noBrewery.ok && noBrewery.silverGained === 0 && noBrewery.moodBoosted === 0, 'Brew fails without brewery');

    // Brewery is non-electric -> works even WITHOUT solar panel!
    placeStructure(s, 16, 15, 'brewery');
    check(!getColonyPower(s).powered, 'Colony has no grid power');

    const okBrew = brewFrontierAleAtBrewery(s);
    check(okBrew.ok && okBrew.silverGained === 28, `Brew succeeds unpowered (+28 Silver, got ${okBrew.silverGained})`);
    check(okBrew.moodBoosted === s.pawns.length, `Brew boosts all ${s.pawns.length} alive camp colonists`);
    check(s.resources.raw_food === 16 && s.resources.wood === 18, 'Brew deducts exact 4 raw_food + 2 wood');
    check(s.resources.silver === 78, `Silver credited exactly +28 (50 -> ${s.resources.silver})`);
    for (const p of s.pawns) {
      const thought = p.thoughts.find((t) => t.id === 'enjoyed_frontier_ale');
      check(
        Boolean(thought && thought.label === 'Enjoyed Frontier Ale' && thought.moodDelta === 4),
        `${p.name} received +4 "Enjoyed Frontier Ale" thought`
      );
    }

    // Immediate second call blocked by bounded cooldown (ZERO infinite mood/silver exploit!)
    const spamBrew = brewFrontierAleAtBrewery(s);
    check(!spamBrew.ok && spamBrew.silverGained === 0 && spamBrew.moodBoosted === 0, 'Immediate repeat brew blocked by cooldown');
    check(
      s.resources.raw_food === 16 && s.resources.wood === 18 && s.resources.silver === 78,
      'Cooldown-blocked brew mutates zero resources or Silver'
    );

    // Advance time past cooldown -> succeeds again and thought does NOT stack beyond 1 entry (+4)
    s.gameTime += ALE_BREW_COOLDOWN_SEC + 1;
    const secondBrew = brewFrontierAleAtBrewery(s);
    check(secondBrew.ok && secondBrew.silverGained === 28, 'Brew succeeds cleanly after cooldown');
    check(s.resources.silver === 106, 'Second brew grants +28 Silver');
    for (const p of s.pawns) {
      const aleThoughts = p.thoughts.filter((t) => t.id === 'enjoyed_frontier_ale');
      check(aleThoughts.length === 1 && aleThoughts[0].moodDelta === 4, 'Frontier Ale thought never stacks past +4');
    }

    // Insufficient stock check after cooldown
    s.gameTime += ALE_BREW_COOLDOWN_SEC + 1;
    s.resources.wood = 1;
    const lowWood = brewFrontierAleAtBrewery(s);
    check(!lowWood.ok && lowWood.silverGained === 0, 'Brew rejects wood < 2');
    check(s.resources.raw_food === 12 && s.resources.wood === 1 && s.resources.silver === 106, 'Failed brew spends nothing');
  }

  // =========================================================================
  // 5. Action 3: craftChemfuelAtRefinery (12 wood or 10 raw_food -> 8 chemfuel)
  // =========================================================================
  {
    const s = makeFixture(27140);
    s.resources.wood = 20;
    s.resources.raw_food = 15;
    s.resources.chemfuel = 0;

    check(!craftChemfuelAtRefinery(s, 'wood').ok, 'Refinery fails without biofuel_refinery');

    placeStructure(s, 17, 15, 'biofuel_refinery');
    check(!craftChemfuelAtRefinery(s, 'wood').ok, 'Refinery fails when unpowered');

    placeStructure(s, 12, 12, 'solar_panel');
    s.hour = 12;

    const woodCraft = craftChemfuelAtRefinery(s, 'wood');
    check(woodCraft.ok && woodCraft.chemfuelProduced === 8, 'Refinery wood batch produces 8 Chemfuel');
    check(s.resources.wood === 8 && s.resources.chemfuel === 8, 'Refinery spent 12 wood -> +8 chemfuel');

    const foodCraft = craftChemfuelAtRefinery(s, 'raw_food');
    check(foodCraft.ok && foodCraft.chemfuelProduced === 8, 'Refinery raw_food batch produces 8 Chemfuel');
    check(s.resources.raw_food === 5 && s.resources.chemfuel === 16, 'Refinery spent 10 raw_food -> +8 chemfuel');

    // Insufficient feedstock gates
    check(!craftChemfuelAtRefinery(s, 'wood').ok, 'Refinery rejects wood < 12');
    check(!craftChemfuelAtRefinery(s, 'raw_food').ok, 'Refinery rejects raw_food < 10');
    check(s.resources.wood === 8 && s.resources.raw_food === 5 && s.resources.chemfuel === 16, 'Rejected refine mutates nothing');

    // Broken down refinery refuses crafting
    s.resources.wood = 40;
    check(triggerMachineBreakdown(s, 17, 15), 'biofuel_refinery can break down');
    check(!craftChemfuelAtRefinery(s, 'wood').ok, 'Broken biofuel_refinery refuses refining');
    check(s.resources.wood === 40 && s.resources.chemfuel === 16, 'Broken refine mutates nothing');
  }

  // =========================================================================
  // 6. Action 4: fabricateComponentAtBench (10 steel -> 1 component, ZERO craft-sell arbitrage!)
  // =========================================================================
  {
    const s = makeFixture(27150);
    s.resources.steel = 25;
    s.resources.component = 1;

    check(!fabricateComponentAtBench(s).ok, 'Fabrication fails without fabrication_bench');
    placeStructure(s, 18, 15, 'fabrication_bench');
    check(!fabricateComponentAtBench(s).ok, 'Fabrication fails when unpowered');

    placeStructure(s, 12, 12, 'solar_panel');
    s.hour = 12;

    const fab1 = fabricateComponentAtBench(s);
    check(fab1.ok && fab1.componentsProduced === 1, 'Fabrication produces 1 Component');
    check(s.resources.steel === 15 && s.resources.component === 2, 'Fabrication spent 10 Steel -> +1 Component');

    // Broken fabrication bench refuses
    check(triggerMachineBreakdown(s, 18, 15), 'fabrication_bench can break down');
    check(!fabricateComponentAtBench(s).ok, 'Broken fabrication_bench refuses fabricating');
    check(s.resources.steel === 15 && s.resources.component === 2, 'Broken fabrication mutates nothing');

    // Repair and verify steel < 10 gate
    check(repairBrokenMachine(s, 18, 15), 'Repaired fabrication_bench with 1 Component');
    s.resources.steel = 9;
    check(!fabricateComponentAtBench(s).ok, 'Fabrication rejects steel < 10');
    check(s.resources.steel === 9, 'Rejected fabrication mutates zero steel');

    // STRICT ZERO CRAFT-SELL ARBITRAGE PROOF:
    // Buying 10 Steel MUST cost strictly MORE Silver than selling 1 fabricated Component across mults!
    const buySteel = TRADE_OFFERS.find((o) => o.id === 'buy_steel')!;
    const sellComp = TRADE_OFFERS.find((o) => o.id === 'sell_components')!;
    for (const mult of [0.82, 1.0, 1.25]) {
      const steelBuyEff = getOfferEffectivePrice(buySteel, { steel: mult });
      const compSellEff = getOfferEffectivePrice(sellComp, { component: mult });
      const cost10Steel = 10 * steelBuyEff.unitPrice;
      const rev1Comp = compSellEff.unitPrice;
      check(
        cost10Steel > rev1Comp,
        `Zero craft-sell arbitrage at mult=${mult}: 10 Steel buy (${cost10Steel.toFixed(2)} Ag) > 1 Component sell (${rev1Comp.toFixed(2)} Ag)`
      );
    }

    // Live buy_steel -> fabricateComponentAtBench -> sell_components loop proof (70 steel = 2x35 -> 7 comp -> sell 3x2 + 1 residual value < spent)
    const sLoop = makeFixture(27151);
    placeStructure(sLoop, 12, 12, 'solar_panel');
    placeStructure(sLoop, 18, 15, 'fabrication_bench');
    sLoop.hour = 12;
    sLoop.marketMultipliers = { steel: 1.0, component: 1.0 };
    sLoop.resources.silver = 1000;
    sLoop.resources.steel = 0;
    sLoop.resources.component = 0;
    sLoop.trader = {
      available: true,
      leavesAt: sLoop.gameTime + 999,
      name: 'Frontier Industrial Caravan',
      factionId: 'starfarer_guild',
      stock: { ...DEFAULT_TRADER_STOCK, steel: 140 },
      traderSilver: 2000,
      visitId: 'fab_arb_proof',
    };
    const startAg = sLoop.resources.silver;
    // Buy 2 * 35 = 70 Steel (176 Ag), fabricate 7 Components (or buy 2 * 35 = 70 -> 7 comp; do 2 cycles: 140 steel -> 14 comp -> sell 7*2 = 14 comp!)
    for (let i = 0; i < 4; i++) check(executeTrade(sLoop, 'buy_steel'), `buy_steel #${i + 1}`);
    check(sLoop.resources.steel === 140, 'Bought 140 Steel');
    for (let i = 0; i < 14; i++) check(fabricateComponentAtBench(sLoop).ok, `fabricate #${i + 1}`);
    check(sLoop.resources.steel === 0 && sLoop.resources.component === 14, 'Fabricated 14 Components from 140 Steel');
    for (let i = 0; i < 7; i++) check(executeTrade(sLoop, 'sell_components'), `sell_components #${i + 1}`);
    check(sLoop.resources.component === 0, 'Sold all 14 fabricated Components');
    check(
      sLoop.resources.silver < startAg,
      `Live buy_steel -> fabricate -> sell_components loop is strictly negative (${sLoop.resources.silver - startAg} Ag)`
    );
  }

  // =========================================================================
  // 7. Hydroponics Basin Powered Year-Round Yield (Winter/Tundra/Desert)
  // =========================================================================
  {
    const s = makeFixture(27160, 'tundra');
    s.season = 'winter';
    s.weather = { type: 'cold_snap', endsAt: 1e6 };
    s.day = 1; // avoid random breakdown during harvest probe
    s.gameTime = 0; // 07:30 AM (0..55s stays 100% within 06:00-19:00 daytime solar!)
    s.hour = 7.5;
    s.resources.raw_food = 10;

    // 0 basins -> 0 yield
    check(getHydroponicsYieldPerDay(s) === 0, '0 basins => 0 hydroponics yield/day');

    // 2 basins unpowered -> 0 yield & 0 harvest
    placeStructure(s, 15, 16, 'hydroponics_basin');
    placeStructure(s, 16, 16, 'hydroponics_basin');
    check(getHydroponicsYieldPerDay(s) === 0, 'Unpowered hydroponics basins yield 0/day');
    check(stepHydroponicsBasins(s, SECONDS_PER_DAY) === 0, 'Unpowered hydroponics produces 0 raw_food');
    check(s.resources.raw_food === 10, 'Unpowered hydroponics adds 0 raw_food');

    // Add solar panel -> powered even in freezing Winter Tundra Cold Snap!
    placeStructure(s, 12, 12, 'solar_panel');
    const expectedYield = 2 * HYDROPONICS_RAW_FOOD_PER_BASIN_DAY;
    check(
      getHydroponicsYieldPerDay(s) === expectedYield,
      `2 powered basins in Winter Tundra yield ${expectedYield}/day (got ${getHydroponicsYieldPerDay(s)})`
    );

    // Periodic harvest through real stepSimulation (500 * 0.1s = 50s daytime -> +3 raw_food at 8/120s)
    for (let i = 0; i < 500; i++) {
      stepSimulation(s, 0.1);
    }
    check(
      s.resources.raw_food >= 13,
      `Powered hydroponics harvested real raw_food in Winter Tundra (10 -> ${s.resources.raw_food})`
    );

    // Solar flare cuts power -> yield drops to 0 immediately
    s.weather = { type: 'solar_flare', endsAt: 1e6 };
    check(getHydroponicsYieldPerDay(s) === 0, 'Solar flare drops hydroponics yield to 0');
    s.weather = { type: 'cold_snap', endsAt: 1e6 };

    // Breakdown on 1 basin halves yield; breakdown on both drops to 0
    check(triggerMachineBreakdown(s, 15, 16), 'Hydroponics basin #1 can break down');
    check(
      getHydroponicsYieldPerDay(s) === HYDROPONICS_RAW_FOOD_PER_BASIN_DAY,
      '1 broken + 1 operational basin yields single-basin rate'
    );
    check(triggerMachineBreakdown(s, 16, 16), 'Hydroponics basin #2 can break down');
    check(getHydroponicsYieldPerDay(s) === 0, 'All broken hydroponics basins yield 0');

    // Desert biome & upper cap check
    const sDesert = makeFixture(27161, 'desert');
    sDesert.season = 'summer';
    sDesert.weather = { type: 'heatwave', endsAt: 1e6 };
    sDesert.hour = 12;
    for (let i = 0; i < 6; i++) placeStructure(sDesert, 10 + i, 10, 'solar_panel');
    for (let i = 0; i < 16; i++) placeStructure(sDesert, 12 + i, 16, 'hydroponics_basin');
    check(
      getHydroponicsYieldPerDay(sDesert) === MAX_HYDROPONICS_YIELD_PER_DAY,
      `Hydroponics daily yield capped at ${MAX_HYDROPONICS_YIELD_PER_DAY} in Desert Heatwave`
    );
  }

  // =========================================================================
  // 8. Butcher Table +25% Wildlife Hunt Bonus (Pure + Live End-to-End Hunt)
  // =========================================================================
  {
    const sNoButcher = makeFixture(27170);
    const sWithButcher = makeFixture(27170);
    placeStructure(sWithButcher, 14, 15, 'butcher_table');

    check(!hasOperationalButcherTable(sNoButcher), 'hasOperationalButcherTable false without table');
    check(hasOperationalButcherTable(sWithButcher), 'hasOperationalButcherTable true with table');
    check(getButcherWildlifeYield(sNoButcher, 10) === 10, 'Without butcher_table: base 10 -> 10');
    check(getButcherWildlifeYield(sWithButcher, 10) === 13, 'With butcher_table: base 10 -> 13 (+25% rounded)');
    check(getButcherWildlifeYield(sWithButcher, 8) === 10, 'With butcher_table: base 8 -> 10 (exact +25%)');
    check(getButcherWildlifeYield(sWithButcher, 12) === 15, 'With butcher_table: base 12 -> 15 (exact +25%)');

    // Live end-to-end drafted wildlife hunt comparison from identical seed
    const runHuntProbe = (s: GameState): number => {
      s.resources.raw_food = 0;
      const hunter = s.pawns[0];
      hunter.x = 18.5;
      hunter.y = 18.5;
      hunter.weapon = 'charge_rifle';
      hunter.skills.shooting = 18;
      hunter.drafted = true;
      hunter.attackCooldown = 0;
      const deer = makeWildlifePrey('deer_probe', 19.6, 18.5);
      s.pawns.push(deer);
      hunter.draftAttackId = deer.id;
      for (let i = 0; i < 60 && !deer.dead; i++) {
        stepSimulation(s, 1 / 30);
      }
      check(deer.dead && s.stats.animalsHunted >= 1, 'Live hunt probe felled wildlife deer');
      return s.resources.raw_food;
    };

    const rawNoButcher = runHuntProbe(sNoButcher);
    const rawWithButcher = runHuntProbe(sWithButcher);
    check(
      rawNoButcher === 10 && rawWithButcher === 13,
      `Live wildlife hunt yielded 10 raw_food without Butcher Table and 13 with Butcher Table (got ${rawNoButcher} vs ${rawWithButcher})`
    );
  }

  // =========================================================================
  // 9. Authentic Electric-Only Breakdown Rule for All 6 Wave 27 Machines
  // =========================================================================
  {
    const electricW27: StructureType[] = [
      'nutrient_paste',
      'hydroponics_basin',
      'biofuel_refinery',
      'fabrication_bench',
    ];
    for (const et of electricW27) {
      check(isElectricMachineStructure(et), `isElectricMachineStructure('${et}') === true`);
    }

    const nonElectricW27: StructureType[] = ['butcher_table', 'brewery'];
    for (const nt of nonElectricW27) {
      check(!isElectricMachineStructure(nt), `isElectricMachineStructure('${nt}') === false`);
    }

    const s = makeFixture(27180);
    s.day = 10;
    s.gameTime = SECONDS_PER_DAY * 10;
    placeStructure(s, 12, 12, 'solar_panel');
    placeStructure(s, 14, 14, 'butcher_table');
    placeStructure(s, 15, 14, 'brewery');

    check(!triggerMachineBreakdown(s, 14, 14), 'triggerMachineBreakdown refuses non-electric butcher_table');
    check(!triggerMachineBreakdown(s, 15, 14), 'triggerMachineBreakdown refuses non-electric brewery');
    check(!s.tiles[14][14].structure?.brokenDown, 'butcher_table NEVER breaks down');
    check(!s.tiles[14][15].structure?.brokenDown, 'brewery NEVER breaks down');

    let manualBroke = false;
    runWithClock({ rng: 27180, sequence: 0, remainder: 0 }, () => {
      for (let i = 0; i < 400; i++) {
        s.gameTime += 10;
        if (stepElectricBreakdowns(s, 10)) manualBroke = true;
      }
    });
    check(!manualBroke, 'stepElectricBreakdowns NEVER breaks butcher_table or brewery even on day 10+');
  }

  // =========================================================================
  // 10. < 120 KB Save Round-Trip Preserving Chemfuel & All 6 New Machines
  // =========================================================================
  {
    const s = makeFixture(27190);
    s.resources.chemfuel = 24;
    s.resources.component = 5;
    s.lastAleBrewAt = s.gameTime;
    s.hydroponicsProgress = 0.5;
    placeStructure(s, 14, 14, 'butcher_table');
    placeStructure(s, 15, 14, 'nutrient_paste');
    placeStructure(s, 16, 14, 'brewery');
    placeStructure(s, 17, 14, 'hydroponics_basin');
    placeStructure(s, 18, 14, 'biofuel_refinery');
    placeStructure(s, 19, 14, 'fabrication_bench');
    check(triggerMachineBreakdown(s, 18, 14), 'Break biofuel_refinery before save');

    const json = exportCurrentProgress(s);
    const bytes = new TextEncoder().encode(json).length;
    check(bytes < 120 * 1024, `Save payload stays < 120 KB (got ${(bytes / 1024).toFixed(1)} KB)`);

    const parsed = JSON.parse(json);
    const tiles = decodeTiles(parsed.encodedTiles);
    const loaded = migrateGameState({ ...parsed, tiles } as GameState);
    check(loaded.resources.chemfuel === 24, `Round-trip preserved chemfuel=24 (got ${loaded.resources.chemfuel})`);
    check(loaded.resources.component === 5, `Round-trip preserved component=5 (got ${loaded.resources.component})`);
    check(loaded.tiles[14][14].structure?.type === 'butcher_table', 'Round-trip preserved butcher_table');
    check(loaded.tiles[14][15].structure?.type === 'nutrient_paste', 'Round-trip preserved nutrient_paste');
    check(loaded.tiles[14][16].structure?.type === 'brewery', 'Round-trip preserved brewery');
    check(loaded.tiles[14][17].structure?.type === 'hydroponics_basin', 'Round-trip preserved hydroponics_basin');
    check(loaded.tiles[14][18].structure?.type === 'biofuel_refinery', 'Round-trip preserved biofuel_refinery');
    check(loaded.tiles[14][18].structure?.brokenDown === true, 'Round-trip preserved biofuel_refinery brokenDown=true');
    check(loaded.tiles[14][19].structure?.type === 'fabrication_bench', 'Round-trip preserved fabrication_bench');
  }

  return {
    assertions,
    detail: `${assertions} assertions passed (chemfuel zero-arbitrage trade, 6 Wave 27 machines, Paste/Brewery/Refinery/Fabrication atomic paid actions & zero craft-sell arbitrage, Winter Tundra powered hydroponics, Butcher +25% live hunt bonus, non-electric zero-breakdown rule, <120KB round-trip)`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave27ProductionMachinesII')) {
  const res = runWave27ProductionMachinesIITests();
  console.log(`PASS [wave27ProductionMachinesII]: ${res.detail}`);
}
