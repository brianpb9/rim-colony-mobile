import fs from 'node:fs';
import path from 'node:path';
import { activateAutopilot } from '../src/game/ai/autopilot';
import { startHandsFree } from '../src/game/ai/living';
import { queueWeapon, weaponQueue } from '../src/game/ai/weaponOrders';
import {
  AUTO_CIV_MISSION_MIN_DAY,
  AUTO_CIV_MISSION_TECH_COOLDOWN_SEC,
  releaseIndustry,
  stepAutoIndustry,
  stepAutonomousCivilizationMission,
  stepAutonomousWorkStallWatchdog,
} from '../src/game/autoIndustry';
import { markGridDirty } from '../src/game/colonyIndex';
import { ROOM_PREFABS, STRUCTURES, TECH_TREE } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  CIVILIZATION_STAGES,
  UNREACHABLE_TILE_BLACKLIST_SEC,
  WORK_STALL_THRESHOLD_SEC,
  chooseNextMissionTech,
  detectAndBreakWorkStalls,
  evaluateCivilizationMission,
  getBlacklistedWorkTiles,
  isWorkTileBlacklisted,
} from '../src/game/systems/civilizationMissionDirector';
import type { GameState, Structure, TechId } from '../src/game/types';

const SNAKE_CASE_RE = /\b[a-z]+_[a-z]+\b/;

type AugmentedState = GameState & {
  livingExpansion?: {
    dynastyInnov?: unknown;
    alienAscension?: unknown;
    deepTech?: { unlocked?: string[] };
    [key: string]: unknown;
  };
};

function makeCleanColony(
  seed: number,
  opts: {
    day?: number;
    wood?: number;
    steel?: number;
    meal?: number;
    rawFood?: number;
    crewCount?: number;
  } = {}
): AugmentedState {
  const s = runWithClock({ rng: seed, sequence: 146000, remainder: 0 }, () =>
    createInitialGameState(
      `Wave 46 Colony ${seed}`,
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
  ) as AugmentedState;

  s.day = opts.day ?? 12;
  s.hour = 11;
  s.season = 'spring';
  s.gameTime = s.day * 600;
  s.weather = { type: 'clear', endsAt: s.gameTime + 10000 };
  s.pendingEvent = null;
  s.pendingRaidNegotiation = null;
  s.defense = undefined;
  s.shipLaunch = { active: false, progress: 0, nextWaveAt: 0, wavesSpawned: 0 };
  s.gameOver = false;
  s.victory = false;
  s.raidsDefeated = 0;

  s.resources.wood = opts.wood ?? 120;
  s.resources.steel = opts.steel ?? 120;
  s.resources.stone = 80;
  s.resources.meal = opts.meal ?? 16;
  s.resources.raw_food = opts.rawFood ?? 16;
  s.resources.medicine = 6;
  s.resources.silver = 100;

  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      const t = s.tiles[y][x];
      t.terrain = 'grass';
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

  for (const t of TECH_TREE) {
    s.research.unlocked[t.id] = false;
    s.research.progress[t.id] = 0;
  }
  s.research.activeTech = null;

  const { x, y } = s.landing ?? { x: Math.floor(s.width / 2), y: Math.floor(s.height / 2) };
  s.pawns = s.pawns.filter((p) => p.faction === 'colony');
  if (opts.crewCount !== undefined && opts.crewCount < s.pawns.length) {
    s.pawns = s.pawns.slice(0, opts.crewCount);
  }
  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    p.x = x + i + 0.5;
    p.y = y + 0.5;
    p.dead = false;
    p.downed = false;
    p.drafted = false;
    p.hp = p.maxHp;
    p.food = 90;
    p.rest = 90;
    p.joy = 85;
    p.bleeding = 0;
    p.mentalBreakUntil = 0;
    p.weapon = 'fists';
    p.hasArmor = false;
    p.job = { type: 'idle', label: 'Idle' };
    p.path = [];
  }

  markGridDirty(s);
  return s;
}

function placeStruct(s: GameState, x: number, y: number, type: Structure['type']): void {
  const hp = STRUCTURES[type].maxHp;
  s.tiles[y][x].structure = { type, hp, maxHp: hp };
}

function buildEnclosedRoom(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  interiorType?: Structure['type']
): void {
  for (let y = y0; y < y0 + h; y++) {
    for (let x = x0; x < x0 + w; x++) {
      const isEdge = x === x0 || x === x0 + w - 1 || y === y0 || y === y0 + h - 1;
      if (isEdge) {
        if (y === y0 + h - 1 && x === x0 + Math.floor(w / 2)) {
          placeStruct(s, x, y, 'door');
        } else {
          placeStruct(s, x, y, 'wood_wall');
        }
      } else {
        s.tiles[y][x].terrain = 'wood_floor';
      }
    }
  }
  if (interiorType) {
    placeStruct(s, x0 + 1, y0 + 1, interiorType);
  }
}

