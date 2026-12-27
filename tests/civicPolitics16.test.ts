import { markGridDirty } from '../src/game/colonyIndex';
import { STRUCTURES } from '../src/game/constants';
import { createColonist, createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { runWithClock } from '../src/game/simulation';
import {
  DAYS_PER_YEAR,
  acceptValidatedHvacPromise,
  adjustPatronSilver,
  advanceCalendarLifeStages,
  advanceCommitmentSubTask,
  applyKinshipScaledGrief,
  conductApprenticeshipLesson,
  createDelegatedCommitment,
  deserializeCivicPolitics16,
  enforceLifeStageGuardrails,
  evaluateFactionDisposition,
  evaluateInstitutionalKnowledge,
  evaluateRelationshipVote,
  evaluateVoluntaryAid,
  getCivicPolitics16State,
  getCraftResearchSpeedMultiplier,
  getLifeStageBoundaries,
  getPatronSilver,
  openPrivateEnterprise,
  produceEnterpriseStock,
  reconcileDelegatedCommitment,
  recordBetrayalAndEvaluateRetaliation,
  recordFactionTributeMemory,
  relearnLostSkill,
  repairEnterpriseTools,
  restockEnterpriseFromSurplus,
  restoreCivicPolitics16,
  serializeCivicPolitics16,
  serveEnterprisePatron,
  settleOrEvaluatePatronageDebts,
  startApprenticeship,
  validateHvacPromiseFeasibility,
  validateLifeStageAction,
} from '../src/game/social/civicPolitics16';
import { addPawnMemory, adjustRelation, getRelation } from '../src/game/social/social';
import {
  deleteSaveSlot,
  exportSaveJson,
  importSaveJson,
  loadSaveSlot,
  saveNewColony,
} from '../src/game/storage';
import type { GameState, Pawn, StructureType } from '../src/game/types';

function makeColony(seed = 160201): GameState {
  return runWithClock({ rng: seed, sequence: 61000, remainder: 0 }, () =>
    createInitialGameState(
      'Civicwatch',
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

function addExtraColonist(s: GameState, id: string, name: string, age: number, x = 26, y = 24): Pawn {
  const used = new Set(s.pawns.map((p) => p.name));
  const pawn = createColonist(x, y, s.pawns.length, 'pistol', used);
  pawn.id = id;
  pawn.name = name;
  pawn.skills = {
    shooting: 5,
    melee: 5,
    construction: 7,
    mining: 5,
    growing: 5,
    cooking: 5,
    medical: 5,
    intellectual: 6,
  };
  pawn.trait = 'Steady';
  pawn.traitDesc = 'Reliable frontier settler.';
  pawn.age = age;
  pawn.isYouth = age < 18;
  pawn.mood = 72;
  pawn.food = 82;
  pawn.rest = 84;
  pawn.roles.builder = true;
  pawn.priorities = {
    doctor: 2,
    cook: 2,
    builder: 2,
    grower: 2,
    miner: 3,
    researcher: 2,
    hauler: 3,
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
  const loaded = loadSaveSlot(imported.colonyId!);
  check(Boolean(loaded), 'Load imported colony failed');
  deleteSaveSlot(imported.colonyId!);
  return loaded!;
}

export async function runCivicPolitics16Tests(): Promise<{ assertions: number; detail: string }> {
  let assertions = 0;
  const check = (cond: unknown, msg: string): void => {
    if (!cond) throw new Error(`civicPolitics16 assertion failed: ${msg}`);
    assertions += 1;
  };

  // ==========================================================================
  // 1. Delegated Commitment Lifecycle (RF-010, RF-031, RF-075)
  // ==========================================================================
  {
    const s = makeColony(161001);
    const [proposer, owner, backup] = s.pawns.filter((p) => p.faction === 'colony');
    const beneficiary = addExtraColonist(s, 'c_ben_1', 'Nora', 29, 25, 25);
    proposer.age = 31;
    owner.age = 28;
    backup.age = 34;
    s.resources.wood = 80;
    s.resources.steel = 40;

    // Negative check: reserve exceeding resource bounds is rejected with 0 stock deducted
    const overBound = createDelegatedCommitment(s, {
      title: 'Over-budget Cabin',
      kind: 'build_shelter',
      proposerId: proposer.id,
      ownerId: owner.id,
      backupWorkerId: backup.id,
      beneficiaryId: beneficiary.id,
      resourceBounds: { wood: 20 },
      reserveNow: { wood: 30 },
      subTasks: [{ label: 'Frame walls', workRequired: 3 }],
    });
    check(!overBound.ok && s.resources.wood === 80, 'Over-bound commitment should reject without deducting stock');

    // Positive: create commitment with proposer, owner, backup, beneficiary, resource bounds, and sub-tasks
    const created = createDelegatedCommitment(s, {
      title: 'Build Infirmary Annex',
      kind: 'build_shelter',
      proposerId: proposer.id,
      ownerId: owner.id,
      backupWorkerId: backup.id,
      beneficiaryId: beneficiary.id,
      resourceBounds: { wood: 30, steel: 12 },
      reserveNow: { wood: 30, steel: 12 },
      subTasks: [
        { label: 'Lay foundation timbers', workRequired: 2 },
        { label: 'Raise roof and brace steel', workRequired: 3 },
      ],
    });
    check(created.ok && Boolean(created.commitment), 'Valid delegated commitment creation failed');
    const cId = created.commitment!.id;
    check(s.resources.wood === 50 && s.resources.steel === 28, 'Commitment did not escrow reserved materials');
    check(created.commitment!.beneficiaryId === beneficiary.id, 'Beneficiary link missing');

    // Complete sub-task 1 spending partial materials
    const step1 = advanceCommitmentSubTask(s, cId, created.commitment!.subTasks[0].id, 2, { wood: 10 });
    check(step1.ok && !step1.completedCommitment, 'Sub-task 1 advance failed');
    check(created.commitment!.spentResources.wood === 10 && created.commitment!.reservedResources.wood === 20, 'Escrow accounting wrong after sub-task 1');

    // Negative: cannot spend more than reserved escrow
    const overSpend = advanceCommitmentSubTask(s, cId, created.commitment!.subTasks[1].id, 1, { wood: 25 });
    check(!overSpend.ok, 'Overspending commitment escrow must be rejected');

    // Owner becomes incapacitated -> clean handoff to willing backup worker
    owner.downed = true;
    const handoff = reconcileDelegatedCommitment(s, cId);
    check(handoff.action === 'handed_off', 'Incapacitated owner should hand off to willing backup');
    check(handoff.commitment!.ownerId === backup.id, 'Backup did not become new owner');
    check(handoff.commitment!.subTasks[1].assignedToId === backup.id, 'Remaining sub-task was not reassigned to backup');
    check(handoff.notice?.kind === 'handoff_succeeded', 'Handoff recovery notice missing');
    check(handoff.commitment!.handoffHistory.length === 1, 'Handoff history not recorded');

    // Backup finishes sub-task 2 spending only 12 wood & 10 steel -> leftover 8 wood & 2 steel refunded
    const woodBeforeComplete = s.resources.wood;
    const steelBeforeComplete = s.resources.steel;
    const step2 = advanceCommitmentSubTask(s, cId, created.commitment!.subTasks[1].id, 3, {
      wood: 12,
      steel: 10,
    });
    check(step2.ok && step2.completedCommitment, 'Backup failed to complete handed-off commitment');
    check(
      s.resources.wood === woodBeforeComplete + 8 && s.resources.steel === steelBeforeComplete + 2,
      'Unspent commitment escrow was not refunded on completion'
    );

    // Negative/edge case: owner dies and backup is a rival (unwilling) -> honest cancellation + full refund + notice
    const c2Owner = addExtraColonist(s, 'c_own_2', 'Tomas', 32, 27, 25);
    const rivalBackup = addExtraColonist(s, 'c_riv_2', 'Vex', 30, 28, 25);
    adjustRelation(s, rivalBackup.id, proposer.id, -55, false);

    const woodBeforeC2 = s.resources.wood;
    const steelBeforeC2 = s.resources.steel;
    const c2 = createDelegatedCommitment(s, {
      title: 'Reinforce North Palisade',
      kind: 'civic_project',
      proposerId: proposer.id,
      ownerId: c2Owner.id,
      backupWorkerId: rivalBackup.id,
      beneficiaryId: beneficiary.id,
      resourceBounds: { wood: 18, steel: 6 },
      subTasks: [
        { label: 'Cut stakes', workRequired: 2 },
        { label: 'Bolt crossbars', workRequired: 2 },
      ],
    });
    check(c2.ok && Boolean(c2.commitment), 'Second commitment failed to create');
    check(s.resources.wood === woodBeforeC2 - 18 && s.resources.steel === steelBeforeC2 - 6, 'Second commitment escrow failed');

    // Spend 4 wood on partial work, then owner dies
    advanceCommitmentSubTask(s, c2.commitment!.id, c2.commitment!.subTasks[0].id, 1, { wood: 4 });
    c2Owner.dead = true;

    const cancelled = reconcileDelegatedCommitment(s, c2.commitment!.id);
    check(cancelled.action === 'cancelled_refunded', 'Missing/unwilling backup should trigger honest cancellation with refund');
    check(cancelled.ownerState === 'dead', 'Expected dead owner state on cancellation');
    check(
      s.resources.wood === woodBeforeC2 - 4 && s.resources.steel === steelBeforeC2,
      'Unspent materials (14 wood, 6 steel) were not refunded accurately'
    );
    check(
      cancelled.notice?.kind === 'cancelled_with_refund' &&
        cancelled.notice.refundedResources.wood === 14 &&
        cancelled.notice.refundedResources.steel === 6,
      'Recovery notice missing accurate refund details'
    );
    check(
      cancelled.commitment!.subTasks.every((st) => st.status === 'cancelled'),
      'Open sub-tasks should be marked cancelled'
    );
  }

  // ==========================================================================
  // 2. Kinship-Scaled Grief & Relationship-Driven Politics (RF-030, RF-033, RF-034)
  // ==========================================================================
  {
    const s = makeColony(161002);
    const [deceased, spouse, acq] = s.pawns.filter((p) => p.faction === 'colony');
    const kin = addExtraColonist(s, 'c_kin', 'Bram', 33, 50, 40);
    const beneficiary = addExtraColonist(s, 'c_benef', 'Sera', 27, 50, 40);
    const rescuer = addExtraColonist(s, 'c_resc', 'Dax', 35, 50, 40);
    const rival = addExtraColonist(s, 'c_rival', 'Korr', 29, 50, 40);
    const eyewitness = addExtraColonist(s, 'c_eye', 'Milo', 24, deceased.x + 1, deceased.y);

    // Move non-eyewitnesses far away so proximity does not accidentally trigger eyewitness
    spouse.x = 55;
    spouse.y = 40;
    acq.x = 56;
    acq.y = 40;

    // Wire factual social links
    adjustRelation(s, spouse.id, deceased.id, 80, true);
    s.relationships![spouse.id][deceased.id].status = 'spouse';
    s.relationships![deceased.id][spouse.id].status = 'spouse';

    kin.familyIds = [deceased.id];
    deceased.familyIds = [kin.id];

    beneficiary.owedLifeTo = deceased.id;

    addPawnMemory(s, rescuer, {
      kind: 'saved_life',
      otherId: deceased.id,
      otherName: deceased.name,
      moodDelta: 6,
      opinionDelta: 12,
      summary: `Pulled ${deceased.name} from the fire.`,
    });

    adjustRelation(s, rival.id, deceased.id, -70, false);

    deceased.dead = true;
    const grief = applyKinshipScaledGrief(s, deceased.id, {
      eyewitnessIds: [eyewitness.id],
      causeOfDeath: 'raider ambush',
    });
    check(Boolean(grief), 'Kinship grief record was not generated');
    const byId = new Map(grief!.entries.map((e) => [e.survivorId, e]));

    const gSpouse = byId.get(spouse.id)!;
    const gKin = byId.get(kin.id)!;
    const gBenef = byId.get(beneficiary.id)!;
    const gResc = byId.get(rescuer.id)!;
    const gEye = byId.get(eyewitness.id)!;
    const gAcq = byId.get(acq.id)!;
    const gRival = byId.get(rival.id)!;

    check(gSpouse.moodPenalty < gKin.moodPenalty, 'Spouse grief must exceed non-spouse kin grief');
    check(gKin.moodPenalty < gBenef.moodPenalty, 'Kin grief must exceed beneficiary grief');
    check(gBenef.moodPenalty < gResc.moodPenalty, 'Beneficiary grief must exceed rescuer grief');
    check(gResc.moodPenalty < gAcq.moodPenalty, 'Rescuer grief must exceed casual acquaintance grief');
    check(gEye.isEyewitness && gEye.moodPenalty < gAcq.moodPenalty, 'Eyewitness shock must intensify grief beyond non-witness acquaintance');
    check(gAcq.moodPenalty < gRival.moodPenalty, 'Rival grief must be milder than neutral acquaintance grief');
    check(gSpouse.mourningApplied && !gRival.mourningApplied, 'Severe grief should apply mourning while rival grief does not');

    // Relationship-driven vote (paired comparison: changing ONLY relationship flips vote!)
    const voteBase = makeColony(161003);
    const [candA, candB, voter1] = voteBase.pawns.filter((p) => p.faction === 'colony');
    const voter2 = addExtraColonist(voteBase, 'v2', 'Juno', 30);
    const voter3 = addExtraColonist(voteBase, 'v3', 'Owen', 34);
    candA.age = 30;
    candB.age = 31;
    voter1.age = 29;
    // Equal base merit slightly favoring candA (12 vs 10)
    const merits = { [candA.id]: 12, [candB.id]: 10 };

    const voteVariant = structuredClone(voteBase);
    // In variant, voters strongly trust/are kin to candB and distrust candA
    adjustRelation(voteVariant, voter1.id, candB.id, 60, true);
    adjustRelation(voteVariant, voter2.id, candB.id, 55, true);
    adjustRelation(voteVariant, voter3.id, candA.id, -45, false);

    const baseRes = evaluateRelationshipVote(voteBase, {
      title: 'Council Steward Ballot',
      proposerId: candA.id,
      candidates: [candA.id, candB.id],
      baseMeritByChoice: merits,
      voterIds: [voter1.id, voter2.id, voter3.id],
    });
    const varRes = evaluateRelationshipVote(voteVariant, {
      title: 'Council Steward Ballot',
      proposerId: candA.id,
      candidates: [candA.id, candB.id],
      baseMeritByChoice: merits,
      voterIds: [voter1.id, voter2.id, voter3.id],
    });
    check(baseRes.winner === candA.id, 'Neutral merit vote should elect higher-merit candA');
    check(
      varRes.winner === candB.id && varRes.relationshipFlippedOutcome,
      'Relationship shift must measurably flip the vote outcome to candB'
    );

    // Voluntary aid + betrayal & retaliation
    voteVariant.resources.meal = 10;
    const friendlyAid = evaluateVoluntaryAid(voteVariant, {
      helperId: voter1.id,
      recipientId: candB.id,
      resource: 'meal',
      requestedAmount: 2,
    });
    check(friendlyAid.granted && voteVariant.resources.meal === 8, 'Trusted friend should voluntarily grant meal aid');

    // candB betrays voter1 -> retaliation rallies voter1's kin and blocks future aid + flips vote
    const voter1Kin = addExtraColonist(voteVariant, 'v1_kin', 'Talia', 26);
    voter1Kin.familyIds = [voter1.id];
    voter1.familyIds = [voter1Kin.id];

    const betrayal = recordBetrayalAndEvaluateRetaliation(voteVariant, {
      offenderId: candB.id,
      victimId: voter1.id,
      kind: 'abandoned_ally',
      severity: 76,
    });
    check(Boolean(betrayal) && betrayal!.kinRalliedIds.includes(voter1Kin.id), 'Betrayal should trigger retaliation and rally kin');
    check(betrayal!.action === 'sabotage_or_confront', 'Severe betrayal should escalate retaliation action');

    const postBetrayalAid = evaluateVoluntaryAid(voteVariant, {
      helperId: voter1.id,
      recipientId: candB.id,
      resource: 'meal',
      requestedAmount: 1,
    });
    check(!postBetrayalAid.granted && postBetrayalAid.activeBetrayalBlock, 'Active betrayal must block voluntary aid');

    // Faction leader / region tribute memories (RF-034)
    recordFactionTributeMemory(voteVariant, {
      factionId: 'bloodclaw_pirates',
      leaderName: 'Captain Rook',
      regionId: 'north_marsh',
      kind: 'tribute_paid',
      silverAmount: 40,
    });
    recordFactionTributeMemory(voteVariant, {
      factionId: 'bloodclaw_pirates',
      leaderName: 'Captain Rook',
      regionId: 'north_marsh',
      kind: 'tribute_paid',
      silverAmount: 55,
    });
    recordFactionTributeMemory(voteVariant, {
      factionId: 'outlander_union',
      leaderName: 'Mayor Halen',
      regionId: 'south_valley',
      kind: 'gift_sent',
      silverAmount: 30,
      goodsSummary: '10 medicine',
    });

    const pirateNorth = evaluateFactionDisposition(
      voteVariant,
      'bloodclaw_pirates',
      'north_marsh',
      'Captain Rook'
    );
    const pirateSouth = evaluateFactionDisposition(
      voteVariant,
      'bloodclaw_pirates',
      'south_valley',
      'Captain Rook'
    );
    const outlanderSouth = evaluateFactionDisposition(
      voteVariant,
      'outlander_union',
      'south_valley',
      'Mayor Halen'
    );

    check(
      pirateNorth.stance === 'extortionate' && pirateNorth.nextTributeDemandMultiplier > 1.3,
      'Repeated pirate tribute payments should breed extortionate future demands in that region'
    );
    check(
      pirateSouth.tributePaidCount === 0,
      'Tribute memories must remain isolated per faction leader and region'
    );
    check(
      outlanderSouth.tradePriceMultiplier < 1.0 && outlanderSouth.giftCount === 1,
      'Gifts to outlander leader should improve trade terms in that region'
    );
  }

  // ==========================================================================
  // 3. HVAC / Infrastructure Promise Feasibility Validator (RF-076)
  // ==========================================================================
  {
    const s = makeColony(161004);
    const [p1, p2, p3] = s.pawns.filter((p) => p.faction === 'colony');
    p1.age = 30;
    p2.age = 29;
    p3.age = 32;
    p1.roles.builder = true;
    p2.roles.builder = true;
    p3.roles.builder = false;
    s.hour = 12;
    s.season = 'winter';
    s.weather = { type: 'cold_snap', endsAt: s.gameTime + 240 };
    s.resources.steel = 50;

    // Case A: Electricity not unlocked + no grid power -> REJECTED
    s.research.unlocked.electricity = false;
    const noElec = acceptValidatedHvacPromise(s, {
      kind: 'heater',
      proposerId: p3.id,
    });
    check(!noElec.accepted && !noElec.assessment.feasible, 'HVAC promise without electricity must be rejected');
    check(s.resources.steel === 50, 'Rejected HVAC promise must not spend steel');

    // Case B: Electricity unlocked, but grid overloaded (power deficit!) -> REJECTED
    s.research.unlocked.electricity = true;
    putStructure(s, 20, 20, 'solar_panel'); // +420W
    putStructure(s, 21, 20, 'battery'); // 320W discharge / 600 Wh
    putStructure(s, 22, 20, 'turret'); // 150W
    putStructure(s, 23, 20, 'turret'); // 150W -> total 300W; adding 90W heater = 390W > 320W battery & > 600 Wh overnight!
    s.batteryCharge = 600;

    const powerDeficit = acceptValidatedHvacPromise(s, {
      kind: 'heater',
      proposerId: p3.id,
    });
    check(
      !powerDeficit.accepted &&
        !powerDeficit.assessment.powerReport.powerSufficient &&
        powerDeficit.assessment.blockers.some((b) => b.toLowerCase().includes('battery') || b.toLowerCase().includes('energy')),
      'HVAC power deficit must reject promise with clear power blocker'
    );

    // Case C: Counterproductive weather (Cooler during cold_snap) -> REJECTED
    putStructure(s, 24, 20, 'solar_panel');
    putStructure(s, 25, 20, 'solar_panel');
    putStructure(s, 26, 20, 'battery');
    putStructure(s, 27, 20, 'battery');
    putStructure(s, 28, 20, 'battery');
    putStructure(s, 29, 20, 'battery');
    putStructure(s, 30, 20, 'battery');
    putStructure(s, 31, 20, 'battery');
    putStructure(s, 32, 20, 'battery');
    putStructure(s, 33, 20, 'battery'); // plenty of solar (1260W) and batteries (9 * 600 = 5400 Wh)
    s.batteryCharge = 5400;

    const wrongWeather = validateHvacPromiseFeasibility(s, {
      kind: 'cooler',
      proposerId: p3.id,
    });
    check(
      !wrongWeather.feasible &&
        wrongWeather.weatherReport.urgency === 'counterproductive' &&
        wrongWeather.recommendedAction === 'reject_infeasible',
      'Cooler requested during freezing cold_snap must be rejected as counterproductive'
    );

    // Case D: Missing backup worker -> REJECTED
    p2.roles.builder = false;
    const noBackup = validateHvacPromiseFeasibility(s, {
      kind: 'heater',
      proposerId: p3.id,
      requireBackupWorker: true,
    });
    check(
      !noBackup.feasible && !noBackup.workerReport.backupSatisfied,
      'HVAC promise requiring backup worker must reject when only 1 builder is available'
    );

    // Case E: Missing steel -> REJECTED
    p2.roles.builder = true;
    s.resources.steel = 10;
    const noSteel = validateHvacPromiseFeasibility(s, {
      kind: 'heater',
      proposerId: p3.id,
    });
    check(
      !noSteel.feasible && noSteel.materialReport.steelShortfall === 6,
      'HVAC promise with insufficient steel must reject with exact shortfall'
    );

    // Case F: All checks satisfied -> ACCEPTED & creates linked delegated commitment!
    s.resources.steel = 50;
    const accepted = acceptValidatedHvacPromise(s, {
      kind: 'heater',
      proposerId: p3.id,
      beneficiaryId: p3.id,
      requireBackupWorker: true,
    });
    check(accepted.accepted && accepted.assessment.feasible, 'Valid cold-snap heater promise should be accepted');
    check(
      Boolean(accepted.commitment) &&
        accepted.commitment!.kind === 'build_hvac' &&
        Boolean(accepted.commitment!.backupWorkerId),
      'Accepted HVAC promise should create linked delegated commitment with backup worker'
    );
    check(s.resources.steel === 34, 'Accepted heater promise should escrow exactly 16 steel');
  }

  // ==========================================================================
  // 4. Citizen-Run Tavern & Private Enterprise (RF-079)
  // ==========================================================================
  {
    const s = makeColony(161005);
    const [proprietor, patronCash, patronTab] = s.pawns.filter((p) => p.faction === 'colony');
    const child = addExtraColonist(s, 'c_child_tav', 'Pip', 9, 25, 25);
    proprietor.age = 34;
    patronCash.age = 27;
    patronTab.age = 25;

    // Negative: child cannot open private enterprise
    const childOpen = openPrivateEnterprise(s, {
      proprietorId: child.id,
      name: 'Lemonade Stand',
      kind: 'tavern',
      location: { x: 25, y: 25 },
    });
    check(!childOpen.ok, 'Child must not be allowed to open a private enterprise');

    // Adult opens tavern
    const opened = openPrivateEnterprise(s, {
      proprietorId: proprietor.id,
      name: 'The Copper Kettle',
      kind: 'tavern',
      location: { x: 26, y: 26 },
      startingSilver: 40,
    });
    check(opened.ok && Boolean(opened.enterprise), 'Adult proprietor failed to open tavern');
    const ent = opened.enterprise!;

    // Reserve floor protection: colony stock at/below reserve floor must NOT be drained!
    s.resources.raw_food = 10; // below reserve floor (4 colonists * 4 = 16)
    s.resources.wood = 20; // below reserve floor (25)
    const silverBefore = s.resources.silver;
    const blocked = restockEnterpriseFromSurplus(s, ent.id, { raw_food: 5, wood: 5 });
    check(
      !blocked.ok &&
        s.resources.raw_food === 10 &&
        s.resources.wood === 20 &&
        s.resources.silver === silverBefore &&
        blocked.blockedByReserve.includes('raw_food') &&
        blocked.blockedByReserve.includes('wood'),
      'Private tavern restock must never violate colony reserve floor'
    );

    // Surplus restock: buys only surplus above reserve floor and pays private silver to colony
    s.resources.raw_food = 26; // floor 16 -> 10 surplus
    s.resources.wood = 35; // floor 25 -> 10 surplus
    const bought = restockEnterpriseFromSurplus(s, ent.id, { raw_food: 4, wood: 4 });
    check(bought.ok && bought.purchased.raw_food === 4 && bought.purchased.wood === 4, 'Surplus wholesale restock failed');
    check(s.resources.raw_food === 22 && s.resources.wood === 31, 'Colony surplus not deducted accurately');
    check(s.resources.silver === silverBefore + bought.silverPaidToColony, 'Colony did not receive wholesale silver');
    check(ent.privateSilver === 40 - bought.silverPaidToColony, 'Enterprise private silver not debited');

    // Produce spiced_brew using real private ingredients + tool wear
    const prod = produceEnterpriseStock(s, ent.id, 'spiced_brew', 3);
    check(prod.ok && ent.stock.spiced_brew === 3 && ent.toolsDurability < 100, 'Tavern crafting failed');

    // Negative: child cannot be served spiced_brew
    adjustPatronSilver(s, child.id, 20);
    const childBrew = serveEnterprisePatron(s, ent.id, child.id, 'spiced_brew');
    check(!childBrew.ok && ent.stock.spiced_brew === 3, 'Tavern must refuse alcoholic brew to a child');

    // Cash sale to adult patron
    adjustPatronSilver(s, patronCash.id, 15);
    const relBeforeCash = getRelation(s, patronCash.id, proprietor.id).opinion;
    const cashSale = serveEnterprisePatron(s, ent.id, patronCash.id, 'spiced_brew');
    check(cashSale.ok && cashSale.paymentMode === 'cash' && cashSale.silverPaid === 6, 'Cash sale failed');
    check(getPatronSilver(s, patronCash.id) === 9, 'Patron wallet not deducted');
    check(ent.totalRevenueSilver === 6 && ent.stock.spiced_brew === 2, 'Enterprise revenue/stock mismatch');
    check(getRelation(s, patronCash.id, proprietor.id).opinion > relBeforeCash, 'Tavern patronage should boost relationship');

    // Tab sale to penniless friendly patron -> creates real PatronageDebt
    adjustPatronSilver(s, patronTab.id, 0);
    const tabSale = serveEnterprisePatron(s, ent.id, patronTab.id, 'spiced_brew', { allowTab: true });
    check(tabSale.ok && tabSale.paymentMode === 'tab' && Boolean(tabSale.debt), 'Tab sale did not create debt');

    // Overdue unpaid tab -> defaults and lowers opinion; subsequent tab refused
    s.day = tabSale.debt!.dueDay + 1;
    const opBeforeDefault = getRelation(s, proprietor.id, patronTab.id).opinion;
    const debtEval = settleOrEvaluatePatronageDebts(s, ent.id);
    check(debtEval.defaulted.length === 1 && tabSale.debt!.status === 'defaulted', 'Overdue unpaid tab should default');
    check(getRelation(s, proprietor.id, patronTab.id).opinion < opBeforeDefault, 'Defaulted tab must lower proprietor opinion');

    const refusedTab = serveEnterprisePatron(s, ent.id, patronTab.id, 'spiced_brew', { allowTab: true });
    check(!refusedTab.ok, 'Defaulted debtor must be refused another credit tab');

    // Tool breakdown blocks crafting until repaired
    ent.toolsDurability = 10;
    const brokenCraft = produceEnterpriseStock(s, ent.id, 'spiced_brew', 1);
    check(!brokenCraft.ok, 'Broken tools must prevent tavern production');
    const repaired = repairEnterpriseTools(s, ent.id, 8);
    check(repaired.ok && ent.toolsDurability === 100, 'Tool repair failed');
  }

  // ==========================================================================
  // 5. Apprenticeship & Knowledge Loss (RF-082) + Calendar Life-Stages (RF-083)
  // ==========================================================================
  {
    const s = makeColony(161006);
    const [master, appr, other] = s.pawns.filter((p) => p.faction === 'colony');
    master.age = 59; // Elder master -> teaching bonus!
    master.skills.medical = 10;
    appr.age = 15; // Youth apprentice
    appr.isYouth = true;
    appr.skills.medical = 6;
    appr.passions = { ...appr.passions!, medical: 2 };
    other.age = 27;
    other.skills.medical = 3;
    other.skills.intellectual = 10; // Sole intellectual specialist!
    master.skills.intellectual = 4;
    appr.skills.intellectual = 3;

    // Start medical apprenticeship & graduate apprentice to specialist (level 8)
    const startRes = startApprenticeship(s, master.id, appr.id, 'medical');
    check(startRes.ok && Boolean(startRes.bond), 'Apprenticeship start failed');
    let graduated = false;
    for (let i = 0; i < 6 && !graduated; i++) {
      const lesson = conductApprenticeshipLesson(s, startRes.bond!.id, 2);
      check(lesson.ok, 'Apprenticeship lesson failed');
      graduated = lesson.graduated;
    }
    check(graduated && appr.skills.medical >= 8, 'Apprentice did not graduate to specialist level 8');

    // Master dies AFTER apprentice graduated -> medical institutional skill is PRESERVED!
    master.dead = true;
    const medKnowledge = evaluateInstitutionalKnowledge(s, 'medical');
    check(
      !medKnowledge.knowledgeLost && medKnowledge.craftResearchSpeedMultiplier >= 1.0,
      'Graduated apprentice should preserve institutional medical skill after master death'
    );

    // Negative/edge case: Last intellectual specialist dies with NO graduated successor -> KNOWLEDGE LOSS!
    evaluateInstitutionalKnowledge(s, 'intellectual'); // record peak mastery
    other.dead = true;
    const lostIntel = evaluateInstitutionalKnowledge(s, 'intellectual');
    check(lostIntel.knowledgeLost, 'Death of last specialist must trigger institutional knowledge loss');
    check(
      getCraftResearchSpeedMultiplier(s, 'intellectual') < 0.7,
      'Lost institutional knowledge must measurably slow craft/research speed'
    );

    // Surviving colonist relearns lost intellectual knowledge -> speed restored!
    const scholar = addExtraColonist(s, 'c_schol', 'Rhea', 28);
    scholar.skills.intellectual = 5;
    scholar.passions = { ...scholar.passions!, intellectual: 2 };
    let recovered = false;
    for (let i = 0; i < 15 && !recovered; i++) {
      const res = relearnLostSkill(s, scholar.id, 'intellectual', 2);
      check(res.ok, 'Relearning lost skill failed');
      recovered = res.relearned;
    }
    check(
      recovered &&
        !evaluateInstitutionalKnowledge(s, 'intellectual').knowledgeLost &&
        getCraftResearchSpeedMultiplier(s, 'intellectual') >= 1.0,
      'Relearning lost skill should restore institutional mastery and full craft/research speed'
    );

    // Calendar Life-Stages (RF-083): child -> youth -> adult -> elder + strict boundary checks
    const childPawn = addExtraColonist(s, 'c_life_1', 'Lark', 11, 25, 25);
    const elderCandidate = addExtraColonist(s, 'c_life_2', 'Gideon', 57, 26, 25);
    const adultPartner = addExtraColonist(s, 'c_life_3', 'claire', 24, 27, 25);

    // Child boundaries: reject combat, romance, heavy work, civic office, formal apprenticeship
    check(!validateLifeStageAction(s, childPawn.id, 'combat_draft').allowed, 'Child combat draft must be rejected');
    check(!validateLifeStageAction(s, childPawn.id, 'romance', adultPartner.id).allowed, 'Child romance must be rejected');
    check(!validateLifeStageAction(s, childPawn.id, 'heavy_work').allowed, 'Child heavy labor must be rejected');
    check(!validateLifeStageAction(s, childPawn.id, 'civic_office').allowed, 'Child civic office must be rejected');
    check(!validateLifeStageAction(s, childPawn.id, 'apprentice_study').allowed, 'Child formal apprenticeship must be rejected');
    check(validateLifeStageAction(s, childPawn.id, 'light_work').allowed, 'Age 11 child should be allowed light chores');

    // Enforce guardrails against improperly drafted child or forged romance edge
    childPawn.drafted = true;
    adjustRelation(s, childPawn.id, adultPartner.id, 60, true);
    s.relationships![childPawn.id][adultPartner.id].status = 'lover';
    s.relationships![adultPartner.id][childPawn.id].status = 'lover';
    const fixes = enforceLifeStageGuardrails(s);
    check(fixes.length >= 2 && !childPawn.drafted, 'Guardrails must undraft children and clear underage romance');
    check(
      s.relationships![childPawn.id][adultPartner.id].status !== 'lover',
      'Underage romance edge must be cleared by guardrails'
    );

    // Initialize life-stage tracking on day 1, then advance 1 frontier year (child 11 -> youth 12; adult 57 -> elder 58)
    advanceCalendarLifeStages(s, 0);
    s.day += DAYS_PER_YEAR;
    const t1 = advanceCalendarLifeStages(s);
    check(
      t1.some((e) => e.pawnId === childPawn.id && e.fromStage === 'child' && e.toStage === 'youth'),
      'Calendar advance should transition child (11) -> youth (12)'
    );
    check(
      t1.some((e) => e.pawnId === elderCandidate.id && e.fromStage === 'adult' && e.toStage === 'elder'),
      'Calendar advance should transition adult (57) -> elder (58)'
    );
    // Youth boundaries: apprenticeship allowed, combat/romance still rejected
    check(validateLifeStageAction(s, childPawn.id, 'apprentice_study').allowed, 'Youth (12) should be eligible for apprenticeship');
    check(!validateLifeStageAction(s, childPawn.id, 'combat_draft').allowed, 'Youth (12) combat draft must still be rejected');
    check(!validateLifeStageAction(s, childPawn.id, 'romance', adultPartner.id).allowed, 'Youth (12) romance must still be rejected');

    // Advance 6 more frontier years -> youth (12) -> adult (18)
    s.day += DAYS_PER_YEAR * 6;
    const t2 = advanceCalendarLifeStages(s);
    check(
      t2.some((e) => e.pawnId === childPawn.id && e.fromStage === 'youth' && e.toStage === 'adult'),
      'Calendar advance should transition youth (12) -> adult (18)'
    );
    check(
      validateLifeStageAction(s, childPawn.id, 'combat_draft').allowed &&
        validateLifeStageAction(s, childPawn.id, 'romance', adultPartner.id).allowed &&
        validateLifeStageAction(s, childPawn.id, 'heavy_work').allowed &&
        validateLifeStageAction(s, childPawn.id, 'civic_office').allowed,
      'Adult (18) should unlock combat, romance, heavy work, and civic office'
    );
    check(
      getLifeStageBoundaries(elderCandidate).teachingMultiplier > getLifeStageBoundaries(childPawn).teachingMultiplier,
      'Elder should carry higher teaching multiplier than young adult'
    );
  }

  // ==========================================================================
  // 6. Save / Reload Serialization & Corrupted Input Resilience
  // ==========================================================================
  {
    const s = makeColony(161007);
    const [p1, p2, p3] = s.pawns.filter((p) => p.faction === 'colony');
    p1.age = 31;
    p2.age = 29;
    p3.age = 35;
    p1.skills.construction = 9;
    p2.skills.construction = 5;
    s.resources.wood = 100;
    s.resources.raw_food = 40;

    createDelegatedCommitment(s, {
      title: 'Bridge Repair',
      kind: 'civic_project',
      proposerId: p3.id,
      ownerId: p1.id,
      backupWorkerId: p2.id,
      resourceBounds: { wood: 15 },
      subTasks: [{ label: 'Replace planks', workRequired: 2 }],
    });
    recordFactionTributeMemory(s, {
      factionId: 'bloodclaw_pirates',
      leaderName: 'Vane',
      regionId: 'east_ridge',
      kind: 'tribute_refused',
      silverAmount: 0,
    });
    const shop = openPrivateEnterprise(s, {
      proprietorId: p3.id,
      name: 'Lantern Inn',
      kind: 'tavern',
      location: { x: 25, y: 25 },
      startingSilver: 30,
    });
    check(shop.ok, 'Shop creation for save test failed');
    startApprenticeship(s, p1.id, p2.id, 'construction');
    advanceCalendarLifeStages(s, 0);

    // Direct JSON serialize / deserialize + corrupted JSON safety
    const serialized = serializeCivicPolitics16(s);
    const parsed = deserializeCivicPolitics16(serialized);
    check(
      parsed.commitments.length === 1 &&
        parsed.tributeMemories.length === 1 &&
        parsed.enterprises.length === 1 &&
        parsed.apprenticeships.length === 1,
      'Direct serialize/deserialize lost civicPolitics16 data'
    );
    const recoveredCorrupt = deserializeCivicPolitics16('{broken json');
    check(recoveredCorrupt.version === 1 && recoveredCorrupt.commitments.length === 0, 'Corrupted JSON should recover safely');

    const freshTarget = makeColony(161008);
    restoreCivicPolitics16(freshTarget, serialized);
    check(getCivicPolitics16State(freshTarget).enterprises[0]?.name === 'Lantern Inn', 'restoreCivicPolitics16 failed');

    // Full colony save -> export -> import -> load round-trip
    const reloaded = roundTripSave(s, check);
    const reloadedStore = getCivicPolitics16State(reloaded);
    check(reloadedStore.commitments.length === 1 && reloadedStore.commitments[0].title === 'Bridge Repair', 'Commitment did not survive colony save/reload');
    check(reloadedStore.tributeMemories.length === 1 && reloadedStore.tributeMemories[0].leaderName === 'Vane', 'Tribute memory did not survive colony save/reload');
    check(reloadedStore.enterprises.length === 1 && reloadedStore.enterprises[0].name === 'Lantern Inn', 'Enterprise did not survive colony save/reload');
    check(reloadedStore.apprenticeships.length === 1 && reloadedStore.apprenticeships[0].skill === 'construction', 'Apprenticeship did not survive colony save/reload');
  }

  return {
    assertions,
    detail:
      'Delegated commitments (handoff + honest refund), kinship/rescuer/eyewitness grief scaling, relationship-driven votes/aid/betrayal/tribute memories, HVAC grid/material/weather/backup validator, reserve-safe tavern enterprise & debts, apprenticeship/last-specialist knowledge loss, calendar life-stage boundaries, and full save/reload.',
  };
}
