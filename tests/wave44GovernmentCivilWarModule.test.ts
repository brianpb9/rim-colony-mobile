import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  CONFLICT_STAGE_BY_LEVEL,
  GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES,
  GOVERNMENT_REGIMES,
  GOVERNMENT_REGIME_IDS,
  MIN_MANDATORY_BED_REST_DAYS,
  PRISON_BLUEPRINT_MIN_DAY,
  PRISON_BLUEPRINT_MIN_MATERIAL,
  STRUCTURE_UNIT_COSTS,
  UNBURIED_FALLEN_MOOD_LABEL,
  UNBURIED_FALLEN_MOOD_PENALTY,
  assignMilitaryDefenseCorps,
  constructPrisonCellBlueprintStep,
  createInitialGovernmentCivilWarState,
  createInitialGovernmentState,
  deserializeGovernmentCivilWarState,
  evaluateUnburiedFallenMood,
  planAutonomousBurial,
  planAutonomousPrisonAndCaptives,
  planPhysicalMedicalRescue,
  resolveCivilWar,
  serializeGovernmentCivilWarState,
  stepCorpseBurial,
  stepPhysicalCarryRescue,
  stepPoliticalRegime,
  stepReligiousAndPoliticalConflict,
  toAiMindFeedThoughtEntries,
  type BurialColonistCandidate,
  type DefenseCorpsCandidate,
  type DefensePost,
  type DownedRaiderCandidate,
  type GovernmentRegimeId,
  type InternalFaction,
  type PoliticianSnapshot,
  type RescueActorSnapshot,
  type RescueBedTarget,
  type UnburiedBodyRecord,
  type WardenCandidate,
} from '../src/game/systems/governmentCivilWar';

