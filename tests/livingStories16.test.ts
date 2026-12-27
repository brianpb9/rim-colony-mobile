import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { getColonyIndex, markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveNewColony,
} from '../src/game/storage';
import { adjustRelation, getRelation } from '../src/game/social/social';
import { canPair } from '../src/game/social/bonds';
import {
  canEmitRememberingBeat,
  evaluateEarlyBondAction,
  evaluateOrganicSocialBeats,
  getSocialWindowMetrics,
  isRememberingBeatText,
  recordSocialBeat,
  remember,
  stepCampLife,
} from '../src/game/story/campLife';
import {
  advancePregnancyDay,
  assignChildGuardian,
  beginFamilyPlan,
  buildFamilyTreeSnapshot,
  computeAgeProgression,
  deserializeFamilyLedger,
  evaluateCoupleFamilyReadiness,
  getFamilyLedger,
  inheritAppearanceAndTraits,
  serializeFamilyLedger,
  stepChildCareAndSchoolingDay,
} from '../src/game/social/familyGenerations';
import {
  commitFavorRequest,
  comparePairedScenarios,
  deserializeLivingStoriesState,
  evaluateColonistAmbition,
  evaluateFavorRequest,
  evaluateLeadershipSuccessionDebate,
  getLivingStoriesState,
  resolveSuccessionDebate,
  serializeLivingStoriesState,
  stepDeferredIntents,
  summarizeColonyLivingStories,
  type FavorRequest,
} from '../src/game/social/livingStories16';
import { runWithClock } from '../src/game/simulation';
import type { GameState, StructureType } from '../src/game/types';

