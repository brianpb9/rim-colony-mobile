import { getColonyIndex, isTileEnclosed, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import {
  getModularShipChecklist,
  stepSimulation,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { startHandsFree, endHandsFree } from '../src/game/ai/living';
import { setPolicy } from '../src/game/ai/projects';
import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import {
  findBreachedColonyWallCells,
  hasActiveBreachRepair,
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
          history: { id: `w30-h-${built.length}-${t.x}-${t.y}`, builtDay: s.day, builtById: builderId },
        };
      }
      built.push(st);
    }
  }
  markGridDirty(s);
  return built;
}

function makeDay30TestColony(seed: number): GameState {
  const s = runWithClock({ rng: seed, sequence: 97000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 30 Deadlock Fix ${seed}`,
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
  const cx = s.landing?.x ?? Math.floor(s.width / 2);
  const cy = s.landing?.y ?? Math.floor(s.height / 2);
  clearArea(s, cx - 18, cy - 16, cx + 18, cy + 16);

  // Enclosed starter dorm (4 beds for 3-4 pawns)
  buildBoxRoom(s, cx - 8, cy - 6, 5, 5, 'wood_wall', 'wood_floor');
  s.tiles[cy - 5][cx - 7].structure = { type: 'bed', hp: 80, maxHp: 80 };
  s.tiles[cy - 5][cx - 6].structure = { type: 'bed', hp: 80, maxHp: 80 };
  s.tiles[cy - 5][cx - 5].structure = { type: 'bed', hp: 80, maxHp: 80 };
  s.tiles[cy - 4][cx - 7].structure = { type: 'bed', hp: 80, maxHp: 80 };
  s.tiles[cy - 4][cx - 5].structure = { type: 'table', hp: 80, maxHp: 80 };
  s.tiles[cy - 3][cx - 7].structure = { type: 'research_bench', hp: 120, maxHp: 120 };

  // Campfire & stockpile at center
  s.tiles[cy][cx].structure = { type: 'campfire', hp: 80, maxHp: 80 };
  s.tiles[cy][cx + 1].zone = 'stockpile';

  // Place pawns safely in open center
  s.pawns.forEach((p, idx) => {
    p.x = cx + (idx % 2) + 0.5;
    p.y = cy + 1 + Math.floor(idx / 2) + 0.5;
    p.hp = 100;
    p.food = 90;
    p.rest = 90;
    p.mood = 80;
    p.bleeding = 0;
    p.downed = false;
    p.drafted = false;
    p.mentalBreakUntil = 0;
    p.roles.builder = true;
    if (p.priorities) p.priorities.builder = 1;
    p.job = { type: 'idle', label: 'Idle' };
  });

  s.day = 30;
  s.hour = 12;
  s.gameTime = 3600;
  s.resources.wood = 200;
  s.resources.stone = 200;
  s.resources.steel = 300;
  s.resources.meal = 40;
  s.weather = { type: 'clear', endsAt: 99999 };
  markGridDirty(s);
  return s;
}

export async function runWave30Day30DeadlockFixTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: boolean, msg: string) => {
    assertions++;
    if (!cond) failures.push(msg);
  };

  // =========================================================================
  // (a) Universal Breached-Building Wall Repair: 9x7 Stone Production Hall & 9x7 Wood Tavern
  // =========================================================================
  {
    const s = makeDay30TestColony(300101);
    const cx = s.landing!.x;
    const cy = s.landing!.y;

    // Build a large 9x7 Stone Production Hall (exceeds old <=7x6 shelter-only limit!)
    const px = cx + 2;
    const py = cy - 7;
    buildBoxRoom(s, px, py, 9, 7, 'stone_wall', 'stone_floor');
    s.tiles[py + 2][px + 2].structure = { type: 'stonecutter', hp: 140, maxHp: 140 };
    s.tiles[py + 2][px + 5].structure = { type: 'machining_table', hp: 160, maxHp: 160 };
    s.tiles[py + 4][px + 3].structure = { type: 'forge', hp: 150, maxHp: 150 };
    markGridDirty(s);
    check(isTileEnclosed(s, px + 2, py + 2), '9x7 Stone Production Hall starts fully enclosed');

    // Knock 2 holes into the north wall of the 9x7 Stone Production Hall
    s.tiles[py][px + 3].structure = null;
    s.tiles[py][px + 4].structure = null;
    markGridDirty(s);
    check(!isTileEnclosed(s, px + 2, py + 2), 'Breached 9x7 Stone Production Hall is exposed');

    activateAutopilot(s);

    const detected = findBreachedColonyWallCells(s, s.autonomy!.policy.radius);
    check(
      Boolean(detected && detected.length === 2 && detected.every((c) => c.structure === 'stone_wall')),
      `findBreachedColonyWallCells detects 2 stone_wall gaps on 9x7 Production Hall (got ${JSON.stringify(detected)})`,
    );

    const stoneBefore = s.resources.stone;
    const woodBefore = s.resources.wood;
    const acted = stepCivilizationArchitect(s);
    const bps = getColonyIndex(s).blueprints;
    const expectedStone = 2 * (STRUCTURES.stone_wall.cost.stone ?? 5);
    check(
      acted && bps.length === 2 && bps.every((t) => t.blueprint?.structure === 'stone_wall'),
      `stepCivilizationArchitect queues 2 real stone_wall patch blueprints on 9x7 Production Hall (got ${bps.length})`,
    );
    check(
      stoneBefore - s.resources.stone === expectedStone && woodBefore === s.resources.wood,
      `9x7 Stone Production Hall patch debits exact ${expectedStone} stone & 0 wood (zero free walls!)`,
    );

    finishBlueprints(s, s.pawns[0].id);
    s.gameTime += 2;
    stepCivilizationArchitect(s);
    check(isTileEnclosed(s, px + 2, py + 2), '9x7 Stone Production Hall is fully re-enclosed after patch');

    // Now test a large 9x7 Wood Tavern Hall with 2 holes!
    const tx = cx + 2;
    const ty = cy + 2;
    buildBoxRoom(s, tx, ty, 9, 7, 'wood_wall', 'wood_floor');
    s.tiles[ty + 2][tx + 4].structure = { type: 'tavern_bar', hp: 140, maxHp: 140 };
    s.tiles[ty + 4][tx + 2].structure = { type: 'table', hp: 80, maxHp: 80 };
    markGridDirty(s);
    check(isTileEnclosed(s, tx + 4, ty + 2), '9x7 Wood Tavern starts fully enclosed');

    s.tiles[ty + 3][tx].structure = null;
    s.tiles[ty + 4][tx].structure = null;
    markGridDirty(s);
    check(!isTileEnclosed(s, tx + 4, ty + 2), 'Breached 9x7 Wood Tavern is exposed');

    const woodBeforeTavern = s.resources.wood;
    const stoneBeforeTavern = s.resources.stone;
    s.gameTime += 3;
    const tavernActed = stepCivilizationArchitect(s);
    const tavernBps = getColonyIndex(s).blueprints;
    const expectedWood = 2 * (STRUCTURES.wood_wall.cost.wood ?? 5);
    check(
      tavernActed && tavernBps.length === 2 && tavernBps.every((t) => t.blueprint?.structure === 'wood_wall'),
      `stepCivilizationArchitect queues 2 real wood_wall patch blueprints on 9x7 Tavern (got ${tavernBps.length})`,
    );
    check(
      woodBeforeTavern - s.resources.wood === expectedWood && stoneBeforeTavern === s.resources.stone,
      `9x7 Wood Tavern patch debits exact ${expectedWood} wood & 0 stone (zero free walls!)`,
    );

    finishBlueprints(s, s.pawns[0].id);
    s.gameTime += 2;
    stepCivilizationArchitect(s);
    check(isTileEnclosed(s, tx + 4, ty + 2), '9x7 Wood Tavern is fully re-enclosed after patch');

    stopAutopilot(s);
    endHandsFree(s);
  }

  // =========================================================================
  // (b) Raid / Fire Destroying Breach Blueprint Does NOT Permanently Veto Repair
  // =========================================================================
  {
    const s = makeDay30TestColony(300102);
    const cx = s.landing!.x;
    const cy = s.landing!.y;

    // Build a 9x7 Production Hall & breach 1 wall tile
    const px = cx + 2;
    const py = cy - 7;
    buildBoxRoom(s, px, py, 9, 7, 'wood_wall', 'wood_floor');
    s.tiles[py + 2][px + 3].structure = { type: 'stonecutter', hp: 140, maxHp: 140 };
    s.tiles[py][px + 4].structure = null;
    markGridDirty(s);

    activateAutopilot(s);

    const firstPlace = stepCivilizationArchitect(s);
    check(firstPlace && hasActiveBreachRepair(s), 'Initial breach repair blueprint placed');

    // Simulate fire destroying the blueprint mid-construction!
    s.tiles[py][px + 4].blueprint = null;
    s.tiles[py][px + 4].fire = 1;
    markGridDirty(s);
    s.gameTime += 5;
    stepCivilizationArchitect(s); // Sees missing blueprint while fire is active -> MUST NOT veto!

    // Fire is extinguished
    s.tiles[py][px + 4].fire = 0;
    markGridDirty(s);
    s.gameTime += 5;
    const reQueuedAfterFire = stepCivilizationArchitect(s);
    check(
      reQueuedAfterFire && getColonyIndex(s).blueprints.length === 1 && hasActiveBreachRepair(s),
      'Fire destroying breach blueprint does NOT veto future repair — re-queued immediately once fire clears',
    );

    // Now simulate a raider attack destroying the blueprint while active!
    s.tiles[py][px + 4].blueprint = null;
    s.defense = { active: true } as unknown as NonNullable<GameState['defense']>;
    markGridDirty(s);
    s.gameTime += 5;
    stepCivilizationArchitect(s); // Sees missing blueprint during raid -> MUST NOT veto!

    // Raid ends
    s.defense = undefined;
    markGridDirty(s);
    s.gameTime += 5;
    const reQueuedAfterRaid = stepCivilizationArchitect(s);
    check(
      reQueuedAfterRaid && getColonyIndex(s).blueprints.length === 1 && hasActiveBreachRepair(s),
      'Raid destroying breach blueprint does NOT veto future repair — re-queued immediately after raid',
    );

    // Finish the repair, then break the SAME wall tile a second time -> must repair again!
    finishBlueprints(s, s.pawns[0].id);
    s.gameTime += 2;
    stepCivilizationArchitect(s);
    check(isTileEnclosed(s, px + 3, py + 2), 'Hall re-enclosed after first repair');

    s.tiles[py][px + 4].structure = null;
    markGridDirty(s);
    s.gameTime += 3;
    const repairedTwice = stepCivilizationArchitect(s);
    check(
      repairedTwice && getColonyIndex(s).blueprints.length === 1,
      'Second breach on the same wall tile is repaired again (zero permanent veto)',
    );

    stopAutopilot(s);
    endHandsFree(s);
  }

  // =========================================================================
  // (c) Anti-Stall Stale Blueprint Unblocker (>120s Zero Progress & No Reachable Builder)
  // =========================================================================
  {
    const s = makeDay30TestColony(300103);
    const cx = s.landing!.x;
    const cy = s.landing!.y;

    // Build a 9x7 Production Hall & breach 1 tile
    const px = cx + 2;
    const py = cy - 7;
    buildBoxRoom(s, px, py, 9, 7, 'stone_wall', 'stone_floor');
    s.tiles[py + 2][px + 3].structure = { type: 'forge', hp: 150, maxHp: 150 };
    s.tiles[py][px + 4].structure = null;
    markGridDirty(s);

    activateAutopilot(s);

    const stoneBefore = s.resources.stone;
    const queued = stepCivilizationArchitect(s);
    check(queued && getColonyIndex(s).blueprints.length === 1, 'Stale-test breach blueprint queued');
    const stoneAfterPlace = s.resources.stone;
    check(
      stoneBefore - stoneAfterPlace === (STRUCTURES.stone_wall.cost.stone ?? 5),
      'Blueprint placement paid exact stone cost',
    );

    // Make all builders unreachable (e.g., all drafted or downed) and advance > 120s with 0 progress
    for (const p of s.pawns) {
      p.drafted = true;
    }
    s.gameTime += 130;
    stepCivilizationArchitect(s);
    check(
      getColonyIndex(s).blueprints.length === 0,
      'Stale blueprint stuck >120s with no reachable builder is cleanly cancelled and ledger.active released',
    );
    check(
      s.resources.stone === stoneBefore,
      `Cancelling stale blueprint refunds exact paid stone (${s.resources.stone} === ${stoneBefore}, zero free resources)`,
    );

    // Undraft builders -> architect is unblocked and can immediately queue the repair again!
    for (const p of s.pawns) {
      p.drafted = false;
    }
    s.gameTime += 5;
    const recovered = stepCivilizationArchitect(s);
    check(
      recovered && getColonyIndex(s).blueprints.length === 1,
      'Architect recovers cleanly after stale deadlock release and re-queues repair once builder is available',
    );

    stopAutopilot(s);
    endHandsFree(s);
  }

  // =========================================================================
  // (d) Autonomous Modular Starship Launch in Autopilot (and NEVER in Manual Mode)
  // =========================================================================
  {
    const s = makeDay30TestColony(300104);
    const cx = s.landing!.x;
    const cy = s.landing!.y;

    s.research.unlocked.electricity = true;
    s.research.unlocked.starship = true;

    // Build complete connected 5-part Modular Starship (reactor + 2 beams + 2 engines + 1 AI core + 4 caskets)
    const sx = cx + 4;
    const sy = cy - 2;
    const placeStruct = (x: number, y: number, type: Structure['type']) => {
      const hp = STRUCTURES[type].maxHp;
      s.tiles[y][x].structure = { type, hp, maxHp: hp };
    };
    placeStruct(sx, sy, 'ship_reactor');
    placeStruct(sx + 1, sy, 'ship_beam');
    placeStruct(sx + 2, sy, 'ship_beam');
    placeStruct(sx + 1, sy - 1, 'ship_engine');
    placeStruct(sx + 2, sy - 1, 'ship_engine');
    placeStruct(sx + 1, sy + 1, 'ship_ai_core');
    placeStruct(sx + 2, sy + 1, 'ship_casket');
    placeStruct(sx + 3, sy, 'ship_casket');
    placeStruct(sx + 3, sy - 1, 'ship_casket');
    placeStruct(sx + 3, sy + 1, 'ship_casket');

    // Add plenty of power (2 solar panels + 2 charged batteries)
    placeStruct(cx - 4, cy + 3, 'solar_panel');
    placeStruct(cx - 3, cy + 3, 'solar_panel');
    placeStruct(cx - 2, cy + 3, 'battery');
    placeStruct(cx - 1, cy + 3, 'battery');
    s.batteryCharge = 600;
    markGridDirty(s);

    const checklist = getModularShipChecklist(s);
    check(checklist.hullComplete, 'Test colony has complete connected 5-part Modular Starship');

    // 1. Manual mode (autopilot OFF): MUST NOT launch!
    startHandsFree(s);
    setPolicy(s, { mode: 'manual' });
    s.gameTime += 5;
    stepCivilizationArchitect(s);
    check(!s.shipLaunch.active, 'Manual policy does NOT autonomously launch starship');

    // 2. Hands-free delegate without Autopilot enabled: MUST NOT launch!
    setPolicy(s, { mode: 'delegate' });
    s.autopilot = undefined;
    s.gameTime += 5;
    stepCivilizationArchitect(s);
    check(!s.shipLaunch.active, 'Autopilot disabled does NOT autonomously launch starship');

    // 3. Day < 14 even with Autopilot enabled: MUST NOT launch!
    endHandsFree(s);
    activateAutopilot(s);
    s.day = 10;
    s.gameTime += 5;
    stepCivilizationArchitect(s);
    check(!s.shipLaunch.active, 'Day < 14 does NOT autonomously launch starship');
    if (getColonyIndex(s).blueprints.length > 0) {
      finishBlueprints(s, s.pawns[0].id);
      s.gameTime += 1;
      stepCivilizationArchitect(s);
    }

    // 4. Low food (< residents * 3): MUST NOT launch!
    const residentCount = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
    s.day = 20;
    s.resources.meal = residentCount * 2;
    s.gameTime += 5;
    stepCivilizationArchitect(s);
    check(!s.shipLaunch.active, 'Insufficient food (< residents * 3) blocks autonomous starship launch');
    if (getColonyIndex(s).blueprints.length > 0) {
      finishBlueprints(s, s.pawns[0].id);
      s.gameTime += 1;
      stepCivilizationArchitect(s);
    }

    // 5. All conditions met (Day >= 14, Autopilot ON, starship unlocked, 5-part hull complete, powered, safe, meal >= residents * 3):
    //    MUST autonomously ignite startShipLaunch(s) with ZERO free resources!
    s.resources.meal = residentCount * 4;
    const resBefore = { ...s.resources };
    s.gameTime += 5;
    const launched = stepCivilizationArchitect(s);
    check(
      launched && s.shipLaunch.active === true,
      'Autopilot autonomously ignites startShipLaunch(s) when complete powered 5-part starship is ready on Day >= 14',
    );
    check(
      s.resources.wood === resBefore.wood &&
        s.resources.stone === resBefore.stone &&
        s.resources.steel === resBefore.steel &&
        s.resources.meal === resBefore.meal,
      'Autonomous starship launch grants ZERO free resources',
    );

    // Run a few simulation steps to verify launch sequence ticks cleanly without throwing
    for (let i = 0; i < 10; i++) {
      stepSimulation(s, 1 / 30);
    }
    check(s.shipLaunch.active || s.victory, 'Simulation ticks cleanly during autonomous starship launch');

    stopAutopilot(s);
    endHandsFree(s);
  }

  return {
    passed: failures.length === 0,
    assertions,
    summary:
      failures.length === 0
        ? `Wave 30 Day 30+ Deadlock Fix PASS (${assertions} assertions): universal 9x7 Production Hall & Tavern breach repair with real stone/wood costs, zero permanent veto on fire/raid destruction, >120s anti-stall blueprint unblocker with exact refund, autonomous Modular Starship launch (Autopilot-only, manual-safe, zero freebies).`
        : `FAILURES (${failures.length}): ${failures.join(' | ')}`,
  };
}