export async function runWave44GovernmentCivilWarModuleTests(): Promise<{
  passed: boolean;
  assertions: number;
  summary: string;
}> {
  let assertions = 0;
  const failures: string[] = [];

  function check(cond: boolean, message: string): void {
    assertions++;
    if (!cond) {
      failures.push(`Assertion #${assertions} failed: ${message}`);
    }
  }

  // ==========================================================================
  // 1. Physical Carry-to-Hospital-Bed Rescue (ZERO Instant Magic Revives)
  // ==========================================================================
  {
    const beds: RescueBedTarget[] = [
      { id: 'bed_regular', kind: 'bed', x: 10, y: 10, enclosed: true },
      { id: 'med_bed_1', kind: 'med_bed', x: 14, y: 10, enclosed: true },
      { id: 'hosp_bed_1', kind: 'hospital_bed', x: 16, y: 10, enclosed: true, occupiedByPawnId: 'someone_else' },
    ];
    let patient: RescueActorSnapshot = {
      id: 'p_mara',
      name: 'Mara',
      x: 4,
      y: 10,
      hp: 28,
      maxHp: 100,
      bleeding: 35,
      downed: true,
      dead: false,
    };
    let doctor: RescueActorSnapshot = {
      id: 'p_elena',
      name: 'Elena',
      x: 7,
      y: 10,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      isDoctor: true,
      medicalSkill: 11,
      busy: false,
    };
    const hauler: RescueActorSnapshot = {
      id: 'p_sam',
      name: 'Sam',
      x: 5,
      y: 10,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      isDoctor: false,
      medicalSkill: 2,
      busy: false,
    };

    const plan = planPhysicalMedicalRescue({
      actors: [patient, doctor, hauler],
      beds,
      day: 6,
      hour: 11,
    });
    check(plan.newTasks.length === 1, 'Creates 1 physical rescue task for downed bleeding colonist');
    let task = plan.newTasks[0];
    check(task.rescuerId === 'p_elena' && task.rescuerWasDoctor, 'Prioritizes available Doctor over non-doctor');
    check(task.bedId === 'med_bed_1' && task.bedKind === 'med_bed', 'Selects vacant med_bed over regular bed when hospital_bed is occupied');
    check(task.phase === 'approaching_patient', 'Rescue starts in approaching_patient phase (no instant teleport)');
    check(task.carryingPawnId === null && !task.inBedForRecovery, 'Not carrying and not in bed before walking to patient');
    check(
      task.mandatoryBedRestDays >= MIN_MANDATORY_BED_REST_DAYS,
      `Mandatory multi-day bed rest >= ${MIN_MANDATORY_BED_REST_DAYS} days (got ${task.mandatoryBedRestDays})`
    );

    // Step 1: Doctor walks 1 tile closer — patient MUST remain downed & NOT revived!
    let step = stepPhysicalCarryRescue({ task, rescuer: doctor, patient, day: 6, stepTiles: 1 });
    task = step.task;
    doctor = step.rescuer;
    patient = step.patient;
    check(doctor.x === 6 && task.phase === 'approaching_patient', 'Doctor physically moves step-by-step toward patient');
    check(patient.downed && !patient.inBedForRecovery && task.carryingPawnId === null, 'Zero instant revive during approach');

    // Step 2 & 3: Doctor reaches patient at x=4 -> picks up patient (`carryingPawnId`)
    step = stepPhysicalCarryRescue({ task, rescuer: doctor, patient, day: 6, stepTiles: 2 });
    task = step.task;
    doctor = step.rescuer;
    patient = step.patient;
    check(step.pickedUpPatient, 'Doctor physically lifts downed patient upon arrival');
    check(task.phase === 'carrying_to_bed', 'Transitions to carrying_to_bed phase');
    check(task.carryingPawnId === 'p_mara' && doctor.carryingPawnId === 'p_mara', 'Sets carryingPawnId on task and rescuer');
    check(patient.downed && !patient.inBedForRecovery, 'Patient remains downed while being carried');

    // Carry partway toward med_bed_1 at x=14
    step = stepPhysicalCarryRescue({ task, rescuer: doctor, patient, day: 6, stepTiles: 4 });
    task = step.task;
    doctor = step.rescuer;
    patient = step.patient;
    check(task.phase === 'carrying_to_bed' && patient.x === doctor.x && patient.x > 4 && patient.x < 14, 'Patient coordinates physically move with carrying rescuer');
    check(patient.downed && !patient.inBedForRecovery, 'Still downed mid-carry — no magic mid-air heal');

    // Carry remaining distance to med_bed_1 (x=14)
    let safety = 0;
    while (task.phase === 'carrying_to_bed' && safety < 25) {
      step = stepPhysicalCarryRescue({ task, rescuer: doctor, patient, day: 6, stepTiles: 2 });
      task = step.task;
      doctor = step.rescuer;
      patient = step.patient;
      safety++;
    }
    check(step.laidPatientInBed, 'Rescuer lays patient into med_bed upon reaching bed');
    check(task.phase === 'laid_in_bed', 'Task phase is laid_in_bed');
    check(task.inBedForRecovery && patient.inBedForRecovery === true, 'inBedForRecovery set true on task and patient');
    check(task.carryingPawnId === null && doctor.carryingPawnId === null, 'carryingPawnId cleared after laying patient down');
    check(patient.x === 14 && patient.y === 10 && patient.bedId === 'med_bed_1', 'Patient placed at exact med_bed coordinates');
    check(patient.downed === true, 'Patient is STILL downed/bedridden after being laid in bed (NO instant revive!)');

    // Untended patient CANNOT be discharged even if days pass
    step = stepPhysicalCarryRescue({ task, rescuer: doctor, patient, day: 7, elapsedDays: 1.0 });
    task = step.task;
    patient = step.patient;
    check(!step.dischargedNow && patient.downed, 'Untended patient cannot be discharged early');

    // Doctor tends patient with 1 real medicine -> still requires remaining multi-day bed rest!
    step = stepPhysicalCarryRescue({
      task,
      rescuer: doctor,
      patient,
      day: 7,
      elapsedDays: 0.2,
      tendAttempt: { doctorMedicalSkill: 11, medicineAvailable: 3 },
    });
    task = step.task;
    patient = step.patient;
    check(step.tendedNow && step.medicineConsumed === 1 && patient.bleeding === 0, 'Tending stops bleeding and consumes 1 real medicine');
    check(!step.dischargedNow && patient.downed && task.bedRestDaysRemaining > 0, 'Tended patient MUST stay in bed for remaining mandatory multi-day rest');

    // Advance multi-day bed rest until fully healed and discharged
    let recoveryDays = 0;
    while (!step.dischargedNow && recoveryDays < 10) {
      step = stepPhysicalCarryRescue({
        task,
        rescuer: doctor,
        patient,
        day: 8 + recoveryDays,
        elapsedDays: 0.8,
      });
      task = step.task;
      patient = step.patient;
      recoveryDays++;
    }
    check(step.dischargedNow && task.phase === 'healed_discharged', 'Patient discharges cleanly after mandatory multi-day bed rest & healing');
    check(patient.downed === false && patient.inBedForRecovery === false && patient.hp >= 85, 'Discharged colonist is healthy and cleared from bed');

    // Fallback test: ALL doctors busy + ALL medical beds occupied -> ANY healthy colonist carries to regular `bed`!
    const fallbackPlan = planPhysicalMedicalRescue({
      actors: [
        { id: 'p_leo', name: 'Leo', x: 2, y: 2, hp: 40, maxHp: 100, bleeding: 20, downed: true, dead: false },
        { id: 'p_doc_busy', name: 'Dr. Busy', x: 3, y: 2, hp: 100, maxHp: 100, bleeding: 0, downed: false, dead: false, isDoctor: true, medicalSkill: 14, busy: true },
        { id: 'p_miner', name: 'Bram', x: 6, y: 2, hp: 100, maxHp: 100, bleeding: 0, downed: false, dead: false, isDoctor: false, medicalSkill: 1, busy: false },
      ],
      beds: [
        { id: 'med_full', kind: 'med_bed', x: 8, y: 2, occupiedByPawnId: 'p_x' },
        { id: 'reg_bed', kind: 'bed', x: 9, y: 2, enclosed: true },
      ],
      day: 7,
    });
    check(fallbackPlan.newTasks.length === 1, 'Fallback rescue planned when no doctor is free and only regular bed is vacant');
    check(
      fallbackPlan.newTasks[0].rescuerId === 'p_miner' && !fallbackPlan.newTasks[0].rescuerWasDoctor,
      'Assigns ANY available healthy colonist (non-doctor) when all doctors are busy'
    );
    check(fallbackPlan.newTasks[0].bedId === 'reg_bed' && fallbackPlan.newTasks[0].bedKind === 'bed', 'Falls back to regular bed when hospital/med beds are unavailable');
  }

  // ==========================================================================
  // 2. Autonomous Prison Cell Blueprint (Real Cost) & Hands-Free Captive Policy
  // ==========================================================================
  {
    // Manual mode -> does nothing
    const manualRes = planAutonomousPrisonAndCaptives({
      autopilotEnabled: false,
      day: 6,
      combatActive: false,
      hasEnclosedPrisonCell: false,
      resources: { wood: 120, stone: 60 },
      regime: 'frontier_republic',
      colonyCreedId: 'church_of_dawn',
    });
    check(manualRes.emittedBlueprint === null && manualRes.blueprintSkippedReason === 'manual_mode', 'Manual mode never emits autonomous prison blueprint');

    // Day < 5 -> does not emit
    const earlyRes = planAutonomousPrisonAndCaptives({
      autopilotEnabled: true,
      day: PRISON_BLUEPRINT_MIN_DAY - 1,
      combatActive: false,
      hasEnclosedPrisonCell: false,
      resources: { wood: 120, stone: 60 },
      regime: 'frontier_republic',
      colonyCreedId: 'church_of_dawn',
    });
    check(earlyRes.emittedBlueprint === null && earlyRes.blueprintSkippedReason === 'before_day_5', 'Does not emit prison blueprint before Day 5');

    // Insufficient wood & stone (< 45) -> does not emit
    const poorRes = planAutonomousPrisonAndCaptives({
      autopilotEnabled: true,
      day: 6,
      combatActive: false,
      hasEnclosedPrisonCell: false,
      resources: { wood: PRISON_BLUEPRINT_MIN_MATERIAL - 5, stone: PRISON_BLUEPRINT_MIN_MATERIAL - 10 },
      regime: 'frontier_republic',
      colonyCreedId: 'church_of_dawn',
    });
    check(poorRes.emittedBlueprint === null && poorRes.blueprintSkippedReason === 'insufficient_materials', 'Skips prison blueprint when both wood < 45 and stone < 45');

    // Day >= 5 with wood >= 45 (exact threshold 45) -> emits concrete 4x4 real-cost wood prison blueprint
    const thresholdRes = planAutonomousPrisonAndCaptives({
      autopilotEnabled: true,
      day: 5,
      combatActive: false,
      hasEnclosedPrisonCell: false,
      resources: { wood: 45, stone: 0 },
      suggestedOrigin: { x: 20, y: 12 },
      regime: 'frontier_republic',
      colonyCreedId: 'church_of_dawn',
    });
    const bp45 = thresholdRes.emittedBlueprint;
    check(bp45 !== null, 'Emits concrete 4x4 Prison Cell Blueprint on Day 5 when wood >= 45');
    if (bp45) {
      check(bp45.width === 4 && bp45.height === 4 && bp45.requiresPlayerInput === false, 'Blueprint is 4x4 and requires zero player input');
      const wallTiles = bp45.tiles.filter((t) => t.structure === 'wood_wall');
      const doorTiles = bp45.tiles.filter((t) => t.structure === 'door');
      const bedTiles = bp45.tiles.filter((t) => t.structure === 'prison_bed');
      check(wallTiles.length === 11 && doorTiles.length === 1 && bedTiles.length === 1, '4x4 Enclosed Prison Cell Blueprint has 11 walls + 1 door + 1 prison_bed');
      const expectedWoodCost =
        11 * STRUCTURE_UNIT_COSTS.wood_wall.wood +
        STRUCTURE_UNIT_COSTS.door.wood +
        STRUCTURE_UNIT_COSTS.prison_bed.wood;
      check(bp45.totalCost.wood === expectedWoodCost && bp45.totalCost.stone === 0, `Exact real wood cost = ${expectedWoodCost} (got ${bp45.totalCost.wood})`);
      check(!bp45.fullyFunded && bp45.shortfall.wood === expectedWoodCost - 45, 'Accurately tracks material shortfall when only 45 wood is stocked');

      // Zero freebies test: building with only 45 wood CANNOT complete the full 81-wood cell!
      const partialBuild = constructPrisonCellBlueprintStep(bp45, { wood: 45, stone: 0 }, 999);
      check(!partialBuild.cellCompleted, 'Zero freebies: 45 wood cannot magically finish an 81-wood prison cell');
      check(partialBuild.resources.wood >= 0 && partialBuild.woodSpent <= 45, 'Never spends more wood than stocked');

      // Full real-cost construction with 90 wood deducts exact 81 wood
      const fullBuild = constructPrisonCellBlueprintStep(bp45, { wood: 90, stone: 0 }, 999);
      check(fullBuild.cellCompleted && fullBuild.woodSpent === expectedWoodCost && fullBuild.resources.wood === 90 - expectedWoodCost, 'Full prison construction deducts exact real wood cost with zero freebies');
    }

    // Stone prison blueprint when stone >= 45
    const stoneRes = planAutonomousPrisonAndCaptives({
      autopilotEnabled: true,
      day: 7,
      combatActive: false,
      hasEnclosedPrisonCell: false,
      resources: { wood: 30, stone: 60 },
      regime: 'noble_monarchy',
      colonyCreedId: 'iron_vanguard',
    });
    check(
      stoneRes.emittedBlueprint !== null &&
        stoneRes.emittedBlueprint.wallMaterial === 'stone' &&
        stoneRes.emittedBlueprint.totalCost.stone === 11 * STRUCTURE_UNIT_COSTS.stone_wall.stone &&
        stoneRes.emittedBlueprint.fullyFunded,
      'Emits fully funded real-cost stone 4x4 Prison Cell Blueprint when stone >= 45'
    );

    // Hands-free post-combat downed raider policy (zero player nag!)
    const raiders: DownedRaiderCandidate[] = [
      {
        id: 'r_kind',
        name: 'Talia',
        x: 5,
        y: 5,
        hp: 30,
        maxHp: 100,
        bleeding: 12,
        downed: true,
        dead: false,
        factionId: 'outlander_union',
        creedId: 'church_of_dawn',
        factionGoodwill: 10,
        trait: 'Kind',
      },
      {
        id: 'r_hostile',
        name: 'Vex',
        x: 7,
        y: 5,
        hp: 25,
        maxHp: 100,
        bleeding: 18,
        downed: true,
        dead: false,
        factionId: 'bloodclaw_pirates',
        creedId: 'church_of_singularity',
        factionGoodwill: -80,
        trait: 'Bloodlust',
        hostileViolentHistory: true,
      },
    ];
    const wardens: WardenCandidate[] = [
      { id: 'w_guard', name: 'Garrick', x: 10, y: 10, role: 'warden', isMilitaryGuard: true, healthy: true },
      { id: 'w_envoy', name: 'Nora', x: 12, y: 10, role: 'builder', healthy: true },
    ];

    // During active combat -> defers captive handling
    const midCombatRes = planAutonomousPrisonAndCaptives({
      autopilotEnabled: true,
      day: 8,
      combatActive: true,
      hasEnclosedPrisonCell: true,
      availablePrisonCells: [{ id: 'cell_1', x: 21, y: 13 }],
      resources: { wood: 100, stone: 100 },
      regime: 'frontier_republic',
      colonyCreedId: 'church_of_dawn',
      downedRaiders: raiders,
      wardens,
    });
    check(midCombatRes.captiveOrders.length === 0, 'Defers captive detention/recruitment until active combat ends');

    // Post-combat under Frontier Republic + Church of Dawn -> compatible survivor gets recruit_offer, hostile pirate gets detain
    const republicPostCombat = planAutonomousPrisonAndCaptives({
      autopilotEnabled: true,
      day: 8,
      combatActive: false,
      hasEnclosedPrisonCell: true,
      availablePrisonCells: [{ id: 'cell_1', x: 21, y: 13 }],
      resources: { wood: 100, stone: 100 },
      regime: 'frontier_republic',
      colonyCreedId: 'church_of_dawn',
      downedRaiders: raiders,
      wardens,
    });
    const taliaOrder = republicPostCombat.captiveOrders.find((o) => o.raiderId === 'r_kind');
    const vexOrder = republicPostCombat.captiveOrders.find((o) => o.raiderId === 'r_hostile');
    check(
      taliaOrder?.action === 'recruit_offer' && taliaOrder.requiresPlayerPrompt === false,
      'Frontier Republic + Church of Dawn autonomously extends hands-free recruit_offer to compatible survivor'
    );
    check(
      vexOrder?.action === 'detain' && vexOrder.targetCellId === 'cell_1' && vexOrder.wardenId !== null && vexOrder.requiresPlayerPrompt === false,
      'Hostile violent raider is autonomously carried by Warden to Prison Cell (detain)'
    );

    // Post-combat under Authoritarian Dictatorship -> detains BOTH raiders unconditionally!
    const dictatorPostCombat = planAutonomousPrisonAndCaptives({
      autopilotEnabled: true,
      day: 8,
      combatActive: false,
      hasEnclosedPrisonCell: true,
      availablePrisonCells: [
        { id: 'cell_1', x: 21, y: 13 },
        { id: 'cell_2', x: 25, y: 13 },
      ],
      resources: { wood: 100, stone: 100 },
      regime: 'authoritarian_dictatorship',
      colonyCreedId: 'church_of_dawn',
      downedRaiders: raiders,
      wardens,
    });
    check(
      dictatorPostCombat.captiveOrders.length === 2 &&
        dictatorPostCombat.captiveOrders.every((o) => o.action === 'detain'),
      'Authoritarian Dictatorship autonomously detains all downed raiders in prison cells'
    );
  }

  // ==========================================================================
  // 3. Autonomous Grave Digging & Corpse Burial (Mood Penalty -> Epitaph Clear)
  // ==========================================================================
  {
    let fallen: UnburiedBodyRecord = {
      id: 'body_jonas',
      name: 'Jonas',
      x: 15,
      y: 8,
      diedDay: 9,
      isColonist: true,
      buried: false,
      causeOfDeath: 'Fell defending the Eastern Gate',
      roleOrTitle: 'Master Mason',
    };
    const moodBefore = evaluateUnburiedFallenMood([fallen]);
    check(
      moodBefore.active &&
        moodBefore.moodDelta === UNBURIED_FALLEN_MOOD_PENALTY &&
        moodBefore.label === UNBURIED_FALLEN_MOOD_LABEL,
      `Unburied body inflicts exact "${UNBURIED_FALLEN_MOOD_LABEL}" (${moodBefore.moodDelta})`
    );

    const colonists: BurialColonistCandidate[] = [
      { id: 'c_shooter', name: 'Rex', x: 14, y: 8, role: 'researcher', healthy: true },
      { id: 'c_hauler', name: 'Toby', x: 10, y: 8, role: 'hauler', healthy: true },
      { id: 'c_preacher', name: 'Sister Ada', x: 12, y: 8, role: 'preacher', healthy: true },
    ];
    const cemeteryZone = { xMin: 2, xMax: 5, yMin: 2, yMax: 4 };

    // Zero freebies: 0 stone and 0 wood cannot dig a grave!
    const blockedBurial = planAutonomousBurial({
      bodies: [fallen],
      colonists,
      cemeteryZone,
      resources: { stone: 0, wood: 0 },
      day: 9,
    });
    check(
      blockedBurial.newTasks.length === 0 && blockedBurial.blockedBodies[0]?.reason === 'insufficient_materials',
      'Zero freebies: cannot plan a grave with 0 stone and 0 wood'
    );

    const burialPlan = planAutonomousBurial({
      bodies: [fallen],
      colonists,
      cemeteryZone,
      resources: { stone: 20, wood: 15 },
      day: 9,
    });
    check(burialPlan.newTasks.length === 1, 'Plans autonomous burial task for unburied fallen');
    let bTask = burialPlan.newTasks[0];
    check(bTask.bearerId === 'c_hauler', 'Prefers Hauler/Cleaner/Preacher over Researcher for burial duty');
    check(
      bTask.graveX >= cemeteryZone.xMin &&
        bTask.graveX <= cemeteryZone.xMax &&
        bTask.graveY >= cemeteryZone.yMin &&
        bTask.graveY <= cemeteryZone.yMax,
      'Grave site designated strictly inside cemetery zone'
    );
    check(bTask.graveMaterial === 'stone' && bTask.graveCost.stone === STRUCTURE_UNIT_COSTS.stone_grave.stone, 'Real stone grave cost = 8 Stone');

    let bearer = { ...colonists[1] };
    let resBag = { stone: 20, wood: 15 };
    let totalStoneSpent = 0;
    let sawCarryingPhase = false;
    let finalStep = stepCorpseBurial({
      task: bTask,
      bearer,
      body: fallen,
      allBodies: [fallen],
      resources: resBag,
      day: 9,
      stepTiles: 3,
      workPerStep: 1.5,
      seed: 4401,
    });
    let guardSteps = 0;
    while (!finalStep.buriedNow && guardSteps < 40) {
      bTask = finalStep.task;
      bearer = finalStep.bearer;
      fallen = finalStep.body;
      resBag = finalStep.resources;
      totalStoneSpent += finalStep.stoneSpent;
      if (bTask.phase === 'carrying_to_grave' && bTask.carryingBodyId === 'body_jonas') {
        sawCarryingPhase = true;
      }
      finalStep = stepCorpseBurial({
        task: bTask,
        bearer,
        body: fallen,
        allBodies: [fallen],
        resources: resBag,
        day: 9,
        stepTiles: 3,
        workPerStep: 1.5,
        seed: 4401,
      });
      guardSteps++;
    }
    totalStoneSpent += finalStep.stoneSpent;
    fallen = finalStep.body;
    resBag = finalStep.resources;
    check(finalStep.buriedNow && fallen.buried === true, 'Corpse is physically carried and marked buried=true');
    check(sawCarryingPhase, 'Bearer physically entered carrying_to_grave phase');
    check(totalStoneSpent === STRUCTURE_UNIT_COSTS.stone_grave.stone && resBag.stone === 12, 'Exact 8 Stone deducted for real stone grave (zero freebies)');
    check(
      !finalStep.moodEffectAfter.active && finalStep.moodEffectAfter.moodDelta === 0,
      'Burial clears "Unburied Fallen (-5 Mood)" penalty completely'
    );
    check(
      Boolean(finalStep.epitaph && finalStep.epitaph.includes('Jonas') && finalStep.chronicle.length > 0),
      'Logs a moving 100% English Chronicle epitaph upon burial'
    );
  }

  // ==========================================================================
  // 4. Dedicated Military Defense Corps (Captain + 1 Guard per 4 Colonists)
  // ==========================================================================
  {
    const pop12: DefenseCorpsCandidate[] = Array.from({ length: 12 }, (_, idx) => ({
      id: `col_${idx + 1}`,
      name: `Colonist ${idx + 1}`,
      healthy: true,
      shooting: idx === 2 ? 15 : 4 + (idx % 6),
      melee: idx === 2 ? 12 : 3 + (idx % 5),
      leadership: idx === 2 ? 14 : 4,
      weaponTier: idx === 2 ? 4 : idx === 5 ? 3 : 1,
      hasArmor: idx === 2 || idx === 5 || idx === 8,
      loyalty: 80,
    }));
    const posts: DefensePost[] = [
      { id: 'gate_north', kind: 'perimeter_gate', label: 'North Perimeter Gate', x: 16, y: 3 },
      { id: 'turret_east', kind: 'turret_post', label: 'East Autocannon Battery', x: 28, y: 12 },
      { id: 'prison_wing', kind: 'prison_escort', label: 'Prison Detention Wing', x: 20, y: 14 },
      { id: 'citadel_sq', kind: 'citadel_response', label: 'Capitol Plaza Line', x: 16, y: 12 },
    ];

    const peacetime = assignMilitaryDefenseCorps({
      colonists: pop12,
      posts,
      day: 10,
      regime: 'frontier_republic',
    });
    check(peacetime.corps.targetGuardCount === 3 && peacetime.corps.guards.length === 3, 'Scales strictly 1 guard per 4 colonists (pop 12 -> 3 guards)');
    check(
      peacetime.corps.captainPawnId === 'col_3' &&
        peacetime.corps.guards[0].rank === 'captain_of_the_guard',
      'Elects strongest combat/leadership colonist as Captain of the Guard'
    );
    check(
      peacetime.corps.guards.slice(1).every((g) => g.rank === 'military_defender'),
      'Remaining defense corps members assigned as Military Defenders'
    );

    const captiveEscort = assignMilitaryDefenseCorps({
      colonists: pop12,
      posts,
      day: 10,
      pendingCaptivesCount: 2,
      previousCaptainId: 'col_3',
    });
    check(
      captiveEscort.corps.alertMode === 'captive_escort' &&
        captiveEscort.corps.guards.some((g) => g.postKind === 'prison_escort'),
      'Assigns a Military Defender to captive escort duty when captives are pending'
    );

    const raidResponse = assignMilitaryDefenseCorps({
      colonists: pop12,
      posts,
      day: 11,
      raidActive: true,
      previousCaptainId: 'col_3',
    });
    check(
      raidResponse.corps.alertMode === 'raid_first_response' &&
        raidResponse.corps.guards.every((g) => g.responsePriority === 1) &&
        raidResponse.corps.guards.some((g) => g.postKind === 'turret_post'),
      'Mobilizes Defense Corps as first responders to raids and mans turret posts'
    );

    const civilWarResponse = assignMilitaryDefenseCorps({
      colonists: pop12,
      posts,
      day: 12,
      civilWarActive: true,
      previousCaptainId: 'col_3',
    });
    check(
      civilWarResponse.corps.alertMode === 'civil_war_response' &&
        civilWarResponse.corps.guards.every((g) => g.postKind === 'citadel_response'),
      'Mobilizes Defense Corps first against armed civil-war uprisings'
    );
  }

  // ==========================================================================
  // 5. Political Regimes & Authentic Communal Collective -> Dictator Seizure
  // ==========================================================================
  {
    const expectedRegimes: GovernmentRegimeId[] = [
      'frontier_republic',
      'noble_monarchy',
      'communal_collective',
      'authoritarian_dictatorship',
      'theocratic_synod',
      'ai_technocracy',
    ];
    check(
      expectedRegimes.every((r) => GOVERNMENT_REGIME_IDS.includes(r) && Boolean(GOVERNMENT_REGIMES[r])),
      'Supports all 6 self-governing political regimes with full definitions'
    );

    let gov = createInitialGovernmentState({
      regime: 'communal_collective',
      rulerPawnId: 'p_voss',
      rulerName: 'Marshal Voss',
      publicLegitimacy: 40, // < 45 low legitimacy!
      emergencyPowersActive: true,
      dictatorshipDrift: 0,
      officialCreedId: 'church_of_dawn',
    });

    const politicians: PoliticianSnapshot[] = [
      { id: 'p_voss', name: 'Marshal Voss', ambition: 88, loyalty: 95, isRuler: true, trait: 'Ambitious', age: 41 },
      { id: 'p_clara', name: 'Clara', ambition: 35, loyalty: 30, trait: 'Steadfast', age: 29 },
      { id: 'p_owen', name: 'Owen', ambition: 40, loyalty: 40, trait: 'Kind', age: 34 },
    ];

    let seized = false;
    let seizedDay = 0;
    let spawnedOpposition: InternalFaction | null = null;
    let prevDrift = 0;
    let sawMonotonicClimb = true;

    for (let day = 12; day <= 18; day++) {
      const step = stepPoliticalRegime({
        government: gov,
        politicians,
        day,
        crisisActive: true,
        averageMood: 42,
        seed: 4410 + day,
      });
      gov = step.government;
      if (!seized && gov.dictatorshipDrift < prevDrift) {
        sawMonotonicClimb = false;
      }
      prevDrift = gov.dictatorshipDrift;
      if (step.dictatorshipSeizedNow) {
        seized = true;
        seizedDay = day;
        spawnedOpposition = step.spawnedOppositionFaction;
        check(step.seizedByPawnId === 'p_voss', 'Ambitious strongman Marshal Voss seizes absolute power at drift >= 100');
        check(step.issuedDecree !== null && step.secretPolicePurgeTriggered, 'Seizure immediately issues harsh decree and initiates secret-police Loyalty purge');
        break;
      }
    }

    check(sawMonotonicClimb, 'Dictatorship drift climbs steadily each day during crisis/emergency powers');
    check(seized && seizedDay >= 14, `Communal Collective fell to Dictatorship seizure over multi-day drift (Day ${seizedDay})`);
    check(gov.regime === 'authoritarian_dictatorship' && gov.formerRegime === 'communal_collective', 'Regime flipped from communal_collective to authoritarian_dictatorship');
    check(gov.dictatorshipDrift === 100 && gov.activeDecrees.length >= 1 && gov.secretPolicePurgeCount >= 1, 'Dictator state tracks 100 drift, active harsh decrees & purge count');
    check(gov.undergroundOppositionStrength >= 35 && spawnedOpposition !== null && spawnedOpposition.kind === 'political_opposition', 'Dictator seizure triggers underground political opposition faction');

    // Healthy Republic without emergency powers decays drift back toward 0
    const healthyRep = stepPoliticalRegime({
      government: createInitialGovernmentState({
        regime: 'frontier_republic',
        rulerPawnId: 'p_clara',
        rulerName: 'Clara',
        publicLegitimacy: 78,
        emergencyPowersActive: false,
        dictatorshipDrift: 25,
      }),
      politicians: [{ id: 'p_clara', name: 'Clara', ambition: 35, isRuler: true }],
      day: 20,
      crisisActive: false,
      averageMood: 80,
    });
    check(healthyRep.government.dictatorshipDrift < 25, 'Healthy Frontier Republic with high legitimacy & no emergency powers heals dictatorship drift');
  }

  // ==========================================================================
  // 6. Religious Clash (Church of Dawn vs Singularity AI Cult) -> Civil War & All 4 Resolutions
  // ==========================================================================
  {
    const baseGov = createInitialGovernmentState({
      regime: 'theocratic_synod',
      rulerPawnId: 'p_abbess',
      rulerName: 'Abbess Mirelle',
      publicLegitimacy: 58,
      officialCreedId: 'church_of_dawn',
    });

    const baseFactions: InternalFaction[] = [
      {
        id: 'sect_dawn',
        name: 'Church of Dawn',
        kind: 'religious_sect',
        creedId: 'church_of_dawn',
        desiredRegime: 'theocratic_synod',
        leaderPawnId: 'p_abbess',
        leaderName: 'Abbess Mirelle',
        leaderTrait: 'Zealous',
        leaderAge: 46,
        memberPawnIds: ['p_abbess', 'p_guard1', 'p_guard2'],
        grievance: 20,
        radicalization: 20,
        demand: 'Uphold Dawn Hearth supremacy',
        demandKind: 'creed_primacy',
        armedBarricadesBuilt: false,
      },
      {
        id: 'sect_singularity',
        name: 'Church of the Singularity AI Cult',
        kind: 'religious_sect',
        creedId: 'church_of_singularity',
        desiredRegime: 'ai_technocracy',
        leaderPawnId: 'p_kael',
        leaderName: 'Archon Kael',
        leaderTrait: 'Transhumanist',
        leaderAge: 33,
        memberPawnIds: ['p_kael', 'p_tech1', 'p_tech2', 'p_tech3'],
        grievance: 35,
        radicalization: 30,
        demand: 'Consecrate a Machine Sanctum Shrine and enact a Charter of Tolerance',
        demandKind: 'shrine',
        armedBarricadesBuilt: false,
      },
    ];

    const corps = assignMilitaryDefenseCorps({
      colonists: [
        { id: 'p_guard1', name: 'Sergeant Hale', healthy: true, shooting: 14, melee: 11, weaponTier: 3, hasArmor: true },
        { id: 'p_guard2', name: 'Corporal Ives', healthy: true, shooting: 11, melee: 9, weaponTier: 2, hasArmor: true },
        { id: 'p_civ1', name: 'Lina', healthy: true, shooting: 4, melee: 3 },
        { id: 'p_civ2', name: 'Daro', healthy: true, shooting: 4, melee: 3 },
        { id: 'p_civ3', name: 'Mina', healthy: true, shooting: 3, melee: 3 },
        { id: 'p_civ4', name: 'Orin', healthy: true, shooting: 3, melee: 3 },
        { id: 'p_civ5', name: 'Pia', healthy: true, shooting: 3, melee: 3 },
        { id: 'p_civ6', name: 'Ren', healthy: true, shooting: 3, melee: 3 },
      ],
      day: 15,
      regime: 'theocratic_synod',
    }).corps;

    let warGov = baseGov;
    let warFactions = baseFactions;
    const stagesSeen: string[] = [CONFLICT_STAGE_BY_LEVEL[0]];
    const allMindHeadlines = [];

    for (let stepIdx = 0; stepIdx < 5; stepIdx++) {
      const res = stepReligiousAndPoliticalConflict({
        government: warGov,
        factions: warFactions,
        defenseCorps: corps,
        day: 15 + stepIdx,
        averageMood: 44,
        seed: 5500 + stepIdx,
      });
      warGov = res.government;
      warFactions = res.factions;
      if (stagesSeen[stagesSeen.length - 1] !== res.currentStage) {
        stagesSeen.push(res.currentStage);
      }
      allMindHeadlines.push(...res.mindFeed);
      if (res.currentStage === 'civil_war') break;
    }

    check(
      stagesSeen.join('->') === 'calm->heated_debates->sectarian_clash->civil_war',
      `Escalates organically through all 4 readable stages (saw: ${stagesSeen.join('->')})`
    );
    check(
      warGov.civilWar !== null &&
        warGov.civilWar.stageNumber === 3 &&
        warGov.civilWar.stage === 'civil_war' &&
        warGov.civilWar.barricadeCoords.length >= 2,
      'Stage 3 Civil War erects armed rebel barricades opposing Military Defense Corps'
    );

    const thoughtEntries = toAiMindFeedThoughtEntries(allMindHeadlines, 100);
    check(
      thoughtEntries.length >= 3 &&
        thoughtEntries.every((e) => e.id >= 100 && e.optionsConsidered.length >= 1 && e.decision.length > 0),
      'Emits valid AiMindFeedPanel-compatible AiThoughtEntry objects across escalation stages'
    );

    const pawnDirectory = {
      p_kael: { name: 'Archon Kael', x: 18, y: 14, trait: 'Transhumanist', age: 33 },
      p_tech1: { name: 'Vira', x: 19, y: 14 },
      p_tech2: { name: 'Soren', x: 18, y: 15 },
      p_tech3: { name: 'Nyx', x: 17, y: 15 },
      p_guard1: { name: 'Sergeant Hale', x: 14, y: 12 },
      p_guard2: { name: 'Corporal Ives', x: 15, y: 12 },
    };

    // Resolution 1: Charter of Tolerance
    const resCharter = resolveCivilWar({
      government: warGov,
      factions: warFactions,
      resolution: 'charter_of_tolerance',
      day: 20,
      colonyName: 'Dawnwatch',
      defenseCorps: corps,
      pawnDirectory,
      seed: 7001,
    });
    check(resCharter.newRegime === 'frontier_republic', 'Charter of Tolerance transitions colony to Frontier Republic');
    check(
      resCharter.government.publicLegitimacy > warGov.publicLegitimacy &&
        resCharter.government.civilWar?.resolved === true &&
        resCharter.government.civilWar.stage === 'calm' &&
        resCharter.casualtyReport.fallenPawnIds.length === 0,
      'Charter of Tolerance heals tension and boosts legitimacy bloodlessly'
    );

    // Resolution 2: Exile Rebel Leader (exports Grand World Map rival profile!)
    const resExile = resolveCivilWar({
      government: warGov,
      factions: warFactions,
      resolution: 'exile_rebel_leader',
      day: 20,
      colonyName: 'Dawnwatch',
      defenseCorps: corps,
      pawnDirectory,
      seed: 7002,
    });
    check(
      resExile.removedPawnIds.includes('p_kael') && resExile.exiledLeaderProfile !== null,
      'Exile resolution cleanly banishes rebel leader and exports exiledLeaderProfile'
    );
    if (resExile.exiledLeaderProfile) {
      check(
        resExile.exiledLeaderProfile.name === 'Archon Kael' &&
          resExile.exiledLeaderProfile.creedId === 'church_of_singularity' &&
          resExile.exiledLeaderProfile.worldPowerArchetype === 'spacer_enclave' &&
          resExile.exiledLeaderProfile.canReturnOnGrandWorldMap === true &&
          resExile.exiledLeaderProfile.initialPlayerStanding < 0,
        'exiledLeaderProfile carries Grand World Map rival archetype, creed, negative standing & return flag'
      );
    }

    // Resolution 3: Regime Overthrow (Rebels win -> new ruler, regime & creed!)
    const resOverthrow = resolveCivilWar({
      government: warGov,
      factions: warFactions,
      resolution: 'regime_overthrow',
      day: 20,
      colonyName: 'Dawnwatch',
      defenseCorps: corps,
      pawnDirectory,
      seed: 7003,
    });
    check(
      resOverthrow.newRulerPawnId === 'p_kael' &&
        resOverthrow.newRegime === 'ai_technocracy' &&
        resOverthrow.newCreedId === 'church_of_singularity',
      'Regime Overthrow installs Archon Kael as ruler, switches regime to ai_technocracy & creed to church_of_singularity'
    );
    check(resOverthrow.government.civilWar?.resolved === true && resOverthrow.government.formerRegime === 'theocratic_synod', 'Records overthrow resolution and former regime cleanly');

    // Resolution 4: Armed Suppression (Real injury/casualty risk + heavy legitimacy cost!)
    const resSuppression = resolveCivilWar({
      government: warGov,
      factions: warFactions,
      resolution: 'armed_suppression',
      day: 20,
      colonyName: 'Dawnwatch',
      defenseCorps: corps,
      pawnDirectory,
      seed: 7004,
    });
    check(
      resSuppression.government.civilWar?.resolved === true &&
        resSuppression.government.publicLegitimacy <= warGov.publicLegitimacy - 20,
      `Armed Suppression incurs heavy legitimacy penalty (${warGov.publicLegitimacy} -> ${resSuppression.government.publicLegitimacy})`
    );
    check(
      resSuppression.casualtyReport.injuredPawnIds.length >= 1 &&
        resSuppression.casualtyReport.fallenPawnIds.length >= 1 &&
        resSuppression.casualtyReport.unburiedBodiesCreated.length >= 1,
      'Armed Suppression produces real injuries, fallen casualties & UnburiedBodyRecord entries (never a free bloodless win)'
    );

    // Determinism check: running resolveCivilWar with identical inputs produces identical output
    const resSuppressionRepeat = resolveCivilWar({
      government: warGov,
      factions: warFactions,
      resolution: 'armed_suppression',
      day: 20,
      colonyName: 'Dawnwatch',
      defenseCorps: corps,
      pawnDirectory,
      seed: 7004,
    });
    check(
      JSON.stringify(resSuppression.casualtyReport) === JSON.stringify(resSuppressionRepeat.casualtyReport),
      'Deterministic seeded conflict resolution yields identical casualty reports across runs'
    );
  }

  // ==========================================================================
  // 7. Zero Math.random() Source Audit & < 5 KB Compact Serialization Stress Test
  // ==========================================================================
  {
    const __dirname = path.dirname(fileURLToPath(import.meta.url));
    const sourcePath = path.resolve(process.cwd(), 'src/game/systems/governmentCivilWar.ts');
    const sourceCode = await readFile(sourcePath, 'utf8');
    check(!/Math\.random/.test(sourceCode), 'Source code contains ZERO Math.random() calls');

    // Normal full state round-trip
    const fullState = createInitialGovernmentCivilWarState({
      regime: 'authoritarian_dictatorship',
      rulerPawnId: 'p_voss',
      rulerName: 'Marshal Voss',
      officialCreedId: 'iron_vanguard',
      day: 22,
    });
    fullState.government.dictatorshipDrift = 100;
    fullState.government.publicLegitimacy = 31;
    fullState.government.emergencyPowersActive = true;
    fullState.government.secretPolicePurgeCount = 3;
    fullState.government.undergroundOppositionStrength = 64;
    fullState.prisonBlueprint = planAutonomousPrisonAndCaptives({
      autopilotEnabled: true,
      day: 22,
      combatActive: false,
      hasEnclosedPrisonCell: false,
      resources: { wood: 95, stone: 10 },
      regime: 'authoritarian_dictatorship',
      colonyCreedId: 'iron_vanguard',
    }).emittedBlueprint;
    fullState.unburiedBodies.push({
      id: 'b_1',
      name: 'Jonas',
      x: 12,
      y: 9,
      diedDay: 21,
      isColonist: true,
      buried: false,
    });

    const normalJson = serializeGovernmentCivilWarState(fullState);
    const normalBytes = new TextEncoder().encode(normalJson).length;
    check(
      normalBytes < 5000 && normalBytes <= GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES,
      `Normal full state serializes strictly < 5 KB (got ${normalBytes} bytes)`
    );

    const restored = deserializeGovernmentCivilWarState(normalJson);
    check(
      restored.government.regime === 'authoritarian_dictatorship' &&
        restored.government.rulerPawnId === 'p_voss' &&
        restored.government.dictatorshipDrift === 100 &&
        restored.government.publicLegitimacy === 31 &&
        restored.government.secretPolicePurgeCount === 3 &&
        restored.prisonBlueprint !== null &&
        restored.prisonBlueprint.tiles.length === 13 &&
        restored.unburiedBodies.length === 1 &&
        restored.unburiedBodies[0].buried === false,
      'Round-trip deserialization faithfully restores regime, drift, prison blueprint & unburied records'
    );

    // Extreme overstuffed stress state must STILL compact strictly < 5 KB!
    const stress = createInitialGovernmentCivilWarState({
      regime: 'authoritarian_dictatorship',
      rulerPawnId: 'p_voss',
      rulerName: 'Supreme Marshal Voss of the Iron Watch',
      day: 80,
    });
    stress.prisonBlueprint = fullState.prisonBlueprint;
    for (let i = 0; i < 40; i++) {
      stress.chronicle.push({
        day: 40 + i,
        hour: i % 24,
        severity: 'danger',
        category: 'defense',
        headline: `Day ${40 + i}: Massive sectarian confrontation and barricade skirmish across Sector ${i} of the Outer Colony`,
        detail: `Detailed chronicle paragraph ${i} documenting guards, clerics, and rebels.`,
      });
      stress.unburiedBodies.push({
        id: `fallen_${i}`,
        name: `Colonist Fallen ${i}`,
        x: i % 30,
        y: (i * 3) % 24,
        diedDay: 40 + i,
        isColonist: i % 2 === 0,
        buried: i % 3 === 0,
      });
      stress.exiledLeaders.push({
        pawnId: `exile_${i}`,
        name: `Exiled Warlord ${i}`,
        trait: 'Ambitious',
        age: 30 + (i % 20),
        exiledDay: 40 + i,
        formerColonyName: 'Dawnwatch Bastion',
        factionName: `Rebellious Vanguard Cohort ${i}`,
        creedId: 'church_of_singularity',
        ideologySummary: 'Banished rebel leader swearing vengeance from the northern wastes.',
        grievanceScore: 90,
        worldPowerArchetype: 'spacer_enclave',
        suggestedRivalFactionName: `Exiled Coalition ${i}`,
        suggestedTitle: 'Rogue Archon',
        bannerMotto: 'Exiled, Never Silenced',
        initialPlayerStanding: -70,
        canReturnOnGrandWorldMap: true,
      });
    }
    for (let i = 0; i < 8; i++) {
      stress.factions.push({
        id: `fac_${i}`,
        name: `Internal Sectarian Movement ${i}`,
        kind: i % 2 === 0 ? 'religious_sect' : 'political_opposition',
        creedId: i % 2 === 0 ? 'church_of_singularity' : undefined,
        leaderPawnId: `ldr_${i}`,
        leaderName: `Leader ${i}`,
        memberPawnIds: ['m1', 'm2', 'm3', 'm4', 'm5', 'm6', 'm7', 'm8'],
        grievance: 80,
        radicalization: 75,
        demand: `Formal charter and sacred sanctuary demand #${i}`,
        demandKind: 'charter',
        armedBarricadesBuilt: true,
      });
      stress.rescueTasks.push({
        id: `rt_${i}`,
        patientId: `pat_${i}`,
        patientName: `Patient ${i}`,
        rescuerId: `res_${i}`,
        rescuerName: `Rescuer ${i}`,
        rescuerWasDoctor: true,
        bedId: `bed_${i}`,
        bedKind: 'med_bed',
        bedX: 10 + i,
        bedY: 12,
        phase: 'carrying_to_bed',
        carryingPawnId: `pat_${i}`,
        inBedForRecovery: false,
        mandatoryBedRestDays: 3.2,
        bedRestDaysRemaining: 3.2,
        tended: false,
        tendedQuality: 0,
        stepsMoved: 6,
        startedDay: 79,
        laidInBedDay: null,
      });
      stress.burialTasks.push({
        id: `bt_${i}`,
        bodyId: `fallen_${i}`,
        bodyName: `Colonist Fallen ${i}`,
        isColonist: true,
        bearerId: `haul_${i}`,
        bearerName: `Hauler ${i}`,
        bearerRole: 'hauler',
        graveX: 2 + i,
        graveY: 3,
        graveMaterial: 'stone',
        graveCost: { stone: 8, wood: 0 },
        graveCostPaid: true,
        graveWorkRequired: 2.6,
        graveWorkDone: 1.5,
        graveBuilt: false,
        carryingBodyId: null,
        phase: 'digging_grave',
        stepsMoved: 4,
        startedDay: 79,
        completedDay: null,
        epitaph: null,
      });
    }

    const stressJson = serializeGovernmentCivilWarState(stress);
    const stressBytes = new TextEncoder().encode(stressJson).length;
    check(
      stressBytes < 5000 && stressBytes <= GOVERNMENT_CIVIL_WAR_SAVE_MAX_BYTES,
      `Overstuffed stress state still compacts strictly < 5 KB (got ${stressBytes} bytes)`
    );
    const restoredStress = deserializeGovernmentCivilWarState(stressJson);
    check(
      restoredStress.government.regime === 'authoritarian_dictatorship' &&
        restoredStress.factions.length >= 1 &&
        restoredStress.exiledLeaders.length >= 1,
      'Compacted stress state deserializes cleanly without corruption'
    );

    // Corrupted JSON fallback
    const corrupted = deserializeGovernmentCivilWarState('{not valid json!!!');
    check(corrupted.version === 1 && corrupted.government.regime === 'communal_collective', 'Corrupted save JSON safely falls back to clean initial state');
  }

  // ==========================================================================
  // 8. End-to-End Emergent Chain: Dictator Seizure -> Political Civil War -> Overthrow/Exile
  //    + Timber Grave Real-Cost Fallback + Zero-Medicine Field Tending + English Hygiene
  // ==========================================================================
  {
    // A. Dictator seizure automatically feeds an anti-dictatorship political civil war!
    let dGov = createInitialGovernmentState({
      regime: 'communal_collective',
      rulerPawnId: 'p_kane',
      rulerName: 'Marshal Kane',
      publicLegitimacy: 38,
      emergencyPowersActive: true,
      dictatorshipDrift: 75,
    });
    const dPols: PoliticianSnapshot[] = [
      { id: 'p_kane', name: 'Marshal Kane', ambition: 92, loyalty: 95, isRuler: true, trait: 'Cruel', age: 44 },
      { id: 'p_lin', name: 'Lin', ambition: 45, loyalty: 22, trait: 'Steadfast', age: 28 },
      { id: 'p_teo', name: 'Teo', ambition: 30, loyalty: 30, trait: 'Kind', age: 31 },
    ];
    const coupStep = stepPoliticalRegime({
      government: dGov,
      politicians: dPols,
      day: 30,
      crisisActive: true,
      averageMood: 40,
      seed: 8801,
    });
    dGov = coupStep.government;
    check(coupStep.dictatorshipSeizedNow && coupStep.spawnedOppositionFaction !== null, 'End-to-end: Dictator seizure spawns underground political opposition');

    let polFactions: InternalFaction[] = coupStep.spawnedOppositionFaction ? [coupStep.spawnedOppositionFaction] : [];
    const polStages: string[] = ['calm'];
    const allHeadlines: string[] = [...coupStep.chronicle.map((c) => c.headline)];
    for (let i = 0; i < 6; i++) {
      const cStep = stepReligiousAndPoliticalConflict({
        government: dGov,
        factions: polFactions,
        day: 31 + i,
        averageMood: 38,
        seed: 8810 + i,
      });
      dGov = cStep.government;
      polFactions = cStep.factions;
      if (polStages[polStages.length - 1] !== cStep.currentStage) {
        polStages.push(cStep.currentStage);
      }
      allHeadlines.push(...cStep.chronicle.map((c) => c.headline));
      if (cStep.currentStage === 'civil_war') break;
    }
    check(
      polStages.join('->') === 'calm->heated_debates->sectarian_clash->civil_war',
      `Anti-dictator underground revolt escalates cleanly through all stages (${polStages.join('->')})`
    );
    check(dGov.civilWar?.cause === 'anti_dictatorship_revolt', 'Classifies revolt cause as anti_dictatorship_revolt');

    // Overthrowing dictator restores Frontier Republic and removes dictator decrees!
    const overthrowDictator = resolveCivilWar({
      government: dGov,
      factions: polFactions,
      resolution: 'regime_overthrow',
      day: 37,
      colonyName: 'Ironhaven',
      seed: 8820,
    });
    check(
      overthrowDictator.newRegime === 'frontier_republic' &&
        overthrowDictator.newRulerPawnId === 'p_lin' &&
        overthrowDictator.government.activeDecrees.length === 0 &&
        overthrowDictator.government.dictatorshipDrift === 0,
      'Overthrowing Dictator installs rebel leader Lin, restores Frontier Republic & clears harsh decrees'
    );

    // Exiling political rebel leader produces outlaw_syndicate rival archetype for Grand World Map
    const exilePolitician = resolveCivilWar({
      government: dGov,
      factions: polFactions,
      resolution: 'exile_rebel_leader',
      day: 37,
      colonyName: 'Ironhaven',
      seed: 8821,
    });
    check(
      exilePolitician.exiledLeaderProfile?.worldPowerArchetype === 'outlaw_syndicate' &&
        exilePolitician.exiledLeaderProfile.canReturnOnGrandWorldMap === true,
      'Exiled political rebel exports outlaw_syndicate Grand World Map profile'
    );

    // B. Timber grave real-cost fallback (0 stone, 10 wood -> spends exact 6 wood)
    let raiderBody: UnburiedBodyRecord = {
      id: 'body_raider_1',
      name: 'Vorn',
      x: 8,
      y: 8,
      diedDay: 12,
      isColonist: false,
      buried: false,
    };
    let cleaner: BurialColonistCandidate = {
      id: 'c_clean',
      name: 'Milo',
      x: 3,
      y: 3,
      role: 'cleaner',
      healthy: true,
    };
    const timberPlan = planAutonomousBurial({
      bodies: [raiderBody],
      colonists: [cleaner],
      cemeteryZone: { xMin: 3, xMax: 4, yMin: 3, yMax: 4 },
      resources: { stone: 0, wood: 10 },
      day: 12,
    });
    check(
      timberPlan.newTasks.length === 1 &&
        timberPlan.newTasks[0].graveMaterial === 'wood' &&
        timberPlan.newTasks[0].graveCost.wood === STRUCTURE_UNIT_COSTS.timber_grave.wood,
      'Falls back to real-cost Timber Grave (6 Wood) when Stone < 8'
    );
    let tTask = timberPlan.newTasks[0];
    let tRes = { stone: 0, wood: 10 };
    let totalWoodSpent = 0;
    let tGuard = 0;
    let tResStep = stepCorpseBurial({
      task: tTask,
      bearer: cleaner,
      body: raiderBody,
      allBodies: [raiderBody],
      resources: tRes,
      day: 12,
      stepTiles: 4,
      workPerStep: 2,
      seed: 8830,
    });
    while (!tResStep.buriedNow && tGuard < 25) {
      tTask = tResStep.task;
      cleaner = tResStep.bearer;
      raiderBody = tResStep.body;
      tRes = tResStep.resources;
      totalWoodSpent += tResStep.woodSpent;
      tResStep = stepCorpseBurial({
        task: tTask,
        bearer: cleaner,
        body: raiderBody,
        allBodies: [raiderBody],
        resources: tRes,
        day: 12,
        stepTiles: 4,
        workPerStep: 2,
        seed: 8830,
      });
      tGuard++;
    }
    totalWoodSpent += tResStep.woodSpent;
    check(
      tResStep.buriedNow && totalWoodSpent === STRUCTURE_UNIT_COSTS.timber_grave.wood && tResStep.resources.wood === 4,
      'Timber grave burial deducts exact 6 Wood and buries fallen cleanly'
    );

    // C. Zero-medicine field tending uses 0 medicine and yields lower care quality than real medicine
    const fieldPatient: RescueActorSnapshot = {
      id: 'p_field',
      name: 'Sora',
      x: 10,
      y: 10,
      hp: 45,
      maxHp: 100,
      bleeding: 20,
      downed: true,
      dead: false,
      inBedForRecovery: true,
      bedId: 'bed_f',
    };
    const fieldDoc: RescueActorSnapshot = {
      id: 'p_med',
      name: 'Dr. Noor',
      x: 10,
      y: 10,
      hp: 100,
      maxHp: 100,
      bleeding: 0,
      downed: false,
      dead: false,
      isDoctor: true,
      medicalSkill: 8,
    };
    const baseTask = {
      id: 'rt_field',
      patientId: 'p_field',
      patientName: 'Sora',
      rescuerId: 'p_med',
      rescuerName: 'Dr. Noor',
      rescuerWasDoctor: true,
      bedId: 'bed_f',
      bedKind: 'med_bed' as const,
      bedX: 10,
      bedY: 10,
      phase: 'laid_in_bed' as const,
      carryingPawnId: null,
      inBedForRecovery: true,
      mandatoryBedRestDays: 2.5,
      bedRestDaysRemaining: 2.5,
      tended: false,
      tendedQuality: 0,
      stepsMoved: 4,
      startedDay: 14,
      laidInBedDay: 14,
    };
    const noMedTend = stepPhysicalCarryRescue({
      task: baseTask,
      rescuer: fieldDoc,
      patient: fieldPatient,
      day: 14,
      tendAttempt: { doctorMedicalSkill: 8, medicineAvailable: 0 },
    });
    const withMedTend = stepPhysicalCarryRescue({
      task: baseTask,
      rescuer: fieldDoc,
      patient: fieldPatient,
      day: 14,
      tendAttempt: { doctorMedicalSkill: 8, medicineAvailable: 2 },
    });
    check(
      noMedTend.medicineConsumed === 0 &&
        withMedTend.medicineConsumed === 1 &&
        withMedTend.task.tendedQuality > noMedTend.task.tendedQuality,
      'Zero free medicine: 0-stock tending consumes 0 kits and yields strictly lower tend quality than real Medicine'
    );

    // D. 100% English prose hygiene check across emitted Chronicle headlines (no raw snake_case regime/stage IDs)
    allHeadlines.push(
      ...overthrowDictator.chronicle.map((c) => c.headline),
      ...exilePolitician.chronicle.map((c) => c.headline),
      ...tResStep.chronicle.map((c) => c.headline)
    );
    const rawSnakePattern = /\b(frontier_republic|authoritarian_dictatorship|communal_collective|heated_debates|sectarian_clash|church_of_singularity)\b/;
    check(
      allHeadlines.length >= 6 && allHeadlines.every((h) => !rawSnakePattern.test(h)),
      'All emitted Chronicle headlines use clean 100% English without raw snake_case identifiers'
    );
  }

  if (failures.length > 0) {
    return {
      passed: false,
      assertions,
      summary: `${failures.length} failure(s) across ${assertions} assertions:\n${failures.join('\n')}`,
    };
  }

  return {
    passed: true,
    assertions,
    summary: `${assertions} assertions passed (Physical Carry-to-Hospital-Bed Rescue with zero instant revives & mandatory multi-day bed rest, real-cost 4x4 autonomous Prison Cell Blueprint & hands-free detain/recruit policy, Unburied Fallen -5 Mood -> real-cost grave digging & burial epitaph, Military Defense Corps 1:4 scaling + Captain election, 6 Political Regimes + Communal->Dictator seizure, Church of Dawn vs Singularity AI Cult Debate->Riot->Civil War + all 4 resolutions incl. Exiled Leader World Map profile & Regime Overthrow, 0 Math.random(), <5KB serialization)`,
  };
}

if (typeof process !== 'undefined' && process.argv[1]?.includes('wave44GovernmentCivilWarModule')) {
  runWave44GovernmentCivilWarModuleTests()
    .then((res) => {
      console.log(`${res.passed ? 'PASS' : 'FAIL'} [wave44GovernmentCivilWarModule]: ${res.summary}`);
      if (!res.passed) process.exit(1);
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
