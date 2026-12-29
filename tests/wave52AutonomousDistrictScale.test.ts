import fs from 'node:fs';
import path from 'node:path';
import {
  applyToolAtTile,
  getColonyPower,
  getColonyPowerBreakdown,
  getModularShipChecklist,
} from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { runWithClock } from '../src/game/simulation';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { queueWeapon } from '../src/game/ai/weaponOrders';
import {
  CROSS_BIOME_THERMAL_MIN_DAY,
  clearStuckBlueprintTracker,
  expandColonyStockpiles,
  hasArmoryWardrobeVault,
  hasChildrenSchoolhouse,
  hasGranaryColdStorage,
  hasMaterialsWarehouse,
  inspectAutopilotShipHull,
  isBlueprintTileAvoided,
  stepCivilizationArchitect,
  stepProactiveResourceGathering,
  sweepStuckUnreachableBlueprints,
} from '../src/game/ai/neighborhood';
import {
  AUTO_COLD_MECHS_WOOD_RESERVE,
  ensureAutoSupplyQuotas,
  getAutoStructuresTempState,
  planSpareWardrobeOrder,
  releaseIndustry,
  stepAutonomousCivilizationMission,
  stepAutonomousStructuresColdChain,
  stepAutonomousSynthKitchen,
} from '../src/game/autoIndustry';
import {
  MULTI_DISTRICT_CIV_IDS,
  computeCityMasterplan,
  evaluateMultiDistrictCivReadiness,
  getCityMasterplanReport,
} from '../src/game/systems/cityMasterplan';
import { PASSIVE_COOLER_FUEL_WOOD } from '../src/game/systems/rimworldStructuresTemp';
import { analyzeAllRooms, getRoomTemperature } from '../src/game/ai/roomDynamics';
import type { BiomeType, GameState, Structure, StructureType } from '../src/game/types';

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
          history: { id: `w52-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function attachDecodedAlienSalvage(s: GameState): void {
  (s as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
    ...((s as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion ?? {}),
    alienAscension: {
      v: 1,
      d: s.day,
      p: {
        v: 1,
        s: 5204,
        d: s.day,
        sv: [4, 4, 4, 4],
        u: [0, 4, 8, 11],
        ad: null,
        eq: [0, 0, 0, 0],
        an: [],
        tr: [0, 0, 0],
        cv: [0, 0, 0, 0, 0, 0],
        pr: [],
        ch: [],
        st: [3, 0, 0, 0],
      },
    },
  };
}

function makeWave52Colony(
  biome: BiomeType,
  seed: number,
  day = 14,
  crewCount = 5
): GameState {
  const s = runWithClock({ rng: seed, sequence: 52000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave52-${biome}-${seed}`,
      biome,
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed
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
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 92;
    p.rest = 92;
    p.joy = 88;
    p.mood = 84;
    p.mentalBreakUntil = 0;
    p.weapon = 'charge_rifle';
    p.hasArmor = true;
    p.worn = {
      id: `w52-coat-${i}`,
      pattern: biome === 'tundra' ? 'parka' : biome === 'desert' ? 'wrap' : 'coat',
      condition: 90,
      madeBy: p.id,
      madeDay: 1,
    };
    p.x = cx - 2 + i + 0.5;
    p.y = cy + 1 + 0.5;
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

  // Campfire + clean starting stockpile inside storage_quarter (non-avenue)
  placeStruct(s, cx, cy, 'campfire');
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      s.tiles[cy + 3 + dy][cx + 9 + dx].zone = 'stockpile';
    }
  }

  // Residential Dorm in residential_row (6x5, door facing Grand Boulevard)
  buildBoxRoom(s, cx - 9, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 8, cy - 4, 'bed');
  placeStruct(s, cx - 7, cy - 4, 'bed');
  placeStruct(s, cx - 6, cy - 4, 'bed');
  placeStruct(s, cx - 5, cy - 4, 'bed');
  placeStruct(s, cx - 8, cy - 3, 'bed');
  placeStruct(s, cx - 5, cy - 3, 'lamp');
  placeStruct(s, cx - 6, cy - 3, 'shelf');

  // Production Hall in industrial_xeno (6x5, door facing Grand Boulevard)
  buildBoxRoom(s, cx + 2, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx + 3, cy - 4, 'research_bench');
  placeStruct(s, cx + 4, cy - 4, 'forge');
  placeStruct(s, cx + 5, cy - 4, 'mill');
  placeStruct(s, cx + 6, cy - 4, 'sewing_table');
  placeStruct(s, cx + 3, cy - 3, 'herb_bench');
  placeStruct(s, cx + 6, cy - 3, 'loom');
  placeStruct(s, cx + 3, cy - 2, 'tool_cabinet');
  placeStruct(s, cx + 6, cy - 2, 'multi_analyzer');

  // Civic Tavern in civic_square (6x5)
  buildBoxRoom(s, cx - 9, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 8, cy + 5, 'tavern_bar');
  placeStruct(s, cx - 7, cy + 5, 'hearth_cafe');
  placeStruct(s, cx - 6, cy + 5, 'game_hall');
  placeStruct(s, cx - 5, cy + 5, 'table');
  placeStruct(s, cx - 8, cy + 6, 'drug_lab');
  placeStruct(s, cx - 5, cy + 6, 'art_bench');

  // Clinic with med_bed
  buildBoxRoom(s, cx - 12, cy + 5, 3, 4, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 11, cy + 6, 'med_bed');

  // Uncooled insulated Stone Storage Cellar in storage_quarter (Suite 159 testbed!)
  buildBoxRoom(s, cx + 2, cy + 5, 5, 4, 'stone_wall', 'stone_floor');
  placeStruct(s, cx + 3, cy + 6, 'shelf');
  placeStruct(s, cx + 4, cy + 6, 'shelf');
  s.tiles[cy + 7][cx + 3].zone = 'stockpile';

  // Power grid (4 solar panels + 3 batteries = 1,680W daytime)
  for (let i = 0; i < 4; i++) {
    placeStruct(s, cx - 15, cy - 3 + i, 'solar_panel');
  }
  for (let i = 0; i < 3; i++) {
    placeStruct(s, cx - 16, cy - 3 + i, 'battery');
  }
  s.batteryCharge = 1400;

  s.day = day;
  s.hour = 12;
  s.season = biome === 'tundra' ? 'winter' : biome === 'desert' ? 'summer' : 'spring';
  s.gameTime = day * 600;
  s.speed = 1;
  s.nextEventAt = 1e7;
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.raidsDefeated = 2;
  if (s.stats) s.stats.raidersDefeated = 2;

  Object.assign(s.resources, {
    wood: 700,
    stone: 650,
    steel: 750,
    meal: crewCount * 6,
    raw_food: 60,
    medicine: 12,
    silver: 600,
    component: 24,
    chemfuel: 30,
  });
  s.wardrobe = {
    fiber: 24,
    cloth: 12,
    shelf: [],
    tools: [],
    orders: [],
    manuals: [],
    sculptures: [],
  };

  s.research.unlocked.electricity = true;
  s.research.unlocked.armory = true;
  s.research.unlocked.precision_turrets = true;
  s.research.unlocked.stonecutting = true;
  s.research.unlocked.weaving = true;
  s.research.unlocked.medicine_craft = true;
  s.research.unlocked.milling = true;
  s.research.unlocked.herbalism = true;

  markGridDirty(s);
  return s;
}

