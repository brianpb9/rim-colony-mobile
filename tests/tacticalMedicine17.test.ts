import {
  AUTO_LOW_COST_LIMITS,
  PROSTHETIC_CATALOG,
  adoptRecoveryPivotPlan,
  advanceAlliedAidRequests,
  advanceSurgicalRehabilitation,
  applyFlankHardeningFromMemory,
  applyPhysiologicalTrauma,
  applySiegeCounterTactic,
  applyTargetedMedicalTreatment,
  closeCrisisIncident,
  commitScheduledRaidEvent,
  createArmorLoadout,
  createTacticalSquad,
  deserializeTacticalMedicine17,
  diagnoseClinicalCondition,
  establishRegionalOutpost,
  evaluateAdaptiveProfessionPivot,
  evaluateDetachmentSurvivalReversion,
  evaluatePhysiologyImpact,
  evaluateRegionalFactionDemand,
  evaluateThreatPressure,
  executeSquadDecision,
  getTacticalMedicine17State,
  measureFlankExposureComparison,
  openCrisisResponse,
  performQueuedSurgery,
  planAdaptiveEnemyRaid,
  queueProstheticSurgery,
  recordCrisisSpend,
  recordEnemyScoutObservation,
  recordFlankRaidExperience,
  recordPermanentImpairment,
  recordThreatSetback,
  registerSiegeApproachPath,
  requestAlliedMilitaryAid,
  resolveAskMeDecision,
  resolveDirectionalEngagement,
  restoreTacticalMedicine17,
  serializeTacticalMedicine17,
  stepContagionTransmission,
  stepPhysiologyBleeding,
  tickCrisisDeadlines,
  treatPhysiologicalLimb,
  updateSquadCommandAndMorale,
} from '../src/game/combat/tacticalMedicine17';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveNewColony,
} from '../src/game/storage';
import type { GameState as RimGameState, Pawn as RimPawn } from '../src/game/types';

