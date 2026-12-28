import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import {
  evaluateCivilizationPhase,
  stepCivilizationArchitect,
  stepNeighborhood,
} from '../src/game/ai/neighborhood';
import {
  assessColonyDistrictSurplus,
  setPolicy,
} from '../src/game/ai/projects';
import {
  EXPANSION_SHAPES,
  accessibleExpansionRoom,
  countOpenInteriorFloorTiles,
  findExpansionPlot,
  findSites,
} from '../src/game/ai/projectSites';
import {
  analyzeAllRooms,
  analyzeRoomDynamics,
  findSocialVenueTile,
} from '../src/game/ai/roomDynamics';
import {
  analyzeStructuralSupport,
  ensureHallRoofSupport,
  planSpaciousHallSupport,
} from '../src/game/ai/structuralSupport';
import { getColonyIndex, getRoomAt, markGridDirty } from '../src/game/colonyIndex';
import { BUILD_MENU_ORDER, ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import { applyToolAtTile } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState, Structure, StructureType } from '../src/game/types';

function makeDistrictColony(colonistCount = 6, seed = 8801): GameState {
  const s = createInitialGameState(
    `DistrictTest-${seed}`,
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  const template = s.pawns[0];
  while (s.pawns.length < colonistCount) {
    const i = s.pawns.length;
    s.pawns.push({
      ...structuredClone(template),
      id: `col-dist-${i}`,
      name: `Colonist ${i + 1}`,
    });
  }
  s.pawns.length = colonistCount;

  const { x, y } = s.landing!;
  Object.assign(s, {
    day: 14,
    hour: 10,
    season: 'spring',
    gameTime: 1600,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e6,
    weather: { type: 'clear', endsAt: 1e6 },
  });
  Object.assign(s.resources, {
    wood: 979,
    steel: 543,
    stone: 140,
    meal: colonistCount * 5,
    raw_food: colonistCount * 4,
    medicine: 10,
    silver: 200,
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
  s.tiles[y + 3][x - 1].zone = 'stockpile';
  for (let i = 0; i < 4; i++) {
    s.tiles[y + 2][x + 4 + i].zone = 'grow';
  }

  const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  const dormsNeeded = Math.ceil(colonistCount / 3);
  for (let d = 0; d < dormsNeeded; d++) {
    const ox = -10 + d * 6;
    const oy = -7;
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
      food: 95,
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
    p.roles.grower = true;
    p.roles.miner = true;
    if (p.priorities) {
      p.priorities.builder = 1;
      p.priorities.grower = 1;
      p.priorities.miner = 1;
    }
  }

  markGridDirty(s);
  return s;
}

function buildBoxRoom(
  s: GameState,
  x: number,
  y: number,
  w: number,
  h: number,
  wall: 'wood_wall' | 'stone_wall',
  floor: 'wood_floor' | 'stone_floor'
): number {
  const doorDx = Math.floor((w - 1) / 2);
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y + dy][x + dx];
      if (edge) {
        const type: Structure['type'] = dy === h - 1 && dx === doorDx ? 'door' : wall;
        t.structure = { type, hp: STRUCTURES[type].maxHp, maxHp: STRUCTURES[type].maxHp };
      } else {
        t.terrain = floor;
      }
    }
  }
  markGridDirty(s);
  return getRoomAt(s, x + 1, y + 1)?.id ?? 0;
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
          history: { id: `h-${count}`, builtDay: s.day, builtById: builderId },
        };
      }
      count++;
    }
  }
  markGridDirty(s);
  return count;
}

