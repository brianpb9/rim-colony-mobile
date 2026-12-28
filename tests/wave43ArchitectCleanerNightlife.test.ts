import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MAP_HEIGHT, MAP_WIDTH, SECONDS_PER_DAY, STRUCTURES } from '../src/game/constants';
import type { BiomeType, GameState, Pawn, ResearchState, StructureType, TechId, Tile } from '../src/game/types';
import { createAiMindStream } from '../src/game/systems/aiThoughtStream';
import { buildAiMindFeedViewModel } from '../src/components/AiMindFeedPanel';
import {
  ALE_BREW_RAW_FOOD_COST,
  ALE_BREW_SERVINGS_YIELD,
  ALE_BREW_WOOD_COST,
  ARCHITECT_CLEANER_NIGHTLIFE_SAVE_MAX_BYTES,
  HANGOVER_SPEED_PENALTY,
  ROAD_STONE_COST_PER_TILE,
  ROAD_STONE_WALK_SPEED_BONUS,
  ROAD_TIMBER_WALK_SPEED_BONUS,
  ROAD_WOOD_COST_PER_TILE,
  TIPSY_ACCURACY_PENALTY,
  assignColonyCleaner,
  assignMasterArchitect,
  brewFrontierAleForTavern,
  buildArchitectCleanerNightlifeSummary,
  computeColonyCivicPride,
  createArchitectCleanerNightlifeState,
  deserializeArchitectCleanerNightlifeState,
  evaluateColonySanitationHealth,
  getArchitectCleanerNightlifeSaveBytes,
  getPavedRoadWalkSpeedMultiplier,
  getPawnNightlifeModifiers,
  planColonyRoadNetwork,
  registerColonyFilthEvent,
  scanFilthyColonyZones,
  serializeArchitectCleanerNightlifeState,
  stepArchitectCleanerNightlife,
  stepArchitectRoadAndInnovation,
  stepColonyCleaningShift,
  stepEveningTavernRevelry,
} from '../src/game/systems/architectCleanerNightlife';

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

function makeResearch(stonecuttingUnlocked = false): ResearchState {
  const progress = {} as Record<TechId, number>;
  const unlocked = {} as Record<TechId, boolean>;
  for (const tech of ALL_TECHS) {
    progress[tech] = 0;
    unlocked[tech] = tech === 'electricity' || (tech === 'stonecutting' && stonecuttingUnlocked);
  }
  return { activeTech: null, progress, unlocked };
}

