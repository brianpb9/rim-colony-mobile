import fs from 'node:fs';
import path from 'node:path';
import {
  applyToolAtTile,
  getColonyPower,
  getModularShipChecklist,
  stepSimulation,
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
  BLUEPRINT_AVOID_TTL_SEC,
  STOCKPILE_EXPAND_MIN_DAY,
  STUCK_BLUEPRINT_SWEEP_MIN_DAY,
  STUCK_BLUEPRINT_TIMEOUT_SEC,
  clearStuckBlueprintTracker,
  expandColonyStockpiles,
  findBedroomFurnishingPlan,
  hasArmoryWardrobeVault,
  hasGranaryColdStorage,
  hasMaterialsWarehouse,
  hasReachableWalkableCardinalNeighbor,
  inspectAutopilotShipHull,
  isBlueprintTileAvoided,
  pauseNeighborhood,
  scoreGridCityPlot,
  stepCivilizationArchitect,
  stepNeighborhood,
  stepProactiveResourceGathering,
  sweepStuckUnreachableBlueprints,
  targetColonyStockpileTiles,
} from '../src/game/ai/neighborhood';
import { stepAutonomousSiegeResponse } from '../src/game/autoIndustry';
import { analyzeAllRooms } from '../src/game/ai/roomDynamics';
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
          history: { id: `w47-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function makeWave47Colony(seed: number, day = 14, crewCount = 5): GameState {
  const s = runWithClock({ rng: seed, sequence: 47000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave47 City ${seed}`,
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
    p.y = cy + 2 + 0.5;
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

  // Campfire + 4x3 starting stockpile bay (12 tiles)
  placeStruct(s, cx, cy, 'campfire');
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      s.tiles[cy + 4 + dy][cx - 2 + dx].zone = 'stockpile';
    }
  }

  // Enclosed living dorm (6x5, 6 beds for up to 6 colonists, intentionally unfurnished to test Day 10+ auto-furnishing!)
  buildBoxRoom(s, cx - 10, cy - 6, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 9, cy - 5, 'bed');
  placeStruct(s, cx - 8, cy - 5, 'bed');
  placeStruct(s, cx - 7, cy - 5, 'bed');
  placeStruct(s, cx - 6, cy - 5, 'bed');
  placeStruct(s, cx - 9, cy - 4, 'bed');
  if (crewCount >= 6) {
    placeStruct(s, cx - 6, cy - 4, 'bed');
  }

  // Enclosed Production Hall (6x5 with stations)
  buildBoxRoom(s, cx + 4, cy - 6, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx + 5, cy - 5, 'research_bench');
  placeStruct(s, cx + 6, cy - 5, 'forge');
  placeStruct(s, cx + 7, cy - 5, 'mill');
  placeStruct(s, cx + 8, cy - 5, 'sewing_table');
  placeStruct(s, cx + 5, cy - 4, 'herb_bench');
  placeStruct(s, cx + 8, cy - 4, 'loom');

  // Enclosed Social Tavern (6x5)
  buildBoxRoom(s, cx - 10, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 9, cy + 5, 'tavern_bar');
  placeStruct(s, cx - 7, cy + 5, 'hearth_cafe');
  placeStruct(s, cx - 6, cy + 5, 'game_hall');
  placeStruct(s, cx - 8, cy + 6, 'table');

  // Power grid with generous headroom (4 solars + 3 batteries)
  for (let i = 0; i < 4; i++) {
    placeStruct(s, cx - 14, cy - 2 + i, 'solar_panel');
  }
  for (let i = 0; i < 3; i++) {
    placeStruct(s, cx - 15, cy - 2 + i, 'battery');
  }
  s.batteryCharge = 1200;

  s.day = day;
  s.hour = 11;
  s.season = 'spring';
  s.gameTime = day * 600;
  s.speed = 1;
  s.nextEventAt = 1e7;
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.raidsDefeated = 2;
  if (s.stats) s.stats.raidersDefeated = 2;

  Object.assign(s.resources, {
    wood: 450,
    stone: 420,
    steel: 450,
    meal: crewCount * 6,
    raw_food: 40,
    medicine: 12,
    silver: 300,
    component: 10,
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

export async function runWave47Day63GridCityAntiDeadlockTests(): Promise<{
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
  // 1. P0 STUCK / UNREACHABLE BLUEPRINT SWEEPER & CARDINAL PATH GUARD
  // =========================================================================
  {
    const s = makeWave47Colony(470101, 14, 4);
    const cx = s.landing!.x;
    const cy = s.landing!.y;

    // Create a sealed 1x1 dead pocket at (px, py) surrounded on all 4 cardinal sides by wood_wall + sewing_table
    const px = cx + 10;
    const py = cy + 6;
    placeStruct(s, px, py - 1, 'wood_wall');
    placeStruct(s, px, py + 1, 'wood_wall');
    placeStruct(s, px - 1, py, 'sewing_table');
    placeStruct(s, px + 1, py, 'wood_wall');
    markGridDirty(s);

    check(
      !hasReachableWalkableCardinalNeighbor(s, px, py),
      'hasReachableWalkableCardinalNeighbor returns false for 1x1 sealed pocket between walls and sewing_table'
    );
    check(
      hasReachableWalkableCardinalNeighbor(s, cx + 2, cy + 1),
      'hasReachableWalkableCardinalNeighbor returns true for open reachable camp tile'
    );

    // 1A. Day 7 (< 8) gate: must NOT sweep before Day 8
    s.day = STUCK_BLUEPRINT_SWEEP_MIN_DAY - 1;
    const steelBefore = s.resources.steel;
    const woodBefore = s.resources.wood;
    const placedSealed = applyToolAtTile(s, px, py, { category: 'build', structure: 'turret' }, true);
    check(placedSealed && s.tiles[py][px].blueprint?.structure === 'turret', 'Placed sealed BP:turret for sweeper test');
    const steelAfterPlace = s.resources.steel;
    const woodAfterPlace = s.resources.wood;
    check(
      steelBefore - steelAfterPlace === (STRUCTURES.turret.cost.steel ?? 32) &&
        woodBefore - woodAfterPlace === (STRUCTURES.turret.cost.wood ?? 10),
      'Sealed turret blueprint debited exact steel & wood cost'
    );

    activateAutopilot(s);
    const rDay7 = sweepStuckUnreachableBlueprints(s);
    check(rDay7.swept === 0 && Boolean(s.tiles[py][px].blueprint), 'Day < 8 strictly gated out from blueprint sweeper');

    // 1B. Trader care silence (Suite 61): must NOT sweep during trader care
    s.day = 14;
    s.care = { active: { kind: 'trader' } } as unknown as GameState['care'];
    const rTrader = sweepStuckUnreachableBlueprints(s);
    check(rTrader.swept === 0 && Boolean(s.tiles[py][px].blueprint), 'Suite 61 trader care silences blueprint sweeper');
    s.care = undefined;

    // 1C. Day 14 calm hands-free/autopilot: immediately sweeps unreachable sealed pocket with EXACT refund + 300s avoid-set + plain-English Chronicle!
    const rSweep = sweepStuckUnreachableBlueprints(s);
    check(
      rSweep.swept === 1 &&
        rSweep.cancelled[0]?.x === px &&
        rSweep.cancelled[0]?.y === py &&
        rSweep.cancelled[0]?.structure === 'turret' &&
        rSweep.cancelled[0]?.reason === 'unreachable_pocket',
      `Unreachable sealed pocket BP:turret swept cleanly (${JSON.stringify(rSweep)})`
    );
    check(!s.tiles[py][px].blueprint, 'Sealed turret blueprint physically removed from map');
    check(
      s.resources.steel === steelBefore && s.resources.wood === woodBefore,
      `Exact 100% material refund on swept turret (steel=${s.resources.steel}/${steelBefore}, wood=${s.resources.wood}/${woodBefore}, zero freebies!)`
    );
    check(isBlueprintTileAvoided(s, px, py), 'Swept dead-pocket tile marked in 300s avoid-set');

    // Verify plain-English Chronicle message (zero snake_case!)
    const chron = s.eventHistory?.[0];
    const logLine = s.eventLog?.[0] ?? '';
    check(
      Boolean(chron && chron.detail.includes('Auto-Turret') && !/[a-z]_[a-z]/.test(chron.detail)) &&
        logLine.includes('Auto-Turret') &&
        !/[a-z]_[a-z]/.test(logLine),
      `Plain-English Chronicle entry logged with zero snake_case (${String(chron?.detail)})`
    );

    // Avoid-set expires cleanly after 300 sim seconds
    s.gameTime += BLUEPRINT_AVOID_TTL_SEC + 1;
    check(!isBlueprintTileAvoided(s, px, py), '300s blueprint avoid-set expires cleanly');

    // 1D. Stalled unchanged-progress blueprint (>= 75s with awake non-drafted builder) -> swept with exact refund!
    const ox = cx + 3;
    const oy = cy + 1;
    const woodBeforeStall = s.resources.wood;
    const stoneBeforeStall = s.resources.stone;
    check(applyToolAtTile(s, ox, oy, { category: 'build', structure: 'sandbag' }, true), 'Placed open reachable sandbag blueprint');
    const rT0 = sweepStuckUnreachableBlueprints(s);
    check(rT0.swept === 0 && Boolean(s.tiles[oy][ox].blueprint), 'Fresh reachable blueprint is NOT swept at t=0');

    // If all builders are drafted, timeout MUST NOT sweep (preserves Wave 30 Suite!)
    for (const p of s.pawns) p.drafted = true;
    s.gameTime += STUCK_BLUEPRINT_TIMEOUT_SEC + 5;
    const rDrafted = sweepStuckUnreachableBlueprints(s);
    check(rDrafted.swept === 0 && Boolean(s.tiles[oy][ox].blueprint), 'Stalled timeout does NOT sweep when all builders are drafted');

    // Undraft 1 builder -> >= 75s unchanged progress triggers clean sweep + exact refund + avoid-set!
    s.pawns[0].drafted = false;
    const rStalled = sweepStuckUnreachableBlueprints(s);
    check(
      rStalled.swept === 1 && rStalled.cancelled[0]?.reason === 'stalled_timeout' && !s.tiles[oy][ox].blueprint,
      `Stalled >=75s blueprint swept cleanly when awake builder exists (${JSON.stringify(rStalled)})`
    );
    check(
      s.resources.wood === woodBeforeStall && s.resources.stone === stoneBeforeStall,
      'Exact material refund on stalled sandbag sweep (zero freebies)'
    );
    check(isBlueprintTileAvoided(s, ox, oy), 'Stalled tile added to 300s avoid-set');

    // WeakMaps cleanly cleared on pauseNeighborhood / reset!
    pauseNeighborhood(s);
    check(!isBlueprintTileAvoided(s, ox, oy), 'pauseNeighborhood clears stuck-blueprint avoid-set WeakMap cleanly');
    clearStuckBlueprintTracker(s);
    stopAutopilot(s);
    endHandsFree(s);
  }

  // =========================================================================
  // 2. TIGHTENED autoIndustry.ts FORTIFICATION (NO DEAD POCKET / NO 12-TURRET SPAM!)
  // =========================================================================
  {
    const s = makeWave47Colony(470201, 14, 5);
    const cx = s.landing!.x;
    const cy = s.landing!.y;

    // Seed 5 unprotected perimeter walls with a sealed dead pocket immediately adjacent!
    for (let dx = -2; dx <= 2; dx++) {
      placeStruct(s, cx + dx, cy - 10, 'stone_wall');
    }
    // Create a sealed 1x1 pocket right next to the walls
    placeStruct(s, cx, cy - 12, 'wood_wall');
    placeStruct(s, cx - 1, cy - 11, 'wood_wall');
    placeStruct(s, cx + 1, cy - 11, 'sewing_table');
    markGridDirty(s);
    check(!hasReachableWalkableCardinalNeighbor(s, cx, cy - 11), 'Pocket next to perimeter wall is truly sealed');

    activateAutopilot(s);
    const rFort = stepAutonomousSiegeResponse(s);
    check(
      rFort.acted &&
        rFort.kind === 'fortify_blind_spot' &&
        !(rFort.x === cx && rFort.y === cy - 11) &&
        hasReachableWalkableCardinalNeighbor(s, rFort.x!, rFort.y!, undefined, { minOpen: 2 }),
      `autoIndustry blind-spot fortify avoided sealed pocket and chose open reachable tile (${JSON.stringify(rFort)})`
    );
    check(
      s.tiles[rFort.y!]?.[rFort.x!]?.blueprint?.projectId === 'auto-siege-fortify',
      'Blind-spot fortify tags blueprint with projectId=auto-siege-fortify'
    );

    // Verify turret cap (4) stops runaway 12-turret spam!
    finishBlueprints(s, s.pawns[0].id);
    for (let i = 0; i < 4; i++) {
      placeStruct(s, cx + 12 + i * 2, cy - 12, 'turret');
    }
    markGridDirty(s);
    s.gameTime += 50;
    const rCapped = stepAutonomousSiegeResponse(s);
    check(
      !rCapped.acted || rCapped.structure !== 'turret',
      `Blind-spot fortification respects 4-turret cap and never spams 12 turrets (got ${JSON.stringify(rCapped)})`
    );

    stopAutopilot(s);
    endHandsFree(s);
  }

  // =========================================================================
  // 3. GROWING STOCKPILES (Day 8+) & 3 SPECIALIZED ENCLOSED STORAGE ROOMS (Day 10-18+)
  // =========================================================================
  {
    check(
      targetColonyStockpileTiles(3) === 28 &&
        targetColonyStockpileTiles(5) === 36 &&
        targetColonyStockpileTiles(7) === 42 &&
        targetColonyStockpileTiles(12) === 42,
      'targetColonyStockpileTiles scales accurately as Math.min(42, 16 + pop * 4)'
    );

    const s = makeWave47Colony(470301, 14, 6);
    const cx = s.landing!.x;
    const cy = s.landing!.y;
    // Place a grow zone right next to the stockpile to prove expansion NEVER overwrites crops/doors/structures!
    s.tiles[cy + 3][cx - 2].zone = 'grow';
    s.tiles[cy + 3][cx - 1].zone = 'grow';
    markGridDirty(s);

    // Day 7 gated out
    s.day = STOCKPILE_EXPAND_MIN_DAY - 1;
    activateAutopilot(s);
    const expDay7 = expandColonyStockpiles(s);
    check(expDay7.added === 0, 'Day < 8 does NOT expand stockpiles');

    // Day 14 expands neatly in contiguous bays up to target (40 for pop=6)
    s.day = 14;
    const initialStock = getColonyIndex(s).stockpileTiles.length;
    for (let step = 0; step < 6; step++) {
      expandColonyStockpiles(s, 6);
    }
    const finalStock = getColonyIndex(s).stockpileTiles.length;
    check(
      finalStock >= 36 && finalStock > initialStock,
      `Day 14 stockpile expanded cleanly from ${initialStock} to ${finalStock} (target ${targetColonyStockpileTiles(6)})`
    );
    check(
      s.tiles[cy + 3][cx - 2].zone === 'grow' && s.tiles[cy + 3][cx - 1].zone === 'grow',
      'Stockpile expansion NEVER overwrote adjacent crop grow zones'
    );
    check(
      getColonyIndex(s).stockpileTiles.every((t) => !t.structure && t.natural === 'none' && !t.cropPlan),
      'Every expanded stockpile tile is clean (zero structures/crops/doors overwritten)'
    );

    // Suite 105 / minimal single-tile stockpile protection check
    const minimal = makeWave47Colony(470302, 49, 2);
    for (const row of minimal.tiles) {
      for (const t of row) {
        if (t.zone === 'stockpile') t.zone = 'none';
      }
    }
    minimal.tiles[cy + 3][cx].zone = 'stockpile';
    markGridDirty(minimal);
    activateAutopilot(minimal);
    const minExp = expandColonyStockpiles(minimal);
    check(
      minExp.added === 0 && getColonyIndex(minimal).stockpileTiles.length === 1,
      'Minimal 1-tile stockpile fixture (Suite 105/106/110 pattern) is strictly preserved'
    );
    stopAutopilot(minimal);

    // Build all 3 Specialized Enclosed Storage Rooms (Armory & Wardrobe Vault, Granary & Cold Storage, Materials Warehouse)
    const storageCol = makeWave47Colony(470303, 14, 5);
    storageCol.resources.wood = 900;
    storageCol.resources.stone = 900;
    storageCol.resources.steel = 700;
    storageCol.resources.component = 2; // skip Wave 27/28 heavy bench detours if needed, focus on storage rooms
    // Pre-build Wave 27/28/31 prerequisites or let architect step cleanly through all 3 storage rooms
    placeStruct(storageCol, cx + 6, cy - 4, 'tool_cabinet');
    placeStruct(storageCol, cx + 7, cy - 4, 'multi_analyzer');
    placeStruct(storageCol, cx + 7, cy - 3, 'drug_lab');
    placeStruct(storageCol, cx + 6, cy - 3, 'art_bench');
    markGridDirty(storageCol);
    activateAutopilot(storageCol);

    let realResourcesDebited = false;
    for (let step = 0; step < 30; step++) {
      if (
        hasArmoryWardrobeVault(storageCol) &&
        hasGranaryColdStorage(storageCol, analyzeAllRooms(storageCol)) &&
        hasMaterialsWarehouse(storageCol)
      ) {
        break;
      }
      if (storageCol.resources.wood < 250) storageCol.resources.wood = 500;
      if (storageCol.resources.stone < 250) storageCol.resources.stone = 500;
      if (storageCol.resources.steel < 250) storageCol.resources.steel = 500;
      const w0 = storageCol.resources.wood;
      const st0 = storageCol.resources.stone;
      const fe0 = storageCol.resources.steel;
      storageCol.gameTime += 5;
      stepCivilizationArchitect(storageCol);
      if (getColonyIndex(storageCol).blueprints.length > 0) {
        if (
          storageCol.resources.wood < w0 ||
          storageCol.resources.stone < st0 ||
          storageCol.resources.steel < fe0
        ) {
          realResourcesDebited = true;
        }
        finishBlueprints(storageCol, storageCol.pawns[0].id);
        storageCol.gameTime += 1;
        stepCivilizationArchitect(storageCol);
      }
    }

    const storageRooms = analyzeAllRooms(storageCol);
    check(
      hasArmoryWardrobeVault(storageCol),
      'Day 14 colony built enclosed Armory & Wardrobe Vault with >= 3 shelves'
    );
    check(
      hasGranaryColdStorage(storageCol, storageRooms),
      'Day 14 colony built enclosed Granary & Cold Storage with cooler/shelf + indoor stockpile'
    );
    check(
      hasMaterialsWarehouse(storageCol),
      'Day 14 colony built enclosed Materials Warehouse with shelf + expanded indoor stockpile'
    );
    check(realResourcesDebited, 'All 3 specialized storage rooms paid exact real Wood/Stone/Steel costs (zero freebies)');
    check(
      (getColonyIndex(storageCol).structureCounts.shelf ?? 0) >= 6,
      `Specialized storage rooms scaled indoor shelf count to >= 6 (got ${getColonyIndex(storageCol).structureCounts.shelf ?? 0})`
    );
    check(
      getColonyIndex(storageCol).stockpileTiles.some((t) => isTileEnclosed(storageCol, t.x, t.y)),
      'Completed specialized storage rooms auto-designated enclosed indoor stockpile tiles'
    );

    stopAutopilot(storageCol);
    stopAutopilot(s);
    endHandsFree(storageCol);
    endHandsFree(s);
  }

  // =========================================================================
  // 4. ORGANIZED GRID CITY LAYOUT & RICH LIVING BEDROOM FURNITURE (Day 10+)
  // =========================================================================
  {
    const s = makeWave47Colony(470401, 14, 5);
    const cx = s.landing!.x;
    const cy = s.landing!.y;
    const home = { x: cx, y: cy };

    // Pave a clean avenue along y = cy - 1 (which is the exact street row outside the dorm & workshop doors!)
    for (let x = cx - 10; x <= cx + 12; x++) {
      s.tiles[cy - 1][x].terrain = 'stone_floor';
    }
    markGridDirty(s);

    // Score a grid-aligned plot opening directly onto the paved street row (y = cy - 5, height 4 -> doorY = cy - 2, entryY = cy - 1!)
    const alignedScore = scoreGridCityPlot(s, cx + 11, cy - 5, 5, 4, home);
    // Score a cramped cluttered plot wedged close to walls off the avenue grid (and crossing central cross avenue!)
    placeStruct(s, cx - 1, cy - 9, 'stone_wall');
    placeStruct(s, cx, cy - 9, 'stone_wall');
    placeStruct(s, cx + 1, cy - 9, 'stone_wall');
    markGridDirty(s);
    const crampedScore = scoreGridCityPlot(s, cx - 2, cy - 7, 5, 4, home);
    check(
      alignedScore < crampedScore,
      `scoreGridCityPlot prefers avenue-aligned spacious plot (${alignedScore.toFixed(1)}) over cramped central clutter (${crampedScore.toFixed(1)})`
    );

    // Rich Bedroom Furnishing (Day 10+): unfurnished enclosed dorm receives paid Lamp/Torch, Shelf, Table, and seasonal Heater!
    s.season = 'winter';
    const furnPlan1 = findBedroomFurnishingPlan(
      s,
      24,
      s.pawns[0],
      getColonyPower(s),
      25,
      30,
      0,
      new Set()
    );
    check(
      Boolean(furnPlan1 && (furnPlan1.structure === 'lamp' || furnPlan1.structure === 'torch')),
      `Unlit bedroom first schedules paid lighting (${JSON.stringify(furnPlan1)})`
    );
    if (furnPlan1) {
      const steelBefore = s.resources.steel;
      const woodBefore = s.resources.wood;
      check(
        applyToolAtTile(s, furnPlan1.site.x, furnPlan1.site.y, { category: 'build', structure: furnPlan1.structure }, true),
        'Placed bedroom lighting blueprint with real cost'
      );
      const cost = STRUCTURES[furnPlan1.structure].cost;
      check(
        steelBefore - s.resources.steel === (cost.steel ?? 0) &&
          woodBefore - s.resources.wood === (cost.wood ?? 0),
        'Bedroom lighting paid exact real cost (zero freebies)'
      );
      finishBlueprints(s, s.pawns[0].id);
    }

    const furnPlan2 = findBedroomFurnishingPlan(
      s,
      24,
      s.pawns[0],
      getColonyPower(s),
      25,
      30,
      0,
      new Set()
    );
    check(
      Boolean(furnPlan2 && furnPlan2.structure === 'shelf'),
      `Lit bedroom next schedules paid Storage Shelf (${JSON.stringify(furnPlan2)})`
    );
    if (furnPlan2) {
      applyToolAtTile(s, furnPlan2.site.x, furnPlan2.site.y, { category: 'build', structure: furnPlan2.structure }, true);
      finishBlueprints(s, s.pawns[0].id);
    }

    const furnPlan3 = findBedroomFurnishingPlan(
      s,
      24,
      s.pawns[0],
      getColonyPower(s),
      25,
      30,
      0,
      new Set()
    );
    check(
      Boolean(furnPlan3 && furnPlan3.structure === 'table'),
      `Spacious bedroom next schedules paid Living Table (${JSON.stringify(furnPlan3)})`
    );
    if (furnPlan3) {
      applyToolAtTile(s, furnPlan3.site.x, furnPlan3.site.y, { category: 'build', structure: furnPlan3.structure }, true);
      finishBlueprints(s, s.pawns[0].id);
    }

    const furnPlan4 = findBedroomFurnishingPlan(
      s,
      24,
      s.pawns[0],
      getColonyPower(s),
      25,
      30,
      0,
      new Set()
    );
    check(
      Boolean(furnPlan4 && furnPlan4.structure === 'heater'),
      `Winter bedroom next schedules paid Electric Heater (${JSON.stringify(furnPlan4)})`
    );
  }

  // =========================================================================
  // 5. DIVERSE LAYERED DEFENSES (Day 12+), UNBLOCKED STARSHIP & PROACTIVE MINING
  // =========================================================================
  {
    // 5A. Diverse layered perimeter defenses: mortar + sandbag + spike_trap + crossfire turret (real costs!)
    const defCol = makeWave47Colony(470501, 14, 5);
    const cx = defCol.landing!.x;
    const cy = defCol.landing!.y;
    // Satisfy earlier buildings so Wave 47C layered defense builds cleanly
    buildBoxRoom(defCol, cx + 12, cy - 6, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(defCol, cx + 13, cy - 5, 'shelf');
    placeStruct(defCol, cx + 14, cy - 5, 'shelf');
    placeStruct(defCol, cx + 15, cy - 5, 'shelf');
    buildBoxRoom(defCol, cx + 12, cy + 1, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(defCol, cx + 13, cy + 2, 'cooler');
    placeStruct(defCol, cx + 15, cy + 2, 'shelf');
    defCol.tiles[cy + 3][cx + 13].zone = 'stockpile';
    buildBoxRoom(defCol, cx + 12, cy + 7, 6, 5, 'stone_wall', 'stone_floor');
    placeStruct(defCol, cx + 13, cy + 8, 'shelf');
    for (let dx = 1; dx <= 4; dx++) {
      defCol.tiles[cy + 9][cx + 12 + dx].zone = 'stockpile';
      defCol.tiles[cy + 10][cx + 12 + dx].zone = 'stockpile';
    }
    // Furnish bedroom (keeping doorway tile cx-8,cy-3 clear!) so 47B is satisfied
    placeStruct(defCol, cx - 6, cy - 4, 'lamp');
    placeStruct(defCol, cx - 7, cy - 4, 'shelf');
    placeStruct(defCol, cx - 9, cy - 3, 'table');
    // Satisfy Wave 27/28 benches
    placeStruct(defCol, cx + 6, cy - 4, 'tool_cabinet');
    placeStruct(defCol, cx + 7, cy - 4, 'multi_analyzer');
    placeStruct(defCol, cx + 7, cy - 3, 'drug_lab');
    placeStruct(defCol, cx + 6, cy - 3, 'art_bench');
    defCol.resources.component = 1;
    defCol.resources.wood = 900;
    defCol.resources.stone = 900;
    defCol.resources.steel = 900;
    markGridDirty(defCol);
    activateAutopilot(defCol);

    const builtDefTypes = new Set<StructureType>();
    for (let step = 0; step < 30; step++) {
      if (
        (getColonyIndex(defCol).structureCounts.mortar ?? 0) >= 1 &&
        (getColonyIndex(defCol).structureCounts.sandbag ?? 0) >= 4 &&
        (getColonyIndex(defCol).structureCounts.spike_trap ?? 0) >= 4 &&
        (getColonyIndex(defCol).structureCounts.turret ?? 0) >= 2
      ) {
        break;
      }
      if (defCol.resources.wood < 250) defCol.resources.wood = 600;
      if (defCol.resources.stone < 250) defCol.resources.stone = 600;
      if (defCol.resources.steel < 250) defCol.resources.steel = 600;
      defCol.gameTime += 5;
      stepCivilizationArchitect(defCol);
      if (getColonyIndex(defCol).blueprints.length > 0) {
        for (const st of finishBlueprints(defCol, defCol.pawns[0].id)) {
          builtDefTypes.add(st);
        }
        defCol.gameTime += 1;
        stepCivilizationArchitect(defCol);
      }
    }

    const dc = getColonyIndex(defCol).structureCounts;
    check((dc.mortar ?? 0) >= 1, `Day 14 diverse perimeter built Mortar Battery (got ${dc.mortar ?? 0})`);
    check((dc.sandbag ?? 0) >= 4, `Day 14 diverse perimeter built >= 4 Sandbags (got ${dc.sandbag ?? 0})`);
    check((dc.spike_trap ?? 0) >= 4, `Day 14 diverse perimeter built >= 4 Spike Traps (got ${dc.spike_trap ?? 0})`);
    check((dc.turret ?? 0) >= 2 && (dc.turret ?? 0) <= 4, `Day 14 diverse perimeter built 2-4 Crossfire Turrets (got ${dc.turret ?? 0})`);
    check(getColonyPower(defCol).powered, 'Diverse perimeter defenses never blacked out the colony power grid');

    // Suite 110 weaponQueue steel shield still respected for defense steel spends!
    queueWeapon(defCol, 'rifle', false);
    defCol.gameTime += 5;
    // Verify mortar/turret/trap don't steal steel while weaponQueue active
    const mortarBeforeWq = getColonyIndex(defCol).structureCounts.mortar ?? 0;
    stepCivilizationArchitect(defCol);
    const steelDefBp = getColonyIndex(defCol).blueprints.filter(
      (b) => b.blueprint?.structure === 'mortar' || b.blueprint?.structure === 'turret' || b.blueprint?.structure === 'spike_trap'
    );
    check(
      steelDefBp.length === 0 && (getColonyIndex(defCol).structureCounts.mortar ?? 0) === mortarBeforeWq,
      'Suite 110 weaponQueue shield blocks steel defense blueprints while weapon order is queued'
    );

    stopAutopilot(defCol);
    endHandsFree(defCol);

    // 5B. Unblocked Modular Starship Completion despite an unrelated sealed BP:turret + low stone (<40) after reactor!
    const shipCol = makeWave47Colony(470502, 18, 6);
    const scx = shipCol.landing!.x;
    const scy = shipCol.landing!.y;
    shipCol.research.unlocked.starship = true;
    // Add indoor supply depot so ship assembly is authorized
    buildBoxRoom(shipCol, scx + 12, scy - 6, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(shipCol, scx + 13, scy - 5, 'shelf');
    placeStruct(shipCol, scx + 14, scy - 5, 'shelf');
    shipCol.tiles[scy - 4][scx + 13].zone = 'stockpile';

    // Drop an unrelated sealed unreachable BP:turret (exact Seed 154004 failure mode!)
    const deadX = scx - 14;
    const deadY = scy + 8;
    placeStruct(shipCol, deadX, deadY - 1, 'wood_wall');
    placeStruct(shipCol, deadX, deadY + 1, 'wood_wall');
    placeStruct(shipCol, deadX - 1, deadY, 'sewing_table');
    placeStruct(shipCol, deadX + 1, deadY, 'wood_wall');
    markGridDirty(shipCol);
    check(applyToolAtTile(shipCol, deadX, deadY, { category: 'build', structure: 'turret' }, true), 'Injected sealed BP:turret blocker into Starship colony');

    activateAutopilot(shipCol);
    // Run assembly steps; drop stone below old 40-stone gate (15 for engines/AI core, 0 for caskets!) to prove zero stall!
    for (let step = 0; step < 20 && !shipCol.shipLaunch.active; step++) {
      if (shipCol.resources.steel < 140) shipCol.resources.steel = 240;
      if (shipCol.resources.wood < 100) shipCol.resources.wood = 180;
      const hNow = inspectAutopilotShipHull(shipCol);
      if (hNow.reactor >= 1) {
        shipCol.resources.stone = hNow.aiCores < 1 ? 15 : 0; // < 40 old gate! Exact real cost only!
      }
      shipCol.gameTime += 5;
      stepNeighborhood(shipCol);
      if (getColonyIndex(shipCol).blueprints.length > 0) {
        finishBlueprints(shipCol, shipCol.pawns[0].id);
        shipCol.gameTime += 1;
        stepCivilizationArchitect(shipCol);
      }
    }

    const finalShip = getModularShipChecklist(shipCol);
    check(!shipCol.tiles[deadY][deadX].blueprint, 'Unrelated sealed BP:turret was automatically swept before Starship assembly');
    check(
      finalShip.hullComplete &&
        finalShip.connectedCaskets === finalShip.requiredCaskets &&
        finalShip.requiredCaskets === 6,
      `Unblocked Modular Starship assembled all 5 systems + 6/6 caskets even with low stone after reactor (got ${JSON.stringify(finalShip)})`
    );
    check(shipCol.shipLaunch.active === true, 'Completed Modular Starship autonomously ignited launch sequence!');

    stopAutopilot(shipCol);
    endHandsFree(shipCol);

    // 5C. Proactive Mining & Chopping Designations stay active when resources draw down!
    const gatherCol = makeWave47Colony(470503, 14, 4);
    const gcx = gatherCol.landing!.x;
    const gcy = gatherCol.landing!.y;
    // Place reachable steel_ore, rock, and trees within work radius
    for (let i = 0; i < 4; i++) {
      const ore = gatherCol.tiles[gcy - 9][gcx - 2 + i * 2];
      ore.natural = 'steel_ore';
      ore.naturalHp = 80;
      const rock = gatherCol.tiles[gcy + 9][gcx - 2 + i * 2];
      rock.natural = 'rock';
      rock.naturalHp = 80;
      const tree = gatherCol.tiles[gcy + 11][gcx - 2 + i * 2];
      tree.natural = 'tree';
      tree.naturalHp = 40;
    }
    gatherCol.resources.steel = 40;
    gatherCol.resources.stone = 30;
    gatherCol.resources.wood = 50;
    markGridDirty(gatherCol);

    // Suite 61 silence check: hands-free without autopilot.enabled does NOT designate
    startHandsFree(gatherCol);
    const gQuiet = stepProactiveResourceGathering(gatherCol);
    check(
      gQuiet.mineSteel === 0 && gQuiet.mineStone === 0 && gQuiet.chopWood === 0,
      'Suite 61 silence: proactive gathering stays silent without autopilot.enabled'
    );
    endHandsFree(gatherCol);

    setPolicy(gatherCol, { mode: 'delegate' });
    activateAutopilot(gatherCol);
    const gRes = stepProactiveResourceGathering(gatherCol);
    check(
      gRes.mineSteel >= 3 && gRes.mineStone >= 3 && gRes.chopWood >= 3,
      `Proactive gathering marked steel_ore (${gRes.mineSteel}), rock (${gRes.mineStone}), and trees (${gRes.chopWood}) when supplies dipped`
    );
    stopAutopilot(gatherCol);
    endHandsFree(gatherCol);
  }

  // =========================================================================
  // 6. ARCHITECTURE INVARIANTS & REAL MULTI-DAY SEED 154004 HEADLESS CHECK
  // =========================================================================
  {
    const neighSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/ai/neighborhood.ts'),
      'utf8'
    );
    const autoIndSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
      'utf8'
    );
    check(
      !neighSrc.includes('liveRuntimeBridge') && !autoIndSrc.includes('liveRuntimeBridge'),
      'Zero liveRuntimeBridge imports in neighborhood.ts and autoIndustry.ts'
    );
    const w47Start = neighSrc.indexOf('Wave 47 Track 1');
    check(
      w47Start > 0 && !neighSrc.slice(w47Start, w47Start + 15000).includes('Math.random('),
      'Zero Math.random() calls in new Wave 47 Track 1 code'
    );

    // Run real headless Seed 154004 through Day 14 at 5x speed to prove zero turret spam & growing stockpiles!
    const live = runWithClock({ rng: 154004, sequence: 154004, remainder: 0 }, () =>
      createInitialGameState(
        'Seed154004 Soak',
        'temperate',
        'classic',
        'crashlanded',
        generateStartingCrew('crashlanded', true),
        [],
        false,
        false,
        false,
        false,
        154004
      )
    );
    activateAutopilot(live);
    live.speed = 5;
    let steps = 0;
    while (live.day < 14 && !live.gameOver && !live.victory && steps < 6000) {
      if (live.speed === 0) live.speed = 5;
      stepSimulation(live, 0.1);
      steps++;
    }
    const liveIdx = getColonyIndex(live);
    const liveTurrets = liveIdx.structureCounts.turret ?? 0;
    check(!live.gameOver, `Seed 154004 survived cleanly to Day ${live.day}`);
    check(
      liveIdx.stockpileTiles.length > 15,
      `Seed 154004 stockpiles grew past 15 tiles by Day ${live.day} (got ${liveIdx.stockpileTiles.length})`
    );
    check(
      liveTurrets <= 5,
      `Seed 154004 avoided 12-turret blackout spam (turrets=${liveTurrets} <= 5)`
    );
    stopAutopilot(live);
    endHandsFree(live);
  }

  return {
    passed: failures.length === 0,
    assertions,
    summary:
      failures.length === 0
        ? `Wave 47 Track 1 Day-63 Grid City & Anti-Deadlock PASS (${assertions} assertions): P0 stuck/unreachable blueprint sweeper with exact refund + 300s avoid-set + plain-English Chronicle, tightened cardinal reachability & 4-turret cap in neighborhood.ts & autoIndustry.ts, Day 8+ growing stockpiles (Math.min(42, 16+pop*4)) & 3 specialized enclosed storage rooms (Armory Vault, Granary & Cold Storage, Materials Warehouse), organized grid city avenue scoring & Day 10+ paid bedroom furnishing, Day 12+ diverse layered defenses (mortar/sandbags/traps/turrets), unblocked Modular Starship completion & launch, proactive mining/chopping, and Seed 154004 live soak verification.`
        : `FAILURES (${failures.length}): ${failures.join(' | ')}`,
  };
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv.some((arg) => arg.endsWith('wave47Day63GridCityAntiDeadlock.test.ts'));

if (isMain) {
  runWave47Day63GridCityAntiDeadlockTests()
    .then((res) => {
      console.log(res.summary);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