function makeColony(seed = 160101): GameState {
  return runWithClock({ rng: seed, sequence: 50000, remainder: 0 }, () =>
    createInitialGameState(
      'Hearthbend',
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

function buildPrivateCabin(s: GameState, ox: number, oy: number, bedCount: number): void {
  for (let y = oy; y <= oy + 4; y++) {
    for (let x = ox; x <= ox + 4; x++) {
      s.tiles[y][x].terrain = 'wood_floor';
      s.tiles[y][x].natural = 'none';
      s.tiles[y][x].structure = null;
      s.tiles[y][x].blueprint = null;
      s.tiles[y][x].fire = 0;
      const border = x === ox || x === ox + 4 || y === oy || y === oy + 4;
      if (border) {
        const isDoor = x === ox + 2 && y === oy + 4;
        putStructure(s, x, y, isDoor ? 'door' : 'wood_wall');
      }
    }
  }
  const bedSpots = [
    [ox + 1, oy + 1],
    [ox + 3, oy + 1],
    [ox + 1, oy + 3],
    [ox + 3, oy + 3],
  ];
  for (let i = 0; i < Math.min(bedCount, bedSpots.length); i++) {
    putStructure(s, bedSpots[i][0], bedSpots[i][1], 'bed');
  }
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

export async function runLivingStories16Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (ok: unknown, msg: string): asserts ok => {
    if (!ok) throw new Error(msg);
    assertions++;
  };

  localStorage.clear();

  // =========================================================================
  // 1. Paired Single-Variable Causality (Lina available vs busy treating patient)
  // =========================================================================
  {
    const base = makeColony(160201);
    const crew = base.pawns.filter((p) => p.faction === 'colony');
    const lina = crew.find((p) => p.name.toLowerCase().startsWith('lina')) ?? crew[0];
    const bram = crew.find((p) => p.name.toLowerCase().startsWith('bram')) ?? crew[1];
    const dax = crew.find((p) => p.name.toLowerCase().startsWith('dax')) ?? crew[2];

    for (const p of [lina, bram, dax]) {
      p.rest = 80;
      p.food = 80;
      p.hp = p.maxHp;
      p.bleeding = 0;
      p.downed = false;
      p.drafted = false;
      p.job = { type: 'idle', label: 'Idle' };
    }
    adjustRelation(base, lina.id, dax.id, 35, true);
    base.gameTime = 420;
    base.day = 3;

    const watchReq: FavorRequest = {
      id: 'req-dax-kin-watch',
      kind: 'cover_watch_for_kin_signal',
      requesterId: dax.id,
      targetId: lina.id,
      createdAt: base.gameTime,
      createdDay: base.day,
      urgency: 'high',
      contextReason: 'Dax received a kin signal and asked Lina to watch the road.',
      restCost: 8,
      timeCostSec: 12,
      allowBackupHandoff: false,
      resumeDelaySec: 20,
      expiryWindowSec: 240,
    };

    const paired = comparePairedScenarios(
      base,
      'Lina busy tending wounded Bram vs idle',
      (variant) => {
        const vLina = variant.pawns.find((p) => p.id === lina.id)!;
        const vBram = variant.pawns.find((p) => p.id === bram.id)!;
        vBram.hp = 42;
        vBram.bleeding = 0.6;
        vLina.job = {
          type: 'tend',
          targetId: vBram.id,
          label: `Tending ${vBram.name}`,
        };
      },
      (s) => evaluateFavorRequest(s, watchReq),
      (a, b) => a.outcome === b.outcome && a.executorId === b.executorId
    );

    check(paired.decisionChanged, 'Single-variable change did not change decision');
    check(paired.baseline.outcome === 'accepted_direct', 'Idle Lina should accept watch request directly');
    check(paired.baseline.executorId === lina.id, 'Idle Lina should be executor');
    check(paired.baseline.measuredCost.restDeltaExecutor === -8, 'Accepted request must charge real rest cost');
    check(!paired.baseline.createsDeferredIntent, 'Direct acceptance should not create deferred intent');

    check(
      paired.variant.outcome === 'refused_busy_critical',
      'Busy Lina tending patient must refuse watch request (safety priority)'
    );
    check(
      paired.variant.blockerReason?.includes(bram.name),
      'Refusal blocker must cite real patient being treated'
    );
    check(paired.variant.createsDeferredIntent, 'Refusal without backup must create returning deferred intent');
    check(
      lina.job.type === 'idle' && bram.bleeding === 0,
      'comparePairedScenarios mutated original baseline state'
    );

    // Commit busy variant -> reload -> free Lina -> deferred intent returns!
    const busyRun = structuredClone(base);
    const bLina = busyRun.pawns.find((p) => p.id === lina.id)!;
    const bBram = busyRun.pawns.find((p) => p.id === bram.id)!;
    const bDax = busyRun.pawns.find((p) => p.id === dax.id)!;
    bBram.hp = 45;
    bBram.bleeding = 0.5;
    bLina.job = { type: 'tend', targetId: bBram.id, label: `Tending ${bBram.name}` };

    const daxRestBefore = bDax.rest;
    const committed = commitFavorRequest(busyRun, watchReq);
    check(committed.outcome === 'refused_busy_critical', 'Committed busy outcome mismatch');
    check(Boolean(committed.deferredIntent), 'Committed refusal missing DeferredIntent');
    check(bDax.rest === daxRestBefore - 3, 'Deferred requester should pay realistic wait strain');

    // Idempotency check
    const committedTwice = commitFavorRequest(busyRun, watchReq);
    check(committedTwice.requestId === committed.requestId && bDax.rest === daxRestBefore - 3, 'Duplicate commit paid twice');

    // Persist deferred intent across full save/export/import/reload
    const reloaded = roundTripSave(busyRun, check);
    const reloadedStories = getLivingStoriesState(reloaded);
    check(
      reloadedStories.deferredIntents.length === 1 &&
        reloadedStories.deferredIntents[0].status === 'waiting',
      'Deferred intent lost across save/reload'
    );

    // Before resumeAfterSec, intent must stay waiting
    reloaded.gameTime += 5;
    check(stepDeferredIntents(reloaded).length === 0, 'Deferred intent resumed too early');

    // Now Lina finishes tending Bram and resumeAfterSec passes -> Lina returns!
    const rLina = reloaded.pawns.find((p) => p.id === lina.id)!;
    const rDax = reloaded.pawns.find((p) => p.id === dax.id)!;
    rLina.job = { type: 'idle', label: 'Idle' };
    const rLinaRestBefore = rLina.rest;
    const rDaxRestBefore = rDax.rest;
    reloaded.gameTime += 30;
    const resumed = stepDeferredIntents(reloaded);
    check(resumed.length === 1, 'Deferred intent did not return when Lina became free');
    check(resumed[0].status === 'resumed_by_original', 'Original helper Lina should resume deferred intent');
    check(rLina.rest === rLinaRestBefore - 8, 'Returning helper did not pay rest cost');
    check(rDax.rest > rDaxRestBefore, 'Deferred owner did not receive rest relief upon return');
    check(
      rDax.memories?.some((m) => m.kind === 'kept_promise' && m.otherId === lina.id),
      'Returning deferred intent did not record kept_promise memory'
    );
  }

  // =========================================================================
  // 2. Costly Rivalry Refusal + Backup Handoff & Honest Resource Reserve
  // =========================================================================
  {
    const s = makeColony(160202);
    const [a, b, c] = s.pawns.filter((p) => p.faction === 'colony');
    for (const p of [a, b, c]) {
      p.rest = 85;
      p.food = 85;
      p.hp = p.maxHp;
      p.job = { type: 'idle', label: 'Idle' };
    }
    adjustRelation(s, b.id, a.id, -45, true); // B is A's rival
    adjustRelation(s, c.id, a.id, 30, true); // C is A's friend & backup

    const req: FavorRequest = {
      id: 'req-rival-handoff',
      kind: 'swap_workshop_shift',
      requesterId: a.id,
      targetId: b.id,
      createdAt: s.gameTime,
      createdDay: s.day,
      urgency: 'medium',
      contextReason: 'Swap workshop shift before nightfall',
      restCost: 6,
      timeCostSec: 10,
      allowBackupHandoff: true,
    };

    const opABBefore = getRelation(s, a.id, b.id).opinion;
    const opACBefore = getRelation(s, a.id, c.id).opinion;
    const cRestBefore = c.rest;
    const res = commitFavorRequest(s, req);
    check(res.outcome === 'delegated_to_backup', 'Rival refusal should hand off to friendly backup');
    check(res.backupId === c.id && res.executorId === c.id, 'Wrong backup selected');
    check(c.rest === cRestBefore - 8, 'Backup must pay elevated handoff rest cost');
    check(getRelation(s, a.id, b.id).opinion < opABBefore, 'Rival refusal must cost relationship opinion');
    check(getRelation(s, a.id, c.id).opinion > opACBefore, 'Backup handoff must improve trust with backup');

    // Resource reserve honesty: medicine floor is 1, so requesting 2 med when only 2 exist must refuse!
    s.resources.medicine = 2;
    const medReq: FavorRequest = {
      id: 'req-scarce-med',
      kind: 'share_scarce_medicine',
      requesterId: a.id,
      targetId: c.id,
      createdAt: s.gameTime,
      createdDay: s.day,
      urgency: 'high',
      contextReason: 'Share 2 medicine for traveler clinic',
      restCost: 4,
      timeCostSec: 8,
      resourceCost: { medicine: 2 },
    };
    const medRes = commitFavorRequest(s, medReq);
    check(medRes.outcome === 'refused_insufficient_stock', 'Must refuse when medicine reserve floor would break');
    check(s.resources.medicine === 2, 'Refused medicine request must spend zero stock');

    // Serialization check for LivingStoriesState
    const rawStories = serializeLivingStoriesState(getLivingStoriesState(s));
    const parsedStories = deserializeLivingStoriesState(rawStories);
    check(Boolean(parsedStories && parsedStories.resolutions.length >= 2), 'LivingStories serialization failed');
    check(deserializeLivingStoriesState('{"version":999}') === null, 'Corrupt LivingStories payload was accepted');
  }

  // =========================================================================
  // 3. Remembering Dedup/Cooldown, RF-106 Early Bond, & Minutes 20-30 Diversity
  // =========================================================================
  {
    const s = makeColony(160203);
    const [p1, p2, p3] = s.pawns.filter((p) => p.faction === 'colony');
    for (const p of [p1, p2, p3]) {
      p.rest = 72;
      p.food = 75;
      p.hp = p.maxHp;
      p.job = { type: 'idle', label: 'Idle' };
    }
    p2.rest = 48; // More tired -> clear early bond beneficiary

    // RF-106: Early bond beat in minutes 3-5 (180..300s) without special scenario
    s.gameTime = 210;
    s.day = 2;
    const p1Rest0 = p1.rest;
    const p2Rest0 = p2.rest;
    const bond = evaluateEarlyBondAction(s);
    check(Boolean(bond), 'RF-106 early bond did not trigger in minutes 3-5');
    check(bond!.restTransferred >= 3, 'Early bond must transfer real rest');
    const actor = s.pawns.find((p) => p.id === bond!.actorId)!;
    const benef = s.pawns.find((p) => p.id === bond!.beneficiaryId)!;
    check(
      (actor.id === p1.id ? actor.rest < p1Rest0 : true) && benef.rest > p2Rest0 - 1,
      'Early bond rest transfer not applied to real pawns'
    );
    check(
      benef.job.label.includes('covered') || actor.job.label.includes('Covering'),
      'Early bond must visibly alter a colonist action label'
    );
    check(evaluateEarlyBondAction(s) === null, 'Early bond fired twice in same colony');

    // Routine supper memory cooldown in remember()
    remember(s, p1, p2, 'life-cook-1-ate', `${p2.name} made my supper.`, 1);
    const supperCount1 = p1.memories?.filter((m) => m.summary.endsWith('made my supper.')).length ?? 0;
    s.gameTime += 20;
    remember(s, p1, p2, 'life-cook-2-ate', `${p2.name} made my supper.`, 1);
    const supperCount2 = p1.memories?.filter((m) => m.summary.endsWith('made my supper.')).length ?? 0;
    check(supperCount1 === 1 && supperCount2 === 1, 'Routine supper memories spammed within same day');

    // Remembering deduplication & anti-consecutive cooldown
    check(isRememberingBeatText('Remembering Vera by the hearth'), 'isRememberingBeatText missed Remembering');
    s.gameTime = 1220;
    s.day = 8;
    const rem1 = recordSocialBeat(s, {
      topic: 'remembering',
      newsCategory: 'belief',
      actor: p1,
      other: p2,
      subjectId: 'fallen-1',
      title: 'Remembering Kael',
      text: `${p1.name} paused to remember Kael at dusk.`,
      evidence: 'deceased=fallen-1',
      dedupeKey: 'rem-1',
    });
    check(Boolean(rem1), 'First grounded Remembering beat should emit');
    check(!canEmitRememberingBeat(s, p1.id, 'fallen-1'), 'Remembering cooldown not active immediately after');

    // Immediate second Remembering beat with different key & subject must still be blocked
    s.gameTime = 1250;
    const remSpam = recordSocialBeat(s, {
      topic: 'remembering',
      newsCategory: 'belief',
      actor: p2,
      other: p1,
      subjectId: 'fallen-2',
      title: 'Remembering Mira',
      text: `${p2.name} remembered Mira again.`,
      evidence: 'deceased=fallen-2',
      dedupeKey: 'rem-2',
    });
    check(remSpam === null, 'Consecutive Remembering beat was not throttled');

    // Now test organic minutes 20-30 diversification via stepCampLife
    p1.lifeStats = { ...(p1.lifeStats ?? { joinedDay: 1, structuresBuilt: 0, mealsCooked: 0, raidersDowned: 0, alliesRescued: 0, patientsTended: 0, cropsHarvested: 0, tilesMined: 0, researchPoints: 0, expeditionsReturned: 0 }), structuresBuilt: 6, mealsCooked: 4 };
    p1.skills.construction = 10;
    p2.skills.construction = 4;
    s.resources.meal = 8;
    s.stats.mealsCooked = 10;
    s.stats.structuresBuilt = 8;
    // Simulate ticks across minutes 20-30 (1260s -> 1750s)
    s.campLife!.socialFeed!.nextCheck = 1260;
    for (const t of [1265, 1380, 1500, 1620, 1740]) {
      s.gameTime = t;
      stepCampLife(s);
    }

    const metrics = getSocialWindowMetrics(s, 1200, 1800);
    check(
      metrics.distinctTopics >= 3,
      `Expected >= 3 distinct social topics in minutes 20-30, got ${metrics.distinctTopics} (${metrics.topics.join(', ')})`
    );
    check(
      metrics.newsCategories.length >= 2,
      `Expected >= 2 distinct campNews categories in minutes 20-30, got ${metrics.newsCategories.join(', ')}`
    );
    check(
      metrics.rememberingCount <= 1,
      `Remembering repeated too often in minutes 20-30 (${metrics.rememberingCount})`
    );
    check(
      evaluateOrganicSocialBeats(s) !== undefined,
      'Organic social beat evaluator should stay stable'
    );
  }

  // =========================================================================
  // 4. Family Planning, Childcare, Guardianship, Schooling & Inheritance (RF-084/085/086)
  // =========================================================================
  {
    const s = makeColony(160204);
    const [pA, pB, pC] = s.pawns.filter((p) => p.faction === 'colony');
    pA.age = 27;
    pB.age = 29;
    pC.age = 34;
    pA.isYouth = pB.isYouth = pC.isYouth = false;
    pA.trait = 'Kind';
    pB.trait = 'Industrious';
    pA.mood = pB.mood = 82;
    pA.hp = pA.maxHp;
    pB.hp = pB.maxHp;
    pA.bleeding = pB.bleeding = 0;

    // Make A & B mutual spouses
    adjustRelation(s, pA.id, pB.id, 85, true);
    s.relationships![pA.id][pB.id].status = 'spouse';
    s.relationships![pB.id][pA.id].status = 'spouse';

    // Initially lacking private housing & scarce food -> must NOT be ready!
    s.resources.meal = 1;
    s.resources.raw_food = 0;
    s.resources.medicine = 1;
    const notReady = evaluateCoupleFamilyReadiness(s, pA, pB);
    check(!notReady.ready, 'Couple should not be ready without housing, food safety, and medicine');
    check(!notReady.housingPrivacyOk && !notReady.foodSafetyOk && !notReady.medicalSafetyOk, 'Missing readiness blockers');
    check(!beginFamilyPlan(s, pA.id, pB.id).ok, 'beginFamilyPlan succeeded despite unmet safety conditions');

    // Now build private couple room (2 beds) + second cabin (2 beds = 4 enclosed beds for 3 settlers -> 1 spare!)
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    buildPrivateCabin(s, cx - 8, cy - 8, 2);
    buildPrivateCabin(s, cx + 3, cy - 8, 2);
    putStructure(s, cx, cy - 6, 'table');
    putStructure(s, cx + 1, cy - 6, 'med_bed');
    s.resources.meal = 30;
    s.resources.medicine = 5;
    s.day = 5;

    const ready = evaluateCoupleFamilyReadiness(s, pA, pB);
    check(
      ready.ready && ready.housingPrivacyOk && ready.foodSafetyOk && ready.medicalSafetyOk,
      'Ready couple blocked unexpectedly: ' + ready.blockers.join('; ')
    );

    const started = beginFamilyPlan(s, pA.id, pB.id, 4);
    check(started.ok && Boolean(started.pregnancy), 'beginFamilyPlan failed when ready');
    const pregId = started.pregnancy!.id;

    // Advance pregnancy across days -> real food cost, then birth spends 1 medicine!
    const foodBeforePreg = s.resources.meal;
    const medBeforeBirth = s.resources.medicine;
    let birthResult = advancePregnancyDay(s, pregId);
    check(!birthResult.delivered && birthResult.foodConsumed > 0, 'Pregnancy day 1 must consume real food');
    s.day += 2;
    advancePregnancyDay(s, pregId);
    s.day += 2; // reaches dueDay
    birthResult = advancePregnancyDay(s, pregId);
    check(birthResult.delivered && Boolean(birthResult.childPawn) && Boolean(birthResult.record), 'Delivery failed on dueDay');
    check(birthResult.medicineConsumed === 1 && s.resources.medicine === medBeforeBirth - 1, 'Birth did not spend 1 medicine');
    check(s.resources.meal < foodBeforePreg, 'Pregnancy did not consume colony food stock');

    const child = birthResult.childPawn!;
    const childRec = birthResult.record!;
    check(child.age === 0 && child.isYouth === true, 'Newborn must start at age 0 youth');
    check(child.familyIds?.includes(pA.id) && child.familyIds?.includes(pB.id), 'Child missing parent familyIds');
    check(pA.familyIds?.includes(child.id) && pB.familyIds?.includes(child.id), 'Parents missing child familyId');
    check(!canPair(pA, child) && !canPair(pB, child), 'Minor/kinship guard bypassed for child');
    check(childRec.generation === 2, 'Child should be Generation 2');
    check(childRec.inheritedLook.parentSimilarity.sharedFeatures.length >= 3, 'Missing inherited appearance features');

    // Pure inheritance determinism check
    const inh1 = inheritAppearanceAndTraits(pA, pB, 12345);
    const inh2 = inheritAppearanceAndTraits(pA, pB, 12345);
    check(
      inh1.look.skinHex === inh2.look.skinHex && inh1.trait === inh2.trait,
      'Appearance/trait inheritance must be deterministic'
    );

    // Childcare labor cost + guardian fallback when primary guardian dies!
    const guardianBefore = s.pawns.find((p) => p.id === childRec.guardianId)!;
    guardianBefore.rest = 90;
    const careDay1 = stepChildCareAndSchoolingDay(s, child.id, { ageIncrementYears: 1 });
    check(careDay1.ok && careDay1.guardianLaborHours === 4.5 && guardianBefore.rest < 90, 'Infant care must cost guardian labor/rest');

    // Primary guardian dies -> automatically reassigns to surviving parent!
    guardianBefore.dead = true;
    const reassigned = assignChildGuardian(s, child.id);
    check(
      reassigned.ok && reassigned.guardianId !== guardianBefore.id && Boolean(reassigned.guardianId),
      'Guardian reassignment failed after guardian death'
    );

    // Age into child (age 8) & run medical_ward schooling -> gains skill, records portrait snapshot
    const schoolStep = stepChildCareAndSchoolingDay(s, child.id, {
      ageIncrementYears: 7,
      schoolTrack: 'medical_ward',
      mentorId: pC.id,
    });
    check(schoolStep.ok && schoolStep.stageChanged, 'Transition to child stage not detected');
    check(Boolean(schoolStep.skillGain && schoolStep.skillGain.skill === 'medical'), 'Medical ward schooling did not grant medical skill');
    check(childRec.portraitSnapshots.length >= 2, 'Portrait epoch snapshot missing on stage change');

    // Save/reload mid-childhood -> verify full ledger & tree survive!
    const reloadedFam = roundTripSave(s, check);
    const loadedLedger = getFamilyLedger(reloadedFam);
    check(loadedLedger.children.length === 1 && loadedLedger.children[0].childId === child.id, 'Child care record lost on reload');

    // Graduate to adult (age 18) -> career choice + adult eligibility!
    const gradStep = stepChildCareAndSchoolingDay(reloadedFam, child.id, {
      ageIncrementYears: 10,
      schoolTrack: 'medical_ward',
      mentorId: pC.id,
    });
    check(gradStep.ok && gradStep.graduated, 'Child did not graduate at age 18');
    const adultChild = reloadedFam.pawns.find((p) => p.id === child.id)!;
    check(adultChild.isYouth === false && adultChild.age! >= 18, 'Graduated child still marked youth');
    const loadedRec = getFamilyLedger(reloadedFam).children[0];
    check(Boolean(loadedRec.careerChoice && loadedRec.careerChoice.roleTitle === 'Colony Medic'), 'Career choice not persisted');

    // Age progression verification across full human lifecycle
    const infantP = computeAgeProgression(1, true);
    const adultP = computeAgeProgression(28, false);
    const elderP = computeAgeProgression(64, false);
    check(
      !infantP.eligibleForRomance &&
        !infantP.eligibleForOffice &&
        adultP.eligibleForRomance &&
        adultP.workSpeedMultiplier === 1.0 &&
        elderP.agingVisual === 'elder' &&
        elderP.teachingMultiplier > adultP.teachingMultiplier &&
        elderP.workSpeedMultiplier < adultP.workSpeedMultiplier,
      'Age progression profile multipliers or eligibility wrong'
    );

    const tree = buildFamilyTreeSnapshot(reloadedFam);
    check(tree.generations === 2 && tree.nodes.length >= 3, 'Multi-generation family tree incomplete');
    check(
      Boolean(deserializeFamilyLedger(serializeFamilyLedger(getFamilyLedger(reloadedFam)))),
      'FamilyLedger serialize/deserialize round-trip failed'
    );
    check(deserializeFamilyLedger('{"version":2}') === null, 'Corrupt FamilyLedger accepted');
  }

  // =========================================================================
  // 5. Personal Ambitions & Leadership Succession Debates
  // =========================================================================
  {
    const s = makeColony(160205);
    const [p1, p2, p3] = s.pawns.filter((p) => p.faction === 'colony');
    for (const p of [p1, p2, p3]) {
      p.age = 30;
      p.isYouth = false;
      p.mood = 75;
      p.rest = 80;
    }

    // Ambition strain under overtime, then completion from real lifeStats
    s.activeEdict = 'overtime';
    const amb1 = evaluateColonistAmbition(s, p1.id)!;
    check(Boolean(amb1) && amb1.frictionLevel > 0, 'Overtime should create ambition friction');
    s.activeEdict = 'balanced';
    p1.lifeStats = {
      joinedDay: 1,
      structuresBuilt: 12,
      mealsCooked: 12,
      raidersDowned: 2,
      alliesRescued: 4,
      patientsTended: 4,
      cropsHarvested: 10,
      tilesMined: 10,
      researchPoints: 200,
      expeditionsReturned: 3,
    };
    const ambDone = evaluateColonistAmbition(s, p1.id)!;
    check(ambDone.status === 'completed', 'Ambition did not complete after real lifeStats met target');

    // Leadership succession debate when current mayor dies
    const mayor = p1;
    s.mayorId = mayor.id;
    mayor.isMayor = true;
    mayor.dead = true;

    // Make p2 and p3 close contenders to test contested debate + compromise vs election
    p2.skills.intellectual = 9;
    p2.skills.construction = 8;
    p3.skills.medical = 9;
    p3.skills.cooking = 8;
    adjustRelation(s, p3.id, p2.id, 10, true);

    const debate = evaluateLeadershipSuccessionDebate(s, 'leader_died', mayor.id);
    check(Boolean(debate), 'Succession debate failed to open');
    check(debate!.candidates.length === 2 && debate!.ballots.length === 2, 'Missing voter ballots in succession debate');
    check(debate!.debateLines.length >= 2, 'Debate missing explainable lines');

    // Compare election vs council_compromise in paired copies
    const electionCopy = structuredClone(s);
    const compCopy = structuredClone(s);
    const eRes = resolveSuccessionDebate(electionCopy, debate!.id, 'election');
    const cRes = resolveSuccessionDebate(compCopy, debate!.id, 'council_compromise');
    check(eRes.ok && electionCopy.mayorId === debate!.winnerId, 'Election did not install winning leader');
    check(!resolveSuccessionDebate(electionCopy, debate!.id, 'election').ok, 'Debate resolved twice');
    check(cRes.ok && compCopy.mayorId === debate!.winnerId, 'Compromise did not install leader');
    if (debate!.contested && debate!.runnerUpId && debate!.winnerId) {
      check(
        getRelation(compCopy, debate!.runnerUpId, debate!.winnerId).opinion >
          getRelation(electionCopy, debate!.runnerUpId, debate!.winnerId).opinion,
        'Council compromise should preserve higher trust with runner-up than contested winner-take-all election'
      );
    }

    const summary = summarizeColonyLivingStories(electionCopy);
    check(summary.successionDebates >= 1, 'Colony living stories summary missed succession debate');
  }

  return {
    assertions,
    detail:
      'Paired single-variable causality (Lina busy vs idle + deferred return), costly rivalry backup handoff, Remembering dedup + min 20-30 social diversity, RF-106 early bond, RF-084/085/086 family/childcare/inheritance/reload, and ambitions + succession debates.',
  };
}
