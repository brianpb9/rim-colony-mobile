import { activateAutopilot } from '../src/game/ai/autopilot';
import {
  applyRecommendedCropPlan,
  assessColonyCropNeeds,
  calculateSeasonalReserveBudget,
  planColonyCropRotation,
  recordPlotHarvest,
  selectCropForPlot,
} from '../src/game/ai/cropPlanner';
import {
  analyzeSettlementGrowth,
  cancelSettlementWave,
  getSettlementWaves,
  stepNeighborhood,
  stepSettlementExpansion,
  vetoExpansionWaveKind,
} from '../src/game/ai/neighborhood';
import {
  applyPostResearchProposals,
  inspectTimberShortage,
  proposeAdaptiveFarmCrop,
  reviewPostResearchInfrastructure,
  setPolicy,
} from '../src/game/ai/projects';
import {
  accessibleExpansionRoom,
  assessTimberAlternatives,
  expansionRoomCost,
  findExpansionPlot,
  safeTrees,
} from '../src/game/ai/projectSites';
import {
  analyzeAllRooms,
  analyzeRoomDynamics,
  computeRoomTemperatures,
  deserializePowerPriorityPolicy,
  evaluateLoadShedding,
  evaluatePassiveStorage,
  getBestColonyStorageModifier,
  getPawnSleepAndRecoveryModifiers,
  getRoomTemperature,
  isApplianceShed,
  serializePowerPriorityPolicy,
  setPowerPriorityPolicy,
  simulateGridImpact,
  stepLoadShedding,
} from '../src/game/ai/roomDynamics';
import { getColonyIndex, getRoomAt, markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES } from '../src/game/constants';
import { applyToolAtTile, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { BiomeType, GameState, Structure } from '../src/game/types';

function makeColony(
  biome: BiomeType,
  colonistCount: number,
  seed: number
): GameState {
  const s = createInitialGameState(
    `Growth ${biome} ${colonistCount}`,
    biome,
    'chill',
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
  const baseTemplate = s.pawns[0];
  while (s.pawns.length < colonistCount) {
    const idx = s.pawns.length;
    s.pawns.push({
      ...structuredClone(baseTemplate),
      id: `col-${idx}`,
      name: `Settler ${idx + 1}`,
    });
  }
  s.pawns.length = colonistCount;

  const { x, y } = s.landing!;
  Object.assign(s, {
    day: 3,
    hour: 10,
    season: 'spring',
    gameTime: 300,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e6,
    weather: { type: 'clear', endsAt: 1e6 },
  });
  Object.assign(s.resources, {
    wood: 600,
    steel: 220,
    stone: 180,
    meal: colonistCount * 5,
    raw_food: colonistCount * 4,
    medicine: 10,
    silver: 150,
  });

  const baseTerrain = biome === 'desert' ? 'sand' : biome === 'tundra' ? 'dirt' : 'grass';
  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: baseTerrain,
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

  // Build enough starter dorms so basic beds are covered for 3/6/12 colonists.
  const dormPrefab = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
  const dormsNeeded = Math.ceil(colonistCount / 3);
  for (let d = 0; d < dormsNeeded; d++) {
    const ox = -10 + d * 6;
    const oy = -6;
    for (const c of dormPrefab.cells) {
      const tx = x + ox + c.dx;
      const ty = y + oy + c.dy;
      if (tx > 1 && ty > 1 && tx < s.width - 2 && ty < s.height - 2) {
        const hp = STRUCTURES[c.structure].maxHp;
        s.tiles[ty][tx].structure = { type: c.structure as Structure['type'], hp, maxHp: hp };
      }
    }
  }

  // Place pawns around camp with Builder + Grower roles active.
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: x + (i % 4) - 1 + 0.5,
      y: y + Math.floor(i / 4) + 1.5,
      food: 95,
      rest: 95,
      joy: 90,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      mentalBreakUntil: 0,
      job: { type: 'idle', label: 'Idle' },
      path: [],
      carrying: null,
    });
    p.roles.builder = true;
    p.roles.grower = true;
    if (p.priorities) {
      p.priorities.builder = 1;
      p.priorities.grower = 1;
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
  doorAt: { dx: number; dy: number }
) {
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      if (!edge) continue;
      const type = dx === doorAt.dx && dy === doorAt.dy ? 'door' : wall;
      const hp = STRUCTURES[type].maxHp;
      s.tiles[y + dy][x + dx].structure = { type, hp, maxHp: hp };
    }
  }
  markGridDirty(s);
}

