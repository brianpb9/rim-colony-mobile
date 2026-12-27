import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  advanceCaptiveIntegration,
  advanceSariStage,
  applyWorkplaceHealthImpact,
  assessEnvironmentQuality,
  chooseSafeSpot,
  classifyGatheringEligibility,
  cleanSpaceTiles,
  closeCampfireGathering,
  commitPersonalGoal,
  compareReciprocityTrajectories,
  conferCivicTitle,
  conveneCampfireGathering,
  deserializeEverydayBonds16,
  emitDelayedHumanReaction,
  evaluateBedExpansionFulfillment,
  evaluateBehavioralPressureAndBreakthrough,
  evaluateCaptiveNegotiation,
  evaluateCulturalValueTension,
  evaluateDiningPartnerStatus,
  evaluateOpeningWindowCoverage,
  executeCaptiveNegotiation,
  getEverydayBonds16State,
  guardMemorialCreation,
  initOpeningHumanArc,
  inspectPatientForPortion,
  progressBreakthrough,
  questionPortionIntent,
  recordCaptiveTreatment,
  recordGatheringVote,
  recordHouseholdFavor,
  recordLifeWebEvent,
  recordSharedDining,
  recordTavernDebt,
  recordTitleDuty,
  registerCaptive,
  registerHousehold,
  reportPortionCarried,
  resolveBedContention,
  resolveCompetingNeeds,
  resolveHouseholdFavor,
  resolvePortionMisunderstanding,
  restoreEverydayBonds16,
  runNewcomerOnboarding,
  serializeEverydayBonds16,
  settleInheritedDebt,
  simulateLeanSeasonOutcome,
  startSariStoryArc,
  summarizeLifeWebCoverage,
  traceLifeWebChain,
  transferTitleAndLineage,
  triggerRexToolMoment,
} from '../src/game/social/everydayBonds16';
import { adjustRelation, getRelation } from '../src/game/social/social';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveNewColony,
} from '../src/game/storage';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeColony(seed = 162001): GameState {
  return runWithClock({ rng: seed, sequence: 72000, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthvale',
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

function addColonist(s: GameState, id: string, name: string, age = 28, x = 24, y = 24): Pawn {
  const used = new Set(s.pawns.map((p) => p.name));
  const pawn = createColonist(x, y, s.pawns.length, 'pistol', used);
  pawn.id = id;
  pawn.name = name;
  pawn.age = age;
  pawn.isYouth = age < 18;
  pawn.hp = pawn.maxHp;
  pawn.bleeding = 0;
  pawn.downed = false;
  pawn.dead = false;
  pawn.mood = 78;
  pawn.food = 84;
  pawn.rest = 84;
  pawn.skills = {
    shooting: 5,
    melee: 5,
    construction: 6,
    mining: 5,
    growing: 6,
    cooking: 6,
    medical: 6,
    intellectual: 6,
  };
  s.pawns.push(pawn);
  return pawn;
}

function putStructure(
  s: GameState,
  x: number,
  y: number,
  type: Exclude<StructureType, 'wood_floor' | 'stone_floor'>
): void {
  const maxHp = STRUCTURES[type].maxHp;
  s.tiles[y][x].terrain = 'wood_floor';
  s.tiles[y][x].natural = 'none';
  s.tiles[y][x].structure = { type, hp: maxHp, maxHp };
  s.tiles[y][x].blueprint = null;
  s.tiles[y][x].fire = 0;
  markGridDirty(s);
}

function clearAllStructuresOfType(s: GameState, types: StructureType[]): void {
  const set = new Set<string>(types);
  for (let y = 0; y < s.height; y++) {
    for (let x = 0; x < s.width; x++) {
      if (s.tiles[y][x].structure && set.has(s.tiles[y][x].structure!.type)) {
        s.tiles[y][x].structure = null;
      }
    }
  }
  markGridDirty(s);
}

function ensureLocalStorage(): void {
  const g = globalThis as { localStorage?: Storage };
  if (g.localStorage) return;
  const map = new Map<string, string>();
  g.localStorage = {
    get length() {
      return map.size;
    },
    clear() {
      map.clear();
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    key(i: number) {
      return Array.from(map.keys())[i] ?? null;
    },
    removeItem(k: string) {
      map.delete(k);
    },
    setItem(k: string, v: string) {
      map.set(k, String(v));
    },
  };
}

function roundTripSave(s: GameState, check: (ok: unknown, msg: string) => void): GameState {
  ensureLocalStorage();
  const saved = saveNewColony(s);
  check(saved.ok, 'Save failed: ' + saved.error);
  const raw = exportSaveJson(s.colonyId!);
  check(Boolean(raw), 'Export save JSON failed');
  deleteSaveSlot(s.colonyId!);
  const imported = importSaveJson(raw!);
  check(imported.ok, 'Import save JSON failed: ' + imported.error);
  const loaded = loadSaveSlot(s.colonyId!);
  check(Boolean(loaded), 'Load save slot failed');
  deleteSaveSlot(s.colonyId!);
  return loaded!;
}

export function runEverydayBonds16Tests(): { assertions: number; detail: string } {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) throw new Error(`everydayBonds16 test failed (#${assertions}): ${msg}`);
  };

  // ==========================================================================
  // 1. RF-016: Non-Disruptive Voice/Reason Gatherings
  // ==========================================================================
  {
    const s = makeColony(162101);
    const cols = s.pawns.filter((p) => p.faction === 'colony');
    const voter1 = cols[0];
    const voter2 = cols[1];
    const patient = cols[2];
    const doctor = addColonist(s, 'doc_016', 'Dr. Lin', 34, 22, 22);
    const responder = addColonist(s, 'resp_016', 'Kira', 29, 23, 22);
    const awayScout = addColonist(s, 'away_016', 'Orin', 31, 24, 22);

    putStructure(s, 25, 25, 'campfire');
    voter1.x = 22;
    voter1.y = 25;
    voter2.x = 28;
    voter2.y = 25;

    // Patient in med_bed / bleeding
    patient.hp = Math.round(patient.maxHp * 0.4);
    patient.bleeding = 0.6;
    patient.job = { type: 'sleep', label: 'Resting wounded' };

    // Active tending doctor
    doctor.job = { type: 'tend', targetId: patient.id, label: 'Tending patient' };
    doctor.path = [{ x: 24, y: 24 }];

    // Emergency firefighter responder
    responder.job = { type: 'firefight', targetX: 20, targetY: 20, label: 'Fighting wildfire' };
    responder.path = [{ x: 21, y: 20 }];

    // Away scout
    awayScout.awayOnExpeditionId = 'exp_99';

    // Negative: fewer than 2 options rejected
    const badGather = conveneCampfireGathering(s, { topic: 'Single choice', options: ['OnlyOne'] });
    check(!badGather.ok, 'Gathering with < 2 options must fail');

    const res = conveneCampfireGathering(s, {
      topic: 'Winter Fuel Reserve',
      options: ['Split Logs', 'Coal Trade'],
      anchor: { x: 25, y: 25 },
    });
    check(res.ok && Boolean(res.gathering), 'Campfire gathering should convene');
    const g = res.gathering!;

    // Verify strict exclusions & zero disruption of job/path
    check(
      g.excluded.some((e) => e.pawnId === patient.id && e.reason === 'active_patient'),
      'Active patient must be excluded'
    );
    check(
      g.excluded.some((e) => e.pawnId === doctor.id && e.reason === 'tending_doctor'),
      'Tending doctor must be excluded'
    );
    check(
      g.excluded.some((e) => e.pawnId === responder.id && e.reason === 'emergency_responder'),
      'Emergency responder must be excluded'
    );
    check(
      g.excluded.some((e) => e.pawnId === awayScout.id && e.reason === 'away_or_unavailable'),
      'Away colonist must be excluded'
    );
    check(doctor.job.type === 'tend' && doctor.path.length === 1, 'Tending doctor job/path must not be disturbed');
    check(responder.job.type === 'firefight' && responder.path.length === 1, 'Responder job/path must not be disturbed');
    check(patient.job.type === 'sleep', 'Patient rest must not be disturbed');

    // Verify eligible participants walk to the campfire
    check(g.participants.length === 2, 'Exactly 2 healthy available colonists should attend');
    check(g.participants.every((p) => p.walkedToFire), 'Eligible participants should have routes to campfire');

    // Negative: excluded pawn attempting to vote is rejected
    const blockedDocVote = recordGatheringVote(s, g.id, doctor.id, 'Split Logs', 'Need heat');
    check(!blockedDocVote.ok, 'Tending doctor must be blocked from voting');
    const blockedPatientVote = recordGatheringVote(s, g.id, patient.id, 'Split Logs', 'Cold');
    check(!blockedPatientVote.ok, 'Active patient must be blocked from voting');
    const emptyReasonVote = recordGatheringVote(s, g.id, voter1.id, 'Split Logs', '   ');
    check(!emptyReasonVote.ok, 'Vote without concrete reason must be rejected');

    // Valid voice/reason votes
    const v1 = recordGatheringVote(s, g.id, voter1.id, 'Split Logs', 'Forest timber is nearby and safe.');
    const v2 = recordGatheringVote(s, g.id, voter2.id, 'Split Logs', 'Saves silver for medicine.');
    check(v1.ok && v2.ok, 'Eligible voters should record votes with reasons');

    // Negative: duplicate ballot rejected
    const dup = recordGatheringVote(s, g.id, voter1.id, 'Coal Trade', 'Changed mind');
    check(!dup.ok, 'Duplicate vote by same voter must be rejected');

    const closed = closeCampfireGathering(s, g.id);
    check(closed.ok && closed.winner === 'Split Logs', 'Gathering should close with winning option');
    check(
      classifyGatheringEligibility(s, responder).reason === 'emergency_responder',
      'Live eligibility helper should still classify responder correctly'
    );
  }

  // ==========================================================================
  // 2. RF-027: Opening Human Moments (Rex, Tools, Safe-Spot, Needs, Goal)
  // ==========================================================================
  {
    const s = makeColony(162102);
    const hero = s.pawns.find((p) => p.faction === 'colony')!;
    const init = initOpeningHumanArc(s, {
      protagonistId: hero.id,
      personalTool: 'brass wrench',
      startedAtSec: 100,
    });
    check(init.ok && Boolean(init.arc), 'Opening human arc should initialize');
    const arcId = init.arc!.id;

    // Negative: cannot emit delayed reaction before moment occurs
    const premature = emitDelayedHumanReaction(s, arcId, {
      sourceWindow: 'rex_tool_moment',
      spokenText: 'Glad Rex kept it safe',
      atSec: 150,
    });
    check(!premature.ok, 'Delayed reaction before source moment must be rejected');

    // Window 1: Rex & personal tool
    const rexRes = triggerRexToolMoment(s, arcId, 'warm', 180);
    check(rexRes.ok && rexRes.observableCue!.includes('brass wrench'), 'Rex tool moment should produce observable cue');

    // Window 2: Safe-spot choice
    const badSpot = chooseSafeSpot(s, arcId, 'nonexistent_spot', 360);
    check(!badSpot.ok, 'Unknown safe-spot option must fail');
    const spotRes = chooseSafeSpot(s, arcId, 'sheltered_hollow', 420);
    check(spotRes.ok && spotRes.chosen!.coverScore > 70, 'Safe-spot choice should resolve with real scores');

    // Window 3: Competing personal needs
    const badNeeds = resolveCompetingNeeds(s, arcId, {
      needA: 'rest',
      needB: 'rest',
      chosenNeed: 'rest',
      urgencyA: 80,
      urgencyB: 80,
      rationale: 'Same need',
    });
    check(!badNeeds.ok, 'Identical competing needs must be rejected');
    const needsRes = resolveCompetingNeeds(s, arcId, {
      needA: 'repair_shelter_roof',
      needB: 'eat_hot_meal',
      chosenNeed: 'repair_shelter_roof',
      urgencyA: 86,
      urgencyB: 72,
      rationale: 'Rain is closing in before dusk.',
      atSec: 840,
    });
    check(needsRes.ok && needsRes.dilemma!.deferredNeed === 'eat_hot_meal', 'Competing needs dilemma should record chosen and deferred need');

    // Window 4: Delayed observable reaction
    const reactRes = emitDelayedHumanReaction(s, arcId, {
      sourceWindow: 'safe_spot_choice',
      spokenText: 'Good call picking the sheltered hollow — wind barely hits us here.',
      moodDelta: 6,
      atSec: 1200,
    });
    check(reactRes.ok && Boolean(reactRes.reaction), 'Delayed reaction referencing chosen safe spot should succeed');

    // Window 5: Player-remembered personal goal
    const goalRes = commitPersonalGoal(s, arcId, {
      title: 'Keep a warm hearth running through first winter',
      anchoredMemory: 'Rex brought back the brass wrench at dusk',
      targetSkill: 'construction',
      setAtSec: 1560,
    });
    check(goalRes.ok && hero.aim?.skill === 'construction', 'Personal goal should commit and guide pawn aim');

    const coverage = evaluateOpeningWindowCoverage(s, arcId);
    check(coverage.found && coverage.missingWindows.length === 0, 'All 5 opening windows must be covered');
    check(coverage.allFiveWithin30Min && coverage.spanSec <= 1800, 'All 5 windows must fit within 30 minutes (1800s)');
  }

  // ==========================================================================
  // 3. RF-108 & RF-181: Full Multi-Stage Sari Story Arc + Plan Adaptation
  // ==========================================================================
  {
    const s = makeColony(162103);
    const cols = s.pawns.filter((p) => p.faction === 'colony');
    const sari = cols[0];
    sari.name = 'Sari';
    const newcomerTeacher = cols[1];
    const patient = cols[2];
    const apprentice = addColonist(s, 'appr_sari', 'Bima', 19, 24, 24);
    const patron = addColonist(s, 'patron_sari', 'Taro', 33, 25, 24);

    // Clear stoves/solar/batteries initially to test failure-driven adaptation (RF-181)
    clearAllStructuresOfType(s, ['stove', 'campfire', 'solar_panel', 'battery']);
    s.resources.raw_food = 20;
    s.resources.wood = 40;
    s.research.unlocked.electricity = true;

    const start = startSariStoryArc(s, {
      protagonistId: sari.id,
      teacherId: newcomerTeacher.id,
      learnedTechnique: 'fermented ginger hearth base',
    });
    check(start.ok && Boolean(start.arc), 'Sari story arc should start with newcomer learning');
    const arcId = start.arc!.id;

    // Negative: skipping hearth_stove straight to patient_soup_recipe must fail
    const skipAttempt = advanceSariStage(s, arcId, {
      stage: 'patient_soup_recipe',
      patientId: patient.id,
      recipeName: 'Ginger Broth',
    });
    check(!skipAttempt.ok, 'Skipping prerequisite hearth_stove stage must fail');

    // Stage 2 failure adaptation: no stove -> campfire fallback adapts plan
    putStructure(s, 25, 25, 'campfire');
    const stoveFallback = advanceSariStage(s, arcId, {
      stage: 'hearth_stove',
      allowCampfireFallback: true,
    });
    check(stoveFallback.ok && stoveFallback.adapted === true, 'Missing stove should trigger campfire plan adaptation');

    // Now build real stove and complete Stage 2
    putStructure(s, 26, 25, 'stove');
    const stoveReal = advanceSariStage(s, arcId, { stage: 'hearth_stove' });
    check(stoveReal.ok && stoveReal.stageCompleted === 'hearth_stove', 'Real stove should complete hearth_stove stage');

    // Stage 3: Patient soup recipe (negative: healthy patient fails)
    patient.hp = patient.maxHp;
    patient.illness = null;
    patient.bleeding = 0;
    const healthySoup = advanceSariStage(s, arcId, {
      stage: 'patient_soup_recipe',
      patientId: patient.id,
      recipeName: "Sari's Ginger Convalescent Soup",
    });
    check(!healthySoup.ok, 'Convalescent soup stage must require an actually ill/injured patient');

    patient.hp = Math.round(patient.maxHp * 0.55);
    patient.illness = { name: 'Autumn Chill', severity: 0.45, immunity: 0.25 };
    const soupRes = advanceSariStage(s, arcId, {
      stage: 'patient_soup_recipe',
      patientId: patient.id,
      recipeName: "Sari's Ginger Convalescent Soup",
    });
    check(soupRes.ok && soupRes.stageCompleted === 'patient_soup_recipe', 'Convalescent soup should complete and heal patient');
    check(patient.illness!.immunity > 0.25, 'Convalescent soup must improve patient immunity');

    // Stage 4: Backup power failure -> firewood fallback adaptation -> real solar + battery
    const powerFallback = advanceSariStage(s, arcId, {
      stage: 'backup_power_resilience',
      allowFuelFallback: true,
    });
    check(powerFallback.ok && powerFallback.adapted === true, 'Missing backup power should adapt plan to fuel fallback');

    putStructure(s, 27, 25, 'solar_panel');
    putStructure(s, 28, 25, 'battery');
    const powerReal = advanceSariStage(s, arcId, { stage: 'backup_power_resilience' });
    check(powerReal.ok && powerReal.stageCompleted === 'backup_power_resilience', 'Real solar+battery should complete backup power stage');

    // Stage 5: Teaching apprentice
    const teachRes = advanceSariStage(s, arcId, {
      stage: 'teaching_apprentice',
      apprenticeId: apprentice.id,
      lessons: 4,
    });
    check(teachRes.ok && teachRes.stageCompleted === 'teaching_apprentice', 'Teaching apprentice should transfer cooking skill');
    check(apprentice.mentorId === sari.id, 'Apprentice mentorId should link to Sari');

    // Stage 6: Opening tavern (test pop-up adaptation when food scarce, then real opening)
    s.resources.raw_food = 1;
    s.resources.meal = 0;
    const tavernAdapt = advanceSariStage(s, arcId, {
      stage: 'tavern_opening',
      tavernName: "Sari's Hearth Kedai",
      location: { x: 26, y: 26 },
      allowPopUpFallback: true,
    });
    check(tavernAdapt.ok && tavernAdapt.adapted === true, 'Thin pantry should adapt tavern plan to pop-up stall');

    s.resources.raw_food = 18;
    const tavernReal = advanceSariStage(s, arcId, {
      stage: 'tavern_opening',
      tavernName: "Sari's Hearth Kedai",
      location: { x: 26, y: 26 },
      startingSilver: 30,
    });
    check(tavernReal.ok && tavernReal.stageCompleted === 'tavern_opening', 'Tavern should open once pantry is ready');

    // Record patron tabs in debt book before inheritance
    const debt1 = recordTavernDebt(s, arcId, patron.id, 14, 'Winter soup credit');
    const debt2 = recordTavernDebt(s, arcId, newcomerTeacher.id, 8, 'Warm tea tab');
    check(debt1.ok && debt2.ok, 'Tavern debt entries should record cleanly');

    // Stage 7 & 8: Recipe & debt inheritance -> Named successor
    const inheritRes = advanceSariStage(s, arcId, {
      stage: 'recipe_debt_inheritance',
      successorId: apprentice.id,
    });
    check(inheritRes.ok && inheritRes.stageCompleted === 'recipe_debt_inheritance', 'Recipes and debt ledger should pass to apprentice');

    const succRes = advanceSariStage(s, arcId, {
      stage: 'named_successor',
      successorId: apprentice.id,
    });
    check(succRes.ok && succRes.stageCompleted === 'named_successor', 'Apprentice should be installed as named successor');

    // Successor collects one debt and forgives another
    const repay = settleInheritedDebt(s, arcId, debt1.entry!.id, 'repay', apprentice.id);
    const forgive = settleInheritedDebt(s, arcId, debt2.entry!.id, 'forgive', apprentice.id);
    check(repay.ok && repay.entry!.status === 'repaid', 'Successor should collect inherited debt');
    check(forgive.ok && forgive.entry!.status === 'forgiven', 'Successor should be able to forgive inherited debt');
    const doubleSettle = settleInheritedDebt(s, arcId, debt1.entry!.id, 'repay', apprentice.id);
    check(!doubleSettle.ok, 'Already-settled debt cannot be settled twice');

    const finalArc = getEverydayBonds16State(s).sariArcs.find((a) => a.id === arcId)!;
    check(finalArc.completedStages.length === 8, 'All 8 Sari story stages must be completed');
    check(finalArc.adaptations.length === 3 && finalArc.adaptations.every((a) => a.resolved), 'All 3 failure adaptations should be tracked and resolved');
  }

  // ==========================================================================
  // 4. RF-124: Last-Bed Contention, Yielding Gratitude & Real Bed Expansion
  // ==========================================================================
  {
    const s = makeColony(162104);
    const [fitPawn, weakPawn] = s.pawns.filter((p) => p.faction === 'colony');
    clearAllStructuresOfType(s, ['bed', 'med_bed']);

    // 0 beds -> no_bed_available
    const zeroBeds = resolveBedContention(s, fitPawn.id, weakPawn.id);
    check(zeroBeds.ok && zeroBeds.record!.outcome === 'no_bed_available', 'Zero beds should report no_bed_available');

    // Exactly 1 bed: fit yields to injured/weak
    putStructure(s, 24, 24, 'bed');
    fitPawn.hp = fitPawn.maxHp;
    fitPawn.rest = 85;
    fitPawn.bleeding = 0;
    weakPawn.hp = Math.round(weakPawn.maxHp * 0.45);
    weakPawn.rest = 20;
    weakPawn.bleeding = 0.5;

    const beforeOp = getRelation(s, weakPawn.id, fitPawn.id).opinion;
    const oneBed = resolveBedContention(s, fitPawn.id, weakPawn.id);
    check(oneBed.ok && oneBed.record!.outcome === 'yielded_last_bed', 'Single bed must trigger yielding');
    check(oneBed.record!.bedRecipientId === weakPawn.id, 'Injured/weaker colonist must receive the last bed');
    check(oneBed.record!.yieldedById === fitPawn.id, 'Fitter colonist must yield the last bed');
    check(oneBed.record!.expansionPrompted && oneBed.record!.targetBedCount === 2, 'Yielding must prompt bed expansion');
    check(
      getRelation(s, weakPawn.id, fitPawn.id).opinion > beforeOp,
      'Recipient must remember gratitude toward yielder'
    );

    // Before building extra bed, expansion is not fulfilled
    const preExpand = evaluateBedExpansionFulfillment(s, oneBed.record!.id);
    check(preExpand.ok && !preExpand.fulfilled, 'Bed expansion should not be fulfilled before a new bed is built');

    // Build a second proper bed -> expansion fulfilled AND next contention assigns both beds!
    putStructure(s, 26, 24, 'bed');
    const postExpand = evaluateBedExpansionFulfillment(s, oneBed.record!.id);
    check(postExpand.ok && postExpand.fulfilled, 'Adding a second bed must fulfill expansion prompt');

    const twoBeds = resolveBedContention(s, fitPawn.id, weakPawn.id);
    check(
      twoBeds.ok && twoBeds.record!.outcome === 'both_assigned_beds' && !twoBeds.record!.expansionPrompted,
      'Adding a proper bed must change the decision so both colonists get beds'
    );
  }

  // ==========================================================================
  // 5. RF-129: Eyewitness Food-Portion Misunderstanding (Mid-Story Save Safe)
  // ==========================================================================
  {
    const s = makeColony(162105);
    const [witness, carrier, patient] = s.pawns.filter((p) => p.faction === 'colony');
    patient.hp = Math.round(patient.maxHp * 0.5);
    patient.illness = { name: 'Fever', severity: 0.4, immunity: 0.2 };

    const rep = reportPortionCarried(s, {
      witnessId: witness.id,
      carrierId: carrier.id,
      patientId: patient.id,
    });
    check(rep.ok && rep.arc!.stage === 'witnessed_carry', 'Witness report should open misunderstanding arc');
    check(
      rep.arc!.opinionAfterSuspicion < rep.arc!.baselineOpinion,
      'Suspicion should temporarily dip witness opinion'
    );

    // Negative: cannot resolve before questioning & inspecting
    check(!resolvePortionMisunderstanding(s, rep.arc!.id).ok, 'Cannot resolve before inspecting patient');

    const asked = questionPortionIntent(
      s,
      rep.arc!.id,
      `I am bringing hot broth to ${patient.name} in sickbay.`,
      patient.id
    );
    check(asked.ok && asked.arc!.stage === 'intent_questioned', 'Asking intent should record carrier testimony');

    // Save & reload MID-STORY (before inspection and retraction!)
    const reloaded = roundTripSave(s, check);
    const midArc = getEverydayBonds16State(reloaded).portionArcs.find((a) => a.id === rep.arc!.id);
    check(
      Boolean(midArc && midArc.stage === 'intent_questioned' && midArc.carrierTestimony?.includes('hot broth')),
      'Mid-story portion misunderstanding must survive save/reload intact'
    );

    // Complete story after reload: inspect sick patient -> retract accusation -> repair trust
    const inspected = inspectPatientForPortion(reloaded, rep.arc!.id, true);
    check(
      inspected.ok && inspected.arc!.patientVerifiedSick && inspected.arc!.portionReachedPatient,
      'Inspection must verify sick patient received portion'
    );
    const resolved = resolvePortionMisunderstanding(reloaded, rep.arc!.id);
    check(
      resolved.ok && resolved.arc!.accusationRetracted && resolved.arc!.trustRepaired,
      'Witness must retract accusation and repair trust'
    );
    check(
      (resolved.arc!.opinionAfterResolution ?? -999) > resolved.arc!.baselineOpinion,
      'Repaired opinion should recover above baseline'
    );

    // Negative branch: carrier lies about a healthy person -> accusation stands
    const liarArc = reportPortionCarried(s, {
      witnessId: witness.id,
      carrierId: carrier.id,
      patientId: witness.id,
    });
    questionPortionIntent(s, liarArc.arc!.id, 'Taking it to a sick friend');
    inspectPatientForPortion(s, liarArc.arc!.id, false);
    const liarResolved = resolvePortionMisunderstanding(s, liarArc.arc!.id);
    check(
      liarResolved.ok &&
        liarResolved.arc!.stage === 'confirmed_misuse' &&
        !liarResolved.arc!.accusationRetracted,
      'Unverified claim must confirm misuse instead of retracting'
    );
  }

  // ==========================================================================
  // 6. RF-130: Dining-Partner Absence (Away vs Dead — No False Grief/Memorial)
  // ==========================================================================
  {
    const s = makeColony(162106);
    const [dinerA, dinerB] = s.pawns.filter((p) => p.faction === 'colony');
    putStructure(s, 25, 25, 'table');

    const shared = recordSharedDining(s, dinerA.id, dinerB.id, 25, 25);
    check(shared.ok && shared.habit!.sharedMeals === 1, 'Shared dining habit should be established');

    // Case A: Partner goes away on expedition -> awaits return, NO death grief, NO false memorial
    dinerB.awayOnExpeditionId = 'caravan_north';
    const awayEval = evaluateDiningPartnerStatus(s, dinerA.id);
    check(
      awayEval.ok &&
        awayEval.mode === 'saving_seat_awaiting_return' &&
        awayEval.partnerStatus === 'away',
      'Away dining partner must trigger saving_seat_awaiting_return'
    );
    check(
      awayEval.deathGriefTriggered === false && awayEval.falseMemorialCreated === false,
      'Away partner must strictly NOT trigger death grief or false memorial'
    );
    check(
      !guardMemorialCreation(s, dinerB.id).allowed,
      'Memorial creation guard must block memorial for living away traveler'
    );

    // Partner returns -> reunited
    dinerB.awayOnExpeditionId = null;
    const returnEval = evaluateDiningPartnerStatus(s, dinerA.id);
    check(returnEval.ok && returnEval.mode === 'reunited', 'Returning partner should shift dining habit to reunited');

    // Case B: Partner actually dies -> mourning without hallucinating living return
    dinerB.dead = true;
    const deadEval = evaluateDiningPartnerStatus(s, dinerA.id);
    check(
      deadEval.ok &&
        deadEval.mode === 'mourning_empty_chair' &&
        deadEval.deathGriefTriggered === true &&
        deadEval.hallucinatedLivingPartner === false,
      'Dead dining partner must trigger authentic mourning without hallucinating return'
    );
    check(
      guardMemorialCreation(s, dinerB.id).allowed,
      'Memorial creation guard must permit memorial for truly deceased partner'
    );
  }

  // ==========================================================================
  // 7. RF-191: Integrated Life-Web with Cross-Linked Evidence
  // ==========================================================================
  {
    const s = makeColony(162107);
    const [a, b, c] = s.pawns.filter((p) => p.faction === 'colony');
    const d = addColonist(s, 'web_d', 'Nora', 27, 25, 25);

    // Negative: referencing unknown evidence ID must fail
    const badLink = recordLifeWebEvent(s, {
      domain: 'election',
      actorIds: [a.id],
      witnessIds: [c.id],
      causedByEventIds: ['lweb_does_not_exist'],
      summary: 'Unlinked claim',
    });
    check(!badLink.ok, 'Life-web must reject fabricated causal evidence IDs');

    const eRivalry = recordLifeWebEvent(s, {
      domain: 'rivalry',
      actorIds: [a.id, b.id],
      witnessIds: [c.id],
      summary: 'Dispute over failed autumn irrigation schedule',
      opinionShift: -15,
    });
    const eSecret = recordLifeWebEvent(s, {
      domain: 'secret',
      actorIds: [b.id, c.id],
      witnessIds: [d.id],
      causedByEventIds: [eRivalry.node!.id],
      summary: 'Witnessed secret ledger revealing hoarded seed grain',
      opinionShift: -10,
    });
    const eMarriage = recordLifeWebEvent(s, {
      domain: 'marriage',
      actorIds: [a.id, d.id],
      witnessIds: [c.id],
      causedByEventIds: [eRivalry.node!.id],
      summary: 'Household alliance formed through marriage',
      opinionShift: 20,
    });
    const eBereavement = recordLifeWebEvent(s, {
      domain: 'bereavement',
      actorIds: [a.id, d.id],
      witnessIds: [b.id, c.id],
      causedByEventIds: [eMarriage.node!.id],
      summary: 'Loss of elder household member during storm',
    });
    const eInheritance = recordLifeWebEvent(s, {
      domain: 'inheritance',
      actorIds: [d.id, c.id],
      witnessIds: [a.id],
      causedByEventIds: [eBereavement.node!.id],
      summary: 'Passed family tools and untaught craft notes to heir',
    });
    const eElection = recordLifeWebEvent(s, {
      domain: 'election',
      actorIds: [a.id, b.id],
      witnessIds: [c.id, d.id],
      causedByEventIds: [eSecret.node!.id, eInheritance.node!.id],
      summary: 'Town council election shaped by seed secret and inheritance pledge',
    });
    const ePeace = recordLifeWebEvent(s, {
      domain: 'peace_initiative',
      actorIds: [a.id, b.id],
      witnessIds: [c.id, d.id],
      causedByEventIds: [eRivalry.node!.id, eElection.node!.id],
      summary: 'Joint granary charter reconciling both households',
      opinionShift: 18,
    });
    check(ePeace.ok, 'Peace initiative linked to rivalry and election should succeed');

    const chain = traceLifeWebChain(s, ePeace.node!.id);
    check(chain.found && chain.ancestors.length === 6, 'Peace initiative chain should trace all 6 linked ancestors');
    check(chain.verifiedWitnessCount >= 2, 'Life-web chain must record verified witnesses');

    const cov = summarizeLifeWebCoverage(s);
    check(cov.allCoreConnected && cov.missingCoreDomains.length === 0, 'All 7 core life-web domains must be connected');
    check(
      getEverydayBonds16State(s).lifeWeb.find((n) => n.id === eRivalry.node!.id)?.resolved === true,
      'Linked peace initiative should resolve parent rivalry'
    );
  }

  // ==========================================================================
  // 8. RF-199: Newcomer Welcome & Onboarding Flow (No Bed Duplication)
  // ==========================================================================
  {
    const s = makeColony(162108);
    const [veteran] = s.pawns.filter((p) => p.faction === 'colony');
    const newcomer = addColonist(s, 'new_199', 'Sora', 24, 24, 24);
    newcomer.skills.cooking = 9;

    clearAllStructuresOfType(s, ['bed']);
    putStructure(s, 22, 22, 'bed'); // occupied by veteran
    s.tiles[22][22].structure!.claimedBy = veteran.id;
    putStructure(s, 23, 22, 'bed'); // free bed
    putStructure(s, 25, 22, 'stove');

    const first = runNewcomerOnboarding(s, {
      newcomerId: newcomer.id,
      pathway: 'wayfarer',
      greeterId: veteran.id,
    });
    check(first.ok && first.record!.greeted && first.record!.workplaceTourDone, 'Newcomer should be greeted and toured');
    check(
      first.record!.bedStatus === 'claimed_existing' &&
        first.record!.bedTile?.x === 23 &&
        s.tiles[22][22].structure!.claimedBy === veteran.id,
      'Newcomer must claim free bed without stealing veteran bed'
    );
    check(first.record!.workplaceStructure === 'stove', 'Cook newcomer should tour the stove');
    check((first.record!.firstBondOpinion ?? 0) > 0, 'First social bond should establish positive opinion');

    // Idempotent re-run must NOT duplicate beds
    const bedsBefore = s.tiles.flat().filter((t) => t.structure?.type === 'bed').length;
    const second = runNewcomerOnboarding(s, {
      newcomerId: newcomer.id,
      pathway: 'wayfarer',
      greeterId: veteran.id,
    });
    const bedsAfter = s.tiles.flat().filter((t) => t.structure?.type === 'bed').length;
    check(second.ok && bedsBefore === bedsAfter, 'Re-running onboarding must never duplicate beds');

    // Second newcomer when NO free beds remain -> queues need without stealing
    const newcomer2 = addColonist(s, 'new_199b', 'Dara', 22, 24, 25);
    const noBedRes = runNewcomerOnboarding(s, {
      newcomerId: newcomer2.id,
      pathway: 'rescue',
      greeterId: veteran.id,
    });
    check(noBedRes.ok && noBedRes.record!.bedStatus === 'queued_need_bed', 'When full, onboarding queues bed need instead of stealing');
  }

  // ==========================================================================
  // 9. RF-218: Cross-Household Reciprocity Diverging Two Runs
  // ==========================================================================
  {
    // Run A: High gotong-royong reciprocity
    const runA = makeColony(162109);
    const [a1, a2, a3] = runA.pawns.filter((p) => p.faction === 'colony');
    const hA1 = registerHousehold(runA, { name: 'River Hearth', memberIds: [a1.id], pantryReserve: 24 }).household!;
    const hA2 = registerHousehold(runA, { name: 'Pine Porch', memberIds: [a2.id], pantryReserve: 6 }).household!;
    const hA3 = registerHousehold(runA, { name: 'Mill Steps', memberIds: [a3.id], pantryReserve: 18 }).household!;

    // Negative: self-favor rejected
    check(
      !recordHouseholdFavor(runA, {
        fromHouseholdId: hA1.id,
        toHouseholdId: hA1.id,
        kind: 'food_share',
        value: 5,
      }).ok,
      'Self-household favor must be rejected'
    );

    const fA1 = recordHouseholdFavor(runA, { fromHouseholdId: hA1.id, toHouseholdId: hA2.id, kind: 'food_share', value: 8 }).favor!;
    const fA2 = recordHouseholdFavor(runA, { fromHouseholdId: hA3.id, toHouseholdId: hA2.id, kind: 'harvest_help', value: 6 }).favor!;
    resolveHouseholdFavor(runA, fA1.id, 'repay', 'sick_care');
    resolveHouseholdFavor(runA, fA2.id, 'repay', 'fuel_loan');
    const leanA = simulateLeanSeasonOutcome(runA, 12);

    // Run B: Identical starting reserves, but favors defaulted -> low solidarity, no aid pooling
    const runB = makeColony(162109);
    const [b1, b2, b3] = runB.pawns.filter((p) => p.faction === 'colony');
    const hB1 = registerHousehold(runB, { name: 'River Hearth', memberIds: [b1.id], pantryReserve: 24 }).household!;
    const hB2 = registerHousehold(runB, { name: 'Pine Porch', memberIds: [b2.id], pantryReserve: 6 }).household!;
    const hB3 = registerHousehold(runB, { name: 'Mill Steps', memberIds: [b3.id], pantryReserve: 18 }).household!;

    const fB1 = recordHouseholdFavor(runB, { fromHouseholdId: hB1.id, toHouseholdId: hB2.id, kind: 'food_share', value: 8 }).favor!;
    const fB2 = recordHouseholdFavor(runB, { fromHouseholdId: hB3.id, toHouseholdId: hB2.id, kind: 'harvest_help', value: 6 }).favor!;
    resolveHouseholdFavor(runB, fB1.id, 'default');
    resolveHouseholdFavor(runB, fB2.id, 'default');
    const leanB = simulateLeanSeasonOutcome(runB, 12);

    check(leanA.pooledAidUnits > leanB.pooledAidUnits, 'Reciprocal run must pool more mutual aid in lean season');
    check(leanA.survivalRate > leanB.survivalRate, 'Reciprocal run must sustain more households through lean season');

    const diff = compareReciprocityTrajectories(runA, runB);
    check(diff.trajectoryDiverged && diff.solidarityDelta > 20, 'Two runs must diverge measurably by reciprocity');
  }

  // ==========================================================================
  // 10. RF-223: Deterioration Shifts vs Thriving Breakthroughs
  // ==========================================================================
  {
    const s = makeColony(162110);
    const [strained, thriving] = s.pawns.filter((p) => p.faction === 'colony');

    // Strained pawn: poor physical + relational condition -> behavioral shift, NO breakthrough
    strained.hp = Math.round(strained.maxHp * 0.45);
    strained.rest = 18;
    strained.food = 25;
    strained.mood = 28;
    adjustRelation(s, strained.id, thriving.id, -45);
    const strainEval = evaluateBehavioralPressureAndBreakthrough(s, strained.id);
    check(
      strainEval.ok &&
        strainEval.report!.shift !== 'steady' &&
        !strainEval.report!.eligibleForBreakthrough &&
        !strainEval.breakthrough,
      'Deteriorating pawn must show behavioral shift and never receive thriving breakthrough'
    );

    // Thriving pawn: strong physical + relational health -> constructive breakthrough with deadline
    thriving.hp = thriving.maxHp;
    thriving.rest = 90;
    thriving.food = 90;
    thriving.mood = 86;
    for (const other of s.pawns) {
      if (other.faction === 'colony' && other.id !== thriving.id) {
        adjustRelation(s, thriving.id, other.id, 35);
      }
    }
    const thriveEval = evaluateBehavioralPressureAndBreakthrough(s, thriving.id, 'community_feast');
    check(
      thriveEval.ok &&
        thriveEval.report!.shift === 'steady' &&
        Boolean(thriveEval.breakthrough) &&
        thriveEval.breakthrough!.deadlineDay === s.day + 3,
      'Thriving colonist should unlock deadline-bound constructive breakthrough'
    );

    // Working while essential duty pending raises neglect risk
    const step1 = progressBreakthrough(s, thriveEval.breakthrough!.id, 3, true);
    check(step1.ok && step1.breakthrough!.neglectedDutiesCount === 1, 'Essential duty neglect must be tracked');
    const step2 = progressBreakthrough(s, thriveEval.breakthrough!.id, 4, false);
    check(step2.ok && step2.breakthrough!.status === 'completed', 'Breakthrough should complete once workRequired met');

    // Negative: expired breakthrough fails cleanly
    const third = s.pawns.filter((p) => p.faction === 'colony')[2];
    third.hp = third.maxHp;
    third.rest = 90;
    third.food = 90;
    third.mood = 88;
    for (const other of s.pawns) {
      if (other.faction === 'colony' && other.id !== third.id) adjustRelation(s, third.id, other.id, 30);
    }
    const expBrk = evaluateBehavioralPressureAndBreakthrough(s, third.id, 'masterwork_tool').breakthrough!;
    s.day = expBrk.deadlineDay + 1;
    const lateStep = progressBreakthrough(s, expBrk.id, 2, false);
    check(!lateStep.ok && expBrk.status === 'expired', 'Progress after deadline must expire the breakthrough');
  }

  // ==========================================================================
  // 11. RF-224: Captive Release, Ransom & Recruitment Negotiation
  // ==========================================================================
  {
    const s = makeColony(162111);
    const [negotiator] = s.pawns.filter((p) => p.faction === 'colony');
    const capHumane = addColonist(s, 'cap_humane', 'Vex', 30, 22, 22);
    capHumane.faction = 'raider';
    capHumane.downed = true;
    const capAbused = addColonist(s, 'cap_abused', 'Rork', 32, 23, 22);
    capAbused.faction = 'raider';
    capAbused.downed = true;
    const capRansom = addColonist(s, 'cap_ransom', 'Milo', 27, 24, 22);
    capRansom.faction = 'raider';
    capRansom.downed = true;
    s.resources.meal = 8;

    registerCaptive(s, capHumane.id, 'outlander_union', true);
    registerCaptive(s, capAbused.id, 'bloodclaw_pirates', false);
    registerCaptive(s, capRansom.id, 'outlander_union', true);

    // Abused captive refuses recruitment and yields negative post-release trust
    recordCaptiveTreatment(s, capAbused.id, 'abuse');
    const abusedRecruit = executeCaptiveNegotiation(s, capAbused.id, 'recruit', negotiator.id);
    check(!abusedRecruit.ok && (abusedRecruit.blockers?.length ?? 0) > 0, 'Abused captive must refuse recruitment');
    const abusedRelease = executeCaptiveNegotiation(s, capAbused.id, 'release', negotiator.id);
    check(
      abusedRelease.ok && (abusedRelease.captive!.postReleaseTrust ?? 0) < 0,
      'Releasing abused captive must leave negative post-release trust'
    );

    // Humane captive builds trust -> recruits into gradual probation -> trusted member
    recordCaptiveTreatment(s, capHumane.id, 'medical_tend');
    recordCaptiveTreatment(s, capHumane.id, 'humane_meal');
    recordCaptiveTreatment(s, capHumane.id, 'respectful_talk');
    const recruitRes = executeCaptiveNegotiation(s, capHumane.id, 'recruit', negotiator.id);
    const recruitedPawn = s.pawns.find((p) => p.id === capHumane.id);
    check(
      recruitRes.ok &&
        recruitedPawn?.faction === 'colony' &&
        recruitRes.captive!.integrationStage === 'probation',
      'Humanely treated captive should recruit into probation stage'
    );
    const grad = advanceCaptiveIntegration(s, capHumane.id, 4);
    check(grad.ok && grad.stage === 'trusted_member', 'Shared work days should graduate captive to trusted_member');

    // Ransom yields silver based on treatment
    const silverBefore = s.resources.silver;
    const evalRansom = evaluateCaptiveNegotiation(s, capRansom.id, 'ransom', negotiator.id);
    const ransomRes = executeCaptiveNegotiation(s, capRansom.id, 'ransom', negotiator.id);
    check(
      evalRansom.allowed && ransomRes.ok && s.resources.silver === silverBefore + (ransomRes.silverGained ?? 0),
      'Ransom negotiation should cleanly award silver and release captive'
    );
  }

  // ==========================================================================
  // 12. RF-242: Titles, Local Culture & Lineage Responsibilities
  // ==========================================================================
  {
    const s = makeColony(162112);
    const [elder, heir, outsider] = s.pawns.filter((p) => p.faction === 'colony');
    elder.age = 58;
    heir.age = 22;

    const conferred = conferCivicTitle(s, {
      kind: 'hearth_warden',
      label: 'Hearth Warden of the Valley',
      holderId: elder.id,
      crossTownObligations: ['Inspect river bridge toll', 'Host winter wayfarer truce'],
      mentoringDutiesRequired: 2,
      culturalTenet: 'No traveler sleeps outside in frost',
    });
    check(conferred.ok && Boolean(conferred.title), 'Civic title should confer cleanly');
    const titleId = conferred.title!.id;

    // Negative: duplicate unique active title rejected
    const dupTitle = conferCivicTitle(s, {
      kind: 'hearth_warden',
      label: 'Duplicate Warden',
      holderId: outsider.id,
      crossTownObligations: [],
      mentoringDutiesRequired: 1,
      culturalTenet: 'Test',
    });
    check(!dupTitle.ok, 'Duplicate active title of same kind must be rejected');

    // Neglecting obligations erodes legitimacy; fulfilling + mentoring restores it
    const legStart = conferred.title!.legitimacy;
    recordTitleDuty(s, titleId, 'cross_town_neglected');
    check(conferred.title!.legitimacy < legStart, 'Neglecting title duties must reduce legitimacy');
    recordTitleDuty(s, titleId, 'cross_town_fulfilled');
    recordTitleDuty(s, titleId, 'mentoring_session');
    recordTitleDuty(s, titleId, 'mentoring_session');

    // Cultural value tension across generations
    const tension = evaluateCulturalValueTension(s, {
      pawnAId: elder.id,
      pawnBId: heir.id,
      axis: 'hospitality_vs_caution',
      positionA: 'Keep doors open to every winter stranger',
      positionB: 'Verify cargo and watch perimeter before hosting',
      resolution: 'compromise',
    });
    check(tension.ok && tension.record!.tensionScore > 0, 'Generational cultural value tension should be evaluated');

    // Prepared transfer succeeds with high legitimacy
    const transferGood = transferTitleAndLineage(s, titleId, heir.id);
    check(
      transferGood.ok && transferGood.preparedTransition === true && transferGood.title!.lineageChain.length === 2,
      'Mentored heir should inherit title with prepared transition'
    );

    // Unprepared transfer (0 mentoring done by new holder) suffers real legitimacy penalty
    const legBeforeUnprepared = transferGood.legitimacyAfter!;
    const transferUnprepared = transferTitleAndLineage(s, titleId, outsider.id);
    check(
      transferUnprepared.ok &&
        transferUnprepared.preparedTransition === false &&
        transferUnprepared.legitimacyAfter! < legBeforeUnprepared,
      'Unprepared transfer without mentoring must incur real legitimacy penalty'
    );
  }

  // ==========================================================================
  // 13. RF-280: Hygiene, Crowding & Rest-Space Quality -> Stress & Illness
  // ==========================================================================
  {
    const s = makeColony(162113);
    const cols = s.pawns.filter((p) => p.faction === 'colony');
    const extra1 = addColonist(s, 'cr_1', 'Juno', 26, 20, 20);
    const extra2 = addColonist(s, 'cr_2', 'Rafe', 29, 21, 20);
    const kitchenWorkers = [cols[0], cols[1], cols[2], extra1, extra2];

    // Pack all 5 colonists into a filthy 3x3 kitchen radius=1
    for (const p of kitchenWorkers) {
      p.x = 20;
      p.y = 20;
      p.illness = null;
      p.mood = 70;
    }
    for (let y = 19; y <= 21; y++) {
      for (let x = 19; x <= 21; x++) {
        s.tiles[y][x].terrain = 'dirt';
        s.tiles[y][x].filth = 0.95;
      }
    }

    const filthyAssessment = assessEnvironmentQuality(s, {
      id: 'kitchen_dirty',
      label: 'Cramped Kitchen',
      activity: 'kitchen',
      x: 20,
      y: 20,
      radius: 1,
    });
    const impactDirty = applyWorkplaceHealthImpact(
      s,
      filthyAssessment,
      kitchenWorkers.map((p) => p.id),
      10
    );
    check(filthyAssessment.hygieneScore < 25, 'Filthy dirt kitchen must score very low hygiene');
    check(filthyAssessment.crowdingScore > 70, '5 colonists in 9 tiles must register high crowding');
    check(impactDirty.illnessTriggeredIds.length > 0, 'High-risk filthy crowded kitchen must trigger cross-activity illness');

    // Clean tiles, add flooring/beds/lamp, and spread out -> measurably better hygiene, lower risk, faster recovery
    const cleanedTiles = cleanSpaceTiles(s, 20, 20, 2);
    check(cleanedTiles >= 9, 'Cleaning helper must clear filthy tiles');
    for (let y = 18; y <= 22; y++) {
      for (let x = 18; x <= 22; x++) {
        s.tiles[y][x].terrain = 'wood_floor';
      }
    }
    putStructure(s, 19, 19, 'bed');
    putStructure(s, 21, 19, 'lamp');
    cols[1].x = 5;
    cols[2].x = 5;
    extra1.x = 5;
    extra2.x = 5;

    const cleanAssessment = assessEnvironmentQuality(s, {
      id: 'kitchen_clean',
      label: 'Clean Restful Hall',
      activity: 'dormitory',
      x: 20,
      y: 20,
      radius: 2,
    });
    check(cleanAssessment.hygieneScore > filthyAssessment.hygieneScore + 60, 'Cleaning must dramatically raise hygiene score');
    check(cleanAssessment.illnessRisk < filthyAssessment.illnessRisk, 'Clean uncrowded space must have lower illness risk');
    check(cleanAssessment.recoveryMultiplier > filthyAssessment.recoveryMultiplier, 'Clean rest space must speed illness recovery');
  }

  // ==========================================================================
  // 14. Save / Reload Serialization & Corrupt-Payload Resilience
  // ==========================================================================
  {
    const s = makeColony(162114);
    const [p1, p2] = s.pawns.filter((p) => p.faction === 'colony');
    putStructure(s, 25, 25, 'campfire');
    putStructure(s, 24, 24, 'table');

    conveneCampfireGathering(s, { topic: 'Night Watch', options: ['Two Shifts', 'Three Shifts'] });
    recordSharedDining(s, p1.id, p2.id, 24, 24);
    registerHousehold(s, { name: 'Stone Hearth', memberIds: [p1.id], pantryReserve: 15 });
    conferCivicTitle(s, {
      kind: 'route_marshal',
      label: 'Route Marshal',
      holderId: p1.id,
      crossTownObligations: ['Clear west pass'],
      mentoringDutiesRequired: 1,
      culturalTenet: 'Keep roads open',
    });

    const raw = serializeEverydayBonds16(s);
    const parsed = deserializeEverydayBonds16(raw);
    check(
      parsed.gatherings.length === 1 &&
        parsed.diningHabits.length === 1 &&
        parsed.households.length === 1 &&
        parsed.titles.length === 1,
      'Direct serialize/deserialize must preserve everydayBonds16 state'
    );

    // Corrupt payload safety checks
    const corrupt1 = deserializeEverydayBonds16('{invalid json!!!');
    const corrupt2 = deserializeEverydayBonds16(null);
    const corrupt3 = deserializeEverydayBonds16([1, 2, 3]);
    const corrupt4 = deserializeEverydayBonds16({
      version: 99,
      serial: -50,
      gatherings: [null, { bad: true }],
      captives: 'not-an-object',
    });
    check(
      corrupt1.version === 1 &&
        corrupt2.version === 1 &&
        corrupt3.version === 1 &&
        corrupt4.version === 1 &&
        corrupt4.serial === 0 &&
        corrupt4.gatherings.length === 0,
      'Corrupted or malformed payloads must recover safely without throwing'
    );

    const target = makeColony(162115);
    restoreEverydayBonds16(target, raw);
    check(
      getEverydayBonds16State(target).titles[0]?.label === 'Route Marshal',
      'restoreEverydayBonds16 must rehydrate state onto GameState'
    );

    // Full colony save -> export -> import -> load round-trip
    const reloaded = roundTripSave(s, check);
    const reloadedStore = getEverydayBonds16State(reloaded);
    check(
      reloadedStore.gatherings.length === 1 &&
        reloadedStore.diningHabits.length === 1 &&
        reloadedStore.households.length === 1 &&
        reloadedStore.titles[0]?.label === 'Route Marshal',
      'everydayBonds16 state must survive full colony save/reload round-trip'
    );
  }

  return {
    assertions,
    detail:
      'All 14 v1.6.0 Everyday Bonds RFs (RF-016 campfire non-disruptive gatherings, RF-027 Rex/tool/safe-spot/needs/goal 30m arc, RF-108 & RF-181 Sari multi-stage story + adaptations + inheritance, RF-124 last-bed yielding & expansion, RF-129 eyewitness portion misunderstanding + mid-story save, RF-130 away-vs-dead dining habits, RF-191 cross-linked life-web, RF-199 non-duplicating onboarding, RF-218 divergent household reciprocity runs, RF-223 deterioration vs deadline breakthroughs, RF-224 captive treatment/negotiation/probation, RF-242 civic titles/culture/lineage, RF-280 hygiene/crowding/rest-space health) + corrupt-safe save/reload.',
  };
}
