import {
  assignPawnMandatoryBedRest,
  evaluateBatteryZzztRisk,
  evaluateCombatLimbLossForPawn,
  findBestMedicalBedForPatient,
  getPawnImpairment,
  getPawnImplants,
  getPawnMedicalRecovery,
  getPawnProstheticModifiers,
  installColonyProsthetic,
  isPawnOnMandatoryBedRest,
  planColonyPhysicalRescue,
  stepBatteryZzzt,
  stepSimulation,
  togglePowerSwitch,
} from '../src/game/engine';
import { createInitialGameState, generateStartingCrew } from '../src/game/mapGen';
import { markGridDirty } from '../src/game/colonyIndex';
import { SECONDS_PER_DAY } from '../src/game/constants';
import { deleteSaveSlot, loadSaveSlot, saveGame } from '../src/game/storage';
import type { GameState, Pawn } from '../src/game/types';

export interface Wave31LiveMedZzztResult {
  passed: boolean;
  assertions: number;
  detail: string;
}

function createCleanTestColony(seed = 3101): GameState {
  const crew = generateStartingCrew('crashlanded', false);
  const s = createInitialGameState(
    `Wave31MedZzzt-${seed}`,
    'temperate',
    'classic',
    'crashlanded',
    crew,
    [],
    false,
    false,
    false,
    false,
    seed
  );
  s.mapSeed = seed;
  s.simulation = { seed, remainder: 0, sequence: 0 };
  s.nextEventAt = 999999;
  s.speed = 1;
  s.weather = { type: 'clear', endsAt: 999999 };
  // Clear a clean open staging area around center
  const cx = Math.floor(s.width / 2);
  const cy = Math.floor(s.height / 2);
  for (let y = cy - 6; y <= cy + 6; y++) {
    for (let x = cx - 6; x <= cx + 6; x++) {
      const tile = s.tiles[y]?.[x];
      if (!tile) continue;
      tile.terrain = 'grass';
      tile.natural = 'none';
      tile.naturalHp = 0;
      tile.structure = undefined;
      tile.blueprint = undefined;
      tile.fire = 0;
      tile.filth = 0;
    }
  }
  markGridDirty(s);
  return s;
}

function buildEnclosedRoom(
  s: GameState,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  doorX: number,
  doorY: number
): void {
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const t = s.tiles[y][x];
      t.terrain = 'wood_floor';
      t.natural = 'none';
      t.structure = undefined;
      t.fire = 0;
      const isBorder = x === x0 || x === x1 || y === y0 || y === y1;
      if (isBorder) {
        t.structure =
          x === doorX && y === doorY
            ? { type: 'door', hp: 100, maxHp: 100 }
            : { type: 'wood_wall', hp: 100, maxHp: 100 };
      }
    }
  }
  markGridDirty(s);
}