function makePawn(overrides: Partial<Pawn> & { id: string; name: string; x: number; y: number }): Pawn {
  return {
    faction: 'colony',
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
    joy: 60,
    social: 60,
    mood: 70,
    targetMood: 70,
    thoughts: [],
    mentalBreakUntil: 0,
    trait: 'Steadfast',
    traitDesc: 'Calm under frontier pressure.',
    origin: {
      version: 1,
      profession: 'Frontier Settler',
      ambition: 'Build a lasting town',
      limitation: 'Cautious',
      reason: 'Seeking a peaceful home',
      socialSkill: 4,
    },
    skills: {
      shooting: 5,
      melee: 4,
      construction: 5,
      mining: 5,
      growing: 5,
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
    weapon: 'pistol',
    hasArmor: false,
    drafted: false,
    attackCooldown: 0,
    inCover: false,
    path: [],
    job: { type: 'idle', label: 'Idle' },
    facing: 1,
    bobPhase: 0,
    lifeStats: {
      joinedDay: 1,
      structuresBuilt: 0,
      mealsCooked: 0,
      raidersDowned: 0,
      alliesRescued: 0,
      patientsTended: 0,
      cropsHarvested: 0,
      tilesMined: 0,
      researchPoints: 0,
      expeditionsReturned: 0,
    },
    ...overrides,
  };
}

function makeBaseState(seed = 43099, biome: BiomeType = 'temperate', stonecutting = false): GameState {
  const width = MAP_WIDTH;
  const height = MAP_HEIGHT;
  const baseTerrain: Tile['terrain'] =
    biome === 'desert' ? 'sand' : biome === 'tundra' ? 'snow' : 'grass';
  const tiles: Tile[][] = [];
  for (let y = 0; y < height; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < width; x++) {
      row.push({
        x,
        y,
        terrain: baseTerrain,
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

  return {
    version: 1,
    colonyName: 'Silverbrook Frontier',
    biome,
    difficulty: 'classic',
    season: 'spring',
    year: 1,
    gridVersion: 1,
    mapSeed: seed,
    landing: { x: 36, y: 25, landform: 'meadow' },
    width,
    height,
    tiles,
    pawns: [],
    groundItems: [],
    projectiles: [],
    particles: [],
    decals: [],
    floatingTexts: [],
    screenShake: 0,
    resources: {
      wood: 60,
      steel: 40,
      stone: 60,
      raw_food: 24,
      meal: 12,
      medicine: 6,
      silver: 120,
    },
    relationships: {},
    alerts: [],
    gameTime: 240,
    day: 2,
    hour: 10,
    speed: 1,
    weather: { type: 'clear', endsAt: 9999 },
    research: makeResearch(stonecutting),
    trader: { available: false, leavesAt: 0, name: '' },
    shipLaunch: { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 },
    nextEventAt: 9999,
    raidsDefeated: 1,
    gameOver: false,
    victory: false,
    stats: {
      structuresBuilt: 12,
      mealsCooked: 8,
      raidersDefeated: 3,
      animalsHunted: 2,
    },
  };
}

function placeStructure(
  state: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>,
  hpRatio = 1
): void {
  const def = STRUCTURES[type];
  const maxHp = def?.maxHp ?? 100;
  state.tiles[y][x].structure = {
    type,
    hp: Math.round(maxHp * hpRatio),
    maxHp,
  };
}

function buildEnclosedRoom(
  state: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  doorSide: 'N' | 'S' | 'E' | 'W',
  wallType: 'wood_wall' | 'stone_wall' = 'wood_wall',
  interiorItems: Array<{ dx: number; dy: number; type: Exclude<StructureType, 'wood_floor' | 'stone_floor'> }> = []
): { doorX: number; doorY: number; interiorTiles: Array<{ x: number; y: number }> } {
  let doorX = x0 + Math.floor(w / 2);
  let doorY = y0 + h - 1;
  if (doorSide === 'N') {
    doorX = x0 + Math.floor(w / 2);
    doorY = y0;
  } else if (doorSide === 'S') {
    doorX = x0 + Math.floor(w / 2);
    doorY = y0 + h - 1;
  } else if (doorSide === 'W') {
    doorX = x0;
    doorY = y0 + Math.floor(h / 2);
  } else {
    doorX = x0 + w - 1;
    doorY = y0 + Math.floor(h / 2);
  }

  const interiorTiles: Array<{ x: number; y: number }> = [];
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const isEdge = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (x === doorX && y === doorY) {
        placeStructure(state, x, y, 'door');
      } else if (isEdge) {
        placeStructure(state, x, y, wallType);
      } else {
        interiorTiles.push({ x, y });
      }
    }
  }
  for (const item of interiorItems) {
    placeStructure(state, x0 + item.dx, y0 + item.dy, item.type);
  }
  return { doorX, doorY, interiorTiles };
}

function buildSampleTown(seed = 43099, stonecutting = false): {
  state: GameState;
  homeRoom: ReturnType<typeof buildEnclosedRoom>;
  hospitalRoom: ReturnType<typeof buildEnclosedRoom>;
  kitchenRoom: ReturnType<typeof buildEnclosedRoom>;
  workshopRoom: ReturnType<typeof buildEnclosedRoom>;
  tavernRoom: ReturnType<typeof buildEnclosedRoom>;
  marketRoom: ReturnType<typeof buildEnclosedRoom>;
  perimeterGate: { x: number; y: number };
} {
  const state = makeBaseState(seed, 'temperate', stonecutting);

  // Outer stone perimeter wall (22x18) with South Perimeter Gate so walled courtyards are tested too!
  const px0 = 24;
  const py0 = 16;
  const pw = 24;
  const ph = 18;
  const gateX = px0 + Math.floor(pw / 2);
  const gateY = py0 + ph - 1;
  for (let y = py0; y < py0 + ph; y++) {
    for (let x = px0; x < px0 + pw; x++) {
      const isBorder = x === px0 || x === px0 + pw - 1 || y === py0 || y === py0 + ph - 1;
      if (!isBorder) continue;
      if (x === gateX && y === gateY) placeStructure(state, x, y, 'door');
      else placeStructure(state, x, y, 'stone_wall');
    }
  }

  // 6 distinct enclosed town buildings inside the perimeter courtyard
  const homeRoom = buildEnclosedRoom(state, 26, 18, 5, 5, 'S', 'wood_wall', [
    { dx: 1, dy: 1, type: 'bed' },
    { dx: 3, dy: 1, type: 'bed' },
  ]);
  const hospitalRoom = buildEnclosedRoom(state, 33, 18, 5, 5, 'S', 'stone_wall', [
    { dx: 1, dy: 1, type: 'med_bed' },
    { dx: 3, dy: 1, type: 'med_bed' },
  ]);
  const kitchenRoom = buildEnclosedRoom(state, 40, 18, 5, 5, 'S', 'wood_wall', [
    { dx: 1, dy: 1, type: 'stove' },
    { dx: 3, dy: 2, type: 'table' },
  ]);
  const workshopRoom = buildEnclosedRoom(state, 26, 26, 5, 5, 'N', 'wood_wall', [
    { dx: 1, dy: 2, type: 'forge' },
    { dx: 3, dy: 2, type: 'brewery' },
  ]);
  const tavernRoom = buildEnclosedRoom(state, 33, 26, 5, 5, 'N', 'wood_wall', [
    { dx: 2, dy: 2, type: 'tavern_bar' },
    { dx: 1, dy: 3, type: 'game_hall' },
  ]);
  const marketRoom = buildEnclosedRoom(state, 40, 26, 5, 5, 'N', 'wood_wall', [
    { dx: 1, dy: 2, type: 'shelf' },
    { dx: 3, dy: 2, type: 'shelf' },
  ]);

  // Set dirt/sand accents along parts of the courtyard to prove grass/dirt/sand exterior paving
  state.tiles[24][35].terrain = 'dirt';
  state.tiles[24][36].terrain = 'sand';

  // Populate 6 distinct colonists
  state.pawns = [
    makePawn({
      id: 'p-elena',
      name: 'Elena',
      x: 35,
      y: 24,
      isMayor: true,
      skills: {
        shooting: 6,
        melee: 4,
        construction: 12,
        mining: 6,
        growing: 4,
        cooking: 4,
        medical: 5,
        intellectual: 11,
      },
      passions: {
        shooting: 0,
        melee: 0,
        construction: 2,
        mining: 0,
        growing: 0,
        cooking: 0,
        medical: 0,
        intellectual: 1,
      },
    }),
    makePawn({
      id: 'p-bram',
      name: 'Bram',
      x: 36,
      y: 24,
      trait: 'Hardworking',
      skills: {
        shooting: 5,
        melee: 6,
        construction: 5,
        mining: 7,
        growing: 6,
        cooking: 4,
        medical: 2,
        intellectual: 3,
      },
    }),
    makePawn({
      id: 'p-mira',
      name: 'Mira',
      x: 37,
      y: 24,
      skills: {
        shooting: 4,
        melee: 3,
        construction: 4,
        mining: 3,
        growing: 5,
        cooking: 8,
        medical: 10,
        intellectual: 8,
      },
    }),
    makePawn({
      id: 'p-vex',
      name: 'Vex',
      x: 34,
      y: 24,
      skills: {
        shooting: 9,
        melee: 7,
        construction: 4,
        mining: 5,
        growing: 3,
        cooking: 3,
        medical: 3,
        intellectual: 5,
      },
    }),
    makePawn({
      id: 'p-soren',
      name: 'Soren',
      x: 38,
      y: 24,
      skills: {
        shooting: 5,
        melee: 5,
        construction: 6,
        mining: 6,
        growing: 8,
        cooking: 6,
        medical: 4,
        intellectual: 6,
      },
    }),
    makePawn({
      id: 'p-talia',
      name: 'Talia',
      x: 35,
      y: 25,
      trait: 'Kind',
      skills: {
        shooting: 4,
        melee: 4,
        construction: 3,
        mining: 4,
        growing: 5,
        cooking: 5,
        medical: 3,
        intellectual: 4,
      },
    }),
  ];
  state.mayorId = 'p-elena';

  return {
    state,
    homeRoom,
    hospitalRoom,
    kitchenRoom,
    workshopRoom,
    tavernRoom,
    marketRoom,
    perimeterGate: { x: gateX, y: gateY },
  };
}

export async function runWave43ArchitectCleanerNightlifeTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  const assert = (cond: boolean, msg: string): void => {
    assertions++;
    if (!cond) {
      failures.push(msg);
    }
  };

  // =========================================================================
  // 1. Master Architect Designation & Orthogonal Paved Street Grid Pathing
  // =========================================================================
  {
    const { state, homeRoom, hospitalRoom, kitchenRoom, workshopRoom, tavernRoom, marketRoom } =
      buildSampleTown(43011, false);
    const acn = createArchitectCleanerNightlifeState(43011);

    const arch = assignMasterArchitect(state, acn);
    assert(arch.architectPawnId === 'p-elena', `Expected Elena as Master Architect, got ${arch.architectPawnId}`);
    assert(arch.architectName === 'Elena', 'Expected Master Architect name Elena');
    assert(arch.constructionSkill === 12 && arch.intellectualSkill === 11, 'Expected accurate architect skills');

    const plan = planColonyRoadNetwork(state, acn);
    assert(plan.doors.length === 7, `Expected 7 building/perimeter doors scanned, got ${plan.doors.length}`);
    assert(plan.allDoorsConnected, 'Expected all 7 building & perimeter gate entrances connected');
    assert(plan.connectedDoorCount === 7, `Expected 7 connected doors, got ${plan.connectedDoorCount}`);
    assert(plan.tiles.length >= 15, `Expected meaningful orthogonal road grid (>=15 tiles), got ${plan.tiles.length}`);

    const kinds = new Set(plan.doors.map((d) => d.buildingKind));
    assert(kinds.has('home'), 'Expected Home door classified');
    assert(kinds.has('hospital'), 'Expected Hospital door classified');
    assert(kinds.has('workshop'), 'Expected Workshop door classified');
    assert(kinds.has('tavern'), 'Expected Tavern door classified');
    assert(kinds.has('market'), 'Expected Market door classified');
    assert(kinds.has('perimeter_gate'), 'Expected Perimeter Gate classified');

    // Verify zero planned tiles fall inside enclosed rooms, and all sit on bare exterior grass/dirt/sand
    const interiorSet = new Set<string>();
    for (const room of [homeRoom, hospitalRoom, kitchenRoom, workshopRoom, tavernRoom, marketRoom]) {
      for (const cell of room.interiorTiles) {
        interiorSet.add(`${cell.x},${cell.y}`);
      }
    }
    for (const rt of plan.tiles) {
      assert(!interiorSet.has(`${rt.x},${rt.y}`), `Road tile (${rt.x},${rt.y}) must never pave inside an enclosed room`);
      assert(
        rt.currentTerrain === 'grass' || rt.currentTerrain === 'dirt' || rt.currentTerrain === 'sand',
        `Expected bare exterior terrain for new road tile, got ${rt.currentTerrain}`
      );
      assert(rt.status === 'needs_wood' && rt.costResource === 'wood' && rt.costAmount === ROAD_WOOD_COST_PER_TILE,
        'Early road plan without stonecutting should target wood_floor at 2 Wood/tile');
    }

    // Verify 4-connected orthogonal grid connectivity via BFS across planned tiles
    const roadKeySet = new Set(plan.tiles.map((t) => `${t.x},${t.y}`));
    const visited = new Set<string>();
    const startKey = `${plan.doors[0].apronX},${plan.doors[0].apronY}`;
    const q: Array<[number, number]> = [[plan.doors[0].apronX, plan.doors[0].apronY]];
    visited.add(startKey);
    while (q.length > 0) {
      const [cx, cy] = q.shift()!;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const nk = `${cx + dx},${cy + dy}`;
        if (roadKeySet.has(nk) && !visited.has(nk)) {
          visited.add(nk);
          q.push([cx + dx, cy + dy]);
        }
      }
    }
    for (const d of plan.doors) {
      assert(
        visited.has(`${d.apronX},${d.apronY}`),
        `Door (${d.doorX},${d.doorY}) apron (${d.apronX},${d.apronY}) must be orthogonally connected in street grid`
      );
    }
  }

  // =========================================================================
  // 2. Real-Cost Wood Boardwalks -> Stone Avenues (ZERO Freebies!) + Speed & Civic Pride
  // =========================================================================
  {
    const { state } = buildSampleTown(43022, false);
    const acn = createArchitectCleanerNightlifeState(43022);
    const aiStream = createAiMindStream();

    // Give exact wood for 3 boardwalk tiles (6 Wood), zero extra
    state.resources.wood = 6;
    state.resources.stone = 90;

    const step1 = stepArchitectRoadAndInnovation(state, acn, {
      batchCap: 8,
      aiMindStream: aiStream,
    });
    assert(step1.ran, 'Architect step 1 should run');
    assert(step1.pavedWoodCount === 3, `Expected exactly 3 wood_floor tiles for 6 Wood, got ${step1.pavedWoodCount}`);
    assert(step1.woodSpent === 6, `Expected 6 Wood deducted, got ${step1.woodSpent}`);
    assert(state.resources.wood === 0, `Expected 0 Wood remaining, got ${state.resources.wood}`);
    assert(step1.stoneSpent === 0 && state.resources.stone === 90, 'Stone must not be spent before Stonecutting');
    assert(step1.pavedCoords.every((c) => state.tiles[c.y][c.x].terrain === 'wood_floor'), 'Paved tiles must become real wood_floor');

    // Verify +18% timber boardwalk speed bonus
    const sampleWoodTile = state.tiles[step1.pavedCoords[0].y][step1.pavedCoords[0].x];
    assert(
      getPavedRoadWalkSpeedMultiplier(sampleWoodTile) === Number((1 + ROAD_TIMBER_WALK_SPEED_BONUS).toFixed(2)),
      `Expected 1.18x walk speed on wood_floor, got ${getPavedRoadWalkSpeedMultiplier(sampleWoodTile)}`
    );
    assert(getPavedRoadWalkSpeedMultiplier(state.tiles[0][0]) === 1.0, 'Expected 1.0x walk speed on bare grass');

    // Verify Architectural Innovation Proposal emitted & readable in AiMindFeedPanel!
    assert(step1.innovationProposal !== null, 'Expected Master Architect to emit Architectural Innovation Proposal');
    assert(step1.aiMindLinked, 'Expected innovation proposal linked to AiMindStreamState');
    const vm = buildAiMindFeedViewModel(aiStream, 'leader_mind');
    assert(vm.decisionCards.length >= 1, 'Expected AiMindFeedPanel view model to display innovation decision card');
    assert(vm.decisionCards[0].category === 'innovation', 'Expected innovation category in AiMindFeedPanel');
    assert(vm.dialogueBubbles.length >= 1, 'Expected AiMindFeedPanel to display Architect proposal dialogue bubble');
    assert(vm.dialogueBubbles[0].speakerName === 'Elena', 'Expected Elena as proposal speaker in AiMindFeedPanel');

    // ZERO FREEBIES check: wood = 1 (< 2) -> must pave 0 tiles and spend 0 wood!
    state.resources.wood = 1;
    const stepNoWood = stepArchitectRoadAndInnovation(state, acn, { batchCap: 8, aiMindStream: aiStream });
    assert(stepNoWood.pavedWoodCount === 0 && stepNoWood.woodSpent === 0, 'Must pave 0 tiles with only 1 Wood (zero freebies)');
    assert(state.resources.wood === 1, 'Wood must remain untouched when insufficient for 1 tile');
    assert(stepNoWood.shortfallReason !== null, 'Expected shortfallReason explaining Wood shortage');
    assert(stepNoWood.innovationProposal === null, 'Innovation proposal cooldown should prevent same-day spam');

    // Unlock Masonry / Stonecutting with only 2 Stone (< 3) -> ZERO free stone paving!
    state.research.unlocked.stonecutting = true;
    state.resources.stone = 2;
    state.resources.wood = 0;
    const stepNoStone = stepArchitectRoadAndInnovation(state, acn, { batchCap: 8 });
    assert(
      stepNoStone.pavedStoneCount === 0 && stepNoStone.upgradedToStoneCount === 0 && stepNoStone.stoneSpent === 0,
      'Must pave/upgrade 0 stone tiles with only 2 Stone (zero freebies)'
    );
    assert(state.resources.stone === 2, 'Stone must stay 2 when below 3 Stone/tile cost');

    // Give rich Stone reserve (180 Stone) and pave + upgrade entire street grid to stone_floor avenues!
    state.resources.stone = 180;
    state.day = 3;
    let totalStoneBuilt = 0;
    let totalStoneSpent = 0;
    let totalUpgraded = 0;
    let lastCivicMood = 0;
    for (let iter = 0; iter < 8; iter++) {
      const res = stepArchitectRoadAndInnovation(state, acn, {
        batchCap: 12,
        aiMindStream: aiStream,
      });
      totalStoneBuilt += res.pavedStoneCount + res.upgradedToStoneCount;
      totalUpgraded += res.upgradedToStoneCount;
      totalStoneSpent += res.stoneSpent;
      lastCivicMood = res.civicPride.moodBonus;
      if (res.pavedCoords.length === 0) break;
    }
    assert(totalUpgraded === 3, `Expected all 3 early wood_floor tiles upgraded to stone_floor, got ${totalUpgraded}`);
    assert(totalStoneSpent === totalStoneBuilt * ROAD_STONE_COST_PER_TILE,
      `Expected exact 3 Stone/tile cost (${totalStoneBuilt * 3}), got ${totalStoneSpent}`);
    assert(state.resources.stone === 180 - totalStoneSpent, 'Exact stone balance must match paved stone tiles');
    assert(
      getPavedRoadWalkSpeedMultiplier(sampleWoodTile) === Number((1 + ROAD_STONE_WALK_SPEED_BONUS).toFixed(2)),
      `Expected 1.28x walk speed after stone_floor upgrade, got ${getPavedRoadWalkSpeedMultiplier(sampleWoodTile)}`
    );

    const pride = computeColonyCivicPride(state, acn);
    assert(pride.coverageRatio === 1 && pride.stoneRatio === 1, 'Expected 100% stone avenue coverage');
    assert(pride.civicPrideScore === 100 && lastCivicMood === 4, `Expected civic pride 100 & +4 mood, got ${pride.civicPrideScore} / +${lastCivicMood}`);
    assert(
      state.pawns[0].thoughts.some((t) => t.id === 'architect_paved_streets' && t.moodDelta === 4),
      'Expected colonist to receive Grand Stone Avenues (+4 Mood) thought'
    );
    assert(acn.innovationProposals.length >= 2, 'Expected a new Architectural Innovation Proposal on Day 3');
  }

  // =========================================================================
  // 3. Dedicated Colony Cleaner vs Small-Camp Rotating Shift (pop <= 4)
  // =========================================================================
  {
    const { state } = buildSampleTown(43033, false);
    const acn = createArchitectCleanerNightlifeState(43033);
    assignMasterArchitect(state, acn);

    // Pop = 6 (> 4) -> Dedicated Janitor / Steward of Sanitation
    const dedicated = assignColonyCleaner(state, acn);
    assert(dedicated.mode === 'dedicated_janitor', `Expected dedicated_janitor at pop 6, got ${dedicated.mode}`);
    assert(dedicated.cleanerPawnId !== null, 'Expected a dedicated cleaner pawn assigned');
    assert(dedicated.cleanerPawnId !== acn.architectPawnId, 'Dedicated cleaner should not be the Master Architect when others exist');

    // Trim to 3 colonists (<= 4) -> Daily Rotating Sanitation Shift
    state.pawns = state.pawns.slice(0, 3); // Elena (Architect), Bram, Mira
    state.day = 1;
    const rot1 = assignColonyCleaner(state, acn);
    state.day = 2;
    const rot2 = assignColonyCleaner(state, acn);
    assert(rot1.mode === 'rotating_shift' && rot2.mode === 'rotating_shift', 'Pop <= 4 must use rotating_shift');
    assert(rot1.cleanerPawnId !== rot2.cleanerPawnId, `Rotating shift must rotate across days (${rot1.cleanerPawnId} vs ${rot2.cleanerPawnId})`);
    assert(
      rot1.cleanerPawnId !== 'p-elena' && rot2.cleanerPawnId !== 'p-elena',
      'Rotating shift should prefer non-architect colonists when available'
    );
  }

  // =========================================================================
  // 4. Post-Raid Blood/Ash/Rubble Cleanliness Priority (Hospital > Kitchen > Homes > Courtyard)
  // =========================================================================
  {
    const { state, homeRoom, hospitalRoom, kitchenRoom } = buildSampleTown(43044, true);
    const acn = createArchitectCleanerNightlifeState(43044);
    const cleanerInfo = assignColonyCleaner(state, acn);
    const cleanerPawn = state.pawns.find((p) => p.id === cleanerInfo.cleanerPawnId)!;

    // Plant filth across all 4 priority zones (intentionally make Courtyard filthiest to prove strict zone priority!)
    const hospSpot = hospitalRoom.interiorTiles[2];
    const kitchSpot = kitchenRoom.interiorTiles[2];
    const homeSpot = homeRoom.interiorTiles[2];
    const homeRubbleSpot = homeRoom.interiorTiles[3];
    const yardSpot = { x: 35, y: 24 };
    state.tiles[yardSpot.y][yardSpot.x].terrain = 'stone_floor';

    registerColonyFilthEvent(acn, state, yardSpot.x, yardSpot.y, 0.95, 'rubble');
    registerColonyFilthEvent(acn, state, homeSpot.x, homeSpot.y, 0.78, 'raid_blood');
    registerColonyFilthEvent(acn, state, homeRubbleSpot.x, homeRubbleSpot.y, 0.55, 'rubble');
    registerColonyFilthEvent(acn, state, kitchSpot.x, kitchSpot.y, 0.72, 'fire_ash');
    registerColonyFilthEvent(acn, state, hospSpot.x, hospSpot.y, 0.80, 'raid_blood');

    const hotspots = scanFilthyColonyZones(state, acn);
    assert(hotspots.length === 5, `Expected 5 filth hotspots, got ${hotspots.length}`);
    assert(hotspots[0].zone === 'hospital' && hotspots[0].source === 'raid_blood',
      `Priority #1 must be Hospital raid_blood, got ${hotspots[0]?.zone}/${hotspots[0]?.source}`);
    assert(hotspots[1].zone === 'kitchen' && hotspots[1].source === 'fire_ash',
      `Priority #2 must be Kitchen fire_ash, got ${hotspots[1]?.zone}/${hotspots[1]?.source}`);
    assert(hotspots[2].zone === 'bedroom' && hotspots[2].source === 'raid_blood',
      `Priority #3 must be Bedroom raid_blood, got ${hotspots[2]?.zone}/${hotspots[2]?.source}`);
    assert(hotspots[3].zone === 'bedroom' && hotspots[3].source === 'rubble',
      `Priority #4 must be Bedroom rubble, got ${hotspots[3]?.zone}/${hotspots[3]?.source}`);
    assert(hotspots[4].zone === 'courtyard_road' && hotspots[4].source === 'rubble',
      `Priority #5 must be Courtyard/Road rubble, got ${hotspots[4]?.zone}/${hotspots[4]?.source}`);
    assert(
      hotspots[0].priority > hotspots[1].priority &&
        hotspots[1].priority > hotspots[2].priority &&
        hotspots[3].priority > hotspots[4].priority,
      'Strict priority numbers must satisfy Hospital > Kitchen > Homes > Courtyard'
    );

    // Evaluate pre-cleaning health & filthy mood penalty (-8 Mood)
    const dirtyReport = evaluateColonySanitationHealth(state, acn, true);
    assert(dirtyReport.infectionRiskPct > 0, `Dirty hospital must raise infection risk, got ${dirtyReport.infectionRiskPct}%`);
    assert(dirtyReport.foodPoisonRiskPct > 0, `Dirty kitchen must raise food-poisoning risk, got ${dirtyReport.foodPoisonRiskPct}%`);
    assert(dirtyReport.appliedThoughtId === 'sanitation_filthy_floors', 'Dirty indoor floors must apply Filthy Bloodstained Floors (-8)');
    const moodWhileDirty = state.pawns[0].mood;
    assert(
      state.pawns[0].thoughts.some((t) => t.id === 'sanitation_filthy_floors' && t.moodDelta === -8),
      'Colonist must have Filthy Bloodstained Floors (-8 Mood) before scrubbing'
    );

    // First cleaning shift (2.0s -> ~0.9..1.0 filth capacity): scrubs Hospital FIRST!
    const shift1 = stepColonyCleaningShift(state, cleanerPawn, 2.0, acn);
    assert(shift1.ran && shift1.tilesCleaned >= 1, 'First cleaning shift should clean the Hospital blood hotspot');
    assert(state.tiles[hospSpot.y][hospSpot.x].filth === 0, 'Hospital tile.filth must be scrubbed to exact 0 first');
    assert(shift1.infectionRiskAfterPct === 0, `Hospital infection risk should drop to 0%, got ${shift1.infectionRiskAfterPct}%`);
    assert(state.tiles[yardSpot.y][yardSpot.x].filth! > 0.5, 'Courtyard should remain uncleaned until indoor priorities finish');

    // Second shift (2.0s): scrubs Kitchen next, eliminating food-poisoning risk!
    const shift2 = stepColonyCleaningShift(state, cleanerPawn, 2.0, acn);
    assert(state.tiles[kitchSpot.y][kitchSpot.x].filth === 0, 'Kitchen tile.filth must be scrubbed to exact 0 second');
    assert(shift2.foodPoisonRiskAfterPct === 0, `Food-poisoning risk must drop to 0%, got ${shift2.foodPoisonRiskAfterPct}%`);

    // Finish remaining Bedrooms + Courtyard with cleaning shifts
    let finalShift = shift2;
    for (let i = 0; i < 6; i++) {
      finalShift = stepColonyCleaningShift(state, cleanerPawn, 2.5, acn);
      if (finalShift.remainingHotspots === 0) break;
    }
    assert(finalShift.remainingHotspots === 0, `Expected 0 remaining filth hotspots, got ${finalShift.remainingHotspots}`);
    assert(state.tiles[homeSpot.y][homeSpot.x].filth === 0, 'Bedroom raid_blood must be scrubbed to 0');
    assert(state.tiles[homeRubbleSpot.y][homeRubbleSpot.x].filth === 0, 'Bedroom rubble must be scrubbed to 0');
    assert(state.tiles[yardSpot.y][yardSpot.x].filth === 0, 'Courtyard rubble must be scrubbed to 0');
    assert(finalShift.sanitationReport.isSpotless, 'Colony should now be spotless');
    assert(finalShift.sanitationReport.appliedThoughtId === 'sanitation_spotless_home', 'Spotless floors must award Spotless Home (+4)');
    assert(
      state.pawns[0].thoughts.some((t) => t.id === 'sanitation_spotless_home' && t.moodDelta === 4) &&
        !state.pawns[0].thoughts.some((t) => t.id === 'sanitation_filthy_floors'),
      'Colonist should swap Filthy Bloodstained Floors (-8) for Spotless Home (+4)'
    );
    assert(
      state.pawns[0].mood === moodWhileDirty + 12,
      `Expected exact +12 mood recovery (-8 -> +4), got ${state.pawns[0].mood - moodWhileDirty}`
    );
  }

  // =========================================================================
  // 5. Living Evening Nightlife (19:00-23:30), Real Ale/Provisions, All 5 States,
  //    Social Bonding, Romance Affinity & Morning Hangover (06:00-09:00)
  // =========================================================================
  {
    const { state } = buildSampleTown(43055, false);
    const acn = createArchitectCleanerNightlifeState(43055);

    // 5a. Outside evening leisure hours (14:00) -> paused cleanly
    state.hour = 14.0;
    const daytimeRes = stepEveningTavernRevelry(state, acn);
    assert(!daytimeRes.ran && daytimeRes.skippedReason === 'outside_hours', 'Evening revelry must not run at 14:00');

    // 5b. ZERO FREEBIES: evening 20:30 with 0 Ale, 0 Meal, 0 Raw Food -> refused!
    state.hour = 20.5;
    state.resources.meal = 0;
    state.resources.raw_food = 0;
    const dryRes = stepEveningTavernRevelry(state, acn);
    assert(!dryRes.ran && dryRes.skippedReason === 'insufficient_provisions',
      `Empty pantry & cellar must refuse free tavern drinks, got ${dryRes.skippedReason}`);
    assert(dryRes.aleServingsConsumed === 0 && dryRes.mealsConsumed === 0, 'Zero provisions consumed when empty');

    // 5c. Real Frontier Ale Brewing (4 Raw Food + 2 Wood -> 6 servings, zero freebies!)
    state.resources.raw_food = 3;
    state.resources.wood = 10;
    const failBrew = brewFrontierAleForTavern(state, acn);
    assert(!failBrew.ok && acn.tavernCellar.aleServings === 0, 'Brewing must fail with only 3 Raw Food');

    state.resources.raw_food = 24;
    state.resources.wood = 20;
    const brew1 = brewFrontierAleForTavern(state, acn);
    assert(brew1.ok && brew1.servingsAdded === ALE_BREW_SERVINGS_YIELD, 'Brewing should yield 6 real Frontier Ale servings');
    assert(state.resources.raw_food === 24 - ALE_BREW_RAW_FOOD_COST, 'Brewing must deduct exact 4 Raw Food');
    assert(state.resources.wood === 20 - ALE_BREW_WOOD_COST, 'Brewing must deduct exact 2 Wood');

    // Brew extra casks so 6 colonists can enjoy 3 full rounds of Frontier Ale (18 servings)
    brewFrontierAleForTavern(state, acn);
    brewFrontierAleForTavern(state, acn);
    brewFrontierAleForTavern(state, acn);
    const aleBefore = acn.tavernCellar.aleServings;
    assert(aleBefore === 24, `Expected 24 stocked Frontier Ale servings, got ${aleBefore}`);

    // Seed warm romance-ready relationship between Elena & Soren, and rivalry between Bram & Vex
    state.relationships = {
      'p-elena': { 'p-soren': { opinion: 28, status: 'acquaintance', lastInteractAt: 0, sharedEvents: 2 } },
      'p-soren': { 'p-elena': { opinion: 28, status: 'acquaintance', lastInteractAt: 0, sharedEvents: 2 } },
      'p-bram': { 'p-vex': { opinion: -42, status: 'rival', lastInteractAt: 0, sharedEvents: 3 } },
      'p-vex': { 'p-bram': { opinion: -42, status: 'rival', lastInteractAt: 0, sharedEvents: 3 } },
    };

    const elenaJoyBefore = state.pawns[0].joy ?? 60;
    const elenaMoodBefore = state.pawns[0].mood;

    // Run 3 evening rounds at Frontier Tavern (20:30)
    const rev = stepEveningTavernRevelry(state, acn, { rounds: 3, preferredVenue: 'tavern_bar' });
    assert(rev.ran && rev.phase === 'evening_revelry', 'Evening tavern revelry should run at 20:30');
    assert(rev.venue?.kind === 'tavern_bar', 'Expected Frontier Tavern venue');
    assert(rev.aleServingsConsumed === 18, `Expected 18 real Ale servings consumed (6 pawns x 3 rounds), got ${rev.aleServingsConsumed}`);
    assert(acn.tavernCellar.aleServings === aleBefore - 18, 'Cellar Ale servings must decrease accurately');
    assert(rev.participants.length === 6, `Expected all 6 rested colonists to attend, got ${rev.participants.length}`);
    assert((state.pawns[0].joy ?? 0) > elenaJoyBefore, 'Evening revelry must boost colonist joy');
    assert(state.pawns[0].mood > elenaMoodBefore, 'Evening revelry must boost colonist mood');
    assert(
      rev.participants.every((p) => p.moodDelta >= 6 && p.moodDelta <= 12),
      'Every participant nightlife mood boost must be within +6 to +12'
    );

    // Check social bonding (+3 per round -> Elena & Soren jump from 28 -> 37 and become friends + romance courtship!)
    const elenaSorenEdge = state.relationships['p-elena']['p-soren'];
    assert(elenaSorenEdge.opinion >= 37, `Expected Elena-Soren opinion >= 37 (+3/round), got ${elenaSorenEdge.opinion}`);
    assert(elenaSorenEdge.status === 'friend', `Expected Elena-Soren to deepen to friend, got ${elenaSorenEdge.status}`);
    assert((elenaSorenEdge.courtship?.meetings ?? 0) >= 1 && rev.romanceBoosts >= 1,
      'Expected evening revelry to deepen romance affinity for compatible colonists');

    // Check Tipsy Revelry accuracy penalty (-10% -> 0.90x)
    const tipsyParticipant = rev.participants.find((p) => p.state === 'tipsy_revelry');
    assert(tipsyParticipant !== undefined, 'Expected at least one colonist in tipsy_revelry after 3 Frontier Ale rounds');
    if (tipsyParticipant) {
      const mods = getPawnNightlifeModifiers(acn, tipsyParticipant.pawnId, state);
      assert(mods.isTipsy, 'Tipsy colonist modifier should report isTipsy = true');
      assert(
        mods.accuracyMultiplier === Number((1 - TIPSY_ACCURACY_PENALTY).toFixed(2)),
        `Expected 0.90x combat accuracy while tipsy, got ${mods.accuracyMultiplier}`
      );
    }

    // Check Harmless Tavern Scuffle between rivals Bram & Vex (funny chronicle, zero deaths/downings!)
    assert(rev.scuffleOccurred, 'Expected rival pair Bram & Vex to trigger harmless_tavern_scuffle');
    const bram = state.pawns.find((p) => p.id === 'p-bram')!;
    const vex = state.pawns.find((p) => p.id === 'p-vex')!;
    assert(!bram.dead && !bram.downed && bram.hp >= 55, 'Harmless tavern scuffle must NEVER kill or down Bram');
    assert(!vex.dead && !vex.downed && vex.hp >= 55, 'Harmless tavern scuffle must NEVER kill or down Vex');
    assert(
      rev.chronicleEntries.some((c) => c.kind === 'harmless_tavern_scuffle' && c.text.includes('Bram') && c.text.includes('Vex')),
      'Expected 100% English harmless tavern scuffle chronicle mentioning Bram and Vex'
    );
    assert(rev.banterLines.length >= 6, 'Expected lively English tavern banter entries');

    // 5d. Next Morning Mild Hangover (06:00-09:00) -> gentle -4 Mood & -10% speed, then clean recovery after 09:00!
    state.day += 1;
    state.hour = 7.5;
    state.gameTime += SECONDS_PER_DAY * 0.45;
    const morningRes = stepEveningTavernRevelry(state, acn);
    assert(morningRes.ran && morningRes.phase === 'morning_hangover', 'Expected morning hangover phase at 07:30 after >=3 drinks');
    assert(morningRes.hangoverTriggeredIds.length >= 1, 'Expected over-indulged colonists to get mild_hangover');

    const hungId = morningRes.hangoverTriggeredIds[0];
    const hungPawn = state.pawns.find((p) => p.id === hungId)!;
    const hungMods = getPawnNightlifeModifiers(acn, hungId, state);
    assert(hungMods.activeState === 'mild_hangover' && hungMods.isHungover, 'Expected active mild_hangover state');
    assert(
      hungMods.moveSpeedMultiplier === Number((1 - HANGOVER_SPEED_PENALTY).toFixed(2)),
      `Expected 0.90x move speed during mild hangover, got ${hungMods.moveSpeedMultiplier}`
    );
    assert(
      hungPawn.thoughts.some((t) => t.id === 'nightlife_mild_hangover' && t.moodDelta === -4),
      'Expected Mild Morning Hangover (-4 Mood) thought'
    );
    const moodWhileHungover = hungPawn.mood;

    // Advance past 09:00 -> automatic recovery!
    state.hour = 9.5;
    state.gameTime += SECONDS_PER_DAY * 0.1;
    const recoverRes = stepEveningTavernRevelry(state, acn);
    assert(recoverRes.ran && recoverRes.phase === 'hangover_recovery', 'Expected clean hangover recovery after 09:00');
    assert(recoverRes.hangoverRecoveredIds.includes(hungId), 'Hungover colonist should recover cleanly');
    const recoveredMods = getPawnNightlifeModifiers(acn, hungId, state);
    assert(!recoveredMods.isHungover && recoveredMods.moveSpeedMultiplier === 1.0, 'Move speed must return to 1.0x after 09:00');
    assert(
      !hungPawn.thoughts.some((t) => t.id === 'nightlife_mild_hangover') && hungPawn.mood === moodWhileHungover + 4,
      'Hangover thought must clear and restore +4 mood upon recovery'
    );

    // 5e. Tavern Games at Game Hall (intellectual + social XP + +7 mood, consuming real meals!)
    acn.tavernCellar.aleServings = 0;
    state.resources.raw_food = 0; // disable auto-brew so meals are consumed directly
    state.resources.meal = 6;
    state.hour = 21.0;
    const intelBefore = state.pawns[0].skills.intellectual;
    const socialBefore = state.pawns[0].origin?.socialSkill ?? 4;
    const gamesRes = stepEveningTavernRevelry(state, acn, { rounds: 1, preferredVenue: 'game_hall' });
    assert(gamesRes.ran && gamesRes.venue?.kind === 'game_hall', 'Expected Game & Music Hall revelry');
    assert(gamesRes.mealsConsumed >= 1 && state.resources.meal < 6, 'Game Hall evening must consume real meal provisions');
    assert(gamesRes.participants.every((p) => p.state === 'tavern_games' && p.moodDelta === 7),
      'Game Hall evening should trigger tavern_games (+7 Mood)');
    assert(state.pawns[0].skills.intellectual > intelBefore, 'Tavern games must grant Intellectual XP');
    assert((state.pawns[0].origin?.socialSkill ?? 0) > socialBefore, 'Tavern games must grant Social XP');

    // 5f. Early-game Campfire fallback (when no tavern/cafe/game_hall exists) -> Merry Toast with real provisions!
    const earlyState = makeBaseState(43056, 'temperate', false);
    placeStructure(earlyState, 36, 25, 'campfire');
    earlyState.pawns = [
      makePawn({ id: 'e-1', name: 'Caleb', x: 35, y: 25 }),
      makePawn({ id: 'e-2', name: 'Nora', x: 37, y: 25 }),
    ];
    earlyState.hour = 19.5;
    earlyState.resources.meal = 4;
    const earlyAcn = createArchitectCleanerNightlifeState(43056);
    const campRes = stepEveningTavernRevelry(earlyState, earlyAcn, { rounds: 1 });
    assert(campRes.ran && campRes.venue?.kind === 'campfire', 'Early colony should gather around campfire');
    assert(campRes.mealsConsumed === 1 && earlyState.resources.meal === 3, 'Campfire revelry must consume real meal provision');
    assert(campRes.chronicleEntries.length >= 1, 'Campfire revelry should record English evening chronicle');
  }

  // =========================================================================
  // 6. Strict Raid, Downed Emergency & Bed-Rest Pause Safety
  // =========================================================================
  {
    const { state, hospitalRoom } = buildSampleTown(43066, true);
    const acn = createArchitectCleanerNightlifeState(43066);
    brewFrontierAleForTavern(state, acn);
    state.hour = 21.0;

    // First give Elena a tipsy evening round BEFORE the raid strikes
    stepEveningTavernRevelry(state, acn, { rounds: 1, preferredVenue: 'tavern_bar' });
    const elenaPreRaidMods = getPawnNightlifeModifiers(acn, 'p-elena', state);

    // Plant hospital filth
    const hs = hospitalRoom.interiorTiles[1];
    registerColonyFilthEvent(acn, state, hs.x, hs.y, 0.85, 'raid_blood');

    // Spawn active raider!
    state.pawns.push(
      makePawn({
        id: 'raider-1',
        name: 'Ironjaw Raider',
        faction: 'raider',
        x: 10,
        y: 10,
      })
    );

    const woodBefore = state.resources.wood;
    const stoneBefore = state.resources.stone;
    const aleBefore = acn.tavernCellar.aleServings;

    const combinedDuringRaid = stepArchitectCleanerNightlife(state, acn, 3.0);
    assert(!combinedDuringRaid.architect.ran && combinedDuringRaid.architect.skippedReason === 'active_raid',
      'Architect road paving MUST pause during active raid');
    assert(!combinedDuringRaid.cleaning.ran && combinedDuringRaid.cleaning.skippedReason === 'active_raid',
      'Colony Cleaner MUST pause during active raid');
    assert(!combinedDuringRaid.nightlife.ran && combinedDuringRaid.nightlife.skippedReason === 'active_raid',
      'Evening Tavern Revelry MUST pause during active raid');
    assert(state.resources.wood === woodBefore && state.resources.stone === stoneBefore, 'Zero resources spent during raid pause');
    assert(acn.tavernCellar.aleServings === aleBefore, 'Zero Ale consumed during raid pause');
    assert(state.tiles[hs.y][hs.x].filth === 0.85, 'Zero filth scrubbed during raid pause');

    // Confirm drunk accuracy penalty persists during the raid if a colonist got tipsy right beforehand!
    if (elenaPreRaidMods.isTipsy) {
      const raidMods = getPawnNightlifeModifiers(acn, 'p-elena', state);
      assert(raidMods.accuracyMultiplier === 0.9, 'Tipsy colonist raided drunk must suffer -10% accuracy (0.90x)');
    }

    // Clear raid, then simulate downed emergency -> evening revelry must stay paused!
    state.pawns = state.pawns.filter((p) => p.faction !== 'raider');
    state.pawns[5].downed = true;
    const downedRes = stepEveningTavernRevelry(state, acn);
    assert(!downedRes.ran && downedRes.skippedReason === 'downed_emergency',
      'Evening revelry MUST pause during downed colonist emergency');

    // Stabilize downed colonist into bed rest (not downed, but recovering in med bed) -> excluded individually!
    state.pawns[5].downed = false;
    state.pawns[5].medicalRecoveryUntil = state.gameTime + 200;
    state.pawns[4].illness = { name: 'Frontier Flu', severity: 0.5, immunity: 0.4 };
    const bedRestRes = stepEveningTavernRevelry(state, acn);
    assert(bedRestRes.ran, 'Healthy colonists may enjoy evening leisure once downed emergency is resolved');
    assert(
      !bedRestRes.participants.some((p) => p.pawnId === state.pawns[5].id),
      'Colonist on medicalRecoveryUntil bed rest must be excluded from tavern revelry'
    );
    assert(
      !bedRestRes.participants.some((p) => p.pawnId === state.pawns[4].id),
      'Colonist with active illness bed rest must be excluded from tavern revelry'
    );
  }

  // =========================================================================
  // 7. Zero Math.random(), 100% Determinism, and < 4 KB Compact Serialization
  // =========================================================================
  {
    // Static source check: zero Math.random in architectCleanerNightlife.ts
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const modulePath = path.resolve(process.cwd(), 'src/game/systems/architectCleanerNightlife.ts');
    const sourceText = await readFile(modulePath, 'utf8');
    assert(!sourceText.includes('Math.random'), 'architectCleanerNightlife.ts must contain ZERO Math.random references');

    // Determinism check: two identical worlds produce identical results & save strings
    const runDeterministicScenario = () => {
      const { state, hospitalRoom, kitchenRoom } = buildSampleTown(43077, true);
      const acn = createArchitectCleanerNightlifeState(43077);
      registerColonyFilthEvent(acn, state, hospitalRoom.interiorTiles[1].x, hospitalRoom.interiorTiles[1].y, 0.7, 'raid_blood');
      registerColonyFilthEvent(acn, state, kitchenRoom.interiorTiles[1].x, kitchenRoom.interiorTiles[1].y, 0.6, 'fire_ash');
      brewFrontierAleForTavern(state, acn);
      state.hour = 20.5;
      const out = stepArchitectCleanerNightlife(state, acn, 4.0);
      return {
        paved: out.architect.pavedCoords,
        cleaned: out.cleaning.tilesCleaned,
        nightlife: out.nightlife.participants,
        saved: serializeArchitectCleanerNightlifeState(acn),
      };
    };
    const runA = runDeterministicScenario();
    const runB = runDeterministicScenario();
    assert(JSON.stringify(runA) === JSON.stringify(runB), 'Two identical deterministic runs must match bit-for-bit');

    // Stress-test compact save size (< 4 KB even when every buffer is completely saturated!)
    const { state } = buildSampleTown(43088, true);
    const stressAcn = createArchitectCleanerNightlifeState(43088);
    assignMasterArchitect(state, stressAcn);
    assignColonyCleaner(state, stressAcn);
    for (let i = 0; i < 30; i++) {
      registerColonyFilthEvent(stressAcn, state, 25 + (i % 15), 20 + Math.floor(i / 15), 0.5, 'raid_blood');
    }
    for (let d = 1; d <= 10; d++) {
      state.day = d;
      state.hour = 20.5;
      state.resources.stone = 200;
      state.resources.raw_food = 100;
      state.resources.wood = 100;
      stepArchitectRoadAndInnovation(state, stressAcn, { batchCap: 4, innovationCooldownDays: 1 });
      brewFrontierAleForTavern(state, stressAcn);
      stepEveningTavernRevelry(state, stressAcn, { rounds: 2 });
    }
    // Add 18 synthetic extra pawn records to stress-test high-pop colonies
    for (let k = 0; k < 18; k++) {
      stressAcn.pawnNightlife[`extra-pawn-${k}`] = {
        pawnId: `extra-pawn-${k}`,
        activeState: 'tipsy_revelry',
        stateExpiresAt: 4200,
        eveningDrinksDay: 10,
        eveningDrinksCount: 3,
        hangoverForDay: 11,
        hangoverActive: false,
        totalRevelryNights: 7,
        lastVenue: 'tavern_bar',
      };
    }

    const serialized = serializeArchitectCleanerNightlifeState(stressAcn);
    const bytes = getArchitectCleanerNightlifeSaveBytes(stressAcn);
    assert(bytes <= ARCHITECT_CLEANER_NIGHTLIFE_SAVE_MAX_BYTES,
      `Serialized save must be <= ${ARCHITECT_CLEANER_NIGHTLIFE_SAVE_MAX_BYTES} bytes, got ${bytes}`);
    assert(bytes < 4000, `Serialized save must be strictly < 4 KB (< 4000 bytes), got ${bytes} bytes`);

    const restored = deserializeArchitectCleanerNightlifeState(serialized);
    assert(restored.architectPawnId === stressAcn.architectPawnId, 'Round-trip must preserve architectPawnId');
    assert(restored.cleanerPawnId === stressAcn.cleanerPawnId, 'Round-trip must preserve cleanerPawnId');
    assert(restored.cleanerMode === stressAcn.cleanerMode, 'Round-trip must preserve cleanerMode');
    assert(restored.totalStoneRoadsPaved === stressAcn.totalStoneRoadsPaved, 'Round-trip must preserve stone road count');
    assert(restored.tavernCellar.aleServings === stressAcn.tavernCellar.aleServings, 'Round-trip must preserve cellar Ale servings');
    assert(restored.innovationProposals.length >= 1, 'Round-trip must preserve innovation proposals');
    assert(
      restored.innovationProposals[0].aiThought.category === 'innovation' &&
        restored.innovationProposals[0].aiDialogue.intent === 'proposal',
      'Restored innovation proposals must hydrate valid AiMindFeedPanel structures'
    );

    // Malformed / legacy deserialize safety
    const bad1 = deserializeArchitectCleanerNightlifeState('{corrupt');
    const bad2 = deserializeArchitectCleanerNightlifeState(null);
    const bad3 = deserializeArchitectCleanerNightlifeState({ v: 99 });
    assert(bad1.version === 1 && bad2.version === 1 && bad3.version === 1,
      'Malformed save inputs must cleanly recover to valid default state without throwing');

    // Summary helper check
    const summary = buildArchitectCleanerNightlifeSummary(state, restored);
    assert(summary.architectName === 'Elena' && summary.saveBytes < 4000, 'Summary helper must report valid metrics & < 4 KB bytes');
  }

  // =========================================================================
  // 8. Edge Cases: Desert Sand Roads, Temple Door, 3-Arg Cleaning Shift,
  //    Hearth Cafe + Auto-Brew Tap & Architect Succession
  // =========================================================================
  {
    const desertState = makeBaseState(43091, 'desert', false);
    const shrineRoom = buildEnclosedRoom(desertState, 28, 22, 5, 5, 'E', 'stone_wall', [
      { dx: 2, dy: 2, type: 'grave' },
    ]);
    const cafeRoom = buildEnclosedRoom(desertState, 37, 22, 5, 5, 'W', 'wood_wall', [
      { dx: 2, dy: 2, type: 'hearth_cafe' },
      { dx: 2, dy: 3, type: 'brewery' },
    ]);
    desertState.pawns = [
      makePawn({
        id: 'd-arch1',
        name: 'Kael',
        x: 34,
        y: 24,
        skills: { shooting: 4, melee: 4, construction: 10, mining: 4, growing: 4, cooking: 4, medical: 4, intellectual: 9 },
      }),
      makePawn({
        id: 'd-arch2',
        name: 'Lyra',
        x: 35,
        y: 24,
        skills: { shooting: 5, melee: 4, construction: 7, mining: 5, growing: 5, cooking: 5, medical: 4, intellectual: 6 },
      }),
    ];
    const desertAcn = createArchitectCleanerNightlifeState(43091);

    // Temple + Tavern/Cafe doors across desert sand
    const desertPlan = planColonyRoadNetwork(desertState, desertAcn);
    assert(desertPlan.doors.length === 2 && desertPlan.allDoorsConnected, 'Desert shrine & cafe doors must connect orthogonally');
    assert(
      desertPlan.doors.some((d) => d.buildingKind === 'temple'),
      'Shrine room with stone grave must classify as temple door'
    );
    assert(
      desertPlan.tiles.every((t) => t.currentTerrain === 'sand'),
      'Desert road plan must pave bare sand exterior tiles'
    );

    // Architect succession when Kael leaves on expedition
    const firstArch = assignMasterArchitect(desertState, desertAcn);
    assert(firstArch.architectPawnId === 'd-arch1', 'Kael should be initial desert Master Architect');
    desertState.pawns[0].awayOnExpeditionId = 'exp-1';
    const nextArch = assignMasterArchitect(desertState, desertAcn);
    assert(nextArch.architectPawnId === 'd-arch2' && nextArch.changed, 'Lyra must inherit Master Architect when Kael departs');

    // 3-argument stepColonyCleaningShift(state, cleanerPawn, dtSeconds) without passing acnState
    const dirtCell = cafeRoom.interiorTiles[0];
    desertState.tiles[dirtCell.y][dirtCell.x].filth = 0.65;
    const threeArgClean = stepColonyCleaningShift(desertState, desertState.pawns[1], 3.0);
    assert(threeArgClean.ran && threeArgClean.tilesCleaned === 1 && desertState.tiles[dirtCell.y][dirtCell.x].filth === 0,
      '3-arg stepColonyCleaningShift(state, cleanerPawn, dtSeconds) must cleanly scrub tile.filth to 0');

    // Hearth Cafe evening revelry auto-tapping operational brewery when cellar starts at 0
    desertState.pawns[0].awayOnExpeditionId = null;
    desertState.hour = 20.0;
    desertState.resources.raw_food = 10;
    desertState.resources.wood = 8;
    desertState.resources.meal = 0;
    const cafeRev = stepEveningTavernRevelry(desertState, desertAcn, { rounds: 1 });
    assert(cafeRev.ran && cafeRev.venue?.kind === 'hearth_cafe', 'Expected Hearth Cafe venue');
    assert(cafeRev.autoBrewedCasks === 1, 'Empty cellar with operational brewery should auto-tap 1 real cask');
    assert(desertState.resources.raw_food === 6 && desertState.resources.wood === 6,
      'Auto-tapped Frontier Ale cask must deduct real 4 Raw Food and 2 Wood');
    assert(cafeRev.aleServingsConsumed === 2 && desertAcn.tavernCellar.aleServings === 4,
      'Auto-brewed 6 servings minus 2 consumed must leave 4 Ale servings in cellar');
    assert(shrineRoom.doorX > 0, 'Shrine room helper verified');
  }

  return {
    passed: failures.length === 0,
    assertions,
    summary:
      failures.length === 0
        ? `All ${assertions} Wave 43 Architect, Cleaner & Evening Nightlife assertions passed.`
        : `${failures.length} failure(s) out of ${assertions} assertions: ${failures.slice(0, 5).join(' | ')}`,
  };
}
