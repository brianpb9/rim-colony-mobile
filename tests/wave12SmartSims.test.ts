import { activateAutopilot, stopAutopilot } from '../src/game/ai/autopilot';
import { findSocialVenueTile } from '../src/game/ai/roomDynamics';
import { researchOnly } from '../src/game/ai/scholar';
import { chooseUtilityJob, measureColonyIdleReport, resetColonyIdleTelemetry } from '../src/game/ai/utility';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { setPawnPriority, stepSimulation } from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import type { GameState, Pawn, RoleType, Structure } from '../src/game/types';

function makeSmartSimCamp(seed = 12001): GameState {
  const s = createInitialGameState(
    `Wave12SmartSims-${seed}`,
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
    day: 5,
    hour: 10,
    season: 'spring',
    gameTime: 400,
    speed: 1,
    groundItems: [],
    crashPods: [],
    nextEventAt: 1e6,
    weather: { type: 'clear', endsAt: 1e6 },
  });
  if (s.autonomy) s.autonomy.nextCheck = 1e6;
  Object.assign(s.resources, {
    wood: 300,
    steel: 150,
    stone: 120,
    meal: 30,
    raw_food: 30,
    medicine: 8,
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
      x: 24.5 + i * 0.6,
      y: 24.5,
      hp: p.maxHp,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 90,
      rest: 90,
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
    p.skills.construction = 7;
    p.skills.intellectual = 8;
    p.skills.growing = 6;
    p.skills.cooking = 6;
  }

  markGridDirty(s);
  resetColonyIdleTelemetry(s);
  return s;
}

function buildVenueRoom(
  s: GameState,
  x0: number,
  y0: number,
  venue: 'hearth_cafe' | 'game_hall' | 'tavern_bar'
) {
  for (let dy = 0; dy < 5; dy++) {
    for (let dx = 0; dx < 5; dx++) {
      const edge = dx === 0 || dy === 0 || dx === 4 || dy === 4;
      const t = s.tiles[y0 + dy][x0 + dx];
      if (edge) {
        const type: Structure['type'] = dy === 4 && dx === 2 ? 'door' : 'wood_wall';
        t.structure = { type, hp: STRUCTURES[type].maxHp, maxHp: STRUCTURES[type].maxHp };
      } else {
        t.terrain = 'wood_floor';
      }
    }
  }
  const hp = STRUCTURES[venue].maxHp;
  s.tiles[y0 + 2][x0 + 2].structure = { type: venue, hp, maxHp: hp };
  markGridDirty(s);
  return { x: x0 + 2, y: y0 + 2 };
}

function setStress(p: Pawn, stress: number) {
  (p as Pawn & { psychology?: { stress?: number } }).psychology = { stress };
}

