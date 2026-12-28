import {
  computeColonyForecast,
  optimizeColonyAssignments,
} from '../src/game/ai/colonyForecast';
import { stepDefense } from '../src/game/ai/defense';
import { foremanReport, nextForemanReviewAt, stepForeman } from '../src/game/ai/jobForeman';
import { startHandsFree } from '../src/game/ai/living';
import {
  activeMedic,
  coordinateAid,
  dispatch,
  findBackupMedic,
  rankCare,
} from '../src/game/ai/rescue';
import {
  chooseUtilityJob,
  classifyPawnActivity,
  explainColonistDecision,
  explainWhyNotWorking,
  isTargetPawnClaimedByOther,
  measureColonyIdleReport,
  resetColonyIdleTelemetry,
  sampleColonyActivity,
} from '../src/game/ai/utility';
import { queueWeapon } from '../src/game/ai/weaponOrders';
import { markGridDirty } from '../src/game/colonyIndex';
import { applyToolBatch, setPawnPriority, stepSimulation } from '../src/game/engine';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { recordRescueBond } from '../src/game/social/social';
import type { GameState, Pawn, RoleType } from '../src/game/types';

function makeFlatCamp(seed = 4201, auto = true): GameState {
  const s = createInitialGameState(
    'ForemanQA',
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
    gameTime: 120,
    hour: 10,
    day: 2,
    speed: 1,
    nextEventAt: 1e6,
    groundItems: [],
    crashPods: [],
    weaponStash: { rifle: 1 },
  });
  Object.assign(s.resources, {
    wood: 160,
    steel: 90,
    stone: 60,
    meal: 24,
    raw_food: 24,
    medicine: 4,
  });
  s.weather.type = 'clear';
  if (s.autonomy) s.autonomy.nextCheck = 1e6;
  for (const row of s.tiles) {
    for (const t of row) {
      Object.assign(t, {
        terrain: 'grass',
        natural: 'none',
        naturalHp: 0,
        cropGrowth: 0,
        structure: null,
        blueprint: null,
        designation: 'none',
        zone: 'none',
        fire: 0,
        filth: 0,
      });
    }
  }
  for (const [i, p] of s.pawns.entries()) {
    Object.assign(p, {
      x: 15.5 + i * 2,
      y: 15.5,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      drafted: false,
      food: 92,
      rest: 92,
      joy: 78,
      social: 78,
      mentalBreakUntil: 0,
      carrying: null,
      path: [],
      job: { type: 'idle', label: 'Idle' },
      schedule: 'standard',
      illness: null,
      lastAiEval: 119,
      idleWaitUntil: 0,
    });
    delete p.aim;
    delete p.awayOnExpeditionId;
    delete p.owedLifeTo;
    delete p.promiseBrokenAtDay;
    p.roles.builder = true;
    p.roles.miner = true;
    p.roles.grower = true;
    p.roles.cook = true;
    p.roles.doctor = true;
    p.roles.hauler = true;
    p.roles.researcher = true;
    p.priorities = {
      builder: 2,
      miner: 2,
      grower: 2,
      cook: 2,
      doctor: 2,
      hauler: 2,
      researcher: 2,
    };
    p.skills.construction = [14, 9, 4][i] ?? 5;
    p.skills.medical = [10, 8, 5][i] ?? 5;
    p.skills.intellectual = [11, 6, 4][i] ?? 4;
  }
  markGridDirty(s);
  if (auto) startHandsFree(s);
  resetColonyIdleTelemetry(s);
  return s;
}

function advance(s: GameState, seconds: number) {
  for (let i = 0; i < Math.round(seconds * 30); i++) {
    stepSimulation(s, 1 / 30);
  }
}

