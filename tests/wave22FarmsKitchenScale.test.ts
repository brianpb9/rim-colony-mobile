import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import {
  computeKitchenScalingOutlook,
  fieldMandate,
  fieldOutlook,
  targetStoveCount,
} from '../src/game/ai/fieldExpansion';
import { startHandsFree } from '../src/game/ai/living';
import { requestPlan, stepProjects } from '../src/game/ai/projects';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import { cropPlan, crops } from '../src/game/fieldCrops';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import {
  BULK_COOK_BATCH,
  BULK_COOK_RAW_COST,
  canBulkCookAtStove,
  finishRecipe,
  gatherIngredient,
  mealTarget,
  setKitchenOrder,
} from '../src/game/recipes';
import { runWithClock } from '../src/game/simulation';
import { deleteSaveSlot, exportSaveJson, saveCopy } from '../src/game/storage';
import type { GameState, StructureType, Tile } from '../src/game/types';

function makeFixture(colonistCount = 3, seed = 22011): GameState {
  const s = runWithClock({ rng: seed, sequence: 1e7, remainder: 0 }, () =>
    createInitialGameState(
      `Wave22FarmKitchen-${seed}`,
      'temperate',
      'chill',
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const template = s.pawns[0];
  while (s.pawns.length < colonistCount) {
    const idx = s.pawns.length;
    s.pawns.push({
      ...structuredClone(template),
      id: `w22-col-${idx}`,
      name: `Settler ${idx + 1}`,
    });
  }
  s.pawns.length = colonistCount;
  s.day = 3;
  s.hour = 10;
  s.season = 'spring';
  s.gameTime = 320;
  s.speed = 1;
  s.nextEventAt = 1e6;
  s.crashPods = [];
  s.groundItems = [];
  s.weather = { type: 'clear', endsAt: 1e6 };
  s.autonomy!.policy.mode = 'manual';
  s.workshop = { next: 1e6, last: {}, favors: {}, results: {} };

  for (const [i, p] of s.pawns.entries()) {
    Object.assign(p, {
      x: s.landing!.x + 0.5 + (i % 3) * 0.4,
      y: s.landing!.y + 1.5 + Math.floor(i / 3) * 0.4,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 92,
      rest: 92,
      joy: 88,
      social: 85,
      mentalBreakUntil: 0,
      carrying: null,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      illness: null,
    });
    p.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: 2,
      miner: 2,
      grower: 1,
      cook: 1,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
    p.skills.cooking = 5;
    p.skills.growing = 5;
    p.skills.construction = 5;
  }
  markGridDirty(s);
  return s;
}

function setStructure(s: GameState, x: number, y: number, type: StructureType) {
  const hp = STRUCTURES[type].maxHp;
  const t = s.tiles[y][x];
  t.terrain = 'grass';
  t.natural = 'none';
  t.zone = 'none';
  t.designation = 'none';
  t.blueprint = null;
  t.fire = 0;
  t.structure = { type, hp, maxHp: hp };
  markGridDirty(s);
  return t;
}

function sowTile(s: GameState, t: Tile) {
  const p = s.pawns[0];
  p.x = t.x + 0.5;
  p.y = t.y + 0.5;
  p.path = [];
  p.job = { type: 'sow', targetX: t.x, targetY: t.y, label: 'Sowing', progress: 2 };
  markGridDirty(s);
  stepSimulation(s, 1 / 30);
}

function stepCouncil(s: GameState) {
  s.gameTime += 1;
  if (s.autonomy) s.autonomy.nextCheck = 0;
  stepProjects(s);
}

export function runWave22FarmsKitchenScaleTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave22FarmsKitchenScale · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Dynamic Population-Scaling Grow Zones across Pop 3 / 6 / 10 / 15
  // =========================================================================
  {
    for (const pop of [3, 6, 10, 15]) {
      const s = makeFixture(pop, 22000 + pop);
      s.resources.meal = pop * 12; // well-stocked
      s.resources.raw_food = 20;
      const o = fieldOutlook(s);
      check(
        o.mouths === pop && o.target === pop * 6,
        `Day 3 spring well-stocked pop ${pop} targets 6 food tiles/resident (${pop * 6}, got ${o.target})`
      );

      // Thin reserves -> 7 tiles/resident
      s.resources.meal = 0;
      s.resources.raw_food = 0;
      const thin = fieldOutlook(s);
      check(
        thin.risk && thin.target === pop * 7,
        `Thin reserves pop ${pop} targets 7 food tiles/resident (${pop * 7}, got ${thin.target})`
      );

      // Autumn approaching winter -> 7 tiles/resident even with decent stock
      s.season = 'autumn';
      s.resources.meal = pop * 12;
      const autumn = fieldOutlook(s);
      check(
        autumn.target === pop * 7,
        `Autumn pop ${pop} targets 7 food tiles/resident (${pop * 7}, got ${autumn.target})`
      );
    }

    // fieldMandate runs from mouths >= 3 under Autopilot/hands-free, but stays false in manual mode
    const s3 = makeFixture(3, 22021);
    check(!fieldMandate(s3), 'Manual mode must not activate fieldMandate');
    activateAutopilot(s3);
    check(fieldMandate(s3), 'Autopilot activates fieldMandate at pop 3');
    const before3 = getColonyIndex(s3).growTiles.length;
    s3.autonomy!.policy.overrides = { dorm: 'manual', desk: 'manual', wood: 'manual', campfire: 'manual', table: 'manual' };
    stepCouncil(s3);
    check(
      getColonyIndex(s3).growTiles.length === before3 + 4,
      `Pop 3 Autopilot expands grow zone by 4 tiles (before=${before3}, after=${getColonyIndex(s3).growTiles.length})`
    );
    stopAutopilot(s3);
    check(!fieldMandate(s3), 'stopAutopilot revokes fieldMandate');
  }

  // =========================================================================
  // 2. Dedicated Cotton/Flax (Fiber) & Yarrow/Aloe (Medicine) Beds + Caps
  // =========================================================================
  {
    const s = makeFixture(4, 22031);
    s.day = 4;
    s.season = 'spring';
    s.resources.meal = 40; // healthy stock -> !risk
    s.resources.raw_food = 20;
    s.autonomy!.policy.overrides = { dorm: 'manual', desk: 'manual', wood: 'manual', campfire: 'manual', table: 'manual' };
    activateAutopilot(s);

    const initialGrow = getColonyIndex(s).growTiles;
    check(initialGrow.length >= 12, `Fixture starts with >= 12 food tiles (got ${initialGrow.length})`);

    // Pop 4 with 12 food tiles & healthy reserves: cap is 1 fiber bed (4 tiles) + 1 med bed (4 tiles)
    const o0 = fieldOutlook(s);
    check(
      o0.targetFiberTiles === 4 && o0.targetMedTiles === 4 && o0.nextPlotGoal === 'fiber',
      `Pop 4 Day 4 targets 4 fiber + 4 med tiles and queues fiber next (got fiber=${o0.targetFiberTiles}, med=${o0.targetMedTiles}, next=${o0.nextPlotGoal})`
    );

    const beforeSet = new Set(getColonyIndex(s).growTiles);
    stepCouncil(s);
    const fiberAdded = getColonyIndex(s).growTiles.filter((t) => !beforeSet.has(t));
    check(
      fiberAdded.length === 4 && fiberAdded.every((t) => crops[cropPlan(t)].product === 'fiber'),
      `First specialty expansion plants a 2x2 fiber bed (cotton/flax), got ${fiberAdded.map((t) => cropPlan(t)).join(',')}`
    );

    // Sow the fiber bed so the next expansion can proceed
    for (const t of fiberAdded) sowTile(s, t);
    stepCouncil(s);
    stepCouncil(s);
    const medAdded = getColonyIndex(s).growTiles.filter((t) => !beforeSet.has(t) && !fiberAdded.includes(t));
    check(
      medAdded.length === 4 && medAdded.every((t) => crops[cropPlan(t)].product === 'medicine'),
      `Second specialty expansion plants a 2x2 medicine bed (yarrow/aloe), got ${medAdded.map((t) => cropPlan(t)).join(',')}`
    );

    // Next expansion returns to food (since fiber/med beds hit their 1-each cap for pop 4!)
    const oAfter = fieldOutlook(s);
    check(
      oAfter.fiberTiles === 4 && oAfter.medTiles === 4 && oAfter.nextPlotGoal === 'food',
      `Specialty beds cap at 1 fiber + 1 med per 4 colonists and resume food expansion (next=${oAfter.nextPlotGoal})`
    );

    // Risk safety: when hungry/thin reserves, food ALWAYS takes precedence over specialty beds
    const sHungry = makeFixture(6, 22032);
    sHungry.day = 4;
    sHungry.resources.meal = 0;
    sHungry.resources.raw_food = 0;
    check(
      fieldOutlook(sHungry).nextPlotGoal === 'food',
      'Thin reserves must prioritize food beds ahead of cotton/yarrow'
    );
  }

  // =========================================================================
  // 3. Multi-Stove Kitchen Scaling (Pop 1-5 -> 1, Pop 6-10 -> 2, Pop 11+ -> 3)
  // =========================================================================
  {
    check(targetStoveCount(1) === 1 && targetStoveCount(5) === 1, 'targetStoveCount is 1 for 1-5 colonists');
    check(targetStoveCount(6) === 2 && targetStoveCount(10) === 2, 'targetStoveCount is 2 for 6-10 colonists');
    check(targetStoveCount(11) === 3 && targetStoveCount(16) === 3, 'targetStoveCount is 3 for 11+ colonists');

    const setupPowerBase = (pop: number, seed: number, builtStoves: number, solars: number, batteries: number) => {
      const s = makeFixture(pop, seed);
      s.research.unlocked.electricity = true;
      s.stats.mealsCooked = 10;
      s.resources.wood = 240;
      s.resources.steel = 220;
      s.resources.meal = pop * 4;
      s.resources.raw_food = pop * 5;
      s.batteryCharge = batteries * 500;
      const cx = s.landing!.x;
      const cy = s.landing!.y;
      for (const row of s.tiles) {
        for (const t of row) {
          Object.assign(t, {
            terrain: 'grass',
            natural: 'none',
            zone: 'none',
            designation: 'none',
            structure: null,
            blueprint: null,
            fire: 0,
          });
        }
      }
      // Build enclosed dorm with enough beds so shelter is satisfied
      for (let y = cy - 6; y <= cy - 2; y++) {
        for (let x = cx - 6; x <= cx + 6; x++) {
          const edge = y === cy - 6 || y === cy - 2 || x === cx - 6 || x === cx + 6;
          if (edge) {
            setStructure(s, x, y, y === cy - 2 && x === cx ? 'door' : 'wood_wall');
          }
        }
      }
      let bedsPlaced = 0;
      for (let y = cy - 5; y <= cy - 3 && bedsPlaced < pop; y++) {
        for (let x = cx - 5; x <= cx + 5 && bedsPlaced < pop; x++) {
          if (y === cy - 3 && x === cx) continue;
          setStructure(s, x, y, 'bed');
          bedsPlaced++;
        }
      }
      setStructure(s, cx, cy, 'campfire');
      setStructure(s, cx + 2, cy, 'table');
      setStructure(s, cx - 2, cy, 'research_bench');
      for (let i = 0; i < solars; i++) setStructure(s, cx + 5 + i, cy - 1, 'solar_panel');
      for (let i = 0; i < batteries; i++) setStructure(s, cx + 5 + i, cy + 1, 'battery');
      for (let i = 0; i < builtStoves; i++) setStructure(s, cx + 1 + i * 2, cy + 2, 'stove');
      s.autonomy!.policy.overrides = {
        dorm: 'manual',
        desk: 'manual',
        wood: 'manual',
        campfire: 'manual',
        table: 'manual',
        farm: 'manual',
        sandbag: 'manual',
        heater: 'manual',
        solar_panel: 'manual',
        battery: 'manual',
      };
      markGridDirty(s);
      return s;
    };

    // Pop 5 with 1 stove: already satisfied
    const s5 = setupPowerBase(5, 22041, 1, 1, 1);
    check(requestPlan(s5, 'stove') === 'Already built or planned.', 'Pop 5 with 1 stove does not request a 2nd stove');

    // Pop 6 with 1 stove + power: proposes & delegates 2nd stove cleanly!
    const s6 = setupPowerBase(6, 22042, 1, 1, 1);
    startHandsFree(s6);
    stepCouncil(s6);
    const stovePlan6 = s6.autonomy!.projects.find((p) => p.goal === 'stove');
    check(
      Boolean(stovePlan6 && (stovePlan6.status === 'building' || stovePlan6.status === 'proposed')),
      `Pop 6 with 1 stove proposes/starts stove #2 (status=${stovePlan6?.status}, blocked=${stovePlan6?.blocked})`
    );
    check(
      getColonyIndex(s6).blueprints.some((t) => t.blueprint?.structure === 'stove'),
      'Pop 6 delegated stove #2 places real blueprint'
    );

    // Pop 11 with 2 stoves + 2 solars & 2 batteries: proposes & delegates 3rd stove!
    const s11 = setupPowerBase(11, 22043, 2, 2, 2);
    startHandsFree(s11);
    stepCouncil(s11);
    const stovePlan11 = s11.autonomy!.projects.find((p) => p.goal === 'stove');
    check(
      Boolean(stovePlan11 && (stovePlan11.status === 'building' || stovePlan11.status === 'proposed')),
      `Pop 11 with 2 stoves proposes/starts stove #3 (status=${stovePlan11?.status}, blocked=${stovePlan11?.blocked})`
    );
    check(
      getColonyIndex(s11).blueprints.some((t) => t.blueprint?.structure === 'stove'),
      'Pop 11 delegated stove #3 places real blueprint'
    );
  }

  // =========================================================================
  // 4. mealTarget Scaling & RimWorld Bulk Cook x4 (Strict 8 raw -> 4 meals)
  // =========================================================================
  {
    const sGrow = makeFixture(6, 22051);
    sGrow.day = 3;
    sGrow.resources.raw_food = 10;
    check(mealTarget(sGrow) === 36, `Pop 6 base mealTarget is 36 (got ${mealTarget(sGrow)})`);
    sGrow.resources.raw_food = 30; // >= 28 & day >= 2
    check(mealTarget(sGrow) === 72, `Pop 6 surplus mealTarget scales to 72 (got ${mealTarget(sGrow)})`);
    const s10 = makeFixture(10, 22052);
    s10.day = 3;
    s10.resources.raw_food = 40;
    check(mealTarget(s10) === 72, `Pop 10 surplus mealTarget caps at 72 (got ${mealTarget(s10)})`);

    // Compare single-meal stove cooking vs Bulk Cook x4 on the exact same stove & cook
    const makeKitchenTest = (rawFood: number, meals: number, withStove: boolean, powered = true) => {
      const s = makeFixture(4, 22061);
      s.day = 3;
      s.hour = 10;
      s.pawns = [s.pawns[0]];
      const p = s.pawns[0];
      p.roles = { builder: false, miner: false, grower: false, cook: true, doctor: false, hauler: false, researcher: false };
      p.priorities = { builder: 0, miner: 0, grower: 0, cook: 1, doctor: 0, hauler: 0, researcher: 0 };
      p.skills.cooking = 5;
      const cx = s.landing!.x;
      const cy = s.landing!.y;
      for (const row of s.tiles) {
        for (const t of row) {
          Object.assign(t, {
            terrain: 'grass',
            natural: 'none',
            zone: 'none',
            designation: 'none',
            structure: null,
            blueprint: null,
            fire: 0,
            filth: 0,
          });
        }
      }
      if (withStove) {
        setStructure(s, cx, cy, 'stove');
        if (powered) {
          setStructure(s, cx + 3, cy, 'solar_panel');
          setStructure(s, cx + 4, cy, 'battery');
          s.batteryCharge = 600;
        } else {
          s.batteryCharge = 0;
        }
      } else {
        setStructure(s, cx, cy, 'campfire');
      }
      p.x = cx + 0.5;
      p.y = cy + 1.1;
      s.resources.raw_food = rawFood;
      s.resources.meal = meals;
      s.stats.mealsCooked = 0;
      markGridDirty(s);
      return { s, p, stoveTile: s.tiles[cy][cx] };
    };

    // Single meal on powered stove (raw_food = 6 < 8 -> cannot bulk cook)
    const single = makeKitchenTest(6, 0, true, true);
    activateAutopilot(single.s);
    check(
      chooseUtilityJob(single.s, single.p, 20, true) && single.p.job.type === 'cook' && single.p.job.batch == null,
      'With 6 raw_food (< 8), stove runs single meal cook instead of bulk x4'
    );
    let singleTicks = 0;
    while (single.s.resources.meal === 0 && singleTicks < 400) {
      stepSimulation(single.s, 1 / 30);
      singleTicks++;
    }
    check(
      single.s.resources.meal === 1 && single.s.resources.raw_food === 4 && single.s.stats.mealsCooked === 1,
      `Single stove cook debits 2 raw_food -> +1 meal (raw=${single.s.resources.raw_food}, meal=${single.s.resources.meal})`
    );

    // Bulk Cook x4 on powered stove (raw_food = 12 >= 8, meal = 0, target >= 10 -> deficit >= 4)
    const bulk = makeKitchenTest(12, 0, true, true);
    activateAutopilot(bulk.s);
    check(
      canBulkCookAtStove(bulk.s, bulk.stoveTile, bulk.p),
      'canBulkCookAtStove is true on powered stove with 12 raw_food and meal deficit >= 4'
    );
    check(
      chooseUtilityJob(bulk.s, bulk.p, 20, true) &&
        bulk.p.job.type === 'cook' &&
        bulk.p.job.batch === BULK_COOK_BATCH &&
        bulk.p.job.label === 'Bulk cooking 4 meals',
      `Powered stove selects Bulk Cook x4 (label=${bulk.p.job.label}, batch=${bulk.p.job.batch})`
    );
    let bulkTicks = 0;
    while (bulk.s.resources.meal === 0 && bulkTicks < 600) {
      stepSimulation(bulk.s, 1 / 30);
      bulkTicks++;
    }
    const workRatio = bulkTicks / Math.max(1, singleTicks);
    check(
      bulk.s.resources.meal === 4 &&
        bulk.s.resources.raw_food === 12 - BULK_COOK_RAW_COST &&
        bulk.s.stats.mealsCooked === 4,
      `Bulk Cook x4 strictly converts 8 raw_food -> 4 meals (raw=${bulk.s.resources.raw_food}, meal=${bulk.s.resources.meal}, stats=${bulk.s.stats.mealsCooked})`
    );
    check(
      workRatio >= 1.8 && workRatio <= 2.6,
      `Bulk Cook x4 takes ~2.2x single-meal work time (single=${singleTicks} ticks, bulk=${bulkTicks} ticks, ratio=${workRatio.toFixed(2)})`
    );

    // Mid-cook raw_food depletion below 8 must cancel cleanly with ZERO free food!
    const aborted = makeKitchenTest(10, 0, true, true);
    activateAutopilot(aborted.s);
    chooseUtilityJob(aborted.s, aborted.p, 20, true);
    check(aborted.p.job.batch === 4, 'Aborted scenario started bulk cook');
    for (let i = 0; i < 10; i++) stepSimulation(aborted.s, 1 / 30);
    aborted.s.resources.raw_food = 7; // below 8!
    stepSimulation(aborted.s, 1 / 30);
    check(
      aborted.s.resources.meal === 0 && aborted.s.resources.raw_food === 7 && aborted.p.job.batch !== 4,
      `Dropping raw_food below 8 cancels bulk cook with ZERO free food (meal=${aborted.s.resources.meal}, raw=${aborted.s.resources.raw_food})`
    );
    check(
      !finishRecipe(aborted.s, {
        ...aborted.p,
        job: { type: 'cook', targetX: aborted.stoveTile.x, targetY: aborted.stoveTile.y, batch: 4, progress: 5, label: 'Bulk cooking 4 meals' },
      }),
      'finishRecipe refuses bulk cook when raw_food < 8'
    );

    // Campfire NEVER runs Bulk Cook x4
    const fire = makeKitchenTest(24, 0, false, true);
    activateAutopilot(fire.s);
    check(!canBulkCookAtStove(fire.s, fire.stoveTile, fire.p), 'Campfire cannot run Bulk Cook x4');
    chooseUtilityJob(fire.s, fire.p, 20, true);
    check(fire.p.job.type === 'cook' && fire.p.job.batch == null, 'Campfire runs single meal cook, not bulk x4');

    // Explicit single-dish kitchen order overrides Bulk Cook x4
    const ordered = makeKitchenTest(0, 0, true, true);
    gatherIngredient(ordered.s, 'rice', 12);
    setKitchenOrder(ordered.s, { menu: 'riceBowl', target: 10, paused: false });
    check(!canBulkCookAtStove(ordered.s, ordered.stoveTile, ordered.p), 'Single-dish order overrides Bulk Cook x4');
    chooseUtilityJob(ordered.s, ordered.p, 20, true);
    check(
      ordered.p.job.type === 'cook' && ordered.p.job.dish === 'riceBowl' && ordered.p.job.batch == null,
      'Single-dish order cooks riceBowl instead of bulk x4'
    );

    // Two cooks on two powered stoves coordinate reservations cleanly
    const dual = makeFixture(6, 22071);
    dual.day = 3;
    dual.pawns = dual.pawns.slice(0, 2);
    const cx = dual.landing!.x;
    const cy = dual.landing!.y;
    for (const row of dual.tiles) {
      for (const t of row) {
        Object.assign(t, { terrain: 'grass', natural: 'none', zone: 'none', designation: 'none', structure: null, blueprint: null, fire: 0, filth: 0 });
      }
    }
    setStructure(dual, cx, cy, 'stove');
    setStructure(dual, cx + 2, cy, 'stove');
    setStructure(dual, cx + 5, cy, 'solar_panel');
    setStructure(dual, cx + 6, cy, 'battery');
    dual.batteryCharge = 600;
    for (const [i, p] of dual.pawns.entries()) {
      p.x = cx + i * 2 + 0.5;
      p.y = cy + 1.1;
      p.roles = { builder: false, miner: false, grower: false, cook: true, doctor: false, hauler: false, researcher: false };
      p.priorities = { builder: 0, miner: 0, grower: 0, cook: 1, doctor: 0, hauler: 0, researcher: 0 };
    }
    dual.resources.raw_food = 10; // enough for 1 bulk (8) + 1 single (2)
    dual.resources.meal = 0;
    activateAutopilot(dual);
    chooseUtilityJob(dual, dual.pawns[0], 20, true);
    chooseUtilityJob(dual, dual.pawns[1], 20, true);
    check(
      dual.pawns[0].job.batch === 4 && dual.pawns[1].job.type === 'cook' && dual.pawns[1].job.batch == null,
      `Two cooks with 10 raw_food coordinate 1 bulk (8) + 1 single (2) without over-committing`
    );
  }

  // =========================================================================
  // 5. Pure computeKitchenScalingOutlook(s) & Save Size Invariant (< 120 KB)
  // =========================================================================
  {
    const s = makeFixture(6, 22081);
    s.day = 4;
    s.resources.meal = 20; // stock = 20 + floor(30/2) = 35 >= 24 (!risk -> 6 tiles/colonist = 36)
    s.resources.raw_food = 30;
    const cx = s.landing!.x;
    const cy = s.landing!.y;
    setStructure(s, cx + 2, cy, 'stove');
    setStructure(s, cx + 4, cy, 'solar_panel');
    setStructure(s, cx + 5, cy, 'battery');
    s.batteryCharge = 500;
    // Plan 2 fiber tiles and 2 medicine tiles on existing grow tiles
    const grows = getColonyIndex(s).growTiles;
    grows[0].cropPlan = 'cotton';
    grows[1].cropPlan = 'flax';
    grows[2].cropPlan = 'yarrow';
    grows[3].cropPlan = 'aloe';
    markGridDirty(s);

    const beforeSnapshot = JSON.stringify(s.resources);
    const out = computeKitchenScalingOutlook(s);
    check(JSON.stringify(s.resources) === beforeSnapshot, 'computeKitchenScalingOutlook is pure (zero mutation)');
    check(
      out.mouths === 6 &&
        out.targetFoodTiles === 36 &&
        out.fiberTiles === 2 &&
        out.medTiles === 2 &&
        out.stoves === 1 &&
        out.targetStoves === 2 &&
        out.mealTarget === 72 &&
        out.bulkCookReady === true,
      `computeKitchenScalingOutlook reports accurate fields (${JSON.stringify(out)})`
    );

    // Thin reserves raises targetFoodTiles to 7 per colonist (42)
    s.resources.meal = 6;
    check(
      computeKitchenScalingOutlook(s).targetFoodTiles === 42,
      `Thin reserves raises targetFoodTiles to 42 (got ${computeKitchenScalingOutlook(s).targetFoodTiles})`
    );

    // Unpowered stove -> bulkCookReady false
    s.tiles[cy][cx + 4].structure = null;
    s.tiles[cy][cx + 5].structure = null;
    s.batteryCharge = 0;
    markGridDirty(s);
    check(
      computeKitchenScalingOutlook(s).bulkCookReady === false,
      'Unpowered stove reports bulkCookReady === false'
    );

    // Save size remains compact (< 120 KB)
    const saved = saveCopy(s);
    check(saved.result.ok, 'Save copy succeeded');
    const json = exportSaveJson(saved.copy.colonyId!) ?? '';
    deleteSaveSlot(saved.copy.colonyId!);
    check(
      json.length > 0 && json.length < 120_000,
      `Save JSON remains compact (< 120 KB, got ${(json.length / 1024).toFixed(1)} KB)`
    );
  }

  return {
    assertions,
    detail:
      'Dynamic 6-7 tiles/colonist grow scaling across pop 3/6/10/15, capped cotton/flax fiber & yarrow/aloe medicine beds, multi-stove scaling (pop 6->2, pop 11->3), RimWorld Bulk Cook x4 strict 8-raw->4-meal conservation & ~2.2x work, and pure computeKitchenScalingOutlook',
  };
}