export function runWave31LiveMedZzztEngineTests(): Wave31LiveMedZzztResult {
  let assertions = 0;
  function assert(cond: unknown, msg: string): void {
    if (!cond) throw new Error(`Wave31LiveMedZzzt assertion failed: ${msg}`);
    assertions++;
  }
  function assertApprox(actual: number, expected: number, eps: number, msg: string): void {
    if (Math.abs(actual - expected) > eps) {
      throw new Error(`Wave31LiveMedZzzt assertion failed: ${msg} (got ${actual}, expected ${expected} ± ${eps})`);
    }
    assertions++;
  }

  // ── 1. Zero Magic Self-Revive + Physical Carry-to-Hospital Rescue (hospital_bed > med_bed > bed) ──
  {
    const s = createCleanTestColony(3101);
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    const cols = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    assert(cols.length >= 2, 'Colony must start with at least 2 colonists');
    const patient = cols[0];
    const doctor = cols[1];
    s.pawns = [patient, doctor];

    // Place a closer regular bed AND a slightly farther hospital/med_bed
    s.tiles[cy][cx - 2].structure = { type: 'bed', hp: 90, maxHp: 90 };
    s.tiles[cy][cx + 3].structure = { type: 'med_bed', hp: 120, maxHp: 120 };
    markGridDirty(s);

    // Down the patient via real projectile combat hit (no magic revive!)
    patient.x = cx + 0.5;
    patient.y = cy + 0.5;
    patient.hp = 10;
    patient.hasArmor = false;
    patient.drafted = false;
    patient.bleeding = 0;

    doctor.x = cx - 4.5;
    doctor.y = cy + 0.5;
    doctor.drafted = true; // Draft doctor initially so nobody rescues yet
    doctor.roles.doctor = true;
    doctor.skills.medical = 11;
    s.resources.medicine = 5;

    s.projectiles.push({
      id: 'w31_down_shot',
      x: cx - 0.2,
      y: cy + 0.5,
      prevX: cx - 0.2,
      prevY: cy + 0.5,
      vx: 24,
      vy: 0,
      targetX: cx + 1.5,
      targetY: cy + 0.5,
      damage: 16,
      sourceFaction: 'raider',
      color: '#ef4444',
      life: 0.6,
    });
    stepSimulation(s, 0.05);

    assert(patient.downed === true, 'Combat hit must down critically injured colonist');
    const recAfterDown = getPawnMedicalRecovery(patient);
    assert(
      recAfterDown.bedRestDaysRemaining >= 1.5 && recAfterDown.bedRestDaysRemaining <= 4.5,
      `Downed colonist must be assigned mandatory multi-day bed rest (got ${recAfterDown.bedRestDaysRemaining}d)`
    );

    // Step simulation without any free rescuer — patient must NEVER magic-revive!
    patient.bleeding = 0; // stabilize bleeding to test pure self-revive prohibition
    for (let i = 0; i < 60; i++) {
      stepSimulation(s, 1 / 30);
    }
    assert(patient.downed === true, 'Downed colonist must NEVER magic-revive on the spot without rescue');

    // Bed priority check: med_bed (hospital) > closer regular bed
    const bestBed = findBestMedicalBedForPatient(s, patient);
    assert(bestBed !== null, 'Must find an available medical bed');
    assert(
      bestBed!.kind === 'med_bed' && bestBed!.x === cx + 3 && bestBed!.y === cy,
      `Must prioritize med_bed over closer regular bed (got ${bestBed?.kind} at ${bestBed?.x},${bestBed?.y})`
    );

    // Also verify vitals-monitored med_bed > plain med_bed > regular bed priority
    s.tiles[cy + 4][cx + 3].structure = { type: 'med_bed', hp: 120, maxHp: 120 };
    s.tiles[cy + 4][cx + 4].structure = { type: 'multi_analyzer', hp: 140, maxHp: 140 };
    markGridDirty(s);
    const bestHosp = findBestMedicalBedForPatient(s, patient);
    assert(
      bestHosp !== null && bestHosp.kind === 'med_bed' && bestHosp.hasVitalsMonitor && bestHosp.y === cy + 4,
      `Must prioritize vitals-monitored med_bed over plain med_bed and bed (got ${bestHosp?.kind}, monitor=${bestHosp?.hasVitalsMonitor}, y=${bestHosp?.y})`
    );
    const rescuePlan = planColonyPhysicalRescue(s);
    assert(rescuePlan.newTasks.length === 0 || rescuePlan.unassignedPatients.length === 1, 'Drafted doctor is not auto-assigned in plan');

    // Remove second med_bed, undraft doctor, and run live physical rescue-to-med_bed!
    s.tiles[cy + 4][cx + 3].structure = undefined;
    s.tiles[cy + 4][cx + 4].structure = undefined;
    markGridDirty(s);
    doctor.drafted = false;
    doctor.job = { type: 'idle', label: 'Idle' };
    const livePlan = planColonyPhysicalRescue(s);
    assert(
      livePlan.newTasks.length === 1 &&
        livePlan.newTasks[0].rescuerId === doctor.id &&
        livePlan.newTasks[0].bedKind === 'med_bed',
      'planColonyPhysicalRescue must assign Doctor to carry downed patient to med_bed'
    );

    let sawEvacuating = false;
    let reachedMedBed = false;
    for (let i = 0; i < 900; i++) {
      stepSimulation(s, 1 / 30);
      if (doctor.job.type === 'rescue' && doctor.job.rescuePhase === 'evacuating') {
        sawEvacuating = true;
      }
      if (
        patient.job.type === 'sleep' &&
        patient.job.targetX === cx + 3 &&
        patient.job.targetY === cy &&
        Math.hypot(patient.x - (cx + 3.5), patient.y - (cy + 0.5)) < 0.6
      ) {
        reachedMedBed = true;
        break;
      }
    }
    assert(sawEvacuating, 'Doctor must physically enter evacuating carry phase');
    assert(reachedMedBed, 'Doctor must physically carry downed patient to med_bed');
    assert(isPawnOnMandatoryBedRest(patient), 'Patient laid in med_bed must remain on mandatory multi-day bed rest');

    // Even when rest reaches 100%, patient must stay in mandatory bed rest and NOT return to normal work!
    patient.rest = 100;
    patient.hp = patient.maxHp;
    for (let i = 0; i < 30; i++) {
      stepSimulation(s, 1 / 30);
    }
    assert(
      patient.job.type === 'sleep' && isPawnOnMandatoryBedRest(patient),
      `Patient with ${getPawnMedicalRecovery(patient).bedRestDaysRemaining}d bed rest left must stay in bed (job=${patient.job.type})`
    );
  }

  // ── 2. Mandatory Multi-Day Bed Rest Recovery Speeds (Hospital + Vitals + Doctor > Bed > Off-Bed) ──
  {
    const s = createCleanTestColony(3102);
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);
    const baseCols = s.pawns.filter((p) => p.faction === 'colony' && !p.dead);
    assert(baseCols.length >= 3, 'Need 3 colonists for bed-rest speed comparison');
    const [pHospital, pNormal, pOffBed] = baseCols;
    s.pawns = [pHospital, pNormal, pOffBed];

    // Place Hospital Bed (med_bed) + Vitals Monitor (multi_analyzer) for pHospital, regular bed for pNormal, nothing for pOffBed
    s.tiles[cy][cx - 3].structure = { type: 'med_bed', hp: 120, maxHp: 120 };
    s.tiles[cy][cx - 2].structure = { type: 'multi_analyzer', hp: 140, maxHp: 140 };
    s.tiles[cy][cx + 2].structure = { type: 'bed', hp: 90, maxHp: 90 };
    markGridDirty(s);

    pHospital.x = cx - 3 + 0.5;
    pHospital.y = cy + 0.5;
    pHospital.hp = 45;
    pHospital.rest = 80;
    pHospital.bleeding = 0;
    pHospital.job = { type: 'sleep', targetX: cx - 3, targetY: cy, label: 'Recovering in bed' };
    assignPawnMandatoryBedRest(s, pHospital, 2.0, 'Severe trauma', { doctorSkill: 12 });

    pNormal.x = cx + 2 + 0.5;
    pNormal.y = cy + 0.5;
    pNormal.hp = 45;
    pNormal.rest = 80;
    pNormal.bleeding = 0;
    pNormal.job = { type: 'sleep', targetX: cx + 2, targetY: cy, label: 'Recovering in bed' };
    assignPawnMandatoryBedRest(s, pNormal, 2.0, 'Severe trauma');
    // Mark pNormal as untended (lastTendedDay = -1)
    (pNormal as Pawn & { medicalRecovery?: { lastTendedDay: number } }).medicalRecovery!.lastTendedDay = -1;

    pOffBed.x = cx + 0.5;
    pOffBed.y = cy + 3.5;
    pOffBed.hp = 45;
    pOffBed.rest = 80;
    pOffBed.bleeding = 0;
    pOffBed.drafted = true; // Forced off-bed
    pOffBed.job = { type: 'idle', label: 'Drafted' };
    assignPawnMandatoryBedRest(s, pOffBed, 2.0, 'Severe trauma');
    (pOffBed as Pawn & { medicalRecovery?: { lastTendedDay: number } }).medicalRecovery!.lastTendedDay = -1;

    // Step 0.5 game days (60 sim seconds)
    const halfDaySteps = Math.round((SECONDS_PER_DAY * 0.5) * 30);
    for (let i = 0; i < halfDaySteps; i++) {
      stepSimulation(s, 1 / 30);
    }

    const remHosp = getPawnMedicalRecovery(pHospital).bedRestDaysRemaining;
    const remNorm = getPawnMedicalRecovery(pNormal).bedRestDaysRemaining;
    const remOff = getPawnMedicalRecovery(pOffBed).bedRestDaysRemaining;

    assert(
      remHosp < remNorm && remNorm < remOff,
      `Hospital+Vitals+Doctor (${remHosp}d) must recover faster than Normal Bed (${remNorm}d) > Off-Bed (${remOff}d)`
    );
    assert(remHosp > 0 && isPawnOnMandatoryBedRest(pHospital), 'After 0.5d, 2.0d mandatory rest must still be active');

    // Step another 1.0 game day -> pHospital finishes mandatory bed rest and is cleared for duty!
    for (let i = 0; i < Math.round(SECONDS_PER_DAY * 30); i++) {
      stepSimulation(s, 1 / 30);
    }
    assert(
      !isPawnOnMandatoryBedRest(pHospital),
      `Hospital+Vitals+Doctor patient must finish 2.0d bed rest after 1.5 total days (remaining=${getPawnMedicalRecovery(pHospital).bedRestDaysRemaining}d)`
    );
    assert(
      isPawnOnMandatoryBedRest(pOffBed),
      `Off-bed patient must still be restricted after 1.5 days (remaining=${getPawnMedicalRecovery(pOffBed).bedRestDaysRemaining}d)`
    );
  }

  // ── 3. Deterministic Combat Limb Loss + Prosthetic/Bionic/Neural Surgery (Zero Freebies + Modifiers) ──
  {
    const s1 = createCleanTestColony(3103);
    const s2 = createCleanTestColony(3103);
    const p1 = s1.pawns.find((p) => p.faction === 'colony')!;
    const p2 = s2.pawns.find((p) => p.faction === 'colony')!;
    p2.name = p1.name;

    // Determinism: identical severe hits produce identical limb loss
    let crippledSlot: string | null = null;
    for (let attempt = 0; attempt < 25; attempt++) {
      const r1 = evaluateCombatLimbLossForPawn(s1, p1, 45, 'left_leg', `det_hit_${attempt}`, 0);
      const r2 = evaluateCombatLimbLossForPawn(s2, p2, 45, 'left_leg', `det_hit_${attempt}`, 0);
      assert(
        r1.crippled === r2.crippled && r1.lostSlot === r2.lostSlot,
        'Combat limb loss must be 100% deterministic across identical seeds'
      );
      if (r1.crippled) {
        crippledSlot = r1.lostSlot;
        break;
      }
    }
    assert(crippledSlot === 'left_leg', 'Heavy hit targeting left_leg must deterministically sever left_leg');
    assert(getPawnImplants(p1).left_leg === 'missing', 'Severed left_leg must be recorded as missing');

    const missingMod = getPawnProstheticModifiers(p1);
    assert(missingMod.moveSpeedMult < 0.78, `Missing leg must impair moveSpeedMult < 0.78 (got ${missingMod.moveSpeedMult})`);

    // Zero freebies: insufficient materials must fail without deducting anything
    s1.resources.wood = 4; // need 8 for peg_leg
    s1.resources.medicine = 1;
    const failPeg = installColonyProsthetic(s1, p1.id, 'left_leg', 'peg');
    assert(!failPeg.ok, 'installColonyProsthetic must reject when wood is insufficient');
    assert(s1.resources.wood === 4 && s1.resources.medicine === 1, 'Failed surgery must deduct 0 resources (zero freebies)');

    // Incompatible slot/tier must fail cleanly
    s1.resources.wood = 20;
    const failCompat = installColonyProsthetic(s1, p1.id, 'eye', 'peg');
    assert(!failCompat.ok, 'Peg leg must be rejected for eye slot');
    assert(s1.resources.wood === 20, 'Incompatible slot surgery must deduct 0 resources');

    // Tier 1: Peg Leg (8 Wood + 1 Medicine) -> 0.78x moveSpeedMult
    s1.resources.wood = 20;
    s1.resources.medicine = 2;
    const pegRes = installColonyProsthetic(s1, p1.id, 'left_leg', 'peg');
    assert(pegRes.ok && pegRes.implantId === 'peg_leg', 'Peg leg surgery must succeed with real materials');
    assert(s1.resources.wood === 12 && s1.resources.medicine === 1, 'Peg leg must deduct 8 Wood + 1 Medicine');
    assertApprox(pegRes.modifiers.moveSpeedMult, 0.78, 0.001, 'Peg Leg moveSpeedMult must be 0.78x');
    assertApprox(getPawnImpairment(p1).moveMult, 0.78, 0.001, 'Live getPawnImpairment must reflect Peg Leg 0.78x');
    assert(pegRes.postOpBedRestDays >= 0.75, 'Peg Leg surgery must assign post-op bed rest');

    // Tier 2: Steel Prosthetic Leg (25 Steel + 2 Component + 1 Medicine) -> 0.92x moveSpeedMult
    s1.resources.steel = 30;
    s1.resources.component = 1; // insufficient (need 2)
    s1.resources.medicine = 2;
    const failSteel = installColonyProsthetic(s1, p1.id, 'left_leg', 'steel');
    assert(!failSteel.ok, 'Steel prosthetic must fail when components < 2');
    assert(s1.resources.steel === 30 && s1.resources.component === 1, 'Failed steel surgery must deduct 0 resources');

    s1.resources.component = 3;
    const steelRes = installColonyProsthetic(s1, p1.id, 'left_leg', 'steel');
    assert(steelRes.ok && steelRes.implantId === 'steel_prosthetic_leg', 'Steel prosthetic leg must succeed');
    assert(
      s1.resources.steel === 5 && s1.resources.component === 1 && s1.resources.medicine === 1,
      'Steel prosthetic must deduct 25 Steel + 2 Component + 1 Medicine'
    );
    assertApprox(steelRes.modifiers.moveSpeedMult, 0.92, 0.001, 'Steel Prosthetic moveSpeedMult must be 0.92x');
    assertApprox(getPawnImpairment(p1).moveMult, 0.92, 0.001, 'Live getPawnImpairment must reflect Steel 0.92x');

    // Tier 3: Bionic Leg (45 Steel + 4 Component + 40 Silver + 2 Medicine) -> 1.25x moveSpeedMult
    s1.resources.steel = 150;
    s1.resources.component = 15;
    s1.resources.silver = 200;
    s1.resources.medicine = 10;
    const bionicLeg = installColonyProsthetic(s1, p1.id, 'left_leg', 'bionic');
    assert(bionicLeg.ok && bionicLeg.implantId === 'bionic_leg', 'Bionic leg surgery must succeed');
    assertApprox(bionicLeg.modifiers.moveSpeedMult, 1.25, 0.001, 'Bionic Leg moveSpeedMult must be 1.25x');
    assertApprox(getPawnImpairment(p1).moveMult, 1.25, 0.001, 'Live getPawnImpairment must reflect Bionic Leg 1.25x');

    // Bionic Eye -> 1.25x accuracyMult
    const bionicEye = installColonyProsthetic(s1, p1.id, 'eye', 'bionic');
    assert(bionicEye.ok && bionicEye.implantId === 'bionic_eye', 'Bionic eye surgery must succeed');
    assertApprox(bionicEye.modifiers.accuracyMult, 1.25, 0.001, 'Bionic Eye accuracyMult must be 1.25x');
    assertApprox(getPawnImpairment(p1).accuracyMult, 1.25, 0.001, 'Live getPawnImpairment must reflect Bionic Eye 1.25x');

    // Neural AI Chip -> +15% research & work (1.15x)
    const neuralRes = installColonyProsthetic(s1, p1.id, 'brain', 'neural');
    assert(neuralRes.ok && neuralRes.implantId === 'neural_ai_chip', 'Neural AI Chip surgery must succeed');
    assertApprox(neuralRes.modifiers.researchMult, 1.15, 0.001, 'Neural AI Chip researchMult must be 1.15x');
    assertApprox(neuralRes.modifiers.workSpeedMult, 1.15, 0.001, 'Neural AI Chip workSpeedMult must be 1.15x');
    assertApprox(getPawnImpairment(p1).workMult, 1.15, 0.001, 'Live getPawnImpairment must reflect Neural AI Chip 1.15x work');
  }

  // ── 4. Live RimWorld Battery Zzzt Short-Circuit (Rain/Unroofed/High-Charge + Safe Guards) ──
  {
    const s = createCleanTestColony(3104);
    const cx = Math.floor(s.width / 2);
    const cy = Math.floor(s.height / 2);

    // Place an unroofed battery outdoors
    s.tiles[cy][cx].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.tiles[cy][cx + 1].structure = { type: 'battery', hp: 100, maxHp: 100 };
    markGridDirty(s);

    // Guard A: Day 1-7 NEVER triggers Zzzt even with wet unroofed 800 Wh battery
    s.day = 5;
    s.weather = { type: 'rain', endsAt: 999999 };
    s.batteryCharge = 800;
    s.gameTime = 29.9;
    let triggeredEarly = false;
    for (let i = 0; i < 60; i++) {
      s.gameTime += 1;
      const ev = stepBatteryZzzt(s, 1);
      if (ev?.triggered) triggeredEarly = true;
    }
    assert(!triggeredEarly, 'Battery Zzzt must NEVER trigger on Day 1-7 colonies');

    // Guard B: < 400 Wh has strictly ZERO risk
    s.day = 10;
    s.batteryCharge = 350;
    const lowRisk = evaluateBatteryZzztRisk(s);
    assert(lowRisk.risk === 0, `Battery with <400 Wh must have 0 Zzzt risk (got ${lowRisk.risk})`);

    // Guard C: power_switch isolating grid has strictly ZERO risk even at 800 Wh in rain
    s.batteryCharge = 800;
    s.tiles[cy][cx - 2].structure = { type: 'power_switch', hp: 90, maxHp: 90, switchOff: false };
    markGridDirty(s);
    const unroofedRainRisk = evaluateBatteryZzztRisk(s);
    assert(unroofedRainRisk.risk > 0.3, `Unroofed wet 800 Wh battery must have high Zzzt risk (got ${unroofedRainRisk.risk})`);

    const toggleRes = togglePowerSwitch(s, cx - 2, cy);
    assert(toggleRes.ok && toggleRes.loadShedActive, 'Power switch toggle must activate isolation');
    const isolatedRisk = evaluateBatteryZzztRisk(s);
    assert(isolatedRisk.risk === 0 && isolatedRisk.isolatedBySwitch, 'Isolated power_switch must reduce Zzzt risk to 0');

    // Re-enable switch and compare roofed dry vs unroofed rain risk
    togglePowerSwitch(s, cx - 2, cy);
    s.weather = { type: 'clear', endsAt: 999999 };
    const unroofedDryRisk = evaluateBatteryZzztRisk(s);
    assert(
      unroofedRainRisk.risk > unroofedDryRisk.risk,
      `Rain risk (${unroofedRainRisk.risk}) must exceed clear weather risk (${unroofedDryRisk.risk})`
    );

    // Roof both batteries -> risk drops dramatically, and < 400 Wh roofed is strictly 0
    buildEnclosedRoom(s, cx - 1, cy - 1, cx + 2, cy + 1, cx, cy + 1);
    s.tiles[cy][cx].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s.tiles[cy][cx + 1].structure = { type: 'battery', hp: 100, maxHp: 100 };
    markGridDirty(s);
    const roofedHighRisk = evaluateBatteryZzztRisk(s);
    assert(
      roofedHighRisk.unroofedBatteries === 0 && roofedHighRisk.risk < unroofedDryRisk.risk,
      `Roofed batteries (${roofedHighRisk.risk}) must have lower Zzzt risk than unroofed (${unroofedDryRisk.risk})`
    );
    s.batteryCharge = 380;
    assert(evaluateBatteryZzztRisk(s).risk === 0, 'Roofed battery with < 400 Wh must have strictly 0 Zzzt risk');

    // Live trigger test: unroofed wet 900 Wh battery on Day 10 via stepSimulation
    const sLive = createCleanTestColony(3105);
    sLive.day = 10;
    sLive.gameTime = 9 * SECONDS_PER_DAY;
    sLive.weather = { type: 'rain', endsAt: 999999 };
    const lx = Math.floor(sLive.width / 2);
    const ly = Math.floor(sLive.height / 2);
    sLive.tiles[ly][lx].structure = { type: 'battery', hp: 100, maxHp: 100 };
    sLive.tiles[ly][lx + 1].structure = { type: 'battery', hp: 100, maxHp: 100 };
    sLive.batteryCharge = 950;
    markGridDirty(sLive);

    let zzztFired = false;
    for (let step = 0; step < 3600; step++) {
      // Keep charge topped up before Zzzt so passive drain doesn't drop below 400
      if (!zzztFired && (sLive.batteryCharge ?? 0) > 0 && (sLive.batteryCharge ?? 0) < 900) {
        sLive.batteryCharge = 950;
      }
      stepSimulation(sLive, 1 / 30);
      if (sLive.alerts.some((a) => a.title.includes('Zzzt'))) {
        zzztFired = true;
        break;
      }
    }
    assert(zzztFired, 'Unroofed wet high-charge battery on Day 10 must trigger live Battery Zzzt in stepSimulation');
    assert((sLive.batteryCharge ?? 0) < 50, `Battery Zzzt must drain stored Wh (got ${sLive.batteryCharge})`);
    const batTile = sLive.tiles[ly][lx];
    assert(
      (batTile.fire ?? 0) > 0 && (batTile.fire ?? 0) <= 0.85,
      `Battery Zzzt must create bounded local fire (got ${batTile.fire})`
    );
    assert(
      (batTile.structure?.hp ?? 0) >= 10 && (batTile.structure?.hp ?? 0) < 100,
      `Battery Zzzt must deal bounded non-lethal damage to battery (hp=${batTile.structure?.hp})`
    );
  }

  // ── 5. Exact 30Hz === 60Hz Deterministic Parity, <120 KB Save Round-Trip & <4.0ms/tick Perf ──
  {
    const s30 = createCleanTestColony(3106);
    s30.day = 10;
    s30.gameTime = 9 * SECONDS_PER_DAY;
    s30.weather = { type: 'rain', endsAt: 999999 };
    const cx = Math.floor(s30.width / 2);
    const cy = Math.floor(s30.height / 2);
    s30.tiles[cy][cx].structure = { type: 'battery', hp: 100, maxHp: 100 };
    s30.tiles[cy][cx + 1].structure = { type: 'med_bed', hp: 120, maxHp: 120 };
    markGridDirty(s30);
    s30.batteryCharge = 550;
    s30.resources.wood = 40;
    s30.resources.steel = 120;
    s30.resources.component = 10;
    s30.resources.silver = 200;
    s30.resources.medicine = 10;
    const p0 = s30.pawns.find((p) => p.faction === 'colony')!;
    installColonyProsthetic(s30, p0.id, 'left_leg', 'bionic');
    installColonyProsthetic(s30, p0.id, 'brain', 'neural');
    const s60 = structuredClone(s30);
    markGridDirty(s60);

    const t0 = performance.now();
    // Run 30 sim seconds at 30Hz vs 60Hz
    for (let i = 0; i < 30 * 30; i++) stepSimulation(s30, 1 / 30);
    const elapsedMs = performance.now() - t0;
    const msPerTick = elapsedMs / (30 * 30);
    assert(msPerTick < 4.0, `Simulation tick must stay strictly < 4.0ms/tick (got ${msPerTick.toFixed(3)}ms)`);

    for (let i = 0; i < 30 * 60; i++) stepSimulation(s60, 1 / 60);

    const snap = (s: GameState) => ({
      gameTime: Math.round(s.gameTime * 1000) / 1000,
      batteryCharge: Math.round((s.batteryCharge ?? 0) * 100) / 100,
      p0: {
        hp: Math.round(s.pawns[0].hp * 100) / 100,
        implants: getPawnImplants(s.pawns[0]),
        bedRest: getPawnMedicalRecovery(s.pawns[0]).bedRestDaysRemaining,
      },
    });
    assert(
      JSON.stringify(snap(s30)) === JSON.stringify(snap(s60)),
      `30Hz === 60Hz deterministic parity failed: 30Hz=${JSON.stringify(snap(s30))} vs 60Hz=${JSON.stringify(snap(s60))}`
    );

    // Save/Load round-trip < 120 KB
    const saveRes = saveGame(s30);
    assert(saveRes.ok, 'saveGame must succeed');
    assert(
      (saveRes.bytes ?? 0) < 120 * 1024,
      `Save size must remain strictly < 120 KB (got ${((saveRes.bytes ?? 0) / 1024).toFixed(1)} KB)`
    );
    const reloaded = loadSaveSlot(s30.colonyId!);
    assert(reloaded !== null, 'loadSaveSlot must restore colony');
    assert(
      getPawnImplants(reloaded!.pawns[0]).left_leg === 'bionic_leg' &&
        getPawnImplants(reloaded!.pawns[0]).brain === 'neural_ai_chip',
      'Implants must persist cleanly across save/reload'
    );
    assert(
      isPawnOnMandatoryBedRest(reloaded!.pawns[0]),
      'Mandatory bed rest state must persist cleanly across save/reload'
    );
    deleteSaveSlot(s30.colonyId!);
  }

  return {
    passed: true,
    assertions,
    detail: `Wave 31 Live Medical Bed Rest, Physical Carry-to-Hospital, Limb Loss & Prosthetics/Bionics + Battery Zzzt verified (${assertions} assertions, 30Hz===60Hz parity, <120KB save, <4ms/tick).`,
  };
}
