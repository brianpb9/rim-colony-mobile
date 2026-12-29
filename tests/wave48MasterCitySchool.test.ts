import fs from 'node:fs';
import path from 'node:path';
import {
  applyToolAtTile,
  getAlienPhysicalGridSummary,
  getColonyPowerBreakdown,
  getModularShipChecklist,
} from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { runWithClock } from '../src/game/simulation';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { queueWeapon } from '../src/game/ai/weaponOrders';
import {
  ALIEN_FACILITY_AUTO_MIN_DAY,
  CHILDREN_SCHOOLHOUSE_MIN_DAY,
  MASTERPLAN_AVENUE_PAVING_MIN_DAY,
  hasAlienSalvageOrTechUnlocked,
  hasChildrenSchoolhouse,
  stepCivilizationArchitect,
  sweepStuckUnreachableBlueprints,
} from '../src/game/ai/neighborhood';
import {
  AUTO_SCHOOLING_BOOST_PCT,
  AUTO_SCHOOLING_SCHOOLHOUSE_BOOST_PCT,
  AUTO_SCHOOLING_SCHOOLHOUSE_SILVER_COST,
  AUTO_SCHOOLING_SILVER_COST,
  AUTO_SYNTH_KITCHEN_MIN_DAY,
  hasOperationalEnclosedSchoolDesk,
  releaseIndustry,
  stepAutonomousInnovationAndDynasty,
  stepAutonomousSynthKitchen,
} from '../src/game/autoIndustry';
import {
  MASTERPLAN_DISTRICT_IDS,
  computeCityMasterplan,
  findMasterplanAvenuePavingTiles,
  getCityMasterplanReport,
  isMasterplanAvenueTile,
  isTileInMasterplanDistrict,
  masterplanTileKey,
  overlapsMasterplanAvenue,
  scoreMasterplanPlot,
  type MasterplanDistrictId,
} from '../src/game/systems/cityMasterplan';
import type { GameState, Structure, StructureType } from '../src/game/types';

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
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
          history: { id: `w48-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function makeWave48Colony(seed: number, day = 14, crewCount = 5): GameState {
  const s = runWithClock({ rng: seed, sequence: 48000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave48 MasterCity ${seed}`,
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
    )
  );
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  s.landing = { x: cx, y: cy };
  clearArea(s, 1, 1, s.width - 2, s.height - 2);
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

  // Campfire at center + starting stockpile cleanly inside storage_quarter (not on avenues)
  placeStruct(s, cx, cy, 'campfire');
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      s.tiles[cy + 3 + dy][cx + 9 + dx].zone = 'stockpile';
    }
  }

  // Enclosed Residential Dorm in residential_row (6x5: x = cx - 9..cx - 4, y = cy - 5..cy - 1, door faces Grand Blvd!)
  buildBoxRoom(s, cx - 9, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 8, cy - 4, 'bed');
  placeStruct(s, cx - 7, cy - 4, 'bed');
  placeStruct(s, cx - 6, cy - 4, 'bed');
  placeStruct(s, cx - 5, cy - 4, 'bed');
  placeStruct(s, cx - 8, cy - 3, 'bed');
  placeStruct(s, cx - 5, cy - 3, 'lamp');
  placeStruct(s, cx - 6, cy - 3, 'shelf');
  placeStruct(s, cx - 8, cy - 2, 'table');

  // Enclosed Production Hall in industrial_xeno (6x5: x = cx + 2..cx + 7, y = cy - 5..cy - 1, door faces Grand Blvd!)
  buildBoxRoom(s, cx + 2, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx + 3, cy - 4, 'research_bench');
  placeStruct(s, cx + 4, cy - 4, 'forge');
  placeStruct(s, cx + 5, cy - 4, 'mill');
  placeStruct(s, cx + 6, cy - 4, 'sewing_table');
  placeStruct(s, cx + 3, cy - 3, 'herb_bench');
  placeStruct(s, cx + 6, cy - 3, 'loom');
  placeStruct(s, cx + 3, cy - 2, 'tool_cabinet');
  placeStruct(s, cx + 6, cy - 2, 'multi_analyzer');

  // Enclosed Civic Tavern in civic_square (6x5: x = cx - 9..cx - 4, y = cy + 4..cy + 8, door faces South Promenade!)
  buildBoxRoom(s, cx - 9, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 8, cy + 5, 'tavern_bar');
  placeStruct(s, cx - 7, cy + 5, 'hearth_cafe');
  placeStruct(s, cx - 6, cy + 5, 'game_hall');
  placeStruct(s, cx - 5, cy + 5, 'table');
  placeStruct(s, cx - 8, cy + 6, 'drug_lab');
  placeStruct(s, cx - 5, cy + 6, 'art_bench');

  // Enclosed Indoor Supply Depot in storage_quarter (5x4: x = cx + 2..cx + 6, y = cy + 5..cy + 8)
  buildBoxRoom(s, cx + 2, cy + 5, 5, 4, 'stone_wall', 'stone_floor');
  placeStruct(s, cx + 3, cy + 6, 'shelf');
  placeStruct(s, cx + 4, cy + 6, 'shelf');
  placeStruct(s, cx + 5, cy + 6, 'cooler');
  s.tiles[cy + 7][cx + 3].zone = 'stockpile';

  // Clinic med_bed so Suite 159 Clinic doesn't pre-empt Wave 48 steps
  buildBoxRoom(s, cx - 12, cy + 5, 3, 4, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 11, cy + 6, 'med_bed');

  // Power grid with generous headroom
  for (let i = 0; i < 4; i++) {
    placeStruct(s, cx - 15, cy - 3 + i, 'solar_panel');
  }
  for (let i = 0; i < 3; i++) {
    placeStruct(s, cx - 16, cy - 3 + i, 'battery');
  }
  s.batteryCharge = 1200;

  s.day = day;
  s.hour = 11;
  s.season = 'spring';
  s.gameTime = day * 600;
  s.speed = 1;
  s.nextEventAt = 1e7;
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.raidsDefeated = 0;
  if (s.stats) s.stats.raidersDefeated = 0;

  Object.assign(s.resources, {
    wood: 520,
    stone: 460,
    steel: 520,
    meal: crewCount * 6,
    raw_food: 40,
    medicine: 12,
    silver: 420,
    component: 16,
    chemfuel: 30,
  });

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

