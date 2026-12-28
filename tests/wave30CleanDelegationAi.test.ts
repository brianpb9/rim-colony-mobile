import { researchOnly } from '../src/game/ai/scholar';
import {
  chooseUtilityJob,
  findAvailableSafeJobs,
  measureColonyIdleReport,
  resetColonyIdleTelemetry,
} from '../src/game/ai/utility';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES, TECH_TREE } from '../src/game/constants';
import { setPawnPriority, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import type { GameState, RoleType, Structure } from '../src/game/types';
import { runWave12SmartSimsTests } from './wave12SmartSims.test';

function makeCampFixture(seed = 30101): GameState {
  const s = createInitialGameState(
    `Wave30CleanDelegation-${seed}`,
    'temperate',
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
  Object.assign(s, {
    day: 4,
    hour: 11,
    season: 'spring',
    gameTime: 360,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e6,
    weather: { type: 'clear', endsAt: 1e6 },
  });
  if (s.autonomy) s.autonomy.nextCheck = 1e6;
  Object.assign(s.resources, {
    wood: 180,
    steel: 120,
    stone: 90,
    meal: 24,
    raw_food: 24,
    medicine: 6,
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
        designation: 'none',
        structure: null,
        blueprint: null,
        fire: 0,
        filth: 0,
      });
    }
  }

  for (let i = 0; i < s.pawns.length; i++) {
    const p = s.pawns[i];
    Object.assign(p, {
      x: 24.5 + i * 0.8,
      y: 24.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 92,
      rest: 92,
      joy: 82,
      social: 82,
      mentalBreakUntil: 0,
      carrying: null,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      schedule: 'standard',
      illness: null,
      thoughts: [],
      memories: [],
      lastAiEval: 0,
      idleWaitUntil: 0,
      trait: 'Optimist',
    });
    delete p.promiseBrokenAtDay;
    delete p.awayOnExpeditionId;
    p.roles = {
      builder: true,
      miner: true,
      grower: true,
      cook: true,
      doctor: true,
      hauler: true,
      researcher: true,
    };
    p.priorities = {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
    p.skills.construction = 6;
    p.skills.intellectual = 8;
    p.skills.mining = 6;
    p.skills.growing = 6;
    p.skills.cooking = 6;
  }

  markGridDirty(s);
  resetColonyIdleTelemetry(s);
  return s;
}

function buildEnclosedRoom(
  s: GameState,
  x0: number,
  y0: number,
  w: number,
  h: number,
  interiorStructure?: { dx: number; dy: number; type: Structure['type'] }
): { centerX: number; centerY: number; doorX: number; doorY: number } {
  const doorDx = Math.floor(w / 2);
  const doorDy = h - 1;
  for (let dy = 0; dy < h; dy++) {
    for (let dx = 0; dx < w; dx++) {
      const edge = dx === 0 || dy === 0 || dx === w - 1 || dy === h - 1;
      const t = s.tiles[y0 + dy][x0 + dx];
      if (edge) {
        const type: Structure['type'] = dx === doorDx && dy === doorDy ? 'door' : 'wood_wall';
        t.structure = { type, hp: STRUCTURES[type].maxHp, maxHp: STRUCTURES[type].maxHp };
      } else {
        t.terrain = 'wood_floor';
      }
    }
  }
  if (interiorStructure) {
    const st = interiorStructure.type;
    s.tiles[y0 + interiorStructure.dy][x0 + interiorStructure.dx].structure = {
      type: st,
      hp: STRUCTURES[st].maxHp,
      maxHp: STRUCTURES[st].maxHp,
    };
  }
  markGridDirty(s);
  return {
    centerX: x0 + Math.floor(w / 2),
    centerY: y0 + Math.floor(h / 2),
    doorX: x0 + doorDx,
    doorY: y0 + doorDy,
  };
}

export async function runWave30CleanDelegationAiTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave30CleanDelegationAi · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // (a) Post-Raid Bloody Hospital/Kitchen/Bedroom Cleaning Priority & Scoring
  // =========================================================================
  {
    const s = makeCampFixture(30101);
    s.pawns = [s.pawns[0]];
    const worker = s.pawns[0];
    worker.x = 24.5;
    worker.y = 24.5;
    worker.skills.intellectual = 8;

    // Place a research bench with active tech right next to the worker (dist = 2)
    s.tiles[24][26].structure = {
      type: 'research_bench',
      hp: STRUCTURES.research_bench.maxHp,
      maxHp: STRUCTURES.research_bench.maxHp,
    };
    s.research.activeTech = 'electricity';

    // Place outdoor yard filth VERY close (dist = 2)
    s.tiles[24][22].filth = 0.85;

    // Build an enclosed Hospital FARTHER away (y = 14..18, x = 22..26 -> dist ~8) with blood = 0.8
    const hosp = buildEnclosedRoom(s, 22, 14, 5, 5, { dx: 1, dy: 1, type: 'med_bed' });
    s.tiles[hosp.centerY][hosp.centerX].filth = 0.8;

    // Build an enclosed Bedroom at x = 30..34, y = 22..26 with moderate indoor filth = 0.5
    const bedroom = buildEnclosedRoom(s, 30, 22, 5, 5, { dx: 1, dy: 1, type: 'bed' });
    s.tiles[bedroom.centerY][bedroom.centerX].filth = 0.5;

    markGridDirty(s);

    // 1. Hospital blood (0.8) MUST beat both research desk and closer outdoor yard dirt!
    const pickedHosp = chooseUtilityJob(s, worker, 19, true);
    check(
      pickedHosp &&
        worker.job.type === 'clean' &&
        worker.job.targetX === hosp.centerX &&
        worker.job.targetY === hosp.centerY,
      `Post-raid bloody hospital must be prioritized over research & closer outdoor dirt (got ${worker.job.type} @ ${worker.job.targetX},${worker.job.targetY})`
    );
    const cleanTrace = worker.lastDecisionTrace?.find((e) => e.chosen);
    check(
      cleanTrace !== undefined && cleanTrace.score >= 72,
      `Heavy hospital blood clean score must include +22 urgency boost (>=72, got ${cleanTrace?.score})`
    );

    // 2. Step simulation to verify the colonist physically walks to the hospital and scrubs filth to 0
    for (let i = 0; i < 360 && (s.tiles[hosp.centerY][hosp.centerX].filth ?? 0) > 0; i++) {
      stepSimulation(s, 1 / 30);
    }
    check(
      (s.tiles[hosp.centerY][hosp.centerX].filth ?? 0) === 0,
      `Colonist must actually scrub hospital blood to 0 in live sim (got ${s.tiles[hosp.centerY][hosp.centerX].filth})`
    );

    // 3. Once hospital is spotless, indoor bedroom filth (0.5) MUST be cleaned BEFORE closer outdoor yard dirt (0.85)!
    s.research.activeTech = null; // isolate cleaning target ordering
    worker.x = 24.5;
    worker.y = 24.5;
    worker.job = { type: 'idle', label: 'Idle' };
    worker.path = [];
    markGridDirty(s);
    const pickedBedroom = chooseUtilityJob(s, worker, 19, true);
    check(
      pickedBedroom &&
        worker.job.type === 'clean' &&
        worker.job.targetX === bedroom.centerX &&
        worker.job.targetY === bedroom.centerY,
      `Indoor bedroom filth (0.5) must be cleaned BEFORE closer outdoor yard dirt (got ${worker.job.type} @ ${worker.job.targetX},${worker.job.targetY})`
    );
    const indoorTrace = worker.lastDecisionTrace?.find((e) => e.chosen);
    check(
      indoorTrace !== undefined && indoorTrace.score >= 66,
      `Indoor filth >= 0.35 must receive +14 urgency boost (prio 2 -> 66, got ${indoorTrace?.score})`
    );

    // 4. haulPrio === 0 fallback: idle-prone worker with no urgent build/farm/cook/tend scrubs indoor blood >= 0.65
    const sZeroHaul = makeCampFixture(30102);
    sZeroHaul.pawns = [sZeroHaul.pawns[0]];
    const nonHauler = sZeroHaul.pawns[0];
    setPawnPriority(sZeroHaul, nonHauler.id, 'hauler', 0);
    sZeroHaul.tiles[24][26].structure = {
      type: 'research_bench',
      hp: STRUCTURES.research_bench.maxHp,
      maxHp: STRUCTURES.research_bench.maxHp,
    };
    sZeroHaul.research.activeTech = 'electricity';
    const kitchen = buildEnclosedRoom(sZeroHaul, 22, 16, 5, 5, { dx: 1, dy: 1, type: 'stove' });
    sZeroHaul.tiles[kitchen.centerY][kitchen.centerX].filth = 0.8;
    markGridDirty(sZeroHaul);

    const scrubbedBlood = chooseUtilityJob(sZeroHaul, nonHauler, 19, true);
    check(
      scrubbedBlood &&
        nonHauler.job.type === 'clean' &&
        nonHauler.job.targetX === kitchen.centerX &&
        nonHauler.job.targetY === kitchen.centerY,
      `Idle-prone colonist with haulPrio=0 and no urgent core work must scrub indoor blood >= 0.65 (got ${nonHauler.job.type})`
    );

    // 5. Same haulPrio === 0 colonist MUST still prioritize urgent build blueprint over emergency blood clean
    sZeroHaul.tiles[25][25].blueprint = {
      structure: 'wood_wall',
      progress: 0,
      workRequired: STRUCTURES.wood_wall.work,
    };
    markGridDirty(sZeroHaul);
    nonHauler.job = { type: 'idle', label: 'Idle' };
    nonHauler.path = [];
    chooseUtilityJob(sZeroHaul, nonHauler, 19, true);
    check(
      nonHauler.job.type === 'build',
      `haulPrio=0 colonist must NOT clean when urgent build work exists (got ${nonHauler.job.type})`
    );

    // 6. Same haulPrio === 0 colonist MUST NOT sweep outdoor dirt (only indoor blood >= 0.65 qualifies)
    sZeroHaul.tiles[25][25].blueprint = null;
    sZeroHaul.tiles[kitchen.centerY][kitchen.centerX].filth = 0;
    sZeroHaul.tiles[24][22].filth = 0.9; // outdoors
    markGridDirty(sZeroHaul);
    nonHauler.job = { type: 'idle', label: 'Idle' };
    nonHauler.path = [];
    chooseUtilityJob(sZeroHaul, nonHauler, 19, true);
    check(
      nonHauler.job.type !== 'clean',
      `haulPrio=0 colonist must NOT sweep outdoor dirt (got ${nonHauler.job.type})`
    );

    // 7. Total priority-0 lock (ALL roles disabled) must NEVER clean even indoor blood
    const sAllOff = makeCampFixture(30103);
    sAllOff.pawns = [sAllOff.pawns[0]];
    const locked = sAllOff.pawns[0];
    for (const r of Object.keys(locked.roles) as RoleType[]) {
      setPawnPriority(sAllOff, locked.id, r, 0);
    }
    const lockedRoom = buildEnclosedRoom(sAllOff, 22, 16, 5, 5, { dx: 1, dy: 1, type: 'bed' });
    sAllOff.tiles[lockedRoom.centerY][lockedRoom.centerX].filth = 0.9;
    markGridDirty(sAllOff);
    chooseUtilityJob(sAllOff, locked, 19, true);
    check(
      locked.job.type !== 'clean',
      `Colonist with ALL work roles=0 must stay work-locked even with indoor blood (got ${locked.job.type})`
    );
  }

  // =========================================================================
  // (b) Damaged Wooden Walls (<50% & <75% HP) Outscore Research / Wander
  // =========================================================================
  {
    const s = makeCampFixture(30104);
    s.pawns = [s.pawns[0]];
    const builder = s.pawns[0];
    builder.x = 24.5;
    builder.y = 24.5;
    builder.skills.construction = 6;
    builder.skills.intellectual = 9;
    s.tiles[24][26].structure = {
      type: 'research_bench',
      hp: STRUCTURES.research_bench.maxHp,
      maxHp: STRUCTURES.research_bench.maxHp,
    };
    s.tiles[24][23].structure = {
      type: 'campfire',
      hp: STRUCTURES.campfire.maxHp,
      maxHp: STRUCTURES.campfire.maxHp,
    };
    s.research.activeTech = 'electricity';

    // Place a scratched table (90% HP) VERY close (dist 2) and a critical wall breach (35% HP) farther (dist 7)
    s.tiles[26][24].structure = {
      type: 'table',
      hp: Math.floor(STRUCTURES.table.maxHp * 0.9),
      maxHp: STRUCTURES.table.maxHp,
    };
    const breachedWall = s.tiles[24][17];
    breachedWall.structure = {
      type: 'wood_wall',
      hp: Math.floor(STRUCTURES.wood_wall.maxHp * 0.35),
      maxHp: STRUCTURES.wood_wall.maxHp,
    };
    markGridDirty(s);

    // 1. Critical breach (<50% HP) beats research, wander, AND closer 90%-HP cosmetic scratch
    const pickedCritical = chooseUtilityJob(s, builder, 19, true);
    check(
      pickedCritical &&
        builder.job.type === 'repair' &&
        builder.job.targetX === breachedWall.x &&
        builder.job.targetY === breachedWall.y,
      `Critical wooden wall breach (<50% HP) must outscore research & cosmetic scratch (got ${builder.job.type} @ ${builder.job.targetX},${builder.job.targetY})`
    );
    const critTrace = builder.lastDecisionTrace?.find((e) => e.chosen);
    check(
      critTrace !== undefined && critTrace.score >= 74 && critTrace.reason.includes('+18'),
      `Critical breach repair must carry +18 urgency boost (got score=${critTrace?.score}, reason="${critTrace?.reason}")`
    );

    // 2. Evening hearth hour (19:00): critical <50% wall breach STILL beats evening hearth/research!
    s.hour = 19;
    builder.job = { type: 'idle', label: 'Idle' };
    builder.path = [];
    chooseUtilityJob(s, builder, 19, true);
    check(
      builder.job.type === 'repair' && builder.job.targetX === breachedWall.x,
      `Critical wall breach (<50% HP) must still be repaired during evening hearth hour (got ${builder.job.type})`
    );

    // 3. Moderate structural damage (<75% HP, e.g. 65% HP wood_wall / wood_generator) gets +12 boost & beats research!
    s.hour = 11;
    breachedWall.structure = {
      type: 'wood_wall',
      hp: Math.floor(STRUCTURES.wood_wall.maxHp * 0.65),
      maxHp: STRUCTURES.wood_wall.maxHp,
    };
    markGridDirty(s);
    builder.job = { type: 'idle', label: 'Idle' };
    builder.path = [];
    chooseUtilityJob(s, builder, 19, true);
    const midTrace = builder.lastDecisionTrace?.find((e) => e.chosen);
    check(
      builder.job.type === 'repair' &&
        builder.job.targetX === breachedWall.x &&
        Boolean(midTrace?.reason.includes('+12')),
      `Damaged wall (<75% HP) must get +12 boost and beat research (got ${builder.job.type}, reason="${midTrace?.reason}")`
    );

    // 4. Live simulation actually repairs the breached wooden wall back to maxHp
    for (let i = 0; i < 360 && breachedWall.structure!.hp < breachedWall.structure!.maxHp; i++) {
      stepSimulation(s, 1 / 30);
    }
    check(
      breachedWall.structure!.hp === breachedWall.structure!.maxHp,
      `Builder must repair cracked wood_wall to full HP in live sim (got ${breachedWall.structure!.hp}/${breachedWall.structure!.maxHp})`
    );
  }

  // =========================================================================
  // (c) Anti-Endless-Research & Urgent Work Yield (activeTech=null / all done / low wood & steel / critical bp)
  // =========================================================================
  {
    const s = makeCampFixture(30105);
    s.pawns = [s.pawns[0], s.pawns[1]];
    const [generalist, specialist] = s.pawns;
    generalist.x = 24.5;
    generalist.y = 24.5;
    generalist.skills.intellectual = 9;
    generalist.skills.mining = 5;
    generalist.skills.growing = 5;
    generalist.skills.construction = 6;
    specialist.x = 25.5;
    specialist.y = 24.5;
    specialist.skills.intellectual = 7;

    s.tiles[24][26].structure = {
      type: 'research_bench',
      hp: STRUCTURES.research_bench.maxHp,
      maxHp: STRUCTURES.research_bench.maxHp,
    };
    markGridDirty(s);

    // 1. activeTech === null -> NEVER sit at research_bench, NEVER silently pick a tech, and 0 false avoidable idle!
    s.research.activeTech = null;
    chooseUtilityJob(s, generalist, 19, true);
    check(
      generalist.job.type !== 'research' && s.research.activeTech === null,
      `With activeTech === null, colonist must NOT sit at research_bench or silently auto-start tech (got ${generalist.job.type}, activeTech=${s.research.activeTech})`
    );
    const safeJobsNull = findAvailableSafeJobs(s, generalist, 19, true);
    check(
      !safeJobsNull.some((j) => j.jobType === 'research'),
      'findAvailableSafeJobs must not report research when activeTech === null'
    );
    const idleNull = measureColonyIdleReport(s);
    check(
      idleNull.totalAvoidableIdleSec === 0,
      `Zero false avoidable idle when activeTech === null (got ${idleNull.totalAvoidableIdleSec}s)`
    );

    // 2. All techs in TECH_TREE unlocked -> NEVER sit at research_bench even if activeTech were stale
    for (const tech of TECH_TREE) {
      s.research.unlocked[tech.id] = true;
    }
    s.research.activeTech = 'electricity';
    generalist.job = { type: 'idle', label: 'Idle' };
    generalist.path = [];
    s.tiles[24][22].natural = 'tree';
    s.tiles[24][22].naturalHp = 30;
    s.tiles[24][22].designation = 'chop';
    markGridDirty(s);
    chooseUtilityJob(s, generalist, 19, true);
    check(
      generalist.job.type === 'chop',
      `When all TECH_TREE techs are unlocked, colonist must leave desk for real chop work (got ${generalist.job.type})`
    );

    // Reset tech tree for urgent work yield checks
    for (const tech of TECH_TREE) {
      s.research.unlocked[tech.id] = false;
    }
    s.research.activeTech = 'electricity';

    // 3. Urgent low wood (< 25) + chop order -> generalist yields -12 from research_bench to chop!
    s.resources.wood = 14;
    s.hour = 17.5; // outside primeDayWork (8..17) to prove critical upkeep yield works all shift!
    generalist.job = { type: 'idle', label: 'Idle' };
    generalist.path = [];
    chooseUtilityJob(s, generalist, 19, true);
    const chopResAlt = generalist.lastDecisionTrace?.find((e) => e.jobType === 'research');
    check(
      generalist.job.type === 'chop',
      `Low wood (<25) with chop order must make generalist yield from research_bench to chop (got ${generalist.job.type})`
    );
    check(
      !chopResAlt || chopResAlt.reason.includes('-12'),
      `Research trace must explain -12 critical camp upkeep yield (got "${chopResAlt?.reason}")`
    );

    // 4. Urgent low steel (< 30) + mine order -> generalist yields -12 from research_bench to mine!
    s.resources.wood = 180;
    s.tiles[24][22].natural = 'none';
    s.tiles[24][22].designation = 'none';
    s.resources.steel = 18;
    s.tiles[24][21].natural = 'steel_ore';
    s.tiles[24][21].naturalHp = 50;
    s.tiles[24][21].designation = 'mine';
    markGridDirty(s);
    generalist.job = { type: 'idle', label: 'Idle' };
    generalist.path = [];
    chooseUtilityJob(s, generalist, 19, true);
    check(
      generalist.job.type === 'mine',
      `Low steel (<30) with mine order must make generalist yield from research_bench to mine (got ${generalist.job.type})`
    );

    // 5. Critical power/wall/ship blueprint -> generalist yields -12 from research_bench to build!
    s.resources.steel = 120;
    s.tiles[24][21].natural = 'none';
    s.tiles[24][21].designation = 'none';
    s.tiles[25][23].blueprint = {
      structure: 'solar_panel',
      progress: 0,
      workRequired: STRUCTURES.solar_panel.work,
    };
    markGridDirty(s);
    generalist.job = { type: 'idle', label: 'Idle' };
    generalist.path = [];
    chooseUtilityJob(s, generalist, 19, true);
    check(
      generalist.job.type === 'build',
      `Waiting power blueprint must make generalist yield from research_bench to build (got ${generalist.job.type})`
    );

    // 6. Dedicated researchOnly specialist STILL preserves >=81 floor and stays researching!
    for (const r of Object.keys(specialist.roles) as RoleType[]) {
      setPawnPriority(s, specialist.id, r, r === 'researcher' ? 4 : 0);
    }
    check(researchOnly(specialist), 'specialist must be researchOnly');
    specialist.job = { type: 'idle', label: 'Idle' };
    specialist.path = [];
    chooseUtilityJob(s, specialist, 19, true);
    const specTrace = specialist.lastDecisionTrace?.find((e) => e.chosen);
    check(
      specialist.job.type === 'research' && (specTrace?.score ?? 0) >= 81,
      `Dedicated researchOnly scholar must never be penalized below 81 floor (got ${specialist.job.type}, score=${specTrace?.score})`
    );

    // 7. Once urgent blueprints/orders clear, generalist returns cleanly to research_bench!
    s.tiles[25][23].blueprint = null;
    specialist.job = { type: 'idle', label: 'Idle' };
    generalist.job = { type: 'idle', label: 'Idle' };
    generalist.path = [];
    s.hour = 11;
    markGridDirty(s);
    chooseUtilityJob(s, generalist, 19, true);
    check(
      generalist.job.type === 'research',
      `Generalist must return cleanly to research_bench once urgent camp upkeep clears (got ${generalist.job.type})`
    );
  }

  // =========================================================================
  // (d) Suite 162 (wave12SmartSims — Seed 154001 Days 1-7) Stays 100% GREEN
  // =========================================================================
  {
    const suite162 = runWave12SmartSimsTests();
    check(
      suite162.assertions >= 20,
      `Suite 162 (wave12SmartSims) must stay 100% GREEN (assertions=${suite162.assertions})`
    );
    assertions += suite162.assertions;
  }

  return {
    passed: true,
    assertions,
    summary:
      'Post-raid hospital/kitchen/bedroom cleaning urgency (+14/+22) & indoor-first sorting, haulPrio=0 indoor blood fallback respecting locks, <75%/<50% wall repair boost (+12/+18), anti-endless-research (null/completed + -12 critical upkeep yield), and Suite 162 Seed 154001 Day 1-7 PASS',
  };
}