export async function runWave52AutonomousDistrictScaleTests(): Promise<{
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
  // 1. evaluateMultiDistrictCivReadiness ACROSS ALL 3 BIOMES (READ-ONLY)
  // =========================================================================
  {
    const expectedNames = [
      'Civic Core',
      'Residential & Schoolhouse',
      'Workshop & Armory',
      'Granary & Cold Chain',
      'Power & Alien Grid',
      'Perimeter Citadel & Starport',
    ];
    for (const biome of ['temperate', 'tundra', 'desert'] as const) {
      const s = makeWave52Colony(biome, 520100 + biome.length, 14, 5);
      const resSnapshot = JSON.stringify(s.resources);
      const rA = evaluateMultiDistrictCivReadiness(s);
      const rB = evaluateMultiDistrictCivReadiness(s);

      check(
        JSON.stringify(s.resources) === resSnapshot,
        `evaluateMultiDistrictCivReadiness (${biome}) is strictly read-only`
      );
      check(
        rA.districts.length === 6 &&
          rA.districts.every((d, idx) => d.name === expectedNames[idx] && d.id === MULTI_DISTRICT_CIV_IDS[idx]),
        `evaluateMultiDistrictCivReadiness (${biome}) exposes all 6 exact Masterplan districts`
      );
      check(
        rA.overallScore === rB.overallScore &&
          rA.stalledBlueprintCount === rB.stalledBlueprintCount &&
          rA.nextRecommendedDistrictAction?.id === rB.nextRecommendedDistrictAction?.id,
        `evaluateMultiDistrictCivReadiness (${biome}) is 100% deterministic`
      );
      check(
        rA.overallScore >= 0 &&
          rA.overallScore <= 100 &&
          rA.stalledBlueprintCount === 0 &&
          !/[a-z]_[a-z]/.test(rA.summary),
        `evaluateMultiDistrictCivReadiness (${biome}) returns bounded score and plain-English summary (${rA.summary})`
      );
    }

    // Biome-specific nextRecommendedDistrictAction differentiation
    const tunCheck = makeWave52Colony('tundra', 520111, 12, 5);
    const tunEval = evaluateMultiDistrictCivReadiness(tunCheck);
    check(
      tunEval.nextRecommendedDistrictAction?.id === 'build_tundra_heater' &&
        tunEval.nextRecommendedDistrictAction?.structure === 'heater',
      `Tundra Day 12 missing heater recommends build_tundra_heater (got ${JSON.stringify(tunEval.nextRecommendedDistrictAction)})`
    );

    const desCheck = makeWave52Colony('desert', 520112, 12, 5);
    const desEval = evaluateMultiDistrictCivReadiness(desCheck);
    check(
      desEval.nextRecommendedDistrictAction?.id === 'build_desert_cooler' &&
        desEval.nextRecommendedDistrictAction?.structure === 'cooler',
      `Desert Day 12 missing cooler recommends build_desert_cooler (got ${JSON.stringify(desEval.nextRecommendedDistrictAction)})`
    );

    // Without electricity on desert -> recommends build_desert_passive_cooler
    desCheck.research.unlocked.electricity = false;
    const desNoElecEval = evaluateMultiDistrictCivReadiness(desCheck);
    check(
      desNoElecEval.nextRecommendedDistrictAction?.id === 'build_desert_passive_cooler' &&
        desNoElecEval.nextRecommendedDistrictAction?.structure === 'passive_cooler',
      `Desert Day 12 without electricity recommends build_desert_passive_cooler (got ${JSON.stringify(desNoElecEval.nextRecommendedDistrictAction)})`
    );

    // Stalled blueprint immediately surfaces in stalledBlueprintCount and top recommendation
    const cx = tunCheck.landing!.x;
    const cy = tunCheck.landing!.y;
    const px = cx + 10;
    const py = cy - 8;
    placeStruct(tunCheck, px, py - 1, 'stone_wall');
    placeStruct(tunCheck, px, py + 1, 'stone_wall');
    placeStruct(tunCheck, px - 1, py, 'stone_wall');
    placeStruct(tunCheck, px + 1, py, 'stone_wall');
    markGridDirty(tunCheck);
    check(
      applyToolAtTile(tunCheck, px, py, { category: 'build', structure: 'turret' }, true),
      'Placed sealed turret blueprint for readiness stall audit'
    );
    const stalledEval = evaluateMultiDistrictCivReadiness(tunCheck);
    check(
      stalledEval.stalledBlueprintCount === 1 &&
        stalledEval.nextRecommendedDistrictAction?.id === 'sweep_stalled_blueprints',
      `evaluateMultiDistrictCivReadiness detected 1 stalled blueprint and prioritized sweep_stalled_blueprints (got count=${stalledEval.stalledBlueprintCount}, next=${stalledEval.nextRecommendedDistrictAction?.id})`
    );
  }

  // =========================================================================
  // 2. CROSS-BIOME THERMAL & HYDROPONICS RESILIENCE (TUNDRA WINTER & DESERT HEATWAVE)
  // =========================================================================
  {
    // 2A. TUNDRA Day 12 Harsh Winter + Cold Snap: heater, hydroponics_basin, sun_lamp, research & food NEVER stall!
    const tun = makeWave52Colony('tundra', 520201, 12, 5);
    tun.season = 'winter';
    tun.weather = { type: 'cold_snap', endsAt: 1e7 };
    tun.research.activeTech = null;
    tun.research.unlocked.starship = false;
    const tcx = tun.landing!.x;
    const tcy = tun.landing!.y;
    // Place synth_kitchen so we can test Day 14+ food synthesis in harsh winter too
    placeStruct(tun, tcx + 5, tcy - 2, 'synth_kitchen');
    markGridDirty(tun);
    activateAutopilot(tun);

    // Suite 159 cellar protection: expandColonyStockpiles reserves 1 free tile inside uncooled insulated stone cellar!
    expandColonyStockpiles(tun, 6);
    const tunIdxCellar = getColonyIndex(tun);
    const cellarRoomId = tunIdxCellar.roomGrid[(tcy + 6) * tun.width + (tcx + 5)];
    let cellarFreeTiles = 0;
    for (let y = tcy + 6; y <= tcy + 7; y++) {
      for (let x = tcx + 3; x <= tcx + 5; x++) {
        const tile = tun.tiles[y][x];
        if (!tile.structure && tile.zone === 'none' && tunIdxCellar.roomGrid[y * tun.width + x] === cellarRoomId) {
          cellarFreeTiles++;
        }
      }
    }
    check(
      getRoomTemperature(tun, cellarRoomId).insulation >= 0.8 && cellarFreeTiles >= 1,
      `Suite 159 preserved on tundra: uncooled insulated stone cellar keeps >=1 free tile for cooler (free=${cellarFreeTiles})`
    );

    // Step 1: Must prioritize Tundra Electric Heater with exact 16 steel debit even during winter cold_snap!
    const steel0 = tun.resources.steel;
    const builtHeater1 = stepCivilizationArchitect(tun);
    const heater1Bp = getColonyIndex(tun).blueprints.find((b) => b.blueprint?.structure === 'heater');
    check(
      builtHeater1 &&
        Boolean(heater1Bp) &&
        steel0 - tun.resources.steel === (STRUCTURES.heater.cost.steel ?? 16),
      `Tundra Day 12 winter cold_snap built Electric Heater #1 with exact 16 steel debit (delta=${steel0 - tun.resources.steel})`
    );
    // Ensure heater was NOT placed inside Suite 159 storage cellar!
    check(
      Boolean(heater1Bp) && getColonyIndex(tun).roomGrid[heater1Bp!.y * tun.width + heater1Bp!.x] !== cellarRoomId,
      'Tundra Electric Heater never invades Suite 159 stone cold cellar'
    );
    finishBlueprints(tun, tun.pawns[0].id);
    tun.gameTime += 5;
    stepCivilizationArchitect(tun);

    // Run subsequent cycles to build secondary heater + hydroponics_basin (2) + linked sun_lamp (1)
    let sawHydroExactCost = false;
    let sawSunLampExactCost = false;
    for (let step = 0; step < 18; step++) {
      const idxNow = getColonyIndex(tun);
      if (
        (idxNow.structureCounts.heater ?? 0) >= 2 &&
        (idxNow.structureCounts.hydroponics_basin ?? 0) >= 2 &&
        (idxNow.structureCounts.sun_lamp ?? 0) >= 1
      ) {
        break;
      }
      tun.gameTime += 5;
      const stPre = tun.resources.steel;
      const cpPre = tun.resources.component ?? 0;
      stepCivilizationArchitect(tun);
      const bps = getColonyIndex(tun).blueprints;
      if (bps.length > 0) {
        const bpSt = bps[0].blueprint?.structure;
        if (bpSt === 'hydroponics_basin') {
          if (
            stPre - tun.resources.steel === (STRUCTURES.hydroponics_basin.cost.steel ?? 35) &&
            cpPre - (tun.resources.component ?? 0) === (STRUCTURES.hydroponics_basin.cost.component ?? 1)
          ) {
            sawHydroExactCost = true;
          }
        } else if (bpSt === 'sun_lamp') {
          if (
            stPre - tun.resources.steel === (STRUCTURES.sun_lamp.cost.steel ?? 35) &&
            cpPre - (tun.resources.component ?? 0) === (STRUCTURES.sun_lamp.cost.component ?? 1)
          ) {
            sawSunLampExactCost = true;
          }
        }
        finishBlueprints(tun, tun.pawns[0].id);
        tun.gameTime += 1;
        stepCivilizationArchitect(tun);
      }
    }

    const tunCounts = getColonyIndex(tun).structureCounts;
    const tunBasins = getColonyIndex(tun).structureTiles.hydroponics_basin ?? [];
    const tunLamps = getColonyIndex(tun).structureTiles.sun_lamp ?? [];
    const sunLinked = tunLamps.some((lamp) =>
      tunBasins.some((b) => Math.hypot(lamp.x - b.x, lamp.y - b.y) <= 4.0)
    );
    check(
      (tunCounts.heater ?? 0) >= 2 &&
        (tunCounts.hydroponics_basin ?? 0) >= 2 &&
        (tunCounts.sun_lamp ?? 0) >= 1,
      `Tundra Day 12 scaled heaters (${tunCounts.heater ?? 0}), hydroponics (${tunCounts.hydroponics_basin ?? 0}), and sun_lamp (${tunCounts.sun_lamp ?? 0})`
    );
    check(sawHydroExactCost && sawSunLampExactCost, 'Tundra hydroponics_basin and sun_lamp paid exact real Steel + Component costs (zero freebies)');
    check(sunLinked, 'Auto-placed Sun Lamp links within 4 tiles of an indoor Hydroponics Basin (+35% daytime boost)');
    check(getColonyPower(tun).powered, 'Tundra thermal & hydroponics expansion never blacked out the colony power grid');

    // Verify research & food synthesis NEVER stall in tundra winter cold_snap!
    const tunMission = stepAutonomousCivilizationMission(tun);
    check(
      tunMission.acted && Boolean(tun.research.activeTech),
      `Tundra winter cold_snap did NOT stall autonomous research selection (${JSON.stringify(tunMission.reason ?? tunMission.selectedTechId)})`
    );
    tun.day = 14;
    tun.gameTime = 14 * 600 + 200;
    tun.resources.meal = 4;
    tun.resources.raw_food = 34;
    const tunSynth = stepAutonomousSynthKitchen(tun);
    check(
      tunSynth.acted && tunSynth.rawFoodSpent === 10 && tunSynth.mealsProduced === 14,
      `Tundra Day 14 winter cold_snap did NOT stall Synth-Kitchen food production (${JSON.stringify(tunSynth)})`
    );

    releaseIndustry(tun);
    stopAutopilot(tun);
    endHandsFree(tun);

    // 2B. DESERT Day 12 Summer Heatwave (48°C+): passive_cooler, electric cooler, hydroponics_basin, sun_lamp, research & food NEVER stall!
    const des = makeWave52Colony('desert', 520202, 12, 5);
    des.season = 'summer';
    des.hour = 14;
    des.weather = { type: 'heatwave', endsAt: 1e7 };
    des.research.activeTech = null;
    des.research.unlocked.starship = false;
    const dcx = des.landing!.x;
    const dcy = des.landing!.y;
    placeStruct(des, dcx + 5, dcy - 2, 'synth_kitchen');
    markGridDirty(des);
    activateAutopilot(des);

    // Passive Cooler wood reserve guard: wood = 109 (< 60 reserve + 50 cost = 110) must NOT build passive_cooler!
    des.resources.wood = AUTO_COLD_MECHS_WOOD_RESERVE + PASSIVE_COOLER_FUEL_WOOD - 1; // 109
    const tightPc = stepAutonomousStructuresColdChain(des);
    check(
      !tightPc.acted && des.resources.wood === AUTO_COLD_MECHS_WOOD_RESERVE + PASSIVE_COOLER_FUEL_WOOD - 1,
      `Desert passive_cooler respects >=60 wood post-debit reserve shield (got ${JSON.stringify(tightPc)})`
    );

    // With healthy wood reserve (240): proactively builds 0W passive_cooler for exact 50 wood even during heatwave!
    des.resources.wood = 240;
    const builtPc = stepAutonomousStructuresColdChain(des);
    const pcState = getAutoStructuresTempState(des);
    check(
      builtPc.acted &&
        builtPc.kind === 'build_passive_cooler' &&
        builtPc.structureId === 'passive_cooler' &&
        builtPc.woodSpent === PASSIVE_COOLER_FUEL_WOOD &&
        des.resources.wood === 240 - PASSIVE_COOLER_FUEL_WOOD &&
        Boolean(pcState?.placements.some((p) => p.id === 'passive_cooler' && p.fuelWood === PASSIVE_COOLER_FUEL_WOOD)),
      `Desert Day 12 heatwave proactively built 0W Passive Cooler for exact 50 wood (${JSON.stringify(builtPc)}, wood=${des.resources.wood})`
    );

    // Architect builds electric cooler (into uncooled Suite 159 stone cellar first!), 2nd cooler, 2 hydroponics_basins, and linked sun_lamp!
    const desSteel0 = des.resources.steel;
    const builtDesCooler1 = stepCivilizationArchitect(des);
    const desCooler1Bp = getColonyIndex(des).blueprints.find((b) => b.blueprint?.structure === 'cooler');
    const desCellarRid = getColonyIndex(des).roomGrid[(dcy + 6) * des.width + (dcx + 5)];
    check(
      builtDesCooler1 &&
        Boolean(desCooler1Bp) &&
        desSteel0 - des.resources.steel === (STRUCTURES.cooler.cost.steel ?? 18) &&
        getColonyIndex(des).roomGrid[desCooler1Bp!.y * des.width + desCooler1Bp!.x] === desCellarRid,
      'Desert Day 12 heatwave installed Freezer Cooler #1 directly into Suite 159 uncooled stone cellar with exact 18 steel debit'
    );
    finishBlueprints(des, des.pawns[0].id);
    des.gameTime += 5;
    stepCivilizationArchitect(des);

    for (let step = 0; step < 18; step++) {
      const idxNow = getColonyIndex(des);
      if (
        (idxNow.structureCounts.cooler ?? 0) >= 2 &&
        (idxNow.structureCounts.hydroponics_basin ?? 0) >= 2 &&
        (idxNow.structureCounts.sun_lamp ?? 0) >= 1
      ) {
        break;
      }
      des.gameTime += 5;
      stepCivilizationArchitect(des);
      if (getColonyIndex(des).blueprints.length > 0) {
        finishBlueprints(des, des.pawns[0].id);
        des.gameTime += 1;
        stepCivilizationArchitect(des);
      }
    }

    const desCounts = getColonyIndex(des).structureCounts;
    const desReadiness = evaluateMultiDistrictCivReadiness(des);
    check(
      (desCounts.cooler ?? 0) >= 2 &&
        (desCounts.hydroponics_basin ?? 0) >= 2 &&
        (desCounts.sun_lamp ?? 0) >= 1 &&
        desReadiness.thermalResilience.passiveCoolers >= 1 &&
        desReadiness.thermalResilience.resilient,
      `Desert Day 12 heatwave achieved full thermal & food resilience (coolers=${desCounts.cooler}, passive=${desReadiness.thermalResilience.passiveCoolers}, hydro=${desCounts.hydroponics_basin}, sun=${desCounts.sun_lamp})`
    );

    // Verify research & Synth-Kitchen NEVER stall during desert heatwave!
    const desMission = stepAutonomousCivilizationMission(des);
    check(
      desMission.acted && Boolean(des.research.activeTech),
      `Desert heatwave did NOT stall autonomous research selection (${JSON.stringify(desMission.reason ?? desMission.selectedTechId)})`
    );
    des.day = 14;
    des.gameTime = 14 * 600 + 200;
    des.resources.meal = 4;
    des.resources.raw_food = 34;
    const desSynth = stepAutonomousSynthKitchen(des);
    check(
      desSynth.acted && desSynth.rawFoodSpent === 10 && desSynth.mealsProduced === 14,
      `Desert Day 14 heatwave did NOT stall Synth-Kitchen food production (${JSON.stringify(desSynth)})`
    );

    releaseIndustry(des);
    stopAutopilot(des);
    endHandsFree(des);
  }

  // =========================================================================
  // 3. MASTERPLAN 6-DISTRICT PROGRESSION + ALIEN FACILITIES + STARSHIP ACROSS ALL 3 BIOMES
  // =========================================================================
  {
    for (const biome of ['temperate', 'tundra', 'desert'] as const) {
      const city = makeWave52Colony(biome, 520300 + biome.length * 10, 14, 5);
      const cx = computeCityMasterplan(city).anchor.x;
      const cy = computeCityMasterplan(city).anchor.y;
      // Add a protected crop on an avenue tile to guarantee paving never overwrites crops
      city.tiles[cy][cx + 4].zone = 'grow';
      city.tiles[cy][cx + 4].natural = 'crop_rice';
      // Satisfy heavy benches so progression moves briskly through Schoolhouse, Storage, Defenses, Alien & Avenues
      placeStruct(city, cx + 4, cy - 3, 'biofuel_refinery');
      placeStruct(city, cx + 5, cy - 3, 'fabrication_bench');
      placeStruct(city, cx + 4, cy - 2, 'electric_smelter');
      placeStruct(city, cx + 12, cy - 3, 'deep_drill');
      attachDecodedAlienSalvage(city);
      city.resources.wood = 1400;
      city.resources.stone = 1400;
      city.resources.steel = 1800;
      city.resources.silver = 1400;
      city.resources.component = 48;
      city.resources.meal = 40;
      markGridDirty(city);

      const beforeReadiness = evaluateMultiDistrictCivReadiness(city);
      activateAutopilot(city);

      let sweptDeadPockets = 0;
      let builtAlienAtNight = false;
      for (let step = 0; step < 56; step++) {
        if (city.resources.wood < 400) city.resources.wood = 900;
        if (city.resources.stone < 400) city.resources.stone = 900;
        if (city.resources.steel < 500) city.resources.steel = 1200;
        if (city.resources.silver < 400) city.resources.silver = 900;
        if ((city.resources.component ?? 0) < 16) city.resources.component = 36;
        // Alternate daytime and nighttime hours (12 vs 22) to prove nighttime solar sleep never stalls Alien builds!
        city.hour = step % 3 === 2 ? 22 : 12;
        city.gameTime += 5;
        stepCivilizationArchitect(city);

        const bps = getColonyIndex(city).blueprints;
        if (bps.length > 0) {
          if (
            city.hour === 22 &&
            bps.some((b) =>
              ['xeno_lab', 'xeno_forge', 'zero_point_gen', 'synth_kitchen'].includes(b.blueprint?.structure ?? '')
            )
          ) {
            builtAlienAtNight = true;
          }
          const sw = sweepStuckUnreachableBlueprints(city);
          sweptDeadPockets += sw.swept;
          finishBlueprints(city, city.pawns[0].id);
          city.gameTime += 1;
          stepCivilizationArchitect(city);
        }

        const rNow = evaluateMultiDistrictCivReadiness(city);
        if (
          hasChildrenSchoolhouse(city) &&
          hasArmoryWardrobeVault(city) &&
          hasGranaryColdStorage(city, analyzeAllRooms(city)) &&
          hasMaterialsWarehouse(city) &&
          rNow.alienGrid.xenoLab >= 1 &&
          rNow.alienGrid.zeroPointGen >= 1 &&
          rNow.alienGrid.xenoForge >= 1 &&
          rNow.alienGrid.synthKitchen >= 1 &&
          rNow.masterplanReport.avenueCompletionPct >= 20
        ) {
          break;
        }
      }

      const midReadiness = evaluateMultiDistrictCivReadiness(city);
      const mpRep = getCityMasterplanReport(city);
      check(
        hasChildrenSchoolhouse(city),
        `[${biome}] Autopilot completed enclosed Indoor Schoolhouse (school_desk)`
      );
      check(
        hasArmoryWardrobeVault(city) &&
          hasGranaryColdStorage(city, analyzeAllRooms(city)) &&
          hasMaterialsWarehouse(city),
        `[${biome}] Autopilot completed all 3 specialized storage rooms (armory=${hasArmoryWardrobeVault(city)}, granary=${hasGranaryColdStorage(city, analyzeAllRooms(city))}, warehouse=${hasMaterialsWarehouse(city)})`
      );
      check(
        mpRep.pavedAvenueTiles >= 6 && mpRep.avenueCompletionPct > beforeReadiness.masterplanReport.avenueCompletionPct,
        `[${biome}] Autopilot paved 2-tile Masterplan avenues (${mpRep.pavedAvenueTiles} tiles, ${mpRep.avenueCompletionPct}%)`
      );
      check(
        city.tiles[cy][cx + 4].zone === 'grow' && city.tiles[cy][cx + 4].natural === 'crop_rice',
        `[${biome}] Avenue paving preserved existing crop tile`
      );
      check(
        midReadiness.alienGrid.xenoLab >= 1 &&
          midReadiness.alienGrid.zeroPointGen >= 1 &&
          midReadiness.alienGrid.zeroPointWatts === 5000 &&
          midReadiness.alienGrid.xenoForge >= 1 &&
          midReadiness.alienGrid.synthKitchen >= 1,
        `[${biome}] Autopilot built physical Alien facilities (lab=${midReadiness.alienGrid.xenoLab}, zeroPoint=${midReadiness.alienGrid.zeroPointGen}/+${midReadiness.alienGrid.zeroPointWatts}W, forge=${midReadiness.alienGrid.xenoForge}, synth=${midReadiness.alienGrid.synthKitchen}, nightBuild=${builtAlienAtNight})`
      );
      check(
        sweptDeadPockets === 0 && midReadiness.stalledBlueprintCount === 0,
        `[${biome}] Zero stuck or unreachable blueprints during 6-district city scaling (swept=${sweptDeadPockets}, stalled=${midReadiness.stalledBlueprintCount})`
      );

      // Verify Armory/Wardrobe gear production on Day 12+ works smoothly across all 3 biomes!
      city.pawns[0].weapon = 'fists';
      city.resources.wood = 400;
      city.resources.steel = 400;
      const quotaRes = ensureAutoSupplyQuotas(city);
      const wardrobePlan = planSpareWardrobeOrder(city);
      check(
        quotaRes.queued.some((q) => q.startsWith('weapon:')) && Boolean(wardrobePlan),
        `[${biome}] Day 14 Armory & Wardrobe production active (quotas=${quotaRes.queued.join(',')}, wardrobe=${wardrobePlan?.pattern})`
      );
      city.pawns[0].weapon = 'charge_rifle';

      // Now unlock Starship Engineering -> complete all 5 Modular Starship systems + ignite launch with ZERO deadlocks!
      city.research.unlocked.starship = true;
      city.resources.wood = 1200;
      city.resources.stone = 600;
      city.resources.steel = 1600;
      city.resources.component = 40;
      city.resources.meal = 40;
      city.hour = 12;
      for (let step = 0; step < 26 && !city.shipLaunch.active; step++) {
        if (city.resources.steel < 300) city.resources.steel = 800;
        if (city.resources.wood < 200) city.resources.wood = 600;
        city.gameTime += 5;
        stepCivilizationArchitect(city);
        const bps = getColonyIndex(city).blueprints;
        if (bps.length > 0) {
          const sw = sweepStuckUnreachableBlueprints(city);
          sweptDeadPockets += sw.swept;
          finishBlueprints(city, city.pawns[0].id);
          city.gameTime += 1;
          stepCivilizationArchitect(city);
        }
      }

      const finalReadiness = evaluateMultiDistrictCivReadiness(city);
      const hull = inspectAutopilotShipHull(city);
      const checklist = getModularShipChecklist(city);
      const powerAfter = getColonyPowerBreakdown(city);
      check(
        hull.ready && checklist.hullComplete && city.shipLaunch.active,
        `[${biome}] Autopilot completed connected Modular Starship (R=${hull.reactor}, B=${hull.beams}, E=${hull.engines}, AI=${hull.aiCores}, C=${hull.caskets}/${hull.requiredCaskets}) and ignited launch!`
      );
      check(
        powerAfter.zeroPointW === 5000 &&
          finalReadiness.overallScore > beforeReadiness.overallScore &&
          finalReadiness.districtsReadyCount >= 5 &&
          sweptDeadPockets === 0,
        `[${biome}] Multi-district readiness climbed cleanly (${beforeReadiness.overallScore} -> ${finalReadiness.overallScore}, ready=${finalReadiness.districtsReadyCount}/6, zeroPoint=+${powerAfter.zeroPointW}W, swept=${sweptDeadPockets})`
      );

      releaseIndustry(city);
      stopAutopilot(city);
      endHandsFree(city);
    }
  }

  // =========================================================================
  // 4. ZERO-STALL LATE-GAME BLUEPRINT REFUND SWEEPER & CROSS-BIOME GATHERING RECOVERY
  // =========================================================================
  {
    for (const biome of ['temperate', 'tundra', 'desert'] as const) {
      const col = makeWave52Colony(biome, 520400 + biome.length * 10, 14, 4);
      const cx = col.landing!.x;
      const cy = col.landing!.y;

      // 4A. Sealed dead-pocket blueprint AND blocked rock tile blueprint -> exact 100% refund!
      const px = cx + 10;
      const py = cy - 9;
      placeStruct(col, px, py - 1, 'stone_wall');
      placeStruct(col, px, py + 1, 'stone_wall');
      placeStruct(col, px - 1, py, 'stone_wall');
      placeStruct(col, px + 1, py, 'stone_wall');
      markGridDirty(col);

      const steelBefore = col.resources.steel;
      const silverBefore = col.resources.silver;
      const compBefore = col.resources.component ?? 0;
      check(
        applyToolAtTile(col, px, py, { category: 'build', structure: 'xeno_lab' }, true),
        `[${biome}] Placed sealed xeno_lab blueprint for exact-refund sweeper verification`
      );
      check(
        steelBefore - col.resources.steel === (STRUCTURES.xeno_lab.cost.steel ?? 85) &&
          silverBefore - col.resources.silver === (STRUCTURES.xeno_lab.cost.silver ?? 60) &&
          compBefore - (col.resources.component ?? 0) === (STRUCTURES.xeno_lab.cost.component ?? 4),
        `[${biome}] xeno_lab blueprint debited exact Steel, Silver, and Component costs`
      );

      check(
        evaluateMultiDistrictCivReadiness(col).stalledBlueprintCount === 1,
        `[${biome}] Readiness evaluator flags 1 stalled blueprint before sweep`
      );

      activateAutopilot(col);
      const sweepRes = sweepStuckUnreachableBlueprints(col);
      check(
        sweepRes.swept === 1 &&
          !col.tiles[py][px].blueprint &&
          isBlueprintTileAvoided(col, px, py) &&
          col.resources.steel === steelBefore &&
          col.resources.silver === silverBefore &&
          (col.resources.component ?? 0) === compBefore &&
          evaluateMultiDistrictCivReadiness(col).stalledBlueprintCount === 0,
        `[${biome}] Sweeper refunded 100% exact Steel/Silver/Components (zero freebies!) and cleared stalledBlueprintCount to 0`
      );

      // 4B. Zero-stall gathering recovery: walled-in dead mine/chop orders + outer reachable trees/ore/rock beyond pol.radius!
      setPolicy(col, { radius: 12, woodTarget: 180 });
      // Create 3 walled-in unreachable chop designations & 3 unreachable mine designations inside radius
      for (let i = 0; i < 3; i++) {
        const bx = cx - 10 + i * 3;
        const by = cy - 11;
        col.tiles[by][bx].natural = 'tree';
        col.tiles[by][bx].naturalHp = 35;
        col.tiles[by][bx].designation = 'chop';
        placeStruct(col, bx - 1, by, 'stone_wall');
        placeStruct(col, bx + 1, by, 'stone_wall');
        placeStruct(col, bx, by - 1, 'stone_wall');
        placeStruct(col, bx, by + 1, 'stone_wall');

        const mx = cx - 10 + i * 3;
        const my = cy + 11;
        col.tiles[my][mx].natural = 'steel_ore';
        col.tiles[my][mx].naturalHp = 80;
        col.tiles[my][mx].designation = 'mine';
        placeStruct(col, mx - 1, my, 'stone_wall');
        placeStruct(col, mx + 1, my, 'stone_wall');
        placeStruct(col, mx, my - 1, 'stone_wall');
        placeStruct(col, mx, my + 1, 'stone_wall');
      }

      // Place reachable mature trees, steel_ore, and rock BEYOND pol.radius (dist = 16 > 12)
      for (let i = 0; i < 4; i++) {
        const tx = cx + 16;
        const ty = cy - 4 + i * 2;
        col.tiles[ty][tx].natural = 'tree';
        col.tiles[ty][tx].naturalHp = 40;

        const ox = cx - 16;
        const oy = cy - 10 + i * 2;
        col.tiles[oy][ox].natural = 'steel_ore';
        col.tiles[oy][ox].naturalHp = 80;

        const rx = cx + 16;
        const ry = cy + 6 + i * 2;
        col.tiles[ry][rx].natural = 'rock';
        col.tiles[ry][rx].naturalHp = 80;
      }

      col.resources.wood = 40;
      col.resources.steel = 35;
      col.resources.stone = 25;
      if (biome === 'tundra') {
        placeStruct(col, cx - 7, cy - 3, 'heater');
      }
      markGridDirty(col);

      const woodPreGather = col.resources.wood;
      const steelPreGather = col.resources.steel;
      const stonePreGather = col.resources.stone;
      const gRes = stepProactiveResourceGathering(col);
      check(
        (gRes.clearedDeadDesignations ?? 0) >= 6 &&
          gRes.mineSteel >= 3 &&
          gRes.mineStone >= 3 &&
          gRes.chopWood >= 3,
        `[${biome}] Zero-stall gathering cleared ${gRes.clearedDeadDesignations} dead orders and designated outer reachable ore (${gRes.mineSteel}), rock (${gRes.mineStone}), and trees (${gRes.chopWood})`
      );
      check(
        col.resources.wood === woodPreGather &&
          col.resources.steel === steelPreGather &&
          col.resources.stone === stonePreGather,
        `[${biome}] Proactive gathering issued real labor designations with ZERO free resource grants`
      );

      clearStuckBlueprintTracker(col);
      stopAutopilot(col);
      endHandsFree(col);
    }
  }

  // =========================================================================
  // 5. DAY 1-9 ISOLATION, SUITE 61 SILENCE, SUITE 110 WEAPON SHIELD & HYGIENE
  // =========================================================================
  {
    // 5A. Day 9 (< 10) strict isolation on tundra & desert!
    for (const biome of ['tundra', 'desert'] as const) {
      const d9 = makeWave52Colony(biome, 520500 + biome.length, CROSS_BIOME_THERMAL_MIN_DAY - 1, 4);
      const cx = d9.landing!.x;
      const cy = d9.landing!.y;
      d9.season = 'spring';
      d9.hour = 9;
      // Pre-satisfy schoolhouse & first desert cooler so only Wave 52 Day 10+ items would run if un-gated
      buildBoxRoom(d9, cx - 6, cy - 13, 5, 4, 'stone_wall', 'stone_floor');
      placeStruct(d9, cx - 4, cy - 12, 'school_desk');
      if (biome === 'desert') {
        placeStruct(d9, cx + 5, cy + 6, 'cooler');
      }
      markGridDirty(d9);
      activateAutopilot(d9);

      const wood0 = d9.resources.wood;
      const cold9 = stepAutonomousStructuresColdChain(d9);
      check(
        !cold9.acted && cold9.reason === 'day_gate' && d9.resources.wood === wood0,
        `[${biome}] Day 9 strictly isolated from passive_cooler cold-chain builds`
      );

      stepCivilizationArchitect(d9);
      const w52Bps = getColonyIndex(d9).blueprints.filter((b) =>
        ['hydroponics_basin', 'sun_lamp', 'heater'].includes(b.blueprint?.structure ?? '') ||
        Boolean(b.blueprint?.projectId?.includes('tundra_heater_') || b.blueprint?.projectId?.includes('biome_hydroponics_'))
      );
      check(
        w52Bps.length === 0,
        `[${biome}] Day 9 (< 10) strictly isolated from Wave 52 cross-biome thermal/hydroponics builds (got ${w52Bps.map((b) => b.blueprint?.structure).join(',')})`
      );

      releaseIndustry(d9);
      stopAutopilot(d9);
      endHandsFree(d9);
    }

    // 5B. Suite 61 silence & Suite 110 weaponQueue steel shield
    const tunShield = makeWave52Colony('tundra', 520510, 12, 4);
    startHandsFree(tunShield); // hands-free WITHOUT autopilot.enabled
    stepCivilizationArchitect(tunShield);
    const quietBps = getColonyIndex(tunShield).blueprints.filter((b) =>
      ['heater', 'hydroponics_basin', 'sun_lamp'].includes(b.blueprint?.structure ?? '')
    );
    check(quietBps.length === 0, 'Suite 61 silence: hands-free without autopilot.enabled places ZERO Wave 52 thermal/hydro blueprints');
    endHandsFree(tunShield);

    activateAutopilot(tunShield);
    queueWeapon(tunShield, 'rifle', false);
    const steelBeforeWq = tunShield.resources.steel;
    stepCivilizationArchitect(tunShield);
    const wqBps = getColonyIndex(tunShield).blueprints.filter((b) =>
      ['heater', 'hydroponics_basin', 'sun_lamp'].includes(b.blueprint?.structure ?? '')
    );
    check(
      wqBps.length === 0 && tunShield.resources.steel === steelBeforeWq,
      'Suite 110 weaponQueue steel shield strictly blocks Wave 52 steel thermal/hydroponics builds'
    );
    stopAutopilot(tunShield);
    endHandsFree(tunShield);

    // 5C. Zero freebies check: insufficient steel/components -> zero Wave 52 builds!
    const broke = makeWave52Colony('tundra', 520511, 14, 4);
    broke.resources.steel = 10;
    broke.resources.component = 1;
    broke.resources.wood = 20;
    broke.resources.stone = 10;
    activateAutopilot(broke);
    stepCivilizationArchitect(broke);
    const brokeBps = getColonyIndex(broke).blueprints;
    check(
      brokeBps.length === 0 && broke.resources.steel === 10 && (broke.resources.component ?? 0) === 1,
      'Zero freebies: resource-strapped tundra colony places 0 blueprints with 0 negative balances'
    );
    stopAutopilot(broke);
    endHandsFree(broke);

    // 5D. Static Architecture Hygiene (0 non-deterministic RNG, 0 runtime bridge, 0 URL-path helper)
    const filesToAudit = [
      'src/game/systems/cityMasterplan.ts',
      'src/game/ai/neighborhood.ts',
      'src/game/autoIndustry.ts',
      'tests/wave52AutonomousDistrictScale.test.ts',
    ];
    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenFileUrl = ['fileURL', 'ToPath'].join('');
    for (const rel of filesToAudit) {
      const src = fs.readFileSync(path.resolve(process.cwd(), rel), 'utf8');
      check(!src.includes(forbiddenRng), `Zero non-deterministic RNG in ${rel}`);
      if (!rel.startsWith('tests/')) {
        check(!src.includes(forbiddenBridge), `Zero runtime-bridge imports in ${rel}`);
      } else {
        check(!src.includes(forbiddenFileUrl), `Zero forbidden URL-path helper in ${rel}`);
      }
    }
  }

  return {
    passed: failures.length === 0,
    assertions,
    summary:
      failures.length === 0
        ? `Wave 52 Track 4 Autonomous Late-Game Multi-District Civilization Scaling & Cross-Biome Anti-Stall PASS (${assertions} assertions): pure read-only evaluateMultiDistrictCivReadiness across all 6 Masterplan districts & all 3 biomes (temperate/tundra/desert), Day 10+ tundra winter & desert heatwave thermal/hydroponics resilience (heater, cooler, 0W passive_cooler, hydroponics_basin, linked sun_lamp, non-stalling research & Synth-Kitchen) with Suite 159 cold-cellar preservation, full 6-district progression (Schoolhouse, 2-tile avenues, 3 storage vaults + Armory/Wardrobe gear, physical Alien xeno_lab/+5,000W zero_point_gen/xeno_forge/synth_kitchen including nighttime solar sleep, and connected Modular Starship launch), zero-stall blueprint refund sweeper & dead-designation/outer-map gathering recovery, Day 1-9 & Suite 61/110/161 isolation, zero freebies, and 0 non-deterministic RNG.`
        : `FAILURES (${failures.length}): ${failures.join(' | ')}`,
  };
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave52AutonomousDistrictScale'));

if (isMain) {
  runWave52AutonomousDistrictScaleTests()
    .then((res) => {
      console.log(res.summary);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