export function runWave48MasterCitySchoolTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: unknown, msg: string) => {
    assertions++;
    if (!cond) failures.push(String(msg));
  };

  // =========================================================================
  // 1. PURE DETERMINISTIC CITY MASTERPLAN: 6 DISJOINT DISTRICTS & 2-TILE AVENUES
  // =========================================================================
  {
    const s = makeWave48Colony(480101, 10, 5);
    const planA = computeCityMasterplan(s);
    const planB = computeCityMasterplan(s);

    check(
      planA.districtList.length === 6 &&
        MASTERPLAN_DISTRICT_IDS.every((id) => Boolean(planA.districts[id])),
      'computeCityMasterplan exposes all 6 required districts'
    );
    check(
      planA.anchor.x === planB.anchor.x &&
        planA.anchor.y === planB.anchor.y &&
        planA.reservedAvenueTiles.size === planB.reservedAvenueTiles.size,
      'computeCityMasterplan is 100% deterministic across repeated calls'
    );
    check(
      planA.avenues.length === 4 &&
        planA.avenues.every((a) => a.width === 2) &&
        planA.avenues.some((a) => a.id === 'main_ns_avenue' && a.primary && a.bounds.width === 2) &&
        planA.avenues.some((a) => a.id === 'grand_ew_boulevard' && a.primary && a.bounds.height === 2),
      'Masterplan defines 2-tile wide North-South Main Avenue, East-West Grand Boulevard & block boulevards'
    );

    // Exhaustive pairwise tile-level disjointness check across all 6 districts AND reserved avenues!
    const tileOwner = new Map<string, MasterplanDistrictId>();
    let districtOverlapCount = 0;
    let districtAvenueOverlapCount = 0;
    for (const d of planA.districtList) {
      check(
        d.bounds.width > 0 && d.bounds.height > 0 && d.rects.length >= 1,
        `District ${d.id} has non-empty orthogonal bounds`
      );
      for (const rect of d.rects) {
        for (let y = rect.y; y < rect.y + rect.height; y++) {
          for (let x = rect.x; x < rect.x + rect.width; x++) {
            const key = masterplanTileKey(x, y);
            if (planA.reservedAvenueTiles.has(key)) districtAvenueOverlapCount++;
            const prev = tileOwner.get(key);
            if (prev && prev !== d.id) districtOverlapCount++;
            tileOwner.set(key, d.id);
          }
        }
      }
    }
    check(
      districtOverlapCount === 0,
      `All 6 Masterplan districts are 100% non-overlapping (overlap tiles=${districtOverlapCount})`
    );
    check(
      districtAvenueOverlapCount === 0,
      `Zero Masterplan district tiles overlap reserved 2-tile avenues (overlap=${districtAvenueOverlapCount})`
    );

    // scoreMasterplanPlot rewards aligned in-district avenue-facing plots and heavily penalizes avenue overlap / sprawl
    const cx = planA.anchor.x;
    const cy = planA.anchor.y;
    const indAlignedAvenue = scoreMasterplanPlot(planA, 'industrial_xeno', cx + 2, cy - 5, 6, 5);
    const indShiftedNorth = scoreMasterplanPlot(planA, 'industrial_xeno', cx + 2, cy - 7, 6, 5);
    const indWrongDistrict = scoreMasterplanPlot(planA, 'industrial_xeno', cx - 8, cy + 4, 6, 5);
    const indOverlapsMainAve = scoreMasterplanPlot(planA, 'industrial_xeno', cx - 2, cy - 5, 6, 5);
    const indDiagonalSprawl = scoreMasterplanPlot(planA, 'industrial_xeno', cx + 19, cy + 16, 6, 5);

    check(
      indAlignedAvenue > indShiftedNorth,
      `Avenue-facing industrial plot (${indAlignedAvenue}) beats off-avenue industrial plot (${indShiftedNorth})`
    );
    check(
      indAlignedAvenue > indWrongDistrict && indShiftedNorth > indWrongDistrict,
      `Proper district plots (${indAlignedAvenue}, ${indShiftedNorth}) beat wrong-district plot (${indWrongDistrict})`
    );
    check(
      indOverlapsMainAve < -100 && indOverlapsMainAve < indWrongDistrict,
      `Avenue encroachment is heavily penalized (${indOverlapsMainAve} < -100)`
    );
    check(
      indAlignedAvenue > indDiagonalSprawl && indDiagonalSprawl < 0,
      `Messy diagonal sprawl (${indDiagonalSprawl}) is strongly penalized vs clean grid plot (${indAlignedAvenue})`
    );
    check(
      overlapsMasterplanAvenue(planA, cx + 2, cy - 5, 6, 5) === 0 &&
        overlapsMasterplanAvenue(planA, cx - 2, cy - 5, 6, 5) > 0,
      'overlapsMasterplanAvenue accurately counts reserved avenue tile collisions'
    );

    const schoolAligned = scoreMasterplanPlot(planA, 'children_schoolhouse', cx - 6, cy - 13, 5, 4);
    const schoolWrong = scoreMasterplanPlot(planA, 'children_schoolhouse', cx + 4, cy + 4, 5, 4);
    check(
      schoolAligned > 90 && schoolAligned > schoolWrong,
      `Schoolhouse aligned on North Schoolhouse Avenue (${schoolAligned}) strongly beats wrong district (${schoolWrong})`
    );

    // findMasterplanAvenuePavingTiles never overwrites crops, walls, structures, or water!
    const cropX = cx + 3;
    const cropY = cy;
    s.tiles[cropY][cropX].zone = 'grow';
    s.tiles[cropY][cropX].natural = 'crop_rice';
    const wallX = cx + 4;
    const wallY = cy;
    placeStruct(s, wallX, wallY, 'stone_wall');
    const waterX = cx + 5;
    const waterY = cy;
    s.tiles[waterY][waterX].terrain = 'water';
    markGridDirty(s);

    const stonePave = findMasterplanAvenuePavingTiles(s, planA, 12);
    check(
      stonePave.length === 12 && stonePave.every((p) => p.structure === 'stone_floor'),
      `findMasterplanAvenuePavingTiles selects 12 stone_floor tiles when stone & stonecutting are ready (got ${stonePave.length})`
    );
    check(
      stonePave.every((p) => isMasterplanAvenueTile(planA, p.x, p.y)),
      'Every planned paving tile lies strictly on a reserved 2-tile Masterplan avenue'
    );
    check(
      !stonePave.some((p) => (p.x === cropX && p.y === cropY) || (p.x === wallX && p.y === wallY) || (p.x === waterX && p.y === waterY) || (p.x === cx && p.y === cy)),
      'Avenue paving NEVER overwrites crops, walls, water, or campfire structures'
    );

    // Zero resources -> 0 paving tiles (zero freebies!)
    const prevStone = s.resources.stone;
    const prevWood = s.resources.wood;
    s.resources.stone = 0;
    s.resources.wood = 0;
    check(
      findMasterplanAvenuePavingTiles(s, planA, 6).length === 0,
      'findMasterplanAvenuePavingTiles returns empty when colony has 0 stone and 0 wood'
    );
    s.resources.wood = 30;
    const woodPave = findMasterplanAvenuePavingTiles(s, planA, 6);
    check(
      woodPave.length === 6 && woodPave.every((p) => p.structure === 'wood_floor'),
      'findMasterplanAvenuePavingTiles falls back cleanly to wood_floor when stone is depleted'
    );
    s.resources.stone = prevStone;
    s.resources.wood = prevWood;

    // Pure read-only getCityMasterplanReport
    const resourcesBefore = JSON.stringify(s.resources);
    const report = getCityMasterplanReport(s);
    check(
      JSON.stringify(s.resources) === resourcesBefore &&
        report.layoutScore >= 0 &&
        report.layoutScore <= 100 &&
        report.avenueCompletionPct >= 0 &&
        report.avenueCompletionPct <= 100,
      `getCityMasterplanReport is read-only with bounded scores (${report.summary})`
    );
    check(
      report.specializedRooms.residential >= 1 &&
        report.specializedRooms.workshop >= 1 &&
        report.specializedRooms.civic >= 1 &&
        report.specializedRooms.storage >= 1 &&
        report.specializedRooms.schoolhouse === 0 &&
        report.nextPlannedRoom?.id === 'children_schoolhouse',
      `Masterplan report tracks built rooms and recommends children_schoolhouse next (got ${JSON.stringify(report.nextPlannedRoom)})`
    );
  }

  // =========================================================================
  // 2. DAY 6+ AUTOMATED INDOOR CHILDREN'S SCHOOLHOUSE & PLAYROOM (REAL COSTS!)
  // =========================================================================
  {
    // 2A. Day 5 strict isolation (Day 1-5 untouched)
    const day5 = makeWave48Colony(480201, CHILDREN_SCHOOLHOUSE_MIN_DAY - 1, 4);
    activateAutopilot(day5);
    stepCivilizationArchitect(day5);
    const day5SchoolBps = getColonyIndex(day5).blueprints.filter(
      (b) => b.blueprint?.structure === 'school_desk' || b.blueprint?.projectId?.includes('children_schoolhouse')
    );
    check(
      day5SchoolBps.length === 0 && !hasChildrenSchoolhouse(day5),
      'Day 5 (< 6) strictly isolated: places ZERO children_schoolhouse / school_desk blueprints'
    );
    stopAutopilot(day5);
    endHandsFree(day5);

    // 2B. Suite 61 silence: hands-free without autopilot.enabled does NOT build schoolhouse
    const quiet = makeWave48Colony(480202, 6, 4);
    startHandsFree(quiet);
    stepCivilizationArchitect(quiet);
    const quietSchoolBps = getColonyIndex(quiet).blueprints.filter(
      (b) => b.blueprint?.structure === 'school_desk' || b.blueprint?.projectId?.includes('children_schoolhouse')
    );
    check(
      quietSchoolBps.length === 0,
      'Suite 61 silence: hands-free without autopilot.enabled does NOT build children_schoolhouse'
    );
    endHandsFree(quiet);

    // 2C. Day 6 Autopilot builds 5x4 enclosed Indoor Children's Schoolhouse & Playroom cleanly aligned to grid!
    const day6 = makeWave48Colony(480203, 6, 4);
    day6.research.unlocked.precision_turrets = false;
    const plan6 = computeCityMasterplan(day6);
    const woodBefore = day6.resources.wood;
    const stoneBefore = day6.resources.stone;
    const steelBefore = day6.resources.steel;
    activateAutopilot(day6);

    const acted = stepCivilizationArchitect(day6);
    const bps = getColonyIndex(day6).blueprints;
    const schoolBps = bps.filter((b) => b.blueprint?.projectId?.includes('children_schoolhouse'));
    check(
      acted && schoolBps.length === 20,
      `Day 6 Autopilot planned full 5x4 (20-cell) Indoor Children's Schoolhouse & Playroom (got ${schoolBps.length})`
    );
    check(
      schoolBps.some((b) => b.blueprint?.structure === 'school_desk') &&
        schoolBps.some((b) => b.blueprint?.structure === 'table') &&
        schoolBps.some((b) => b.blueprint?.structure === 'shelf') &&
        schoolBps.some((b) => b.blueprint?.structure === 'lamp' || b.blueprint?.structure === 'torch') &&
        schoolBps.some((b) => b.blueprint?.structure === 'door'),
      'Schoolhouse contains school_desk + table + shelf + lamp/torch + door'
    );

    // Exact real resource deductions (zero freebies!)
    const expectedWood = schoolBps.reduce((s, b) => s + (STRUCTURES[b.blueprint!.structure].cost.wood ?? 0), 0);
    const expectedStone = schoolBps.reduce((s, b) => s + (STRUCTURES[b.blueprint!.structure].cost.stone ?? 0), 0);
    const expectedSteel = schoolBps.reduce((s, b) => s + (STRUCTURES[b.blueprint!.structure].cost.steel ?? 0), 0);
    check(
      woodBefore - day6.resources.wood === expectedWood &&
        stoneBefore - day6.resources.stone === expectedStone &&
        steelBefore - day6.resources.steel === expectedSteel &&
        expectedSteel >= 4,
      `Schoolhouse paid exact real costs (wood=${woodBefore - day6.resources.wood}/${expectedWood}, stone=${stoneBefore - day6.resources.stone}/${expectedStone}, steel=${steelBefore - day6.resources.steel}/${expectedSteel})`
    );

    // Zero overlap with reserved 2-tile avenues & cleanly inside children_schoolhouse district!
    const overlapAvenue = schoolBps.filter((b) => isMasterplanAvenueTile(plan6, b.x, b.y)).length;
    const inSchoolDistrict = schoolBps.filter((b) =>
      isTileInMasterplanDistrict(plan6, 'children_schoolhouse', b.x, b.y)
    ).length;
    const doorBp = schoolBps.find((b) => b.blueprint?.structure === 'door')!;
    check(
      overlapAvenue === 0 && inSchoolDistrict === 20,
      `Schoolhouse sits 100% inside children_schoolhouse district with 0 avenue overlap (${inSchoolDistrict}/20 in district, ${overlapAvenue} on avenue)`
    );
    check(
      Boolean(doorBp) && isMasterplanAvenueTile(plan6, doorBp.x, doorBp.y + 1),
      `Schoolhouse front door (${doorBp?.x},${doorBp?.y}) opens directly onto the 2-tile North Schoolhouse Avenue!`
    );

    // Finish construction and verify enclosure, sweeper safety & Masterplan report
    finishBlueprints(day6, day6.pawns[0].id);
    day6.gameTime += 5;
    stepCivilizationArchitect(day6);
    const deskTile = getColonyIndex(day6).structureTiles.school_desk?.[0];
    check(
      hasChildrenSchoolhouse(day6) &&
        Boolean(deskTile) &&
        isTileEnclosed(day6, deskTile!.x, deskTile!.y),
      'Completed Indoor Children’s Schoolhouse & Playroom has an enclosed school_desk'
    );
    const reportAfterSchool = getCityMasterplanReport(day6);
    check(
      reportAfterSchool.specializedRooms.schoolhouse === 1 && reportAfterSchool.avenueEncroachments === 0,
      `Masterplan report records 1 completed schoolhouse and 0 avenue encroachments (${reportAfterSchool.summary})`
    );

    stopAutopilot(day6);
    endHandsFree(day6);
  }

  // =========================================================================
  // 3. ALIGNED SPECIALIZED ROOMS + DAY 12+ 2-TILE AVENUE PAVING + ZERO STUCK BPS
  // =========================================================================
  {
    // 3A. Day 11 (< 12) does NOT run Masterplan 2-tile avenue paving
    const day11 = makeWave48Colony(480301, MASTERPLAN_AVENUE_PAVING_MIN_DAY - 1, 5);
    // Pre-satisfy schoolhouse, storage, and defenses to isolate avenue paving day gate
    const c11 = computeCityMasterplan(day11).anchor;
    buildBoxRoom(day11, c11.x - 6, c11.y - 13, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(day11, c11.x - 4, c11.y - 12, 'school_desk');
    buildBoxRoom(day11, c11.x + 2, c11.y + 2, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(day11, c11.x + 3, c11.y + 3, 'shelf');
    placeStruct(day11, c11.x + 4, c11.y + 3, 'shelf');
    placeStruct(day11, c11.x + 5, c11.y + 3, 'shelf');
    day11.resources.wood = 600;
    day11.resources.stone = 600;
    markGridDirty(day11);
    activateAutopilot(day11);
    stepCivilizationArchitect(day11);
    const day11AveBps = getColonyIndex(day11).blueprints.filter((b) =>
      b.blueprint?.projectId?.includes('masterplan_ave_')
    );
    check(
      day11AveBps.length === 0,
      'Day 11 (< 12) strictly gated out from Masterplan 2-tile avenue paving'
    );
    stopAutopilot(day11);
    endHandsFree(day11);

    // 3B. Day 12+ multi-cycle growth: builds aligned specialized rooms + outdoor play yard + paves 2-tile stone avenues with ZERO stuck blueprints!
    const city = makeWave48Colony(480302, 12, 5);
    const planCity = computeCityMasterplan(city);
    const cx = planCity.anchor.x;
    const cy = planCity.anchor.y;
    // Place a protected crop right beside an avenue to prove paving never overwrites crops
    city.tiles[cy][cx + 4].zone = 'grow';
    city.tiles[cy][cx + 4].natural = 'crop_rice';
    city.resources.wood = 1200;
    city.resources.stone = 1200;
    city.resources.steel = 900;
    city.resources.component = 4;
    markGridDirty(city);
    activateAutopilot(city);

    const beforeReport = getCityMasterplanReport(city);
    let sawMasterplanAvenueBatch = false;
    let totalSweptDeadPockets = 0;

    for (let step = 0; step < 36; step++) {
      if (city.resources.wood < 300) city.resources.wood = 700;
      if (city.resources.stone < 300) city.resources.stone = 700;
      if (city.resources.steel < 300) city.resources.steel = 700;
      city.gameTime += 5;
      const stonePre = city.resources.stone;
      const woodPre = city.resources.wood;
      stepCivilizationArchitect(city);

      const activeBps = getColonyIndex(city).blueprints;
      if (activeBps.length > 0) {
        if (activeBps.some((b) => b.blueprint?.projectId?.includes('masterplan_ave_'))) {
          sawMasterplanAvenueBatch = true;
          const expStone = activeBps.reduce((sum, b) => sum + (STRUCTURES[b.blueprint!.structure].cost.stone ?? 0), 0);
          const expWood = activeBps.reduce((sum, b) => sum + (STRUCTURES[b.blueprint!.structure].cost.wood ?? 0), 0);
          check(
            activeBps.length <= 6 &&
              stonePre - city.resources.stone === expStone &&
              woodPre - city.resources.wood === expWood,
            `Masterplan avenue paving batch (${activeBps.length} <= 6) deducted exact real stone/wood costs`
          );
        }
        // Verify ZERO blueprints are swept as unreachable dead pockets!
        const sweep = sweepStuckUnreachableBlueprints(city);
        totalSweptDeadPockets += sweep.swept;
        finishBlueprints(city, city.pawns[0].id);
        city.gameTime += 1;
        stepCivilizationArchitect(city);
      }
      if (
        sawMasterplanAvenueBatch &&
        hasChildrenSchoolhouse(city) &&
        getCityMasterplanReport(city).avenueCompletionPct >= 20 &&
        (getColonyIndex(city).structureCounts.horseshoe_pin ?? 0) >= 1
      ) {
        break;
      }
    }

    const afterReport = getCityMasterplanReport(city);
    check(sawMasterplanAvenueBatch, 'Day 12+ Autopilot autonomously paved Masterplan 2-tile avenue batch');
    check(
      afterReport.avenueCompletionPct > beforeReport.avenueCompletionPct && afterReport.pavedAvenueTiles >= 6,
      `Avenue paving raised avenueCompletionPct (${beforeReport.avenueCompletionPct}% -> ${afterReport.avenueCompletionPct}%, paved=${afterReport.pavedAvenueTiles})`
    );
    check(
      afterReport.avenueEncroachments === 0,
      `All auto-built rooms avoided primary 2-tile avenues (encroachments=${afterReport.avenueEncroachments})`
    );
    check(
      afterReport.specializedRooms.schoolhouse >= 1 &&
        afterReport.specializedRooms.storage >= 2 &&
        (getColonyIndex(city).structureCounts.horseshoe_pin ?? 0) >= 1,
      `Colony built Schoolhouse + Outdoor Play Yard + expanded Storage Quarter (${afterReport.summary})`
    );
    check(
      city.tiles[cy][cx + 4].zone === 'grow' && city.tiles[cy][cx + 4].natural === 'crop_rice',
      'Masterplan avenue paving strictly preserved existing crop tiles'
    );
    check(
      totalSweptDeadPockets === 0 && getColonyIndex(city).blueprints.length === 0,
      `Zero unreachable dead-pocket blueprints generated across 36 city expansion cycles (swept=${totalSweptDeadPockets})`
    );
    check(
      afterReport.layoutScore > beforeReport.layoutScore,
      `Masterplan layout score improved cleanly (${beforeReport.layoutScore} -> ${afterReport.layoutScore})`
    );

    stopAutopilot(city);
    endHandsFree(city);
  }

  // =========================================================================
  // 4. DAY 14+ AUTOMATED PHYSICAL ALIEN PRODUCTION & POWER FACILITIES
  // =========================================================================
  {
    const attachAlienSalvage = (s: GameState) => {
      (s as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
        alienAscension: {
          v: 1,
          d: s.day,
          p: {
            v: 1,
            s: 4848,
            d: s.day,
            sv: [2, 2, 2, 2],
            u: [0, 4, 8, 11],
            ad: null,
            eq: [0, 0, 0, 0],
            an: [],
            tr: [0, 0, 0],
            cv: [0, 0, 0, 0, 0, 0],
            pr: [],
            ch: [],
            st: [2, 0, 0, 0],
          },
        },
      };
    };

    const prepMatureForAlien = (seed: number, day: number): GameState => {
      const s = makeWave48Colony(seed, day, 5);
      const cx = computeCityMasterplan(s).anchor.x;
      const cy = computeCityMasterplan(s).anchor.y;
      // Pre-satisfy schoolhouse, storage rooms, and layered defenses so Alien auto-building triggers immediately!
      buildBoxRoom(s, cx - 6, cy - 13, 5, 4, 'stone_wall', 'stone_floor');
      placeStruct(s, cx - 4, cy - 12, 'school_desk');
      buildBoxRoom(s, cx + 8, cy + 5, 5, 4, 'stone_wall', 'stone_floor');
      placeStruct(s, cx + 9, cy + 6, 'shelf');
      placeStruct(s, cx + 10, cy + 6, 'shelf');
      placeStruct(s, cx + 11, cy + 6, 'shelf');
      buildBoxRoom(s, cx + 2, cy + 2, 6, 3, 'stone_wall', 'stone_floor');
      for (let dx = 1; dx <= 4; dx++) s.tiles[cy + 3][cx + 2 + dx].zone = 'stockpile';
      placeStruct(s, cx + 3, cy + 3, 'shelf');
      // Satisfy materials_warehouse via spacious indoor stockpile
      buildBoxRoom(s, cx + 8, cy + 1, 6, 4, 'stone_wall', 'stone_floor');
      for (let dx = 1; dx <= 4; dx++) {
        s.tiles[cy + 2][cx + 8 + dx].zone = 'stockpile';
        s.tiles[cy + 3][cx + 8 + dx].zone = 'stockpile';
      }
      // Satisfy layered defenses
      placeStruct(s, cx - 14, cy + 11, 'mortar');
      for (let i = 0; i < 6; i++) placeStruct(s, cx - 10 + i * 2, cy + 12, 'sandbag');
      for (let i = 0; i < 4; i++) placeStruct(s, cx - 8 + i * 2, cy + 13, 'spike_trap');
      for (let i = 0; i < 2; i++) placeStruct(s, cx - 6 + i * 5, cy + 11, 'turret');
      // Satisfy Wave 27/28 benches
      placeStruct(s, cx + 4, cy - 3, 'biofuel_refinery');
      placeStruct(s, cx + 5, cy - 3, 'fabrication_bench');
      placeStruct(s, cx + 4, cy - 2, 'electric_smelter');
      placeStruct(s, cx + 12, cy - 3, 'deep_drill');
      // Satisfy Wave 31E road paving initial count
      for (let x = cx - 4; x <= cx + 4; x++) {
        if (!s.tiles[cy + 1][x].structure) s.tiles[cy + 1][x].terrain = 'stone_floor';
      }
      s.resources.wood = 900;
      s.resources.stone = 900;
      s.resources.steel = 1200;
      s.resources.silver = 1000;
      s.resources.component = 40;
      markGridDirty(s);
      return s;
    };

    // 4A. Day 13 (< 14) isolation: ZERO Alien facility blueprints even with Alien salvage!
    const day13 = prepMatureForAlien(480401, ALIEN_FACILITY_AUTO_MIN_DAY - 1);
    attachAlienSalvage(day13);
    check(hasAlienSalvageOrTechUnlocked(day13).hasAccess, 'Passive reader detects Alien salvage payload cleanly');
    activateAutopilot(day13);
    stepCivilizationArchitect(day13);
    const day13AlienBps = getColonyIndex(day13).blueprints.filter((b) =>
      ['xeno_lab', 'zero_point_gen', 'xeno_forge', 'synth_kitchen', 'android_cradle', 'dream_dome'].includes(
        b.blueprint?.structure ?? ''
      )
    );
    check(day13AlienBps.length === 0, 'Day 13 (< 14) strictly blocked from auto-building Alien facilities');
    stopAutopilot(day13);
    endHandsFree(day13);

    // 4B. Day 14 WITHOUT Alien salvage/blueprints -> ZERO Alien facility blueprints!
    const noAlien = prepMatureForAlien(480402, 14);
    check(!hasAlienSalvageOrTechUnlocked(noAlien).hasAccess, 'Passive reader returns false when no Alien salvage exists');
    activateAutopilot(noAlien);
    stepCivilizationArchitect(noAlien);
    const noAlienBps = getColonyIndex(noAlien).blueprints.filter((b) =>
      ['xeno_lab', 'zero_point_gen', 'xeno_forge', 'synth_kitchen', 'android_cradle', 'dream_dome'].includes(
        b.blueprint?.structure ?? ''
      )
    );
    check(noAlienBps.length === 0, 'Without Alien salvage/tech unlocked, Day 14 places ZERO Alien facilities');
    stopAutopilot(noAlien);
    endHandsFree(noAlien);

    // 4C. Modular Starship priority shield: Alien facilities NEVER block Modular Starship assembly!
    const shipFirst = prepMatureForAlien(480403, 16);
    attachAlienSalvage(shipFirst);
    shipFirst.research.unlocked.starship = true;
    activateAutopilot(shipFirst);
    stepCivilizationArchitect(shipFirst);
    const shipFirstBps = getColonyIndex(shipFirst).blueprints;
    check(
      shipFirstBps.some((b) => b.blueprint?.structure === 'ship_reactor') &&
        !shipFirstBps.some((b) => b.blueprint?.structure === 'xeno_lab' || b.blueprint?.structure === 'zero_point_gen'),
      `Modular Starship reactor strictly takes priority over Alien facilities (got ${shipFirstBps.map((b) => b.blueprint?.structure).join(',')})`
    );
    check(!getModularShipChecklist(shipFirst).hullComplete, 'Incomplete Starship hull keeps Alien facilities yielded');
    stopAutopilot(shipFirst);
    endHandsFree(shipFirst);

    // 4D. Suite 110 weaponQueue & reserve shields strictly block Alien facilities (zero freebies!)
    const lowAlien = prepMatureForAlien(480404, 15);
    attachAlienSalvage(lowAlien);
    lowAlien.resources.component = 3; // Below cost(4) + reserve(2) = 6
    activateAutopilot(lowAlien);
    stepCivilizationArchitect(lowAlien);
    const lowAlienBps = getColonyIndex(lowAlien).blueprints.filter((b) =>
      ['xeno_lab', 'zero_point_gen', 'xeno_forge', 'synth_kitchen', 'android_cradle', 'dream_dome'].includes(
        b.blueprint?.structure ?? ''
      )
    );
    check(
      lowAlienBps.length === 0 && lowAlien.resources.component === 3,
      'Low Component reserve strictly blocks Alien facilities with 0 debit'
    );
    lowAlien.resources.component = 40;
    queueWeapon(lowAlien, 'rifle', false);
    lowAlien.gameTime += 5;
    stepCivilizationArchitect(lowAlien);
    const wqAlienBps = getColonyIndex(lowAlien).blueprints.filter((b) =>
      ['xeno_lab', 'zero_point_gen', 'xeno_forge', 'synth_kitchen', 'android_cradle', 'dream_dome'].includes(
        b.blueprint?.structure ?? ''
      )
    );
    check(wqAlienBps.length === 0, 'Active weaponQueue defense shield strictly blocks Alien facility builds');
    stopAutopilot(lowAlien);
    endHandsFree(lowAlien);

    // 4E. Mature Day 15 colony with Alien salvage & full reserves automatically builds xeno_lab, zero_point_gen, xeno_forge, synth_kitchen, android_cradle, dream_dome!
    const alienCity = prepMatureForAlien(480405, 15);
    attachAlienSalvage(alienCity);
    const planAlien = computeCityMasterplan(alienCity);
    activateAutopilot(alienCity);

    const builtAlienSet = new Set<StructureType>();
    let allExactCosts = true;
    let allAlignedNonAvenue = true;

    for (let step = 0; step < 18 && builtAlienSet.size < 6; step++) {
      alienCity.gameTime += 5;
      const st0 = alienCity.resources.steel;
      const sv0 = alienCity.resources.silver;
      const cp0 = alienCity.resources.component ?? 0;
      stepCivilizationArchitect(alienCity);
      const bps = getColonyIndex(alienCity).blueprints;
      if (bps.length > 0) {
        const bp = bps[0];
        const stType = bp.blueprint!.structure;
        if (
          ['xeno_lab', 'zero_point_gen', 'xeno_forge', 'synth_kitchen', 'android_cradle', 'dream_dome'].includes(
            stType
          )
        ) {
          const def = STRUCTURES[stType];
          if (
            st0 - alienCity.resources.steel !== (def.cost.steel ?? 0) ||
            sv0 - alienCity.resources.silver !== (def.cost.silver ?? 0) ||
            cp0 - (alienCity.resources.component ?? 0) !== (def.cost.component ?? 0)
          ) {
            allExactCosts = false;
          }
          const expectedDistrict: MasterplanDistrictId =
            stType === 'dream_dome' ? 'civic_square' : 'industrial_xeno';
          if (
            isMasterplanAvenueTile(planAlien, bp.x, bp.y) ||
            !isTileInMasterplanDistrict(planAlien, expectedDistrict, bp.x, bp.y)
          ) {
            allAlignedNonAvenue = false;
          }
          builtAlienSet.add(stType);
        }
        finishBlueprints(alienCity, alienCity.pawns[0].id);
        alienCity.gameTime += 1;
        stepCivilizationArchitect(alienCity);
      }
    }

    const alienSummary = getAlienPhysicalGridSummary(alienCity);
    const alienPower = getColonyPowerBreakdown(alienCity);
    const alienReport = getCityMasterplanReport(alienCity);
    check(
      builtAlienSet.has('xeno_lab') &&
        builtAlienSet.has('zero_point_gen') &&
        builtAlienSet.has('xeno_forge') &&
        builtAlienSet.has('synth_kitchen') &&
        builtAlienSet.has('android_cradle') &&
        builtAlienSet.has('dream_dome'),
      `Mature Alien colony auto-built all 6 physical Alien facilities (built: ${Array.from(builtAlienSet).join(', ')})`
    );
    check(allExactCosts, 'Every auto-built physical Alien facility deducted exact Steel, Silver, and Component costs (zero freebies!)');
    check(
      allAlignedNonAvenue,
      'Every auto-built Alien facility was placed inside its proper Masterplan block (industrial_xeno / civic_square) with 0 avenue overlap'
    );
    check(
      alienSummary.zeroPointPowerW === 5000 && alienPower.zeroPointW === 5000,
      `Operational auto-built Zero-Point Reactor outputs +5,000W clean power (got ${alienSummary.zeroPointPowerW}W / ${alienPower.zeroPointW}W)`
    );
    check(
      alienReport.specializedRooms.xeno >= 1 && alienReport.xenoFacilitiesBuilt >= 6,
      `City Masterplan Report credits Alien/Xeno quarter completion (xenoRooms=${alienReport.specializedRooms.xeno}, facilities=${alienReport.xenoFacilitiesBuilt})`
    );

    stopAutopilot(alienCity);
    endHandsFree(alienCity);
  }

  // =========================================================================
  // 5. autoIndustry.ts: SCHOOLHOUSE SCHOOLING BOOST & SYNTH-KITCHEN MEAL BOOST
  // =========================================================================
  {
    const attachChild = (s: GameState, schoolingPct: number) => {
      (s as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
        dynastyInnov: {
          v: 1,
          d: s.day,
          i: [],
          c: [{ id: 'kid-sora', n: 'Sora', st: 1, sc: schoolingPct }],
        },
      };
    };

    // 5A. Baseline schooling without school_desk (-12 Silver, +15% schooling, schoolhouseBonusApplied=false)
    const noDesk = makeWave48Colony(480501, 14, 4);
    attachChild(noDesk, 40);
    activateAutopilot(noDesk);
    check(!hasOperationalEnclosedSchoolDesk(noDesk), 'hasOperationalEnclosedSchoolDesk is false without school_desk');
    const silverNoDesk0 = noDesk.resources.silver;
    const resBase = stepAutonomousInnovationAndDynasty(noDesk);
    check(
      resBase.acted &&
        resBase.kind === 'sponsor_schooling' &&
        resBase.schoolhouseBonusApplied === false &&
        resBase.silverSpent === AUTO_SCHOOLING_SILVER_COST &&
        silverNoDesk0 - noDesk.resources.silver === AUTO_SCHOOLING_SILVER_COST &&
        resBase.schoolingAfterPct === 40 + AUTO_SCHOOLING_BOOST_PCT,
      `Baseline child schooling preserved (-12 Silver, +15% -> 55%, got ${JSON.stringify(resBase)})`
    );
    releaseIndustry(noDesk);
    stopAutopilot(noDesk);
    endHandsFree(noDesk);

    // 5B. Operational enclosed school_desk boosts autonomous schooling (-10 Silver, +25% up to 95%, zero Day 1-9 side effects!)
    const withDesk = makeWave48Colony(480502, 8, 4);
    const cx = withDesk.landing!.x;
    const cy = withDesk.landing!.y;
    // Outdoor school_desk does NOT qualify as enclosed Schoolhouse
    placeStruct(withDesk, cx + 10, cy - 11, 'school_desk');
    markGridDirty(withDesk);
    check(!hasOperationalEnclosedSchoolDesk(withDesk), 'Outdoor school_desk does NOT qualify as enclosed Indoor Schoolhouse');

    // Day 8 with enclosed school_desk still has ZERO Day 1-9 side effects!
    buildBoxRoom(withDesk, cx - 6, cy - 13, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(withDesk, cx - 4, cy - 12, 'school_desk');
    markGridDirty(withDesk);
    attachChild(withDesk, 60);
    activateAutopilot(withDesk);
    check(hasOperationalEnclosedSchoolDesk(withDesk), 'Enclosed operational school_desk detected cleanly');
    const day8Res = stepAutonomousInnovationAndDynasty(withDesk);
    check(!day8Res.acted && day8Res.reason === 'day_gate', 'Zero Day 1-9 side effects on autonomous schooling');

    // Day 14 with enclosed school_desk -> +25% schooling (60% -> 85%), -10 Silver!
    withDesk.day = 14;
    withDesk.gameTime = 14 * 600;
    const silverDesk0 = withDesk.resources.silver;
    const resBoost = stepAutonomousInnovationAndDynasty(withDesk);
    check(
      resBoost.acted &&
        resBoost.kind === 'sponsor_schooling' &&
        resBoost.schoolhouseBonusApplied === true &&
        resBoost.silverSpent === AUTO_SCHOOLING_SCHOOLHOUSE_SILVER_COST &&
        silverDesk0 - withDesk.resources.silver === AUTO_SCHOOLING_SCHOOLHOUSE_SILVER_COST &&
        resBoost.schoolingBeforePct === 60 &&
        resBoost.schoolingAfterPct === 60 + AUTO_SCHOOLING_SCHOOLHOUSE_BOOST_PCT,
      `Operational enclosed school_desk boosts schooling (+25% to 85%, -10 Silver, got ${JSON.stringify(resBoost)})`
    );

    // Honors threshold: at 85% (>= 80% baseline!), enclosed schoolhouse STILL tutors up to 95%!
    withDesk.gameTime += 40;
    const resHonors = stepAutonomousInnovationAndDynasty(withDesk);
    check(
      resHonors.acted && resHonors.schoolingBeforePct === 85 && resHonors.schoolingAfterPct === 100,
      `Enclosed schoolhouse tutors child above 80% baseline toward honors readiness (85% -> ${resHonors.schoolingAfterPct}%)`
    );
    releaseIndustry(withDesk);
    stopAutopilot(withDesk);
    endHandsFree(withDesk);

    // 5C. Day 14+ Reserve-Shielded Molecular Synth-Kitchen Meal Boost (-10 raw_food -> +14 meal, zero freebies!)
    const synthCol = makeWave48Colony(480503, AUTO_SYNTH_KITCHEN_MIN_DAY - 1, 5);
    placeStruct(synthCol, synthCol.landing!.x + 5, synthCol.landing!.y - 3, 'synth_kitchen');
    synthCol.resources.raw_food = 34;
    synthCol.resources.meal = 4;
    markGridDirty(synthCol);
    activateAutopilot(synthCol);

    // Day 13 gate
    const synthDay13 = stepAutonomousSynthKitchen(synthCol);
    check(
      !synthDay13.acted && synthDay13.reason === 'day_gate' && synthCol.resources.raw_food === 34 && synthCol.resources.meal === 4,
      'Day 13 (< 14) blocked from autonomous Synth-Kitchen with zero mutation'
    );

    // Day 14 trader care silence (Suite 61)
    synthCol.day = 14;
    synthCol.gameTime = 14 * 600;
    synthCol.care = { active: { kind: 'trader' } } as unknown as GameState['care'];
    const synthTrader = stepAutonomousSynthKitchen(synthCol);
    check(!synthTrader.acted && synthTrader.reason === 'trader_care', 'Suite 61 trader care silences Synth-Kitchen');
    synthCol.care = undefined;

    // Raw food reserve shield (< 22 raw_food blocked)
    synthCol.resources.raw_food = 18;
    const synthLowRaw = stepAutonomousSynthKitchen(synthCol);
    check(
      !synthLowRaw.acted && synthLowRaw.reason === 'raw_food_reserve_shield' && synthCol.resources.raw_food === 18,
      'Raw food reserve shield (< 22) blocks Synth-Kitchen with zero deduction'
    );

    // Sufficient meals shield (>= residents * 3)
    synthCol.resources.raw_food = 34;
    synthCol.resources.meal = 20;
    const synthFullMeals = stepAutonomousSynthKitchen(synthCol);
    check(
      !synthFullMeals.acted && synthFullMeals.reason === 'meals_sufficient' && synthCol.resources.raw_food === 34,
      'Sufficient meals shield prevents unnecessary Synth-Kitchen batches'
    );

    // Unpowered / solar flare strictly blocks Synth-Kitchen with zero mutation
    synthCol.weather = { type: 'solar_flare', endsAt: 1e7 };
    synthCol.resources.meal = 4;
    const synthFlare = stepAutonomousSynthKitchen(synthCol);
    check(
      !synthFlare.acted && synthFlare.reason === 'unpowered' && synthCol.resources.raw_food === 34,
      'Solar flare strictly blocks Synth-Kitchen with zero deduction'
    );
    synthCol.weather = { type: 'clear', endsAt: 1e7 };

    // Abundant raw_food (34) + low meals (4) -> exact -10 raw_food -> +14 meal!
    synthCol.resources.meal = 4;
    const synthOk = stepAutonomousSynthKitchen(synthCol);
    check(
      synthOk.acted &&
        synthOk.rawFoodSpent === 10 &&
        synthOk.mealsProduced === 14 &&
        synthCol.resources.raw_food === 24 &&
        synthCol.resources.meal === 18,
      `Autonomous Molecular Synth-Kitchen produced +14 meals for exact -10 raw_food (raw=34->${synthCol.resources.raw_food}, meal=4->${synthCol.resources.meal})`
    );

    // Cooldown prevents runaway spam on immediate next tick
    synthCol.resources.meal = 4;
    const synthCd = stepAutonomousSynthKitchen(synthCol);
    check(!synthCd.acted && synthCd.reason === 'cooldown', 'Synth-Kitchen respects 20s bounded cooldown');

    // Manual / non-autopilot mode blocked (Suite 61)
    releaseIndustry(synthCol);
    stopAutopilot(synthCol);
    const synthManual = stepAutonomousSynthKitchen(synthCol);
    check(!synthManual.acted && synthManual.reason === 'not_permitted', 'Manual mode blocks autonomous Synth-Kitchen');
    endHandsFree(synthCol);
  }

  // =========================================================================
  // 6. ARCHITECTURE HYGIENE INVARIANTS (0 Math.random, 0 liveRuntimeBridge)
  // =========================================================================
  {
    const masterplanSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/systems/cityMasterplan.ts'),
      'utf8'
    );
    const neighSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/ai/neighborhood.ts'),
      'utf8'
    );
    const autoIndSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
      'utf8'
    );
    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');

    check(
      !masterplanSrc.includes(forbiddenRng),
      'Zero non-deterministic RNG in src/game/systems/cityMasterplan.ts'
    );
    check(
      !masterplanSrc.includes(forbiddenBridge) &&
        !neighSrc.includes(forbiddenBridge) &&
        !autoIndSrc.includes(forbiddenBridge),
      'Zero runtime-bridge imports across cityMasterplan.ts, neighborhood.ts, and autoIndustry.ts'
    );
    const w48NeighIdx = neighSrc.indexOf('Wave 48 Track 2');
    check(
      w48NeighIdx > 0 && !neighSrc.slice(w48NeighIdx, w48NeighIdx + 12000).includes(forbiddenRng),
      'Zero non-deterministic RNG in new Wave 48 Track 2 neighborhood code'
    );
    const w48AutoIdx = autoIndSrc.indexOf('WAVE 48 TRACK 2');
    check(
      w48AutoIdx > 0 && !autoIndSrc.slice(w48AutoIdx, w48AutoIdx + 4000).includes(forbiddenRng),
      'Zero non-deterministic RNG in new Wave 48 Track 2 autoIndustry code'
    );
  }

  return {
    passed: failures.length === 0,
    assertions,
    summary:
      failures.length === 0
        ? `Wave 48 Track 2 Master City Grid, Indoor Children's Schoolhouse & Alien Facility Auto-Builder PASS (${assertions} assertions): 6 disjoint orthogonal districts separated by 2-tile paved avenues with deterministic scoring, Day 6+ automated Indoor Children's Schoolhouse & Playroom + Outdoor Play Yard with exact real costs, Day 12+ reserve-shielded 2-tile avenue paving with zero stuck blueprints, Day 14+ automated physical Alien Production & Power facilities (xeno_lab, zero_point_gen +5000W, xeno_forge, synth_kitchen, android_cradle, dream_dome) inside Industrial/Xeno & Civic blocks respecting Starship & weaponQueue shields, Schoolhouse schooling boost (+25%/-10 Silver), and reserve-shielded Synth-Kitchen meal booster (-10 raw_food -> +14 meal).`
        : `FAILURES (${failures.length}): ${failures.join(' | ')}`,
  };
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave48MasterCitySchool'));

if (isMain) {
  const res = runWave48MasterCitySchoolTests();
  console.log(res.summary);
  if (!res.passed) process.exit(1);
}
