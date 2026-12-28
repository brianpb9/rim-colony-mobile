import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { startHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { activateAutopilot } from '../src/game/ai/autopilot';
import {
  getLiveEstatesCivicStatus,
  stepCivilizationArchitect,
} from '../src/game/ai/neighborhood';
import type { GameState, Structure, StructureType } from '../src/game/types';

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number): void {
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
      t.natural = 'none';
      t.structure = null;
      t.blueprint = null;
      t.designation = 'none';
      t.zone = 'none';
      t.cropPlan = undefined;
      t.fire = 0;
    }
  }
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor',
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

function placeBuilt(s: GameState, x: number, y: number, type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function finishBlueprints(s: GameState, builderId: string): Array<{ x: number; y: number; structure: StructureType; projectId?: string }> {
  const built: Array<{ x: number; y: number; structure: StructureType; projectId?: string }> = [];
  for (const row of s.tiles) {
    for (const t of row) {
      if (!t.blueprint) continue;
      const st = t.blueprint.structure;
      const projectId = t.blueprint.projectId;
      t.blueprint = null;
      if (st === 'wood_floor' || st === 'stone_floor') {
        t.terrain = st;
      } else {
        const hp = STRUCTURES[st].maxHp;
        t.structure = {
          type: st,
          hp,
          maxHp: hp,
          history: { id: `w31-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push({ x: t.x, y: t.y, structure: st, projectId });
    }
  }
  markGridDirty(s);
  return built;
}

function listActiveBlueprints(s: GameState): Array<{ x: number; y: number; structure: StructureType; projectId?: string }> {
  const bps: Array<{ x: number; y: number; structure: StructureType; projectId?: string }> = [];
  for (const row of s.tiles) {
    for (const t of row) {
      if (t.blueprint) {
        bps.push({ x: t.x, y: t.y, structure: t.blueprint.structure, projectId: t.blueprint.projectId });
      }
    }
  }
  return bps;
}

function makeMatureColony(seed: number, day: number, wallKind: 'wood_wall' | 'stone_wall' = 'stone_wall'): GameState {
  const s = runWithClock({ rng: seed, sequence: 31000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 31 Estates ${seed}`,
      'temperate',
      'classic',
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      seed,
    ),
  );
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  clearArea(s, cx - 22, cy - 22, cx + 22, cy + 22);
  s.groundItems = [];
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');

  // Ensure 5 healthy armed/armored colonists so readiness steel shield is 0 and Council Hall pop >= 5 is met
  while (s.pawns.length < 5) {
    const base = s.pawns[0];
    const idx = s.pawns.length + 1;
    s.pawns.push({
      ...base,
      id: `w31-pawn-${idx}`,
      name: `Colonist ${idx}`,
      x: cx + idx - 2,
      y: cy + 2,
      thoughts: [],
      memories: [],
      skills: { ...base.skills, construction: 9, intellectual: 8 },
      roles: { ...base.roles, builder: true, hauler: true },
    });
  }
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
    p.targetMood = 80;
    p.mentalBreakUntil = 0;
    p.weapon = 'charge_rifle';
    p.hasArmor = true;
    p.x = cx - 2 + i;
    p.y = cy + 2;
    p.roles.builder = true;
    p.roles.hauler = true;
    p.skills.construction = Math.max(p.skills.construction, 8);
  }

  const floorKind: 'wood_floor' | 'stone_floor' = wallKind === 'stone_wall' ? 'stone_floor' : 'wood_floor';

  // 1. Starter Dorm (5x4) with 5 beds
  buildBoxRoom(s, cx - 7, cy - 5, 5, 4, wallKind, floorKind);
  placeBuilt(s, cx - 6, cy - 4, 'bed');
  placeBuilt(s, cx - 5, cy - 4, 'bed');
  placeBuilt(s, cx - 4, cy - 4, 'bed');
  placeBuilt(s, cx - 6, cy - 3, 'bed');
  placeBuilt(s, cx - 4, cy - 3, 'bed');

  // 2. Spacious Production Hall (6x5) with core workshops + research bench + tool cabinet + multi-analyzer + drug/art/refinery/fab/smelter
  buildBoxRoom(s, cx + 1, cy - 5, 6, 5, wallKind, floorKind);
  placeBuilt(s, cx + 2, cy - 4, 'research_bench');
  placeBuilt(s, cx + 3, cy - 4, 'forge');
  placeBuilt(s, cx + 4, cy - 4, 'mill');
  placeBuilt(s, cx + 5, cy - 4, 'herb_bench');
  placeBuilt(s, cx + 2, cy - 3, 'sewing_table');
  placeBuilt(s, cx + 3, cy - 3, 'loom');
  placeBuilt(s, cx + 4, cy - 3, 'tool_cabinet');
  placeBuilt(s, cx + 5, cy - 3, 'multi_analyzer');
  placeBuilt(s, cx + 2, cy - 2, 'drug_lab');
  placeBuilt(s, cx + 5, cy - 2, 'art_bench');

  // 3. Social District (Tavern + Cafe + Game Hall + Table)
  buildBoxRoom(s, cx - 7, cy + 4, 6, 5, wallKind, floorKind);
  placeBuilt(s, cx - 6, cy + 5, 'tavern_bar');
  placeBuilt(s, cx - 5, cy + 5, 'hearth_cafe');
  placeBuilt(s, cx - 4, cy + 5, 'game_hall');
  placeBuilt(s, cx - 3, cy + 5, 'table');
  placeBuilt(s, cx - 6, cy + 6, 'med_bed');
  placeBuilt(s, cx - 3, cy + 6, 'cooler');

  // 4. Indoor Supply Depot (5x4) with shelves + indoor stockpile
  buildBoxRoom(s, cx + 1, cy + 4, 5, 4, wallKind, floorKind);
  placeBuilt(s, cx + 2, cy + 5, 'shelf');
  placeBuilt(s, cx + 3, cy + 5, 'shelf');
  placeBuilt(s, cx + 4, cy + 5, 'shelf');
  s.tiles[cy + 6][cx + 2].zone = 'stockpile';
  s.tiles[cy + 6][cx + 4].zone = 'stockpile';

  // 5. Campfire & Power Grid + Industrial machines already built so Wave 27/28/29 yield directly to Wave 31
  placeBuilt(s, cx - 1, cy, 'campfire');
  placeBuilt(s, cx - 10, cy - 1, 'solar_panel');
  placeBuilt(s, cx - 10, cy, 'solar_panel');
  placeBuilt(s, cx - 10, cy + 1, 'solar_panel');
  placeBuilt(s, cx - 10, cy + 2, 'geothermal_generator');
  placeBuilt(s, cx - 11, cy - 1, 'battery');
  placeBuilt(s, cx - 11, cy, 'battery');
  placeBuilt(s, cx - 11, cy + 1, 'battery');
  placeBuilt(s, cx - 12, cy, 'biofuel_refinery');
  placeBuilt(s, cx - 12, cy + 1, 'fabrication_bench');
  placeBuilt(s, cx - 12, cy - 1, 'electric_smelter');
  placeBuilt(s, cx - 13, cy, 'deep_drill');
  placeBuilt(s, cx - 13, cy + 1, 'turret');
  placeBuilt(s, cx - 13, cy - 1, 'turret');

  // Mark milestones done so milestoneYieldActive is false
  s.milestones = {
    irrigator: { done: true },
    ship_reactor: { done: true },
  } as GameState['milestones'];
  s.day = day;
  s.hour = 11;
  s.gameTime = day * 420 + 50;
  s.batteryCharge = 240;
  s.weather = { type: 'clear', daysLeft: 2, tempOffset: 0 };
  s.research.unlocked = {
    ...s.research.unlocked,
    stonecutting: true,
    electricity: true,
    metallurgy: true,
    medicine_craft: true,
    armory: true,
    precision_turrets: true,
    milling: true,
    herbalism: true,
    weaving: true,
  };
  s.resources.wood = 900;
  s.resources.stone = 900;
  s.resources.steel = 500;
  s.resources.component = 30;
  s.resources.meal = 60;
  s.resources.silver = 400;

  startHandsFree(s);
  setPolicy(s, { mode: 'delegate', radius: 24, reserve: 25, woodTarget: 120 });
  activateAutopilot(s);
  markGridDirty(s);
  return s;
}

export function runWave31LiveEstatesCivicTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const assert = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`Wave 31 Track 3 assertion failed: ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Strict Day 1-9 Isolation Guard: none of Wave 31 Track 3 fires on Day 7/9
  // =========================================================================
  {
    const s = makeMatureColony(3101, 7, 'wood_wall');
    s.mayorId = s.pawns[0].id;
    s.stats.raidersDefeated = 3;
    s.relationships = {
      [s.pawns[0].id]: { [s.pawns[1].id]: { opinion: 85, status: 'lover', lastInteractAt: 100, sharedEvents: 5 } },
      [s.pawns[1].id]: { [s.pawns[0].id]: { opinion: 85, status: 'lover', lastInteractAt: 100, sharedEvents: 5 } },
    };
    const deadP = { ...s.pawns[4], id: 'fallen-d7', name: 'Fallen Early', dead: true };
    s.pawns.push(deadP);
    markGridDirty(s);

    stepCivilizationArchitect(s);
    const bps = listActiveBlueprints(s);
    const w31Tags = ['civ-master_road_', 'civ-wall-stone-', 'civ-grand_estate_', 'civ-autonomous_prison_cell-', 'civ-grave_plot_', 'civ-mayor_manor-', 'civ-council_hall-', 'civ-wedding_pavilion-'];
    assert(
      !bps.some((b) => w31Tags.some((prefix) => b.projectId?.startsWith(prefix))),
      `Day 7 must NEVER fire Wave 31 Track 3 blueprints (got ${bps.map((b) => b.projectId).join(',')})`,
    );
    assert(
      getLiveEstatesCivicStatus(s).steelReinforcedWalls === 0,
      'Day 7 must NEVER trigger Steel Citadel wall reinforcement',
    );
  }

  // =========================================================================
  // 2. Day 10+ Master Architect Road Paving (real-cost exterior walkways, never blocks doors)
  // =========================================================================
  {
    const s = makeMatureColony(3102, 10, 'stone_wall');
    const stoneBefore = s.resources.stone;
    const woodBefore = s.resources.wood;

    const acted = stepCivilizationArchitect(s);
    assert(acted, 'Day 10 colony should trigger Master Architect Road Paving');
    const bps = listActiveBlueprints(s);
    assert(bps.length >= 1 && bps.length <= 5, `Expected 1..5 road blueprints, got ${bps.length}`);
    assert(
      bps.every((b) => b.projectId?.startsWith('civ-master_road_')),
      `Expected civ-master_road_* projectId, got ${bps[0]?.projectId}`,
    );
    assert(
      bps.every((b) => b.structure === 'stone_floor' || b.structure === 'wood_floor'),
      'Master Architect roads must only place walkable floor tiles',
    );
    assert(
      bps.every((b) => !isTileEnclosed(s, b.x, b.y) && !s.tiles[b.y][b.x].structure),
      'Master Architect roads must NEVER block doorways or enclose outdoor walkways',
    );
    const expectedStoneSpent = bps.filter((b) => b.structure === 'stone_floor').length * (STRUCTURES.stone_floor.cost.stone ?? 3);
    const expectedWoodSpent = bps.filter((b) => b.structure === 'wood_floor').length * (STRUCTURES.wood_floor.cost.wood ?? 2);
    assert(
      Math.round(stoneBefore - s.resources.stone) === expectedStoneSpent &&
      Math.round(woodBefore - s.resources.wood) === expectedWoodSpent,
      `Road paving must deduct exact real costs (stone ${stoneBefore - s.resources.stone}/${expectedStoneSpent}, wood ${woodBefore - s.resources.wood}/${expectedWoodSpent})`,
    );

    finishBlueprints(s, s.pawns[0].id);
    const status = getLiveEstatesCivicStatus(s);
    assert(status.masterArchitectName !== null, 'Master Architect should be assigned');
  }

  // =========================================================================
  // 3. Day 12+ Architectural Tier-Up: Wood Walls -> Stone Walls -> Reinforced Steel Citadels
  //    AND Weapon Queue Steel Shield Guard
  // =========================================================================
  {
    const s = makeMatureColony(3103, 12, 'wood_wall');
    s.stats.raidersDefeated = 0; // isolate tier-up from prison cell
    const stoneBefore = s.resources.stone;
    const woodWallsBefore = getColonyIndex(s).structureCounts.wood_wall ?? 0;

    const actedStone = stepCivilizationArchitect(s);
    assert(actedStone, 'Day 12 colony with wood walls & stone surplus should upgrade Wood Walls -> Stone Walls');
    const stoneBps = listActiveBlueprints(s);
    assert(
      stoneBps.length >= 1 && stoneBps.every((b) => b.structure === 'stone_wall' && b.projectId?.startsWith('civ-wall-stone-')),
      `Expected civ-wall-stone-* blueprints, got ${stoneBps.map((b) => `${b.structure}:${b.projectId}`).join(',')}`,
    );
    const expectedStoneCost = stoneBps.length * (STRUCTURES.stone_wall.cost.stone ?? 5);
    assert(
      Math.round(stoneBefore - s.resources.stone) === expectedStoneCost,
      `Wood->Stone upgrade must deduct exact real stone cost (${stoneBefore - s.resources.stone} vs ${expectedStoneCost})`,
    );
    finishBlueprints(s, s.pawns[0].id);
    // Clear active order on next tick
    s.gameTime += 5;
    stepCivilizationArchitect(s);
    assert(
      (getColonyIndex(s).structureCounts.wood_wall ?? 0) === woodWallsBefore - stoneBps.length,
      'Completed Wood->Stone upgrade must reduce wood wall count',
    );

    // Now test Stone -> Steel Citadel upgrade AND weaponQueue steel shield!
    const s2 = makeMatureColony(3104, 12, 'stone_wall');
    s2.stats.raidersDefeated = 0;
    // Queue a weapon order -> must block Steel Citadel reinforcement!
    s2.weaponOrders = { items: [{ id: 1, weapon: 'charge_rifle', work: 10 }] };
    const steelWithQueue = s2.resources.steel;
    stepCivilizationArchitect(s2);
    assert(
      getLiveEstatesCivicStatus(s2).steelReinforcedWalls === 0 && s2.resources.steel === steelWithQueue,
      'Active weaponQueue must shield steel from Steel Citadel wall upgrades',
    );
    // Cancel any other blueprint placed (e.g., Grand Estate) and clear weaponQueue
    for (const bp of listActiveBlueprints(s2)) {
      s2.tiles[bp.y][bp.x].blueprint = null;
    }
    markGridDirty(s2);
    s2.weaponOrders = { items: [] };
    s2.gameTime += 10;
    const s3 = makeMatureColony(3105, 12, 'stone_wall');
    s3.stats.raidersDefeated = 0;
    const steelBefore = s3.resources.steel;
    const compBefore = s3.resources.component ?? 0;
    const actedSteel = stepCivilizationArchitect(s3);
    assert(actedSteel, 'Day 12 colony with stone walls, metallurgy+electricity, and no weaponQueue should reinforce Steel Citadels');
    const st3 = getLiveEstatesCivicStatus(s3);
    assert(
      st3.steelReinforcedWalls >= 1 && st3.steelReinforcedWalls <= 3,
      `Expected 1..3 Reinforced Steel Citadel walls, got ${st3.steelReinforcedWalls}`,
    );
    assert(
      steelBefore - s3.resources.steel === st3.steelReinforcedWalls * 10 &&
      compBefore - (s3.resources.component ?? 0) === st3.steelReinforcedWalls,
      'Steel Citadel upgrade must deduct exact 10 Steel + 1 Component per reinforced wall',
    );
    const reinforcedTile = getColonyIndex(s3).structureTiles.stone_wall?.find(
      (t) => t.structure?.qualityTitle === 'Reinforced Steel Citadel',
    );
    assert(
      Boolean(reinforcedTile && reinforcedTile.structure && reinforcedTile.structure.maxHp >= 420),
      'Reinforced Steel Citadel walls must have boosted maxHp >= 420 and masterwork title',
    );
  }

  // =========================================================================
  // 4. Day 12+ Larger 7x7 Grand Family Estate (instead of tiny boxes)
  // =========================================================================
  {
    const s = makeMatureColony(3106, 12, 'stone_wall');
    s.stats.raidersDefeated = 0;
    s.research.unlocked.metallurgy = false; // skip Steel Citadel step so Grand Estate fires directly
    const stoneBefore = s.resources.stone;
    const woodBefore = s.resources.wood;

    const acted = stepCivilizationArchitect(s);
    assert(acted, 'Day 12 stone masonry colony should plan a 7x7 Grand Family Estate');
    const bps = listActiveBlueprints(s);
    assert(
      bps.length === 49 && bps.every((b) => b.projectId?.startsWith('civ-grand_estate_1-')),
      `Expected 7x7 (49 cells) Grand Family Estate blueprint, got ${bps.length} cells (${bps[0]?.projectId})`,
    );
    assert(
      s.resources.stone < stoneBefore && s.resources.wood < woodBefore,
      '7x7 Grand Family Estate must deduct real stone and wood costs',
    );
    finishBlueprints(s, s.pawns[0].id);
    s.gameTime += 5;
    stepCivilizationArchitect(s);
    const st = getLiveEstatesCivicStatus(s);
    assert(
      (st.builtGrandBlueprints.grand_family_estate ?? 0) === 1 && st.architectureTier >= 2,
      `Expected builtGrandBlueprints.grand_family_estate === 1 and tier >= 2, got ${JSON.stringify(st)}`,
    );
  }

  // =========================================================================
  // 5. Day 12+ Autonomous Graveyard Burial Plot & 4x4 Prison Cell
  // =========================================================================
  {
    const s = makeMatureColony(3107, 12, 'stone_wall');
    s.stats.raidersDefeated = 2;
    const fallen = { ...s.pawns[4], id: 'fallen-hero', name: 'Vex', dead: true };
    s.pawns.push(fallen);
    markGridDirty(s);

    const stoneBeforeGrave = s.resources.stone;
    const actedGrave = stepCivilizationArchitect(s);
    assert(actedGrave, 'Day 12 colony with unburied fallen colonist should place a Graveyard Burial Plot');
    const graveBps = listActiveBlueprints(s);
    assert(
      graveBps.length === 1 && graveBps[0].structure === 'grave' && graveBps[0].projectId?.startsWith('civ-grave_plot_1-'),
      `Expected 1 grave blueprint, got ${JSON.stringify(graveBps)}`,
    );
    assert(
      Math.round(stoneBeforeGrave - s.resources.stone) === (STRUCTURES.grave.cost.stone ?? 8),
      'Grave plot must deduct exact real 8 stone cost',
    );
    finishBlueprints(s, s.pawns[0].id);
    s.gameTime += 5;
    stepCivilizationArchitect(s); // complete grave order

    // Next step should build the 4x4 Autonomous Prison Cell!
    s.gameTime += 5;
    const stoneBeforePrison = s.resources.stone;
    const woodBeforePrison = s.resources.wood;
    const actedPrison = stepCivilizationArchitect(s);
    assert(actedPrison, 'Day 12 colony with raidsDefeated >= 1 should place a 4x4 Autonomous Prison Cell');
    const prisonBps = listActiveBlueprints(s);
    assert(
      prisonBps.length === 13 &&
      prisonBps.every((b) => b.projectId?.startsWith('civ-autonomous_prison_cell-')) &&
      prisonBps.some((b) => b.structure === 'prison_bed') &&
      prisonBps.some((b) => b.structure === 'door'),
      `Expected 13-tile 4x4 Prison Cell (11 walls + 1 door + 1 prison_bed), got ${prisonBps.length} tiles`,
    );
    assert(
      s.resources.wood < woodBeforePrison || s.resources.stone < stoneBeforePrison,
      '4x4 Prison Cell must deduct real material costs',
    );
    finishBlueprints(s, s.pawns[0].id);
    s.gameTime += 5;
    stepCivilizationArchitect(s);
    const st = getLiveEstatesCivicStatus(s);
    assert(st.hasPrisonCell && st.graveCount === 1 && st.unburiedFallenCount === 0, 'Prison cell and grave must be live in status');
  }

  // =========================================================================
  // 6. Day 14+ Mayor's Manor (7x7), Town Council Hall (9x7), Wedding Pavilion (5x5)
  // =========================================================================
  {
    const s = makeMatureColony(3108, 14, 'stone_wall');
    s.stats.raidersDefeated = 0;
    s.mayorId = s.pawns[0].id;
    s.relationships = {
      [s.pawns[1].id]: { [s.pawns[2].id]: { opinion: 90, status: 'lover', lastInteractAt: 200, sharedEvents: 8 } },
      [s.pawns[2].id]: { [s.pawns[1].id]: { opinion: 90, status: 'lover', lastInteractAt: 200, sharedEvents: 8 } },
    };
    s.resources.wood = 2000;
    s.resources.stone = 2000;
    markGridDirty(s);

    // 6a. Town Council Hall (9x7 = 63 cells, priority 92)
    const stone1 = s.resources.stone;
    assert(stepCivilizationArchitect(s), 'Day 14 colony with pop >= 5 should plan 9x7 Town Council Hall');
    const councilBps = listActiveBlueprints(s);
    assert(
      councilBps.length === 63 && councilBps.every((b) => b.projectId?.startsWith('civ-council_hall-')),
      `Expected 9x7 (63 cells) Town Council Hall, got ${councilBps.length} (${councilBps[0]?.projectId})`,
    );
    assert(s.resources.stone < stone1, 'Town Council Hall must deduct real stone cost');
    finishBlueprints(s, s.pawns[0].id);
    s.gameTime += 5;
    stepCivilizationArchitect(s); // complete council hall

    // 6b. Mayor's Manor (7x7 = 49 cells, priority 88)
    s.gameTime += 5;
    const stone2 = s.resources.stone;
    assert(stepCivilizationArchitect(s), "Day 14 colony with elected Mayor should plan 7x7 Mayor's Manor");
    const manorBps = listActiveBlueprints(s);
    assert(
      manorBps.length === 49 && manorBps.every((b) => b.projectId?.startsWith('civ-mayor_manor-')),
      `Expected 7x7 (49 cells) Mayor's Manor, got ${manorBps.length} (${manorBps[0]?.projectId})`,
    );
    assert(s.resources.stone < stone2, "Mayor's Manor must deduct real stone cost");
    finishBlueprints(s, s.pawns[0].id);
    s.gameTime += 5;
    stepCivilizationArchitect(s); // complete mayor manor

    // 6c. Wedding Pavilion (5x5 = 25 cells, priority 84)
    s.gameTime += 5;
    const stone3 = s.resources.stone;
    assert(stepCivilizationArchitect(s), 'Day 14 colony with bonded couple should plan 5x5 Wedding Pavilion');
    const pavilionBps = listActiveBlueprints(s);
    assert(
      pavilionBps.length === 25 && pavilionBps.every((b) => b.projectId?.startsWith('civ-wedding_pavilion-')),
      `Expected 5x5 (25 cells) Wedding Pavilion, got ${pavilionBps.length} (${pavilionBps[0]?.projectId})`,
    );
    assert(s.resources.stone < stone3, 'Wedding Pavilion must deduct real stone cost');
    finishBlueprints(s, s.pawns[0].id);
    s.gameTime += 5;
    stepCivilizationArchitect(s); // complete wedding pavilion

    const st = getLiveEstatesCivicStatus(s);
    assert(
      st.completedCivicLandmarks.includes('council_hall') &&
      st.completedCivicLandmarks.includes('mayor_manor') &&
      st.completedCivicLandmarks.includes('wedding_pavilion'),
      `Expected all 3 civic landmarks completed, got ${JSON.stringify(st.completedCivicLandmarks)}`,
    );
  }

  // =========================================================================
  // 7. Zero Freebies & Active Raid Safety Gate
  // =========================================================================
  {
    const s = makeMatureColony(3109, 14, 'stone_wall');
    s.mayorId = s.pawns[0].id;
    s.resources.wood = 20;
    s.resources.stone = 5;
    s.resources.steel = 15;
    const w0 = s.resources.wood;
    const st0 = s.resources.stone;
    const stl0 = s.resources.steel;
    stepCivilizationArchitect(s);
    assert(
      listActiveBlueprints(s).length === 0 &&
      s.resources.wood === w0 &&
      s.resources.stone === st0 &&
      s.resources.steel === stl0,
      'Zero freebies: broke colony must place 0 blueprints and debit 0 resources',
    );

    // Active raid blocks all Wave 31 builds even with huge surpluses
    const sRaid = makeMatureColony(3110, 14, 'stone_wall');
    sRaid.mayorId = sRaid.pawns[0].id;
    sRaid.pawns.push({
      ...sRaid.pawns[0],
      id: 'raider-active',
      name: 'Raider',
      faction: 'raider',
      x: sRaid.pawns[0].x + 5,
      y: sRaid.pawns[0].y,
      downed: false,
      dead: false,
      fleeing: false,
    });
    markGridDirty(sRaid);
    assert(!stepCivilizationArchitect(sRaid), 'Active raid must halt all Wave 31 Track 3 civic/estate builds');
  }

  return {
    passed: true,
    assertions,
    summary: `Wave 31 Track 3 live estates/roads/prison/burial/civic checks passed (${assertions} assertions)`,
  };
}
