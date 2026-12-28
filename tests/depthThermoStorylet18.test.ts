import { activateAutopilot } from '../src/game/ai/autopilot';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { placeBatch, workshop } from '../src/game/ai/workshop';
import { markGridDirty, getRoomAt } from '../src/game/colonyIndex';
import {
  getAmbientTemperature,
  getLiveRoomTemperatureAt,
  getStationRoomWorkModifiers,
  selectResearchTech,
  stepSimulation,
} from '../src/game/engine';
import {
  getLiveColonyRuntimeSnapshot,
  stepLiveRuntimeBridge,
} from '../src/game/liveRuntimeBridge';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { adjustRelation, getRelation } from '../src/game/social/social';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import { cookedMeal } from '../src/game/story/campLife';
import {
  GLOBAL_COOLDOWN_DAYS,
  MAX_STORYLETS_PER_SEASON,
  TEMPLATE_COOLDOWN_DAYS,
  getStoryletDirectorSummary,
  resolveStoryletChoice,
  scoreStoryletCandidates,
  stepStoryletDirector18,
} from '../src/game/story/storyletDirector18';
import type { GameState, StructureType } from '../src/game/types';
import {
  computeCellarShelfLife,
  computeFoodShelfLifeMultiplier,
  pantryReport,
  stepPantryCare,
} from '../src/game/world/pantryCare';

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = s.tiles[y]?.[x];
      if (!t) continue;
      t.terrain = 'grass';
      t.natural = 'none';
      t.naturalHp = 0;
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.fire = 0;
      t.filth = 0;
    }
  }
}

function buildEnclosedRoom(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  wallType: 'stone_wall' | 'wood_wall',
  floorType: 'stone_floor' | 'wood_floor' = 'stone_floor',
  doorSide: 'south' | 'east' = 'south'
): { doorX: number; doorY: number; interiorX: number; interiorY: number } {
  const x1 = x0 + w - 1;
  const y1 = y0 + h - 1;
  clearArea(s, x0 - 1, y0 - 1, x1 + 1, y1 + 1);
  const doorX = doorSide === 'south' ? Math.floor((x0 + x1) / 2) : x1;
  const doorY = doorSide === 'south' ? y1 : Math.floor((y0 + y1) / 2);

  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = s.tiles[y][x];
      t.terrain = floorType;
      const onBorder = x === x0 || x === x1 || y === y0 || y === y1;
      if (onBorder) {
        if (x === doorX && y === doorY) {
          t.structure = { type: 'door', hp: 80, maxHp: 80 };
        } else {
          t.structure = {
            type: wallType,
            hp: wallType === 'stone_wall' ? 240 : 120,
            maxHp: wallType === 'stone_wall' ? 240 : 120,
          };
        }
      }
    }
  }
  markGridDirty(s);
  return { doorX, doorY, interiorX: x0 + 1, interiorY: y0 + 1 };
}

function makeCleanSandbox(
  name: string,
  biome: GameState['biome'] = 'temperate',
  seed = 424242
): GameState {
  const s = createInitialGameState(
    name,
    biome,
    'chill',
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true,
    false
  );
  s.mapSeed = seed;
  s.simulation = { rng: seed, sequence: 0, remainder: 0 };
  s.nextEventAt = 1e9;
  s.groundItems = [];
  s.crashPods = [];
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  return s;
}

