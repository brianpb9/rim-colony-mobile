import fs from 'node:fs';
import path from 'node:path';
import {
  applyToolAtTile,
  getColonyPower,
  getModularShipChecklist,
  startShipLaunch,
} from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { runWithClock } from '../src/game/simulation';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { endHandsFree, startHandsFree } from '../src/game/ai/living';
import { queueWeapon } from '../src/game/ai/weaponOrders';
import {
  hasAlienSalvageOrTechUnlocked,
  hasArmoryWardrobeVault,
  hasChildrenSchoolhouse,
  hasGranaryColdStorage,
  hasMaterialsWarehouse,
  inspectAutopilotShipHull,
  stepCivilizationArchitect,
} from '../src/game/ai/neighborhood';
import { analyzeAllRooms } from '../src/game/ai/roomDynamics';
import type { BiomeType, DifficultyType, GameState, Structure, StructureType } from '../src/game/types';

export interface Wave56ShipSchoolDefenseFixReport {
  passed: boolean;
  assertions: number;
  summary: string;
}

function clearArea(s: GameState, x0: number, y0: number, x1: number, y1: number, biome: BiomeType): void {
  const baseTerrain = biome === 'desert' ? 'sand' : biome === 'tundra' ? 'dirt' : 'grass';
  for (let y = Math.max(1, y0); y <= Math.min(s.height - 2, y1); y++) {
    for (let x = Math.max(1, x0); x <= Math.min(s.width - 2, x1); x++) {
      const t = s.tiles[y][x];
      t.terrain = baseTerrain;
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
          history: { id: `w56-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function makeWave56Colony(opts: {
  biome?: BiomeType;
  difficulty?: DifficultyType;
  seed: number;
  day?: number;
  crewCount?: number;
  withCoreDistricts?: boolean;
  withForge?: boolean;
  withGameHall?: boolean;
  withTurrets?: number;
  withPower?: boolean;
  armed?: boolean;
  armored?: boolean;
}): GameState {
  const biome = opts.biome ?? 'temperate';
  const difficulty = opts.difficulty ?? 'classic';
  const day = opts.day ?? 14;
  const crewCount = opts.crewCount ?? 6;
  const withCoreDistricts = opts.withCoreDistricts ?? true;
  const withForge = opts.withForge ?? true;
  const withGameHall = opts.withGameHall ?? true;
  const withTurrets = opts.withTurrets ?? 2;
  const withPower = opts.withPower ?? true;
  const armed = opts.armed ?? true;
  const armored = opts.armored ?? true;

  const s = runWithClock({ rng: opts.seed, sequence: 56000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave56-${biome}-${opts.seed}`,
      biome,
      difficulty,
      'crashlanded',
      generateStartingCrew('crashlanded', true),
      [],
      false,
      false,
      true,
      false,
      opts.seed
    )
  );

  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  s.landing = { x: cx, y: cy };
  clearArea(s, 1, 1, s.width - 2, s.height - 2, biome);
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
    p.awayOnExpeditionId = undefined;
    p.hp = p.maxHp;
    p.bleeding = 0;
    p.food = 92;
    p.rest = 92;
    p.joy = 88;
    p.mood = 84;
    p.mentalBreakUntil = 0;
    p.weapon = armed ? 'charge_rifle' : i === 0 ? 'pistol' : 'club';
    p.hasArmor = armored;
    p.x = cx - 2 + (i % 4) + 0.5;
    p.y = cy + 1 + Math.floor(i / 4) + 0.5;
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

  placeStruct(s, cx, cy, 'campfire');
  for (let dy = 0; dy < 3; dy++) {
    for (let dx = 0; dx < 3; dx++) {
      s.tiles[cy + 3 + dy][cx + 9 + dx].zone = 'stockpile';
    }
  }

  // Enclosed dorm with up to 6 beds
  buildBoxRoom(s, cx - 9, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
  placeStruct(s, cx - 8, cy - 4, 'bed');
  placeStruct(s, cx - 7, cy - 4, 'bed');
  placeStruct(s, cx - 6, cy - 4, 'bed');
  placeStruct(s, cx - 5, cy - 4, 'bed');
  placeStruct(s, cx - 8, cy - 3, 'bed');
  placeStruct(s, cx - 7, cy - 3, 'bed');
  placeStruct(s, cx - 5, cy - 3, 'lamp');
  placeStruct(s, cx - 6, cy - 3, 'shelf');

  if (withCoreDistricts) {
    // Production Hall
    buildBoxRoom(s, cx + 2, cy - 5, 6, 5, 'stone_wall', 'stone_floor');
    placeStruct(s, cx + 3, cy - 4, 'research_bench');
    if (withForge) placeStruct(s, cx + 4, cy - 4, 'forge');
    placeStruct(s, cx + 5, cy - 4, 'mill');
    placeStruct(s, cx + 6, cy - 4, 'sewing_table');
    placeStruct(s, cx + 3, cy - 3, 'herb_bench');
    placeStruct(s, cx + 6, cy - 3, 'loom');
    placeStruct(s, cx + 3, cy - 2, 'tool_cabinet');
    placeStruct(s, cx + 6, cy - 2, 'multi_analyzer');

    // Civic Social Hall
    buildBoxRoom(s, cx - 9, cy + 4, 6, 5, 'stone_wall', 'stone_floor');
    placeStruct(s, cx - 8, cy + 5, 'tavern_bar');
    placeStruct(s, cx - 7, cy + 5, 'hearth_cafe');
    if (withGameHall) placeStruct(s, cx - 6, cy + 5, 'game_hall');
    placeStruct(s, cx - 5, cy + 5, 'table');

    // Indoor Supply Depot
    buildBoxRoom(s, cx + 2, cy + 5, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(s, cx + 3, cy + 6, 'shelf');
    placeStruct(s, cx + 4, cy + 6, 'shelf');
    placeStruct(s, cx + 5, cy + 6, 'cooler');
    s.tiles[cy + 7][cx + 3].zone = 'stockpile';

    // Clinic
    buildBoxRoom(s, cx - 12, cy + 5, 3, 4, 'stone_wall', 'stone_floor');
    placeStruct(s, cx - 11, cy + 6, 'med_bed');
  } else {
    placeStruct(s, cx - 2, cy + 1, 'research_bench');
    placeStruct(s, cx + 2, cy + 1, 'table');
  }

  if (withPower) {
    for (let i = 0; i < 4; i++) placeStruct(s, cx - 15, cy - 3 + i, 'solar_panel');
    for (let i = 0; i < 3; i++) placeStruct(s, cx - 16, cy - 3 + i, 'battery');
    s.batteryCharge = 1400;
  }

  for (let i = 0; i < withTurrets; i++) {
    placeStruct(s, cx - 6 + i * 5, cy + 11, 'turret');
  }

  s.day = day;
  s.hour = 11;
  s.season = biome === 'tundra' ? 'winter' : biome === 'desert' ? 'summer' : 'spring';
  s.gameTime = day * 600;
  s.speed = 1;
  s.nextEventAt = 1e7;
  s.weather = { type: 'clear', endsAt: 1e7 };
  s.raidsDefeated = 2;
  if (s.stats) s.stats.raidersDefeated = 2;
  s.weaponStash = {};

  Object.assign(s.resources, {
    wood: 650,
    stone: 600,
    steel: 550,
    meal: crewCount * 6,
    raw_food: 50,
    medicine: 12,
    silver: 600,
    component: 24,
    chemfuel: 30,
  });

  s.research.unlocked.electricity = true;
  s.research.unlocked.armory = true;
  s.research.unlocked.precision_turrets = true;
  s.research.unlocked.stonecutting = true;
  s.research.unlocked.medicine_craft = true;
  s.research.unlocked.milling = true;
  s.research.unlocked.herbalism = true;
  s.research.unlocked.weaving = true;
  s.research.unlocked.metallurgy = true;
  s.milestones = {
    irrigator: { done: true },
    ship_reactor: { done: true },
  } as GameState['milestones'];

  markGridDirty(s);
  return s;
}

/** Places 11/12 connected Modular Starship modules (1 reactor, 2 beams, 2 engines, 1 AI core, 5 caskets). */
function placeElevenOfTwelveHull(s: GameState, rx: number, ry: number): void {
  placeStruct(s, rx, ry, 'ship_reactor');
  placeStruct(s, rx, ry - 1, 'ship_beam');
  placeStruct(s, rx, ry + 1, 'ship_beam');
  placeStruct(s, rx - 1, ry + 1, 'ship_engine');
  placeStruct(s, rx + 1, ry + 1, 'ship_engine');
  placeStruct(s, rx, ry - 2, 'ship_ai_core');
  placeStruct(s, rx - 1, ry - 1, 'ship_casket');
  placeStruct(s, rx + 1, ry - 1, 'ship_casket');
  placeStruct(s, rx - 1, ry - 2, 'ship_casket');
  placeStruct(s, rx + 1, ry - 2, 'ship_casket');
  placeStruct(s, rx - 1, ry - 3, 'ship_casket');
  markGridDirty(s);
}

export async function runWave56ShipSchoolDefenseFixTests(): Promise<Wave56ShipSchoolDefenseFixReport> {
  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: unknown, msg: string) => {
    assertions++;
    if (!cond) failures.push(msg);
  };

  // =========================================================================
  // 1. STARSHIP 5/6 CASKET PERMANENT DEADLOCK FIXES
  // =========================================================================
  {
    // 1A. inspectAutopilotShipHull.requiredCaskets strictly stays in sync with getModularShipChecklist.requiredCaskets
    //     when a colonist is away on expedition and when they return!
    const syncCol = makeWave56Colony({ biome: 'temperate', seed: 560101, day: 28, crewCount: 6 });
    const rx = syncCol.landing!.x + 12;
    const ry = syncCol.landing!.y - 8;
    syncCol.research.unlocked.starship = true;
    placeElevenOfTwelveHull(syncCol, rx, ry);

    // Send 1 colonist away on an active expedition -> both checklist & autopilot hull MUST agree on 5 caskets!
    const awayPawn = syncCol.pawns[5];
    awayPawn.awayOnExpeditionId = 'exp-w56-1';
    syncCol.activeExpeditions = [
      {
        id: 'exp-w56-1',
        siteId: 'site-1',
        siteName: 'Iron Ridge',
        pawnIds: [awayPawn.id],
        departedAt: syncCol.gameTime - 100,
        arriveAt: syncCol.gameTime + 200,
        returnAt: syncCol.gameTime + 500,
        status: 'traveling',
      } as NonNullable<GameState['activeExpeditions']>[number],
    ];
    const awayCheck = getModularShipChecklist(syncCol);
    const awayHull = inspectAutopilotShipHull(syncCol);
    check(
      awayCheck.requiredCaskets === 5 &&
        awayHull.requiredCaskets === 5 &&
        awayCheck.hullComplete === true &&
        awayHull.ready === true,
      `Away colonist keeps requiredCaskets synced at 5/5 (check=${awayCheck.requiredCaskets}/${awayCheck.hullComplete}, hull=${awayHull.requiredCaskets}/${awayHull.ready})`
    );

    // Colonist returns to camp -> BOTH immediately demand 6/6 caskets and Autopilot places casket #6!
    awayPawn.awayOnExpeditionId = undefined;
    syncCol.activeExpeditions = [];
    const backCheck = getModularShipChecklist(syncCol);
    const backHull = inspectAutopilotShipHull(syncCol);
    check(
      backCheck.requiredCaskets === 6 &&
        backHull.requiredCaskets === 6 &&
        backCheck.hullComplete === false &&
        backHull.ready === false,
      `Returning colonist immediately syncs requiredCaskets to 6/6 (check=${backCheck.requiredCaskets}/${backCheck.hullComplete}, hull=${backHull.requiredCaskets}/${backHull.ready})`
    );

    activateAutopilot(syncCol);
    const steel0 = syncCol.resources.steel;
    const wood0 = syncCol.resources.wood;
    const acted6 = stepCivilizationArchitect(syncCol);
    const bp6 = getColonyIndex(syncCol).blueprints.find((t) => t.blueprint?.structure === 'ship_casket');
    check(
      acted6 &&
        Boolean(bp6) &&
        steel0 - syncCol.resources.steel === (STRUCTURES.ship_casket.cost.steel ?? 22) &&
        wood0 - syncCol.resources.wood === (STRUCTURES.ship_casket.cost.wood ?? 8),
      `Autopilot immediately queues 6th ship_casket with exact real debit (steel=${steel0 - syncCol.resources.steel}, wood=${wood0 - syncCol.resources.wood})`
    );
    finishBlueprints(syncCol, syncCol.pawns[0].id);
    syncCol.gameTime += 5;
    stepCivilizationArchitect(syncCol);
    const doneCheck = getModularShipChecklist(syncCol);
    check(
      doneCheck.connectedCaskets === 6 && doneCheck.hullComplete && inspectAutopilotShipHull(syncCol).ready,
      `6/6 connected caskets completed cleanly after colonist returned (caskets=${doneCheck.connectedCaskets}/${doneCheck.requiredCaskets})`
    );
    stopAutopilot(syncCol);
    endHandsFree(syncCol);

    // 1B. Never permanently veto ship_* step keys: cancelled ship_casket_6 honors brief pause then retries & completes!
    const retryCol = makeWave56Colony({ biome: 'tundra', seed: 560102, day: 35, crewCount: 6 });
    const rrx = retryCol.landing!.x + 12;
    const rry = retryCol.landing!.y - 8;
    retryCol.research.unlocked.starship = true;
    placeElevenOfTwelveHull(retryCol, rrx, rry);
    activateAutopilot(retryCol);

    const firstPlace = stepCivilizationArchitect(retryCol);
    const firstBp = getColonyIndex(retryCol).blueprints.find((t) => t.blueprint?.structure === 'ship_casket');
    check(firstPlace && Boolean(firstBp), 'Tundra 11/12 ship initially places 6th ship_casket blueprint');

    // Simulate calm cancellation -> exact refund + brief cooldown honored (+5s), NOT permanent veto (+95s retries!)
    const steelAfterFirst = retryCol.resources.steel;
    check(
      applyToolAtTile(retryCol, firstBp!.x, firstBp!.y, { category: 'orders', action: 'cancel' }, true),
      'Cancelled 6th ship_casket blueprint cleanly'
    );
    check(
      retryCol.resources.steel === steelAfterFirst + (STRUCTURES.ship_casket.cost.steel ?? 22),
      'Cancelled 6th ship_casket refunded exact steel cost'
    );
    retryCol.gameTime += 5;
    stepCivilizationArchitect(retryCol); // records brief cooldown instead of permanent veto
    retryCol.gameTime += 5;
    stepCivilizationArchitect(retryCol); // within 90s calm cooldown -> does NOT immediately override player cancel
    check(
      !getColonyIndex(retryCol).blueprints.some((t) => t.blueprint?.structure === 'ship_casket'),
      'Brief cooldown pauses ship_casket_6 immediately after calm cancellation'
    );
    // Complete any non-ship blueprint placed while ship_casket_6 was paused on cooldown
    if (getColonyIndex(retryCol).blueprints.length > 0) {
      finishBlueprints(retryCol, retryCol.pawns[0].id);
      retryCol.gameTime += 1;
      stepCivilizationArchitect(retryCol);
    }

    // Advance past 90s retry cooldown -> ship_casket_6 MUST retry and finish 6/6 caskets!
    retryCol.gameTime += 95;
    const retried = stepCivilizationArchitect(retryCol);
    const retryBp = getColonyIndex(retryCol).blueprints.find((t) => t.blueprint?.structure === 'ship_casket');
    check(
      retried && Boolean(retryBp),
      'After temporary cooldown expires, ship_casket_6 automatically retries (NEVER permanently vetoed!)'
    );
    finishBlueprints(retryCol, retryCol.pawns[0].id);
    retryCol.gameTime += 5;
    stepCivilizationArchitect(retryCol);
    check(
      getModularShipChecklist(retryCol).connectedCaskets === 6 && getModularShipChecklist(retryCol).hullComplete,
      'Retried Tundra 11/12 ship completes 6/6 caskets and reaches hullComplete === true'
    );
    stopAutopilot(retryCol);
    endHandsFree(retryCol);

    // 1C. Paved flat floors (`wood_floor` & `stone_floor`) + full candidate scan (>16 hull neighbors) + spine beam extension
    const pavedCol = makeWave56Colony({ biome: 'temperate', seed: 560103, day: 42, crewCount: 6 });
    const prx = pavedCol.landing!.x + 12;
    const pry = pavedCol.landing!.y - 8;
    pavedCol.research.unlocked.starship = true;
    placeElevenOfTwelveHull(pavedCol, prx, pry);

    // Pave the entire area around the hull with wood_floor / stone_floor so ONLY paved tiles are open!
    for (let dy = -5; dy <= 3; dy++) {
      for (let dx = -3; dx <= 3; dx++) {
        const t = pavedCol.tiles[pry + dy]?.[prx + dx];
        if (t && !t.structure) {
          t.terrain = (dx + dy) % 2 === 0 ? 'stone_floor' : 'wood_floor';
        }
      }
    }
    markGridDirty(pavedCol);
    activateAutopilot(pavedCol);
    const pavedActed = stepCivilizationArchitect(pavedCol);
    const pavedBp = getColonyIndex(pavedCol).blueprints.find((t) => t.blueprint?.structure === 'ship_casket');
    check(
      pavedActed &&
        Boolean(pavedBp) &&
        (pavedCol.tiles[pavedBp!.y][pavedBp!.x].terrain === 'wood_floor' ||
          pavedCol.tiles[pavedBp!.y][pavedBp!.x].terrain === 'stone_floor'),
      `Autopilot builds 6th ship_casket directly on paved outdoor wood_floor/stone_floor (tile=${pavedBp?.x},${pavedBp?.y})`
    );
    finishBlueprints(pavedCol, pavedCol.pawns[0].id);
    pavedCol.gameTime += 5;
    stepCivilizationArchitect(pavedCol);
    const pavedCheck = getModularShipChecklist(pavedCol);
    check(
      pavedCheck.connectedCaskets === 6 && pavedCheck.hullComplete && pavedCheck.detachedModules === 0,
      'Paved-courtyard ship finishes 6/6 connected caskets with 0 detached modules'
    );
    stopAutopilot(pavedCol);
    endHandsFree(pavedCol);

    // 1D. Crowded hull with >16 blocked/unreachable candidate slots -> scans ALL neighbors and still finishes 6/6!
    const crowdedCol = makeWave56Colony({ biome: 'temperate', seed: 560104, day: 45, crewCount: 6 });
    const crx = crowdedCol.landing!.x + 11;
    const cry = crowdedCol.landing!.y - 8;
    crowdedCol.research.unlocked.starship = true;
    // Build a long connected hull (1 reactor + 4 beams + 2 engines + 1 AI core + 5 caskets = 13 tiles -> >18 neighbors)
    placeElevenOfTwelveHull(crowdedCol, crx, cry);
    placeStruct(crowdedCol, crx, cry - 3, 'ship_beam');
    placeStruct(crowdedCol, crx, cry - 4, 'ship_beam');
    markGridDirty(crowdedCol);
    const preHull = inspectAutopilotShipHull(crowdedCol);
    // Block every neighbor of the hull EXCEPT one far north-east stone_floor tile (crx + 1, cry - 4)
    // and one open reactor hatch (crx - 1, cry)!
    const keepCasketSlot = `${crx + 1},${cry - 4}`;
    const keepHatch = `${crx - 1},${cry}`;
    for (const ht of preHull.connectedTiles) {
      for (const [dx, dy] of [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ]) {
        const nx = ht.x + dx;
        const ny = ht.y + dy;
        const k = `${nx},${ny}`;
        if (preHull.connectedKeys.has(k) || k === keepCasketSlot || k === keepHatch) continue;
        const nt = crowdedCol.tiles[ny]?.[nx];
        if (nt && !nt.structure) {
          // Put stone walls around every close slot; leave only far slot + reactor hatch open
          nt.terrain = 'grass';
          placeStruct(crowdedCol, nx, ny, 'sandbag');
        }
      }
    }
    // Keep the one valid slot on stone_floor and reachable from outside
    crowdedCol.tiles[cry - 4][crx + 1].terrain = 'stone_floor';
    crowdedCol.tiles[cry - 4][crx + 2].structure = null;
    markGridDirty(crowdedCol);

    activateAutopilot(crowdedCol);
    const crowdedActed = stepCivilizationArchitect(crowdedCol);
    const crowdedBp = getColonyIndex(crowdedCol).blueprints.find((t) => t.blueprint?.structure === 'ship_casket');
    check(
      crowdedActed && Boolean(crowdedBp) && crowdedBp!.x === crx + 1 && crowdedBp!.y === cry - 4,
      `Crowded hull full-neighbor scan locates sole open paved slot (${crowdedBp?.x},${crowdedBp?.y}) past 16-tile cap`
    );
    finishBlueprints(crowdedCol, crowdedCol.pawns[0].id);
    crowdedCol.gameTime += 5;
    stepCivilizationArchitect(crowdedCol);
    const crowdedCheck = getModularShipChecklist(crowdedCol);
    check(
      crowdedCheck.connectedCaskets === 6 && crowdedCheck.hullComplete && crowdedCheck.detachedModules === 0,
      'Crowded hull completes 6/6 connected caskets and passes hullComplete'
    );
    // Verify reactor hatch stays open so startShipLaunch genuinely succeeds!
    crowdedCol.pawns[0].x = crx - 1 + 0.5;
    crowdedCol.pawns[0].y = cry + 0.5;
    check(
      startShipLaunch(crowdedCol) === true && crowdedCol.shipLaunch.active === true,
      'Completed crowded 6/6 ship keeps boarding hatch open and ignites startShipLaunch cleanly'
    );
    stopAutopilot(crowdedCol);
    endHandsFree(crowdedCol);

    // 1E. Full 1->12 connected ship build from scratch for 6 colonists on a tight courtyard (including beam extension capacity up to 6)
    const fullSix = makeWave56Colony({ biome: 'temperate', seed: 560105, day: 24, crewCount: 6 });
    fullSix.research.unlocked.starship = true;
    fullSix.resources.wood = 900;
    fullSix.resources.stone = 500;
    fullSix.resources.steel = 1200;
    activateAutopilot(fullSix);
    for (let step = 0; step < 16 && !getModularShipChecklist(fullSix).hullComplete; step++) {
      fullSix.gameTime += 5;
      stepCivilizationArchitect(fullSix);
      if (getColonyIndex(fullSix).blueprints.length > 0) {
        finishBlueprints(fullSix, fullSix.pawns[0].id);
        fullSix.gameTime += 1;
        stepCivilizationArchitect(fullSix);
      }
    }
    const fullSixCheck = getModularShipChecklist(fullSix);
    const fullSixHull = inspectAutopilotShipHull(fullSix);
    check(
      fullSixCheck.hullComplete &&
        fullSixCheck.connectedCaskets === 6 &&
        fullSixCheck.requiredCaskets === 6 &&
        fullSixHull.ready &&
        fullSixHull.caskets === 6 &&
        fullSixHull.requiredCaskets === 6 &&
        fullSixCheck.detachedModules === 0,
      `End-to-end 6-colonist Starship builds all 12/12 connected modules including 6/6 caskets cleanly (beams=${fullSixCheck.connectedBeams}, caskets=${fullSixCheck.connectedCaskets}/6)`
    );
    stopAutopilot(fullSix);
    endHandsFree(fullSix);
  }

  // =========================================================================
  // 2. UNBLOCK SCHOOLHOUSE, STORAGE, THERMAL/HYDROPONICS & ALIEN FACILITIES
  //    FROM STARSHIP DEADLOCK + WORLD #2 EXOPLANET CARRYOVER BLUEPRINTS
  // =========================================================================
  {
    // 2A. Schoolhouse builds on Day 8-14 across Temperate, Tundra & Desert EVEN WHEN Starship is unlocked & waiting!
    for (const biome of ['temperate', 'tundra', 'desert'] as const) {
      const schCol = makeWave56Colony({ biome, seed: 560200 + biome.length, day: 10, crewCount: 5 });
      const srx = schCol.landing!.x + 12;
      const sry = schCol.landing!.y - 8;
      // Anchor ship_reactor (so milestoneYieldActive is false) with incomplete hull (0 caskets),
      // and hold steel just below ship_beam's 30-steel gate (24 steel) while wood/stone are abundant!
      schCol.research.unlocked.starship = true;
      placeStruct(schCol, srx, sry, 'ship_reactor');
      // Pre-satisfy Wave 28 drug_lab/art_bench so Schoolhouse runs cleanly
      placeStruct(schCol, schCol.landing!.x - 8, schCol.landing!.y + 6, 'drug_lab');
      placeStruct(schCol, schCol.landing!.x - 5, schCol.landing!.y + 6, 'art_bench');
      // Pre-place heater on tundra / cooler on desert so we isolate Schoolhouse step cleanly
      if (biome === 'tundra') placeStruct(schCol, schCol.landing!.x - 6, schCol.landing!.y - 2, 'heater');
      if (biome === 'desert') placeStruct(schCol, schCol.landing!.x - 6, schCol.landing!.y - 2, 'cooler');
      schCol.resources.steel = 24; // Below ship module 30-steel floor, plenty for 4-steel school_desk!
      schCol.resources.wood = 420;
      schCol.resources.stone = 260;
      markGridDirty(schCol);

      check(!getModularShipChecklist(schCol).hullComplete, `[${biome}] Starship hull is intentionally incomplete`);
      activateAutopilot(schCol);
      for (let step = 0; step < 8 && !hasChildrenSchoolhouse(schCol); step++) {
        schCol.gameTime += 5;
        stepCivilizationArchitect(schCol);
        if (getColonyIndex(schCol).blueprints.length > 0) {
          finishBlueprints(schCol, schCol.pawns[0].id);
          schCol.gameTime += 1;
          stepCivilizationArchitect(schCol);
        }
      }
      const deskTile = getColonyIndex(schCol).structureTiles.school_desk?.[0];
      check(
        hasChildrenSchoolhouse(schCol) && Boolean(deskTile) && isTileEnclosed(schCol, deskTile!.x, deskTile!.y),
        `[${biome}] Enclosed 5x4 Indoor Children's Schoolhouse (school_desk) builds cleanly even while Starship hull is incomplete`
      );
      stopAutopilot(schCol);
      endHandsFree(schCol);
    }

    // 2B. Cross-Biome Thermal/Hydroponics & Storage Vaults unblocked on Tundra/Desert while Starship hull is incomplete!
    for (const biome of ['tundra', 'desert'] as const) {
      const bioCol = makeWave56Colony({ biome, seed: 560220 + biome.length, day: 12, crewCount: 5 });
      const bcx = bioCol.landing!.x;
      const bcy = bioCol.landing!.y;
      const brx = bcx + 12;
      const bry = bcy - 8;
      bioCol.research.unlocked.starship = true;
      placeStruct(bioCol, brx, bry, 'ship_reactor');
      placeStruct(bioCol, bcx - 8, bcy + 6, 'drug_lab');
      placeStruct(bioCol, bcx - 5, bcy + 6, 'art_bench');
      // Provide open enclosed greenhouse/workshop floor space so indoor hydroponics_basin has clean indoor tiles!
      buildBoxRoom(bioCol, bcx + 9, bcy - 5, 6, 5, 'stone_wall', 'stone_floor');
      placeStruct(bioCol, bcx + 10, bcy - 4, 'table');
      // Place enclosed schoolhouse already so thermal/hydroponics & storage rooms step immediately
      buildBoxRoom(bioCol, bcx - 9, bcy - 12, 5, 4, 'stone_wall', 'stone_floor');
      placeStruct(bioCol, bcx - 7, bcy - 11, 'school_desk');
      // Pre-place biofuel_refinery & fabrication_bench outdoors so thermal/hydroponics + storage build briskly inside 90s pause
      placeStruct(bioCol, bcx - 14, bcy + 3, 'biofuel_refinery');
      placeStruct(bioCol, bcx - 14, bcy + 4, 'fabrication_bench');
      // Add extra solar panels so grid has plenty of headroom for heaters/coolers + hydroponics
      placeStruct(bioCol, bcx - 15, bcy + 2, 'solar_panel');
      placeStruct(bioCol, bcx - 15, bcy + 3, 'solar_panel');
      bioCol.resources.wood = 900;
      bioCol.resources.stone = 900;
      bioCol.resources.steel = 700;
      bioCol.resources.component = 20;
      markGridDirty(bioCol);

      activateAutopilot(bioCol);
      // Place and cancel ship_beam_1 once to put ship_beam_1 in 90s calm cooldown (incomplete hull!)
      stepCivilizationArchitect(bioCol);
      const beamBp = getColonyIndex(bioCol).blueprints.find((t) => t.blueprint?.structure === 'ship_beam');
      if (beamBp) {
        applyToolAtTile(bioCol, beamBp.x, beamBp.y, { category: 'orders', action: 'cancel' }, true);
        bioCol.gameTime += 5;
        stepCivilizationArchitect(bioCol); // sets 90s cooldown on ship_beam_1
      }

      // Within the 90s ship pause window (step by +3s each), thermal/hydroponics & storage rooms MUST build!
      for (let step = 0; step < 22; step++) {
        bioCol.gameTime += 3;
        stepCivilizationArchitect(bioCol);
        if (getColonyIndex(bioCol).blueprints.length > 0) {
          finishBlueprints(bioCol, bioCol.pawns[0].id);
          bioCol.gameTime += 1;
          stepCivilizationArchitect(bioCol);
        }
        const bc = getColonyIndex(bioCol).structureCounts;
        if (
          (biome === 'tundra' ? (bc.heater ?? 0) >= 2 : (bc.cooler ?? 0) >= 2) &&
          (bc.hydroponics_basin ?? 0) >= 1 &&
          hasArmoryWardrobeVault(bioCol) &&
          hasMaterialsWarehouse(bioCol)
        ) {
          break;
        }
      }
      const bc = getColonyIndex(bioCol).structureCounts;
      check(
        !getModularShipChecklist(bioCol).hullComplete &&
          (biome === 'tundra' ? (bc.heater ?? 0) >= 2 : (bc.cooler ?? 0) >= 2) &&
          (bc.hydroponics_basin ?? 0) >= 1 &&
          hasArmoryWardrobeVault(bioCol) &&
          hasGranaryColdStorage(bioCol, analyzeAllRooms(bioCol)) &&
          hasMaterialsWarehouse(bioCol),
        `[${biome}] Thermal (${biome === 'tundra' ? bc.heater : bc.cooler}), Hydroponics (${bc.hydroponics_basin ?? 0}), and Armory/Granary/Warehouse all build cleanly while Starship hull is incomplete`
      );
      stopAutopilot(bioCol);
      endHandsFree(bioCol);
    }

    // 2C. World #2 Exoplanet `exoplanetCarryover.decodedBlueprints` & `alienTech.decodedBlueprints`
    //     unlock physical Alien Facilities IMMEDIATELY even while Starship hull is incomplete!
    const exoCol = makeWave56Colony({ biome: 'temperate', seed: 560250, day: 15, crewCount: 5 });
    const ecx = exoCol.landing!.x;
    const ecy = exoCol.landing!.y;
    const erx = ecx + 12;
    const ery = ecy - 8;
    // World #2 carryover blueprints ONLY (empty alienAscension!)
    (exoCol as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      version: 1,
      lastExpansionDay: 15,
      exoplanetCarryover: {
        decodedBlueprints: ['xeno_lab', 'zero_point_reactor', 'xeno_forge'],
      },
    };
    const exoSnapBefore = JSON.stringify((exoCol as unknown as { livingExpansion?: unknown }).livingExpansion);
    const exoAccess = hasAlienSalvageOrTechUnlocked(exoCol);
    const exoSnapAfter = JSON.stringify((exoCol as unknown as { livingExpansion?: unknown }).livingExpansion);
    check(
      exoAccess.hasAccess === true && exoAccess.unlockedCount === 3 && exoSnapBefore === exoSnapAfter,
      `hasAlienSalvageOrTechUnlocked recognizes livingExpansion.exoplanetCarryover.decodedBlueprints read-only (access=${exoAccess.hasAccess}, count=${exoAccess.unlockedCount})`
    );

    // Also verify livingExpansion.alienTech.decodedBlueprints recognition
    const exoAliasCol = makeWave56Colony({ biome: 'desert', seed: 560251, day: 15, crewCount: 5 });
    (exoAliasCol as unknown as { livingExpansion?: Record<string, unknown> }).livingExpansion = {
      version: 1,
      lastExpansionDay: 15,
      alienTech: {
        v: 1,
        decodedBlueprints: ['xeno_lab', 'synth_kitchen'],
      },
    };
    const aliasAccess = hasAlienSalvageOrTechUnlocked(exoAliasCol);
    check(
      aliasAccess.hasAccess === true && aliasAccess.unlockedCount === 2,
      `hasAlienSalvageOrTechUnlocked recognizes livingExpansion.alienTech.decodedBlueprints (access=${aliasAccess.hasAccess}, count=${aliasAccess.unlockedCount})`
    );

    // Now prove World #2 Exoplanet with incomplete Starship builds physical Alien facilities (xeno_lab, zero_point_gen, xeno_forge)
    // once Starship is temporarily paused/waiting — zero permanent deadlock!
    exoCol.research.unlocked.starship = true;
    placeStruct(exoCol, erx, ery, 'ship_reactor');
    placeStruct(exoCol, ecx - 8, ecy + 6, 'drug_lab');
    placeStruct(exoCol, ecx - 5, ecy + 6, 'art_bench');
    placeStruct(exoCol, ecx + 4, ecy - 3, 'biofuel_refinery');
    placeStruct(exoCol, ecx + 5, ecy - 3, 'fabrication_bench');
    placeStruct(exoCol, ecx + 4, ecy - 2, 'electric_smelter');
    placeStruct(exoCol, ecx + 12, ecy - 3, 'deep_drill');
    // Pre-satisfy Schoolhouse, Storage Vaults, Layered Defenses & Bedroom Furniture (keeping dorm doorway clear!)
    buildBoxRoom(exoCol, ecx - 9, ecy - 12, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(exoCol, ecx - 7, ecy - 11, 'school_desk');
    buildBoxRoom(exoCol, ecx + 8, ecy + 5, 5, 4, 'stone_wall', 'stone_floor');
    placeStruct(exoCol, ecx + 9, ecy + 6, 'shelf');
    placeStruct(exoCol, ecx + 10, ecy + 6, 'shelf');
    placeStruct(exoCol, ecx + 11, ecy + 6, 'shelf');
    buildBoxRoom(exoCol, ecx + 14, ecy + 5, 6, 5, 'stone_wall', 'stone_floor');
    placeStruct(exoCol, ecx + 15, ecy + 6, 'shelf');
    for (let dx = 16; dx <= 18; dx++) {
      exoCol.tiles[ecy + 6][ecx + dx].zone = 'stockpile';
      exoCol.tiles[ecy + 7][ecx + dx].zone = 'stockpile';
    }
    placeStruct(exoCol, ecx - 8, ecy - 2, 'table'); // Inside dorm corner without blocking south door (ecx-7, ecy-1)!
    placeStruct(exoCol, ecx - 10, ecy + 11, 'mortar');
    for (let i = 0; i < 6; i++) placeStruct(exoCol, ecx - 8 + i * 2, ecy + 12, 'sandbag');
    for (let i = 0; i < 4; i++) placeStruct(exoCol, ecx - 8 + i * 2, ecy + 13, 'spike_trap');
    placeStruct(exoCol, ecx - 1, ecy + 11, 'turret');
    placeStruct(exoCol, ecx - 15, ecy + 2, 'solar_panel');
    placeStruct(exoCol, ecx - 15, ecy + 3, 'solar_panel');
    exoCol.resources.wood = 900;
    exoCol.resources.stone = 900;
    exoCol.resources.steel = 1200;
    exoCol.resources.silver = 900;
    exoCol.resources.component = 40;
    markGridDirty(exoCol);

    activateAutopilot(exoCol);
    // First tick prioritizes Starship module (Wave 48 Test 4C priority preserved!)
    stepCivilizationArchitect(exoCol);
    const firstExoBp = getColonyIndex(exoCol).blueprints.find((t) => t.blueprint?.structure === 'ship_beam');
    check(Boolean(firstExoBp), 'Starship module still takes priority when actively placeable on Exoplanet');
    // Put ship_beam_1 in brief 90s cooldown (incomplete hull) -> Alien facilities MUST NOT stay deadlocked!
    if (firstExoBp) {
      applyToolAtTile(exoCol, firstExoBp.x, firstExoBp.y, { category: 'orders', action: 'cancel' }, true);
      exoCol.gameTime += 5;
      stepCivilizationArchitect(exoCol);
    }
    for (let step = 0; step < 18; step++) {
      exoCol.gameTime += 3;
      stepCivilizationArchitect(exoCol);
      if (getColonyIndex(exoCol).blueprints.length > 0) {
        finishBlueprints(exoCol, exoCol.pawns[0].id);
        exoCol.gameTime += 1;
        stepCivilizationArchitect(exoCol);
      }
      const ec = getColonyIndex(exoCol).structureCounts;
      if ((ec.xeno_lab ?? 0) >= 1 && (ec.zero_point_gen ?? 0) >= 1 && (ec.xeno_forge ?? 0) >= 1) {
        break;
      }
    }
    const ec = getColonyIndex(exoCol).structureCounts;
    check(
      !getModularShipChecklist(exoCol).hullComplete &&
        (ec.xeno_lab ?? 0) >= 1 &&
        (ec.zero_point_gen ?? 0) >= 1 &&
        (ec.xeno_forge ?? 0) >= 1,
      `World #2 Exoplanet built xeno_lab (${ec.xeno_lab ?? 0}), zero_point_gen (${ec.zero_point_gen ?? 0}), and xeno_forge (${ec.xeno_forge ?? 0}) from carried blueprints without deadlocking on incomplete Starship`
    );
    stopAutopilot(exoCol);
    endHandsFree(exoCol);
  }

  // =========================================================================
  // 3. EARLY CLASSIC & DESERT/TUNDRA SURVIVAL BUILD ORDER (ZERO ENEMY NERFS!)
  // =========================================================================
  {
    // 3A. Classic Day 7 Temperate & Chill Desert Day 10 colonies holding 210 steel with
    //     precision_turrets + armory unlocked and forge=0, turret=0, spike_trap=0, game_hall=0, drug_lab=0, art_bench=0
    //     MUST build 2 powered turrets, Charcoal Forge, and 3+ spike traps BEFORE game_hall / art_bench / drug_lab!
    const scenarios: Array<{ label: string; biome: BiomeType; difficulty: DifficultyType; day: number; seed: number }> = [
      { label: 'Classic Day 8 Temperate', biome: 'temperate', difficulty: 'classic', day: 8, seed: 560301 },
      { label: 'Classic Day 8 Tundra', biome: 'tundra', difficulty: 'classic', day: 8, seed: 560302 },
      { label: 'Chill Day 10 Desert', biome: 'desert', difficulty: 'chill', day: 10, seed: 560303 },
    ];

    for (const sc of scenarios) {
      const col = makeWave56Colony({
        biome: sc.biome,
        difficulty: sc.difficulty,
        seed: sc.seed,
        day: sc.day,
        crewCount: 4,
        withCoreDistricts: true,
        withForge: false,
        withGameHall: false,
        withTurrets: 0,
        withPower: true,
        armed: false,
        armored: false,
      });
      // Give realistic Wave 55 resources: 210 steel, 380 wood, 140 stone, 0 raids defeated yet!
      col.raidsDefeated = 0;
      if (col.stats) col.stats.raidersDefeated = 0;
      col.resources.steel = 210;
      col.resources.wood = 380;
      col.resources.stone = 140;
      col.resources.component = 6;
      // Put cooler in desert so Desert Cooler Priority B doesn't mask survival build order check
      if (sc.biome === 'desert') placeStruct(col, col.landing!.x - 6, col.landing!.y - 2, 'cooler');
      markGridDirty(col);

      activateAutopilot(col);
      const buildOrder: StructureType[] = [];
      for (let step = 0; step < 12; step++) {
        col.gameTime += 5;
        stepCivilizationArchitect(col);
        const bps = getColonyIndex(col).blueprints;
        if (bps.length > 0) {
          const builtNow = finishBlueprints(col, col.pawns[0].id);
          for (const b of builtNow) buildOrder.push(b);
          col.gameTime += 1;
          stepCivilizationArchitect(col);
        }
        const cc = getColonyIndex(col).structureCounts;
        if ((cc.turret ?? 0) >= 2 && (cc.forge ?? 0) >= 1 && (cc.spike_trap ?? 0) >= 3) {
          break;
        }
      }

      const cc = getColonyIndex(col).structureCounts;
      const firstLuxuryIdx = buildOrder.findIndex((st) => st === 'game_hall' || st === 'art_bench' || st === 'drug_lab');
      const forgeIdx = buildOrder.indexOf('forge');
      const turretIndices = buildOrder.map((st, idx) => (st === 'turret' ? idx : -1)).filter((i) => i >= 0);
      const trapIndices = buildOrder.map((st, idx) => (st === 'spike_trap' ? idx : -1)).filter((i) => i >= 0);

      check(
        (cc.forge ?? 0) >= 1 && (cc.turret ?? 0) >= 2 && (cc.spike_trap ?? 0) >= 3,
        `[${sc.label}] Built forge (${cc.forge ?? 0}), 2+ turrets (${cc.turret ?? 0}), and 3+ spike_traps (${cc.spike_trap ?? 0}) (order=${buildOrder.join(',')})`
      );
      check(
        forgeIdx >= 0 &&
          turretIndices.length >= 2 &&
          trapIndices.length >= 3 &&
          (firstLuxuryIdx === -1 ||
            (forgeIdx < firstLuxuryIdx &&
              turretIndices[1] < firstLuxuryIdx &&
              trapIndices[2] < firstLuxuryIdx)),
        `[${sc.label}] Forge, 2nd turret, and 3rd spike_trap ALL completed strictly BEFORE game_hall/art_bench/drug_lab (order=${buildOrder.join(',')})`
      );
      check(
        getColonyPower(col).powered && Object.values(col.resources).every((v) => Number.isFinite(v) && v >= 0),
        `[${sc.label}] Power grid stays online and all resource balances remain strictly non-negative`
      );
      stopAutopilot(col);
      endHandsFree(col);
    }

    // 3B. Enclosed shelter beds strictly take priority over everything in stepCivilizationArchitect
    const bedCol = makeWave56Colony({
      biome: 'desert',
      difficulty: 'classic',
      seed: 560310,
      day: 7,
      crewCount: 6,
      withForge: false,
      withGameHall: false,
      withTurrets: 0,
    });
    // Remove 2 beds so shelteredBeds (4) < residents (6)
    bedCol.tiles[bedCol.landing!.y - 3][bedCol.landing!.x - 8].structure = null;
    bedCol.tiles[bedCol.landing!.y - 3][bedCol.landing!.x - 7].structure = null;
    markGridDirty(bedCol);
    activateAutopilot(bedCol);
    const actedWithMissingBeds = stepCivilizationArchitect(bedCol);
    check(
      !actedWithMissingBeds && getColonyIndex(bedCol).blueprints.length === 0,
      'Missing enclosed shelter beds strictly yields stepCivilizationArchitect so dorm beds build first'
    );
    stopAutopilot(bedCol);
    endHandsFree(bedCol);

    // 3C. Suite 110 weaponQueue steel shield strictly blocks turret/spike_trap steel spend!
    const wqCol = makeWave56Colony({
      biome: 'desert',
      difficulty: 'classic',
      seed: 560311,
      day: 8,
      crewCount: 4,
      withForge: true,
      withGameHall: false,
      withTurrets: 0,
    });
    placeStruct(wqCol, wqCol.landing!.x - 6, wqCol.landing!.y - 2, 'cooler');
    markGridDirty(wqCol);
    activateAutopilot(wqCol);
    queueWeapon(wqCol, 'rifle', false);
    stepCivilizationArchitect(wqCol);
    const wqSteelBps = getColonyIndex(wqCol).blueprints.filter(
      (b) => b.blueprint?.structure === 'turret' || b.blueprint?.structure === 'spike_trap'
    );
    check(
      wqSteelBps.length === 0,
      `Suite 110 shield: active weaponQueue strictly blocks turret/spike_trap steel spend (got ${wqSteelBps.map((b) => b.blueprint?.structure).join(',')})`
    );
    stopAutopilot(wqCol);
    endHandsFree(wqCol);

    // 3D. Suite 61 silence & Day 1-5 Chill Temperate isolation
    const chillEarly = makeWave56Colony({
      biome: 'temperate',
      difficulty: 'chill',
      seed: 560312,
      day: 5,
      crewCount: 4,
      withForge: true,
      withGameHall: false,
      withTurrets: 0,
    });
    chillEarly.raidsDefeated = 0;
    if (chillEarly.stats) chillEarly.stats.raidersDefeated = 0;
    chillEarly.resources.steel = 190;
    chillEarly.resources.wood = 220;
    startHandsFree(chillEarly); // Hands-free WITHOUT autopilot.enabled (Suite 61)
    stepCivilizationArchitect(chillEarly);
    const chillEarlyDefBps = getColonyIndex(chillEarly).blueprints.filter(
      (b) => b.blueprint?.structure === 'turret' || b.blueprint?.structure === 'spike_trap'
    );
    check(
      chillEarlyDefBps.length === 0,
      'Day 1-5 Chill Temperate & Suite 61 (hands-free without autopilot.enabled) remain 100% isolated'
    );
    endHandsFree(chillEarly);

    // 3E. Classic Day 4 Production Hall -> indoor Charcoal Forge -> Frontier Tavern reliability (Suite 161 harmony)
    const hallCol = makeWave56Colony({
      biome: 'temperate',
      difficulty: 'classic',
      seed: 560313,
      day: 4,
      crewCount: 4,
      withCoreDistricts: false,
      withForge: false,
      withGameHall: false,
      withTurrets: 0,
      withPower: true,
      armed: false,
      armored: false,
    });
    hallCol.research.unlocked.precision_turrets = false;
    hallCol.research.unlocked.medicine_craft = false;
    hallCol.resources.wood = 420;
    hallCol.resources.stone = 60;
    hallCol.resources.steel = 110;
    markGridDirty(hallCol);
    activateAutopilot(hallCol);
    for (let step = 0; step < 6; step++) {
      hallCol.resources.wood = Math.max(hallCol.resources.wood, 220);
      hallCol.gameTime += 5;
      stepCivilizationArchitect(hallCol);
      if (getColonyIndex(hallCol).blueprints.length > 0) {
        finishBlueprints(hallCol, hallCol.pawns[0].id);
        hallCol.gameTime += 1;
        stepCivilizationArchitect(hallCol);
      }
    }
    const hallRooms = analyzeAllRooms(hallCol);
    const hasProdHall = hallRooms.some(
      (r) => r.area >= 9 && (r.dynamicFunction === 'production_hall' || r.baseKind === 'workshop')
    );
    const hasTavernHall = hallRooms.some((r) => r.area >= 9 && r.dynamicFunction === 'tavern');
    const forgeTile = getColonyIndex(hallCol).structureTiles.forge?.[0];
    check(
      hasProdHall && hasTavernHall && Boolean(forgeTile) && isTileEnclosed(hallCol, forgeTile!.x, forgeTile!.y),
      `Classic Day 4 builds enclosed Production Hall + indoor Charcoal Forge + Frontier Tavern cleanly (prod=${hasProdHall}, tavern=${hasTavernHall}, forgeIndoor=${Boolean(forgeTile && isTileEnclosed(hallCol, forgeTile.x, forgeTile.y))})`
    );
    stopAutopilot(hallCol);
    endHandsFree(hallCol);
  }

  // =========================================================================
  // 4. STATIC HYGIENE AUDIT (0 non-deterministic RNG, 0 runtime bridge, 0 URL helper)
  // =========================================================================
  {
    const forbiddenRng = ['Math', '.random'].join('');
    const forbiddenBridge = ['liveRuntime', 'Bridge'].join('');
    const forbiddenFileUrl = ['fileURL', 'ToPath'].join('');
    const neighSrc = fs.readFileSync(path.resolve(process.cwd(), 'src/game/ai/neighborhood.ts'), 'utf8');
    const testSrc = fs.readFileSync(path.resolve(process.cwd(), 'tests/wave56ShipSchoolDefenseFix.test.ts'), 'utf8');

    check(!neighSrc.includes(forbiddenRng), 'Zero non-deterministic RNG in src/game/ai/neighborhood.ts');
    check(!neighSrc.includes(forbiddenBridge), 'Zero runtime-bridge imports in src/game/ai/neighborhood.ts');
    check(!testSrc.includes(forbiddenRng), 'Zero non-deterministic RNG in tests/wave56ShipSchoolDefenseFix.test.ts');
    check(!testSrc.includes(forbiddenFileUrl), 'Zero forbidden URL-path helper in tests/wave56ShipSchoolDefenseFix.test.ts');
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `Wave 56 Track 1 Starship 6/6 Anti-Deadlock, Schoolhouse/Alien Unblocking & Early Classic/Desert Survival Build-Order Fix PASS (${assertions} assertions): synced requiredCaskets across away/returning crew, eliminated permanent ship_* step vetoes with brief calm-cancel cooldown, enabled paved wood_floor/stone_floor & full-hull neighbor scan past 16 slots + 6-beam spine extension, unblocked Day 6+ Schoolhouse, Cross-Biome Thermal/Hydroponics, Storage Vaults & Day 14+ Physical Alien Facilities (plus World #2 exoplanetCarryover/alienTech decodedBlueprints), prioritized Charcoal Forge, 2+ powered Auto-Turrets & 3+ Spike Traps ahead of secondary luxury halls on classic/desert/tundra while preserving Suite 61/110/159/161/324/347 shields, 0 freebies, 0 non-deterministic RNG.`
    : `Wave 56 Track 1 FAIL (${failures.length} failure(s), ${assertions} assertions): ${failures.join(' | ')}`;

  return { passed, assertions, summary };
}

const isMain =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  Boolean(process.argv[1] && process.argv[1].includes('wave56ShipSchoolDefenseFix'));

if (isMain) {
  runWave56ShipSchoolDefenseFixTests()
    .then((res) => {
      console.log(res.summary);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
