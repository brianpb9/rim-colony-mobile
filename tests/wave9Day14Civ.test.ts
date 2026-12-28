import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import {
  civilizationWoodDemand,
  evaluateCivilizationPhase,
  stepCivilizationArchitect,
  stepNeighborhood,
  stepSettlementExpansion,
} from '../src/game/ai/neighborhood';
import { assessColonyDistrictSurplus, setPolicy } from '../src/game/ai/projects';
import { chooseUtilityJob } from '../src/game/ai/utility';
import { workshop } from '../src/game/ai/workshop';
import {
  ensureAutoSupplyQuotas,
  getAutoSupplyQuotas,
  setQuotaPaused,
} from '../src/game/autoIndustry';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import { stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { autoSurplusDish, gatherIngredient, mealTarget } from '../src/game/recipes';
import type { GameState, Structure } from '../src/game/types';

function makeColonyFixture(
  colonistCount = 3,
  seed = 91401,
  difficulty: 'chill' | 'classic' = 'chill'
): GameState {
  const s = createInitialGameState(
    `Wave9Civ-${seed}`,
    'temperate',
    difficulty,
    'crashlanded',
    generateStartingCrew('crashlanded', true),
    [],
    false,
    false,
    true,
    false,
    seed
  );
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const template = s.pawns[0];
  while (s.pawns.length < colonistCount) {
    const i = s.pawns.length;
    s.pawns.push({
      ...structuredClone(template),
      id: `col-w9-${i}`,
      name: `Settler ${i + 1}`,
    });
  }
  s.pawns.length = colonistCount;

  const { x, y } = s.landing!;
  Object.assign(s, {
    day: 8,
    hour: 10,
    season: 'spring',
    gameTime: 960,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e6,
    weather: { type: 'clear', endsAt: 1e6 },
  });
  Object.assign(s.resources, {
    wood: 96,
    steel: 10,
    stone: 36,
    raw_food: 240,
    meal: 15,
    medicine: 12,
    silver: 220,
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
  place(-3, 2, 'sewing_table');
  place(4, -3, 'solar_panel');
  place(5, -3, 'battery');
  s.batteryCharge = 400;
  s.research.unlocked.electricity = true;
  s.tiles[y + 3][x - 1].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 2][x + 4 + i].zone = 'grow';
  }

  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  const dormsNeeded = Math.ceil(colonistCount / 3);
  for (let d = 0; d < dormsNeeded; d++) {
    const ox = -8 + d * 6;
    const oy = -6;
    for (const c of dorm.cells) {
      const tx = x + ox + c.dx;
      const ty = y + oy + c.dy;
      const hp = STRUCTURES[c.structure].maxHp;
      s.tiles[ty][tx].structure = { type: c.structure as Structure['type'], hp, maxHp: hp };
    }
  }

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: x + (i % 3) - 1 + 0.5,
      y: y + Math.floor(i / 3) + 1.5,
      food: 92,
      rest: 95,
      joy: 85,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      mentalBreakUntil: 0,
      weapon: 'rifle',
      hasArmor: true,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      carrying: null,
    });
    p.roles.builder = true;
    p.roles.cook = true;
    p.roles.grower = true;
    p.roles.hauler = true;
    if (p.priorities) {
      p.priorities.builder = 1;
      p.priorities.cook = 1;
      p.priorities.grower = 2;
      p.priorities.hauler = 2;
    }
  }

  markGridDirty(s);
  return s;
}

function finishBlueprints(s: GameState, builderId: string): number {
  let count = 0;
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
          history: { id: `w9-${count}`, builtDay: s.day, builtById: builderId },
        };
      }
      count++;
    }
  }
  markGridDirty(s);
  return count;
}