function enableAutopilot(s: GameState): void {
  activateAutopilot(s, 'balanced');
  startHandsFree(s);
}

export function runWave46TechCivMissionTests(): {
  passed: boolean;
  assertions: number;
  summary: string;
} {
  let assertions = 0;
  const failures: string[] = [];
  const check = (cond: unknown, msg: string) => {
    assertions++;
    if (!cond) failures.push(msg);
  };

  // =========================================================================
  // 1. Static Hygiene: Zero Math.random(), Zero runtime-bridge imports, Zero snake_case
  // =========================================================================
  {
    const dirSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/systems/civilizationMissionDirector.ts'),
      'utf8'
    );
    const autoSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/game/autoIndustry.ts'),
      'utf8'
    );
    check(!dirSrc.includes('Math.random('), 'civilizationMissionDirector.ts has zero Math.random()');
    check(
      !dirSrc.includes('liveRuntimeBridge'),
      'civilizationMissionDirector.ts has zero runtime-bridge imports'
    );
    check(
      !autoSrc.includes('liveRuntimeBridge'),
      'autoIndustry.ts has zero runtime-bridge imports'
    );
    check(
      autoSrc.includes('clearCivilizationMissionState(s)'),
      'releaseIndustry clears civilizationMissionDirector WeakMap state'
    );
    check(CIVILIZATION_STAGES.length === 7, 'Exactly 7 Civilization Stages defined');
    for (const st of CIVILIZATION_STAGES) {
      check(
        !SNAKE_CASE_RE.test(st.title) &&
          !SNAKE_CASE_RE.test(st.eraLabel) &&
          !SNAKE_CASE_RE.test(st.summary),
        `Stage ${st.stage} metadata has zero snake_case`
      );
    }
  }

  // =========================================================================
  // 2. Full 7-Stage Purposeful Civilization Mission Chain Evaluation
  // =========================================================================
  {
    const s = makeCleanColony(4601, { day: 12, wood: 10, steel: 15, meal: 4, rawFood: 2 });
    const { x, y } = s.landing!;

    // Stage 1A: Bare camp with low wood -> chop
    const ev1a = evaluateCivilizationMission(s);
    check(ev1a.stage === 1, `Bare camp starts at Stage 1 (got ${ev1a.stage})`);
    check(
      ev1a.recommendedPriorityJob === 'chop',
      `Stage 1 low timber recommends chop (got ${ev1a.recommendedPriorityJob})`
    );
    check(
      !SNAKE_CASE_RE.test(ev1a.nextObjective) &&
        (!ev1a.activeBottleneck || !SNAKE_CASE_RE.test(ev1a.activeBottleneck)),
      'Stage 1A text is 100% plain English (zero snake_case)'
    );

    // Stage 1B: Give timber -> build shelter
    s.resources.wood = 120;
    const ev1b = evaluateCivilizationMission(s);
    check(ev1b.stage === 1 && ev1b.recommendedPriorityJob === 'build', 'Stage 1 with timber recommends build');

    // Complete shelter + hearth -> farm
    const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
    for (const c of dorm.cells) {
      placeStruct(s, x + c.dx - 2, y + c.dy - 6, c.structure as Structure['type']);
    }
    placeStruct(s, x, y + 2, 'campfire');
    markGridDirty(s);
    const ev1c = evaluateCivilizationMission(s);
    check(
      ev1c.stage === 1 && ev1c.recommendedPriorityJob === 'farm',
      `Stage 1 after shelter & hearth recommends farm (got stage=${ev1c.stage}, job=${ev1c.recommendedPriorityJob})`
    );

    // Add 4 grow tiles & meal buffer -> Stage 2!
    for (let i = 0; i < 4; i++) {
      s.tiles[y + 3][x + i].zone = 'grow';
    }
    s.resources.meal = 20;
    markGridDirty(s);

    // Stage 2A: Industry & Power (missing research bench)
    const ev2a = evaluateCivilizationMission(s);
    check(ev2a.stage === 2, `Camp with shelter, hearth & farm advances to Stage 2 (got ${ev2a.stage})`);
    check(ev2a.progressPct >= ev1c.progressPct, 'ProgressPct increases from Stage 1 to Stage 2');
    check(
      !SNAKE_CASE_RE.test(ev2a.nextObjective) &&
        (!ev2a.activeBottleneck || !SNAKE_CASE_RE.test(ev2a.activeBottleneck)),
      'Stage 2 text has zero snake_case'
    );

    // Stage 2B: Add research bench -> recommends electricity research
    placeStruct(s, x - 3, y + 2, 'research_bench');
    markGridDirty(s);
    const ev2b = evaluateCivilizationMission(s);
    check(
      ev2b.stage === 2 &&
        ev2b.recommendedPriorityJob === 'research' &&
        ev2b.recommendedTechId === 'electricity',
      `Stage 2 with bench prioritizes electricity research (got job=${ev2b.recommendedPriorityJob}, tech=${ev2b.recommendedTechId})`
    );

    // Stage 2C: Unlock electricity with low steel -> recommends mine
    s.research.unlocked.electricity = true;
    s.resources.steel = 10;
    const ev2c = evaluateCivilizationMission(s);
    check(
      ev2c.stage === 2 && ev2c.recommendedPriorityJob === 'mine',
      `Stage 2 with electricity & low steel recommends mine (got ${ev2c.recommendedPriorityJob})`
    );

    // Complete power grid & forge -> Stage 3!
    s.resources.steel = 150;
    placeStruct(s, x - 5, y + 2, 'solar_panel');
    placeStruct(s, x - 4, y + 2, 'battery');
    placeStruct(s, x - 3, y + 3, 'forge');
    markGridDirty(s);

    // Stage 3A: Fortified Perimeter & Armory (needs armory research)
    const ev3a = evaluateCivilizationMission(s);
    check(ev3a.stage === 3, `Powered industrial colony advances to Stage 3 (got ${ev3a.stage})`);
    check(
      ev3a.recommendedPriorityJob === 'research' && ev3a.recommendedTechId === 'armory',
      `Stage 3 prioritizes armory research (got job=${ev3a.recommendedPriorityJob}, tech=${ev3a.recommendedTechId})`
    );
    check(
      !SNAKE_CASE_RE.test(ev3a.nextObjective) &&
        (!ev3a.activeBottleneck || !SNAKE_CASE_RE.test(ev3a.activeBottleneck)),
      'Stage 3 text has zero snake_case'
    );

    // Stage 3B: Unlock armory -> craft weapons for unarmed adults
    s.research.unlocked.armory = true;
    const ev3b = evaluateCivilizationMission(s);
    check(
      ev3b.stage === 3 && ev3b.recommendedPriorityJob === 'craft',
      `Stage 3 with unarmed adults recommends craft (got ${ev3b.recommendedPriorityJob})`
    );

    // Stage 3C: Arm all adults -> fortify perimeter
    for (const p of s.pawns) {
      p.weapon = 'rifle';
      p.hasArmor = true;
    }
    const ev3c = evaluateCivilizationMission(s);
    check(
      ev3c.stage === 3 && ev3c.recommendedPriorityJob === 'fortify',
      `Stage 3 with armed crew & thin defenses recommends fortify (got ${ev3c.recommendedPriorityJob})`
    );

    // Build perimeter walls/sandbags -> Stage 4!
    for (let i = 0; i < 8; i++) {
      placeStruct(s, x - 6 + i, y + 6, 'sandbag');
    }
    markGridDirty(s);

    // Stage 4A: Tech & Innovation (needs precision_turrets)
    const ev4a = evaluateCivilizationMission(s);
    check(ev4a.stage === 4, `Fortified armed colony advances to Stage 4 (got ${ev4a.stage})`);
    check(
      ev4a.recommendedPriorityJob === 'research' &&
        ev4a.recommendedTechId === 'precision_turrets',
      `Stage 4 prioritizes precision_turrets research (got job=${ev4a.recommendedPriorityJob}, tech=${ev4a.recommendedTechId})`
    );
    check(
      !SNAKE_CASE_RE.test(ev4a.nextObjective) &&
        (!ev4a.activeBottleneck || !SNAKE_CASE_RE.test(ev4a.activeBottleneck)),
      'Stage 4 text has zero snake_case'
    );

    // Complete Stage 4 (precision_turrets + >=5 techs + turret + fabrication bench) -> Stage 5!
    s.research.unlocked.precision_turrets = true;
    s.research.unlocked.stonecutting = true;
    s.research.unlocked.medicine_craft = true;
    placeStruct(s, x + 5, y + 6, 'turret');
    placeStruct(s, x - 2, y + 3, 'fabrication_bench');
    markGridDirty(s);

    // Stage 5: Dynasty & District Expansion
    const ev5a = evaluateCivilizationMission(s);
    check(ev5a.stage === 5, `High-tech fortified colony advances to Stage 5 (got ${ev5a.stage})`);
    check(ev5a.progressPct > ev4a.progressPct, 'ProgressPct advances monotonically from Stage 4 to Stage 5');
    check(
      !SNAKE_CASE_RE.test(ev5a.nextObjective) &&
        (!ev5a.activeBottleneck || !SNAKE_CASE_RE.test(ev5a.activeBottleneck)),
      'Stage 5 text has zero snake_case'
    );

    // Build 2 additional enclosed rooms (total >= 3 with dorm) + tavern_bar + civic techs -> Stage 6!
    buildEnclosedRoom(s, x + 4, y - 6, 4, 4, 'tavern_bar');
    buildEnclosedRoom(s, x - 8, y - 6, 4, 4, 'table');
    s.research.unlocked.horticulture = true;
    s.research.unlocked.weaving = true;
    markGridDirty(s);

    // Stage 6A: Territory Raids & Alien Salvage (needs starship tech)
    const ev6a = evaluateCivilizationMission(s);
    check(ev6a.stage === 6, `Multi-district civic dynasty advances to Stage 6 (got ${ev6a.stage})`);
    check(
      ev6a.recommendedPriorityJob === 'research' && ev6a.recommendedTechId === 'starship',
      `Stage 6 prioritizes starship research (got job=${ev6a.recommendedPriorityJob}, tech=${ev6a.recommendedTechId})`
    );
    check(
      !SNAKE_CASE_RE.test(ev6a.nextObjective) &&
        (!ev6a.activeBottleneck || !SNAKE_CASE_RE.test(ev6a.activeBottleneck)),
      'Stage 6 text has zero snake_case'
    );

    // Unlock starship + record raid victory / alien salvage -> Stage 7!
    s.research.unlocked.starship = true;
    s.raidsDefeated = 2;
    s.livingExpansion = {
      alienAscension: { salvage: { xeno_alloy: 3 }, unlockedBlueprints: [] },
    };

    // Stage 7A: Starship & Off-World Launch
    const ev7a = evaluateCivilizationMission(s);
    check(ev7a.stage === 7, `Starship-ready regional power advances to Stage 7 (got ${ev7a.stage})`);
    check(
      ev7a.recommendedPriorityJob === 'starship',
      `Stage 7 recommends starship job (got ${ev7a.recommendedPriorityJob})`
    );
    check(
      !SNAKE_CASE_RE.test(ev7a.nextObjective) &&
        (!ev7a.activeBottleneck || !SNAKE_CASE_RE.test(ev7a.activeBottleneck)),
      'Stage 7 text has zero snake_case'
    );

    // Build modular starship hull + launch victory -> 100%
    placeStruct(s, x + 8, y + 2, 'ship_reactor');
    placeStruct(s, x + 9, y + 2, 'ship_beam');
    placeStruct(s, x + 10, y + 2, 'ship_engine');
    placeStruct(s, x + 8, y + 3, 'ship_ai_core');
    placeStruct(s, x + 9, y + 3, 'ship_casket');
    markGridDirty(s);
    const ev7b = evaluateCivilizationMission(s);
    check(ev7b.stage === 7 && ev7b.stageProgressPct > ev7a.stageProgressPct, 'Building starship modules raises Stage 7 progress');

    s.victory = true;
    const ev7c = evaluateCivilizationMission(s);
    check(
      ev7c.stage === 7 && ev7c.progressPct === 100 && ev7c.activeBottleneck === null,
      `Off-world launch victory reaches 100% with no bottleneck (got pct=${ev7c.progressPct})`
    );
  }

  // =========================================================================
  // 3. Anti-Stuck Chopping / Mining / Farming Watchdog (<= 3.5s & 45s Blacklist)
  // =========================================================================
  {
    check(WORK_STALL_THRESHOLD_SEC === 3.0, 'Stall threshold is 3.0 sim seconds');
    check(UNREACHABLE_TILE_BLACKLIST_SEC === 45.0, 'Unreachable tile blacklist is 45 sim seconds');

    // 3A. Chopping stall: walled-in unreachable tree -> breaks at 3.2s, blacklists 45s, redirects to nearest reachable tree
    const s = makeCleanColony(4602, { day: 10, crewCount: 1 });
    const pawn = s.pawns[0];
    const { x, y } = s.landing!;
    pawn.x = x + 0.5;
    pawn.y = y + 0.5;

    // Create unreachable walled-in tree at (x+6, y)
    const bx = x + 6;
    const by = y;
    s.tiles[by][bx].natural = 'tree';
    s.tiles[by][bx].naturalHp = 100;
    s.tiles[by][bx].designation = 'chop';
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        placeStruct(s, bx + dx, by + dy, 'stone_wall');
      }
    }

    // Create two reachable designated trees: nearer at (x+2, y) and farther at (x+2, y+5)
    const nearX = x + 2;
    const nearY = y;
    s.tiles[nearY][nearX].natural = 'tree';
    s.tiles[nearY][nearX].naturalHp = 100;
    s.tiles[nearY][nearX].designation = 'chop';

    s.tiles[y + 5][x + 2].natural = 'tree';
    s.tiles[y + 5][x + 2].naturalHp = 100;
    s.tiles[y + 5][x + 2].designation = 'chop';
    markGridDirty(s);

    pawn.job = { type: 'chop', targetX: bx, targetY: by, progress: 0, progressMax: 100, label: 'Chopping timber' };

    // t = 6000: initial observation
    s.gameTime = 6000;
    const r0 = detectAndBreakWorkStalls(s);
    check(r0.checkedPawns === 1 && r0.stallsBroken === 0, 'Initial chop observation does not break immediately');

    // t = 6002.5: under 3.0s -> still waiting
    s.gameTime = 6002.5;
    const r1 = detectAndBreakWorkStalls(s);
    check(r1.stallsBroken === 0 && pawn.job.targetX === bx, 'No stall break before 3.0s threshold');

    // t = 6003.2: > 3.0s (within 3.5s!) -> stall broken, blacklisted 45s, redirected to nearest reachable tree
    s.gameTime = 6003.2;
    const r2 = detectAndBreakWorkStalls(s);
    check(r2.stallsBroken === 1 && r2.reassignedCount === 1, 'Chopping stall breaks within 3.5s and redirects');
    check(
      isWorkTileBlacklisted(s, bx, by),
      'Unreachable tree tile is blacklisted after stall break'
    );
    check(
      r2.events[0]?.blacklistUntil === 6003.2 + 45,
      `Blacklist duration is exactly 45 sim seconds (got ${r2.events[0]?.blacklistUntil})`
    );
    check(
      pawn.job.type === 'chop' && pawn.job.targetX === nearX && pawn.job.targetY === nearY,
      `Pawn redirected to nearest reachable tree (${nearX},${nearY}), got (${pawn.job.targetX},${pawn.job.targetY})`
    );

    // Blacklist remains active at +44s, expires after +45s
    s.gameTime = 6003.2 + 44.0;
    check(isWorkTileBlacklisted(s, bx, by), 'Blacklist still active at +44s');
    s.gameTime = 6003.2 + 45.5;
    check(!isWorkTileBlacklisted(s, bx, by), 'Blacklist expires cleanly after 45s');
    check(getBlacklistedWorkTiles(s).length === 0, 'Expired blacklist entries pruned automatically');

    // 3B. Mining stall: walled-in steel_ore -> breaks at 3.3s & redirects to nearest reachable steel_ore
    const mx = x - 6;
    const my = y;
    s.tiles[my][mx].natural = 'steel_ore';
    s.tiles[my][mx].naturalHp = 100;
    s.tiles[my][mx].designation = 'mine';
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        placeStruct(s, mx + dx, my + dy, 'stone_wall');
      }
    }
    const nearMineX = x - 2;
    const nearMineY = y;
    s.tiles[nearMineY][nearMineX].natural = 'steel_ore';
    s.tiles[nearMineY][nearMineX].naturalHp = 100;
    s.tiles[nearMineY][nearMineX].designation = 'mine';
    markGridDirty(s);

    pawn.job = { type: 'mine', targetX: mx, targetY: my, progress: 0, progressMax: 100, label: 'Mining steel ore' };
    s.gameTime = 6200;
    detectAndBreakWorkStalls(s);
    s.gameTime = 6203.3;
    const rm = detectAndBreakWorkStalls(s);
    check(rm.stallsBroken === 1 && rm.reassignedCount === 1, 'Mining stall breaks within 3.5s');
    check(
      isWorkTileBlacklisted(s, mx, my),
      'Unreachable ore tile is blacklisted for 45s'
    );
    check(
      pawn.job.type === 'mine' && pawn.job.targetX === nearMineX && pawn.job.targetY === nearMineY,
      `Miner redirected to nearest reachable ore tile (${nearMineX},${nearMineY})`
    );

    // 3C. Farming (sow) stall with NO alternate tile -> cleanly releases to idle without crashing
    const fx = x;
    const fy = y + 6;
    s.tiles[fy][fx].zone = 'grow';
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        placeStruct(s, fx + dx, fy + dy, 'stone_wall');
      }
    }
    markGridDirty(s);

    pawn.job = { type: 'sow', targetX: fx, targetY: fy, progress: 0, progressMax: 1.1, label: 'Sowing crops' };
    s.gameTime = 6400;
    detectAndBreakWorkStalls(s);
    s.gameTime = 6403.4;
    const rf = detectAndBreakWorkStalls(s);
    check(
      rf.stallsBroken === 1 && rf.events[0]?.releasedToIdle === true && pawn.job.type === 'idle',
      'Farming stall with no alternate grow tile cleanly releases pawn to idle'
    );
    check(isWorkTileBlacklisted(s, fx, fy), 'Unreachable grow tile blacklisted for 45s');

    // 3D. Active progressing pawn is NEVER interrupted
    pawn.job = { type: 'chop', targetX: nearX, targetY: nearY, progress: 0, progressMax: 100, label: 'Chopping timber' };
    s.gameTime = 6500;
    detectAndBreakWorkStalls(s);
    s.gameTime = 6502.0;
    pawn.job.progress = 25;
    s.tiles[nearY][nearX].naturalHp = 75;
    const rp1 = detectAndBreakWorkStalls(s);
    s.gameTime = 6504.5;
    pawn.job.progress = 60;
    s.tiles[nearY][nearX].naturalHp = 40;
    const rp2 = detectAndBreakWorkStalls(s);
    check(
      rp1.stallsBroken === 0 && rp2.stallsBroken === 0 && pawn.job.type === 'chop',
      'Actively progressing chopper is never interrupted by anti-stuck watchdog'
    );

    // 3E. releaseIndustry clears WeakMap blacklist state cleanly
    releaseIndustry(s);
    check(
      getBlacklistedWorkTiles(s).length === 0,
      'releaseIndustry clears all civilizationMissionDirector WeakMap blacklist state'
    );
  }

  // =========================================================================
  // 4. Tech Completion Strategist (electricity -> armory -> precision_turrets -> fabrication/bionics -> starship)
  // =========================================================================
  {
    const s = makeCleanColony(4603, { day: 14 });
    const { x, y } = s.landing!;
    // Build Stage 1 baseline + research desk
    const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
    for (const c of dorm.cells) {
      placeStruct(s, x + c.dx - 2, y + c.dy - 6, c.structure as Structure['type']);
    }
    placeStruct(s, x, y + 2, 'campfire');
    placeStruct(s, x - 3, y + 2, 'research_bench');
    for (let i = 0; i < 4; i++) s.tiles[y + 3][x + i].zone = 'grow';
    markGridDirty(s);

    const t1 = chooseNextMissionTech(s);
    check(t1.techId === 'electricity' && t1.prerequisitesMet, `Step 1 chooses electricity (got ${t1.techId})`);
    check(!SNAKE_CASE_RE.test(t1.reason), 'Tech recommendation reason has zero snake_case');

    // Unlock electricity + power + forge -> Stage 3 chooses armory
    s.research.unlocked.electricity = true;
    placeStruct(s, x - 5, y + 2, 'solar_panel');
    placeStruct(s, x - 4, y + 2, 'battery');
    placeStruct(s, x - 3, y + 3, 'forge');
    markGridDirty(s);

    const t2 = chooseNextMissionTech(s);
    check(t2.techId === 'armory' && t2.prerequisitesMet, `Step 2 chooses armory (got ${t2.techId})`);

    // Unlock armory + arm crew + perimeter -> Stage 4 chooses precision_turrets
    s.research.unlocked.armory = true;
    for (const p of s.pawns) {
      p.weapon = 'rifle';
      p.hasArmor = true;
    }
    for (let i = 0; i < 8; i++) placeStruct(s, x - 6 + i, y + 6, 'sandbag');
    markGridDirty(s);

    const t3 = chooseNextMissionTech(s);
    check(
      t3.techId === 'precision_turrets' && t3.prerequisitesMet,
      `Step 3 chooses precision_turrets (got ${t3.techId})`
    );

    // Unlock precision_turrets + deep_drilling -> deep tech spine chooses fabrication, then bionic_surgery!
    s.research.unlocked.precision_turrets = true;
    s.research.unlocked.stonecutting = true;
    s.research.unlocked.medicine_craft = true;
    s.livingExpansion = {
      deepTech: {
        unlocked: ['primitive_smithing', 'stonecutting', 'electricity', 'geothermal_power', 'deep_drilling', 'armory', 'precision_turrets'],
      },
    };
    const t4 = chooseNextMissionTech(s);
    check(
      t4.deepTechId === 'fabrication',
      `Deep tech spine prioritizes fabrication after deep_drilling (got ${t4.deepTechId})`
    );

    s.livingExpansion.deepTech!.unlocked!.push('fabrication', 'wood_prosthetics', 'medicine_craft', 'steel_prosthetics');
    const t4b = chooseNextMissionTech(s);
    check(
      t4b.deepTechId === 'bionic_surgery',
      `Deep tech spine prioritizes bionic_surgery after fabrication & steel_prosthetics (got ${t4b.deepTechId})`
    );

    // Advance to Stage 6 -> chooses starship
    placeStruct(s, x + 5, y + 6, 'turret');
    buildEnclosedRoom(s, x + 4, y - 6, 4, 4, 'tavern_bar');
    buildEnclosedRoom(s, x - 8, y - 6, 4, 4, 'table');
    s.research.unlocked.horticulture = true;
    s.research.unlocked.weaving = true;
    markGridDirty(s);

    const t5 = chooseNextMissionTech(s);
    check(t5.techId === 'starship' && t5.prerequisitesMet, `Stage 6 chooses starship (got ${t5.techId})`);

    // Unlock all 12 core techs -> techId === null
    for (const def of TECH_TREE) s.research.unlocked[def.id] = true;
    const tDone = chooseNextMissionTech(s);
    check(tDone.techId === null, 'Returns null core techId when all 12 core techs are unlocked');
  }

  // =========================================================================
  // 5. AutoIndustry Wiring & Legacy Guards (Day 1-9, Suites 61, 105, 106, 110)
  // =========================================================================
  {
    check(AUTO_CIV_MISSION_MIN_DAY === 10, 'Auto Civilization Mission tech selection gated to Day 10+');
    check(AUTO_CIV_MISSION_TECH_COOLDOWN_SEC === 10, 'Tech selection cooldown is 10s');

    // 5A. Day 9 strictly gated out (Day 1-9 untouched)
    const d9 = makeCleanColony(4604, { day: 9 });
    placeStruct(d9, d9.landing!.x - 2, d9.landing!.y + 1, 'research_bench');
    markGridDirty(d9);
    enableAutopilot(d9);
    const rDay9 = stepAutonomousCivilizationMission(d9);
    check(!rDay9.acted && rDay9.reason === 'day_gate' && d9.research.activeTech === null, 'Day 9 strictly gated out');

    // 5B. Suite 61 silence: handsFree without autopilot.enabled NEVER acts
    const quiet = makeCleanColony(4605, { day: 12 });
    placeStruct(quiet, quiet.landing!.x - 2, quiet.landing!.y + 1, 'research_bench');
    markGridDirty(quiet);
    startHandsFree(quiet); // autopilot.enabled is NOT set
    const rQuietMission = stepAutonomousCivilizationMission(quiet);
    const rQuietWatch = stepAutonomousWorkStallWatchdog(quiet);
    check(
      !rQuietMission.acted && rQuietMission.reason === 'not_permitted',
      'Suite 61 silence: handsFree without autopilot.enabled blocks mission tech selection'
    );
    check(
      rQuietWatch.checkedPawns === 0 && rQuietWatch.stallsBroken === 0,
      'Suite 61 silence: handsFree without autopilot.enabled blocks watchdog'
    );

    // 5C. Active trader care guard
    const traderState = makeCleanColony(4606, { day: 12 });
    placeStruct(traderState, traderState.landing!.x - 2, traderState.landing!.y + 1, 'research_bench');
    markGridDirty(traderState);
    enableAutopilot(traderState);
    traderState.care = { active: { kind: 'trader' } } as GameState['care'];
    const rTrader = stepAutonomousCivilizationMission(traderState);
    check(!rTrader.acted && rTrader.reason === 'trader_care', 'Active trader care strictly blocks mission tech selection');

    // 5D. Suite 110 weaponQueue shield
    const wqState = makeCleanColony(4607, { day: 12 });
    placeStruct(wqState, wqState.landing!.x - 2, wqState.landing!.y + 1, 'research_bench');
    placeStruct(wqState, wqState.landing!.x - 1, wqState.landing!.y + 1, 'forge');
    markGridDirty(wqState);
    enableAutopilot(wqState);
    const queued = queueWeapon(wqState, 'bow', false);
    check(queued && weaponQueue(wqState).length > 0, 'Queued bow for Suite 110 shield verification');
    const rWq = stepAutonomousCivilizationMission(wqState);
    check(!rWq.acted && rWq.reason === 'weapon_queue_shield', 'Suite 110 weaponQueue shield blocks mission tech selection');

    // 5E. Suite 105 housing recovery guard
    const dormState = makeCleanColony(4608, { day: 12 });
    placeStruct(dormState, dormState.landing!.x - 2, dormState.landing!.y + 1, 'research_bench');
    markGridDirty(dormState);
    enableAutopilot(dormState);
    dormState.autonomy!.projects.push({
      id: 'p_dorm_test',
      version: 1,
      goal: 'dorm',
      status: 'gathering',
      title: 'Shelter',
      reason: 'Housing recovery',
      cost: { wood: 40 },
      marked: [],
    } as NonNullable<GameState['autonomy']>['projects'][number]);
    const rDorm = stepAutonomousCivilizationMission(dormState);
    check(!rDorm.acted && rDorm.reason === 'housing_recovery_active', 'Suite 105 housing recovery guard respected');

    // 5F. Winter parka swap shield
    const winterState = makeCleanColony(4609, { day: 12 });
    winterState.season = 'winter';
    placeStruct(winterState, winterState.landing!.x - 2, winterState.landing!.y + 1, 'research_bench');
    markGridDirty(winterState);
    enableAutopilot(winterState);
    winterState.pawns[0].worn = undefined;
    const rWinter = stepAutonomousCivilizationMission(winterState);
    check(!rWinter.acted && rWinter.reason === 'winter_parka_shield', 'Winter parka swap shield respected');

    // 5G. Suite 106 player research priority guard (never overwrites valid activeTech)
    const activeState = makeCleanColony(4610, { day: 12 });
    placeStruct(activeState, activeState.landing!.x - 2, activeState.landing!.y + 1, 'research_bench');
    markGridDirty(activeState);
    enableAutopilot(activeState);
    activeState.research.activeTech = 'medicine_craft';
    const rActive = stepAutonomousCivilizationMission(activeState);
    check(
      !rActive.acted &&
        rActive.reason === 'active_tech_in_progress' &&
        activeState.research.activeTech === 'medicine_craft',
      'Suite 106 guard: valid player activeTech is never overwritten'
    );

    // 5H. End-to-end stepAutoIndustry wiring on Day 12: selects electricity with ZERO resource debit & breaks work stall
    const live = makeCleanColony(4611, { day: 12, wood: 140, steel: 140, crewCount: 1 });
    const lx = live.landing!.x;
    const ly = live.landing!.y;
    const dorm = ROOM_PREFABS.find((p) => p.id === 'dorm_3bed')!;
    for (const c of dorm.cells) {
      placeStruct(live, lx + c.dx - 2, ly + c.dy - 6, c.structure as Structure['type']);
    }
    placeStruct(live, lx, ly + 2, 'campfire');
    placeStruct(live, lx - 3, ly + 2, 'research_bench');
    for (let i = 0; i < 4; i++) live.tiles[ly + 3][lx + i].zone = 'grow';

    // Set up stalled chopper on walled-in tree + nearby reachable tree
    const stuckX = lx + 6;
    const stuckY = ly;
    live.tiles[stuckY][stuckX].natural = 'tree';
    live.tiles[stuckY][stuckX].naturalHp = 100;
    live.tiles[stuckY][stuckX].designation = 'chop';
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (dx === 0 && dy === 0) continue;
        placeStruct(live, stuckX + dx, stuckY + dy, 'stone_wall');
      }
    }
    live.tiles[ly][lx + 2].natural = 'tree';
    live.tiles[ly][lx + 2].naturalHp = 100;
    live.tiles[ly][lx + 2].designation = 'chop';
    markGridDirty(live);

    enableAutopilot(live);
    live.pawns[0].job = {
      type: 'chop',
      targetX: stuckX,
      targetY: stuckY,
      progress: 0,
      progressMax: 100,
      label: 'Chopping timber',
    };
    const woodBefore = live.resources.wood;
    const steelBefore = live.resources.steel;

    live.gameTime = 7200;
    const directRes = stepAutonomousCivilizationMission(live);
    check(
      directRes.acted && live.research.activeTech === 'electricity',
      `stepAutonomousCivilizationMission selects electricity on idle research bench (got ${live.research.activeTech})`
    );
    check(
      live.resources.wood === woodBefore && live.resources.steel === steelBefore,
      'Mission tech selection has zero freebies and zero unauthorized resource debits'
    );

    // Run stepAutoIndustry for initial stall observation, then advance 3.2s -> breaks chopping stall!
    stepAutoIndustry(live);
    live.gameTime = 7203.2;
    stepAutoIndustry(live);
    check(
      isWorkTileBlacklisted(live, stuckX, stuckY) &&
        live.pawns[0].job.type === 'chop' &&
        live.pawns[0].job.targetX === lx + 2 &&
        live.pawns[0].job.targetY === ly,
      'stepAutoIndustry runs anti-stuck watchdog and redirects stalled chopper within 3.5s'
    );

    // Cooldown verification after tech finishes
    live.research.unlocked.electricity = true;
    const rCool = stepAutonomousCivilizationMission(live);
    check(!rCool.acted && rCool.reason === 'cooldown', 'Tech strategist respects 10s cooldown');
    live.gameTime = 7211;
    stepAutoIndustry(live);
    check(
      live.research.activeTech !== null && live.research.activeTech !== 'electricity',
      `After cooldown, stepAutoIndustry queues next mission tech automatically (got ${live.research.activeTech})`
    );

    releaseIndustry(live);
  }

  const passed = failures.length === 0;
  const summary = passed
    ? `Wave 46 Track 2 Tech, Anti-Stuck & Civilization Mission Director: ${assertions} assertions passed across all 7 Civilization Stages, <=3.5s chopping/mining/farming stall breaker with 45s unreachable tile blacklist, prerequisite-ready tech completion spine (electricity->armory->precision_turrets->fabrication/bionics->starship), and full Day 1-9 / Suite 61 / 105 / 106 / 110 guard isolation.`
    : `Wave 46 Track 2 FAILED (${failures.length} failure(s)): ${failures.slice(0, 6).join(' | ')}`;

  return { passed, assertions, summary };
}

const isCli =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1]?.endsWith('wave46TechCivMission.test.ts');

if (isCli) {
  const res = runWave46TechCivMissionTests();
  if (res.passed) {
    console.log(`PASS (${res.assertions} assertions): ${res.summary}`);
  } else {
    console.error(`FAIL (${res.assertions} assertions): ${res.summary}`);
    process.exit(1);
  }
}
