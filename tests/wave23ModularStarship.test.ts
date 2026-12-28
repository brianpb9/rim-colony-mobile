import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import {
  BUILD_MENU_ORDER,
  SHIP_MODULE_TYPES,
  STRUCTURES,
  isShipModuleType,
} from '../src/game/constants';
import {
  applyToolAtTile,
  getCurrentMilestone,
  getModularShipChecklist,
  launchStatus,
  startShipLaunch,
  stepSimulation,
} from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  decodeTiles,
  deleteSaveSlot,
  exportCurrentProgress,
  loadSaveSlot,
  migrateGameState,
  saveCopy,
} from '../src/game/storage';
import type { GameState, Structure } from '../src/game/types';

function makeShipTestCamp(seed = 231001): GameState {
  const s = runWithClock({ rng: seed, sequence: 230000, remainder: 0 }, () =>
    createInitialGameState(
      'Starforge Bay',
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
  s.pawns = s.pawns.filter((p) => p.faction === 'colony').slice(0, 3);
  Object.assign(s, {
    day: 12,
    hour: 12,
    season: 'summer',
    gameTime: 11 * 120 + 22.5,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e7,
    weather: { type: 'clear', endsAt: 1e7 },
    batteryCharge: 400,
  });
  if (s.autonomy) s.autonomy.policy.mode = 'manual';
  Object.assign(s.resources, {
    wood: 400,
    steel: 600,
    stone: 300,
    raw_food: 60,
    meal: 30,
    medicine: 12,
    silver: 500,
  });
  s.research.unlocked.electricity = true;
  s.research.unlocked.precision_turrets = true;
  s.research.unlocked.starship = true;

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

  // Place strong power + baseline colony structures so milestone reaches Step 6 starship stage
  const put = (x: number, y: number, type: Structure['type']) => {
    const hp = STRUCTURES[type].maxHp;
    s.tiles[y][x].structure = { type, hp, maxHp: hp };
  };
  put(14, 14, 'campfire');
  put(15, 14, 'table');
  put(16, 14, 'research_bench');
  put(14, 16, 'solar_panel');
  put(15, 16, 'solar_panel');
  put(16, 16, 'battery');
  put(17, 16, 'sandbag');
  put(18, 16, 'sandbag');
  // Enclosed 3-bed shelter for milestone step 1..5 satisfaction
  for (let x = 10; x <= 14; x++) {
    put(x, 10, 'wood_wall');
    put(x, 13, x === 12 ? 'door' : 'wood_wall');
  }
  for (let y = 11; y <= 12; y++) {
    put(10, y, 'wood_wall');
    put(14, y, 'wood_wall');
  }
  put(11, 11, 'bed');
  put(12, 11, 'bed');
  put(13, 11, 'bed');
  s.tiles[12][12].zone = 'stockpile';
  s.tiles[12][13].zone = 'stockpile';
  for (let gx = 10; gx <= 13; gx++) s.tiles[15][gx].zone = 'grow';

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: 23.5,
      y: 16.5 + i,
      hp: p.maxHp,
      dead: false,
      downed: false,
      drafted: true,
      bleeding: 0,
      food: 95,
      rest: 95,
      joy: 90,
      mood: 90,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      mentalBreakUntil: 0,
      awayOnExpeditionId: null,
    });
  }
  markGridDirty(s);
  return s;
}

function placeStructure(s: GameState, x: number, y: number, type: Structure['type']) {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
  markGridDirty(s);
}