function makeColony(seed = 170301): RimGameState {
  return runWithClock({ rng: seed, sequence: 71000, remainder: 0 }, () =>
    createInitialGameState(
      'Bastion17',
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
}

function addColonist(s: RimGameState, id: string, name: string, age = 28): RimPawn {
  const used = new Set(s.pawns.map((p) => p.name));
  const pawn = createColonist(24, 24, s.pawns.length, 'rifle', used);
  pawn.id = id;
  pawn.name = name;
  pawn.age = age;
  pawn.isYouth = age < 18;
  pawn.mood = 75;
  pawn.food = 80;
  pawn.rest = 82;
  pawn.skills = {
    shooting: 8,
    melee: 6,
    construction: 7,
    mining: 6,
    growing: 6,
    cooking: 6,
    medical: 9,
    intellectual: 8,
  };
  s.pawns.push(pawn);
  return pawn;
}

function installLocalStorageIfNeeded(): void {
  if (typeof globalThis.localStorage !== 'undefined') return;
  const map = new Map<string, string>();
  Object.defineProperty(globalThis, 'localStorage', {
    value: {
      get length() {
        return map.size;
      },
      key: (i: number) => Array.from(map.keys())[i] ?? null,
      getItem: (k: string) => (map.has(String(k)) ? map.get(String(k))! : null),
      setItem: (k: string, v: string) => map.set(String(k), String(v)),
      removeItem: (k: string) => map.delete(String(k)),
      clear: () => map.clear(),
    },
    writable: true,
    configurable: true,
  });
}

function roundTripColonySave(state: RimGameState, check: (cond: unknown, msg: string) => void): RimGameState {
  installLocalStorageIfNeeded();
  const saved = saveNewColony(state);
  check(saved.ok && state.colonyId, `saveNewColony failed: ${saved.error ?? 'unknown'}`);
  const exported = exportSaveJson(state.colonyId!);
  check(typeof exported === 'string' && exported.length > 50, 'exportSaveJson returned empty payload');
  deleteSaveSlot(state.colonyId!);
  const imported = importSaveJson(exported!);
  check(imported.ok && imported.colonyId, `importSaveJson failed: ${imported.error ?? 'unknown'}`);
  const loaded = loadSaveSlot(imported.colonyId!);
  check(Boolean(loaded), 'loadSaveSlot returned null');
  deleteSaveSlot(imported.colonyId!);
  return loaded!;
}

export async function runTacticalMedicine17Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string) => {
    assertions += 1;
    if (!cond) {
      throw new Error(`[tacticalMedicine17.test] FAILED (#${assertions}): ${msg}`);
    }
  };

  // ==========================================================================
  // 1. RF-103: Three-Tier Crisis Response Separation
  // ==========================================================================
  {
    const s = makeColony(170103);
    const [p1, p2, p3] = s.pawns.filter((p) => p.faction === 'colony');
    s.resources.medicine = 10;
    s.resources.silver = 200;
    s.resources.steel = 100;

    // Auto low-cost rejects exceeding cost cap
    const overCap = openCrisisResponse(s, {
      title: 'Heavy Med Spend',
      threatKind: 'skirmish',
      flank: 'E',
      tier: 'auto_low_cost',
      deadlineSec: 30,
      budgetCap: { medicine: AUTO_LOW_COST_LIMITS.medicine + 2 },
      pawnIds: [p1.id],
    });
    check(!overCap.ok && overCap.reason?.includes('cap exceeded'), 'Auto tier must reject budget above low-cost cap');

    // Valid auto low-cost reserves exact cost
    const autoRes = openCrisisResponse(s, {
      title: 'Perimeter Skirmish Auto',
      threatKind: 'skirmish',
      flank: 'E',
      tier: 'auto_low_cost',
      deadlineSec: 30,
      budgetCap: { medicine: 2, silver: 20 },
      pawnIds: [p1.id],
    });
    check(autoRes.ok && autoRes.incident?.tier === 'auto_low_cost', 'Valid auto low-cost should succeed');
    check(s.resources.medicine === 8 && s.resources.silver === 180, 'Auto low-cost must reserve real stock');

    // Explicit manual order overrides auto lock on p1 without blocking
    const manualRes = openCrisisResponse(s, {
      title: 'Manual Counterattack',
      threatKind: 'flank_assault',
      flank: 'N',
      tier: 'manual_order',
      deadlineSec: 45,
      budgetCap: { medicine: 3, steel: 30 },
      pawnIds: [p1.id, p2.id],
    });
    check(manualRes.ok && manualRes.incident?.tier === 'manual_order', 'Manual order should succeed');
    check(!autoRes.incident!.lockedPawnIds.includes(p1.id), 'Manual order must release auto lock on same pawn');

    // Authority boundary: new auto tier CANNOT hijack manually locked pawn p1
    const hijack = openCrisisResponse(s, {
      title: 'Auto Hijack Attempt',
      threatKind: 'wildlife_pack',
      flank: 'S',
      tier: 'auto_low_cost',
      deadlineSec: 20,
      budgetCap: { medicine: 1 },
      pawnIds: [p1.id],
    });
    check(!hijack.ok && hijack.reason?.includes('Authority boundary'), 'Auto tier must not hijack manually locked pawn');

    // Overspend beyond authorized reserve rejected; partial spend + close refunds unspent remainder
    const overspend = recordCrisisSpend(s, manualRes.incident!.id, { medicine: 5 });
    check(!overspend.ok, 'Spend exceeding reserved cap must be rejected');
    const validSpend = recordCrisisSpend(s, manualRes.incident!.id, { medicine: 1, steel: 10 });
    check(validSpend.ok, 'Valid partial spend should succeed');
    const closedManual = closeCrisisIncident(s, manualRes.incident!.id, 'Threat repelled cleanly');
    check(closedManual.ok && closedManual.refunded?.medicine === 2 && closedManual.refunded?.steel === 20, 'Closing crisis must refund unspent escrow');
    check(s.resources.medicine === 7 && s.resources.steel === 90, 'Colony stock must reflect refunded escrow');

    // Ask-Me does NOT spend before player answers
    const medBeforeAsk = s.resources.medicine;
    const silverBeforeAsk = s.resources.silver;
    const askRes = openCrisisResponse(s, {
      title: 'Ransom or Fight',
      threatKind: 'sapper_breach',
      flank: 'W',
      tier: 'ask_me',
      deadlineSec: 25,
      budgetCap: { silver: 90, medicine: 4 },
      pawnIds: [p3.id],
      fallbackOptionId: 'opt_hold',
      askOptions: [
        { id: 'opt_pay', label: 'Pay Toll', tierEffect: 'negotiate', projectedCost: { silver: 80 }, riskSummary: 'Safe passage' },
        { id: 'opt_hold', label: 'Hold Line', tierEffect: 'defend', projectedCost: { medicine: 1 }, riskSummary: 'Moderate fight' },
      ],
    });
    check(askRes.ok, 'Ask-Me prompt creation should succeed');
    check(s.resources.medicine === medBeforeAsk && s.resources.silver === silverBeforeAsk, 'Ask-Me must not spend prior to choice');

    const badOpt = resolveAskMeDecision(s, askRes.incident!.id, 'nonexistent');
    check(!badOpt.ok, 'Unknown Ask-Me option must be rejected');

    // Advance past deadline without answering -> safe fallback triggers automatically
    s.gameTime += 30;
    const expired = tickCrisisDeadlines(s);
    check(expired.length === 1 && expired[0].status === 'expired_fallback', 'Expired Ask-Me must run safe fallback');
    check(expired[0].selectedOptionId === 'opt_hold' && s.resources.medicine === medBeforeAsk - 1, 'Fallback option must spend only fallback cost');
    const lateChoice = resolveAskMeDecision(s, askRes.incident!.id, 'opt_pay');
    check(!lateChoice.ok, 'Answering expired Ask-Me prompt must be rejected');

    // Fresh Ask-Me answered on time
    const askOnTime = openCrisisResponse(s, {
      title: 'Border Parley',
      threatKind: 'tribunal_probe',
      flank: 'S',
      tier: 'ask_me',
      deadlineSec: 40,
      budgetCap: { silver: 50 },
      askOptions: [
        { id: 'pay_small', label: 'Pay 30s', tierEffect: 'negotiate', projectedCost: { silver: 30 }, riskSummary: 'No battle' },
        { id: 'stand_firm', label: 'Refuse', tierEffect: 'defend', projectedCost: { medicine: 1 }, riskSummary: 'Skirmish risk' },
      ],
    });
    const picked = resolveAskMeDecision(s, askOnTime.incident!.id, 'pay_small');
    check(picked.ok && picked.incident?.selectedOptionId === 'pay_small', 'On-time Ask-Me decision should succeed');
    check(s.resources.silver === silverBeforeAsk - 30, 'On-time Ask-Me choice must deduct option cost');
  }

  // ==========================================================================
  // 2. RF-186: Directional Raid-Experience Memory & Exposure Re-Measurement
  // ==========================================================================
  {
    const s = makeColony(170186);
    const [witness] = s.pawns.filter((p) => p.faction === 'colony');

    // Negative: no eyewitness -> rejected; hardening before any encounter -> rejected
    const badWitness = recordFlankRaidExperience(s, {
      flank: 'E',
      witnessId: 'ghost_pawn',
      enemyWeapon: 'rifle',
      breachX: 60,
      breachY: 24,
      casualtiesOnFlank: 1,
    });
    check(!badWitness.ok, 'Raid experience must require a valid living eyewitness');
    const premHarden = applyFlankHardeningFromMemory(s, 'W', { installWatchpostCover: 0.65, rerouteSafePatrol: true });
    check(!premHarden.ok, 'Cannot harden an unattacked flank from raid experience memory');

    // Record East encounter -> harden East -> re-measure exposure & evac time
    const exp1 = recordFlankRaidExperience(s, {
      flank: 'E',
      witnessId: witness.id,
      enemyWeapon: 'rifle',
      breachX: 61,
      breachY: 25,
      casualtiesOnFlank: 2,
      openTilesRatio: 0.85,
      evacuationDistanceTiles: 22,
    });
    check(exp1.ok && exp1.memory!.encounters === 1, 'East flank encounter should be recorded');
    const beforeEast = measureFlankExposureComparison(s, 'E');
    const hardened = applyFlankHardeningFromMemory(s, 'E', {
      installWatchpostCover: 0.72,
      rerouteSafePatrol: true,
      clearEvacLane: true,
    });
    check(hardened.ok && (hardened.exposureDelta ?? 0) > 25 && (hardened.evacSecDelta ?? 0) > 5, 'Hardening East flank must measurably cut exposure & evac time');
    const afterEast = measureFlankExposureComparison(s, 'E');
    const untouchedWest = measureFlankExposureComparison(s, 'W');
    check(afterEast.currentExposure < beforeEast.baselineExposure && afterEast.exposureReductionPct > 35, 'East exposure reduction % must be measurable');
    check(afterEast.currentEvacSec < beforeEast.baselineEvacSec, 'East evacuation time must improve after lane clearing');
    check(!untouchedWest.hardened && untouchedWest.encounters === 0, 'Untouched West flank must remain baseline');
  }

  // ==========================================================================
  // 3. RF-220 & RF-308: Adaptive Threat Pressure, Anti-Spam & Recovery Pivot
  // ==========================================================================
  {
    // Two colonies with IDENTICAL assets/wealth but different casualties & defense readiness
    const strongColony = makeColony(170220);
    const bruisedColony = makeColony(170220);

    for (const c of [strongColony, bruisedColony]) {
      c.resources.silver = 500;
      c.resources.steel = 220;
      c.resources.wood = 200;
      c.resources.stone = 150;
      c.resources.medicine = 12;
      c.resources.meal = 30;
      c.day = 8;
    }

    // Equip strongColony defenders well; wound/down bruisedColony and record recent setback
    for (const p of strongColony.pawns.filter((x) => x.faction === 'colony')) {
      p.weapon = 'rifle';
      p.hasArmor = true;
      p.skills.shooting = 10;
    }
    const bruisedColonists = bruisedColony.pawns.filter((x) => x.faction === 'colony');
    bruisedColonists[0].weapon = 'club';
    bruisedColonists[0].downed = true;
    bruisedColonists[0].hp = 22;
    bruisedColonists[1].bleeding = 3;
    bruisedColonists[1].hp = 40;
    recordThreatSetback(bruisedColony, 2, 420, 'flank_assault');

    const snapStrong = evaluateThreatPressure(strongColony);
    const snapBruised = evaluateThreatPressure(bruisedColony);
    check(snapStrong.assetWealth === snapBruised.assetWealth, 'Control check: both colonies must have identical asset wealth');
    check(snapBruised.threatPressure < snapStrong.threatPressure, 'Bruised colony must receive lower threat pressure than equally wealthy strong colony');
    check(snapBruised.raidBudgetPoints < snapStrong.raidBudgetPoints, 'Bruised colony must receive smaller raid budget');
    check(snapBruised.inRecoveryWindow && snapBruised.pressureTrend === 'easing', 'Bruised colony must be in easing recovery window');
    check(snapBruised.planPivotAllowed && snapBruised.recommendedPivotOptions.length >= 2, 'Recovery window must preserve actionable plan-pivot options');

    // Adopt pivot plan during recovery window (and reject invalid empty name or non-recovery healthy colony)
    const pivotOk = adoptRecoveryPivotPlan(bruisedColony, 'triage_and_fortify_perimeter');
    check(pivotOk.ok && pivotOk.activePlans.includes('triage_and_fortify_perimeter'), 'Recovery pivot plan should be adoptable');
    const pivotEmpty = adoptRecoveryPivotPlan(bruisedColony, '   ');
    check(!pivotEmpty.ok, 'Empty pivot plan name must be rejected');

    // Anti-monotony guard: consecutive raid scheduling must NOT repeat the same archetype back-to-back
    const seq: string[] = [];
    for (let i = 0; i < 4; i++) {
      strongColony.day += 2;
      const { committedArchetype } = commitScheduledRaidEvent(strongColony, 'skirmish');
      seq.push(committedArchetype);
    }
    for (let i = 1; i < seq.length; i++) {
      check(seq[i] !== seq[i - 1], `Anti-monotony violated: consecutive raids repeated ${seq[i]}`);
    }
  }

  // ==========================================================================
  // 4. RF-225: Physiological Combat & Work Coupling
  // ==========================================================================
  {
    const s = makeColony(170225);
    const [p] = s.pawns.filter((x) => x.faction === 'colony');
    const baseImpact = evaluatePhysiologyImpact(s, p.id);
    check(baseImpact.routeSpeedMult === 1 && baseImpact.workEfficiencyMult === 1 && !baseImpact.painShock, 'Healthy pawn starts at 1.0 physiology multipliers');

    // Leg fracture + arterial bleed -> reduces route speed, increases blood loss over time
    const legHit = applyPhysiologicalTrauma(s, p.id, {
      slot: 'left_leg',
      damageIntegrity: 50,
      bleedingRate: 4,
      organTrauma: 'fracture',
    });
    check(legHit.ok && legHit.impact!.routeSpeedMult < 0.7, 'Leg fracture must significantly reduce route speed');

    // Arm trauma -> reduces work & shooting accuracy
    const armHit = applyPhysiologicalTrauma(s, p.id, {
      slot: 'right_arm',
      damageIntegrity: 55,
      bleedingRate: 3,
      organTrauma: 'arterial_bleed',
    });
    check(armHit.ok && armHit.impact!.workEfficiencyMult < 0.6 && armHit.impact!.shootingAccuracyMult < 0.65, 'Arm + arterial trauma must degrade work & shooting');
    check(armHit.impact!.recommendedTreatment === 'tourniquet', 'Arterial bleeding must recommend tourniquet');

    // Torso lung puncture pushes total pain past pain-shock threshold (>=80) and downs pawn
    const torsoHit = applyPhysiologicalTrauma(s, p.id, {
      slot: 'torso',
      damageIntegrity: 35,
      bleedingRate: 2,
      organTrauma: 'lung_puncture',
    });
    check(torsoHit.ok && torsoHit.impact!.painShock && p.downed, 'Severe combined trauma must trigger pain shock and down pawn');

    // Bleeding progression raises blood loss
    const bled = stepPhysiologyBleeding(s, p.id, 30);
    check(bled.ok && bled.impact!.bloodLoss > 25, 'Unstopped bleeding must accumulate blood loss');

    // Targeted organ treatments stop bleed, seal lung, splint fracture, & ease pain
    const t1 = treatPhysiologicalLimb(s, p.id, 'right_arm', 'tourniquet', 10);
    const t2 = treatPhysiologicalLimb(s, p.id, 'left_leg', 'tourniquet', 10);
    const t3 = treatPhysiologicalLimb(s, p.id, 'left_leg', 'splint', 10);
    const t4 = treatPhysiologicalLimb(s, p.id, 'torso', 'chest_seal', 10);
    const t5 = treatPhysiologicalLimb(s, p.id, 'torso', 'analgesic', 10);
    check(t1.ok && t2.ok && t3.ok && t4.ok && t5.ok, 'Organ-targeted treatments must succeed');
    check(t5.impact!.bleedingPerSec < 2 && t5.impact!.totalPain < torsoHit.impact!.totalPain, 'Treatments must stop heavy bleeding and reduce pain');

    // Negative checks
    const badDmg = applyPhysiologicalTrauma(s, p.id, { slot: 'head', damageIntegrity: -10 });
    check(!badDmg.ok, 'Negative trauma integrity must be rejected');
    p.dead = true;
    const deadTrauma = applyPhysiologicalTrauma(s, p.id, { slot: 'head', damageIntegrity: 10 });
    check(!deadTrauma.ok, 'Cannot apply trauma to a dead pawn');
  }

  // ==========================================================================
  // 5. RF-226: Distinct Illness & Infection Etiology
  // ==========================================================================
  {
    const s = makeColony(170226);
    const [p1, p2, p3] = s.pawns.filter((x) => x.faction === 'colony');
    s.resources.medicine = 8;

    const woundInf = diagnoseClinicalCondition(s, {
      pawnId: p1.id,
      etiology: 'wound_infection',
      name: 'Infected Forearm Laceration',
      causeDetail: 'Open arm wound left unbandaged on dirty floor',
      originPart: 'right_arm',
      initialSeverity: 35,
    });
    const foodPois = diagnoseClinicalCondition(s, {
      pawnId: p2.id,
      etiology: 'food_poisoning',
      name: 'Spoiled Ration Enteritis',
      causeDetail: 'Ate contaminated raw meal from dirty stove',
      initialSeverity: 30,
    });
    const chronicAsthma = diagnoseClinicalCondition(s, {
      pawnId: p3.id,
      etiology: 'chronic_recurring',
      name: 'Dustlung Asthma',
      causeDetail: 'Smoke exposure triggered chronic airway constriction',
      initialSeverity: 28,
      trigger: 'campfire_smoke_winter',
    });
    const exhaustion = diagnoseClinicalCondition(s, {
      pawnId: p1.id,
      etiology: 'exhaustion_deficit',
      name: 'Acute Sleep Deficit',
      causeDetail: '42 hours continuous watch duty without bed rest',
      initialSeverity: 40,
    });
    check(woundInf.ok && foodPois.ok && chronicAsthma.ok && exhaustion.ok, 'All 4 distinct etiologies must diagnose cleanly');
    check(!woundInf.condition!.contagious && !foodPois.condition!.contagious && chronicAsthma.condition!.chronic, 'Etiology metadata must stay distinct');

    // Mismatched treatment warning vs targeted treatment recovery
    const wrongTx = applyTargetedMedicalTreatment(s, exhaustion.condition!.id, 'antiseptic_debridement', { doctorSkill: 8 });
    check(wrongTx.ok && !wrongTx.targetedMatch && Boolean(wrongTx.warning), 'Wrong treatment for exhaustion must warn and fail targeted match');
    const rightTx = applyTargetedMedicalTreatment(s, exhaustion.condition!.id, 'scheduled_sleep_recovery', { doctorSkill: 8, inMedBed: true });
    check(rightTx.ok && rightTx.targetedMatch && rightTx.condition!.severity < 15, 'Targeted sleep recovery must drastically cut exhaustion severity');

    const rightWoundTx = applyTargetedMedicalTreatment(s, woundInf.condition!.id, 'antiseptic_debridement', {
      doctorSkill: 9,
      inMedBed: true,
      consumeMedicine: true,
    });
    check(rightWoundTx.ok && rightWoundTx.targetedMatch && s.resources.medicine === 7, 'Targeted wound antiseptic must consume medicine and boost immunity');

    // Chronic dormancy & multi-year recurrence history
    applyTargetedMedicalTreatment(s, chronicAsthma.condition!.id, 'maintenance_regimen', { doctorSkill: 8 });
    check(chronicAsthma.condition!.dormant && !chronicAsthma.condition!.resolved, 'Treated chronic illness enters dormancy rather than vanishing');
    s.day += 14; // Next frontier year (12 days/year)
    const flare2 = diagnoseClinicalCondition(s, {
      pawnId: p3.id,
      etiology: 'chronic_recurring',
      name: 'Dustlung Asthma',
      causeDetail: 'Year-2 cold snap triggered recurring flare',
      trigger: 'year2_cold_snap',
      initialSeverity: 34,
    });
    check(flare2.ok && flare2.condition!.flareCount === 2 && flare2.condition!.recurrenceHistory.length === 2, 'Chronic condition must track multi-year recurrence history');
    check(flare2.condition!.recurrenceHistory[1].year > flare2.condition!.recurrenceHistory[0].year, 'Recurrence history must record distinct frontier years');

    // Contagion transmission vs quarantine block
    const flu = diagnoseClinicalCondition(s, {
      pawnId: p2.id,
      etiology: 'communicable_contagion',
      name: 'Frontier Flu',
      causeDetail: 'Imported by passing caravan',
      initialSeverity: 25,
    });
    const blockedQuarantine = stepContagionTransmission(s, flu.condition!.id, [p3.id], { roomFilth: 0.7, quarantined: true, roll: 0.1 });
    check(blockedQuarantine.transmittedTo.length === 0, 'Quarantine must block contagion transmission');
    const spread = stepContagionTransmission(s, flu.condition!.id, [p3.id], { roomFilth: 0.7, quarantined: false, roll: 0.1 });
    check(spread.transmittedTo.includes(p3.id), 'Unquarantined dirty close contact must transmit contagious illness');
    const nonContagiousSpread = stepContagionTransmission(s, foodPois.condition!.id, [p3.id], { roomFilth: 0.9, roll: 0.01 });
    check(nonContagiousSpread.transmittedTo.length === 0, 'Food poisoning must never transmit contagiously');
  }

  // ==========================================================================
  // 6. RF-227 & RF-272: Permanent Impairments, Adaptive Pivot & Prosthetic Queue
  // ==========================================================================
  {
    const s = makeColony(170227);
    const [patient, surgeon] = s.pawns.filter((x) => x.faction === 'colony');
    surgeon.skills.medical = 10;
    patient.skills.intellectual = 11;
    patient.skills.cooking = 3;
    s.resources.steel = 120;
    s.resources.silver = 400;
    s.resources.medicine = 12;

    const impRes = recordPermanentImpairment(s, {
      pawnId: patient.id,
      slot: 'right_arm',
      label: 'Shattered Right Hand',
      severity: 0.6,
      cause: 'Rifle shot during East breach',
    });
    check(impRes.ok && patient.scars?.includes('Shattered Right Hand'), 'Permanent impairment must record visible scar');

    const impairedPhys = evaluatePhysiologyImpact(s, patient.id);
    check(impairedPhys.handFunction < 0.75 && impairedPhys.workEfficiencyMult < 0.85, 'Permanent arm impairment must reduce hand/work capacity');

    // RF-272: Adaptive profession pivot shifts roles away from arm-heavy labor to researcher
    const pivot = evaluateAdaptiveProfessionPivot(s, patient.id, true);
    check(pivot.ok && pivot.plan!.restrictedRoles.includes('builder') && pivot.plan!.recommendedRoles.includes('researcher'), 'Adaptive pivot must steer impaired pawn toward viable roles');
    check(patient.priorities?.researcher === 1 && patient.priorities?.builder === 0, 'Applied pivot must update colonist priorities');

    // Negative surgery checks: slot mismatch, self-surgery, low doctor skill
    const wrongSlot = queueProstheticSurgery(s, {
      pawnId: patient.id,
      impairmentId: impRes.impairment!.id,
      prosthetic: 'peg_leg',
      surgeonId: surgeon.id,
    });
    check(!wrongSlot.ok && wrongSlot.reason?.includes('cannot be installed'), 'Leg prosthetic must be rejected for arm slot');

    const selfSurg = queueProstheticSurgery(s, {
      pawnId: patient.id,
      impairmentId: impRes.impairment!.id,
      prosthetic: 'bionic_arm',
      surgeonId: patient.id,
    });
    check(!selfSurg.ok, 'Self-surgery must be rejected');

    // Queue bionic arm -> test complication branch first, then re-queue & succeed + rehab
    const q1 = queueProstheticSurgery(s, {
      pawnId: patient.id,
      impairmentId: impRes.impairment!.id,
      prosthetic: 'bionic_arm',
      surgeonId: surgeon.id,
      sterileRoom: true,
    });
    check(q1.ok && q1.item?.status === 'queued', 'Valid prosthetic surgery must queue cleanly');
    check(s.resources.steel === 120 - PROSTHETIC_CATALOG.bionic_arm.steelCost, 'Queuing surgery must deduct real steel cost');

    // Duplicate queue on same limb rejected
    const dupQ = queueProstheticSurgery(s, {
      pawnId: patient.id,
      impairmentId: impRes.impairment!.id,
      prosthetic: 'mechanical_hand',
      surgeonId: surgeon.id,
    });
    check(!dupQ.ok, 'Duplicate surgical queue on same limb must be rejected');

    // Force complication on roll 0.01 -> enters failed_complication
    const compRes = performQueuedSurgery(s, q1.item!.id, 0.01);
    check(compRes.ok && !compRes.succeeded && compRes.item?.status === 'failed_complication', 'Low surgical roll must produce real complication');

    // Re-queue mechanical hand -> succeed -> advance rehab -> unlock renewed roles!
    const q2 = queueProstheticSurgery(s, {
      pawnId: patient.id,
      impairmentId: impRes.impairment!.id,
      prosthetic: 'bionic_arm',
      surgeonId: surgeon.id,
      sterileRoom: true,
    });
    check(q2.ok, 'Re-queuing surgery after failed attempt should succeed when stock allows');
    const okSurg = performQueuedSurgery(s, q2.item!.id, 0.9);
    check(okSurg.ok && okSurg.succeeded && okSurg.item?.status === 'in_rehab', 'Successful surgery must enter post-op rehabilitation');
    check(patient.schedule === 'leisure', 'Post-op rehabilitation must alter patient schedule');

    const halfRehab = advanceSurgicalRehabilitation(s, q2.item!.id, 2);
    check(halfRehab.ok && !halfRehab.completed && halfRehab.item!.rehabDaysRemaining === 2, 'Partial rehab must leave remaining days');

    const doneRehab = advanceSurgicalRehabilitation(s, q2.item!.id, 2);
    check(doneRehab.ok && doneRehab.completed && doneRehab.unlockedRoles!.includes('builder'), 'Completing rehab must unlock renewed roles');
    check(patient.hasBionic === true && patient.schedule === 'standard' && patient.roles.builder === true, 'Completed bionic rehab must restore standard schedule & builder role');

    // Verify restored physiology improved significantly over impaired baseline
    const restoredPhys = evaluatePhysiologyImpact(s, patient.id);
    check(restoredPhys.handFunction > impairedPhys.handFunction, 'Prosthetic completion must measurably raise limb function');
  }

  // ==========================================================================
  // 7. RF-235: Directional Tactical Engagement Resolver
  // ==========================================================================
  {
    const minerSuit = createArmorLoadout('miner_suit');
    const heavyPlate = createArmorLoadout('heavy_plate');
    const unarmored = createArmorLoadout('unarmored');

    // Out-of-range check
    const oob = resolveDirectionalEngagement({
      attackerId: 'a1',
      defenderId: 'd1',
      weapon: 'pistol',
      distance: 18,
      attackAngle: 'front',
      attackerSkill: 8,
      defenderCoverRating: 0.7,
      coverFacesAngle: 'front',
      defenderArmor: minerSuit,
    });
    check(!oob.inRange && !oob.didHit && oob.finalDamage === 0, 'Shot beyond weapon range must fail cleanly');

    // Directional cover: frontal shot blocked by frontal cover vs rear flank bypassing frontal cover
    const frontShot = resolveDirectionalEngagement({
      attackerId: 'a1',
      defenderId: 'd1',
      weapon: 'rifle',
      distance: 8,
      attackAngle: 'front',
      attackerSkill: 8,
      defenderCoverRating: 0.75,
      coverFacesAngle: 'front',
      defenderArmor: minerSuit,
      hitRoll: 0.4,
      zoneRoll: 0.2,
    });
    const rearShot = resolveDirectionalEngagement({
      attackerId: 'a1',
      defenderId: 'd1',
      weapon: 'rifle',
      distance: 8,
      attackAngle: 'rear',
      attackerSkill: 8,
      defenderCoverRating: 0.75,
      coverFacesAngle: 'front',
      defenderArmor: minerSuit,
      hitRoll: 0.4,
      zoneRoll: 0.2,
    });
    check(frontShot.effectiveCover === 0.75 && rearShot.effectiveCover === 0, 'Rear attack must bypass front-facing cover');
    check(rearShot.hitChance > frontShot.hitChance && rearShot.finalDamage > frontShot.finalDamage, 'Rear flanking shot must have higher hit chance & damage');

    // Armor material penetration & encumbrance: charge_rifle vs pistol against heavy steel plate
    const pistolVsPlate = resolveDirectionalEngagement({
      attackerId: 'a1',
      defenderId: 'd1',
      weapon: 'pistol',
      distance: 6,
      attackAngle: 'front',
      attackerSkill: 8,
      defenderCoverRating: 0,
      coverFacesAngle: 'front',
      defenderArmor: heavyPlate,
      hitRoll: 0.1,
      zoneRoll: 0.2,
    });
    const chargeVsPlate = resolveDirectionalEngagement({
      attackerId: 'a1',
      defenderId: 'd1',
      weapon: 'charge_rifle',
      distance: 6,
      attackAngle: 'front',
      attackerSkill: 8,
      defenderCoverRating: 0,
      coverFacesAngle: 'front',
      defenderArmor: heavyPlate,
      hitRoll: 0.1,
      zoneRoll: 0.2,
    });
    check(chargeVsPlate.penetrationRatio > pistolVsPlate.penetrationRatio, 'High-AP charge rifle must penetrate steel plate better than pistol');
    check(pistolVsPlate.defenderDodgePenalty > 0, 'Heavy steel plate must apply measurable encumbrance dodge penalty');

    // Melee ignores ranged sandbag cover
    const meleeHit = resolveDirectionalEngagement({
      attackerId: 'a1',
      defenderId: 'd1',
      weapon: 'knife',
      distance: 1.2,
      attackAngle: 'front',
      attackerSkill: 9,
      defenderCoverRating: 0.8,
      coverFacesAngle: 'front',
      defenderArmor: unarmored,
      hitRoll: 0.2,
      zoneRoll: 0.5, // head hit in melee
    });
    check(meleeHit.isMelee && meleeHit.effectiveCover === 0 && meleeHit.didHit && meleeHit.bleedingAdded > 0, 'Melee attack must ignore ranged cover and cause bleeding');
  }

  // ==========================================================================
  // 8. RF-236: Non-Omniscient Adaptive Enemy Tactics
  // ==========================================================================
  {
    const s = makeColony(170236);
    const faction = 'bloodclaw_pirates';

    // Non-omniscient check: killed scout that did NOT escape leaks zero intel
    const killedScout = recordEnemyScoutObservation(s, {
      factionId: faction,
      flank: 'E',
      observedProfile: 'turret_nest',
      observedTurrets: 4,
      observedCoverScore: 0.85,
      scoutEscaped: false,
    });
    check(killedScout.ok && !killedScout.recorded, 'Eliminated scout must not leak omniscient fortification intel');
    const blindRaid = planAdaptiveEnemyRaid(s, faction, 'W');
    check(blindRaid.plan === 'frontal_probe' && blindRaid.targetFlank === 'W', 'Without escaped scout intel, enemy must default to blind probe');

    // Escaped scout observes turret nest on E -> enemy adapts with smoke_suppress
    recordEnemyScoutObservation(s, {
      factionId: faction,
      flank: 'E',
      observedProfile: 'turret_nest',
      observedTurrets: 3,
      observedCoverScore: 0.8,
      scoutEscaped: true,
    });
    const raid2 = planAdaptiveEnemyRaid(s, faction, 'W');
    check(raid2.plan === 'smoke_suppress' && raid2.targetFlank === 'E', 'Observed turret nest must trigger smoke suppression tactic');
    check(raid2.playerCue.recommendedAction.length > 10, 'Adaptive enemy planning must emit actionable player counter-cue');

    // Repeated casualties on fortified E -> enemy switches flank!
    recordEnemyScoutObservation(s, {
      factionId: faction,
      flank: 'E',
      observedProfile: 'turret_nest',
      observedTurrets: 3,
      observedCoverScore: 0.8,
      casualtiesSufferedHere: 4,
      scoutEscaped: true,
    });
    const raid3 = planAdaptiveEnemyRaid(s, faction, 'W');
    check(raid3.plan === 'flank_switch' && raid3.targetFlank !== 'E', 'Heavy casualties on E must drive enemy to switch attack flank');

    // Distinct fortification profile: stone_wall_ring -> sapper_breach
    const mechFaction = 'mechanoid_hive';
    recordEnemyScoutObservation(s, {
      factionId: mechFaction,
      flank: 'N',
      observedProfile: 'stone_wall_ring',
      observedTurrets: 0,
      observedCoverScore: 0.9,
      scoutEscaped: true,
    });
    const raidMech = planAdaptiveEnemyRaid(s, mechFaction, 'N');
    check(raidMech.plan === 'sapper_breach', 'Observed stone wall ring must evoke sapper breach tactic');
  }

  // ==========================================================================
  // 9. RF-259: Squad Command, Patrol, Morale & Retreat/Surrender Aftermath
  // ==========================================================================
  {
    const s = makeColony(170259);
    const [p1, p2, p3] = s.pawns.filter((x) => x.faction === 'colony');
    const youth = addColonist(s, 'youth_1', 'Pip', 13);
    s.resources.silver = 200;

    // Youth cannot join tactical squad
    const youthFail = createTacticalSquad(s, {
      name: 'Invalid Squad',
      commanderId: p1.id,
      memberIds: [p1.id, youth.id],
      patrolFlank: 'N',
    });
    check(!youthFail.ok, 'Youth colonist must be rejected from combat squad');

    const sqRes = createTacticalSquad(s, {
      name: 'North Watch',
      commanderId: p1.id,
      deputyId: p2.id,
      memberIds: [p1.id, p2.id, p3.id],
      patrolFlank: 'N',
      patrolShift: 'night',
    });
    check(sqRes.ok && sqRes.squad!.readinessScore > 40, 'Valid tactical squad should initialize with real readiness');

    // Cannot retreat or surrender while not engaged
    const notEngagedRetreat = executeSquadDecision(s, sqRes.squad!.id, 'fighting_retreat');
    check(!notEngagedRetreat.ok, 'Cannot order fighting retreat when squad is not engaged');

    // Engage squad & down commander -> automatic chain-of-command succession to deputy p2
    p1.downed = true;
    const upd = updateSquadCommandAndMorale(s, sqRes.squad!.id, { engaged: true, casualtiesTaken: 1, outnumberedRatio: 2 });
    check(upd.ok && upd.commanderReplaced && upd.newCommanderId === p2.id, 'Downed commander must hand command to deputy');
    check(upd.squad!.morale < 70, 'Casualty + commander loss + outnumbered must drop squad morale');

    // Fighting retreat vs surrender aftermath comparison
    const retreatRes = executeSquadDecision(s, sqRes.squad!.id, 'fighting_retreat');
    check(retreatRes.ok && (retreatRes.routeSecurityDelta ?? 0) < 0, 'Fighting retreat must lower flank route security');

    updateSquadCommandAndMorale(s, sqRes.squad!.id, { engaged: true });
    const silverBeforeSurrender = s.resources.silver;
    const surrenderRes = executeSquadDecision(s, sqRes.squad!.id, 'surrender');
    check(surrenderRes.ok, 'Surrender decision must resolve when engaged');
    check(
      (surrenderRes.recoverySilverCost ?? 0) > (retreatRes.recoverySilverCost ?? 0) &&
        (surrenderRes.routeSecurityDelta ?? 0) < (retreatRes.routeSecurityDelta ?? 0),
      'Surrender must carry heavier recovery cost and route security loss than fighting retreat'
    );
    check(sqRes.squad!.captivesCount >= 1 && s.resources.silver < silverBeforeSurrender, 'Surrender must produce real captive/silver aftermath');
  }

  // ==========================================================================
  // 10. RF-270: Elevation, Siege Approach Paths & Allied Aid Requests
  // ==========================================================================
  {
    const s = makeColony(170270);
    const [runner] = s.pawns.filter((x) => x.faction === 'colony');
    const ally = (s.factions ?? []).find((f) => f.id === 'outlander_union')!;
    const pirate = (s.factions ?? []).find((f) => f.id === 'bloodclaw_pirates')!;
    ally.goodwill = 55;
    pirate.goodwill = -60;
    s.research.unlocked.electricity = false;

    const highDefSiege = registerSiegeApproachPath(s, {
      flank: 'N',
      attackerFactionId: pirate.id,
      attackerElevationM: 4,
      defenderElevationM: 14,
      approachDistance: 22,
      siegeArtilleryCount: 2,
    });
    const lowDefSiege = registerSiegeApproachPath(s, {
      flank: 'S',
      attackerFactionId: pirate.id,
      attackerElevationM: 16,
      defenderElevationM: 4,
      approachDistance: 22,
      siegeArtilleryCount: 2,
    });
    check(highDefSiege.ok && lowDefSiege.ok, 'Siege approach paths should register');

    // Counter-battery rejected without mortar
    const noMortar = applySiegeCounterTactic(s, highDefSiege.path!.id, 'counter_battery', { defenderMortars: 0 });
    check(!noMortar.ok, 'Counter-battery must require an operational mortar');

    const highOverwatch = applySiegeCounterTactic(s, highDefSiege.path!.id, 'high_ground_overwatch', { squadReadiness: 75 });
    const lowOverwatch = applySiegeCounterTactic(s, lowDefSiege.path!.id, 'high_ground_overwatch', { squadReadiness: 75 });
    check(
      highOverwatch.ok && lowOverwatch.ok && (highOverwatch.effectiveness ?? 0) > (lowOverwatch.effectiveness ?? 0),
      'Higher defender elevation must yield stronger overwatch counter-tactic effectiveness'
    );

    const counterBatt = applySiegeCounterTactic(s, lowDefSiege.path!.id, 'counter_battery', { defenderMortars: 2 });
    check(counterBatt.ok && (counterBatt.pressureAfter ?? 100) < 70, 'Mortar counter-battery must reduce active siege pressure');

    // Allied aid requests: hostile rejected, unpowered radio rejected, messenger works & can be intercepted
    const hostileAid = requestAlliedMilitaryAid(s, { allyFactionId: pirate.id, channel: 'messenger', messengerId: runner.id });
    check(!hostileAid.ok, 'Hostile faction must reject military aid request');

    const noPowerRadio = requestAlliedMilitaryAid(s, { allyFactionId: ally.id, channel: 'radio' });
    check(!noPowerRadio.ok, 'Radio aid must require electricity/radio power');

    const gwBefore = ally.goodwill;
    const msgAid = requestAlliedMilitaryAid(s, {
      allyFactionId: ally.id,
      channel: 'messenger',
      messengerId: runner.id,
      routeRisk: 0.4,
    });
    check(msgAid.ok && msgAid.request!.etaDays === 3 && msgAid.request!.favorDebtIncurred > 0, 'Messenger aid should dispatch with 3d ETA and favor debt');
    check(ally.goodwill < gwBefore, 'Calling allied military aid must spend goodwill');

    // Unlock electricity -> radio aid dispatches faster (1d ETA)
    s.research.unlocked.electricity = true;
    const radioAid = requestAlliedMilitaryAid(s, { allyFactionId: ally.id, channel: 'radio' });
    check(radioAid.ok && radioAid.request!.etaDays === 1, 'Powered radio aid must arrive faster than messenger');

    s.day += 1;
    const arrivedDay1 = advanceAlliedAidRequests(s, 0.9);
    check(arrivedDay1.some((r) => r.id === radioAid.request!.id && r.status === 'arrived'), 'Radio reinforcements must arrive on day +1');

    s.day += 2;
    const interceptedMsg = advanceAlliedAidRequests(s, 0.1);
    check(interceptedMsg.some((r) => r.id === msgAid.request!.id && r.status === 'intercepted'), 'High-risk messenger must be interceptable on low roll');
  }

  // ==========================================================================
  // 11. RF-274: Regional Outposts & Small-Detachment Survival Reversion
  // ==========================================================================
  {
    const s = makeColony(170274);
    const [p1, p2] = s.pawns.filter((x) => x.faction === 'colony');
    const pirate = (s.factions ?? []).find((f) => f.id === 'bloodclaw_pirates')!;
    const ally = (s.factions ?? []).find((f) => f.id === 'outlander_union')!;
    pirate.goodwill = -70;
    ally.goodwill = 45;

    const baselineNoOutpost = evaluateRegionalFactionDemand(s, 'iron_pass', pirate.id, 120);
    check(!baselineNoOutpost.hasLocalOutpost && baselineNoOutpost.adjustedSilver === 120, 'Region without outpost uses baseline demand');

    const opRes = establishRegionalOutpost(s, {
      name: 'Iron Pass Watch',
      regionId: 'iron_pass',
      garrisonIds: [p1.id, p2.id],
      controllingFactionHint: pirate.id,
      fortificationScore: 40,
      supplyDays: 5,
    });
    check(opRes.ok && opRes.outpost?.posture === 'garrison_alert', 'Outpost should initialize in garrison_alert');

    const rivalDemand = evaluateRegionalFactionDemand(s, 'iron_pass', pirate.id, 120);
    const allyDemand = evaluateRegionalFactionDemand(s, 'iron_pass', ally.id, 120);
    check(rivalDemand.demandType === 'withdrawal_ultimatum' && rivalDemand.adjustedSilver > 120, 'Outpost inside rival corridor must trigger elevated ultimatum');
    check(allyDemand.demandType === 'allied_discount' && allyDemand.adjustedSilver < 80, 'Allied faction must grant discount at regional outpost');

    // Small detachment (2 able) keeps alert during active threat, cleanly reverts to survival_first once threat clears
    p1.drafted = true;
    p2.drafted = true;
    const underFire = evaluateDetachmentSurvivalReversion(s, opRes.outpost!.id, true);
    check(underFire.ok && !underFire.revertedToSurvival && underFire.posture === 'garrison_alert', 'Active threat must keep garrison alert');

    const cleared = evaluateDetachmentSurvivalReversion(s, opRes.outpost!.id, false);
    check(cleared.ok && cleared.revertedToSurvival && cleared.posture === 'survival_first', 'Small detachment must revert to survival_first after defense');
    check(!p1.drafted && !p2.drafted && p1.priorities?.cook === 1 && p1.priorities?.doctor === 1, 'Survival reversion must undraft & restore survival work priorities');
  }

  // ==========================================================================
  // 12. Compact Save/Reload Serialization & Corrupt-Payload Resilience
  // ==========================================================================
  {
    const s = makeColony(170999);
    const [p1, p2] = s.pawns.filter((x) => x.faction === 'colony');
    s.resources.medicine = 10;
    s.resources.steel = 120;
    s.resources.silver = 300;
    p2.skills.medical = 10;

    openCrisisResponse(s, {
      title: 'Saved Crisis',
      threatKind: 'skirmish',
      flank: 'N',
      tier: 'auto_low_cost',
      deadlineSec: 60,
      budgetCap: { medicine: 1 },
      pawnIds: [p1.id],
    });
    recordFlankRaidExperience(s, {
      flank: 'N',
      witnessId: p1.id,
      enemyWeapon: 'pistol',
      breachX: 30,
      breachY: 4,
      casualtiesOnFlank: 1,
    });
    applyFlankHardeningFromMemory(s, 'N', { installWatchpostCover: 0.6, rerouteSafePatrol: true });
    diagnoseClinicalCondition(s, {
      pawnId: p1.id,
      etiology: 'food_poisoning',
      name: 'Camp Stew Spoilage',
      causeDetail: 'Uncooked root batch',
    });
    const imp = recordPermanentImpairment(s, {
      pawnId: p1.id,
      slot: 'left_leg',
      label: 'Crushed Ankle',
      severity: 0.45,
      cause: 'Collapse',
    });
    queueProstheticSurgery(s, {
      pawnId: p1.id,
      impairmentId: imp.impairment!.id,
      prosthetic: 'peg_leg',
      surgeonId: p2.id,
    });
    createTacticalSquad(s, {
      name: 'Alpha Patrol',
      commanderId: p1.id,
      memberIds: [p1.id, p2.id],
      patrolFlank: 'N',
    });
    establishRegionalOutpost(s, {
      name: 'Ridge Post',
      regionId: 'north_ridge',
      garrisonIds: [p2.id],
    });

    const json = serializeTacticalMedicine17(s);
    check(json.length > 100 && json.length < 15000, 'Serialized state should be compact JSON');

    // Corrupt payload recovery checks
    const c1 = deserializeTacticalMedicine17('{corrupt:::json');
    const c2 = deserializeTacticalMedicine17(null);
    const c3 = deserializeTacticalMedicine17({ version: 99, crises: 'bad' });
    const c4 = deserializeTacticalMedicine17({ version: 1, nextSeq: -5, crises: [null, { id: 'x', tier: 'bogus', flank: 'ZZ' }] });
    check(c1.version === 1 && c1.crises.length === 0, 'Corrupt JSON string must safely recover');
    check(c2.version === 1 && c3.version === 1 && c3.squads.length === 0, 'Null and wrong-version payloads must safely recover');
    check(c4.nextSeq === 0 && c4.crises.length === 1 && c4.crises[0].flank === 'N', 'Malformed entry fields must sanitize cleanly');

    // Direct restore into fresh colony
    const fresh = makeColony(171000);
    restoreTacticalMedicine17(fresh, json);
    const restoredDirect = getTacticalMedicine17State(fresh);
    check(
      restoredDirect.crises.length === 1 &&
        restoredDirect.flankMemory.N.safePatrolRouteActive &&
        restoredDirect.conditions.length === 1 &&
        restoredDirect.surgicalQueue.length === 1 &&
        restoredDirect.squads[0]?.name === 'Alpha Patrol' &&
        restoredDirect.outposts[0]?.name === 'Ridge Post',
      'Direct serialize/restore must preserve all subsystems'
    );

    // Full colony save/export/import/load round-trip
    const reloaded = roundTripColonySave(s, check);
    const reloadedStore = getTacticalMedicine17State(reloaded);
    check(reloadedStore.crises[0]?.title === 'Saved Crisis', 'Crisis incident did not survive full colony save/reload');
    check(reloadedStore.flankMemory.N.watchpostCoverBonus === 0.6, 'Flank memory did not survive full colony save/reload');
    check(reloadedStore.surgicalQueue[0]?.prosthetic === 'peg_leg', 'Surgical queue did not survive full colony save/reload');
    check(reloadedStore.squads[0]?.name === 'Alpha Patrol', 'Tactical squad did not survive full colony save/reload');
    check(reloadedStore.outposts[0]?.regionId === 'north_ridge', 'Regional outpost did not survive full colony save/reload');
  }

  return {
    assertions,
    detail:
      'All 13 v1.7.0 Tactical/Combat/Siege/Medicine RFs verified: RF-103 3-tier crisis authority/deadlines/escrow, RF-186 directional flank memory & exposure re-measurement, RF-220/RF-308 adaptive threat pressure/anti-monotony/recovery pivots, RF-225 physiological combat/work coupling, RF-226 distinct etiologies/recurrence/contagion, RF-227/RF-272 permanent scars/adaptive pivot/prosthetic surgery & rehab, RF-235 directional engagement/zoned armor/penetration, RF-236 non-omniscient adaptive enemy tactics, RF-259 squad command/morale/retreat-surrender aftermath, RF-270 elevation siege counter-tactics & radio/messenger aid, RF-274 regional outposts & small-detachment survival reversion, plus compact corrupt-safe save/reload.',
  };
}
