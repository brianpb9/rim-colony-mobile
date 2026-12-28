import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAP_HEIGHT, MAP_WIDTH, SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import type { BiomeType, GameState, Pawn, ResearchState, TechId, Tile } from '../src/game/types';
import {
  STEWARD_CHOP_MAX_ACTIVE,
  STEWARD_COOLDOWN_SEC,
  STEWARD_MINE_MAX_ACTIVE,
  STEWARD_REFOREST_MIN_CENTER_DIST,
  STEWARD_REFOREST_SAPLING_HP,
  STEWARD_REFOREST_TARGETS,
  computeColonyInitiativeReport,
  computeStewardAmbientTemperature,
  hashStewardSeed,
  isColonySafeForProactiveSteward,
  resetProactiveStewardRuntime,
  stepFrontierReforestation,
  stepProactiveChopping,
  stepProactiveColonySteward,
  stepProactiveMaintenanceAndAntiGabut,
  stepProactiveMining,
} from '../src/game/systems/proactiveColonySteward';

function cloneState(s: GameState): GameState {
  return structuredClone(s);
}

const ALL_TECHS: readonly TechId[] = [
  'electricity',
  'stonecutting',
  'armory',
  'medicine_craft',
  'precision_turrets',
  'weaving',
  'horticulture',
  'irrigation',
  'milling',
  'metallurgy',
  'herbalism',
  'starship',
];

function makeResearch(): ResearchState {
  const progress = {} as Record<TechId, number>;
  const unlocked = {} as Record<TechId, boolean>;
  for (const tech of ALL_TECHS) {
    progress[tech] = 0;
    unlocked[tech] = tech === 'electricity' || tech === 'stonecutting';
  }
  return { activeTech: null, progress, unlocked };
}

function makePawnTemplate(x: number, y: number): Pawn {
  return {
    id: 'col-template',
    name: 'Starter',
    faction: 'colony',
    x,
    y,
    hp: 100,
    maxHp: 100,
    bleeding: 0,
    downed: false,
    dead: false,
    isYouth: false,
    awayOnExpeditionId: null,
    idleWaitUntil: 0,
    skinColor: '#e0ac69',
    shirtColor: '#3b82f6',
    hairColor: '#1e293b',
    food: 85,
    rest: 85,
    mood: 75,
    targetMood: 75,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: 'Steadfast',
    traitDesc: 'Calm under frontier pressure.',
    skills: {
      shooting: 5,
      melee: 4,
      construction: 5,
      mining: 6,
      growing: 6,
      cooking: 4,
      medical: 4,
      intellectual: 4,
    },
    roles: {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    },
    priorities: {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    },
    weapon: 'pistol',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    facing: 1,
    bobPhase: 0,
  };
}

function makeBaseColony(seed = 42061, biome: BiomeType = 'temperate'): GameState {
  const width = MAP_WIDTH;
  const height = MAP_HEIGHT;
  const defaultTerrain: Tile['terrain'] =
    biome === 'desert' ? 'sand' : biome === 'tundra' ? 'snow' : 'grass';
  const tiles: Tile[][] = [];
  for (let y = 0; y < height; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < width; x++) {
      row.push({
        x,
        y,
        terrain: defaultTerrain,
        natural: 'none',
        naturalHp: 0,
        cropGrowth: 0,
        zone: 'none',
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        filth: 0,
      });
    }
    tiles.push(row);
  }

  const cx = Math.floor(width / 2);
  const cy = Math.floor(height / 2);

  return {
    version: 1,
    colonyName: `Wave42Steward-${seed}`,
    biome,
    difficulty: 'classic',
    season: 'spring',
    year: 1,
    gridVersion: 1,
    mapSeed: seed,
    landing: { x: cx, y: cy, landform: 'meadow' },
    width,
    height,
    tiles,
    pawns: [makePawnTemplate(cx, cy + 1)],
    groundItems: [],
    projectiles: [],
    particles: [],
    decals: [],
    floatingTexts: [],
    screenShake: 0,
    resources: {
      wood: 80,
      steel: 60,
      stone: 40,
      raw_food: 30,
      meal: 15,
      medicine: 4,
      silver: 150,
    },
    alerts: [],
    gameTime: 60,
    day: 1,
    hour: 10,
    speed: 1,
    weather: { type: 'clear', endsAt: 360 },
    research: makeResearch(),
    trader: { available: false, leavesAt: 0, name: '' },
    shipLaunch: { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 },
    nextEventAt: 500,
    raidsDefeated: 0,
    gameOver: false,
    victory: false,
    defense: undefined,
    pendingRaidNegotiation: null,
    stats: {
      structuresBuilt: 0,
      mealsCooked: 0,
      raidersDefeated: 0,
      animalsHunted: 0,
    },
  };
}

function clearMapToOpenTerrain(s: GameState, terrain: Tile['terrain'] = 'grass'): void {
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y][x];
      t.terrain = terrain;
      t.natural = 'none';
      t.naturalHp = 0;
      t.cropGrowth = 0;
      t.zone = 'none';
      t.zonePolicy = undefined;
      t.designation = 'none';
      t.structure = null;
      t.blueprint = null;
      t.fire = 0;
      t.filth = 0;
    }
  }
  s.groundItems = [];
  s.gridVersion = (s.gridVersion ?? 0) + 1;
}

function makeColonyAdult(template: Pawn, overrides: Partial<Pawn> & { id: string; name: string }): Pawn {
  const p = structuredClone(template);
  Object.assign(p, {
    faction: 'colony',
    dead: false,
    downed: false,
    drafted: false,
    isYouth: false,
    awayOnExpeditionId: null,
    hp: 100,
    maxHp: 100,
    bleeding: 0,
    food: 85,
    rest: 85,
    mood: 75,
    mentalBreakUntil: 0,
    idleWaitUntil: 0,
    worn: undefined,
    job: { type: 'idle', label: 'Idle' },
    path: [],
  });
  Object.assign(p, overrides);
  return p;
}

/**
 * Builds the exact Day 61 crisis scenario reported from live playtest:
 * - 0 Wood, 10 Steel, 12 Stone
 * - 6 healthy idle adult colonists with all Builder priorities dropped to 0
 * - 5 damaged wooden walls + 1 damaged door + 1 damaged solar panel
 * - 0 active mine/chop orders
 * - Stripped starter forest around colony center (radius < 18 completely barren)
 * - Distant steel_ore veins, distant rock outcrops, distant exterior trees
 * - Buried unreachable steel_ore, indoor trapped tree, and fire-adjacent hazards
 * - Dead colonist stale reservation + stale claimedBy
 * - 2 deadlocked unpaid autonomy projects (> 1.5 days stuck, 0 designated tiles)
 */