export function runWave12SmartSimsTests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`wave12SmartSims · ${msg}`);
    assertions++;
  };

  // =========================================================================
  // 1. Time-of-Day, Cold Weather, Indoor Hall & Crowding Venue Rotation
  // =========================================================================
  {
    const s = makeSmartSimCamp(12001);
    // Place all 3 enclosed social halls equidistant from center (24.5, 24.5):
    // Cafe north (24, 18), Game Hall east (30, 24), Tavern south (24, 30) — all dist = 6.0!
    const cafePos = buildVenueRoom(s, 22, 16, 'hearth_cafe');
    const gamePos = buildVenueRoom(s, 28, 22, 'game_hall');
    const tavernPos = buildVenueRoom(s, 22, 28, 'tavern_bar');
    // Also place a closer outdoor horseshoe pin & dining table (dist = 2.0) to verify indoor hall bonus
    s.tiles[24][22].structure = { type: 'horseshoe_pin', hp: 60, maxHp: 60 };
    s.tiles[24][26].structure = { type: 'table', hp: 80, maxHp: 80 };
    markGridDirty(s);

    const p = s.pawns[0];
    p.x = 24.5;
    p.y = 24.5;
    p.joy = 78;
    p.trait = 'Fast Walker'; // even with a game_hall trait, morning/evening rotations must win!

    // Morning (09:00, temperate): prefers Hearth Cafe
    s.season = 'spring';
    s.biome = 'temperate';
    s.hour = 9;
    const morning = findSocialVenueTile(s, p);
    check(
      morning?.venueKind === 'hearth_cafe' && morning.indoors && morning.x === cafePos.x && morning.y === cafePos.y,
      `Morning (09:00) must prefer indoor Hearth Cafe (got ${morning?.venueKind})`
    );

    // Afternoon (14:00, temperate): prefers Entertainment Hall
    s.hour = 14;
    p.trait = 'Gourmand'; // even with a cafe trait, temperate afternoon rotation prefers Game Hall!
    const afternoon = findSocialVenueTile(s, p);
    check(
      afternoon?.venueKind === 'game_hall' && afternoon.indoors && afternoon.x === gamePos.x && afternoon.y === gamePos.y,
      `Afternoon (14:00) must prefer indoor Entertainment Hall (got ${afternoon?.venueKind})`
    );

    // Cold afternoon (Winter Tundra <= 10°C): prefers warm Hearth Cafe!
    s.season = 'winter';
    s.biome = 'tundra';
    s.hour = 14;
    const coldAfternoon = findSocialVenueTile(s, p);
    check(
      coldAfternoon?.venueKind === 'hearth_cafe' && coldAfternoon.indoors,
      `Cold weather (<= 10°C) must boost warm Hearth Cafe (got ${coldAfternoon?.venueKind})`
    );

    // Evening (19:00) & Night (02:00): prefers Frontier Tavern
    s.season = 'spring';
    s.biome = 'temperate';
    s.hour = 19;
    p.trait = 'Gourmand';
    const evening = findSocialVenueTile(s, p);
    check(
      evening?.venueKind === 'tavern_bar' && evening.indoors && evening.x === tavernPos.x && evening.y === tavernPos.y,
      `Evening (19:00) must prefer indoor Frontier Tavern (got ${evening?.venueKind})`
    );

    s.hour = 2;
    const night = findSocialVenueTile(s, p);
    check(
      night?.venueKind === 'tavern_bar' && night.indoors,
      `Night (02:00) must prefer indoor Frontier Tavern (got ${night?.venueKind})`
    );

    // Enclosed indoor hall beats outdoor hall of same kind even when outdoor is closer
    const sIndoor = makeSmartSimCamp(12002);
    buildVenueRoom(sIndoor, 22, 16, 'tavern_bar'); // indoor at (24, 18), dist 6
    sIndoor.tiles[22][24].structure = { type: 'tavern_bar', hp: 130, maxHp: 130 }; // outdoor at (24, 22), dist 2
    markGridDirty(sIndoor);
    sIndoor.hour = 19;
    const indoorPick = findSocialVenueTile(sIndoor, sIndoor.pawns[0]);
    check(
      indoorPick?.indoors === true && indoorPick.y === 18,
      `Enclosed indoor Tavern must beat closer outdoor Tavern bar (got indoors=${indoorPick?.indoors}, y=${indoorPick?.y})`
    );
  }

  // =========================================================================
  // 2. Colonists Actually Visit Tavern/Cafe/Game Hall & No play_pet Spam
  // =========================================================================
  {
    const s = makeSmartSimCamp(12003);
    buildVenueRoom(s, 22, 16, 'hearth_cafe');
    buildVenueRoom(s, 28, 22, 'game_hall');
    buildVenueRoom(s, 22, 28, 'tavern_bar');
    // Add colony pet Rex right next to pawn
    const rex: Pawn = {
      ...structuredClone(s.pawns[0]),
      id: 'pet-rex',
      name: 'Rex',
      faction: 'pet',
      x: 24.8,
      y: 24.8,
      job: { type: 'idle', label: 'Following crew' },
      path: [],
    };
    s.pawns.push(rex);
    markGridDirty(s);

    const p = s.pawns[0];
    // Evening social hour (19:00) with joy=82 (above old 80 threshold!) -> must decisively visit Frontier Tavern!
    s.hour = 19;
    p.joy = 82;
    setStress(p, 15);
    const pickedEve = chooseUtilityJob(s, p, 18, true);
    check(
      pickedEve && p.job.type === 'recreation' && p.job.label.includes('Tavern'),
      `Evening colonist with joy=82 must visit Frontier Tavern instead of idle/play_pet (got ${p.job.type}: ${p.job.label})`
    );
    const chosenEntry = p.lastDecisionTrace?.find((e) => e.chosen);
    check(
      chosenEntry !== undefined && chosenEntry.score >= 54 && chosenEntry.score <= 72,
      `Evening Tavern recreation score must be decisive 54..72 (got ${chosenEntry?.score})`
    );

    // Afternoon stressed colonist (hour=14, stress=50, joy=76) -> visits Entertainment Hall!
    s.hour = 14;
    p.job = { type: 'idle', label: 'Idle' };
    p.path = [];
    p.joy = 76;
    setStress(p, 50);
    const pickedStressed = chooseUtilityJob(s, p, 19, true);
    check(
      pickedStressed && p.job.type === 'recreation' && p.job.label.includes('Entertainment Hall'),
      `Stressed afternoon colonist (stress=50) must visit Entertainment Hall (got ${p.job.type}: ${p.job.label})`
    );

    // No play_pet spam during productive daytime hours when joyNeed <= 20 (even across 40 RNG draws!)
    s.hour = 11;
    p.joy = 90; // joyNeed = 10 <= 20
    setStress(p, 5);
    let petSpamCount = 0;
    const clock = { rng: 12003, sequence: 0, remainder: 0 };
    runWithClock(clock, () => {
      for (let i = 0; i < 40; i++) {
        p.job = { type: 'idle', label: 'Idle' };
        p.path = [];
        chooseUtilityJob(s, p, 19, true);
        if (p.job.type === 'play_pet') petSpamCount++;
      }
    });
    check(
      petSpamCount === 0,
      `Productive daytime with built social venues & joy=90 must have 0 play_pet spam (got ${petSpamCount}/40)`
    );

    // Early camp WITHOUT social venues: low-joy colonist (joyNeed > 20) still plays with Rex!
    const sEarly = makeSmartSimCamp(12004);
    sEarly.pawns = [sEarly.pawns[0], { ...structuredClone(rex), x: 25.0, y: 24.5 }];
    sEarly.hour = 11;
    sEarly.pawns[0].joy = 60; // joyNeed = 40 > 20
    markGridDirty(sEarly);
    chooseUtilityJob(sEarly, sEarly.pawns[0], 19, true);
    check(
      sEarly.pawns[0].job.type === 'play_pet',
      `Early camp with no social venues and low joy (60) must still allow Rex bonding play_pet (got ${sEarly.pawns[0].job.type})`
    );
  }

  // =========================================================================
  // 3. Research-Desk Tunnel Vision Fixed for Generalist, Preserved for Specialist
  // =========================================================================
  {
    const s = makeSmartSimCamp(12005);
    s.hour = 11; // prime daytime work hour (8..17)
    s.tiles[24][26].structure = { type: 'research_bench', hp: 100, maxHp: 100 };
    s.tiles[24][22].blueprint = { structure: 'tavern_bar', progress: 0, workRequired: 10 };
    markGridDirty(s);

    const generalist = s.pawns[0];
    generalist.x = 24.5;
    generalist.y = 24.5;
    generalist.skills.intellectual = 8;
    generalist.skills.construction = 7;
    generalist.priorities!.researcher = 2;
    generalist.priorities!.builder = 2;

    chooseUtilityJob(s, generalist, 19, true);
    check(
      generalist.job.type === 'build',
      `Generalist (resPrio=2, buildPrio=2) must help build waiting blueprint during daytime instead of desk tunnel vision (got ${generalist.job.type})`
    );

    // Once blueprint is cleared, generalist returns to the research desk!
    s.tiles[24][22].blueprint = null;
    markGridDirty(s);
    generalist.job = { type: 'idle', label: 'Idle' };
    generalist.path = [];
    chooseUtilityJob(s, generalist, 19, true);
    check(
      generalist.job.type === 'research',
      `Generalist must return to research desk once urgent village blueprints are done (got ${generalist.job.type})`
    );

    // Pure researchOnly specialist MUST keep exact 81 floor and stay on research desk even with blueprints!
    s.tiles[24][22].blueprint = { structure: 'tavern_bar', progress: 0, workRequired: 10 };
    buildVenueRoom(s, 22, 28, 'tavern_bar');
    markGridDirty(s);
    const specialist = s.pawns[1];
    specialist.x = 25.5;
    specialist.y = 24.5;
    specialist.joy = 40;
    s.hour = 19; // evening!
    for (const r of Object.keys(specialist.roles) as RoleType[]) {
      setPawnPriority(s, specialist.id, r, r === 'researcher' ? 4 : 0);
    }
    generalist.job = { type: 'idle', label: 'Idle' };
    check(researchOnly(specialist), 'specialist must qualify as researchOnly');
    chooseUtilityJob(s, specialist, 19, true);
    const specChoice = specialist.lastDecisionTrace?.find((e) => e.chosen);
    check(
      specialist.job.type === 'research' && (specChoice?.score ?? 0) >= 81,
      `researchOnly specialist must preserve >=81 research floor even with blueprints & evening tavern (got ${specialist.job.type}, score=${specChoice?.score})`
    );
  }

  // =========================================================================
  // 4. Proactive Camp Upkeep Fallback & Strict Work-Priority = 0 Locks
  // =========================================================================
  {
    // 4a. Rested/fed colonist with high joy & social and NO urgent work proactively visits built Cafe instead of idling
    const s = makeSmartSimCamp(12006);
    buildVenueRoom(s, 22, 16, 'hearth_cafe');
    s.hour = 10;
    const p = s.pawns[0];
    p.rest = 92;
    p.food = 92;
    p.joy = 96; // joyNeed = 4 (well below 12)
    p.social = 96;
    setStress(p, 0);
    // Remove other pawns so only proactive venue upkeep applies
    s.pawns = [p];
    markGridDirty(s);

    const acted = chooseUtilityJob(s, p, 19, true);
    check(
      acted && p.job.type === 'recreation' && p.job.label.includes('Cafe'),
      `Rested/fed colonist with no urgent work must proactively visit Hearth Cafe instead of standing idle (got ${p.job.type}: ${p.job.label})`
    );

    // 4b. Respect work priority = 0 locks strictly (hauler = 0 must NOT clean/haul; builder = 0 must NOT repair)
    const sLock = makeSmartSimCamp(12007);
    sLock.pawns = [sLock.pawns[0]];
    const locked = sLock.pawns[0];
    locked.rest = 90;
    locked.food = 90;
    locked.joy = 96;
    locked.social = 96;
    sLock.hour = 10;
    for (const r of Object.keys(locked.roles) as RoleType[]) {
      setPawnPriority(sLock, locked.id, r, 0);
    }
    sLock.tiles[24][26].filth = 3;
    sLock.tiles[24][22].structure = { type: 'wood_wall', hp: 20, maxHp: 100 };
    sLock.tiles[26][24].zone = 'stockpile';
    sLock.groundItems = [{ id: 'gi-lock', type: 'wood', amount: 10, x: 25.5, y: 24.5 }];
    markGridDirty(sLock);

    chooseUtilityJob(sLock, locked, 19, true);
    check(
      locked.job.type !== 'clean' && locked.job.type !== 'haul' && locked.job.type !== 'repair',
      `Proactive upkeep must NEVER violate work priority = 0 locks (got ${locked.job.type})`
    );

    // 4c. Suite 109 avoidable-idle telemetry stays 0 when healthy colonist picks up work
    const idleReport = measureColonyIdleReport(s);
    check(
      idleReport.totalAvoidableIdleSec === 0 && idleReport.flaggedColonistIds.length === 0,
      `Colony idle telemetry must report 0 avoidable idle after proactive assignment (got ${idleReport.totalAvoidableIdleSec}s)`
    );
  }

  // =========================================================================
  // 5. Real Multi-Day Autopilot Simulation Proof (Seed 154001, Days 1–7)
  // =========================================================================
  {
    const seed = 154001;
    const clock = { rng: seed >>> 0, sequence: 0, remainder: 0 };
    const simResult = runWithClock(clock, () => {
      const s = createInitialGameState(
        'Wave12-Autopilot-154001',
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
      activateAutopilot(s);
      s.speed = 1;

      const jobTicks: Record<string, number> = {};
      const venueTicks: Record<'tavern_bar' | 'hearth_cafe' | 'game_hall', number> = {
        tavern_bar: 0,
        hearth_cafe: 0,
        game_hall: 0,
      };
      let totalPawnTicks = 0;

      for (let step = 0; step < 36000 && s.day <= 7; step++) {
        stepSimulation(s, 0.25);
        if (step % 4 === 0) {
          for (const p of s.pawns) {
            if (p.faction !== 'colony' || p.dead) continue;
            totalPawnTicks++;
            jobTicks[p.job.type] = (jobTicks[p.job.type] ?? 0) + 1;
            if (p.job.type === 'recreation' && p.job.targetX != null && p.job.targetY != null) {
              const st = s.tiles[p.job.targetY]?.[p.job.targetX]?.structure?.type;
              if (st === 'tavern_bar' || st === 'hearth_cafe' || st === 'game_hall') {
                venueTicks[st]++;
              }
            }
          }
        }
      }

      const idx = getColonyIndex(s);
      const alive = s.pawns.filter((p) => p.faction === 'colony' && !p.dead).length;
      const unlockedCount = Object.values(s.research.unlocked).filter(Boolean).length;
      stopAutopilot(s);
      return {
        day: s.day,
        alive,
        totalPawnTicks,
        idlePct: ((jobTicks.idle ?? 0) / Math.max(1, totalPawnTicks)) * 100,
        playPetPct: ((jobTicks.play_pet ?? 0) / Math.max(1, totalPawnTicks)) * 100,
        recreationPct: ((jobTicks.recreation ?? 0) / Math.max(1, totalPawnTicks)) * 100,
        researchPct: ((jobTicks.research ?? 0) / Math.max(1, totalPawnTicks)) * 100,
        venueTicks,
        venuesBuilt:
          (idx.structureCounts.tavern_bar ?? 0) +
          (idx.structureCounts.hearth_cafe ?? 0) +
          (idx.structureCounts.game_hall ?? 0),
        unlockedCount,
      };
    });

    const totalVenueTicks =
      simResult.venueTicks.tavern_bar + simResult.venueTicks.hearth_cafe + simResult.venueTicks.game_hall;
    const distinctVenuesVisited = Object.values(simResult.venueTicks).filter((n) => n > 0).length;

    check(simResult.alive >= 2, `Autopilot Seed 154001 must keep colony surviving through Day 7 Classic raids (alive=${simResult.alive})`);
    check(
      simResult.idlePct < 8.5,
      `Autopilot idle % must drop sharply below 8.5% (baseline was 18.4%, got ${simResult.idlePct.toFixed(1)}%)`
    );
    check(
      simResult.playPetPct < 2.2,
      `Autopilot play_pet % must eliminate pet spam (<2.2%, got ${simResult.playPetPct.toFixed(1)}%)`
    );
    check(
      totalVenueTicks >= 60 && distinctVenuesVisited >= 2,
      `Autopilot colonists must actively visit built Tavern/Cafe/Game Hall (ticks=${totalVenueTicks}, distinct=${distinctVenuesVisited}, breakdown=${JSON.stringify(simResult.venueTicks)})`
    );
    check(
      simResult.unlockedCount >= 2,
      `Research must still unlock real techs cleanly (unlocked=${simResult.unlockedCount}, researchPct=${simResult.researchPct.toFixed(1)}%)`
    );
  }

  return {
    assertions,
    detail:
      'Time-of-day/cold/indoor venue rotation, living Tavern/Cafe/Game Hall visits without play_pet spam, generalist vs researchOnly desk balance, proactive camp upkeep respecting priority=0 locks, and Day 1-7 Autopilot verification',
  };
}