export function runWave23ModularStarshipTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`Wave23ModularStarship · ${msg}`);
    assertions++;
  };

  // 1. Structure definitions, tech gating, costs, BUILD_MENU_ORDER & real paid blueprint placement
  {
    const expectedModules = [
      'ship_reactor',
      'ship_beam',
      'ship_engine',
      'ship_ai_core',
      'ship_casket',
    ] as const;
    for (const st of expectedModules) {
      check(Boolean(STRUCTURES[st]), `${st} must exist in STRUCTURES`);
      check(STRUCTURES[st].requiresTech === 'starship', `${st} must require starship tech`);
      check(BUILD_MENU_ORDER.includes(st), `${st} must be listed in BUILD_MENU_ORDER`);
      check(SHIP_MODULE_TYPES.includes(st), `${st} must be listed in SHIP_MODULE_TYPES`);
      check(isShipModuleType(st), `isShipModuleType(${st}) must return true`);
    }
    check(!isShipModuleType('solar_panel'), 'isShipModuleType(solar_panel) must be false');

    check(
      STRUCTURES.ship_beam.cost.steel === 18 && STRUCTURES.ship_beam.cost.wood === 6,
      'ship_beam cost must be 18 steel, 6 wood'
    );
    check(
      STRUCTURES.ship_engine.cost.steel === 36 &&
        STRUCTURES.ship_engine.cost.wood === 12 &&
        STRUCTURES.ship_engine.cost.stone === 8,
      'ship_engine cost must be 36 steel, 12 wood, 8 stone'
    );
    check(
      STRUCTURES.ship_ai_core.cost.steel === 45 &&
        STRUCTURES.ship_ai_core.cost.wood === 16 &&
        STRUCTURES.ship_ai_core.cost.stone === 12,
      'ship_ai_core cost must be 45 steel, 16 wood, 12 stone'
    );
    check(
      STRUCTURES.ship_casket.cost.steel === 22 && STRUCTURES.ship_casket.cost.wood === 8,
      'ship_casket cost must be 22 steel, 8 wood'
    );

    const s = makeShipTestCamp(231001);
    s.research.unlocked.starship = false;
    check(
      !applyToolAtTile(s, 25, 16, { category: 'build', structure: 'ship_beam' }, true, true),
      'ship_beam placement blocked before starship tech unlock'
    );
    s.research.unlocked.starship = true;
    const steelBefore = s.resources.steel;
    const woodBefore = s.resources.wood;
    const stoneBefore = s.resources.stone;
    check(
      applyToolAtTile(s, 25, 16, { category: 'build', structure: 'ship_beam' }, true, true) &&
        applyToolAtTile(s, 26, 16, { category: 'build', structure: 'ship_engine' }, true, true) &&
        applyToolAtTile(s, 27, 16, { category: 'build', structure: 'ship_ai_core' }, true, true) &&
        applyToolAtTile(s, 28, 16, { category: 'build', structure: 'ship_casket' }, true, true),
      'All 4 new modular starship blueprints place cleanly once starship tech is unlocked'
    );
    check(
      s.resources.steel === steelBefore - (18 + 36 + 45 + 22) &&
        s.resources.wood === woodBefore - (6 + 12 + 16 + 8) &&
        s.resources.stone === stoneBefore - (8 + 12),
      'Placing all 4 modular starship blueprints deducts exact steel/wood/stone costs'
    );
  }

  // 2. Lone ship_reactor fails hullComplete and lists all missing support systems
  {
    const s = makeShipTestCamp(231002);
    placeStructure(s, 24, 16, 'ship_reactor');

    const checklist = getModularShipChecklist(s);
    check(checklist.hasReactor === true, 'Lone ship_reactor sets hasReactor = true');
    check(checklist.connectedReactors === 1, 'Lone ship_reactor has 1 connected reactor');
    check(checklist.connectedBeams === 0 && checklist.requiredBeams === 2, 'Lone reactor has 0/2 beams');
    check(checklist.connectedEngines === 0 && checklist.requiredEngines === 2, 'Lone reactor has 0/2 engines');
    check(checklist.connectedAiCores === 0 && checklist.requiredAiCores === 1, 'Lone reactor has 0/1 AI core');
    check(checklist.connectedCaskets === 0 && checklist.requiredCaskets === 3, 'Lone reactor has 0/3 caskets');
    check(checklist.detachedModules === 0, 'Lone reactor has 0 detached modules');
    check(checklist.hullComplete === false, 'Lone ship_reactor MUST fail hullComplete');
    check(
      checklist.missingReasons.some((r) => /Structural Beams.*0\/2/i.test(r)) &&
        checklist.missingReasons.some((r) => /Thruster Engines.*0\/2/i.test(r)) &&
        checklist.missingReasons.some((r) => /Computer & Sensor Core.*0\/1/i.test(r)) &&
        checklist.missingReasons.some((r) => /Cryptosleep Casket.*0\/3/i.test(r)),
      `Lone reactor missingReasons must list beams, engines, AI core & caskets (got: ${checklist.missingReasons.join('; ')})`
    );

    check(startShipLaunch(s) === false, 'startShipLaunch MUST fail for a lone ship_reactor');
    check(s.shipLaunch.active === false, 'shipLaunch.active remains false for lone ship_reactor');
    const status = launchStatus(s);
    check(
      status.reason.length > 0 && /Beam|Thruster|Core|Casket/i.test(status.reason),
      `launchStatus must explain missing modular support system (got: ${status.reason})`
    );
    const milestone = getCurrentMilestone(s);
    check(
      milestone.label === 'Final: Assemble Modular Starship',
      `getCurrentMilestone must guide player to assemble modular starship (got: ${milestone.label})`
    );
  }

  // 3. Detached modules (1 tile away or diagonal-only) are flagged as detachedModules and do NOT satisfy hullComplete
  {
    const s = makeShipTestCamp(231003);
    placeStructure(s, 24, 16, 'ship_reactor');

    // Place full set of support modules 1 tile away (gap at x=25) + 1 diagonal at (25, 17)
    placeStructure(s, 26, 16, 'ship_beam');
    placeStructure(s, 27, 16, 'ship_beam');
    placeStructure(s, 26, 15, 'ship_engine');
    placeStructure(s, 27, 15, 'ship_engine');
    placeStructure(s, 28, 16, 'ship_ai_core');
    placeStructure(s, 26, 17, 'ship_casket');
    placeStructure(s, 27, 17, 'ship_casket');
    placeStructure(s, 25, 17, 'ship_casket'); // diagonal to reactor (24,16), connected to detached cluster (26,17)

    const detached = getModularShipChecklist(s);
    check(detached.hasReactor === true, 'Reactor is present in detached test');
    check(detached.connectedModules === 1, `Only reactor itself should be connected (got ${detached.connectedModules})`);
    check(detached.detachedModules === 8, `All 8 disconnected support modules must be flagged detached (got ${detached.detachedModules})`);
    check(detached.hullComplete === false, 'Detached modules MUST NOT satisfy hullComplete');
    check(
      detached.missingReasons.some((r) => /8 detached ship modules/i.test(r)),
      `missingReasons must report detached modules (got: ${detached.missingReasons.join('; ')})`
    );
    check(startShipLaunch(s) === false, 'startShipLaunch MUST reject detached starship modules');

    // Now bridge the 1-tile gap at (25, 16) with a Ship Structural Beam -> entire ship connects orthogonally!
    placeStructure(s, 25, 16, 'ship_beam');
    const bridged = getModularShipChecklist(s);
    check(bridged.hullComplete === true, 'Bridging gap with orthogonal ship_beam completes hull');
    check(bridged.detachedModules === 0, 'Detached count drops to 0 after bridging');
    check(bridged.connectedBeams === 3, 'Connected beams count includes bridge beam (3)');
    check(bridged.connectedEngines === 2, 'Connected engines count is 2 after bridging');
    check(bridged.connectedAiCores === 1, 'Connected AI core count is 1 after bridging');
    check(bridged.connectedCaskets === 3, 'Connected caskets count is 3 after bridging');
    check(bridged.missingReasons.length === 0, 'Complete hull has zero missingReasons');
  }

  // 4. Full connected Modular Starship launches cleanly -> progresses -> reaches victory, and mid-launch module loss pauses progress
  {
    const s = makeShipTestCamp(231004);
    // Build a RimWorld-style connected hull where reactor is surrounded on 4 sides and colonists board by caskets
    placeStructure(s, 26, 16, 'ship_reactor');
    placeStructure(s, 25, 16, 'ship_beam');
    placeStructure(s, 27, 16, 'ship_beam');
    placeStructure(s, 26, 15, 'ship_beam');
    placeStructure(s, 26, 17, 'ship_beam');
    placeStructure(s, 25, 15, 'ship_engine');
    placeStructure(s, 25, 17, 'ship_engine');
    placeStructure(s, 28, 16, 'ship_ai_core');
    placeStructure(s, 27, 15, 'ship_casket');
    placeStructure(s, 27, 17, 'ship_casket');
    placeStructure(s, 28, 15, 'ship_casket');

    // Place colonist orthogonally next to a connected cryptosleep casket at (28, 14) -> (28,15) casket
    s.pawns[0].x = 28.5;
    s.pawns[0].y = 14.5;

    const chk = getModularShipChecklist(s);
    check(chk.hullComplete === true, 'Surrounded-reactor RimWorld layout passes hullComplete');
    check(getCurrentMilestone(s).label === 'Activate Ship Launch!', 'Milestone advances to Activate Ship Launch!');
    check(startShipLaunch(s) === true, 'startShipLaunch succeeds when full modular hull + power are ready');
    check(s.shipLaunch.active === true, 'shipLaunch.active becomes true');
    s.shipLaunch.nextWaveAt = 1e7;

    for (let i = 0; i < 10; i++) stepSimulation(s, 0.05);
    const prog1 = s.shipLaunch.progress;
    check(prog1 > 0, `Launch charge advances with complete hull (got ${prog1})`);

    // Destroy one connected thruster engine mid-launch -> hullComplete drops false and progress pauses
    s.tiles[15][25].structure = null;
    markGridDirty(s);
    check(getModularShipChecklist(s).hullComplete === false, 'Destroying 1 of 2 engines breaks hullComplete');
    check(
      /Thruster Engines.*1\/2/i.test(launchStatus(s).reason),
      `launchStatus flags broken engine mid-launch (got: ${launchStatus(s).reason})`
    );
    for (let i = 0; i < 10; i++) stepSimulation(s, 0.05);
    check(
      s.shipLaunch.progress === prog1,
      'Launch charge pauses while required modular support system is destroyed'
    );

    // Rebuild the thruster engine -> progress resumes and reaches victory with crew beside casket!
    placeStructure(s, 25, 15, 'ship_engine');
    s.shipLaunch.wavesSpawned = 3;
    s.shipLaunch.progress = 99.95;
    stepSimulation(s, 0.1);
    check(
      s.victory === true && !s.shipLaunch.active && s.pauseReason === 'victory',
      'Full Modular Starship reaches victory when powered, intact, and crew boards beside casket'
    );
  }

  // 5. Required caskets scales with camp colonists and caps at 6
  {
    const s = makeShipTestCamp(231005);
    placeStructure(s, 26, 16, 'ship_reactor');
    const usedNames = new Set(s.pawns.map((p) => p.name));
    for (let i = 0; i < 5; i++) {
      const extra = createColonist(20 + i, 20, i + 3, 'pistol', usedNames);
      extra.awayOnExpeditionId = null;
      s.pawns.push(extra);
    }
    const chk8 = getModularShipChecklist(s);
    check(
      chk8.requiredCaskets === 6,
      `requiredCaskets must cap at 6 for 8 camp colonists (got ${chk8.requiredCaskets})`
    );

    s.pawns = s.pawns.slice(0, 1);
    const chk1 = getModularShipChecklist(s);
    check(
      chk1.requiredCaskets === 1,
      `requiredCaskets must be 1 for 1 camp colonist (got ${chk1.requiredCaskets})`
    );
  }

  // 6. Save/reload preserves all 4 new ship structure types with zero corruption and < 120 KB budget
  {
    const s = makeShipTestCamp(231006);
    placeStructure(s, 24, 16, 'ship_reactor');
    placeStructure(s, 25, 16, 'ship_beam');
    placeStructure(s, 26, 16, 'ship_beam');
    placeStructure(s, 25, 15, 'ship_engine');
    placeStructure(s, 25, 17, 'ship_engine');
    placeStructure(s, 27, 16, 'ship_ai_core');
    placeStructure(s, 26, 15, 'ship_casket');
    placeStructure(s, 26, 17, 'ship_casket');
    placeStructure(s, 27, 15, 'ship_casket');
    // Also place an unbuilt ship_casket blueprint to verify blueprint round-trip
    check(
      applyToolAtTile(s, 27, 17, { category: 'build', structure: 'ship_casket' }, true, true),
      'Unbuilt ship_casket blueprint placed before save'
    );

    const json = exportCurrentProgress(s);
    const bytes = new TextEncoder().encode(json).length;
    check(bytes < 120_000, `Save payload with full Modular Starship must be < 120 KB (got ${bytes} bytes)`);

    // Round-trip via decodeTiles + migrateGameState
    const parsed = JSON.parse(json);
    parsed.tiles = decodeTiles(parsed.encodedTiles);
    const decoded = migrateGameState(parsed);
    check(decoded.tiles[16][24].structure?.type === 'ship_reactor', 'ship_reactor preserved on export/decode');
    check(decoded.tiles[16][25].structure?.type === 'ship_beam', 'ship_beam preserved on export/decode');
    check(decoded.tiles[15][25].structure?.type === 'ship_engine', 'ship_engine preserved on export/decode');
    check(decoded.tiles[16][27].structure?.type === 'ship_ai_core', 'ship_ai_core preserved on export/decode');
    check(decoded.tiles[15][26].structure?.type === 'ship_casket', 'ship_casket preserved on export/decode');
    check(decoded.tiles[17][27].blueprint?.structure === 'ship_casket', 'ship_casket blueprint preserved on export/decode');
    markGridDirty(decoded);
    check(
      getModularShipChecklist(decoded).hullComplete === true,
      'Decoded Modular Starship preserves hullComplete === true'
    );

    // Round-trip via localStorage slot save/load (validateAndDecodePayload checks Object.hasOwn(STRUCTURES, ...))
    const saved = saveCopy(s);
    check(saved.result.ok, 'saveCopy succeeds with all 5 modular starship structure types');
    try {
      const loaded = loadSaveSlot(saved.copy.colonyId!);
      check(Boolean(loaded), 'loadSaveSlot succeeds without rejecting new ship structure types');
      if (loaded) {
        markGridDirty(loaded);
        const idx = getColonyIndex(loaded);
        check((idx.structureCounts.ship_reactor ?? 0) === 1, 'Slot load preserves ship_reactor count');
        check((idx.structureCounts.ship_beam ?? 0) === 2, 'Slot load preserves ship_beam count');
        check((idx.structureCounts.ship_engine ?? 0) === 2, 'Slot load preserves ship_engine count');
        check((idx.structureCounts.ship_ai_core ?? 0) === 1, 'Slot load preserves ship_ai_core count');
        check((idx.structureCounts.ship_casket ?? 0) === 3, 'Slot load preserves ship_casket count');
        check(idx.shipModuleTiles.length === 9, 'Slot load indexes all 9 shipModuleTiles');
        check(
          getModularShipChecklist(loaded).hullComplete === true,
          'Slot-loaded Modular Starship passes getModularShipChecklist().hullComplete'
        );
      }
    } finally {
      deleteSaveSlot(saved.copy.colonyId!);
    }
  }

  return {
    assertions,
    detail:
      'Wave 23 Modular Starship & Support Systems (4 buildable ship modules, orthogonal BFS connected-hull validation, detached module detection, launch/milestone enforcement, mid-launch damage pause, casket scaling & <120 KB save/reload)',
  };
}