export function runDepthDistrictEntertainment18Tests(): { passed: number; failed: number } {
  let passed = 0;
  let failed = 0;
  const failures: string[] = [];

  const check = (cond: unknown, msg: string) => {
    if (cond) {
      passed++;
    } else {
      failed++;
      failures.push(msg);
      console.error(`[FAIL] DepthDistrictEntertainment18 · ${msg}`);
    }
  };

  // =========================================================================
  // 1. Buildable Social/Entertainment Structures (tavern_bar, hearth_cafe, game_hall)
  // =========================================================================
  {
    const newTypes: StructureType[] = ['tavern_bar', 'hearth_cafe', 'game_hall'];
    for (const st of newTypes) {
      const def = STRUCTURES[st];
      check(Boolean(def), `STRUCTURES defines ${st}`);
      check(
        def.name.length >= 6 && def.description.length >= 20 && def.category === 'furniture',
        `${st} has full English UI label, description, and furniture category`
      );
      check(BUILD_MENU_ORDER.includes(st), `${st} is available in BUILD_MENU_ORDER for manual building`);
      check(
        (def.cost.wood ?? 0) >= 15 && ((def.cost.steel ?? 0) > 0 || (def.cost.stone ?? 0) > 0),
        `${st} has fair non-zero real material costs`
      );
    }

    // Verify manual build + exact material payment + exact cancel refund via applyToolAtTile
    const s = makeDistrictColony(3, 8801);
    const { x, y } = s.landing!;
    for (let i = 0; i < newTypes.length; i++) {
      const st = newTypes[i];
      const def = STRUCTURES[st];
      const w0 = s.resources.wood;
      const st0 = s.resources.steel;
      const sto0 = s.resources.stone;
      const tx = x - 4 + i * 2;
      const ty = y + 4;
      const ok = applyToolAtTile(s, tx, ty, { category: 'build', structure: st }, true);
      check(
        ok &&
          s.tiles[ty][tx].blueprint?.structure === st &&
          s.resources.wood === w0 - (def.cost.wood ?? 0) &&
          s.resources.steel === st0 - (def.cost.steel ?? 0) &&
          s.resources.stone === sto0 - (def.cost.stone ?? 0),
        `applyToolAtTile charges exact real cost for ${st}`
      );
      const cancelled = applyToolAtTile(s, tx, ty, { category: 'orders', action: 'cancel' }, true);
      check(
        cancelled &&
          !s.tiles[ty][tx].blueprint &&
          s.resources.wood === w0 &&
          s.resources.steel === st0 &&
          s.resources.stone === sto0,
        `Cancelling ${st} refunds exact real materials`
      );
    }
  }

  // =========================================================================
  // 2. ColonyIndex Tracking, RoomDynamics Classification & findSocialVenueTile
  // =========================================================================
  {
    const s = makeDistrictColony(4, 8802);
    const { x, y } = s.landing!;
    const pawn = s.pawns[0];

    // Before building venues, only the outdoor dining table exists
    const tableOnly = findSocialVenueTile(s, pawn);
    check(
      tableOnly !== null && tableOnly.venueKind === 'table' && !tableOnly.indoors,
      `findSocialVenueTile falls back to outdoor table when no social halls exist (got ${tableOnly?.venueKind})`
    );

    // Build 4 distinct enclosed halls: Production Hall, Frontier Tavern, Hearth Cafe, Entertainment Hall
    const prodId = buildBoxRoom(s, x - 12, y + 4, 6, 5, 'wood_wall', 'wood_floor');
    s.tiles[y + 5][x - 11].structure = { type: 'forge', hp: 120, maxHp: 120 };
    s.tiles[y + 5][x - 9].structure = { type: 'mill', hp: 120, maxHp: 120 };
    s.tiles[y + 5][x - 8].structure = { type: 'herb_bench', hp: 120, maxHp: 120 };
    s.tiles[y + 6][x - 11].structure = { type: 'loom', hp: 120, maxHp: 120 };
    s.tiles[y + 6][x - 8].structure = { type: 'sewing_table', hp: 120, maxHp: 120 };

    const tavId = buildBoxRoom(s, x - 5, y + 4, 6, 5, 'wood_wall', 'wood_floor');
    s.tiles[y + 5][x - 4].structure = { type: 'tavern_bar', hp: 130, maxHp: 130 };
    s.tiles[y + 6][x - 2].structure = { type: 'table', hp: 85, maxHp: 85 };

    const cafeId = buildBoxRoom(s, x + 2, y + 4, 5, 5, 'stone_wall', 'stone_floor');
    s.tiles[y + 5][x + 3].structure = { type: 'hearth_cafe', hp: 135, maxHp: 135 };

    const gameId = buildBoxRoom(s, x + 8, y + 4, 6, 5, 'wood_wall', 'wood_floor');
    s.tiles[y + 5][x + 9].structure = { type: 'game_hall', hp: 110, maxHp: 110 };
    s.tiles[y + 5][x + 12].structure = { type: 'horseshoe_pin', hp: 55, maxHp: 55 };
    markGridDirty(s);

    const idx = getColonyIndex(s);
    check(
      idx.productionStationCount === 5 && idx.workshopCount === 6 && idx.workshopTiles.length === 6,
      `colonyIndex tracks all 5 production stations + research_bench (prod=${idx.productionStationCount}, ws=${idx.workshopCount})`
    );
    check(
      idx.entertainmentCount === 4 && idx.entertainmentTiles.length === 4 && idx.socialVenueTiles.length === 6,
      `colonyIndex tracks tavern_bar, hearth_cafe, game_hall, horseshoe_pin, and tables (ent=${idx.entertainmentCount}, social=${idx.socialVenueTiles.length})`
    );

    const prodDyn = analyzeRoomDynamics(s, prodId);
    const tavDyn = analyzeRoomDynamics(s, tavId);
    const cafeDyn = analyzeRoomDynamics(s, cafeId);
    const gameDyn = analyzeRoomDynamics(s, gameId);

    check(
      prodDyn?.dynamicFunction === 'production_hall' && prodDyn.roomLabel === 'Production Hall',
      `Enclosed forge/mill/loom/sewing/herb_bench room classifies as Production Hall (got ${prodDyn?.dynamicFunction}/${prodDyn?.roomLabel})`
    );
    check(
      tavDyn?.dynamicFunction === 'tavern' &&
        tavDyn.roomLabel === 'Frontier Tavern' &&
        tavDyn.baseKind === 'tavern' &&
        tavDyn.moodDelta >= 3,
      `Enclosed tavern_bar room classifies as Frontier Tavern with positive mood bonus (got ${tavDyn?.dynamicFunction}, mood=${tavDyn?.moodDelta})`
    );
    check(
      cafeDyn?.dynamicFunction === 'hearth_cafe' &&
        cafeDyn.roomLabel === 'Hearth Cafe' &&
        cafeDyn.baseKind === 'cafe' &&
        cafeDyn.moodDelta >= 3,
      `Enclosed hearth_cafe room classifies as Hearth Cafe with positive mood bonus (got ${cafeDyn?.dynamicFunction}, mood=${cafeDyn?.moodDelta})`
    );
    check(
      gameDyn?.dynamicFunction === 'entertainment_hall' &&
        gameDyn.roomLabel === 'Entertainment Hall' &&
        gameDyn.baseKind === 'entertainment' &&
        gameDyn.moodDelta >= 3,
      `Enclosed game_hall room classifies as Entertainment Hall with positive mood bonus (got ${gameDyn?.dynamicFunction}, mood=${gameDyn?.moodDelta})`
    );

    // findSocialVenueTile must pick one of the real indoor social halls over the outdoor dining table
    const bestVenue = findSocialVenueTile(s, pawn);
    check(
      bestVenue !== null &&
        bestVenue.indoors &&
        ['tavern_bar', 'hearth_cafe', 'game_hall'].includes(bestVenue.venueKind) &&
        bestVenue.moodBonus >= 9 &&
        bestVenue.stressRelief >= 25,
      `findSocialVenueTile selects indoor Tavern/Cafe/Game Hall with strong mood/stress relief (got ${bestVenue?.venueKind}, mood=${bestVenue?.moodBonus}, stress=${bestVenue?.stressRelief})`
    );

    // Cold weather biases toward warm indoor Cafe/Tavern; low joy boosts Game Hall
    pawn.x = x + 10.5;
    pawn.y = y + 9.5;
    pawn.joy = 20;
    const nearGame = findSocialVenueTile(s, pawn);
    check(
      nearGame?.venueKind === 'game_hall' && nearGame.roomLabel === 'Entertainment Hall',
      `Colonist near Entertainment Hall with low joy selects game_hall (got ${nearGame?.venueKind})`
    );
  }

  // =========================================================================
  // 3. Spacious 5x5-7x5 Room Shapes & Automatic Structural Roof Support
  // =========================================================================
  {
    const hallKinds = [
      'production_hall',
      'tavern_hall',
      'hearth_cafe_hall',
      'entertainment_hall',
      'town_hall',
    ] as const;
    for (const kind of hallKinds) {
      const shape = EXPANSION_SHAPES[kind];
      const openFloors = countOpenInteriorFloorTiles(shape);
      check(
        shape.width >= 5 && shape.height >= 5 && openFloors >= 7,
        `${kind} is spacious (${shape.width}×${shape.height}) with ${openFloors} open interior floor tiles`
      );
      const supportCheck = planSpaciousHallSupport(shape.width, shape.height);
      check(
        !supportCheck.needsInteriorPillar,
        `${kind} (${shape.width}×${shape.height}) needs 0 wasted pillars under default 6-tile span`
      );
    }

    // Verify findExpansionPlot & accessibleExpansionRoom work on 6×5 production_hall and provide open heater space
    const s = makeDistrictColony(3, 8803);
    const { x, y } = s.landing!;
    // Pack starter dorm completely so NO heater site exists before the spacious Production Hall is built
    for (let dy = -6; dy <= -5; dy++) {
      for (let dx = -9; dx <= -7; dx++) {
        if (!s.tiles[y + dy][x + dx].structure) {
          s.tiles[y + dy][x + dx].structure = { type: 'bed', hp: 90, maxHp: 90 };
        }
      }
    }
    markGridDirty(s);
    check(findSites(s, 'heater', 16).length === 0, 'Packed starter dorm initially has 0 open indoor tiles for a heater');

    const prodPlot = findExpansionPlot(s, 'production_hall', 18, []);
    check(prodPlot !== null && !prodPlot.needsClearance, 'findExpansionPlot locates a clean 6×5 plot for production_hall');
    if (prodPlot) {
      const shape = EXPANSION_SHAPES.production_hall;
      for (const c of shape.cells) {
        const t = s.tiles[prodPlot.site.y + c.dy][prodPlot.site.x + c.dx];
        if (c.structure === 'wood_floor' || c.structure === 'stone_floor') {
          t.terrain = c.structure;
        } else {
          t.structure = {
            type: c.structure,
            hp: STRUCTURES[c.structure].maxHp,
            maxHp: STRUCTURES[c.structure].maxHp,
          };
        }
      }
      markGridDirty(s);
      check(
        accessibleExpansionRoom(s, prodPlot.site, 'production_hall'),
        'Completed 6×5 production_hall is enclosed and fully accessible'
      );
      check(
        findSites(s, 'heater', 18).length > 0,
        'Spacious 6×5 production_hall guarantees open indoor floor space for heaters without nagging'
      );

      // Structural support: 6×5 hall under default maxSpan=6 spends 0 resources
      const stone0 = s.resources.stone;
      const wood0 = s.resources.wood;
      const noWaste = ensureHallRoofSupport(s);
      check(
        noWaste.placed.length === 0 && s.resources.stone === stone0 && s.resources.wood === wood0,
        'ensureHallRoofSupport wastes 0 resources on safely supported 6×5 hall'
      );

      // Wide 17×17 hall under maxSpan=6 gets automatic paid interior support pillar and becomes 100% supported
      const wideId = buildBoxRoom(s, 50, 4, 17, 17, 'stone_wall', 'stone_floor');
      const beforeWide = analyzeStructuralSupport(s, { maxSpan: 6 });
      check(beforeWide.hasCollapseRisk && beforeWide.totalUnsupportedTiles === 9, 'Wide 17×17 hall detects unsupported center roof tiles');
      const reinforced = ensureHallRoofSupport(s, { roomId: wideId, maxSpan: 6 });
      check(
        reinforced.placed.length === 1 &&
          reinforced.spent.stone === 5 &&
          !reinforced.report.hasCollapseRisk &&
          reinforced.report.totalUnsupportedTiles === 0,
        `ensureHallRoofSupport installs minimal paid pillar (spent=${reinforced.spent.stone} stone, remaining=${reinforced.report.totalUnsupportedTiles})`
      );
    }
  }

  // =========================================================================
  // 4. Autonomous Multi-District Expansion on Day 14 Surplus Colony (979 Wood, 543 Steel)
  // =========================================================================
  {
    const s = makeDistrictColony(7, 8804);
    const { x, y } = s.landing!;
    s.stats.raidersDefeated = 4;
    s.research.unlocked.electricity = true;
    s.research.unlocked.medicine_craft = true;
    s.research.unlocked.precision_turrets = true;
    // Deliberately leave metallurgy/milling/weaving/herbalism UNLOCKED = false to prove
    // sims still build real production workshops (forge/mill/loom/sewing_table/herb_bench) autonomously!
    s.tiles[y + 4][x - 4].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y + 4][x - 3].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.tiles[y + 4][x + 1].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
    s.tiles[y + 4][x + 3].structure = { type: 'sandbag', hp: 180, maxHp: 180 };
    s.batteryCharge = 500;
    markGridDirty(s);

    const surplusBefore = assessColonyDistrictSurplus(s);
    check(
      surplusBefore.hasSurplus &&
        surplusBefore.needsProductionDistrict &&
        surplusBefore.needsSocialDistrict &&
        surplusBefore.needsStoneFortification,
      `Surplus planner identifies all 3 needed districts on Day 14 surplus colony (${surplusBefore.summary})`
    );

    activateAutopilot(s);
    const woodStart = s.resources.wood;
    const steelStart = s.resources.steel;
    const stoneStart = s.resources.stone;

    for (let cycle = 0; cycle < 20; cycle++) {
      s.gameTime += 5;
      stepNeighborhood(s);
      if (getColonyIndex(s).blueprints.length > 0) {
        finishBlueprints(s, s.pawns[0].id);
        stepNeighborhood(s);
      }
    }

    const idx = getColonyIndex(s);
    const c = idx.structureCounts;
    const rooms = analyzeAllRooms(s);
    const phase = evaluateCivilizationPhase(s);

    check(
      s.resources.wood < woodStart - 250 &&
        s.resources.steel < steelStart &&
        s.resources.stone < stoneStart,
      `Autopilot genuinely invests real Wood/Steel/Stone surplus instead of hoarding (wood ${woodStart}->${Math.floor(s.resources.wood)}, steel ${steelStart}->${Math.floor(s.resources.steel)}, stone ${stoneStart}->${Math.floor(s.resources.stone)})`
    );
    check(
      idx.productionStationCount >= 2 &&
        rooms.some((r) => r.dynamicFunction === 'production_hall' && r.area >= 9),
      `District 1 built a spacious Production Hall with real craft workshops (stations=${idx.productionStationCount}, rooms=${rooms.map((r) => `${r.dynamicFunction}(${r.area})`).join(', ')})`
    );
    check(
      (c.tavern_bar ?? 0) >= 1 && (c.hearth_cafe ?? 0) >= 1 && (c.game_hall ?? 0) >= 1,
      `District 2 built real Frontier Tavern, Hearth Cafe, and Game Hall (tavern=${c.tavern_bar ?? 0}, cafe=${c.hearth_cafe ?? 0}, games=${c.game_hall ?? 0})`
    );
    check(
      rooms.some((r) => r.dynamicFunction === 'tavern') &&
        rooms.some((r) => r.dynamicFunction === 'hearth_cafe') &&
        rooms.some((r) => r.dynamicFunction === 'entertainment_hall'),
      `All 3 social halls are enclosed rooms with proper dynamic room classifications`
    );
    check(
      (c.stone_wall ?? 0) >= 6,
      `District 3 invested surplus stone into fireproof stone fortifications/masonry (stone_wall=${c.stone_wall ?? 0})`
    );
    check(
      phase.phase === 'frontier_power' &&
        phase.metrics.hasProductionHall &&
        phase.metrics.hasSocialVenue &&
        phase.metrics.socialVenues >= 3,
      `Colony reached Frontier Power with Production Hall + 3 Social Venues (phase=${phase.phase}, social=${phase.metrics.socialVenues})`
    );
    stopAutopilot(s);
  }

  // =========================================================================
  // 5. Combat-Readiness Steel Shield & Manual Policy Guardrails Preserved
  // =========================================================================
  {
    const s = makeDistrictColony(5, 8805);
    s.day = 8;
    s.resources.wood = 240;
    s.resources.steel = 55; // Above 30 reserve, but needed for Bolt Rifles!
    s.resources.stone = 20;
    for (const p of s.pawns) {
      p.weapon = 'bow';
      p.hasArmor = false;
    }
    markGridDirty(s);
    startHandsFree(s);
    // Run multiple cycles — must NEVER spend shielded combat steel on tavern_bar, game_hall, or forge!
    for (let i = 0; i < 4; i++) {
      s.gameTime += 5;
      stepCivilizationArchitect(s);
      if (getColonyIndex(s).blueprints.length > 0) {
        finishBlueprints(s, s.pawns[0].id);
        stepCivilizationArchitect(s);
      }
    }
    check(
      s.resources.steel === 55 &&
        !(getColonyIndex(s).structureCounts.tavern_bar ?? 0) &&
        !(getColonyIndex(s).structureCounts.game_hall ?? 0) &&
        !(getColonyIndex(s).structureCounts.forge ?? 0),
      `Combat-Readiness Steel Shield protects rifle steel (steel=${s.resources.steel})`
    );
    endHandsFree(s);

    const m = makeDistrictColony(5, 8806);
    setPolicy(m, { mode: 'manual' });
    check(
      !stepCivilizationArchitect(m) && getColonyIndex(m).blueprints.length === 0,
      'Manual policy completely blocks autonomous district builds'
    );
  }

  if (failed > 0) {
    throw new Error(`DepthDistrictEntertainment18 failed (${failed}/${passed + failed}): ${failures.join(' | ')}`);
  }

  return { passed, failed };
}