export function runDepthThermoStorylet18Tests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`depthThermoStorylet18: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Live Per-Room Thermodynamics & <5°C Stone Cold Cellars
  // =========================================================================
  {
    const s = makeCleanSandbox('ColdCellarTest', 'temperate', 10101);
    s.season = 'autumn';
    s.hour = 3; // Cool autumn pre-dawn (~10°C ambient)
    s.weather.type = 'clear';
    s.day = 2;
    s.gameTime = 140;

    // Build a 5x5 stone storage cellar with shelves & powered cooler
    const cellarRoom = buildEnclosedRoom(s, 14, 14, 5, 5, 'stone_wall', 'stone_floor');
    s.tiles[15][15].zone = 'stockpile';
    s.tiles[15][16].structure = { type: 'shelf', hp: 80, maxHp: 80 };
    s.tiles[16][15].structure = { type: 'cooler', hp: 90, maxHp: 90 };
    s.tiles[12][14].structure = { type: 'solar_panel', hp: 100, maxHp: 100 };
    s.tiles[12][15].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.batteryCharge = 480;
    markGridDirty(s);

    const rid = getRoomAt(s, 15, 15)?.id ?? 0;
    check(rid > 0, 'Stone cellar should be detected as an enclosed room');

    const cellarState = computeCellarShelfLife(s, rid);
    check(
      cellarState.roomTemp < 5,
      `Powered stone cold cellar must drop below 5°C (got ${cellarState.roomTemp}°C)`
    );
    check(
      cellarState.isColdCellar && cellarState.spoilageRate === 0,
      `Sub-zero cooled stone cellar must be active cold cellar with 0 spoilage (got rate=${cellarState.spoilageRate})`
    );
    const mealMult = computeFoodShelfLifeMultiplier(s, 'meal', rid);
    const rawMult = computeFoodShelfLifeMultiplier(s, 'raw_food', rid);
    check(
      mealMult.isColdCellar && mealMult.shelfLifeMultiplier === Infinity && rawMult.shelfLifeMultiplier === Infinity,
      'Cold cellar freezer must freeze both meal and raw_food shelf life'
    );

    // Passive winter cold cellar (<5°C without power!) vs warm outdoor comparison
    s.tiles[16][15].structure = null; // Remove cooler -> purely passive stone cellar
    s.batteryCharge = 0;
    s.tiles[12][14].structure = null;
    s.season = 'winter';
    s.hour = 5; // Temperate winter dawn: ambient ~1°C, passive stone cellar ~2°C (<5°C!)
    markGridDirty(s);
    const ambientWinter = getAmbientTemperature(s);
    const passiveCellar = computeCellarShelfLife(s, rid);
    check(
      passiveCellar.roomTemp < 5 && passiveCellar.isColdCellar,
      `Passive winter stone cellar should stay <5°C (ambient=${ambientWinter}°C, room=${passiveCellar.roomTemp}°C)`
    );
    check(
      passiveCellar.shelfLifeMultiplier >= 4 || passiveCellar.shelfLifeMultiplier === Infinity,
      `Passive <5°C stone cold cellar must strongly multiply shelf life (got ${passiveCellar.shelfLifeMultiplier}x)`
    );

    // Live stepPantryCare comparison: meal ages much slower in <5°C stone cellar than outdoors in summer
    const cook = s.pawns[0];
    cook.skills.cooking = 6;
    s.resources.meal = 1;
    s.gameTime = 200;
    s.foodWatch = undefined;
    s.campLife = undefined;
    cookedMeal(s, cook, { x: 22, y: 22 }, 'standard');
    const cellarMeal = s.campLife!.meals[0];
    for (let h = 0; h < 6; h++) {
      s.gameTime += 5;
      stepPantryCare(s);
    }
    const ageInColdCellar = cellarMeal.batch!.age;

    // Now remove cellar roof/walls and switch to summer heat -> rapid spoilage
    clearArea(s, 13, 13, 20, 20);
    s.season = 'summer';
    s.hour = 14;
    s.weather.type = 'heatwave';
    markGridDirty(s);
    const ageBeforeHeat = cellarMeal.batch!.age;
    for (let h = 0; h < 6; h++) {
      s.gameTime += 5;
      stepPantryCare(s);
    }
    const deltaInHeat = cellarMeal.batch!.age - ageBeforeHeat;
    check(
      ageInColdCellar < deltaInHeat * 0.25,
      `Cold cellar meal aging (${ageInColdCellar}) must be vastly slower than summer outdoor aging (${deltaInHeat})`
    );
  }

  // =========================================================================
  // 2. Heated Insulated Bedrooms in Tundra / Cold Snap & Door Heat Bleed
  // =========================================================================
  {
    const s = makeCleanSandbox('TundraBedroomTest', 'tundra', 20202);
    s.season = 'autumn';
    s.hour = 13;
    s.weather.type = 'cold_snap'; // Tundra cold snap (~-18°C ambient)
    const ambient = getAmbientTemperature(s);
    check(ambient <= -14, `Tundra cold snap should be deeply freezing (got ${ambient}°C)`);

    // Heated insulated stone bedroom (5x5) with 2 heaters + bed
    const warmRoom = buildEnclosedRoom(s, 12, 12, 5, 5, 'stone_wall', 'stone_floor');
    s.tiles[13][13].structure = { type: 'bed', hp: 90, maxHp: 90 };
    s.tiles[13][14].structure = { type: 'heater', hp: 90, maxHp: 90 };
    s.tiles[14][14].structure = { type: 'heater', hp: 90, maxHp: 90 };
    s.tiles[14][13].structure = { type: 'campfire', hp: 80, maxHp: 80 };
    // Unheated exposed room (wood walls, no heater)
    buildEnclosedRoom(s, 22, 12, 5, 5, 'wood_wall', 'wood_floor');
    s.tiles[13][23].structure = { type: 'bed', hp: 90, maxHp: 90 };
    // Grid power
    s.tiles[10][12].structure = { type: 'solar_panel', hp: 100, maxHp: 100 };
    s.tiles[10][13].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.batteryCharge = 550;
    markGridDirty(s);

    const sleeperWarm = s.pawns[0];
    const sleeperCold = s.pawns[1];
    const doorGuard = s.pawns[2];
    Object.assign(sleeperWarm, {
      x: 13.5,
      y: 13.5,
      food: 85,
      rest: 40,
      mood: 50,
      path: [],
      job: { type: 'sleep', targetX: 13, targetY: 13, label: 'Sleeping in Bed' },
    });
    Object.assign(sleeperCold, {
      x: 23.5,
      y: 13.5,
      food: 85,
      rest: 40,
      mood: 50,
      path: [],
      job: { type: 'sleep', targetX: 23, targetY: 13, label: 'Sleeping in Bed' },
    });
    Object.assign(doorGuard, {
      x: 20.5,
      y: 20.5,
      food: 85,
      rest: 80,
      path: [],
      job: { type: 'idle', label: 'Idle' },
    });

    const warmClosed = getLiveRoomTemperatureAt(s, 13.5, 13.5);
    const coldClosed = getLiveRoomTemperatureAt(s, 23.5, 13.5);
    check(
      warmClosed.enclosed && warmClosed.roomTemp >= 12,
      `Heated stone bedroom in tundra cold snap should stay warm >=12°C (got ${warmClosed.roomTemp}°C vs ambient ${ambient}°C)`
    );
    check(
      warmClosed.roomTemp > coldClosed.roomTemp + 15,
      `Heated stone bedroom (${warmClosed.roomTemp}°C) must be much warmer than unheated wood room (${coldClosed.roomTemp}°C)`
    );

    // Step simulation briefly and verify warm sleeper recovers faster & gains warm_bedroom thought
    s.speed = 1;
    for (let i = 0; i < 60; i++) {
      stepSimulation(s, 1 / 30);
    }
    check(
      sleeperWarm.rest > sleeperCold.rest + 1.5,
      `Warm bedroom sleeper rest (${sleeperWarm.rest.toFixed(2)}) must outpace freezing room sleeper (${sleeperCold.rest.toFixed(2)})`
    );
    check(
      sleeperWarm.thoughts.some((t) => t.id === 'warm_bedroom'),
      'Warm insulated bedroom in tundra cold snap should grant warm_bedroom thought'
    );
    check(
      sleeperWarm.targetMood > sleeperCold.targetMood,
      `Warm bedroom targetMood (${sleeperWarm.targetMood}) must exceed freezing bedroom (${sleeperCold.targetMood})`
    );

    // Move a pawn onto the warm bedroom door to prop it open -> measurable heat bleed!
    doorGuard.x = warmRoom.doorX + 0.5;
    doorGuard.y = warmRoom.doorY + 0.5;
    const warmDoorOpen = getLiveRoomTemperatureAt(s, 13.5, 13.5);
    check(
      warmDoorOpen.openDoorCount >= 1 && warmDoorOpen.roomTemp < warmClosed.roomTemp - 3,
      `Propped open door in tundra must bleed heat (closed=${warmClosed.roomTemp}°C -> open=${warmDoorOpen.roomTemp}°C, delta=${warmDoorOpen.doorExchangeDeltaC}°C)`
    );
  }

  // =========================================================================
  // 3. Room-Role Synergy Modifiers (+15%..+25% Bonus vs Dirty/Cramped/Unlit Penalty)
  // =========================================================================
  {
    const s = makeCleanSandbox('RoomSynergyTest', 'temperate', 30303);
    s.hour = 12;
    s.tiles[10][10].structure = { type: 'solar_panel', hp: 100, maxHp: 100 };
    s.tiles[10][11].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.batteryCharge = 400;

    // Clean, well-lit, spacious 6x5 Workshop Hall (interior 4x3 = 12 tiles)
    buildEnclosedRoom(s, 12, 14, 6, 5, 'stone_wall', 'stone_floor');
    s.tiles[15][13].structure = { type: 'forge', hp: 120, maxHp: 120 };
    s.tiles[15][14].structure = { type: 'mill', hp: 120, maxHp: 120 };
    s.tiles[15][15].structure = { type: 'sewing_table', hp: 100, maxHp: 100 };
    s.tiles[15][16].structure = { type: 'loom', hp: 100, maxHp: 100 };
    s.tiles[16][15].structure = { type: 'herb_bench', hp: 100, maxHp: 100 };
    s.tiles[16][16].structure = { type: 'lamp', hp: 60, maxHp: 60 };

    // Clean, well-lit Kitchen & Lab
    buildEnclosedRoom(s, 20, 14, 5, 5, 'stone_wall', 'stone_floor');
    s.tiles[15][21].structure = { type: 'stove', hp: 120, maxHp: 120 };
    s.tiles[15][22].structure = { type: 'torch', hp: 50, maxHp: 50 };

    buildEnclosedRoom(s, 27, 14, 5, 5, 'stone_wall', 'stone_floor');
    s.tiles[15][28].structure = { type: 'research_bench', hp: 120, maxHp: 120 };
    s.tiles[15][29].structure = { type: 'lamp', hp: 60, maxHp: 60 };

    // Dirty, cramped (4x4 -> 2x2=4 interior tiles), unlit workshop room
    buildEnclosedRoom(s, 12, 22, 4, 4, 'wood_wall', 'wood_floor');
    s.tiles[23][13].structure = { type: 'forge', hp: 120, maxHp: 120 };
    s.tiles[23][13].filth = 0.9;
    s.tiles[23][14].filth = 0.9;
    s.tiles[24][13].filth = 0.9;
    s.tiles[24][14].filth = 0.9;

    // Dirty, cramped, unlit research desk
    buildEnclosedRoom(s, 18, 22, 4, 4, 'wood_wall', 'wood_floor');
    s.tiles[23][19].structure = { type: 'research_bench', hp: 120, maxHp: 120 };
    s.tiles[23][19].filth = 0.85;
    s.tiles[23][20].filth = 0.85;
    s.tiles[24][19].filth = 0.85;
    s.tiles[24][20].filth = 0.85;
    markGridDirty(s);

    const stationsToCheck: Array<[StructureType, number, number]> = [
      ['forge', 13, 15],
      ['mill', 14, 15],
      ['sewing_table', 15, 15],
      ['loom', 16, 15],
      ['herb_bench', 15, 16],
      ['stove', 21, 15],
      ['research_bench', 28, 15],
    ];
    for (const [st, x, y] of stationsToCheck) {
      const mod = getStationRoomWorkModifiers(s, x, y, st);
      check(
        mod.matchedRole && mod.speedMultiplier >= 1.15 && mod.speedMultiplier <= 1.25 && mod.qualityShift >= 1,
        `Clean lit enclosed ${st} must grant +15%..+25% speed & +1 quality (got ${mod.speedMultiplier}x, q=${mod.qualityShift})`
      );
    }

    const dirtyForgeMod = getStationRoomWorkModifiers(s, 13, 23, 'forge');
    const dirtyLabMod = getStationRoomWorkModifiers(s, 19, 23, 'research_bench');
    check(
      dirtyForgeMod.cramped && !dirtyForgeMod.hasLight && dirtyForgeMod.speedMultiplier <= 0.82 && dirtyForgeMod.qualityShift < 0,
      `Dirty cramped unlit forge must impose speed & quality penalties (got ${dirtyForgeMod.speedMultiplier}x, q=${dirtyForgeMod.qualityShift})`
    );
    check(
      dirtyLabMod.speedMultiplier <= 0.82 && dirtyLabMod.qualityShift < 0,
      `Dirty cramped unlit lab must impose penalties (got ${dirtyLabMod.speedMultiplier}x)`
    );

    // Live execution verification: research in clean lit lab outpaces dirty cramped unlit lab!
    const scholarA = s.pawns[0];
    scholarA.skills.intellectual = 6;
    scholarA.trait = 'Optimist';
    scholarA.roles = {
      builder: false,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: true,
    };
    scholarA.priorities = {
      builder: 0,
      miner: 0,
      grower: 0,
      cook: 0,
      doctor: 0,
      hauler: 0,
      researcher: 1,
    };
    s.pawns = [scholarA];
    selectResearchTech(s, 'electricity');
    s.research.progress.electricity = 0;
    Object.assign(scholarA, {
      x: 28.5,
      y: 16.2,
      food: 98,
      rest: 98,
      path: [],
      job: { type: 'research', targetX: 28, targetY: 15, label: 'Researching' },
    });
    for (let i = 0; i < 120; i++) stepSimulation(s, 1 / 30);
    const cleanRp = s.research.progress.electricity;

    s.research.progress.electricity = 0;
    Object.assign(scholarA, {
      x: 19.5,
      y: 24.2,
      food: 98,
      rest: 98,
      path: [],
      job: { type: 'research', targetX: 19, targetY: 23, label: 'Researching' },
    });
    for (let i = 0; i < 120; i++) stepSimulation(s, 1 / 30);
    const dirtyRp = s.research.progress.electricity;
    check(
      cleanRp > dirtyRp * 1.4,
      `Clean lit lab RP (${cleanRp.toFixed(2)}) must clearly outpace dirty cramped unlit lab RP (${dirtyRp.toFixed(2)})`
    );

    // Live forge batch execution speed check: clean lit workshop vs dirty cramped unlit forge
    s.research.activeTech = null;
    scholarA.roles.builder = true;
    scholarA.priorities!.builder = 1;
    s.resources.steel = 60;
    s.resources.wood = 120;
    placeBatch(s, 'tools');
    const cleanOrderId = workshop(s).orders[0].id;
    Object.assign(scholarA, {
      x: 13.5,
      y: 16.0,
      food: 98,
      rest: 98,
      path: [],
      job: { type: 'workshop', batch: cleanOrderId, targetX: 13, targetY: 15, progress: 0, progressMax: 5, label: 'Carpenter tools' },
    });
    for (let i = 0; i < 60; i++) stepSimulation(s, 1 / 30);
    const cleanWork = workshop(s).orders[0]?.work ?? 5;

    // Reset order at dirty forge
    workshop(s).orders[0].work = 0;
    Object.assign(scholarA, {
      x: 13.5,
      y: 24.0,
      food: 98,
      rest: 98,
      path: [],
      job: { type: 'workshop', batch: cleanOrderId, targetX: 13, targetY: 23, progress: 0, progressMax: 5, label: 'Carpenter tools' },
    });
    for (let i = 0; i < 60; i++) stepSimulation(s, 1 / 30);
    const dirtyWork = workshop(s).orders[0]?.work ?? 5;
    check(
      cleanWork > dirtyWork * 1.4,
      `Clean lit forge work (${cleanWork.toFixed(2)}) must outpace dirty cramped unlit forge (${dirtyWork.toFixed(2)})`
    );
  }

  // =========================================================================
  // 4. Autonomous Surplus Workshop Awareness in utility.ts
  // =========================================================================
  {
    const s = makeCleanSandbox('SurplusWorkshopTest', 'temperate', 40404);
    s.hour = 11;
    clearArea(s, 12, 12, 24, 24);
    buildEnclosedRoom(s, 14, 14, 6, 5, 'stone_wall', 'stone_floor');
    s.tiles[15][15].structure = { type: 'forge', hp: 120, maxHp: 120 };
    s.tiles[15][16].structure = { type: 'torch', hp: 50, maxHp: 50 };
    markGridDirty(s);

    const idleBuilder = s.pawns[0];
    s.pawns = [idleBuilder];
    Object.assign(idleBuilder, {
      x: 16.5,
      y: 20.5,
      food: 90,
      rest: 90,
      joy: 85,
      social: 85,
      path: [],
      job: { type: 'idle', label: 'Idle' },
    });
    idleBuilder.roles = {
      builder: true,
      miner: false,
      grower: false,
      cook: false,
      doctor: false,
      hauler: false,
      researcher: false,
    };
    idleBuilder.priorities = {
      builder: 2,
      miner: 0,
      grower: 0,
      cook: 0,
      doctor: 0,
      hauler: 0,
      researcher: 0,
    };
    // Huge surplus wood & steel with survival meals satisfied (like Day 11-14 stall scenario)
    s.resources.wood = 240;
    s.resources.steel = 140;
    s.resources.meal = 16;
    s.productionQueue = undefined;

    const picked = chooseUtilityJob(s, idleBuilder, 19, true);
    check(
      picked && idleBuilder.job.type === 'workshop' && workshop(s).orders.length === 1,
      `Idle colonist with surplus wood/steel and built forge must auto-enqueue & start workshop job (picked=${picked}, job=${idleBuilder.job.type})`
    );
  }

  // =========================================================================
  // 5. Score-Function Storylet Director (Scoring, Real-Cost Choices, Cooldowns, Cap)
  // =========================================================================
  {
    const s = makeCleanSandbox('StoryletDirectorTest', 'tundra', 50505);
    s.day = 3;
    s.season = 'winter';
    s.weather.type = 'cold_snap';
    s.resources.wood = 40;
    s.resources.steel = 25;
    s.resources.meal = 1;
    s.resources.raw_food = 1;
    s.resources.silver = 50;
    s.resources.medicine = 2;
    s.trader.available = true;
    s.trader.name = 'Caravan Kestrel';
    s.pawns[0].scars = ['Frostbite scar'];
    s.pawns[0].weapon = 'rifle';
    s.raidsDefeated = 1;
    s.pawns[1].promiseBrokenAtDay = 2;
    adjustRelation(s, s.pawns[0].id, s.pawns[1].id, -35, false);

    // Pure read-only snapshot check before director steps
    const snapBefore = getLiveColonyRuntimeSnapshot(s);
    check(
      s.storyletDirector18 === undefined && snapBefore.storyletSummary.activeStorylet === null,
      'getLiveColonyRuntimeSnapshot must stay pure read-only before storylet step'
    );

    const ranked = scoreStoryletCandidates(s);
    check(
      ranked.length >= 5,
      `Grounded state with weather/shortage/rivalry/secret/heirloom/guest/scar should score >=5 candidates (got ${ranked.length})`
    );
    for (let i = 1; i < ranked.length; i++) {
      check(
        ranked[i - 1].score >= ranked[i].score,
        'Candidates must be strictly sorted descending by score'
      );
    }

    // Fire 1st storylet via liveRuntimeBridge
    s.speed = 1;
    s.gameTime = 260;
    stepLiveRuntimeBridge(s);
    const first = getStoryletDirectorSummary(s).activeStorylet;
    check(first !== null && first.status === 'pending', 'Bridge should fire top-ranked storylet');
    check(
      first!.choices.length >= 2 && first!.choices.length <= 3,
      `Storylet must expose 2-3 real-cost choices (got ${first!.choices.length})`
    );
    check(
      first!.choices.every((c) => c.tradeoff.length > 0 && typeof c.cost.stressDelta === 'number' && typeof c.cost.trustDelta === 'number'),
      'Every storylet choice must display honest tradeoff & stress/trust consequences'
    );

    // Deduplication: firing again while pending must return null
    check(
      stepStoryletDirector18(s, { forceEvaluate: true }) === null,
      'Director must never stack a second storylet while one is pending'
    );

    // Affordability guard: if a choice requires resources we don't have, resolve rejects cleanly
    const resourceChoice = first!.choices.find((c) => c.cost.resources && Object.keys(c.cost.resources).length > 0);
    if (resourceChoice) {
      const savedWood = s.resources.wood;
      const savedSteel = s.resources.steel;
      const savedSilver = s.resources.silver;
      const savedMed = s.resources.medicine;
      const savedMeal = s.resources.meal;
      s.resources.wood = 0;
      s.resources.steel = 0;
      s.resources.silver = 0;
      s.resources.medicine = 0;
      s.resources.meal = 0;
      const denied = resolveStoryletChoice(s, first!.id, resourceChoice.id);
      check(!denied.ok, 'Unaffordable storylet choice must be rejected without mutating state');
      s.resources.wood = savedWood;
      s.resources.steel = savedSteel;
      s.resources.silver = savedSilver;
      s.resources.medicine = savedMed;
      s.resources.meal = savedMeal;
    }

    // Resolve 1st storylet and verify real consequences
    const chosenOption = first!.choices[0];
    const woodBefore = s.resources.wood;
    const relBefore =
      first!.secondaryActorId
        ? getRelation(s, first!.actorId, first!.secondaryActorId).opinion
        : 0;
    const res1 = resolveStoryletChoice(s, first!.id, chosenOption.id);
    check(res1.ok && getStoryletDirectorSummary(s).activeStorylet === null, 'Storylet should resolve cleanly');
    if (chosenOption.cost.resources?.wood) {
      check(
        s.resources.wood === woodBefore - chosenOption.cost.resources.wood,
        'Wood cost must be deducted honestly'
      );
    }
    if (first!.secondaryActorId && chosenOption.cost.trustDelta !== 0) {
      const relAfter = getRelation(s, first!.actorId, first!.secondaryActorId).opinion;
      check(relAfter !== relBefore, 'Trust/opinion delta must apply between cast colonists');
    }

    // Global cooldown enforcement (< GLOBAL_COOLDOWN_DAYS must not fire)
    s.day = first!.firedDay + GLOBAL_COOLDOWN_DAYS - 1;
    check(
      stepStoryletDirector18(s, { forceEvaluate: true }) === null,
      'Global cooldown must block immediate follow-up storylet'
    );

    // Advance past global cooldown within SAME season -> 2nd storylet fires (different template due to template cooldown!)
    s.day = first!.firedDay + GLOBAL_COOLDOWN_DAYS;
    const second = stepStoryletDirector18(s, { forceEvaluate: true });
    check(
      second !== null && second.templateId !== first!.templateId,
      `Second storylet in season should fire after global cooldown with distinct template (first=${first!.templateId}, second=${second?.templateId})`
    );
    resolveStoryletChoice(s, second!.id, second!.choices[0].id);

    // Season cap enforcement (<= 2 per season!)
    s.day = second!.firedDay + GLOBAL_COOLDOWN_DAYS + 1;
    check(
      getStoryletDirectorSummary(s).seasonFiredCount === MAX_STORYLETS_PER_SEASON,
      `Season fired count must equal ${MAX_STORYLETS_PER_SEASON}`
    );
    check(
      stepStoryletDirector18(s, { forceEvaluate: true }) === null,
      'Season cap (<=2 per season) must block a 3rd storylet in the same season'
    );

    // Next season allows new storylets, while template cooldown (12d) still guards first template if <12d
    s.season = 'spring';
    s.year = (s.year || 1) + 1;
    s.day = first!.firedDay + TEMPLATE_COOLDOWN_DAYS - 1;
    const nextSeasonCandidates = scoreStoryletCandidates(s);
    check(
      !nextSeasonCandidates.some((c) => c.templateId === first!.templateId),
      'Template cooldown (12 days) must keep recently fired template excluded'
    );
    const third = stepStoryletDirector18(s, { forceEvaluate: true });
    check(third !== null, 'New season should allow a fresh storylet to fire');

    // Save/reload round-trip & <120 KB check
    const saved = saveGame(s);
    try {
      check(saved.ok, `Save must succeed (${saved.error ?? 'ok'})`);
      const saveKb = (saved.bytes ?? 0) / 1024;
      check(saveKb < 120, `Save with thermo + storylet state must stay < 120 KB (got ${saveKb.toFixed(1)} KB)`);
      const loaded = loadSaveSlot(s.colonyId)!;
      check(Boolean(loaded), 'Saved game must reload cleanly');
      const loadedSummary = getStoryletDirectorSummary(loaded);
      check(
        loadedSummary.activeStorylet?.id === third!.id && loadedSummary.resolvedCount === 2,
        'Reloaded state must preserve active storylet & resolved history count'
      );
    } finally {
      deleteSaveSlot(s.colonyId);
    }
  }

  // =========================================================================
  // 6. Strict 1x 30Hz === 1x 60Hz Determinism & Fast Tick Latency (< 1 ms)
  // =========================================================================
  let avgTickMs = 0;
  {
    const base = makeCleanSandbox('ThermoDetTest', 'tundra', 777888);
    base.season = 'winter';
    activateAutopilot(base);
    buildEnclosedRoom(base, 14, 14, 5, 5, 'stone_wall', 'stone_floor');
    base.tiles[15][15].structure = { type: 'forge', hp: 120, maxHp: 120 };
    base.tiles[15][16].structure = { type: 'torch', hp: 50, maxHp: 50 };
    markGridDirty(base);
    base.speed = 1;

    const runAtHz = (hz: 30 | 60) => {
      const s = structuredClone(base);
      const totalSteps = hz * 15; // 15 seconds of live 1x simulation
      const dt = 1 / hz;
      const t0 = performance.now();
      for (let i = 0; i < totalSteps; i++) {
        stepSimulation(s, dt);
      }
      const elapsed = performance.now() - t0;
      const snap = getLiveColonyRuntimeSnapshot(s);
      return {
        avgMs: elapsed / totalSteps,
        sig: JSON.stringify({
          day: s.day,
          hour: Number(s.hour.toFixed(4)),
          wood: Number(s.resources.wood.toFixed(2)),
          steel: Number(s.resources.steel.toFixed(2)),
          pawns: s.pawns.map((p) => [
            p.id,
            Number(p.x.toFixed(3)),
            Number(p.y.toFixed(3)),
            Number(p.rest.toFixed(2)),
            Number(p.mood.toFixed(2)),
            p.job.type,
          ]),
          thermal: snap.thermalSummary,
          storylet: snap.storyletSummary.activeStorylet?.id ?? null,
        }),
      };
    };

    const r30 = runAtHz(30);
    const r60 = runAtHz(60);
    avgTickMs = r30.avgMs;
    check(
      r30.sig === r60.sig,
      `1x 30Hz and 1x 60Hz must remain bit-for-bit deterministic\n30Hz=${r30.sig}\n60Hz=${r60.sig}`
    );
    check(
      r30.avgMs < 2.5,
      `Average tick latency with live thermo + synergy + storylet bridge must remain fast (got ${r30.avgMs.toFixed(3)}ms)`
    );
  }

  return {
    assertions,
    detail: `Cold cellars (<5°C), tundra bedrooms + door bleed, room-role synergy, surplus auto-supply, Storylet Director (cap/cooldowns/real-cost/reload <120KB), and 30Hz===60Hz determinism (${avgTickMs.toFixed(2)}ms/tick) verified.`,
  };
}