function buildDay61CrisisFixture(seed = 42061): {
  state: GameState;
  center: { x: number; y: number };
  bestBuilderId: string;
  fireOreCoord: { x: number; y: number };
  buriedOreCoord: { x: number; y: number };
  indoorTreeCoord: { x: number; y: number };
} {
  const s = makeBaseColony(seed, 'temperate');
  clearMapToOpenTerrain(s, 'grass');

  const cx = Math.floor(s.width / 2); // 36
  const cy = Math.floor(s.height / 2); // 25
  s.landing = { x: cx, y: cy, landform: 'meadow' };

  s.day = 61;
  s.hour = 11; // Midday work hours (06:00-20:00)
  s.season = 'summer';
  s.weather = { type: 'clear', endsAt: 61 * SECONDS_PER_DAY + 200 };
  s.gameTime = 61 * SECONDS_PER_DAY + 40;

  s.resources = {
    wood: 0,
    steel: 10,
    stone: 12,
    raw_food: 40,
    meal: 18,
    medicine: 4,
    silver: 250,
    component: 2,
    chemfuel: 0,
  };

  s.autopilot = {
    enabled: true,
    since: 100,
    day: 1,
    wood: 80,
    food: 15,
    crew: [],
    deaths: 0,
    projects: [],
  };

  // Colony core shelter (5x5 enclosed room centered at cx, cy with 5 damaged wood walls + 1 damaged door)
  for (let y = cy - 2; y <= cy + 2; y++) {
    for (let x = cx - 2; x <= cx + 2; x++) {
      const isBorder = x === cx - 2 || x === cx + 2 || y === cy - 2 || y === cy + 2;
      if (!isBorder) continue;
      if (x === cx && y === cy + 2) {
        s.tiles[y][x].structure = {
          type: 'door',
          hp: 60,
          maxHp: STRUCTURES.door.maxHp,
        };
      } else {
        s.tiles[y][x].structure = {
          type: 'wood_wall',
          hp: STRUCTURES.wood_wall.maxHp,
          maxHp: STRUCTURES.wood_wall.maxHp,
        };
      }
    }
  }
  // Damage exactly 5 wooden walls along the north edge
  for (let dx = -2; dx <= 2; dx++) {
    const wall = s.tiles[cy - 2][cx + dx].structure!;
    wall.hp = 45;
  }
  // Put a stale dead-pawn reservation (`claimedBy`) on one damaged wood wall
  s.tiles[cy - 2][cx].structure!.claimedBy = 'dead-colonist-99';

  // Core indoor structures (bed & campfire + damaged solar panel outside)
  s.tiles[cy][cx].structure = {
    type: 'bed',
    hp: STRUCTURES.bed.maxHp,
    maxHp: STRUCTURES.bed.maxHp,
  };
  s.tiles[cy][cx + 1].structure = {
    type: 'campfire',
    hp: STRUCTURES.campfire.maxHp,
    maxHp: STRUCTURES.campfire.maxHp,
  };
  s.tiles[cy + 4][cx].structure = {
    type: 'solar_panel',
    hp: 70,
    maxHp: STRUCTURES.solar_panel.maxHp,
  };

  // Sealed windowless stone room at (cx + 10, cy) containing an indoor tree (must NOT be chopped)
  const indoorTreeCoord = { x: cx + 10, y: cy };
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx + 9; x <= cx + 11; x++) {
      if (x === indoorTreeCoord.x && y === indoorTreeCoord.y) {
        s.tiles[y][x].natural = 'tree';
        s.tiles[y][x].naturalHp = 100;
      } else {
        s.tiles[y][x].structure = {
          type: 'stone_wall',
          hp: STRUCTURES.stone_wall.maxHp,
          maxHp: STRUCTURES.stone_wall.maxHp,
        };
      }
    }
  }

  // Solid 3x3 rock formation at (cx - 12, cy) with buried unreachable steel_ore at center
  const buriedOreCoord = { x: cx - 12, y: cy };
  for (let y = cy - 1; y <= cy + 1; y++) {
    for (let x = cx - 13; x <= cx - 11; x++) {
      if (x === buriedOreCoord.x && y === buriedOreCoord.y) {
        s.tiles[y][x].natural = 'steel_ore';
        s.tiles[y][x].naturalHp = 140;
      } else {
        // Surround with rock AND place fire next to outer edges? Wait - keep rock far away or walled:
        // Use stone_wall ring so the buried steel_ore has zero walkable adjacent tiles!
        s.tiles[y][x].structure = {
          type: 'stone_wall',
          hp: STRUCTURES.stone_wall.maxHp,
          maxHp: STRUCTURES.stone_wall.maxHp,
        };
      }
    }
  }

  // Fire-adjacent steel_ore vein at distance ~10 (MUST be skipped due to active fire)
  const fireOreCoord = { x: cx, y: cy - 10 };
  s.tiles[fireOreCoord.y][fireOreCoord.x].natural = 'steel_ore';
  s.tiles[fireOreCoord.y][fireOreCoord.x].naturalHp = 140;
  s.tiles[fireOreCoord.y][fireOreCoord.x + 1].fire = 0.85;

  // Distant valid steel_ore veins (distance > 20 from center)
  const distantSteelCoords = [
    { x: 10, y: 25 },
    { x: 11, y: 25 },
    { x: 62, y: 25 },
    { x: 63, y: 25 },
  ];
  for (const pt of distantSteelCoords) {
    s.tiles[pt.y][pt.x].natural = 'steel_ore';
    s.tiles[pt.y][pt.x].naturalHp = 140;
  }

  // Distant valid rock outcrops (distance > 20 from center)
  const distantRockCoords = [
    { x: 10, y: 32 },
    { x: 62, y: 32 },
    { x: 36, y: 4 },
  ];
  for (const pt of distantRockCoords) {
    s.tiles[pt.y][pt.x].natural = 'rock';
    s.tiles[pt.y][pt.x].naturalHp = 120;
  }

  // Distant valid exterior trees (only 6 total -> well below temperate target of 28!)
  const distantTreeCoords = [
    { x: 8, y: 12 },
    { x: 9, y: 12 },
    { x: 10, y: 12 },
    { x: 64, y: 12 },
    { x: 65, y: 12 },
    { x: 64, y: 42 },
  ];
  for (const pt of distantTreeCoords) {
    s.tiles[pt.y][pt.x].natural = 'tree';
    s.tiles[pt.y][pt.x].naturalHp = 100;
  }

  // 6 healthy idle adult colonists, all with builder priority dropped to 0
  const template = s.pawns[0];
  const names = ['Maya', 'Kael', 'Orin', 'Sera', 'Dax', 'Nora'];
  const constructionSkills = [4, 9, 6, 3, 7, 5]; // Kael (id: 'col-2', skill 9) is the best builder!
  const colonists: Pawn[] = names.map((name, i) =>
    makeColonyAdult(template, {
      id: `col-${i + 1}`,
      name,
      x: cx + (i - 2) * 0.5,
      y: cy + 3.5,
      idleWaitUntil: s.gameTime + 45,
      skills: {
        ...template.skills,
        construction: constructionSkills[i],
        mining: 6,
        growing: 6,
      },
      roles: {
        builder: false,
        miner: true,
        grower: true,
        cook: true,
        doctor: true,
        hauler: true,
        researcher: true,
      },
      priorities: {
        builder: 0,
        miner: 2,
        grower: 2,
        cook: 2,
        doctor: 2,
        hauler: 2,
        researcher: 2,
      },
    })
  );

  // Add a dead colonist still holding a stale repair job targeting a damaged wood wall
  const deadPawn = makeColonyAdult(template, {
    id: 'dead-colonist-99',
    name: 'Fallen-Vex',
    x: cx,
    y: cy + 3,
    dead: true,
    hp: 0,
    job: { type: 'repair', targetX: cx, targetY: cy - 2, label: 'Repairing Wall' },
    path: [{ x: cx, y: cy - 1 }],
  });

  s.pawns = [...colonists, deadPawn];
  s.autopilot.crew = colonists.map((c) => c.id);

  // 2 deadlocked unpaid autonomy projects (> 1.5 game days stuck, 0 remaining designated tiles)
  s.autonomy = {
    schema: 1,
    policy: { mode: 'delegate', overrides: {}, reserve: 10, radius: 16, woodTarget: 80 },
    serial: 10,
    nextCheck: s.gameTime + 99,
    log: [],
    projects: [
      {
        id: 'proj-deadlock-dorm',
        version: 3,
        goal: 'dorm',
        proposerId: 'col-1',
        ownerId: 'col-1',
        beneficiaryIds: ['col-1'],
        reason: 'Need extra shelter.',
        status: 'blocked',
        blocked: 'No timber within 16 tiles.',
        sites: [],
        trees: [],
        marked: [],
        cost: { wood: 85, steel: 0 },
        woodLeft: 85,
        target: 85,
        paid: false,
        approvedAt: s.gameTime - 2.2 * SECONDS_PER_DAY,
        usedBy: [],
        completed: 0,
        total: 12,
        retryAt: s.gameTime - 1.8 * SECONDS_PER_DAY,
      },
      {
        id: 'proj-deadlock-wood',
        version: 2,
        goal: 'wood',
        proposerId: 'col-2',
        ownerId: 'col-2',
        beneficiaryIds: ['col-2'],
        reason: 'Restock timber.',
        status: 'gathering',
        sites: [],
        trees: [{ x: cx + 3, y: cy + 3 }], // Already chopped long ago (`natural: 'none'`, `designation: 'none'`)
        marked: [{ x: cx + 3, y: cy + 3 }],
        cost: { wood: 0, steel: 0 },
        woodLeft: 80,
        target: 80,
        paid: false,
        approvedAt: s.gameTime - 1.9 * SECONDS_PER_DAY,
        usedBy: [],
        completed: 0,
        total: 0,
        retryAt: 0,
      },
    ],
  };

  s.gridVersion = (s.gridVersion ?? 0) + 1;

  return {
    state: s,
    center: { x: cx + 0.5, y: cy + 0.5 },
    bestBuilderId: 'col-2',
    fireOreCoord,
    buriedOreCoord,
    indoorTreeCoord,
  };
}