export async function runIdleAndForemanTests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    if (!cond) throw new Error(`idleAndForeman · ${msg}`);
    assertions++;
  };

  // -------------------------------------------------------------------------
  // 1. RF-208: Two-cycle avoidable idle detection, activity buckets & reachability
  // -------------------------------------------------------------------------
  {
    const s = makeFlatCamp(4201, false);
    const [healthyPawn, tiredPawn, workerPawn] = s.pawns;
    tiredPawn.rest = 18;
    workerPawn.job = { type: 'build', targetX: 20, targetY: 15, label: 'Building Wall' };

    // Add a valid, safe, reachable chop tree for healthyPawn
    s.tiles[15][18].natural = 'tree';
    s.tiles[15][18].naturalHp = 30;
    s.tiles[15][18].designation = 'chop';
    markGridDirty(s);

    const beforeJson = JSON.stringify(s);
    const initialReport = measureColonyIdleReport(s);
    check(JSON.stringify(s) === beforeJson, 'measureColonyIdleReport must be 100% pure/read-only');
    check(initialReport.healthyIdleWithWorkCount === 1, 'should identify 1 healthy idle pawn with valid safe work');
    check(initialReport.flaggedColonistIds.length === 0, 'must not flag avoidable idle before 2 eval cycles');

    // Cycle 1: 0.6s of healthy idle -> 1 missed cycle, NOT yet flagged
    sampleColonyActivity(s, 0.6);
    const afterCycle1 = measureColonyIdleReport(s);
    const h1 = afterCycle1.colonists.find((c) => c.pawnId === healthyPawn.id)!;
    const t1 = afterCycle1.colonists.find((c) => c.pawnId === tiredPawn.id)!;
    const w1 = afterCycle1.colonists.find((c) => c.pawnId === workerPawn.id)!;
    check(h1.consecutiveMissedEvalCount === 1 && !h1.avoidableIdleFlagged, '1 missed cycle should not flag yet');
    check(!t1.healthy && t1.consecutiveMissedEvalCount === 0, 'tired pawn must not accumulate avoidable idle');
    check(w1.workSec >= 0.59 && w1.currentBucket === 'work', 'working pawn must accumulate workSec');

    // Cycle 2: another 0.6s of healthy idle -> 2+ missed cycles -> FLAGGED with avoidableIdleSec > 0
    sampleColonyActivity(s, 0.6);
    const afterCycle2 = measureColonyIdleReport(s);
    const h2 = afterCycle2.colonists.find((c) => c.pawnId === healthyPawn.id)!;
    check(
      h2.consecutiveMissedEvalCount >= 2 && h2.avoidableIdleFlagged && h2.avoidableIdleSec > 0,
      '2+ missed cycles with valid safe work must flag avoidable idle and record avoidableIdleSec'
    );
    check(afterCycle2.flaggedColonistIds.includes(healthyPawn.id), 'flaggedColonistIds should include idle pawn');

    // Once healthyPawn picks up the job via chooseUtilityJob, missed-cycle streak resets cleanly
    const took = chooseUtilityJob(s, healthyPawn, 19, true);
    check(took && healthyPawn.job.type === 'chop', 'healthy colonist should claim reachable chop job');
    const afterWork = measureColonyIdleReport(s);
    const h3 = afterWork.colonists.find((c) => c.pawnId === healthyPawn.id)!;
    check(h3.consecutiveMissedEvalCount === 0, 'taking a job must reset consecutiveMissedEvalCount');

    // Verify all 7 activity buckets classify properly
    const probe = s.pawns[0];
    probe.path = [];
    probe.job = { type: 'sleep', label: 'Sleeping' };
    check(classifyPawnActivity(probe) === 'recovery', 'sleep classifies as recovery');
    probe.job = { type: 'research', label: 'Researching' };
    check(classifyPawnActivity(probe) === 'learn', 'research classifies as learn');
    probe.job = { type: 'socialize', label: 'Chatting' };
    check(classifyPawnActivity(probe) === 'social', 'socialize classifies as social');
    probe.job = { type: 'build', label: 'Building', shiftPlan: 'plan-1' };
    check(classifyPawnActivity(probe) === 'goal', 'shiftPlan job classifies as goal');
    probe.job = { type: 'mine', label: 'Mining' };
    probe.path = [{ x: 18.5, y: 15.5 }];
    check(classifyPawnActivity(probe) === 'travel', 'job with path classifies as travel');

    // Reachability fix: an unreachable loose item must NOT mask a reachable loose item!
    const haulState = makeFlatCamp(4202, false);
    const hauler = haulState.pawns[0];
    for (const r of Object.keys(hauler.roles) as RoleType[]) {
      hauler.priorities![r] = r === 'hauler' ? 1 : 0;
    }
    haulState.tiles[15][12].zone = 'stockpile';
    // Seal tile (17, 15) inside rock walls with an unreachable item nearer than the reachable item
    for (const [x, y] of [[16, 15], [18, 15], [17, 14], [17, 16]]) {
      haulState.tiles[y][x].natural = 'rock';
    }
    haulState.groundItems = [
      { id: 'sealed-wood', type: 'wood', amount: 15, x: 17.5, y: 15.5 },
      { id: 'open-wood', type: 'wood', amount: 15, x: 21.5, y: 15.5 },
    ];
    markGridDirty(haulState);
    const pickedHaul = chooseUtilityJob(haulState, hauler, 19, true);
    check(
      pickedHaul && hauler.job.type === 'haul' && hauler.job.targetId === 'open-wood',
      'hauler must skip sealed ground item and haul the reachable loose item instead of idling'
    );
  }

  // -------------------------------------------------------------------------
  // 2. RF-077 & RF-247: Explainable Foreman + Busy/Sick/Away Handoff + nextReviewAt
  // -------------------------------------------------------------------------
  {
    const s = makeFlatCamp(4203, true);
    const [primary, backup, third] = s.pawns;
    // primary has Construction 14, backup has 9, third has 4
    s.tiles[15][22].structure = { type: 'forge', hp: 100, maxHp: 100 };
    markGridDirty(s);
    check(queueWeapon(s, 'knife', false), 'weapon order queued');

    const beforePreview = JSON.stringify(s);
    const previewRows = foremanReport(s);
    check(JSON.stringify(s) === beforePreview, 'foremanReport must remain 100% read-only');
    check(previewRows.length === 1, 'foremanReport should show queued weapon order');
    const row0 = previewRows[0];
    check(row0.workerId === primary.id, 'highest-skill builder selected as primary');
    check(row0.backupWorkerId === backup.id, 'second-best builder exposed as backupWorker');
    check(row0.chosenTask.includes('Knife'), 'chosenTask describes the weapon order');
    check(row0.alternatives.length >= 2, 'alternatives list top candidate builders');
    check(
      typeof row0.nextReviewAt === 'number' && row0.nextReviewAt >= s.gameTime,
      'foreman row exposes valid nextReviewAt timestamp'
    );

    // Primary falls sick -> foreman hands off cleanly to backup!
    primary.illness = { name: 'Flu', severity: 0.55, immunity: 0.2 };
    s.gameTime += 0.5;
    stepForeman(s);
    const afterSickRows = foremanReport(s);
    check(
      backup.job.type === 'craft_weapon' && afterSickRows[0].workerId === backup.id,
      'sick primary must hand off weapon order to valid backup'
    );
    check(afterSickRows[0].backupWorkerId === third.id, 'third builder promoted to backup once backup is working');

    // Explainable decision on sick primary exposes blockerReason, backupWorker, and nextReviewAt
    const decision = explainColonistDecision(s, primary);
    check(
      Boolean(decision.blockerReason) && decision.allBlockers.some((r) => r.includes('Flu')),
      'explainColonistDecision exposes illness blocker reason'
    );
    check(
      decision.backupWorker !== null && decision.backupWorker.pawnId !== primary.id,
      'explainColonistDecision identifies a valid backup worker for sick colonist'
    );
    check(
      decision.nextReviewAt >= s.gameTime && nextForemanReviewAt(s) >= s.gameTime,
      'nextReviewAt is present and >= current gameTime'
    );
    const whyLines = explainWhyNotWorking(s, primary);
    check(
      whyLines.some((l) => l.includes('Next review at')) && whyLines.some((l) => l.includes('Backup available')),
      'explainWhyNotWorking includes backup and next review timestamp when primary is sick'
    );

    // Manual blueprint + downed builder handoff (ghost claim release!)
    const s2 = makeFlatCamp(4204, true);
    const [b1, b2] = s2.pawns;
    const bpTile = s2.tiles[15][21];
    applyToolBatch(s2, [bpTile], { category: 'build', structure: 'table' }, true);
    stepForeman(s2);
    check(b1.job.type === 'build' && b1.job.targetX === 21, 'primary builder starts manual blueprint');

    // Primary builder is downed mid-build while job still points to tile -> backup must take over!
    b1.downed = true;
    b1.hp = 15;
    // Ensure medical hold doesn't block by marking b1 stabilized & not bleeding
    b1.bleeding = 0;
    b1.stabilizedWhileDown = true;
    // Temporarily move b1 away from urgentPatient check via awayOnExpeditionId to test away handoff too
    b1.downed = false;
    b1.awayOnExpeditionId = 'exp-1';
    s2.gameTime += 0.5;
    stepForeman(s2);
    check(b2.job.type === 'build' && b2.job.targetX === 21, 'away primary hands off blueprint cleanly to backup');
  }

  // -------------------------------------------------------------------------
  // 3. Research Priority-4 Pickup (Healthy Daytime Colonist + Sole-Role Scholar)
  // -------------------------------------------------------------------------
  {
    const s = makeFlatCamp(4205, false);
    const scholar = s.pawns[0];
    s.hour = 11; // normal daytime working hour
    s.tiles[15][18].structure = { type: 'research_bench', hp: 100, maxHp: 100 };
    s.tiles[15][13].structure = { type: 'horseshoe_pin', hp: 90, maxHp: 90 };
    s.tiles[15][14].structure = { type: 'campfire', hp: 90, maxHp: 90 };
    markGridDirty(s);

    // Give scholar Research priority 4 and keep joy=75 (joyNeed=25 > 24 horseshoe threshold!)
    for (const r of Object.keys(scholar.roles) as RoleType[]) {
      setPawnPriority(s, scholar.id, r, r === 'researcher' ? 4 : r === 'builder' ? 3 : 0);
    }
    scholar.joy = 75;
    scholar.social = 75;

    const picked = chooseUtilityJob(s, scholar, 19, false);
    check(
      picked && scholar.job.type === 'research',
      'healthy daytime colonist with Research priority 4 must pick research over non-urgent horseshoes/hearth'
    );

    // Also test sole-role priority-4 scholar advancing real RP in simulation
    for (const r of Object.keys(scholar.roles) as RoleType[]) {
      setPawnPriority(s, scholar.id, r, r === 'researcher' ? 4 : 0);
    }
    scholar.job = { type: 'idle', label: 'Idle' };
    scholar.path = [];
    advance(s, 6);
    check(
      (scholar.lifeStats?.researchPoints ?? 0) > 0,
      'priority-4 scholar must actually advance research points in live simulation'
    );
  }

  // -------------------------------------------------------------------------
  // 4. RF-137 & RF-145: Rescue vs Social Debt/Broken Promise, Downed Handoff,
  //    No Double-Claim/Double-Medkit Spend, Clean Post-Raid Role Restoration
  // -------------------------------------------------------------------------
  {
    // 4A. Critical bleeding / dying stranger ALWAYS beats broken-promise protest & social debt!
    const s = makeFlatCamp(4206, false);
    const [doc, dyingStranger, mildFriend] = s.pawns;
    s.hour = 19; // evening hearth hour!
    s.tiles[15][14].structure = { type: 'campfire', hp: 90, maxHp: 90 };
    s.tiles[15][13].structure = { type: 'horseshoe_pin', hp: 90, maxHp: 90 };
    markGridDirty(s);

    // Doctor is protesting a broken promise, low joy, AND owes life to mildFriend
    doc.promiseBrokenAtDay = s.day;
    doc.joy = 22;
    doc.social = 25;
    doc.priorities!.doctor = 4; // lowest doctor priority
    recordRescueBond(s, mildFriend, doc, () => {});
    doc.owedLifeTo = mildFriend.id;

    // dyingStranger is critically injured (urgentPatient) while mildFriend has minor scratch
    dyingStranger.hp = 16;
    dyingStranger.bleeding = 1.6;
    dyingStranger.downed = true;
    mildFriend.hp = 85;
    mildFriend.bleeding = 0.1;
    mildFriend.downed = false;

    const ranked = rankCare(s, [mildFriend, dyingStranger], [doc]);
    check(
      ranked[0]?.patient.id === dyingStranger.id,
      'rankCare must prioritize critical bleeding stranger over mildly wounded social-debt ally'
    );

    const acted = chooseUtilityJob(s, doc, 19, true);
    check(
      acted && doc.job.type === 'rescue' && doc.job.targetId === dyingStranger.id,
      'doctor with broken-promise protest and low joy must still rescue critical dying stranger over hearth/social'
    );

    // Also test non-bleeding critical HP (<= 32%) stranger vs mild social-debt ally
    dyingStranger.bleeding = 0;
    dyingStranger.downed = false;
    dyingStranger.hp = 20; // <= 32% => urgentPatient!
    doc.job = { type: 'idle', label: 'Idle' };
    const rankedNonBleed = rankCare(s, [mildFriend, dyingStranger], [doc]);
    check(
      rankedNonBleed[0]?.patient.id === dyingStranger.id,
      'critical low-HP patient must outrank mildly wounded social-debt ally even without bleeding'
    );

    // 4B. Downed rescuer handoff + no double-claim + findBackupMedic
    const s2 = makeFlatCamp(4207, true);
    const [medic1, medic2, casualty] = s2.pawns;
    casualty.hp = 18;
    casualty.bleeding = 1.1;
    casualty.downed = true;
    medic1.x = 18.5;
    medic2.x = 16.5;
    casualty.x = 20.5;

    coordinateAid(s2);
    check(activeMedic(s2, casualty)?.id === medic1.id, 'nearest medic claims casualty');
    const secondDispatch = dispatch(s2, casualty, true, medic2);
    check(!secondDispatch, 'second medic must NOT double-claim an already-claimed casualty');

    const backupMed = findBackupMedic(s2, casualty, medic1.id);
    check(backupMed?.medic.id === medic2.id, 'findBackupMedic identifies safe backup responder');

    // Primary rescuer is downed mid-rescue -> ghost claim check must NOT block backup!
    medic1.downed = true;
    medic1.hp = 14;
    medic1.bleeding = 0;
    check(
      !isTargetPawnClaimedByOther(s2, casualty.id, medic2.id, ['rescue', 'tend']),
      'downed rescuer must not hold a ghost claim on the casualty'
    );
    coordinateAid(s2);
    check(
      activeMedic(s2, casualty)?.id === medic2.id && medic1.job.type === 'idle',
      'coordinateAid must clear downed rescuer job and hand off cleanly to backup medic'
    );

    // 4C. Defense raid: no double-medkit spend + clean combat role restoration after threat ends
    const s3 = makeFlatCamp(4208, true);
    const [d1, d2, d3] = s3.pawns;
    d1.x = 18.5; d1.y = 15.5;
    d2.x = 18.5; d2.y = 16.5;
    d3.x = 18.5; d3.y = 17.5;
    d1.weapon = 'club';
    s3.weaponStash = { rifle: 1 };
    s3.resources.medicine = 4;
    const raider: Pawn = {
      ...createColonist(22.5, 15.5, 4, 'pistol', new Set()),
      faction: 'raider',
      name: 'Raider',
      id: 'qa-raider',
      job: { type: 'attack', label: 'Raiding' },
    };
    s3.pawns.push(raider);
    d1.hp = 35;
    d1.bleeding = 0.8;
    d2.idleWaitUntil = s3.gameTime + 5; // stale wait timer before raid

    stepDefense(s3);
    check(Boolean(s3.defense) && d2.drafted && d3.drafted, 'defenders mobilized on hostile entry');
    s3.gameTime += 0.8;
    stepDefense(s3);
    const medAfterFirstKit = s3.resources.medicine;
    s3.gameTime += 0.5;
    stepDefense(s3);
    check(
      s3.resources.medicine === medAfterFirstKit,
      'defense aid must never double-spend field medkits on stabilized patient'
    );

    // End threat -> combat roles restore cleanly, weapons returned, idleWaitUntil cleared
    raider.dead = true;
    s3.tiles[15][20].natural = 'tree';
    s3.tiles[15][20].naturalHp = 30;
    s3.tiles[15][20].designation = 'chop';
    markGridDirty(s3);
    stepDefense(s3);
    check(!s3.defense, 'defense state clears when threat ends');
    check(
      !d1.drafted && !d2.drafted && !d3.drafted,
      'all controlled defenders undraft cleanly when threat ends'
    );
    check(d2.idleWaitUntil === 0 && d2.lastAiEval === 0, 'restored defender clears idleWaitUntil to resume work immediately');
    check(d1.weapon === 'club' && (s3.weaponStash.rifle ?? 0) === 1, 'borrowed rifle returned cleanly to armory');
  }

  // -------------------------------------------------------------------------
  // 5. RF-166: Unified Colony Forecast Accuracy
  // -------------------------------------------------------------------------
  {
    const s = makeFlatCamp(4209, true);
    s.resources.meal = 10;
    s.resources.raw_food = 12;
    s.resources.wood = 80;
    s.resources.steel = 50;
    s.resources.medicine = 3;
    if (s.autonomy) s.autonomy.policy.reserve = 20;

    s.tiles[15][22].structure = { type: 'forge', hp: 100, maxHp: 100 };
    markGridDirty(s);

    // Queue 1 knife (costs 12 steel) so steel reservation is tested
    check(queueWeapon(s, 'knife', false), 'knife queued for reservation test');

    // Add 2 ripe rice tiles + 2 growing rice tiles + 1 sowable tile + 1 blocked blueprint
    for (let x = 20; x < 22; x++) {
      Object.assign(s.tiles[18][x], {
        zone: 'grow',
        natural: 'crop_rice',
        crop: 'rice',
        cropGrowth: 1.0,
      });
    }
    for (let x = 22; x < 24; x++) {
      Object.assign(s.tiles[18][x], {
        zone: 'grow',
        natural: 'crop_rice',
        crop: 'rice',
        cropGrowth: 0.75,
      });
    }
    s.tiles[18][24].zone = 'grow';
    // Sealed blueprint at (28, 18)
    for (const [x, y] of [[27, 18], [29, 18], [28, 17], [28, 19]]) {
      s.tiles[y][x].natural = 'rock';
    }
    s.tiles[18][28].blueprint = { structure: 'bed', progress: 0, workRequired: 10 };
    markGridDirty(s);

    const beforeForecast = JSON.stringify(s);
    const fc = computeColonyForecast(s);
    check(JSON.stringify(s) === beforeForecast, 'computeColonyForecast must be 100% pure/read-only');
    check(fc.population.totalAtCamp === 3 && fc.population.capableWorkers === 3, 'accurate population & capable workers');
    check(fc.reservedStock.wood >= 20 && fc.effectiveStock.wood <= 60, 'policy wood reserve deducted from effective wood');
    check(fc.reservedStock.steel === 12 && fc.effectiveStock.steel === 38, 'queued weapon steel deducted from effective steel');
    check(fc.harvestForecast.ripeFoodYield === 12, '2 ripe rice tiles forecast 12 food yield');
    check(fc.harvestForecast.ripeFiberYield === 2, '2 ripe rice tiles forecast 2 straw fiber yield');
    check(fc.harvestForecast.growingFoodYieldNextDay >= 12, 'growing rice at 75% forecasts next-day harvest yield');
    check(fc.harvestForecast.sowableTiles === 1, 'open grow tile counted as sowable');
    check(fc.failedTaskSignals.blockedBlueprints === 1, 'sealed blueprint detected in failedTaskSignals');
    check(fc.consumptionRate.mealsPerDay > 0 && fc.consumptionRate.daysOfFoodLeft > 0, 'consumption rate & daysOfFoodLeft computed');

    // Winter seasonal pressure check
    s.season = 'winter';
    s.biome = 'tundra';
    s.gameTime += 2;
    const winterFc = computeColonyForecast(s);
    check(
      winterFc.seasonalPressure.winterFreezeActive &&
        winterFc.seasonalPressure.coldRisk === 'severe' &&
        winterFc.harvestForecast.sowableTiles === 0,
      'winter/tundra forecast flags freeze, severe cold risk, and zero sowable tiles'
    );
  }

  // -------------------------------------------------------------------------
  // 6. RF-167: Bounded Multi-Worker Assignment Optimizer (8–20 Colonists)
  // -------------------------------------------------------------------------
  {
    const s = makeFlatCamp(4210, false);
    // Expand crew to 24 colonists to prove hard 20-worker bound!
    while (s.pawns.length < 24) {
      const idx = s.pawns.length;
      const c = createColonist(14.5 + (idx % 6), 14.5 + Math.floor(idx / 6), 4, 'pistol', new Set());
      c.id = `opt-col-${String(idx).padStart(2, '0')}`;
      c.name = `Worker ${idx}`;
      c.hp = 100;
      c.maxHp = 100;
      c.food = 90;
      c.rest = 90;
      c.roles = {
        builder: true,
        miner: true,
        grower: true,
        cook: true,
        doctor: true,
        hauler: true,
        researcher: true,
      };
      c.priorities = {
        builder: 2,
        miner: 2,
        grower: 2,
        cook: 2,
        doctor: 2,
        hauler: 2,
        researcher: 2,
      };
      c.skills.construction = idx === 4 ? 18 : 4;
      c.skills.cooking = idx === 5 ? 18 : 4;
      c.skills.intellectual = idx === 6 ? 18 : 4;
      s.pawns.push(c);
    }
    // Create diverse tasks across the camp
    s.tiles[15][18].structure = { type: 'campfire', hp: 90, maxHp: 90 };
    s.tiles[15][20].structure = { type: 'research_bench', hp: 100, maxHp: 100 };
    s.tiles[16][20].blueprint = { structure: 'bed', progress: 0, workRequired: 10 };
    s.tiles[16][21].blueprint = { structure: 'bed', progress: 0, workRequired: 10 };
    s.tiles[17][20].natural = 'tree';
    s.tiles[17][20].designation = 'chop';
    s.tiles[17][21].natural = 'rock';
    s.tiles[17][21].designation = 'mine';
    markGridDirty(s);

    const plan1 = optimizeColonyAssignments(s);
    const plan2 = optimizeColonyAssignments(s);
    check(plan1.boundedCap === 20 && plan1.workerCount === 20, 'optimizer strictly caps search at 20 workers');
    check(plan1.assignments.length >= 4, 'optimizer assigns multiple workers across available tasks');
    check(
      JSON.stringify(plan1.assignments) === JSON.stringify(plan2.assignments),
      'optimizer must be 100% deterministic'
    );
    const cookAssign = plan1.assignments.find((a) => a.taskKind === 'cook');
    check(cookAssign?.pawnId === 'opt-col-05', 'cooking specialist matched to cook task via skill+2-opt');
    const resAssign = plan1.assignments.find((a) => a.taskKind === 'research');
    check(resAssign?.pawnId === 'opt-col-06', 'research specialist matched to research task');
    check(
      plan1.assignments.every((a) => Boolean(a.backupWorkerId && a.backupWorkerId !== a.pawnId)),
      'every multi-worker assignment includes a distinct valid backupWorkerId'
    );

    // Verify diminishing returns spreads 2 workers across 2 equally urgent tasks instead of stacking
    const twoWorkers = s.pawns.slice(0, 2);
    twoWorkers[0].skills.construction = 10;
    twoWorkers[1].skills.construction = 10;
    const spreadPlan = optimizeColonyAssignments(s, {
      workers: twoWorkers,
      checkReachability: false,
      tasks: [
        {
          id: 't1',
          kind: 'build',
          role: 'builder',
          label: 'Build A',
          x: 16,
          y: 16,
          urgency: 80,
          maxWorkers: 2,
          risk: 0,
          diminishingFactor: 0.5,
          requiredSkill: 'construction',
        },
        {
          id: 't2',
          kind: 'build',
          role: 'builder',
          label: 'Build B',
          x: 17,
          y: 16,
          urgency: 78,
          maxWorkers: 2,
          risk: 0,
          diminishingFactor: 0.5,
          requiredSkill: 'construction',
        },
      ],
    });
    const distinctTasks = new Set(spreadPlan.assignments.map((a) => a.taskId));
    check(
      distinctTasks.size === 2,
      'diminishing returns must spread workers across distinct urgent tasks instead of stacking'
    );
  }

  // -------------------------------------------------------------------------
  // 7. Defense RC-1, RC-2, RC-5, RC-6 Hardening Verification
  // -------------------------------------------------------------------------
  {
    // RC-2: Final medkit reserved strictly for downed / <=25% HP / <=12s bleedout
    const s = makeFlatCamp(4211, true);
    const [p1, p2, p3] = s.pawns;
    p1.x = 18.5; p1.y = 15.5;
    p2.x = 18.5; p2.y = 16.5;
    p3.x = 18.5; p3.y = 17.5;
    s.resources.medicine = 2; // d.limit = 1 (final kit!)
    const raider: Pawn = {
      ...createColonist(20.5, 15.5, 4, 'pistol', new Set()),
      faction: 'raider',
      name: 'Raider',
      id: 'rc2-raider',
      job: { type: 'attack', label: 'Raiding' },
    };
    s.pawns.push(raider);
    // Conscious pawn at 55% HP with slow bleed (not critical for final kit)
    p1.hp = 55;
    p1.bleeding = 0.4;
    stepDefense(s);
    s.gameTime += 1;
    stepDefense(s);
    check(
      s.resources.medicine === 2,
      'RC-2: final medkit must NOT be burned on conscious 55% HP pawn with slow bleed'
    );
    // Once a pawn is downed, the reserved final medkit IS used
    p2.downed = true;
    p2.hp = 14;
    p2.bleeding = 1.0;
    s.gameTime += 0.5;
    stepDefense(s);
    check(
      s.resources.medicine === 1,
      'RC-2: reserved final medkit must be spent on downed casualty'
    );

    // RC-5 & RC-6: autoEquip pickup walk drafted immediately + smg lent + dead borrower weapon recovered
    const s2 = makeFlatCamp(4212, true);
    const [g1, ...otherGuards] = s2.pawns;
    g1.weapon = 'club';
    for (const og of otherGuards) og.weapon = 'pistol';
    g1.job = {
      type: 'move',
      targetX: 12,
      targetY: 15,
      label: 'Fetching gear',
      pickup: {
        kind: 'coat',
        id: 'coat-1',
        name: 'Coat',
        score: 50,
        session: 1,
        decision: 'd1',
        plan: 'p1',
      },
    };
    s2.weaponStash = { smg: 1 };
    const r2: Pawn = {
      ...createColonist(26.5, 15.5, 4, 'pistol', new Set()),
      faction: 'raider',
      name: 'Raider2',
      id: 'rc5-raider',
      job: { type: 'attack', label: 'Raiding' },
    };
    s2.pawns.push(r2);
    stepDefense(s2);
    check(g1.drafted && !g1.job.pickup, 'RC-6: pawn on autoEquip pickup walk must draft immediately and clear pickup');
    check(g1.weapon === 'smg' && (s2.weaponStash.smg ?? 0) === 0, 'RC-5: melee guard must be lent idle smg from stash');
    // Borrower dies before raid ends -> weapon must recover to stash on standDown
    g1.dead = true;
    r2.dead = true;
    stepDefense(s2);
    check(
      (s2.weaponStash.smg ?? 0) === 1 && g1.weapon === 'fists',
      'RC-5: loaned weapon must recover to weaponStash even if borrower died'
    );

    // RC-1: No defender stacks onto a downed ally's tile
    const s3 = makeFlatCamp(4213, true);
    const [d1, d2, downedAlly] = s3.pawns;
    d1.x = 18.5; d1.y = 15.5;
    d2.x = 18.5; d2.y = 17.5;
    downedAlly.x = 17.5; downedAlly.y = 15.5;
    downedAlly.downed = true;
    downedAlly.hp = 12;
    s3.tiles[15][17].structure = { type: 'sandbag', hp: 80, maxHp: 80 };
    s3.tiles[16][17].structure = { type: 'sandbag', hp: 80, maxHp: 80 };
    s3.tiles[17][17].structure = { type: 'sandbag', hp: 80, maxHp: 80 };
    const r3: Pawn = {
      ...createColonist(26.5, 15.5, 4, 'pistol', new Set()),
      faction: 'raider',
      name: 'Raider3',
      id: 'rc1-raider',
      job: { type: 'attack', label: 'Raiding' },
    };
    s3.pawns.push(r3);
    markGridDirty(s3);
    stepDefense(s3);
    const dest1 = d1.path.at(-1) ?? d1;
    const dest2 = d2.path.at(-1) ?? d2;
    const onDowned = (pt: { x: number; y: number }) =>
      Math.floor(pt.x) === Math.floor(downedAlly.x) && Math.floor(pt.y) === Math.floor(downedAlly.y);
    check(!onDowned(dest1) && !onDowned(dest2), 'RC-1: defenders must not claim a downed ally tile');
    check(
      Math.floor(dest1.x) !== Math.floor(dest2.x) || Math.floor(dest1.y) !== Math.floor(dest2.y),
      'RC-1: living defenders must not stack on the same destination tile'
    );
  }

  return {
    assertions,
    detail:
      'RF-208 two-cycle avoidable idle, RF-077/RF-247 explainable foreman & sick/away handoff, priority-4 research pickup, RF-137/RF-145 rescue vs social debt & post-raid recovery, RF-166 forecast, RF-167 8-20 bounded optimizer, and RC-1/2/5/6 defense fixes',
  };
}
