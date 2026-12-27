import {
  acquireAtomicReservation,
  activateEmergentConflict,
  advanceLearningDay,
  auditAgendaQueue,
  beginActiveAgendaItem,
  composeEmergentConflicts,
  consumeReservation,
  correctBeliefWithEvidence,
  deserializeCognitionAndMemory16,
  enqueueAgendaItem,
  evaluateBeforeIdle,
  evaluateMoralDecision,
  executeSpecificAgendaItemOnce,
  executeVerifiedCommitment,
  getCognitionAndMemory16State,
  getLearningProfile,
  getMoralProfile,
  getReporterReliability,
  getReservedResourceTotal,
  handoffReservationWithoutRepayment,
  initLearningProfile,
  initMoralProfile,
  inspectTimberSiteAndReconcile,
  interruptReservation,
  linkCausalNodes,
  planTimberRouteWithColdAndRumor,
  practiceSkillSession,
  predictMoralReaction,
  processNextAgendaItem,
  queryActorKnowledge,
  queryCausalChronicle,
  receiveCloserTimberRumor,
  recommendCareerTrajectory,
  reconcileStaleReservations,
  recordCausalChain,
  recordCausalNode,
  recordColdExposureExperience,
  recordFirsthandObservation,
  registerCustomConflictTemplate,
  registerHorizonPlan,
  replayCausalChronicle,
  requestSingleCommitment,
  resolveEmergentConflict,
  resolveHorizonPlan,
  restoreCognitionAndMemory16,
  reverifyCommitmentBeforeExecution,
  selectActiveHorizonPlans,
  selectGroundedCitizenAction,
  serializeCognitionAndMemory16,
  spreadRumor,
  summarizeCognitionAndMemory16,
  traceRootCauses,
} from '../src/game/ai/cognitionAndMemory16';
import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import { adjustRelation, getRelation } from '../src/game/social/social';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveNewColony,
} from '../src/game/storage';
import type { GameState, StructureType } from '../src/game/types';

function makeColony(seed = 166101): GameState {
  return runWithClock({ rng: seed, sequence: 71000, remainder: 0 }, () =>
    createInitialGameState(
      'Mindspire',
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
    )
  );
}

function putStructure(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const maxHp = STRUCTURES[type].maxHp;
  s.tiles[y][x].terrain = 'grass';
  s.tiles[y][x].natural = 'none';
  s.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  s.tiles[y][x].blueprint = null;
  s.tiles[y][x].fire = 0;
  markGridDirty(s);
}

function roundTripSave(s: GameState, check: (ok: unknown, msg: string) => void): GameState {
  const saved = saveNewColony(s);
  check(saved.ok, 'Save failed: ' + saved.error);
  const raw = exportSaveJson(s.colonyId!);
  check(Boolean(raw), 'Export save JSON failed');
  deleteSaveSlot(s.colonyId!);
  const imported = importSaveJson(raw!);
  check(imported.ok, 'Import save JSON failed: ' + imported.error);
  const loaded = loadSaveSlot(s.colonyId!);
  check(Boolean(loaded), 'Load after import failed');
  deleteSaveSlot(s.colonyId!);
  return loaded!;
}