export async function runWave42ProactiveStewardAiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  function check(cond: boolean, message: string): void {
    assertions++;
    if (!cond) {
      failures.push(`Assertion #${assertions} failed: ${message}`);
    }
  }

  // ==========================================================================
  // 1. Static Architecture Invariants (Zero Math.random & Zero Circular Deps)
  // ==========================================================================
  {
    const thisDir = path.dirname(fileURLToPath(import.meta.url));
    const stewardPath = path.resolve(process.cwd(), 'src/game/systems/proactiveColonySteward.ts');
    const source = await readFile(stewardPath, 'utf8');

    check(
      !source.includes('Math.random('),
      'proactiveColonySteward.ts contains ZERO Math.random() calls'
    );

    const importLines = source
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line.startsWith('import '));
    check(importLines.length === 2, `proactiveColonySteward.ts has exactly 2 pure imports (got ${importLines.length})`);
    check(
      importLines.every(
        (line) => line.includes("from '../types'") || line.includes("from '../constants'")
      ),
      `All imports come strictly from ../types or ../constants (got: ${importLines.join(' | ')})`
    );
  }

  // ==========================================================================
  // 2. Realistic Day 61 Crisis Fixture (End-to-End Unified Steward Step)
  // ==========================================================================
  {
    const { state: s, center, bestBuilderId, fireOreCoord, buriedOreCoord, indoorTreeCoord } =
      buildDay61CrisisFixture(42061);

    const resourcesBefore = structuredClone(s.resources);
    const gridVersionBefore = s.gridVersion ?? 0;

    // Telemetry before steward acts
    const reportBefore = computeColonyInitiativeReport(s);
    check(reportBefore.activeMineOrders === 0, 'Pre-step report sees 0 active mine orders');
    check(reportBefore.activeChopOrders === 0, 'Pre-step report sees 0 active chop orders');
    check(
      reportBefore.damagedStructuresCount === 7,
      `Pre-step report sees all 7 damaged structures (5 wood walls + door + solar, got ${reportBefore.damagedStructuresCount})`
    );
    check(
      reportBefore.damagedWoodWallsCount === 5,
      `Pre-step report sees 5 damaged wood walls (got ${reportBefore.damagedWoodWallsCount})`
    );
    check(
      reportBefore.idleHealthyAdults === 6,
      `Pre-step report sees 6 idle healthy adults (got ${reportBefore.idleHealthyAdults})`
    );
    check(
      reportBefore.wildTreesCount === 6,
      `Pre-step report counts 6 exterior wild trees (excluding indoor tree, got ${reportBefore.wildTreesCount})`
    );
    check(reportBefore.reforestNeeded === true, 'Pre-step report flags reforestNeeded === true');
    check(
      reportBefore.deadlockedProjectsCount === 2,
      `Pre-step report detects 2 deadlocked projects (got ${reportBefore.deadlockedProjectsCount})`
    );
    check(reportBefore.hasCapableBuilder === false, 'Pre-step report detects no capable builder');
    check(
      reportBefore.recommendations.length >= 5,
      `Pre-step report emits actionable recommendations (got ${reportBefore.recommendations.length})`
    );

    // Execute unified proactive steward step
    const res = stepProactiveColonySteward(s);

    check(res.ran === true, 'Day 61 crisis step ran successfully');
    check(res.skippedReason === undefined, 'Day 61 crisis step had no skip reason');
    check(
      res.minedMarked === 3,
      `Steward marked 3 distant mining tiles (got ${res.minedMarked})`
    );
    check(
      res.steelMarked === 2 && res.stoneMarked === 1,
      `Steward prioritized steel_ore (2) and also marked rock (1) when both low (got steel=${res.steelMarked}, stone=${res.stoneMarked})`
    );
    check(
      res.choppedMarked === 3,
      `Steward marked 3 distant exterior trees for chopping (got ${res.choppedMarked})`
    );
    check(
      res.treesRegrown === 2,
      `Steward deterministically sprouted 2 wild saplings (got ${res.treesRegrown})`
    );
    check(
      res.repairsQueued === 7,
      `Steward queued all 7 damaged structures for repair (got ${res.repairsQueued})`
    );
    check(
      res.damagedWoodWalls === 5,
      `Steward tracked all 5 damaged Timber Walls (got ${res.damagedWoodWalls})`
    );
    check(
      res.builderRestoredId === bestBuilderId && res.builderRestoredName === 'Kael',
      `Steward restored Builder priority on best construction colonist Kael (got ${res.builderRestoredId}/${res.builderRestoredName})`
    );
    check(
      res.staleReservationsCleared >= 2,
      `Steward cleared dead pawn repair job & dead claimedBy reservation (got ${res.staleReservationsCleared})`
    );
    check(
      res.deadlocksCleared === 2,
      `Steward cleared both deadlocked autonomy projects (got ${res.deadlocksCleared})`
    );
    check(
      (s.autonomy?.projects.length ?? -1) === 0,
      'Deadlocked unpaid projects removed cleanly from s.autonomy.projects'
    );
    check(
      s.autonomy?.nextCheck === 0,
      's.autonomy.nextCheck reset to 0 so expansion resumes immediately'
    );
    check(
      (s.autonomy?.log[0] ?? '').includes('Steward AI'),
      's.autonomy.log records deadlocked project cleanup'
    );

    // Verify Builder priority restoration & stale reservation cleanup directly on state
    const kael = s.pawns.find((p) => p.id === bestBuilderId)!;
    check(kael.roles.builder === true, 'Kael now has roles.builder === true');
    check(
      (kael.priorities?.builder ?? 0) >= 1,
      `Kael now has priorities.builder >= 1 (got ${kael.priorities?.builder})`
    );
    check(kael.idleWaitUntil === 0, 'Idle builders woken immediately (idleWaitUntil === 0)');
    check(
      s.tiles[Math.floor(center.y) - 2][Math.floor(center.x)].structure?.claimedBy === undefined,
      'Stale dead claimedBy reservation cleared from damaged wood wall'
    );
    const deadPawn = s.pawns.find((p) => p.id === 'dead-colonist-99')!;
    check(
      deadPawn.job.type === 'idle' && deadPawn.job.targetX === undefined,
      'Dead colonist stale repair job reservation cleared'
    );

    // Verify hazard exclusion & reachability
    check(
      s.tiles[fireOreCoord.y][fireOreCoord.x].designation === 'none',
      'Fire-adjacent steel_ore tile was NOT marked for mining'
    );
    check(
      s.tiles[buriedOreCoord.y][buriedOreCoord.x].designation === 'none',
      'Unreachable buried steel_ore inside stone walls was NOT marked'
    );
    check(
      s.tiles[indoorTreeCoord.y][indoorTreeCoord.x].designation === 'none',
      'Indoor trapped tree inside sealed stone room was NOT marked for chopping'
    );

    // Verify marked mining tiles are distant & valid
    const markedMineTiles: Tile[] = [];
    const markedChopTiles: Tile[] = [];
    const sproutedSaplings: Tile[] = [];
    for (let y = 0; y < s.height; y++) {
      for (let x = 0; x < s.width; x++) {
        const t = s.tiles[y][x];
        if (t.designation === 'mine') markedMineTiles.push(t);
        if (t.designation === 'chop') markedChopTiles.push(t);
        if (t.natural === 'tree' && t.naturalHp === STEWARD_REFOREST_SAPLING_HP) {
          sproutedSaplings.push(t);
        }
      }
    }
    check(markedMineTiles.length === 3, `Exactly 3 tiles have designation === 'mine' (got ${markedMineTiles.length})`);
    check(
      markedMineTiles.every((t) => Math.hypot(t.x + 0.5 - center.x, t.y + 0.5 - center.y) > 16),
      'All marked distant mining tiles came from outer map beyond starter radius 16'
    );
    check(markedChopTiles.length === 3, `Exactly 3 tiles have designation === 'chop' (got ${markedChopTiles.length})`);
    check(
      markedChopTiles.every((t) => Math.hypot(t.x + 0.5 - center.x, t.y + 0.5 - center.y) > 16),
      'All marked distant trees came from outer map beyond starter radius 16'
    );
    check(
      sproutedSaplings.length === 2,
      `Exactly 2 fresh saplings sprouted with naturalHp === ${STEWARD_REFOREST_SAPLING_HP} (got ${sproutedSaplings.length})`
    );
    check(
      sproutedSaplings.every(
        (t) =>
          t.designation === 'none' &&
          (t.terrain === 'grass' || t.terrain === 'rich_soil' || t.terrain === 'dirt') &&
          Math.hypot(t.x + 0.5 - center.x, t.y + 0.5 - center.y) >= STEWARD_REFOREST_MIN_CENTER_DIST
      ),
      'All sprouted saplings are unmarked, on valid terrain, and >= 8 tiles from colony center'
    );

    // Verify ZERO free resources granted
    check(
      JSON.stringify(s.resources) === JSON.stringify(resourcesBefore),
      `Zero free resources granted (before=${JSON.stringify(resourcesBefore)}, after=${JSON.stringify(s.resources)})`
    );
    check(
      (s.gridVersion ?? 0) > gridVersionBefore,
      's.gridVersion incremented after tile designations & reforestation'
    );

    // Verify human-readable English Mind Feed summary line
    check(
      res.summaryLine.startsWith('Steward AI ') &&
        res.summaryLine.includes('Steel Ore') &&
        res.summaryLine.includes('Pine tree') &&
        res.summaryLine.includes('wild sapling') &&
        res.summaryLine.includes('Builder') &&
        res.summaryLine.includes('deadlocked project'),
      `Summary line is clear English telemetry (got: "${res.summaryLine}")`
    );

    // Post-step report reflects live changes
    const reportAfter = computeColonyInitiativeReport(s);
    check(reportAfter.activeMineOrders === 3, 'Post-step report shows 3 active mine orders');
    check(reportAfter.activeChopOrders === 3, 'Post-step report shows 3 active chop orders');
    check(reportAfter.wildTreesCount === 8, `Post-step report shows 8 wild trees (6 + 2 regrown, got ${reportAfter.wildTreesCount})`);
    check(reportAfter.hasCapableBuilder === true, 'Post-step report confirms capable builder is now online');
    check(reportAfter.deadlockedProjectsCount === 0, 'Post-step report confirms 0 deadlocked projects remain');
  }

  // ==========================================================================
  // 3. Cooldown Gate (>= 15s), Active Order Caps (<= 4) & Performance (< 0.1ms avg)
  // ==========================================================================
  {
    const { state: s } = buildDay61CrisisFixture(42062);

    const first = stepProactiveColonySteward(s);
    check(first.ran === true && first.minedMarked === 3 && first.choppedMarked === 3, 'First call runs and marks 3 mine / 3 chop');

    // Within cooldown window (< 15s) -> instant no-op
    s.gameTime += 5;
    const tooEarly1 = stepProactiveColonySteward(s);
    check(
      tooEarly1.ran === false && tooEarly1.skippedReason === 'cooldown' && tooEarly1.minedMarked === 0,
      'Call at +5s skipped by 15s cooldown'
    );

    s.gameTime += 9.5; // +14.5s total
    const tooEarly2 = stepProactiveColonySteward(s);
    check(
      tooEarly2.ran === false && tooEarly2.skippedReason === 'cooldown',
      'Call at +14.5s still skipped by 15s cooldown'
    );

    // After full 15s cooldown -> runs again, but caps active mine & chop strictly at 4
    s.gameTime += 0.6; // +15.1s total
    const second = stepProactiveColonySteward(s);
    check(second.ran === true, 'Call at +15.1s passes cooldown gate');
    check(
      second.minedMarked === 1,
      `Second call caps total active mine orders at ${STEWARD_MINE_MAX_ACTIVE} (3 + 1 = 4, got +${second.minedMarked})`
    );
    check(
      second.choppedMarked === 1,
      `Second call caps total active chop orders at ${STEWARD_CHOP_MAX_ACTIVE} (3 + 1 = 4, got +${second.choppedMarked})`
    );
    check(
      second.treesRegrown === 0,
      'Second call on same Day 61 does NOT regrow additional saplings (once per day)'
    );

    // Third call after another +15s: already at cap 4 -> marks 0 additional orders
    s.gameTime += STEWARD_COOLDOWN_SEC;
    const third = stepProactiveColonySteward(s);
    check(
      third.ran === true && third.minedMarked === 0 && third.choppedMarked === 0,
      'At active cap 4, subsequent steward runs mark 0 extra mine/chop tiles'
    );

    // Performance check across 450 simulated 30Hz ticks (15s of live gameplay)
    const perfStart = performance.now();
    for (let i = 0; i < 450; i++) {
      s.gameTime += 1 / 30;
      stepProactiveColonySteward(s);
    }
    const perfAvgMs = (performance.now() - perfStart) / 450;
    check(
      perfAvgMs < 0.1,
      `Amortized per-tick steward cost < 0.1ms avg across 450 ticks (measured ${perfAvgMs.toFixed(4)}ms)`
    );
  }

  // ==========================================================================
  // 4. Expanding Radial Priority (6 -> 16 -> Full Map)
  // ==========================================================================
  {
    const s = makeBaseColony(42063, 'temperate');
    clearMapToOpenTerrain(s, 'grass');
    const cx = 36;
    const cy = 25;
    s.landing = { x: cx, y: cy, landform: 'meadow' };
    s.tiles[cy][cx].structure = { type: 'campfire', hp: 70, maxHp: 70 };
    s.day = 20;
    s.hour = 10;
    s.gameTime = 2400;
    s.resources.steel = 10;
    s.resources.stone = 200;
    s.resources.wood = 200;
    s.autopilot = { enabled: true, since: 0, day: 1, wood: 50, food: 20, crew: [], deaths: 0, projects: [] };
    s.pawns[0].x = cx;
    s.pawns[0].y = cy + 1;
    s.pawns[0].job = { type: 'idle', label: 'Idle' };

    // Place 1 steel_ore in Ring 0 (dist 4), 1 in Ring 1 (dist 12), 1 in Ring 2 (dist 28)
    s.tiles[cy][cx + 4].natural = 'steel_ore';
    s.tiles[cy][cx + 12].natural = 'steel_ore';
    s.tiles[cy][cx + 28].natural = 'steel_ore';

    const mineRes = stepProactiveMining(s);
    check(mineRes.marked === 3, `Expanding ring scan marked all 3 steel_ore tiles across rings (got ${mineRes.marked})`);
    check(
      mineRes.coords[0]?.x === cx + 4 &&
        mineRes.coords[1]?.x === cx + 12 &&
        mineRes.coords[2]?.x === cx + 28,
      `Expanding ring order strictly 6 -> 16 -> full map (got x=${mineRes.coords.map((c) => c.x).join(',')})`
    );
  }

  // ==========================================================================
  // 5. Idle Anti-Gabut Work-Hours Gating (06:00-20:00 vs Night)
  // ==========================================================================
  {
    const s = makeBaseColony(42064, 'temperate');
    clearMapToOpenTerrain(s, 'grass');
    const cx = 36;
    const cy = 25;
    s.landing = { x: cx, y: cy, landform: 'meadow' };
    s.tiles[cy][cx].structure = { type: 'campfire', hp: 70, maxHp: 70 };
    s.tiles[cy][cx + 10].natural = 'steel_ore';
    s.tiles[cy][cx + 11].natural = 'rock';
    s.tiles[cy][cx - 10].natural = 'tree';
    s.tiles[cy][cx - 11].natural = 'tree';

    // Abundant resources (above all shortage thresholds)
    s.resources.steel = 150;
    s.resources.stone = 150;
    s.resources.wood = 180;
    s.autopilot = { enabled: true, since: 0, day: 1, wood: 180, food: 30, crew: [], deaths: 0, projects: [] };

    const tpl = s.pawns[0];
    s.pawns = [
      makeColonyAdult(tpl, { id: 'idle-1', name: 'A', x: cx, y: cy + 1 }),
      makeColonyAdult(tpl, { id: 'idle-2', name: 'B', x: cx + 1, y: cy + 1 }),
      makeColonyAdult(tpl, { id: 'idle-3', name: 'C', x: cx - 1, y: cy + 1 }),
    ];

    // Nighttime (23:00): abundant stocks + idle colonists should NOT mark orders
    s.hour = 23;
    const nightMine = stepProactiveMining(s);
    const nightChop = stepProactiveChopping(s);
    check(
      nightMine.marked === 0 && nightChop.marked === 0,
      'Idle anti-gabut does NOT disturb sleeping colonists at 23:00 when stocks are healthy'
    );

    // Work hours (14:00): >= 2 idle colonists trigger proactive mining & chopping
    s.hour = 14;
    const dayMine = stepProactiveMining(s);
    const dayChop = stepProactiveChopping(s);
    check(
      dayMine.marked === 2 && dayChop.marked === 2,
      `Work-hour idle trigger (>=2 idle adults at 14:00) marks mining & chopping (got mine=${dayMine.marked}, chop=${dayChop.marked})`
    );
  }

  // ==========================================================================
  // 6. Lethal Sub-Zero Freeze & Warm Coat Guard for Chopping
  // ==========================================================================
  {
    const s = makeBaseColony(42065, 'tundra');
    clearMapToOpenTerrain(s, 'snow');
    const cx = 36;
    const cy = 25;
    s.landing = { x: cx, y: cy, landform: 'tundra' };
    s.day = 30;
    s.hour = 12;
    s.season = 'winter';
    s.weather = { type: 'cold_snap', endsAt: 99999 };
    s.resources.wood = 5;
    s.autopilot = { enabled: true, since: 0, day: 1, wood: 5, food: 20, crew: [], deaths: 0, projects: [] };
    s.tiles[cy][cx + 12].natural = 'tree';
    s.tiles[cy][cx + 13].natural = 'tree';

    const tpl = s.pawns[0];
    s.pawns = [
      makeColonyAdult(tpl, {
        id: 'frost-1',
        name: 'Talia',
        x: cx,
        y: cy,
        worn: undefined,
      }),
    ];

    const tempC = computeStewardAmbientTemperature(s);
    check(tempC <= -20, `Tundra winter cold snap is lethal sub-zero (${tempC}°C)`);

    const noCoatRes = stepProactiveChopping(s);
    check(
      noCoatRes.marked === 0 && noCoatRes.skippedFreeze === true,
      'Coatless colonists skip distant freezing exterior trees during lethal sub-zero freeze'
    );

    // Sun wrap has 0 warmth -> still blocked in lethal freeze
    s.pawns[0].worn = {
      id: 'wrap-1',
      maker: 'frost-1',
      madeFor: 'frost-1',
      tint: '#d97706',
      condition: 100,
      pattern: 'wrap',
    };
    const wrapRes = stepProactiveChopping(s);
    check(
      wrapRes.marked === 0 && wrapRes.skippedFreeze === true,
      'Sun wrap (0°C warmth) does NOT bypass lethal sub-zero freeze guard'
    );

    // Warm parka allows safe exterior chopping
    s.pawns[0].worn = {
      id: 'parka-1',
      maker: 'frost-1',
      madeFor: 'frost-1',
      tint: '#334155',
      condition: 95,
      pattern: 'parka',
    };
    const parkaRes = stepProactiveChopping(s);
    check(
      parkaRes.marked === 2 && parkaRes.skippedFreeze === false,
      `Colonist wearing warm parka resumes exterior chopping safely (marked=${parkaRes.marked})`
    );
  }

  // ==========================================================================
  // 7. Daily Deterministic Natural Frontier Reforestation Across All 3 Biomes
  // ==========================================================================
  {
    const biomeCases: Array<{ biome: BiomeType; expectedTarget: number }> = [
      { biome: 'temperate', expectedTarget: 28 },
      { biome: 'tundra', expectedTarget: 16 },
      { biome: 'desert', expectedTarget: 10 },
    ];

    for (const bc of biomeCases) {
      const s = makeBaseColony(42100 + bc.expectedTarget, bc.biome);
      clearMapToOpenTerrain(s, 'dirt');
      const cx = 36;
      const cy = 25;
      s.landing = { x: cx, y: cy, landform: bc.biome };
      s.day = 40;
      s.gameTime = 40 * SECONDS_PER_DAY;

      // Put `expectedTarget - 1` exterior trees far out -> only 1 sapling needed to hit target
      let placed = 0;
      for (let x = 2; x < s.width - 2 && placed < bc.expectedTarget - 1; x += 2) {
        s.tiles[2][x].natural = 'tree';
        s.tiles[2][x].naturalHp = 100;
        placed++;
      }

      // Mark some forbidden tiles (water, sand, snow, grow zone, stockpile)
      s.tiles[40][10].terrain = 'water';
      s.tiles[40][11].terrain = 'sand';
      s.tiles[40][12].terrain = 'snow';
      s.tiles[40][13].zone = 'grow';
      s.tiles[40][14].zone = 'stockpile';

      const r1 = stepFrontierReforestation(s);
      check(
        r1.biomeTarget === STEWARD_REFOREST_TARGETS[bc.biome] &&
          r1.biomeTarget === bc.expectedTarget &&
          r1.treesRegrown === 1 &&
          r1.wildTreesAfter === bc.expectedTarget,
        `Biome ${bc.biome} caps daily reforestation cleanly at target ${bc.expectedTarget} (regrown=${r1.treesRegrown}, after=${r1.wildTreesAfter})`
      );

      // Next day: already at target -> regrows 0
      s.day = 41;
      const r2 = stepFrontierReforestation(s);
      check(
        r2.treesRegrown === 0,
        `Biome ${bc.biome} regrows 0 once living exterior trees reach target ${bc.expectedTarget}`
      );
    }

    // Multi-day progression on barren temperate map: 2 saplings per day, deterministic by (mapSeed, day)
    const barrenA = makeBaseColony(99911, 'temperate');
    clearMapToOpenTerrain(barrenA, 'rich_soil');
    barrenA.day = 50;
    barrenA.gameTime = 50 * SECONDS_PER_DAY;
    const barrenB = cloneState(barrenA);

    const d50A = stepFrontierReforestation(barrenA);
    const d50Repeat = stepFrontierReforestation(barrenA);
    check(d50A.treesRegrown === 2, 'Barren temperate map sprouts 2 saplings on Day 50');
    check(d50Repeat.treesRegrown === 0, 'Same-day repeat reforestation call sprouts 0');

    barrenA.day = 51;
    const d51A = stepFrontierReforestation(barrenA);
    check(d51A.treesRegrown === 2, 'Advancing to Day 51 sprouts 2 more saplings');

    const d50B = stepFrontierReforestation(barrenB);
    barrenB.day = 51;
    const d51B = stepFrontierReforestation(barrenB);
    check(
      JSON.stringify(d50A.coords) === JSON.stringify(d50B.coords) &&
        JSON.stringify(d51A.coords) === JSON.stringify(d51B.coords),
      'Reforestation sprout coordinates are 100% deterministic for identical (mapSeed, day)'
    );
    check(
      hashStewardSeed(99911, 50, 123) === hashStewardSeed(99911, 50, 123) &&
        hashStewardSeed(99911, 50, 123) !== hashStewardSeed(99911, 51, 123),
      'hashStewardSeed is deterministic and varies cleanly across days'
    );
  }

  // ==========================================================================
  // 8. Project Deadlock Sweeper Edge Cases (< 1.5d, Active Trees, Paid Projects)
  // ==========================================================================
  {
    const { state: s } = buildDay61CrisisFixture(42068);
    // Replace projects with 3 non-deadlocked projects + 1 newly observed stuck project
    s.tiles[12][12].natural = 'tree';
    s.tiles[12][12].designation = 'chop';

    s.autonomy!.projects = [
      {
        id: 'proj-fresh-blocked',
        version: 1,
        goal: 'table',
        proposerId: 'col-1',
        ownerId: 'col-1',
        beneficiaryIds: ['col-1'],
        reason: 'Table',
        status: 'blocked',
        blocked: 'Waiting briefly',
        sites: [],
        trees: [],
        marked: [],
        cost: { wood: 15, steel: 0 },
        woodLeft: 15,
        target: 15,
        paid: false,
        approvedAt: s.gameTime - 0.8 * SECONDS_PER_DAY, // < 1.5 days -> keep!
        usedBy: [],
        completed: 0,
        total: 1,
        retryAt: s.gameTime + 10,
      },
      {
        id: 'proj-active-gathering',
        version: 1,
        goal: 'wood',
        proposerId: 'col-1',
        ownerId: 'col-1',
        beneficiaryIds: ['col-1'],
        reason: 'Wood',
        status: 'gathering',
        sites: [],
        trees: [{ x: 12, y: 12 }],
        marked: [{ x: 12, y: 12 }], // Still designated 'chop' -> keep!
        cost: { wood: 0, steel: 0 },
        woodLeft: 40,
        target: 40,
        paid: false,
        approvedAt: s.gameTime - 3.0 * SECONDS_PER_DAY,
        usedBy: [],
        completed: 0,
        total: 0,
        retryAt: 0,
      },
      {
        id: 'proj-paid-building',
        version: 1,
        goal: 'campfire',
        proposerId: 'col-1',
        ownerId: 'col-1',
        beneficiaryIds: ['col-1'],
        reason: 'Campfire',
        status: 'building',
        sites: [],
        trees: [],
        marked: [],
        cost: { wood: 12, steel: 0 },
        woodLeft: 0,
        target: 12,
        paid: true, // Paid -> NEVER clear!
        approvedAt: s.gameTime - 4.0 * SECONDS_PER_DAY,
        usedBy: [],
        completed: 0,
        total: 1,
        retryAt: 0,
      },
      {
        id: 'proj-runtime-observed',
        version: 1,
        goal: 'desk',
        proposerId: 'col-1',
        ownerId: 'col-1',
        beneficiaryIds: ['col-1'],
        reason: 'Desk',
        status: 'blocked',
        blocked: 'No clear route',
        sites: [],
        trees: [],
        marked: [],
        cost: { wood: 25, steel: 10 },
        woodLeft: 25,
        target: 25,
        paid: false,
        // No approvedAt, retryAt in future -> observed from first tick!
        usedBy: [],
        completed: 0,
        total: 1,
        retryAt: s.gameTime + 20,
      },
    ];

    const m1 = stepProactiveMaintenanceAndAntiGabut(s);
    check(
      m1.deadlocksCleared === 0 && s.autonomy!.projects.length === 4,
      'Non-deadlocked projects (<1.5d, active tree, paid, newly observed) are NOT prematurely cleared'
    );

    // Advance 1.6 days -> proj-fresh-blocked (now 2.4d) and proj-runtime-observed (now 1.6d) become deadlocked;
    // proj-active-gathering (still has designated tree) and proj-paid-building (paid) stay intact!
    s.gameTime += 1.6 * SECONDS_PER_DAY;
    const m2 = stepProactiveMaintenanceAndAntiGabut(s);
    check(
      m2.deadlocksCleared === 2 &&
        m2.clearedProjectIds.includes('proj-fresh-blocked') &&
        m2.clearedProjectIds.includes('proj-runtime-observed'),
      `After 1.6 days stuck with 0 designated tiles, deadlocked unpaid projects are cleared (got ${m2.clearedProjectIds.join(',')})`
    );
    const remainingIds = s.autonomy!.projects.map((p) => p.id);
    check(
      remainingIds.includes('proj-active-gathering') && remainingIds.includes('proj-paid-building'),
      `Active-designation & paid projects preserved intact (remaining: ${remainingIds.join(',')})`
    );
  }

  // ==========================================================================
  // 9. Strict Manual Mode Isolation (autopilot.enabled === false / undefined)
  // ==========================================================================
  {
    const { state: manualOff } = buildDay61CrisisFixture(42069);
    manualOff.autopilot!.enabled = false;
    const snapOffBefore = JSON.stringify(manualOff);

    const rOff = stepProactiveColonySteward(manualOff);
    const mOff = stepProactiveMining(manualOff);
    const cOff = stepProactiveChopping(manualOff);
    const maintOff = stepProactiveMaintenanceAndAntiGabut(manualOff);

    check(
      rOff.ran === false &&
        rOff.skippedReason === 'manual_mode' &&
        rOff.minedMarked === 0 &&
        rOff.choppedMarked === 0 &&
        rOff.treesRegrown === 0 &&
        rOff.repairsQueued === 0 &&
        rOff.deadlocksCleared === 0 &&
        rOff.summaryLine === '',
      'stepProactiveColonySteward does NOTHING when autopilot.enabled === false'
    );
    check(
      mOff.marked === 0 && cOff.marked === 0 && maintOff.deadlocksCleared === 0 && maintOff.builderRestoredId === null,
      'Individual proactive step functions do NOTHING in manual mode'
    );
    check(
      JSON.stringify(manualOff) === snapOffBefore,
      'Manual mode (autopilot.enabled === false) leaves GameState 100% byte-identical'
    );

    const { state: manualUndef } = buildDay61CrisisFixture(42070);
    manualUndef.autopilot = undefined;
    const snapUndefBefore = JSON.stringify(manualUndef);
    const rUndef = stepProactiveColonySteward(manualUndef);
    check(
      rUndef.ran === false &&
        rUndef.skippedReason === 'manual_mode' &&
        JSON.stringify(manualUndef) === snapUndefBefore,
      'Manual mode (autopilot === undefined) leaves GameState 100% byte-identical'
    );
  }

  // ==========================================================================
  // 10. Strict Active Raid / Hostile Safety Gate
  // ==========================================================================
  {
    // 10a. Living non-fleeing raider
    const { state: raidState } = buildDay61CrisisFixture(42071);
    const raider = makeColonyAdult(raidState.pawns[0], {
      id: 'raider-1',
      name: 'Bloodclaw Raider',
      faction: 'raider',
      x: 5,
      y: 5,
      fleeing: false,
      downed: false,
      dead: false,
    });
    raidState.pawns.push(raider);
    const raidBefore = JSON.stringify(raidState);

    check(!isColonySafeForProactiveSteward(raidState), 'Active raider marks colony unsafe');
    const raidRes = stepProactiveColonySteward(raidState);
    check(
      raidRes.ran === false &&
        raidRes.skippedReason === 'active_raid' &&
        JSON.stringify(raidState) === raidBefore,
      'stepProactiveColonySteward does NOTHING and mutates zero state during active raider attack'
    );

    // 10b. Pending raid negotiation
    const { state: negoState } = buildDay61CrisisFixture(42072);
    negoState.pendingRaidNegotiation = {
      id: 'nego-1',
      factionId: 'bloodclaw_pirates',
      factionName: 'Bloodclaw Pirates',
      leaderName: 'Vark',
      demandSilver: 120,
      raiderCount: 4,
      tacticHint: 'Flank east',
    };
    const negoBefore = JSON.stringify(negoState);
    const negoRes = stepProactiveColonySteward(negoState);
    check(
      negoRes.ran === false &&
        negoRes.skippedReason === 'active_raid' &&
        JSON.stringify(negoState) === negoBefore,
      'stepProactiveColonySteward pauses cleanly during pending raid negotiation'
    );

    // 10c. Active defense posture
    const { state: defState } = buildDay61CrisisFixture(42073);
    defState.defense = {
      version: 1,
      started: defState.gameTime - 5,
      until: defState.gameTime + 60,
      next: defState.gameTime + 1,
      order: 'delegate',
      controlled: ['col-1'],
      excluded: [],
      spent: 0,
      limit: 50,
      nextKit: 0,
      reconsider: {},
    };
    const defBefore = JSON.stringify(defState);
    const defRes = stepProactiveColonySteward(defState);
    check(
      defRes.ran === false &&
        defRes.skippedReason === 'active_raid' &&
        JSON.stringify(defState) === defBefore,
      'stepProactiveColonySteward pauses cleanly while s.defense is active'
    );

    // 10d. Fleeing raider + peaceful wildlife do NOT block Steward AI
    const { state: calmState } = buildDay61CrisisFixture(42074);
    calmState.pawns.push(
      makeColonyAdult(calmState.pawns[0], {
        id: 'raider-flee',
        name: 'Fleeing Raider',
        faction: 'raider',
        fleeing: true,
      }),
      makeColonyAdult(calmState.pawns[0], {
        id: 'deer-1',
        name: 'Frontier Deer',
        faction: 'wildlife',
      })
    );
    check(
      isColonySafeForProactiveSteward(calmState) === true,
      'Fleeing raider and passive wildlife do not mark colony unsafe'
    );
    const calmRes = stepProactiveColonySteward(calmState);
    check(
      calmRes.ran === true && calmRes.minedMarked === 3 && calmRes.choppedMarked === 3,
      'Steward resumes normally when only fleeing raiders or peaceful wildlife remain'
    );
  }

  // ==========================================================================
  // 11. Byte-for-Byte Deterministic Parity Across Multi-Day Steward Cycles
  // ==========================================================================
  {
    const { state: base } = buildDay61CrisisFixture(42099);
    const stateA = cloneState(base);
    const stateB = cloneState(base);
    resetProactiveStewardRuntime(stateA);
    resetProactiveStewardRuntime(stateB);

    const resultsA = [];
    const resultsB = [];

    for (let dayOffset = 0; dayOffset < 5; dayOffset++) {
      stateA.day = 61 + dayOffset;
      stateB.day = 61 + dayOffset;
      stateA.gameTime = (61 + dayOffset) * SECONDS_PER_DAY + 40;
      stateB.gameTime = (61 + dayOffset) * SECONDS_PER_DAY + 40;

      // Simulate colonists finishing previous designations between days (no free resources tested here)
      if (dayOffset > 0) {
        for (let y = 0; y < stateA.height; y++) {
          for (let x = 0; x < stateA.width; x++) {
            if (stateA.tiles[y][x].designation === 'mine') {
              stateA.tiles[y][x].designation = 'none';
              stateA.tiles[y][x].natural = 'none';
              stateB.tiles[y][x].designation = 'none';
              stateB.tiles[y][x].natural = 'none';
            }
          }
        }
      }

      resultsA.push(stepProactiveColonySteward(stateA));
      resultsB.push(stepProactiveColonySteward(stateB));
    }

    check(
      JSON.stringify(resultsA) === JSON.stringify(resultsB),
      'Multi-day stepProactiveColonySteward return payloads are byte-for-byte identical'
    );
    check(
      JSON.stringify(stateA) === JSON.stringify(stateB),
      'Multi-day mutated GameState snapshots are byte-for-byte identical (zero RNG drift)'
    );
  }

  // ==========================================================================
  // 12. Downed Builder Promotion, Full Structure Categories & Stale Reservations
  // ==========================================================================
  {
    const s = makeBaseColony(42120, 'temperate');
    clearMapToOpenTerrain(s, 'grass');
    const cx = 36;
    const cy = 25;
    s.landing = { x: cx, y: cy, landform: 'meadow' };
    s.day = 61;
    s.hour = 13;
    s.gameTime = 61 * SECONDS_PER_DAY + 60;
    s.autopilot = { enabled: true, since: 0, day: 1, wood: 100, food: 20, crew: [], deaths: 0, projects: [] };

    // Damaged structures across all categories + 1 deconstruct-marked wall (ignored)
    s.tiles[cy - 2][cx].structure = { type: 'wood_wall', hp: 50, maxHp: STRUCTURES.wood_wall.maxHp };
    s.tiles[cy - 2][cx + 1].structure = { type: 'stone_wall', hp: 180, maxHp: STRUCTURES.stone_wall.maxHp };
    s.tiles[cy - 2][cx + 2].structure = { type: 'door', hp: 40, maxHp: STRUCTURES.door.maxHp };
    s.tiles[cy][cx].structure = { type: 'bed', hp: 35, maxHp: STRUCTURES.bed.maxHp };
    s.tiles[cy][cx + 1].structure = { type: 'forge', hp: 60, maxHp: STRUCTURES.forge.maxHp };
    s.tiles[cy][cx + 2].structure = { type: 'wood_generator', hp: 55, maxHp: STRUCTURES.wood_generator.maxHp };
    s.tiles[cy - 2][cx + 3].structure = { type: 'wood_wall', hp: 20, maxHp: STRUCTURES.wood_wall.maxHp };
    s.tiles[cy - 2][cx + 3].designation = 'deconstruct';

    const tpl = s.pawns[0];
    // Only existing builder is DOWNED; two healthy adults have priorities.builder === 0
    s.pawns = [
      makeColonyAdult(tpl, {
        id: 'downed-builder',
        name: 'Injured-Lia',
        x: cx,
        y: cy + 1,
        downed: true,
        hp: 15,
        roles: { ...tpl.roles, builder: true },
        priorities: { ...tpl.priorities!, builder: 1 },
      }),
      makeColonyAdult(tpl, {
        id: 'healthy-low',
        name: 'Rory',
        x: cx + 1,
        y: cy + 1,
        skills: { ...tpl.skills, construction: 3 },
        roles: { ...tpl.roles, builder: true },
        priorities: { ...tpl.priorities!, builder: 0 },
      }),
      makeColonyAdult(tpl, {
        id: 'healthy-best',
        name: 'Tess',
        x: cx + 2,
        y: cy + 1,
        skills: { ...tpl.skills, construction: 11 },
        roles: { ...tpl.roles, builder: false },
        priorities: { ...tpl.priorities!, builder: 0 },
      }),
    ];

    // Stale >2d campLife arc wall lock + stale dead quarry worker reservation
    s.campLife = {
      version: 1,
      meals: [],
      facts: [],
      arc: {
        stage: 'recover',
        started: s.gameTime - 3 * SECONDS_PER_DAY,
        cook: 'missing-1',
        guard: 'missing-2',
        patient: 'missing-3',
        wall: { x: cx, y: cy - 2 },
      },
    };
    s.living = {
      version: 1,
      sessions: 1,
      serial: 1,
      events: [],
      readiness: {
        version: 1,
        quarry: {
          x: cx + 10,
          y: cy,
          project: 'proj-old',
          worker: 'downed-builder',
          plan: 'stone-1',
          decision: 'd-1',
          checked: 0,
          progress: 100,
        },
      },
    };

    const maintRes = stepProactiveMaintenanceAndAntiGabut(s);
    check(
      maintRes.damagedStructuresCount === 6 && maintRes.repairsQueued === 6,
      `Maintenance scans all 6 damaged structure categories while skipping deconstruct-marked tile (got ${maintRes.damagedStructuresCount})`
    );
    check(
      maintRes.builderRestoredId === 'healthy-best' && maintRes.builderRestoredName === 'Tess',
      `When only builder is downed, best healthy adult Tess is promoted (got ${maintRes.builderRestoredId}/${maintRes.builderRestoredName})`
    );
    const tess = s.pawns.find((p) => p.id === 'healthy-best')!;
    check(
      tess.roles.builder === true && tess.priorities?.builder === 1,
      'Promoted builder Tess has roles.builder === true and priorities.builder === 1'
    );
    check(
      s.campLife.arc?.wall === undefined,
      'Stale campLife arc wall reservation cleared so damaged wood wall can be repaired'
    );
    check(
      s.living.readiness?.quarry === undefined,
      'Stale quarry reservation referencing downed worker/empty tile cleared cleanly'
    );
    check(
      maintRes.staleReservationsCleared >= 2,
      `Maintenance reports >= 2 stale reservations cleared (got ${maintRes.staleReservationsCleared})`
    );
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `Wave 42 Proactive Colony Steward AI passed all ${assertions} assertions (Day 61 crisis recovery, expanding mining/chopping, daily deterministic reforestation, builder priority recovery, deadlock clearing, manual/raid isolation, <0.1ms perf & byte-for-byte parity).`
    : `Wave 42 Proactive Colony Steward AI failed ${failures.length}/${assertions} assertions:\n${failures.join('\n')}`;

  return { passed, assertions, summary };
}