export function runWave9Day14CivTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (ok: unknown, msg: string) => {
    if (!ok) throw new Error(`Wave9Day14Civ · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Steel-Tight Ordinary Colony (wood=96, steel=10, stone=36, raw_food=240)
  //    Builds Mill (4S) + Hearth Cafe (0S, 22W+10St) with 100% honest costs!
  // =========================================================================
  {
    const s = makeColonyFixture(3, 91401, 'chill');
    activateAutopilot(s);
    const wood0 = s.resources.wood;
    const steel0 = s.resources.steel;
    const stone0 = s.resources.stone;

    const surplus = assessColonyDistrictSurplus(s);
    check(
      surplus.hasSurplus && surplus.needsProductionDistrict && surplus.needsSocialDistrict,
      `Ordinary Day 8 wood=96 colony registers district readiness (${surplus.summary})`
    );

    // Step 1: With raw_food=240, Grain Mill (18W + 4S) is prioritized #1 over Forge!
    const placed1 = stepCivilizationArchitect(s);
    const millBp = getColonyIndex(s).blueprints.find((t) => t.blueprint?.structure === 'mill');
    check(
      placed1 &&
        Boolean(millBp) &&
        s.resources.wood === wood0 - (STRUCTURES.mill.cost.wood ?? 0) &&
        s.resources.steel === steel0 - (STRUCTURES.mill.cost.steel ?? 0),
      `Steel-tight colony with surplus raw_food builds Grain Mill first with exact costs (w=${s.resources.wood}, s=${s.resources.steel})`
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);

    // Step 2: Restore wood to 96 (normal woodcutter replenishment) with steel still at 6 ->
    // MUST build 0-steel Hearth Cafe (22W + 10St) without waiting for wood >= 120 or extra steel!
    s.resources.wood = 96;
    s.gameTime += 5;
    const steelBeforeCafe = s.resources.steel;
    const placed2 = stepCivilizationArchitect(s);
    const cafeBp = getColonyIndex(s).blueprints.find((t) => t.blueprint?.structure === 'hearth_cafe');
    check(
      placed2 &&
        Boolean(cafeBp) &&
        s.resources.wood === 96 - (STRUCTURES.hearth_cafe.cost.wood ?? 0) &&
        s.resources.stone === stone0 - (STRUCTURES.hearth_cafe.cost.stone ?? 0) &&
        s.resources.steel === steelBeforeCafe,
      `Steel-tight colony builds 0-steel Hearth Cafe at exact wood+stone cost (w=${s.resources.wood}, sto=${s.resources.stone}, st=${s.resources.steel})`
    );
    finishBlueprints(s, s.pawns[0].id);
    stepCivilizationArchitect(s);

    const idx = getColonyIndex(s);
    const phase = evaluateCivilizationPhase(s);
    check(
      idx.productionStationCount >= 2 &&
        (idx.structureCounts.mill ?? 0) === 1 &&
        (idx.structureCounts.hearth_cafe ?? 0) === 1 &&
        phase.metrics.hasSocialVenue,
      `Steel-tight colony now has 2+ production stations (mill+sewing_table) and Hearth Cafe`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 2. Combat-Readiness Steel Shield & Core Power Steel Shield Strictly Preserved
  // =========================================================================
  {
    // 2A: Unarmed classic colony (steel=55) MUST NOT spend any steel on mill/tavern_bar/game_hall/forge!
    const s = makeColonyFixture(4, 91402, 'classic');
    s.resources.wood = 180;
    s.resources.steel = 55;
    s.resources.stone = 25;
    for (const p of s.pawns) {
      p.weapon = 'bow';
      p.hasArmor = false;
    }
    markGridDirty(s);
    startHandsFree(s);
    for (let i = 0; i < 4; i++) {
      s.gameTime += 5;
      stepCivilizationArchitect(s);
      if (getColonyIndex(s).blueprints.length > 0) {
        finishBlueprints(s, s.pawns[0].id);
        stepCivilizationArchitect(s);
      }
    }
    const c = getColonyIndex(s).structureCounts;
    check(
      s.resources.steel === 55 && !(c.mill ?? 0) && !(c.tavern_bar ?? 0) && !(c.game_hall ?? 0) && !(c.forge ?? 0),
      `Unarmed classic colony protects 100% of rifle steel (steel=${s.resources.steel})`
    );
    endHandsFree(s);

    // 2B: Electricity unlocked with missing battery (steel=48) MUST NOT steal steel from battery!
    const pState = makeColonyFixture(3, 91403, 'chill');
    const { x, y } = pState.landing!;
    pState.tiles[y - 3][x + 5].structure = null; // remove battery
    pState.resources.steel = 48;
    pState.resources.wood = 110;
    pState.resources.stone = 0; // disable hearth_cafe so only steel structures are candidates
    markGridDirty(pState);
    startHandsFree(pState);
    stepCivilizationArchitect(pState);
    const steelBlueprints = getColonyIndex(pState).blueprints.filter(
      (t) => (STRUCTURES[t.blueprint!.structure].cost.steel ?? 0) > 0
    );
    check(
      pState.resources.steel === 48 && steelBlueprints.length === 0,
      `Core power steel shield protects battery steel before discretionary workshops/venues (steel=${pState.resources.steel})`
    );
    endHandsFree(pState);
  }

  // =========================================================================
  // 3. Honest civilizationWoodDemand & Ordinary Colony Building Tavern + Cafe + Game Hall
  // =========================================================================
  {
    const s = makeColonyFixture(3, 91404, 'chill');
    s.resources.wood = 85;
    s.resources.steel = 65;
    s.resources.stone = 36;
    activateAutopilot(s);

    const demand = civilizationWoodDemand(s);
    check(
      demand >= 130 && demand <= 175,
      `civilizationWoodDemand requests honest timber for a clear spacious hall plot (got ${demand})`
    );

    // Respect woodTarget === 0 and manual policy strictly!
    s.autonomy!.policy.woodTarget = 0;
    check(civilizationWoodDemand(s) === 0, 'civilizationWoodDemand returns 0 when woodTarget is disabled (0)');
    s.autonomy!.policy.woodTarget = 80;
    setPolicy(s, { mode: 'manual' });
    check(civilizationWoodDemand(s) === 0, 'civilizationWoodDemand returns 0 under manual policy');

    // Ordinary thriving colony (wood=96, steel=65, stone=36) builds Mill + Tavern + Cafe + Game Hall!
    const s2 = makeColonyFixture(3, 91405, 'chill');
    s2.resources.steel = 65;
    s2.resources.stone = 36;
    activateAutopilot(s2);
    for (let step = 0; step < 8; step++) {
      s2.resources.wood = Math.max(s2.resources.wood, 96);
      s2.gameTime += 5;
      stepCivilizationArchitect(s2);
      if (getColonyIndex(s2).blueprints.length > 0) {
        finishBlueprints(s2, s2.pawns[0].id);
        stepCivilizationArchitect(s2);
      }
    }
    const c2 = getColonyIndex(s2).structureCounts;
    check(
      (c2.mill ?? 0) >= 1 &&
        (c2.tavern_bar ?? 0) >= 1 &&
        (c2.hearth_cafe ?? 0) >= 1 &&
        (c2.game_hall ?? 0) >= 1,
      `Ordinary wood=96 steel=65 colony builds Mill, Tavern, Hearth Cafe & Game Hall (counts=${JSON.stringify({
        mill: c2.mill ?? 0,
        tavern: c2.tavern_bar ?? 0,
        cafe: c2.hearth_cafe ?? 0,
        games: c2.game_hall ?? 0,
      })})`
    );
    stopAutopilot(s2);
  }

  // =========================================================================
  // 4. Stalled Clearing Wave Never Starves stepCivilizationArchitect
  // =========================================================================
  {
    const s = makeColonyFixture(3, 91406, 'chill');
    s.neighborhood = { x: 10, y: 10, walk: [], paid: 100, decision: 'done', completed: 100 };
    s.resources.wood = 220;
    s.resources.steel = 20;
    s.resources.stone = 36;
    // Place a single tree on a candidate expansion plot and bond a couple so stepSettlementExpansion starts clearing!
    const [p0, p1] = s.pawns;
    s.relationships = {
      [p0.id]: { [p1.id]: { opinion: 85, status: 'lover', lastInteractAt: 500, sharedEvents: 6 } },
      [p1.id]: { [p0.id]: { opinion: 85, status: 'lover', lastInteractAt: 500, sharedEvents: 6 } },
    };
    activateAutopilot(s);
    // Force every free tile near camp to have a tree so the wave enters 'clearing', then clear its trees and drop wood to 85!
    const { x, y } = s.landing!;
    for (let dy = 4; dy <= 10; dy++) {
      for (let dx = -4; dx <= 6; dx++) {
        const t = s.tiles[y + dy]?.[x + dx];
        if (t && !t.structure && t.zone === 'none') {
          t.natural = 'tree';
          t.naturalHp = 30;
        }
      }
    }
    markGridDirty(s);
    const wave = stepSettlementExpansion(s);
    if (wave && wave.status === 'clearing') {
      for (const pt of wave.clearingTrees) {
        s.tiles[pt.y][pt.x].natural = 'none';
        s.tiles[pt.y][pt.x].designation = 'none';
      }
      s.resources.wood = 85; // Too low for 4x4 couple room, enough for Mill (18W) or Hearth Cafe (22W)!
      markGridDirty(s);
      s.gameTime += 5;
      stepNeighborhood(s);
      check(
        getColonyIndex(s).blueprints.length > 0,
        'Stalled clearing wave waiting for wood does not deadlock stepCivilizationArchitect'
      );
    } else {
      // Even if a clear plot existed and built directly, verify stepNeighborhood still progresses cleanly.
      check(Boolean(wave), 'Couple wave progressed cleanly');
    }
    stopAutopilot(s);
  }

  // =========================================================================
  // 5. Anti-Raw-Food Hoarding: Dynamic mealTarget, Hearty Auto-Dishes & Mill Quotas
  // =========================================================================
  {
    const s = makeColonyFixture(3, 91407, 'chill');
    s.resources.raw_food = 20;
    s.resources.meal = 15;
    check(mealTarget(s) === 15, `mealTarget preserves base colonists*5 (15) when raw_food < 36 (got ${mealTarget(s)})`);

    // Add real labeled pantry ingredients via gatherIngredient so raw_food >= 36
    gatherIngredient(s, 'rice', 25);
    gatherIngredient(s, 'meat', 20);
    gatherIngredient(s, 'berries', 15);
    check(
      s.resources.raw_food >= 60 && mealTarget(s) === 30,
      `mealTarget scales to colonists*10 (30) when raw_food >= 36 (got ${mealTarget(s)})`
    );

    const hearty = autoSurplusDish(s);
    check(
      hearty !== undefined && hearty !== 'standard',
      `autoSurplusDish selects a hearty dish from real pantry ingredients (got ${hearty})`
    );

    // Real utility cook job runs above 15 meals when raw_food >= 36!
    activateAutopilot(s);
    const cook = s.pawns[0];
    const mealBefore = s.resources.meal;
    const rawBefore = s.resources.raw_food;
    const picked = chooseUtilityJob(s, cook, 20, true);
    check(
      picked && cook.job.type === 'cook' && Boolean(cook.job.dish),
      `Autopilot cook proactively cooks hearty surplus dish at 15 meals when raw_food >= 36 (job=${cook.job.type}, dish=${cook.job.dish})`
    );
    for (let i = 0; i < 360 && s.resources.meal === mealBefore; i++) {
      stepSimulation(s, 1 / 30);
    }
    check(
      s.resources.meal > mealBefore && s.resources.raw_food < rawBefore,
      `Physical cooking converted surplus raw_food (${rawBefore}->${s.resources.raw_food}) into meals (${mealBefore}->${s.resources.meal})`
    );

    // Grain Mill standing auto-supply quotas scale up when raw_food >= 36 and queue real milling!
    const { x, y } = s.landing!;
    s.tiles[y + 1][x - 4].structure = { type: 'mill', hp: 120, maxHp: 120 };
    markGridDirty(s);
    const quotas = getAutoSupplyQuotas(s);
    const flourQ = quotas.find((q) => q.id === 'flour')!;
    const breadQ = quotas.find((q) => q.id === 'bread')!;
    check(
      flourQ.target >= 9 && breadQ.target >= 24 && flourQ.seeking,
      `Surplus raw_food scales mill flour/bread targets (flour=${flourQ.target}, bread=${breadQ.target})`
    );
    const queued = ensureAutoSupplyQuotas(s);
    check(
      queued.queued.includes('workshop:flour') && workshop(s).orders.some((o) => o.product === 'flour'),
      `ensureAutoSupplyQuotas queues real flour milling batch from surplus raw_food (${queued.queued.join(',')})`
    );

    // Pause guard respected
    setQuotaPaused(s, 'flour', true);
    const flourAfterPause = getAutoSupplyQuotas(s).find((q) => q.id === 'flour')!;
    check(flourAfterPause.paused, 'Flour quota pause override strictly honored');
    stopAutopilot(s);
  }

  return {
    assertions,
    detail:
      'Steel-tight Mill & 0-steel Hearth Cafe builds, Combat & Core-Power Steel Shields, honest civilizationWoodDemand, stalled clearing-wave non-deadlock, and surplus raw_food cooking/milling.',
  };
}