export async function runCognitionAndMemory16Tests(): Promise<{
  assertions: number;
  detail: string;
}> {
  let assertions = 0;
  function check(ok: unknown, msg: string): asserts ok {
    if (!ok) throw new Error(msg);
    assertions++;
  }

  localStorage.clear();

  // =========================================================================
  // 1. RF-113 — 3-Horizon Planner (Immediate / 1-3d Camp / Cross-Season)
  // =========================================================================
  {
    const s = makeColony(166101);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    s.day = 4;
    s.gameTime = 400;

    // Cross-season strategic priority
    const seasonal = registerHorizonPlan(s, {
      horizon: 'seasonal_strategy',
      entryPoint: 'council',
      outcomeKey: 'winter_heating_grid',
      title: 'Prepare winter heating grid before frost',
      ownerId: crew[0].id,
      targetSeason: 'winter',
      horizonSpanMinutes: 25 * 1440,
      urgency: 45,
    });
    check(
      seasonal.accepted && !seasonal.deduplicated && seasonal.plan?.horizon === 'seasonal_strategy',
      'RF-113: Must register cross-season strategic plan'
    );

    // 1-3 day squad/camp plan
    const camp = registerHorizonPlan(s, {
      horizon: 'camp_plan',
      entryPoint: 'autonomy',
      outcomeKey: 'build_clinic_wing',
      title: 'Build 2-bed clinic wing',
      ownerId: crew[1].id,
      horizonSpanMinutes: 2 * 1440,
      urgency: 60,
    });
    check(
      camp.accepted && !camp.deduplicated && camp.plan?.horizon === 'camp_plan',
      'RF-113: Must register 1-3 day camp plan'
    );

    // Duplicate cross-entrypoint order (editor + story targeting same outcomeKey) must deduplicate!
    const dupEditor = registerHorizonPlan(s, {
      horizon: 'camp_plan',
      entryPoint: 'editor',
      outcomeKey: 'build_clinic_wing',
      title: 'Clinic wing from editor',
      horizonSpanMinutes: 2 * 1440,
      urgency: 65,
    });
    const dupStory = registerHorizonPlan(s, {
      horizon: 'camp_plan',
      entryPoint: 'story',
      outcomeKey: 'build_clinic_wing',
      title: 'Clinic wing from story beat',
      horizonSpanMinutes: 2 * 1440,
      urgency: 55,
    });
    check(
      dupEditor.deduplicated &&
        dupStory.deduplicated &&
        dupEditor.plan?.id === camp.plan?.id &&
        dupStory.plan?.duplicateEntryPoints.length === 3,
      'RF-113: Cross-entrypoint orders targeting same outcome must deduplicate into one plan'
    );

    // Immediate rescue/survival (minutes) must preempt & suspend lower horizons without dropping them!
    const rescue = registerHorizonPlan(s, {
      horizon: 'immediate',
      entryPoint: 'emergency',
      outcomeKey: 'rescue_bleeding_scout',
      title: 'Rescue bleeding scout within 25 min',
      ownerId: crew[0].id,
      horizonSpanMinutes: 25,
      urgency: 98,
    });
    check(rescue.accepted && rescue.plan?.status === 'active', 'RF-113: Immediate rescue must activate');

    const duringRescue = selectActiveHorizonPlans(s);
    check(
      duringRescue.preemptionActive &&
        duringRescue.activeFocus?.id === rescue.plan!.id &&
        duringRescue.campPlans[0].status === 'suspended' &&
        duringRescue.seasonalStrategies[0].status === 'suspended',
      'RF-113: Immediate rescue must preempt and suspend (not drop) camp & seasonal plans'
    );

    // Resolving immediate rescue must cleanly resume camp & seasonal plans with camp_plan focused next.
    resolveHorizonPlan(s, rescue.plan!.id, 'completed', 'Scout stabilized');
    const afterRescue = selectActiveHorizonPlans(s);
    check(
      !afterRescue.preemptionActive &&
        afterRescue.activeFocus?.id === camp.plan!.id &&
        afterRescue.campPlans[0].status === 'active' &&
        afterRescue.seasonalStrategies[0].status === 'active',
      'RF-113: Resolving immediate rescue must resume suspended camp and seasonal plans'
    );

    // Negative/edge span validation
    check(
      !registerHorizonPlan(s, {
        horizon: 'immediate',
        entryPoint: 'emergency',
        outcomeKey: 'bad_imm',
        title: 'Too long immediate',
        horizonSpanMinutes: 500,
      }).accepted,
      'RF-113: Immediate horizon > 180 minutes must be rejected'
    );
    check(
      !registerHorizonPlan(s, {
        horizon: 'camp_plan',
        entryPoint: 'council',
        outcomeKey: 'bad_camp',
        title: 'Too long camp plan',
        horizonSpanMinutes: 6 * 1440,
      }).accepted,
      'RF-113: Camp plan outside 1-3 day window must be rejected'
    );
    check(
      !registerHorizonPlan(s, {
        horizon: 'seasonal_strategy',
        entryPoint: 'council',
        outcomeKey: 'bad_season',
        title: 'Too short seasonal plan',
        horizonSpanMinutes: 3 * 1440,
      }).accepted,
      'RF-113: Seasonal strategy shorter than 1 season must be rejected'
    );
  }

  // =========================================================================
  // 2. RF-117 — Single-Commitment Deduplication & Pre-Execution Re-Verification
  // =========================================================================
  {
    const s = makeColony(166102);
    const crew = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    const actor = crew[0];
    s.resources.wood = 40;
    s.tiles[12][12].structure = null;
    s.tiles[12][12].natural = 'none';

    const req1 = requestSingleCommitment(s, {
      outcomeKey: 'build:bed@12,12',
      domain: 'build',
      title: 'Build spare bed at (12,12)',
      actorId: actor.id,
      requesterId: crew[1].id,
      entryPoint: 'council',
      requiredResources: { wood: 25 },
      targetTile: { x: 12, y: 12 },
      precondition: {
        requireStructureAbsent: true,
        expectedStructureType: 'bed',
        reserveFloor: { wood: 10 },
      },
    });
    const req2 = requestSingleCommitment(s, {
      outcomeKey: 'build:bed@12,12',
      domain: 'build',
      title: 'Build spare bed at (12,12) (autonomy)',
      actorId: crew[2].id,
      requesterId: crew[2].id,
      entryPoint: 'autonomy',
      requiredResources: { wood: 25 },
      targetTile: { x: 12, y: 12 },
    });
    check(
      req1.ok &&
        !req1.deduplicated &&
        req2.ok &&
        req2.deduplicated &&
        req2.doubleSpendPrevented &&
        req2.commitment?.id === req1.commitment?.id &&
        req1.commitment!.coRequesters.length === 2 &&
        req1.commitment!.duplicateRequestsAbsorbed === 1,
      'RF-117: Duplicate requests targeting same outcome must attach to single commitment without double spend'
    );

    // Mandatory pre-execution re-verification: executing BEFORE verification must fail!
    const premExec = executeVerifiedCommitment(s, req1.commitment!.id);
    check(
      !premExec.executed && s.resources.wood === 40,
      'RF-117: Executing without pre-execution re-verification must be blocked'
    );

    // Drop wood below needed + reserve floor -> re-verification must catch shortage!
    s.resources.wood = 30; // need 25 + 10 floor = 35
    const shortCheck = reverifyCommitmentBeforeExecution(s, req1.commitment!.id);
    check(
      !shortCheck.valid && shortCheck.status === 'deferred_shortage' && (shortCheck.shortfalls.wood ?? 0) === 5,
      'RF-117: Re-verification must catch reserve-floor shortage before execution'
    );

    // Restore wood -> verify -> execute once -> second execute blocked!
    s.resources.wood = 45;
    const okCheck = reverifyCommitmentBeforeExecution(s, req1.commitment!.id);
    check(okCheck.valid && okCheck.status === 'verified', 'RF-117: Valid live inventory must pass re-verification');

    const exec1 = executeVerifiedCommitment(s, req1.commitment!.id);
    const exec2 = executeVerifiedCommitment(s, req1.commitment!.id);
    check(
      exec1.executed &&
        exec1.spent.wood === 25 &&
        s.resources.wood === 20 &&
        !exec2.executed &&
        s.resources.wood === 20,
      'RF-117: Verified commitment executes exactly once with zero double deduction'
    );

    // External satisfaction check: if bed is already built on tile before execution, spend 0!
    s.tiles[14][14].structure = null;
    const extReq = requestSingleCommitment(s, {
      outcomeKey: 'build:bed@14,14',
      domain: 'build',
      title: 'Build bed at (14,14)',
      actorId: actor.id,
      requesterId: crew[1].id,
      entryPoint: 'story',
      requiredResources: { wood: 20 },
      targetTile: { x: 14, y: 14 },
      precondition: { requireStructureAbsent: true, expectedStructureType: 'bed' },
    });
    putStructure(s, 14, 14, 'bed'); // Someone else built it!
    const extCheck = reverifyCommitmentBeforeExecution(s, extReq.commitment!.id);
    check(
      !extCheck.valid && extCheck.status === 'satisfied_elsewhere' && s.resources.wood === 20,
      'RF-117: Re-verification must detect externally satisfied outcome and prevent wasted spend'
    );
  }

  // =========================================================================
  // 3. RF-119 — Epistemic Knowledge Ledger
  // =========================================================================
  {
    const s = makeColony(166103);
    const [alice, bob, cara] = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    s.day = 3;
    s.gameTime = 500;

    // Explicit ignorance when actor has never observed or heard about a topic.
    const ignorant = queryActorKnowledge(s, alice.id, 'bridge:east_ford');
    check(
      !ignorant.known &&
        ignorant.status === 'unknown' &&
        ignorant.effectiveCertainty === 0 &&
        ignorant.ageSeconds === null &&
        ignorant.requiresVerification,
      'RF-119: Uninformed actor must report explicit ignorance, never omniscient truth'
    );

    // Firsthand observation vs secondhand rumor & hop attenuation.
    const fh = recordFirsthandObservation(s, bob.id, {
      topicKey: 'bridge:east_ford',
      claim: 'East ford bridge is intact',
      value: { exists: true, x: 20, y: 15 },
      certainty: 0.96,
      ttlSeconds: 1000,
    });
    const bobView = queryActorKnowledge(s, bob.id, 'bridge:east_ford');
    check(
      fh.fact.sourceKind === 'firsthand' &&
        bobView.known &&
        bobView.sourceKind === 'firsthand' &&
        bobView.effectiveCertainty >= 0.95 &&
        !bobView.requiresVerification,
      'RF-119: Firsthand observation must have high certainty and require no immediate verification'
    );

    const rumor1 = spreadRumor(s, bob.id, alice.id, 'bridge:east_ford');
    const rumor2 = spreadRumor(s, alice.id, cara.id, 'bridge:east_ford');
    check(
      rumor1.accepted &&
        rumor2.accepted &&
        rumor1.fact!.sourceKind === 'rumor' &&
        rumor1.fact!.hopCount === 1 &&
        rumor2.fact!.hopCount === 2 &&
        rumor2.fact!.baseCertainty < rumor1.fact!.baseCertainty &&
        rumor1.fact!.baseCertainty < bobView.effectiveCertainty,
      'RF-119: Rumors must be tagged secondhand and attenuate in certainty across hops'
    );

    // Staleness/age decay over time (rumors decay faster than firsthand).
    s.gameTime = 1100; // +600s elapsed
    const bobAged = queryActorKnowledge(s, bob.id, 'bridge:east_ford');
    const aliceAged = queryActorKnowledge(s, alice.id, 'bridge:east_ford');
    check(
      bobAged.ageSeconds === 600 &&
        aliceAged.staleness > bobAged.staleness &&
        aliceAged.isStale &&
        aliceAged.effectiveCertainty < bobAged.effectiveCertainty,
      'RF-119: Knowledge must track age and decay rumors faster into staleness than firsthand sightings'
    );

    // Evidence-based correction refutes false rumor, drops reporter reliability, and updates reporter!
    const relBefore = getReporterReliability(s, alice.id, bob.id);
    const corr = correctBeliefWithEvidence(s, alice.id, 'bridge:east_ford', {
      claim: 'East ford bridge washed out in flood',
      value: { exists: false, x: 20, y: 15 },
      reason: 'Inspected river crossing directly; planks are gone.',
      notifyReporter: true,
    });
    const relAfter = getReporterReliability(s, alice.id, bob.id);
    const aliceNow = queryActorKnowledge(s, alice.id, 'bridge:east_ford');
    const bobNow = queryActorKnowledge(s, bob.id, 'bridge:east_ford');
    check(
      corr.refutedCount >= 1 &&
        corr.notifiedReporterIds.includes(bob.id) &&
        relAfter < relBefore &&
        aliceNow.fact?.value.exists === false &&
        bobNow.fact?.value.exists === false,
      'RF-119: Evidence correction must refute false rumor, reduce reporter reliability, and correct reporter'
    );

    // Rumor must NOT overwrite fresher firsthand observation; self-rumor must be rejected.
    const blockedOverwrite = spreadRumor(s, cara.id, alice.id, 'bridge:east_ford');
    const selfRumor = spreadRumor(s, alice.id, alice.id, 'bridge:east_ford');
    check(
      !blockedOverwrite.accepted && !selfRumor.accepted,
      'RF-119: Weaker rumor cannot overwrite fresh firsthand knowledge and self-rumor is rejected'
    );
  }

  // =========================================================================
  // 4. RF-121 — Grounded Citizen Action Selector (work/wait/verify/ask_help/refuse)
  // =========================================================================
  {
    const s = makeColony(166104);
    const [actor, leader] = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    actor.hp = actor.maxHp;
    actor.food = 90;
    actor.rest = 90;
    actor.skills.construction = 9;
    adjustRelation(s, actor.id, leader.id, 35);

    // 1. WORK: firsthand evidence, capable, healthy, trusted, tolerable risk.
    recordFirsthandObservation(s, actor.id, {
      topicKey: 'wall:north_gap',
      claim: 'North wall needs 10 wood repair',
      value: { exists: true, count: 10 },
      certainty: 0.98,
    });
    const actWork = selectGroundedCitizenAction(s, {
      actorId: actor.id,
      requesterId: leader.id,
      domain: 'build',
      topicKey: 'wall:north_gap',
      urgency: 0.75,
      risk: 0.15,
      resourceCost: 0.2,
      requiredSkill: 'construction',
      minSkillLevel: 6,
    });
    check(
      actWork.action === 'work' && actWork.evidenceSource === 'firsthand',
      `RF-121: Grounded capable actor with firsthand evidence must choose 'work' (got ${actWork.action})`
    );

    // 2. VERIFY: unknown / unverified topic with nontrivial risk & cost.
    const actVerify = selectGroundedCitizenAction(s, {
      actorId: actor.id,
      requesterId: leader.id,
      domain: 'harvest',
      topicKey: 'unknown:far_ore_vein',
      urgency: 0.4,
      risk: 0.45,
      resourceCost: 0.55,
    });
    check(
      actVerify.action === 'verify' && actVerify.evidenceSource === 'unknown',
      `RF-121: Uninformed actor facing risky/costly task must choose 'verify' (got ${actVerify.action})`
    );

    // 3. ASK_HELP: actor lacks required medical skill, helper is available, trust is high.
    actor.skills.medical = 1;
    const actHelp = selectGroundedCitizenAction(s, {
      actorId: actor.id,
      requesterId: leader.id,
      domain: 'medical',
      urgency: 0.7,
      risk: 0.2,
      resourceCost: 0.2,
      requiredSkill: 'medical',
      minSkillLevel: 8,
      evidenceCertainty: 0.9,
      evidenceSource: 'firsthand',
      helperAvailable: true,
    });
    check(
      actHelp.action === 'ask_help' && actHelp.capabilityRatio < 0.5,
      `RF-121: Undercapable actor with trusted helper available must choose 'ask_help' (got ${actHelp.action})`
    );

    // 4. WAIT: safe to delay, low urgency, actor fatigued.
    actor.rest = 38;
    const actWait = selectGroundedCitizenAction(s, {
      actorId: actor.id,
      requesterId: leader.id,
      domain: 'haul',
      urgency: 0.1,
      risk: 0.35,
      resourceCost: 0.2,
      evidenceCertainty: 0.9,
      evidenceSource: 'firsthand',
      safeToDelay: true,
    });
    check(
      actWait.action === 'wait',
      `RF-121: Tired actor on safe-to-delay low-urgency job must choose 'wait' (got ${actWait.action})`
    );

    // 5. REFUSE: lethal risk + hostile trust + severe moral conflict.
    adjustRelation(s, actor.id, leader.id, -90);
    const actRefuse = selectGroundedCitizenAction(s, {
      actorId: actor.id,
      requesterId: leader.id,
      domain: 'council',
      urgency: 0.5,
      risk: 0.92,
      resourceCost: 0.85,
      evidenceCertainty: 0.9,
      evidenceSource: 'firsthand',
      moralConflictSeverity: 0.85,
    });
    check(
      actRefuse.action === 'refuse' && actRefuse.reasons.length > 0,
      `RF-121: Extreme risk + distrust + moral conflict must choose 'refuse' (got ${actRefuse.action})`
    );
  }

  // =========================================================================
  // 5. RF-125 — Cold-Weather Experience + Closer Timber Rumor & Route Correction
  // =========================================================================
  {
    const s = makeColony(166105);
    const [cutter, scout] = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    s.day = 8;
    s.season = 'winter';
    s.weather = { type: 'cold_snap', endsAt: s.gameTime + 900 };
    cutter.x = 10;
    cutter.y = 10;

    // Clear trees near closer site (14,10) so it's ALREADY felled; put real trees at farther site (28,10)!
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (s.tiles[10 + dy]?.[14 + dx]) s.tiles[10 + dy][14 + dx].natural = 'none';
      }
    }
    s.tiles[10][28].natural = 'tree';
    s.tiles[11][28].natural = 'tree';

    // Cutter experienced harsh cold on a previous long haul.
    const coldExp = recordColdExposureExperience(s, cutter.id, {
      tempC: -14,
      exposureSeverity: 0.85,
      distanceTraveled: 22,
    });
    check(coldExp.exposures === 1 && coldExp.coldPenaltyWeight > 1.0, 'RF-125: Cold exposure must be recorded');

    // Scout reports a rumor of a closer timber stand at (14,10).
    const rumor = receiveCloserTimberRumor(s, scout.id, cutter.id, {
      x: 14,
      y: 10,
      estimatedTrees: 6,
      label: 'Riverbend grove',
    });
    check(rumor.rumorFact?.sourceKind === 'rumor', 'RF-125: Closer timber info must enter ledger as rumor');

    // Route planner chooses to inspect closer rumored stand first under freezing cold experience!
    const candidates = [
      { id: 'far_stand', label: 'North Ridge Pines', x: 28, y: 10, estimatedTrees: 8, source: 'firsthand' as const },
      { id: 'near_rumor', label: 'Riverbend grove', x: 14, y: 10, estimatedTrees: 6, source: 'rumor' as const, reportedById: scout.id },
    ];
    const plan1 = planTimberRouteWithColdAndRumor(s, cutter.id, candidates);
    check(
      plan1.coldExperienceActive &&
        plan1.chosenStandId === 'near_rumor' &&
        plan1.mode === 'inspect_rumor_stand',
      `RF-125: Cold-experienced cutter must inspect closer rumored stand first (got ${plan1.chosenStandId}/${plan1.mode})`
    );

    // Cutter inspects (14,10), finds 0 trees (already felled), corrects OWN belief + REPORTER belief, and reroutes!
    const inspect = inspectTimberSiteAndReconcile(
      s,
      cutter.id,
      { x: 14, y: 10, label: 'Riverbend grove' },
      { x: 28, y: 10, label: 'North Ridge Pines' }
    );
    const cutterBelief = queryActorKnowledge(s, cutter.id, 'timber:14,10');
    const scoutBelief = queryActorKnowledge(s, scout.id, 'timber:14,10');
    check(
      !inspect.rumorConfirmed &&
        inspect.treesFound === 0 &&
        inspect.actorBeliefCorrected &&
        inspect.reporterCorrected &&
        inspect.reporterId === scout.id &&
        inspect.reroutedTo?.x === 28 &&
        cutterBelief.fact?.value.exists === false &&
        scoutBelief.fact?.value.exists === false,
      'RF-125: Felled stand inspection must correct both actor & reporter beliefs and reroute to surviving trees'
    );

    // Next plan automatically skips the verified-depleted site and heads straight to surviving stand.
    const plan2 = planTimberRouteWithColdAndRumor(s, cutter.id, candidates);
    check(
      plan2.chosenStandId === 'far_stand' && plan2.mode === 'harvest_known_stand',
      'RF-125: Subsequent route plan must skip verified-depleted site and pick surviving stand'
    );

    // Positive confirmation case: when trees DO stand at site, confirm rumor cleanly!
    const confirmed = inspectTimberSiteAndReconcile(s, cutter.id, { x: 28, y: 10, label: 'North Ridge Pines' });
    check(confirmed.rumorConfirmed && confirmed.treesFound >= 2, 'RF-125: Standing trees must confirm firsthand');
  }

  // =========================================================================
  // 6. RF-163 — Priority Event & Agenda Queue (Exactly-Once, Zero Drops, Costs)
  // =========================================================================
  {
    const s = makeColony(166106);
    s.day = 5;
    s.gameTime = 1000;

    const eRoutine = enqueueAgendaItem(s, {
      dedupeKey: 'routine_sweep_d5',
      category: 'routine',
      title: 'Sweep courtyard',
      severity: 20,
    });
    const eMission = enqueueAgendaItem(s, {
      dedupeKey: 'mission_caravan_d5',
      category: 'mission',
      title: 'Dispatch scout caravan',
      severity: 50,
      estimatedCost: { meal: 6 },
    });
    const eElection = enqueueAgendaItem(s, {
      dedupeKey: 'election_d5',
      category: 'election',
      title: 'Hold council vote',
      severity: 55,
    });
    const eManual = enqueueAgendaItem(s, {
      dedupeKey: 'manual_roof_d5',
      category: 'manual_intervention',
      title: 'Player priority roof patch',
      severity: 60,
      estimatedCost: { wood: 12 },
    });
    const eDeadline = enqueueAgendaItem(s, {
      dedupeKey: 'deadline_meds_d5',
      category: 'deadline',
      title: 'Deliver medicine before infection spikes',
      severity: 70,
      deadlineAt: s.gameTime + 45,
      estimatedCost: { medicine: 2 },
    });

    // Begin an active lower-priority item (e.g. deadline), then inject an immediate HAZARD!
    const started = beginActiveAgendaItem(s);
    check(started?.id === eDeadline.item?.id, 'RF-163: Imminent deadline must activate before routine/mission/election');

    const eHazard = enqueueAgendaItem(s, {
      dedupeKey: 'hazard_fire_d5',
      category: 'hazard',
      title: 'Extinguish generator fire',
      severity: 95,
      estimatedCost: { steel: 4 },
    });
    check(
      eHazard.enqueued &&
        eDeadline.item?.status === 'queued' &&
        eDeadline.item?.preemptedCount === 1,
      'RF-163: Incoming hazard must preempt active item safely back to queued with zero drops'
    );

    // Duplicate enqueue of same dedupeKey must be rejected!
    const dupHazard = enqueueAgendaItem(s, {
      dedupeKey: 'hazard_fire_d5',
      category: 'hazard',
      title: 'Duplicate generator fire',
      severity: 95,
    });
    check(!dupHazard.enqueued && dupHazard.deduplicated, 'RF-163: Duplicate event dedupeKey must be blocked');

    // Drain the entire queue and verify strict priority ordering + exactly-once execution.
    const order: string[] = [];
    while (true) {
      const step = processNextAgendaItem(s);
      if (!step.executed) break;
      order.push(step.item!.category);
    }
    check(
      order.join(',') === 'hazard,deadline,manual_intervention,election,mission,routine',
      `RF-163: Queue must execute in exact priority order (got ${order.join(',')})`
    );

    // Attempting to execute an already completed item again must fail cleanly.
    const rerun = executeSpecificAgendaItemOnce(s, eHazard.item!.id, 'Duplicate attempt');
    check(!rerun.executed && eHazard.item!.executions === 1, 'RF-163: Completed event must never execute twice');

    const audit = auditAgendaQueue(s);
    check(
      audit.totalEnqueued === 6 &&
        audit.completedCount === 6 &&
        audit.droppedCount === 0 &&
        audit.duplicateExecutionViolations === 0 &&
        audit.totalPreemptions >= 1 &&
        audit.totalRecordedCost.steel === 4 &&
        audit.totalRecordedCost.medicine === 2 &&
        audit.totalRecordedCost.wood === 12 &&
        audit.totalRecordedCost.meal === 6,
      'RF-163: Audit must confirm zero dropped items, zero duplicate executions, and full cost tracking'
    );
    void eRoutine;
    void eMission;
    void eElection;
    void eManual;
  }

  // =========================================================================
  // 7. RF-169 — Atomic Reservation, Auto-Release, Hysteresis & Handoff
  // =========================================================================
  {
    const s = makeColony(166107);
    const [w1, w2, w3] = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    s.gameTime = 200;
    s.resources.wood = 30;

    // Actor 1 atomically reserves tile (15,15) + 20 wood.
    const r1 = acquireAtomicReservation(s, {
      actorId: w1.id,
      domain: 'build',
      taskKey: 'wall_15_15',
      resource: 'wood',
      quantity: 20,
      tile: { x: 15, y: 15 },
      utilityScore: 60,
      ttlSeconds: 120,
    });
    check(r1.ok && getReservedResourceTotal(s, 'wood') === 20, 'RF-169: First atomic reservation must succeed');

    // Actor 2 tries to double-book the SAME tile (15,15) with 5 wood -> MUST fail atomically (wood stays 20)!
    const r2Tile = acquireAtomicReservation(s, {
      actorId: w2.id,
      domain: 'build',
      taskKey: 'wall_15_15_dup',
      resource: 'wood',
      quantity: 5,
      tile: { x: 15, y: 15 },
    });
    check(
      !r2Tile.ok && r2Tile.blockedBy === 'tile_locked' && getReservedResourceTotal(s, 'wood') === 20,
      'RF-169: Tile lock must reject double-booking atomically without leaking resource reservations'
    );

    // Actor 2 tries to reserve 15 wood on a DIFFERENT tile (only 10 free) -> MUST fail atomically (tile stays free)!
    const r2Res = acquireAtomicReservation(s, {
      actorId: w2.id,
      domain: 'build',
      taskKey: 'wall_16_15',
      resource: 'wood',
      quantity: 15,
      tile: { x: 16, y: 15 },
    });
    check(
      !r2Res.ok && r2Res.blockedBy === 'resource_shortfall' && getReservedResourceTotal(s, 'wood') === 20,
      'RF-169: Insufficient free stock must reject reservation atomically'
    );

    // Anti-pingpong hysteresis: w1 tries switching tasks 5s later with only +4 utility gain -> blocked!
    s.gameTime = 205;
    const pingpong = acquireAtomicReservation(s, {
      actorId: w1.id,
      domain: 'haul',
      taskKey: 'minor_haul',
      utilityScore: 64,
      hysteresisWindowSec: 30,
      minSwitchGain: 15,
    });
    check(
      !pingpong.ok && pingpong.blockedBy === 'pingpong_hysteresis',
      'RF-169: Anti-pingpong hysteresis must block rapid low-gain task oscillation'
    );

    // Urgent override bypasses hysteresis cleanly.
    const urgentBypass = acquireAtomicReservation(s, {
      actorId: w1.id,
      domain: 'medical',
      taskKey: 'urgent_triage',
      utilityScore: 62,
      urgentOverride: true,
    });
    check(urgentBypass.ok, 'RF-169: Urgent override must bypass anti-pingpong hysteresis');

    // Auto-release on interruption: w2 reserves tile (16,15) + 10 wood, then gets downed -> auto-released!
    const r2Ok = acquireAtomicReservation(s, {
      actorId: w2.id,
      domain: 'build',
      taskKey: 'wall_16_15',
      resource: 'wood',
      quantity: 10,
      tile: { x: 16, y: 15 },
    });
    check(r2Ok.ok && getReservedResourceTotal(s, 'wood') === 30, 'RF-169: Exact remaining 10 wood reserved');
    w2.downed = true;
    const released = reconcileStaleReservations(s);
    check(
      released.includes(r2Ok.reservation!.id) && getReservedResourceTotal(s, 'wood') === 20,
      'RF-169: Downed actor reservation must auto-release immediately'
    );
    w2.downed = false;

    // Handoff without double payment: hand off w1's 20-wood job to w3 (paid once -> consume charges 0!).
    const handoff = handoffReservationWithoutRepayment(s, r1.reservation!.id, w3.id, true);
    check(
      handoff.ok &&
        s.resources.wood === 10 &&
        handoff.newReservation?.paidAlready === true,
      'RF-169: Handoff must charge resource once and mark paidAlready=true'
    );
    const finish = consumeReservation(s, handoff.newReservation!.id);
    check(
      finish.consumed && finish.deducted === 0 && s.resources.wood === 10,
      'RF-169: Continuing handed-off reservation must deduct 0 (no double payment)'
    );

    // Manual interruption release & negative input check.
    check(interruptReservation(s, urgentBypass.reservation!.id, 'Reassigned'), 'RF-169: Explicit interrupt releases');
    check(
      !acquireAtomicReservation(s, {
        actorId: w3.id,
        domain: 'build',
        taskKey: 'bad_qty',
        resource: 'wood',
        quantity: -5,
      }).ok,
      'RF-169: Negative reservation quantity must be rejected'
    );
  }

  // =========================================================================
  // 8. RF-170 — Pre-Idle Evaluator (Protects Urgent & Recovery; All Stages)
  // =========================================================================
  {
    const s = makeColony(166108);
    const [a, friend] = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    s.gameTime = 600;
    a.hp = a.maxHp;
    a.food = 85;
    a.rest = 85;
    a.joy = 80;

    // 1. Protects urgent priorities over hobbies/learning/idle.
    const urgent = evaluateBeforeIdle(s, a.id, {
      urgentTaskLabel: 'Fight storage room fire',
      hobbyLabel: 'Horseshoes',
      learningOpportunityLabel: 'Study smithing',
    });
    check(
      urgent.chosenCategory === 'urgent_priority' && urgent.protectedUrgent,
      'RF-170: Must protect urgent priorities above all personal/idle stages'
    );

    // 2. Protects recovery when injured or exhausted.
    a.rest = 18;
    const recov = evaluateBeforeIdle(s, a.id, {
      pendingDutyLabel: 'Haul stone',
      hobbyLabel: 'Reading',
    });
    check(
      recov.chosenCategory === 'recovery_guard' && recov.protectedRecovery,
      'RF-170: Must protect critical recovery before assigning duties or idle'
    );
    a.rest = 85;

    // 3. Walks duties -> self_care -> personal_interest -> learning -> hobby -> social_bond -> idle.
    check(
      evaluateBeforeIdle(s, a.id, { pendingDutyLabel: 'Harvest rice', hobbyLabel: 'Whittling' }).chosenCategory === 'duty',
      'RF-170: Must pick open colony duty before leisure'
    );
    a.food = 42;
    check(
      evaluateBeforeIdle(s, a.id, { personalInterestLabel: 'Draft sketch' }).chosenCategory === 'self_care',
      'RF-170: Must pick preventive self-care when moderately hungry'
    );
    a.food = 85;
    check(
      evaluateBeforeIdle(s, a.id, { personalInterestLabel: 'Tune radio', learningOpportunityLabel: 'Cook book' }).chosenCategory === 'personal_interest',
      'RF-170: Must pick personal interest when duties/self-care are clear'
    );
    check(
      evaluateBeforeIdle(s, a.id, { learningOpportunityLabel: 'Practice triage', hobbyLabel: 'Music' }).chosenCategory === 'learning',
      'RF-170: Must pick learning when no duties/interests pending'
    );
    check(
      evaluateBeforeIdle(s, a.id, { hobbyLabel: 'Carve flute', socialPartnerId: friend.id }).chosenCategory === 'hobby',
      'RF-170: Must pick hobby before falling back to idle'
    );
    adjustRelation(s, a.id, friend.id, 30);
    check(
      evaluateBeforeIdle(s, a.id, { socialPartnerId: friend.id }).chosenCategory === 'social_bond',
      'RF-170: Must pick social bond before falling back to idle'
    );

    // 4. True idle fallback only when EVERY preceding stage is unavailable, with reason & nextReviewAt!
    for (const other of s.pawns) {
      if (other.id !== a.id) other.awayOnExpeditionId = 'exp_away';
    }
    const idleEval = evaluateBeforeIdle(s, a.id, { reviewIntervalSec: 30 });
    check(
      idleEval.chosenCategory === 'idle' &&
        idleEval.checkedStages.length === 9 &&
        idleEval.reason.length > 15 &&
        idleEval.nextReviewAt === s.gameTime + 30,
      'RF-170: Idle fallback must audit all 8 preceding stages and provide explicit reason + nextReviewAt'
    );
  }

  // =========================================================================
  // 9. RF-215 & RF-222 — Learning Divergence, Grit, Passion, Burnout, Rust & Retraining
  // =========================================================================
  {
    const s = makeColony(166109);
    const [twinA, twinB] = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    s.day = 1;

    // Make starting stats 100% IDENTICAL for twinA and twinB!
    const identicalSkills = {
      shooting: 4,
      melee: 4,
      construction: 4,
      mining: 4,
      growing: 4,
      cooking: 4,
      medical: 4,
      intellectual: 4,
    };
    twinA.skills = { ...identicalSkills };
    twinB.skills = { ...identicalSkills };

    // Only differ in passion, grit, potential, and physical limitation!
    initLearningProfile(s, twinA.id, {
      limitation: 'none',
      passion: { construction: 2, intellectual: 0 },
      grit: { construction: 0.9, intellectual: 0.4 },
      potential: { construction: 18, intellectual: 10 },
    });
    initLearningProfile(s, twinB.id, {
      limitation: 'bad_back',
      passion: { construction: 0, intellectual: 2 },
      grit: { construction: 0.3, intellectual: 0.85 },
      potential: { construction: 8, intellectual: 18 },
    });

    // Repeat 4 construction sessions in a single day for both identical-start colonists.
    const aRuns = [];
    const bRuns = [];
    for (let i = 0; i < 4; i++) {
      aRuns.push(practiceSkillSession(s, twinA.id, 'construction', 60));
      bRuns.push(practiceSkillSession(s, twinB.id, 'construction', 60));
    }

    // Diminishing returns within the same day (session 4 < session 1).
    check(
      aRuns[3].xpGained < aRuns[0].xpGained && aRuns[3].saturationFactor < aRuns[0].saturationFactor,
      'RF-222: Repeated same-day practice must exhibit diminishing returns via dailySaturation'
    );

    // Identical starting stats MUST diverge sharply in learning rate, level, burnout, and career!
    const profA = getLearningProfile(s, twinA.id);
    const profB = getLearningProfile(s, twinB.id);
    const careerA = recommendCareerTrajectory(s, twinA.id);
    const careerB = recommendCareerTrajectory(s, twinB.id);
    check(
      profA.skills.construction.level > profB.skills.construction.level + 0.8 &&
        profB.skills.construction.burnout > profA.skills.construction.burnout &&
        careerA.primarySkill === 'construction' &&
        careerB.primarySkill === 'intellectual',
      'RF-215/222: Identical starting colonists must diverge in learning rate, burnout, and career trajectory'
    );

    // Burnout recovery & skill rust on disuse + faster retraining (latihan ulang)!
    const burnoutBeforeRest = profB.skills.construction.burnout;
    s.day = 12; // 11 days without practicing construction
    const aBeforeRust = profA.skills.construction.level;
    const aPeak = profA.skills.construction.peakLevel;
    const dayAdvB = advanceLearningDay(s, twinB.id, 4, 0.9);
    const dayAdvA = advanceLearningDay(s, twinA.id, 4, 0.9);
    check(
      dayAdvB.recoveredBurnoutSkills.includes('construction') &&
        profB.skills.construction.burnout < burnoutBeforeRest &&
        profA.skills.construction.dailySaturation === 0,
      'RF-222: Resting across days must reset daily saturation and recover burnout'
    );
    check(
      dayAdvA.decayedSkills.includes('construction') &&
        profA.skills.construction.level < aBeforeRust &&
        profA.skills.construction.peakLevel === aPeak &&
        profA.skills.construction.recency < 0.6,
      'RF-222: Prolonged disuse must decay recency and rust skill while preserving peakLevel'
    );

    // Retraining session gets retrainingBonusApplied = true (faster than fresh learning at same headroom)!
    const retrain = practiceSkillSession(s, twinA.id, 'construction', 60);
    check(
      retrain.retrainingBonusApplied && retrain.levelAfter > retrain.levelBefore,
      'RF-222: Retraining a rusted skill below peakLevel must apply retraining bonus'
    );
  }

  // =========================================================================
  // 10. RF-297 — Moral/Value Conflict Stress & Long-Term Habit Evolution
  // =========================================================================
  {
    const s = makeColony(166110);
    const [p] = s.pawns.filter((c) => c.faction === 'colony' && !c.dead);
    s.day = 2;

    initMoralProfile(s, p.id, { compassion: 92, fairness: 88, honesty: 80 });
    const predBefore = predictMoralReaction(s, p.id, {
      label: 'Turn away wounded traveler',
      violates: ['compassion'],
      severity: 0.65,
      coerced: true,
    });

    // Repeated coerced decisions violating compassion & fairness leave moral stress and evolve habits!
    const d1 = evaluateMoralDecision(s, p.id, {
      label: 'Confiscate family rations',
      violates: ['compassion', 'fairness'],
      severity: 0.75,
      coerced: true,
    });
    const d2 = evaluateMoralDecision(s, p.id, {
      label: 'Turn away wounded traveler',
      violates: ['compassion'],
      severity: 0.85,
      coerced: true,
    });
    const d3 = evaluateMoralDecision(s, p.id, {
      label: 'Falsify council tally',
      violates: ['honesty', 'fairness'],
      severity: 0.8,
      coerced: true,
    });

    const prof = getMoralProfile(s, p.id);
    const predAfter = predictMoralReaction(s, p.id, {
      label: 'Turn away wounded traveler',
      violates: ['compassion'],
      severity: 0.65,
      coerced: true,
    });

    check(
      d1.stressDelta > 0 &&
        d2.stressDelta > 0 &&
        d3.stressDelta > 0 &&
        prof.moralStress >= 60 &&
        prof.habits.refusalTendency > 0.45 &&
        prof.habits.distrustAuthority > 0.45 &&
        prof.temperament === 'conscientious_objector',
      'RF-297: Repeated value violations must build moral stress, shift long-term habits, and evolve temperament'
    );
    check(
      predAfter.effectiveConflictScore > predBefore.effectiveConflictScore &&
        predAfter.predictedResponse === 'refuse',
      `RF-297: Habit evolution must shift future reaction toward refusal (before=${predBefore.predictedResponse}, after=${predAfter.predictedResponse})`
    );

    // Upholding principles relieves moral stress.
    const stressPeak = prof.moralStress;
    const heal = evaluateMoralDecision(s, p.id, {
      label: 'Share hearth soup with newcomers',
      upholds: ['compassion', 'fairness'],
      severity: 0.8,
    });
    check(
      heal.stressDelta < 0 && prof.moralStress < stressPeak,
      'RF-297: Principle-aligned decision must reduce accumulated moral stress'
    );
  }

  // =========================================================================
  // 11. RF-305 — Scored Emergent-Conflict Composer
  // =========================================================================
  {
    const s = makeColony(166111);
    const [a, b] = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    s.day = 6;
    // Healthy, plentiful baseline: ungrounded conflicts must NOT be feasible!
    s.resources.meal = 40;
    s.resources.raw_food = 50;
    s.weather = { type: 'clear', endsAt: s.gameTime + 600 };
    const calmCandidates = composeEmergentConflicts(s);
    check(
      calmCandidates.every((c) => !c.feasible && c.feasibilityScore === 0 && c.preconditionsFailed.length > 0),
      'RF-305: Calm well-supplied colony must reject ungrounded conflicts with explicit failed preconditions'
    );

    // Introduce real shortages + refuted rumor + moral stress + custom template -> grounded conflicts emerge!
    s.resources.meal = 2;
    s.resources.raw_food = 1;
    a.food = 40;
    adjustRelation(s, a.id, b.id, -25);
    recordFirsthandObservation(s, b.id, {
      topicKey: 'pantry:secret_stash',
      claim: 'Pantry has 20 spare meals',
      value: { exists: true, count: 20 },
    });
    spreadRumor(s, b.id, a.id, 'pantry:secret_stash');
    correctBeliefWithEvidence(s, a.id, 'pantry:secret_stash', {
      claim: 'Pantry is almost empty (2 meals)',
      value: { exists: false, count: 2 },
      reason: 'Checked pantry shelves directly.',
    });
    registerCustomConflictTemplate(s, {
      templateId: 'medicine_hoarding_row',
      title: 'Clinic Medicine Reserve Row',
      cooldownDays: 3,
      minActors: 2,
      requiredResourceBelow: { resource: 'medicine', threshold: 5 },
      consequencePreview: ['Clinic stock audit'],
    });
    s.resources.medicine = 1;

    const tenseCandidates = composeEmergentConflicts(s);
    const feasibleOnes = tenseCandidates.filter((c) => c.feasible);
    check(
      feasibleOnes.length >= 3 &&
        feasibleOnes.some((c) => c.templateId === 'ration_dispute' && c.evidence.length >= 2) &&
        feasibleOnes.some((c) => c.templateId === 'rumor_misunderstanding') &&
        feasibleOnes.some((c) => c.templateId === 'medicine_hoarding_row'),
      'RF-305: Real state evidence must unlock scored feasible conflicts with eligible actors and evidence'
    );

    // Activate top conflict and resolve via compromise -> opinion recovers & repetition cooldown engages!
    const opinionBefore = getRelation(s, a.id, b.id).opinion;
    const activeConf = activateEmergentConflict(s, 'ration_dispute', 40);
    check(Boolean(activeConf) && activeConf!.status === 'active', 'RF-305: Must activate feasible conflict');

    const resolvedConf = resolveEmergentConflict(
      s,
      activeConf!.id,
      'resolved_compromise',
      'Agreed on equal meal portions and joint foraging shift.',
      5
    );
    const opinionAfter = getRelation(s, a.id, b.id).opinion;
    const postCooldown = composeEmergentConflicts(s).find((c) => c.templateId === 'ration_dispute');
    check(
      resolvedConf?.status === 'resolved_compromise' &&
        opinionAfter > opinionBefore &&
        Boolean(postCooldown?.cooldownBlocked) &&
        !postCooldown?.feasible,
      'RF-305: Resolving conflict must apply social consequences and block immediate repetition via cooldown'
    );
  }

  // =========================================================================
  // 12. RF-321 — Causal Chronicle Graph (Root-Cause Trace & Deterministic Replay)
  //     + Full Colony Save/Reload Round-Trip & Corrupt-Payload Guards
  // =========================================================================
  {
    const s = makeColony(166112);
    const [a, b] = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    s.day = 7;
    s.gameTime = 1400;

    const chain1 = recordCausalChain(s, {
      domain: 'survival',
      event: { id: 'ev_cold_snap', label: 'Winter Cold Snap', summary: 'Sudden -18C freeze hit Mindspire.' },
      actors: [
        { actorId: a.id, label: a.name, summary: 'Timber cutter on north route' },
        { actorId: b.id, label: b.name, summary: 'Scout who reported riverbend grove' },
      ],
      facts: [
        { id: 'fact_felled', label: 'Riverbend grove depleted', summary: '0 standing trees found on inspection' },
      ],
      decision: {
        id: 'dec_reroute',
        actorId: a.id,
        label: 'Reroute to North Ridge',
        summary: 'Corrected scout belief and marched to surviving pines.',
      },
      outcome: {
        id: 'out_hearth_fueled',
        label: 'Hearth fueled before midnight',
        summary: 'Delivered 24 wood; colony survived frost without frostbite.',
      },
    });

    // Add a downstream economy chain linked to the survival outcome!
    const econDec = recordCausalNode(s, {
      id: 'dec_tavern_open',
      kind: 'decision',
      domain: 'economy',
      actorId: a.id,
      label: 'Open Warm Hearth Stall',
      summary: 'Surplus fuel allowed evening soup service.',
    });
    const econOut = recordCausalNode(s, {
      id: 'out_morale_surge',
      kind: 'outcome',
      domain: 'economy',
      label: 'Colony Morale Restored',
      summary: 'Warm evening meal lifted everyone by +8 mood.',
    });
    linkCausalNodes(s, chain1.outcomeNode.id, econDec.id, 'triggered');
    linkCausalNodes(s, econDec.id, econOut.id, 'caused');

    // Negative graph guard: self-loop rejected; cycle safely handled during backward trace!
    check(linkCausalNodes(s, econOut.id, econOut.id, 'caused') === null, 'RF-321: Self-loop edge must be rejected');
    linkCausalNodes(s, econOut.id, chain1.decisionNode.id, 'triggered', 'synthetic cycle test');

    const trace = traceRootCauses(s, econOut.id);
    check(
      trace.found &&
        trace.rootNodes.some((n) => n.id === 'ev_cold_snap') &&
        trace.involvedActorIds.includes(a.id) &&
        trace.involvedFactIds.includes('fact_felled') &&
        trace.paths.some((p) => p[0].id === 'ev_cold_snap' && p[p.length - 1].id === 'out_morale_surge'),
      'RF-321: Backward root-cause trace must traverse economy -> survival -> root cold_snap event safely even with cycle'
    );

    const unknownTrace = traceRootCauses(s, 'nonexistent_node');
    check(!unknownTrace.found && unknownTrace.rootNodes.length === 0, 'RF-321: Unknown node trace returns found=false');

    const queriedEcon = queryCausalChronicle(s, { domain: 'economy', text: 'morale' });
    check(
      queriedEcon.length === 1 && queriedEcon[0].id === 'out_morale_surge',
      'RF-321: Chronicle query must filter by domain and text cleanly'
    );

    // Deterministic replay BEFORE save/reload
    const replayBefore = replayCausalChronicle(s);
    check(
      replayBefore.totalNodes === 8 && replayBefore.replayChecksum.length === 8,
      'RF-321: Deterministic replay must produce steps and stable checksum'
    );

    // Seed additional subsystem data before full colony save/reload round-trip!
    registerHorizonPlan(s, {
      horizon: 'camp_plan',
      entryPoint: 'council',
      outcomeKey: 'persist_plan',
      title: 'Persist camp storage',
      horizonSpanMinutes: 2 * 1440,
    });
    initLearningProfile(s, a.id, { passion: { cooking: 2 } });
    initMoralProfile(s, a.id, { honesty: 85 });

    const reloaded = roundTripSave(s, check);
    const replayAfter = replayCausalChronicle(reloaded);
    const summaryAfter = summarizeCognitionAndMemory16(reloaded);
    check(
      replayAfter.replayChecksum === replayBefore.replayChecksum &&
        replayAfter.totalNodes === replayBefore.totalNodes &&
        summaryAfter.horizonPlans === 1 &&
        summaryAfter.learningProfiles >= 1 &&
        summaryAfter.moralProfiles >= 1,
      'Save/reload round-trip must preserve all Cognition & Memory 1.6 state and yield identical replayChecksum'
    );

    // Direct compact serialization + corrupt-payload safety tests!
    const raw = serializeCognitionAndMemory16(reloaded);
    const parsed = deserializeCognitionAndMemory16(raw);
    check(Boolean(parsed) && parsed!.causalNodes.length === 8, 'Direct serialize/deserialize must round-trip cleanly');

    const fresh = makeColony(166113);
    check(
      restoreCognitionAndMemory16(fresh, raw) &&
        getCognitionAndMemory16State(fresh).causalNodes.length === 8,
      'restoreCognitionAndMemory16 must attach validated state cleanly'
    );

    // Corrupt payloads MUST return null/false and NEVER throw!
    check(deserializeCognitionAndMemory16('') === null, 'Empty payload must return null');
    check(deserializeCognitionAndMemory16('{bad-json') === null, 'Malformed JSON must return null');
    check(deserializeCognitionAndMemory16(JSON.stringify({ version: 99, serial: 0 })) === null, 'Unknown version must return null');
    check(
      deserializeCognitionAndMemory16(JSON.stringify({ ...parsed, serial: -1 })) === null,
      'Negative serial must be rejected'
    );
    check(
      deserializeCognitionAndMemory16(
        JSON.stringify({
          ...parsed,
          epistemicFacts: [{ id: 'bad', actorId: 'a', topicKey: 't', baseCertainty: 99 }],
        })
      ) === null,
      'Out-of-range certainty in epistemicFacts must be rejected'
    );
    check(
      !restoreCognitionAndMemory16(
        fresh,
        JSON.stringify({
          ...parsed,
          reservations: [{ id: 'r1', actorId: 'a', quantity: -3 }],
        })
      ),
      'Negative reservation quantity in corrupt payload must fail restore cleanly'
    );
  }

  return {
    assertions,
    detail: `Cognition & Memory 1.6 (13 RFs: RF-113/117/119/121/125/163/169/170/215/222/297/305/321) passed ${assertions} assertions`,
  };
}