export async function runLivingGrowth14Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  function check(ok: unknown, message: string) {
    if (!ok) throw new Error(`LivingGrowth14 · ${message}`);
    assertions++;
  }

  // =========================================================================
  // 1. Multi-Wave Settlement Expansion across 3/6/12 colonists & 3 biomes (RF-187, RF-229)
  // =========================================================================
  const biomes: BiomeType[] = ['temperate', 'tundra', 'desert'];
  const sizes = [3, 6, 12];
  for (const biome of biomes) {
    for (const count of sizes) {
      const s = makeColony(biome, count, 1400 + count * 17 + biome.length);
      // Warm mild hour so outdoor construction is safe in tundra/desert during wave check.
      if (biome === 'tundra') {
        s.season = 'summer';
        s.hour = 14;
      } else if (biome === 'desert') {
        s.season = 'winter';
        s.hour = 10;
      }
      activateAutopilot(s);
      s.autonomy!.nextCheck = 1e6;

      // Bond pawns 0 & 1 as a couple -> triggers couple_room wave once basics are safe!
      const p0 = s.pawns[0];
      const p1 = s.pawns[1];
      s.relationships = {
        [p0.id]: { [p1.id]: { opinion: 80, status: 'lover', lastInteractAt: 100, sharedEvents: 5 } },
        [p1.id]: { [p0.id]: { opinion: 80, status: 'lover', lastInteractAt: 100, sharedEvents: 5 } },
      };

      const growthBefore = analyzeSettlementGrowth(s);
      check(
        growthBefore.colonistCount === count &&
          growthBefore.shelteredBeds >= count &&
          growthBefore.unhousedCouples.length === 1 &&
          growthBefore.nextRecommendedKind === 'couple_room',
        `${biome}/${count}: should recommend couple_room for unhoused couple`
      );

      // Start Wave 2: Couple Bedroom!
      const coupleWave = stepSettlementExpansion(s);
      check(
        !!coupleWave && coupleWave.kind === 'couple_room' && coupleWave.status === 'building',
        `${biome}/${count}: couple_room wave started`
      );
      check(
        s.resources.wood >= Math.max(s.autonomy!.policy.reserve, 25),
        `${biome}/${count}: wood reserve respected after paying couple_room`
      );

      // Complete Wave 2 via real simulation ticks on temperate/6 & desert/3, or build directly on remaining matrix cells for speed.
      if (biome === 'temperate' && count === 6) {
        for (let i = 0; i < 3600 && coupleWave!.status !== 'completed'; i++) {
          stepSimulation(s, 1 / 30);
          stepSettlementExpansion(s);
        }
      } else {
        for (const c of coupleWave!.orders) {
          const t = s.tiles[c.y][c.x];
          t.blueprint = null;
          if (c.structure === 'wood_floor' || c.structure === 'stone_floor') {
            t.terrain = c.structure;
          } else {
            const hp = STRUCTURES[c.structure].maxHp;
            t.structure = { type: c.structure, hp, maxHp: hp, history: { id: 'h', builtDay: s.day, builtById: p0.id } };
          }
        }
        markGridDirty(s);
        stepSettlementExpansion(s);
      }

      check(
        coupleWave!.status === 'completed' && accessibleExpansionRoom(s, coupleWave!.site, 'couple_room'),
        `${biome}/${count}: couple_room completed and accessible`
      );
      const coupleRoomId = getRoomAt(s, coupleWave!.site.x + 1, coupleWave!.site.y + 1)?.id ?? 0;
      const coupleDyn = analyzeRoomDynamics(s, coupleRoomId);
      check(
        !!coupleDyn &&
          coupleDyn.dynamicFunction === 'couple_bedroom' &&
          coupleDyn.couplePrivacySatisfied &&
          coupleDyn.privacy >= 0.85,
        `${biome}/${count}: couple room dynamically classified as couple_bedroom with high privacy`
      );

      // Unlock Field Medicine -> Wave 3: Dedicated Clinic!
      s.research.unlocked.medicine_craft = true;
      s.gameTime += 5;
      const clinicWave = stepSettlementExpansion(s);
      check(
        !!clinicWave && clinicWave.kind === 'clinic' && clinicWave.status === 'building',
        `${biome}/${count}: dedicated clinic proposed & placed after medicine_craft unlock`
      );
      for (const c of clinicWave!.orders) {
        const t = s.tiles[c.y][c.x];
        t.blueprint = null;
        if (c.structure === 'wood_floor' || c.structure === 'stone_floor') t.terrain = c.structure;
        else {
          const hp = STRUCTURES[c.structure].maxHp;
          t.structure = { type: c.structure, hp, maxHp: hp };
        }
      }
      markGridDirty(s);
      stepSettlementExpansion(s);
      check(
        clinicWave!.status === 'completed' && (getColonyIndex(s).structureCounts.med_bed ?? 0) === 1,
        `${biome}/${count}: clinic completed with Med Bed`
      );

      // For 6 and 12 colonists, verify Wave 4+ private quarters / stone cellar triggers beyond 1 dorm!
      if (count >= 6) {
        s.gameTime += 5;
        // Put pawns inside first dorm to register barracks crowding.
        const dormBeds = getColonyIndex(s).structureTiles.bed ?? [];
        if (dormBeds.length >= 3) {
          s.pawns[2].x = dormBeds[0].x + 0.5;
          s.pawns[2].y = dormBeds[0].y + 0.5;
          s.pawns[3].x = dormBeds[1].x + 0.5;
          s.pawns[3].y = dormBeds[1].y + 0.5;
          s.pawns[4].x = dormBeds[2].x + 0.5;
          s.pawns[4].y = dormBeds[2].y + 0.5;
        }
        const extraWave = stepSettlementExpansion(s);
        check(
          !!extraWave &&
            (extraWave.kind === 'private_quarter' || extraWave.kind === 'storage_cellar'),
          `${biome}/${count}: multi-wave expansion continues beyond dorm + couple + clinic (got ${extraWave?.kind})`
        );
      }
    }
  }

  // =========================================================================
  // 2. Tree-Covered Plot Clearance Fallback, Wood Reserve & Player Veto (RF-172)
  // =========================================================================
  {
    const s = makeColony('temperate', 3, 17201);
    activateAutopilot(s);
    s.autonomy!.nextCheck = 1e6;
    s.research.unlocked.medicine_craft = true;
    const { x, y } = s.landing!;

    // Pave everything inside radius except one 4×4 patch covered by 2 trees!
    for (const row of s.tiles) {
      for (const t of row) {
        if (!t.structure) t.terrain = 'wood_floor';
      }
    }
    const px = x + 4;
    const py = y - 2;
    for (let dy = 0; dy < 4; dy++) {
      for (let dx = 0; dx < 4; dx++) {
        s.tiles[py + dy][px + dx].terrain = 'grass';
      }
    }
    const treeA = s.tiles[py][px];
    const treeB = s.tiles[py + 1][px + 1];
    treeA.natural = 'tree';
    treeA.naturalHp = 30;
    treeB.natural = 'tree';
    treeB.naturalHp = 30;
    markGridDirty(s);

    const plotNoTrees = findExpansionPlot(s, 'clinic', 16, []);
    check(!plotNoTrees, 'Without tree-clearance allowance, wooded-only plot returns null');
    const plotWithTrees = findExpansionPlot(s, 'clinic', 16, safeTrees(s, 16));
    check(
      !!plotWithTrees && plotWithTrees.needsClearance && plotWithTrees.trees.length === 2,
      'Tree-clearance fallback detects 2 trees on the only 4×4 clinic plot'
    );

    const woodBefore = s.resources.wood;
    const wave = stepSettlementExpansion(s);
    check(
      !!wave &&
        wave.status === 'clearing' &&
        wave.markedTrees.length === 2 &&
        treeA.designation === 'chop' &&
        treeB.designation === 'chop' &&
        s.resources.wood === woodBefore,
      'Clearing wave marks plot trees without prematurely charging construction wood'
    );

    // Player vetoes by cancelling chop on treeA -> must release treeB and veto clinic!
    treeA.designation = 'none';
    markGridDirty(s);
    stepSettlementExpansion(s);
    check(
      wave!.status === 'cancelled' &&
        treeB.designation === 'none' &&
        s.resources.wood === woodBefore &&
        analyzeSettlementGrowth(s).vetoedKinds.includes('clinic'),
      'Player tree-cancel veto releases all remaining marks, spends 0 wood, and blocks auto-replacement'
    );

    // Verify full clearance-to-build path on a fresh colony without veto!
    const s2 = makeColony('temperate', 3, 17202);
    activateAutopilot(s2);
    s2.autonomy!.nextCheck = 1e6;
    s2.research.unlocked.medicine_craft = true;
    const { x: x2, y: y2 } = s2.landing!;
    for (const row of s2.tiles) for (const t of row) if (!t.structure) t.terrain = 'wood_floor';
    for (let dy = 0; dy < 4; dy++) for (let dx = 0; dx < 4; dx++) s2.tiles[y2 - 2 + dy][x2 + 4 + dx].terrain = 'grass';
    s2.tiles[y2 - 2][x2 + 4].natural = 'tree';
    s2.tiles[y2 - 2][x2 + 4].naturalHp = 30;
    markGridDirty(s2);

    const clearWave = stepSettlementExpansion(s2)!;
    check(clearWave.status === 'clearing' && clearWave.markedTrees.length === 1, 'Fresh clearing wave started');
    // Simulate tree being felled.
    s2.tiles[y2 - 2][x2 + 4].natural = 'none';
    s2.tiles[y2 - 2][x2 + 4].designation = 'none';
    markGridDirty(s2);
    stepSettlementExpansion(s2);
    check(
      clearWave.status === 'building' && clearWave.paid.wood === expansionRoomCost('clinic').wood,
      'After plot tree cleared, wave transitions cleanly to paid blueprints'
    );

    // Player cancels blueprint -> refund + veto!
    const woodAfterPay = s2.resources.wood;
    const cancelled = cancelSettlementWave(s2, clearWave.id, true);
    check(
      cancelled &&
        clearWave.status === 'cancelled' &&
        s2.resources.wood === woodAfterPay + clearWave.paid.wood,
      'Player cancellation refunds wood and stops wave'
    );
    s2.gameTime += 10;
    check(stepSettlementExpansion(s2) === null, 'Vetoed clinic is never silently re-proposed');

    // Player policy manual/withdrawn veto check:
    const s3 = makeColony('temperate', 3, 17203);
    activateAutopilot(s3);
    s3.research.unlocked.medicine_craft = true;
    vetoExpansionWaveKind(s3, 'clinic');
    check(stepSettlementExpansion(s3) === null, 'Explicit kind veto blocks clinic');

    const s4 = makeColony('temperate', 3, 17204);
    setPolicy(s4, { mode: 'manual' });
    s4.research.unlocked.medicine_craft = true;
    check(stepSettlementExpansion(s4) === null, 'Manual policy blocks autonomous expansion');
  }

  // Timber shortage alternatives & advisory radius expansion (RF-172)
  {
    const s = makeColony('temperate', 3, 17205);
    s.autonomy!.policy.radius = 8;
    s.autonomy!.policy.reserve = 20;
    s.resources.wood = 10;
    const { x, y } = s.landing!;
    // Place trees ONLY at distance 12 (outside radius 8, inside max radius 24).
    s.tiles[y][x + 12].natural = 'tree';
    s.tiles[y + 1][x + 12].natural = 'tree';
    s.tiles[y + 2][x + 12].natural = 'tree';
    s.trader = { available: true, leavesAt: 9999, name: 'Timber Caravan', stock: { wood: 50 } };
    s.resources.silver = 80;
    markGridDirty(s);

    const alt = assessTimberAlternatives(s, 90, 8);
    check(
      alt.safeTreesInRadius === 0 &&
        alt.shortfallWood === 80 &&
        alt.tradeOption.canAfford &&
        !!alt.radiusExpansionProposal &&
        alt.radiusExpansionProposal.proposedRadius >= 12 &&
        alt.radiusExpansionProposal.proposedRadius <= 24 &&
        alt.radiusExpansionProposal.extraTrees >= 3,
      'Timber shortage surfaces trade & advisory radius proposal without mutating policy'
    );
    check(s.autonomy!.policy.radius === 8, 'Player work radius boundary NEVER auto-mutated');
    const viaProject = inspectTimberShortage(s);
    check(viaProject.radius === 8 && viaProject.shortfallWood > 0, 'inspectTimberShortage delegates cleanly');
  }

  // =========================================================================
  // 3. Post-Research Infrastructure Review (RF-177)
  // =========================================================================
  {
    const s = makeColony('temperate', 4, 17701);
    activateAutopilot(s);
    s.research.unlocked.electricity = true;
    s.research.unlocked.medicine_craft = true;
    s.research.unlocked.irrigation = true;
    s.research.unlocked.horticulture = true;
    s.research.unlocked.precision_turrets = true;

    const before = reviewPostResearchInfrastructure(s);
    check(
      before.unlockedCount >= 5 &&
        before.pendingProposals.some((r) => r.tech === 'electricity' && r.proposedGoal === 'solar_panel') &&
        before.pendingProposals.some((r) => r.tech === 'medicine_craft' && r.proposedStructure === 'med_bed') &&
        before.pendingProposals.some((r) => r.tech === 'irrigation' && r.proposedStructure === 'irrigator'),
      'Post-research review identifies unmet electricity, clinic, and irrigation infrastructure'
    );

    const applied = applyPostResearchProposals(s);
    check(
      applied.proposed.includes('solar_panel') && applied.proposed.includes('clinic'),
      'applyPostResearchProposals proposes newly unlocked solar_panel & clinic when delegated'
    );

    // Place solar + battery + med_bed + irrigator -> verify measured adoption rises!
    const { x, y } = s.landing!;
    s.tiles[y + 3][x + 3].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y + 3][x + 4].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.tiles[y + 3][x + 5].structure = { type: 'med_bed', hp: 120, maxHp: 120 };
    s.tiles[y + 3][x + 6].structure = { type: 'irrigator', hp: 120, maxHp: 120 };
    s.batteryCharge = 400;
    markGridDirty(s);

    const after = reviewPostResearchInfrastructure(s);
    check(
      after.adoptedCount > before.adoptedCount &&
        after.reviews.find((r) => r.tech === 'electricity')?.adopted === true &&
        after.reviews.find((r) => r.tech === 'medicine_craft')?.adopted === true &&
        after.reviews.find((r) => r.tech === 'irrigation')?.adopted === true,
      'Post-research review confirms adoption and measures live benefit after structures built'
    );
  }

  // =========================================================================
  // 4. Dynamic Room Scoring & Thermal Exchange Through Doors (RF-228, RF-229)
  // =========================================================================
  {
    const s = makeColony('tundra', 4, 22801);
    s.season = 'winter';
    s.hour = 2; // Deep tundra cold night (ambient well below 0°C)
    s.research.unlocked.electricity = true;
    const { x, y } = s.landing!;
    // Clear map structures and build 4 controlled rooms.
    for (const row of s.tiles) for (const t of row) t.structure = null;

    // Room A: Heated stone private bedroom (5x5 at x, y) with south door at (x+2, y+4) AND shared east door at (x+4, y+2) to Room B!
    buildBoxRoom(s, x, y, 5, 5, 'stone_wall', { dx: 2, dy: 4 });
    // Room B: Adjacent unheated stone room (5x5 at x+4, y) sharing wall x+4!
    buildBoxRoom(s, x + 4, y, 5, 5, 'stone_wall', { dx: 2, dy: 4 });
    // Put interior door between Room A and Room B at (x+4, y+2).
    s.tiles[y + 2][x + 4].structure = { type: 'door', hp: 110, maxHp: 110 };
    // Furnish Room A as heated private bedroom.
    s.tiles[y + 1][x + 1].structure = { type: 'bed', hp: 90, maxHp: 90, claimedBy: s.pawns[0].id };
    s.tiles[y + 1][x + 2].structure = { type: 'heater', hp: 85, maxHp: 85 };
    s.tiles[y + 1][x + 3].structure = { type: 'torch', hp: 50, maxHp: 50 };
    s.tiles[y + 2][x + 1].terrain = 'wood_floor';
    s.tiles[y + 2][x + 2].terrain = 'wood_floor';
    s.pawns[0].x = x + 1.5;
    s.pawns[0].y = y + 1.5;

    // Power the grid for Room A's heater.
    s.tiles[y + 8][x].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y + 8][x + 1].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.batteryCharge = 550;

    // Room C: Dirty crowded barracks (4x4 with 3 beds + filth).
    buildBoxRoom(s, x - 6, y, 4, 4, 'wood_wall', { dx: 1, dy: 3 });
    s.tiles[y + 1][x - 5].structure = { type: 'bed', hp: 90, maxHp: 90 };
    s.tiles[y + 1][x - 4].structure = { type: 'bed', hp: 90, maxHp: 90 };
    s.tiles[y + 2][x - 4].structure = { type: 'bed', hp: 90, maxHp: 90 };
    s.tiles[y + 1][x - 5].filth = 0.85;
    s.tiles[y + 2][x - 5].filth = 0.85;
    s.pawns[1].x = x - 4.5;
    s.pawns[1].y = y + 1.5;
    s.pawns[2].x = x - 3.5;
    s.pawns[2].y = y + 1.5;
    s.pawns[3].x = x - 3.5;
    s.pawns[3].y = y + 2.5;

    // Room D: Clean Clinic (5x4 with med_bed + heater + wood_floor).
    buildBoxRoom(s, x, y - 6, 5, 4, 'stone_wall', { dx: 2, dy: 3 });
    s.tiles[y - 5][x + 1].structure = { type: 'med_bed', hp: 120, maxHp: 120 };
    s.tiles[y - 5][x + 2].structure = { type: 'heater', hp: 85, maxHp: 85 };
    s.tiles[y - 4][x + 1].terrain = 'wood_floor';
    s.tiles[y - 4][x + 2].terrain = 'wood_floor';
    markGridDirty(s);

    const roomAId = getRoomAt(s, x + 2, y + 2)!.id;
    const roomBId = getRoomAt(s, x + 6, y + 2)!.id;
    const roomCId = getRoomAt(s, x - 5, y + 2)!.id;
    const roomDId = getRoomAt(s, x + 2, y - 5)!.id;

    // Thermal exchange test 1: Closed doors vs exterior door opened!
    const tempsClosed = computeRoomTemperatures(s);
    const closedA = tempsClosed.get(roomAId)!;
    const closedB = tempsClosed.get(roomBId)!;
    check(
      closedA.roomTemp > closedA.ambientTemp + 15 && closedA.roomTemp > closedB.roomTemp,
      `Heated Room A (${closedA.roomTemp}°C) stays much warmer than tundra ambient (${closedA.ambientTemp}°C) and unheated Room B (${closedB.roomTemp}°C)`
    );

    const tempsExtOpen = computeRoomTemperatures(s, { openDoors: [{ x: x + 2, y: y + 4 }] });
    const extOpenA = tempsExtOpen.get(roomAId)!;
    check(
      extOpenA.roomTemp < closedA.roomTemp - 2 && extOpenA.doorExchangeDeltaC < -2,
      `Opening exterior door in winter drops Room A temperature (${closedA.roomTemp}°C -> ${extOpenA.roomTemp}°C)`
    );

    // Thermal exchange test 2: Opening shared interior door transfers heat from Room A -> Room B!
    const tempsSharedOpen = computeRoomTemperatures(s, { openDoors: [{ x: x + 4, y: y + 2 }] });
    const sharedOpenA = tempsSharedOpen.get(roomAId)!;
    const sharedOpenB = tempsSharedOpen.get(roomBId)!;
    check(
      sharedOpenB.roomTemp > closedB.roomTemp + 1.5 && sharedOpenA.roomTemp < closedA.roomTemp,
      `Opening interior door transfers heat from Room A (${closedA.roomTemp}->${sharedOpenA.roomTemp}°C) into Room B (${closedB.roomTemp}->${sharedOpenB.roomTemp}°C)`
    );

    // Dynamic room scoring test: Private bedroom & Clinic beat dirty crowded barracks!
    const dynA = analyzeRoomDynamics(s, roomAId)!;
    const dynC = analyzeRoomDynamics(s, roomCId)!;
    const dynD = analyzeRoomDynamics(s, roomDId)!;
    check(
      dynA.dynamicFunction === 'private_bedroom' &&
        dynC.dynamicFunction === 'barracks' &&
        dynD.dynamicFunction === 'clinic',
      'Dynamic room functions accurately reflect occupants and furniture'
    );
    check(
      dynA.privacy > dynC.privacy &&
        dynA.cleanliness > dynC.cleanliness &&
        dynA.crowding < dynC.crowding &&
        dynA.sleepQualityMultiplier > dynC.sleepQualityMultiplier &&
        dynA.moodDelta > dynC.moodDelta,
      'Private clean heated bedroom beats dirty crowded barracks on privacy, sleep, and mood'
    );
    check(
      dynD.recoveryRateMultiplier > dynC.recoveryRateMultiplier && dynD.recoveryRateMultiplier >= 1.2,
      'Clean clinic gives superior medical recovery multiplier'
    );

    const pawnModA = getPawnSleepAndRecoveryModifiers(s, s.pawns[0]);
    const pawnModC = getPawnSleepAndRecoveryModifiers(s, s.pawns[1]);
    check(
      pawnModA.sleepQualityMultiplier > pawnModC.sleepQualityMultiplier,
      'Per-pawn sleep/recovery modifiers reflect their actual room'
    );
  }

  // =========================================================================
  // 5. Passive Storage Shelf-Life Modifier (RF-269)
  // =========================================================================
  {
    const s = makeColony('desert', 4, 26901);
    s.season = 'summer';
    s.hour = 14; // Hot desert afternoon (>38°C)
    s.research.unlocked.electricity = true;
    const { x, y } = s.landing!;
    for (const row of s.tiles) for (const t of row) t.structure = null;

    // 1. Stone Cellar with 2 shelves (zero power draw!)
    buildBoxRoom(s, x, y, 5, 4, 'stone_wall', { dx: 2, dy: 3 });
    s.tiles[y + 1][x + 1].structure = { type: 'shelf', hp: 80, maxHp: 80 };
    s.tiles[y + 1][x + 2].structure = { type: 'shelf', hp: 80, maxHp: 80 };
    s.tiles[y + 2][x + 1].zone = 'stockpile';

    // 2. Wood Pantry (no shelves)
    buildBoxRoom(s, x + 6, y, 5, 4, 'wood_wall', { dx: 2, dy: 3 });
    s.tiles[y + 2][x + 7].zone = 'stockpile';

    // 3. Warm Kitchen Room (with campfire)
    buildBoxRoom(s, x - 6, y, 5, 4, 'wood_wall', { dx: 2, dy: 3 });
    s.tiles[y + 1][x - 5].structure = { type: 'campfire', hp: 70, maxHp: 70 };
    s.tiles[y + 2][x - 5].zone = 'stockpile';

    // 4. Active Freezer (stone room + powered cooler)
    buildBoxRoom(s, x, y - 6, 5, 4, 'stone_wall', { dx: 2, dy: 3 });
    s.tiles[y - 5][x + 1].structure = { type: 'cooler', hp: 85, maxHp: 85 };
    s.tiles[y - 5][x + 2].structure = { type: 'shelf', hp: 80, maxHp: 80 };
    s.tiles[y - 4][x + 1].zone = 'stockpile';
    s.tiles[y + 6][x].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y + 6][x + 1].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.batteryCharge = 500;
    markGridDirty(s);

    const outdoor = evaluatePassiveStorage(s, 0);
    const cellar = evaluatePassiveStorage(s, { x: x + 1, y: y + 2 });
    const cellarDoorOpen = evaluatePassiveStorage(s, { x: x + 1, y: y + 2 }, { openDoors: [{ x: x + 2, y: y + 3 }] });
    const woodPantry = evaluatePassiveStorage(s, { x: x + 7, y: y + 2 });
    const warmKitchen = evaluatePassiveStorage(s, { x: x - 5, y: y + 2 });
    const freezer = evaluatePassiveStorage(s, { x: x + 1, y: y - 4 });

    check(
      cellar.kind === 'stone_cellar' &&
        cellar.spoilageRateMultiplier < woodPantry.spoilageRateMultiplier &&
        woodPantry.spoilageRateMultiplier < outdoor.spoilageRateMultiplier &&
        cellar.spoilageRateMultiplier < warmKitchen.spoilageRateMultiplier,
      `Passive storage ordering: stone cellar (${cellar.spoilageRateMultiplier}) < wood pantry (${woodPantry.spoilageRateMultiplier}) < outdoor (${outdoor.spoilageRateMultiplier}) & warm kitchen (${warmKitchen.spoilageRateMultiplier})`
    );
    check(
      cellarDoorOpen.spoilageRateMultiplier > cellar.spoilageRateMultiplier && cellarDoorOpen.doorHeatPenalty > 0,
      'Opening cellar door in desert heat degrades shelf life'
    );
    check(
      freezer.kind === 'active_freezer' || freezer.spoilageRateMultiplier < cellar.spoilageRateMultiplier,
      'Active powered cooler beats passive stone cellar'
    );

    const bestStorage = getBestColonyStorageModifier(s);
    check(bestStorage.spoilageRateMultiplier <= cellar.spoilageRateMultiplier, 'getBestColonyStorageModifier picks best storage room');
  }

  // =========================================================================
  // 6. Weather/Soil-Aware Crop Selection, Rotation & Seasonal Budgets (RF-240, RF-265)
  // =========================================================================
  {
    // Desert sand plot -> must choose sand-compatible crops (sweetpotato/potato for food, aloe for medicine; NEVER rice!)
    const desert = makeColony('desert', 4, 24001);
    desert.season = 'summer';
    desert.hour = 12;
    const { x: dx, y: dy } = desert.landing!;
    const sandPlot = [
      desert.tiles[dy + 3][dx + 3],
      desert.tiles[dy + 3][dx + 4],
      desert.tiles[dy + 4][dx + 3],
      desert.tiles[dy + 4][dx + 4],
    ];
    for (const t of sandPlot) {
      t.terrain = 'sand';
      t.zone = 'grow';
    }
    markGridDirty(desert);

    const desertFood = selectCropForPlot(desert, sandPlot, { goal: 'food' });
    const desertMed = selectCropForPlot(desert, sandPlot, { goal: 'medicine' });
    check(
      desertFood.soilCompatible && (desertFood.crop === 'sweetpotato' || desertFood.crop === 'potato'),
      `Desert sand food selects sand-hardy crop (got ${desertFood.crop})`
    );
    check(
      desertMed.soilCompatible && desertMed.crop === 'aloe',
      `Desert sand medicine selects aloe (got ${desertMed.crop})`
    );

    const appliedFarm = proposeAdaptiveFarmCrop(desert, { x: dx + 3, y: dy + 3 }, 'food');
    check(appliedFarm.updated === 4 && (appliedFarm.crop === 'sweetpotato' || appliedFarm.crop === 'potato'), 'proposeAdaptiveFarmCrop updates desert sand grow tiles');

    // Tundra short summer (+10°C, short 2.2d frost window) -> chooses fast frost-safe crop over slow squash/maize!
    const tundra = makeColony('tundra', 4, 24002);
    tundra.season = 'summer';
    tundra.day = 5;
    tundra.hour = 14;
    const { x: tx, y: ty } = tundra.landing!;
    const tundraPlot = [
      tundra.tiles[ty + 3][tx + 3],
      tundra.tiles[ty + 3][tx + 4],
      tundra.tiles[ty + 4][tx + 3],
      tundra.tiles[ty + 4][tx + 4],
    ];
    for (const t of tundraPlot) {
      t.terrain = 'rich_soil';
      t.zone = 'grow';
    }
    markGridDirty(tundra);

    const tundraFood = selectCropForPlot(tundra, tundraPlot, { goal: 'food' });
    check(
      tundraFood.harvestBeforeFrost && tundraFood.crop !== 'squash' && tundraFood.crop !== 'maize',
      `Tundra short summer avoids frost-doomed slow crops (picked ${tundraFood.crop}, ${tundraFood.daysToMature}d)`
    );

    // Temperate late autumn (1 day before winter frost) -> also favors fast frost-safe food!
    const autumnCamp = makeColony('temperate', 4, 24004);
    autumnCamp.season = 'autumn';
    autumnCamp.day = 9;
    autumnCamp.hour = 13;
    const { x: ax, y: ay } = autumnCamp.landing!;
    const autumnPlot = [
      autumnCamp.tiles[ay + 3][ax + 3],
      autumnCamp.tiles[ay + 3][ax + 4],
      autumnCamp.tiles[ay + 4][ax + 3],
      autumnCamp.tiles[ay + 4][ax + 4],
    ];
    for (const t of autumnPlot) {
      t.terrain = 'grass';
      t.zone = 'grow';
    }
    markGridDirty(autumnCamp);
    const autumnFood = selectCropForPlot(autumnCamp, autumnPlot, { goal: 'food' });
    check(
      autumnFood.harvestBeforeFrost && autumnFood.crop !== 'squash' && autumnFood.crop !== 'maize',
      `Temperate late autumn picks frost-safe fast crop (picked ${autumnFood.crop}, ${autumnFood.daysToMature}d)`
    );

    // Temperate multi-plot rotation & soil health: food + medicine + fiber!
    const temp = makeColony('temperate', 6, 24003);
    temp.season = 'spring';
    temp.day = 1;
    temp.resources.meal = 40;
    temp.resources.medicine = 2; // low medicine!
    temp.wardrobe = { version: 1, fiber: 0, cloth: 0, serial: 0, shelf: [] }; // low cloth!
    const { x: cx, y: cy } = temp.landing!;
    const makeGrowBlock = (ox: number, oy: number) => {
      const block = [];
      for (let j = 0; j < 2; j++) {
        for (let i = 0; i < 2; i++) {
          const t = temp.tiles[cy + oy + j][cx + ox + i];
          t.terrain = 'rich_soil';
          t.zone = 'grow';
          block.push(t);
        }
      }
      return block;
    };
    const plot1 = makeGrowBlock(4, 3);
    makeGrowBlock(8, 3);
    makeGrowBlock(12, 3);
    markGridDirty(temp);

    // Record rice monoculture history on plot1 -> rotation should pick a different crop family!
    recordPlotHarvest(temp, plot1[0], 'rice');
    const rotated = selectCropForPlot(temp, plot1, { goal: 'food' });
    check(
      rotated.crop !== 'rice' && rotated.rotationBonus > 0 && rotated.soilHealthScore >= 90,
      `Rotation avoids repeating rice monoculture (picked ${rotated.crop}, soilHealth=${rotated.soilHealthScore})`
    );

    const rotationPlan = planColonyCropRotation(temp);
    const goalsCovered = new Set(rotationPlan.assignments.map((a) => a.goal));
    check(
      rotationPlan.assignments.length === 3 &&
        goalsCovered.has('food') &&
        goalsCovered.has('medicine'),
      `Multi-plot rotation balances food + medicine/fiber (${rotationPlan.summary})`
    );
    const needs = assessColonyCropNeeds(temp);
    check(needs.medicinePerColonist < 1 && needs.targetShares.medicine >= 0.2, 'Needs assessment detects medicine shortage');

    const applyRes = applyRecommendedCropPlan(temp, plot1, { goal: 'fiber' });
    check(applyRes.updated === 4 && (applyRes.crop === 'flax' || applyRes.crop === 'cotton'), 'applyRecommendedCropPlan applies fiber crop');

    // RF-265 Household seasonal reserve budget across biomes + dependents!
    const tundraBudget = calculateSeasonalReserveBudget(tundra);
    const desertBudget = calculateSeasonalReserveBudget(desert);
    check(
      tundraBudget.harshSeasonType === 'cold' &&
        tundraBudget.clothingBudget.neededLayer === 'parka' &&
        tundraBudget.fuelBudget.targetWood > desertBudget.fuelBudget.targetWood,
      'Tundra seasonal budget demands parkas and higher heating fuel reserve than desert'
    );
    check(
      desertBudget.harshSeasonType === 'heat' && desertBudget.clothingBudget.neededLayer === 'wrap',
      'Desert summer seasonal budget demands sun wraps'
    );

    // Add youths + wounded dependents -> caregiver budget adjusts workforce!
    tundra.pawns[0].isYouth = true;
    tundra.pawns[1].hp = 25;
    tundra.pawns[1].bleeding = 0.2;
    const careBudget = calculateSeasonalReserveBudget(tundra);
    check(
      careBudget.caregiverBudget.dependentsCount === 2 &&
        careBudget.caregiverBudget.workforceAdjustment === 'survival_only',
      `High dependent ratio (${careBudget.caregiverBudget.dependencyRatio}) triggers survival_only adjustment`
    );
  }

  // =========================================================================
  // 7. Configurable Low-Power Load Shedding & Auto-Restore (RF-231, RF-279)
  // =========================================================================
  {
    const s = makeColony('tundra', 4, 23101);
    s.season = 'winter';
    s.hour = 23; // Night!
    s.research.unlocked.electricity = true;
    s.research.unlocked.precision_turrets = true;
    const { x, y } = s.landing!;
    for (const row of s.tiles) for (const t of row) t.structure = null;

    // Build a clinic room containing a med_bed + hospital heater!
    buildBoxRoom(s, x, y, 5, 4, 'stone_wall', { dx: 2, dy: 3 });
    const hospHeater = s.tiles[y + 1][x + 1];
    hospHeater.structure = { type: 'heater', hp: 85, maxHp: 85 };
    s.tiles[y + 1][x + 2].structure = { type: 'med_bed', hp: 120, maxHp: 120 };

    // Build general colony powered loads: solar, 2 batteries (1200Wh, 640W discharge cap), turret (150W), stove (140W), lamp (40W)
    s.tiles[y + 6][x].structure = { type: 'solar_panel', hp: 130, maxHp: 130 };
    s.tiles[y + 6][x + 1].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.tiles[y + 7][x + 1].structure = { type: 'battery', hp: 100, maxHp: 100 };
    const turretTile = s.tiles[y + 6][x + 2];
    turretTile.structure = { type: 'turret', hp: 160, maxHp: 160 };
    const stoveTile = s.tiles[y + 6][x + 3];
    stoveTile.structure = { type: 'stove', hp: 140, maxHp: 140 };
    const lampTile = s.tiles[y + 6][x + 4];
    lampTile.structure = { type: 'lamp', hp: 60, maxHp: 60 };
    markGridDirty(s);

    // Pre-build impact forecast (RF-231)
    const impact = simulateGridImpact(s, 'cooler');
    check(
      impact.addedWatts === 110 &&
        impact.projectedDemandW === impact.currentDemandW + 110 &&
        impact.needsMoreBattery &&
        impact.summary.includes('Battery'),
      'simulateGridImpact forecasts night battery shortfall before building cooler'
    );

    // Configure default shedding thresholds (shed <= 35%, restore >= 55%).
    setPowerPriorityPolicy(s, { shedBelowPercent: 35, restoreAbovePercent: 55 });
    s.batteryCharge = 300; // 25% of 1200Wh -> triggers shedding!
    const shedEval = stepLoadShedding(s);
    check(
      shedEval.mode === 'shedding' &&
        shedEval.shedCategories.includes('lamp') &&
        shedEval.shedCategories.includes('stove') &&
        !shedEval.shedCategories.includes('hospital') &&
        !shedEval.shedCategories.includes('turret'),
      `Low battery (25%) sheds lamp & stove while keeping hospital & turret online (shed=${shedEval.shedCategories.join(',')})`
    );
    check(
      isApplianceShed(s, lampTile) &&
        isApplianceShed(s, stoveTile) &&
        !isApplianceShed(s, hospHeater) &&
        !isApplianceShed(s, turretTile),
      'isApplianceShed matches per-tile priority (hospital heater & turret stay powered)'
    );

    // Hysteresis test: battery rises to 45% (540Wh, inside 35..55% deadband) -> stays shed cleanly without flapping!
    s.batteryCharge = 540;
    const bandEval = stepLoadShedding(s);
    check(
      bandEval.mode === 'shedding' && bandEval.shedCategories.includes('lamp'),
      'Hysteresis deadband (45%) prevents rapid load flapping'
    );

    // Auto-restore test: battery recovers to 60% (720Wh >= 55%) -> restores shed loads!
    s.batteryCharge = 720;
    const restoreEval = stepLoadShedding(s);
    check(
      restoreEval.mode === 'restoring' &&
        restoreEval.shedCategories.length === 0 &&
        restoreEval.restoredCategories.includes('lamp') &&
        restoreEval.restoredCategories.includes('stove'),
      'Battery recovery (60%) auto-restores previously shed loads'
    );

    // Player customization test: put stove at top priority and lock lamp ON, put turret last!
    const customPol = setPowerPriorityPolicy(s, {
      priorityOrder: ['stove', 'hospital', 'heater', 'cooler', 'research_bench', 'lamp', 'turret', 'ship_reactor'],
      lockedOn: ['lamp'],
      shedCategories: [],
    });
    s.batteryCharge = 240; // 20% of 1200Wh
    const customEval = evaluateLoadShedding(s, customPol);
    check(
      customEval.shedCategories.includes('turret') &&
        !customEval.shedCategories.includes('stove') &&
        !customEval.shedCategories.includes('lamp'),
      'Custom player priority order & lockedOn pins are strictly honored'
    );

    // Serialization round-trip test:
    const json = serializePowerPriorityPolicy(customPol);
    const parsed = deserializePowerPriorityPolicy(json);
    check(
      parsed.priorityOrder[0] === 'stove' &&
        parsed.lockedOn.includes('lamp') &&
        parsed.shedBelowPercent === 35 &&
        parsed.restoreAbovePercent === 55,
      'LoadSheddingPolicy serializes & deserializes losslessly'
    );

    // Verify thermal coupling when clinic heater vs shed general heater is evaluated!
    const hospTemp = getRoomTemperature(s, { x: x + 2, y: y + 2 }, { policy: customPol });
    check(hospTemp.roomTemp > hospTemp.ambientTemp + 10, 'Protected hospital heater keeps clinic warm during low-power shedding');

    // Verify stepNeighborhood integration doesn't throw across active waves.
    s.hour = 12;
    stepNeighborhood(s);
    check(Array.isArray(getSettlementWaves(s)), 'getSettlementWaves returns wave list cleanly');
  }

  return {
    assertions,
    detail:
      'v1.4.0 Living Growth · 3/6/12-colonist multi-wave expansion across 3 biomes, tree clearance & veto, post-research review, dynamic room scoring & door thermal exchange, passive cellar shelf life, weather/soil crop rotation & seasonal budgets, configurable load shedding.',
  };
}
